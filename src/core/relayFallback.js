import { unrefTimer } from './utils.js';
import { createDebug } from './debug.js';

const debug = createDebug('relay');

// Espera sorteada antes de entrar no tracker quando o relay cai (servidor.md, 8):
// o mínimo evita oscilar por uma piscada de rede, e o sorteio espalha a entrada
// da sala no tracker.
export const FALLBACK_DELAY_MIN = 5000;
export const FALLBACK_DELAY_MAX = 15000;
// Quando o relay volta, as conexões da sala sem transferência ativa fecham depois disto.
export const ROOM_CLOSE_DELAY = 30000;

// Modo degradado (relay.fallback: 'room'): sem relay, a sala volta ao tracker
// (full mesh, como sem relay) e broadcast/sendTo passam pelas conexões WebRTC.
export default class RelayFallback {
  constructor(core) {
    this.core = core;
    this.active = false;
    this._timer = null;
    this._closeTimer = null;
    this.delayMin = FALLBACK_DELAY_MIN;
    this.delayMax = FALLBACK_DELAY_MAX;
    this.closeDelay = ROOM_CLOSE_DELAY;
    this.rand = Math.random;
  }

  get enabled() {
    return this.core.opts.relay.fallback === 'room';
  }

  // O relay não está na sala (nunca entrou, caiu ou uma tentativa falhou).
  relayDown() {
    const core = this.core;
    if (!this.enabled || this.active || this._timer) return;
    if (core.paused || core.destroyed || !core._relay.active) return;
    const delay = Math.round(this.delayMin + this.rand() * (this.delayMax - this.delayMin));
    debug('sem relay: modo degradado em %d ms', delay);
    this._timer = unrefTimer(setTimeout(() => {
      this._timer = null;
      this._enter().catch((err) => debug('modo degradado falhou: %s', err && err.message));
    }, delay));
  }

  // O relay entrou na sala: sai do tracker e, depois de closeDelay, fecha as
  // conexões da sala que não estão transferindo nada.
  relayUp() {
    clearTimeout(this._timer);
    this._timer = null;
    if (!this.active) return;
    debug('relay de volta: saindo do tracker');
    this.active = false;
    this.core._room.stop();
    this._scheduleClose();
  }

  // Troca de sala (setIdentifier) durante o modo degradado: entra na sala nova do tracker.
  refresh() {
    if (this.active) this._enter().catch(() => {});
  }

  // pause()/destroy(): para tudo (a sala do tracker e as conexões já são
  // fechadas pelo _leave da instância).
  stop() {
    clearTimeout(this._timer);
    clearTimeout(this._closeTimer);
    this._timer = this._closeTimer = null;
    this.active = false;
  }

  async _enter() {
    const core = this.core;
    if (core._relay.connected || core.paused || core.destroyed || !core._relay.active) return;
    const identifier = core.opts.identifier;
    const infoHash = await core._roomInfoHash();
    if (core._relay.connected || core.paused || core.destroyed || core.opts.identifier !== identifier) return;
    debug('modo degradado: entrando no tracker');
    this.active = true;
    clearTimeout(this._closeTimer);
    this._closeTimer = null;
    core._room.start(infoHash);
  }

  _scheduleClose() {
    clearTimeout(this._closeTimer);
    this._closeTimer = unrefTimer(setTimeout(() => {
      this._closeTimer = null;
      this._closeIdle();
    }, this.closeDelay));
  }

  _closeIdle() {
    const core = this.core;
    if (this.active || core.paused || core.destroyed) return;
    let busy = 0;
    for (const peer of [...core.peers.values()]) {
      if (peer.source !== 'room') continue;
      if (peer.isBusy()) {
        busy++;
        continue;
      }
      peer.close();
    }
    // Quem ainda transfere fica até terminar: confere de novo depois.
    if (busy > 0) this._scheduleClose();
  }
}
