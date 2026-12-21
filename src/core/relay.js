import { PeerlinkError } from './errors.js';
import { unrefTimer } from './utils.js';
import { createDebug } from './debug.js';
import { RELAY_PROTOCOL_VERSION, MAX_MESSAGE_SIZE, ID_BYTES, isHexId } from './relayFrames.js';

const debug = createDebug('relay');

// Conexão com o servidor relay (servidor.md). Uma por instância: um WebSocket
// com uma URL por vez, `join` na sala, reconexão com sorteio e batimento.
// Mensagens de conteúdo (pub, to, signal) ficam com quem usa o cliente:
// onFrame recebe os frames binários e onServerError os erros que não são do join.

export const DEFAULT_RELAY = Object.freeze({
  fallback: 'none',
  acceptConnections: true,
  presence: false,
  maxMessageSize: MAX_MESSAGE_SIZE,
  replayWindow: 60000,
  seenTtl: 180000,
  syncClock: true,
  reconnect: Object.freeze({ min: 1000, max: 30000 })
});

// Sem `joined` neste tempo depois de abrir o socket (ou de criá-lo): tentativa falha.
export const RELAY_JOIN_TIMEOUT = 10000;
// Socket calado por este tempo: manda um ping. Sem nada de volta em
// RELAY_PING_TIMEOUT, o socket é dado como morto (zumbi) e reconectado.
export const RELAY_PING_INTERVAL = 25000;
export const RELAY_PING_TIMEOUT = 10000;

// Espera antes de uma tentativa. failures = tentativas seguidas que falharam
// desde o último `joined`. A primeira (0) sorteia entre 0 e min: depois de uma
// queda do servidor, a sala inteira não volta no mesmo instante. As seguintes
// sorteiam entre min e um teto que dobra até max.
export function relayReconnectDelay(failures, min, max, rand = Math.random) {
  if (failures <= 0) return Math.round(rand() * min);
  const cap = Math.min(max, min * 2 ** Math.min(failures, 30));
  return Math.round(min + rand() * (cap - min));
}

const relayError = (message, cause) => {
  const err = new PeerlinkError('RELAY_FAILED', message);
  if (cause) err.cause = cause;
  return err;
};

// Estados: idle (parado), connecting (socket abrindo), joining (join enviado),
// joined (na sala), waiting (esperando o timer de reconexão).
export default class RelayClient {
  constructor(core, opts) {
    this.core = core;
    this.opts = opts;
    this.urls = opts.urls.slice();
    this.urlIndex = 0;
    this.state = 'idle';
    this.ws = null;
    this.url = null;
    this.room = null;
    this.failures = 0;
    // Token de posse do peerId no servidor (servidor.md, 6.4): aleatório por instância.
    this.token = core.randomHex(32);
    this._retryTimer = null;
    this._joinTimer = null;
    this._pingTimer = null;
    this._pongTimer = null;
    this._joinedWaiters = [];
    this._joinedAt = 0;
    // Relógio local (trocável nos testes, para imitar um aparelho com a hora errada).
    this.now = () => Date.now();
    this.pingInterval = RELAY_PING_INTERVAL;
    this.pingTimeout = RELAY_PING_TIMEOUT;
    this.joinTimeout = RELAY_JOIN_TIMEOUT;
    this.rand = Math.random;
    // Ganchos de quem usa o cliente: frames e erros (mensagens), entrada na
    // sala (tópicos) e subida/queda (modo degradado).
    this.onFrame = null;
    this.onUp = null;
    this.onDown = null;
    this.onServerError = null;
    this.onJoined = null;
    this.onSocketClosed = null;
    // Quem está na sala, segundo o servidor (só com relay.presence).
    this.peers = new Set();
    this._newSocket = false;
    this._onOnline = () => this._wake('online');
    this._onVisibility = () => {
      if (globalThis.document && globalThis.document.visibilityState === 'visible') this._wake('visible');
    };
  }

  get active() { return this.room !== null; }
  get connected() { return this.state === 'joined'; }

  // Entra (ou troca para) a sala `room`. Resolve quando estiver na sala; não
  // rejeita (falhas viram 'relaywarning' e a reconexão continua).
  start(room) {
    const changed = this.room !== room;
    const wasActive = this.active;
    this.room = room;
    if (!wasActive) this._watchGlobal(true);
    if (this.state === 'joined' || this.state === 'joining') {
      if (changed) {
        // Troca de sala no mesmo socket: o servidor sai da anterior no novo join.
        if (this.state === 'joined') this._emitDisconnect();
        this._sendJoin();
      }
    } else if (this.state === 'connecting') {
      // O join sai no open, já com a sala nova.
    } else {
      this._clearRetry();
      this._connect();
    }
    return this.whenJoined();
  }

  whenJoined() {
    if (this.state === 'joined') return Promise.resolve();
    return new Promise((resolve) => this._joinedWaiters.push(resolve));
  }

