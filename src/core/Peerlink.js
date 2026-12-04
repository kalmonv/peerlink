import Emitter, { reportAsync } from './emitter.js';
import PeerHandle from './PeerHandle.js';
import { createTrackerClient } from './tracker.js';
import { randomHex, unrefTimer } from './utils.js';
import { PeerlinkError } from './errors.js';
import { MAX_PAYLOAD } from './protocol.js';
import { createDebug } from './debug.js';

export { PeerlinkError };

const debug = createDebug('core');

const MIN_CHUNK_SIZE = 1024;

// Enquanto não há nenhum peer, re-anuncia com backoff exponencial:
// 2 s, 4 s, 8 s, 16 s, 30 s e para — daí em diante vale o intervalo do próprio
// tracker (o cliente do bittorrent-tracker re-anuncia sozinho a cada ~30 s).
// Recomeça do início quando o último peer cai ou em requestMorePeers().
const ANNOUNCE_MIN_DELAY = 2000;
const ANNOUNCE_MAX_DELAY = 30000;
// Quanto requestMorePeers() espera pela resposta do tracker.
const REQUEST_PEERS_TIMEOUT = 2000;

function validateOptions(o) {
  const posInt = (v) => Number.isSafeInteger(v) && v > 0;
  if (!posInt(o.chunkSize) || o.chunkSize < MIN_CHUNK_SIZE || o.chunkSize > MAX_PAYLOAD) {
    throw new RangeError(`chunkSize must be an integer between ${MIN_CHUNK_SIZE} and ${MAX_PAYLOAD}`);
  }
  if (!posInt(o.maxMessageSize)) {
    throw new RangeError('maxMessageSize must be a positive integer');
  }
  const max = o.fileOptions.maxFileSize;
  if (max !== Infinity && !posInt(max)) {
    throw new RangeError('fileOptions.maxFileSize must be a positive integer or Infinity');
  }
  if (typeof o.fileOptions.verifyHash !== 'boolean') {
    throw new TypeError('fileOptions.verifyHash must be a boolean');
  }
  if (o.heartbeatInterval !== 0 && !posInt(o.heartbeatInterval)) {
    throw new RangeError('heartbeatInterval must be a positive integer (ms) or 0 to disable');
  }
  if (o.heartbeatInterval !== 0 && (!posInt(o.heartbeatTimeout) || o.heartbeatTimeout <= o.heartbeatInterval)) {
    throw new RangeError('heartbeatTimeout must be an integer (ms) greater than heartbeatInterval');
  }
  if (o.secret !== undefined && o.secret !== null) {
    if (typeof o.secret !== 'string' || o.secret.length === 0) {
      throw new TypeError('secret must be a non-empty string');
    }
    if (!o.cryptoAdapter || typeof o.cryptoAdapter.hmacSha256 !== 'function') {
      throw new TypeError('secret requires a cryptoAdapter with hmacSha256');
    }
  }
}

export default class Peerlink extends Emitter {
  constructor(opts = {}) {
    super();
    this.opts = {
      trackers: ['wss://tracker.openwebtorrent.com', 'wss://tracker.webtorrent.dev'],
      chunkSize: 16 * 1024,
      maxMessageSize: 16 * 1024 * 1024,
      heartbeatInterval: 5000,   // PING a cada 5 s (0 desliga o heartbeat)
      heartbeatTimeout: 15000,   // sem nenhum frame do peer por 15 s: conexão morta
      ...opts,
      fileOptions: {
        verifyHash: true,       // padrão de sendFile({ hash }) e verificação no receptor
        maxFileSize: Infinity,  // ofertas maiores são rejeitadas automaticamente
        ...opts.fileOptions
      }
    };
    validateOptions(this.opts);

    this.id = this.randomHex(20);
    this.peers = new Map();
    this.client = null;
    this.PeerHandle = PeerHandle;
    this._announceTimer = null;
    this._announceDelay = ANNOUNCE_MIN_DELAY;
    this._startTimer = null;
    this._startFinish = null;
    this._infoHash = null;
    this.destroyed = false;

    // Exceções em listeners do usuário (ou handlers async rejeitados) viram
    // 'error' com código LISTENER, em vez de derrubar a conexão que emitiu o evento.
    this.onListenerError = (err, evt) => this._reportListenerError(err, evt);
  }

  // Hex aleatório criptográfico (peerId, nonces do handshake).
  randomHex(bytes) {
    const a = this.opts.cryptoAdapter;
    return randomHex(bytes, a && a.randomBytes ? a.randomBytes : null);
  }

  _reportListenerError(err, evt) {
    if (evt === 'error' || this.listenerCount('error') === 0) {
      // O próprio listener de 'error' falhou, ou ninguém escuta: relança assíncrono.
      reportAsync(err);
      return;
    }
    const wrapped = new PeerlinkError('LISTENER', `Listener for "${evt}" threw: ${err && err.message ? err.message : err}`);
    wrapped.cause = err;
    wrapped.event = evt;
    this.emit('error', wrapped);
  }

