import SimplePeer from 'simple-peer';
import { PeerlinkError } from './errors.js';
import { unrefTimer } from './utils.js';
import { createDebug, shortId } from './debug.js';
import { isHexId, ID_BYTES } from './relayFrames.js';

const debug = createDebug('relay');

export const DEFAULT_CONNECT_TIMEOUT = 30000;
// Conexões de entrada (ofertas recebidas) ainda sem handshake: acima disso, as
// ofertas novas são recusadas. Limita quantos RTCPeerConnection alguém da
// sala consegue fazer a gente abrir.
// Cabe uma sala de voz de 20 pessoas em que todos entram ao mesmo tempo.
export const MAX_PENDING_INBOUND = 32;

const SID_RE = /^[0-9a-f]{16}$/;

// connectTo(peerId) sobre o relay (servidor.md, 7.2): a oferta e a resposta
// WebRTC viajam em frames `signal`, cifrados como as mensagens. Sem trickle,
// como no tracker: uma oferta e uma resposta, com os candidatos ICE dentro.
//
// Mensagens de sinalização (payload JSON):
//   { k: 'offer',  sid, sdp }   quem chama connectTo → alvo
//   { k: 'answer', sid, sdp }   alvo → quem chamou
//   { k: 'reject', sid }        alvo com acceptConnections: false (ou sem vaga)
//
// O id declarado no HELLO tem de ser o peer que o servidor informou como
// remetente (ou o alvo, para quem chamou): ver acceptPeer.
export default class RelayConnect {
  constructor(core, messaging) {
    this.core = core;
    this.messaging = messaging;
    // Tentativas de saída, por peerId: { id, sid, sp, handle, waiters, done }.
    this.attempts = new Map();
    // Conexões de entrada ainda no handshake.
    this.pendingInbound = new Set();
    this.createPeer = (opts) => new SimplePeer(opts);

    // "Swarm" das conexões do relay: o PeerHandle lê mode (peer.source),
    // secret (prova HMAC) e os ganchos de aceitação e anúncio.
    const self = this;
    this.swarm = {
      mode: 'relay',
      get secret() { return core.opts.secret || null; },
      members: new Set(),
      noteMember() {},
      onPeerRemoved() {},
      acceptPeer: (peer) => self._acceptPeer(peer),
      onPeerConnect: (peer) => self._onPeerConnect(peer),
      onDuplicate: (existing) => self._settle(existing.id, (w) => w.resolve(existing))
    };
  }

  // ---- saída ----

  connectTo(peerId, { timeout = DEFAULT_CONNECT_TIMEOUT, signal = null } = {}) {
    if (typeof peerId !== 'string' || !isHexId(peerId.toLowerCase(), ID_BYTES)) {
      return Promise.reject(new TypeError('peerId must be 40 hex characters'));
    }
    if (timeout !== Infinity && !(Number.isSafeInteger(timeout) && timeout > 0)) {
      return Promise.reject(new RangeError('timeout must be a positive integer (ms) or Infinity'));
    }
    const id = peerId.toLowerCase();
    if (id === this.core.id) return Promise.reject(new TypeError('Cannot connect to self'));
    if (signal && signal.aborted) return Promise.reject(new PeerlinkError('ABORTED', 'connectTo aborted'));
    const existing = this.core.peers.get(id);
    if (existing && existing.isAlive()) return Promise.resolve(existing);
    if (!this.core._relay.connected) {
      return Promise.reject(new PeerlinkError('RELAY_FAILED', 'Relay is not connected'));
    }
    let attempt = this.attempts.get(id);
    if (!attempt) attempt = this._startAttempt(id);
    return this._wait(attempt, { timeout, signal });
  }

  _startAttempt(id) {
    const attempt = { id, sid: this.core.randomHex(8), sp: null, handle: null, waiters: new Set(), done: false };
    this.attempts.set(id, attempt);
    debug('connectTo %s', shortId(id));
    const sp = this._newPeer(true, id, (err) => this._fail(attempt, err));
    attempt.sp = sp;
    sp.once('signal', (offer) => {
      if (attempt.done || attempt.sp !== sp) return;
      this._sendSignal(id, { k: 'offer', sid: attempt.sid, sdp: offer }).catch((err) => this._fail(attempt, err));
    });
    return attempt;
  }