  // Sai da sala e fecha o socket. Sem reconexão até o próximo start().
  stop() {
    if (!this.active && this.state === 'idle') return;
    const wasJoined = this.state === 'joined';
    this.room = null;
    this._watchGlobal(false);
    this._clearRetry();
    if (wasJoined) this.sendJson({ type: 'leave' });
    this._closeSocket();
    this.state = 'idle';
    this.failures = 0;
    if (wasJoined) this._emitDisconnect();
    this._resolveWaiters();
  }

  // Reconecta agora, zerando o backoff, se está esperando. Conectado, confere
  // o socket com um ping. Sem efeito parado.
  reconnect() {
    if (!this.active) return;
    if (this.state === 'waiting') {
      this._clearRetry();
      this.failures = 0;
      this._connect();
    } else if (this.state === 'joined') {
      this._probe();
    }
  }

  sendJson(obj) {
    const ws = this.ws;
    if (!ws || ws.readyState !== 1) return false;
    try {
      ws.send(JSON.stringify(obj));
      return true;
    } catch (e) {
      return false;
    }
  }

  // Frame binário (pub, to, signal). Só com a sala aberta.
  sendBinary(u8) {
    if (this.state !== 'joined') return false;
    try {
      this.ws.send(u8);
      return true;
    } catch (e) {
      return false;
    }
  }

  get bufferedAmount() {
    return this.ws ? this.ws.bufferedAmount || 0 : 0;
  }

  // ---- internos ----

  _WebSocket() {
    const W = this.core.opts.WebSocket || globalThis.WebSocket;
    if (typeof W !== 'function') throw relayError('No WebSocket implementation available');
    return W;
  }

