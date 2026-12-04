import Emitter from './emitter.js';
import { TYPES } from './protocol.js';
import { PeerlinkError } from './errors.js';

export default class FlowController extends Emitter {
  constructor(peerHandle, initialWindow = 512 * 1024) {
    super();
    this.peer = peerHandle;
    this.initialWindow = initialWindow;
    this.credits = new Map(); // channelId -> bytes
    this.localHighWatermark = 256 * 1024;
  }

  // Abre a janela de um canal de envio. Deve ser chamado antes do primeiro acquire().
  open(channelId) {
    if (!this.credits.has(channelId)) this.credits.set(channelId, this.initialWindow);
  }

  getCredits(channelId) {
    return this.credits.get(channelId) ?? 0;
  }

  addCredits(channelId, amount) {
    // Só canais de envio ativos têm janela; CREDIT atrasado (canal já
    // encerrado) ou para canal desconhecido é ignorado, sem recriar a entrada.
    if (!this.credits.has(channelId)) return;
    this.credits.set(channelId, this.credits.get(channelId) + amount);
    this.emit(`credit:${channelId}`);
  }

  // Libera a janela de um canal de envio que terminou (fim, erro ou abort).
  release(channelId) {
    this.credits.delete(channelId);
    this.emit(`credit:${channelId}`); // acorda um acquire() pendente para ele falhar
  }

  async acquire(channelId, size) {
    for (;;) {
      if (this.peer.closed) throw new PeerlinkError('PEER_CLOSED', 'Peer closed');
      if (!this.credits.has(channelId)) throw new PeerlinkError('ABORTED', `Channel ${channelId} is closed`);
      if (this.credits.get(channelId) >= size) break;
      await new Promise((resolve, reject) => {
        const onCredit = () => {
          cleanup();
          resolve();
        };
        const onClose = () => {
          cleanup();
          reject(new PeerlinkError('PEER_CLOSED', 'Peer closed'));
        };
        const cleanup = () => {
          this.off(`credit:${channelId}`, onCredit);
          this.peer.off('close', onClose);
        };
        // on() e não once(): o once() do Emitter embrulha o callback e o off()
        // do cleanup não o removeria, vazando um listener por espera.
        this.on(`credit:${channelId}`, onCredit);
        this.peer.on('close', onClose);
      });
    }
    this.credits.set(channelId, this.credits.get(channelId) - size);
    await this.waitLocalBuffer();
  }

async waitLocalBuffer() {
    const channel = this.peer.channel || this.peer.peer?._channel;
    if (!channel || channel.readyState !== 'open') return;
    
    if (channel.bufferedAmount > this.localHighWatermark) {
      if (!channel.bufferedAmountLowThreshold) {
        channel.bufferedAmountLowThreshold = 64 * 1024;
      }
      
      await new Promise(resolve => {
        let fallbackCheck;

        const onLow = () => {
          cleanup();
          resolve();
        };
        
        const onClose = () => {
          cleanup();
          resolve();
        };
        
        const cleanup = () => {
          clearInterval(fallbackCheck);
          channel.removeEventListener('bufferedamountlow', onLow);
          this.peer.off('close', onClose);
        };
        
        channel.addEventListener('bufferedamountlow', onLow);
        this.peer.on('close', onClose); // on(), não once(): ver acquire()

        // Fallback: se o evento nativo falhar, verifica manualmente a cada 50ms
        fallbackCheck = setInterval(() => {
          if (channel.readyState !== 'open' || channel.bufferedAmount <= 64 * 1024) {
            cleanup();
            resolve();
          }
        }, 50);
      });
    }
  }

  sendCredits(channelId, amount) {
    const buf = new Uint8Array(4);
    new DataView(buf.buffer, buf.byteOffset).setUint32(0, amount, false);
    this.peer.sendRaw(TYPES.CREDIT, 0, channelId, 0, buf);
  }

  destroy() {
    this.credits.clear();
    this.removeAllListeners();
  }
}
