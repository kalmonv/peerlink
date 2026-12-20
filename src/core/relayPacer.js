import { unrefTimer } from './utils.js';

// Espaça os envios pelo relay para não passar dos limites do servidor
// (servidor.md, 6.5): lá, o excesso é descartado e quem insiste é desconectado.
//
// São os mesmos baldes do servidor, com folga: as mensagens chegam lá com
// intervalos um pouco diferentes dos que tinham ao sair.

const RATE_SLACK = 0.9;
const BURST_SLACK = 0.8;

// Limites de um servidor que não os informa no `joined`: { nome: [por segundo, rajada] }.
export const DEFAULT_LIMITS = Object.freeze({ pub: [20, 50], to: [20, 20], signal: [0.5, 10] });

export default class RelayPacer {
  constructor(now = () => performance.now()) {
    this.now = now;
    this.buckets = new Map();
    this.sleepers = new Set();
    this.pausedUntil = new Map();
    this.reset();
  }

  // Socket novo: os baldes do servidor começam cheios.
  reset(limits = null) {
    const t = this.now();
    this.buckets.clear();
    this.pausedUntil.clear();
    for (const [name, def] of Object.entries({ ...DEFAULT_LIMITS, ...limits })) {
      if (!Array.isArray(def) || !(def[0] > 0) || !(def[1] > 0)) continue;
      const [rate, burst] = def;
      this.buckets.set(name, { rate: rate * RATE_SLACK, burst, cap: Math.max(1, burst * BURST_SLACK), tokens: Math.max(1, burst * BURST_SLACK), at: t });
    }
    this.wake();
  }

  // Ms até `costs` ({ balde: custo }) caber; 0 = já foi descontado.
  take(costs) {
    const t = this.now();
    let wait = 0;
    const used = [];
    for (const [name, cost] of Object.entries(costs)) {
      wait = Math.max(wait, (this.pausedUntil.get(name) || 0) - t);
      const b = this.buckets.get(name);
      if (!b) continue;
      b.tokens = Math.min(b.cap, b.tokens + ((t - b.at) / 1000) * b.rate);
      b.at = t;
      // Um custo maior que o balde espera ele encher e fica devendo a diferença.
      const missing = Math.min(cost, b.cap) - b.tokens;
      if (missing > 0) wait = Math.max(wait, (missing / b.rate) * 1000);
      used.push([b, Math.min(cost, b.burst)]);
    }
    if (wait > 0) return Math.ceil(wait);
    for (const [b, cost] of used) b.tokens -= cost;
    return 0;
  }

  // O servidor recusou mesmo assim: nada deste tipo sai antes de `ms`.
  pause(name, ms) {
    this.pausedUntil.set(name, this.now() + ms);
  }

  sleep(ms) {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.sleepers.delete(done);
        resolve();
      };
      const timer = unrefTimer(setTimeout(done, ms));
      this.sleepers.add(done);
    });
  }

  // Acorda quem espera (o relay caiu ou a sala mudou: quem esperava decide de novo).
  wake() {
    for (const done of [...this.sleepers]) done();
  }
}
