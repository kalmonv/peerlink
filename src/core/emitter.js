// Relança fora da pilha atual: o erro fica visível (uncaughtException no Node,
// console no browser) sem interromper o código da biblioteca que emitiu o evento.
export const reportAsync = (err) => {
  setTimeout(() => { throw err; }, 0);
};

export default class Emitter {
  constructor() {
    this.events = new Map();
    // Chamado quando um listener lança ou rejeita (handler async). Sem ele, o
    // erro é relançado de forma assíncrona. O Peerlink direciona para 'error'.
    this.onListenerError = null;
  }

  on(evt, cb) {
    if (!this.events.has(evt)) this.events.set(evt, []);
    this.events.get(evt).push(cb);
    return this;
  }

  once(evt, cb) {
    const fn = (...args) => { this.off(evt, fn); return cb(...args); };
    fn.listener = cb;
    return this.on(evt, fn);
  }

  off(evt, cb) {
    const evts = this.events.get(evt);
    // aceita tanto o callback original de once() quanto o wrapper
    if (evts) this.events.set(evt, evts.filter(f => f !== cb && f.listener !== cb));
    return this;
  }

  listenerCount(evt) {
    const evts = this.events.get(evt);
    return evts ? evts.length : 0;
  }

  // Cada listener é isolado: uma exceção (ou Promise rejeitada) em um deles não
  // impede os demais nem sobe para quem emitiu — tipicamente o handler de dados
  // da conexão, que fecharia o peer.
  emit(evt, ...args) {
    const evts = this.events.get(evt);
    if (!evts) return;
    for (const cb of evts.slice()) {
      try {
        const result = cb(...args);
        if (result && typeof result.then === 'function') {
          result.then(undefined, (err) => this._listenerFailed(err, evt));
        }
      } catch (err) {
        this._listenerFailed(err, evt);
      }
    }
  }

  _listenerFailed(err, evt) {
    if (this.onListenerError) {
      try {
        this.onListenerError(err, evt);
        return;
      } catch (e) {
        err = e;
      }
    }
    reportAsync(err);
  }

  removeAllListeners() { this.events.clear(); }
}