  _wait(attempt, { timeout, signal }) {
    return new Promise((resolve, reject) => {
      const w = { resolve, reject, timer: null, signal, onAbort: null };
      const leave = (err) => {
        if (!attempt.waiters.delete(w)) return;
        this._release(w);
        reject(err);
        if (attempt.waiters.size === 0) this._abandon(attempt);
      };
      if (Number.isFinite(timeout)) {
        w.timer = unrefTimer(setTimeout(() => leave(new PeerlinkError('TIMEOUT', 'connectTo timed out')), timeout));
      }
      if (signal) {
        w.onAbort = () => leave(new PeerlinkError('ABORTED', 'connectTo aborted'));
        signal.addEventListener('abort', w.onAbort, { once: true });
      }
      attempt.waiters.add(w);
    });
  }

  _release(w) {
    clearTimeout(w.timer);
    if (w.signal && w.onAbort) w.signal.removeEventListener('abort', w.onAbort);
  }

  // Ninguém mais espera: desiste da tentativa (fecha o que ainda não conectou).
  _abandon(attempt) {
    if (attempt.done) return;
    attempt.done = true;
    if (this.attempts.get(attempt.id) === attempt) this.attempts.delete(attempt.id);
    this._dropPeer(attempt.sp);
    if (attempt.handle && !attempt.handle.ready) attempt.handle._close('local');
  }

  _settle(id, deliver) {
    const attempt = this.attempts.get(id);
    if (!attempt || attempt.done) return;
    attempt.done = true;
    this.attempts.delete(id);
    const waiters = [...attempt.waiters];
    attempt.waiters.clear();
    for (const w of waiters) {
      this._release(w);
      deliver(w);
    }
  }

  _fail(attempt, err) {
    if (attempt.done) return;
    debug('connectTo %s falhou: %s', shortId(attempt.id), err && err.message);
    this._dropPeer(attempt.sp);
    if (attempt.handle && !attempt.handle.ready) attempt.handle._close('connection');
    this._settle(attempt.id, (w) => w.reject(err));
  }

  // ---- entrada (sinalização vinda do relay) ----

  onSignal(from, msg) {
    if (!msg || typeof msg !== 'object' || typeof msg.sid !== 'string' || !SID_RE.test(msg.sid)) return;
    if (this.core.paused || this.core.destroyed) return;
    if (msg.k === 'offer') this._onOffer(from, msg);
    else if (msg.k === 'answer') this._onAnswer(from, msg);
    else if (msg.k === 'reject') this._onReject(from, msg);
  }

  _onOffer(from, msg) {
    if (!isSdp(msg.sdp, 'offer')) return;
    if (!this.core.opts.relay.acceptConnections) {
      debug('oferta de %s recusada (acceptConnections: false)', shortId(from));
      this._sendSignal(from, { k: 'reject', sid: msg.sid }).catch(() => {});
      return;
    }
    // connectTo simultâneo dos dois lados: fica a oferta de quem tem o menor
    // peerId (servidor.md, 7.2). Se for a nossa, ignoramos a dele (ele vai
    // responder a nossa); senão, descartamos a nossa e respondemos a dele.
    const attempt = this.attempts.get(from);
    if (attempt && !attempt.handle) {
      if (this.core.id < from) {
        debug('connectTo simultâneo com %s: fica a nossa oferta', shortId(from));
        return;
      }
      debug('connectTo simultâneo com %s: fica a oferta dele', shortId(from));
      this._dropPeer(attempt.sp);
      attempt.sp = null;
    }
    if (this.pendingInbound.size >= MAX_PENDING_INBOUND) {
      debug('oferta de %s recusada: conexões de entrada demais no handshake', shortId(from));
      this._sendSignal(from, { k: 'reject', sid: msg.sid }).catch(() => {});
      return;
    }
    const sp = this._newPeer(false, from, () => {});
    sp.once('signal', (answer) => {
      this._sendSignal(from, { k: 'answer', sid: msg.sid, sdp: answer }).catch(() => sp.destroy());
    });
    const handle = this._createHandle(sp, from);
    if (attempt && !attempt.done) attempt.handle = handle;
    try {
      sp.signal(msg.sdp);
    } catch (e) {
      handle._close('protocol');
    }
  }

