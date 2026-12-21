import Emitter, { reportAsync } from './emitter.js';
import PeerHandle from './PeerHandle.js';
import Swarm, { MAX_OFFERS } from './swarm.js';
import { randomHex, unrefTimer } from './utils.js';
import DialAttempt, { DEFAULT_DIAL_TIMEOUT } from './dial.js';
import { DEFAULT_ADDRESS_PERIOD, DEFAULT_ADDRESS_SKEW, directInfoHash, listenEpochs, nextListenChange, generateSecret } from './direct.js';
import { PeerlinkError } from './errors.js';
import { MAX_PAYLOAD } from './protocol.js';
import { createDebug } from './debug.js';
import TrackerSockets, { DEFAULT_TRACKER_RECONNECT } from './trackerSockets.js';
import RelayClient, { DEFAULT_RELAY } from './relay.js';
import RelayMessaging from './relayMessaging.js';
import RelayConnect from './relayConnect.js';
import RelayFallback from './relayFallback.js';
import { deriveRelayRoom, createRelayCipher } from './relayCrypto.js';
import { MAX_MESSAGE_SIZE as RELAY_MAX_MESSAGE_SIZE } from './relayFrames.js';

export { PeerlinkError };

const debug = createDebug('core');

const MIN_CHUNK_SIZE = 1024;

// Opção `id`: 20 bytes em hex (é o peerId anunciado no tracker).
const ID_RE = /^[0-9a-f]{40}$/i;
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
  const maxBlob = o.fileOptions.maxBlobSize;
  if (maxBlob !== Infinity && !posInt(maxBlob)) {
    throw new RangeError('fileOptions.maxBlobSize must be a positive integer or Infinity');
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
  if (!Number.isSafeInteger(o.offersWhenConnected) || o.offersWhenConnected < 0 || o.offersWhenConnected > MAX_OFFERS) {
    throw new RangeError(`offersWhenConnected must be an integer between 0 and ${MAX_OFFERS}`);
  }
  if (o.targetPeers !== Infinity && !posInt(o.targetPeers)) {
    throw new RangeError('targetPeers must be a positive integer or Infinity');
  }
  if (!posInt(o.addressPeriod)) {
    throw new RangeError('addressPeriod must be a positive integer (ms)');
  }
  if (!Number.isSafeInteger(o.addressSkew) || o.addressSkew < 0 || o.addressSkew * 2 >= o.addressPeriod) {
    throw new RangeError('addressSkew must be a non-negative integer (ms) smaller than half of addressPeriod');
  }
  if (o.id != null && (typeof o.id !== 'string' || !ID_RE.test(o.id))) {
    throw new TypeError('id must be a 40-character hex string (20 bytes)');
  }
  if (o.sdpTransform != null && typeof o.sdpTransform !== 'function') {
    throw new TypeError('sdpTransform must be a function (sdp, peer) => sdp');
  }
  const tr = o.trackerReconnect;
  if (!tr || typeof tr !== 'object') {
    throw new TypeError('trackerReconnect must be an object { min, max, timeout }');
  }
  if (!posInt(tr.min) || !posInt(tr.max) || tr.max < tr.min) {
    throw new RangeError('trackerReconnect.min and .max must be positive integers (ms), with max >= min');
  }
  if (tr.timeout !== 0 && !posInt(tr.timeout)) {
    throw new RangeError('trackerReconnect.timeout must be a positive integer (ms) or 0 to disable');
  }
  if (o.secret !== undefined && o.secret !== null) {
    if (typeof o.secret !== 'string' || o.secret.length === 0) {
      throw new TypeError('secret must be a non-empty string');
    }
    if (!o.cryptoAdapter || typeof o.cryptoAdapter.hmacSha256 !== 'function') {
      throw new TypeError('secret requires a cryptoAdapter with hmacSha256');
    }
  }
  if (o.relay) validateRelayOptions(o.relay, o);
}

