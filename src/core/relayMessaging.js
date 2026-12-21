import { PeerlinkError } from './errors.js';
import { createDebug, shortId } from './debug.js';
import { FRAME, FRAME_NAMES, ROOM_TOPIC, isHexId, ID_BYTES, MAX_MESSAGE_SIZE, encodeClientFrame, encodeServerFrame, decodeServerFrame } from './relayFrames.js';
import { TYPES, RELAY_MIN_VERSION } from './protocol.js';
import RelayPacer from './relayPacer.js';
import { deriveTopicId, packRelayData, unpackRelayData } from './relayCrypto.js';

const debug = createDebug('relay');

// Tópicos por socket no servidor (servidor.md, 6.5), sem contar a sala inteira.
export const MAX_TOPICS = 64;
// broadcast/sendTo esperando a vez (ver relayPacer.js). Acima disso, rejeitam:
// o app está produzindo mais do que o relay aceita.
export const MAX_QUEUED = 1000;
// Sinalização recusada por limite: quantas vezes é reenviada, e por quanto tempo
// uma recusa ainda interessa (o padrão de connectTo).
const SIGNAL_RETRIES = 3;
const SIGNAL_TTL = 30000;
// Relógio (servidor.md, joined.now). Abaixo de CLOCK_TOLERANCE, a diferença medida é
// ruído da ida e volta e não muda nada. A partir de CLOCK_WARN, a metade da janela
// padrão contra repetição, avisa com CLOCK_SKEW: sem a correção (ou com ela
// desligada), as mensagens começariam a ser descartadas por quem tem a hora certa.
export const CLOCK_TOLERANCE = 1000;
export const CLOCK_WARN = 30000;

// broadcast, sendTo e tópicos sobre o relay (servidor.md, itens 5.3, 6.2 e 7).
//
// Entrada e saída passam por filas seriais: decifrar, cifrar e calcular hash
// são assíncronos, e sem a fila duas mensagens seguidas poderiam ser entregues
// (ou enviadas) fora de ordem. O WebSocket é ordenado, e a API promete o mesmo.
export default class RelayMessaging {
  constructor(core, client) {
    this.core = core;
    this.client = client;
    // nome → id (hex) dos tópicos assinados; id → nome para a entrada.
    this.topics = new Map();
    this.topicNames = new Map();
    // Quem trata a sinalização de connectTo (RelayConnect).
    this.onSignal = null;
    this.onSignalAbsent = null;
    // Ids derivados (dependem só do secret, fixo na instância).
    this._topicIds = new Map();
    // Cache de mensagens já vistas: chave → expiração. Inserção em ordem de
    // expiração (seenTtl é fixo), então a limpeza só olha o começo do Map.
    this.seen = new Map();
    this._inbound = Promise.resolve();
    this._outbound = Promise.resolve();
    this._queued = 0;
    // A sinalização tem fila e limite próprios: uma não segura a outra.
    this._outboundSignal = Promise.resolve();
    // peerId → { payload, tries, at }: a última sinalização, para reenviar se o servidor recusar.
    this._signals = new Map();
    this.pacer = new RelayPacer();
    // Relógio local, para prazos (sinalização). O horário das mensagens e a janela
    // contra repetição usam time(): este mais a correção pelo servidor.
    this.now = () => client.now();
    // Diferença medida no último joined (servidor − local, ms), ou null se o
    // servidor não informa a hora; e a parte dela que está em uso.
    this.clockOffset = null;
    this._clockApplied = 0;
    this._clockWarned = null;

    client.onFrame = (u8) => this._enqueueInbound(u8);
    client.onServerError = (msg) => this._onServerError(msg);
    client.onJoined = ({ newSocket, limits, clock }) => {
      if (newSocket) this.pacer.reset(limits);
      if (clock) this._onClock(clock);
      this._resubscribe();
    };
    client.onSocketClosed = () => {
      this._signals.clear();
      this.pacer.wake();
    };
  }

  get opts() { return this.core.opts.relay; }

  // Hora usada no horário das mensagens e na janela contra repetição.
  time() { return this.now() + this._clockApplied; }