  _onAnswer(from, msg) {
    const attempt = this.attempts.get(from);
    // Só a resposta à nossa oferta atual, uma vez.
    if (!attempt || attempt.done || attempt.sid !== msg.sid || !attempt.sp || attempt.handle) return;
    if (!isSdp(msg.sdp, 'answer')) return;
    attempt.handle = this._createHandle(attempt.sp, from);
    try {
      attempt.sp.signal(msg.sdp);
    } catch (e) {
      this._fail(attempt, new PeerlinkError('PROTOCOL', 'Invalid answer from relay peer'));
    }
  }

  _onReject(from, msg) {
    const attempt = this.attempts.get(from);
    if (!attempt || attempt.done || attempt.sid !== msg.sid || attempt.handle) return;
    this._fail(attempt, new PeerlinkError('REJECTED', 'Peer does not accept connections over the relay'));
  }

  // O servidor respondeu `ausente` a um signal: o alvo não está na sala.
  onAbsent(peerId) {
    const attempt = this.attempts.get(peerId);
    if (!attempt || attempt.handle) return;
    const err = new PeerlinkError('UNREACHABLE', `Peer ${shortId(peerId)} is not in the relay room`);
    err.peerId = peerId;
    this._fail(attempt, err);
  }

  // ---- PeerHandle ----

  _newPeer(initiator, id, onEarlyError) {
    const sp = this.createPeer({
      initiator,
      trickle: false,
      config: this.core.opts.rtcConfig,
      wrtc: this.core.opts.wrtc
    });
    sp.id = id;
    // Erro antes de existir o PeerHandle (que passa a cuidar dos erros).
    const onError = (err) => {
      onEarlyError(new PeerlinkError('PEER_CLOSED', `WebRTC error: ${err && err.message ? err.message : err}`));
      try { sp.destroy(); } catch (e) {}
    };
    sp.once('error', onError);
    sp._relayEarlyError = onError;
    return sp;
  }

  _dropPeer(sp) {
    if (!sp) return;
    try { sp.destroy(); } catch (e) {}
  }

  _createHandle(sp, expectId) {
    if (sp._relayEarlyError) {
      const off = sp.removeListener || sp.off;
      off.call(sp, 'error', sp._relayEarlyError);
    }
    const handle = new this.core.PeerHandle(this.core, sp, this.swarm);
    handle._relayExpect = expectId;
    this.pendingInbound.add(handle);
    handle.once('close', () => {
      this.pendingInbound.delete(handle);
      this._onHandleClosed(handle);
    });
    return handle;
  }

  // O id declarado no HELLO tem de ser quem o relay informou.
  _acceptPeer(peer) {
    if (peer._relayExpect && peer.id !== peer._relayExpect) {
      debug('HELLO de %s, esperado %s: descartando', shortId(peer.id), shortId(peer._relayExpect));
      return false;
    }
    return true;
  }

  _onPeerConnect(peer) {
    this.pendingInbound.delete(peer);
    this._settle(peer.id, (w) => w.resolve(peer));
  }

  _onHandleClosed(handle) {
    const id = handle._relayExpect;
    const attempt = this.attempts.get(id);
    if (!attempt || attempt.done || attempt.handle !== handle || handle.ready) return;
    // Deduplicação: já havia uma conexão viva com o peer; fica com ela.
    const existing = this.core.peers.get(id);
    if (existing && existing !== handle && existing.isAlive()) {
      this._settle(id, (w) => w.resolve(existing));
      return;
    }
    const reason = handle.closeReason;
    const err = reason === 'auth'
      ? new PeerlinkError('AUTH_FAILED', 'Relay peer failed authentication')
      : new PeerlinkError(reason === 'timeout' ? 'TIMEOUT' : 'PEER_CLOSED', `Connection to ${shortId(id)} failed (${reason})`);
    this._settle(id, (w) => w.reject(err));
  }

  _sendSignal(to, payload) {
    return this.messaging.sendSignal(to, payload);
  }

  // pause()/destroy(): as tentativas falham e as conexões pendentes fecham.
  failAll(err) {
    for (const attempt of [...this.attempts.values()]) this._fail(attempt, err);
  }
}

function isSdp(sdp, type) {
  return !!sdp && typeof sdp === 'object' && sdp.type === type && typeof sdp.sdp === 'string' && sdp.sdp.length > 0;
}
