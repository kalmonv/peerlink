import { unrefTimer } from './utils.js';
import { createDebug } from './debug.js';

const debug = createDebug('tracker');

// Reconexão dos WebSockets com os trackers.
//
// O bittorrent-tracker reconecta sozinho, mas com espera de
// random(0..5 min) + min(2^tentativas × 10 s, 1 h): numa queda de 5 s a volta
// pode levar minutos, e depois de uma queda longa, até uma hora. Enquanto
// reconecta, announce() não faz nada, então o backoff de anúncios do swarm
// também fica parado.
//
// Em vez de mudar o protótipo do WebSocketTracker (que no Node é o mesmo do
// WebTorrent ou de qualquer outro uso do bittorrent-tracker no processo), cada
// tracker WebSocket criado pelo Peerlink recebe, na própria instância:
//   - _startReconnectTimer: backoff curto (trackerReconnect.min..max);
//   - _onSocketConnect: depois de uma queda, religa na hora os outros trackers
//     da mesma URL (o socket é compartilhado) e reinicia o backoff de anúncios;
//   - _onSocketClose/_onSocketError: avisa a queda ('trackerdisconnect');
//   - _send/_onSocketData: anúncio sem resposta em trackerReconnect.timeout =
//     socket zumbi (a rede caiu sem o TCP perceber); o socket é fechado e
//     entra no fluxo normal de reconexão;
//   - _openSocket: ao reaproveitar um socket do pool que ainda está conectando,
//     o original nunca chama _onSocketConnect (o tracker ficaria em
//     "reconectando" para sempre, sem anunciar); aqui ele é chamado no connect.
// O backoff (retries) só volta a zero quando o tracker responde, não quando o
// socket conecta. Os eventos 'online' e de aba visível são tratados uma vez por
// processo (ver wakeAll).
// Se os internos mudarem numa versão nova do bittorrent-tracker, o tracker
// fica como está (reconexão original) e o debug avisa.

export const DEFAULT_TRACKER_RECONNECT = Object.freeze({ min: 1000, max: 30000, timeout: 15000 });

// Espera antes da tentativa `retries` (0 = primeira): o backoff começa em min,
// dobra a cada falha até max, e a espera sorteada fica entre metade e o valor
// inteiro (espalha as reconexões quando o próprio tracker reinicia).
export function reconnectDelay(retries, min, max, rand = Math.random) {
  const base = Math.min(max, min * 2 ** Math.min(retries, 30));
  return Math.max(1, Math.round(base * (0.5 + rand() * 0.5)));
}

const REQUIRED = ['_startReconnectTimer', '_openSocket', '_onSocketConnect', '_onSocketClose',
  '_onSocketError', '_onSocketData', '_send', 'destroy'];

const isWebSocketTracker = (t) =>
  !!t && typeof t.announceUrl === 'string' && /^wss?:/i.test(t.announceUrl);

const hasInternals = (t) => REQUIRED.every((k) => typeof t[k] === 'function') && 'reconnecting' in t;

// Sem rede segundo o browser (false é confiável; true não garante internet).
const isOffline = () => typeof navigator !== 'undefined' && !!navigator && navigator.onLine === false;

// Caído e esperando o timer de reconexão (não ligado a nenhum socket).
const isWaiting = (t) => t.reconnecting && t.destroyed && !t._peerlink.released;

// Trackers ligados de todos os Peerlinks do processo, por URL: o pool de
// sockets do bittorrent-tracker também é por processo.
const byUrl = new Map();

// Religa um tracker caído agora e abre (ou reaproveita) o socket. retries: o
// backoff que ele passa a ter (0 em reconnect(); o do tracker que conectou
// quando ele só entra no mesmo socket, ver _onSocketConnect).
function reopen(t, retries = 0) {
  clearTimeout(t.reconnectTimer);
  t.reconnectTimer = null;
  t.retries = retries;
  t._openSocket();
}

function clearProbe(state) {
  clearTimeout(state.probe);
  state.probe = null;
}

function unwatch(state) {
  if (state.watched) {
    try { state.watched.removeListener('connect', state.onWatchedConnect); } catch (e) {}
  }
  state.watched = null;
  state.onWatchedConnect = null;
}