  // Com relay.syncClock (padrão), passa a contar a hora pelo servidor quando a
  // diferença passa do ruído: um relógio local errado em mais que a janela faria
  // os outros descartarem tudo o que mandamos, e nós tudo o que eles mandam.
  // Confia no servidor: mentindo a hora, ele faria aceitar mensagens repetidas
  // mais antigas que a janela (as que ele mesmo guardou).
  _onClock({ offset }) {
    this.clockOffset = offset;
    const big = Math.abs(offset) > CLOCK_TOLERANCE;
    this._clockApplied = this.opts.syncClock !== false && big ? offset : 0;
    if (Math.abs(offset) < CLOCK_WARN) {
      this._clockWarned = null;
      return;
    }
    // Um aviso por diferença: reconectar com o mesmo relógio errado não repete.
    if (this._clockWarned !== null && Math.abs(offset - this._clockWarned) < CLOCK_WARN / 2) return;
    this._clockWarned = offset;
    const s = Math.round(offset / 1000);
    const err = new PeerlinkError('CLOCK_SKEW', `Local clock is ${Math.abs(s)} s ${s > 0 ? 'behind' : 'ahead of'} the relay server${this._clockApplied ? ' (corrected)' : ''}`);
    err.offset = offset;
    err.corrected = this._clockApplied !== 0;
    this.core.emit('relaywarning', err);
  }

  // ---- tópicos ----

  async _topicId(name) {
    let id = this._topicIds.get(name);
    if (id === undefined) {
      id = await deriveTopicId(this.core.opts.cryptoAdapter, name, this.core.opts.secret);
      this._topicIds.set(name, id);
    }
    return id;
  }

  subscribe(name) {
    checkTopicName(name);
    if (name === ROOM_TOPIC || this.topics.has(name)) return;
    if (this.topics.size >= MAX_TOPICS) {
      throw new RangeError(`Too many topics: at most ${MAX_TOPICS} besides the room`);
    }
    // Reserva o nome já (o id chega depois): subscribe/unsubscribe seguidos
    // respeitam a ordem das chamadas.
    this.topics.set(name, null);
    this._topicId(name).then((id) => {
      if (!this.topics.has(name) || this.topics.get(name) !== null) return;
      this.topics.set(name, id);
      this.topicNames.set(id, name);
      this.client.sendJson({ type: 'sub', topics: [id] });
    }, (err) => {
      this.topics.delete(name);
      this.core.emit('relaywarning', relayFailed(`Could not derive topic id: ${err && err.message}`, err));
    });
  }

  unsubscribe(name) {
    checkTopicName(name);
    if (!this.topics.has(name)) return;
    const id = this.topics.get(name);
    this.topics.delete(name);
    if (id) {
      this.topicNames.delete(id);
      this.client.sendJson({ type: 'unsub', topics: [id] });
    }
  }

  // Cada `joined` (primeiro, depois de queda ou troca de sala) reenvia os tópicos.
  _resubscribe() {
    const ids = [...this.topics.values()].filter(Boolean);
    if (ids.length) this.client.sendJson({ type: 'sub', topics: ids });
  }

  // ---- saída ----

  broadcast(data, { topic = ROOM_TOPIC } = {}) {
    checkTopicName(topic);
    return this._enqueueOutbound(async () => {
      const topicId = await this._topicId(topic);
      return this._send(FRAME.PUB, { topic: topicId }, data);
    });
  }

  sendTo(peerId, data) {
    if (typeof peerId !== 'string' || !isHexId(peerId.toLowerCase(), ID_BYTES)) {
      return Promise.reject(new TypeError('peerId must be 40 hex characters'));
    }
    const to = peerId.toLowerCase();
    return this._enqueueOutbound(() => this._send(FRAME.TO, { to }, data));
  }

  // Oferta/resposta de connectTo. Limite do protocolo, e não o relay.maxMessageSize
  // do app: um SDP sem trickle tem alguns KB.
  sendSignal(to, payload) {
    const now = this.now();
    for (const [id, s] of this._signals) if (now - s.at > SIGNAL_TTL) this._signals.delete(id);
    this._signals.set(to, { payload, tries: 0, at: now });
    return this._enqueueSignal(to, payload);
  }