  // Troca a sala. Se a instância já foi iniciada, re-anuncia na nova sala
  // (o mesmo que chamar start() de novo); as conexões existentes são mantidas.
  setIdentifier(str) {
    if (this.opts.identifier === str) return Promise.resolve();
    this.opts.identifier = str;
    if (this.client && !this.destroyed) return this.start();
    return Promise.resolve();
  }

  async start() {
    if (this.destroyed) throw new PeerlinkError('PEER_CLOSED', 'Instance destroyed');
    if (!this.opts.identifier) throw new Error('Identifier required');
    const cryptoAdp = this.opts.cryptoAdapter;
    // Com secret, a sala no tracker é derivada também do segredo: quem só conhece
    // o identifier não encontra o swarm, e o tracker não vê o identifier.
    const infoHashHex = this.opts.secret
      ? (await cryptoAdp.hmacSha256(this.opts.secret, 'peerlink-room|' + this.opts.identifier)).slice(0, 40)
      : await cryptoAdp.sha1(this.opts.identifier);
    // destroy() pode ter sido chamado durante o await
    if (this.destroyed) throw new PeerlinkError('PEER_CLOSED', 'Instance destroyed');
    this._finishStart();
    if (this.client) {
      try { this.client.destroy(); } catch (e) {}
    }
    this._infoHash = infoHashHex;
    debug('start: infoHash %s, trackers %o', infoHashHex.slice(0, 8), this.opts.trackers);

    return new Promise((resolve) => {
      this.client = createTrackerClient(this, infoHashHex, this.id);
      // Resolve no primeiro 'update' do tracker ou após 1,5 s; destroy() também resolve.
      this._startFinish = resolve;
      this.client.once('update', () => this._finishStart());
      this._startTimer = unrefTimer(setTimeout(() => this._finishStart(), 1500));
      this._kickAnnounce();
    });
  }

  _finishStart() {
    clearTimeout(this._startTimer);
    this._startTimer = null;
    const resolve = this._startFinish;
    this._startFinish = null;
    if (resolve) resolve();
  }

  // (Re)inicia o backoff de anúncios. Só agenda enquanto não houver peers.
  _kickAnnounce() {
    this._announceDelay = ANNOUNCE_MIN_DELAY;
    clearTimeout(this._announceTimer);
    this._announceTimer = null;
    this._scheduleAnnounce();
  }

  _scheduleAnnounce() {
    if (this.destroyed || !this.client || this.peers.size > 0) return;
    const delay = this._announceDelay;
    this._announceTimer = unrefTimer(setTimeout(() => {
      this._announceTimer = null;
      if (this.destroyed || !this.client || this.peers.size > 0) return;
      debug('announce (sem peers), próximo em até %d ms', Math.min(delay * 2, ANNOUNCE_MAX_DELAY));
      try { this.client.update(); } catch (e) {}
      if (delay >= ANNOUNCE_MAX_DELAY) return; // daqui em diante, o intervalo do tracker
      this._announceDelay = Math.min(delay * 2, ANNOUNCE_MAX_DELAY);
      this._scheduleAnnounce();
    }, delay));
  }

  // Chamado pelo PeerHandle quando um peer anunciado é removido.
  _onPeerRemoved() {
    if (this.peers.size === 0 && !this.destroyed) this._kickAnnounce();
  }

  destroy() {
    this.destroyed = true;
    this._finishStart();
    clearTimeout(this._announceTimer);
    this._announceTimer = null;

    const activePeers = Array.from(this.peers.values());
    for (const peer of activePeers) {
      try { peer.close(); } catch (e) {}
    }
    this.peers.clear();

    if (this.client) {
      try { this.client.destroy(); } catch (e) {}
      this.client = null;
    }
    this.removeAllListeners();
  }

  // Pede mais peers ao tracker agora. Resolve com o mapa de peers quando o
  // tracker responder (ou após REQUEST_PEERS_TIMEOUT). As conexões novas
  // continuam chegando depois, via 'peerconnect'.
  requestMorePeers() {
    return new Promise(resolve => {
      const client = this.client;
      if (!client || this.destroyed) return resolve(this.peers);
      let timer = null;
      const done = () => {
        clearTimeout(timer);
        if (client.removeListener) client.removeListener('update', done);
        else client.off('update', done);
        resolve(this.peers);
      };
      client.on('update', done);
      timer = unrefTimer(setTimeout(done, REQUEST_PEERS_TIMEOUT));
      try { client.update(); } catch (e) { done(); }
      this._kickAnnounce();
    });
  }

  send(peer, msg, opts) { return peer.msg.send(msg, opts); }
  sendFile(peer, source, opts) { return peer.files.sendFile(source, opts); }
  createStream(peer, meta) { return peer.streams.createStream(meta); }
  // Áudio/vídeo via renegociação WebRTC (apenas browser).
  sendMedia(peer, stream, meta) { return peer.media.sendMedia(stream, meta); }
}
