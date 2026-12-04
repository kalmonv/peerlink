import { TYPES } from './protocol.js';
import { encodeMeta, decodeMeta } from './utils.js';
import { PeerlinkError } from './errors.js';

// Metadados de mídia aguardando o stream correspondente (limite contra spam de MEDIA_INFO).
const MAX_PENDING_META = 32;
// Quanto esperar o MEDIA_INFO depois que o stream chegou.
const META_WAIT_MS = 2500;

export class MediaHandler {
  constructor(peerHandle) {
    this.peer = peerHandle;
    this.pendingMeta = new Map();
    this.activeStreams = new Set();
    this.waitingStreams = new Map(); // stream.id -> { stream, timer } aguardando MEDIA_INFO
  }

  sendMedia(stream, meta = {}) {
    // Mídia depende de MediaStream/getUserMedia do navegador; o wrtc do Node
    // não transmite áudio/vídeo de forma utilizável.
    if (this.peer.core.opts.env === 'node') {
      throw new PeerlinkError('UNSUPPORTED', 'sendMedia is only available in browsers');
    }
    if (!stream || typeof stream.getTracks !== 'function' || typeof stream.id !== 'string') {
      throw new TypeError('sendMedia expects a MediaStream');
    }
    if (this.peer.closed) throw new PeerlinkError('PEER_CLOSED', 'Peer closed');

    const streamId = stream.id;

    // 1. Envia os metadados (TOO_LARGE se passarem do limite)
    this.peer.sendRaw(TYPES.MEDIA_INFO, 0, 0, 0, encodeMeta({
      id: streamId,
      meta: meta
    }));

    // 2. Injeta o stream inteiro, o que forçará o disparo de um evento 'signal' para renegociação
    this.peer.peer.addStream(stream);

    // 3. Controlo de encerramento
    return {
      stream,
      stop: () => {
        stream.getTracks().forEach(track => track.stop());
        try { 
          this.peer.peer.removeStream(stream); 
        } catch (e) {}
      }
    };
  }

  handleMediaInfo(frame) {
    let data;
    try {
      data = decodeMeta(frame.payload);
      if (!data || typeof data.id !== 'string') throw new Error('invalid');
    } catch (e) {
      this.peer.core.emit('error', new PeerlinkError('PROTOCOL', 'Invalid MEDIA_INFO payload'));
      return;
    }
    // O stream já chegou e estava esperando os metadados: emite agora.
    const waiting = this.waitingStreams.get(data.id);
    if (waiting) {
      this._emit(data.id, data.meta);
      return;
    }
    if (this.pendingMeta.size >= MAX_PENDING_META) {
      // descarta o mais antigo (Map preserva a ordem de inserção)
      this.pendingMeta.delete(this.pendingMeta.keys().next().value);
    }
    this.pendingMeta.set(data.id, data.meta);
  }

  // MEDIA_INFO (DataChannel) e o stream (renegociação WebRTC) chegam por
  // caminhos diferentes, em qualquer ordem. Quem chegar por último dispara o
  // evento 'media'; sem metadados em META_WAIT_MS, emite com metadados genéricos.
  handleStream(stream) {
    if (this.peer.closed || this.activeStreams.has(stream.id)) return;
    this.activeStreams.add(stream.id);

    if (this.pendingMeta.has(stream.id)) {
      const meta = this.pendingMeta.get(stream.id);
      this.pendingMeta.delete(stream.id);
      this.peer.core.emit('media', this.peer, stream, meta);
      return;
    }
    const timer = setTimeout(() => this._emit(stream.id, { type: 'unknown' }), META_WAIT_MS);
    this.waitingStreams.set(stream.id, { stream, timer });
  }

  _emit(streamId, meta) {
    const waiting = this.waitingStreams.get(streamId);
    if (!waiting) return;
    clearTimeout(waiting.timer);
    this.waitingStreams.delete(streamId);
    if (this.peer.closed) return;
    this.peer.core.emit('media', this.peer, waiting.stream, meta);
  }

  destroy() {
    for (const { timer } of this.waitingStreams.values()) clearTimeout(timer);
    this.waitingStreams.clear();
    this.pendingMeta.clear();
    this.activeStreams.clear();
  }
}
