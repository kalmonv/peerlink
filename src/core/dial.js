import Swarm from './swarm.js';
import { directInfoHash, epochOf } from './direct.js';
import { PeerlinkError } from './errors.js';
import { unrefTimer } from './utils.js';
import { createDebug, shortId } from './debug.js';

const debug = createDebug('dial');

export const DEFAULT_DIAL_TIMEOUT = 30000;

// Uma tentativa de discar para quem escuta com `secret` (ver Peerlink.dial).
// Entra no endereço secreto da época atual como 'dial': o primeiro anúncio vai
// sem ofertas e só serve para saber se há alguém lá; havendo, oferta (ver
// Swarm._dialOffers). Termina na primeira conexão aceita, quando não sobra
// ninguém esperando (timeout/abort de todos) ou em pause()/destroy().
// Várias chamadas de dial() com o mesmo segredo (e expectId) esperam a mesma
// tentativa, cada uma com o seu timeout e o seu signal.
export default class DialAttempt {
  constructor(core, { secret, expectId = null, onEnd = null }) {
    this.core = core;
    this.secret = secret;
    this.expectId = expectId;
    this._onEnd = onEnd;
    this.waiters = new Set();
    this.swarm = null;
    this.done = false;
    this._rotateTimer = null;
  }

  start() {
    this._join().catch((err) => this.fail(err));
  }

  // Entra (ou passa) para o endereço da época atual. Quem escuta anuncia nos
  // dois endereços perto da virada, então basta a época do nosso relógio.
  async _join() {
    if (this.done) return;
    clearTimeout(this._rotateTimer);
    this._rotateTimer = null;
    const period = this.core.opts.addressPeriod;
    const epoch = epochOf(Date.now(), period);
    const infoHash = await directInfoHash(this.core.opts.cryptoAdapter, this.secret, epoch);
    if (this.done) return;
    if (this.swarm) this.swarm.stop();
    const swarm = new Swarm(this.core, { mode: 'dial', secret: this.secret });
    // Ganchos chamados pelo PeerHandle (ver _announce e close).
    swarm.acceptPeer = (peer) => this._accept(peer);
    swarm.onPeerConnect = (peer) => this._finish(peer);
    swarm.onDuplicate = (peer) => { if (this._matches(peer)) this._finish(peer); };
    this.swarm = swarm;
    debug('discando (época %d)%s', epoch, this.expectId ? ' para ' + shortId(this.expectId) : '');
    swarm.start(infoHash);
    // Tentativa longa que atravessa a virada: passa para o endereço novo.
    this._rotateTimer = unrefTimer(setTimeout(
      () => this._join().catch((err) => this.fail(err)),
      Math.max(0, (epoch + 1) * period - Date.now())
    ));
  }

  _matches(peer) {
    return !this.expectId || peer.id === this.expectId;
  }

  // Conexão autenticada pelo segredo, prestes a ser anunciada. Com expectId,
  // quem responde com outro id (outro aparelho do contato, ou alguém mais que
  // conhece o segredo) é descartado e a tentativa continua.
  _accept(peer) {
    if (this._matches(peer)) return true;
    debug('respondeu %s, esperado %s: descartando', shortId(peer.id), shortId(this.expectId));
    return false;
  }

  _finish(peer) {
    if (this.done) return;
    debug('conectado a %s', shortId(peer.id));
    this._settle((w) => w.resolve(peer));
  }

  fail(err) {
    this._settle((w) => w.reject(err));
  }

  // Espera o resultado da tentativa. timeout (ms, ou Infinity) e signal valem só
  // para esta espera; a tentativa acaba quando não sobra ninguém esperando.
  wait({ timeout = DEFAULT_DIAL_TIMEOUT, signal = null } = {}) {
    return new Promise((resolve, reject) => {
      const w = { resolve, reject, timer: null, signal, onAbort: null };
      const leave = (err) => {
        if (!this.waiters.delete(w)) return;
        this._release(w);
        reject(err);
        if (this.waiters.size === 0) this._settle(() => {});
      };
      if (Number.isFinite(timeout)) {
        w.timer = unrefTimer(setTimeout(() => leave(new PeerlinkError('TIMEOUT', 'Dial timed out')), timeout));
      }
      if (signal) {
        w.onAbort = () => leave(new PeerlinkError('ABORTED', 'Dial aborted'));
        signal.addEventListener('abort', w.onAbort, { once: true });
      }
      this.waiters.add(w);
    });
  }

  _release(w) {
    clearTimeout(w.timer);
    if (w.signal && w.onAbort) w.signal.removeEventListener('abort', w.onAbort);
  }

  // Encerra a tentativa: sai do endereço (avisando o tracker) e entrega o
  // resultado a quem espera.
  _settle(deliver) {
    if (this.done) return;
    this.done = true;
    clearTimeout(this._rotateTimer);
    this._rotateTimer = null;
    if (this.swarm) this.swarm.stop();
    const waiters = [...this.waiters];
    this.waiters.clear();
    for (const w of waiters) {
      this._release(w);
      deliver(w);
    }
    if (this._onEnd) this._onEnd(this);
  }
}
