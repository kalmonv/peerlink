var Ms = Object.defineProperty;
var Ds = (r, e, t) => e in r ? Ms(r, e, { enumerable: !0, configurable: !0, writable: !0, value: t }) : r[e] = t;
var se = (r, e, t) => Ds(r, typeof e != "symbol" ? e + "" : e, t);
const Ns = (r) => r / 4294967296 | 0, Us = (r) => r >>> 0;
function js(r, e, t, n) {
  const i = Ns(t), a = Us(t);
  r.setUint32(e, n ? a : i, n), r.setUint32(e + 4, n ? i : a, n);
}
function Zn(r) {
  return r instanceof Uint8Array || ArrayBuffer.isView(r) && r.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in r && r.BYTES_PER_ELEMENT === 1;
}
const un = (r) => r ? `"${r}" ` : "";
function Qn(r, e = "") {
  if (typeof r != "number")
    throw new TypeError(un(e) + "expected number, got " + typeof r);
  if (!Number.isSafeInteger(r) || r < 0)
    throw new RangeError(un(e) + "expected integer >= 0, got " + r);
  return r;
}
function gr(r, e, t = "") {
  if (Zn(r) && e === void 0)
    return r;
  const n = Zn(r), i = "", a = n ? `length=${r.length}` : `type=${typeof r}`, c = un(t) + "expected Uint8Array" + i + ", got " + a;
  throw n ? new RangeError(c) : new TypeError(c);
}
function $s(r) {
  if (typeof r != "function" || typeof r.create != "function")
    throw new TypeError("expected hash wrapped by utils.createHasher");
  if (Qn(r.outputLen), Qn(r.blockLen), r.outputLen < 1 || r.blockLen < 1)
    throw new Error("hash blockLen / outputLen must be >= 1");
}
const Hs = (r, e) => {
  if (r === null || typeof r != "object" || Array.isArray(r))
    throw new TypeError((e === "object" ? "" : `"${e}" `) + "expected object, got type=" + typeof r);
}, ei = (r, e) => {
  Hs(r, e);
  const t = Object.getPrototypeOf(r);
  if (t !== Object.prototype && t !== null)
    throw new TypeError(`"${e}" expected plain object`);
  if (Object.hasOwn(r, "__proto__"))
    throw new TypeError(`"${e}.__proto__" is not allowed`);
};
function ar(r, e = !0) {
  if (r.destroyed)
    throw new Error("hash was destroyed");
  if (e && r.finished)
    throw new Error("digest() was already called");
}
function lo(r, e) {
  gr(r, void 0, "output");
  const t = e.outputLen;
  if (!(r.length >= t))
    throw new RangeError('"output" expected length >= ' + t);
}
function wt(...r) {
  for (let e = 0; e < r.length; e++)
    r[e].fill(0);
}
function Pr(r) {
  return new DataView(r.buffer, r.byteOffset, r.byteLength);
}
function Fe(r, e) {
  return r << 32 - e | r >>> e;
}
function Fr(r, e) {
  return r << e | r >>> 32 - e >>> 0;
}
const Ws = /* @ts-ignore */ typeof Uint8Array.from([]).toHex == "function" && typeof Uint8Array.fromHex == "function", qs = /* @__PURE__ */ Array.from({ length: 256 }, (r, e) => e.toString(16).padStart(2, "0"));
function kt(r) {
  if (gr(r), Ws)
    return r.toHex();
  let e = "";
  for (let t = 0; t < r.length; t++)
    e += qs[r[t]];
  return e;
}
function ft(r) {
  if (typeof r != "string")
    throw new TypeError("string expected");
  const e = new TextEncoder().encode(r);
  try {
    return new Uint8Array(e);
  } finally {
    wt(e);
  }
}
function Gs(r, e, t = "opts") {
  return ei(r, "defaults"), e !== void 0 && ei(e, t), Object.assign(/* @__PURE__ */ Object.create(null), r, e);
}
function fo(r, e = {}) {
  if (typeof r != "function")
    throw new TypeError('"hashCons" expected function, got type=' + typeof r);
  e = Gs({}, e, "info");
  const t = (i, a) => r(a).update(i).digest(), n = r(void 0);
  return t.outputLen = n.outputLen, t.blockLen = n.blockLen, t.canXOF = n.canXOF, t.create = (i) => r(i), Object.assign(t, e), Object.freeze(t);
}
const zs = (r) => ({
  // Current NIST hashAlgs suffixes used here fit in one DER subidentifier octet.
  // Larger suffix values would need base-128 OID encoding and a different length byte.
  oid: Uint8Array.from([6, 9, 96, 134, 72, 1, 101, 3, 4, 2, r])
});
function uo(r, e, t) {
  return r & e ^ ~r & t;
}
function ho(r, e, t) {
  return r & e ^ r & t ^ e & t;
}
class po {
  constructor(e, t, n, i) {
    se(this, "blockLen");
    se(this, "outputLen");
    se(this, "canXOF", !1);
    se(this, "padOffset");
    se(this, "isLE");
    // For partial updates less than block size
    se(this, "buffer");
    se(this, "view");
    se(this, "finished", !1);
    se(this, "length", 0);
    se(this, "pos", 0);
    se(this, "destroyed", !1);
    this.blockLen = e, this.outputLen = t, this.padOffset = n, this.isLE = i, this.buffer = new Uint8Array(e), this.view = Pr(this.buffer);
  }
  update(e) {
    ar(this), gr(e);
    const { view: t, buffer: n, blockLen: i } = this, a = e.length;
    let c = !1;
    for (let h = 0; h < a; ) {
      const d = Math.min(i - this.pos, a - h);
      if (d === i) {
        const y = Pr(e);
        for (; i <= a - h; h += i)
          this.process(y, h);
        c = !0;
        continue;
      }
      n.set(h === 0 && d === a ? e : e.subarray(h, h + d), this.pos), this.pos += d, h += d, this.pos === i && (this.process(t, 0), this.pos = 0, c = !0);
    }
    return this.length += e.length, c && this.roundClean(), this;
  }
  digestInto(e) {
    ar(this), lo(e, this), this.finished = !0;
    const { buffer: t, view: n, blockLen: i, isLE: a } = this;
    let { pos: c } = this;
    t[c++] = 128, t.fill(0, c), this.padOffset > i - c && (this.process(n, 0), t.fill(0)), js(n, i - 8, this.length * 8, a), this.process(n, 0), this.roundClean();
    const h = e === t ? n : Pr(e), d = this.outputLen, y = d / 4, g = this.get();
    if (d % 4 || y > g.length)
      throw new Error("invalid outputLen");
    for (let E = 0; E < y; E++)
      h.setUint32(4 * E, g[E], a);
  }
  digest() {
    const { buffer: e, outputLen: t } = this;
    this.digestInto(e);
    const n = e.slice(0, t);
    return this.destroy(), n;
  }
  _cloneIntoMeta(e) {
    const { buffer: t, length: n, finished: i, destroyed: a, pos: c } = this;
    return e.destroyed = a, e.finished = i, e.length = n, e.pos = c, c && e.buffer.set(t), e;
  }
  clone() {
    return this._cloneInto();
  }
}
const Vs = /* @__PURE__ */ Uint32Array.from([
  1779033703,
  3144134277,
  1013904242,
  2773480762,
  1359893119,
  2600822924,
  528734635,
  1541459225
]), Ys = /* @__PURE__ */ Uint32Array.from([
  1116352408,
  1899447441,
  3049323471,
  3921009573,
  961987163,
  1508970993,
  2453635748,
  2870763221,
  3624381080,
  310598401,
  607225278,
  1426881987,
  1925078388,
  2162078206,
  2614888103,
  3248222580,
  3835390401,
  4022224774,
  264347078,
  604807628,
  770255983,
  1249150122,
  1555081692,
  1996064986,
  2554220882,
  2821834349,
  2952996808,
  3210313671,
  3336571891,
  3584528711,
  113926993,
  338241895,
  666307205,
  773529912,
  1294757372,
  1396182291,
  1695183700,
  1986661051,
  2177026350,
  2456956037,
  2730485921,
  2820302411,
  3259730800,
  3345764771,
  3516065817,
  3600352804,
  4094571909,
  275423344,
  430227734,
  506948616,
  659060556,
  883997877,
  958139571,
  1322822218,
  1537002063,
  1747873779,
  1955562222,
  2024104815,
  2227730452,
  2361852424,
  2428436474,
  2756734187,
  3204031479,
  3329325298
]), Je = /* @__PURE__ */ new Uint32Array(64);
class Ks extends po {
  constructor(t, n) {
    super(64, t, 8, !1);
    // We cannot use array here since array allows indexing by variable
    // which means optimizer/compiler cannot use registers.
    // Numeric initializers matter: starting the fields as `undefined` changes
    // V8's field representation and makes sha256 3x slower (measured).
    se(this, "A", 0);
    se(this, "B", 0);
    se(this, "C", 0);
    se(this, "D", 0);
    se(this, "E", 0);
    se(this, "F", 0);
    se(this, "G", 0);
    se(this, "H", 0);
    this.A = n[0] | 0, this.B = n[1] | 0, this.C = n[2] | 0, this.D = n[3] | 0, this.E = n[4] | 0, this.F = n[5] | 0, this.G = n[6] | 0, this.H = n[7] | 0;
  }
  get() {
    const { A: t, B: n, C: i, D: a, E: c, F: h, G: d, H: y } = this;
    return [t, n, i, a, c, h, d, y];
  }
  // prettier-ignore
  set(t, n, i, a, c, h, d, y) {
    this.A = t | 0, this.B = n | 0, this.C = i | 0, this.D = a | 0, this.E = c | 0, this.F = h | 0, this.G = d | 0, this.H = y | 0;
  }
  _cloneInto(t) {
    return (t || (t = new this.constructor())).set(...this.get()), this._cloneIntoMeta(t);
  }
  process(t, n) {
    for (let R = 0; R < 16; R++, n += 4)
      Je[R] = t.getUint32(n, !1);
    for (let R = 16; R < 64; R++) {
      const B = Je[R - 15], P = Je[R - 2], H = Fe(B, 7) ^ Fe(B, 18) ^ B >>> 3, M = Fe(P, 17) ^ Fe(P, 19) ^ P >>> 10;
      Je[R] = M + Je[R - 7] + H + Je[R - 16] | 0;
    }
    let { A: i, B: a, C: c, D: h, E: d, F: y, G: g, H: E } = this;
    for (let R = 0; R < 64; R++) {
      const B = Fe(d, 6) ^ Fe(d, 11) ^ Fe(d, 25), P = E + B + uo(d, y, g) + Ys[R] + Je[R] | 0, M = (Fe(i, 2) ^ Fe(i, 13) ^ Fe(i, 22)) + ho(i, a, c) | 0;
      E = g, g = y, y = d, d = h + P | 0, h = c, c = a, a = i, i = P + M | 0;
    }
    i = i + this.A | 0, a = a + this.B | 0, c = c + this.C | 0, h = h + this.D | 0, d = d + this.E | 0, y = y + this.F | 0, g = g + this.G | 0, E = E + this.H | 0, this.set(i, a, c, h, d, y, g, E);
  }
  roundClean() {
    wt(Je);
  }
  destroy() {
    this.destroyed = !0, this.set(0, 0, 0, 0, 0, 0, 0, 0), wt(this.buffer);
  }
}
class Js extends Ks {
  constructor() {
    super(32, Vs);
  }
}
const hn = /* @__PURE__ */ fo(
  () => new Js(),
  /* @__PURE__ */ zs(1)
), Ot = /* @__PURE__ */ Uint32Array.from([
  1732584193,
  4023233417,
  2562383102,
  271733878,
  3285377520
]), Xe = /* @__PURE__ */ new Uint32Array(80);
class Xs extends po {
  constructor() {
    super(64, 20, 8, !1);
    se(this, "A", Ot[0] | 0);
    se(this, "B", Ot[1] | 0);
    se(this, "C", Ot[2] | 0);
    se(this, "D", Ot[3] | 0);
    se(this, "E", Ot[4] | 0);
  }
  get() {
    const { A: t, B: n, C: i, D: a, E: c } = this;
    return [t, n, i, a, c];
  }
  set(t, n, i, a, c) {
    this.A = t | 0, this.B = n | 0, this.C = i | 0, this.D = a | 0, this.E = c | 0;
  }
  _cloneInto(t) {
    return (t || (t = new this.constructor())).set(...this.get()), this._cloneIntoMeta(t);
  }
  process(t, n) {
    for (let y = 0; y < 16; y++, n += 4)
      Xe[y] = t.getUint32(n, !1);
    for (let y = 16; y < 80; y++)
      Xe[y] = Fr(Xe[y - 3] ^ Xe[y - 8] ^ Xe[y - 14] ^ Xe[y - 16], 1);
    let { A: i, B: a, C: c, D: h, E: d } = this;
    for (let y = 0; y < 80; y++) {
      let g, E;
      y < 20 ? (g = uo(a, c, h), E = 1518500249) : y < 40 ? (g = a ^ c ^ h, E = 1859775393) : y < 60 ? (g = ho(a, c, h), E = 2400959708) : (g = a ^ c ^ h, E = 3395469782);
      const R = Fr(i, 5) + g + d + E + Xe[y] | 0;
      d = h, h = c, c = Fr(a, 30), a = i, i = R;
    }
    i = i + this.A | 0, a = a + this.B | 0, c = c + this.C | 0, h = h + this.D | 0, d = d + this.E | 0, this.set(i, a, c, h, d);
  }
  roundClean() {
    wt(Xe);
  }
  destroy() {
    this.destroyed = !0, this.set(0, 0, 0, 0, 0), wt(this.buffer);
  }
}
const Zs = /* @__PURE__ */ fo(() => new Xs());
class ti {
  constructor(e, t) {
    se(this, "oHash");
    se(this, "iHash");
    se(this, "blockLen");
    se(this, "outputLen");
    se(this, "canXOF", !1);
    se(this, "finished", !1);
    se(this, "destroyed", !1);
    if ($s(e), gr(t, void 0, "key"), this.iHash = e.create(), typeof this.iHash.update != "function")
      throw new Error("expected Hash instance");
    this.blockLen = this.iHash.blockLen, this.outputLen = this.iHash.outputLen;
    const n = this.blockLen, i = new Uint8Array(n);
    i.set(t.length > n ? e.create().update(t).digest() : t);
    for (let a = 0; a < i.length; a++)
      i[a] ^= 54;
    this.iHash.update(i), this.oHash = e.create();
    for (let a = 0; a < i.length; a++)
      i[a] ^= 106;
    this.oHash.update(i), wt(i);
  }
  update(e) {
    return ar(this), this.iHash.update(e), this;
  }
  digestInto(e) {
    ar(this), lo(e, this), this.finished = !0;
    const t = e.subarray(0, this.outputLen);
    this.iHash.digestInto(t), this.oHash.update(t), this.oHash.digestInto(t), this.destroy();
  }
  digest() {
    const e = new Uint8Array(this.oHash.outputLen);
    return this.digestInto(e), e;
  }
  _cloneInto(e) {
    e || (e = Object.create(Object.getPrototypeOf(this), {}));
    const { oHash: t, iHash: n, finished: i, destroyed: a, blockLen: c, outputLen: h, canXOF: d } = this;
    return e = e, e.finished = i, e.destroyed = a, e.blockLen = c, e.outputLen = h, e.canXOF = d, e.oHash = t._cloneInto(e.oHash), e.iHash = n._cloneInto(e.iHash), e;
  }
  clone() {
    return this._cloneInto();
  }
  destroy() {
    this.destroyed = !0, this.oHash.destroy(), this.iHash.destroy();
  }
}
const Qs = /* @__PURE__ */ (() => {
  const r = (e, t, n) => new ti(e, t).update(n).digest();
  return r.create = (e, t) => new ti(e, t), r;
})(), yo = (r) => {
  setTimeout(() => {
    throw r;
  }, 0);
};
class Lt {
  constructor() {
    this.events = /* @__PURE__ */ new Map(), this.onListenerError = null;
  }
  on(e, t) {
    return this.events.has(e) || this.events.set(e, []), this.events.get(e).push(t), this;
  }
  once(e, t) {
    const n = (...i) => (this.off(e, n), t(...i));
    return n.listener = t, this.on(e, n);
  }
  off(e, t) {
    const n = this.events.get(e);
    return n && this.events.set(e, n.filter((i) => i !== t && i.listener !== t)), this;
  }
  listenerCount(e) {
    const t = this.events.get(e);
    return t ? t.length : 0;
  }
  // Cada listener é isolado: uma exceção (ou Promise rejeitada) em um deles não
  // impede os demais nem sobe para quem emitiu — tipicamente o handler de dados
  // da conexão, que fecharia o peer.
  emit(e, ...t) {
    const n = this.events.get(e);
    if (n)
      for (const i of n.slice())
        try {
          const a = i(...t);
          a && typeof a.then == "function" && a.then(void 0, (c) => this._listenerFailed(c, e));
        } catch (a) {
          this._listenerFailed(a, e);
        }
  }
  _listenerFailed(e, t) {
    if (this.onListenerError)
      try {
        this.onListenerError(e, t);
        return;
      } catch (n) {
        e = n;
      }
    yo(e);
  }
  removeAllListeners() {
    this.events.clear();
  }
}
const V = {
  MSG: 1,
  MSG_REPLY: 2,
  FILE_OFFER: 16,
  FILE_ACCEPT: 17,
  FILE_REJECT: 18,
  FILE_DATA: 19,
  FILE_END: 20,
  STREAM_OPEN: 32,
  STREAM_DATA: 33,
  STREAM_END: 34,
  // ACK: o receptor confirma que processou o canal (mensagem completa,
  // arquivo verificado, fim de stream). Payload vazio.
  CREDIT: 48,
  ACK: 49,
  ABORT: 63,
  // Heartbeat (canal 0): PING leva um timestamp f64; PONG o devolve igual.
  PING: 50,
  PONG: 51,
  MEDIA_INFO: 64,
  RENEGOTIATE: 80,
  // Handshake: os dois lados enviam HELLO; com `secret`, cada um prova o segredo
  // com AUTH (HMAC sobre os nonces e as fingerprints DTLS). O peer de menor id
  // (árbitro) responde HELLO_ACK quando aceita a conexão (deduplicação determinística).
  HELLO: 153,
  HELLO_ACK: 154,
  AUTH: 155
}, Lr = 3, ri = 2, ea = 3, ta = "peerlink-auth-v2", cr = { NONE: 0, FIN: 1 }, Bt = 9, lr = 64 * 1024;
function ra(r, e, t, n, i) {
  const a = new Uint8Array(Bt + (i ? i.length : 0)), c = new DataView(a.buffer, a.byteOffset, a.byteLength);
  return c.setUint8(0, r), c.setUint8(1, e), c.setUint32(2, t, !1), c.setUint8(6, n >> 16 & 255), c.setUint8(7, n >> 8 & 255), c.setUint8(8, n & 255), i && a.set(i, Bt), a;
}
function na(r) {
  if (r.length < Bt) return null;
  const e = new DataView(r.buffer, r.byteOffset, r.byteLength), t = e.getUint8(0), n = e.getUint8(1), i = e.getUint32(2, !1), a = e.getUint8(6) << 16 | e.getUint8(7) << 8 | e.getUint8(8), c = r.subarray(Bt);
  return { type: t, flags: n, channelId: i, seq: a, payload: c };
}
class q extends Error {
  constructor(e, t) {
    super(t || e), this.name = "PeerlinkError", this.code = e;
  }
}
class ia extends Lt {
  constructor(e, t = 512 * 1024) {
    super(), this.peer = e, this.initialWindow = t, this.credits = /* @__PURE__ */ new Map(), this.localHighWatermark = 256 * 1024, this.creditBatch = Math.min(64 * 1024, t - lr), this.pendingCredits = /* @__PURE__ */ new Map();
  }
  // Abre a janela de um canal de envio. Deve ser chamado antes do primeiro acquire().
  open(e) {
    this.credits.has(e) || this.credits.set(e, this.initialWindow);
  }
  getCredits(e) {
    return this.credits.get(e) ?? 0;
  }
  addCredits(e, t) {
    this.credits.has(e) && (this.credits.set(e, this.credits.get(e) + t), this.emit(`credit:${e}`));
  }
  // Libera a janela de um canal de envio que terminou (fim, erro ou abort).
  release(e) {
    this.credits.delete(e), this.emit(`credit:${e}`);
  }
  async acquire(e, t) {
    for (; ; ) {
      if (this.peer.closed) throw new q("PEER_CLOSED", "Peer closed");
      if (!this.credits.has(e)) throw new q("ABORTED", `Channel ${e} is closed`);
      if (this.credits.get(e) >= t) break;
      await new Promise((n, i) => {
        const a = () => {
          h(), n();
        }, c = () => {
          h(), i(new q("PEER_CLOSED", "Peer closed"));
        }, h = () => {
          this.off(`credit:${e}`, a), this.peer.off("close", c);
        };
        this.on(`credit:${e}`, a), this.peer.on("close", c);
      });
    }
    this.credits.set(e, this.credits.get(e) - t), await this.waitLocalBuffer();
  }
  async waitLocalBuffer() {
    var t;
    const e = this.peer.channel || ((t = this.peer.peer) == null ? void 0 : t._channel);
    !e || e.readyState !== "open" || e.bufferedAmount > this.localHighWatermark && (e.bufferedAmountLowThreshold || (e.bufferedAmountLowThreshold = 64 * 1024), await new Promise((n) => {
      let i;
      const a = () => {
        h(), n();
      }, c = () => {
        h(), n();
      }, h = () => {
        clearInterval(i), e.removeEventListener("bufferedamountlow", a), this.peer.off("close", c);
      };
      e.addEventListener("bufferedamountlow", a), this.peer.on("close", c), i = setInterval(() => {
        (e.readyState !== "open" || e.bufferedAmount <= 64 * 1024) && (h(), n());
      }, 50);
    }));
  }
  sendCredits(e, t) {
    const n = new Uint8Array(4);
    new DataView(n.buffer, n.byteOffset).setUint32(0, t, !1), this.peer.sendRaw(V.CREDIT, 0, e, 0, n);
  }
  // Devolve `amount` bytes de crédito de um canal recebido, agrupando: só
  // envia o CREDIT quando o acumulado chega a creditBatch.
  grant(e, t) {
    if (t <= 0) return;
    const n = (this.pendingCredits.get(e) || 0) + t;
    n >= this.creditBatch ? (this.pendingCredits.delete(e), this.sendCredits(e, n)) : this.pendingCredits.set(e, n);
  }
  // O canal recebido terminou (FIN/END, erro ou cancelamento): o remetente já
  // não precisa de crédito, então o acumulado é descartado sem enviar.
  forget(e) {
    this.pendingCredits.delete(e);
  }
  destroy() {
    this.credits.clear(), this.pendingCredits.clear(), this.removeAllListeners();
  }
}
const Ln = (r = 20, e = null) => {
  let t;
  if (e)
    t = e(r);
  else {
    const n = globalThis.crypto;
    if (!n || typeof n.getRandomValues != "function")
      throw new Error("crypto.getRandomValues is not available");
    t = n.getRandomValues(new Uint8Array(r));
  }
  return Array.from(t).map((n) => n.toString(16).padStart(2, "0")).join("");
}, oa = (r) => {
  const e = r.reduce((i, a) => i + a.length, 0), t = new Uint8Array(e);
  let n = 0;
  for (const i of r)
    t.set(i, n), n += i.length;
  return t;
}, go = (r) => new TextEncoder().encode(JSON.stringify(r)), sa = (r) => JSON.parse(new TextDecoder().decode(r)), dn = 64 * 1024, qe = (r) => {
  const e = go(r);
  if (e.length > dn)
    throw new q("TOO_LARGE", `Metadata too large: ${e.length} bytes (max ${dn})`);
  return e;
}, Ge = (r) => {
  if (!r || r.length > dn)
    throw new q("PROTOCOL", "Metadata payload missing or too large");
  return sa(r);
}, mo = 1024, _o = /* @__PURE__ */ new Set(["ABORTED", "PROTOCOL", "TOO_LARGE", "HASH_MISMATCH"]), Te = (r, e) => {
  const t = { reason: String(r ?? "").slice(0, mo) };
  return e && _o.has(e) && (t.code = e), qe(t);
}, mr = (r, e) => {
  let t = null;
  try {
    t = Ge(r);
  } catch {
  }
  const n = t && t.reason;
  return {
    reason: typeof n == "string" && n ? n.slice(0, mo) : e,
    code: t && _o.has(t.code) ? t.code : "ABORTED"
  };
}, aa = (r, e) => mr(r, e).reason, Re = (r) => (r && typeof r.unref == "function" && r.unref(), r), Le = () => globalThis.performance && typeof performance.now == "function" ? performance.now() : Date.now(), ca = (r, e) => {
  if (typeof r != "string" || typeof e != "string" || r.length !== e.length) return !1;
  let t = 0;
  for (let n = 0; n < r.length; n++) t |= r.charCodeAt(n) ^ e.charCodeAt(n);
  return t === 0;
}, wo = (r) => Number.isSafeInteger(r) && r >= 0, la = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i, ni = 255, fa = (r) => {
  let e = String(r ?? "").replace(/^.*[\\/]/, "");
  if (e = e.replace(/[\x00-\x1f\x7f<>:"|?*]/g, "_"), e = e.replace(/^[.\s]+|[.\s]+$/g, ""), la.test(e) && (e = "_" + e), e.length > ni) {
    const t = (e.match(/\.[^.]{1,16}$/) || [""])[0];
    e = e.slice(0, ni - t.length) + t;
  }
  return e || "file";
}, Gt = (r) => (r.catch(() => {
}), r), pn = 64, ua = pn / 2, ha = 256;
class da {
  constructor(e) {
    this.peer = e, this.inFlight = /* @__PURE__ */ new Map(), this.recvBuffers = /* @__PURE__ */ new Map(), this.discarded = /* @__PURE__ */ new Set(), this.pendingBytes = 0, this.outgoing = /* @__PURE__ */ new Map(), this.lastReceivedId = null, this.multiActive = 0, this.multiWaiters = [];
  }
  // Vaga para enviar uma mensagem de vários frames (ver MAX_OUTGOING_MULTIFRAME).
  async _acquireMultiSlot() {
    if (this.multiActive < ua) {
      this.multiActive++;
      return;
    }
    if (!await new Promise((t) => this.multiWaiters.push(t))) throw new q("PEER_CLOSED", "Peer closed");
  }
  // Passa a vaga para o próximo da fila (sem decrementar) ou a devolve.
  _releaseMultiSlot() {
    const e = this.multiWaiters.shift();
    e ? e(!0) : this.multiActive--;
  }
  send(e, t = {}) {
    return Gt(this._send(V.MSG, e, null, t));
  }
  // Responde à última mensagem recebida deste peer (peer.respond do P2PT).
  // Sem mensagem recebida ainda, envia uma mensagem nova. Aguarda a resposta por padrão.
  respond(e, t = {}) {
    const n = { ...t, awaitReply: t.awaitReply !== !1 };
    return this.lastReceivedId === null ? Gt(this._send(V.MSG, e, null, n)) : Gt(this._send(V.MSG_REPLY, e, this.lastReceivedId, n));
  }
  async _send(e, t, n, i) {
    if (this.peer.closed) throw new q("PEER_CLOSED", "Peer is closed");
    const a = this.peer.nextChannelId();
    let c = null;
    i.awaitReply && (c = {}, c.promise = new Promise((y, g) => {
      c.resolve = y, c.reject = g;
    }), c.promise.catch(() => {
    }), this.inFlight.set(a, c));
    const h = { abortReason: null, abortCode: null, to: null };
    h.promise = new Promise((y, g) => {
      h.resolve = y, h.reject = g;
    }), h.promise.catch(() => {
    }), this.outgoing.set(a, h);
    try {
      await this._sendChunks(e, a, t, n, h);
    } catch (y) {
      throw this._settleDelivery(a, y), c && this._clearWaiter(a), y;
    }
    const d = this.peer.core.opts.messageTimeout || 3e4;
    return c ? (h.promise.catch((y) => {
      const g = this._clearWaiter(a);
      g && g.reject(y);
    }), this.inFlight.has(a) && (c.to = setTimeout(() => {
      this.inFlight.delete(a), this._settleDelivery(a, null, !0), c.reject(new q("TIMEOUT", "Message timed out waiting for reply"));
    }, d)), c.promise) : (this.outgoing.has(a) && (h.to = setTimeout(() => {
      this._settleDelivery(a, new q("TIMEOUT", "Message delivery not acknowledged"));
    }, d)), await h.promise, [this.peer, null]);
  }
  // Encerra o acompanhamento de entrega de um canal enviado.
  // silent: só limpa, sem resolver/rejeitar (ex.: timeout da resposta já reportado).
  _settleDelivery(e, t, n = !1) {
    const i = this.outgoing.get(e);
    i && (clearTimeout(i.to), this.outgoing.delete(e), !n && (t ? i.reject(t) : i.resolve()));
  }
  handleAck(e) {
    this._settleDelivery(e.channelId, null);
  }
  _clearWaiter(e) {
    const t = this.inFlight.get(e);
    return t ? (clearTimeout(t.to), this.inFlight.delete(e), t) : null;
  }
  _makeMsg(e, t, n) {
    return {
      id: e,
      data: t,
      replyTo: n,
      reply: (i, a = {}) => Gt(this._send(V.MSG_REPLY, i, e, a))
    };
  }
  async _sendChunks(e, t, n, i, a) {
    let c, h;
    typeof n == "string" ? (c = new TextEncoder().encode(n), h = 0) : n instanceof Uint8Array ? (c = n, h = 2) : (c = go(n), h = 1);
    const d = this.peer.core.opts.maxMessageSize;
    if (c.length > d)
      throw new q("TOO_LARGE", `Message too large: ${c.length} bytes (maxMessageSize ${d}). Use sendFile or createStream.`);
    const y = this.peer.core.opts.chunkSize, g = c.length > y - 1 - (i !== null ? 4 : 0);
    g && await this._acquireMultiSlot(), this.peer.flow.open(t);
    try {
      await this._sendFrames(e, t, c, h, i, y);
    } catch (E) {
      throw a.abortReason !== null ? new q(a.abortCode, a.abortReason) : E;
    } finally {
      this.peer.flow.release(t), g && this._releaseMultiSlot();
    }
  }
  // ABORT do receptor para uma mensagem nossa (durante ou após o envio).
  handleAbort(e) {
    const t = this.outgoing.get(e.channelId);
    if (!t) return;
    const { reason: n, code: i } = mr(e.payload, "Message aborted by remote peer");
    t.abortReason = n, t.abortCode = i, this.peer.flow.release(e.channelId), this._settleDelivery(e.channelId, new q(i, n));
  }
  async _sendFrames(e, t, n, i, a, c) {
    let h = 0, d = 0;
    for (; h < n.length || d === 0; ) {
      if (this.peer.closed) throw new q("PEER_CLOSED", "Peer closed during transmission");
      const y = d === 0, g = y && a !== null;
      let E = Math.min(n.length - h, c - (y ? 1 : 0) - (g ? 4 : 0));
      E < 0 && (E = 0);
      const R = h + E >= n.length;
      let B = new Uint8Array(E + (y ? 1 : 0) + (g ? 4 : 0)), P = 0;
      g && (new DataView(B.buffer, B.byteOffset).setUint32(P, a, !1), P += 4), y && (B[P++] = i), B.set(n.subarray(h, h + E), P), await this.peer.flow.acquire(t, B.length), this.peer.sendRaw(e, R ? cr.FIN : 0, t, d++, B), h += E;
    }
  }
  handleMsg(e, t) {
    const n = e.channelId, i = (e.flags & cr.FIN) !== 0;
    if (this.discarded.has(n)) {
      i && this.discarded.delete(n);
      return;
    }
    const a = (y, g, E) => {
      this._dropBuffer(n), i || this._markDiscarded(n), this.peer.sendRaw(V.ABORT, 0, n, 0, Te(g, y)), this.peer.core.emit("error", new q(y, E));
    };
    let c = this.recvBuffers.get(n);
    if (!c) {
      if (!i && this.recvBuffers.size >= pn)
        return a(
          "TOO_LARGE",
          "Too many incomplete messages",
          `Peer has more than ${pn} incomplete messages`
        );
      c = { chunks: [], bytes: 0, granted: 0, deferred: 0 }, this.recvBuffers.set(n, c);
    }
    const h = e.payload.length;
    c.chunks.push(e.payload), c.bytes += h, this.pendingBytes += h;
    const d = this.peer.core.opts.maxMessageSize + 5;
    if (c.bytes > d)
      return a(
        "TOO_LARGE",
        "Message exceeds maxMessageSize",
        `Incoming message exceeds maxMessageSize (${d - 5} bytes)`
      );
    if (c.bytes - c.granted > this.peer.flow.initialWindow)
      return a(
        "PROTOCOL",
        "Flow control violation",
        `Flow control violation on message channel ${n}`
      );
    if (i || (this.recvBuffers.keys().next().value === n || this.pendingBytes <= this._budget() ? (this._grant(n, c, c.deferred + h), c.deferred = 0) : c.deferred += h), i) {
      this._dropBuffer(n);
      const y = oa(c.chunks);
      let g = 0, E = null;
      const R = (A) => {
        this.peer.sendRaw(V.ABORT, 0, n, 0, Te(A, "PROTOCOL")), this.peer.core.emit("error", new q("PROTOCOL", A));
      };
      if (y.length < (t ? 5 : 1)) return R("Truncated message");
      t && (E = new DataView(y.buffer, y.byteOffset).getUint32(g, !1), g += 4);
      const B = y[g++], P = y.subarray(g);
      let H = P;
      if (B === 0) H = new TextDecoder().decode(P);
      else if (B === 1)
        try {
          H = JSON.parse(new TextDecoder().decode(P));
        } catch {
          return R("Invalid JSON payload");
        }
      else if (B !== 2)
        return R(`Unknown message subtype ${B}`);
      this.peer.sendRaw(V.ACK, 0, n, 0);
      const M = this._makeMsg(n, H, E);
      this.lastReceivedId = n;
      const m = E !== null && this.peer._isLocalChannel(E), _ = m ? this._clearWaiter(E) : null;
      m && this._settleDelivery(E, null), _ ? _.resolve([this.peer, H, M]) : this.peer.core.emit("msg", this.peer, M);
    }
  }
  // Orçamento de bytes em remontagem por peer (todas as mensagens incompletas).
  _budget() {
    return 2 * (this.peer.core.opts.maxMessageSize + 5);
  }
  _grant(e, t, n) {
    n <= 0 || (t.granted += n, this.peer.flow.grant(e, n));
  }
  // Tira uma mensagem da remontagem (completa ou recusada) e, com o espaço
  // liberado, devolve o crédito retido das outras: a mais antiga sempre, as
  // demais enquanto o total couber no orçamento.
  _dropBuffer(e) {
    const t = this.recvBuffers.get(e);
    if (!t) return;
    this.recvBuffers.delete(e), this.pendingBytes -= t.bytes, this.peer.flow.forget(e);
    let n = !0;
    for (const [i, a] of this.recvBuffers)
      a.deferred > 0 && (n || this.pendingBytes <= this._budget()) && (this._grant(i, a, a.deferred), a.deferred = 0), n = !1;
  }
  // Lembra uma mensagem recusada para ignorar os frames dela ainda em voo.
  // Limitado: um peer que nunca manda o FIN não faz o Set crescer sem fim
  // (a entrada mais antiga sai; frames dela que ainda cheguem contam como
  // mensagem nova, sujeita aos mesmos limites).
  _markDiscarded(e) {
    this.discarded.size >= ha && this.discarded.delete(this.discarded.values().next().value), this.discarded.add(e);
  }
  destroy() {
    for (const e of this.outgoing.values())
      clearTimeout(e.to), e.reject(new q("PEER_CLOSED", "Peer closed"));
    for (const e of this.inFlight.values())
      clearTimeout(e.to), e.reject(new q("PEER_CLOSED", "Peer closed"));
    this.inFlight.clear();
    for (const e of this.multiWaiters.splice(0)) e(!1);
    this.recvBuffers.clear(), this.pendingBytes = 0, this.discarded.clear(), this.outgoing.clear();
  }
}
function bo(r, e, { onCancel: t, onOverflow: n, onFinish: i } = {}) {
  const a = [];
  let c = 0, h = null, d = null, y = !1, g = !1, E = !1;
  const R = () => {
    E || (E = !0, i && i());
  }, B = () => {
    g = !0, R();
  }, P = () => {
    if (!d) return;
    const _ = d;
    d = null, _();
  }, H = () => {
    const _ = a.shift();
    c -= _.length, h.enqueue(_), y ? a.length === 0 && R() : r.flow.grant(e, _.length);
  }, M = (_) => {
    if (!g) {
      B(), r.flow.forget(e), a.length = 0, c = 0;
      try {
        h.error(_);
      } catch {
      }
      P();
    }
  };
  return {
    readable: new ReadableStream({
      start(_) {
        h = _;
      },
      pull() {
        if (a.length > 0) return H();
        if (y) {
          B(), h.close();
          return;
        }
        return new Promise((_) => {
          d = _;
        });
      },
      cancel(_) {
        g || (B(), r.flow.forget(e), a.length = 0, c = 0, P(), t && t(_));
      }
    }, { highWaterMark: 0 }),
    push(_) {
      if (!(g || y)) {
        if (a.push(_), c += _.length, c > r.flow.initialWindow) {
          const A = new q("PROTOCOL", `Flow control violation on channel ${e}`);
          M(A), n && n(A);
          return;
        }
        d && (H(), P());
      }
    },
    // Fim dos dados: fecha o stream depois que a fila for consumida.
    end() {
      g || y || (y = !0, r.flow.forget(e), a.length === 0 && R(), d && a.length === 0 && (B(), h.close(), P()));
    },
    error: M,
    get queuedBytes() {
      return c;
    }
  };
}
const Eo = /^[0-9a-f]{64}$/i, ii = (r, e) => {
  if (typeof r != "string" || !Eo.test(r))
    throw new TypeError(`${e} must be a SHA-256 hex string (64 characters)`);
  return r.toLowerCase();
}, Kt = (r) => typeof r == "string" ? "path" : !r || typeof r != "object" && typeof r != "function" ? null : typeof r.getWriter == "function" ? "web" : typeof r.createWritable == "function" ? "handle" : typeof r.write == "function" && typeof r.on == "function" ? "node" : null, pa = /* @__PURE__ */ new Set(["PEER_CLOSED", "ABORTED", "TIMEOUT"]), ya = (r) => {
  if (!r || typeof r != "object" || Kt(r)) return !1;
  const e = Object.getPrototypeOf(r);
  return e === Object.prototype || e === null;
};
function ga(r) {
  let e;
  try {
    e = Ge(r);
  } catch {
    return null;
  }
  return !e || typeof e != "object" || Array.isArray(e) || e.size !== null && !wo(e.size) || e.name != null && typeof e.name != "string" || e.mime != null && (typeof e.mime != "string" || e.mime.length > 255) || e.sha256 != null && (typeof e.sha256 != "string" || !Eo.test(e.sha256)) ? null : {
    name: e.name || "file",
    size: e.size,
    mime: e.mime || "application/octet-stream",
    hash: e.hash === !0 || e.sha256 != null,
    sha256: e.sha256 != null ? e.sha256.toLowerCase() : null,
    // resumable (v3): o remetente aceita começar de um offset. Só vale com tamanho conhecido.
    resumable: e.resumable === !0 && e.size !== null && e.size > 0
  };
}
class ma {
  constructor(e) {
    this.peer = e, this.transfers = /* @__PURE__ */ new Map();
  }
  sendFile(e, t = {}) {
    if (this.peer.closed) throw new q("PEER_CLOSED", "Peer closed");
    if (t.size != null && !wo(t.size))
      throw new RangeError("opts.size must be a non-negative integer");
    let n = t.name || "file", i = t.size ?? null, a = null, c = !1;
    if (typeof Blob < "u" && e instanceof Blob)
      i = i ?? e.size, n = t.name || e.name || "file", c = !0, a = (C) => (C > 0 ? e.slice(C) : e).stream();
    else if (typeof e == "string") {
      const C = this.peer.core.opts.fsAdapter;
      if (!C) throw new Error("fsAdapter not available for string path");
      i = i ?? C.statSync(e).size;
      const k = e.replace(/\\/g, "/").split("/").pop() || "file";
      n = t.name || k, c = !0, a = (U) => C.createReadStream(e, U);
    } else if (e && typeof e == "object" && typeof e.pipe == "function") {
      const C = this.peer.core.opts.fsAdapter;
      if (C && C.fromNodeReadable)
        a = () => C.fromNodeReadable(e);
      else
        throw new Error("Node stream source requires fromNodeReadable in fsAdapter");
    } else if (e && typeof e.getReader == "function")
      a = () => e;
    else if (e instanceof Uint8Array) {
      const C = new Uint8Array(e.buffer, e.byteOffset, e.byteLength);
      i = i ?? C.length, c = !0, a = (k) => new ReadableStream({
        start(U) {
          U.enqueue(k > 0 ? C.subarray(k) : C), U.close();
        }
      });
    } else
      throw new Error("Unsupported file source");
    const h = t.sha256 != null ? ii(t.sha256, "opts.sha256") : null, d = h !== null || (t.hash ?? this.peer.core.opts.fileOptions.verifyHash), y = {
      name: String(n),
      size: i,
      mime: String(t.mime || "application/octet-stream"),
      hash: !!d
    };
    h !== null && (y.sha256 = h);
    const g = c && i !== null && i > 0 && (this.peer.protocolVersion ?? 0) >= ea;
    g && (y.resumable = !0);
    const E = qe(y), R = this.peer.nextChannelId(), B = new Lt();
    B.onListenerError = this.peer.core.onListenerError, B.id = R, B.offset = 0;
    let P = !1, H = null, M = !1, m = !1, _ = !1, A = null, x = null, v = null;
    const j = (C) => {
      if (!(m || P)) {
        if (P = !0, H = C, x)
          try {
            x.cancel(C.message);
          } catch {
          }
        M && !_ ? this.peer.flow.release(R) : v(C);
      }
    };
    return B.cancel = (C = "canceled") => {
      m || P || (this.peer.sendRaw(V.ABORT, 0, R, 0, Te(C)), j(new q("ABORTED", String(C))));
    }, B.promise = new Promise((C, k) => {
      v = (U) => {
        m || (m = !0, clearTimeout(A), this.transfers.delete(R), U ? (k(U), B.emit("error", U)) : (C(), B.emit("done")));
      }, this.transfers.set(R, {
        accept: async (U) => {
          if (m || P || M) return;
          let z = 0;
          if (U && U.length > 0) {
            let w = null;
            try {
              w = Ge(U);
            } catch {
            }
            const X = w && typeof w == "object" ? w.offset : void 0;
            if (X !== void 0) {
              if (!g || !Number.isSafeInteger(X) || X <= 0 || X >= i) {
                const Z = new q("PROTOCOL", `Invalid resume offset ${X}`);
                this.peer.sendRaw(V.ABORT, 0, R, 0, Te(Z.message, Z.code)), v(Z);
                return;
              }
              z = X;
            }
          }
          M = !0, B.offset = z, B.emit("accepted");
          const J = d && z === 0 ? this.peer.core.opts.cryptoAdapter.createHash("sha256") : null;
          this.peer.flow.open(R);
          try {
            const X = a(z).getReader();
            x = X;
            let Z = 0, re = z;
            const ue = this.peer.core.opts.chunkSize, ye = Date.now();
            for (; ; ) {
              if (P) throw H;
              if (this.peer.closed) throw new q("PEER_CLOSED", "Peer closed");
              const { done: de, value: _e } = await X.read();
              if (P) throw H;
              if (de) break;
              let Se = 0;
              for (; Se < _e.length; ) {
                if (P) throw H;
                if (this.peer.closed) throw new q("PEER_CLOSED", "Peer closed");
                const O = _e.subarray(Se, Se + ue);
                if (i !== null && re + O.length > i)
                  throw new q("PROTOCOL", `Source is larger than the declared size (${i} bytes)`);
                await this.peer.flow.acquire(R, O.length), this.peer.sendRaw(V.FILE_DATA, 0, R, Z++, O), Se += O.length, re += O.length;
                const L = (Date.now() - ye) / 1e3, W = L > 0 ? Math.round((re - z) / L) : 0;
                B.emit("progress", { sent: re, total: i, speed: W });
              }
              J && J.update(_e);
            }
            if (i !== null && re !== i)
              throw new q("PROTOCOL", `Source ended at ${re} bytes, declared size was ${i}`);
            const he = J ? J.digest("hex") : null;
            if (h !== null && he !== null && he !== h)
              throw new q("HASH_MISMATCH", `Source hash ${he} does not match opts.sha256 ${h}`);
            if (P) throw H;
            this.peer.sendRaw(V.FILE_END, cr.FIN, R, Z, qe({ sha256: he ?? h })), _ = !0, A = setTimeout(() => {
              v(new q("TIMEOUT", "File delivery not acknowledged"));
            }, this.peer.core.opts.messageTimeout || 3e4);
          } catch (w) {
            P ? v(H) : (this.peer.sendRaw(V.ABORT, 0, R, 0, Te(w.message, w.code)), v(w));
          } finally {
            this.peer.flow.release(R);
          }
        },
        reject: (U) => {
          m || M || (m = !0, this.transfers.delete(R), k(new q("REJECTED", U || "Transfer rejected by remote peer")), B.emit("rejected"));
        },
        ack: () => {
          _ && v(null);
        },
        abort: (U, z = "ABORTED") => {
          j(new q(z, U || "Transfer aborted"));
        }
      }), this.peer.sendRaw(V.FILE_OFFER, 0, R, 0, E);
    }), B.promise.catch(() => {
    }), t.signal && (t.signal.aborted ? B.cancel("AbortSignal triggered") : t.signal.addEventListener("abort", () => B.cancel("AbortSignal triggered"), { once: !0 })), B;
  }
  handleOffer(e) {
    const t = e.channelId, n = this.peer.core.opts.fileOptions, i = ga(e.payload);
    if (!i) {
      this.peer.core.emit("error", new q("PROTOCOL", "Invalid file offer")), this.peer.sendRaw(V.FILE_REJECT, 0, t, 0, Te("Invalid offer"));
      return;
    }
    if (i.size !== null && i.size > n.maxFileSize) {
      this.peer.sendRaw(V.FILE_REJECT, 0, t, 0, Te("File too large"));
      return;
    }
    const a = i.size ?? n.maxFileSize, c = new Lt();
    c.onListenerError = this.peer.core.onListenerError;
    const h = this.peer.core.opts.env;
    let d = 0, y = null, g = !1, E = !1, R = !1, B = !1;
    const P = (v, j) => {
      this.peer.sendRaw(V.ABORT, 0, t, 0, Te(v || "canceled", j));
    }, H = () => {
      B || (B = !0, this.peer.sendRaw(V.ACK, 0, t, 0), c.emit("done"));
    }, M = (v, { notifySender: j = !0 } = {}) => {
      g || (g = !0, this.transfers.delete(t), j && P(v.message, v.code), m.error(v), c.emit("error", v));
    }, m = bo(this.peer, t, {
      onCancel: (v) => {
        g = !0, this.transfers.delete(t), P(v);
      },
      onOverflow: (v) => {
        this.peer.core.emit("error", v), M(v);
      }
    }), _ = {
      stream: m.readable,
      // SHA-256 calculado na recepção (hex). Preenchido no fim, antes de 'done';
      // null se nada foi calculado (sem expectedHash e sem verificação de hash).
      hash: null,
      // Retomada: o stream entrega só os bytes a partir deste offset.
      offset: 0,
      // Junta tudo na memória, até fileOptions.maxBlobSize. Tamanho declarado
      // acima do limite: lança antes de ler (a recepção continua utilizável, ex.
      // com saveTo). Sem tamanho declarado: cancela a recepção ao passar do limite.
      blob: async () => {
        const v = n.maxBlobSize;
        if (i.size !== null && i.size - _.offset > v)
          throw new q("TOO_LARGE", `File exceeds maxBlobSize (${v} bytes): use saveTo() or read incoming.stream`);
        const j = [];
        let C = 0;
        const k = _.stream.getReader();
        for (; ; ) {
          const { done: U, value: z } = await k.read();
          if (U) break;
          if (C += z.length, C > v) {
            const J = new q("TOO_LARGE", `File exceeds maxBlobSize (${v} bytes): use saveTo() or read incoming.stream`);
            throw k.releaseLock(), M(J), J;
          }
          j.push(z);
        }
        return new Blob(j, { type: i.mime });
      },
      // Grava em partes, com backpressure (pipeTo só lê quando o destino aceita
      // mais dados; o remetente só envia o que foi lido). O destino só é
      // fechado (close: commit, no caso do FileSystemWritableFileStream e do
      // caminho no Node) depois de tamanho e hash conferidos; em qualquer falha
      // recebe abort(). WritableStream e Writable genéricos recebem os bytes
      // antes da verificação. Caminho e FileSystemFileHandle: o ACK ao
      // remetente espera o commit (falhou? o remetente recebe ABORT).
      saveTo: async (v, { keepPartial: j = !1 } = {}) => {
        const C = this.peer.core.opts.fsAdapter, k = Kt(v);
        if (!k)
          throw new TypeError("saveTo destination must be a path (Node), a WritableStream, a FileSystemFileHandle or a Node Writable");
        if (k === "path" && !(C && C.createWriteStream))
          throw new q("UNSUPPORTED", "saveTo(path) is only supported in Node");
        if (k === "node" && !(C && C.fromNodeWritable))
          throw new q("UNSUPPORTED", "Node Writable destinations require the Node entry");
        if (_.stream.locked) throw new TypeError("incoming.stream is already being read");
        const U = (k === "path" || k === "handle") && !B;
        U && (R = !0);
        const z = _.offset;
        let J;
        try {
          k === "path" ? J = C.createWriteStream(v, z, { keepPartial: j }) : k === "node" ? J = C.fromNodeWritable(v) : k === "handle" ? z > 0 ? (J = await v.createWritable({ keepExistingData: !0 }), await J.truncate(z), await J.seek(z)) : J = await v.createWritable() : J = v;
        } catch (w) {
          throw J && typeof J.abort == "function" && J.abort(w).catch(() => {
          }), _.cancel("Could not open the destination"), w;
        }
        try {
          await _.stream.pipeTo(J, { preventAbort: !0 });
        } catch (w) {
          U && E && !B && (B = !0, P(`Receiver could not save the file: ${w && w.message}`, "ABORTED"), c.emit("error", w));
          const X = j && w && pa.has(w.code);
          try {
            X ? await J.close() : await J.abort(w);
          } catch {
          }
          if (j && z > 0 && w && w.code === "HASH_MISMATCH" && (k === "path" || k === "handle"))
            try {
              k === "path" ? await C.truncate(v, 0) : await (await v.createWritable()).close(), w.partialDiscarded = !0;
            } catch {
            }
          throw w;
        }
        U && H();
      },
      cancel: (v = "canceled") => {
        M(new q("ABORTED", String(v)));
      },
      on: c.on.bind(c)
    };
    let A = !1;
    const x = {
      id: t,
      name: fa(i.name),
      size: i.size,
      mime: i.mime,
      hash: i.hash,
      sha256: i.sha256,
      resumable: i.resumable,
      // accept(), accept(opções), accept(destino) ou accept(destino, opções).
      accept: async (v, j) => {
        var w;
        if (A) throw new Error("Offer already answered");
        let C = v, k = j || {};
        ya(v) && (C = void 0, k = v);
        const U = k.expectedHash != null ? ii(k.expectedHash, "expectedHash") : null;
        if (Kt(C) === "node" && !((w = this.peer.core.opts.fsAdapter) != null && w.fromNodeWritable))
          throw new q("UNSUPPORTED", "Node Writable destinations require the Node entry");
        const z = k.offset ?? 0;
        if (!Number.isSafeInteger(z) || z < 0)
          throw new RangeError("offset must be a non-negative integer");
        if (z > 0) {
          if (!i.resumable)
            throw new q("UNSUPPORTED", "The sender does not support resuming this file");
          if (z >= i.size)
            throw new RangeError(`offset must be between 1 and ${i.size - 1} (file size ${i.size})`);
          if (U === null) throw new TypeError("Resuming requires expectedHash");
          if (k.prefix == null)
            throw new TypeError("Resuming requires prefix: the first offset bytes already received");
        }
        if (A = !0, U !== null && i.sha256 !== null && i.sha256 !== U)
          throw this.peer.sendRaw(V.FILE_REJECT, 0, t, 0, Te("Hash mismatch")), new q("HASH_MISMATCH", `Offered hash ${i.sha256} does not match expected ${U}`);
        if ((U !== null || i.hash && n.verifyHash) && (y = this.peer.core.opts.cryptoAdapter.createHash("sha256")), z > 0) {
          try {
            await this._hashPrefix(k.prefix, z, y);
          } catch (X) {
            throw A = !1, y = null, X;
          }
          if (this.peer.closed) throw new q("PEER_CLOSED", "Peer closed");
          d = z, _.offset = z;
        }
        this.transfers.set(t, {
          data: (X) => {
            if (d + X.length > a) {
              const Z = i.size !== null ? new q("PROTOCOL", `Received more data than the declared size (${i.size} bytes)`) : new q("TOO_LARGE", `File exceeds maxFileSize (${n.maxFileSize} bytes)`);
              M(Z);
              return;
            }
            m.push(X), d += X.length, c.emit("progress", { received: d, total: i.size }), y && y.update(X);
          },
          end: (X) => {
            if (i.size !== null && d !== i.size) {
              M(new q("PROTOCOL", `File ended at ${d} bytes, declared size was ${i.size}`));
              return;
            }
            if (y) {
              let Z = U ?? i.sha256;
              if (Z === null) {
                try {
                  Z = Ge(X).sha256;
                } catch {
                }
                if (typeof Z != "string") {
                  M(new q("HASH_MISMATCH", "Sender announced a hash but did not send it"));
                  return;
                }
              }
              const re = y.digest("hex");
              if (re !== Z) {
                M(new q("HASH_MISMATCH", `Hash mismatch: expected ${Z}, got ${re}`));
                return;
              }
              _.hash = re;
            }
            g = !0, E = !0, this.transfers.delete(t), m.end(), R || H();
          },
          abort: (X, Z = "ABORTED") => {
            M(new q(Z, X || "Transfer aborted"), { notifySender: !1 });
          }
        }), this.peer.sendRaw(V.FILE_ACCEPT, 0, t, 0, z > 0 ? qe({ offset: z }) : void 0);
        const J = Kt(C);
        return (J === "path" && h === "node" || J && J !== "path") && await _.saveTo(C, { keepPartial: !!k.keepPartial }), _;
      },
      reject: (v = "REJECTED") => {
        A || (A = !0, this.peer.sendRaw(V.FILE_REJECT, 0, t, 0, Te(v)));
      }
    };
    this.peer.core.listenerCount("file") > 0 ? this.peer.core.emit("file", this.peer, x) : x.reject("No handler registered for file offers");
  }
  // Lê o prefixo (os primeiros `offset` bytes, já recebidos) em partes e o
  // passa pelo hash. Precisa ter exatamente `offset` bytes.
  async _hashPrefix(e, t, n) {
    const i = this.peer.core.opts.fsAdapter;
    let a = null, c = null;
    if (e instanceof Uint8Array)
      a = e.length, c = () => new ReadableStream({ start(y) {
        y.enqueue(e), y.close();
      } });
    else if (typeof Blob < "u" && e instanceof Blob)
      a = e.size, c = () => e.stream();
    else if (typeof e == "string") {
      if (!i || !i.createReadStream) throw new q("UNSUPPORTED", "A path prefix is only supported in Node");
      a = i.statSync(e).size, c = () => i.createReadStream(e);
    } else if (e && typeof e.getReader == "function")
      c = () => e;
    else if (e && typeof e.pipe == "function" && i && i.fromNodeReadable)
      c = () => i.fromNodeReadable(e);
    else
      throw new TypeError("prefix must be a Blob, Uint8Array, ReadableStream or (Node) a path / Readable");
    if (a !== null && a !== t)
      throw new RangeError(`prefix has ${a} bytes, expected exactly ${t}`);
    const h = c().getReader();
    let d = 0;
    for (; ; ) {
      const { done: y, value: g } = await h.read();
      if (y) break;
      if (d += g.length, d > t)
        throw h.cancel().catch(() => {
        }), new RangeError(`prefix has more than ${t} bytes`);
      n.update(g);
    }
    if (d !== t) throw new RangeError(`prefix has ${d} bytes, expected exactly ${t}`);
  }
  handleControl(e, t) {
    const n = this.transfers.get(t.channelId);
    if (n) {
      if (e === V.FILE_ACCEPT && n.accept) n.accept(t.payload);
      else if (e === V.FILE_REJECT && n.reject) n.reject(aa(t.payload, "REJECTED"));
      else if (e === V.FILE_DATA && n.data) n.data(t.payload);
      else if (e === V.FILE_END && n.end) n.end(t.payload);
      else if (e === V.ACK && n.ack) n.ack();
      else if (e === V.ABORT && n.abort) {
        const { reason: i, code: a } = mr(t.payload, "ABORTED");
        n.abort(i, a);
      }
    }
  }
  destroy() {
    for (const [e, t] of this.transfers.entries())
      t.abort && t.abort("Peer closed", "PEER_CLOSED");
    this.transfers.clear();
  }
}
const Br = 64;
class _a {
  constructor(e) {
    this.peer = e, this.streams = /* @__PURE__ */ new Map(), this.writers = /* @__PURE__ */ new Map(), this.closing = /* @__PURE__ */ new Map(), this.live = /* @__PURE__ */ new Set();
  }
  async createStream(e = {}) {
    if (this.peer.closed) throw new q("PEER_CLOSED", "Peer closed");
    const t = qe(e), n = this.peer.nextChannelId();
    let i = 0;
    this.peer.flow.open(n), this.peer.sendRaw(V.STREAM_OPEN, 0, n, 0, t);
    const a = { remoteAbort: null }, c = new WritableStream({
      write: async (h) => {
        if (a.remoteAbort) throw a.remoteAbort;
        if (this.peer.closed) throw new q("PEER_CLOSED", "Peer closed");
        let d = h instanceof Uint8Array ? h : new Uint8Array(h), y = 0;
        const g = this.peer.core.opts.chunkSize;
        for (; y < d.length; ) {
          if (this.peer.closed) throw new q("PEER_CLOSED", "Peer closed");
          const E = d.subarray(y, y + g);
          try {
            await this.peer.flow.acquire(n, E.length);
          } catch (R) {
            throw a.remoteAbort || R;
          }
          this.peer.sendRaw(V.STREAM_DATA, 0, n, i++, E), y += E.length;
        }
      },
      // close() resolve quando o receptor confirmar o END (ACK).
      close: () => {
        if (this.writers.delete(n), this.peer.flow.release(n), a.remoteAbort) throw a.remoteAbort;
        if (this.peer.closed) throw new q("PEER_CLOSED", "Peer closed");
        return new Promise((h, d) => {
          const y = setTimeout(() => {
            this.closing.delete(n), d(new q("TIMEOUT", "Stream end not acknowledged"));
          }, this.peer.core.opts.messageTimeout || 3e4);
          this.closing.set(n, { resolve: h, reject: d, to: y }), this.peer.sendRaw(V.STREAM_END, cr.FIN, n, i);
        });
      },
      abort: (h) => {
        this.writers.delete(n), this.peer.flow.release(n), this.peer.sendRaw(V.ABORT, 0, n, 0, Te(h || "ABORTED"));
      }
    });
    return this.writers.set(n, a), c;
  }
  handleOpen(e) {
    const t = e.channelId, n = (c) => {
      this.peer.sendRaw(V.ABORT, 0, t, 0, Te(c || "ABORTED"));
    };
    if (this.streams.has(t)) {
      this.peer.core.emit("error", new q("PROTOCOL", `Duplicate STREAM_OPEN on channel ${t}`));
      return;
    }
    if (this.live.size >= Br) {
      this.peer.sendRaw(
        V.ABORT,
        0,
        t,
        0,
        Te(`Receiver has too many unread streams from this peer (max ${Br})`, "TOO_LARGE")
      ), this.peer.core.emit("error", new q(
        "TOO_LARGE",
        `Stream refused: ${Br} incoming streams from this peer are still unread (read each one to the end or cancel it to free a slot)`
      ));
      return;
    }
    let i;
    try {
      i = Ge(e.payload);
    } catch {
      this.peer.core.emit("error", new q("PROTOCOL", "Invalid stream metadata")), n("Invalid stream metadata");
      return;
    }
    if (this.peer.core.listenerCount("stream") === 0) {
      n("No handler registered for streams");
      return;
    }
    const a = bo(this.peer, t, {
      onCancel: (c) => {
        this.streams.delete(t), n(c);
      },
      onOverflow: (c) => {
        this.streams.delete(t), this.peer.sendRaw(V.ABORT, 0, t, 0, Te(c.message, c.code)), this.peer.core.emit("error", c);
      },
      onFinish: () => {
        this.live.delete(a);
      }
    });
    this.streams.set(t, a), this.live.add(a), this.peer.core.emit("stream", this.peer, a.readable, i);
  }
  handleData(e) {
    const t = this.streams.get(e.channelId);
    t && t.push(e.payload);
  }
  handleEnd(e) {
    const t = this.streams.get(e.channelId);
    t && (t.end(), this.streams.delete(e.channelId), this.peer.sendRaw(V.ACK, 0, e.channelId, 0));
  }
  handleAck(e) {
    const t = this.closing.get(e.channelId);
    t && (clearTimeout(t.to), this.closing.delete(e.channelId), t.resolve());
  }
  handleAbort(e) {
    const t = e.channelId, { reason: n, code: i } = mr(e.payload, "Stream aborted by remote peer"), a = this.streams.get(t);
    a && (a.error(new q(i, n)), this.streams.delete(t));
    const c = this.writers.get(t);
    c && (c.remoteAbort = new q(i, n), this.writers.delete(t), this.peer.flow.release(t));
    const h = this.closing.get(t);
    h && (clearTimeout(h.to), this.closing.delete(t), h.reject(new q(i, n)));
  }
  destroy() {
    for (const e of this.streams.values())
      e.error(new q("PEER_CLOSED", "Peer closed"));
    for (const e of this.closing.values())
      clearTimeout(e.to), e.reject(new q("PEER_CLOSED", "Peer closed"));
    this.streams.clear(), this.live.clear(), this.writers.clear(), this.closing.clear();
  }
}
const wa = 32, ba = 2500;
class Ea {
  constructor(e) {
    this.peer = e, this.pendingMeta = /* @__PURE__ */ new Map(), this.activeStreams = /* @__PURE__ */ new Set(), this.waitingStreams = /* @__PURE__ */ new Map();
  }
  sendMedia(e, t = {}) {
    if (this.peer.core.opts.env === "node")
      throw new q("UNSUPPORTED", "sendMedia is only available in browsers");
    if (!e || typeof e.getTracks != "function" || typeof e.id != "string")
      throw new TypeError("sendMedia expects a MediaStream");
    if (this.peer.closed) throw new q("PEER_CLOSED", "Peer closed");
    const n = e.id;
    return this.peer.sendRaw(V.MEDIA_INFO, 0, 0, 0, qe({
      id: n,
      meta: t
    })), this.peer.peer.addStream(e), {
      stream: e,
      stop: () => {
        e.getTracks().forEach((i) => i.stop());
        try {
          this.peer.peer.removeStream(e);
        } catch {
        }
      }
    };
  }
  handleMediaInfo(e) {
    let t;
    try {
      if (t = Ge(e.payload), !t || typeof t.id != "string") throw new Error("invalid");
    } catch {
      this.peer.core.emit("error", new q("PROTOCOL", "Invalid MEDIA_INFO payload"));
      return;
    }
    if (this.waitingStreams.get(t.id)) {
      this._emit(t.id, t.meta);
      return;
    }
    this.pendingMeta.size >= wa && this.pendingMeta.delete(this.pendingMeta.keys().next().value), this.pendingMeta.set(t.id, t.meta);
  }
  // MEDIA_INFO (DataChannel) e o stream (renegociação WebRTC) chegam por
  // caminhos diferentes, em qualquer ordem. Quem chegar por último dispara o
  // evento 'media'; sem metadados em META_WAIT_MS, emite com metadados genéricos.
  handleStream(e) {
    if (this.peer.closed || this.activeStreams.has(e.id)) return;
    if (this.activeStreams.add(e.id), this.pendingMeta.has(e.id)) {
      const n = this.pendingMeta.get(e.id);
      this.pendingMeta.delete(e.id), this.peer.core.emit("media", this.peer, e, n);
      return;
    }
    const t = setTimeout(() => this._emit(e.id, { type: "unknown" }), ba);
    this.waitingStreams.set(e.id, { stream: e, timer: t });
  }
  _emit(e, t) {
    const n = this.waitingStreams.get(e);
    n && (clearTimeout(n.timer), this.waitingStreams.delete(e), !this.peer.closed && this.peer.core.emit("media", this.peer, n.stream, t));
  }
  destroy() {
    for (const { timer: e } of this.waitingStreams.values()) clearTimeout(e);
    this.waitingStreams.clear(), this.pendingMeta.clear(), this.activeStreams.clear();
  }
}
const va = () => {
  try {
    const r = globalThis.process && globalThis.process.env;
    if (r && r.DEBUG) return r.DEBUG;
  } catch {
  }
  try {
    return globalThis.localStorage && globalThis.localStorage.getItem("debug") || "";
  } catch {
    return "";
  }
}, oi = (r) => new RegExp("^" + r.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$"), Sa = (r, e) => {
  let t = !1;
  for (const n of String(r).split(/[\s,]+/).filter(Boolean))
    if (n.startsWith("-")) {
      if (oi(n.slice(1)).test(e)) return !1;
    } else oi(n).test(e) && (t = !0);
  return t;
};
let Jt = null;
const Ta = () => {
  Jt = va();
}, vt = (r) => {
  const e = "peerlink:" + r;
  return (...t) => {
    if (Jt === null && Ta(), !Jt || !Sa(Jt, e)) return;
    const [n, ...i] = t;
    try {
      typeof n == "string" ? console.debug(`[${e}] ${n}`, ...i) : console.debug(`[${e}]`, ...t);
    } catch {
    }
  };
}, Ie = (r) => typeof r == "string" ? r.slice(0, 8) : String(r), Ct = vt("peer"), zt = 8, Aa = 3e4, si = 15e3, Ra = 64, Oa = /^[0-9a-f]{32}$/, Ca = /^[0-9a-f]{64}$/, Ia = /^a=fingerprint:[ \t]*(\S+)[ \t]+(\S+)/im, ai = (r) => {
  const e = r && typeof r.sdp == "string" ? r.sdp.match(Ia) : null;
  return e ? (e[1] + " " + e[2]).toLowerCase() : "";
}, ci = (r, e) => [
  ta,
  // fixo em v2 (ver protocol.js): igual entre v2 e v3
  r.id,
  e.id,
  r.nonce,
  e.nonce,
  r.fingerprint,
  e.fingerprint
].join("|"), Ue = "remote", It = "local", xa = {
  [V.MSG]: Ue,
  [V.MSG_REPLY]: Ue,
  [V.FILE_OFFER]: Ue,
  [V.FILE_DATA]: Ue,
  [V.FILE_END]: Ue,
  [V.STREAM_OPEN]: Ue,
  [V.STREAM_DATA]: Ue,
  [V.STREAM_END]: Ue,
  [V.CREDIT]: It,
  [V.ACK]: It,
  [V.FILE_ACCEPT]: It,
  [V.FILE_REJECT]: It
}, ka = 4294967295;
class Pa extends Lt {
  // swarm: o Swarm por onde a conexão chegou (autenticação e peer.source).
  // Sem ele (ex.: testes), vale a sala da instância.
  constructor(e, t, n = null) {
    super(), this.core = e, this._swarm = n || e._room || null, this.peer = t, this.onListenerError = e.onListenerError, this.channel = t._channel || null, this.closed = !1, this._closeReason = null, this.id = t.id || null, this.latency = 0, this.lastSeen = Le(), this._lastTrafficSent = -1 / 0, this._lastTrafficSeen = -1 / 0, this._lastPong = -1 / 0, this._heartbeatTimer = null, this.ready = !1, this._helloReceived = !1, this.isArbiter = !1, this._channelParity = null, this._channelCounter = 0, this.protocolVersion = null, this.authenticated = !1, this._nonce = Ln(16, e.opts.cryptoAdapter && e.opts.cryptoAdapter.randomBytes), this._remoteNonce = null, this._heldFrames = null, this._handshakeTimer = Re(setTimeout(() => {
      this.ready || this.closed || (Ct("handshake não concluído em %d ms, fechando", si), this._close("timeout"));
    }, si)), e._handles && e._handles.add(this), this.flow = new ia(this), this.msg = new da(this), this.files = new ma(this), this.streams = new _a(this), this.media = new Ea(this), this._sdpTransforms = [];
    const i = typeof this.peer.sdpTransform == "function" ? this.peer.sdpTransform : (a) => a;
    this.peer.sdpTransform = (a) => this._applySdpTransforms(i(a)), typeof e.opts.sdpTransform == "function" && this.addSdpTransform(e.opts.sdpTransform), this.peer.on("data", (a) => this._onData(a)), this.peer.on("close", () => this._close("connection")), this.peer.on("error", (a) => {
      this._close("connection");
    }), this.peer.on("signal", (a) => {
      this.peer.connected && !this.closed && this.sendRaw(V.RENEGOTIATE, 0, 0, 0, qe(a));
    }), this.peer.on("stream", (a) => {
      this.media.handleStream(a);
    }), this.peer.connected ? this._onConnect() : (this._heldFrames = [], this.peer.once("connect", () => this._onConnect()));
  }
  _onConnect() {
    if (this.closed) return;
    this.channel = this.peer._channel;
    const e = { v: Lr, id: this.core.id, auth: !!this._secret() };
    e.auth && (e.nonce = this._nonce), this.sendRaw(V.HELLO, 0, 0, 0, qe(e)), this._releaseFrames();
  }
  nextChannelId() {
    if (this._channelParity === null)
      throw new q("PROTOCOL", "Peer handshake not complete");
    const e = this._channelCounter;
    return this._channelCounter += 2, this._channelCounter > ka && (this._channelCounter = this._firstChannelId()), e;
  }
  _firstChannelId() {
    return this._channelParity === 0 ? 2 : 1;
  }
  _isLocalChannel(e) {
    return (e & 1) === this._channelParity;
  }
  // Responde à última mensagem recebida deste peer (semântica do P2PT).
  respond(e, t = {}) {
    return this.msg.respond(e, t);
  }
  sendRaw(e, t, n, i, a = null) {
    if (!(this.closed || !this.peer.connected))
      try {
        this.peer.send(ra(e, t, n, i, a)), e !== V.PING && e !== V.PONG && (this._lastTrafficSent = Le());
      } catch {
        this._close("connection");
      }
  }
  _onData(e) {
    if (this.closed) return;
    this.lastSeen = Le();
    const t = e instanceof Uint8Array ? e : new Uint8Array(e);
    if (t.length > Bt + lr) {
      this.core.emit("error", new q("PROTOCOL", `Frame too large: ${t.length} bytes`));
      return;
    }
    const n = na(t);
    if (!n) {
      this.core.emit("error", new q("PROTOCOL", "Malformed binary frame received"));
      return;
    }
    if (n.type !== V.PING && n.type !== V.PONG && (this._lastTrafficSeen = this.lastSeen), this._heldFrames) {
      if (this._heldFrames.length >= Ra) {
        this.core.emit("error", new q("PROTOCOL", "Too many frames during handshake")), this._close("protocol");
        return;
      }
      this._heldFrames.push(n);
      return;
    }
    this._handleFrame(n);
  }
  // Segura os frames recebidos até `promise` terminar e então os processa em ordem.
  _holdFrames(e) {
    this._heldFrames = [], e.then(() => this._releaseFrames(), (t) => {
      if (this._heldFrames = null, this.closed) return;
      const n = new q("AUTH_FAILED", `Handshake failed: ${t && t.message ? t.message : t}`);
      n.cause = t, this.core.emit("error", n), this._close("auth");
    });
  }
  // Processa, em ordem, os frames guardados por _holdFrames / antes do 'connect'.
  _releaseFrames() {
    const e = this._heldFrames;
    if (e) {
      for (this._heldFrames = null; e.length && !this.closed; )
        if (this._handleFrame(e.shift()), this._heldFrames) {
          this._heldFrames.push(...e);
          return;
        }
    }
  }
  _handleFrame(e) {
    if (this.closed) return;
    if (e.type === V.HELLO) {
      this._onHello(e);
      return;
    }
    if (e.type === V.AUTH) {
      this._onAuth(e);
      return;
    }
    if (e.type === V.HELLO_ACK) {
      this._onHelloAck();
      return;
    }
    if (!this.ready) {
      this.core.emit("error", new q("PROTOCOL", `Frame type ${e.type} received before HELLO`));
      return;
    }
    const t = xa[e.type];
    if (t) {
      const n = e.channelId !== 0 && this._isLocalChannel(e.channelId), i = e.channelId !== 0 && !n;
      if (t === It && !n || t === Ue && !i) {
        this.core.emit("error", new q("PROTOCOL", `Invalid channelId ${e.channelId} for frame type ${e.type}`));
        return;
      }
    }
    this._dispatch(e);
  }
  // Deduplicação: o mesmo peer pode chegar por várias conexões (um tracker
  // diferente cada). Para os dois lados manterem a MESMA conexão, só o peer de
  // menor id decide (árbitro): aceita a primeira conexão viva e fecha as demais,
  // confirmando a escolhida com HELLO_ACK. O outro lado só registra/anuncia a
  // conexão ao receber o HELLO_ACK.
  _onHello(e) {
    if (this._helloReceived) return;
    let t;
    try {
      if (t = Ge(e.payload), !t || typeof t != "object") throw new Error("not an object");
    } catch {
      this.core.emit("error", new q("PROTOCOL", "Invalid HELLO payload")), this._close("protocol");
      return;
    }
    const n = t.v === void 0 ? 1 : t.v;
    if (!Number.isSafeInteger(n) || n < ri) {
      this.core.emit("error", new q(
        "PROTOCOL",
        `Incompatible peer protocol version ${n} (this peer speaks ${ri}..${Lr})`
      )), this._close("protocol");
      return;
    }
    const i = t.id;
    if (typeof i != "string" || i.length === 0 || i.length > 128) {
      this.core.emit("error", new q("PROTOCOL", "Invalid HELLO peer id")), this._close("protocol");
      return;
    }
    if (i === this.core.id) {
      this._close("protocol");
      return;
    }
    const a = !!this._secret();
    if (t.auth === !0) {
      if (!a) {
        this.core.emit("error", new q("AUTH_FAILED", "Peer requires a secret, but none is configured")), this._close("auth");
        return;
      }
      if (typeof t.nonce != "string" || !Oa.test(t.nonce)) {
        this.core.emit("error", new q("PROTOCOL", "Invalid HELLO nonce")), this._close("protocol");
        return;
      }
    } else if (a) {
      this.core.emit("error", new q("AUTH_FAILED", "Peer did not authenticate with the secret")), this._close("auth");
      return;
    }
    if (this._helloReceived = !0, this.id = i, this.protocolVersion = Math.min(n, Lr), this._channelParity = this.core.id < i ? 0 : 1, this._channelCounter = this._firstChannelId(), this.isArbiter = this.core.id < i, a) {
      this._remoteNonce = t.nonce, this._holdFrames(this._sendAuth());
      return;
    }
    this._onAuthenticated();
  }
  // --- API pública da conexão WebRTC -----------------------------------------
  // RTCPeerConnection desta conexão (null se indisponível, ex.: já fechada).
  // Para ajustes avançados: getSenders()/setParameters(), eventos de sinalização...
  get connection() {
    return this.closed ? null : this.peer && this.peer._pc || null;
  }
  // Fingerprints DTLS das duas pontas ('algoritmo valor', minúsculas; '' se
  // indisponível). São as mesmas amarradas à prova do `secret`.
  getFingerprints() {
    return this._fingerprints();
  }
  // Por que a conexão fechou (null enquanto aberta):
  //   local      close() chamado pelo app
  //   timeout    handshake não concluído ou heartbeat sem resposta
  //   connection o WebRTC caiu (close/erro do simple-peer, ICE falhou, envio falhou)
  //   protocol   frame ou handshake inválido, versão incompatível
  //   auth       secret ausente/errado, ou id diferente do esperado no dial
  //   replaced   deduplicação: outra conexão com o mesmo peer ficou no lugar
  //   paused     pause()
  //   destroyed  destroy()
  get closeReason() {
    return this._closeReason;
  }
  // Por onde a conexão chegou: 'room' (sala de start()), 'listen' (alguém
  // discou para nós) ou 'dial' (nós discamos).
  get source() {
    return this._swarm ? this._swarm.mode : "room";
  }
  // Segredo que autentica esta conexão: o do swarm por onde ela chegou.
  _secret() {
    return this._swarm ? this._swarm.secret : this.core.opts.secret || null;
  }
  // Estatísticas do RTCPeerConnection (RTCStatsReport), ou null.
  async getStats() {
    const e = this.connection;
    if (!e || typeof e.getStats != "function") return null;
    try {
      return await e.getStats();
    } catch {
      return null;
    }
  }
  // Rota em uso: { type: 'direct' | 'relay', local, remote, protocol,
  // relayProtocol, rtt } a partir do par de candidatos selecionado, ou null
  // enquanto não há par selecionado (ou sem getStats).
  async getConnectionInfo() {
    const e = await this.getStats();
    if (!e || typeof e.forEach != "function" || typeof e.get != "function") return null;
    let t = null;
    if (e.forEach((c) => {
      !t && c.type === "transport" && c.selectedCandidatePairId && (t = e.get(c.selectedCandidatePairId) || null);
    }), t || e.forEach((c) => {
      !t && c.type === "candidate-pair" && (c.selected || c.nominated) && c.state === "succeeded" && (t = c);
    }), !t) return null;
    const n = e.get(t.localCandidateId) || {}, i = e.get(t.remoteCandidateId) || {};
    return {
      type: n.candidateType === "relay" || i.candidateType === "relay" ? "relay" : "direct",
      local: n.candidateType || null,
      // host | srflx | prflx | relay
      remote: i.candidateType || null,
      protocol: n.protocol || null,
      // udp | tcp
      relayProtocol: n.relayProtocol || null,
      // udp | tcp | tls (só com relay local)
      rtt: Number.isFinite(t.currentRoundTripTime) ? Math.round(t.currentRoundTripTime * 1e3) : null
    };
  }
  // Acrescenta uma transformação ao SDP das próximas ofertas/respostas desta
  // conexão (renegociações, ex.: ao adicionar mídia). As transformações rodam
  // na ordem em que foram adicionadas. Retorna uma função que a remove.
  addSdpTransform(e) {
    if (typeof e != "function") throw new TypeError("addSdpTransform expects a function (sdp) => sdp");
    return this._sdpTransforms.push(e), () => {
      const t = this._sdpTransforms.indexOf(e);
      t !== -1 && this._sdpTransforms.splice(t, 1);
    };
  }
  // Uma transformação que lança ou não devolve string é ignorada (o SDP segue
  // sem ela) e reportada como 'error' LISTENER: nunca derruba a negociação.
  _applySdpTransforms(e) {
    let t = e;
    for (const n of this._sdpTransforms.slice())
      try {
        const i = n(t, this);
        if (typeof i == "string") t = i;
        else throw new TypeError("sdpTransform must return a string");
      } catch (i) {
        this.core.onListenerError(i, "sdpTransform");
      }
    return t;
  }
  _fingerprints() {
    const e = this.peer && this.peer._pc;
    try {
      return { local: ai(e && e.localDescription), remote: ai(e && e.remoteDescription) };
    } catch {
      return { local: "", remote: "" };
    }
  }
  _authParties() {
    const e = this._fingerprints();
    return {
      local: { id: this.core.id, nonce: this._nonce, fingerprint: e.local },
      remote: { id: this.id, nonce: this._remoteNonce, fingerprint: e.remote }
    };
  }
  async _sendAuth() {
    const { local: e, remote: t } = this._authParties(), n = await this.core.opts.cryptoAdapter.hmacSha256(this._secret(), ci(e, t));
    this.sendRaw(V.AUTH, 0, 0, 0, qe({ proof: n }));
  }
  _onAuth(e) {
    if (!this._secret() || !this._helloReceived || this.authenticated) {
      this.core.emit("error", new q("PROTOCOL", "Unexpected AUTH")), this._close("protocol");
      return;
    }
    let t;
    try {
      t = Ge(e.payload).proof;
    } catch {
    }
    if (typeof t != "string" || !Ca.test(t)) {
      this.core.emit("error", new q("PROTOCOL", "Invalid AUTH payload")), this._close("protocol");
      return;
    }
    this._holdFrames(this._verifyAuth(t));
  }
  async _verifyAuth(e) {
    const { local: t, remote: n } = this._authParties(), i = await this.core.opts.cryptoAdapter.hmacSha256(this._secret(), ci(n, t));
    if (!this.closed) {
      if (!ca(e, i)) {
        Ct("peer %s falhou na autenticação", Ie(this.id));
        const a = new q("AUTH_FAILED", "Peer failed to prove the shared secret");
        a.peerId = this.id, this.core.emit("error", a), this._close("auth");
        return;
      }
      this._onAuthenticated();
    }
  }
  // HELLO (e, com secret, AUTH) conferidos: o árbitro decide a deduplicação.
  _onAuthenticated() {
    if (this.authenticated = !0, !this.isArbiter) return;
    const e = this.id, t = this.core.peers.get(e);
    if (t && t !== this) {
      if (t.isAlive()) {
        this._close("replaced");
        return;
      }
      t._close("replaced");
    }
    this.sendRaw(V.HELLO_ACK, 0, 0, 0), this._announce();
  }
  _onHelloAck() {
    if (!this._helloReceived || !this.authenticated || this.isArbiter || this.ready) {
      this.core.emit("error", new q("PROTOCOL", "Unexpected HELLO_ACK"));
      return;
    }
    const e = this.core.peers.get(this.id);
    e && e !== this && e._close("replaced"), this._announce();
  }
  _announce() {
    if (this.core.paused || this.core.destroyed) {
      this._close(this.core.destroyed ? "destroyed" : "paused");
      return;
    }
    const e = this._swarm;
    if (e && typeof e.acceptPeer == "function" && !e.acceptPeer(this)) {
      this._close("auth");
      return;
    }
    clearTimeout(this._handshakeTimer), this._handshakeTimer = null, this.ready = !0, this.core.peers.set(this.id, this), Ct("peer %s conectado (%s)", Ie(this.id), this.isArbiter ? "árbitro" : "não árbitro"), this._startHeartbeat(), this.core.emit("peerconnect", this), e && typeof e.onPeerConnect == "function" && e.onPeerConnect(this);
  }
  // Heartbeat: PING no canal 0; o remoto devolve PONG com o mesmo timestamp, o
  // que dá a latência (RTT). Qualquer frame recebido conta como sinal de vida;
  // sem nenhum por heartbeatTimeout, a conexão é dada como morta e fechada (o
  // ICE pode levar bem mais tempo para perceber).
  _startHeartbeat() {
    const { heartbeatInterval: e, heartbeatTimeout: t } = this.core.opts;
    e && (this.lastSeen = Le(), this._heartbeatTimer = Re(setInterval(() => {
      if (this.closed) return;
      const n = Le() - this.lastSeen;
      if (n > t) {
        Ct("peer %s sem resposta há %d ms, fechando", Ie(this.id), Math.round(n)), this._close("timeout");
        return;
      }
      this._shouldPing(e, t) && this._sendPing();
    }, e)));
  }
  // Antes, os dois lados faziam PING a cada intervalo (PING + PONG de cada
  // lado). Agora, quando o timeout dá folga (≥ 3 intervalos, como no padrão):
  //   - só o árbitro faz o PING periódico, e o pula se houve tráfego nos dois
  //     sentidos no último intervalo (os dois lados já têm sinal de vida);
  //   - o outro lado só faz PING se ficou mais de 1,5 intervalo sem ouvir nada
  //     (reserva) ou para atualizar a própria latência a cada LATENCY_REFRESH.
  // No pior caso cada lado fica ~2 intervalos + RTT sem ouvir o outro, dentro
  // do timeout. Compatível com versões antigas: todo peer responde a PING, e
  // as antigas continuam fazendo PING sempre.
  _shouldPing(e, t) {
    if (t < 3 * e) return !0;
    const n = Le(), i = n - this.lastSeen;
    return this.isArbiter ? !(n - this._lastTrafficSeen < e && n - this._lastTrafficSent < e) : i > 1.5 * e || n - this._lastPong > Aa;
  }
  _sendPing() {
    const e = new Uint8Array(zt);
    new DataView(e.buffer).setFloat64(0, Le(), !1), this.sendRaw(V.PING, 0, 0, 0, e);
  }
  _onPong(e) {
    if (!e || e.byteLength !== zt) return;
    const t = new DataView(e.buffer, e.byteOffset, zt).getFloat64(0, !1), n = Le() - t;
    !Number.isFinite(n) || n < 0 || n > 10 * 60 * 1e3 || (this.latency = Math.round(n), this._lastPong = Le());
  }
  isAlive() {
    if (this.closed || !this.peer.connected) return !1;
    const { heartbeatInterval: e, heartbeatTimeout: t } = this.core.opts;
    return !e || Le() - this.lastSeen <= t;
  }
  _dispatch(e) {
    if (e.type === V.CREDIT) {
      if (e.payload && e.payload.byteLength >= 4) {
        const t = new DataView(e.payload.buffer, e.payload.byteOffset).getUint32(0, !1);
        this.flow.addCredits(e.channelId, t);
      }
      return;
    }
    if (e.type === V.MSG)
      this.msg.handleMsg(e, !1);
    else if (e.type === V.MSG_REPLY)
      this.msg.handleMsg(e, !0);
    else if (e.type === V.FILE_OFFER)
      this.files.handleOffer(e);
    else if (e.type >= 17 && e.type <= 20)
      this.files.handleControl(e.type, e);
    else if (e.type === V.STREAM_OPEN)
      this.streams.handleOpen(e);
    else if (e.type === V.STREAM_DATA)
      this.streams.handleData(e);
    else if (e.type === V.STREAM_END)
      this.streams.handleEnd(e);
    else if (e.type === V.ACK)
      this.msg.handleAck(e), this.files.handleControl(e.type, e), this.streams.handleAck(e);
    else if (e.type === V.ABORT)
      this.msg.handleAbort(e), this.files.handleControl(e.type, e), this.streams.handleAbort(e);
    else if (e.type === V.MEDIA_INFO)
      this.media.handleMediaInfo(e);
    else if (e.type === V.PING)
      e.payload && e.payload.byteLength === zt && this.sendRaw(V.PONG, 0, 0, 0, e.payload);
    else if (e.type === V.PONG)
      this._onPong(e.payload);
    else if (e.type === V.RENEGOTIATE) {
      let t;
      try {
        t = Ge(e.payload);
      } catch {
        this.core.emit("error", new q("PROTOCOL", "Invalid RENEGOTIATE payload"));
        return;
      }
      try {
        this.peer.signal(t);
      } catch (n) {
        const i = new q("PROTOCOL", `Renegotiation failed: ${n && n.message ? n.message : n}`);
        i.cause = n, this.core.emit("error", i);
      }
    } else
      this.core.emit("error", new q("PROTOCOL", `Unknown frame type: ${e.type}`));
  }
  // Fecha a conexão a pedido do app.
  close() {
    this._close("local");
  }
  _close(e) {
    if (this.closed) return;
    this.closed = !0, this._closeReason = e, clearInterval(this._heartbeatTimer), this._heartbeatTimer = null, clearTimeout(this._handshakeTimer), this._handshakeTimer = null, this._heldFrames = null, this.core._handles && this.core._handles.delete(this);
    let t = !1;
    this.id && this.core.peers.get(this.id) === this && (this.core.peers.delete(this.id), t = !0), this.ready && Ct("peer %s fechado", Ie(this.id)), this.flow.destroy(), this.msg.destroy(), this.files.destroy(), this.streams.destroy(), this.media.destroy();
    try {
      this.peer.destroy();
    } catch {
    }
    if (this.emit("close"), this.ready && this.core.emit("peerclose", this, e), t && typeof this.core._onPeerRemoved == "function" && this.core._onPeerRemoved(this), !this.ready && this.authenticated && this._swarm && typeof this._swarm.onDuplicate == "function") {
      const n = this.id && this.core.peers.get(this.id);
      n && n !== this && n.isAlive() && this._swarm.onDuplicate(n);
    }
  }
}
var xe = typeof globalThis < "u" ? globalThis : typeof window < "u" ? window : typeof global < "u" ? global : typeof self < "u" ? self : {};
function vo(r) {
  return r && r.__esModule && Object.prototype.hasOwnProperty.call(r, "default") ? r.default : r;
}
function Fa(r) {
  if (r.__esModule) return r;
  var e = r.default;
  if (typeof e == "function") {
    var t = function n() {
      return this instanceof n ? Reflect.construct(e, arguments, this.constructor) : e.apply(this, arguments);
    };
    t.prototype = e.prototype;
  } else t = {};
  return Object.defineProperty(t, "__esModule", { value: !0 }), Object.keys(r).forEach(function(n) {
    var i = Object.getOwnPropertyDescriptor(r, n);
    Object.defineProperty(t, n, i.get ? i : {
      enumerable: !0,
      get: function() {
        return r[n];
      }
    });
  }), t;
}
var _r = { exports: {} };
function La(r) {
  return r && r.__esModule && Object.prototype.hasOwnProperty.call(r, "default") ? r.default : r;
}
var So = { exports: {} }, be = So.exports = {}, Be, Me;
function yn() {
  throw new Error("setTimeout has not been defined");
}
function gn() {
  throw new Error("clearTimeout has not been defined");
}
(function() {
  try {
    typeof setTimeout == "function" ? Be = setTimeout : Be = yn;
  } catch {
    Be = yn;
  }
  try {
    typeof clearTimeout == "function" ? Me = clearTimeout : Me = gn;
  } catch {
    Me = gn;
  }
})();
function To(r) {
  if (Be === setTimeout)
    return setTimeout(r, 0);
  if ((Be === yn || !Be) && setTimeout)
    return Be = setTimeout, setTimeout(r, 0);
  try {
    return Be(r, 0);
  } catch {
    try {
      return Be.call(null, r, 0);
    } catch {
      return Be.call(this, r, 0);
    }
  }
}
function Ba(r) {
  if (Me === clearTimeout)
    return clearTimeout(r);
  if ((Me === gn || !Me) && clearTimeout)
    return Me = clearTimeout, clearTimeout(r);
  try {
    return Me(r);
  } catch {
    try {
      return Me.call(null, r);
    } catch {
      return Me.call(this, r);
    }
  }
}
var We = [], gt = !1, tt, Xt = -1;
function Ma() {
  !gt || !tt || (gt = !1, tt.length ? We = tt.concat(We) : Xt = -1, We.length && Ao());
}
function Ao() {
  if (!gt) {
    var r = To(Ma);
    gt = !0;
    for (var e = We.length; e; ) {
      for (tt = We, We = []; ++Xt < e; )
        tt && tt[Xt].run();
      Xt = -1, e = We.length;
    }
    tt = null, gt = !1, Ba(r);
  }
}
be.nextTick = function(r) {
  var e = new Array(arguments.length - 1);
  if (arguments.length > 1)
    for (var t = 1; t < arguments.length; t++)
      e[t - 1] = arguments[t];
  We.push(new Ro(r, e)), We.length === 1 && !gt && To(Ao);
};
function Ro(r, e) {
  this.fun = r, this.array = e;
}
Ro.prototype.run = function() {
  this.fun.apply(null, this.array);
};
be.title = "browser";
be.browser = !0;
be.env = {};
be.argv = [];
be.version = "";
be.versions = {};
function Ve() {
}
be.on = Ve;
be.addListener = Ve;
be.once = Ve;
be.off = Ve;
be.removeListener = Ve;
be.removeAllListeners = Ve;
be.emit = Ve;
be.prependListener = Ve;
be.prependOnceListener = Ve;
be.listeners = function(r) {
  return [];
};
be.binding = function(r) {
  throw new Error("process.binding is not supported");
};
be.cwd = function() {
  return "/";
};
be.chdir = function(r) {
  throw new Error("process.chdir is not supported");
};
be.umask = function() {
  return 0;
};
var Da = So.exports;
const te = /* @__PURE__ */ La(Da);
var nt = {};
(function(r) {
  Object.defineProperties(r, { __esModule: { value: !0 }, [Symbol.toStringTag]: { value: "Module" } });
  var e = {}, t = {};
  t.byteLength = g, t.toByteArray = R, t.fromByteArray = H;
  for (var n = [], i = [], a = typeof Uint8Array < "u" ? Uint8Array : Array, c = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", h = 0, d = c.length; h < d; ++h)
    n[h] = c[h], i[c.charCodeAt(h)] = h;
  i[45] = 62, i[95] = 63;
  function y(_) {
    var A = _.length;
    if (A % 4 > 0)
      throw new Error("Invalid string. Length must be a multiple of 4");
    var x = _.indexOf("=");
    x === -1 && (x = A);
    var v = x === A ? 0 : 4 - x % 4;
    return [x, v];
  }
  function g(_) {
    var A = y(_), x = A[0], v = A[1];
    return (x + v) * 3 / 4 - v;
  }
  function E(_, A, x) {
    return (A + x) * 3 / 4 - x;
  }
  function R(_) {
    var A, x = y(_), v = x[0], j = x[1], C = new a(E(_, v, j)), k = 0, U = j > 0 ? v - 4 : v, z;
    for (z = 0; z < U; z += 4)
      A = i[_.charCodeAt(z)] << 18 | i[_.charCodeAt(z + 1)] << 12 | i[_.charCodeAt(z + 2)] << 6 | i[_.charCodeAt(z + 3)], C[k++] = A >> 16 & 255, C[k++] = A >> 8 & 255, C[k++] = A & 255;
    return j === 2 && (A = i[_.charCodeAt(z)] << 2 | i[_.charCodeAt(z + 1)] >> 4, C[k++] = A & 255), j === 1 && (A = i[_.charCodeAt(z)] << 10 | i[_.charCodeAt(z + 1)] << 4 | i[_.charCodeAt(z + 2)] >> 2, C[k++] = A >> 8 & 255, C[k++] = A & 255), C;
  }
  function B(_) {
    return n[_ >> 18 & 63] + n[_ >> 12 & 63] + n[_ >> 6 & 63] + n[_ & 63];
  }
  function P(_, A, x) {
    for (var v, j = [], C = A; C < x; C += 3)
      v = (_[C] << 16 & 16711680) + (_[C + 1] << 8 & 65280) + (_[C + 2] & 255), j.push(B(v));
    return j.join("");
  }
  function H(_) {
    for (var A, x = _.length, v = x % 3, j = [], C = 16383, k = 0, U = x - v; k < U; k += C)
      j.push(P(_, k, k + C > U ? U : k + C));
    return v === 1 ? (A = _[x - 1], j.push(
      n[A >> 2] + n[A << 4 & 63] + "=="
    )) : v === 2 && (A = (_[x - 2] << 8) + _[x - 1], j.push(
      n[A >> 10] + n[A >> 4 & 63] + n[A << 2 & 63] + "="
    )), j.join("");
  }
  var M = {};
  /*! ieee754. BSD-3-Clause License. Feross Aboukhadijeh <https://feross.org/opensource> */
  M.read = function(_, A, x, v, j) {
    var C, k, U = j * 8 - v - 1, z = (1 << U) - 1, J = z >> 1, w = -7, X = x ? j - 1 : 0, Z = x ? -1 : 1, re = _[A + X];
    for (X += Z, C = re & (1 << -w) - 1, re >>= -w, w += U; w > 0; C = C * 256 + _[A + X], X += Z, w -= 8)
      ;
    for (k = C & (1 << -w) - 1, C >>= -w, w += v; w > 0; k = k * 256 + _[A + X], X += Z, w -= 8)
      ;
    if (C === 0)
      C = 1 - J;
    else {
      if (C === z)
        return k ? NaN : (re ? -1 : 1) * (1 / 0);
      k = k + Math.pow(2, v), C = C - J;
    }
    return (re ? -1 : 1) * k * Math.pow(2, C - v);
  }, M.write = function(_, A, x, v, j, C) {
    var k, U, z, J = C * 8 - j - 1, w = (1 << J) - 1, X = w >> 1, Z = j === 23 ? Math.pow(2, -24) - Math.pow(2, -77) : 0, re = v ? 0 : C - 1, ue = v ? 1 : -1, ye = A < 0 || A === 0 && 1 / A < 0 ? 1 : 0;
    for (A = Math.abs(A), isNaN(A) || A === 1 / 0 ? (U = isNaN(A) ? 1 : 0, k = w) : (k = Math.floor(Math.log(A) / Math.LN2), A * (z = Math.pow(2, -k)) < 1 && (k--, z *= 2), k + X >= 1 ? A += Z / z : A += Z * Math.pow(2, 1 - X), A * z >= 2 && (k++, z /= 2), k + X >= w ? (U = 0, k = w) : k + X >= 1 ? (U = (A * z - 1) * Math.pow(2, j), k = k + X) : (U = A * Math.pow(2, X - 1) * Math.pow(2, j), k = 0)); j >= 8; _[x + re] = U & 255, re += ue, U /= 256, j -= 8)
      ;
    for (k = k << j | U, J += j; J > 0; _[x + re] = k & 255, re += ue, k /= 256, J -= 8)
      ;
    _[x + re - ue] |= ye * 128;
  };
  /*!
   * The buffer module from node.js, for the browser.
   *
   * @author   Feross Aboukhadijeh <https://feross.org>
   * @license  MIT
   */
  (function(_) {
    const A = t, x = M, v = typeof Symbol == "function" && typeof Symbol.for == "function" ? Symbol.for("nodejs.util.inspect.custom") : null;
    _.Buffer = w, _.SlowBuffer = L, _.INSPECT_MAX_BYTES = 50;
    const j = 2147483647;
    _.kMaxLength = j;
    const { Uint8Array: C, ArrayBuffer: k, SharedArrayBuffer: U } = globalThis;
    w.TYPED_ARRAY_SUPPORT = z(), !w.TYPED_ARRAY_SUPPORT && typeof console < "u" && typeof console.error == "function" && console.error(
      "This browser lacks typed array (Uint8Array) support which is required by `buffer` v5.x. Use `buffer` v4.x if you require old browser support."
    );
    function z() {
      try {
        const l = new C(1), o = { foo: function() {
          return 42;
        } };
        return Object.setPrototypeOf(o, C.prototype), Object.setPrototypeOf(l, o), l.foo() === 42;
      } catch {
        return !1;
      }
    }
    Object.defineProperty(w.prototype, "parent", {
      enumerable: !0,
      get: function() {
        if (w.isBuffer(this))
          return this.buffer;
      }
    }), Object.defineProperty(w.prototype, "offset", {
      enumerable: !0,
      get: function() {
        if (w.isBuffer(this))
          return this.byteOffset;
      }
    });
    function J(l) {
      if (l > j)
        throw new RangeError('The value "' + l + '" is invalid for option "size"');
      const o = new C(l);
      return Object.setPrototypeOf(o, w.prototype), o;
    }
    function w(l, o, s) {
      if (typeof l == "number") {
        if (typeof o == "string")
          throw new TypeError(
            'The "string" argument must be of type string. Received type number'
          );
        return ue(l);
      }
      return X(l, o, s);
    }
    w.poolSize = 8192;
    function X(l, o, s) {
      if (typeof l == "string")
        return ye(l, o);
      if (k.isView(l))
        return de(l);
      if (l == null)
        throw new TypeError(
          "The first argument must be one of type string, Buffer, ArrayBuffer, Array, or Array-like Object. Received type " + typeof l
        );
      if (Pe(l, k) || l && Pe(l.buffer, k) || typeof U < "u" && (Pe(l, U) || l && Pe(l.buffer, U)))
        return _e(l, o, s);
      if (typeof l == "number")
        throw new TypeError(
          'The "value" argument must not be of type number. Received type number'
        );
      const u = l.valueOf && l.valueOf();
      if (u != null && u !== l)
        return w.from(u, o, s);
      const b = Se(l);
      if (b) return b;
      if (typeof Symbol < "u" && Symbol.toPrimitive != null && typeof l[Symbol.toPrimitive] == "function")
        return w.from(l[Symbol.toPrimitive]("string"), o, s);
      throw new TypeError(
        "The first argument must be one of type string, Buffer, ArrayBuffer, Array, or Array-like Object. Received type " + typeof l
      );
    }
    w.from = function(l, o, s) {
      return X(l, o, s);
    }, Object.setPrototypeOf(w.prototype, C.prototype), Object.setPrototypeOf(w, C);
    function Z(l) {
      if (typeof l != "number")
        throw new TypeError('"size" argument must be of type number');
      if (l < 0)
        throw new RangeError('The value "' + l + '" is invalid for option "size"');
    }
    function re(l, o, s) {
      return Z(l), l <= 0 ? J(l) : o !== void 0 ? typeof s == "string" ? J(l).fill(o, s) : J(l).fill(o) : J(l);
    }
    w.alloc = function(l, o, s) {
      return re(l, o, s);
    };
    function ue(l) {
      return Z(l), J(l < 0 ? 0 : O(l) | 0);
    }
    w.allocUnsafe = function(l) {
      return ue(l);
    }, w.allocUnsafeSlow = function(l) {
      return ue(l);
    };
    function ye(l, o) {
      if ((typeof o != "string" || o === "") && (o = "utf8"), !w.isEncoding(o))
        throw new TypeError("Unknown encoding: " + o);
      const s = W(l, o) | 0;
      let u = J(s);
      const b = u.write(l, o);
      return b !== s && (u = u.slice(0, b)), u;
    }
    function he(l) {
      const o = l.length < 0 ? 0 : O(l.length) | 0, s = J(o);
      for (let u = 0; u < o; u += 1)
        s[u] = l[u] & 255;
      return s;
    }
    function de(l) {
      if (Pe(l, C)) {
        const o = new C(l);
        return _e(o.buffer, o.byteOffset, o.byteLength);
      }
      return he(l);
    }
    function _e(l, o, s) {
      if (o < 0 || l.byteLength < o)
        throw new RangeError('"offset" is outside of buffer bounds');
      if (l.byteLength < o + (s || 0))
        throw new RangeError('"length" is outside of buffer bounds');
      let u;
      return o === void 0 && s === void 0 ? u = new C(l) : s === void 0 ? u = new C(l, o) : u = new C(l, o, s), Object.setPrototypeOf(u, w.prototype), u;
    }
    function Se(l) {
      if (w.isBuffer(l)) {
        const o = O(l.length) | 0, s = J(o);
        return s.length === 0 || l.copy(s, 0, 0, o), s;
      }
      if (l.length !== void 0)
        return typeof l.length != "number" || kr(l.length) ? J(0) : he(l);
      if (l.type === "Buffer" && Array.isArray(l.data))
        return he(l.data);
    }
    function O(l) {
      if (l >= j)
        throw new RangeError("Attempt to allocate Buffer larger than maximum size: 0x" + j.toString(16) + " bytes");
      return l | 0;
    }
    function L(l) {
      return +l != l && (l = 0), w.alloc(+l);
    }
    w.isBuffer = function(o) {
      return o != null && o._isBuffer === !0 && o !== w.prototype;
    }, w.compare = function(o, s) {
      if (Pe(o, C) && (o = w.from(o, o.offset, o.byteLength)), Pe(s, C) && (s = w.from(s, s.offset, s.byteLength)), !w.isBuffer(o) || !w.isBuffer(s))
        throw new TypeError(
          'The "buf1", "buf2" arguments must be one of type Buffer or Uint8Array'
        );
      if (o === s) return 0;
      let u = o.length, b = s.length;
      for (let I = 0, D = Math.min(u, b); I < D; ++I)
        if (o[I] !== s[I]) {
          u = o[I], b = s[I];
          break;
        }
      return u < b ? -1 : b < u ? 1 : 0;
    }, w.isEncoding = function(o) {
      switch (String(o).toLowerCase()) {
        case "hex":
        case "utf8":
        case "utf-8":
        case "ascii":
        case "latin1":
        case "binary":
        case "base64":
        case "ucs2":
        case "ucs-2":
        case "utf16le":
        case "utf-16le":
          return !0;
        default:
          return !1;
      }
    }, w.concat = function(o, s) {
      if (!Array.isArray(o))
        throw new TypeError('"list" argument must be an Array of Buffers');
      if (o.length === 0)
        return w.alloc(0);
      let u;
      if (s === void 0)
        for (s = 0, u = 0; u < o.length; ++u)
          s += o[u].length;
      const b = w.allocUnsafe(s);
      let I = 0;
      for (u = 0; u < o.length; ++u) {
        let D = o[u];
        if (Pe(D, C))
          I + D.length > b.length ? (w.isBuffer(D) || (D = w.from(D)), D.copy(b, I)) : C.prototype.set.call(
            b,
            D,
            I
          );
        else if (w.isBuffer(D))
          D.copy(b, I);
        else
          throw new TypeError('"list" argument must be an Array of Buffers');
        I += D.length;
      }
      return b;
    };
    function W(l, o) {
      if (w.isBuffer(l))
        return l.length;
      if (k.isView(l) || Pe(l, k))
        return l.byteLength;
      if (typeof l != "string")
        throw new TypeError(
          'The "string" argument must be one of type string, Buffer, or ArrayBuffer. Received type ' + typeof l
        );
      const s = l.length, u = arguments.length > 2 && arguments[2] === !0;
      if (!u && s === 0) return 0;
      let b = !1;
      for (; ; )
        switch (o) {
          case "ascii":
          case "latin1":
          case "binary":
            return s;
          case "utf8":
          case "utf-8":
            return xr(l).length;
          case "ucs2":
          case "ucs-2":
          case "utf16le":
          case "utf-16le":
            return s * 2;
          case "hex":
            return s >>> 1;
          case "base64":
            return Xn(l).length;
          default:
            if (b)
              return u ? -1 : xr(l).length;
            o = ("" + o).toLowerCase(), b = !0;
        }
    }
    w.byteLength = W;
    function Q(l, o, s) {
      let u = !1;
      if ((o === void 0 || o < 0) && (o = 0), o > this.length || ((s === void 0 || s > this.length) && (s = this.length), s <= 0) || (s >>>= 0, o >>>= 0, s <= o))
        return "";
      for (l || (l = "utf8"); ; )
        switch (l) {
          case "hex":
            return ot(this, o, s);
          case "utf8":
          case "utf-8":
            return ae(this, o, s);
          case "ascii":
            return ke(this, o, s);
          case "latin1":
          case "binary":
            return N(this, o, s);
          case "base64":
            return Y(this, o, s);
          case "ucs2":
          case "ucs-2":
          case "utf16le":
          case "utf-16le":
            return Wt(this, o, s);
          default:
            if (u) throw new TypeError("Unknown encoding: " + l);
            l = (l + "").toLowerCase(), u = !0;
        }
    }
    w.prototype._isBuffer = !0;
    function S(l, o, s) {
      const u = l[o];
      l[o] = l[s], l[s] = u;
    }
    w.prototype.swap16 = function() {
      const o = this.length;
      if (o % 2 !== 0)
        throw new RangeError("Buffer size must be a multiple of 16-bits");
      for (let s = 0; s < o; s += 2)
        S(this, s, s + 1);
      return this;
    }, w.prototype.swap32 = function() {
      const o = this.length;
      if (o % 4 !== 0)
        throw new RangeError("Buffer size must be a multiple of 32-bits");
      for (let s = 0; s < o; s += 4)
        S(this, s, s + 3), S(this, s + 1, s + 2);
      return this;
    }, w.prototype.swap64 = function() {
      const o = this.length;
      if (o % 8 !== 0)
        throw new RangeError("Buffer size must be a multiple of 64-bits");
      for (let s = 0; s < o; s += 8)
        S(this, s, s + 7), S(this, s + 1, s + 6), S(this, s + 2, s + 5), S(this, s + 3, s + 4);
      return this;
    }, w.prototype.toString = function() {
      const o = this.length;
      return o === 0 ? "" : arguments.length === 0 ? ae(this, 0, o) : Q.apply(this, arguments);
    }, w.prototype.toLocaleString = w.prototype.toString, w.prototype.equals = function(o) {
      if (!w.isBuffer(o)) throw new TypeError("Argument must be a Buffer");
      return this === o ? !0 : w.compare(this, o) === 0;
    }, w.prototype.inspect = function() {
      let o = "";
      const s = _.INSPECT_MAX_BYTES;
      return o = this.toString("hex", 0, s).replace(/(.{2})/g, "$1 ").trim(), this.length > s && (o += " ... "), "<Buffer " + o + ">";
    }, v && (w.prototype[v] = w.prototype.inspect), w.prototype.compare = function(o, s, u, b, I) {
      if (Pe(o, C) && (o = w.from(o, o.offset, o.byteLength)), !w.isBuffer(o))
        throw new TypeError(
          'The "target" argument must be one of type Buffer or Uint8Array. Received type ' + typeof o
        );
      if (s === void 0 && (s = 0), u === void 0 && (u = o ? o.length : 0), b === void 0 && (b = 0), I === void 0 && (I = this.length), s < 0 || u > o.length || b < 0 || I > this.length)
        throw new RangeError("out of range index");
      if (b >= I && s >= u)
        return 0;
      if (b >= I)
        return -1;
      if (s >= u)
        return 1;
      if (s >>>= 0, u >>>= 0, b >>>= 0, I >>>= 0, this === o) return 0;
      let D = I - b, ne = u - s;
      const ge = Math.min(D, ne), pe = this.slice(b, I), me = o.slice(s, u);
      for (let fe = 0; fe < ge; ++fe)
        if (pe[fe] !== me[fe]) {
          D = pe[fe], ne = me[fe];
          break;
        }
      return D < ne ? -1 : ne < D ? 1 : 0;
    };
    function T(l, o, s, u, b) {
      if (l.length === 0) return -1;
      if (typeof s == "string" ? (u = s, s = 0) : s > 2147483647 ? s = 2147483647 : s < -2147483648 && (s = -2147483648), s = +s, kr(s) && (s = b ? 0 : l.length - 1), s < 0 && (s = l.length + s), s >= l.length) {
        if (b) return -1;
        s = l.length - 1;
      } else if (s < 0)
        if (b) s = 0;
        else return -1;
      if (typeof o == "string" && (o = w.from(o, u)), w.isBuffer(o))
        return o.length === 0 ? -1 : F(l, o, s, u, b);
      if (typeof o == "number")
        return o = o & 255, typeof C.prototype.indexOf == "function" ? b ? C.prototype.indexOf.call(l, o, s) : C.prototype.lastIndexOf.call(l, o, s) : F(l, [o], s, u, b);
      throw new TypeError("val must be string, number or Buffer");
    }
    function F(l, o, s, u, b) {
      let I = 1, D = l.length, ne = o.length;
      if (u !== void 0 && (u = String(u).toLowerCase(), u === "ucs2" || u === "ucs-2" || u === "utf16le" || u === "utf-16le")) {
        if (l.length < 2 || o.length < 2)
          return -1;
        I = 2, D /= 2, ne /= 2, s /= 2;
      }
      function ge(me, fe) {
        return I === 1 ? me[fe] : me.readUInt16BE(fe * I);
      }
      let pe;
      if (b) {
        let me = -1;
        for (pe = s; pe < D; pe++)
          if (ge(l, pe) === ge(o, me === -1 ? 0 : pe - me)) {
            if (me === -1 && (me = pe), pe - me + 1 === ne) return me * I;
          } else
            me !== -1 && (pe -= pe - me), me = -1;
      } else
        for (s + ne > D && (s = D - ne), pe = s; pe >= 0; pe--) {
          let me = !0;
          for (let fe = 0; fe < ne; fe++)
            if (ge(l, pe + fe) !== ge(o, fe)) {
              me = !1;
              break;
            }
          if (me) return pe;
        }
      return -1;
    }
    w.prototype.includes = function(o, s, u) {
      return this.indexOf(o, s, u) !== -1;
    }, w.prototype.indexOf = function(o, s, u) {
      return T(this, o, s, u, !0);
    }, w.prototype.lastIndexOf = function(o, s, u) {
      return T(this, o, s, u, !1);
    };
    function G(l, o, s, u) {
      s = Number(s) || 0;
      const b = l.length - s;
      u ? (u = Number(u), u > b && (u = b)) : u = b;
      const I = o.length;
      u > I / 2 && (u = I / 2);
      let D;
      for (D = 0; D < u; ++D) {
        const ne = parseInt(o.substr(D * 2, 2), 16);
        if (kr(ne)) return D;
        l[s + D] = ne;
      }
      return D;
    }
    function K(l, o, s, u) {
      return qt(xr(o, l.length - s), l, s, u);
    }
    function f(l, o, s, u) {
      return qt(Ps(o), l, s, u);
    }
    function p(l, o, s, u) {
      return qt(Xn(o), l, s, u);
    }
    function $(l, o, s, u) {
      return qt(Fs(o, l.length - s), l, s, u);
    }
    w.prototype.write = function(o, s, u, b) {
      if (s === void 0)
        b = "utf8", u = this.length, s = 0;
      else if (u === void 0 && typeof s == "string")
        b = s, u = this.length, s = 0;
      else if (isFinite(s))
        s = s >>> 0, isFinite(u) ? (u = u >>> 0, b === void 0 && (b = "utf8")) : (b = u, u = void 0);
      else
        throw new Error(
          "Buffer.write(string, encoding, offset[, length]) is no longer supported"
        );
      const I = this.length - s;
      if ((u === void 0 || u > I) && (u = I), o.length > 0 && (u < 0 || s < 0) || s > this.length)
        throw new RangeError("Attempt to write outside buffer bounds");
      b || (b = "utf8");
      let D = !1;
      for (; ; )
        switch (b) {
          case "hex":
            return G(this, o, s, u);
          case "utf8":
          case "utf-8":
            return K(this, o, s, u);
          case "ascii":
          case "latin1":
          case "binary":
            return f(this, o, s, u);
          case "base64":
            return p(this, o, s, u);
          case "ucs2":
          case "ucs-2":
          case "utf16le":
          case "utf-16le":
            return $(this, o, s, u);
          default:
            if (D) throw new TypeError("Unknown encoding: " + b);
            b = ("" + b).toLowerCase(), D = !0;
        }
    }, w.prototype.toJSON = function() {
      return {
        type: "Buffer",
        data: Array.prototype.slice.call(this._arr || this, 0)
      };
    };
    function Y(l, o, s) {
      return o === 0 && s === l.length ? A.fromByteArray(l) : A.fromByteArray(l.slice(o, s));
    }
    function ae(l, o, s) {
      s = Math.min(l.length, s);
      const u = [];
      let b = o;
      for (; b < s; ) {
        const I = l[b];
        let D = null, ne = I > 239 ? 4 : I > 223 ? 3 : I > 191 ? 2 : 1;
        if (b + ne <= s) {
          let ge, pe, me, fe;
          switch (ne) {
            case 1:
              I < 128 && (D = I);
              break;
            case 2:
              ge = l[b + 1], (ge & 192) === 128 && (fe = (I & 31) << 6 | ge & 63, fe > 127 && (D = fe));
              break;
            case 3:
              ge = l[b + 1], pe = l[b + 2], (ge & 192) === 128 && (pe & 192) === 128 && (fe = (I & 15) << 12 | (ge & 63) << 6 | pe & 63, fe > 2047 && (fe < 55296 || fe > 57343) && (D = fe));
              break;
            case 4:
              ge = l[b + 1], pe = l[b + 2], me = l[b + 3], (ge & 192) === 128 && (pe & 192) === 128 && (me & 192) === 128 && (fe = (I & 15) << 18 | (ge & 63) << 12 | (pe & 63) << 6 | me & 63, fe > 65535 && fe < 1114112 && (D = fe));
          }
        }
        D === null ? (D = 65533, ne = 1) : D > 65535 && (D -= 65536, u.push(D >>> 10 & 1023 | 55296), D = 56320 | D & 1023), u.push(D), b += ne;
      }
      return ce(u);
    }
    const ee = 4096;
    function ce(l) {
      const o = l.length;
      if (o <= ee)
        return String.fromCharCode.apply(String, l);
      let s = "", u = 0;
      for (; u < o; )
        s += String.fromCharCode.apply(
          String,
          l.slice(u, u += ee)
        );
      return s;
    }
    function ke(l, o, s) {
      let u = "";
      s = Math.min(l.length, s);
      for (let b = o; b < s; ++b)
        u += String.fromCharCode(l[b] & 127);
      return u;
    }
    function N(l, o, s) {
      let u = "";
      s = Math.min(l.length, s);
      for (let b = o; b < s; ++b)
        u += String.fromCharCode(l[b]);
      return u;
    }
    function ot(l, o, s) {
      const u = l.length;
      (!o || o < 0) && (o = 0), (!s || s < 0 || s > u) && (s = u);
      let b = "";
      for (let I = o; I < s; ++I)
        b += Ls[l[I]];
      return b;
    }
    function Wt(l, o, s) {
      const u = l.slice(o, s);
      let b = "";
      for (let I = 0; I < u.length - 1; I += 2)
        b += String.fromCharCode(u[I] + u[I + 1] * 256);
      return b;
    }
    w.prototype.slice = function(o, s) {
      const u = this.length;
      o = ~~o, s = s === void 0 ? u : ~~s, o < 0 ? (o += u, o < 0 && (o = 0)) : o > u && (o = u), s < 0 ? (s += u, s < 0 && (s = 0)) : s > u && (s = u), s < o && (s = o);
      const b = this.subarray(o, s);
      return Object.setPrototypeOf(b, w.prototype), b;
    };
    function we(l, o, s) {
      if (l % 1 !== 0 || l < 0) throw new RangeError("offset is not uint");
      if (l + o > s) throw new RangeError("Trying to access beyond buffer length");
    }
    w.prototype.readUintLE = w.prototype.readUIntLE = function(o, s, u) {
      o = o >>> 0, s = s >>> 0, u || we(o, s, this.length);
      let b = this[o], I = 1, D = 0;
      for (; ++D < s && (I *= 256); )
        b += this[o + D] * I;
      return b;
    }, w.prototype.readUintBE = w.prototype.readUIntBE = function(o, s, u) {
      o = o >>> 0, s = s >>> 0, u || we(o, s, this.length);
      let b = this[o + --s], I = 1;
      for (; s > 0 && (I *= 256); )
        b += this[o + --s] * I;
      return b;
    }, w.prototype.readUint8 = w.prototype.readUInt8 = function(o, s) {
      return o = o >>> 0, s || we(o, 1, this.length), this[o];
    }, w.prototype.readUint16LE = w.prototype.readUInt16LE = function(o, s) {
      return o = o >>> 0, s || we(o, 2, this.length), this[o] | this[o + 1] << 8;
    }, w.prototype.readUint16BE = w.prototype.readUInt16BE = function(o, s) {
      return o = o >>> 0, s || we(o, 2, this.length), this[o] << 8 | this[o + 1];
    }, w.prototype.readUint32LE = w.prototype.readUInt32LE = function(o, s) {
      return o = o >>> 0, s || we(o, 4, this.length), (this[o] | this[o + 1] << 8 | this[o + 2] << 16) + this[o + 3] * 16777216;
    }, w.prototype.readUint32BE = w.prototype.readUInt32BE = function(o, s) {
      return o = o >>> 0, s || we(o, 4, this.length), this[o] * 16777216 + (this[o + 1] << 16 | this[o + 2] << 8 | this[o + 3]);
    }, w.prototype.readBigUInt64LE = Ke(function(o) {
      o = o >>> 0, lt(o, "offset");
      const s = this[o], u = this[o + 7];
      (s === void 0 || u === void 0) && Rt(o, this.length - 8);
      const b = s + this[++o] * 2 ** 8 + this[++o] * 2 ** 16 + this[++o] * 2 ** 24, I = this[++o] + this[++o] * 2 ** 8 + this[++o] * 2 ** 16 + u * 2 ** 24;
      return BigInt(b) + (BigInt(I) << BigInt(32));
    }), w.prototype.readBigUInt64BE = Ke(function(o) {
      o = o >>> 0, lt(o, "offset");
      const s = this[o], u = this[o + 7];
      (s === void 0 || u === void 0) && Rt(o, this.length - 8);
      const b = s * 2 ** 24 + this[++o] * 2 ** 16 + this[++o] * 2 ** 8 + this[++o], I = this[++o] * 2 ** 24 + this[++o] * 2 ** 16 + this[++o] * 2 ** 8 + u;
      return (BigInt(b) << BigInt(32)) + BigInt(I);
    }), w.prototype.readIntLE = function(o, s, u) {
      o = o >>> 0, s = s >>> 0, u || we(o, s, this.length);
      let b = this[o], I = 1, D = 0;
      for (; ++D < s && (I *= 256); )
        b += this[o + D] * I;
      return I *= 128, b >= I && (b -= Math.pow(2, 8 * s)), b;
    }, w.prototype.readIntBE = function(o, s, u) {
      o = o >>> 0, s = s >>> 0, u || we(o, s, this.length);
      let b = s, I = 1, D = this[o + --b];
      for (; b > 0 && (I *= 256); )
        D += this[o + --b] * I;
      return I *= 128, D >= I && (D -= Math.pow(2, 8 * s)), D;
    }, w.prototype.readInt8 = function(o, s) {
      return o = o >>> 0, s || we(o, 1, this.length), this[o] & 128 ? (255 - this[o] + 1) * -1 : this[o];
    }, w.prototype.readInt16LE = function(o, s) {
      o = o >>> 0, s || we(o, 2, this.length);
      const u = this[o] | this[o + 1] << 8;
      return u & 32768 ? u | 4294901760 : u;
    }, w.prototype.readInt16BE = function(o, s) {
      o = o >>> 0, s || we(o, 2, this.length);
      const u = this[o + 1] | this[o] << 8;
      return u & 32768 ? u | 4294901760 : u;
    }, w.prototype.readInt32LE = function(o, s) {
      return o = o >>> 0, s || we(o, 4, this.length), this[o] | this[o + 1] << 8 | this[o + 2] << 16 | this[o + 3] << 24;
    }, w.prototype.readInt32BE = function(o, s) {
      return o = o >>> 0, s || we(o, 4, this.length), this[o] << 24 | this[o + 1] << 16 | this[o + 2] << 8 | this[o + 3];
    }, w.prototype.readBigInt64LE = Ke(function(o) {
      o = o >>> 0, lt(o, "offset");
      const s = this[o], u = this[o + 7];
      (s === void 0 || u === void 0) && Rt(o, this.length - 8);
      const b = this[o + 4] + this[o + 5] * 2 ** 8 + this[o + 6] * 2 ** 16 + (u << 24);
      return (BigInt(b) << BigInt(32)) + BigInt(s + this[++o] * 2 ** 8 + this[++o] * 2 ** 16 + this[++o] * 2 ** 24);
    }), w.prototype.readBigInt64BE = Ke(function(o) {
      o = o >>> 0, lt(o, "offset");
      const s = this[o], u = this[o + 7];
      (s === void 0 || u === void 0) && Rt(o, this.length - 8);
      const b = (s << 24) + // Overflow
      this[++o] * 2 ** 16 + this[++o] * 2 ** 8 + this[++o];
      return (BigInt(b) << BigInt(32)) + BigInt(this[++o] * 2 ** 24 + this[++o] * 2 ** 16 + this[++o] * 2 ** 8 + u);
    }), w.prototype.readFloatLE = function(o, s) {
      return o = o >>> 0, s || we(o, 4, this.length), x.read(this, o, !0, 23, 4);
    }, w.prototype.readFloatBE = function(o, s) {
      return o = o >>> 0, s || we(o, 4, this.length), x.read(this, o, !1, 23, 4);
    }, w.prototype.readDoubleLE = function(o, s) {
      return o = o >>> 0, s || we(o, 8, this.length), x.read(this, o, !0, 52, 8);
    }, w.prototype.readDoubleBE = function(o, s) {
      return o = o >>> 0, s || we(o, 8, this.length), x.read(this, o, !1, 52, 8);
    };
    function Ee(l, o, s, u, b, I) {
      if (!w.isBuffer(l)) throw new TypeError('"buffer" argument must be a Buffer instance');
      if (o > b || o < I) throw new RangeError('"value" argument is out of bounds');
      if (s + u > l.length) throw new RangeError("Index out of range");
    }
    w.prototype.writeUintLE = w.prototype.writeUIntLE = function(o, s, u, b) {
      if (o = +o, s = s >>> 0, u = u >>> 0, !b) {
        const ne = Math.pow(2, 8 * u) - 1;
        Ee(this, o, s, u, ne, 0);
      }
      let I = 1, D = 0;
      for (this[s] = o & 255; ++D < u && (I *= 256); )
        this[s + D] = o / I & 255;
      return s + u;
    }, w.prototype.writeUintBE = w.prototype.writeUIntBE = function(o, s, u, b) {
      if (o = +o, s = s >>> 0, u = u >>> 0, !b) {
        const ne = Math.pow(2, 8 * u) - 1;
        Ee(this, o, s, u, ne, 0);
      }
      let I = u - 1, D = 1;
      for (this[s + I] = o & 255; --I >= 0 && (D *= 256); )
        this[s + I] = o / D & 255;
      return s + u;
    }, w.prototype.writeUint8 = w.prototype.writeUInt8 = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 1, 255, 0), this[s] = o & 255, s + 1;
    }, w.prototype.writeUint16LE = w.prototype.writeUInt16LE = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 2, 65535, 0), this[s] = o & 255, this[s + 1] = o >>> 8, s + 2;
    }, w.prototype.writeUint16BE = w.prototype.writeUInt16BE = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 2, 65535, 0), this[s] = o >>> 8, this[s + 1] = o & 255, s + 2;
    }, w.prototype.writeUint32LE = w.prototype.writeUInt32LE = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 4, 4294967295, 0), this[s + 3] = o >>> 24, this[s + 2] = o >>> 16, this[s + 1] = o >>> 8, this[s] = o & 255, s + 4;
    }, w.prototype.writeUint32BE = w.prototype.writeUInt32BE = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 4, 4294967295, 0), this[s] = o >>> 24, this[s + 1] = o >>> 16, this[s + 2] = o >>> 8, this[s + 3] = o & 255, s + 4;
    };
    function st(l, o, s, u, b) {
      Jn(o, u, b, l, s, 7);
      let I = Number(o & BigInt(4294967295));
      l[s++] = I, I = I >> 8, l[s++] = I, I = I >> 8, l[s++] = I, I = I >> 8, l[s++] = I;
      let D = Number(o >> BigInt(32) & BigInt(4294967295));
      return l[s++] = D, D = D >> 8, l[s++] = D, D = D >> 8, l[s++] = D, D = D >> 8, l[s++] = D, s;
    }
    function at(l, o, s, u, b) {
      Jn(o, u, b, l, s, 7);
      let I = Number(o & BigInt(4294967295));
      l[s + 7] = I, I = I >> 8, l[s + 6] = I, I = I >> 8, l[s + 5] = I, I = I >> 8, l[s + 4] = I;
      let D = Number(o >> BigInt(32) & BigInt(4294967295));
      return l[s + 3] = D, D = D >> 8, l[s + 2] = D, D = D >> 8, l[s + 1] = D, D = D >> 8, l[s] = D, s + 8;
    }
    w.prototype.writeBigUInt64LE = Ke(function(o, s = 0) {
      return st(this, o, s, BigInt(0), BigInt("0xffffffffffffffff"));
    }), w.prototype.writeBigUInt64BE = Ke(function(o, s = 0) {
      return at(this, o, s, BigInt(0), BigInt("0xffffffffffffffff"));
    }), w.prototype.writeIntLE = function(o, s, u, b) {
      if (o = +o, s = s >>> 0, !b) {
        const ge = Math.pow(2, 8 * u - 1);
        Ee(this, o, s, u, ge - 1, -ge);
      }
      let I = 0, D = 1, ne = 0;
      for (this[s] = o & 255; ++I < u && (D *= 256); )
        o < 0 && ne === 0 && this[s + I - 1] !== 0 && (ne = 1), this[s + I] = (o / D >> 0) - ne & 255;
      return s + u;
    }, w.prototype.writeIntBE = function(o, s, u, b) {
      if (o = +o, s = s >>> 0, !b) {
        const ge = Math.pow(2, 8 * u - 1);
        Ee(this, o, s, u, ge - 1, -ge);
      }
      let I = u - 1, D = 1, ne = 0;
      for (this[s + I] = o & 255; --I >= 0 && (D *= 256); )
        o < 0 && ne === 0 && this[s + I + 1] !== 0 && (ne = 1), this[s + I] = (o / D >> 0) - ne & 255;
      return s + u;
    }, w.prototype.writeInt8 = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 1, 127, -128), o < 0 && (o = 255 + o + 1), this[s] = o & 255, s + 1;
    }, w.prototype.writeInt16LE = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 2, 32767, -32768), this[s] = o & 255, this[s + 1] = o >>> 8, s + 2;
    }, w.prototype.writeInt16BE = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 2, 32767, -32768), this[s] = o >>> 8, this[s + 1] = o & 255, s + 2;
    }, w.prototype.writeInt32LE = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 4, 2147483647, -2147483648), this[s] = o & 255, this[s + 1] = o >>> 8, this[s + 2] = o >>> 16, this[s + 3] = o >>> 24, s + 4;
    }, w.prototype.writeInt32BE = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 4, 2147483647, -2147483648), o < 0 && (o = 4294967295 + o + 1), this[s] = o >>> 24, this[s + 1] = o >>> 16, this[s + 2] = o >>> 8, this[s + 3] = o & 255, s + 4;
    }, w.prototype.writeBigInt64LE = Ke(function(o, s = 0) {
      return st(this, o, s, -BigInt("0x8000000000000000"), BigInt("0x7fffffffffffffff"));
    }), w.prototype.writeBigInt64BE = Ke(function(o, s = 0) {
      return at(this, o, s, -BigInt("0x8000000000000000"), BigInt("0x7fffffffffffffff"));
    });
    function Ye(l, o, s, u, b, I) {
      if (s + u > l.length) throw new RangeError("Index out of range");
      if (s < 0) throw new RangeError("Index out of range");
    }
    function De(l, o, s, u, b) {
      return o = +o, s = s >>> 0, b || Ye(l, o, s, 4), x.write(l, o, s, u, 23, 4), s + 4;
    }
    w.prototype.writeFloatLE = function(o, s, u) {
      return De(this, o, s, !0, u);
    }, w.prototype.writeFloatBE = function(o, s, u) {
      return De(this, o, s, !1, u);
    };
    function Ne(l, o, s, u, b) {
      return o = +o, s = s >>> 0, b || Ye(l, o, s, 8), x.write(l, o, s, u, 52, 8), s + 8;
    }
    w.prototype.writeDoubleLE = function(o, s, u) {
      return Ne(this, o, s, !0, u);
    }, w.prototype.writeDoubleBE = function(o, s, u) {
      return Ne(this, o, s, !1, u);
    }, w.prototype.copy = function(o, s, u, b) {
      if (!w.isBuffer(o)) throw new TypeError("argument should be a Buffer");
      if (u || (u = 0), !b && b !== 0 && (b = this.length), s >= o.length && (s = o.length), s || (s = 0), b > 0 && b < u && (b = u), b === u || o.length === 0 || this.length === 0) return 0;
      if (s < 0)
        throw new RangeError("targetStart out of bounds");
      if (u < 0 || u >= this.length) throw new RangeError("Index out of range");
      if (b < 0) throw new RangeError("sourceEnd out of bounds");
      b > this.length && (b = this.length), o.length - s < b - u && (b = o.length - s + u);
      const I = b - u;
      return this === o && typeof C.prototype.copyWithin == "function" ? this.copyWithin(s, u, b) : C.prototype.set.call(
        o,
        this.subarray(u, b),
        s
      ), I;
    }, w.prototype.fill = function(o, s, u, b) {
      if (typeof o == "string") {
        if (typeof s == "string" ? (b = s, s = 0, u = this.length) : typeof u == "string" && (b = u, u = this.length), b !== void 0 && typeof b != "string")
          throw new TypeError("encoding must be a string");
        if (typeof b == "string" && !w.isEncoding(b))
          throw new TypeError("Unknown encoding: " + b);
        if (o.length === 1) {
          const D = o.charCodeAt(0);
          (b === "utf8" && D < 128 || b === "latin1") && (o = D);
        }
      } else typeof o == "number" ? o = o & 255 : typeof o == "boolean" && (o = Number(o));
      if (s < 0 || this.length < s || this.length < u)
        throw new RangeError("Out of range index");
      if (u <= s)
        return this;
      s = s >>> 0, u = u === void 0 ? this.length : u >>> 0, o || (o = 0);
      let I;
      if (typeof o == "number")
        for (I = s; I < u; ++I)
          this[I] = o;
      else {
        const D = w.isBuffer(o) ? o : w.from(o, b), ne = D.length;
        if (ne === 0)
          throw new TypeError('The value "' + o + '" is invalid for argument "value"');
        for (I = 0; I < u - s; ++I)
          this[I + s] = D[I % ne];
      }
      return this;
    };
    const ct = {};
    function Ir(l, o, s) {
      ct[l] = class extends s {
        constructor() {
          super(), Object.defineProperty(this, "message", {
            value: o.apply(this, arguments),
            writable: !0,
            configurable: !0
          }), this.name = `${this.name} [${l}]`, this.stack, delete this.name;
        }
        get code() {
          return l;
        }
        set code(b) {
          Object.defineProperty(this, "code", {
            configurable: !0,
            enumerable: !0,
            value: b,
            writable: !0
          });
        }
        toString() {
          return `${this.name} [${l}]: ${this.message}`;
        }
      };
    }
    Ir(
      "ERR_BUFFER_OUT_OF_BOUNDS",
      function(l) {
        return l ? `${l} is outside of buffer bounds` : "Attempt to access memory outside buffer bounds";
      },
      RangeError
    ), Ir(
      "ERR_INVALID_ARG_TYPE",
      function(l, o) {
        return `The "${l}" argument must be of type number. Received type ${typeof o}`;
      },
      TypeError
    ), Ir(
      "ERR_OUT_OF_RANGE",
      function(l, o, s) {
        let u = `The value of "${l}" is out of range.`, b = s;
        return Number.isInteger(s) && Math.abs(s) > 2 ** 32 ? b = Kn(String(s)) : typeof s == "bigint" && (b = String(s), (s > BigInt(2) ** BigInt(32) || s < -(BigInt(2) ** BigInt(32))) && (b = Kn(b)), b += "n"), u += ` It must be ${o}. Received ${b}`, u;
      },
      RangeError
    );
    function Kn(l) {
      let o = "", s = l.length;
      const u = l[0] === "-" ? 1 : 0;
      for (; s >= u + 4; s -= 3)
        o = `_${l.slice(s - 3, s)}${o}`;
      return `${l.slice(0, s)}${o}`;
    }
    function Is(l, o, s) {
      lt(o, "offset"), (l[o] === void 0 || l[o + s] === void 0) && Rt(o, l.length - (s + 1));
    }
    function Jn(l, o, s, u, b, I) {
      if (l > s || l < o) {
        const D = typeof o == "bigint" ? "n" : "";
        let ne;
        throw o === 0 || o === BigInt(0) ? ne = `>= 0${D} and < 2${D} ** ${(I + 1) * 8}${D}` : ne = `>= -(2${D} ** ${(I + 1) * 8 - 1}${D}) and < 2 ** ${(I + 1) * 8 - 1}${D}`, new ct.ERR_OUT_OF_RANGE("value", ne, l);
      }
      Is(u, b, I);
    }
    function lt(l, o) {
      if (typeof l != "number")
        throw new ct.ERR_INVALID_ARG_TYPE(o, "number", l);
    }
    function Rt(l, o, s) {
      throw Math.floor(l) !== l ? (lt(l, s), new ct.ERR_OUT_OF_RANGE("offset", "an integer", l)) : o < 0 ? new ct.ERR_BUFFER_OUT_OF_BOUNDS() : new ct.ERR_OUT_OF_RANGE(
        "offset",
        `>= 0 and <= ${o}`,
        l
      );
    }
    const xs = /[^+/0-9A-Za-z-_]/g;
    function ks(l) {
      if (l = l.split("=")[0], l = l.trim().replace(xs, ""), l.length < 2) return "";
      for (; l.length % 4 !== 0; )
        l = l + "=";
      return l;
    }
    function xr(l, o) {
      o = o || 1 / 0;
      let s;
      const u = l.length;
      let b = null;
      const I = [];
      for (let D = 0; D < u; ++D) {
        if (s = l.charCodeAt(D), s > 55295 && s < 57344) {
          if (!b) {
            if (s > 56319) {
              (o -= 3) > -1 && I.push(239, 191, 189);
              continue;
            } else if (D + 1 === u) {
              (o -= 3) > -1 && I.push(239, 191, 189);
              continue;
            }
            b = s;
            continue;
          }
          if (s < 56320) {
            (o -= 3) > -1 && I.push(239, 191, 189), b = s;
            continue;
          }
          s = (b - 55296 << 10 | s - 56320) + 65536;
        } else b && (o -= 3) > -1 && I.push(239, 191, 189);
        if (b = null, s < 128) {
          if ((o -= 1) < 0) break;
          I.push(s);
        } else if (s < 2048) {
          if ((o -= 2) < 0) break;
          I.push(
            s >> 6 | 192,
            s & 63 | 128
          );
        } else if (s < 65536) {
          if ((o -= 3) < 0) break;
          I.push(
            s >> 12 | 224,
            s >> 6 & 63 | 128,
            s & 63 | 128
          );
        } else if (s < 1114112) {
          if ((o -= 4) < 0) break;
          I.push(
            s >> 18 | 240,
            s >> 12 & 63 | 128,
            s >> 6 & 63 | 128,
            s & 63 | 128
          );
        } else
          throw new Error("Invalid code point");
      }
      return I;
    }
    function Ps(l) {
      const o = [];
      for (let s = 0; s < l.length; ++s)
        o.push(l.charCodeAt(s) & 255);
      return o;
    }
    function Fs(l, o) {
      let s, u, b;
      const I = [];
      for (let D = 0; D < l.length && !((o -= 2) < 0); ++D)
        s = l.charCodeAt(D), u = s >> 8, b = s % 256, I.push(b), I.push(u);
      return I;
    }
    function Xn(l) {
      return A.toByteArray(ks(l));
    }
    function qt(l, o, s, u) {
      let b;
      for (b = 0; b < u && !(b + s >= o.length || b >= l.length); ++b)
        o[b + s] = l[b];
      return b;
    }
    function Pe(l, o) {
      return l instanceof o || l != null && l.constructor != null && l.constructor.name != null && l.constructor.name === o.name;
    }
    function kr(l) {
      return l !== l;
    }
    const Ls = function() {
      const l = "0123456789abcdef", o = new Array(256);
      for (let s = 0; s < 16; ++s) {
        const u = s * 16;
        for (let b = 0; b < 16; ++b)
          o[u + b] = l[s] + l[b];
      }
      return o;
    }();
    function Ke(l) {
      return typeof BigInt > "u" ? Bs : l;
    }
    function Bs() {
      throw new Error("BigInt not supported");
    }
  })(e);
  const m = e.Buffer;
  r.Blob = e.Blob, r.BlobOptions = e.BlobOptions, r.Buffer = e.Buffer, r.File = e.File, r.FileOptions = e.FileOptions, r.INSPECT_MAX_BYTES = e.INSPECT_MAX_BYTES, r.SlowBuffer = e.SlowBuffer, r.TranscodeEncoding = e.TranscodeEncoding, r.atob = e.atob, r.btoa = e.btoa, r.constants = e.constants, r.default = m, r.isAscii = e.isAscii, r.isUtf8 = e.isUtf8, r.kMaxLength = e.kMaxLength, r.kStringMaxLength = e.kStringMaxLength, r.resolveObjectURL = e.resolveObjectURL, r.transcode = e.transcode;
})(nt);
const Ae = /* @__PURE__ */ vo(nt);
var mn = { exports: {} }, Mr, li;
function Na() {
  if (li) return Mr;
  li = 1;
  var r = 1e3, e = r * 60, t = e * 60, n = t * 24, i = n * 7, a = n * 365.25;
  Mr = function(g, E) {
    E = E || {};
    var R = typeof g;
    if (R === "string" && g.length > 0)
      return c(g);
    if (R === "number" && isFinite(g))
      return E.long ? d(g) : h(g);
    throw new Error(
      "val is not a non-empty string or a valid number. val=" + JSON.stringify(g)
    );
  };
  function c(g) {
    if (g = String(g), !(g.length > 100)) {
      var E = /^(-?(?:\d+)?\.?\d+) *(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)?$/i.exec(
        g
      );
      if (E) {
        var R = parseFloat(E[1]), B = (E[2] || "ms").toLowerCase();
        switch (B) {
          case "years":
          case "year":
          case "yrs":
          case "yr":
          case "y":
            return R * a;
          case "weeks":
          case "week":
          case "w":
            return R * i;
          case "days":
          case "day":
          case "d":
            return R * n;
          case "hours":
          case "hour":
          case "hrs":
          case "hr":
          case "h":
            return R * t;
          case "minutes":
          case "minute":
          case "mins":
          case "min":
          case "m":
            return R * e;
          case "seconds":
          case "second":
          case "secs":
          case "sec":
          case "s":
            return R * r;
          case "milliseconds":
          case "millisecond":
          case "msecs":
          case "msec":
          case "ms":
            return R;
          default:
            return;
        }
      }
    }
  }
  function h(g) {
    var E = Math.abs(g);
    return E >= n ? Math.round(g / n) + "d" : E >= t ? Math.round(g / t) + "h" : E >= e ? Math.round(g / e) + "m" : E >= r ? Math.round(g / r) + "s" : g + "ms";
  }
  function d(g) {
    var E = Math.abs(g);
    return E >= n ? y(g, E, n, "day") : E >= t ? y(g, E, t, "hour") : E >= e ? y(g, E, e, "minute") : E >= r ? y(g, E, r, "second") : g + " ms";
  }
  function y(g, E, R, B) {
    var P = E >= R * 1.5;
    return Math.round(g / R) + " " + B + (P ? "s" : "");
  }
  return Mr;
}
function Ua(r) {
  t.debug = t, t.default = t, t.coerce = d, t.disable = c, t.enable = i, t.enabled = h, t.humanize = Na(), t.destroy = y, Object.keys(r).forEach((g) => {
    t[g] = r[g];
  }), t.names = [], t.skips = [], t.formatters = {};
  function e(g) {
    let E = 0;
    for (let R = 0; R < g.length; R++)
      E = (E << 5) - E + g.charCodeAt(R), E |= 0;
    return t.colors[Math.abs(E) % t.colors.length];
  }
  t.selectColor = e;
  function t(g) {
    let E, R = null, B, P;
    function H(...M) {
      if (!H.enabled)
        return;
      const m = H, _ = Number(/* @__PURE__ */ new Date()), A = _ - (E || _);
      m.diff = A, m.prev = E, m.curr = _, E = _, M[0] = t.coerce(M[0]), typeof M[0] != "string" && M.unshift("%O");
      let x = 0;
      M[0] = M[0].replace(/%([a-zA-Z%])/g, (j, C) => {
        if (j === "%%")
          return "%";
        x++;
        const k = t.formatters[C];
        if (typeof k == "function") {
          const U = M[x];
          j = k.call(m, U), M.splice(x, 1), x--;
        }
        return j;
      }), t.formatArgs.call(m, M), (m.log || t.log).apply(m, M);
    }
    return H.namespace = g, H.useColors = t.useColors(), H.color = t.selectColor(g), H.extend = n, H.destroy = t.destroy, Object.defineProperty(H, "enabled", {
      enumerable: !0,
      configurable: !1,
      get: () => R !== null ? R : (B !== t.namespaces && (B = t.namespaces, P = t.enabled(g)), P),
      set: (M) => {
        R = M;
      }
    }), typeof t.init == "function" && t.init(H), H;
  }
  function n(g, E) {
    const R = t(this.namespace + (typeof E > "u" ? ":" : E) + g);
    return R.log = this.log, R;
  }
  function i(g) {
    t.save(g), t.namespaces = g, t.names = [], t.skips = [];
    const E = (typeof g == "string" ? g : "").trim().replace(/\s+/g, ",").split(",").filter(Boolean);
    for (const R of E)
      R[0] === "-" ? t.skips.push(R.slice(1)) : t.names.push(R);
  }
  function a(g, E) {
    let R = 0, B = 0, P = -1, H = 0;
    for (; R < g.length; )
      if (B < E.length && (E[B] === g[R] || E[B] === "*"))
        E[B] === "*" ? (P = B, H = R, B++) : (R++, B++);
      else if (P !== -1)
        B = P + 1, H++, R = H;
      else
        return !1;
    for (; B < E.length && E[B] === "*"; )
      B++;
    return B === E.length;
  }
  function c() {
    const g = [
      ...t.names,
      ...t.skips.map((E) => "-" + E)
    ].join(",");
    return t.enable(""), g;
  }
  function h(g) {
    for (const E of t.skips)
      if (a(g, E))
        return !1;
    for (const E of t.names)
      if (a(g, E))
        return !0;
    return !1;
  }
  function d(g) {
    return g instanceof Error ? g.stack || g.message : g;
  }
  function y() {
    console.warn("Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`.");
  }
  return t.enable(t.load()), t;
}
var ja = Ua;
(function(r, e) {
  e.formatArgs = n, e.save = i, e.load = a, e.useColors = t, e.storage = c(), e.destroy = /* @__PURE__ */ (() => {
    let d = !1;
    return () => {
      d || (d = !0, console.warn("Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`."));
    };
  })(), e.colors = [
    "#0000CC",
    "#0000FF",
    "#0033CC",
    "#0033FF",
    "#0066CC",
    "#0066FF",
    "#0099CC",
    "#0099FF",
    "#00CC00",
    "#00CC33",
    "#00CC66",
    "#00CC99",
    "#00CCCC",
    "#00CCFF",
    "#3300CC",
    "#3300FF",
    "#3333CC",
    "#3333FF",
    "#3366CC",
    "#3366FF",
    "#3399CC",
    "#3399FF",
    "#33CC00",
    "#33CC33",
    "#33CC66",
    "#33CC99",
    "#33CCCC",
    "#33CCFF",
    "#6600CC",
    "#6600FF",
    "#6633CC",
    "#6633FF",
    "#66CC00",
    "#66CC33",
    "#9900CC",
    "#9900FF",
    "#9933CC",
    "#9933FF",
    "#99CC00",
    "#99CC33",
    "#CC0000",
    "#CC0033",
    "#CC0066",
    "#CC0099",
    "#CC00CC",
    "#CC00FF",
    "#CC3300",
    "#CC3333",
    "#CC3366",
    "#CC3399",
    "#CC33CC",
    "#CC33FF",
    "#CC6600",
    "#CC6633",
    "#CC9900",
    "#CC9933",
    "#CCCC00",
    "#CCCC33",
    "#FF0000",
    "#FF0033",
    "#FF0066",
    "#FF0099",
    "#FF00CC",
    "#FF00FF",
    "#FF3300",
    "#FF3333",
    "#FF3366",
    "#FF3399",
    "#FF33CC",
    "#FF33FF",
    "#FF6600",
    "#FF6633",
    "#FF9900",
    "#FF9933",
    "#FFCC00",
    "#FFCC33"
  ];
  function t() {
    if (typeof window < "u" && window.process && (window.process.type === "renderer" || window.process.__nwjs))
      return !0;
    if (typeof navigator < "u" && navigator.userAgent && navigator.userAgent.toLowerCase().match(/(edge|trident)\/(\d+)/))
      return !1;
    let d;
    return typeof document < "u" && document.documentElement && document.documentElement.style && document.documentElement.style.WebkitAppearance || // Is firebug? http://stackoverflow.com/a/398120/376773
    typeof window < "u" && window.console && (window.console.firebug || window.console.exception && window.console.table) || // Is firefox >= v31?
    // https://developer.mozilla.org/en-US/docs/Tools/Web_Console#Styling_messages
    typeof navigator < "u" && navigator.userAgent && (d = navigator.userAgent.toLowerCase().match(/firefox\/(\d+)/)) && parseInt(d[1], 10) >= 31 || // Double check webkit in userAgent just in case we are in a worker
    typeof navigator < "u" && navigator.userAgent && navigator.userAgent.toLowerCase().match(/applewebkit\/(\d+)/);
  }
  function n(d) {
    if (d[0] = (this.useColors ? "%c" : "") + this.namespace + (this.useColors ? " %c" : " ") + d[0] + (this.useColors ? "%c " : " ") + "+" + r.exports.humanize(this.diff), !this.useColors)
      return;
    const y = "color: " + this.color;
    d.splice(1, 0, y, "color: inherit");
    let g = 0, E = 0;
    d[0].replace(/%[a-zA-Z%]/g, (R) => {
      R !== "%%" && (g++, R === "%c" && (E = g));
    }), d.splice(E, 0, y);
  }
  e.log = console.debug || console.log || (() => {
  });
  function i(d) {
    try {
      d ? e.storage.setItem("debug", d) : e.storage.removeItem("debug");
    } catch {
    }
  }
  function a() {
    let d;
    try {
      d = e.storage.getItem("debug") || e.storage.getItem("DEBUG");
    } catch {
    }
    return !d && typeof te < "u" && "env" in te && (d = te.env.DEBUG), d;
  }
  function c() {
    try {
      return localStorage;
    } catch {
    }
  }
  r.exports = ja(e);
  const { formatters: h } = r.exports;
  h.j = function(d) {
    try {
      return JSON.stringify(d);
    } catch (y) {
      return "[UnexpectedJSONParseError]: " + y.message;
    }
  };
})(mn, mn.exports);
var wr = mn.exports, Bn = { exports: {} }, mt = typeof Reflect == "object" ? Reflect : null, fi = mt && typeof mt.apply == "function" ? mt.apply : function(e, t, n) {
  return Function.prototype.apply.call(e, t, n);
}, Zt;
mt && typeof mt.ownKeys == "function" ? Zt = mt.ownKeys : Object.getOwnPropertySymbols ? Zt = function(e) {
  return Object.getOwnPropertyNames(e).concat(Object.getOwnPropertySymbols(e));
} : Zt = function(e) {
  return Object.getOwnPropertyNames(e);
};
function $a(r) {
  console && console.warn && console.warn(r);
}
var Oo = Number.isNaN || function(e) {
  return e !== e;
};
function le() {
  le.init.call(this);
}
Bn.exports = le;
Bn.exports.once = Ga;
le.EventEmitter = le;
le.prototype._events = void 0;
le.prototype._eventsCount = 0;
le.prototype._maxListeners = void 0;
var ui = 10;
function br(r) {
  if (typeof r != "function")
    throw new TypeError('The "listener" argument must be of type Function. Received type ' + typeof r);
}
Object.defineProperty(le, "defaultMaxListeners", {
  enumerable: !0,
  get: function() {
    return ui;
  },
  set: function(r) {
    if (typeof r != "number" || r < 0 || Oo(r))
      throw new RangeError('The value of "defaultMaxListeners" is out of range. It must be a non-negative number. Received ' + r + ".");
    ui = r;
  }
});
le.init = function() {
  (this._events === void 0 || this._events === Object.getPrototypeOf(this)._events) && (this._events = /* @__PURE__ */ Object.create(null), this._eventsCount = 0), this._maxListeners = this._maxListeners || void 0;
};
le.prototype.setMaxListeners = function(e) {
  if (typeof e != "number" || e < 0 || Oo(e))
    throw new RangeError('The value of "n" is out of range. It must be a non-negative number. Received ' + e + ".");
  return this._maxListeners = e, this;
};
function Co(r) {
  return r._maxListeners === void 0 ? le.defaultMaxListeners : r._maxListeners;
}
le.prototype.getMaxListeners = function() {
  return Co(this);
};
le.prototype.emit = function(e) {
  for (var t = [], n = 1; n < arguments.length; n++) t.push(arguments[n]);
  var i = e === "error", a = this._events;
  if (a !== void 0)
    i = i && a.error === void 0;
  else if (!i)
    return !1;
  if (i) {
    var c;
    if (t.length > 0 && (c = t[0]), c instanceof Error)
      throw c;
    var h = new Error("Unhandled error." + (c ? " (" + c.message + ")" : ""));
    throw h.context = c, h;
  }
  var d = a[e];
  if (d === void 0)
    return !1;
  if (typeof d == "function")
    fi(d, this, t);
  else
    for (var y = d.length, g = Fo(d, y), n = 0; n < y; ++n)
      fi(g[n], this, t);
  return !0;
};
function Io(r, e, t, n) {
  var i, a, c;
  if (br(t), a = r._events, a === void 0 ? (a = r._events = /* @__PURE__ */ Object.create(null), r._eventsCount = 0) : (a.newListener !== void 0 && (r.emit(
    "newListener",
    e,
    t.listener ? t.listener : t
  ), a = r._events), c = a[e]), c === void 0)
    c = a[e] = t, ++r._eventsCount;
  else if (typeof c == "function" ? c = a[e] = n ? [t, c] : [c, t] : n ? c.unshift(t) : c.push(t), i = Co(r), i > 0 && c.length > i && !c.warned) {
    c.warned = !0;
    var h = new Error("Possible EventEmitter memory leak detected. " + c.length + " " + String(e) + " listeners added. Use emitter.setMaxListeners() to increase limit");
    h.name = "MaxListenersExceededWarning", h.emitter = r, h.type = e, h.count = c.length, $a(h);
  }
  return r;
}
le.prototype.addListener = function(e, t) {
  return Io(this, e, t, !1);
};
le.prototype.on = le.prototype.addListener;
le.prototype.prependListener = function(e, t) {
  return Io(this, e, t, !0);
};
function Ha() {
  if (!this.fired)
    return this.target.removeListener(this.type, this.wrapFn), this.fired = !0, arguments.length === 0 ? this.listener.call(this.target) : this.listener.apply(this.target, arguments);
}
function xo(r, e, t) {
  var n = { fired: !1, wrapFn: void 0, target: r, type: e, listener: t }, i = Ha.bind(n);
  return i.listener = t, n.wrapFn = i, i;
}
le.prototype.once = function(e, t) {
  return br(t), this.on(e, xo(this, e, t)), this;
};
le.prototype.prependOnceListener = function(e, t) {
  return br(t), this.prependListener(e, xo(this, e, t)), this;
};
le.prototype.removeListener = function(e, t) {
  var n, i, a, c, h;
  if (br(t), i = this._events, i === void 0)
    return this;
  if (n = i[e], n === void 0)
    return this;
  if (n === t || n.listener === t)
    --this._eventsCount === 0 ? this._events = /* @__PURE__ */ Object.create(null) : (delete i[e], i.removeListener && this.emit("removeListener", e, n.listener || t));
  else if (typeof n != "function") {
    for (a = -1, c = n.length - 1; c >= 0; c--)
      if (n[c] === t || n[c].listener === t) {
        h = n[c].listener, a = c;
        break;
      }
    if (a < 0)
      return this;
    a === 0 ? n.shift() : Wa(n, a), n.length === 1 && (i[e] = n[0]), i.removeListener !== void 0 && this.emit("removeListener", e, h || t);
  }
  return this;
};
le.prototype.off = le.prototype.removeListener;
le.prototype.removeAllListeners = function(e) {
  var t, n, i;
  if (n = this._events, n === void 0)
    return this;
  if (n.removeListener === void 0)
    return arguments.length === 0 ? (this._events = /* @__PURE__ */ Object.create(null), this._eventsCount = 0) : n[e] !== void 0 && (--this._eventsCount === 0 ? this._events = /* @__PURE__ */ Object.create(null) : delete n[e]), this;
  if (arguments.length === 0) {
    var a = Object.keys(n), c;
    for (i = 0; i < a.length; ++i)
      c = a[i], c !== "removeListener" && this.removeAllListeners(c);
    return this.removeAllListeners("removeListener"), this._events = /* @__PURE__ */ Object.create(null), this._eventsCount = 0, this;
  }
  if (t = n[e], typeof t == "function")
    this.removeListener(e, t);
  else if (t !== void 0)
    for (i = t.length - 1; i >= 0; i--)
      this.removeListener(e, t[i]);
  return this;
};
function ko(r, e, t) {
  var n = r._events;
  if (n === void 0)
    return [];
  var i = n[e];
  return i === void 0 ? [] : typeof i == "function" ? t ? [i.listener || i] : [i] : t ? qa(i) : Fo(i, i.length);
}
le.prototype.listeners = function(e) {
  return ko(this, e, !0);
};
le.prototype.rawListeners = function(e) {
  return ko(this, e, !1);
};
le.listenerCount = function(r, e) {
  return typeof r.listenerCount == "function" ? r.listenerCount(e) : Po.call(r, e);
};
le.prototype.listenerCount = Po;
function Po(r) {
  var e = this._events;
  if (e !== void 0) {
    var t = e[r];
    if (typeof t == "function")
      return 1;
    if (t !== void 0)
      return t.length;
  }
  return 0;
}
le.prototype.eventNames = function() {
  return this._eventsCount > 0 ? Zt(this._events) : [];
};
function Fo(r, e) {
  for (var t = new Array(e), n = 0; n < e; ++n)
    t[n] = r[n];
  return t;
}
function Wa(r, e) {
  for (; e + 1 < r.length; e++)
    r[e] = r[e + 1];
  r.pop();
}
function qa(r) {
  for (var e = new Array(r.length), t = 0; t < e.length; ++t)
    e[t] = r[t].listener || r[t];
  return e;
}
function Ga(r, e) {
  return new Promise(function(t, n) {
    function i(c) {
      r.removeListener(e, a), n(c);
    }
    function a() {
      typeof r.removeListener == "function" && r.removeListener("error", i), t([].slice.call(arguments));
    }
    Lo(r, e, a, { once: !0 }), e !== "error" && za(r, i, { once: !0 });
  });
}
function za(r, e, t) {
  typeof r.on == "function" && Lo(r, "error", e, t);
}
function Lo(r, e, t, n) {
  if (typeof r.on == "function")
    n.once ? r.once(e, t) : r.on(e, t);
  else if (typeof r.addEventListener == "function")
    r.addEventListener(e, function i(a) {
      n.once && r.removeEventListener(e, i), t(a);
    });
  else
    throw new TypeError('The "emitter" argument must be of type EventEmitter. Received type ' + typeof r);
}
var Er = Bn.exports, Mn = { exports: {} }, Va = Bo;
function Bo(r, e) {
  if (r && e) return Bo(r)(e);
  if (typeof r != "function")
    throw new TypeError("need wrapper function");
  return Object.keys(r).forEach(function(n) {
    t[n] = r[n];
  }), t;
  function t() {
    for (var n = new Array(arguments.length), i = 0; i < n.length; i++)
      n[i] = arguments[i];
    var a = r.apply(this, n), c = n[n.length - 1];
    return typeof a == "function" && a !== c && Object.keys(c).forEach(function(h) {
      a[h] = c[h];
    }), a;
  }
}
var Mo = Va;
Mn.exports = Mo(Qt);
Mn.exports.strict = Mo(Do);
Qt.proto = Qt(function() {
  Object.defineProperty(Function.prototype, "once", {
    value: function() {
      return Qt(this);
    },
    configurable: !0
  }), Object.defineProperty(Function.prototype, "onceStrict", {
    value: function() {
      return Do(this);
    },
    configurable: !0
  });
});
function Qt(r) {
  var e = function() {
    return e.called ? e.value : (e.called = !0, e.value = r.apply(this, arguments));
  };
  return e.called = !1, e;
}
function Do(r) {
  var e = function() {
    if (e.called)
      throw new Error(e.onceError);
    return e.called = !0, e.value = r.apply(this, arguments);
  }, t = r.name || "Function wrapped with `once`";
  return e.onceError = t + " shouldn't be called more than once", e.called = !1, e;
}
var Ya = Mn.exports;
/*! queue-microtask. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
let hi;
var vr = typeof queueMicrotask == "function" ? queueMicrotask.bind(typeof window < "u" ? window : xe) : (r) => (hi || (hi = Promise.resolve())).then(r).catch((e) => setTimeout(() => {
  throw e;
}, 0));
/*! run-parallel. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
var Ka = Xa;
const Ja = vr;
function Xa(r, e) {
  let t, n, i, a = !0;
  Array.isArray(r) ? (t = [], n = r.length) : (i = Object.keys(r), t = {}, n = i.length);
  function c(d) {
    function y() {
      e && e(d, t), e = null;
    }
    a ? Ja(y) : y();
  }
  function h(d, y, g) {
    t[d] = g, (--n === 0 || y) && c(y);
  }
  n ? i ? i.forEach(function(d) {
    r[d](function(y, g) {
      h(d, y, g);
    });
  }) : r.forEach(function(d, y) {
    d(function(g, E) {
      h(y, g, E);
    });
  }) : c(null), a = !1;
}
var Za = function() {
  if (typeof globalThis > "u") return null;
  var e = {
    RTCPeerConnection: globalThis.RTCPeerConnection || globalThis.mozRTCPeerConnection || globalThis.webkitRTCPeerConnection,
    RTCSessionDescription: globalThis.RTCSessionDescription || globalThis.mozRTCSessionDescription || globalThis.webkitRTCSessionDescription,
    RTCIceCandidate: globalThis.RTCIceCandidate || globalThis.mozRTCIceCandidate || globalThis.webkitRTCIceCandidate
  };
  return e.RTCPeerConnection ? e : null;
}, _n = { exports: {} }, wn = { exports: {} };
/*! safe-buffer. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
(function(r, e) {
  var t = nt, n = t.Buffer;
  function i(c, h) {
    for (var d in c)
      h[d] = c[d];
  }
  n.from && n.alloc && n.allocUnsafe && n.allocUnsafeSlow ? r.exports = t : (i(t, e), e.Buffer = a);
  function a(c, h, d) {
    return n(c, h, d);
  }
  a.prototype = Object.create(n.prototype), i(n, a), a.from = function(c, h, d) {
    if (typeof c == "number")
      throw new TypeError("Argument must not be a number");
    return n(c, h, d);
  }, a.alloc = function(c, h, d) {
    if (typeof c != "number")
      throw new TypeError("Argument must be a number");
    var y = n(c);
    return h !== void 0 ? typeof d == "string" ? y.fill(h, d) : y.fill(h) : y.fill(0), y;
  }, a.allocUnsafe = function(c) {
    if (typeof c != "number")
      throw new TypeError("Argument must be a number");
    return n(c);
  }, a.allocUnsafeSlow = function(c) {
    if (typeof c != "number")
      throw new TypeError("Argument must be a number");
    return t.SlowBuffer(c);
  };
})(wn, wn.exports);
var No = wn.exports, Dr = 65536, Qa = 4294967295;
function ec() {
  throw new Error(`Secure random number generation is not supported by this browser.
Use Chrome, Firefox or Internet Explorer 11`);
}
var tc = No.Buffer, fr = xe.crypto || xe.msCrypto;
fr && fr.getRandomValues ? _n.exports = rc : _n.exports = ec;
function rc(r, e) {
  if (r > Qa) throw new RangeError("requested too many random bytes");
  var t = tc.allocUnsafe(r);
  if (r > 0)
    if (r > Dr)
      for (var n = 0; n < r; n += Dr)
        fr.getRandomValues(t.slice(n, n + Dr));
    else
      fr.getRandomValues(t);
  return typeof e == "function" ? te.nextTick(function() {
    e(null, t);
  }) : t;
}
var Dn = _n.exports, bn = { exports: {} }, Uo = Er.EventEmitter, Nn = {}, jo = {}, $o = function() {
  if (typeof Symbol != "function" || typeof Object.getOwnPropertySymbols != "function")
    return !1;
  if (typeof Symbol.iterator == "symbol")
    return !0;
  var e = {}, t = Symbol("test"), n = Object(t);
  if (typeof t == "string" || Object.prototype.toString.call(t) !== "[object Symbol]" || Object.prototype.toString.call(n) !== "[object Symbol]")
    return !1;
  var i = 42;
  e[t] = i;
  for (var a in e)
    return !1;
  if (typeof Object.keys == "function" && Object.keys(e).length !== 0 || typeof Object.getOwnPropertyNames == "function" && Object.getOwnPropertyNames(e).length !== 0)
    return !1;
  var c = Object.getOwnPropertySymbols(e);
  if (c.length !== 1 || c[0] !== t || !Object.prototype.propertyIsEnumerable.call(e, t))
    return !1;
  if (typeof Object.getOwnPropertyDescriptor == "function") {
    var h = (
      /** @type {PropertyDescriptor} */
      Object.getOwnPropertyDescriptor(e, t)
    );
    if (h.value !== i || h.enumerable !== !0)
      return !1;
  }
  return !0;
}, nc = $o, Sr = function() {
  return nc() && !!Symbol.toStringTag;
}, Ho = Object, ic = Error, oc = EvalError, sc = RangeError, ac = ReferenceError, Wo = SyntaxError, Nt = TypeError, cc = URIError, lc = Math.abs, fc = Math.floor, uc = Math.max, hc = Math.min, dc = Math.pow, pc = Math.round, yc = Number.isNaN || function(e) {
  return e !== e;
}, gc = yc, mc = function(e) {
  return gc(e) || e === 0 ? e : e < 0 ? -1 : 1;
}, _c = Object.getOwnPropertyDescriptor, er = _c;
if (er)
  try {
    er([], "length");
  } catch {
    er = null;
  }
var St = er, tr = Object.defineProperty || !1;
if (tr)
  try {
    tr({}, "a", { value: 1 });
  } catch {
    tr = !1;
  }
var Tr = tr, Nr, di;
function wc() {
  if (di) return Nr;
  di = 1;
  var r = typeof Symbol < "u" && Symbol, e = $o;
  return Nr = function() {
    return typeof r != "function" || typeof Symbol != "function" || typeof r("foo") != "symbol" || typeof Symbol("bar") != "symbol" ? !1 : e();
  }, Nr;
}
var qo = typeof Reflect < "u" && Reflect.getPrototypeOf || null, bc = Ho, Go = bc.getPrototypeOf || null, Ec = "Function.prototype.bind called on incompatible ", vc = Object.prototype.toString, Sc = Math.max, Tc = "[object Function]", pi = function(e, t) {
  for (var n = [], i = 0; i < e.length; i += 1)
    n[i] = e[i];
  for (var a = 0; a < t.length; a += 1)
    n[a + e.length] = t[a];
  return n;
}, Ac = function(e, t) {
  for (var n = [], i = t, a = 0; i < e.length; i += 1, a += 1)
    n[a] = e[i];
  return n;
}, Rc = function(r, e) {
  for (var t = "", n = 0; n < r.length; n += 1)
    t += r[n], n + 1 < r.length && (t += e);
  return t;
}, Oc = function(e) {
  var t = this;
  if (typeof t != "function" || vc.apply(t) !== Tc)
    throw new TypeError(Ec + t);
  for (var n = Ac(arguments, 1), i, a = function() {
    if (this instanceof i) {
      var g = t.apply(
        this,
        pi(n, arguments)
      );
      return Object(g) === g ? g : this;
    }
    return t.apply(
      e,
      pi(n, arguments)
    );
  }, c = Sc(0, t.length - n.length), h = [], d = 0; d < c; d++)
    h[d] = "$" + d;
  if (i = Function("binder", "return function (" + Rc(h, ",") + "){ return binder.apply(this,arguments); }")(a), t.prototype) {
    var y = function() {
    };
    y.prototype = t.prototype, i.prototype = new y(), y.prototype = null;
  }
  return i;
}, Cc = Oc, Ut = Function.prototype.bind || Cc, Un = Function.prototype.call, jn = Function.prototype.apply, Ic = typeof Reflect < "u" && Reflect && Reflect.apply, xc = Ut, kc = jn, Pc = Un, Fc = Ic, zo = Fc || xc.call(Pc, kc), Lc = Ut, Bc = Nt, Mc = Un, Dc = zo, $n = function(e) {
  if (e.length < 1 || typeof e[0] != "function")
    throw new Bc("a function is required");
  return Dc(Lc, Mc, e);
}, Nc = $n, yi = St, Vo;
try {
  Vo = /** @type {{ __proto__?: typeof Array.prototype }} */
  [].__proto__ === Array.prototype;
} catch (r) {
  if (!r || typeof r != "object" || !("code" in r) || r.code !== "ERR_PROTO_ACCESS")
    throw r;
}
var Ur = !!Vo && yi && yi(
  Object.prototype,
  /** @type {keyof typeof Object.prototype} */
  "__proto__"
), Yo = Object, gi = Yo.getPrototypeOf, Uc = Ur && typeof Ur.get == "function" ? Nc([Ur.get]) : typeof gi == "function" ? (
  /** @type {import('./get')} */
  function(e) {
    return gi(e == null ? e : Yo(e));
  }
) : !1, mi = qo, _i = Go, wi = Uc, Hn = mi ? function(e) {
  return mi(e);
} : _i ? function(e) {
  if (!e || typeof e != "object" && typeof e != "function")
    throw new TypeError("getProto: not an object");
  return _i(e);
} : wi ? function(e) {
  return wi(e);
} : null, jc = Function.prototype.call, $c = Object.prototype.hasOwnProperty, Hc = Ut, Ko = Hc.call(jc, $c), ie, Wc = Ho, qc = ic, Gc = oc, zc = sc, Vc = ac, bt = Wo, _t = Nt, Yc = cc, Kc = lc, Jc = fc, Xc = uc, Zc = hc, Qc = dc, el = pc, tl = mc, Jo = Function, jr = function(r) {
  try {
    return Jo('"use strict"; return (' + r + ").constructor;")();
  } catch {
  }
}, Mt = St, rl = Tr, $r = function() {
  throw new _t();
}, nl = Mt ? function() {
  try {
    return arguments.callee, $r;
  } catch {
    try {
      return Mt(arguments, "callee").get;
    } catch {
      return $r;
    }
  }
}() : $r, ut = wc()(), ve = Hn, il = Go, ol = qo, Xo = jn, jt = Un, pt = {}, sl = typeof Uint8Array > "u" || !ve ? ie : ve(Uint8Array), rt = {
  __proto__: null,
  "%AggregateError%": typeof AggregateError > "u" ? ie : AggregateError,
  "%Array%": Array,
  "%ArrayBuffer%": typeof ArrayBuffer > "u" ? ie : ArrayBuffer,
  "%ArrayIteratorPrototype%": ut && ve ? ve([][Symbol.iterator]()) : ie,
  "%AsyncFromSyncIteratorPrototype%": ie,
  "%AsyncFunction%": pt,
  "%AsyncGenerator%": pt,
  "%AsyncGeneratorFunction%": pt,
  "%AsyncIteratorPrototype%": pt,
  "%Atomics%": typeof Atomics > "u" ? ie : Atomics,
  "%BigInt%": typeof BigInt > "u" ? ie : BigInt,
  "%BigInt64Array%": typeof BigInt64Array > "u" ? ie : BigInt64Array,
  "%BigUint64Array%": typeof BigUint64Array > "u" ? ie : BigUint64Array,
  "%Boolean%": Boolean,
  "%DataView%": typeof DataView > "u" ? ie : DataView,
  "%Date%": Date,
  "%decodeURI%": decodeURI,
  "%decodeURIComponent%": decodeURIComponent,
  "%encodeURI%": encodeURI,
  "%encodeURIComponent%": encodeURIComponent,
  "%Error%": qc,
  "%eval%": eval,
  // eslint-disable-line no-eval
  "%EvalError%": Gc,
  "%Float16Array%": typeof Float16Array > "u" ? ie : Float16Array,
  "%Float32Array%": typeof Float32Array > "u" ? ie : Float32Array,
  "%Float64Array%": typeof Float64Array > "u" ? ie : Float64Array,
  "%FinalizationRegistry%": typeof FinalizationRegistry > "u" ? ie : FinalizationRegistry,
  "%Function%": Jo,
  "%GeneratorFunction%": pt,
  "%Int8Array%": typeof Int8Array > "u" ? ie : Int8Array,
  "%Int16Array%": typeof Int16Array > "u" ? ie : Int16Array,
  "%Int32Array%": typeof Int32Array > "u" ? ie : Int32Array,
  "%isFinite%": isFinite,
  "%isNaN%": isNaN,
  "%IteratorPrototype%": ut && ve ? ve(ve([][Symbol.iterator]())) : ie,
  "%JSON%": typeof JSON == "object" ? JSON : ie,
  "%Map%": typeof Map > "u" ? ie : Map,
  "%MapIteratorPrototype%": typeof Map > "u" || !ut || !ve ? ie : ve((/* @__PURE__ */ new Map())[Symbol.iterator]()),
  "%Math%": Math,
  "%Number%": Number,
  "%Object%": Wc,
  "%Object.getOwnPropertyDescriptor%": Mt,
  "%parseFloat%": parseFloat,
  "%parseInt%": parseInt,
  "%Promise%": typeof Promise > "u" ? ie : Promise,
  "%Proxy%": typeof Proxy > "u" ? ie : Proxy,
  "%RangeError%": zc,
  "%ReferenceError%": Vc,
  "%Reflect%": typeof Reflect > "u" ? ie : Reflect,
  "%RegExp%": RegExp,
  "%Set%": typeof Set > "u" ? ie : Set,
  "%SetIteratorPrototype%": typeof Set > "u" || !ut || !ve ? ie : ve((/* @__PURE__ */ new Set())[Symbol.iterator]()),
  "%SharedArrayBuffer%": typeof SharedArrayBuffer > "u" ? ie : SharedArrayBuffer,
  "%String%": String,
  "%StringIteratorPrototype%": ut && ve ? ve(""[Symbol.iterator]()) : ie,
  "%Symbol%": ut ? Symbol : ie,
  "%SyntaxError%": bt,
  "%ThrowTypeError%": nl,
  "%TypedArray%": sl,
  "%TypeError%": _t,
  "%Uint8Array%": typeof Uint8Array > "u" ? ie : Uint8Array,
  "%Uint8ClampedArray%": typeof Uint8ClampedArray > "u" ? ie : Uint8ClampedArray,
  "%Uint16Array%": typeof Uint16Array > "u" ? ie : Uint16Array,
  "%Uint32Array%": typeof Uint32Array > "u" ? ie : Uint32Array,
  "%URIError%": Yc,
  "%WeakMap%": typeof WeakMap > "u" ? ie : WeakMap,
  "%WeakRef%": typeof WeakRef > "u" ? ie : WeakRef,
  "%WeakSet%": typeof WeakSet > "u" ? ie : WeakSet,
  "%Function.prototype.call%": jt,
  "%Function.prototype.apply%": Xo,
  "%Object.defineProperty%": rl,
  "%Object.getPrototypeOf%": il,
  "%Math.abs%": Kc,
  "%Math.floor%": Jc,
  "%Math.max%": Xc,
  "%Math.min%": Zc,
  "%Math.pow%": Qc,
  "%Math.round%": el,
  "%Math.sign%": tl,
  "%Reflect.getPrototypeOf%": ol
};
if (ve)
  try {
    null.error;
  } catch (r) {
    var al = ve(ve(r));
    rt["%Error.prototype%"] = al;
  }
var cl = function r(e) {
  var t;
  if (e === "%AsyncFunction%")
    t = jr("async function () {}");
  else if (e === "%GeneratorFunction%")
    t = jr("function* () {}");
  else if (e === "%AsyncGeneratorFunction%")
    t = jr("async function* () {}");
  else if (e === "%AsyncGenerator%") {
    var n = r("%AsyncGeneratorFunction%");
    n && (t = n.prototype);
  } else if (e === "%AsyncIteratorPrototype%") {
    var i = r("%AsyncGenerator%");
    i && ve && (t = ve(i.prototype));
  }
  return rt[e] = t, t;
}, bi = {
  __proto__: null,
  "%ArrayBufferPrototype%": ["ArrayBuffer", "prototype"],
  "%ArrayPrototype%": ["Array", "prototype"],
  "%ArrayProto_entries%": ["Array", "prototype", "entries"],
  "%ArrayProto_forEach%": ["Array", "prototype", "forEach"],
  "%ArrayProto_keys%": ["Array", "prototype", "keys"],
  "%ArrayProto_values%": ["Array", "prototype", "values"],
  "%AsyncFunctionPrototype%": ["AsyncFunction", "prototype"],
  "%AsyncGenerator%": ["AsyncGeneratorFunction", "prototype"],
  "%AsyncGeneratorPrototype%": ["AsyncGeneratorFunction", "prototype", "prototype"],
  "%BooleanPrototype%": ["Boolean", "prototype"],
  "%DataViewPrototype%": ["DataView", "prototype"],
  "%DatePrototype%": ["Date", "prototype"],
  "%ErrorPrototype%": ["Error", "prototype"],
  "%EvalErrorPrototype%": ["EvalError", "prototype"],
  "%Float32ArrayPrototype%": ["Float32Array", "prototype"],
  "%Float64ArrayPrototype%": ["Float64Array", "prototype"],
  "%FunctionPrototype%": ["Function", "prototype"],
  "%Generator%": ["GeneratorFunction", "prototype"],
  "%GeneratorPrototype%": ["GeneratorFunction", "prototype", "prototype"],
  "%Int8ArrayPrototype%": ["Int8Array", "prototype"],
  "%Int16ArrayPrototype%": ["Int16Array", "prototype"],
  "%Int32ArrayPrototype%": ["Int32Array", "prototype"],
  "%JSONParse%": ["JSON", "parse"],
  "%JSONStringify%": ["JSON", "stringify"],
  "%MapPrototype%": ["Map", "prototype"],
  "%NumberPrototype%": ["Number", "prototype"],
  "%ObjectPrototype%": ["Object", "prototype"],
  "%ObjProto_toString%": ["Object", "prototype", "toString"],
  "%ObjProto_valueOf%": ["Object", "prototype", "valueOf"],
  "%PromisePrototype%": ["Promise", "prototype"],
  "%PromiseProto_then%": ["Promise", "prototype", "then"],
  "%Promise_all%": ["Promise", "all"],
  "%Promise_reject%": ["Promise", "reject"],
  "%Promise_resolve%": ["Promise", "resolve"],
  "%RangeErrorPrototype%": ["RangeError", "prototype"],
  "%ReferenceErrorPrototype%": ["ReferenceError", "prototype"],
  "%RegExpPrototype%": ["RegExp", "prototype"],
  "%SetPrototype%": ["Set", "prototype"],
  "%SharedArrayBufferPrototype%": ["SharedArrayBuffer", "prototype"],
  "%StringPrototype%": ["String", "prototype"],
  "%SymbolPrototype%": ["Symbol", "prototype"],
  "%SyntaxErrorPrototype%": ["SyntaxError", "prototype"],
  "%TypedArrayPrototype%": ["TypedArray", "prototype"],
  "%TypeErrorPrototype%": ["TypeError", "prototype"],
  "%Uint8ArrayPrototype%": ["Uint8Array", "prototype"],
  "%Uint8ClampedArrayPrototype%": ["Uint8ClampedArray", "prototype"],
  "%Uint16ArrayPrototype%": ["Uint16Array", "prototype"],
  "%Uint32ArrayPrototype%": ["Uint32Array", "prototype"],
  "%URIErrorPrototype%": ["URIError", "prototype"],
  "%WeakMapPrototype%": ["WeakMap", "prototype"],
  "%WeakSetPrototype%": ["WeakSet", "prototype"]
}, $t = Ut, ur = Ko, ll = $t.call(jt, Array.prototype.concat), fl = $t.call(Xo, Array.prototype.splice), Ei = $t.call(jt, String.prototype.replace), hr = $t.call(jt, String.prototype.slice), ul = $t.call(jt, RegExp.prototype.exec), hl = /[^%.[\]]+|\[(?:(-?\d+(?:\.\d+)?)|(["'])((?:(?!\2)[^\\]|\\.)*?)\2)\]|(?=(?:\.|\[\])(?:\.|\[\]|%$))/g, dl = /\\(\\)?/g, pl = function(e) {
  var t = hr(e, 0, 1), n = hr(e, -1);
  if (t === "%" && n !== "%")
    throw new bt("invalid intrinsic syntax, expected closing `%`");
  if (n === "%" && t !== "%")
    throw new bt("invalid intrinsic syntax, expected opening `%`");
  var i = [];
  return Ei(e, hl, function(a, c, h, d) {
    i[i.length] = h ? Ei(d, dl, "$1") : c || a;
  }), i;
}, yl = function(e, t) {
  var n = e, i;
  if (ur(bi, n) && (i = bi[n], n = "%" + i[0] + "%"), ur(rt, n)) {
    var a = rt[n];
    if (a === pt && (a = cl(n)), typeof a > "u" && !t)
      throw new _t("intrinsic " + e + " exists, but is not available. Please file an issue!");
    return {
      alias: i,
      name: n,
      value: a
    };
  }
  throw new bt("intrinsic " + e + " does not exist!");
}, Zo = function(e, t) {
  if (typeof e != "string" || e.length === 0)
    throw new _t("intrinsic name must be a non-empty string");
  if (arguments.length > 1 && typeof t != "boolean")
    throw new _t('"allowMissing" argument must be a boolean');
  if (ul(/^%?[^%]*%?$/, e) === null)
    throw new bt("`%` may not be present anywhere but at the beginning and end of the intrinsic name");
  var n = pl(e), i = n.length > 0 ? n[0] : "", a = yl("%" + i + "%", t), c = a.name, h = a.value, d = !1, y = a.alias;
  y && (i = y[0], fl(n, ll([0, 1], y)));
  for (var g = 1, E = !0; g < n.length; g += 1) {
    var R = n[g], B = hr(R, 0, 1), P = hr(R, -1);
    if ((B === '"' || B === "'" || B === "`" || P === '"' || P === "'" || P === "`") && B !== P)
      throw new bt("property names with quotes must have matching quotes");
    if ((R === "constructor" || !E) && (d = !0), i += "." + R, c = "%" + i + "%", ur(rt, c))
      h = rt[c];
    else if (h != null) {
      if (!(R in h)) {
        if (!t)
          throw new _t("base intrinsic for " + e + " exists, but the property is not available.");
        return;
      }
      if (Mt && g + 1 >= n.length) {
        var H = Mt(h, R);
        E = !!H, E && "get" in H && !("originalValue" in H.get) ? h = H.get : h = h[R];
      } else
        E = ur(h, R), h = h[R];
      E && !d && (rt[c] = h);
    }
  }
  return h;
}, Qo = Zo, es = $n, gl = es([Qo("%String.prototype.indexOf%")]), Ht = function(e, t) {
  var n = (
    /** @type {(this: unknown, ...args: unknown[]) => unknown} */
    Qo(e, !!t)
  );
  return typeof n == "function" && gl(e, ".prototype.") > -1 ? es(
    /** @type {const} */
    [n]
  ) : n;
}, ml = Sr(), _l = Ht, En = _l("Object.prototype.toString"), Ar = function(e) {
  return ml && e && typeof e == "object" && Symbol.toStringTag in e ? !1 : En(e) === "[object Arguments]";
}, ts = function(e) {
  return Ar(e) ? !0 : e !== null && typeof e == "object" && "length" in e && typeof e.length == "number" && e.length >= 0 && En(e) !== "[object Array]" && "callee" in e && En(e.callee) === "[object Function]";
}, wl = function() {
  return Ar(arguments);
}();
Ar.isLegacyArguments = ts;
var bl = wl ? Ar : ts, vi = Ht, El = Sr(), vl = Ko, Sl = St, vn;
if (El) {
  var Tl = vi("RegExp.prototype.exec"), Si = {}, Hr = function() {
    throw Si;
  }, Ti = {
    toString: Hr,
    valueOf: Hr
  };
  typeof Symbol.toPrimitive == "symbol" && (Ti[Symbol.toPrimitive] = Hr), vn = function(e) {
    if (!e || typeof e != "object")
      return !1;
    var t = (
      /** @type {NonNullable<typeof gOPD>} */
      Sl(
        /** @type {{ lastIndex?: unknown }} */
        e,
        "lastIndex"
      )
    ), n = t && vl(t, "value");
    if (!n)
      return !1;
    try {
      Tl(
        e,
        /** @type {string} */
        /** @type {unknown} */
        Ti
      );
    } catch (i) {
      return i === Si;
    }
  };
} else {
  var Al = vi("Object.prototype.toString"), Rl = "[object RegExp]";
  vn = function(e) {
    return !e || typeof e != "object" && typeof e != "function" ? !1 : Al(e) === Rl;
  };
}
var Ol = vn, Cl = Ht, Il = Ol, xl = Cl("RegExp.prototype.exec"), kl = Nt, Pl = function(e) {
  if (!Il(e))
    throw new kl("`regex` must be a RegExp");
  return function(n) {
    return xl(e, n) !== null;
  };
}, Wr, Ai;
function Fl() {
  if (Ai) return Wr;
  Ai = 1;
  const r = (
    /** @type {GeneratorFunctionConstructor} */
    (function* () {
    }).constructor
  );
  return Wr = () => r, Wr;
}
var rs = Ht, Ll = Pl, Bl = Ll(/^\s*(?:function)?\*/), Ml = Sr(), Ri = Hn, Dl = rs("Object.prototype.toString"), Nl = rs("Function.prototype.toString"), Ul = Fl(), jl = function(e) {
  if (typeof e != "function")
    return !1;
  if (Bl(Nl(e)))
    return !0;
  if (!Ml) {
    var t = Dl(e);
    return t === "[object GeneratorFunction]";
  }
  if (!Ri)
    return !1;
  var n = Ul();
  return n && Ri(e) === n.prototype;
}, ns = Function.prototype.toString, yt = typeof Reflect == "object" && Reflect !== null && Reflect.apply, Sn, rr;
if (typeof yt == "function" && typeof Object.defineProperty == "function")
  try {
    Sn = Object.defineProperty({}, "length", {
      get: function() {
        throw rr;
      }
    }), rr = {}, yt(function() {
      throw 42;
    }, null, Sn);
  } catch (r) {
    r !== rr && (yt = null);
  }
else
  yt = null;
var $l = /^\s*class\b/, Tn = function(e) {
  try {
    var t = ns.call(e);
    return $l.test(t);
  } catch {
    return !1;
  }
}, qr = function(e) {
  try {
    return Tn(e) ? !1 : (ns.call(e), !0);
  } catch {
    return !1;
  }
}, nr = Object.prototype.toString, Hl = "[object Object]", Wl = "[object Function]", ql = "[object GeneratorFunction]", Gl = "[object HTMLAllCollection]", zl = "[object HTML document.all class]", Vl = "[object HTMLCollection]", Yl = typeof Symbol == "function" && !!Symbol.toStringTag, Kl = !(0 in [,]), An = function() {
  return !1;
};
if (typeof document == "object") {
  var Jl = document.all;
  nr.call(Jl) === nr.call(document.all) && (An = function(e) {
    if ((Kl || !e) && (typeof e > "u" || typeof e == "object"))
      try {
        var t = nr.call(e);
        return (t === Gl || t === zl || t === Vl || t === Hl) && e("") == null;
      } catch {
      }
    return !1;
  });
}
var Xl = yt ? function(e) {
  if (An(e))
    return !0;
  if (!e || typeof e != "function" && typeof e != "object")
    return !1;
  try {
    yt(e, null, Sn);
  } catch (t) {
    if (t !== rr)
      return !1;
  }
  return !Tn(e) && qr(e);
} : function(e) {
  if (An(e))
    return !0;
  if (!e || typeof e != "function" && typeof e != "object")
    return !1;
  if (Yl)
    return qr(e);
  if (Tn(e))
    return !1;
  var t = nr.call(e);
  return t !== Wl && t !== ql && !/^\[object HTML/.test(t) ? !1 : qr(e);
}, Zl = Xl, Ql = Object.prototype.toString, is = Object.prototype.hasOwnProperty, ef = function(e, t, n) {
  for (var i = 0, a = e.length; i < a; i++)
    is.call(e, i) && (n == null ? t(e[i], i, e) : t.call(n, e[i], i, e));
}, tf = function(e, t, n) {
  for (var i = 0, a = e.length; i < a; i++)
    n == null ? t(e.charAt(i), i, e) : t.call(n, e.charAt(i), i, e);
}, rf = function(e, t, n) {
  for (var i in e)
    is.call(e, i) && (n == null ? t(e[i], i, e) : t.call(n, e[i], i, e));
};
function nf(r) {
  return Ql.call(r) === "[object Array]";
}
var of = function(e, t, n) {
  if (!Zl(t))
    throw new TypeError("iterator must be a function");
  var i;
  arguments.length >= 3 && (i = n), nf(e) ? ef(e, t, i) : typeof e == "string" ? tf(e, t, i) : rf(e, t, i);
}, sf = [
  "Float16Array",
  "Float32Array",
  "Float64Array",
  "Int8Array",
  "Int16Array",
  "Int32Array",
  "Uint8Array",
  "Uint8ClampedArray",
  "Uint16Array",
  "Uint32Array",
  "BigInt64Array",
  "BigUint64Array"
], Gr = sf, af = typeof globalThis > "u" ? xe : globalThis, cf = function() {
  for (var e = [], t = 0; t < Gr.length; t++)
    typeof af[Gr[t]] == "function" && (e[e.length] = Gr[t]);
  return e;
}, os = { exports: {} }, Oi = Tr, lf = Wo, ht = Nt, Ci = St, ff = function(e, t, n) {
  if (!e || typeof e != "object" && typeof e != "function")
    throw new ht("`obj` must be an object or a function`");
  if (typeof t != "string" && typeof t != "symbol")
    throw new ht("`property` must be a string or a symbol`");
  if (arguments.length > 3 && typeof arguments[3] != "boolean" && arguments[3] !== null)
    throw new ht("`nonEnumerable`, if provided, must be a boolean or null");
  if (arguments.length > 4 && typeof arguments[4] != "boolean" && arguments[4] !== null)
    throw new ht("`nonWritable`, if provided, must be a boolean or null");
  if (arguments.length > 5 && typeof arguments[5] != "boolean" && arguments[5] !== null)
    throw new ht("`nonConfigurable`, if provided, must be a boolean or null");
  if (arguments.length > 6 && typeof arguments[6] != "boolean")
    throw new ht("`loose`, if provided, must be a boolean");
  var i = arguments.length > 3 ? arguments[3] : null, a = arguments.length > 4 ? arguments[4] : null, c = arguments.length > 5 ? arguments[5] : null, h = arguments.length > 6 ? arguments[6] : !1, d = !!Ci && Ci(e, t);
  if (Oi)
    Oi(e, t, {
      configurable: c === null && d ? d.configurable : !c,
      enumerable: i === null && d ? d.enumerable : !i,
      value: n,
      writable: a === null && d ? d.writable : !a
    });
  else if (h || !i && !a && !c)
    e[t] = n;
  else
    throw new lf("This environment does not support defining a property as non-configurable, non-writable, or non-enumerable.");
}, Rn = Tr, ss = function() {
  return !!Rn;
};
ss.hasArrayLengthDefineBug = function() {
  if (!Rn)
    return null;
  try {
    return Rn([], "length", { value: 1 }).length !== 1;
  } catch {
    return !0;
  }
};
var uf = ss, hf = Zo, Ii = ff, df = uf(), xi = St, ki = Nt, pf = hf("%Math.floor%"), yf = function(e, t) {
  if (typeof e != "function")
    throw new ki("`fn` is not a function");
  if (typeof t != "number" || t < 0 || t > 4294967295 || pf(t) !== t)
    throw new ki("`length` must be a positive 32-bit integer");
  var n = arguments.length > 2 && !!arguments[2], i = !0, a = !0;
  if ("length" in e && xi) {
    var c = xi(e, "length");
    c && !c.configurable && (i = !1), c && !c.writable && (a = !1);
  }
  return (i || a || !n) && (df ? Ii(
    /** @type {Parameters<define>[0]} */
    e,
    "length",
    t,
    !0,
    !0
  ) : Ii(
    /** @type {Parameters<define>[0]} */
    e,
    "length",
    t
  )), e;
}, gf = Ut, mf = jn, _f = zo, wf = function() {
  return _f(gf, mf, arguments);
};
(function(r) {
  var e = yf, t = Tr, n = $n, i = wf;
  r.exports = function(c) {
    var h = n(arguments), d = 1 + c.length - (arguments.length - 1);
    return e(
      h,
      d > 0 ? d : 0,
      !0
    );
  }, t ? t(r.exports, "apply", { value: i }) : r.exports.apply = i;
})(os);
var bf = os.exports, dr = of, Ef = cf, Pi = bf, Wn = Ht, ir = St, Vt = Hn, vf = Wn("Object.prototype.toString"), as = Sr(), Fi = typeof globalThis > "u" ? xe : globalThis, On = Ef(), qn = Wn("String.prototype.slice"), Sf = Wn("Array.prototype.indexOf", !0) || function(e, t) {
  for (var n = 0; n < e.length; n += 1)
    if (e[n] === t)
      return n;
  return -1;
}, pr = { __proto__: null };
as && ir && Vt ? dr(On, function(r) {
  var e = new Fi[r]();
  if (Symbol.toStringTag in e && Vt) {
    var t = Vt(e), n = ir(t, Symbol.toStringTag);
    if (!n && t) {
      var i = Vt(t);
      n = ir(i, Symbol.toStringTag);
    }
    if (n && n.get) {
      var a = Pi(n.get);
      pr[
        /** @type {`$${TypedArrayName}`} */
        "$" + r
      ] = a;
    }
  }
}) : dr(On, function(r) {
  var e = new Fi[r](), t = e.slice || e.set;
  if (t) {
    var n = (
      /** @type {typeof BoundSlice | typeof BoundSet} */
      // @ts-expect-error TODO FIXME
      Pi(t)
    );
    pr[
      /** @type {`$${TypedArrayName}`} */
      "$" + r
    ] = n;
  }
});
function Tf(r) {
  var e = !1;
  return dr(
    /** @type {Record<`$${TypedArrayName}`, Getter>} */
    pr,
    /** @param {Getter} getter @param {`$${TypedArrayName}`} typedArray */
    function(t, n) {
      if (!e)
        try {
          "$" + t(r) === n && (e = /** @type {TypedArrayName} */
          qn(n, 1));
        } catch {
        }
    }
  ), e;
}
function Af(r) {
  var e = !1;
  return dr(
    /** @type {Record<`$${TypedArrayName}`, Getter>} */
    pr,
    /** @param {Getter} getter @param {`$${TypedArrayName}`} name */
    function(t, n) {
      if (!e)
        try {
          t(r), e = /** @type {TypedArrayName} */
          qn(n, 1);
        } catch {
        }
    }
  ), e;
}
function Rf(r) {
  return Sf(On, r) > -1;
}
function Of(r) {
  if (!r || typeof r != "object")
    return !1;
  if (!as) {
    var e = qn(vf(r), 8, -1);
    return Rf(e) ? e : e !== "Object" ? !1 : Af(r);
  }
  return ir ? Tf(r) : null;
}
var cs = Of, Cf = cs, If = function(e) {
  return !!Cf(e);
};
(function(r) {
  var e = bl, t = jl, n = cs, i = If;
  function a(N) {
    return N.call.bind(N);
  }
  var c = typeof BigInt < "u", h = typeof Symbol < "u", d = a(Object.prototype.toString), y = a(Number.prototype.valueOf), g = a(String.prototype.valueOf), E = a(Boolean.prototype.valueOf);
  if (c)
    var R = a(BigInt.prototype.valueOf);
  if (h)
    var B = a(Symbol.prototype.valueOf);
  function P(N, ot) {
    if (typeof N != "object")
      return !1;
    try {
      return ot(N), !0;
    } catch {
      return !1;
    }
  }
  r.isArgumentsObject = e, r.isGeneratorFunction = t, r.isTypedArray = i;
  function H(N) {
    return typeof Promise < "u" && N instanceof Promise || N !== null && typeof N == "object" && typeof N.then == "function" && typeof N.catch == "function";
  }
  r.isPromise = H;
  function M(N) {
    return typeof ArrayBuffer < "u" && ArrayBuffer.isView ? ArrayBuffer.isView(N) : i(N) || L(N);
  }
  r.isArrayBufferView = M;
  function m(N) {
    return n(N) === "Uint8Array";
  }
  r.isUint8Array = m;
  function _(N) {
    return n(N) === "Uint8ClampedArray";
  }
  r.isUint8ClampedArray = _;
  function A(N) {
    return n(N) === "Uint16Array";
  }
  r.isUint16Array = A;
  function x(N) {
    return n(N) === "Uint32Array";
  }
  r.isUint32Array = x;
  function v(N) {
    return n(N) === "Int8Array";
  }
  r.isInt8Array = v;
  function j(N) {
    return n(N) === "Int16Array";
  }
  r.isInt16Array = j;
  function C(N) {
    return n(N) === "Int32Array";
  }
  r.isInt32Array = C;
  function k(N) {
    return n(N) === "Float32Array";
  }
  r.isFloat32Array = k;
  function U(N) {
    return n(N) === "Float64Array";
  }
  r.isFloat64Array = U;
  function z(N) {
    return n(N) === "BigInt64Array";
  }
  r.isBigInt64Array = z;
  function J(N) {
    return n(N) === "BigUint64Array";
  }
  r.isBigUint64Array = J;
  function w(N) {
    return d(N) === "[object Map]";
  }
  w.working = typeof Map < "u" && w(/* @__PURE__ */ new Map());
  function X(N) {
    return typeof Map > "u" ? !1 : w.working ? w(N) : N instanceof Map;
  }
  r.isMap = X;
  function Z(N) {
    return d(N) === "[object Set]";
  }
  Z.working = typeof Set < "u" && Z(/* @__PURE__ */ new Set());
  function re(N) {
    return typeof Set > "u" ? !1 : Z.working ? Z(N) : N instanceof Set;
  }
  r.isSet = re;
  function ue(N) {
    return d(N) === "[object WeakMap]";
  }
  ue.working = typeof WeakMap < "u" && ue(/* @__PURE__ */ new WeakMap());
  function ye(N) {
    return typeof WeakMap > "u" ? !1 : ue.working ? ue(N) : N instanceof WeakMap;
  }
  r.isWeakMap = ye;
  function he(N) {
    return d(N) === "[object WeakSet]";
  }
  he.working = typeof WeakSet < "u" && he(/* @__PURE__ */ new WeakSet());
  function de(N) {
    return he(N);
  }
  r.isWeakSet = de;
  function _e(N) {
    return d(N) === "[object ArrayBuffer]";
  }
  _e.working = typeof ArrayBuffer < "u" && _e(new ArrayBuffer());
  function Se(N) {
    return typeof ArrayBuffer > "u" ? !1 : _e.working ? _e(N) : N instanceof ArrayBuffer;
  }
  r.isArrayBuffer = Se;
  function O(N) {
    return d(N) === "[object DataView]";
  }
  O.working = typeof ArrayBuffer < "u" && typeof DataView < "u" && O(new DataView(new ArrayBuffer(1), 0, 1));
  function L(N) {
    return typeof DataView > "u" ? !1 : O.working ? O(N) : N instanceof DataView;
  }
  r.isDataView = L;
  var W = typeof SharedArrayBuffer < "u" ? SharedArrayBuffer : void 0;
  function Q(N) {
    return d(N) === "[object SharedArrayBuffer]";
  }
  function S(N) {
    return typeof W > "u" ? !1 : (typeof Q.working > "u" && (Q.working = Q(new W())), Q.working ? Q(N) : N instanceof W);
  }
  r.isSharedArrayBuffer = S;
  function T(N) {
    return d(N) === "[object AsyncFunction]";
  }
  r.isAsyncFunction = T;
  function F(N) {
    return d(N) === "[object Map Iterator]";
  }
  r.isMapIterator = F;
  function G(N) {
    return d(N) === "[object Set Iterator]";
  }
  r.isSetIterator = G;
  function K(N) {
    return d(N) === "[object Generator]";
  }
  r.isGeneratorObject = K;
  function f(N) {
    return d(N) === "[object WebAssembly.Module]";
  }
  r.isWebAssemblyCompiledModule = f;
  function p(N) {
    return P(N, y);
  }
  r.isNumberObject = p;
  function $(N) {
    return P(N, g);
  }
  r.isStringObject = $;
  function Y(N) {
    return P(N, E);
  }
  r.isBooleanObject = Y;
  function ae(N) {
    return c && P(N, R);
  }
  r.isBigIntObject = ae;
  function ee(N) {
    return h && P(N, B);
  }
  r.isSymbolObject = ee;
  function ce(N) {
    return p(N) || $(N) || Y(N) || ae(N) || ee(N);
  }
  r.isBoxedPrimitive = ce;
  function ke(N) {
    return typeof Uint8Array < "u" && (Se(N) || S(N));
  }
  r.isAnyArrayBuffer = ke, ["isProxy", "isExternal", "isModuleNamespaceObject"].forEach(function(N) {
    Object.defineProperty(r, N, {
      enumerable: !1,
      value: function() {
        throw new Error(N + " is not supported in userland");
      }
    });
  });
})(jo);
var xf = function(e) {
  return e && typeof e == "object" && typeof e.copy == "function" && typeof e.fill == "function" && typeof e.readUInt8 == "function";
}, Cn = { exports: {} };
typeof Object.create == "function" ? Cn.exports = function(e, t) {
  t && (e.super_ = t, e.prototype = Object.create(t.prototype, {
    constructor: {
      value: e,
      enumerable: !1,
      writable: !0,
      configurable: !0
    }
  }));
} : Cn.exports = function(e, t) {
  if (t) {
    e.super_ = t;
    var n = function() {
    };
    n.prototype = t.prototype, e.prototype = new n(), e.prototype.constructor = e;
  }
};
var Tt = Cn.exports;
(function(r) {
  var e = Object.getOwnPropertyDescriptors || function(L) {
    for (var W = Object.keys(L), Q = {}, S = 0; S < W.length; S++)
      Q[W[S]] = Object.getOwnPropertyDescriptor(L, W[S]);
    return Q;
  }, t = /%[sdj%]/g;
  r.format = function(O) {
    if (!v(O)) {
      for (var L = [], W = 0; W < arguments.length; W++)
        L.push(c(arguments[W]));
      return L.join(" ");
    }
    for (var W = 1, Q = arguments, S = Q.length, T = String(O).replace(t, function(G) {
      if (G === "%%") return "%";
      if (W >= S) return G;
      switch (G) {
        case "%s":
          return String(Q[W++]);
        case "%d":
          return Number(Q[W++]);
        case "%j":
          try {
            return JSON.stringify(Q[W++]);
          } catch {
            return "[Circular]";
          }
        default:
          return G;
      }
    }), F = Q[W]; W < S; F = Q[++W])
      _(F) || !U(F) ? T += " " + F : T += " " + c(F);
    return T;
  }, r.deprecate = function(O, L) {
    if (typeof te < "u" && te.noDeprecation === !0)
      return O;
    if (typeof te > "u")
      return function() {
        return r.deprecate(O, L).apply(this, arguments);
      };
    var W = !1;
    function Q() {
      if (!W) {
        if (te.throwDeprecation)
          throw new Error(L);
        te.traceDeprecation ? console.trace(L) : console.error(L), W = !0;
      }
      return O.apply(this, arguments);
    }
    return Q;
  };
  var n = {}, i = /^$/;
  if (te.env.NODE_DEBUG) {
    var a = te.env.NODE_DEBUG;
    a = a.replace(/[|\\{}()[\]^$+?.]/g, "\\$&").replace(/\*/g, ".*").replace(/,/g, "$|^").toUpperCase(), i = new RegExp("^" + a + "$", "i");
  }
  r.debuglog = function(O) {
    if (O = O.toUpperCase(), !n[O])
      if (i.test(O)) {
        var L = te.pid;
        n[O] = function() {
          var W = r.format.apply(r, arguments);
          console.error("%s %d: %s", O, L, W);
        };
      } else
        n[O] = function() {
        };
    return n[O];
  };
  function c(O, L) {
    var W = {
      seen: [],
      stylize: d
    };
    return arguments.length >= 3 && (W.depth = arguments[2]), arguments.length >= 4 && (W.colors = arguments[3]), m(L) ? W.showHidden = L : L && r._extend(W, L), C(W.showHidden) && (W.showHidden = !1), C(W.depth) && (W.depth = 2), C(W.colors) && (W.colors = !1), C(W.customInspect) && (W.customInspect = !0), W.colors && (W.stylize = h), g(W, O, W.depth);
  }
  r.inspect = c, c.colors = {
    bold: [1, 22],
    italic: [3, 23],
    underline: [4, 24],
    inverse: [7, 27],
    white: [37, 39],
    grey: [90, 39],
    black: [30, 39],
    blue: [34, 39],
    cyan: [36, 39],
    green: [32, 39],
    magenta: [35, 39],
    red: [31, 39],
    yellow: [33, 39]
  }, c.styles = {
    special: "cyan",
    number: "yellow",
    boolean: "yellow",
    undefined: "grey",
    null: "bold",
    string: "green",
    date: "magenta",
    // "name": intentionally not styling
    regexp: "red"
  };
  function h(O, L) {
    var W = c.styles[L];
    return W ? "\x1B[" + c.colors[W][0] + "m" + O + "\x1B[" + c.colors[W][1] + "m" : O;
  }
  function d(O, L) {
    return O;
  }
  function y(O) {
    var L = {};
    return O.forEach(function(W, Q) {
      L[W] = !0;
    }), L;
  }
  function g(O, L, W) {
    if (O.customInspect && L && w(L.inspect) && // Filter out the util module, it's inspect function is special
    L.inspect !== r.inspect && // Also filter out any prototype objects using the circular check.
    !(L.constructor && L.constructor.prototype === L)) {
      var Q = L.inspect(W, O);
      return v(Q) || (Q = g(O, Q, W)), Q;
    }
    var S = E(O, L);
    if (S)
      return S;
    var T = Object.keys(L), F = y(T);
    if (O.showHidden && (T = Object.getOwnPropertyNames(L)), J(L) && (T.indexOf("message") >= 0 || T.indexOf("description") >= 0))
      return R(L);
    if (T.length === 0) {
      if (w(L)) {
        var G = L.name ? ": " + L.name : "";
        return O.stylize("[Function" + G + "]", "special");
      }
      if (k(L))
        return O.stylize(RegExp.prototype.toString.call(L), "regexp");
      if (z(L))
        return O.stylize(Date.prototype.toString.call(L), "date");
      if (J(L))
        return R(L);
    }
    var K = "", f = !1, p = ["{", "}"];
    if (M(L) && (f = !0, p = ["[", "]"]), w(L)) {
      var $ = L.name ? ": " + L.name : "";
      K = " [Function" + $ + "]";
    }
    if (k(L) && (K = " " + RegExp.prototype.toString.call(L)), z(L) && (K = " " + Date.prototype.toUTCString.call(L)), J(L) && (K = " " + R(L)), T.length === 0 && (!f || L.length == 0))
      return p[0] + K + p[1];
    if (W < 0)
      return k(L) ? O.stylize(RegExp.prototype.toString.call(L), "regexp") : O.stylize("[Object]", "special");
    O.seen.push(L);
    var Y;
    return f ? Y = B(O, L, W, F, T) : Y = T.map(function(ae) {
      return P(O, L, W, F, ae, f);
    }), O.seen.pop(), H(Y, K, p);
  }
  function E(O, L) {
    if (C(L))
      return O.stylize("undefined", "undefined");
    if (v(L)) {
      var W = "'" + JSON.stringify(L).replace(/^"|"$/g, "").replace(/'/g, "\\'").replace(/\\"/g, '"') + "'";
      return O.stylize(W, "string");
    }
    if (x(L))
      return O.stylize("" + L, "number");
    if (m(L))
      return O.stylize("" + L, "boolean");
    if (_(L))
      return O.stylize("null", "null");
  }
  function R(O) {
    return "[" + Error.prototype.toString.call(O) + "]";
  }
  function B(O, L, W, Q, S) {
    for (var T = [], F = 0, G = L.length; F < G; ++F)
      he(L, String(F)) ? T.push(P(
        O,
        L,
        W,
        Q,
        String(F),
        !0
      )) : T.push("");
    return S.forEach(function(K) {
      K.match(/^\d+$/) || T.push(P(
        O,
        L,
        W,
        Q,
        K,
        !0
      ));
    }), T;
  }
  function P(O, L, W, Q, S, T) {
    var F, G, K;
    if (K = Object.getOwnPropertyDescriptor(L, S) || { value: L[S] }, K.get ? K.set ? G = O.stylize("[Getter/Setter]", "special") : G = O.stylize("[Getter]", "special") : K.set && (G = O.stylize("[Setter]", "special")), he(Q, S) || (F = "[" + S + "]"), G || (O.seen.indexOf(K.value) < 0 ? (_(W) ? G = g(O, K.value, null) : G = g(O, K.value, W - 1), G.indexOf(`
`) > -1 && (T ? G = G.split(`
`).map(function(f) {
      return "  " + f;
    }).join(`
`).slice(2) : G = `
` + G.split(`
`).map(function(f) {
      return "   " + f;
    }).join(`
`))) : G = O.stylize("[Circular]", "special")), C(F)) {
      if (T && S.match(/^\d+$/))
        return G;
      F = JSON.stringify("" + S), F.match(/^"([a-zA-Z_][a-zA-Z_0-9]*)"$/) ? (F = F.slice(1, -1), F = O.stylize(F, "name")) : (F = F.replace(/'/g, "\\'").replace(/\\"/g, '"').replace(/(^"|"$)/g, "'"), F = O.stylize(F, "string"));
    }
    return F + ": " + G;
  }
  function H(O, L, W) {
    var Q = O.reduce(function(S, T) {
      return T.indexOf(`
`) >= 0, S + T.replace(/\u001b\[\d\d?m/g, "").length + 1;
    }, 0);
    return Q > 60 ? W[0] + (L === "" ? "" : L + `
 `) + " " + O.join(`,
  `) + " " + W[1] : W[0] + L + " " + O.join(", ") + " " + W[1];
  }
  r.types = jo;
  function M(O) {
    return Array.isArray(O);
  }
  r.isArray = M;
  function m(O) {
    return typeof O == "boolean";
  }
  r.isBoolean = m;
  function _(O) {
    return O === null;
  }
  r.isNull = _;
  function A(O) {
    return O == null;
  }
  r.isNullOrUndefined = A;
  function x(O) {
    return typeof O == "number";
  }
  r.isNumber = x;
  function v(O) {
    return typeof O == "string";
  }
  r.isString = v;
  function j(O) {
    return typeof O == "symbol";
  }
  r.isSymbol = j;
  function C(O) {
    return O === void 0;
  }
  r.isUndefined = C;
  function k(O) {
    return U(O) && Z(O) === "[object RegExp]";
  }
  r.isRegExp = k, r.types.isRegExp = k;
  function U(O) {
    return typeof O == "object" && O !== null;
  }
  r.isObject = U;
  function z(O) {
    return U(O) && Z(O) === "[object Date]";
  }
  r.isDate = z, r.types.isDate = z;
  function J(O) {
    return U(O) && (Z(O) === "[object Error]" || O instanceof Error);
  }
  r.isError = J, r.types.isNativeError = J;
  function w(O) {
    return typeof O == "function";
  }
  r.isFunction = w;
  function X(O) {
    return O === null || typeof O == "boolean" || typeof O == "number" || typeof O == "string" || typeof O == "symbol" || // ES6 symbol
    typeof O > "u";
  }
  r.isPrimitive = X, r.isBuffer = xf;
  function Z(O) {
    return Object.prototype.toString.call(O);
  }
  function re(O) {
    return O < 10 ? "0" + O.toString(10) : O.toString(10);
  }
  var ue = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec"
  ];
  function ye() {
    var O = /* @__PURE__ */ new Date(), L = [
      re(O.getHours()),
      re(O.getMinutes()),
      re(O.getSeconds())
    ].join(":");
    return [O.getDate(), ue[O.getMonth()], L].join(" ");
  }
  r.log = function() {
    console.log("%s - %s", ye(), r.format.apply(r, arguments));
  }, r.inherits = Tt, r._extend = function(O, L) {
    if (!L || !U(L)) return O;
    for (var W = Object.keys(L), Q = W.length; Q--; )
      O[W[Q]] = L[W[Q]];
    return O;
  };
  function he(O, L) {
    return Object.prototype.hasOwnProperty.call(O, L);
  }
  var de = typeof Symbol < "u" ? Symbol("util.promisify.custom") : void 0;
  r.promisify = function(L) {
    if (typeof L != "function")
      throw new TypeError('The "original" argument must be of type Function');
    if (de && L[de]) {
      var W = L[de];
      if (typeof W != "function")
        throw new TypeError('The "util.promisify.custom" argument must be of type Function');
      return Object.defineProperty(W, de, {
        value: W,
        enumerable: !1,
        writable: !1,
        configurable: !0
      }), W;
    }
    function W() {
      for (var Q, S, T = new Promise(function(K, f) {
        Q = K, S = f;
      }), F = [], G = 0; G < arguments.length; G++)
        F.push(arguments[G]);
      F.push(function(K, f) {
        K ? S(K) : Q(f);
      });
      try {
        L.apply(this, F);
      } catch (K) {
        S(K);
      }
      return T;
    }
    return Object.setPrototypeOf(W, Object.getPrototypeOf(L)), de && Object.defineProperty(W, de, {
      value: W,
      enumerable: !1,
      writable: !1,
      configurable: !0
    }), Object.defineProperties(
      W,
      e(L)
    );
  }, r.promisify.custom = de;
  function _e(O, L) {
    if (!O) {
      var W = new Error("Promise was rejected with a falsy value");
      W.reason = O, O = W;
    }
    return L(O);
  }
  function Se(O) {
    if (typeof O != "function")
      throw new TypeError('The "original" argument must be of type Function');
    function L() {
      for (var W = [], Q = 0; Q < arguments.length; Q++)
        W.push(arguments[Q]);
      var S = W.pop();
      if (typeof S != "function")
        throw new TypeError("The last argument must be of type Function");
      var T = this, F = function() {
        return S.apply(T, arguments);
      };
      O.apply(this, W).then(
        function(G) {
          te.nextTick(F.bind(null, null, G));
        },
        function(G) {
          te.nextTick(_e.bind(null, G, F));
        }
      );
    }
    return Object.setPrototypeOf(L, Object.getPrototypeOf(O)), Object.defineProperties(
      L,
      e(O)
    ), L;
  }
  r.callbackify = Se;
})(Nn);
var zr, Li;
function kf() {
  if (Li) return zr;
  Li = 1;
  function r(P, H) {
    var M = Object.keys(P);
    if (Object.getOwnPropertySymbols) {
      var m = Object.getOwnPropertySymbols(P);
      H && (m = m.filter(function(_) {
        return Object.getOwnPropertyDescriptor(P, _).enumerable;
      })), M.push.apply(M, m);
    }
    return M;
  }
  function e(P) {
    for (var H = 1; H < arguments.length; H++) {
      var M = arguments[H] != null ? arguments[H] : {};
      H % 2 ? r(Object(M), !0).forEach(function(m) {
        t(P, m, M[m]);
      }) : Object.getOwnPropertyDescriptors ? Object.defineProperties(P, Object.getOwnPropertyDescriptors(M)) : r(Object(M)).forEach(function(m) {
        Object.defineProperty(P, m, Object.getOwnPropertyDescriptor(M, m));
      });
    }
    return P;
  }
  function t(P, H, M) {
    return H = c(H), H in P ? Object.defineProperty(P, H, { value: M, enumerable: !0, configurable: !0, writable: !0 }) : P[H] = M, P;
  }
  function n(P, H) {
    if (!(P instanceof H))
      throw new TypeError("Cannot call a class as a function");
  }
  function i(P, H) {
    for (var M = 0; M < H.length; M++) {
      var m = H[M];
      m.enumerable = m.enumerable || !1, m.configurable = !0, "value" in m && (m.writable = !0), Object.defineProperty(P, c(m.key), m);
    }
  }
  function a(P, H, M) {
    return H && i(P.prototype, H), Object.defineProperty(P, "prototype", { writable: !1 }), P;
  }
  function c(P) {
    var H = h(P, "string");
    return typeof H == "symbol" ? H : String(H);
  }
  function h(P, H) {
    if (typeof P != "object" || P === null) return P;
    var M = P[Symbol.toPrimitive];
    if (M !== void 0) {
      var m = M.call(P, H);
      if (typeof m != "object") return m;
      throw new TypeError("@@toPrimitive must return a primitive value.");
    }
    return String(P);
  }
  var d = nt, y = d.Buffer, g = Nn, E = g.inspect, R = E && E.custom || "inspect";
  function B(P, H, M) {
    y.prototype.copy.call(P, H, M);
  }
  return zr = /* @__PURE__ */ function() {
    function P() {
      n(this, P), this.head = null, this.tail = null, this.length = 0;
    }
    return a(P, [{
      key: "push",
      value: function(M) {
        var m = {
          data: M,
          next: null
        };
        this.length > 0 ? this.tail.next = m : this.head = m, this.tail = m, ++this.length;
      }
    }, {
      key: "unshift",
      value: function(M) {
        var m = {
          data: M,
          next: this.head
        };
        this.length === 0 && (this.tail = m), this.head = m, ++this.length;
      }
    }, {
      key: "shift",
      value: function() {
        if (this.length !== 0) {
          var M = this.head.data;
          return this.length === 1 ? this.head = this.tail = null : this.head = this.head.next, --this.length, M;
        }
      }
    }, {
      key: "clear",
      value: function() {
        this.head = this.tail = null, this.length = 0;
      }
    }, {
      key: "join",
      value: function(M) {
        if (this.length === 0) return "";
        for (var m = this.head, _ = "" + m.data; m = m.next; ) _ += M + m.data;
        return _;
      }
    }, {
      key: "concat",
      value: function(M) {
        if (this.length === 0) return y.alloc(0);
        for (var m = y.allocUnsafe(M >>> 0), _ = this.head, A = 0; _; )
          B(_.data, m, A), A += _.data.length, _ = _.next;
        return m;
      }
      // Consumes a specified amount of bytes or characters from the buffered data.
    }, {
      key: "consume",
      value: function(M, m) {
        var _;
        return M < this.head.data.length ? (_ = this.head.data.slice(0, M), this.head.data = this.head.data.slice(M)) : M === this.head.data.length ? _ = this.shift() : _ = m ? this._getString(M) : this._getBuffer(M), _;
      }
    }, {
      key: "first",
      value: function() {
        return this.head.data;
      }
      // Consumes a specified amount of characters from the buffered data.
    }, {
      key: "_getString",
      value: function(M) {
        var m = this.head, _ = 1, A = m.data;
        for (M -= A.length; m = m.next; ) {
          var x = m.data, v = M > x.length ? x.length : M;
          if (v === x.length ? A += x : A += x.slice(0, M), M -= v, M === 0) {
            v === x.length ? (++_, m.next ? this.head = m.next : this.head = this.tail = null) : (this.head = m, m.data = x.slice(v));
            break;
          }
          ++_;
        }
        return this.length -= _, A;
      }
      // Consumes a specified amount of bytes from the buffered data.
    }, {
      key: "_getBuffer",
      value: function(M) {
        var m = y.allocUnsafe(M), _ = this.head, A = 1;
        for (_.data.copy(m), M -= _.data.length; _ = _.next; ) {
          var x = _.data, v = M > x.length ? x.length : M;
          if (x.copy(m, m.length - M, 0, v), M -= v, M === 0) {
            v === x.length ? (++A, _.next ? this.head = _.next : this.head = this.tail = null) : (this.head = _, _.data = x.slice(v));
            break;
          }
          ++A;
        }
        return this.length -= A, m;
      }
      // Make sure the linked list only shows the minimal necessary information.
    }, {
      key: R,
      value: function(M, m) {
        return E(this, e(e({}, m), {}, {
          // Only inspect one level.
          depth: 0,
          // It should not recurse.
          customInspect: !1
        }));
      }
    }]), P;
  }(), zr;
}
function Pf(r, e) {
  var t = this, n = this._readableState && this._readableState.destroyed, i = this._writableState && this._writableState.destroyed;
  return n || i ? (e ? e(r) : r && (this._writableState ? this._writableState.errorEmitted || (this._writableState.errorEmitted = !0, te.nextTick(In, this, r)) : te.nextTick(In, this, r)), this) : (this._readableState && (this._readableState.destroyed = !0), this._writableState && (this._writableState.destroyed = !0), this._destroy(r || null, function(a) {
    !e && a ? t._writableState ? t._writableState.errorEmitted ? te.nextTick(or, t) : (t._writableState.errorEmitted = !0, te.nextTick(Bi, t, a)) : te.nextTick(Bi, t, a) : e ? (te.nextTick(or, t), e(a)) : te.nextTick(or, t);
  }), this);
}
function Bi(r, e) {
  In(r, e), or(r);
}
function or(r) {
  r._writableState && !r._writableState.emitClose || r._readableState && !r._readableState.emitClose || r.emit("close");
}
function Ff() {
  this._readableState && (this._readableState.destroyed = !1, this._readableState.reading = !1, this._readableState.ended = !1, this._readableState.endEmitted = !1), this._writableState && (this._writableState.destroyed = !1, this._writableState.ended = !1, this._writableState.ending = !1, this._writableState.finalCalled = !1, this._writableState.prefinished = !1, this._writableState.finished = !1, this._writableState.errorEmitted = !1);
}
function In(r, e) {
  r.emit("error", e);
}
function Lf(r, e) {
  var t = r._readableState, n = r._writableState;
  t && t.autoDestroy || n && n.autoDestroy ? r.destroy(e) : r.emit("error", e);
}
var ls = {
  destroy: Pf,
  undestroy: Ff,
  errorOrDestroy: Lf
}, it = {};
function Bf(r, e) {
  r.prototype = Object.create(e.prototype), r.prototype.constructor = r, r.__proto__ = e;
}
var fs = {};
function Oe(r, e, t) {
  t || (t = Error);
  function n(a, c, h) {
    return typeof e == "string" ? e : e(a, c, h);
  }
  var i = /* @__PURE__ */ function(a) {
    Bf(c, a);
    function c(h, d, y) {
      return a.call(this, n(h, d, y)) || this;
    }
    return c;
  }(t);
  i.prototype.name = t.name, i.prototype.code = r, fs[r] = i;
}
function Mi(r, e) {
  if (Array.isArray(r)) {
    var t = r.length;
    return r = r.map(function(n) {
      return String(n);
    }), t > 2 ? "one of ".concat(e, " ").concat(r.slice(0, t - 1).join(", "), ", or ") + r[t - 1] : t === 2 ? "one of ".concat(e, " ").concat(r[0], " or ").concat(r[1]) : "of ".concat(e, " ").concat(r[0]);
  } else
    return "of ".concat(e, " ").concat(String(r));
}
function Mf(r, e, t) {
  return r.substr(0, e.length) === e;
}
function Df(r, e, t) {
  return (t === void 0 || t > r.length) && (t = r.length), r.substring(t - e.length, t) === e;
}
function Nf(r, e, t) {
  return typeof t != "number" && (t = 0), t + e.length > r.length ? !1 : r.indexOf(e, t) !== -1;
}
Oe("ERR_INVALID_OPT_VALUE", function(r, e) {
  return 'The value "' + e + '" is invalid for option "' + r + '"';
}, TypeError);
Oe("ERR_INVALID_ARG_TYPE", function(r, e, t) {
  var n;
  typeof e == "string" && Mf(e, "not ") ? (n = "must not be", e = e.replace(/^not /, "")) : n = "must be";
  var i;
  if (Df(r, " argument"))
    i = "The ".concat(r, " ").concat(n, " ").concat(Mi(e, "type"));
  else {
    var a = Nf(r, ".") ? "property" : "argument";
    i = 'The "'.concat(r, '" ').concat(a, " ").concat(n, " ").concat(Mi(e, "type"));
  }
  return i += ". Received type ".concat(typeof t), i;
}, TypeError);
Oe("ERR_STREAM_PUSH_AFTER_EOF", "stream.push() after EOF");
Oe("ERR_METHOD_NOT_IMPLEMENTED", function(r) {
  return "The " + r + " method is not implemented";
});
Oe("ERR_STREAM_PREMATURE_CLOSE", "Premature close");
Oe("ERR_STREAM_DESTROYED", function(r) {
  return "Cannot call " + r + " after a stream was destroyed";
});
Oe("ERR_MULTIPLE_CALLBACK", "Callback called multiple times");
Oe("ERR_STREAM_CANNOT_PIPE", "Cannot pipe, not readable");
Oe("ERR_STREAM_WRITE_AFTER_END", "write after end");
Oe("ERR_STREAM_NULL_VALUES", "May not write null values to stream", TypeError);
Oe("ERR_UNKNOWN_ENCODING", function(r) {
  return "Unknown encoding: " + r;
}, TypeError);
Oe("ERR_STREAM_UNSHIFT_AFTER_END_EVENT", "stream.unshift() after end event");
it.codes = fs;
var Uf = it.codes.ERR_INVALID_OPT_VALUE;
function jf(r, e, t) {
  return r.highWaterMark != null ? r.highWaterMark : e ? r[t] : null;
}
function $f(r, e, t, n) {
  var i = jf(e, n, t);
  if (i != null) {
    if (!(isFinite(i) && Math.floor(i) === i) || i < 0) {
      var a = n ? t : "highWaterMark";
      throw new Uf(a, i);
    }
    return Math.floor(i);
  }
  return r.objectMode ? 16 : 16 * 1024;
}
var us = {
  getHighWaterMark: $f
}, Hf = Wf;
function Wf(r, e) {
  if (Vr("noDeprecation"))
    return r;
  var t = !1;
  function n() {
    if (!t) {
      if (Vr("throwDeprecation"))
        throw new Error(e);
      Vr("traceDeprecation") ? console.trace(e) : console.warn(e), t = !0;
    }
    return r.apply(this, arguments);
  }
  return n;
}
function Vr(r) {
  try {
    if (!xe.localStorage) return !1;
  } catch {
    return !1;
  }
  var e = xe.localStorage[r];
  return e == null ? !1 : String(e).toLowerCase() === "true";
}
var Yr, Di;
function hs() {
  if (Di) return Yr;
  Di = 1, Yr = k;
  function r(S) {
    var T = this;
    this.next = null, this.entry = null, this.finish = function() {
      Q(T, S);
    };
  }
  var e;
  k.WritableState = j;
  var t = {
    deprecate: Hf
  }, n = Uo, i = nt.Buffer, a = (typeof xe < "u" ? xe : typeof window < "u" ? window : typeof self < "u" ? self : {}).Uint8Array || function() {
  };
  function c(S) {
    return i.from(S);
  }
  function h(S) {
    return i.isBuffer(S) || S instanceof a;
  }
  var d = ls, y = us, g = y.getHighWaterMark, E = it.codes, R = E.ERR_INVALID_ARG_TYPE, B = E.ERR_METHOD_NOT_IMPLEMENTED, P = E.ERR_MULTIPLE_CALLBACK, H = E.ERR_STREAM_CANNOT_PIPE, M = E.ERR_STREAM_DESTROYED, m = E.ERR_STREAM_NULL_VALUES, _ = E.ERR_STREAM_WRITE_AFTER_END, A = E.ERR_UNKNOWN_ENCODING, x = d.errorOrDestroy;
  Tt(k, n);
  function v() {
  }
  function j(S, T, F) {
    e = e || Et(), S = S || {}, typeof F != "boolean" && (F = T instanceof e), this.objectMode = !!S.objectMode, F && (this.objectMode = this.objectMode || !!S.writableObjectMode), this.highWaterMark = g(this, S, "writableHighWaterMark", F), this.finalCalled = !1, this.needDrain = !1, this.ending = !1, this.ended = !1, this.finished = !1, this.destroyed = !1;
    var G = S.decodeStrings === !1;
    this.decodeStrings = !G, this.defaultEncoding = S.defaultEncoding || "utf8", this.length = 0, this.writing = !1, this.corked = 0, this.sync = !0, this.bufferProcessing = !1, this.onwrite = function(K) {
      ue(T, K);
    }, this.writecb = null, this.writelen = 0, this.bufferedRequest = null, this.lastBufferedRequest = null, this.pendingcb = 0, this.prefinished = !1, this.errorEmitted = !1, this.emitClose = S.emitClose !== !1, this.autoDestroy = !!S.autoDestroy, this.bufferedRequestCount = 0, this.corkedRequestsFree = new r(this);
  }
  j.prototype.getBuffer = function() {
    for (var T = this.bufferedRequest, F = []; T; )
      F.push(T), T = T.next;
    return F;
  }, function() {
    try {
      Object.defineProperty(j.prototype, "buffer", {
        get: t.deprecate(function() {
          return this.getBuffer();
        }, "_writableState.buffer is deprecated. Use _writableState.getBuffer instead.", "DEP0003")
      });
    } catch {
    }
  }();
  var C;
  typeof Symbol == "function" && Symbol.hasInstance && typeof Function.prototype[Symbol.hasInstance] == "function" ? (C = Function.prototype[Symbol.hasInstance], Object.defineProperty(k, Symbol.hasInstance, {
    value: function(T) {
      return C.call(this, T) ? !0 : this !== k ? !1 : T && T._writableState instanceof j;
    }
  })) : C = function(T) {
    return T instanceof this;
  };
  function k(S) {
    e = e || Et();
    var T = this instanceof e;
    if (!T && !C.call(k, this)) return new k(S);
    this._writableState = new j(S, this, T), this.writable = !0, S && (typeof S.write == "function" && (this._write = S.write), typeof S.writev == "function" && (this._writev = S.writev), typeof S.destroy == "function" && (this._destroy = S.destroy), typeof S.final == "function" && (this._final = S.final)), n.call(this);
  }
  k.prototype.pipe = function() {
    x(this, new H());
  };
  function U(S, T) {
    var F = new _();
    x(S, F), te.nextTick(T, F);
  }
  function z(S, T, F, G) {
    var K;
    return F === null ? K = new m() : typeof F != "string" && !T.objectMode && (K = new R("chunk", ["string", "Buffer"], F)), K ? (x(S, K), te.nextTick(G, K), !1) : !0;
  }
  k.prototype.write = function(S, T, F) {
    var G = this._writableState, K = !1, f = !G.objectMode && h(S);
    return f && !i.isBuffer(S) && (S = c(S)), typeof T == "function" && (F = T, T = null), f ? T = "buffer" : T || (T = G.defaultEncoding), typeof F != "function" && (F = v), G.ending ? U(this, F) : (f || z(this, G, S, F)) && (G.pendingcb++, K = w(this, G, f, S, T, F)), K;
  }, k.prototype.cork = function() {
    this._writableState.corked++;
  }, k.prototype.uncork = function() {
    var S = this._writableState;
    S.corked && (S.corked--, !S.writing && !S.corked && !S.bufferProcessing && S.bufferedRequest && de(this, S));
  }, k.prototype.setDefaultEncoding = function(T) {
    if (typeof T == "string" && (T = T.toLowerCase()), !(["hex", "utf8", "utf-8", "ascii", "binary", "base64", "ucs2", "ucs-2", "utf16le", "utf-16le", "raw"].indexOf((T + "").toLowerCase()) > -1)) throw new A(T);
    return this._writableState.defaultEncoding = T, this;
  }, Object.defineProperty(k.prototype, "writableBuffer", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState && this._writableState.getBuffer();
    }
  });
  function J(S, T, F) {
    return !S.objectMode && S.decodeStrings !== !1 && typeof T == "string" && (T = i.from(T, F)), T;
  }
  Object.defineProperty(k.prototype, "writableHighWaterMark", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState.highWaterMark;
    }
  });
  function w(S, T, F, G, K, f) {
    if (!F) {
      var p = J(T, G, K);
      G !== p && (F = !0, K = "buffer", G = p);
    }
    var $ = T.objectMode ? 1 : G.length;
    T.length += $;
    var Y = T.length < T.highWaterMark;
    if (Y || (T.needDrain = !0), T.writing || T.corked) {
      var ae = T.lastBufferedRequest;
      T.lastBufferedRequest = {
        chunk: G,
        encoding: K,
        isBuf: F,
        callback: f,
        next: null
      }, ae ? ae.next = T.lastBufferedRequest : T.bufferedRequest = T.lastBufferedRequest, T.bufferedRequestCount += 1;
    } else
      X(S, T, !1, $, G, K, f);
    return Y;
  }
  function X(S, T, F, G, K, f, p) {
    T.writelen = G, T.writecb = p, T.writing = !0, T.sync = !0, T.destroyed ? T.onwrite(new M("write")) : F ? S._writev(K, T.onwrite) : S._write(K, f, T.onwrite), T.sync = !1;
  }
  function Z(S, T, F, G, K) {
    --T.pendingcb, F ? (te.nextTick(K, G), te.nextTick(L, S, T), S._writableState.errorEmitted = !0, x(S, G)) : (K(G), S._writableState.errorEmitted = !0, x(S, G), L(S, T));
  }
  function re(S) {
    S.writing = !1, S.writecb = null, S.length -= S.writelen, S.writelen = 0;
  }
  function ue(S, T) {
    var F = S._writableState, G = F.sync, K = F.writecb;
    if (typeof K != "function") throw new P();
    if (re(F), T) Z(S, F, G, T, K);
    else {
      var f = _e(F) || S.destroyed;
      !f && !F.corked && !F.bufferProcessing && F.bufferedRequest && de(S, F), G ? te.nextTick(ye, S, F, f, K) : ye(S, F, f, K);
    }
  }
  function ye(S, T, F, G) {
    F || he(S, T), T.pendingcb--, G(), L(S, T);
  }
  function he(S, T) {
    T.length === 0 && T.needDrain && (T.needDrain = !1, S.emit("drain"));
  }
  function de(S, T) {
    T.bufferProcessing = !0;
    var F = T.bufferedRequest;
    if (S._writev && F && F.next) {
      var G = T.bufferedRequestCount, K = new Array(G), f = T.corkedRequestsFree;
      f.entry = F;
      for (var p = 0, $ = !0; F; )
        K[p] = F, F.isBuf || ($ = !1), F = F.next, p += 1;
      K.allBuffers = $, X(S, T, !0, T.length, K, "", f.finish), T.pendingcb++, T.lastBufferedRequest = null, f.next ? (T.corkedRequestsFree = f.next, f.next = null) : T.corkedRequestsFree = new r(T), T.bufferedRequestCount = 0;
    } else {
      for (; F; ) {
        var Y = F.chunk, ae = F.encoding, ee = F.callback, ce = T.objectMode ? 1 : Y.length;
        if (X(S, T, !1, ce, Y, ae, ee), F = F.next, T.bufferedRequestCount--, T.writing)
          break;
      }
      F === null && (T.lastBufferedRequest = null);
    }
    T.bufferedRequest = F, T.bufferProcessing = !1;
  }
  k.prototype._write = function(S, T, F) {
    F(new B("_write()"));
  }, k.prototype._writev = null, k.prototype.end = function(S, T, F) {
    var G = this._writableState;
    return typeof S == "function" ? (F = S, S = null, T = null) : typeof T == "function" && (F = T, T = null), S != null && this.write(S, T), G.corked && (G.corked = 1, this.uncork()), G.ending || W(this, G, F), this;
  }, Object.defineProperty(k.prototype, "writableLength", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState.length;
    }
  });
  function _e(S) {
    return S.ending && S.length === 0 && S.bufferedRequest === null && !S.finished && !S.writing;
  }
  function Se(S, T) {
    S._final(function(F) {
      T.pendingcb--, F && x(S, F), T.prefinished = !0, S.emit("prefinish"), L(S, T);
    });
  }
  function O(S, T) {
    !T.prefinished && !T.finalCalled && (typeof S._final == "function" && !T.destroyed ? (T.pendingcb++, T.finalCalled = !0, te.nextTick(Se, S, T)) : (T.prefinished = !0, S.emit("prefinish")));
  }
  function L(S, T) {
    var F = _e(T);
    if (F && (O(S, T), T.pendingcb === 0 && (T.finished = !0, S.emit("finish"), T.autoDestroy))) {
      var G = S._readableState;
      (!G || G.autoDestroy && G.endEmitted) && S.destroy();
    }
    return F;
  }
  function W(S, T, F) {
    T.ending = !0, L(S, T), F && (T.finished ? te.nextTick(F) : S.once("finish", F)), T.ended = !0, S.writable = !1;
  }
  function Q(S, T, F) {
    var G = S.entry;
    for (S.entry = null; G; ) {
      var K = G.callback;
      T.pendingcb--, K(F), G = G.next;
    }
    T.corkedRequestsFree.next = S;
  }
  return Object.defineProperty(k.prototype, "destroyed", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState === void 0 ? !1 : this._writableState.destroyed;
    },
    set: function(T) {
      this._writableState && (this._writableState.destroyed = T);
    }
  }), k.prototype.destroy = d.destroy, k.prototype._undestroy = d.undestroy, k.prototype._destroy = function(S, T) {
    T(S);
  }, Yr;
}
var Kr, Ni;
function Et() {
  if (Ni) return Kr;
  Ni = 1;
  var r = Object.keys || function(y) {
    var g = [];
    for (var E in y) g.push(E);
    return g;
  };
  Kr = c;
  var e = ps(), t = hs();
  Tt(c, e);
  for (var n = r(t.prototype), i = 0; i < n.length; i++) {
    var a = n[i];
    c.prototype[a] || (c.prototype[a] = t.prototype[a]);
  }
  function c(y) {
    if (!(this instanceof c)) return new c(y);
    e.call(this, y), t.call(this, y), this.allowHalfOpen = !0, y && (y.readable === !1 && (this.readable = !1), y.writable === !1 && (this.writable = !1), y.allowHalfOpen === !1 && (this.allowHalfOpen = !1, this.once("end", h)));
  }
  Object.defineProperty(c.prototype, "writableHighWaterMark", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState.highWaterMark;
    }
  }), Object.defineProperty(c.prototype, "writableBuffer", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState && this._writableState.getBuffer();
    }
  }), Object.defineProperty(c.prototype, "writableLength", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState.length;
    }
  });
  function h() {
    this._writableState.ended || te.nextTick(d, this);
  }
  function d(y) {
    y.end();
  }
  return Object.defineProperty(c.prototype, "destroyed", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._readableState === void 0 || this._writableState === void 0 ? !1 : this._readableState.destroyed && this._writableState.destroyed;
    },
    set: function(g) {
      this._readableState === void 0 || this._writableState === void 0 || (this._readableState.destroyed = g, this._writableState.destroyed = g);
    }
  }), Kr;
}
var Jr = {}, Ui;
function ji() {
  if (Ui) return Jr;
  Ui = 1;
  var r = No.Buffer, e = r.isEncoding || function(m) {
    switch (m = "" + m, m && m.toLowerCase()) {
      case "hex":
      case "utf8":
      case "utf-8":
      case "ascii":
      case "binary":
      case "base64":
      case "ucs2":
      case "ucs-2":
      case "utf16le":
      case "utf-16le":
      case "raw":
        return !0;
      default:
        return !1;
    }
  };
  function t(m) {
    if (!m) return "utf8";
    for (var _; ; )
      switch (m) {
        case "utf8":
        case "utf-8":
          return "utf8";
        case "ucs2":
        case "ucs-2":
        case "utf16le":
        case "utf-16le":
          return "utf16le";
        case "latin1":
        case "binary":
          return "latin1";
        case "base64":
        case "ascii":
        case "hex":
          return m;
        default:
          if (_) return;
          m = ("" + m).toLowerCase(), _ = !0;
      }
  }
  function n(m) {
    var _ = t(m);
    if (typeof _ != "string" && (r.isEncoding === e || !e(m))) throw new Error("Unknown encoding: " + m);
    return _ || m;
  }
  Jr.StringDecoder = i;
  function i(m) {
    this.encoding = n(m);
    var _;
    switch (this.encoding) {
      case "utf16le":
        this.text = E, this.end = R, _ = 4;
        break;
      case "utf8":
        this.fillLast = d, _ = 4;
        break;
      case "base64":
        this.text = B, this.end = P, _ = 3;
        break;
      default:
        this.write = H, this.end = M;
        return;
    }
    this.lastNeed = 0, this.lastTotal = 0, this.lastChar = r.allocUnsafe(_);
  }
  i.prototype.write = function(m) {
    if (m.length === 0) return "";
    var _, A;
    if (this.lastNeed) {
      if (_ = this.fillLast(m), _ === void 0) return "";
      A = this.lastNeed, this.lastNeed = 0;
    } else
      A = 0;
    return A < m.length ? _ ? _ + this.text(m, A) : this.text(m, A) : _ || "";
  }, i.prototype.end = g, i.prototype.text = y, i.prototype.fillLast = function(m) {
    if (this.lastNeed <= m.length)
      return m.copy(this.lastChar, this.lastTotal - this.lastNeed, 0, this.lastNeed), this.lastChar.toString(this.encoding, 0, this.lastTotal);
    m.copy(this.lastChar, this.lastTotal - this.lastNeed, 0, m.length), this.lastNeed -= m.length;
  };
  function a(m) {
    return m <= 127 ? 0 : m >> 5 === 6 ? 2 : m >> 4 === 14 ? 3 : m >> 3 === 30 ? 4 : m >> 6 === 2 ? -1 : -2;
  }
  function c(m, _, A) {
    var x = _.length - 1;
    if (x < A) return 0;
    var v = a(_[x]);
    return v >= 0 ? (v > 0 && (m.lastNeed = v - 1), v) : --x < A || v === -2 ? 0 : (v = a(_[x]), v >= 0 ? (v > 0 && (m.lastNeed = v - 2), v) : --x < A || v === -2 ? 0 : (v = a(_[x]), v >= 0 ? (v > 0 && (v === 2 ? v = 0 : m.lastNeed = v - 3), v) : 0));
  }
  function h(m, _, A) {
    if ((_[0] & 192) !== 128)
      return m.lastNeed = 0, "�";
    if (m.lastNeed > 1 && _.length > 1) {
      if ((_[1] & 192) !== 128)
        return m.lastNeed = 1, "�";
      if (m.lastNeed > 2 && _.length > 2 && (_[2] & 192) !== 128)
        return m.lastNeed = 2, "�";
    }
  }
  function d(m) {
    var _ = this.lastTotal - this.lastNeed, A = h(this, m);
    if (A !== void 0) return A;
    if (this.lastNeed <= m.length)
      return m.copy(this.lastChar, _, 0, this.lastNeed), this.lastChar.toString(this.encoding, 0, this.lastTotal);
    m.copy(this.lastChar, _, 0, m.length), this.lastNeed -= m.length;
  }
  function y(m, _) {
    var A = c(this, m, _);
    if (!this.lastNeed) return m.toString("utf8", _);
    this.lastTotal = A;
    var x = m.length - (A - this.lastNeed);
    return m.copy(this.lastChar, 0, x), m.toString("utf8", _, x);
  }
  function g(m) {
    var _ = m && m.length ? this.write(m) : "";
    return this.lastNeed ? _ + "�" : _;
  }
  function E(m, _) {
    if ((m.length - _) % 2 === 0) {
      var A = m.toString("utf16le", _);
      if (A) {
        var x = A.charCodeAt(A.length - 1);
        if (x >= 55296 && x <= 56319)
          return this.lastNeed = 2, this.lastTotal = 4, this.lastChar[0] = m[m.length - 2], this.lastChar[1] = m[m.length - 1], A.slice(0, -1);
      }
      return A;
    }
    return this.lastNeed = 1, this.lastTotal = 2, this.lastChar[0] = m[m.length - 1], m.toString("utf16le", _, m.length - 1);
  }
  function R(m) {
    var _ = m && m.length ? this.write(m) : "";
    if (this.lastNeed) {
      var A = this.lastTotal - this.lastNeed;
      return _ + this.lastChar.toString("utf16le", 0, A);
    }
    return _;
  }
  function B(m, _) {
    var A = (m.length - _) % 3;
    return A === 0 ? m.toString("base64", _) : (this.lastNeed = 3 - A, this.lastTotal = 3, A === 1 ? this.lastChar[0] = m[m.length - 1] : (this.lastChar[0] = m[m.length - 2], this.lastChar[1] = m[m.length - 1]), m.toString("base64", _, m.length - A));
  }
  function P(m) {
    var _ = m && m.length ? this.write(m) : "";
    return this.lastNeed ? _ + this.lastChar.toString("base64", 0, 3 - this.lastNeed) : _;
  }
  function H(m) {
    return m.toString(this.encoding);
  }
  function M(m) {
    return m && m.length ? this.write(m) : "";
  }
  return Jr;
}
var $i = it.codes.ERR_STREAM_PREMATURE_CLOSE;
function qf(r) {
  var e = !1;
  return function() {
    if (!e) {
      e = !0;
      for (var t = arguments.length, n = new Array(t), i = 0; i < t; i++)
        n[i] = arguments[i];
      r.apply(this, n);
    }
  };
}
function Gf() {
}
function zf(r) {
  return r.setHeader && typeof r.abort == "function";
}
function ds(r, e, t) {
  if (typeof e == "function") return ds(r, null, e);
  e || (e = {}), t = qf(t || Gf);
  var n = e.readable || e.readable !== !1 && r.readable, i = e.writable || e.writable !== !1 && r.writable, a = function() {
    r.writable || h();
  }, c = r._writableState && r._writableState.finished, h = function() {
    i = !1, c = !0, n || t.call(r);
  }, d = r._readableState && r._readableState.endEmitted, y = function() {
    n = !1, d = !0, i || t.call(r);
  }, g = function(P) {
    t.call(r, P);
  }, E = function() {
    var P;
    if (n && !d)
      return (!r._readableState || !r._readableState.ended) && (P = new $i()), t.call(r, P);
    if (i && !c)
      return (!r._writableState || !r._writableState.ended) && (P = new $i()), t.call(r, P);
  }, R = function() {
    r.req.on("finish", h);
  };
  return zf(r) ? (r.on("complete", h), r.on("abort", E), r.req ? R() : r.on("request", R)) : i && !r._writableState && (r.on("end", a), r.on("close", a)), r.on("end", y), r.on("finish", h), e.error !== !1 && r.on("error", g), r.on("close", E), function() {
    r.removeListener("complete", h), r.removeListener("abort", E), r.removeListener("request", R), r.req && r.req.removeListener("finish", h), r.removeListener("end", a), r.removeListener("close", a), r.removeListener("finish", h), r.removeListener("end", y), r.removeListener("error", g), r.removeListener("close", E);
  };
}
var Gn = ds, Xr, Hi;
function Vf() {
  if (Hi) return Xr;
  Hi = 1;
  var r;
  function e(A, x, v) {
    return x = t(x), x in A ? Object.defineProperty(A, x, { value: v, enumerable: !0, configurable: !0, writable: !0 }) : A[x] = v, A;
  }
  function t(A) {
    var x = n(A, "string");
    return typeof x == "symbol" ? x : String(x);
  }
  function n(A, x) {
    if (typeof A != "object" || A === null) return A;
    var v = A[Symbol.toPrimitive];
    if (v !== void 0) {
      var j = v.call(A, x);
      if (typeof j != "object") return j;
      throw new TypeError("@@toPrimitive must return a primitive value.");
    }
    return (x === "string" ? String : Number)(A);
  }
  var i = Gn, a = Symbol("lastResolve"), c = Symbol("lastReject"), h = Symbol("error"), d = Symbol("ended"), y = Symbol("lastPromise"), g = Symbol("handlePromise"), E = Symbol("stream");
  function R(A, x) {
    return {
      value: A,
      done: x
    };
  }
  function B(A) {
    var x = A[a];
    if (x !== null) {
      var v = A[E].read();
      v !== null && (A[y] = null, A[a] = null, A[c] = null, x(R(v, !1)));
    }
  }
  function P(A) {
    te.nextTick(B, A);
  }
  function H(A, x) {
    return function(v, j) {
      A.then(function() {
        if (x[d]) {
          v(R(void 0, !0));
          return;
        }
        x[g](v, j);
      }, j);
    };
  }
  var M = Object.getPrototypeOf(function() {
  }), m = Object.setPrototypeOf((r = {
    get stream() {
      return this[E];
    },
    next: function() {
      var x = this, v = this[h];
      if (v !== null)
        return Promise.reject(v);
      if (this[d])
        return Promise.resolve(R(void 0, !0));
      if (this[E].destroyed)
        return new Promise(function(U, z) {
          te.nextTick(function() {
            x[h] ? z(x[h]) : U(R(void 0, !0));
          });
        });
      var j = this[y], C;
      if (j)
        C = new Promise(H(j, this));
      else {
        var k = this[E].read();
        if (k !== null)
          return Promise.resolve(R(k, !1));
        C = new Promise(this[g]);
      }
      return this[y] = C, C;
    }
  }, e(r, Symbol.asyncIterator, function() {
    return this;
  }), e(r, "return", function() {
    var x = this;
    return new Promise(function(v, j) {
      x[E].destroy(null, function(C) {
        if (C) {
          j(C);
          return;
        }
        v(R(void 0, !0));
      });
    });
  }), r), M), _ = function(x) {
    var v, j = Object.create(m, (v = {}, e(v, E, {
      value: x,
      writable: !0
    }), e(v, a, {
      value: null,
      writable: !0
    }), e(v, c, {
      value: null,
      writable: !0
    }), e(v, h, {
      value: null,
      writable: !0
    }), e(v, d, {
      value: x._readableState.endEmitted,
      writable: !0
    }), e(v, g, {
      value: function(k, U) {
        var z = j[E].read();
        z ? (j[y] = null, j[a] = null, j[c] = null, k(R(z, !1))) : (j[a] = k, j[c] = U);
      },
      writable: !0
    }), v));
    return j[y] = null, i(x, function(C) {
      if (C && C.code !== "ERR_STREAM_PREMATURE_CLOSE") {
        var k = j[c];
        k !== null && (j[y] = null, j[a] = null, j[c] = null, k(C)), j[h] = C;
        return;
      }
      var U = j[a];
      U !== null && (j[y] = null, j[a] = null, j[c] = null, U(R(void 0, !0))), j[d] = !0;
    }), x.on("readable", P.bind(null, j)), j;
  };
  return Xr = _, Xr;
}
var Zr, Wi;
function Yf() {
  return Wi || (Wi = 1, Zr = function() {
    throw new Error("Readable.from is not available in the browser");
  }), Zr;
}
var Qr, qi;
function ps() {
  if (qi) return Qr;
  qi = 1, Qr = U;
  var r;
  U.ReadableState = k, Er.EventEmitter;
  var e = function(p, $) {
    return p.listeners($).length;
  }, t = Uo, n = nt.Buffer, i = (typeof xe < "u" ? xe : typeof window < "u" ? window : typeof self < "u" ? self : {}).Uint8Array || function() {
  };
  function a(f) {
    return n.from(f);
  }
  function c(f) {
    return n.isBuffer(f) || f instanceof i;
  }
  var h = Nn, d;
  h && h.debuglog ? d = h.debuglog("stream") : d = function() {
  };
  var y = kf(), g = ls, E = us, R = E.getHighWaterMark, B = it.codes, P = B.ERR_INVALID_ARG_TYPE, H = B.ERR_STREAM_PUSH_AFTER_EOF, M = B.ERR_METHOD_NOT_IMPLEMENTED, m = B.ERR_STREAM_UNSHIFT_AFTER_END_EVENT, _, A, x;
  Tt(U, t);
  var v = g.errorOrDestroy, j = ["error", "close", "destroy", "pause", "resume"];
  function C(f, p, $) {
    if (typeof f.prependListener == "function") return f.prependListener(p, $);
    !f._events || !f._events[p] ? f.on(p, $) : Array.isArray(f._events[p]) ? f._events[p].unshift($) : f._events[p] = [$, f._events[p]];
  }
  function k(f, p, $) {
    r = r || Et(), f = f || {}, typeof $ != "boolean" && ($ = p instanceof r), this.objectMode = !!f.objectMode, $ && (this.objectMode = this.objectMode || !!f.readableObjectMode), this.highWaterMark = R(this, f, "readableHighWaterMark", $), this.buffer = new y(), this.length = 0, this.pipes = null, this.pipesCount = 0, this.flowing = null, this.ended = !1, this.endEmitted = !1, this.reading = !1, this.sync = !0, this.needReadable = !1, this.emittedReadable = !1, this.readableListening = !1, this.resumeScheduled = !1, this.paused = !0, this.emitClose = f.emitClose !== !1, this.autoDestroy = !!f.autoDestroy, this.destroyed = !1, this.defaultEncoding = f.defaultEncoding || "utf8", this.awaitDrain = 0, this.readingMore = !1, this.decoder = null, this.encoding = null, f.encoding && (_ || (_ = ji().StringDecoder), this.decoder = new _(f.encoding), this.encoding = f.encoding);
  }
  function U(f) {
    if (r = r || Et(), !(this instanceof U)) return new U(f);
    var p = this instanceof r;
    this._readableState = new k(f, this, p), this.readable = !0, f && (typeof f.read == "function" && (this._read = f.read), typeof f.destroy == "function" && (this._destroy = f.destroy)), t.call(this);
  }
  Object.defineProperty(U.prototype, "destroyed", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._readableState === void 0 ? !1 : this._readableState.destroyed;
    },
    set: function(p) {
      this._readableState && (this._readableState.destroyed = p);
    }
  }), U.prototype.destroy = g.destroy, U.prototype._undestroy = g.undestroy, U.prototype._destroy = function(f, p) {
    p(f);
  }, U.prototype.push = function(f, p) {
    var $ = this._readableState, Y;
    return $.objectMode ? Y = !0 : typeof f == "string" && (p = p || $.defaultEncoding, p !== $.encoding && (f = n.from(f, p), p = ""), Y = !0), z(this, f, p, !1, Y);
  }, U.prototype.unshift = function(f) {
    return z(this, f, null, !0, !1);
  };
  function z(f, p, $, Y, ae) {
    d("readableAddChunk", p);
    var ee = f._readableState;
    if (p === null)
      ee.reading = !1, ue(f, ee);
    else {
      var ce;
      if (ae || (ce = w(ee, p)), ce)
        v(f, ce);
      else if (ee.objectMode || p && p.length > 0)
        if (typeof p != "string" && !ee.objectMode && Object.getPrototypeOf(p) !== n.prototype && (p = a(p)), Y)
          ee.endEmitted ? v(f, new m()) : J(f, ee, p, !0);
        else if (ee.ended)
          v(f, new H());
        else {
          if (ee.destroyed)
            return !1;
          ee.reading = !1, ee.decoder && !$ ? (p = ee.decoder.write(p), ee.objectMode || p.length !== 0 ? J(f, ee, p, !1) : de(f, ee)) : J(f, ee, p, !1);
        }
      else Y || (ee.reading = !1, de(f, ee));
    }
    return !ee.ended && (ee.length < ee.highWaterMark || ee.length === 0);
  }
  function J(f, p, $, Y) {
    p.flowing && p.length === 0 && !p.sync ? (p.awaitDrain = 0, f.emit("data", $)) : (p.length += p.objectMode ? 1 : $.length, Y ? p.buffer.unshift($) : p.buffer.push($), p.needReadable && ye(f)), de(f, p);
  }
  function w(f, p) {
    var $;
    return !c(p) && typeof p != "string" && p !== void 0 && !f.objectMode && ($ = new P("chunk", ["string", "Buffer", "Uint8Array"], p)), $;
  }
  U.prototype.isPaused = function() {
    return this._readableState.flowing === !1;
  }, U.prototype.setEncoding = function(f) {
    _ || (_ = ji().StringDecoder);
    var p = new _(f);
    this._readableState.decoder = p, this._readableState.encoding = this._readableState.decoder.encoding;
    for (var $ = this._readableState.buffer.head, Y = ""; $ !== null; )
      Y += p.write($.data), $ = $.next;
    return this._readableState.buffer.clear(), Y !== "" && this._readableState.buffer.push(Y), this._readableState.length = Y.length, this;
  };
  var X = 1073741824;
  function Z(f) {
    return f >= X ? f = X : (f--, f |= f >>> 1, f |= f >>> 2, f |= f >>> 4, f |= f >>> 8, f |= f >>> 16, f++), f;
  }
  function re(f, p) {
    return f <= 0 || p.length === 0 && p.ended ? 0 : p.objectMode ? 1 : f !== f ? p.flowing && p.length ? p.buffer.head.data.length : p.length : (f > p.highWaterMark && (p.highWaterMark = Z(f)), f <= p.length ? f : p.ended ? p.length : (p.needReadable = !0, 0));
  }
  U.prototype.read = function(f) {
    d("read", f), f = parseInt(f, 10);
    var p = this._readableState, $ = f;
    if (f !== 0 && (p.emittedReadable = !1), f === 0 && p.needReadable && ((p.highWaterMark !== 0 ? p.length >= p.highWaterMark : p.length > 0) || p.ended))
      return d("read: emitReadable", p.length, p.ended), p.length === 0 && p.ended ? F(this) : ye(this), null;
    if (f = re(f, p), f === 0 && p.ended)
      return p.length === 0 && F(this), null;
    var Y = p.needReadable;
    d("need readable", Y), (p.length === 0 || p.length - f < p.highWaterMark) && (Y = !0, d("length less than watermark", Y)), p.ended || p.reading ? (Y = !1, d("reading or ended", Y)) : Y && (d("do read"), p.reading = !0, p.sync = !0, p.length === 0 && (p.needReadable = !0), this._read(p.highWaterMark), p.sync = !1, p.reading || (f = re($, p)));
    var ae;
    return f > 0 ? ae = T(f, p) : ae = null, ae === null ? (p.needReadable = p.length <= p.highWaterMark, f = 0) : (p.length -= f, p.awaitDrain = 0), p.length === 0 && (p.ended || (p.needReadable = !0), $ !== f && p.ended && F(this)), ae !== null && this.emit("data", ae), ae;
  };
  function ue(f, p) {
    if (d("onEofChunk"), !p.ended) {
      if (p.decoder) {
        var $ = p.decoder.end();
        $ && $.length && (p.buffer.push($), p.length += p.objectMode ? 1 : $.length);
      }
      p.ended = !0, p.sync ? ye(f) : (p.needReadable = !1, p.emittedReadable || (p.emittedReadable = !0, he(f)));
    }
  }
  function ye(f) {
    var p = f._readableState;
    d("emitReadable", p.needReadable, p.emittedReadable), p.needReadable = !1, p.emittedReadable || (d("emitReadable", p.flowing), p.emittedReadable = !0, te.nextTick(he, f));
  }
  function he(f) {
    var p = f._readableState;
    d("emitReadable_", p.destroyed, p.length, p.ended), !p.destroyed && (p.length || p.ended) && (f.emit("readable"), p.emittedReadable = !1), p.needReadable = !p.flowing && !p.ended && p.length <= p.highWaterMark, S(f);
  }
  function de(f, p) {
    p.readingMore || (p.readingMore = !0, te.nextTick(_e, f, p));
  }
  function _e(f, p) {
    for (; !p.reading && !p.ended && (p.length < p.highWaterMark || p.flowing && p.length === 0); ) {
      var $ = p.length;
      if (d("maybeReadMore read 0"), f.read(0), $ === p.length)
        break;
    }
    p.readingMore = !1;
  }
  U.prototype._read = function(f) {
    v(this, new M("_read()"));
  }, U.prototype.pipe = function(f, p) {
    var $ = this, Y = this._readableState;
    switch (Y.pipesCount) {
      case 0:
        Y.pipes = f;
        break;
      case 1:
        Y.pipes = [Y.pipes, f];
        break;
      default:
        Y.pipes.push(f);
        break;
    }
    Y.pipesCount += 1, d("pipe count=%d opts=%j", Y.pipesCount, p);
    var ae = (!p || p.end !== !1) && f !== te.stdout && f !== te.stderr, ee = ae ? ke : Ye;
    Y.endEmitted ? te.nextTick(ee) : $.once("end", ee), f.on("unpipe", ce);
    function ce(De, Ne) {
      d("onunpipe"), De === $ && Ne && Ne.hasUnpiped === !1 && (Ne.hasUnpiped = !0, Wt());
    }
    function ke() {
      d("onend"), f.end();
    }
    var N = Se($);
    f.on("drain", N);
    var ot = !1;
    function Wt() {
      d("cleanup"), f.removeListener("close", st), f.removeListener("finish", at), f.removeListener("drain", N), f.removeListener("error", Ee), f.removeListener("unpipe", ce), $.removeListener("end", ke), $.removeListener("end", Ye), $.removeListener("data", we), ot = !0, Y.awaitDrain && (!f._writableState || f._writableState.needDrain) && N();
    }
    $.on("data", we);
    function we(De) {
      d("ondata");
      var Ne = f.write(De);
      d("dest.write", Ne), Ne === !1 && ((Y.pipesCount === 1 && Y.pipes === f || Y.pipesCount > 1 && K(Y.pipes, f) !== -1) && !ot && (d("false write response, pause", Y.awaitDrain), Y.awaitDrain++), $.pause());
    }
    function Ee(De) {
      d("onerror", De), Ye(), f.removeListener("error", Ee), e(f, "error") === 0 && v(f, De);
    }
    C(f, "error", Ee);
    function st() {
      f.removeListener("finish", at), Ye();
    }
    f.once("close", st);
    function at() {
      d("onfinish"), f.removeListener("close", st), Ye();
    }
    f.once("finish", at);
    function Ye() {
      d("unpipe"), $.unpipe(f);
    }
    return f.emit("pipe", $), Y.flowing || (d("pipe resume"), $.resume()), f;
  };
  function Se(f) {
    return function() {
      var $ = f._readableState;
      d("pipeOnDrain", $.awaitDrain), $.awaitDrain && $.awaitDrain--, $.awaitDrain === 0 && e(f, "data") && ($.flowing = !0, S(f));
    };
  }
  U.prototype.unpipe = function(f) {
    var p = this._readableState, $ = {
      hasUnpiped: !1
    };
    if (p.pipesCount === 0) return this;
    if (p.pipesCount === 1)
      return f && f !== p.pipes ? this : (f || (f = p.pipes), p.pipes = null, p.pipesCount = 0, p.flowing = !1, f && f.emit("unpipe", this, $), this);
    if (!f) {
      var Y = p.pipes, ae = p.pipesCount;
      p.pipes = null, p.pipesCount = 0, p.flowing = !1;
      for (var ee = 0; ee < ae; ee++) Y[ee].emit("unpipe", this, {
        hasUnpiped: !1
      });
      return this;
    }
    var ce = K(p.pipes, f);
    return ce === -1 ? this : (p.pipes.splice(ce, 1), p.pipesCount -= 1, p.pipesCount === 1 && (p.pipes = p.pipes[0]), f.emit("unpipe", this, $), this);
  }, U.prototype.on = function(f, p) {
    var $ = t.prototype.on.call(this, f, p), Y = this._readableState;
    return f === "data" ? (Y.readableListening = this.listenerCount("readable") > 0, Y.flowing !== !1 && this.resume()) : f === "readable" && !Y.endEmitted && !Y.readableListening && (Y.readableListening = Y.needReadable = !0, Y.flowing = !1, Y.emittedReadable = !1, d("on readable", Y.length, Y.reading), Y.length ? ye(this) : Y.reading || te.nextTick(L, this)), $;
  }, U.prototype.addListener = U.prototype.on, U.prototype.removeListener = function(f, p) {
    var $ = t.prototype.removeListener.call(this, f, p);
    return f === "readable" && te.nextTick(O, this), $;
  }, U.prototype.removeAllListeners = function(f) {
    var p = t.prototype.removeAllListeners.apply(this, arguments);
    return (f === "readable" || f === void 0) && te.nextTick(O, this), p;
  };
  function O(f) {
    var p = f._readableState;
    p.readableListening = f.listenerCount("readable") > 0, p.resumeScheduled && !p.paused ? p.flowing = !0 : f.listenerCount("data") > 0 && f.resume();
  }
  function L(f) {
    d("readable nexttick read 0"), f.read(0);
  }
  U.prototype.resume = function() {
    var f = this._readableState;
    return f.flowing || (d("resume"), f.flowing = !f.readableListening, W(this, f)), f.paused = !1, this;
  };
  function W(f, p) {
    p.resumeScheduled || (p.resumeScheduled = !0, te.nextTick(Q, f, p));
  }
  function Q(f, p) {
    d("resume", p.reading), p.reading || f.read(0), p.resumeScheduled = !1, f.emit("resume"), S(f), p.flowing && !p.reading && f.read(0);
  }
  U.prototype.pause = function() {
    return d("call pause flowing=%j", this._readableState.flowing), this._readableState.flowing !== !1 && (d("pause"), this._readableState.flowing = !1, this.emit("pause")), this._readableState.paused = !0, this;
  };
  function S(f) {
    var p = f._readableState;
    for (d("flow", p.flowing); p.flowing && f.read() !== null; ) ;
  }
  U.prototype.wrap = function(f) {
    var p = this, $ = this._readableState, Y = !1;
    f.on("end", function() {
      if (d("wrapped end"), $.decoder && !$.ended) {
        var ce = $.decoder.end();
        ce && ce.length && p.push(ce);
      }
      p.push(null);
    }), f.on("data", function(ce) {
      if (d("wrapped data"), $.decoder && (ce = $.decoder.write(ce)), !($.objectMode && ce == null) && !(!$.objectMode && (!ce || !ce.length))) {
        var ke = p.push(ce);
        ke || (Y = !0, f.pause());
      }
    });
    for (var ae in f)
      this[ae] === void 0 && typeof f[ae] == "function" && (this[ae] = /* @__PURE__ */ function(ke) {
        return function() {
          return f[ke].apply(f, arguments);
        };
      }(ae));
    for (var ee = 0; ee < j.length; ee++)
      f.on(j[ee], this.emit.bind(this, j[ee]));
    return this._read = function(ce) {
      d("wrapped _read", ce), Y && (Y = !1, f.resume());
    }, this;
  }, typeof Symbol == "function" && (U.prototype[Symbol.asyncIterator] = function() {
    return A === void 0 && (A = Vf()), A(this);
  }), Object.defineProperty(U.prototype, "readableHighWaterMark", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._readableState.highWaterMark;
    }
  }), Object.defineProperty(U.prototype, "readableBuffer", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._readableState && this._readableState.buffer;
    }
  }), Object.defineProperty(U.prototype, "readableFlowing", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._readableState.flowing;
    },
    set: function(p) {
      this._readableState && (this._readableState.flowing = p);
    }
  }), U._fromList = T, Object.defineProperty(U.prototype, "readableLength", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._readableState.length;
    }
  });
  function T(f, p) {
    if (p.length === 0) return null;
    var $;
    return p.objectMode ? $ = p.buffer.shift() : !f || f >= p.length ? (p.decoder ? $ = p.buffer.join("") : p.buffer.length === 1 ? $ = p.buffer.first() : $ = p.buffer.concat(p.length), p.buffer.clear()) : $ = p.buffer.consume(f, p.decoder), $;
  }
  function F(f) {
    var p = f._readableState;
    d("endReadable", p.endEmitted), p.endEmitted || (p.ended = !0, te.nextTick(G, p, f));
  }
  function G(f, p) {
    if (d("endReadableNT", f.endEmitted, f.length), !f.endEmitted && f.length === 0 && (f.endEmitted = !0, p.readable = !1, p.emit("end"), f.autoDestroy)) {
      var $ = p._writableState;
      (!$ || $.autoDestroy && $.finished) && p.destroy();
    }
  }
  typeof Symbol == "function" && (U.from = function(f, p) {
    return x === void 0 && (x = Yf()), x(U, f, p);
  });
  function K(f, p) {
    for (var $ = 0, Y = f.length; $ < Y; $++)
      if (f[$] === p) return $;
    return -1;
  }
  return Qr;
}
var ys = ze, Rr = it.codes, Kf = Rr.ERR_METHOD_NOT_IMPLEMENTED, Jf = Rr.ERR_MULTIPLE_CALLBACK, Xf = Rr.ERR_TRANSFORM_ALREADY_TRANSFORMING, Zf = Rr.ERR_TRANSFORM_WITH_LENGTH_0, Or = Et();
Tt(ze, Or);
function Qf(r, e) {
  var t = this._transformState;
  t.transforming = !1;
  var n = t.writecb;
  if (n === null)
    return this.emit("error", new Jf());
  t.writechunk = null, t.writecb = null, e != null && this.push(e), n(r);
  var i = this._readableState;
  i.reading = !1, (i.needReadable || i.length < i.highWaterMark) && this._read(i.highWaterMark);
}
function ze(r) {
  if (!(this instanceof ze)) return new ze(r);
  Or.call(this, r), this._transformState = {
    afterTransform: Qf.bind(this),
    needTransform: !1,
    transforming: !1,
    writecb: null,
    writechunk: null,
    writeencoding: null
  }, this._readableState.needReadable = !0, this._readableState.sync = !1, r && (typeof r.transform == "function" && (this._transform = r.transform), typeof r.flush == "function" && (this._flush = r.flush)), this.on("prefinish", eu);
}
function eu() {
  var r = this;
  typeof this._flush == "function" && !this._readableState.destroyed ? this._flush(function(e, t) {
    Gi(r, e, t);
  }) : Gi(this, null, null);
}
ze.prototype.push = function(r, e) {
  return this._transformState.needTransform = !1, Or.prototype.push.call(this, r, e);
};
ze.prototype._transform = function(r, e, t) {
  t(new Kf("_transform()"));
};
ze.prototype._write = function(r, e, t) {
  var n = this._transformState;
  if (n.writecb = t, n.writechunk = r, n.writeencoding = e, !n.transforming) {
    var i = this._readableState;
    (n.needTransform || i.needReadable || i.length < i.highWaterMark) && this._read(i.highWaterMark);
  }
};
ze.prototype._read = function(r) {
  var e = this._transformState;
  e.writechunk !== null && !e.transforming ? (e.transforming = !0, this._transform(e.writechunk, e.writeencoding, e.afterTransform)) : e.needTransform = !0;
};
ze.prototype._destroy = function(r, e) {
  Or.prototype._destroy.call(this, r, function(t) {
    e(t);
  });
};
function Gi(r, e, t) {
  if (e) return r.emit("error", e);
  if (t != null && r.push(t), r._writableState.length) throw new Zf();
  if (r._transformState.transforming) throw new Xf();
  return r.push(null);
}
var tu = Dt, gs = ys;
Tt(Dt, gs);
function Dt(r) {
  if (!(this instanceof Dt)) return new Dt(r);
  gs.call(this, r);
}
Dt.prototype._transform = function(r, e, t) {
  t(null, r);
};
var en;
function ru(r) {
  var e = !1;
  return function() {
    e || (e = !0, r.apply(void 0, arguments));
  };
}
var ms = it.codes, nu = ms.ERR_MISSING_ARGS, iu = ms.ERR_STREAM_DESTROYED;
function zi(r) {
  if (r) throw r;
}
function ou(r) {
  return r.setHeader && typeof r.abort == "function";
}
function su(r, e, t, n) {
  n = ru(n);
  var i = !1;
  r.on("close", function() {
    i = !0;
  }), en === void 0 && (en = Gn), en(r, {
    readable: e,
    writable: t
  }, function(c) {
    if (c) return n(c);
    i = !0, n();
  });
  var a = !1;
  return function(c) {
    if (!i && !a) {
      if (a = !0, ou(r)) return r.abort();
      if (typeof r.destroy == "function") return r.destroy();
      n(c || new iu("pipe"));
    }
  };
}
function Vi(r) {
  r();
}
function au(r, e) {
  return r.pipe(e);
}
function cu(r) {
  return !r.length || typeof r[r.length - 1] != "function" ? zi : r.pop();
}
function lu() {
  for (var r = arguments.length, e = new Array(r), t = 0; t < r; t++)
    e[t] = arguments[t];
  var n = cu(e);
  if (Array.isArray(e[0]) && (e = e[0]), e.length < 2)
    throw new nu("streams");
  var i, a = e.map(function(c, h) {
    var d = h < e.length - 1, y = h > 0;
    return su(c, d, y, function(g) {
      i || (i = g), g && a.forEach(Vi), !d && (a.forEach(Vi), n(i));
    });
  });
  return e.reduce(au);
}
var fu = lu;
(function(r, e) {
  e = r.exports = ps(), e.Stream = e, e.Readable = e, e.Writable = hs(), e.Duplex = Et(), e.Transform = ys, e.PassThrough = tu, e.finished = Gn, e.pipeline = fu;
})(bn, bn.exports);
var _s = bn.exports;
function Yi(r, e) {
  for (const t in e)
    Object.defineProperty(r, t, {
      value: e[t],
      enumerable: !0,
      configurable: !0
    });
  return r;
}
function uu(r, e, t) {
  if (!r || typeof r == "string")
    throw new TypeError("Please pass an Error to err-code");
  t || (t = {}), typeof e == "object" && (t = e, e = ""), e && (t.code = e);
  try {
    return Yi(r, t);
  } catch {
    t.message = r.message, t.stack = r.stack;
    const i = function() {
    };
    return i.prototype = Object.create(Object.getPrototypeOf(r)), Yi(new i(), t);
  }
}
var hu = uu;
/*! simple-peer. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
const du = wr("simple-peer"), ws = Za, Ki = Dn, pu = _s, tn = vr, oe = hu, { Buffer: yu } = nt, rn = 64 * 1024, gu = 5 * 1e3, mu = 5 * 1e3;
function Ji(r) {
  return r.replace(/a=ice-options:trickle\s\n/g, "");
}
function _u(r) {
  console.warn(r);
}
let Cr = class xn extends pu.Duplex {
  constructor(e) {
    if (e = Object.assign({
      allowHalfOpen: !1
    }, e), super(e), this._id = Ki(4).toString("hex").slice(0, 7), this._debug("new peer %o", e), this.channelName = e.initiator ? e.channelName || Ki(20).toString("hex") : null, this.initiator = e.initiator || !1, this.channelConfig = e.channelConfig || xn.channelConfig, this.channelNegotiated = this.channelConfig.negotiated, this.config = Object.assign({}, xn.config, e.config), this.offerOptions = e.offerOptions || {}, this.answerOptions = e.answerOptions || {}, this.sdpTransform = e.sdpTransform || ((t) => t), this.streams = e.streams || (e.stream ? [e.stream] : []), this.trickle = e.trickle !== void 0 ? e.trickle : !0, this.allowHalfTrickle = e.allowHalfTrickle !== void 0 ? e.allowHalfTrickle : !1, this.iceCompleteTimeout = e.iceCompleteTimeout || gu, this.destroyed = !1, this.destroying = !1, this._connected = !1, this.remoteAddress = void 0, this.remoteFamily = void 0, this.remotePort = void 0, this.localAddress = void 0, this.localFamily = void 0, this.localPort = void 0, this._wrtc = e.wrtc && typeof e.wrtc == "object" ? e.wrtc : ws(), !this._wrtc)
      throw oe(typeof window > "u" ? new Error("No WebRTC support: Specify `opts.wrtc` option in this environment") : new Error("No WebRTC support: Not a supported browser"), "ERR_WEBRTC_SUPPORT");
    this._pcReady = !1, this._channelReady = !1, this._iceComplete = !1, this._iceCompleteTimer = null, this._channel = null, this._pendingCandidates = [], this._isNegotiating = !1, this._firstNegotiation = !0, this._batchedNegotiation = !1, this._queuedNegotiation = !1, this._sendersAwaitingStable = [], this._senderMap = /* @__PURE__ */ new Map(), this._closingInterval = null, this._remoteTracks = [], this._remoteStreams = [], this._chunk = null, this._cb = null, this._interval = null;
    try {
      this._pc = new this._wrtc.RTCPeerConnection(this.config);
    } catch (t) {
      this.destroy(oe(t, "ERR_PC_CONSTRUCTOR"));
      return;
    }
    this._isReactNativeWebrtc = typeof this._pc._peerConnectionId == "number", this._pc.oniceconnectionstatechange = () => {
      this._onIceStateChange();
    }, this._pc.onicegatheringstatechange = () => {
      this._onIceStateChange();
    }, this._pc.onconnectionstatechange = () => {
      this._onConnectionStateChange();
    }, this._pc.onsignalingstatechange = () => {
      this._onSignalingStateChange();
    }, this._pc.onicecandidate = (t) => {
      this._onIceCandidate(t);
    }, typeof this._pc.peerIdentity == "object" && this._pc.peerIdentity.catch((t) => {
      this.destroy(oe(t, "ERR_PC_PEER_IDENTITY"));
    }), this.initiator || this.channelNegotiated ? this._setupData({
      channel: this._pc.createDataChannel(this.channelName, this.channelConfig)
    }) : this._pc.ondatachannel = (t) => {
      this._setupData(t);
    }, this.streams && this.streams.forEach((t) => {
      this.addStream(t);
    }), this._pc.ontrack = (t) => {
      this._onTrack(t);
    }, this._debug("initial negotiation"), this._needsNegotiation(), this._onFinishBound = () => {
      this._onFinish();
    }, this.once("finish", this._onFinishBound);
  }
  get bufferSize() {
    return this._channel && this._channel.bufferedAmount || 0;
  }
  // HACK: it's possible channel.readyState is "closing" before peer.destroy() fires
  // https://bugs.chromium.org/p/chromium/issues/detail?id=882743
  get connected() {
    return this._connected && this._channel.readyState === "open";
  }
  address() {
    return { port: this.localPort, family: this.localFamily, address: this.localAddress };
  }
  signal(e) {
    if (!this.destroying) {
      if (this.destroyed) throw oe(new Error("cannot signal after peer is destroyed"), "ERR_DESTROYED");
      if (typeof e == "string")
        try {
          e = JSON.parse(e);
        } catch {
          e = {};
        }
      this._debug("signal()"), e.renegotiate && this.initiator && (this._debug("got request to renegotiate"), this._needsNegotiation()), e.transceiverRequest && this.initiator && (this._debug("got request for transceiver"), this.addTransceiver(e.transceiverRequest.kind, e.transceiverRequest.init)), e.candidate && (this._pc.remoteDescription && this._pc.remoteDescription.type ? this._addIceCandidate(e.candidate) : this._pendingCandidates.push(e.candidate)), e.sdp && this._pc.setRemoteDescription(new this._wrtc.RTCSessionDescription(e)).then(() => {
        this.destroyed || (this._pendingCandidates.forEach((t) => {
          this._addIceCandidate(t);
        }), this._pendingCandidates = [], this._pc.remoteDescription.type === "offer" && this._createAnswer());
      }).catch((t) => {
        this.destroy(oe(t, "ERR_SET_REMOTE_DESCRIPTION"));
      }), !e.sdp && !e.candidate && !e.renegotiate && !e.transceiverRequest && this.destroy(oe(new Error("signal() called with invalid signal data"), "ERR_SIGNALING"));
    }
  }
  _addIceCandidate(e) {
    const t = new this._wrtc.RTCIceCandidate(e);
    this._pc.addIceCandidate(t).catch((n) => {
      !t.address || t.address.endsWith(".local") ? _u("Ignoring unsupported ICE candidate.") : this.destroy(oe(n, "ERR_ADD_ICE_CANDIDATE"));
    });
  }
  /**
   * Send text/binary data to the remote peer.
   * @param {ArrayBufferView|ArrayBuffer|Buffer|string|Blob} chunk
   */
  send(e) {
    if (!this.destroying) {
      if (this.destroyed) throw oe(new Error("cannot send after peer is destroyed"), "ERR_DESTROYED");
      this._channel.send(e);
    }
  }
  /**
   * Add a Transceiver to the connection.
   * @param {String} kind
   * @param {Object} init
   */
  addTransceiver(e, t) {
    if (!this.destroying) {
      if (this.destroyed) throw oe(new Error("cannot addTransceiver after peer is destroyed"), "ERR_DESTROYED");
      if (this._debug("addTransceiver()"), this.initiator)
        try {
          this._pc.addTransceiver(e, t), this._needsNegotiation();
        } catch (n) {
          this.destroy(oe(n, "ERR_ADD_TRANSCEIVER"));
        }
      else
        this.emit("signal", {
          // request initiator to renegotiate
          type: "transceiverRequest",
          transceiverRequest: { kind: e, init: t }
        });
    }
  }
  /**
   * Add a MediaStream to the connection.
   * @param {MediaStream} stream
   */
  addStream(e) {
    if (!this.destroying) {
      if (this.destroyed) throw oe(new Error("cannot addStream after peer is destroyed"), "ERR_DESTROYED");
      this._debug("addStream()"), e.getTracks().forEach((t) => {
        this.addTrack(t, e);
      });
    }
  }
  /**
   * Add a MediaStreamTrack to the connection.
   * @param {MediaStreamTrack} track
   * @param {MediaStream} stream
   */
  addTrack(e, t) {
    if (this.destroying) return;
    if (this.destroyed) throw oe(new Error("cannot addTrack after peer is destroyed"), "ERR_DESTROYED");
    this._debug("addTrack()");
    const n = this._senderMap.get(e) || /* @__PURE__ */ new Map();
    let i = n.get(t);
    if (!i)
      i = this._pc.addTrack(e, t), n.set(t, i), this._senderMap.set(e, n), this._needsNegotiation();
    else throw i.removed ? oe(new Error("Track has been removed. You should enable/disable tracks that you want to re-add."), "ERR_SENDER_REMOVED") : oe(new Error("Track has already been added to that stream."), "ERR_SENDER_ALREADY_ADDED");
  }
  /**
   * Replace a MediaStreamTrack by another in the connection.
   * @param {MediaStreamTrack} oldTrack
   * @param {MediaStreamTrack} newTrack
   * @param {MediaStream} stream
   */
  replaceTrack(e, t, n) {
    if (this.destroying) return;
    if (this.destroyed) throw oe(new Error("cannot replaceTrack after peer is destroyed"), "ERR_DESTROYED");
    this._debug("replaceTrack()");
    const i = this._senderMap.get(e), a = i ? i.get(n) : null;
    if (!a)
      throw oe(new Error("Cannot replace track that was never added."), "ERR_TRACK_NOT_ADDED");
    t && this._senderMap.set(t, i), a.replaceTrack != null ? a.replaceTrack(t) : this.destroy(oe(new Error("replaceTrack is not supported in this browser"), "ERR_UNSUPPORTED_REPLACETRACK"));
  }
  /**
   * Remove a MediaStreamTrack from the connection.
   * @param {MediaStreamTrack} track
   * @param {MediaStream} stream
   */
  removeTrack(e, t) {
    if (this.destroying) return;
    if (this.destroyed) throw oe(new Error("cannot removeTrack after peer is destroyed"), "ERR_DESTROYED");
    this._debug("removeSender()");
    const n = this._senderMap.get(e), i = n ? n.get(t) : null;
    if (!i)
      throw oe(new Error("Cannot remove track that was never added."), "ERR_TRACK_NOT_ADDED");
    try {
      i.removed = !0, this._pc.removeTrack(i);
    } catch (a) {
      a.name === "NS_ERROR_UNEXPECTED" ? this._sendersAwaitingStable.push(i) : this.destroy(oe(a, "ERR_REMOVE_TRACK"));
    }
    this._needsNegotiation();
  }
  /**
   * Remove a MediaStream from the connection.
   * @param {MediaStream} stream
   */
  removeStream(e) {
    if (!this.destroying) {
      if (this.destroyed) throw oe(new Error("cannot removeStream after peer is destroyed"), "ERR_DESTROYED");
      this._debug("removeSenders()"), e.getTracks().forEach((t) => {
        this.removeTrack(t, e);
      });
    }
  }
  _needsNegotiation() {
    this._debug("_needsNegotiation"), !this._batchedNegotiation && (this._batchedNegotiation = !0, tn(() => {
      this._batchedNegotiation = !1, this.initiator || !this._firstNegotiation ? (this._debug("starting batched negotiation"), this.negotiate()) : this._debug("non-initiator initial negotiation request discarded"), this._firstNegotiation = !1;
    }));
  }
  negotiate() {
    if (!this.destroying) {
      if (this.destroyed) throw oe(new Error("cannot negotiate after peer is destroyed"), "ERR_DESTROYED");
      this.initiator ? this._isNegotiating ? (this._queuedNegotiation = !0, this._debug("already negotiating, queueing")) : (this._debug("start negotiation"), setTimeout(() => {
        this._createOffer();
      }, 0)) : this._isNegotiating ? (this._queuedNegotiation = !0, this._debug("already negotiating, queueing")) : (this._debug("requesting negotiation from initiator"), this.emit("signal", {
        // request initiator to renegotiate
        type: "renegotiate",
        renegotiate: !0
      })), this._isNegotiating = !0;
    }
  }
  // TODO: Delete this method once readable-stream is updated to contain a default
  // implementation of destroy() that automatically calls _destroy()
  // See: https://github.com/nodejs/readable-stream/issues/283
  destroy(e) {
    this._destroy(e, () => {
    });
  }
  _destroy(e, t) {
    this.destroyed || this.destroying || (this.destroying = !0, this._debug("destroying (error: %s)", e && (e.message || e)), tn(() => {
      if (this.destroyed = !0, this.destroying = !1, this._debug("destroy (error: %s)", e && (e.message || e)), this.readable = this.writable = !1, this._readableState.ended || this.push(null), this._writableState.finished || this.end(), this._connected = !1, this._pcReady = !1, this._channelReady = !1, this._remoteTracks = null, this._remoteStreams = null, this._senderMap = null, clearInterval(this._closingInterval), this._closingInterval = null, clearInterval(this._interval), this._interval = null, this._chunk = null, this._cb = null, this._onFinishBound && this.removeListener("finish", this._onFinishBound), this._onFinishBound = null, this._channel) {
        try {
          this._channel.close();
        } catch {
        }
        this._channel.onmessage = null, this._channel.onopen = null, this._channel.onclose = null, this._channel.onerror = null;
      }
      if (this._pc) {
        try {
          this._pc.close();
        } catch {
        }
        this._pc.oniceconnectionstatechange = null, this._pc.onicegatheringstatechange = null, this._pc.onsignalingstatechange = null, this._pc.onicecandidate = null, this._pc.ontrack = null, this._pc.ondatachannel = null;
      }
      this._pc = null, this._channel = null, e && this.emit("error", e), this.emit("close"), t();
    }));
  }
  _setupData(e) {
    if (!e.channel)
      return this.destroy(oe(new Error("Data channel event is missing `channel` property"), "ERR_DATA_CHANNEL"));
    this._channel = e.channel, this._channel.binaryType = "arraybuffer", typeof this._channel.bufferedAmountLowThreshold == "number" && (this._channel.bufferedAmountLowThreshold = rn), this.channelName = this._channel.label, this._channel.onmessage = (n) => {
      this._onChannelMessage(n);
    }, this._channel.onbufferedamountlow = () => {
      this._onChannelBufferedAmountLow();
    }, this._channel.onopen = () => {
      this._onChannelOpen();
    }, this._channel.onclose = () => {
      this._onChannelClose();
    }, this._channel.onerror = (n) => {
      const i = n.error instanceof Error ? n.error : new Error(`Datachannel error: ${n.message} ${n.filename}:${n.lineno}:${n.colno}`);
      this.destroy(oe(i, "ERR_DATA_CHANNEL"));
    };
    let t = !1;
    this._closingInterval = setInterval(() => {
      this._channel && this._channel.readyState === "closing" ? (t && this._onChannelClose(), t = !0) : t = !1;
    }, mu);
  }
  _read() {
  }
  _write(e, t, n) {
    if (this.destroyed) return n(oe(new Error("cannot write after peer is destroyed"), "ERR_DATA_CHANNEL"));
    if (this._connected) {
      try {
        this.send(e);
      } catch (i) {
        return this.destroy(oe(i, "ERR_DATA_CHANNEL"));
      }
      this._channel.bufferedAmount > rn ? (this._debug("start backpressure: bufferedAmount %d", this._channel.bufferedAmount), this._cb = n) : n(null);
    } else
      this._debug("write before connect"), this._chunk = e, this._cb = n;
  }
  // When stream finishes writing, close socket. Half open connections are not
  // supported.
  _onFinish() {
    if (this.destroyed) return;
    const e = () => {
      setTimeout(() => this.destroy(), 1e3);
    };
    this._connected ? e() : this.once("connect", e);
  }
  _startIceCompleteTimeout() {
    this.destroyed || this._iceCompleteTimer || (this._debug("started iceComplete timeout"), this._iceCompleteTimer = setTimeout(() => {
      this._iceComplete || (this._iceComplete = !0, this._debug("iceComplete timeout completed"), this.emit("iceTimeout"), this.emit("_iceComplete"));
    }, this.iceCompleteTimeout));
  }
  _createOffer() {
    this.destroyed || this._pc.createOffer(this.offerOptions).then((e) => {
      if (this.destroyed) return;
      !this.trickle && !this.allowHalfTrickle && (e.sdp = Ji(e.sdp)), e.sdp = this.sdpTransform(e.sdp);
      const t = () => {
        if (this.destroyed) return;
        const a = this._pc.localDescription || e;
        this._debug("signal"), this.emit("signal", {
          type: a.type,
          sdp: a.sdp
        });
      }, n = () => {
        this._debug("createOffer success"), !this.destroyed && (this.trickle || this._iceComplete ? t() : this.once("_iceComplete", t));
      }, i = (a) => {
        this.destroy(oe(a, "ERR_SET_LOCAL_DESCRIPTION"));
      };
      this._pc.setLocalDescription(e).then(n).catch(i);
    }).catch((e) => {
      this.destroy(oe(e, "ERR_CREATE_OFFER"));
    });
  }
  _requestMissingTransceivers() {
    this._pc.getTransceivers && this._pc.getTransceivers().forEach((e) => {
      !e.mid && e.sender.track && !e.requested && (e.requested = !0, this.addTransceiver(e.sender.track.kind));
    });
  }
  _createAnswer() {
    this.destroyed || this._pc.createAnswer(this.answerOptions).then((e) => {
      if (this.destroyed) return;
      !this.trickle && !this.allowHalfTrickle && (e.sdp = Ji(e.sdp)), e.sdp = this.sdpTransform(e.sdp);
      const t = () => {
        if (this.destroyed) return;
        const a = this._pc.localDescription || e;
        this._debug("signal"), this.emit("signal", {
          type: a.type,
          sdp: a.sdp
        }), this.initiator || this._requestMissingTransceivers();
      }, n = () => {
        this.destroyed || (this.trickle || this._iceComplete ? t() : this.once("_iceComplete", t));
      }, i = (a) => {
        this.destroy(oe(a, "ERR_SET_LOCAL_DESCRIPTION"));
      };
      this._pc.setLocalDescription(e).then(n).catch(i);
    }).catch((e) => {
      this.destroy(oe(e, "ERR_CREATE_ANSWER"));
    });
  }
  _onConnectionStateChange() {
    this.destroyed || this._pc.connectionState === "failed" && this.destroy(oe(new Error("Connection failed."), "ERR_CONNECTION_FAILURE"));
  }
  _onIceStateChange() {
    if (this.destroyed) return;
    const e = this._pc.iceConnectionState, t = this._pc.iceGatheringState;
    this._debug(
      "iceStateChange (connection: %s) (gathering: %s)",
      e,
      t
    ), this.emit("iceStateChange", e, t), (e === "connected" || e === "completed") && (this._pcReady = !0, this._maybeReady()), e === "failed" && this.destroy(oe(new Error("Ice connection failed."), "ERR_ICE_CONNECTION_FAILURE")), e === "closed" && this.destroy(oe(new Error("Ice connection closed."), "ERR_ICE_CONNECTION_CLOSED"));
  }
  getStats(e) {
    const t = (n) => (Object.prototype.toString.call(n.values) === "[object Array]" && n.values.forEach((i) => {
      Object.assign(n, i);
    }), n);
    this._pc.getStats.length === 0 || this._isReactNativeWebrtc ? this._pc.getStats().then((n) => {
      const i = [];
      n.forEach((a) => {
        i.push(t(a));
      }), e(null, i);
    }, (n) => e(n)) : this._pc.getStats.length > 0 ? this._pc.getStats((n) => {
      if (this.destroyed) return;
      const i = [];
      n.result().forEach((a) => {
        const c = {};
        a.names().forEach((h) => {
          c[h] = a.stat(h);
        }), c.id = a.id, c.type = a.type, c.timestamp = a.timestamp, i.push(t(c));
      }), e(null, i);
    }, (n) => e(n)) : e(null, []);
  }
  _maybeReady() {
    if (this._debug("maybeReady pc %s channel %s", this._pcReady, this._channelReady), this._connected || this._connecting || !this._pcReady || !this._channelReady) return;
    this._connecting = !0;
    const e = () => {
      this.destroyed || this.getStats((t, n) => {
        if (this.destroyed) return;
        t && (n = []);
        const i = {}, a = {}, c = {};
        let h = !1;
        n.forEach((y) => {
          (y.type === "remotecandidate" || y.type === "remote-candidate") && (i[y.id] = y), (y.type === "localcandidate" || y.type === "local-candidate") && (a[y.id] = y), (y.type === "candidatepair" || y.type === "candidate-pair") && (c[y.id] = y);
        });
        const d = (y) => {
          h = !0;
          let g = a[y.localCandidateId];
          g && (g.ip || g.address) ? (this.localAddress = g.ip || g.address, this.localPort = Number(g.port)) : g && g.ipAddress ? (this.localAddress = g.ipAddress, this.localPort = Number(g.portNumber)) : typeof y.googLocalAddress == "string" && (g = y.googLocalAddress.split(":"), this.localAddress = g[0], this.localPort = Number(g[1])), this.localAddress && (this.localFamily = this.localAddress.includes(":") ? "IPv6" : "IPv4");
          let E = i[y.remoteCandidateId];
          E && (E.ip || E.address) ? (this.remoteAddress = E.ip || E.address, this.remotePort = Number(E.port)) : E && E.ipAddress ? (this.remoteAddress = E.ipAddress, this.remotePort = Number(E.portNumber)) : typeof y.googRemoteAddress == "string" && (E = y.googRemoteAddress.split(":"), this.remoteAddress = E[0], this.remotePort = Number(E[1])), this.remoteAddress && (this.remoteFamily = this.remoteAddress.includes(":") ? "IPv6" : "IPv4"), this._debug(
            "connect local: %s:%s remote: %s:%s",
            this.localAddress,
            this.localPort,
            this.remoteAddress,
            this.remotePort
          );
        };
        if (n.forEach((y) => {
          y.type === "transport" && y.selectedCandidatePairId && d(c[y.selectedCandidatePairId]), (y.type === "googCandidatePair" && y.googActiveConnection === "true" || (y.type === "candidatepair" || y.type === "candidate-pair") && y.selected) && d(y);
        }), !h && (!Object.keys(c).length || Object.keys(a).length)) {
          setTimeout(e, 100);
          return;
        } else
          this._connecting = !1, this._connected = !0;
        if (this._chunk) {
          try {
            this.send(this._chunk);
          } catch (g) {
            return this.destroy(oe(g, "ERR_DATA_CHANNEL"));
          }
          this._chunk = null, this._debug('sent chunk from "write before connect"');
          const y = this._cb;
          this._cb = null, y(null);
        }
        typeof this._channel.bufferedAmountLowThreshold != "number" && (this._interval = setInterval(() => this._onInterval(), 150), this._interval.unref && this._interval.unref()), this._debug("connect"), this.emit("connect");
      });
    };
    e();
  }
  _onInterval() {
    !this._cb || !this._channel || this._channel.bufferedAmount > rn || this._onChannelBufferedAmountLow();
  }
  _onSignalingStateChange() {
    this.destroyed || (this._pc.signalingState === "stable" && (this._isNegotiating = !1, this._debug("flushing sender queue", this._sendersAwaitingStable), this._sendersAwaitingStable.forEach((e) => {
      this._pc.removeTrack(e), this._queuedNegotiation = !0;
    }), this._sendersAwaitingStable = [], this._queuedNegotiation ? (this._debug("flushing negotiation queue"), this._queuedNegotiation = !1, this._needsNegotiation()) : (this._debug("negotiated"), this.emit("negotiated"))), this._debug("signalingStateChange %s", this._pc.signalingState), this.emit("signalingStateChange", this._pc.signalingState));
  }
  _onIceCandidate(e) {
    this.destroyed || (e.candidate && this.trickle ? this.emit("signal", {
      type: "candidate",
      candidate: {
        candidate: e.candidate.candidate,
        sdpMLineIndex: e.candidate.sdpMLineIndex,
        sdpMid: e.candidate.sdpMid
      }
    }) : !e.candidate && !this._iceComplete && (this._iceComplete = !0, this.emit("_iceComplete")), e.candidate && this._startIceCompleteTimeout());
  }
  _onChannelMessage(e) {
    if (this.destroyed) return;
    let t = e.data;
    t instanceof ArrayBuffer && (t = yu.from(t)), this.push(t);
  }
  _onChannelBufferedAmountLow() {
    if (this.destroyed || !this._cb) return;
    this._debug("ending backpressure: bufferedAmount %d", this._channel.bufferedAmount);
    const e = this._cb;
    this._cb = null, e(null);
  }
  _onChannelOpen() {
    this._connected || this.destroyed || (this._debug("on channel open"), this._channelReady = !0, this._maybeReady());
  }
  _onChannelClose() {
    this.destroyed || (this._debug("on channel close"), this.destroy());
  }
  _onTrack(e) {
    this.destroyed || e.streams.forEach((t) => {
      this._debug("on track"), this.emit("track", e.track, t), this._remoteTracks.push({
        track: e.track,
        stream: t
      }), !this._remoteStreams.some((n) => n.id === t.id) && (this._remoteStreams.push(t), tn(() => {
        this._debug("on stream"), this.emit("stream", t);
      }));
    });
  }
  _debug() {
    const e = [].slice.call(arguments);
    e[0] = "[" + this._id + "] " + e[0], du.apply(null, e);
  }
};
Cr.WEBRTC_SUPPORT = !!ws();
Cr.config = {
  iceServers: [
    {
      urls: [
        "stun:stun.l.google.com:19302",
        "stun:global.stun.twilio.com:3478"
      ]
    }
  ],
  sdpSemantics: "unified-plan"
};
Cr.channelConfig = {};
var bs = Cr, zn = {};
const wu = {}, bu = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  default: wu
}, Symbol.toStringTag, { value: "Module" })), At = /* @__PURE__ */ Fa(bu);
(function(r) {
  r.DEFAULT_ANNOUNCE_PEERS = 50, r.MAX_ANNOUNCE_PEERS = 82, r.binaryToHex = (t) => (typeof t != "string" && (t = String(t)), Ae.from(t, "binary").toString("hex")), r.hexToBinary = (t) => (typeof t != "string" && (t = String(t)), Ae.from(t, "hex").toString("binary")), r.parseUrl = (t) => {
    const n = new URL(t.replace(/^udp:/, "http:"));
    return t.match(/^udp:/) && Object.defineProperties(n, {
      href: { value: n.href.replace(/^http/, "udp") },
      protocol: { value: n.protocol.replace(/^http/, "udp") },
      origin: { value: n.origin.replace(/^http/, "udp") }
    }), n;
  }, Object.assign(r, At);
})(zn);
var Es = { exports: {} };
(function(r) {
  var e = function() {
    function t(R, B) {
      return B != null && R instanceof B;
    }
    var n;
    try {
      n = Map;
    } catch {
      n = function() {
      };
    }
    var i;
    try {
      i = Set;
    } catch {
      i = function() {
      };
    }
    var a;
    try {
      a = Promise;
    } catch {
      a = function() {
      };
    }
    function c(R, B, P, H, M) {
      typeof B == "object" && (P = B.depth, H = B.prototype, M = B.includeNonEnumerable, B = B.circular);
      var m = [], _ = [], A = typeof Ae < "u";
      typeof B > "u" && (B = !0), typeof P > "u" && (P = 1 / 0);
      function x(v, j) {
        if (v === null)
          return null;
        if (j === 0)
          return v;
        var C, k;
        if (typeof v != "object")
          return v;
        if (t(v, n))
          C = new n();
        else if (t(v, i))
          C = new i();
        else if (t(v, a))
          C = new a(function(ye, he) {
            v.then(function(de) {
              ye(x(de, j - 1));
            }, function(de) {
              he(x(de, j - 1));
            });
          });
        else if (c.__isArray(v))
          C = [];
        else if (c.__isRegExp(v))
          C = new RegExp(v.source, E(v)), v.lastIndex && (C.lastIndex = v.lastIndex);
        else if (c.__isDate(v))
          C = new Date(v.getTime());
        else {
          if (A && Ae.isBuffer(v))
            return Ae.allocUnsafe ? C = Ae.allocUnsafe(v.length) : C = new Ae(v.length), v.copy(C), C;
          t(v, Error) ? C = Object.create(v) : typeof H > "u" ? (k = Object.getPrototypeOf(v), C = Object.create(k)) : (C = Object.create(H), k = H);
        }
        if (B) {
          var U = m.indexOf(v);
          if (U != -1)
            return _[U];
          m.push(v), _.push(C);
        }
        t(v, n) && v.forEach(function(ye, he) {
          var de = x(he, j - 1), _e = x(ye, j - 1);
          C.set(de, _e);
        }), t(v, i) && v.forEach(function(ye) {
          var he = x(ye, j - 1);
          C.add(he);
        });
        for (var z in v) {
          var J;
          k && (J = Object.getOwnPropertyDescriptor(k, z)), !(J && J.set == null) && (C[z] = x(v[z], j - 1));
        }
        if (Object.getOwnPropertySymbols)
          for (var w = Object.getOwnPropertySymbols(v), z = 0; z < w.length; z++) {
            var X = w[z], Z = Object.getOwnPropertyDescriptor(v, X);
            Z && !Z.enumerable && !M || (C[X] = x(v[X], j - 1), Z.enumerable || Object.defineProperty(C, X, {
              enumerable: !1
            }));
          }
        if (M)
          for (var re = Object.getOwnPropertyNames(v), z = 0; z < re.length; z++) {
            var ue = re[z], Z = Object.getOwnPropertyDescriptor(v, ue);
            Z && Z.enumerable || (C[ue] = x(v[ue], j - 1), Object.defineProperty(C, ue, {
              enumerable: !1
            }));
          }
        return C;
      }
      return x(R, P);
    }
    c.clonePrototype = function(B) {
      if (B === null)
        return null;
      var P = function() {
      };
      return P.prototype = B, new P();
    };
    function h(R) {
      return Object.prototype.toString.call(R);
    }
    c.__objToStr = h;
    function d(R) {
      return typeof R == "object" && h(R) === "[object Date]";
    }
    c.__isDate = d;
    function y(R) {
      return typeof R == "object" && h(R) === "[object Array]";
    }
    c.__isArray = y;
    function g(R) {
      return typeof R == "object" && h(R) === "[object RegExp]";
    }
    c.__isRegExp = g;
    function E(R) {
      var B = "";
      return R.global && (B += "g"), R.ignoreCase && (B += "i"), R.multiline && (B += "m"), B;
    }
    return c.__getRegExpFlags = E, c;
  }();
  r.exports && (r.exports = e);
})(Es);
var Eu = Es.exports;
const vu = wr("simple-websocket"), Su = Dn, Tu = _s, Xi = vr, Pt = At, xt = typeof Pt != "function" ? WebSocket : Pt, Zi = 64 * 1024;
let vs = class extends Tu.Duplex {
  constructor(e = {}) {
    if (typeof e == "string" && (e = { url: e }), e = Object.assign({
      allowHalfOpen: !1
    }, e), super(e), e.url == null && e.socket == null)
      throw new Error("Missing required `url` or `socket` option");
    if (e.url != null && e.socket != null)
      throw new Error("Must specify either `url` or `socket` option, not both");
    if (this._id = Su(4).toString("hex").slice(0, 7), this._debug("new websocket: %o", e), this.connected = !1, this.destroyed = !1, this._chunk = null, this._cb = null, this._interval = null, e.socket)
      this.url = e.socket.url, this._ws = e.socket, this.connected = e.socket.readyState === xt.OPEN;
    else {
      this.url = e.url;
      try {
        typeof Pt == "function" ? this._ws = new xt(e.url, null, {
          ...e,
          encoding: void 0
          // encoding option breaks ws internals
        }) : this._ws = new xt(e.url);
      } catch (t) {
        Xi(() => this.destroy(t));
        return;
      }
    }
    this._ws.binaryType = "arraybuffer", e.socket && this.connected ? Xi(() => this._handleOpen()) : this._ws.onopen = () => this._handleOpen(), this._ws.onmessage = (t) => this._handleMessage(t), this._ws.onclose = () => this._handleClose(), this._ws.onerror = (t) => this._handleError(t), this._handleFinishBound = () => this._handleFinish(), this.once("finish", this._handleFinishBound);
  }
  /**
   * Send text/binary data to the WebSocket server.
   * @param {TypedArrayView|ArrayBuffer|Buffer|string|Blob|Object} chunk
   */
  send(e) {
    this._ws.send(e);
  }
  // TODO: Delete this method once readable-stream is updated to contain a default
  // implementation of destroy() that automatically calls _destroy()
  // See: https://github.com/nodejs/readable-stream/issues/283
  destroy(e) {
    this._destroy(e, () => {
    });
  }
  _destroy(e, t) {
    if (!this.destroyed) {
      if (this._debug("destroy (error: %s)", e && (e.message || e)), this.readable = this.writable = !1, this._readableState.ended || this.push(null), this._writableState.finished || this.end(), this.connected = !1, this.destroyed = !0, clearInterval(this._interval), this._interval = null, this._chunk = null, this._cb = null, this._handleFinishBound && this.removeListener("finish", this._handleFinishBound), this._handleFinishBound = null, this._ws) {
        const n = this._ws, i = () => {
          n.onclose = null;
        };
        if (n.readyState === xt.CLOSED)
          i();
        else
          try {
            n.onclose = i, n.close();
          } catch {
            i();
          }
        n.onopen = null, n.onmessage = null, n.onerror = () => {
        };
      }
      this._ws = null, e && this.emit("error", e), this.emit("close"), t();
    }
  }
  _read() {
  }
  _write(e, t, n) {
    if (this.destroyed) return n(new Error("cannot write after socket is destroyed"));
    if (this.connected) {
      try {
        this.send(e);
      } catch (i) {
        return this.destroy(i);
      }
      typeof Pt != "function" && this._ws.bufferedAmount > Zi ? (this._debug("start backpressure: bufferedAmount %d", this._ws.bufferedAmount), this._cb = n) : n(null);
    } else
      this._debug("write before connect"), this._chunk = e, this._cb = n;
  }
  _handleOpen() {
    if (!(this.connected || this.destroyed)) {
      if (this.connected = !0, this._chunk) {
        try {
          this.send(this._chunk);
        } catch (t) {
          return this.destroy(t);
        }
        this._chunk = null, this._debug('sent chunk from "write before connect"');
        const e = this._cb;
        this._cb = null, e(null);
      }
      typeof Pt != "function" && (this._interval = setInterval(() => this._onInterval(), 150), this._interval.unref && this._interval.unref()), this._debug("connect"), this.emit("connect");
    }
  }
  _handleMessage(e) {
    if (this.destroyed) return;
    let t = e.data;
    t instanceof ArrayBuffer && (t = Ae.from(t)), this.push(t);
  }
  _handleClose() {
    this.destroyed || (this._debug("on close"), this.destroy());
  }
  _handleError(e) {
    this.destroy(new Error(`Error connecting to ${this.url}`));
  }
  // When stream finishes writing, close socket. Half open connections are not
  // supported.
  _handleFinish() {
    if (this.destroyed) return;
    const e = () => {
      setTimeout(() => this.destroy(), 1e3);
    };
    this.connected ? e() : this.once("connect", e);
  }
  _onInterval() {
    if (!this._cb || !this._ws || this._ws.bufferedAmount > Zi)
      return;
    this._debug("ending backpressure: bufferedAmount %d", this._ws.bufferedAmount);
    const e = this._cb;
    this._cb = null, e(null);
  }
  _debug() {
    const e = [].slice.call(arguments);
    e[0] = "[" + this._id + "] " + e[0], vu.apply(null, e);
  }
};
vs.WEBSOCKET_SUPPORT = !!xt;
var Au = vs;
const Ru = Er;
let Ou = class extends Ru {
  constructor(e, t) {
    super(), this.client = e, this.announceUrl = t, this.interval = null, this.destroyed = !1;
  }
  setInterval(e) {
    e == null && (e = this.DEFAULT_ANNOUNCE_INTERVAL), clearInterval(this.interval), e && (this.interval = setInterval(() => {
      this.announce(this.client._defaultAnnounceOpts());
    }, e), this.interval.unref && this.interval.unref());
  }
};
var Cu = Ou;
const Iu = Eu, Ce = wr("bittorrent-tracker:websocket-tracker"), xu = bs, ku = Dn, Pu = Au, Fu = At, Ze = zn, Lu = Cu, je = {}, Bu = 10 * 1e3, Mu = 60 * 60 * 1e3, Du = 5 * 60 * 1e3, Nu = 50 * 1e3;
let Vn = class extends Lu {
  constructor(e, t) {
    super(e, t), Ce("new websocket tracker %s", t), this.peers = {}, this.socket = null, this.reconnecting = !1, this.retries = 0, this.reconnectTimer = null, this.expectingResponse = !1, this._openSocket();
  }
  announce(e) {
    if (this.destroyed || this.reconnecting) return;
    if (!this.socket.connected) {
      this.socket.once("connect", () => {
        this.announce(e);
      });
      return;
    }
    const t = Object.assign({}, e, {
      action: "announce",
      info_hash: this.client._infoHashBinary,
      peer_id: this.client._peerIdBinary
    });
    if (this._trackerId && (t.trackerid = this._trackerId), e.event === "stopped" || e.event === "completed")
      this._send(t);
    else {
      const n = Math.min(e.numwant, 5);
      this._generateOffers(n, (i) => {
        t.numwant = n, t.offers = i, this._send(t);
      });
    }
  }
  scrape(e) {
    if (this.destroyed || this.reconnecting) return;
    if (!this.socket.connected) {
      this.socket.once("connect", () => {
        this.scrape(e);
      });
      return;
    }
    const n = {
      action: "scrape",
      info_hash: Array.isArray(e.infoHash) && e.infoHash.length > 0 ? e.infoHash.map((i) => i.toString("binary")) : e.infoHash && e.infoHash.toString("binary") || this.client._infoHashBinary
    };
    this._send(n);
  }
  destroy(e = Qi) {
    if (this.destroyed) return e(null);
    this.destroyed = !0, clearInterval(this.interval), clearTimeout(this.reconnectTimer);
    for (const a in this.peers) {
      const c = this.peers[a];
      clearTimeout(c.trackerTimeout), c.destroy();
    }
    if (this.peers = null, this.socket && (this.socket.removeListener("connect", this._onSocketConnectBound), this.socket.removeListener("data", this._onSocketDataBound), this.socket.removeListener("close", this._onSocketCloseBound), this.socket.removeListener("error", this._onSocketErrorBound), this.socket = null), this._onSocketConnectBound = null, this._onSocketErrorBound = null, this._onSocketDataBound = null, this._onSocketCloseBound = null, je[this.announceUrl] && (je[this.announceUrl].consumers -= 1), je[this.announceUrl].consumers > 0) return e();
    let t = je[this.announceUrl];
    delete je[this.announceUrl], t.on("error", Qi), t.once("close", e);
    let n;
    if (!this.expectingResponse) return i();
    n = setTimeout(i, Ze.DESTROY_TIMEOUT), t.once("data", i);
    function i() {
      n && (clearTimeout(n), n = null), t.removeListener("data", i), t.destroy(), t = null;
    }
  }
  _openSocket() {
    if (this.destroyed = !1, this.peers || (this.peers = {}), this._onSocketConnectBound = () => {
      this._onSocketConnect();
    }, this._onSocketErrorBound = (e) => {
      this._onSocketError(e);
    }, this._onSocketDataBound = (e) => {
      this._onSocketData(e);
    }, this._onSocketCloseBound = () => {
      this._onSocketClose();
    }, this.socket = je[this.announceUrl], this.socket)
      je[this.announceUrl].consumers += 1, this.socket.connected && this._onSocketConnectBound();
    else {
      const e = new URL(this.announceUrl);
      let t;
      this.client._proxyOpts && (t = e.protocol === "wss:" ? this.client._proxyOpts.httpsAgent : this.client._proxyOpts.httpAgent, !t && this.client._proxyOpts.socksProxy && (t = new Fu.Agent(Iu(this.client._proxyOpts.socksProxy), e.protocol === "wss:"))), this.socket = je[this.announceUrl] = new Pu({ url: this.announceUrl, agent: t }), this.socket.consumers = 1, this.socket.once("connect", this._onSocketConnectBound);
    }
    this.socket.on("data", this._onSocketDataBound), this.socket.once("close", this._onSocketCloseBound), this.socket.once("error", this._onSocketErrorBound);
  }
  _onSocketConnect() {
    this.destroyed || this.reconnecting && (this.reconnecting = !1, this.retries = 0, this.announce(this.client._defaultAnnounceOpts()));
  }
  _onSocketData(e) {
    if (!this.destroyed) {
      this.expectingResponse = !1;
      try {
        e = JSON.parse(e);
      } catch {
        this.client.emit("warning", new Error("Invalid tracker response"));
        return;
      }
      e.action === "announce" ? this._onAnnounceResponse(e) : e.action === "scrape" ? this._onScrapeResponse(e) : this._onSocketError(new Error(`invalid action in WS response: ${e.action}`));
    }
  }
  _onAnnounceResponse(e) {
    if (e.info_hash !== this.client._infoHashBinary) {
      Ce(
        "ignoring websocket data from %s for %s (looking for %s: reused socket)",
        this.announceUrl,
        Ze.binaryToHex(e.info_hash),
        this.client.infoHash
      );
      return;
    }
    if (e.peer_id && e.peer_id === this.client._peerIdBinary)
      return;
    Ce(
      "received %s from %s for %s",
      JSON.stringify(e),
      this.announceUrl,
      this.client.infoHash
    );
    const t = e["failure reason"];
    if (t) return this.client.emit("warning", new Error(t));
    const n = e["warning message"];
    n && this.client.emit("warning", new Error(n));
    const i = e.interval || e["min interval"];
    i && this.setInterval(i * 1e3);
    const a = e["tracker id"];
    if (a && (this._trackerId = a), e.complete != null) {
      const h = Object.assign({}, e, {
        announce: this.announceUrl,
        infoHash: Ze.binaryToHex(e.info_hash)
      });
      this.client.emit("update", h);
    }
    let c;
    if (e.offer && e.peer_id && (Ce("creating peer (from remote offer)"), c = this._createPeer(), c.id = Ze.binaryToHex(e.peer_id), c.once("signal", (h) => {
      const d = {
        action: "announce",
        info_hash: this.client._infoHashBinary,
        peer_id: this.client._peerIdBinary,
        to_peer_id: e.peer_id,
        answer: h,
        offer_id: e.offer_id
      };
      this._trackerId && (d.trackerid = this._trackerId), this._send(d);
    }), this.client.emit("peer", c), c.signal(e.offer)), e.answer && e.peer_id) {
      const h = Ze.binaryToHex(e.offer_id);
      c = this.peers[h], c ? (c.id = Ze.binaryToHex(e.peer_id), this.client.emit("peer", c), c.signal(e.answer), clearTimeout(c.trackerTimeout), c.trackerTimeout = null, delete this.peers[h]) : Ce(`got unexpected answer: ${JSON.stringify(e.answer)}`);
    }
  }
  _onScrapeResponse(e) {
    e = e.files || {};
    const t = Object.keys(e);
    if (t.length === 0) {
      this.client.emit("warning", new Error("invalid scrape response"));
      return;
    }
    t.forEach((n) => {
      const i = Object.assign(e[n], {
        announce: this.announceUrl,
        infoHash: Ze.binaryToHex(n)
      });
      this.client.emit("scrape", i);
    });
  }
  _onSocketClose() {
    this.destroyed || (this.destroy(), this._startReconnectTimer());
  }
  _onSocketError(e) {
    this.destroyed || (this.destroy(), this.client.emit("warning", e), this._startReconnectTimer());
  }
  _startReconnectTimer() {
    const e = Math.floor(Math.random() * Du) + Math.min(Math.pow(2, this.retries) * Bu, Mu);
    this.reconnecting = !0, clearTimeout(this.reconnectTimer), this.reconnectTimer = setTimeout(() => {
      this.retries++, this._openSocket();
    }, e), this.reconnectTimer.unref && this.reconnectTimer.unref(), Ce("reconnecting socket in %s ms", e);
  }
  _send(e) {
    if (this.destroyed) return;
    this.expectingResponse = !0;
    const t = JSON.stringify(e);
    Ce("send %s", t), this.socket.send(t);
  }
  _generateOffers(e, t) {
    const n = this, i = [];
    Ce("generating %s offers", e);
    for (let h = 0; h < e; ++h)
      a();
    c();
    function a() {
      const h = ku(20).toString("hex");
      Ce("creating peer (from _generateOffers)");
      const d = n.peers[h] = n._createPeer({ initiator: !0 });
      d.once("signal", (y) => {
        i.push({
          offer: y,
          offer_id: Ze.hexToBinary(h)
        }), c();
      }), d.trackerTimeout = setTimeout(() => {
        Ce("tracker timeout: destroying peer"), d.trackerTimeout = null, delete n.peers[h], d.destroy();
      }, Nu), d.trackerTimeout.unref && d.trackerTimeout.unref();
    }
    function c() {
      i.length === e && (Ce("generated %s offers", e), t(i));
    }
  }
  _createPeer(e) {
    const t = this;
    e = Object.assign({
      trickle: !1,
      config: t.client._rtcConfig,
      wrtc: t.client._wrtc
    }, e);
    const n = new xu(e);
    return n.once("error", i), n.once("connect", a), n;
    function i(c) {
      t.client.emit("warning", new Error(`Connection error: ${c.message}`)), n.destroy();
    }
    function a() {
      n.removeListener("error", i), n.removeListener("connect", a);
    }
  }
};
Vn.prototype.DEFAULT_ANNOUNCE_INTERVAL = 30 * 1e3;
Vn._socketPool = je;
function Qi() {
}
var Uu = Vn;
const Qe = wr("bittorrent-tracker:client"), ju = Er, $u = Ya, Hu = Ka, Wu = bs, qu = vr, eo = zn, to = At, ro = At, Gu = Uu;
let kn = class extends ju {
  constructor(e = {}) {
    if (super(), !e.peerId) throw new Error("Option `peerId` is required");
    if (!e.infoHash) throw new Error("Option `infoHash` is required");
    if (!e.announce) throw new Error("Option `announce` is required");
    if (!te.browser && !e.port) throw new Error("Option `port` is required");
    this.peerId = typeof e.peerId == "string" ? e.peerId : e.peerId.toString("hex"), this._peerIdBuffer = Ae.from(this.peerId, "hex"), this._peerIdBinary = this._peerIdBuffer.toString("binary"), this.infoHash = typeof e.infoHash == "string" ? e.infoHash.toLowerCase() : e.infoHash.toString("hex"), this._infoHashBuffer = Ae.from(this.infoHash, "hex"), this._infoHashBinary = this._infoHashBuffer.toString("binary"), Qe("new client %s", this.infoHash), this.destroyed = !1, this._port = e.port, this._getAnnounceOpts = e.getAnnounceOpts, this._rtcConfig = e.rtcConfig, this._userAgent = e.userAgent, this._proxyOpts = e.proxyOpts, this._wrtc = typeof e.wrtc == "function" ? e.wrtc() : e.wrtc;
    let t = typeof e.announce == "string" ? [e.announce] : e.announce == null ? [] : e.announce;
    t = t.map((a) => (a = a.toString(), a[a.length - 1] === "/" && (a = a.substring(0, a.length - 1)), a)), t = Array.from(new Set(t));
    const n = this._wrtc !== !1 && (!!this._wrtc || Wu.WEBRTC_SUPPORT), i = (a) => {
      qu(() => {
        this.emit("warning", a);
      });
    };
    this._trackers = t.map((a) => {
      let c;
      try {
        c = eo.parseUrl(a);
      } catch {
        return i(new Error(`Invalid tracker URL: ${a}`)), null;
      }
      const h = c.port;
      if (h < 0 || h > 65535)
        return i(new Error(`Invalid tracker port: ${a}`)), null;
      const d = c.protocol;
      return (d === "http:" || d === "https:") && typeof to == "function" ? new to(this, a) : d === "udp:" && typeof ro == "function" ? new ro(this, a) : (d === "ws:" || d === "wss:") && n ? d === "ws:" && typeof window < "u" && window.location.protocol === "https:" ? (i(new Error(`Unsupported tracker protocol: ${a}`)), null) : new Gu(this, a) : (i(new Error(`Unsupported tracker protocol: ${a}`)), null);
    }).filter(Boolean);
  }
  /**
   * Send a `start` announce to the trackers.
   * @param {Object} opts
   * @param {number=} opts.uploaded
   * @param {number=} opts.downloaded
   * @param {number=} opts.left (if not set, calculated automatically)
   */
  start(e) {
    e = this._defaultAnnounceOpts(e), e.event = "started", Qe("send `start` %o", e), this._announce(e), this._trackers.forEach((t) => {
      t.setInterval();
    });
  }
  /**
   * Send a `stop` announce to the trackers.
   * @param {Object} opts
   * @param {number=} opts.uploaded
   * @param {number=} opts.downloaded
   * @param {number=} opts.numwant
   * @param {number=} opts.left (if not set, calculated automatically)
   */
  stop(e) {
    e = this._defaultAnnounceOpts(e), e.event = "stopped", Qe("send `stop` %o", e), this._announce(e);
  }
  /**
   * Send a `complete` announce to the trackers.
   * @param {Object} opts
   * @param {number=} opts.uploaded
   * @param {number=} opts.downloaded
   * @param {number=} opts.numwant
   * @param {number=} opts.left (if not set, calculated automatically)
   */
  complete(e) {
    e || (e = {}), e = this._defaultAnnounceOpts(e), e.event = "completed", Qe("send `complete` %o", e), this._announce(e);
  }
  /**
   * Send a `update` announce to the trackers.
   * @param {Object} opts
   * @param {number=} opts.uploaded
   * @param {number=} opts.downloaded
   * @param {number=} opts.numwant
   * @param {number=} opts.left (if not set, calculated automatically)
   */
  update(e) {
    e = this._defaultAnnounceOpts(e), e.event && delete e.event, Qe("send `update` %o", e), this._announce(e);
  }
  _announce(e) {
    this._trackers.forEach((t) => {
      t.announce(e);
    });
  }
  /**
   * Send a scrape request to the trackers.
   * @param {Object} opts
   */
  scrape(e) {
    Qe("send `scrape`"), e || (e = {}), this._trackers.forEach((t) => {
      t.scrape(e);
    });
  }
  setInterval(e) {
    Qe("setInterval %d", e), this._trackers.forEach((t) => {
      t.setInterval(e);
    });
  }
  destroy(e) {
    if (this.destroyed) return;
    this.destroyed = !0, Qe("destroy");
    const t = this._trackers.map((n) => (i) => {
      n.destroy(i);
    });
    Hu(t, e), this._trackers = [], this._getAnnounceOpts = null;
  }
  _defaultAnnounceOpts(e = {}) {
    return e.numwant == null && (e.numwant = eo.DEFAULT_ANNOUNCE_PEERS), e.uploaded == null && (e.uploaded = 0), e.downloaded == null && (e.downloaded = 0), this._getAnnounceOpts && (e = Object.assign({}, e, this._getAnnounceOpts())), e;
  }
};
kn.scrape = (r, e) => {
  if (e = $u(e), !r.infoHash) throw new Error("Option `infoHash` is required");
  if (!r.announce) throw new Error("Option `announce` is required");
  const t = Object.assign({}, r, {
    infoHash: Array.isArray(r.infoHash) ? r.infoHash[0] : r.infoHash,
    peerId: Ae.from("01234567890123456789"),
    // dummy value
    port: 6881
    // dummy value
  }), n = new kn(t);
  n.once("error", e), n.once("warning", e);
  let i = Array.isArray(r.infoHash) ? r.infoHash.length : 1;
  const a = {};
  return n.on("scrape", (c) => {
    if (i -= 1, a[c.infoHash] = c, i === 0) {
      n.destroy();
      const h = Object.keys(a);
      h.length === 1 ? e(null, a[h[0]]) : e(null, a);
    }
  }), r.infoHash = Array.isArray(r.infoHash) ? r.infoHash.map((c) => Ae.from(c, "hex")) : Ae.from(r.infoHash, "hex"), n.scrape({ infoHash: r.infoHash }), n;
};
var zu = kn;
/*! bittorrent-tracker. MIT License. WebTorrent LLC <https://webtorrent.io/opensource> */
const Ss = zu, Vu = At;
_r.exports = Ss;
_r.exports.Client = Ss;
_r.exports.Server = Vu;
var Yu = _r.exports;
const Ku = /* @__PURE__ */ vo(Yu), et = vt("tracker"), no = (r) => {
  if (r instanceof q) return r;
  const e = new q("TRACKER_FAILED", r && r.message ? r.message : String(r));
  return e.cause = r, e;
};
function Ju(r, e, t, n) {
  const i = new Ku({
    infoHash: e,
    peerId: t,
    announce: r.opts.trackers,
    wrtc: r.opts.wrtc,
    rtcConfig: r.opts.rtcConfig,
    port: 6881,
    // Lido a cada anúncio (inclusive os do intervalo do tracker): decide
    // quantas ofertas WebRTC gerar (ver Swarm.offersWanted).
    getAnnounceOpts: () => n.announceOpts()
  }), a = r._trackerSockets;
  a && a.attach(i, n), Xu(r, i, n);
  const c = i.destroy;
  return i.destroy = function(...h) {
    try {
      return c.apply(this, h);
    } finally {
      a && a.release(i);
    }
  }, i.start(), i;
}
function Xu(r, e, t = r._room) {
  e.on("error", (a) => {
    et("erro: %s", a && a.message), r.emit("error", no(a));
  }), e.on("warning", (a) => {
    et("aviso: %s", a && a.message), r.emit("trackerwarning", no(a));
  });
  const n = /* @__PURE__ */ new Set(), i = !t || t.mode === "room";
  if (e.on("update", (a) => {
    !a || !a.announce || (et("update de %s: %d seeders, %d leechers", a.announce, a.complete, a.incomplete), t && t.recordCount(a.announce, a.complete, a.incomplete), i && (n.has(a.announce) || (n.add(a.announce), r.emit("trackerconnect", a.announce))));
  }), e.on("trackerdisconnect", (a) => {
    n.delete(a) && (et("desconectado de %s", a), r.emit("trackerdisconnect", a));
  }), i && typeof e.destroy == "function") {
    const a = e.destroy;
    e.destroy = function(...c) {
      const h = [...n];
      n.clear();
      for (const d of h) r.emit("trackerdisconnect", d);
      return a.apply(this, c);
    };
  }
  e.on("peer", (a) => {
    const c = !!t && t.mode === "dial";
    if (c && !a.initiator) {
      et("oferta de %s no endereço discado, descartando", Ie(a.id)), a.destroy();
      return;
    }
    const h = a.id && r.peers.get(a.id);
    if (h && h.isAlive() && !c) {
      t && h._swarm !== t && t.noteMember(a.id), et("peer %s já conectado, descartando oferta", Ie(a.id)), a.destroy();
      return;
    }
    et("novo peer %s", Ie(a.id)), new r.PeerHandle(r, a, t);
  });
}
const Yt = vt("swarm"), io = 2e3, nn = 3e4, Ft = 5, Zu = 3e3, Qu = 1e4;
class Pn {
  // secret: string, null, ou uma função que o devolve (a sala lê o opts.secret
  // atual). Autentica as conexões que chegam por este swarm (HELLO/AUTH).
  constructor(e, { mode: t = "room", secret: n = null } = {}) {
    this.core = e, this.mode = t, this._secret = n, this.infoHash = null, this.client = null, this.counts = /* @__PURE__ */ new Map(), this.announceTimer = null, this.announceDelay = io, this.reannounceTimer = null, this.forceOffers = !1, this._offeredAt = -1 / 0, this._offerTimer = null, this.members = /* @__PURE__ */ new Set();
  }
  noteMember(e) {
    this.mode === "room" && e && this.members.add(e);
  }
  get secret() {
    return (typeof this._secret == "function" ? this._secret() : this._secret) || null;
  }
  // Peers conectados que chegaram por este swarm. Conexões sem swarm (ex.:
  // criadas à mão nos testes) contam para a sala.
  connectedCount() {
    let e = 0;
    for (const t of this.core.peers.values()) {
      const n = t && t._swarm;
      (n === this || !n && this.mode === "room" || this.members.has(t.id)) && e++;
    }
    return e;
  }
  // Entra no swarm `infoHash` com um cliente de tracker novo (substituindo o
  // anterior, se houver) e começa os anúncios. Retorna o cliente.
  start(e) {
    return this.stop(), this.infoHash = e, this._offeredAt = -1 / 0, Yt("start (%s): infoHash %s", this.mode, e.slice(0, 8)), this.client = Ju(this.core, e, this.core.id, this), this.kickAnnounce(), this.client;
  }
  // Sai do swarm: avisa o tracker, para os anúncios e esquece as contagens.
  stop() {
    if (clearTimeout(this.announceTimer), this.announceTimer = null, clearTimeout(this.reannounceTimer), this.reannounceTimer = null, clearTimeout(this._offerTimer), this._offerTimer = null, this.client) {
      try {
        typeof this.client.stop == "function" && this.client.stop();
      } catch {
      }
      try {
        this.client.destroy();
      } catch {
      }
      this.client = null;
    }
    this.counts.clear(), this.members.clear();
  }
  _active() {
    return !!this.client && !this.core.destroyed;
  }
  // (Re)inicia o backoff de anúncios. Só agenda enquanto não houver peers.
  kickAnnounce() {
    this.announceDelay = io, clearTimeout(this.announceTimer), this.announceTimer = null, this._scheduleAnnounce();
  }
  _scheduleAnnounce() {
    if (this.mode === "listen" || !this._active() || this.connectedCount() > 0) return;
    const e = this.announceDelay;
    this.announceTimer = Re(setTimeout(() => {
      if (this.announceTimer = null, !(!this._active() || this.connectedCount() > 0)) {
        Yt("announce (sem peers), próximo em até %d ms", Math.min(e * 2, nn));
        try {
          this.client.update();
        } catch {
        }
        e >= nn || (this.announceDelay = Math.min(e * 2, nn), this._scheduleAnnounce());
      }
    }, e));
  }
  // Um peer deste swarm foi removido.
  onPeerRemoved() {
    if (!(!this._active() || this.mode === "listen")) {
      if (this.connectedCount() === 0) {
        clearTimeout(this.reannounceTimer), this.reannounceTimer = null, this.kickAnnounce();
        return;
      }
      this.reannounceTimer || (this.reannounceTimer = Re(setTimeout(() => {
        if (this.reannounceTimer = null, !!this._active()) {
          Yt("peer perdido, re-anunciando");
          try {
            this.client.update();
          } catch {
          }
        }
      }, Zu)));
    }
  }
  // Resposta de anúncio de um tracker: guarda quantos OUTROS peers há no swarm
  // (o tracker conta o próprio anunciante). Trackers sem contagem ficam desconhecidos.
  recordCount(e, t, n) {
    if (!Number.isFinite(t) && !Number.isFinite(n)) return;
    const i = (Number.isFinite(t) ? t : 0) + (Number.isFinite(n) ? n : 0);
    this.counts.set(e, Math.max(0, i - 1)), this.mode === "dial" && this._maybeOffer();
  }
  // dial: a resposta ao anúncio mostrou alguém no endereço (quem escuta).
  // Oferta já, sem esperar o próximo anúncio do backoff. Agendado para fora do
  // evento do tracker (que ainda está tratando a resposta).
  _maybeOffer() {
    this._offerTimer || !this._active() || this._dialOffersAllowed() === 0 || (this._offerTimer = Re(setTimeout(() => {
      if (this._offerTimer = null, !!this._active())
        try {
          this.client.update();
        } catch {
        }
    }, 0)));
  }
  // dial: quantas ofertas caberiam agora, sem registrar a rodada.
  //   - já conectado por aqui, ou ainda sem contagem (o primeiro anúncio é uma
  //     sondagem): nenhuma;
  //   - ninguém no endereço: nenhuma (quem escuta pode ainda não ter chegado);
  //   - senão, uma por peer no endereço (até MAX_OFFERS), no máximo uma rodada
  //     a cada DIAL_OFFER_RETRY.
  _dialOffersAllowed() {
    if (this.connectedCount() > 0 || this.counts.size === 0) return 0;
    const e = Math.max(...this.counts.values());
    return e === 0 || Date.now() - this._offeredAt < Qu ? 0 : Math.min(Ft, e);
  }
  _dialOffers() {
    const e = this._dialOffersAllowed();
    return e > 0 && (this._offeredAt = Date.now()), e;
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
    if (this.mode === "listen") return 0;
    if (this.mode === "dial") return this._dialOffers();
    if (this.forceOffers) return Ft;
    const { targetPeers: e, offersWhenConnected: t } = this.core.opts, n = this.connectedCount();
    if (n >= e) return 0;
    const i = n > 0 ? t : Ft;
    if (this.counts.size === 0) return i;
    const a = Math.max(...this.counts.values());
    return Math.max(0, Math.min(i, a - n));
  }
  announceOpts() {
    const e = this.offersWanted();
    return Yt("anúncio (%s) com %d oferta(s) por tracker (%d peers)", this.mode, e, this.connectedCount()), { numwant: e };
  }
  // Anuncia agora. force: com o máximo de ofertas, ignorando targetPeers e a
  // contagem (o cliente lê as opções de forma síncrona dentro de update()).
  update({ force: e = !1 } = {}) {
    if (this.client) {
      this.forceOffers = e;
      try {
        this.client.update();
      } finally {
        this.forceOffers = !1;
      }
    }
  }
}
const eh = "peerlink-direct|", th = 24 * 60 * 60 * 1e3, rh = 15 * 60 * 1e3, Yn = (r, e) => Math.floor(r / e);
async function Ts(r, e, t) {
  return (await r.hmacSha256(e, eh + t)).slice(0, 40);
}
function nh(r, e, t) {
  const n = Yn(r, e), i = [n];
  return r - n * e < t && i.unshift(n - 1), (n + 1) * e - r <= t && i.push(n + 1), i;
}
function ih(r, e, t) {
  const n = Yn(r, e), i = [n * e + t, (n + 1) * e - t, (n + 1) * e + t];
  return Math.min(...i.filter((a) => a > r));
}
const oh = (r = null) => Ln(32, r), on = vt("dial"), As = 3e4;
class sh {
  constructor(e, { secret: t, expectId: n = null, onEnd: i = null }) {
    this.core = e, this.secret = t, this.expectId = n, this._onEnd = i, this.waiters = /* @__PURE__ */ new Set(), this.swarm = null, this.done = !1, this._rotateTimer = null;
  }
  start() {
    this._join().catch((e) => this.fail(e));
  }
  // Entra (ou passa) para o endereço da época atual. Quem escuta anuncia nos
  // dois endereços perto da virada, então basta a época do nosso relógio.
  async _join() {
    if (this.done) return;
    clearTimeout(this._rotateTimer), this._rotateTimer = null;
    const e = this.core.opts.addressPeriod, t = Yn(Date.now(), e), n = await Ts(this.core.opts.cryptoAdapter, this.secret, t);
    if (this.done) return;
    this.swarm && this.swarm.stop();
    const i = new Pn(this.core, { mode: "dial", secret: this.secret });
    i.acceptPeer = (a) => this._accept(a), i.onPeerConnect = (a) => this._finish(a), i.onDuplicate = (a) => {
      this._matches(a) && this._finish(a);
    }, this.swarm = i, on("discando (época %d)%s", t, this.expectId ? " para " + Ie(this.expectId) : ""), i.start(n), this._rotateTimer = Re(setTimeout(
      () => this._join().catch((a) => this.fail(a)),
      Math.max(0, (t + 1) * e - Date.now())
    ));
  }
  _matches(e) {
    return !this.expectId || e.id === this.expectId;
  }
  // Conexão autenticada pelo segredo, prestes a ser anunciada. Com expectId,
  // quem responde com outro id (outro aparelho do contato, ou alguém mais que
  // conhece o segredo) é descartado e a tentativa continua.
  _accept(e) {
    return this._matches(e) ? !0 : (on("respondeu %s, esperado %s: descartando", Ie(e.id), Ie(this.expectId)), !1);
  }
  _finish(e) {
    this.done || (on("conectado a %s", Ie(e.id)), this._settle((t) => t.resolve(e)));
  }
  fail(e) {
    this._settle((t) => t.reject(e));
  }
  // Espera o resultado da tentativa. timeout (ms, ou Infinity) e signal valem só
  // para esta espera; a tentativa acaba quando não sobra ninguém esperando.
  wait({ timeout: e = As, signal: t = null } = {}) {
    return new Promise((n, i) => {
      const a = { resolve: n, reject: i, timer: null, signal: t, onAbort: null }, c = (h) => {
        this.waiters.delete(a) && (this._release(a), i(h), this.waiters.size === 0 && this._settle(() => {
        }));
      };
      Number.isFinite(e) && (a.timer = Re(setTimeout(() => c(new q("TIMEOUT", "Dial timed out")), e))), t && (a.onAbort = () => c(new q("ABORTED", "Dial aborted")), t.addEventListener("abort", a.onAbort, { once: !0 })), this.waiters.add(a);
    });
  }
  _release(e) {
    clearTimeout(e.timer), e.signal && e.onAbort && e.signal.removeEventListener("abort", e.onAbort);
  }
  // Encerra a tentativa: sai do endereço (avisando o tracker) e entrega o
  // resultado a quem espera.
  _settle(e) {
    if (this.done) return;
    this.done = !0, clearTimeout(this._rotateTimer), this._rotateTimer = null, this.swarm && this.swarm.stop();
    const t = [...this.waiters];
    this.waiters.clear();
    for (const n of t)
      this._release(n), e(n);
    this._onEnd && this._onEnd(this);
  }
}
const $e = vt("tracker"), Rs = Object.freeze({ min: 1e3, max: 3e4, timeout: 15e3 });
function ah(r, e, t, n = Math.random) {
  const i = Math.min(t, e * 2 ** Math.min(r, 30));
  return Math.max(1, Math.round(i * (0.5 + n() * 0.5)));
}
const ch = [
  "_startReconnectTimer",
  "_openSocket",
  "_onSocketConnect",
  "_onSocketClose",
  "_onSocketError",
  "_onSocketData",
  "_send",
  "destroy"
], lh = (r) => !!r && typeof r.announceUrl == "string" && /^wss?:/i.test(r.announceUrl), fh = (r) => ch.every((e) => typeof r[e] == "function") && "reconnecting" in r, uh = () => typeof navigator < "u" && !!navigator && navigator.onLine === !1, sr = (r) => r.reconnecting && r.destroyed && !r._peerlink.released, He = /* @__PURE__ */ new Map();
function Fn(r, e = 0) {
  clearTimeout(r.reconnectTimer), r.reconnectTimer = null, r.retries = e, r._openSocket();
}
function sn(r) {
  clearTimeout(r.probe), r.probe = null;
}
function an(r) {
  if (r.watched)
    try {
      r.watched.removeListener("connect", r.onWatchedConnect);
    } catch {
    }
  r.watched = null, r.onWatchedConnect = null;
}
const hh = 12e4, dh = 6e4, yr = /* @__PURE__ */ new Set();
let oo = !1, cn = -1 / 0;
const so = () => Os("online"), ao = () => {
  globalThis.document && globalThis.document.visibilityState === "visible" && Os("visible");
};
function ph() {
  const r = yr.size > 0;
  if (r === oo) return;
  const e = globalThis, t = e.document;
  r ? (typeof e.addEventListener == "function" && e.addEventListener("online", so), t && typeof t.addEventListener == "function" && t.addEventListener("visibilitychange", ao)) : (typeof e.removeEventListener == "function" && e.removeEventListener("online", so), t && typeof t.removeEventListener == "function" && t.removeEventListener("visibilitychange", ao)), oo = r;
}
function yh(r, e) {
  const t = He.get(r);
  if (!t) return !1;
  let n = 0, i = null;
  for (const c of t) {
    const h = c._peerlink;
    if (h.released || c.destroyed || c.reconnecting || !c.socket || !c.socket.connected) continue;
    const d = h.owner;
    !d || d.core.destroyed || d.core.paused || (n = Math.max(n, h.lastData), !i && !h.probe && (i = c));
  }
  if (!i) return !1;
  const { timeout: a } = i._peerlink.owner.config;
  if (!a || e - n <= hh + a) return !1;
  $e("%s calado há %d ms: anúncio de teste", r, e - n);
  try {
    i.announce({ ...i.client._defaultAnnounceOpts(), numwant: 0 });
  } catch {
    return !1;
  }
  return !0;
}
function gh(r, e) {
  for (const t of He.get(r.announceUrl) || []) {
    const n = t._peerlink;
    if (!(t === r || n.released || t.destroyed || t.reconnecting || t.socket !== e) && !(!n.owner || n.owner.core.destroyed || n.owner.core.paused) && !(typeof t.announce != "function" || !t.client || typeof t.client._defaultAnnounceOpts != "function"))
      return t;
  }
  return null;
}
function Os(r) {
  const e = Date.now();
  if (r !== "online" && e - cn < dh) {
    $e("%s: último wake há %d ms, ignorado", r, e - cn);
    return;
  }
  cn = e;
  let t = 0;
  for (const i of [...yr])
    if (!(i.core.destroyed || i.core.paused))
      for (const a of [...i.trackers])
        sr(a) && (Fn(a, a.retries), t++);
  let n = 0;
  for (const i of [...He.keys()]) yh(i, e) && n++;
  $e("%s: %d tracker(s) caído(s) religado(s), %d URL(s) testada(s)", r, t, n);
}
class mh {
  constructor(e) {
    this.core = e, this.trackers = /* @__PURE__ */ new Set(), this._listening = !1;
  }
  get config() {
    return this.core.opts.trackerReconnect || Rs;
  }
  // Liga os trackers WebSocket de um cliente recém-criado (antes de start()).
  attach(e, t) {
    const n = e && Array.isArray(e._trackers) ? e._trackers : [];
    for (const i of n)
      if (!(!lh(i) || i._peerlink)) {
        if (!fh(i)) {
          $e("internos do bittorrent-tracker mudaram: %s fica com a reconexão original", i.announceUrl);
          continue;
        }
        this._patch(i, e, t);
      }
    this._syncListeners();
  }
  // O cliente foi destruído: desliga os trackers dele. Também corrige o
  // destroy() do bittorrent-tracker, que não limpa o timer de reconexão de um
  // tracker caído (ele reabriria o socket de um swarm que já saiu).
  release(e) {
    for (const t of [...this.trackers]) {
      const n = t._peerlink;
      if (n.client !== e) continue;
      n.released = !0, clearTimeout(t.reconnectTimer), t.reconnectTimer = null, sn(n), an(n), this.trackers.delete(t);
      const i = He.get(t.announceUrl);
      i && (i.delete(t), i.size === 0 && He.delete(t.announceUrl));
    }
    this._syncListeners();
  }
  releaseAll() {
    for (const e of [...this.trackers]) this.release(e._peerlink.client);
    this._syncListeners();
  }
  // reconnect() do app (não o wake automático, ver wakeAll): religa agora os
  // trackers caídos (zerando o backoff) e anuncia nos swarms. Os conectados
  // não são tocados; o anúncio serve de sonda para eles (sem resposta em
  // trackerReconnect.timeout, o socket é reciclado).
  reconnect() {
    const e = this.core;
    if (e.destroyed || e.paused) return;
    const t = /* @__PURE__ */ new Set();
    let n = 0;
    for (const i of [...this.trackers]) {
      const a = i._peerlink;
      a.released || (a.swarm && t.add(a.swarm), sr(i) && (Fn(i), n++));
    }
    $e("reconnect(): %d tracker(s) caído(s) religado(s)", n);
    for (const i of t)
      if (!(typeof i._active == "function" && !i._active())) {
        if (this._hasSilentTracker(i))
          try {
            i.client.update();
          } catch {
          }
        typeof i.kickAnnounce == "function" && i.kickAnnounce();
      }
  }
  _hasSilentTracker(e) {
    const { timeout: t } = this.config, n = Date.now();
    for (const i of this.trackers) {
      const a = i._peerlink;
      if (!(a.swarm !== e || i.destroyed || i.reconnecting || !i.socket || !i.socket.connected) && (!t || n - a.lastData > t))
        return !0;
    }
    return !1;
  }
  // Participa do wake do processo (online/visibilitychange) só enquanto há
  // trackers ligados: pausada ou destruída a instância não tem nenhum e sai;
  // a última a sair remove os listeners.
  _syncListeners() {
    const e = this.trackers.size > 0 && !this.core.destroyed && !this.core.paused;
    e !== this._listening && (e ? yr.add(this) : yr.delete(this), this._listening = e, ph());
  }
  _patch(e, t, n) {
    const i = this, a = e.announceUrl, c = {
      owner: this,
      client: t,
      swarm: n || null,
      released: !1,
      probe: null,
      // timer: anúncio enviado e ainda sem resposta
      lastData: Date.now(),
      // última mensagem recebida do tracker
      connectedSocket: null,
      // socket em que _onSocketConnect já rodou
      watched: null,
      // socket do pool reaproveitado ainda conectando
      onWatchedConnect: null
    };
    e._peerlink = c, this.trackers.add(e), He.has(a) || He.set(a, /* @__PURE__ */ new Set()), He.get(a).add(e);
    const h = {
      open: e._openSocket,
      connect: e._onSocketConnect,
      close: e._onSocketClose,
      error: e._onSocketError,
      data: e._onSocketData,
      send: e._send
    };
    e._startReconnectTimer = function() {
      if (this.reconnecting = !0, clearTimeout(this.reconnectTimer), this.reconnectTimer = null, c.released) return;
      const { min: y, max: g } = i.config, E = ah(this.retries, y, g);
      $e("reconectando a %s em %d ms (tentativa %d)", a, E, this.retries + 1), this.reconnectTimer = Re(setTimeout(() => {
        if (this.reconnectTimer = null, !(c.released || !sr(this))) {
          if (this.retries++, uh()) {
            this._startReconnectTimer();
            return;
          }
          this._openSocket();
        }
      }, E));
    }, e._openSocket = function() {
      an(c), h.open.call(this);
      const y = this.socket;
      !y || y.connected || c.released || (c.watched = y, c.onWatchedConnect = () => {
        c.watched = null, c.onWatchedConnect = null, !this.destroyed && this.socket === y && c.connectedSocket !== y && this._onSocketConnect();
      }, y.once("connect", c.onWatchedConnect));
    }, e._onSocketConnect = function() {
      if (this.destroyed || c.connectedSocket === this.socket) return;
      c.connectedSocket = this.socket, c.lastData = Date.now();
      const y = this.reconnecting, g = this.retries;
      if (h.connect.call(this), y && (this.retries = g), !(!y || c.released)) {
        $e("reconectado a %s", a);
        for (const E of [...He.get(a) || []])
          E !== this && sr(E) && Fn(E, Math.max(E.retries, this.retries));
        c.swarm && typeof c.swarm.kickAnnounce == "function" && c.swarm.kickAnnounce();
      }
    };
    const d = (y) => function(...g) {
      const E = !this.destroyed && !c.released;
      sn(c), an(c), c.connectedSocket = null;
      const R = y.apply(this, g);
      return E && t.emit("trackerdisconnect", a), R;
    };
    e._onSocketClose = d(h.close), e._onSocketError = d(h.error), e._onSocketData = function(y) {
      return sn(c), c.lastData = Date.now(), this.destroyed || (this.retries = 0), h.data.call(this, y);
    }, e._send = function(y) {
      h.send.call(this, y);
      const { timeout: g } = i.config;
      if (!g || this.destroyed || c.released || c.probe || !y || y.action !== "announce" || y.answer || y.event === "stopped" || y.event === "completed") return;
      const E = this.socket, R = () => c.released || this.destroyed || this.socket !== E || !E, B = () => {
        $e("%s não respondeu em %d ms: fechando o socket", a, g), t.emit("warning", new Error(`Tracker did not respond in ${g} ms: ${a}`));
        try {
          E.destroy();
        } catch {
        }
      };
      c.probe = Re(setTimeout(() => {
        if (c.probe = null, R()) return;
        const P = gh(this, E);
        if (!P) return B();
        $e("%s não respondeu a este swarm em %d ms: confirmando o socket por outro swarm", a, g), c.probe = Re(setTimeout(() => {
          c.probe = null, R() || B();
        }, g));
        try {
          P.announce({ ...P.client._defaultAnnounceOpts(), numwant: 0 });
        } catch {
        }
      }, g));
    };
  }
}
const dt = vt("core"), co = 1024, Cs = /^[0-9a-f]{40}$/i, _h = 2e3;
function wh(r) {
  const e = (a) => Number.isSafeInteger(a) && a > 0;
  if (!e(r.chunkSize) || r.chunkSize < co || r.chunkSize > lr)
    throw new RangeError(`chunkSize must be an integer between ${co} and ${lr}`);
  if (!e(r.maxMessageSize))
    throw new RangeError("maxMessageSize must be a positive integer");
  const t = r.fileOptions.maxFileSize;
  if (t !== 1 / 0 && !e(t))
    throw new RangeError("fileOptions.maxFileSize must be a positive integer or Infinity");
  const n = r.fileOptions.maxBlobSize;
  if (n !== 1 / 0 && !e(n))
    throw new RangeError("fileOptions.maxBlobSize must be a positive integer or Infinity");
  if (typeof r.fileOptions.verifyHash != "boolean")
    throw new TypeError("fileOptions.verifyHash must be a boolean");
  if (r.heartbeatInterval !== 0 && !e(r.heartbeatInterval))
    throw new RangeError("heartbeatInterval must be a positive integer (ms) or 0 to disable");
  if (r.heartbeatInterval !== 0 && (!e(r.heartbeatTimeout) || r.heartbeatTimeout <= r.heartbeatInterval))
    throw new RangeError("heartbeatTimeout must be an integer (ms) greater than heartbeatInterval");
  if (!Number.isSafeInteger(r.offersWhenConnected) || r.offersWhenConnected < 0 || r.offersWhenConnected > Ft)
    throw new RangeError(`offersWhenConnected must be an integer between 0 and ${Ft}`);
  if (r.targetPeers !== 1 / 0 && !e(r.targetPeers))
    throw new RangeError("targetPeers must be a positive integer or Infinity");
  if (!e(r.addressPeriod))
    throw new RangeError("addressPeriod must be a positive integer (ms)");
  if (!Number.isSafeInteger(r.addressSkew) || r.addressSkew < 0 || r.addressSkew * 2 >= r.addressPeriod)
    throw new RangeError("addressSkew must be a non-negative integer (ms) smaller than half of addressPeriod");
  if (r.id != null && (typeof r.id != "string" || !Cs.test(r.id)))
    throw new TypeError("id must be a 40-character hex string (20 bytes)");
  if (r.sdpTransform != null && typeof r.sdpTransform != "function")
    throw new TypeError("sdpTransform must be a function (sdp, peer) => sdp");
  const i = r.trackerReconnect;
  if (!i || typeof i != "object")
    throw new TypeError("trackerReconnect must be an object { min, max, timeout }");
  if (!e(i.min) || !e(i.max) || i.max < i.min)
    throw new RangeError("trackerReconnect.min and .max must be positive integers (ms), with max >= min");
  if (i.timeout !== 0 && !e(i.timeout))
    throw new RangeError("trackerReconnect.timeout must be a positive integer (ms) or 0 to disable");
  if (r.secret !== void 0 && r.secret !== null) {
    if (typeof r.secret != "string" || r.secret.length === 0)
      throw new TypeError("secret must be a non-empty string");
    if (!r.cryptoAdapter || typeof r.cryptoAdapter.hmacSha256 != "function")
      throw new TypeError("secret requires a cryptoAdapter with hmacSha256");
  }
}
let bh = class extends Lt {
  constructor(e = {}) {
    super(), this.opts = {
      trackers: ["wss://tracker.openwebtorrent.com", "wss://tracker.webtorrent.dev"],
      chunkSize: 16 * 1024,
      maxMessageSize: 16 * 1024 * 1024,
      heartbeatInterval: 5e3,
      // PING a cada 5 s (0 desliga o heartbeat)
      heartbeatTimeout: 15e3,
      // sem nenhum frame do peer por 15 s: conexão morta
      offersWhenConnected: 2,
      // ofertas por anúncio/tracker quando já há peers (0 a 5)
      targetPeers: 1 / 0,
      // com tantos peers, anuncia sem ofertas (ex.: 1 numa DM)
      addressPeriod: th,
      // modo direto: o endereço muda a cada 24 h
      addressSkew: rh,
      // ...e perto da virada vale também o vizinho (15 min)
      ...e,
      fileOptions: {
        verifyHash: !0,
        // padrão de sendFile({ hash }) e verificação no receptor
        maxFileSize: 1 / 0,
        // ofertas maiores são rejeitadas automaticamente
        maxBlobSize: 512 * 1024 * 1024,
        // incoming.blob() acima disso: TOO_LARGE (use saveTo)
        ...e.fileOptions
      },
      // Reconexão do WebSocket com os trackers: espera começa em min e dobra
      // até max (ms); anúncio sem resposta em timeout = socket morto (0 desliga).
      trackerReconnect: {
        ...Rs,
        ...e.trackerReconnect
      }
    }, wh(this.opts), this.id = this.opts.id != null ? this.opts.id.toLowerCase() : this.randomHex(20), this.peers = /* @__PURE__ */ new Map(), this.PeerHandle = Pa, this._startTimer = null, this._startFinish = null, this._room = new Pn(this, { mode: "room", secret: () => this.opts.secret }), this._roomWanted = !1, this._listen = null, this._listenSync = Promise.resolve(), this._dials = /* @__PURE__ */ new Map(), this._handles = /* @__PURE__ */ new Set(), this.paused = !1, this.destroyed = !1, this._trackerSockets = new mh(this), this.onListenerError = (t, n) => this._reportListenerError(t, n);
  }
  // Hex aleatório criptográfico (peerId, nonces do handshake).
  randomHex(e) {
    const t = this.opts.cryptoAdapter;
    return Ln(e, t && t.randomBytes ? t.randomBytes : null);
  }
  _reportListenerError(e, t) {
    if (t === "error" || this.listenerCount("error") === 0) {
      yo(e);
      return;
    }
    const n = new q("LISTENER", `Listener for "${t}" threw: ${e && e.message ? e.message : e}`);
    n.cause = e, n.event = t, this.emit("error", n);
  }
  // Troca a sala. Se a instância já foi iniciada, re-anuncia na nova sala
  // (o mesmo que chamar start() de novo); as conexões existentes são mantidas.
  // Pausada, só guarda a sala nova: resume() entra nela.
  setIdentifier(e) {
    return this.opts.identifier === e ? Promise.resolve() : (this.opts.identifier = e, this.client && !this.destroyed ? this.start() : Promise.resolve());
  }
  // Cliente do tracker da sala (null fora dela). Mantido como propriedade da
  // instância por compatibilidade (diagnóstico, testes).
  get client() {
    return this._room.client;
  }
  set client(e) {
    this._room.client = e;
  }
  async start() {
    if (this.destroyed) throw new q("PEER_CLOSED", "Instance destroyed");
    if (!this.opts.identifier) throw new Error("Identifier required");
    const e = this.paused;
    this.paused = !1, this._roomWanted = !0, e && this._listen && this._syncListen();
    const t = this.opts.cryptoAdapter, n = this.opts.secret ? (await t.hmacSha256(this.opts.secret, "peerlink-room|" + this.opts.identifier)).slice(0, 40) : await t.sha1(this.opts.identifier);
    if (this.destroyed) throw new q("PEER_CLOSED", "Instance destroyed");
    if (!this.paused)
      return this._finishStart(), dt("start: infoHash %s, trackers %o", n.slice(0, 8), this.opts.trackers), new Promise((i) => {
        this._startFinish = i, this._room.start(n).once("update", () => this._finishStart()), this._startTimer = Re(setTimeout(() => this._finishStart(), 1500));
      });
  }
  _finishStart() {
    clearTimeout(this._startTimer), this._startTimer = null;
    const e = this._startFinish;
    this._startFinish = null, e && e();
  }
  // Chamado pelo PeerHandle quando um peer anunciado é removido: avisa o
  // swarm por onde ele chegou.
  _onPeerRemoved(e) {
    if (e && e.id && this._room.members.delete(e.id), this.destroyed || this.paused) return;
    (e && e._swarm || this._room).onPeerRemoved();
  }
  // --- Modo direto: escuta -----------------------------------------------------
  // Segredo de contato novo (32 bytes aleatórios em hex). Quem o recebe pode
  // discar para quem escuta com ele.
  static generateSecret() {
    return oh();
  }
  get listening() {
    return !!this._listen;
  }
  // Fica encontrável no endereço secreto derivado de `secret` (ver direct.js):
  // anuncia sem ofertas e só responde a quem discar. O endereço muda a cada
  // addressPeriod; perto da virada, anuncia nos dois. Com outro segredo,
  // substitui a escuta anterior. Resolve quando os anúncios começam.
  async listen({ secret: e } = {}) {
    if (this.destroyed) throw new q("PEER_CLOSED", "Instance destroyed");
    if (typeof e != "string" || e.length === 0)
      throw new TypeError("listen requires a non-empty secret");
    const t = this.opts.cryptoAdapter;
    if (!t || typeof t.hmacSha256 != "function")
      throw new TypeError("listen requires a cryptoAdapter with hmacSha256");
    return (!this._listen || this._listen.secret !== e) && (this.unlisten(), this._listen = { secret: e, swarms: /* @__PURE__ */ new Map(), timer: null }, dt("listen")), this._syncListen();
  }
  // Deixa de ser encontrável: sai dos endereços (avisando o tracker). As
  // conexões já abertas continuam.
  unlisten() {
    const e = this._listen;
    e && (this._listen = null, this._stopListen(e), dt("unlisten"));
  }
  _stopListen(e) {
    clearTimeout(e.timer), e.timer = null;
    for (const t of e.swarms.values()) t.stop();
    e.swarms.clear();
  }
  // Ajusta os swarms de escuta às épocas atuais e agenda a próxima mudança.
  // Serializado: uma rotação nunca corre junto com outra.
  _syncListen() {
    return this._listenSync = this._listenSync.then(() => this._doSyncListen(), () => this._doSyncListen()), this._listenSync;
  }
  async _doSyncListen() {
    const e = this._listen;
    if (!e || this.destroyed || this.paused) return;
    clearTimeout(e.timer), e.timer = null;
    const { addressPeriod: t, addressSkew: n } = this.opts, i = nh(Date.now(), t, n);
    for (const [c, h] of e.swarms)
      i.includes(c) || (h.stop(), e.swarms.delete(c));
    for (const c of i) {
      if (e.swarms.has(c)) continue;
      const h = await Ts(this.opts.cryptoAdapter, e.secret, c);
      if (this._listen !== e || this.destroyed || this.paused) return;
      const d = new Pn(this, { mode: "listen", secret: e.secret });
      e.swarms.set(c, d), d.start(h);
    }
    dt("escutando nas épocas %o", i);
    const a = Date.now();
    e.timer = Re(setTimeout(() => this._syncListen(), Math.max(0, ih(a, t, n) - a)));
  }
  // --- Modo direto: discagem --------------------------------------------------
  // Conecta a quem escuta (listen()) com `secret`. Resolve com o PeerHandle
  // (peer.source === 'dial'; também sai 'peerconnect'). O primeiro anúncio no
  // endereço secreto vai sem ofertas: só oferta se houver alguém lá.
  // expectId: só aceita esse id (outros que respondam são desconectados e a
  // tentativa continua); com uma conexão viva a ele, resolve com ela na hora.
  // O id é declarado, não provado: a identidade é coisa do app.
  // timeout (ms, padrão 30 s; Infinity = sem limite) → TIMEOUT; signal → ABORTED.
  // Chamadas com o mesmo segredo e expectId compartilham a tentativa.
  async dial({ secret: e, expectId: t = null, timeout: n = As, signal: i = null } = {}) {
    if (this.destroyed) throw new q("PEER_CLOSED", "Instance destroyed");
    if (this.paused) throw new q("PEER_CLOSED", "Instance paused");
    if (typeof e != "string" || e.length === 0)
      throw new TypeError("dial requires a non-empty secret");
    if (t != null && (typeof t != "string" || !Cs.test(t)))
      throw new TypeError("expectId must be 40 hex characters");
    if (n !== 1 / 0 && !(Number.isSafeInteger(n) && n > 0))
      throw new RangeError("timeout must be a positive integer (ms) or Infinity");
    const a = this.opts.cryptoAdapter;
    if (!a || typeof a.hmacSha256 != "function")
      throw new TypeError("dial requires a cryptoAdapter with hmacSha256");
    if (i && i.aborted) throw new q("ABORTED", "Dial aborted");
    const c = t ? t.toLowerCase() : null;
    if (c) {
      const y = this.peers.get(c);
      if (y && y.isAlive()) return y;
    }
    const h = e + "|" + (c || "");
    let d = this._dials.get(h);
    return d || (d = new sh(this, {
      secret: e,
      expectId: c,
      onEnd: (y) => {
        this._dials.get(h) === y && this._dials.delete(h);
      }
    }), this._dials.set(h, d), d.start()), d.wait({ timeout: n, signal: i });
  }
  // Sai da sala sem destruir a instância: fecha todas as conexões (os peers
  // recebem 'peerclose' e transferências em andamento falham com PEER_CLOSED),
  // avisa o tracker (evento 'stopped') e para os anúncios. Nada é gasto
  // enquanto pausada: sem ofertas, conexões nem heartbeat. Listeners e opções
  // são mantidos; resume() (ou start()) volta para a sala.
  // Enquanto pausada a instância também não é encontrada: quem quiser falar
  // com ela precisa esperar o resume().
  pause() {
    this.destroyed || this.paused || (this.paused = !0, dt("pause"), this._leave());
  }
  // Volta para a sala depois de pause(). Resolve como start(). Sem efeito
  // (resolve na hora) se a instância não está pausada.
  resume() {
    if (this.destroyed) return Promise.reject(new q("PEER_CLOSED", "Instance destroyed"));
    if (!this.paused) return Promise.resolve();
    dt("resume"), this.paused = !1;
    const e = [];
    return this._roomWanted && e.push(this.start()), this._listen && e.push(this._syncListen()), Promise.all(e).then(() => {
    });
  }
  // Fecha conexões, timers e o cliente do tracker (comum a pause e destroy).
  _leave() {
    this._finishStart();
    const e = this.destroyed ? "Instance destroyed" : "Instance paused";
    for (const i of [...this._dials.values()]) i.fail(new q("PEER_CLOSED", e));
    this._dials.clear();
    const t = /* @__PURE__ */ new Set([...this._handles, ...this.peers.values()]), n = this.destroyed ? "destroyed" : "paused";
    for (const i of t)
      try {
        typeof i._close == "function" ? i._close(n) : i.close();
      } catch {
      }
    this._handles.clear(), this.peers.clear(), this._room.stop(), this._listen && this._stopListen(this._listen);
  }
  destroy() {
    this.destroyed = !0, this._leave(), this._trackerSockets.releaseAll(), this.removeAllListeners();
  }
  // Reconecta agora os trackers caídos, zerando o backoff deles, e anuncia
  // (sem peers, reinicia o backoff de anúncios). Os trackers conectados não
  // são tocados; os que estão calados há mais de trackerReconnect.timeout
  // recebem um anúncio, e sem resposta o socket é reciclado. Sem efeito
  // pausada ou destruída. No browser, 'online' e a volta à aba são tratados
  // sozinhos, uma vez por processo (ver wakeAll em trackerSockets.js).
  reconnect() {
    this.destroyed || this.paused || this._trackerSockets.reconnect();
  }
  // Pede mais peers ao tracker agora. Resolve com o mapa de peers quando o
  // tracker responder (ou após REQUEST_PEERS_TIMEOUT). As conexões novas
  // continuam chegando depois, via 'peerconnect'.
  requestMorePeers() {
    return new Promise((e) => {
      const t = this._room.client;
      if (!t || this.destroyed) return e(this.peers);
      let n = null;
      const i = () => {
        clearTimeout(n), t.removeListener ? t.removeListener("update", i) : t.off("update", i), e(this.peers);
      };
      t.on("update", i), n = Re(setTimeout(i, _h));
      try {
        this._room.update({ force: !0 });
      } catch {
        i();
      }
      this._room.kickAnnounce();
    });
  }
  send(e, t, n) {
    return e.msg.send(t, n);
  }
  sendFile(e, t, n) {
    return e.files.sendFile(t, n);
  }
  createStream(e, t) {
    return e.streams.createStream(t);
  }
  // Áudio/vídeo via renegociação WebRTC (apenas browser).
  sendMedia(e, t, n) {
    return e.media.sendMedia(t, n);
  }
};
const ln = (r) => kt(new Uint8Array(r)), fn = () => globalThis.crypto && globalThis.crypto.subtle || null, Eh = (r) => {
  if (r !== "sha256") throw new Error(`Unsupported hash algorithm: ${r}`);
  const e = hn.create();
  return {
    update(t) {
      return e.update(t), this;
    },
    digest(t) {
      const n = e.digest();
      return t === "hex" ? kt(n) : n;
    }
  };
}, vh = {
  sha1: async (r) => {
    const e = fn();
    return e ? ln(await e.digest("SHA-1", ft(r))) : kt(Zs(ft(r)));
  },
  sha256: async (r) => {
    const e = fn();
    return e ? ln(await e.digest("SHA-256", r)) : kt(hn(r));
  },
  // HMAC-SHA256(key, message) em hex; key e message são strings.
  hmacSha256: async (r, e) => {
    const t = fn();
    if (t) {
      const n = await t.importKey("raw", ft(r), { name: "HMAC", hash: "SHA-256" }, !1, ["sign"]);
      return ln(await t.sign("HMAC", n, ft(e)));
    }
    return kt(Qs(hn, ft(r), ft(e)));
  },
  createHash: Eh
};
class xh extends bh {
  constructor(e = {}) {
    super({
      ...e,
      env: "browser",
      wrtc: void 0,
      // uses native WebRTC
      cryptoAdapter: vh
    });
  }
}
export {
  q as PeerlinkError,
  xh as default
};