function validateRelayOptions(r, o) {
  const posInt = (v) => Number.isSafeInteger(v) && v > 0;
  if (!Array.isArray(r.urls) || r.urls.length === 0 ||
      !r.urls.every((u) => typeof u === 'string' && /^wss?:\/\/./i.test(u))) {
    throw new TypeError('relay.urls must be a non-empty array of ws:// or wss:// URLs');
  }
  if (r.fallback !== 'none' && r.fallback !== 'room') {
    throw new TypeError("relay.fallback must be 'none' or 'room'");
  }
  if (typeof r.acceptConnections !== 'boolean') {
    throw new TypeError('relay.acceptConnections must be a boolean');
  }
  if (typeof r.presence !== 'boolean') throw new TypeError('relay.presence must be a boolean');
  if (typeof r.syncClock !== 'boolean') throw new TypeError('relay.syncClock must be a boolean');
  if (!posInt(r.maxMessageSize) || r.maxMessageSize > RELAY_MAX_MESSAGE_SIZE) {
    throw new RangeError(`relay.maxMessageSize must be an integer between 1 and ${RELAY_MAX_MESSAGE_SIZE}`);
  }
  if (!posInt(r.replayWindow)) {
    throw new RangeError('relay.replayWindow must be a positive integer (ms)');
  }
  if (!posInt(r.seenTtl) || r.seenTtl < 2 * r.replayWindow) {
    throw new RangeError('relay.seenTtl must be an integer (ms) of at least 2 × relay.replayWindow');
  }
  const rc = r.reconnect;
  if (!rc || !posInt(rc.min) || !posInt(rc.max) || rc.max < rc.min) {
    throw new RangeError('relay.reconnect.min and .max must be positive integers (ms), with max >= min');
  }
  const a = o.cryptoAdapter;
  const need = o.secret ? ['hmacSha256', 'hkdfSha256', 'aesGcmKey', 'aesGcmSeal', 'aesGcmOpen'] : ['sha1'];
  for (const fn of need) {
    if (!a || typeof a[fn] !== 'function') throw new TypeError(`relay requires a cryptoAdapter with ${fn}`);
  }
}