// --- Wake ('online' / aba visível), um por processo ---------------------------
//
// Um app com N instâncias (ex.: uma por grupo) tem um só socket por URL de
// tracker, mas N swarms. Se cada instância reagisse sozinha, cada volta à aba
// geraria N anúncios por URL (com ofertas WebRTC), e o backoff de anúncios de
// cada swarm recomeçaria. Por isso há um único par de listeners para o
// processo, e o wake:
//   - religa os trackers caídos (mantendo o backoff deles);
//   - testa cada URL com no máximo um anúncio sem ofertas (numwant 0), e só se
//     o socket está calado há mais que o intervalo normal de anúncios: um
//     socket vivo ouve o tracker pelo menos a cada ~2 min. Sem resposta em
//     trackerReconnect.timeout, a sonda de _send fecha o socket e todos os
//     trackers da URL reconectam e anunciam (aí sim, com ofertas);
//   - roda no máximo uma vez a cada WAKE_MIN_INTERVAL na volta à aba. O evento
//     'online' (rede mudou, sockets provavelmente mortos) não espera.
// reconnect() chamado pelo app continua por instância e imediato.

// Os trackers WebSocket respondem com interval de 120 s (o cliente anuncia a
// cada 30 s até a primeira resposta): mais silêncio que isso é suspeito.
export const TRACKER_ANNOUNCE_INTERVAL = 120000;
export const WAKE_MIN_INTERVAL = 60000;

const awake = new Set(); // TrackerSockets com trackers ligados, não pausados
let globalListening = false;
let lastWake = -Infinity;

const onGlobalOnline = () => wakeAll('online');
const onGlobalVisibility = () => {
  if (globalThis.document && globalThis.document.visibilityState === 'visible') wakeAll('visible');
};

function syncGlobalListeners() {
  const want = awake.size > 0;
  if (want === globalListening) return;
  const g = globalThis;
  const doc = g.document;
  if (want) {
    if (typeof g.addEventListener === 'function') g.addEventListener('online', onGlobalOnline);
    if (doc && typeof doc.addEventListener === 'function') doc.addEventListener('visibilitychange', onGlobalVisibility);
  } else {
    if (typeof g.removeEventListener === 'function') g.removeEventListener('online', onGlobalOnline);
    if (doc && typeof doc.removeEventListener === 'function') doc.removeEventListener('visibilitychange', onGlobalVisibility);
  }
  globalListening = want;
}

// Anúncio de teste numa URL calada (ver acima). Usa o primeiro tracker
// conectado de uma instância ativa; um só por URL, qualquer que seja o número
// de instâncias e swarms.
function probeUrl(url, now) {
  const set = byUrl.get(url);
  if (!set) return false;
  let lastData = 0;
  let pick = null;
  for (const t of set) {
    const state = t._peerlink;
    if (state.released || t.destroyed || t.reconnecting || !t.socket || !t.socket.connected) continue;
    const owner = state.owner;
    if (!owner || owner.core.destroyed || owner.core.paused) continue;
    lastData = Math.max(lastData, state.lastData);
    if (!pick && !state.probe) pick = t;
  }
  if (!pick) return false;
  const { timeout } = pick._peerlink.owner.config;
  if (!timeout || now - lastData <= TRACKER_ANNOUNCE_INTERVAL + timeout) return false;
  debug('%s calado há %d ms: anúncio de teste', url, now - lastData);
  try {
    pick.announce({ ...pick.client._defaultAnnounceOpts(), numwant: 0 });
  } catch (e) {
    return false;
  }
  return true;
}

// Outro tracker conectado no mesmo socket (outro swarm, talvez de outra
// instância), de uma instância ativa: usado para confirmar se o socket vive.
function otherOnSocket(t, socket) {
  for (const o of byUrl.get(t.announceUrl) || []) {
    const st = o._peerlink;
    if (o === t || st.released || o.destroyed || o.reconnecting || o.socket !== socket) continue;
    if (!st.owner || st.owner.core.destroyed || st.owner.core.paused) continue;
    if (typeof o.announce !== 'function' || !o.client || typeof o.client._defaultAnnounceOpts !== 'function') continue;
    return o;
  }
  return null;
}

