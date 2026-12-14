import { TYPES, FLAGS } from './protocol.js';
import { encodeMeta, decodeMeta, encodeReason, decodeAbort } from './utils.js';
import { PeerlinkError } from './errors.js';
import { createInboundStream } from './inbound.js';

// Streams recebidos abertos ao mesmo tempo, por peer. Cada um pode reter até a
// janela de crédito (512 KiB) sem ser lido; sem teto, um peer abriria milhares.
export const MAX_INCOMING_STREAMS = 64;

export class StreamsHandler {
  constructor(peer) {
    this.peer = peer;
    this.streams = new Map(); // channelId recebido -> inbound (ver inbound.js)
    this.writers = new Map(); // channelId enviado -> WritableStream
    this.closing = new Map(); // channelId enviado -> { resolve, reject, to } (END aguardando ACK)
    // Streams recebidos que ainda retêm memória (dados na fila não entregues ao
    // leitor, ou ainda sem END), inclusive os que já receberam END mas não foram
    // lidos: base do MAX_INCOMING_STREAMS.
    this.live = new Set();
  }

  async createStream(meta = {}) {
    if (this.peer.closed) throw new PeerlinkError('PEER_CLOSED', 'Peer closed');
    const metaPayload = encodeMeta(meta); // TOO_LARGE antes de abrir o canal
    const channelId = this.peer.nextChannelId();
    let seq = 0;

    this.peer.flow.open(channelId);
    this.peer.sendRaw(TYPES.STREAM_OPEN, 0, channelId, 0, metaPayload);

    // remoteAbort: o ABORT do receptor (ex.: limite de streams não lidos).
    // write() e close() falham com ele, e não com um "canal fechado" genérico
    // ou com o TIMEOUT de um END que o receptor nunca vai confirmar.
    const state = { remoteAbort: null };

    const writable = new WritableStream({
      write: async (chunk) => {
        if (state.remoteAbort) throw state.remoteAbort;
        if (this.peer.closed) throw new PeerlinkError('PEER_CLOSED', 'Peer closed');
        let u8 = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
        let offset = 0;
        const cs = this.peer.core.opts.chunkSize;
        while (offset < u8.length) {
          if (this.peer.closed) throw new PeerlinkError('PEER_CLOSED', 'Peer closed');
          const slice = u8.subarray(offset, offset + cs);
          try {
            await this.peer.flow.acquire(channelId, slice.length);
          } catch (e) {
            throw state.remoteAbort || e;
          }
          this.peer.sendRaw(TYPES.STREAM_DATA, 0, channelId, seq++, slice);
          offset += slice.length;
        }
      },
      // close() resolve quando o receptor confirmar o END (ACK).
      close: () => {
        this.writers.delete(channelId);
        this.peer.flow.release(channelId);
        if (state.remoteAbort) throw state.remoteAbort;
        if (this.peer.closed) throw new PeerlinkError('PEER_CLOSED', 'Peer closed');
        return new Promise((resolve, reject) => {
          const to = setTimeout(() => {
            this.closing.delete(channelId);
            reject(new PeerlinkError('TIMEOUT', 'Stream end not acknowledged'));
          }, this.peer.core.opts.messageTimeout || 30000);
          this.closing.set(channelId, { resolve, reject, to });
          this.peer.sendRaw(TYPES.STREAM_END, FLAGS.FIN, channelId, seq);
        });
      },
      abort: (reason) => {
        this.writers.delete(channelId);
        this.peer.flow.release(channelId);
        this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0, encodeReason(reason || 'ABORTED'));
      }
    });