  _connect() {
    if (!this.active) return;
    const url = this.urls[this.urlIndex % this.urls.length];
    this.url = url;
    this.state = 'connecting';
    debug('conectando a %s', url);
    let ws;
    try {
      ws = new (this._WebSocket())(url);
    } catch (e) {
      this._fail(relayError(`Relay connection failed: ${url}`, e));
      return;
    }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this._newSocket = true;
    this._joinTimer = unrefTimer(setTimeout(() => {
      if (this.ws === ws) this._fail(relayError(`Relay did not answer in ${this.joinTimeout} ms: ${url}`));
    }, this.joinTimeout));
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this._sendJoin();
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      this._onMessage(ev.data);
    };
    ws.onerror = () => {};
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this._onClose(ev && ev.code);
    };
  }

  _sendJoin() {
    this.state = 'joining';
    this._joinSentAt = this.now();
    this.sendJson({ type: 'join', v: RELAY_PROTOCOL_VERSION, room: this.room, peerId: this.core.id, token: this.token, ...(this.opts.presence && { presence: true }) });
  }

  _onMessage(data) {
    this._alive();
    if (typeof data !== 'string') {
      if (this.state === 'joined' && this.onFrame) this.onFrame(new Uint8Array(data));
      return;
    }
    let msg;
    try {
      msg = JSON.parse(data);
    } catch (e) {
      debug('JSON inválido do relay');
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    switch (msg.type) {
      case 'joined':
        if (this.state === 'joining' && msg.peerId === this.core.id) this._joined(msg.limits, msg.now);
        return;
      case 'presence':
        if (this.state === 'joined' && this.opts.presence) this._onPresence(msg);
        return;
      case 'pong':
        return;
      case 'erro':
        if (msg.ref === 'join') {
          this._fail(relayError(`Relay refused to join: ${msg.motivo}`), { keepUrl: msg.motivo !== 'versao' });
        } else if (this.onServerError) {
          this.onServerError(msg);
        } else {
          debug('erro do relay: %s (%s)', msg.motivo, msg.ref);
        }
        return;
      default:
        debug('mensagem desconhecida do relay: %s', msg.type);
    }
  }

  _joined(limits, serverNow) {
    // Relógio: a hora do servidor contra o meio do caminho do join (erro de até metade da ida e volta).
    const at = this.now();
    const clock = Number.isFinite(serverNow) && this._joinSentAt
      ? { offset: Math.round(serverNow - (this._joinSentAt + at) / 2), rtt: at - this._joinSentAt }
      : null;
    clearTimeout(this._joinTimer);
    this._joinTimer = null;
    this.state = 'joined';
    this.failures = 0;
    this._joinedAt = Date.now();
    debug('na sala do relay %s', this.url);
    this._schedulePing();
    // Os limites do servidor são por socket: trocar de sala no mesmo não os zera.
    const newSocket = this._newSocket;
    this._newSocket = false;
    if (this.onJoined) this.onJoined({ newSocket, limits: limits && typeof limits === 'object' ? limits : null, clock });
    if (this.onUp) this.onUp();
    this.core.emit('relayconnect', this.url);
    this._resolveWaiters();
  }

  // Presença (servidor.md, 5.6): a lista inteira ({ full, peers }) ou só as
  // mudanças ({ in, out }). Repetições não geram evento.
  _onPresence(msg) {
    const ids = (list) => (Array.isArray(list) ? list : []).filter((id) => isHexId(id, ID_BYTES) && id !== this.core.id);
    let joined = ids(msg.in);
    let left = ids(msg.out);
    if (msg.full === true) {
      joined = ids(msg.peers);
      const inside = new Set(joined);
      left = [...this.peers].filter((id) => !inside.has(id));
    }
    left = left.filter((id) => this.peers.delete(id));
    joined = joined.filter((id) => !this.peers.has(id) && this.peers.add(id));
    // Só depois de aplicar tudo: quem ouve já vê a lista pronta.
    for (const id of left) this.core.emit('relayleave', id);
    for (const id of joined) this.core.emit('relayjoin', id);
  }

  _resolveWaiters() {
    const waiters = this._joinedWaiters;
    this._joinedWaiters = [];
    for (const w of waiters) w();
  }

  // Tentativa que falhou antes ou durante o join. keepUrl: o servidor
  // respondeu mas recusou por algo passageiro (peer-em-uso, sala-cheia...),
  // então vale tentar a mesma URL; senão, passa para a próxima.
  _fail(err, { keepUrl = false } = {}) {
    debug('falha: %s', err.message);
    this.core.emit('relaywarning', err);
    this._closeSocket();
    this.failures++;
    if (this.onDown) this.onDown();
    if (!keepUrl) this.urlIndex = (this.urlIndex + 1) % this.urls.length;
    this._scheduleRetry();
  }

  _onClose(code) {
    const wasJoined = this.state === 'joined';
    const url = this.url;
    this._closeSocket();
    if (wasJoined) {
      // Queda de uma sessão que funcionava: tenta de novo a mesma URL, logo.
      debug('relay caiu (%s): %s', code, url);
      this._emitDisconnect(url);
      this.failures = 0;
      if (this.onDown) this.onDown();
      this._scheduleRetry();
    } else if (this.active) {
      this._fail(relayError(`Relay connection closed before joining (${code}): ${url}`));
    }
  }

  _scheduleRetry() {
    if (!this.active) {
      this.state = 'idle';
      return;
    }
    this.state = 'waiting';
    const { min, max } = this.opts.reconnect;
    const delay = relayReconnectDelay(this.failures, min, max, this.rand);
    debug('nova tentativa em %d ms', delay);
    this._retryTimer = unrefTimer(setTimeout(() => {
      this._retryTimer = null;
      this._connect();
    }, delay));
  }

  _clearRetry() {
    clearTimeout(this._retryTimer);
    this._retryTimer = null;
  }

  _emitDisconnect(url = this.url) {
    this.peers.clear();
    this.core.emit('relaydisconnect', url);
  }

  _closeSocket() {
    clearTimeout(this._joinTimer);
    clearTimeout(this._pingTimer);
    clearTimeout(this._pongTimer);
    this._joinTimer = this._pingTimer = this._pongTimer = null;
    const ws = this.ws;
    this.ws = null;
    if (!ws) return;
    ws.onopen = ws.onmessage = ws.onclose = null;
    ws.onerror = () => {};
    try { ws.close(); } catch (e) {}
    if (this.onSocketClosed) this.onSocketClosed();
  }

  // ---- batimento ----

  // Qualquer coisa recebida prova que o socket vive.
  _alive() {
    clearTimeout(this._pongTimer);
    this._pongTimer = null;
    if (this.state === 'joined') this._schedulePing();
  }

  _schedulePing() {
    clearTimeout(this._pingTimer);
    this._pingTimer = unrefTimer(setTimeout(() => this._probe(), this.pingInterval));
  }

  _probe() {
    if (this.state !== 'joined' || this._pongTimer) return;
    const ws = this.ws;
    this.sendJson({ type: 'ping' });
    this._pongTimer = unrefTimer(setTimeout(() => {
      if (this.ws !== ws) return;
      debug('relay sem resposta ao ping: %s', this.url);
      this._onClose('ping-timeout');
    }, this.pingTimeout));
  }

  // 'online' ou volta à aba: reconecta agora se está esperando; conectado,
  // confere o socket (provavelmente morto se a rede mudou).
  _wake(why) {
    if (!this.active) return;
    debug('wake (%s)', why);
    this.reconnect();
  }

  _watchGlobal(on) {
    const g = globalThis;
    const doc = g.document;
    const method = on ? 'addEventListener' : 'removeEventListener';
    if (typeof g[method] === 'function' && doc) g[method]('online', this._onOnline);
    if (doc && typeof doc[method] === 'function') doc[method]('visibilitychange', this._onVisibility);
  }
}