  _enqueueSignal(to, payload) {
    const run = this._outboundSignal.then(() => this._send(FRAME.SIGNAL, { to }, payload, MAX_MESSAGE_SIZE));
    this._outboundSignal = run.then(() => {}, () => {});
    return run;
  }

  _enqueueOutbound(task) {
    if (this._queued >= MAX_QUEUED) return Promise.reject(relayFailed('Relay send queue is full'));
    this._queued++;
    const run = this._outbound.then(task);
    const done = () => { this._queued--; };
    this._outbound = run.then(done, done);
    return run;
  }

  // Custo de um frame nos limites do servidor. O de `fanout` depende de quantos
  // recebem, que só se sabe com presença (num tópico, a sala inteira é o teto).
  _costs(type, bytes) {
    const costs = { [FRAME_NAMES[type]]: 1, bytes };
    if (type !== FRAME.PUB) costs.fanout = bytes;
    else if (this.opts.presence) costs.fanout = bytes * this.client.peers.size;
    return costs;
  }

  // Conexões WebRTC que recebem broadcast/sendTo no modo degradado: as da
  // sala (tracker ou connectTo), vivas e com o frame RELAY (protocolo v4+).
  _meshPeers() {
    return [...this.core.peers.values()].filter((p) =>
      (p.source === 'room' || p.source === 'relay') && p.isAlive() && p.protocolVersion >= RELAY_MIN_VERSION);
  }

  _degraded() {
    const fb = this.core._relayFallback;
    return !!fb && fb.active && !this.client.connected;
  }

  async _send(type, target, payload, maxSize = this.opts.maxMessageSize) {
    const cipher = this.core._relayCipher;
    if (!cipher) throw relayFailed('Relay is not connected');
    if (!this.client.connected) {
      if (type !== FRAME.SIGNAL && this._degraded()) return this._sendMesh(cipher, type, target, payload, maxSize);
      throw relayFailed('Relay is not connected');
    }
    const build = async () => {
      const data = await packRelayData(cipher, { type, from: this.core.id, topic: target.topic, payload, ts: this.time(), maxSize });
      // A cifra pode ter mudado (troca de sala) ou o relay caído durante o await.
      check();
      return encodeClientFrame({ type, topic: target.topic, to: target.to, data });
    };
    const check = () => {
      if (cipher !== this.core._relayCipher || !this.client.connected) throw relayFailed('Relay is not connected');
    };
    let frame = await build();
    let waited = false;
    for (let wait; (wait = this.pacer.take(this._costs(type, frame.length))) > 0; waited = true) {
      await this.pacer.sleep(wait);
      check();
    }
    // Esperou a vez: refaz com o horário de agora, que quem recebe confere
    // (relay.replayWindow). O tamanho é o mesmo, então o custo também.
    if (waited) frame = await build();
    if (!this.client.sendBinary(frame)) throw relayFailed('Relay is not connected');
  }

  // Modo degradado (servidor.md, 8): o mesmo `data` cifrado vai num frame RELAY
  // pelas conexões WebRTC, com o cabeçalho que o servidor montaria. O `from`
  // é conferido por quem recebe contra o id da conexão.
  async _sendMesh(cipher, type, target, payload, maxSize) {
    let peers;
    if (type === FRAME.TO) {
      const peer = this._meshPeers().find((p) => p.id === target.to);
      if (!peer) {
        const err = new PeerlinkError('UNREACHABLE', `Peer ${shortId(target.to)} is not connected (relay down)`);
        err.peerId = target.to;
        throw err;
      }
      peers = [peer];
    } else {
      peers = this._meshPeers();
    }
    const data = await packRelayData(cipher, { type, from: this.core.id, topic: target.topic, payload, ts: this.time(), maxSize });
    if (cipher !== this.core._relayCipher) throw relayFailed('Relay room changed');
    const frame = encodeServerFrame({ type, from: this.core.id, topic: target.topic, data });
    for (const peer of peers) peer.sendRaw(TYPES.RELAY, 0, 0, 0, frame);
  }

  // Frame RELAY recebido por uma conexão WebRTC (modo degradado de quem enviou).
  receiveFromPeer(peer, payload) {
    if (peer.source !== 'room' && peer.source !== 'relay') return;
    let f;
    try {
      f = decodeServerFrame(payload);
    } catch (e) {
      return;
    }
    // Sinalização só pelo servidor; e o remetente é o próprio peer da conexão.
    if (f.type === FRAME.SIGNAL || f.from !== peer.id) return;
    this._enqueueFrame(f);
  }