function wakeAll(why) {
  const now = Date.now();
  if (why !== 'online' && now - lastWake < WAKE_MIN_INTERVAL) {
    debug('%s: último wake há %d ms, ignorado', why, now - lastWake);
    return;
  }
  lastWake = now;
  let reopened = 0;
  for (const inst of [...awake]) {
    if (inst.core.destroyed || inst.core.paused) continue;
    for (const t of [...inst.trackers]) {
      if (isWaiting(t)) {
        reopen(t, t.retries);
        reopened++;
      }
    }
  }
  let probed = 0;
  for (const url of [...byUrl.keys()]) if (probeUrl(url, now)) probed++;
  debug('%s: %d tracker(s) caído(s) religado(s), %d URL(s) testada(s)', why, reopened, probed);
}

// Para testes: esquece o último wake (o intervalo mínimo é por processo).
export function _resetWakeForTests() {
  lastWake = -Infinity;
}

export default class TrackerSockets {
  constructor(core) {
    this.core = core;
    this.trackers = new Set();
    this._listening = false;
  }

  get config() {
    return this.core.opts.trackerReconnect || DEFAULT_TRACKER_RECONNECT;
  }

  // Liga os trackers WebSocket de um cliente recém-criado (antes de start()).
  attach(client, swarm) {
    const list = client && Array.isArray(client._trackers) ? client._trackers : [];
    for (const t of list) {
      if (!isWebSocketTracker(t) || t._peerlink) continue;
      if (!hasInternals(t)) {
        debug('internos do bittorrent-tracker mudaram: %s fica com a reconexão original', t.announceUrl);
        continue;
      }
      this._patch(t, client, swarm);
    }
    this._syncListeners();
  }

  // O cliente foi destruído: desliga os trackers dele. Também corrige o
  // destroy() do bittorrent-tracker, que não limpa o timer de reconexão de um
  // tracker caído (ele reabriria o socket de um swarm que já saiu).
  release(client) {
    for (const t of [...this.trackers]) {
      const state = t._peerlink;
      if (state.client !== client) continue;
      state.released = true;
      clearTimeout(t.reconnectTimer);
      t.reconnectTimer = null;
      clearProbe(state);
      unwatch(state);
      this.trackers.delete(t);
      const set = byUrl.get(t.announceUrl);
      if (set) {
        set.delete(t);
        if (set.size === 0) byUrl.delete(t.announceUrl);
      }
    }
    this._syncListeners();
  }

  releaseAll() {
    for (const t of [...this.trackers]) this.release(t._peerlink.client);
    this._syncListeners();
  }

  // reconnect() do app (não o wake automático, ver wakeAll): religa agora os
  // trackers caídos (zerando o backoff) e anuncia nos swarms. Os conectados
  // não são tocados; o anúncio serve de sonda para eles (sem resposta em
  // trackerReconnect.timeout, o socket é reciclado).
  reconnect() {
    const core = this.core;
    if (core.destroyed || core.paused) return;
    const swarms = new Set();
    let reopened = 0;
    for (const t of [...this.trackers]) {
      const state = t._peerlink;
      if (state.released) continue;
      if (state.swarm) swarms.add(state.swarm);
      if (isWaiting(t)) {
        reopen(t);
        reopened++;
      }
    }
    debug('reconnect(): %d tracker(s) caído(s) religado(s)', reopened);
    for (const swarm of swarms) {
      if (typeof swarm._active === 'function' && !swarm._active()) continue;
      // Os caídos anunciam sozinhos ao conectar (ver _onSocketConnect); aqui o
      // anúncio vai só para os conectados que não falam conosco há um tempo.
      if (this._hasSilentTracker(swarm)) {
        try { swarm.client.update(); } catch (e) {}
      }
      if (typeof swarm.kickAnnounce === 'function') swarm.kickAnnounce();
    }
  }

