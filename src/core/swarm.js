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
// dial: intervalo mínimo entre rodadas de ofertas para o endereço discado. A
// resposta de quem escuta costuma chegar em poucos segundos; sem ela, oferta de novo.
export const DIAL_OFFER_RETRY = 10000;

// Um swarm no tracker (um infoHash): o cliente do tracker, a contagem de peers
// que ele informa, o backoff de anúncios e a política de ofertas.
// mode: 'room' (a sala de start()), 'listen' (endereço secreto de listen()) ou
// 'dial' (tentativa de dial()); cada swarm tem o seu segredo.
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
    // dial: quando foi a última rodada de ofertas, e o anúncio agendado para ofertar.
    this._offeredAt = -Infinity;
    this._offerTimer = null;
    // room: ids de peers conectados por outro swarm (modo direto) que também
    // estão nesta sala (vimos uma oferta deles por aqui). Contam como conectados
    // na sala: sem isso ela continuaria ofertando para eles, e eles descartando.
    this.members = new Set();
  }

  noteMember(id) {
    if (this.mode === 'room' && id) this.members.add(id);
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
      if (sw === this || (!sw && this.mode === 'room') || this.members.has(peer.id)) n++;
    }
    return n;
  }

  // Entra no swarm `infoHash` com um cliente de tracker novo (substituindo o
  // anterior, se houver) e começa os anúncios. Retorna o cliente.
  start(infoHash) {
    this.stop();
    this.infoHash = infoHash;
    this._offeredAt = -Infinity;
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
    clearTimeout(this._offerTimer);
    this._offerTimer = null;
    if (this.client) {
      // destroy() do bittorrent-tracker não avisa o tracker: sem o 'stopped',
      // com o websocket compartilhado por outros swarms do app, o tracker
      // continuaria contando este peer (e os outros, ofertando para ele).
      try { if (typeof this.client.stop === 'function') this.client.stop(); } catch (e) {}
      try { this.client.destroy(); } catch (e) {}
      this.client = null;
    }
    this.counts.clear();
    this.members.clear();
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
    if (this.mode === 'dial') this._maybeOffer();
  }

  // dial: a resposta ao anúncio mostrou alguém no endereço (quem escuta).
  // Oferta já, sem esperar o próximo anúncio do backoff. Agendado para fora do
  // evento do tracker (que ainda está tratando a resposta).
  _maybeOffer() {
    if (this._offerTimer || !this._active() || this._dialOffersAllowed() === 0) return;
    this._offerTimer = unrefTimer(setTimeout(() => {
      this._offerTimer = null;
      if (!this._active()) return;
      try { this.client.update(); } catch (e) {}
    }, 0));
  }

  // dial: quantas ofertas caberiam agora, sem registrar a rodada.
  //   - já conectado por aqui, ou ainda sem contagem (o primeiro anúncio é uma
  //     sondagem): nenhuma;
  //   - ninguém no endereço: nenhuma (quem escuta pode ainda não ter chegado);
  //   - senão, uma por peer no endereço (até MAX_OFFERS), no máximo uma rodada
  //     a cada DIAL_OFFER_RETRY.
  _dialOffersAllowed() {
    if (this.connectedCount() > 0 || this.counts.size === 0) return 0;
    const others = Math.max(...this.counts.values());
    if (others === 0) return 0;
    if (Date.now() - this._offeredAt < DIAL_OFFER_RETRY) return 0;
    return Math.min(MAX_OFFERS, others);
  }

  _dialOffers() {
    const n = this._dialOffersAllowed();
    if (n > 0) this._offeredAt = Date.now();
    return n;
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
    // dial: só oferta para quem está no endereço (ver _dialOffersAllowed).
    if (this.mode === 'dial') return this._dialOffers();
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