  // ---- entrada ----

  _enqueueInbound(u8) {
    let f;
    try {
      f = decodeServerFrame(u8);
    } catch (e) {
      debug('frame do relay descartado: %s', e && e.message);
      return;
    }
    this._enqueueFrame(f);
  }

  _enqueueFrame(f) {
    this._inbound = this._inbound.then(() => this._receive(f)).catch((err) => {
      debug('mensagem descartada: %s', err && err.message);
    });
  }

  async _receive(f) {
    const cipher = this.core._relayCipher;
    if (!cipher) return;
    let topicName = ROOM_TOPIC;
    if (f.type === FRAME.PUB && f.topic !== ROOM_TOPIC) {
      topicName = this.topicNames.get(f.topic);
      if (topicName === undefined) throw new Error('topic not subscribed');
    }
    // Duplicata: mesmo tipo e mesmos bytes (item 6.2, passo 4).
    const id = await this.core.opts.cryptoAdapter.sha256(f.data);
    const key = f.type + ':' + id;
    const now = this.time();
    this._pruneSeen(now);
    if (this.seen.has(key)) throw new Error('duplicate');
    const msg = await unpackRelayData(cipher, { type: f.type, from: f.from, topic: f.topic, data: f.data });
    if (cipher !== this.core._relayCipher) throw new Error('room changed');
    // Janela de tempo (passo 3): fora dela, o hash já teria saído do cache.
    if (Math.abs(now - msg.ts) > this.opts.replayWindow) throw new Error('outside the replay window');
    if (this.seen.has(key)) throw new Error('duplicate');
    this.seen.set(key, now + this.opts.seenTtl);

    if (f.type === FRAME.SIGNAL) {
      if (this.onSignal) this.onSignal(msg.from, msg.payload);
    } else if (f.type === FRAME.PUB) {
      this.core.emit('broadcast', { from: msg.from, topic: topicName, data: msg.payload, id });
    } else {
      this.core.emit('direct', { from: msg.from, data: msg.payload, id });
    }
  }

  _pruneSeen(now) {
    for (const [key, expires] of this.seen) {
      if (expires > now) break;
      this.seen.delete(key);
    }
  }

  // ---- erros do servidor ----

  // O servidor descartou uma sinalização: sem reenviar, connectTo só falharia no prazo.
  _retrySignal(to) {
    const s = this._signals.get(to);
    if (!s || s.tries >= SIGNAL_RETRIES || this.now() - s.at > SIGNAL_TTL) return;
    s.tries++;
    this._enqueueSignal(to, s.payload).catch(() => {});
  }

  _onServerError(msg) {
    const wait = Number.isFinite(msg.wait) && msg.wait > 0 ? Math.min(msg.wait, 60000) : 1000;
    if (msg.motivo === 'limite' && (msg.ref === 'pub' || msg.ref === 'to' || msg.ref === 'signal')) {
      this.pacer.pause(msg.ref, wait);
    }
    if (msg.motivo === 'limite' && msg.ref === 'signal') {
      this._retrySignal(msg.to);
      return;
    }
    if (msg.motivo === 'ausente' && msg.ref === 'to') {
      const err = new PeerlinkError('UNREACHABLE', `Peer ${shortId(msg.to)} is not in the relay room`);
      err.peerId = typeof msg.to === 'string' ? msg.to : null;
      this.core.emit('relaywarning', err);
      return;
    }
    if (msg.ref === 'signal') {
      if (msg.motivo === 'ausente' && this.onSignalAbsent && typeof msg.to === 'string') this.onSignalAbsent(msg.to);
      return;
    }
    const err = relayFailed(`Relay error: ${msg.motivo} (${msg.ref})`);
    err.motivo = msg.motivo;
    this.core.emit('relaywarning', err);
  }
}

function checkTopicName(name) {
  if (typeof name !== 'string') throw new TypeError('topic must be a string');
}

function relayFailed(message, cause) {
  const err = new PeerlinkError('RELAY_FAILED', message);
  if (cause) err.cause = cause;
  return err;
}
