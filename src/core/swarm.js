import { createTrackerClient } from './tracker.js';
import { unrefTimer } from './utils.js';
import { createDebug } from './debug.js';

const debug = createDebug('swarm');

// Enquanto não há nenhum peer, re-anuncia com backoff exponencial:
// 2 s, 4 s, 8 s, 16 s, 30 s e para — daí em diante vale o intervalo do próprio
// tracker (o cliente do bittorrent-tracker re-anuncia sozinho a cada ~30 s).
// Recomeça do início quando o último peer cai ou em requestMorePeers().
export const ANNOUNCE_MIN_DELAY = 2000;
export const ANNOUNCE_MAX_DELAY = 30000;
// Ofertas WebRTC por anúncio e por tracker: o bittorrent-tracker gera no
// máximo 5. Cada oferta é um RTCPeerConnection com coleta ICE completa
// (STUN/TURN) que vive até 50 s, então ofertar sem necessidade custa caro.
export const MAX_OFFERS = 5;
// Perdeu um peer mas ainda há outros: re-anuncia uma vez após este atraso
// (dá tempo ao tracker de tirar do swarm quem saiu de vez).
const REANNOUNCE_DELAY = 3000;

// Um swarm no tracker (um infoHash): o cliente do tracker, a contagem de peers
// que ele informa, o backoff de anúncios e a política de ofertas.
// Hoje a instância tem um só (a sala de start()); o modo direto (listen/dial)
// terá outros, cada um com o seu modo e o seu segredo.
export default class Swarm {
  // secret: string, null, ou uma função que o devolve (a sala lê o opts.secret
  // atual). Autentica as conexões que chegam por este swarm (HELLO/AUTH).
  constructor(core, { mode = 'room', secret = null } = {}) {
    this.core = core;
    this.mode = mode;
    this._secret = secret;
    this.infoHash = null;
    this.client = null;
    // Outros peers no swarm, por tracker (complete + incomplete − nós), segundo
    // a última resposta de anúncio. Ausente = desconhecido.
    this.counts = new Map();
    this.announceTimer = null;
    this.announceDelay = ANNOUNCE_MIN_DELAY;
    this.reannounceTimer = null;
    this.forceOffers = false;
  }

  get secret() {
    const s = typeof this._secret === 'function' ? this._secret() : this._secret;
    return s || null;
  }

  // Peers conectados que chegaram por este swarm. Conexões sem swarm (ex.:
  // criadas à mão nos testes) contam para a sala.
  connectedCount() {
    let n = 0;
    for (const peer of this.core.peers.values()) {
      const sw = peer && peer._swarm;
      if (sw === this || (!sw && this.mode === 'room')) n++;
    }
    return n;
  }

  // Entra no swarm `infoHash` com um cliente de tracker novo (substituindo o
  // anterior, se houver) e começa os anúncios. Retorna o cliente.
  start(infoHash) {
    this.stop();
    this.infoHash = infoHash;
    debug('start (%s): infoHash %s', this.mode, infoHash.slice(0, 8));
    this.client = createTrackerClient(this.core, infoHash, this.core.id, this);
    this.kickAnnounce();
    return this.client;
  }

  // Sai do swarm: avisa o tracker, para os anúncios e esquece as contagens.
  stop() {
    clearTimeout(this.announceTimer);
    this.announceTimer = null;
    clearTimeout(this.reannounceTimer);
    this.reannounceTimer = null;
    if (this.client) {
      // destroy() do bittorrent-tracker não avisa o tracker: sem o 'stopped',
      // com o websocket compartilhado por outros swarms do app, o tracker
      // continuaria contando este peer (e os outros, ofertando para ele).
      try { if (typeof this.client.stop === 'function') this.client.stop(); } catch (e) {}
      try { this.client.destroy(); } catch (e) {}
      this.client = null;
    }
    this.counts.clear();
  }

  _active() {
    return !!this.client && !this.core.destroyed;
  }

  // (Re)inicia o backoff de anúncios. Só agenda enquanto não houver peers.
  kickAnnounce() {
    this.announceDelay = ANNOUNCE_MIN_DELAY;
    clearTimeout(this.announceTimer);
    this.announceTimer = null;
    this._scheduleAnnounce();
  }