// Opção `relay` com os padrões (null sem relay).
function relayOptions(r) {
  if (r == null || r === false) return null;
  if (typeof r !== 'object') throw new TypeError('relay must be an object { urls, ... }');
  return {
    ...DEFAULT_RELAY,
    ...r,
    urls: Array.isArray(r.urls) ? r.urls.slice() : r.urls,
    reconnect: { ...DEFAULT_RELAY.reconnect, ...r.reconnect }
  };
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
      offersWhenConnected: 2,    // ofertas por anúncio/tracker quando já há peers (0 a 5)
      targetPeers: Infinity,     // com tantos peers, anuncia sem ofertas (ex.: 1 numa DM)
      addressPeriod: DEFAULT_ADDRESS_PERIOD, // modo direto: o endereço muda a cada 24 h
      addressSkew: DEFAULT_ADDRESS_SKEW,     // ...e perto da virada vale também o vizinho (15 min)
      ...opts,
      fileOptions: {
        verifyHash: true,       // padrão de sendFile({ hash }) e verificação no receptor
        maxFileSize: Infinity,  // ofertas maiores são rejeitadas automaticamente
        maxBlobSize: 512 * 1024 * 1024, // incoming.blob() acima disso: TOO_LARGE (use saveTo)
        ...opts.fileOptions
      },
      // Reconexão do WebSocket com os trackers: espera começa em min e dobra
      // até max (ms); anúncio sem resposta em timeout = socket morto (0 desliga).
      trackerReconnect: {
        ...DEFAULT_TRACKER_RECONNECT,
        ...opts.trackerReconnect
      },
      // Servidor relay (servidor.md): com ele, a sala é a do relay e o tracker
      // não é usado para ela.
      relay: relayOptions(opts.relay)
    };
    validateOptions(this.opts);

    // Id da instância: o peerId no tracker e o id declarado no HELLO.
    // Aleatório por padrão; fixo com a opção `id` (ex.: derivado da chave
    // pública do usuário, para o modo direto). Não é uma prova de identidade.
    this.id = this.opts.id != null ? this.opts.id.toLowerCase() : this.randomHex(20);
    this.peers = new Map();
    this.PeerHandle = PeerHandle;
    this._startTimer = null;
    this._startFinish = null;
    // O swarm da sala (start()/identifier): cliente do tracker, contagem,
    // backoff e política de ofertas (ver swarm.js). Existe desde já, ainda sem
    // infoHash; start() entra no swarm.
    this._room = new Swarm(this, { mode: 'room', secret: () => this.opts.secret });
    this._roomWanted = false; // start() foi chamado: resume() volta para a sala
    // Modo direto: escuta no endereço secreto (listen()). { secret, swarms: Map<época, Swarm>, timer }
    this._listen = null;
    this._listenSync = Promise.resolve();
    // Modo direto: tentativas de dial() em andamento, por segredo + expectId.
    this._dials = new Map();
    // Todas as conexões vivas, inclusive as que ainda estão no handshake (fora
    // de `peers`): pause()/destroy() precisam fechar essas também.
    this._handles = new Set();
    this.paused = false;
    this.destroyed = false;
    // Sockets dos trackers: backoff de reconexão, eventos online/visibilitychange
    // e reconnect() (ver trackerSockets.js).
    this._trackerSockets = new TrackerSockets(this);
    // Cliente do relay (null sem a opção). A sala e a cifra são derivadas no start().
    this._relay = this.opts.relay ? new RelayClient(this, this.opts.relay) : null;
    this._relayCipher = null;
    this._relayMsg = this._relay ? new RelayMessaging(this, this._relay) : null;
    // connectTo: conexões WebRTC sinalizadas pelo relay.
    this._relayConnect = this._relayMsg ? new RelayConnect(this, this._relayMsg) : null;
    if (this._relayConnect) {
      this._relayMsg.onSignal = (from, msg) => this._relayConnect.onSignal(from, msg);
      this._relayMsg.onSignalAbsent = (peerId) => this._relayConnect.onAbsent(peerId);
    }
    // Modo degradado (relay.fallback: 'room'): sem relay, volta ao tracker.
    this._relayFallback = this._relay ? new RelayFallback(this) : null;
    if (this._relayFallback) {
      this._relay.onUp = () => this._relayFallback.relayUp();
      this._relay.onDown = () => this._relayFallback.relayDown();
    }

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
  // Pausada, só guarda a sala nova: resume() entra nela.
  setIdentifier(str) {
    if (this.opts.identifier === str) return Promise.resolve();
    this.opts.identifier = str;
    const inRoom = this._relay ? this._relay.active : !!this.client;
    if (inRoom && !this.destroyed) return this.start();
    return Promise.resolve();
  }

  // true enquanto há um relay conectado e na sala.
  get relayConnected() {
    return !!this._relay && this._relay.connected;
  }

  // Hora do servidor relay menos a local, medida no último joined (ms; positiva: o
  // relógio local está atrasado), ou null sem relay ou com um servidor que não informa a hora.
  get relayClockOffset() {
    return this._relayMsg ? this._relayMsg.clockOffset : null;
  }

  // Ids de quem está na sala do relay (cópia), com relay.presence ligado.
  get relayPeers() {
    return new Set(this._relay ? this._relay.peers : []);
  }

  // Cliente do tracker da sala (null fora dela). Mantido como propriedade da
  // instância por compatibilidade (diagnóstico, testes).
  get client() { return this._room.client; }
  set client(c) { this._room.client = c; }

  async start() {
    if (this.destroyed) throw new PeerlinkError('PEER_CLOSED', 'Instance destroyed');
    if (!this.opts.identifier) throw new Error('Identifier required');
    // start() numa instância pausada é o mesmo que resume(): volta a escutar também.
    const wasPaused = this.paused;
    this.paused = false;
    this._roomWanted = true;
    if (wasPaused && this._listen) this._syncListen();
    if (this._relay) return this._startRelay();
    const infoHashHex = await this._roomInfoHash();
    // destroy() pode ter sido chamado durante o await
    if (this.destroyed) throw new PeerlinkError('PEER_CLOSED', 'Instance destroyed');
    // ...ou pause(): fica pausada, sem entrar na sala
    if (this.paused) return;
    this._finishStart();
    debug('start: infoHash %s, trackers %o', infoHashHex.slice(0, 8), this.opts.trackers);

    return new Promise((resolve) => {
      // Resolve no primeiro 'update' do tracker ou após 1,5 s; destroy() também resolve.
      this._startFinish = resolve;
      const client = this._room.start(infoHashHex);
      client.once('update', () => this._finishStart());
      this._startTimer = unrefTimer(setTimeout(() => this._finishStart(), 1500));
    });
  }

  // start() com relay: entra na sala do relay (o tracker não é usado para a
  // sala). Resolve quando estiver na sala ou após 1,5 s, como com o tracker;
  // sem servidor, a reconexão continua e 'relayconnect' avisa quando entrar.
  async _startRelay() {
    const { identifier, secret, cryptoAdapter } = this.opts;
    const room = await deriveRelayRoom(cryptoAdapter, identifier, secret);
    const cipher = await createRelayCipher(cryptoAdapter, { identifier, secret, room });
    if (this.destroyed) throw new PeerlinkError('PEER_CLOSED', 'Instance destroyed');
    if (this.paused) return;
    // setIdentifier() durante o await: o start() mais recente é quem vale.
    if (this.opts.identifier !== identifier) return;
    this._finishStart();
    this._relayCipher = cipher;
    debug('start: relay room %s, urls %o', room.slice(0, 8), this.opts.relay.urls);
    if (!this._relayPeersWarned) {
      this._relayPeersWarned = true;
      debug('aviso: com relay, `peers` lista só as conexões WebRTC abertas (connectTo, listen, dial), não a sala; use broadcast() para falar com a sala');
    }
    return new Promise((resolve) => {
      this._startFinish = resolve;
      this._relay.start(room).then(() => this._finishStart());
      // Sem relay na sala: o modo degradado (se ligado) entra no tracker depois da espera.
      if (!this._relay.connected) this._relayFallback.relayDown();
      // Troca de sala durante o modo degradado: o tracker passa para a sala nova.
      this._relayFallback.refresh();
      this._startTimer = unrefTimer(setTimeout(() => this._finishStart(), 1500));
    });
  }

  // infoHash da sala no tracker. Com secret, é derivado também do segredo: quem
  // só conhece o identifier não encontra o swarm, e o tracker não vê o identifier.
  async _roomInfoHash() {
    const cryptoAdp = this.opts.cryptoAdapter;
    return this.opts.secret
      ? (await cryptoAdp.hmacSha256(this.opts.secret, 'peerlink-room|' + this.opts.identifier)).slice(0, 40)
      : cryptoAdp.sha1(this.opts.identifier);
  }

  _finishStart() {
    clearTimeout(this._startTimer);
    this._startTimer = null;
    const resolve = this._startFinish;
    this._startFinish = null;
    if (resolve) resolve();
  }

  // Chamado pelo PeerHandle quando um peer anunciado é removido: avisa o
  // swarm por onde ele chegou.
  _onPeerRemoved(peer) {
    if (peer && peer.id) this._room.members.delete(peer.id);
    if (this.destroyed || this.paused) return;
    const swarm = (peer && peer._swarm) || this._room;
    swarm.onPeerRemoved();
  }

  // --- Modo direto: escuta -----------------------------------------------------

  // Segredo de contato novo (32 bytes aleatórios em hex). Quem o recebe pode
  // discar para quem escuta com ele.
  static generateSecret() {
    return generateSecret();
  }

  get listening() {
    return !!this._listen;
  }

  // Fica encontrável no endereço secreto derivado de `secret` (ver direct.js):
  // anuncia sem ofertas e só responde a quem discar. O endereço muda a cada
  // addressPeriod; perto da virada, anuncia nos dois. Com outro segredo,
  // substitui a escuta anterior. Resolve quando os anúncios começam.
  async listen({ secret } = {}) {
    if (this.destroyed) throw new PeerlinkError('PEER_CLOSED', 'Instance destroyed');
    if (typeof secret !== 'string' || secret.length === 0) {
      throw new TypeError('listen requires a non-empty secret');
    }
    const a = this.opts.cryptoAdapter;
    if (!a || typeof a.hmacSha256 !== 'function') {
      throw new TypeError('listen requires a cryptoAdapter with hmacSha256');
    }
    if (!this._listen || this._listen.secret !== secret) {
      this.unlisten();
      this._listen = { secret, swarms: new Map(), timer: null };
      debug('listen');
    }
    return this._syncListen();
  }

  // Deixa de ser encontrável: sai dos endereços (avisando o tracker). As
  // conexões já abertas continuam.
  unlisten() {
    const l = this._listen;
    if (!l) return;
    this._listen = null;
    this._stopListen(l);
    debug('unlisten');
  }

  _stopListen(l) {
    clearTimeout(l.timer);
    l.timer = null;
    for (const swarm of l.swarms.values()) swarm.stop();
    l.swarms.clear();
  }

  // Ajusta os swarms de escuta às épocas atuais e agenda a próxima mudança.
  // Serializado: uma rotação nunca corre junto com outra.
  _syncListen() {
    this._listenSync = this._listenSync.then(() => this._doSyncListen(), () => this._doSyncListen());
    return this._listenSync;
  }

  async _doSyncListen() {
    const l = this._listen;
    if (!l || this.destroyed || this.paused) return;
    clearTimeout(l.timer);
    l.timer = null;
    const { addressPeriod: period, addressSkew: skew } = this.opts;
    const wanted = listenEpochs(Date.now(), period, skew);
    for (const [epoch, swarm] of l.swarms) {
      if (!wanted.includes(epoch)) {
        swarm.stop();
        l.swarms.delete(epoch);
      }
    }
    for (const epoch of wanted) {
      if (l.swarms.has(epoch)) continue;
      const infoHash = await directInfoHash(this.opts.cryptoAdapter, l.secret, epoch);
      if (this._listen !== l || this.destroyed || this.paused) return;
      const swarm = new Swarm(this, { mode: 'listen', secret: l.secret });
      l.swarms.set(epoch, swarm);
      swarm.start(infoHash);
    }
    debug('escutando nas épocas %o', wanted);
    const now = Date.now();
    l.timer = unrefTimer(setTimeout(() => this._syncListen(), Math.max(0, nextListenChange(now, period, skew) - now)));
  }

  // --- Modo direto: discagem --------------------------------------------------

  // Conecta a quem escuta (listen()) com `secret`. Resolve com o PeerHandle
  // (peer.source === 'dial'; também sai 'peerconnect'). O primeiro anúncio no
  // endereço secreto vai sem ofertas: só oferta se houver alguém lá.
  // expectId: só aceita esse id (outros que respondam são desconectados e a
  // tentativa continua); com uma conexão viva a ele, resolve com ela na hora.
  // O id é declarado, não provado: a identidade é coisa do app.
  // timeout (ms, padrão 30 s; Infinity = sem limite) → TIMEOUT; signal → ABORTED.
  // Chamadas com o mesmo segredo e expectId compartilham a tentativa.
  async dial({ secret, expectId = null, timeout = DEFAULT_DIAL_TIMEOUT, signal = null } = {}) {
    if (this.destroyed) throw new PeerlinkError('PEER_CLOSED', 'Instance destroyed');
    if (this.paused) throw new PeerlinkError('PEER_CLOSED', 'Instance paused');
    if (typeof secret !== 'string' || secret.length === 0) {
      throw new TypeError('dial requires a non-empty secret');
    }
    if (expectId != null && (typeof expectId !== 'string' || !ID_RE.test(expectId))) {
      throw new TypeError('expectId must be 40 hex characters');
    }
    if (timeout !== Infinity && !(Number.isSafeInteger(timeout) && timeout > 0)) {
      throw new RangeError('timeout must be a positive integer (ms) or Infinity');
    }
    const a = this.opts.cryptoAdapter;
    if (!a || typeof a.hmacSha256 !== 'function') {
      throw new TypeError('dial requires a cryptoAdapter with hmacSha256');
    }
    if (signal && signal.aborted) throw new PeerlinkError('ABORTED', 'Dial aborted');
    const id = expectId ? expectId.toLowerCase() : null;
    if (id) {
      const existing = this.peers.get(id);
      if (existing && existing.isAlive()) return existing;
    }
    const key = secret + '|' + (id || '');
    let attempt = this._dials.get(key);
    if (!attempt) {
      attempt = new DialAttempt(this, {
        secret,
        expectId: id,
        onEnd: (done) => { if (this._dials.get(key) === done) this._dials.delete(key); }
      });
      this._dials.set(key, attempt);
      attempt.start();
    }
    return attempt.wait({ timeout, signal });
  }

  // Sai da sala sem destruir a instância: fecha todas as conexões (os peers
  // recebem 'peerclose' e transferências em andamento falham com PEER_CLOSED),
  // avisa o tracker (evento 'stopped') e para os anúncios. Nada é gasto
  // enquanto pausada: sem ofertas, conexões nem heartbeat. Listeners e opções
  // são mantidos; resume() (ou start()) volta para a sala.
  // Enquanto pausada a instância também não é encontrada: quem quiser falar
  // com ela precisa esperar o resume().
  pause() {
    if (this.destroyed || this.paused) return;
    this.paused = true;
    debug('pause');
    this._leave();
  }

  // Volta para a sala depois de pause(). Resolve como start(). Sem efeito
  // (resolve na hora) se a instância não está pausada.
  resume() {
    if (this.destroyed) return Promise.reject(new PeerlinkError('PEER_CLOSED', 'Instance destroyed'));
    if (!this.paused) return Promise.resolve();
    debug('resume');
    this.paused = false;
    const tasks = [];
    if (this._roomWanted) tasks.push(this.start());
    if (this._listen) tasks.push(this._syncListen());
    return Promise.all(tasks).then(() => {});
  }

  // Fecha conexões, timers e o cliente do tracker (comum a pause e destroy).
  _leave() {
    this._finishStart();

    // Discagens em andamento falham (e saem dos seus endereços).
    const reason = this.destroyed ? 'Instance destroyed' : 'Instance paused';
    for (const attempt of [...this._dials.values()]) attempt.fail(new PeerlinkError('PEER_CLOSED', reason));
    this._dials.clear();
    if (this._relayConnect) this._relayConnect.failAll(new PeerlinkError('PEER_CLOSED', reason));

    // Inclui conexões ainda no handshake, que não estão em `peers`.
    const handles = new Set([...this._handles, ...this.peers.values()]);
    const closeReason = this.destroyed ? 'destroyed' : 'paused';
    for (const peer of handles) {
      try {
        if (typeof peer._close === 'function') peer._close(closeReason);
        else peer.close();
      } catch (e) {}
    }
    this._handles.clear();
    this.peers.clear();

    this._room.stop();
    if (this._relayFallback) this._relayFallback.stop();
    if (this._relay) this._relay.stop();
    // A escuta é desfeita, mas a configuração fica: resume() volta a ouvir.
    if (this._listen) this._stopListen(this._listen);
  }

  destroy() {
    this.destroyed = true;
    this._leave();
    this._trackerSockets.releaseAll();
    this.removeAllListeners();
  }

  // Reconecta agora os trackers caídos, zerando o backoff deles, e anuncia
  // (sem peers, reinicia o backoff de anúncios). Os trackers conectados não
  // são tocados; os que estão calados há mais de trackerReconnect.timeout
  // recebem um anúncio, e sem resposta o socket é reciclado. Sem efeito
  // pausada ou destruída. No browser, 'online' e a volta à aba são tratados
  // sozinhos, uma vez por processo (ver wakeAll em trackerSockets.js).
  reconnect() {
    if (this.destroyed || this.paused) return;
    this._trackerSockets.reconnect();
    if (this._relay) this._relay.reconnect();
  }

  // Pede mais peers ao tracker agora. Resolve com o mapa de peers quando o
  // tracker responder (ou após REQUEST_PEERS_TIMEOUT). As conexões novas
  // continuam chegando depois, via 'peerconnect'.
  requestMorePeers() {
    return new Promise(resolve => {
      const client = this._room.client;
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
      // Pedido explícito: oferta o máximo, ignorando targetPeers e a contagem.
      try { this._room.update({ force: true }); } catch (e) { done(); }
      this._room.kickAnnounce();
    });
  }

  // --- Relay: mensagens para a sala e para um peer ----------------------------

  _requireRelay() {
    if (!this._relayMsg) throw new PeerlinkError('RELAY_FAILED', 'The relay option is not set');
    if (this.destroyed) throw new PeerlinkError('PEER_CLOSED', 'Instance destroyed');
  }

  // Envia para a sala (ou para quem assina `topic`). Resolve quando sai para o
  // servidor, não quando chega. Sem relay conectado: RELAY_FAILED.
  async broadcast(data, opts) {
    this._requireRelay();
    return this._relayMsg.broadcast(data, opts);
  }

  // Mensagem pequena para um peer, pelo relay. Resolve no envio; se o peer não
  // estiver na sala, o servidor avisa depois ('relaywarning' com UNREACHABLE).
  async sendTo(peerId, data) {
    this._requireRelay();
    return this._relayMsg.sendTo(peerId, data);
  }

  // Assina um tópico (por nome). Vale até unsubscribe(), inclusive depois de
  // quedas, pause/resume e troca de sala. A sala inteira ('') é sempre assinada.
  subscribe(topic) {
    this._requireRelay();
    this._relayMsg.subscribe(topic);
  }

  unsubscribe(topic) {
    this._requireRelay();
    this._relayMsg.unsubscribe(topic);
  }

  // Abre uma conexão WebRTC com um peer da sala, sinalizada pelo relay. Com uma
  // conexão viva a ele (de qualquer origem), resolve com ela. Chamadas para o
  // mesmo peer compartilham a tentativa. timeout (ms, padrão 30 s; Infinity =
  // sem limite) → TIMEOUT; signal → ABORTED; peer fora da sala → UNREACHABLE;
  // peer com acceptConnections: false → REJECTED.
  async connectTo(peerId, opts) {
    this._requireRelay();
    if (this.paused) throw new PeerlinkError('PEER_CLOSED', 'Instance paused');
    return this._relayConnect.connectTo(peerId, opts);
  }

  send(peer, msg, opts) { return peer.msg.send(msg, opts); }
  sendFile(peer, source, opts) { return peer.files.sendFile(source, opts); }
  createStream(peer, meta) { return peer.streams.createStream(meta); }
  // Áudio/vídeo via renegociação WebRTC (apenas browser).
  sendMedia(peer, stream, meta) { return peer.media.sendMedia(stream, meta); }
}