  _hasSilentTracker(swarm) {
    const { timeout } = this.config;
    const now = Date.now();
    for (const t of this.trackers) {
      const state = t._peerlink;
      if (state.swarm !== swarm || t.destroyed || t.reconnecting || !t.socket || !t.socket.connected) continue;
      if (!timeout || now - state.lastData > timeout) return true;
    }
    return false;
  }

  // Participa do wake do processo (online/visibilitychange) só enquanto há
  // trackers ligados: pausada ou destruída a instância não tem nenhum e sai;
  // a última a sair remove os listeners.
  _syncListeners() {
    const want = this.trackers.size > 0 && !this.core.destroyed && !this.core.paused;
    if (want === this._listening) return;
    if (want) awake.add(this);
    else awake.delete(this);
    this._listening = want;
    syncGlobalListeners();
  }

  _patch(t, client, swarm) {
    const self = this;
    const url = t.announceUrl;
    const state = {
      owner: this,
      client,
      swarm: swarm || null,
      released: false,
      probe: null,          // timer: anúncio enviado e ainda sem resposta
      lastData: Date.now(), // última mensagem recebida do tracker
      connectedSocket: null, // socket em que _onSocketConnect já rodou
      minInterval: 0,       // 'min interval' do tracker (ms), se ele mandou
      lastAnnounce: 0,      // último anúncio comum enviado...
      announcedOn: null,    // ...e em que socket
      watched: null,        // socket do pool reaproveitado ainda conectando
      onWatchedConnect: null
    };
    t._peerlink = state;
    this.trackers.add(t);
    if (!byUrl.has(url)) byUrl.set(url, new Set());
    byUrl.get(url).add(t);

    const orig = {
      open: t._openSocket,
      connect: t._onSocketConnect,
      close: t._onSocketClose,
      error: t._onSocketError,
      data: t._onSocketData,
      send: t._send
    };

    t._startReconnectTimer = function () {
      this.reconnecting = true;
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
      if (state.released) return;
      const { min, max } = self.config;
      const delay = reconnectDelay(this.retries, min, max);
      debug('reconectando a %s em %d ms (tentativa %d)', url, delay, this.retries + 1);
      this.reconnectTimer = unrefTimer(setTimeout(() => {
        this.reconnectTimer = null;
        if (state.released || !isWaiting(this)) return;
        this.retries++;
        // Sem rede: nem tenta; o evento 'online' religa na hora.
        if (isOffline()) {
          this._startReconnectTimer();
          return;
        }
        this._openSocket();
      }, delay));
    };

    t._openSocket = function () {
      unwatch(state);
      orig.open.call(this);
      const s = this.socket;
      if (!s || s.connected || state.released) return;
      // Socket do pool ainda conectando (talvez aberto por outro tracker da
      // mesma URL): garante o _onSocketConnect quando ele conectar.
      state.watched = s;
      state.onWatchedConnect = () => {
        state.watched = null;
        state.onWatchedConnect = null;
        if (!this.destroyed && this.socket === s && state.connectedSocket !== s) this._onSocketConnect();
      };
      s.once('connect', state.onWatchedConnect);
    };

    // 'min interval' da resposta do tracker: os anúncios que o Peerlink pede a
    // mais (backoff do swarm sem peers, sonda, requestMorePeers) respeitam esse
    // mínimo. O periódico do cliente já segue o 'interval'. Exceções: o primeiro
    // anúncio em cada socket novo (o tracker não conhece este socket ainda) e
    // os eventos stopped/completed.
    if (typeof t.announce === 'function' && typeof t._onAnnounceResponse === 'function') {
      const origAnnounce = t.announce;
      const origResponse = t._onAnnounceResponse;
      t._onAnnounceResponse = function (data) {
        const mi = data && data['min interval'];
        if (typeof mi === 'number' && mi > 0 && this.client && data.info_hash === this.client._infoHashBinary) {
          state.minInterval = Math.min(mi * 1000, 3600000);
        }
        return origResponse.call(this, data);
      };
      t.announce = function (opts) {
        // Socket ainda conectando: o original só agenda o anúncio para o
        // connect (e chama announce() de novo); conta só o que sai de fato.
        const special = (opts && (opts.event === 'stopped' || opts.event === 'completed')) ||
          !this.socket || !this.socket.connected;
        const now = Date.now();
        if (!special && state.minInterval && state.announcedOn === this.socket &&
            now - state.lastAnnounce < state.minInterval) {
          debug('%s: anúncio adiado (min interval de %d ms)', url, state.minInterval);
          return;
        }
        if (!special) {
          state.lastAnnounce = now;
          state.announcedOn = this.socket;
        }
        return origAnnounce.call(this, opts);
      };
    }

    t._onSocketConnect = function () {
      if (this.destroyed || state.connectedSocket === this.socket) return;
      state.connectedSocket = this.socket;
      state.lastData = Date.now();
      const wasDown = this.reconnecting;
      // O original anuncia na hora e zera retries. Aqui o backoff só volta a
      // zero quando o tracker responder (ver _onSocketData): um tracker que
      // aceita a conexão mas nunca responde (a sonda derruba o socket) faria
      // um ciclo de reconexões a cada ~min ms.
      const retries = this.retries;
      orig.connect.call(this);
      if (wasDown) this.retries = retries;
      if (!wasDown || state.released) return;
      debug('reconectado a %s', url);
      // Os outros trackers da mesma URL (outros swarms, outros Peerlinks) que
      // ainda esperam o timer entram agora no socket que acabou de conectar,
      // com o mesmo backoff (o socket é um só).
      for (const other of [...(byUrl.get(url) || [])]) {
        if (other !== this && isWaiting(other)) reopen(other, Math.max(other.retries, this.retries));
      }
      // Sem peers, volta a anunciar com frequência (2 s, 4 s...).
      if (state.swarm && typeof state.swarm.kickAnnounce === 'function') state.swarm.kickAnnounce();
    };

    const down = (fn) => function (...args) {
      const wasUp = !this.destroyed && !state.released;
      clearProbe(state);
      unwatch(state);
      state.connectedSocket = null;
      const r = fn.apply(this, args);
      // Depois do original: o tracker já está esperando a reconexão, e um
      // listener que chame reconnect() na hora encontra-o caído.
      if (wasUp) client.emit('trackerdisconnect', url);
      return r;
    };
    t._onSocketClose = down(orig.close);
    t._onSocketError = down(orig.error);

    t._onSocketData = function (data) {
      clearProbe(state);
      state.lastData = Date.now();
      // O tracker respondeu: a conexão funciona, o backoff recomeça do início.
      if (!this.destroyed) this.retries = 0;
      return orig.data.call(this, data);
    };

    t._send = function (params) {
      orig.send.call(this, params);
      const { timeout } = self.config;
      // Só anúncios comuns têm resposta (answer e 'stopped' podem não ter).
      if (!timeout || this.destroyed || state.released || state.probe || !params ||
          params.action !== 'announce' || params.answer || params.event === 'stopped' ||
          params.event === 'completed') return;
      const s = this.socket;
      const gone = () => state.released || this.destroyed || this.socket !== s || !s;
      const kill = () => {
        debug('%s não respondeu em %d ms: fechando o socket', url, timeout);
        client.emit('warning', new Error(`Tracker did not respond in ${timeout} ms: ${url}`));
        // Fecha para todos que usam o socket: cada um entra na reconexão.
        try { s.destroy(); } catch (e) {}
      };
      state.probe = unrefTimer(setTimeout(() => {
        state.probe = null;
        if (gone()) return;
        // O socket é de todos os swarms desta URL. Antes de derrubá-lo, um
        // anúncio sem ofertas de outro swarm separa "o tracker não respondeu a
        // este swarm" (o socket está vivo: qualquer resposta limpa state.probe)
        // de "o socket morreu" (nada chega de novo em timeout: fecha).
        const other = otherOnSocket(this, s);
        if (!other) return kill();
        debug('%s não respondeu a este swarm em %d ms: confirmando o socket por outro swarm', url, timeout);
        state.probe = unrefTimer(setTimeout(() => {
          state.probe = null;
          if (!gone()) kill();
        }, timeout));
        try {
          other.announce({ ...other.client._defaultAnnounceOpts(), numwant: 0 });
        } catch (e) {}
      }, timeout));
    };
  }
}