  _scheduleAnnounce() {
    // listen: só responde; o intervalo do tracker basta para manter a presença.
    if (this.mode === 'listen') return;
    if (!this._active() || this.connectedCount() > 0) return;
    const delay = this.announceDelay;
    this.announceTimer = unrefTimer(setTimeout(() => {
      this.announceTimer = null;
      if (!this._active() || this.connectedCount() > 0) return;
      debug('announce (sem peers), próximo em até %d ms', Math.min(delay * 2, ANNOUNCE_MAX_DELAY));
      try { this.client.update(); } catch (e) {}
      if (delay >= ANNOUNCE_MAX_DELAY) return; // daqui em diante, o intervalo do tracker
      this.announceDelay = Math.min(delay * 2, ANNOUNCE_MAX_DELAY);
      this._scheduleAnnounce();
    }, delay));
  }

  // Um peer deste swarm foi removido.
  onPeerRemoved() {
    if (!this._active() || this.mode === 'listen') return;
    if (this.connectedCount() === 0) {
      clearTimeout(this.reannounceTimer);
      this.reannounceTimer = null;
      this.kickAnnounce();
      return;
    }
    // Ainda há peers, então o backoff não roda. Se o peer perdido continua no
    // swarm (só a conexão caiu), o swarm passa a ter mais gente do que temos
    // conectado e este anúncio volta a ofertar; se ele saiu de vez, sai sem ofertas.
    if (this.reannounceTimer) return;
    this.reannounceTimer = unrefTimer(setTimeout(() => {
      this.reannounceTimer = null;
      if (!this._active()) return;
      debug('peer perdido, re-anunciando');
      try { this.client.update(); } catch (e) {}
    }, REANNOUNCE_DELAY));
  }

  // Resposta de anúncio de um tracker: guarda quantos OUTROS peers há no swarm
  // (o tracker conta o próprio anunciante). Trackers sem contagem ficam desconhecidos.
  recordCount(announceUrl, complete, incomplete) {
    if (!Number.isFinite(complete) && !Number.isFinite(incomplete)) return;
    const n = (Number.isFinite(complete) ? complete : 0) + (Number.isFinite(incomplete) ? incomplete : 0);
    this.counts.set(announceUrl, Math.max(0, n - 1));
  }

  // Quantas ofertas mandar no próximo anúncio (por tracker). Chamado pelo
  // cliente do tracker a cada anúncio, inclusive os do intervalo dele.
  //   - targetPeers atingido: nenhuma (quem chegar depois é quem oferta);
  //   - swarm conhecido e sem ninguém que ainda não esteja conectado: nenhuma
  //     (sala vazia ou malha completa); ofertas iriam para ninguém;
  //   - sem peers: até MAX_OFFERS; com peers: até offersWhenConnected;
  //     nunca mais do que os peers que faltam.
  // O anúncio continua sendo enviado (com zero ofertas): mantém a presença no
  // swarm, e as ofertas de quem chegar continuam sendo respondidas.
  offersWanted() {
    // listen: nunca oferta (quem disca é quem oferta).
    if (this.mode === 'listen') return 0;
    if (this.forceOffers) return MAX_OFFERS;
    const { targetPeers, offersWhenConnected } = this.core.opts;
    const connected = this.connectedCount();
    if (connected >= targetPeers) return 0;
    const cap = connected > 0 ? offersWhenConnected : MAX_OFFERS;
    if (this.counts.size === 0) return cap; // swarm desconhecido
    // Maior contagem entre os trackers: superestimar só custa ofertas a mais;
    // subestimar poderia deixar dois peers sem nunca se conectarem.
    const others = Math.max(...this.counts.values());
    return Math.max(0, Math.min(cap, others - connected));
  }

  announceOpts() {
    const numwant = this.offersWanted();
    debug('anúncio (%s) com %d oferta(s) por tracker (%d peers)', this.mode, numwant, this.connectedCount());
    return { numwant };
  }

  // Anuncia agora. force: com o máximo de ofertas, ignorando targetPeers e a
  // contagem (o cliente lê as opções de forma síncrona dentro de update()).
  update({ force = false } = {}) {
    if (!this.client) return;
    this.forceOffers = force;
    try { this.client.update(); } finally { this.forceOffers = false; }
  }
}