    this.writers.set(channelId, state);
    return writable;
  }

  handleOpen(frame) {
    const channelId = frame.channelId;
    const sendAbort = (reason) => {
      this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0, encodeReason(reason || 'ABORTED'));
    };

    // Canal já em uso (STREAM_OPEN repetido) ou streams demais abertos: recusa.
    if (this.streams.has(channelId)) {
      this.peer.core.emit('error', new PeerlinkError('PROTOCOL', `Duplicate STREAM_OPEN on channel ${channelId}`));
      return;
    }
    // A conta inclui streams já encerrados pelo remetente cujos dados o app
    // ainda não leu: as mensagens dizem isso, para o app achar a causa.
    if (this.live.size >= MAX_INCOMING_STREAMS) {
      this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0,
        encodeReason(`Receiver has too many unread streams from this peer (max ${MAX_INCOMING_STREAMS})`, 'TOO_LARGE'));
      this.peer.core.emit('error', new PeerlinkError('TOO_LARGE',
        `Stream refused: ${MAX_INCOMING_STREAMS} incoming streams from this peer are still unread ` +
        '(read each one to the end or cancel it to free a slot)'));
      return;
    }

    let meta;
    try {
      meta = decodeMeta(frame.payload);
    } catch (e) {
      this.peer.core.emit('error', new PeerlinkError('PROTOCOL', 'Invalid stream metadata'));
      sendAbort('Invalid stream metadata');
      return;
    }

    // Sem handler de 'stream', ninguém leria: recusa em vez de deixar o remetente parado.
    if (this.peer.core.listenerCount('stream') === 0) {
      sendAbort('No handler registered for streams');
      return;
    }

    // Backpressure fim a fim: o remetente só avança conforme este readable é lido.
    const inbound = createInboundStream(this.peer, channelId, {
      onCancel: (reason) => {
        this.streams.delete(channelId);
        sendAbort(reason);
      },
      onOverflow: (err) => {
        this.streams.delete(channelId);
        this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0, encodeReason(err.message, err.code));
        this.peer.core.emit('error', err);
      },
      onFinish: () => { this.live.delete(inbound); }
    });

    this.streams.set(channelId, inbound);
    this.live.add(inbound);
    this.peer.core.emit('stream', this.peer, inbound.readable, meta);
  }

  handleData(frame) {
    const s = this.streams.get(frame.channelId);
    if (s) s.push(frame.payload);
  }

  handleEnd(frame) {
    const s = this.streams.get(frame.channelId);
    if (s) {
      s.end();
      this.streams.delete(frame.channelId);
      this.peer.sendRaw(TYPES.ACK, 0, frame.channelId, 0);
    }
  }

  handleAck(frame) {
    const c = this.closing.get(frame.channelId);
    if (!c) return;
    clearTimeout(c.to);
    this.closing.delete(frame.channelId);
    c.resolve();
  }

  handleAbort(frame) {
    const channelId = frame.channelId;
    const { reason, code } = decodeAbort(frame.payload, 'Stream aborted by remote peer');
    const s = this.streams.get(channelId);
    if (s) {
      s.error(new PeerlinkError(code, reason));
      this.streams.delete(channelId);
    }
    // Receptor cancelou ou recusou nosso stream: guarda o motivo e libera a
    // janela; um write() pendente (e os seguintes, e o close()) falha com ele.
    const writer = this.writers.get(channelId);
    if (writer) {
      writer.remoteAbort = new PeerlinkError(code, reason);
      this.writers.delete(channelId);
      this.peer.flow.release(channelId);
    }
    // ...ou recusou o fim (close() aguardando ACK)
    const c = this.closing.get(channelId);
    if (c) {
      clearTimeout(c.to);
      this.closing.delete(channelId);
      c.reject(new PeerlinkError(code, reason));
    }
  }

  destroy() {
    for (const s of this.streams.values()) {
      s.error(new PeerlinkError('PEER_CLOSED', 'Peer closed'));
    }
    for (const c of this.closing.values()) {
      clearTimeout(c.to);
      c.reject(new PeerlinkError('PEER_CLOSED', 'Peer closed'));
    }
    this.streams.clear();
    this.live.clear();
    this.writers.clear();
    this.closing.clear();
  }
}
