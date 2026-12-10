var ws = Object.defineProperty;
var ms = (r, e, t) => e in r ? ws(r, e, { enumerable: !0, configurable: !0, writable: !0, value: t }) : r[e] = t;
var se = (r, e, t) => ms(r, typeof e != "symbol" ? e + "" : e, t);
const _s = (r) => r / 4294967296 | 0, bs = (r) => r >>> 0;
function Es(r, e, t, n) {
  const o = _s(t), a = bs(t);
  r.setUint32(e, n ? a : o, n), r.setUint32(e + 4, n ? o : a, n);
}
function Un(r) {
  return r instanceof Uint8Array || ArrayBuffer.isView(r) && r.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in r && r.BYTES_PER_ELEMENT === 1;
}
const tn = (r) => r ? `"${r}" ` : "";
function jn(r, e = "") {
  if (typeof r != "number")
    throw new TypeError(tn(e) + "expected number, got " + typeof r);
  if (!Number.isSafeInteger(r) || r < 0)
    throw new RangeError(tn(e) + "expected integer >= 0, got " + r);
  return r;
}
function ur(r, e, t = "") {
  if (Un(r) && e === void 0)
    return r;
  const n = Un(r), o = "", a = n ? `length=${r.length}` : `type=${typeof r}`, c = tn(t) + "expected Uint8Array" + o + ", got " + a;
  throw n ? new RangeError(c) : new TypeError(c);
}
function vs(r) {
  if (typeof r != "function" || typeof r.create != "function")
    throw new TypeError("expected hash wrapped by utils.createHasher");
  if (jn(r.outputLen), jn(r.blockLen), r.outputLen < 1 || r.blockLen < 1)
    throw new Error("hash blockLen / outputLen must be >= 1");
}
const Ss = (r, e) => {
  if (r === null || typeof r != "object" || Array.isArray(r))
    throw new TypeError((e === "object" ? "" : `"${e}" `) + "expected object, got type=" + typeof r);
}, $n = (r, e) => {
  Ss(r, e);
  const t = Object.getPrototypeOf(r);
  if (t !== Object.prototype && t !== null)
    throw new TypeError(`"${e}" expected plain object`);
  if (Object.hasOwn(r, "__proto__"))
    throw new TypeError(`"${e}.__proto__" is not allowed`);
};
function rr(r, e = !0) {
  if (r.destroyed)
    throw new Error("hash was destroyed");
  if (e && r.finished)
    throw new Error("digest() was already called");
}
function Yi(r, e) {
  ur(r, void 0, "output");
  const t = e.outputLen;
  if (!(r.length >= t))
    throw new RangeError('"output" expected length >= ' + t);
}
function gt(...r) {
  for (let e = 0; e < r.length; e++)
    r[e].fill(0);
}
function Cr(r) {
  return new DataView(r.buffer, r.byteOffset, r.byteLength);
}
function Pe(r, e) {
  return r << 32 - e | r >>> e;
}
function Ir(r, e) {
  return r << e | r >>> 32 - e >>> 0;
}
const Ts = /* @ts-ignore */ typeof Uint8Array.from([]).toHex == "function" && typeof Uint8Array.fromHex == "function", As = /* @__PURE__ */ Array.from({ length: 256 }, (r, e) => e.toString(16).padStart(2, "0"));
function Ct(r) {
  if (ur(r), Ts)
    return r.toHex();
  let e = "";
  for (let t = 0; t < r.length; t++)
    e += As[r[t]];
  return e;
}
function st(r) {
  if (typeof r != "string")
    throw new TypeError("string expected");
  const e = new TextEncoder().encode(r);
  try {
    return new Uint8Array(e);
  } finally {
    gt(e);
  }
}
function Rs(r, e, t = "opts") {
  return $n(r, "defaults"), e !== void 0 && $n(e, t), Object.assign(/* @__PURE__ */ Object.create(null), r, e);
}
function Ki(r, e = {}) {
  if (typeof r != "function")
    throw new TypeError('"hashCons" expected function, got type=' + typeof r);
  e = Rs({}, e, "info");
  const t = (o, a) => r(a).update(o).digest(), n = r(void 0);
  return t.outputLen = n.outputLen, t.blockLen = n.blockLen, t.canXOF = n.canXOF, t.create = (o) => r(o), Object.assign(t, e), Object.freeze(t);
}
const Os = (r) => ({
  // Current NIST hashAlgs suffixes used here fit in one DER subidentifier octet.
  // Larger suffix values would need base-128 OID encoding and a different length byte.
  oid: Uint8Array.from([6, 9, 96, 134, 72, 1, 101, 3, 4, 2, r])
});
function Ji(r, e, t) {
  return r & e ^ ~r & t;
}
function Xi(r, e, t) {
  return r & e ^ r & t ^ e & t;
}
class Zi {
  constructor(e, t, n, o) {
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
    this.blockLen = e, this.outputLen = t, this.padOffset = n, this.isLE = o, this.buffer = new Uint8Array(e), this.view = Cr(this.buffer);
  }
  update(e) {
    rr(this), ur(e);
    const { view: t, buffer: n, blockLen: o } = this, a = e.length;
    let c = !1;
    for (let p = 0; p < a; ) {
      const d = Math.min(o - this.pos, a - p);
      if (d === o) {
        const g = Cr(e);
        for (; o <= a - p; p += o)
          this.process(g, p);
        c = !0;
        continue;
      }
      n.set(p === 0 && d === a ? e : e.subarray(p, p + d), this.pos), this.pos += d, p += d, this.pos === o && (this.process(t, 0), this.pos = 0, c = !0);
    }
    return this.length += e.length, c && this.roundClean(), this;
  }
  digestInto(e) {
    rr(this), Yi(e, this), this.finished = !0;
    const { buffer: t, view: n, blockLen: o, isLE: a } = this;
    let { pos: c } = this;
    t[c++] = 128, t.fill(0, c), this.padOffset > o - c && (this.process(n, 0), t.fill(0)), Es(n, o - 8, this.length * 8, a), this.process(n, 0), this.roundClean();
    const p = e === t ? n : Cr(e), d = this.outputLen, g = d / 4, w = this.get();
    if (d % 4 || g > w.length)
      throw new Error("invalid outputLen");
    for (let S = 0; S < g; S++)
      p.setUint32(4 * S, w[S], a);
  }
  digest() {
    const { buffer: e, outputLen: t } = this;
    this.digestInto(e);
    const n = e.slice(0, t);
    return this.destroy(), n;
  }
  _cloneIntoMeta(e) {
    const { buffer: t, length: n, finished: o, destroyed: a, pos: c } = this;
    return e.destroyed = a, e.finished = o, e.length = n, e.pos = c, c && e.buffer.set(t), e;
  }
  clone() {
    return this._cloneInto();
  }
}
const Cs = /* @__PURE__ */ Uint32Array.from([
  1779033703,
  3144134277,
  1013904242,
  2773480762,
  1359893119,
  2600822924,
  528734635,
  1541459225
]), Is = /* @__PURE__ */ Uint32Array.from([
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
]), ze = /* @__PURE__ */ new Uint32Array(64);
class xs extends Zi {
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
    const { A: t, B: n, C: o, D: a, E: c, F: p, G: d, H: g } = this;
    return [t, n, o, a, c, p, d, g];
  }
  // prettier-ignore
  set(t, n, o, a, c, p, d, g) {
    this.A = t | 0, this.B = n | 0, this.C = o | 0, this.D = a | 0, this.E = c | 0, this.F = p | 0, this.G = d | 0, this.H = g | 0;
  }
  _cloneInto(t) {
    return (t || (t = new this.constructor())).set(...this.get()), this._cloneIntoMeta(t);
  }
  process(t, n) {
    for (let O = 0; O < 16; O++, n += 4)
      ze[O] = t.getUint32(n, !1);
    for (let O = 16; O < 64; O++) {
      const N = ze[O - 15], P = ze[O - 2], $ = Pe(N, 7) ^ Pe(N, 18) ^ N >>> 3, j = Pe(P, 17) ^ Pe(P, 19) ^ P >>> 10;
      ze[O] = j + ze[O - 7] + $ + ze[O - 16] | 0;
    }
    let { A: o, B: a, C: c, D: p, E: d, F: g, G: w, H: S } = this;
    for (let O = 0; O < 64; O++) {
      const N = Pe(d, 6) ^ Pe(d, 11) ^ Pe(d, 25), P = S + N + Ji(d, g, w) + Is[O] + ze[O] | 0, j = (Pe(o, 2) ^ Pe(o, 13) ^ Pe(o, 22)) + Xi(o, a, c) | 0;
      S = w, w = g, g = d, d = p + P | 0, p = c, c = a, a = o, o = P + j | 0;
    }
    o = o + this.A | 0, a = a + this.B | 0, c = c + this.C | 0, p = p + this.D | 0, d = d + this.E | 0, g = g + this.F | 0, w = w + this.G | 0, S = S + this.H | 0, this.set(o, a, c, p, d, g, w, S);
  }
  roundClean() {
    gt(ze);
  }
  destroy() {
    this.destroyed = !0, this.set(0, 0, 0, 0, 0, 0, 0, 0), gt(this.buffer);
  }
}
class Ps extends xs {
  constructor() {
    super(32, Cs);
  }
}
const rn = /* @__PURE__ */ Ki(
  () => new Ps(),
  /* @__PURE__ */ Os(1)
), St = /* @__PURE__ */ Uint32Array.from([
  1732584193,
  4023233417,
  2562383102,
  271733878,
  3285377520
]), Ve = /* @__PURE__ */ new Uint32Array(80);
class Fs extends Zi {
  constructor() {
    super(64, 20, 8, !1);
    se(this, "A", St[0] | 0);
    se(this, "B", St[1] | 0);
    se(this, "C", St[2] | 0);
    se(this, "D", St[3] | 0);
    se(this, "E", St[4] | 0);
  }
  get() {
    const { A: t, B: n, C: o, D: a, E: c } = this;
    return [t, n, o, a, c];
  }
  set(t, n, o, a, c) {
    this.A = t | 0, this.B = n | 0, this.C = o | 0, this.D = a | 0, this.E = c | 0;
  }
  _cloneInto(t) {
    return (t || (t = new this.constructor())).set(...this.get()), this._cloneIntoMeta(t);
  }
  process(t, n) {
    for (let g = 0; g < 16; g++, n += 4)
      Ve[g] = t.getUint32(n, !1);
    for (let g = 16; g < 80; g++)
      Ve[g] = Ir(Ve[g - 3] ^ Ve[g - 8] ^ Ve[g - 14] ^ Ve[g - 16], 1);
    let { A: o, B: a, C: c, D: p, E: d } = this;
    for (let g = 0; g < 80; g++) {
      let w, S;
      g < 20 ? (w = Ji(a, c, p), S = 1518500249) : g < 40 ? (w = a ^ c ^ p, S = 1859775393) : g < 60 ? (w = Xi(a, c, p), S = 2400959708) : (w = a ^ c ^ p, S = 3395469782);
      const O = Ir(o, 5) + w + d + S + Ve[g] | 0;
      d = p, p = c, c = Ir(a, 30), a = o, o = O;
    }
    o = o + this.A | 0, a = a + this.B | 0, c = c + this.C | 0, p = p + this.D | 0, d = d + this.E | 0, this.set(o, a, c, p, d);
  }
  roundClean() {
    gt(Ve);
  }
  destroy() {
    this.destroyed = !0, this.set(0, 0, 0, 0, 0), gt(this.buffer);
  }
}
const Ls = /* @__PURE__ */ Ki(() => new Fs());
class Hn {
  constructor(e, t) {
    se(this, "oHash");
    se(this, "iHash");
    se(this, "blockLen");
    se(this, "outputLen");
    se(this, "canXOF", !1);
    se(this, "finished", !1);
    se(this, "destroyed", !1);
    if (vs(e), ur(t, void 0, "key"), this.iHash = e.create(), typeof this.iHash.update != "function")
      throw new Error("expected Hash instance");
    this.blockLen = this.iHash.blockLen, this.outputLen = this.iHash.outputLen;
    const n = this.blockLen, o = new Uint8Array(n);
    o.set(t.length > n ? e.create().update(t).digest() : t);
    for (let a = 0; a < o.length; a++)
      o[a] ^= 54;
    this.iHash.update(o), this.oHash = e.create();
    for (let a = 0; a < o.length; a++)
      o[a] ^= 106;
    this.oHash.update(o), gt(o);
  }
  update(e) {
    return rr(this), this.iHash.update(e), this;
  }
  digestInto(e) {
    rr(this), Yi(e, this), this.finished = !0;
    const t = e.subarray(0, this.outputLen);
    this.iHash.digestInto(t), this.oHash.update(t), this.oHash.digestInto(t), this.destroy();
  }
  digest() {
    const e = new Uint8Array(this.oHash.outputLen);
    return this.digestInto(e), e;
  }
  _cloneInto(e) {
    e || (e = Object.create(Object.getPrototypeOf(this), {}));
    const { oHash: t, iHash: n, finished: o, destroyed: a, blockLen: c, outputLen: p, canXOF: d } = this;
    return e = e, e.finished = o, e.destroyed = a, e.blockLen = c, e.outputLen = p, e.canXOF = d, e.oHash = t._cloneInto(e.oHash), e.iHash = n._cloneInto(e.iHash), e;
  }
  clone() {
    return this._cloneInto();
  }
  destroy() {
    this.destroyed = !0, this.oHash.destroy(), this.iHash.destroy();
  }
}
const Bs = /* @__PURE__ */ (() => {
  const r = (e, t, n) => new Hn(e, t).update(n).digest();
  return r.create = (e, t) => new Hn(e, t), r;
})(), Qi = (r) => {
  setTimeout(() => {
    throw r;
  }, 0);
};
class xt {
  constructor() {
    this.events = /* @__PURE__ */ new Map(), this.onListenerError = null;
  }
  on(e, t) {
    return this.events.has(e) || this.events.set(e, []), this.events.get(e).push(t), this;
  }
  once(e, t) {
    const n = (...o) => (this.off(e, n), t(...o));
    return n.listener = t, this.on(e, n);
  }
  off(e, t) {
    const n = this.events.get(e);
    return n && this.events.set(e, n.filter((o) => o !== t && o.listener !== t)), this;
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
      for (const o of n.slice())
        try {
          const a = o(...t);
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
    Qi(e);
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
}, xr = 3, Wn = 2, ks = 3, Ns = "peerlink-auth-v2", nr = { NONE: 0, FIN: 1 }, Pt = 9, ir = 64 * 1024;
function Ms(r, e, t, n, o) {
  const a = new Uint8Array(Pt + (o ? o.length : 0)), c = new DataView(a.buffer, a.byteOffset, a.byteLength);
  return c.setUint8(0, r), c.setUint8(1, e), c.setUint32(2, t, !1), c.setUint8(6, n >> 16 & 255), c.setUint8(7, n >> 8 & 255), c.setUint8(8, n & 255), o && a.set(o, Pt), a;
}
function Ds(r) {
  if (r.length < Pt) return null;
  const e = new DataView(r.buffer, r.byteOffset, r.byteLength), t = e.getUint8(0), n = e.getUint8(1), o = e.getUint32(2, !1), a = e.getUint8(6) << 16 | e.getUint8(7) << 8 | e.getUint8(8), c = r.subarray(Pt);
  return { type: t, flags: n, channelId: o, seq: a, payload: c };
}
class G extends Error {
  constructor(e, t) {
    super(t || e), this.name = "PeerlinkError", this.code = e;
  }
}
class Us extends xt {
  constructor(e, t = 512 * 1024) {
    super(), this.peer = e, this.initialWindow = t, this.credits = /* @__PURE__ */ new Map(), this.localHighWatermark = 256 * 1024, this.creditBatch = Math.min(64 * 1024, t - ir), this.pendingCredits = /* @__PURE__ */ new Map();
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
      if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
      if (!this.credits.has(e)) throw new G("ABORTED", `Channel ${e} is closed`);
      if (this.credits.get(e) >= t) break;
      await new Promise((n, o) => {
        const a = () => {
          p(), n();
        }, c = () => {
          p(), o(new G("PEER_CLOSED", "Peer closed"));
        }, p = () => {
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
      let o;
      const a = () => {
        p(), n();
      }, c = () => {
        p(), n();
      }, p = () => {
        clearInterval(o), e.removeEventListener("bufferedamountlow", a), this.peer.off("close", c);
      };
      e.addEventListener("bufferedamountlow", a), this.peer.on("close", c), o = setInterval(() => {
        (e.readyState !== "open" || e.bufferedAmount <= 64 * 1024) && (p(), n());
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
const vn = (r = 20, e = null) => {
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
}, js = (r) => {
  const e = r.reduce((o, a) => o + a.length, 0), t = new Uint8Array(e);
  let n = 0;
  for (const o of r)
    t.set(o, n), n += o.length;
  return t;
}, eo = (r) => new TextEncoder().encode(JSON.stringify(r)), $s = (r) => JSON.parse(new TextDecoder().decode(r)), nn = 64 * 1024, je = (r) => {
  const e = eo(r);
  if (e.length > nn)
    throw new G("TOO_LARGE", `Metadata too large: ${e.length} bytes (max ${nn})`);
  return e;
}, $e = (r) => {
  if (!r || r.length > nn)
    throw new G("PROTOCOL", "Metadata payload missing or too large");
  return $s(r);
}, to = 1024, ro = /* @__PURE__ */ new Set(["ABORTED", "PROTOCOL", "TOO_LARGE", "HASH_MISMATCH"]), Te = (r, e) => {
  const t = { reason: String(r ?? "").slice(0, to) };
  return e && ro.has(e) && (t.code = e), je(t);
}, hr = (r, e) => {
  let t = null;
  try {
    t = $e(r);
  } catch {
  }
  const n = t && t.reason;
  return {
    reason: typeof n == "string" && n ? n.slice(0, to) : e,
    code: t && ro.has(t.code) ? t.code : "ABORTED"
  };
}, Hs = (r, e) => hr(r, e).reason, Xe = (r) => (r && typeof r.unref == "function" && r.unref(), r), Fe = () => globalThis.performance && typeof performance.now == "function" ? performance.now() : Date.now(), Ws = (r, e) => {
  if (typeof r != "string" || typeof e != "string" || r.length !== e.length) return !1;
  let t = 0;
  for (let n = 0; n < r.length; n++) t |= r.charCodeAt(n) ^ e.charCodeAt(n);
  return t === 0;
}, no = (r) => Number.isSafeInteger(r) && r >= 0, qs = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i, qn = 255, Gs = (r) => {
  let e = String(r ?? "").replace(/^.*[\\/]/, "");
  if (e = e.replace(/[\x00-\x1f\x7f<>:"|?*]/g, "_"), e = e.replace(/^[.\s]+|[.\s]+$/g, ""), qs.test(e) && (e = "_" + e), e.length > qn) {
    const t = (e.match(/\.[^.]{1,16}$/) || [""])[0];
    e = e.slice(0, qn - t.length) + t;
  }
  return e || "file";
}, $t = (r) => (r.catch(() => {
}), r);
class zs {
  constructor(e) {
    this.peer = e, this.inFlight = /* @__PURE__ */ new Map(), this.recvBuffers = /* @__PURE__ */ new Map(), this.discarded = /* @__PURE__ */ new Set(), this.outgoing = /* @__PURE__ */ new Map(), this.lastReceivedId = null;
  }
  send(e, t = {}) {
    return $t(this._send(V.MSG, e, null, t));
  }
  // Responde à última mensagem recebida deste peer (peer.respond do P2PT).
  // Sem mensagem recebida ainda, envia uma mensagem nova. Aguarda a resposta por padrão.
  respond(e, t = {}) {
    const n = { ...t, awaitReply: t.awaitReply !== !1 };
    return this.lastReceivedId === null ? $t(this._send(V.MSG, e, null, n)) : $t(this._send(V.MSG_REPLY, e, this.lastReceivedId, n));
  }
  async _send(e, t, n, o) {
    if (this.peer.closed) throw new G("PEER_CLOSED", "Peer is closed");
    const a = this.peer.nextChannelId();
    let c = null;
    o.awaitReply && (c = {}, c.promise = new Promise((g, w) => {
      c.resolve = g, c.reject = w;
    }), c.promise.catch(() => {
    }), this.inFlight.set(a, c));
    const p = { abortReason: null, abortCode: null, to: null };
    p.promise = new Promise((g, w) => {
      p.resolve = g, p.reject = w;
    }), p.promise.catch(() => {
    }), this.outgoing.set(a, p);
    try {
      await this._sendChunks(e, a, t, n, p);
    } catch (g) {
      throw this._settleDelivery(a, g), c && this._clearWaiter(a), g;
    }
    const d = this.peer.core.opts.messageTimeout || 3e4;
    return c ? (p.promise.catch((g) => {
      const w = this._clearWaiter(a);
      w && w.reject(g);
    }), this.inFlight.has(a) && (c.to = setTimeout(() => {
      this.inFlight.delete(a), this._settleDelivery(a, null, !0), c.reject(new G("TIMEOUT", "Message timed out waiting for reply"));
    }, d)), c.promise) : (this.outgoing.has(a) && (p.to = setTimeout(() => {
      this._settleDelivery(a, new G("TIMEOUT", "Message delivery not acknowledged"));
    }, d)), await p.promise, [this.peer, null]);
  }
  // Encerra o acompanhamento de entrega de um canal enviado.
  // silent: só limpa, sem resolver/rejeitar (ex.: timeout da resposta já reportado).
  _settleDelivery(e, t, n = !1) {
    const o = this.outgoing.get(e);
    o && (clearTimeout(o.to), this.outgoing.delete(e), !n && (t ? o.reject(t) : o.resolve()));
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
      reply: (o, a = {}) => $t(this._send(V.MSG_REPLY, o, e, a))
    };
  }
  async _sendChunks(e, t, n, o, a) {
    let c, p;
    typeof n == "string" ? (c = new TextEncoder().encode(n), p = 0) : n instanceof Uint8Array ? (c = n, p = 2) : (c = eo(n), p = 1);
    const d = this.peer.core.opts.maxMessageSize;
    if (c.length > d)
      throw new G("TOO_LARGE", `Message too large: ${c.length} bytes (maxMessageSize ${d}). Use sendFile or createStream.`);
    const g = this.peer.core.opts.chunkSize;
    this.peer.flow.open(t);
    try {
      await this._sendFrames(e, t, c, p, o, g);
    } catch (w) {
      throw a.abortReason !== null ? new G(a.abortCode, a.abortReason) : w;
    } finally {
      this.peer.flow.release(t);
    }
  }
  // ABORT do receptor para uma mensagem nossa (durante ou após o envio).
  handleAbort(e) {
    const t = this.outgoing.get(e.channelId);
    if (!t) return;
    const { reason: n, code: o } = hr(e.payload, "Message aborted by remote peer");
    t.abortReason = n, t.abortCode = o, this.peer.flow.release(e.channelId), this._settleDelivery(e.channelId, new G(o, n));
  }
  async _sendFrames(e, t, n, o, a, c) {
    let p = 0, d = 0;
    for (; p < n.length || d === 0; ) {
      if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed during transmission");
      const g = d === 0, w = g && a !== null;
      let S = Math.min(n.length - p, c - (g ? 1 : 0) - (w ? 4 : 0));
      S < 0 && (S = 0);
      const O = p + S >= n.length;
      let N = new Uint8Array(S + (g ? 1 : 0) + (w ? 4 : 0)), P = 0;
      w && (new DataView(N.buffer, N.byteOffset).setUint32(P, a, !1), P += 4), g && (N[P++] = o), N.set(n.subarray(p, p + S), P), await this.peer.flow.acquire(t, N.length), this.peer.sendRaw(e, O ? nr.FIN : 0, t, d++, N), p += S;
    }
  }
  handleMsg(e, t) {
    const n = e.channelId, o = (e.flags & nr.FIN) !== 0;
    if (this.discarded.has(n)) {
      o && this.discarded.delete(n);
      return;
    }
    let a = this.recvBuffers.get(n);
    a || (a = { chunks: [], bytes: 0 }, this.recvBuffers.set(n, a)), a.chunks.push(e.payload), a.bytes += e.payload.length;
    const c = this.peer.core.opts.maxMessageSize + 5;
    if (a.bytes > c) {
      this.recvBuffers.delete(n), this.peer.flow.forget(n), o || this.discarded.add(n), this.peer.sendRaw(V.ABORT, 0, n, 0, Te("Message exceeds maxMessageSize", "TOO_LARGE")), this.peer.core.emit("error", new G("TOO_LARGE", `Incoming message exceeds maxMessageSize (${c - 5} bytes)`));
      return;
    }
    if (o || this.peer.flow.grant(n, e.payload.length), o) {
      this.recvBuffers.delete(n), this.peer.flow.forget(n);
      const p = js(a.chunks);
      let d = 0, g = null;
      const w = (y) => {
        this.peer.sendRaw(V.ABORT, 0, n, 0, Te(y, "PROTOCOL")), this.peer.core.emit("error", new G("PROTOCOL", y));
      };
      if (p.length < (t ? 5 : 1)) return w("Truncated message");
      t && (g = new DataView(p.buffer, p.byteOffset).getUint32(d, !1), d += 4);
      const S = p[d++], O = p.subarray(d);
      let N = O;
      if (S === 0) N = new TextDecoder().decode(O);
      else if (S === 1)
        try {
          N = JSON.parse(new TextDecoder().decode(O));
        } catch {
          return w("Invalid JSON payload");
        }
      else if (S !== 2)
        return w(`Unknown message subtype ${S}`);
      this.peer.sendRaw(V.ACK, 0, n, 0);
      const P = this._makeMsg(n, N, g);
      this.lastReceivedId = n;
      const $ = g !== null && this.peer._isLocalChannel(g), j = $ ? this._clearWaiter(g) : null;
      $ && this._settleDelivery(g, null), j ? j.resolve([this.peer, N, P]) : this.peer.core.emit("msg", this.peer, P);
    }
  }
  destroy() {
    for (const e of this.outgoing.values())
      clearTimeout(e.to), e.reject(new G("PEER_CLOSED", "Peer closed"));
    for (const e of this.inFlight.values())
      clearTimeout(e.to), e.reject(new G("PEER_CLOSED", "Peer closed"));
    this.inFlight.clear(), this.recvBuffers.clear(), this.discarded.clear(), this.outgoing.clear();
  }
}
function io(r, e, { onCancel: t, onOverflow: n } = {}) {
  const o = [];
  let a = 0, c = null, p = null, d = !1, g = !1;
  const w = () => {
    if (!p) return;
    const P = p;
    p = null, P();
  }, S = () => {
    const P = o.shift();
    a -= P.length, c.enqueue(P), d || r.flow.grant(e, P.length);
  }, O = (P) => {
    if (!g) {
      g = !0, r.flow.forget(e), o.length = 0, a = 0;
      try {
        c.error(P);
      } catch {
      }
      w();
    }
  };
  return {
    readable: new ReadableStream({
      start(P) {
        c = P;
      },
      pull() {
        if (o.length > 0) return S();
        if (d) {
          g = !0, c.close();
          return;
        }
        return new Promise((P) => {
          p = P;
        });
      },
      cancel(P) {
        g || (g = !0, r.flow.forget(e), o.length = 0, a = 0, w(), t && t(P));
      }
    }, { highWaterMark: 0 }),
    push(P) {
      if (!(g || d)) {
        if (o.push(P), a += P.length, a > r.flow.initialWindow) {
          const $ = new G("PROTOCOL", `Flow control violation on channel ${e}`);
          O($), n && n($);
          return;
        }
        p && (S(), w());
      }
    },
    // Fim dos dados: fecha o stream depois que a fila for consumida.
    end() {
      g || d || (d = !0, r.flow.forget(e), p && o.length === 0 && (g = !0, c.close(), w()));
    },
    error: O,
    get queuedBytes() {
      return a;
    }
  };
}
const oo = /^[0-9a-f]{64}$/i, Gn = (r, e) => {
  if (typeof r != "string" || !oo.test(r))
    throw new TypeError(`${e} must be a SHA-256 hex string (64 characters)`);
  return r.toLowerCase();
}, Gt = (r) => typeof r == "string" ? "path" : !r || typeof r != "object" && typeof r != "function" ? null : typeof r.getWriter == "function" ? "web" : typeof r.createWritable == "function" ? "handle" : typeof r.write == "function" && typeof r.on == "function" ? "node" : null, Vs = /* @__PURE__ */ new Set(["PEER_CLOSED", "ABORTED", "TIMEOUT"]), Ys = (r) => {
  if (!r || typeof r != "object" || Gt(r)) return !1;
  const e = Object.getPrototypeOf(r);
  return e === Object.prototype || e === null;
};
function Ks(r) {
  let e;
  try {
    e = $e(r);
  } catch {
    return null;
  }
  return !e || typeof e != "object" || Array.isArray(e) || e.size !== null && !no(e.size) || e.name != null && typeof e.name != "string" || e.mime != null && (typeof e.mime != "string" || e.mime.length > 255) || e.sha256 != null && (typeof e.sha256 != "string" || !oo.test(e.sha256)) ? null : {
    name: e.name || "file",
    size: e.size,
    mime: e.mime || "application/octet-stream",
    hash: e.hash === !0 || e.sha256 != null,
    sha256: e.sha256 != null ? e.sha256.toLowerCase() : null,
    // resumable (v3): o remetente aceita começar de um offset. Só vale com tamanho conhecido.
    resumable: e.resumable === !0 && e.size !== null && e.size > 0
  };
}
class Js {
  constructor(e) {
    this.peer = e, this.transfers = /* @__PURE__ */ new Map();
  }
  sendFile(e, t = {}) {
    if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
    if (t.size != null && !no(t.size))
      throw new RangeError("opts.size must be a non-negative integer");
    let n = t.name || "file", o = t.size ?? null, a = null, c = !1;
    if (typeof Blob < "u" && e instanceof Blob)
      o = o ?? e.size, n = t.name || e.name || "file", c = !0, a = (C) => (C > 0 ? e.slice(C) : e).stream();
    else if (typeof e == "string") {
      const C = this.peer.core.opts.fsAdapter;
      if (!C) throw new Error("fsAdapter not available for string path");
      o = o ?? C.statSync(e).size;
      const D = e.replace(/\\/g, "/").split("/").pop() || "file";
      n = t.name || D, c = !0, a = (U) => C.createReadStream(e, U);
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
      o = o ?? C.length, c = !0, a = (D) => new ReadableStream({
        start(U) {
          U.enqueue(D > 0 ? C.subarray(D) : C), U.close();
        }
      });
    } else
      throw new Error("Unsupported file source");
    const p = t.sha256 != null ? Gn(t.sha256, "opts.sha256") : null, d = p !== null || (t.hash ?? this.peer.core.opts.fileOptions.verifyHash), g = {
      name: String(n),
      size: o,
      mime: String(t.mime || "application/octet-stream"),
      hash: !!d
    };
    p !== null && (g.sha256 = p);
    const w = c && o !== null && o > 0 && (this.peer.protocolVersion ?? 0) >= ks;
    w && (g.resumable = !0);
    const S = je(g), O = this.peer.nextChannelId(), N = new xt();
    N.onListenerError = this.peer.core.onListenerError, N.id = O, N.offset = 0;
    let P = !1, $ = null, j = !1, y = !1, v = !1, A = null, I = null, T = null;
    const B = (C) => {
      if (!(y || P)) {
        if (P = !0, $ = C, I)
          try {
            I.cancel(C.message);
          } catch {
          }
        j && !v ? this.peer.flow.release(O) : T(C);
      }
    };
    return N.cancel = (C = "canceled") => {
      y || P || (this.peer.sendRaw(V.ABORT, 0, O, 0, Te(C)), B(new G("ABORTED", String(C))));
    }, N.promise = new Promise((C, D) => {
      T = (U) => {
        y || (y = !0, clearTimeout(A), this.transfers.delete(O), U ? (D(U), N.emit("error", U)) : (C(), N.emit("done")));
      }, this.transfers.set(O, {
        accept: async (U) => {
          if (y || P || j) return;
          let Y = 0;
          if (U && U.length > 0) {
            let E = null;
            try {
              E = $e(U);
            } catch {
            }
            const Z = E && typeof E == "object" ? E.offset : void 0;
            if (Z !== void 0) {
              if (!w || !Number.isSafeInteger(Z) || Z <= 0 || Z >= o) {
                const te = new G("PROTOCOL", `Invalid resume offset ${Z}`);
                this.peer.sendRaw(V.ABORT, 0, O, 0, Te(te.message, te.code)), T(te);
                return;
              }
              Y = Z;
            }
          }
          j = !0, N.offset = Y, N.emit("accepted");
          const X = d && Y === 0 ? this.peer.core.opts.cryptoAdapter.createHash("sha256") : null;
          this.peer.flow.open(O);
          try {
            const Z = a(Y).getReader();
            I = Z;
            let te = 0, oe = Y;
            const de = this.peer.core.opts.chunkSize, ye = Date.now();
            for (; ; ) {
              if (P) throw $;
              if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
              const { done: he, value: me } = await Z.read();
              if (P) throw $;
              if (he) break;
              let Se = 0;
              for (; Se < me.length; ) {
                if (P) throw $;
                if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
                const R = me.subarray(Se, Se + de);
                if (o !== null && oe + R.length > o)
                  throw new G("PROTOCOL", `Source is larger than the declared size (${o} bytes)`);
                await this.peer.flow.acquire(O, R.length), this.peer.sendRaw(V.FILE_DATA, 0, O, te++, R), Se += R.length, oe += R.length;
                const L = (Date.now() - ye) / 1e3, W = L > 0 ? Math.round((oe - Y) / L) : 0;
                N.emit("progress", { sent: oe, total: o, speed: W });
              }
              X && X.update(me);
            }
            if (o !== null && oe !== o)
              throw new G("PROTOCOL", `Source ended at ${oe} bytes, declared size was ${o}`);
            const ue = X ? X.digest("hex") : null;
            if (p !== null && ue !== null && ue !== p)
              throw new G("HASH_MISMATCH", `Source hash ${ue} does not match opts.sha256 ${p}`);
            if (P) throw $;
            this.peer.sendRaw(V.FILE_END, nr.FIN, O, te, je({ sha256: ue ?? p })), v = !0, A = setTimeout(() => {
              T(new G("TIMEOUT", "File delivery not acknowledged"));
            }, this.peer.core.opts.messageTimeout || 3e4);
          } catch (E) {
            P ? T($) : (this.peer.sendRaw(V.ABORT, 0, O, 0, Te(E.message, E.code)), T(E));
          } finally {
            this.peer.flow.release(O);
          }
        },
        reject: (U) => {
          y || j || (y = !0, this.transfers.delete(O), D(new G("REJECTED", U || "Transfer rejected by remote peer")), N.emit("rejected"));
        },
        ack: () => {
          v && T(null);
        },
        abort: (U, Y = "ABORTED") => {
          B(new G(Y, U || "Transfer aborted"));
        }
      }), this.peer.sendRaw(V.FILE_OFFER, 0, O, 0, S);
    }), N.promise.catch(() => {
    }), t.signal && (t.signal.aborted ? N.cancel("AbortSignal triggered") : t.signal.addEventListener("abort", () => N.cancel("AbortSignal triggered"), { once: !0 })), N;
  }
  handleOffer(e) {
    const t = e.channelId, n = this.peer.core.opts.fileOptions, o = Ks(e.payload);
    if (!o) {
      this.peer.core.emit("error", new G("PROTOCOL", "Invalid file offer")), this.peer.sendRaw(V.FILE_REJECT, 0, t, 0, Te("Invalid offer"));
      return;
    }
    if (o.size !== null && o.size > n.maxFileSize) {
      this.peer.sendRaw(V.FILE_REJECT, 0, t, 0, Te("File too large"));
      return;
    }
    const a = o.size ?? n.maxFileSize, c = new xt();
    c.onListenerError = this.peer.core.onListenerError;
    const p = this.peer.core.opts.env;
    let d = 0, g = null, w = !1;
    const S = (y, v) => {
      this.peer.sendRaw(V.ABORT, 0, t, 0, Te(y || "canceled", v));
    }, O = (y, { notifySender: v = !0 } = {}) => {
      w || (w = !0, this.transfers.delete(t), v && S(y.message, y.code), N.error(y), c.emit("error", y));
    }, N = io(this.peer, t, {
      onCancel: (y) => {
        w = !0, this.transfers.delete(t), S(y);
      },
      onOverflow: (y) => {
        this.peer.core.emit("error", y), O(y);
      }
    }), P = {
      stream: N.readable,
      // SHA-256 calculado na recepção (hex). Preenchido no fim, antes de 'done';
      // null se nada foi calculado (sem expectedHash e sem verificação de hash).
      hash: null,
      // Retomada: o stream entrega só os bytes a partir deste offset.
      offset: 0,
      blob: async () => {
        const y = [], v = P.stream.getReader();
        for (; ; ) {
          const { done: A, value: I } = await v.read();
          if (A) break;
          y.push(I);
        }
        return new Blob(y, { type: o.mime });
      },
      // Grava em partes, com backpressure (pipeTo só lê quando o destino aceita
      // mais dados; o remetente só envia o que foi lido). O destino só é
      // fechado (close: commit, no caso do FileSystemWritableFileStream) depois
      // de tamanho e hash conferidos; em qualquer falha recebe abort().
      saveTo: async (y, { keepPartial: v = !1 } = {}) => {
        const A = this.peer.core.opts.fsAdapter, I = Gt(y);
        if (!I)
          throw new TypeError("saveTo destination must be a path (Node), a WritableStream, a FileSystemFileHandle or a Node Writable");
        if (I === "path" && !(A && A.createWriteStream))
          throw new G("UNSUPPORTED", "saveTo(path) is only supported in Node");
        if (I === "node" && !(A && A.fromNodeWritable))
          throw new G("UNSUPPORTED", "Node Writable destinations require the Node entry");
        if (P.stream.locked) throw new TypeError("incoming.stream is already being read");
        const T = P.offset;
        let B;
        try {
          I === "path" ? B = A.createWriteStream(y, T) : I === "node" ? B = A.fromNodeWritable(y) : I === "handle" ? T > 0 ? (B = await y.createWritable({ keepExistingData: !0 }), await B.truncate(T), await B.seek(T)) : B = await y.createWritable() : B = y;
        } catch (C) {
          throw B && typeof B.abort == "function" && B.abort(C).catch(() => {
          }), P.cancel("Could not open the destination"), C;
        }
        try {
          await P.stream.pipeTo(B, { preventAbort: !0 });
        } catch (C) {
          const D = v && C && Vs.has(C.code);
          try {
            D ? await B.close() : await B.abort(C);
          } catch {
          }
          throw C;
        }
      },
      cancel: (y = "canceled") => {
        O(new G("ABORTED", String(y)));
      },
      on: c.on.bind(c)
    };
    let $ = !1;
    const j = {
      id: t,
      name: Gs(o.name),
      size: o.size,
      mime: o.mime,
      hash: o.hash,
      sha256: o.sha256,
      resumable: o.resumable,
      // accept(), accept(opções), accept(destino) ou accept(destino, opções).
      accept: async (y, v) => {
        var D;
        if ($) throw new Error("Offer already answered");
        let A = y, I = v || {};
        Ys(y) && (A = void 0, I = y);
        const T = I.expectedHash != null ? Gn(I.expectedHash, "expectedHash") : null;
        if (Gt(A) === "node" && !((D = this.peer.core.opts.fsAdapter) != null && D.fromNodeWritable))
          throw new G("UNSUPPORTED", "Node Writable destinations require the Node entry");
        const B = I.offset ?? 0;
        if (!Number.isSafeInteger(B) || B < 0)
          throw new RangeError("offset must be a non-negative integer");
        if (B > 0) {
          if (!o.resumable)
            throw new G("UNSUPPORTED", "The sender does not support resuming this file");
          if (B >= o.size)
            throw new RangeError(`offset must be between 1 and ${o.size - 1} (file size ${o.size})`);
          if (T === null) throw new TypeError("Resuming requires expectedHash");
          if (I.prefix == null)
            throw new TypeError("Resuming requires prefix: the first offset bytes already received");
        }
        if ($ = !0, T !== null && o.sha256 !== null && o.sha256 !== T)
          throw this.peer.sendRaw(V.FILE_REJECT, 0, t, 0, Te("Hash mismatch")), new G("HASH_MISMATCH", `Offered hash ${o.sha256} does not match expected ${T}`);
        if ((T !== null || o.hash && n.verifyHash) && (g = this.peer.core.opts.cryptoAdapter.createHash("sha256")), B > 0) {
          try {
            await this._hashPrefix(I.prefix, B, g);
          } catch (U) {
            throw $ = !1, g = null, U;
          }
          if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
          d = B, P.offset = B;
        }
        this.transfers.set(t, {
          data: (U) => {
            if (d + U.length > a) {
              const Y = o.size !== null ? new G("PROTOCOL", `Received more data than the declared size (${o.size} bytes)`) : new G("TOO_LARGE", `File exceeds maxFileSize (${n.maxFileSize} bytes)`);
              O(Y);
              return;
            }
            N.push(U), d += U.length, c.emit("progress", { received: d, total: o.size }), g && g.update(U);
          },
          end: (U) => {
            if (o.size !== null && d !== o.size) {
              O(new G("PROTOCOL", `File ended at ${d} bytes, declared size was ${o.size}`));
              return;
            }
            if (g) {
              let Y = T ?? o.sha256;
              if (Y === null) {
                try {
                  Y = $e(U).sha256;
                } catch {
                }
                if (typeof Y != "string") {
                  O(new G("HASH_MISMATCH", "Sender announced a hash but did not send it"));
                  return;
                }
              }
              const X = g.digest("hex");
              if (X !== Y) {
                O(new G("HASH_MISMATCH", `Hash mismatch: expected ${Y}, got ${X}`));
                return;
              }
              P.hash = X;
            }
            w = !0, this.transfers.delete(t), this.peer.sendRaw(V.ACK, 0, t, 0), N.end(), c.emit("done");
          },
          abort: (U, Y = "ABORTED") => {
            O(new G(Y, U || "Transfer aborted"), { notifySender: !1 });
          }
        }), this.peer.sendRaw(V.FILE_ACCEPT, 0, t, 0, B > 0 ? je({ offset: B }) : void 0);
        const C = Gt(A);
        return (C === "path" && p === "node" || C && C !== "path") && await P.saveTo(A, { keepPartial: !!I.keepPartial }), P;
      },
      reject: (y = "REJECTED") => {
        $ || ($ = !0, this.peer.sendRaw(V.FILE_REJECT, 0, t, 0, Te(y)));
      }
    };
    this.peer.core.listenerCount("file") > 0 ? this.peer.core.emit("file", this.peer, j) : j.reject("No handler registered for file offers");
  }
  // Lê o prefixo (os primeiros `offset` bytes, já recebidos) em partes e o
  // passa pelo hash. Precisa ter exatamente `offset` bytes.
  async _hashPrefix(e, t, n) {
    const o = this.peer.core.opts.fsAdapter;
    let a = null, c = null;
    if (e instanceof Uint8Array)
      a = e.length, c = () => new ReadableStream({ start(g) {
        g.enqueue(e), g.close();
      } });
    else if (typeof Blob < "u" && e instanceof Blob)
      a = e.size, c = () => e.stream();
    else if (typeof e == "string") {
      if (!o || !o.createReadStream) throw new G("UNSUPPORTED", "A path prefix is only supported in Node");
      a = o.statSync(e).size, c = () => o.createReadStream(e);
    } else if (e && typeof e.getReader == "function")
      c = () => e;
    else if (e && typeof e.pipe == "function" && o && o.fromNodeReadable)
      c = () => o.fromNodeReadable(e);
    else
      throw new TypeError("prefix must be a Blob, Uint8Array, ReadableStream or (Node) a path / Readable");
    if (a !== null && a !== t)
      throw new RangeError(`prefix has ${a} bytes, expected exactly ${t}`);
    const p = c().getReader();
    let d = 0;
    for (; ; ) {
      const { done: g, value: w } = await p.read();
      if (g) break;
      if (d += w.length, d > t)
        throw p.cancel().catch(() => {
        }), new RangeError(`prefix has more than ${t} bytes`);
      n.update(w);
    }
    if (d !== t) throw new RangeError(`prefix has ${d} bytes, expected exactly ${t}`);
  }
  handleControl(e, t) {
    const n = this.transfers.get(t.channelId);
    if (n) {
      if (e === V.FILE_ACCEPT && n.accept) n.accept(t.payload);
      else if (e === V.FILE_REJECT && n.reject) n.reject(Hs(t.payload, "REJECTED"));
      else if (e === V.FILE_DATA && n.data) n.data(t.payload);
      else if (e === V.FILE_END && n.end) n.end(t.payload);
      else if (e === V.ACK && n.ack) n.ack();
      else if (e === V.ABORT && n.abort) {
        const { reason: o, code: a } = hr(t.payload, "ABORTED");
        n.abort(o, a);
      }
    }
  }
  destroy() {
    for (const [e, t] of this.transfers.entries())
      t.abort && t.abort("Peer closed", "PEER_CLOSED");
    this.transfers.clear();
  }
}
class Xs {
  constructor(e) {
    this.peer = e, this.streams = /* @__PURE__ */ new Map(), this.writers = /* @__PURE__ */ new Map(), this.closing = /* @__PURE__ */ new Map();
  }
  async createStream(e = {}) {
    if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
    const t = je(e), n = this.peer.nextChannelId();
    let o = 0;
    this.peer.flow.open(n), this.peer.sendRaw(V.STREAM_OPEN, 0, n, 0, t);
    const a = new WritableStream({
      write: async (c) => {
        if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
        let p = c instanceof Uint8Array ? c : new Uint8Array(c), d = 0;
        const g = this.peer.core.opts.chunkSize;
        for (; d < p.length; ) {
          if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
          const w = p.subarray(d, d + g);
          await this.peer.flow.acquire(n, w.length), this.peer.sendRaw(V.STREAM_DATA, 0, n, o++, w), d += w.length;
        }
      },
      // close() resolve quando o receptor confirmar o END (ACK).
      close: () => {
        if (this.writers.delete(n), this.peer.flow.release(n), this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
        return new Promise((c, p) => {
          const d = setTimeout(() => {
            this.closing.delete(n), p(new G("TIMEOUT", "Stream end not acknowledged"));
          }, this.peer.core.opts.messageTimeout || 3e4);
          this.closing.set(n, { resolve: c, reject: p, to: d }), this.peer.sendRaw(V.STREAM_END, nr.FIN, n, o);
        });
      },
      abort: (c) => {
        this.writers.delete(n), this.peer.flow.release(n), this.peer.sendRaw(V.ABORT, 0, n, 0, Te(c || "ABORTED"));
      }
    });
    return this.writers.set(n, a), a;
  }
  handleOpen(e) {
    const t = e.channelId, n = (c) => {
      this.peer.sendRaw(V.ABORT, 0, t, 0, Te(c || "ABORTED"));
    };
    let o;
    try {
      o = $e(e.payload);
    } catch {
      this.peer.core.emit("error", new G("PROTOCOL", "Invalid stream metadata")), n("Invalid stream metadata");
      return;
    }
    if (this.peer.core.listenerCount("stream") === 0) {
      n("No handler registered for streams");
      return;
    }
    const a = io(this.peer, t, {
      onCancel: (c) => {
        this.streams.delete(t), n(c);
      },
      onOverflow: (c) => {
        this.streams.delete(t), this.peer.sendRaw(V.ABORT, 0, t, 0, Te(c.message, c.code)), this.peer.core.emit("error", c);
      }
    });
    this.streams.set(t, a), this.peer.core.emit("stream", this.peer, a.readable, o);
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
    const t = e.channelId, { reason: n, code: o } = hr(e.payload, "Stream aborted by remote peer"), a = this.streams.get(t);
    a && (a.error(new G(o, n)), this.streams.delete(t)), this.writers.delete(t) && this.peer.flow.release(t);
    const c = this.closing.get(t);
    c && (clearTimeout(c.to), this.closing.delete(t), c.reject(new G(o, n)));
  }
  destroy() {
    for (const e of this.streams.values())
      e.error(new G("PEER_CLOSED", "Peer closed"));
    for (const e of this.closing.values())
      clearTimeout(e.to), e.reject(new G("PEER_CLOSED", "Peer closed"));
    this.streams.clear(), this.writers.clear(), this.closing.clear();
  }
}
const Zs = 32, Qs = 2500;
class ea {
  constructor(e) {
    this.peer = e, this.pendingMeta = /* @__PURE__ */ new Map(), this.activeStreams = /* @__PURE__ */ new Set(), this.waitingStreams = /* @__PURE__ */ new Map();
  }
  sendMedia(e, t = {}) {
    if (this.peer.core.opts.env === "node")
      throw new G("UNSUPPORTED", "sendMedia is only available in browsers");
    if (!e || typeof e.getTracks != "function" || typeof e.id != "string")
      throw new TypeError("sendMedia expects a MediaStream");
    if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
    const n = e.id;
    return this.peer.sendRaw(V.MEDIA_INFO, 0, 0, 0, je({
      id: n,
      meta: t
    })), this.peer.peer.addStream(e), {
      stream: e,
      stop: () => {
        e.getTracks().forEach((o) => o.stop());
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
      if (t = $e(e.payload), !t || typeof t.id != "string") throw new Error("invalid");
    } catch {
      this.peer.core.emit("error", new G("PROTOCOL", "Invalid MEDIA_INFO payload"));
      return;
    }
    if (this.waitingStreams.get(t.id)) {
      this._emit(t.id, t.meta);
      return;
    }
    this.pendingMeta.size >= Zs && this.pendingMeta.delete(this.pendingMeta.keys().next().value), this.pendingMeta.set(t.id, t.meta);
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
    const t = setTimeout(() => this._emit(e.id, { type: "unknown" }), Qs);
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
const ta = () => {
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
}, zn = (r) => new RegExp("^" + r.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$"), ra = (r, e) => {
  let t = !1;
  for (const n of String(r).split(/[\s,]+/).filter(Boolean))
    if (n.startsWith("-")) {
      if (zn(n.slice(1)).test(e)) return !1;
    } else zn(n).test(e) && (t = !0);
  return t;
};
let zt = null;
const na = () => {
  zt = ta();
}, dr = (r) => {
  const e = "peerlink:" + r;
  return (...t) => {
    if (zt === null && na(), !zt || !ra(zt, e)) return;
    const [n, ...o] = t;
    try {
      typeof n == "string" ? console.debug(`[${e}] ${n}`, ...o) : console.debug(`[${e}]`, ...t);
    } catch {
    }
  };
}, ut = (r) => typeof r == "string" ? r.slice(0, 8) : String(r), Tt = dr("peer"), Ht = 8, ia = 3e4, Vn = 15e3, oa = 64, sa = /^[0-9a-f]{32}$/, aa = /^[0-9a-f]{64}$/, ca = /^a=fingerprint:[ \t]*(\S+)[ \t]+(\S+)/im, Yn = (r) => {
  const e = r && typeof r.sdp == "string" ? r.sdp.match(ca) : null;
  return e ? (e[1] + " " + e[2]).toLowerCase() : "";
}, Kn = (r, e) => [
  Ns,
  // fixo em v2 (ver protocol.js): igual entre v2 e v3
  r.id,
  e.id,
  r.nonce,
  e.nonce,
  r.fingerprint,
  e.fingerprint
].join("|"), Me = "remote", Rt = "local", la = {
  [V.MSG]: Me,
  [V.MSG_REPLY]: Me,
  [V.FILE_OFFER]: Me,
  [V.FILE_DATA]: Me,
  [V.FILE_END]: Me,
  [V.STREAM_OPEN]: Me,
  [V.STREAM_DATA]: Me,
  [V.STREAM_END]: Me,
  [V.CREDIT]: Rt,
  [V.ACK]: Rt,
  [V.FILE_ACCEPT]: Rt,
  [V.FILE_REJECT]: Rt
}, fa = 4294967295;
class ua extends xt {
  // swarm: o Swarm por onde a conexão chegou (autenticação e peer.source).
  // Sem ele (ex.: testes), vale a sala da instância.
  constructor(e, t, n = null) {
    super(), this.core = e, this._swarm = n || e._room || null, this.peer = t, this.onListenerError = e.onListenerError, this.channel = t._channel || null, this.closed = !1, this.id = t.id || null, this.latency = 0, this.lastSeen = Fe(), this._lastTrafficSent = -1 / 0, this._lastTrafficSeen = -1 / 0, this._lastPong = -1 / 0, this._heartbeatTimer = null, this.ready = !1, this._helloReceived = !1, this.isArbiter = !1, this._channelParity = null, this._channelCounter = 0, this.protocolVersion = null, this.authenticated = !1, this._nonce = vn(16, e.opts.cryptoAdapter && e.opts.cryptoAdapter.randomBytes), this._remoteNonce = null, this._heldFrames = null, this._handshakeTimer = Xe(setTimeout(() => {
      this.ready || this.closed || (Tt("handshake não concluído em %d ms, fechando", Vn), this.close());
    }, Vn)), e._handles && e._handles.add(this), this.flow = new Us(this), this.msg = new zs(this), this.files = new Js(this), this.streams = new Xs(this), this.media = new ea(this), this._sdpTransforms = [];
    const o = typeof this.peer.sdpTransform == "function" ? this.peer.sdpTransform : (a) => a;
    this.peer.sdpTransform = (a) => this._applySdpTransforms(o(a)), typeof e.opts.sdpTransform == "function" && this.addSdpTransform(e.opts.sdpTransform), this.peer.on("data", (a) => this._onData(a)), this.peer.on("close", () => this.close()), this.peer.on("error", (a) => {
      this.close();
    }), this.peer.on("signal", (a) => {
      this.peer.connected && !this.closed && this.sendRaw(V.RENEGOTIATE, 0, 0, 0, je(a));
    }), this.peer.on("stream", (a) => {
      this.media.handleStream(a);
    }), this.peer.connected ? this._onConnect() : (this._heldFrames = [], this.peer.once("connect", () => this._onConnect()));
  }
  _onConnect() {
    if (this.closed) return;
    this.channel = this.peer._channel;
    const e = { v: xr, id: this.core.id, auth: !!this._secret() };
    e.auth && (e.nonce = this._nonce), this.sendRaw(V.HELLO, 0, 0, 0, je(e)), this._releaseFrames();
  }
  nextChannelId() {
    if (this._channelParity === null)
      throw new G("PROTOCOL", "Peer handshake not complete");
    const e = this._channelCounter;
    return this._channelCounter += 2, this._channelCounter > fa && (this._channelCounter = this._firstChannelId()), e;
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
  sendRaw(e, t, n, o, a = null) {
    if (!(this.closed || !this.peer.connected))
      try {
        this.peer.send(Ms(e, t, n, o, a)), e !== V.PING && e !== V.PONG && (this._lastTrafficSent = Fe());
      } catch {
        this.close();
      }
  }
  _onData(e) {
    if (this.closed) return;
    this.lastSeen = Fe();
    const t = e instanceof Uint8Array ? e : new Uint8Array(e);
    if (t.length > Pt + ir) {
      this.core.emit("error", new G("PROTOCOL", `Frame too large: ${t.length} bytes`));
      return;
    }
    const n = Ds(t);
    if (!n) {
      this.core.emit("error", new G("PROTOCOL", "Malformed binary frame received"));
      return;
    }
    if (n.type !== V.PING && n.type !== V.PONG && (this._lastTrafficSeen = this.lastSeen), this._heldFrames) {
      if (this._heldFrames.length >= oa) {
        this.core.emit("error", new G("PROTOCOL", "Too many frames during handshake")), this.close();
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
      const n = new G("AUTH_FAILED", `Handshake failed: ${t && t.message ? t.message : t}`);
      n.cause = t, this.core.emit("error", n), this.close();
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
      this.core.emit("error", new G("PROTOCOL", `Frame type ${e.type} received before HELLO`));
      return;
    }
    const t = la[e.type];
    if (t) {
      const n = e.channelId !== 0 && this._isLocalChannel(e.channelId), o = e.channelId !== 0 && !n;
      if (t === Rt && !n || t === Me && !o) {
        this.core.emit("error", new G("PROTOCOL", `Invalid channelId ${e.channelId} for frame type ${e.type}`));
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
      if (t = $e(e.payload), !t || typeof t != "object") throw new Error("not an object");
    } catch {
      this.core.emit("error", new G("PROTOCOL", "Invalid HELLO payload")), this.close();
      return;
    }
    const n = t.v === void 0 ? 1 : t.v;
    if (!Number.isSafeInteger(n) || n < Wn) {
      this.core.emit("error", new G(
        "PROTOCOL",
        `Incompatible peer protocol version ${n} (this peer speaks ${Wn}..${xr})`
      )), this.close();
      return;
    }
    const o = t.id;
    if (typeof o != "string" || o.length === 0 || o.length > 128) {
      this.core.emit("error", new G("PROTOCOL", "Invalid HELLO peer id")), this.close();
      return;
    }
    if (o === this.core.id) {
      this.close();
      return;
    }
    const a = !!this._secret();
    if (t.auth === !0) {
      if (!a) {
        this.core.emit("error", new G("AUTH_FAILED", "Peer requires a secret, but none is configured")), this.close();
        return;
      }
      if (typeof t.nonce != "string" || !sa.test(t.nonce)) {
        this.core.emit("error", new G("PROTOCOL", "Invalid HELLO nonce")), this.close();
        return;
      }
    } else if (a) {
      this.core.emit("error", new G("AUTH_FAILED", "Peer did not authenticate with the secret")), this.close();
      return;
    }
    if (this._helloReceived = !0, this.id = o, this.protocolVersion = Math.min(n, xr), this._channelParity = this.core.id < o ? 0 : 1, this._channelCounter = this._firstChannelId(), this.isArbiter = this.core.id < o, a) {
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
    const n = e.get(t.localCandidateId) || {}, o = e.get(t.remoteCandidateId) || {};
    return {
      type: n.candidateType === "relay" || o.candidateType === "relay" ? "relay" : "direct",
      local: n.candidateType || null,
      // host | srflx | prflx | relay
      remote: o.candidateType || null,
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
        const o = n(t, this);
        if (typeof o == "string") t = o;
        else throw new TypeError("sdpTransform must return a string");
      } catch (o) {
        this.core.onListenerError(o, "sdpTransform");
      }
    return t;
  }
  _fingerprints() {
    const e = this.peer && this.peer._pc;
    try {
      return { local: Yn(e && e.localDescription), remote: Yn(e && e.remoteDescription) };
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
    const { local: e, remote: t } = this._authParties(), n = await this.core.opts.cryptoAdapter.hmacSha256(this._secret(), Kn(e, t));
    this.sendRaw(V.AUTH, 0, 0, 0, je({ proof: n }));
  }
  _onAuth(e) {
    if (!this._secret() || !this._helloReceived || this.authenticated) {
      this.core.emit("error", new G("PROTOCOL", "Unexpected AUTH")), this.close();
      return;
    }
    let t;
    try {
      t = $e(e.payload).proof;
    } catch {
    }
    if (typeof t != "string" || !aa.test(t)) {
      this.core.emit("error", new G("PROTOCOL", "Invalid AUTH payload")), this.close();
      return;
    }
    this._holdFrames(this._verifyAuth(t));
  }
  async _verifyAuth(e) {
    const { local: t, remote: n } = this._authParties(), o = await this.core.opts.cryptoAdapter.hmacSha256(this._secret(), Kn(n, t));
    if (!this.closed) {
      if (!Ws(e, o)) {
        Tt("peer %s falhou na autenticação", ut(this.id));
        const a = new G("AUTH_FAILED", "Peer failed to prove the shared secret");
        a.peerId = this.id, this.core.emit("error", a), this.close();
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
        this.close();
        return;
      }
      t.close();
    }
    this.sendRaw(V.HELLO_ACK, 0, 0, 0), this._announce();
  }
  _onHelloAck() {
    if (!this._helloReceived || !this.authenticated || this.isArbiter || this.ready) {
      this.core.emit("error", new G("PROTOCOL", "Unexpected HELLO_ACK"));
      return;
    }
    const e = this.core.peers.get(this.id);
    e && e !== this && e.close(), this._announce();
  }
  _announce() {
    if (this.core.paused || this.core.destroyed) {
      this.close();
      return;
    }
    clearTimeout(this._handshakeTimer), this._handshakeTimer = null, this.ready = !0, this.core.peers.set(this.id, this), Tt("peer %s conectado (%s)", ut(this.id), this.isArbiter ? "árbitro" : "não árbitro"), this._startHeartbeat(), this.core.emit("peerconnect", this);
  }
  // Heartbeat: PING no canal 0; o remoto devolve PONG com o mesmo timestamp, o
  // que dá a latência (RTT). Qualquer frame recebido conta como sinal de vida;
  // sem nenhum por heartbeatTimeout, a conexão é dada como morta e fechada (o
  // ICE pode levar bem mais tempo para perceber).
  _startHeartbeat() {
    const { heartbeatInterval: e, heartbeatTimeout: t } = this.core.opts;
    e && (this.lastSeen = Fe(), this._heartbeatTimer = Xe(setInterval(() => {
      if (this.closed) return;
      const n = Fe() - this.lastSeen;
      if (n > t) {
        Tt("peer %s sem resposta há %d ms, fechando", ut(this.id), Math.round(n)), this.close();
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
    const n = Fe(), o = n - this.lastSeen;
    return this.isArbiter ? !(n - this._lastTrafficSeen < e && n - this._lastTrafficSent < e) : o > 1.5 * e || n - this._lastPong > ia;
  }
  _sendPing() {
    const e = new Uint8Array(Ht);
    new DataView(e.buffer).setFloat64(0, Fe(), !1), this.sendRaw(V.PING, 0, 0, 0, e);
  }
  _onPong(e) {
    if (!e || e.byteLength !== Ht) return;
    const t = new DataView(e.buffer, e.byteOffset, Ht).getFloat64(0, !1), n = Fe() - t;
    !Number.isFinite(n) || n < 0 || n > 10 * 60 * 1e3 || (this.latency = Math.round(n), this._lastPong = Fe());
  }
  isAlive() {
    if (this.closed || !this.peer.connected) return !1;
    const { heartbeatInterval: e, heartbeatTimeout: t } = this.core.opts;
    return !e || Fe() - this.lastSeen <= t;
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
      e.payload && e.payload.byteLength === Ht && this.sendRaw(V.PONG, 0, 0, 0, e.payload);
    else if (e.type === V.PONG)
      this._onPong(e.payload);
    else if (e.type === V.RENEGOTIATE) {
      let t;
      try {
        t = $e(e.payload);
      } catch {
        this.core.emit("error", new G("PROTOCOL", "Invalid RENEGOTIATE payload"));
        return;
      }
      try {
        this.peer.signal(t);
      } catch (n) {
        const o = new G("PROTOCOL", `Renegotiation failed: ${n && n.message ? n.message : n}`);
        o.cause = n, this.core.emit("error", o);
      }
    } else
      this.core.emit("error", new G("PROTOCOL", `Unknown frame type: ${e.type}`));
  }
  close() {
    if (this.closed) return;
    this.closed = !0, clearInterval(this._heartbeatTimer), this._heartbeatTimer = null, clearTimeout(this._handshakeTimer), this._handshakeTimer = null, this._heldFrames = null, this.core._handles && this.core._handles.delete(this);
    let e = !1;
    this.id && this.core.peers.get(this.id) === this && (this.core.peers.delete(this.id), e = !0), this.ready && Tt("peer %s fechado", ut(this.id)), this.flow.destroy(), this.msg.destroy(), this.files.destroy(), this.streams.destroy(), this.media.destroy();
    try {
      this.peer.destroy();
    } catch {
    }
    this.emit("close"), this.ready && this.core.emit("peerclose", this), e && typeof this.core._onPeerRemoved == "function" && this.core._onPeerRemoved(this);
  }
}
var Ce = typeof globalThis < "u" ? globalThis : typeof window < "u" ? window : typeof global < "u" ? global : typeof self < "u" ? self : {};
function so(r) {
  return r && r.__esModule && Object.prototype.hasOwnProperty.call(r, "default") ? r.default : r;
}
function ha(r) {
  if (r.__esModule) return r;
  var e = r.default;
  if (typeof e == "function") {
    var t = function n() {
      return this instanceof n ? Reflect.construct(e, arguments, this.constructor) : e.apply(this, arguments);
    };
    t.prototype = e.prototype;
  } else t = {};
  return Object.defineProperty(t, "__esModule", { value: !0 }), Object.keys(r).forEach(function(n) {
    var o = Object.getOwnPropertyDescriptor(r, n);
    Object.defineProperty(t, n, o.get ? o : {
      enumerable: !0,
      get: function() {
        return r[n];
      }
    });
  }), t;
}
var pr = { exports: {} };
function da(r) {
  return r && r.__esModule && Object.prototype.hasOwnProperty.call(r, "default") ? r.default : r;
}
var ao = { exports: {} }, be = ao.exports = {}, Le, Be;
function on() {
  throw new Error("setTimeout has not been defined");
}
function sn() {
  throw new Error("clearTimeout has not been defined");
}
(function() {
  try {
    typeof setTimeout == "function" ? Le = setTimeout : Le = on;
  } catch {
    Le = on;
  }
  try {
    typeof clearTimeout == "function" ? Be = clearTimeout : Be = sn;
  } catch {
    Be = sn;
  }
})();
function co(r) {
  if (Le === setTimeout)
    return setTimeout(r, 0);
  if ((Le === on || !Le) && setTimeout)
    return Le = setTimeout, setTimeout(r, 0);
  try {
    return Le(r, 0);
  } catch {
    try {
      return Le.call(null, r, 0);
    } catch {
      return Le.call(this, r, 0);
    }
  }
}
function pa(r) {
  if (Be === clearTimeout)
    return clearTimeout(r);
  if ((Be === sn || !Be) && clearTimeout)
    return Be = clearTimeout, clearTimeout(r);
  try {
    return Be(r);
  } catch {
    try {
      return Be.call(null, r);
    } catch {
      return Be.call(this, r);
    }
  }
}
var Ue = [], dt = !1, Je, Vt = -1;
function ya() {
  !dt || !Je || (dt = !1, Je.length ? Ue = Je.concat(Ue) : Vt = -1, Ue.length && lo());
}
function lo() {
  if (!dt) {
    var r = co(ya);
    dt = !0;
    for (var e = Ue.length; e; ) {
      for (Je = Ue, Ue = []; ++Vt < e; )
        Je && Je[Vt].run();
      Vt = -1, e = Ue.length;
    }
    Je = null, dt = !1, pa(r);
  }
}
be.nextTick = function(r) {
  var e = new Array(arguments.length - 1);
  if (arguments.length > 1)
    for (var t = 1; t < arguments.length; t++)
      e[t - 1] = arguments[t];
  Ue.push(new fo(r, e)), Ue.length === 1 && !dt && co(lo);
};
function fo(r, e) {
  this.fun = r, this.array = e;
}
fo.prototype.run = function() {
  this.fun.apply(null, this.array);
};
be.title = "browser";
be.browser = !0;
be.env = {};
be.argv = [];
be.version = "";
be.versions = {};
function We() {
}
be.on = We;
be.addListener = We;
be.once = We;
be.off = We;
be.removeListener = We;
be.removeAllListeners = We;
be.emit = We;
be.prependListener = We;
be.prependOnceListener = We;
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
var ga = ao.exports;
const ee = /* @__PURE__ */ da(ga);
var Qe = {};
(function(r) {
  Object.defineProperties(r, { __esModule: { value: !0 }, [Symbol.toStringTag]: { value: "Module" } });
  var e = {}, t = {};
  t.byteLength = w, t.toByteArray = O, t.fromByteArray = $;
  for (var n = [], o = [], a = typeof Uint8Array < "u" ? Uint8Array : Array, c = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", p = 0, d = c.length; p < d; ++p)
    n[p] = c[p], o[c.charCodeAt(p)] = p;
  o[45] = 62, o[95] = 63;
  function g(v) {
    var A = v.length;
    if (A % 4 > 0)
      throw new Error("Invalid string. Length must be a multiple of 4");
    var I = v.indexOf("=");
    I === -1 && (I = A);
    var T = I === A ? 0 : 4 - I % 4;
    return [I, T];
  }
  function w(v) {
    var A = g(v), I = A[0], T = A[1];
    return (I + T) * 3 / 4 - T;
  }
  function S(v, A, I) {
    return (A + I) * 3 / 4 - I;
  }
  function O(v) {
    var A, I = g(v), T = I[0], B = I[1], C = new a(S(v, T, B)), D = 0, U = B > 0 ? T - 4 : T, Y;
    for (Y = 0; Y < U; Y += 4)
      A = o[v.charCodeAt(Y)] << 18 | o[v.charCodeAt(Y + 1)] << 12 | o[v.charCodeAt(Y + 2)] << 6 | o[v.charCodeAt(Y + 3)], C[D++] = A >> 16 & 255, C[D++] = A >> 8 & 255, C[D++] = A & 255;
    return B === 2 && (A = o[v.charCodeAt(Y)] << 2 | o[v.charCodeAt(Y + 1)] >> 4, C[D++] = A & 255), B === 1 && (A = o[v.charCodeAt(Y)] << 10 | o[v.charCodeAt(Y + 1)] << 4 | o[v.charCodeAt(Y + 2)] >> 2, C[D++] = A >> 8 & 255, C[D++] = A & 255), C;
  }
  function N(v) {
    return n[v >> 18 & 63] + n[v >> 12 & 63] + n[v >> 6 & 63] + n[v & 63];
  }
  function P(v, A, I) {
    for (var T, B = [], C = A; C < I; C += 3)
      T = (v[C] << 16 & 16711680) + (v[C + 1] << 8 & 65280) + (v[C + 2] & 255), B.push(N(T));
    return B.join("");
  }
  function $(v) {
    for (var A, I = v.length, T = I % 3, B = [], C = 16383, D = 0, U = I - T; D < U; D += C)
      B.push(P(v, D, D + C > U ? U : D + C));
    return T === 1 ? (A = v[I - 1], B.push(
      n[A >> 2] + n[A << 4 & 63] + "=="
    )) : T === 2 && (A = (v[I - 2] << 8) + v[I - 1], B.push(
      n[A >> 10] + n[A >> 4 & 63] + n[A << 2 & 63] + "="
    )), B.join("");
  }
  var j = {};
  /*! ieee754. BSD-3-Clause License. Feross Aboukhadijeh <https://feross.org/opensource> */
  j.read = function(v, A, I, T, B) {
    var C, D, U = B * 8 - T - 1, Y = (1 << U) - 1, X = Y >> 1, E = -7, Z = I ? B - 1 : 0, te = I ? -1 : 1, oe = v[A + Z];
    for (Z += te, C = oe & (1 << -E) - 1, oe >>= -E, E += U; E > 0; C = C * 256 + v[A + Z], Z += te, E -= 8)
      ;
    for (D = C & (1 << -E) - 1, C >>= -E, E += T; E > 0; D = D * 256 + v[A + Z], Z += te, E -= 8)
      ;
    if (C === 0)
      C = 1 - X;
    else {
      if (C === Y)
        return D ? NaN : (oe ? -1 : 1) * (1 / 0);
      D = D + Math.pow(2, T), C = C - X;
    }
    return (oe ? -1 : 1) * D * Math.pow(2, C - T);
  }, j.write = function(v, A, I, T, B, C) {
    var D, U, Y, X = C * 8 - B - 1, E = (1 << X) - 1, Z = E >> 1, te = B === 23 ? Math.pow(2, -24) - Math.pow(2, -77) : 0, oe = T ? 0 : C - 1, de = T ? 1 : -1, ye = A < 0 || A === 0 && 1 / A < 0 ? 1 : 0;
    for (A = Math.abs(A), isNaN(A) || A === 1 / 0 ? (U = isNaN(A) ? 1 : 0, D = E) : (D = Math.floor(Math.log(A) / Math.LN2), A * (Y = Math.pow(2, -D)) < 1 && (D--, Y *= 2), D + Z >= 1 ? A += te / Y : A += te * Math.pow(2, 1 - Z), A * Y >= 2 && (D++, Y /= 2), D + Z >= E ? (U = 0, D = E) : D + Z >= 1 ? (U = (A * Y - 1) * Math.pow(2, B), D = D + Z) : (U = A * Math.pow(2, Z - 1) * Math.pow(2, B), D = 0)); B >= 8; v[I + oe] = U & 255, oe += de, U /= 256, B -= 8)
      ;
    for (D = D << B | U, X += B; X > 0; v[I + oe] = D & 255, oe += de, D /= 256, X -= 8)
      ;
    v[I + oe - de] |= ye * 128;
  };
  /*!
   * The buffer module from node.js, for the browser.
   *
   * @author   Feross Aboukhadijeh <https://feross.org>
   * @license  MIT
   */
  (function(v) {
    const A = t, I = j, T = typeof Symbol == "function" && typeof Symbol.for == "function" ? Symbol.for("nodejs.util.inspect.custom") : null;
    v.Buffer = E, v.SlowBuffer = L, v.INSPECT_MAX_BYTES = 50;
    const B = 2147483647;
    v.kMaxLength = B;
    const { Uint8Array: C, ArrayBuffer: D, SharedArrayBuffer: U } = globalThis;
    E.TYPED_ARRAY_SUPPORT = Y(), !E.TYPED_ARRAY_SUPPORT && typeof console < "u" && typeof console.error == "function" && console.error(
      "This browser lacks typed array (Uint8Array) support which is required by `buffer` v5.x. Use `buffer` v4.x if you require old browser support."
    );
    function Y() {
      try {
        const l = new C(1), i = { foo: function() {
          return 42;
        } };
        return Object.setPrototypeOf(i, C.prototype), Object.setPrototypeOf(l, i), l.foo() === 42;
      } catch {
        return !1;
      }
    }
    Object.defineProperty(E.prototype, "parent", {
      enumerable: !0,
      get: function() {
        if (E.isBuffer(this))
          return this.buffer;
      }
    }), Object.defineProperty(E.prototype, "offset", {
      enumerable: !0,
      get: function() {
        if (E.isBuffer(this))
          return this.byteOffset;
      }
    });
    function X(l) {
      if (l > B)
        throw new RangeError('The value "' + l + '" is invalid for option "size"');
      const i = new C(l);
      return Object.setPrototypeOf(i, E.prototype), i;
    }
    function E(l, i, s) {
      if (typeof l == "number") {
        if (typeof i == "string")
          throw new TypeError(
            'The "string" argument must be of type string. Received type number'
          );
        return de(l);
      }
      return Z(l, i, s);
    }
    E.poolSize = 8192;
    function Z(l, i, s) {
      if (typeof l == "string")
        return ye(l, i);
      if (D.isView(l))
        return he(l);
      if (l == null)
        throw new TypeError(
          "The first argument must be one of type string, Buffer, ArrayBuffer, Array, or Array-like Object. Received type " + typeof l
        );
      if (xe(l, D) || l && xe(l.buffer, D) || typeof U < "u" && (xe(l, U) || l && xe(l.buffer, U)))
        return me(l, i, s);
      if (typeof l == "number")
        throw new TypeError(
          'The "value" argument must not be of type number. Received type number'
        );
      const u = l.valueOf && l.valueOf();
      if (u != null && u !== l)
        return E.from(u, i, s);
      const m = Se(l);
      if (m) return m;
      if (typeof Symbol < "u" && Symbol.toPrimitive != null && typeof l[Symbol.toPrimitive] == "function")
        return E.from(l[Symbol.toPrimitive]("string"), i, s);
      throw new TypeError(
        "The first argument must be one of type string, Buffer, ArrayBuffer, Array, or Array-like Object. Received type " + typeof l
      );
    }
    E.from = function(l, i, s) {
      return Z(l, i, s);
    }, Object.setPrototypeOf(E.prototype, C.prototype), Object.setPrototypeOf(E, C);
    function te(l) {
      if (typeof l != "number")
        throw new TypeError('"size" argument must be of type number');
      if (l < 0)
        throw new RangeError('The value "' + l + '" is invalid for option "size"');
    }
    function oe(l, i, s) {
      return te(l), l <= 0 ? X(l) : i !== void 0 ? typeof s == "string" ? X(l).fill(i, s) : X(l).fill(i) : X(l);
    }
    E.alloc = function(l, i, s) {
      return oe(l, i, s);
    };
    function de(l) {
      return te(l), X(l < 0 ? 0 : R(l) | 0);
    }
    E.allocUnsafe = function(l) {
      return de(l);
    }, E.allocUnsafeSlow = function(l) {
      return de(l);
    };
    function ye(l, i) {
      if ((typeof i != "string" || i === "") && (i = "utf8"), !E.isEncoding(i))
        throw new TypeError("Unknown encoding: " + i);
      const s = W(l, i) | 0;
      let u = X(s);
      const m = u.write(l, i);
      return m !== s && (u = u.slice(0, m)), u;
    }
    function ue(l) {
      const i = l.length < 0 ? 0 : R(l.length) | 0, s = X(i);
      for (let u = 0; u < i; u += 1)
        s[u] = l[u] & 255;
      return s;
    }
    function he(l) {
      if (xe(l, C)) {
        const i = new C(l);
        return me(i.buffer, i.byteOffset, i.byteLength);
      }
      return ue(l);
    }
    function me(l, i, s) {
      if (i < 0 || l.byteLength < i)
        throw new RangeError('"offset" is outside of buffer bounds');
      if (l.byteLength < i + (s || 0))
        throw new RangeError('"length" is outside of buffer bounds');
      let u;
      return i === void 0 && s === void 0 ? u = new C(l) : s === void 0 ? u = new C(l, i) : u = new C(l, i, s), Object.setPrototypeOf(u, E.prototype), u;
    }
    function Se(l) {
      if (E.isBuffer(l)) {
        const i = R(l.length) | 0, s = X(i);
        return s.length === 0 || l.copy(s, 0, 0, i), s;
      }
      if (l.length !== void 0)
        return typeof l.length != "number" || Or(l.length) ? X(0) : ue(l);
      if (l.type === "Buffer" && Array.isArray(l.data))
        return ue(l.data);
    }
    function R(l) {
      if (l >= B)
        throw new RangeError("Attempt to allocate Buffer larger than maximum size: 0x" + B.toString(16) + " bytes");
      return l | 0;
    }
    function L(l) {
      return +l != l && (l = 0), E.alloc(+l);
    }
    E.isBuffer = function(i) {
      return i != null && i._isBuffer === !0 && i !== E.prototype;
    }, E.compare = function(i, s) {
      if (xe(i, C) && (i = E.from(i, i.offset, i.byteLength)), xe(s, C) && (s = E.from(s, s.offset, s.byteLength)), !E.isBuffer(i) || !E.isBuffer(s))
        throw new TypeError(
          'The "buf1", "buf2" arguments must be one of type Buffer or Uint8Array'
        );
      if (i === s) return 0;
      let u = i.length, m = s.length;
      for (let x = 0, k = Math.min(u, m); x < k; ++x)
        if (i[x] !== s[x]) {
          u = i[x], m = s[x];
          break;
        }
      return u < m ? -1 : m < u ? 1 : 0;
    }, E.isEncoding = function(i) {
      switch (String(i).toLowerCase()) {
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
    }, E.concat = function(i, s) {
      if (!Array.isArray(i))
        throw new TypeError('"list" argument must be an Array of Buffers');
      if (i.length === 0)
        return E.alloc(0);
      let u;
      if (s === void 0)
        for (s = 0, u = 0; u < i.length; ++u)
          s += i[u].length;
      const m = E.allocUnsafe(s);
      let x = 0;
      for (u = 0; u < i.length; ++u) {
        let k = i[u];
        if (xe(k, C))
          x + k.length > m.length ? (E.isBuffer(k) || (k = E.from(k)), k.copy(m, x)) : C.prototype.set.call(
            m,
            k,
            x
          );
        else if (E.isBuffer(k))
          k.copy(m, x);
        else
          throw new TypeError('"list" argument must be an Array of Buffers');
        x += k.length;
      }
      return m;
    };
    function W(l, i) {
      if (E.isBuffer(l))
        return l.length;
      if (D.isView(l) || xe(l, D))
        return l.byteLength;
      if (typeof l != "string")
        throw new TypeError(
          'The "string" argument must be one of type string, Buffer, or ArrayBuffer. Received type ' + typeof l
        );
      const s = l.length, u = arguments.length > 2 && arguments[2] === !0;
      if (!u && s === 0) return 0;
      let m = !1;
      for (; ; )
        switch (i) {
          case "ascii":
          case "latin1":
          case "binary":
            return s;
          case "utf8":
          case "utf-8":
            return Rr(l).length;
          case "ucs2":
          case "ucs-2":
          case "utf16le":
          case "utf-16le":
            return s * 2;
          case "hex":
            return s >>> 1;
          case "base64":
            return Dn(l).length;
          default:
            if (m)
              return u ? -1 : Rr(l).length;
            i = ("" + i).toLowerCase(), m = !0;
        }
    }
    E.byteLength = W;
    function J(l, i, s) {
      let u = !1;
      if ((i === void 0 || i < 0) && (i = 0), i > this.length || ((s === void 0 || s > this.length) && (s = this.length), s <= 0) || (s >>>= 0, i >>>= 0, s <= i))
        return "";
      for (l || (l = "utf8"); ; )
        switch (l) {
          case "hex":
            return tt(this, i, s);
          case "utf8":
          case "utf-8":
            return ae(this, i, s);
          case "ascii":
            return Ie(this, i, s);
          case "latin1":
          case "binary":
            return M(this, i, s);
          case "base64":
            return z(this, i, s);
          case "ucs2":
          case "ucs-2":
          case "utf16le":
          case "utf-16le":
            return Ut(this, i, s);
          default:
            if (u) throw new TypeError("Unknown encoding: " + l);
            l = (l + "").toLowerCase(), u = !0;
        }
    }
    E.prototype._isBuffer = !0;
    function _(l, i, s) {
      const u = l[i];
      l[i] = l[s], l[s] = u;
    }
    E.prototype.swap16 = function() {
      const i = this.length;
      if (i % 2 !== 0)
        throw new RangeError("Buffer size must be a multiple of 16-bits");
      for (let s = 0; s < i; s += 2)
        _(this, s, s + 1);
      return this;
    }, E.prototype.swap32 = function() {
      const i = this.length;
      if (i % 4 !== 0)
        throw new RangeError("Buffer size must be a multiple of 32-bits");
      for (let s = 0; s < i; s += 4)
        _(this, s, s + 3), _(this, s + 1, s + 2);
      return this;
    }, E.prototype.swap64 = function() {
      const i = this.length;
      if (i % 8 !== 0)
        throw new RangeError("Buffer size must be a multiple of 64-bits");
      for (let s = 0; s < i; s += 8)
        _(this, s, s + 7), _(this, s + 1, s + 6), _(this, s + 2, s + 5), _(this, s + 3, s + 4);
      return this;
    }, E.prototype.toString = function() {
      const i = this.length;
      return i === 0 ? "" : arguments.length === 0 ? ae(this, 0, i) : J.apply(this, arguments);
    }, E.prototype.toLocaleString = E.prototype.toString, E.prototype.equals = function(i) {
      if (!E.isBuffer(i)) throw new TypeError("Argument must be a Buffer");
      return this === i ? !0 : E.compare(this, i) === 0;
    }, E.prototype.inspect = function() {
      let i = "";
      const s = v.INSPECT_MAX_BYTES;
      return i = this.toString("hex", 0, s).replace(/(.{2})/g, "$1 ").trim(), this.length > s && (i += " ... "), "<Buffer " + i + ">";
    }, T && (E.prototype[T] = E.prototype.inspect), E.prototype.compare = function(i, s, u, m, x) {
      if (xe(i, C) && (i = E.from(i, i.offset, i.byteLength)), !E.isBuffer(i))
        throw new TypeError(
          'The "target" argument must be one of type Buffer or Uint8Array. Received type ' + typeof i
        );
      if (s === void 0 && (s = 0), u === void 0 && (u = i ? i.length : 0), m === void 0 && (m = 0), x === void 0 && (x = this.length), s < 0 || u > i.length || m < 0 || x > this.length)
        throw new RangeError("out of range index");
      if (m >= x && s >= u)
        return 0;
      if (m >= x)
        return -1;
      if (s >= u)
        return 1;
      if (s >>>= 0, u >>>= 0, m >>>= 0, x >>>= 0, this === i) return 0;
      let k = x - m, re = u - s;
      const ge = Math.min(k, re), pe = this.slice(m, x), we = i.slice(s, u);
      for (let fe = 0; fe < ge; ++fe)
        if (pe[fe] !== we[fe]) {
          k = pe[fe], re = we[fe];
          break;
        }
      return k < re ? -1 : re < k ? 1 : 0;
    };
    function b(l, i, s, u, m) {
      if (l.length === 0) return -1;
      if (typeof s == "string" ? (u = s, s = 0) : s > 2147483647 ? s = 2147483647 : s < -2147483648 && (s = -2147483648), s = +s, Or(s) && (s = m ? 0 : l.length - 1), s < 0 && (s = l.length + s), s >= l.length) {
        if (m) return -1;
        s = l.length - 1;
      } else if (s < 0)
        if (m) s = 0;
        else return -1;
      if (typeof i == "string" && (i = E.from(i, u)), E.isBuffer(i))
        return i.length === 0 ? -1 : F(l, i, s, u, m);
      if (typeof i == "number")
        return i = i & 255, typeof C.prototype.indexOf == "function" ? m ? C.prototype.indexOf.call(l, i, s) : C.prototype.lastIndexOf.call(l, i, s) : F(l, [i], s, u, m);
      throw new TypeError("val must be string, number or Buffer");
    }
    function F(l, i, s, u, m) {
      let x = 1, k = l.length, re = i.length;
      if (u !== void 0 && (u = String(u).toLowerCase(), u === "ucs2" || u === "ucs-2" || u === "utf16le" || u === "utf-16le")) {
        if (l.length < 2 || i.length < 2)
          return -1;
        x = 2, k /= 2, re /= 2, s /= 2;
      }
      function ge(we, fe) {
        return x === 1 ? we[fe] : we.readUInt16BE(fe * x);
      }
      let pe;
      if (m) {
        let we = -1;
        for (pe = s; pe < k; pe++)
          if (ge(l, pe) === ge(i, we === -1 ? 0 : pe - we)) {
            if (we === -1 && (we = pe), pe - we + 1 === re) return we * x;
          } else
            we !== -1 && (pe -= pe - we), we = -1;
      } else
        for (s + re > k && (s = k - re), pe = s; pe >= 0; pe--) {
          let we = !0;
          for (let fe = 0; fe < re; fe++)
            if (ge(l, pe + fe) !== ge(i, fe)) {
              we = !1;
              break;
            }
          if (we) return pe;
        }
      return -1;
    }
    E.prototype.includes = function(i, s, u) {
      return this.indexOf(i, s, u) !== -1;
    }, E.prototype.indexOf = function(i, s, u) {
      return b(this, i, s, u, !0);
    }, E.prototype.lastIndexOf = function(i, s, u) {
      return b(this, i, s, u, !1);
    };
    function q(l, i, s, u) {
      s = Number(s) || 0;
      const m = l.length - s;
      u ? (u = Number(u), u > m && (u = m)) : u = m;
      const x = i.length;
      u > x / 2 && (u = x / 2);
      let k;
      for (k = 0; k < u; ++k) {
        const re = parseInt(i.substr(k * 2, 2), 16);
        if (Or(re)) return k;
        l[s + k] = re;
      }
      return k;
    }
    function K(l, i, s, u) {
      return jt(Rr(i, l.length - s), l, s, u);
    }
    function f(l, i, s, u) {
      return jt(ds(i), l, s, u);
    }
    function h(l, i, s, u) {
      return jt(Dn(i), l, s, u);
    }
    function H(l, i, s, u) {
      return jt(ps(i, l.length - s), l, s, u);
    }
    E.prototype.write = function(i, s, u, m) {
      if (s === void 0)
        m = "utf8", u = this.length, s = 0;
      else if (u === void 0 && typeof s == "string")
        m = s, u = this.length, s = 0;
      else if (isFinite(s))
        s = s >>> 0, isFinite(u) ? (u = u >>> 0, m === void 0 && (m = "utf8")) : (m = u, u = void 0);
      else
        throw new Error(
          "Buffer.write(string, encoding, offset[, length]) is no longer supported"
        );
      const x = this.length - s;
      if ((u === void 0 || u > x) && (u = x), i.length > 0 && (u < 0 || s < 0) || s > this.length)
        throw new RangeError("Attempt to write outside buffer bounds");
      m || (m = "utf8");
      let k = !1;
      for (; ; )
        switch (m) {
          case "hex":
            return q(this, i, s, u);
          case "utf8":
          case "utf-8":
            return K(this, i, s, u);
          case "ascii":
          case "latin1":
          case "binary":
            return f(this, i, s, u);
          case "base64":
            return h(this, i, s, u);
          case "ucs2":
          case "ucs-2":
          case "utf16le":
          case "utf-16le":
            return H(this, i, s, u);
          default:
            if (k) throw new TypeError("Unknown encoding: " + m);
            m = ("" + m).toLowerCase(), k = !0;
        }
    }, E.prototype.toJSON = function() {
      return {
        type: "Buffer",
        data: Array.prototype.slice.call(this._arr || this, 0)
      };
    };
    function z(l, i, s) {
      return i === 0 && s === l.length ? A.fromByteArray(l) : A.fromByteArray(l.slice(i, s));
    }
    function ae(l, i, s) {
      s = Math.min(l.length, s);
      const u = [];
      let m = i;
      for (; m < s; ) {
        const x = l[m];
        let k = null, re = x > 239 ? 4 : x > 223 ? 3 : x > 191 ? 2 : 1;
        if (m + re <= s) {
          let ge, pe, we, fe;
          switch (re) {
            case 1:
              x < 128 && (k = x);
              break;
            case 2:
              ge = l[m + 1], (ge & 192) === 128 && (fe = (x & 31) << 6 | ge & 63, fe > 127 && (k = fe));
              break;
            case 3:
              ge = l[m + 1], pe = l[m + 2], (ge & 192) === 128 && (pe & 192) === 128 && (fe = (x & 15) << 12 | (ge & 63) << 6 | pe & 63, fe > 2047 && (fe < 55296 || fe > 57343) && (k = fe));
              break;
            case 4:
              ge = l[m + 1], pe = l[m + 2], we = l[m + 3], (ge & 192) === 128 && (pe & 192) === 128 && (we & 192) === 128 && (fe = (x & 15) << 18 | (ge & 63) << 12 | (pe & 63) << 6 | we & 63, fe > 65535 && fe < 1114112 && (k = fe));
          }
        }
        k === null ? (k = 65533, re = 1) : k > 65535 && (k -= 65536, u.push(k >>> 10 & 1023 | 55296), k = 56320 | k & 1023), u.push(k), m += re;
      }
      return ce(u);
    }
    const Q = 4096;
    function ce(l) {
      const i = l.length;
      if (i <= Q)
        return String.fromCharCode.apply(String, l);
      let s = "", u = 0;
      for (; u < i; )
        s += String.fromCharCode.apply(
          String,
          l.slice(u, u += Q)
        );
      return s;
    }
    function Ie(l, i, s) {
      let u = "";
      s = Math.min(l.length, s);
      for (let m = i; m < s; ++m)
        u += String.fromCharCode(l[m] & 127);
      return u;
    }
    function M(l, i, s) {
      let u = "";
      s = Math.min(l.length, s);
      for (let m = i; m < s; ++m)
        u += String.fromCharCode(l[m]);
      return u;
    }
    function tt(l, i, s) {
      const u = l.length;
      (!i || i < 0) && (i = 0), (!s || s < 0 || s > u) && (s = u);
      let m = "";
      for (let x = i; x < s; ++x)
        m += ys[l[x]];
      return m;
    }
    function Ut(l, i, s) {
      const u = l.slice(i, s);
      let m = "";
      for (let x = 0; x < u.length - 1; x += 2)
        m += String.fromCharCode(u[x] + u[x + 1] * 256);
      return m;
    }
    E.prototype.slice = function(i, s) {
      const u = this.length;
      i = ~~i, s = s === void 0 ? u : ~~s, i < 0 ? (i += u, i < 0 && (i = 0)) : i > u && (i = u), s < 0 ? (s += u, s < 0 && (s = 0)) : s > u && (s = u), s < i && (s = i);
      const m = this.subarray(i, s);
      return Object.setPrototypeOf(m, E.prototype), m;
    };
    function _e(l, i, s) {
      if (l % 1 !== 0 || l < 0) throw new RangeError("offset is not uint");
      if (l + i > s) throw new RangeError("Trying to access beyond buffer length");
    }
    E.prototype.readUintLE = E.prototype.readUIntLE = function(i, s, u) {
      i = i >>> 0, s = s >>> 0, u || _e(i, s, this.length);
      let m = this[i], x = 1, k = 0;
      for (; ++k < s && (x *= 256); )
        m += this[i + k] * x;
      return m;
    }, E.prototype.readUintBE = E.prototype.readUIntBE = function(i, s, u) {
      i = i >>> 0, s = s >>> 0, u || _e(i, s, this.length);
      let m = this[i + --s], x = 1;
      for (; s > 0 && (x *= 256); )
        m += this[i + --s] * x;
      return m;
    }, E.prototype.readUint8 = E.prototype.readUInt8 = function(i, s) {
      return i = i >>> 0, s || _e(i, 1, this.length), this[i];
    }, E.prototype.readUint16LE = E.prototype.readUInt16LE = function(i, s) {
      return i = i >>> 0, s || _e(i, 2, this.length), this[i] | this[i + 1] << 8;
    }, E.prototype.readUint16BE = E.prototype.readUInt16BE = function(i, s) {
      return i = i >>> 0, s || _e(i, 2, this.length), this[i] << 8 | this[i + 1];
    }, E.prototype.readUint32LE = E.prototype.readUInt32LE = function(i, s) {
      return i = i >>> 0, s || _e(i, 4, this.length), (this[i] | this[i + 1] << 8 | this[i + 2] << 16) + this[i + 3] * 16777216;
    }, E.prototype.readUint32BE = E.prototype.readUInt32BE = function(i, s) {
      return i = i >>> 0, s || _e(i, 4, this.length), this[i] * 16777216 + (this[i + 1] << 16 | this[i + 2] << 8 | this[i + 3]);
    }, E.prototype.readBigUInt64LE = Ge(function(i) {
      i = i >>> 0, ot(i, "offset");
      const s = this[i], u = this[i + 7];
      (s === void 0 || u === void 0) && vt(i, this.length - 8);
      const m = s + this[++i] * 2 ** 8 + this[++i] * 2 ** 16 + this[++i] * 2 ** 24, x = this[++i] + this[++i] * 2 ** 8 + this[++i] * 2 ** 16 + u * 2 ** 24;
      return BigInt(m) + (BigInt(x) << BigInt(32));
    }), E.prototype.readBigUInt64BE = Ge(function(i) {
      i = i >>> 0, ot(i, "offset");
      const s = this[i], u = this[i + 7];
      (s === void 0 || u === void 0) && vt(i, this.length - 8);
      const m = s * 2 ** 24 + this[++i] * 2 ** 16 + this[++i] * 2 ** 8 + this[++i], x = this[++i] * 2 ** 24 + this[++i] * 2 ** 16 + this[++i] * 2 ** 8 + u;
      return (BigInt(m) << BigInt(32)) + BigInt(x);
    }), E.prototype.readIntLE = function(i, s, u) {
      i = i >>> 0, s = s >>> 0, u || _e(i, s, this.length);
      let m = this[i], x = 1, k = 0;
      for (; ++k < s && (x *= 256); )
        m += this[i + k] * x;
      return x *= 128, m >= x && (m -= Math.pow(2, 8 * s)), m;
    }, E.prototype.readIntBE = function(i, s, u) {
      i = i >>> 0, s = s >>> 0, u || _e(i, s, this.length);
      let m = s, x = 1, k = this[i + --m];
      for (; m > 0 && (x *= 256); )
        k += this[i + --m] * x;
      return x *= 128, k >= x && (k -= Math.pow(2, 8 * s)), k;
    }, E.prototype.readInt8 = function(i, s) {
      return i = i >>> 0, s || _e(i, 1, this.length), this[i] & 128 ? (255 - this[i] + 1) * -1 : this[i];
    }, E.prototype.readInt16LE = function(i, s) {
      i = i >>> 0, s || _e(i, 2, this.length);
      const u = this[i] | this[i + 1] << 8;
      return u & 32768 ? u | 4294901760 : u;
    }, E.prototype.readInt16BE = function(i, s) {
      i = i >>> 0, s || _e(i, 2, this.length);
      const u = this[i + 1] | this[i] << 8;
      return u & 32768 ? u | 4294901760 : u;
    }, E.prototype.readInt32LE = function(i, s) {
      return i = i >>> 0, s || _e(i, 4, this.length), this[i] | this[i + 1] << 8 | this[i + 2] << 16 | this[i + 3] << 24;
    }, E.prototype.readInt32BE = function(i, s) {
      return i = i >>> 0, s || _e(i, 4, this.length), this[i] << 24 | this[i + 1] << 16 | this[i + 2] << 8 | this[i + 3];
    }, E.prototype.readBigInt64LE = Ge(function(i) {
      i = i >>> 0, ot(i, "offset");
      const s = this[i], u = this[i + 7];
      (s === void 0 || u === void 0) && vt(i, this.length - 8);
      const m = this[i + 4] + this[i + 5] * 2 ** 8 + this[i + 6] * 2 ** 16 + (u << 24);
      return (BigInt(m) << BigInt(32)) + BigInt(s + this[++i] * 2 ** 8 + this[++i] * 2 ** 16 + this[++i] * 2 ** 24);
    }), E.prototype.readBigInt64BE = Ge(function(i) {
      i = i >>> 0, ot(i, "offset");
      const s = this[i], u = this[i + 7];
      (s === void 0 || u === void 0) && vt(i, this.length - 8);
      const m = (s << 24) + // Overflow
      this[++i] * 2 ** 16 + this[++i] * 2 ** 8 + this[++i];
      return (BigInt(m) << BigInt(32)) + BigInt(this[++i] * 2 ** 24 + this[++i] * 2 ** 16 + this[++i] * 2 ** 8 + u);
    }), E.prototype.readFloatLE = function(i, s) {
      return i = i >>> 0, s || _e(i, 4, this.length), I.read(this, i, !0, 23, 4);
    }, E.prototype.readFloatBE = function(i, s) {
      return i = i >>> 0, s || _e(i, 4, this.length), I.read(this, i, !1, 23, 4);
    }, E.prototype.readDoubleLE = function(i, s) {
      return i = i >>> 0, s || _e(i, 8, this.length), I.read(this, i, !0, 52, 8);
    }, E.prototype.readDoubleBE = function(i, s) {
      return i = i >>> 0, s || _e(i, 8, this.length), I.read(this, i, !1, 52, 8);
    };
    function Ee(l, i, s, u, m, x) {
      if (!E.isBuffer(l)) throw new TypeError('"buffer" argument must be a Buffer instance');
      if (i > m || i < x) throw new RangeError('"value" argument is out of bounds');
      if (s + u > l.length) throw new RangeError("Index out of range");
    }
    E.prototype.writeUintLE = E.prototype.writeUIntLE = function(i, s, u, m) {
      if (i = +i, s = s >>> 0, u = u >>> 0, !m) {
        const re = Math.pow(2, 8 * u) - 1;
        Ee(this, i, s, u, re, 0);
      }
      let x = 1, k = 0;
      for (this[s] = i & 255; ++k < u && (x *= 256); )
        this[s + k] = i / x & 255;
      return s + u;
    }, E.prototype.writeUintBE = E.prototype.writeUIntBE = function(i, s, u, m) {
      if (i = +i, s = s >>> 0, u = u >>> 0, !m) {
        const re = Math.pow(2, 8 * u) - 1;
        Ee(this, i, s, u, re, 0);
      }
      let x = u - 1, k = 1;
      for (this[s + x] = i & 255; --x >= 0 && (k *= 256); )
        this[s + x] = i / k & 255;
      return s + u;
    }, E.prototype.writeUint8 = E.prototype.writeUInt8 = function(i, s, u) {
      return i = +i, s = s >>> 0, u || Ee(this, i, s, 1, 255, 0), this[s] = i & 255, s + 1;
    }, E.prototype.writeUint16LE = E.prototype.writeUInt16LE = function(i, s, u) {
      return i = +i, s = s >>> 0, u || Ee(this, i, s, 2, 65535, 0), this[s] = i & 255, this[s + 1] = i >>> 8, s + 2;
    }, E.prototype.writeUint16BE = E.prototype.writeUInt16BE = function(i, s, u) {
      return i = +i, s = s >>> 0, u || Ee(this, i, s, 2, 65535, 0), this[s] = i >>> 8, this[s + 1] = i & 255, s + 2;
    }, E.prototype.writeUint32LE = E.prototype.writeUInt32LE = function(i, s, u) {
      return i = +i, s = s >>> 0, u || Ee(this, i, s, 4, 4294967295, 0), this[s + 3] = i >>> 24, this[s + 2] = i >>> 16, this[s + 1] = i >>> 8, this[s] = i & 255, s + 4;
    }, E.prototype.writeUint32BE = E.prototype.writeUInt32BE = function(i, s, u) {
      return i = +i, s = s >>> 0, u || Ee(this, i, s, 4, 4294967295, 0), this[s] = i >>> 24, this[s + 1] = i >>> 16, this[s + 2] = i >>> 8, this[s + 3] = i & 255, s + 4;
    };
    function rt(l, i, s, u, m) {
      Mn(i, u, m, l, s, 7);
      let x = Number(i & BigInt(4294967295));
      l[s++] = x, x = x >> 8, l[s++] = x, x = x >> 8, l[s++] = x, x = x >> 8, l[s++] = x;
      let k = Number(i >> BigInt(32) & BigInt(4294967295));
      return l[s++] = k, k = k >> 8, l[s++] = k, k = k >> 8, l[s++] = k, k = k >> 8, l[s++] = k, s;
    }
    function nt(l, i, s, u, m) {
      Mn(i, u, m, l, s, 7);
      let x = Number(i & BigInt(4294967295));
      l[s + 7] = x, x = x >> 8, l[s + 6] = x, x = x >> 8, l[s + 5] = x, x = x >> 8, l[s + 4] = x;
      let k = Number(i >> BigInt(32) & BigInt(4294967295));
      return l[s + 3] = k, k = k >> 8, l[s + 2] = k, k = k >> 8, l[s + 1] = k, k = k >> 8, l[s] = k, s + 8;
    }
    E.prototype.writeBigUInt64LE = Ge(function(i, s = 0) {
      return rt(this, i, s, BigInt(0), BigInt("0xffffffffffffffff"));
    }), E.prototype.writeBigUInt64BE = Ge(function(i, s = 0) {
      return nt(this, i, s, BigInt(0), BigInt("0xffffffffffffffff"));
    }), E.prototype.writeIntLE = function(i, s, u, m) {
      if (i = +i, s = s >>> 0, !m) {
        const ge = Math.pow(2, 8 * u - 1);
        Ee(this, i, s, u, ge - 1, -ge);
      }
      let x = 0, k = 1, re = 0;
      for (this[s] = i & 255; ++x < u && (k *= 256); )
        i < 0 && re === 0 && this[s + x - 1] !== 0 && (re = 1), this[s + x] = (i / k >> 0) - re & 255;
      return s + u;
    }, E.prototype.writeIntBE = function(i, s, u, m) {
      if (i = +i, s = s >>> 0, !m) {
        const ge = Math.pow(2, 8 * u - 1);
        Ee(this, i, s, u, ge - 1, -ge);
      }
      let x = u - 1, k = 1, re = 0;
      for (this[s + x] = i & 255; --x >= 0 && (k *= 256); )
        i < 0 && re === 0 && this[s + x + 1] !== 0 && (re = 1), this[s + x] = (i / k >> 0) - re & 255;
      return s + u;
    }, E.prototype.writeInt8 = function(i, s, u) {
      return i = +i, s = s >>> 0, u || Ee(this, i, s, 1, 127, -128), i < 0 && (i = 255 + i + 1), this[s] = i & 255, s + 1;
    }, E.prototype.writeInt16LE = function(i, s, u) {
      return i = +i, s = s >>> 0, u || Ee(this, i, s, 2, 32767, -32768), this[s] = i & 255, this[s + 1] = i >>> 8, s + 2;
    }, E.prototype.writeInt16BE = function(i, s, u) {
      return i = +i, s = s >>> 0, u || Ee(this, i, s, 2, 32767, -32768), this[s] = i >>> 8, this[s + 1] = i & 255, s + 2;
    }, E.prototype.writeInt32LE = function(i, s, u) {
      return i = +i, s = s >>> 0, u || Ee(this, i, s, 4, 2147483647, -2147483648), this[s] = i & 255, this[s + 1] = i >>> 8, this[s + 2] = i >>> 16, this[s + 3] = i >>> 24, s + 4;
    }, E.prototype.writeInt32BE = function(i, s, u) {
      return i = +i, s = s >>> 0, u || Ee(this, i, s, 4, 2147483647, -2147483648), i < 0 && (i = 4294967295 + i + 1), this[s] = i >>> 24, this[s + 1] = i >>> 16, this[s + 2] = i >>> 8, this[s + 3] = i & 255, s + 4;
    }, E.prototype.writeBigInt64LE = Ge(function(i, s = 0) {
      return rt(this, i, s, -BigInt("0x8000000000000000"), BigInt("0x7fffffffffffffff"));
    }), E.prototype.writeBigInt64BE = Ge(function(i, s = 0) {
      return nt(this, i, s, -BigInt("0x8000000000000000"), BigInt("0x7fffffffffffffff"));
    });
    function qe(l, i, s, u, m, x) {
      if (s + u > l.length) throw new RangeError("Index out of range");
      if (s < 0) throw new RangeError("Index out of range");
    }
    function ke(l, i, s, u, m) {
      return i = +i, s = s >>> 0, m || qe(l, i, s, 4), I.write(l, i, s, u, 23, 4), s + 4;
    }
    E.prototype.writeFloatLE = function(i, s, u) {
      return ke(this, i, s, !0, u);
    }, E.prototype.writeFloatBE = function(i, s, u) {
      return ke(this, i, s, !1, u);
    };
    function Ne(l, i, s, u, m) {
      return i = +i, s = s >>> 0, m || qe(l, i, s, 8), I.write(l, i, s, u, 52, 8), s + 8;
    }
    E.prototype.writeDoubleLE = function(i, s, u) {
      return Ne(this, i, s, !0, u);
    }, E.prototype.writeDoubleBE = function(i, s, u) {
      return Ne(this, i, s, !1, u);
    }, E.prototype.copy = function(i, s, u, m) {
      if (!E.isBuffer(i)) throw new TypeError("argument should be a Buffer");
      if (u || (u = 0), !m && m !== 0 && (m = this.length), s >= i.length && (s = i.length), s || (s = 0), m > 0 && m < u && (m = u), m === u || i.length === 0 || this.length === 0) return 0;
      if (s < 0)
        throw new RangeError("targetStart out of bounds");
      if (u < 0 || u >= this.length) throw new RangeError("Index out of range");
      if (m < 0) throw new RangeError("sourceEnd out of bounds");
      m > this.length && (m = this.length), i.length - s < m - u && (m = i.length - s + u);
      const x = m - u;
      return this === i && typeof C.prototype.copyWithin == "function" ? this.copyWithin(s, u, m) : C.prototype.set.call(
        i,
        this.subarray(u, m),
        s
      ), x;
    }, E.prototype.fill = function(i, s, u, m) {
      if (typeof i == "string") {
        if (typeof s == "string" ? (m = s, s = 0, u = this.length) : typeof u == "string" && (m = u, u = this.length), m !== void 0 && typeof m != "string")
          throw new TypeError("encoding must be a string");
        if (typeof m == "string" && !E.isEncoding(m))
          throw new TypeError("Unknown encoding: " + m);
        if (i.length === 1) {
          const k = i.charCodeAt(0);
          (m === "utf8" && k < 128 || m === "latin1") && (i = k);
        }
      } else typeof i == "number" ? i = i & 255 : typeof i == "boolean" && (i = Number(i));
      if (s < 0 || this.length < s || this.length < u)
        throw new RangeError("Out of range index");
      if (u <= s)
        return this;
      s = s >>> 0, u = u === void 0 ? this.length : u >>> 0, i || (i = 0);
      let x;
      if (typeof i == "number")
        for (x = s; x < u; ++x)
          this[x] = i;
      else {
        const k = E.isBuffer(i) ? i : E.from(i, m), re = k.length;
        if (re === 0)
          throw new TypeError('The value "' + i + '" is invalid for argument "value"');
        for (x = 0; x < u - s; ++x)
          this[x + s] = k[x % re];
      }
      return this;
    };
    const it = {};
    function Ar(l, i, s) {
      it[l] = class extends s {
        constructor() {
          super(), Object.defineProperty(this, "message", {
            value: i.apply(this, arguments),
            writable: !0,
            configurable: !0
          }), this.name = `${this.name} [${l}]`, this.stack, delete this.name;
        }
        get code() {
          return l;
        }
        set code(m) {
          Object.defineProperty(this, "code", {
            configurable: !0,
            enumerable: !0,
            value: m,
            writable: !0
          });
        }
        toString() {
          return `${this.name} [${l}]: ${this.message}`;
        }
      };
    }
    Ar(
      "ERR_BUFFER_OUT_OF_BOUNDS",
      function(l) {
        return l ? `${l} is outside of buffer bounds` : "Attempt to access memory outside buffer bounds";
      },
      RangeError
    ), Ar(
      "ERR_INVALID_ARG_TYPE",
      function(l, i) {
        return `The "${l}" argument must be of type number. Received type ${typeof i}`;
      },
      TypeError
    ), Ar(
      "ERR_OUT_OF_RANGE",
      function(l, i, s) {
        let u = `The value of "${l}" is out of range.`, m = s;
        return Number.isInteger(s) && Math.abs(s) > 2 ** 32 ? m = Nn(String(s)) : typeof s == "bigint" && (m = String(s), (s > BigInt(2) ** BigInt(32) || s < -(BigInt(2) ** BigInt(32))) && (m = Nn(m)), m += "n"), u += ` It must be ${i}. Received ${m}`, u;
      },
      RangeError
    );
    function Nn(l) {
      let i = "", s = l.length;
      const u = l[0] === "-" ? 1 : 0;
      for (; s >= u + 4; s -= 3)
        i = `_${l.slice(s - 3, s)}${i}`;
      return `${l.slice(0, s)}${i}`;
    }
    function fs(l, i, s) {
      ot(i, "offset"), (l[i] === void 0 || l[i + s] === void 0) && vt(i, l.length - (s + 1));
    }
    function Mn(l, i, s, u, m, x) {
      if (l > s || l < i) {
        const k = typeof i == "bigint" ? "n" : "";
        let re;
        throw i === 0 || i === BigInt(0) ? re = `>= 0${k} and < 2${k} ** ${(x + 1) * 8}${k}` : re = `>= -(2${k} ** ${(x + 1) * 8 - 1}${k}) and < 2 ** ${(x + 1) * 8 - 1}${k}`, new it.ERR_OUT_OF_RANGE("value", re, l);
      }
      fs(u, m, x);
    }
    function ot(l, i) {
      if (typeof l != "number")
        throw new it.ERR_INVALID_ARG_TYPE(i, "number", l);
    }
    function vt(l, i, s) {
      throw Math.floor(l) !== l ? (ot(l, s), new it.ERR_OUT_OF_RANGE("offset", "an integer", l)) : i < 0 ? new it.ERR_BUFFER_OUT_OF_BOUNDS() : new it.ERR_OUT_OF_RANGE(
        "offset",
        `>= 0 and <= ${i}`,
        l
      );
    }
    const us = /[^+/0-9A-Za-z-_]/g;
    function hs(l) {
      if (l = l.split("=")[0], l = l.trim().replace(us, ""), l.length < 2) return "";
      for (; l.length % 4 !== 0; )
        l = l + "=";
      return l;
    }
    function Rr(l, i) {
      i = i || 1 / 0;
      let s;
      const u = l.length;
      let m = null;
      const x = [];
      for (let k = 0; k < u; ++k) {
        if (s = l.charCodeAt(k), s > 55295 && s < 57344) {
          if (!m) {
            if (s > 56319) {
              (i -= 3) > -1 && x.push(239, 191, 189);
              continue;
            } else if (k + 1 === u) {
              (i -= 3) > -1 && x.push(239, 191, 189);
              continue;
            }
            m = s;
            continue;
          }
          if (s < 56320) {
            (i -= 3) > -1 && x.push(239, 191, 189), m = s;
            continue;
          }
          s = (m - 55296 << 10 | s - 56320) + 65536;
        } else m && (i -= 3) > -1 && x.push(239, 191, 189);
        if (m = null, s < 128) {
          if ((i -= 1) < 0) break;
          x.push(s);
        } else if (s < 2048) {
          if ((i -= 2) < 0) break;
          x.push(
            s >> 6 | 192,
            s & 63 | 128
          );
        } else if (s < 65536) {
          if ((i -= 3) < 0) break;
          x.push(
            s >> 12 | 224,
            s >> 6 & 63 | 128,
            s & 63 | 128
          );
        } else if (s < 1114112) {
          if ((i -= 4) < 0) break;
          x.push(
            s >> 18 | 240,
            s >> 12 & 63 | 128,
            s >> 6 & 63 | 128,
            s & 63 | 128
          );
        } else
          throw new Error("Invalid code point");
      }
      return x;
    }
    function ds(l) {
      const i = [];
      for (let s = 0; s < l.length; ++s)
        i.push(l.charCodeAt(s) & 255);
      return i;
    }
    function ps(l, i) {
      let s, u, m;
      const x = [];
      for (let k = 0; k < l.length && !((i -= 2) < 0); ++k)
        s = l.charCodeAt(k), u = s >> 8, m = s % 256, x.push(m), x.push(u);
      return x;
    }
    function Dn(l) {
      return A.toByteArray(hs(l));
    }
    function jt(l, i, s, u) {
      let m;
      for (m = 0; m < u && !(m + s >= i.length || m >= l.length); ++m)
        i[m + s] = l[m];
      return m;
    }
    function xe(l, i) {
      return l instanceof i || l != null && l.constructor != null && l.constructor.name != null && l.constructor.name === i.name;
    }
    function Or(l) {
      return l !== l;
    }
    const ys = function() {
      const l = "0123456789abcdef", i = new Array(256);
      for (let s = 0; s < 16; ++s) {
        const u = s * 16;
        for (let m = 0; m < 16; ++m)
          i[u + m] = l[s] + l[m];
      }
      return i;
    }();
    function Ge(l) {
      return typeof BigInt > "u" ? gs : l;
    }
    function gs() {
      throw new Error("BigInt not supported");
    }
  })(e);
  const y = e.Buffer;
  r.Blob = e.Blob, r.BlobOptions = e.BlobOptions, r.Buffer = e.Buffer, r.File = e.File, r.FileOptions = e.FileOptions, r.INSPECT_MAX_BYTES = e.INSPECT_MAX_BYTES, r.SlowBuffer = e.SlowBuffer, r.TranscodeEncoding = e.TranscodeEncoding, r.atob = e.atob, r.btoa = e.btoa, r.constants = e.constants, r.default = y, r.isAscii = e.isAscii, r.isUtf8 = e.isUtf8, r.kMaxLength = e.kMaxLength, r.kStringMaxLength = e.kStringMaxLength, r.resolveObjectURL = e.resolveObjectURL, r.transcode = e.transcode;
})(Qe);
const Ae = /* @__PURE__ */ so(Qe);
var an = { exports: {} }, Pr, Jn;
function wa() {
  if (Jn) return Pr;
  Jn = 1;
  var r = 1e3, e = r * 60, t = e * 60, n = t * 24, o = n * 7, a = n * 365.25;
  Pr = function(w, S) {
    S = S || {};
    var O = typeof w;
    if (O === "string" && w.length > 0)
      return c(w);
    if (O === "number" && isFinite(w))
      return S.long ? d(w) : p(w);
    throw new Error(
      "val is not a non-empty string or a valid number. val=" + JSON.stringify(w)
    );
  };
  function c(w) {
    if (w = String(w), !(w.length > 100)) {
      var S = /^(-?(?:\d+)?\.?\d+) *(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)?$/i.exec(
        w
      );
      if (S) {
        var O = parseFloat(S[1]), N = (S[2] || "ms").toLowerCase();
        switch (N) {
          case "years":
          case "year":
          case "yrs":
          case "yr":
          case "y":
            return O * a;
          case "weeks":
          case "week":
          case "w":
            return O * o;
          case "days":
          case "day":
          case "d":
            return O * n;
          case "hours":
          case "hour":
          case "hrs":
          case "hr":
          case "h":
            return O * t;
          case "minutes":
          case "minute":
          case "mins":
          case "min":
          case "m":
            return O * e;
          case "seconds":
          case "second":
          case "secs":
          case "sec":
          case "s":
            return O * r;
          case "milliseconds":
          case "millisecond":
          case "msecs":
          case "msec":
          case "ms":
            return O;
          default:
            return;
        }
      }
    }
  }
  function p(w) {
    var S = Math.abs(w);
    return S >= n ? Math.round(w / n) + "d" : S >= t ? Math.round(w / t) + "h" : S >= e ? Math.round(w / e) + "m" : S >= r ? Math.round(w / r) + "s" : w + "ms";
  }
  function d(w) {
    var S = Math.abs(w);
    return S >= n ? g(w, S, n, "day") : S >= t ? g(w, S, t, "hour") : S >= e ? g(w, S, e, "minute") : S >= r ? g(w, S, r, "second") : w + " ms";
  }
  function g(w, S, O, N) {
    var P = S >= O * 1.5;
    return Math.round(w / O) + " " + N + (P ? "s" : "");
  }
  return Pr;
}
function ma(r) {
  t.debug = t, t.default = t, t.coerce = d, t.disable = c, t.enable = o, t.enabled = p, t.humanize = wa(), t.destroy = g, Object.keys(r).forEach((w) => {
    t[w] = r[w];
  }), t.names = [], t.skips = [], t.formatters = {};
  function e(w) {
    let S = 0;
    for (let O = 0; O < w.length; O++)
      S = (S << 5) - S + w.charCodeAt(O), S |= 0;
    return t.colors[Math.abs(S) % t.colors.length];
  }
  t.selectColor = e;
  function t(w) {
    let S, O = null, N, P;
    function $(...j) {
      if (!$.enabled)
        return;
      const y = $, v = Number(/* @__PURE__ */ new Date()), A = v - (S || v);
      y.diff = A, y.prev = S, y.curr = v, S = v, j[0] = t.coerce(j[0]), typeof j[0] != "string" && j.unshift("%O");
      let I = 0;
      j[0] = j[0].replace(/%([a-zA-Z%])/g, (B, C) => {
        if (B === "%%")
          return "%";
        I++;
        const D = t.formatters[C];
        if (typeof D == "function") {
          const U = j[I];
          B = D.call(y, U), j.splice(I, 1), I--;
        }
        return B;
      }), t.formatArgs.call(y, j), (y.log || t.log).apply(y, j);
    }
    return $.namespace = w, $.useColors = t.useColors(), $.color = t.selectColor(w), $.extend = n, $.destroy = t.destroy, Object.defineProperty($, "enabled", {
      enumerable: !0,
      configurable: !1,
      get: () => O !== null ? O : (N !== t.namespaces && (N = t.namespaces, P = t.enabled(w)), P),
      set: (j) => {
        O = j;
      }
    }), typeof t.init == "function" && t.init($), $;
  }
  function n(w, S) {
    const O = t(this.namespace + (typeof S > "u" ? ":" : S) + w);
    return O.log = this.log, O;
  }
  function o(w) {
    t.save(w), t.namespaces = w, t.names = [], t.skips = [];
    const S = (typeof w == "string" ? w : "").trim().replace(/\s+/g, ",").split(",").filter(Boolean);
    for (const O of S)
      O[0] === "-" ? t.skips.push(O.slice(1)) : t.names.push(O);
  }
  function a(w, S) {
    let O = 0, N = 0, P = -1, $ = 0;
    for (; O < w.length; )
      if (N < S.length && (S[N] === w[O] || S[N] === "*"))
        S[N] === "*" ? (P = N, $ = O, N++) : (O++, N++);
      else if (P !== -1)
        N = P + 1, $++, O = $;
      else
        return !1;
    for (; N < S.length && S[N] === "*"; )
      N++;
    return N === S.length;
  }
  function c() {
    const w = [
      ...t.names,
      ...t.skips.map((S) => "-" + S)
    ].join(",");
    return t.enable(""), w;
  }
  function p(w) {
    for (const S of t.skips)
      if (a(w, S))
        return !1;
    for (const S of t.names)
      if (a(w, S))
        return !0;
    return !1;
  }
  function d(w) {
    return w instanceof Error ? w.stack || w.message : w;
  }
  function g() {
    console.warn("Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`.");
  }
  return t.enable(t.load()), t;
}
var _a = ma;
(function(r, e) {
  e.formatArgs = n, e.save = o, e.load = a, e.useColors = t, e.storage = c(), e.destroy = /* @__PURE__ */ (() => {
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
    const g = "color: " + this.color;
    d.splice(1, 0, g, "color: inherit");
    let w = 0, S = 0;
    d[0].replace(/%[a-zA-Z%]/g, (O) => {
      O !== "%%" && (w++, O === "%c" && (S = w));
    }), d.splice(S, 0, g);
  }
  e.log = console.debug || console.log || (() => {
  });
  function o(d) {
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
    return !d && typeof ee < "u" && "env" in ee && (d = ee.env.DEBUG), d;
  }
  function c() {
    try {
      return localStorage;
    } catch {
    }
  }
  r.exports = _a(e);
  const { formatters: p } = r.exports;
  p.j = function(d) {
    try {
      return JSON.stringify(d);
    } catch (g) {
      return "[UnexpectedJSONParseError]: " + g.message;
    }
  };
})(an, an.exports);
var yr = an.exports, Sn = { exports: {} }, pt = typeof Reflect == "object" ? Reflect : null, Xn = pt && typeof pt.apply == "function" ? pt.apply : function(e, t, n) {
  return Function.prototype.apply.call(e, t, n);
}, Yt;
pt && typeof pt.ownKeys == "function" ? Yt = pt.ownKeys : Object.getOwnPropertySymbols ? Yt = function(e) {
  return Object.getOwnPropertyNames(e).concat(Object.getOwnPropertySymbols(e));
} : Yt = function(e) {
  return Object.getOwnPropertyNames(e);
};
function ba(r) {
  console && console.warn && console.warn(r);
}
var uo = Number.isNaN || function(e) {
  return e !== e;
};
function le() {
  le.init.call(this);
}
Sn.exports = le;
Sn.exports.once = Ta;
le.EventEmitter = le;
le.prototype._events = void 0;
le.prototype._eventsCount = 0;
le.prototype._maxListeners = void 0;
var Zn = 10;
function gr(r) {
  if (typeof r != "function")
    throw new TypeError('The "listener" argument must be of type Function. Received type ' + typeof r);
}
Object.defineProperty(le, "defaultMaxListeners", {
  enumerable: !0,
  get: function() {
    return Zn;
  },
  set: function(r) {
    if (typeof r != "number" || r < 0 || uo(r))
      throw new RangeError('The value of "defaultMaxListeners" is out of range. It must be a non-negative number. Received ' + r + ".");
    Zn = r;
  }
});
le.init = function() {
  (this._events === void 0 || this._events === Object.getPrototypeOf(this)._events) && (this._events = /* @__PURE__ */ Object.create(null), this._eventsCount = 0), this._maxListeners = this._maxListeners || void 0;
};
le.prototype.setMaxListeners = function(e) {
  if (typeof e != "number" || e < 0 || uo(e))
    throw new RangeError('The value of "n" is out of range. It must be a non-negative number. Received ' + e + ".");
  return this._maxListeners = e, this;
};
function ho(r) {
  return r._maxListeners === void 0 ? le.defaultMaxListeners : r._maxListeners;
}
le.prototype.getMaxListeners = function() {
  return ho(this);
};
le.prototype.emit = function(e) {
  for (var t = [], n = 1; n < arguments.length; n++) t.push(arguments[n]);
  var o = e === "error", a = this._events;
  if (a !== void 0)
    o = o && a.error === void 0;
  else if (!o)
    return !1;
  if (o) {
    var c;
    if (t.length > 0 && (c = t[0]), c instanceof Error)
      throw c;
    var p = new Error("Unhandled error." + (c ? " (" + c.message + ")" : ""));
    throw p.context = c, p;
  }
  var d = a[e];
  if (d === void 0)
    return !1;
  if (typeof d == "function")
    Xn(d, this, t);
  else
    for (var g = d.length, w = mo(d, g), n = 0; n < g; ++n)
      Xn(w[n], this, t);
  return !0;
};
function po(r, e, t, n) {
  var o, a, c;
  if (gr(t), a = r._events, a === void 0 ? (a = r._events = /* @__PURE__ */ Object.create(null), r._eventsCount = 0) : (a.newListener !== void 0 && (r.emit(
    "newListener",
    e,
    t.listener ? t.listener : t
  ), a = r._events), c = a[e]), c === void 0)
    c = a[e] = t, ++r._eventsCount;
  else if (typeof c == "function" ? c = a[e] = n ? [t, c] : [c, t] : n ? c.unshift(t) : c.push(t), o = ho(r), o > 0 && c.length > o && !c.warned) {
    c.warned = !0;
    var p = new Error("Possible EventEmitter memory leak detected. " + c.length + " " + String(e) + " listeners added. Use emitter.setMaxListeners() to increase limit");
    p.name = "MaxListenersExceededWarning", p.emitter = r, p.type = e, p.count = c.length, ba(p);
  }
  return r;
}
le.prototype.addListener = function(e, t) {
  return po(this, e, t, !1);
};
le.prototype.on = le.prototype.addListener;
le.prototype.prependListener = function(e, t) {
  return po(this, e, t, !0);
};
function Ea() {
  if (!this.fired)
    return this.target.removeListener(this.type, this.wrapFn), this.fired = !0, arguments.length === 0 ? this.listener.call(this.target) : this.listener.apply(this.target, arguments);
}
function yo(r, e, t) {
  var n = { fired: !1, wrapFn: void 0, target: r, type: e, listener: t }, o = Ea.bind(n);
  return o.listener = t, n.wrapFn = o, o;
}
le.prototype.once = function(e, t) {
  return gr(t), this.on(e, yo(this, e, t)), this;
};
le.prototype.prependOnceListener = function(e, t) {
  return gr(t), this.prependListener(e, yo(this, e, t)), this;
};
le.prototype.removeListener = function(e, t) {
  var n, o, a, c, p;
  if (gr(t), o = this._events, o === void 0)
    return this;
  if (n = o[e], n === void 0)
    return this;
  if (n === t || n.listener === t)
    --this._eventsCount === 0 ? this._events = /* @__PURE__ */ Object.create(null) : (delete o[e], o.removeListener && this.emit("removeListener", e, n.listener || t));
  else if (typeof n != "function") {
    for (a = -1, c = n.length - 1; c >= 0; c--)
      if (n[c] === t || n[c].listener === t) {
        p = n[c].listener, a = c;
        break;
      }
    if (a < 0)
      return this;
    a === 0 ? n.shift() : va(n, a), n.length === 1 && (o[e] = n[0]), o.removeListener !== void 0 && this.emit("removeListener", e, p || t);
  }
  return this;
};
le.prototype.off = le.prototype.removeListener;
le.prototype.removeAllListeners = function(e) {
  var t, n, o;
  if (n = this._events, n === void 0)
    return this;
  if (n.removeListener === void 0)
    return arguments.length === 0 ? (this._events = /* @__PURE__ */ Object.create(null), this._eventsCount = 0) : n[e] !== void 0 && (--this._eventsCount === 0 ? this._events = /* @__PURE__ */ Object.create(null) : delete n[e]), this;
  if (arguments.length === 0) {
    var a = Object.keys(n), c;
    for (o = 0; o < a.length; ++o)
      c = a[o], c !== "removeListener" && this.removeAllListeners(c);
    return this.removeAllListeners("removeListener"), this._events = /* @__PURE__ */ Object.create(null), this._eventsCount = 0, this;
  }
  if (t = n[e], typeof t == "function")
    this.removeListener(e, t);
  else if (t !== void 0)
    for (o = t.length - 1; o >= 0; o--)
      this.removeListener(e, t[o]);
  return this;
};
function go(r, e, t) {
  var n = r._events;
  if (n === void 0)
    return [];
  var o = n[e];
  return o === void 0 ? [] : typeof o == "function" ? t ? [o.listener || o] : [o] : t ? Sa(o) : mo(o, o.length);
}
le.prototype.listeners = function(e) {
  return go(this, e, !0);
};
le.prototype.rawListeners = function(e) {
  return go(this, e, !1);
};
le.listenerCount = function(r, e) {
  return typeof r.listenerCount == "function" ? r.listenerCount(e) : wo.call(r, e);
};
le.prototype.listenerCount = wo;
function wo(r) {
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
  return this._eventsCount > 0 ? Yt(this._events) : [];
};
function mo(r, e) {
  for (var t = new Array(e), n = 0; n < e; ++n)
    t[n] = r[n];
  return t;
}
function va(r, e) {
  for (; e + 1 < r.length; e++)
    r[e] = r[e + 1];
  r.pop();
}
function Sa(r) {
  for (var e = new Array(r.length), t = 0; t < e.length; ++t)
    e[t] = r[t].listener || r[t];
  return e;
}
function Ta(r, e) {
  return new Promise(function(t, n) {
    function o(c) {
      r.removeListener(e, a), n(c);
    }
    function a() {
      typeof r.removeListener == "function" && r.removeListener("error", o), t([].slice.call(arguments));
    }
    _o(r, e, a, { once: !0 }), e !== "error" && Aa(r, o, { once: !0 });
  });
}
function Aa(r, e, t) {
  typeof r.on == "function" && _o(r, "error", e, t);
}
function _o(r, e, t, n) {
  if (typeof r.on == "function")
    n.once ? r.once(e, t) : r.on(e, t);
  else if (typeof r.addEventListener == "function")
    r.addEventListener(e, function o(a) {
      n.once && r.removeEventListener(e, o), t(a);
    });
  else
    throw new TypeError('The "emitter" argument must be of type EventEmitter. Received type ' + typeof r);
}
var wr = Sn.exports, Tn = { exports: {} }, Ra = bo;
function bo(r, e) {
  if (r && e) return bo(r)(e);
  if (typeof r != "function")
    throw new TypeError("need wrapper function");
  return Object.keys(r).forEach(function(n) {
    t[n] = r[n];
  }), t;
  function t() {
    for (var n = new Array(arguments.length), o = 0; o < n.length; o++)
      n[o] = arguments[o];
    var a = r.apply(this, n), c = n[n.length - 1];
    return typeof a == "function" && a !== c && Object.keys(c).forEach(function(p) {
      a[p] = c[p];
    }), a;
  }
}
var Eo = Ra;
Tn.exports = Eo(Kt);
Tn.exports.strict = Eo(vo);
Kt.proto = Kt(function() {
  Object.defineProperty(Function.prototype, "once", {
    value: function() {
      return Kt(this);
    },
    configurable: !0
  }), Object.defineProperty(Function.prototype, "onceStrict", {
    value: function() {
      return vo(this);
    },
    configurable: !0
  });
});
function Kt(r) {
  var e = function() {
    return e.called ? e.value : (e.called = !0, e.value = r.apply(this, arguments));
  };
  return e.called = !1, e;
}
function vo(r) {
  var e = function() {
    if (e.called)
      throw new Error(e.onceError);
    return e.called = !0, e.value = r.apply(this, arguments);
  }, t = r.name || "Function wrapped with `once`";
  return e.onceError = t + " shouldn't be called more than once", e.called = !1, e;
}
var Oa = Tn.exports;
/*! queue-microtask. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
let Qn;
var mr = typeof queueMicrotask == "function" ? queueMicrotask.bind(typeof window < "u" ? window : Ce) : (r) => (Qn || (Qn = Promise.resolve())).then(r).catch((e) => setTimeout(() => {
  throw e;
}, 0));
/*! run-parallel. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
var Ca = xa;
const Ia = mr;
function xa(r, e) {
  let t, n, o, a = !0;
  Array.isArray(r) ? (t = [], n = r.length) : (o = Object.keys(r), t = {}, n = o.length);
  function c(d) {
    function g() {
      e && e(d, t), e = null;
    }
    a ? Ia(g) : g();
  }
  function p(d, g, w) {
    t[d] = w, (--n === 0 || g) && c(g);
  }
  n ? o ? o.forEach(function(d) {
    r[d](function(g, w) {
      p(d, g, w);
    });
  }) : r.forEach(function(d, g) {
    d(function(w, S) {
      p(g, w, S);
    });
  }) : c(null), a = !1;
}
var Pa = function() {
  if (typeof globalThis > "u") return null;
  var e = {
    RTCPeerConnection: globalThis.RTCPeerConnection || globalThis.mozRTCPeerConnection || globalThis.webkitRTCPeerConnection,
    RTCSessionDescription: globalThis.RTCSessionDescription || globalThis.mozRTCSessionDescription || globalThis.webkitRTCSessionDescription,
    RTCIceCandidate: globalThis.RTCIceCandidate || globalThis.mozRTCIceCandidate || globalThis.webkitRTCIceCandidate
  };
  return e.RTCPeerConnection ? e : null;
}, cn = { exports: {} }, ln = { exports: {} };
/*! safe-buffer. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
(function(r, e) {
  var t = Qe, n = t.Buffer;
  function o(c, p) {
    for (var d in c)
      p[d] = c[d];
  }
  n.from && n.alloc && n.allocUnsafe && n.allocUnsafeSlow ? r.exports = t : (o(t, e), e.Buffer = a);
  function a(c, p, d) {
    return n(c, p, d);
  }
  a.prototype = Object.create(n.prototype), o(n, a), a.from = function(c, p, d) {
    if (typeof c == "number")
      throw new TypeError("Argument must not be a number");
    return n(c, p, d);
  }, a.alloc = function(c, p, d) {
    if (typeof c != "number")
      throw new TypeError("Argument must be a number");
    var g = n(c);
    return p !== void 0 ? typeof d == "string" ? g.fill(p, d) : g.fill(p) : g.fill(0), g;
  }, a.allocUnsafe = function(c) {
    if (typeof c != "number")
      throw new TypeError("Argument must be a number");
    return n(c);
  }, a.allocUnsafeSlow = function(c) {
    if (typeof c != "number")
      throw new TypeError("Argument must be a number");
    return t.SlowBuffer(c);
  };
})(ln, ln.exports);
var So = ln.exports, Fr = 65536, Fa = 4294967295;
function La() {
  throw new Error(`Secure random number generation is not supported by this browser.
Use Chrome, Firefox or Internet Explorer 11`);
}
var Ba = So.Buffer, or = Ce.crypto || Ce.msCrypto;
or && or.getRandomValues ? cn.exports = ka : cn.exports = La;
function ka(r, e) {
  if (r > Fa) throw new RangeError("requested too many random bytes");
  var t = Ba.allocUnsafe(r);
  if (r > 0)
    if (r > Fr)
      for (var n = 0; n < r; n += Fr)
        or.getRandomValues(t.slice(n, n + Fr));
    else
      or.getRandomValues(t);
  return typeof e == "function" ? ee.nextTick(function() {
    e(null, t);
  }) : t;
}
var An = cn.exports, fn = { exports: {} }, To = wr.EventEmitter, Rn = {}, Ao = {}, Ro = function() {
  if (typeof Symbol != "function" || typeof Object.getOwnPropertySymbols != "function")
    return !1;
  if (typeof Symbol.iterator == "symbol")
    return !0;
  var e = {}, t = Symbol("test"), n = Object(t);
  if (typeof t == "string" || Object.prototype.toString.call(t) !== "[object Symbol]" || Object.prototype.toString.call(n) !== "[object Symbol]")
    return !1;
  var o = 42;
  e[t] = o;
  for (var a in e)
    return !1;
  if (typeof Object.keys == "function" && Object.keys(e).length !== 0 || typeof Object.getOwnPropertyNames == "function" && Object.getOwnPropertyNames(e).length !== 0)
    return !1;
  var c = Object.getOwnPropertySymbols(e);
  if (c.length !== 1 || c[0] !== t || !Object.prototype.propertyIsEnumerable.call(e, t))
    return !1;
  if (typeof Object.getOwnPropertyDescriptor == "function") {
    var p = (
      /** @type {PropertyDescriptor} */
      Object.getOwnPropertyDescriptor(e, t)
    );
    if (p.value !== o || p.enumerable !== !0)
      return !1;
  }
  return !0;
}, Na = Ro, _r = function() {
  return Na() && !!Symbol.toStringTag;
}, Oo = Object, Ma = Error, Da = EvalError, Ua = RangeError, ja = ReferenceError, Co = SyntaxError, Bt = TypeError, $a = URIError, Ha = Math.abs, Wa = Math.floor, qa = Math.max, Ga = Math.min, za = Math.pow, Va = Math.round, Ya = Number.isNaN || function(e) {
  return e !== e;
}, Ka = Ya, Ja = function(e) {
  return Ka(e) || e === 0 ? e : e < 0 ? -1 : 1;
}, Xa = Object.getOwnPropertyDescriptor, Jt = Xa;
if (Jt)
  try {
    Jt([], "length");
  } catch {
    Jt = null;
  }
var _t = Jt, Xt = Object.defineProperty || !1;
if (Xt)
  try {
    Xt({}, "a", { value: 1 });
  } catch {
    Xt = !1;
  }
var br = Xt, Lr, ei;
function Za() {
  if (ei) return Lr;
  ei = 1;
  var r = typeof Symbol < "u" && Symbol, e = Ro;
  return Lr = function() {
    return typeof r != "function" || typeof Symbol != "function" || typeof r("foo") != "symbol" || typeof Symbol("bar") != "symbol" ? !1 : e();
  }, Lr;
}
var Io = typeof Reflect < "u" && Reflect.getPrototypeOf || null, Qa = Oo, xo = Qa.getPrototypeOf || null, ec = "Function.prototype.bind called on incompatible ", tc = Object.prototype.toString, rc = Math.max, nc = "[object Function]", ti = function(e, t) {
  for (var n = [], o = 0; o < e.length; o += 1)
    n[o] = e[o];
  for (var a = 0; a < t.length; a += 1)
    n[a + e.length] = t[a];
  return n;
}, ic = function(e, t) {
  for (var n = [], o = t, a = 0; o < e.length; o += 1, a += 1)
    n[a] = e[o];
  return n;
}, oc = function(r, e) {
  for (var t = "", n = 0; n < r.length; n += 1)
    t += r[n], n + 1 < r.length && (t += e);
  return t;
}, sc = function(e) {
  var t = this;
  if (typeof t != "function" || tc.apply(t) !== nc)
    throw new TypeError(ec + t);
  for (var n = ic(arguments, 1), o, a = function() {
    if (this instanceof o) {
      var w = t.apply(
        this,
        ti(n, arguments)
      );
      return Object(w) === w ? w : this;
    }
    return t.apply(
      e,
      ti(n, arguments)
    );
  }, c = rc(0, t.length - n.length), p = [], d = 0; d < c; d++)
    p[d] = "$" + d;
  if (o = Function("binder", "return function (" + oc(p, ",") + "){ return binder.apply(this,arguments); }")(a), t.prototype) {
    var g = function() {
    };
    g.prototype = t.prototype, o.prototype = new g(), g.prototype = null;
  }
  return o;
}, ac = sc, kt = Function.prototype.bind || ac, On = Function.prototype.call, Cn = Function.prototype.apply, cc = typeof Reflect < "u" && Reflect && Reflect.apply, lc = kt, fc = Cn, uc = On, hc = cc, Po = hc || lc.call(uc, fc), dc = kt, pc = Bt, yc = On, gc = Po, In = function(e) {
  if (e.length < 1 || typeof e[0] != "function")
    throw new pc("a function is required");
  return gc(dc, yc, e);
}, wc = In, ri = _t, Fo;
try {
  Fo = /** @type {{ __proto__?: typeof Array.prototype }} */
  [].__proto__ === Array.prototype;
} catch (r) {
  if (!r || typeof r != "object" || !("code" in r) || r.code !== "ERR_PROTO_ACCESS")
    throw r;
}
var Br = !!Fo && ri && ri(
  Object.prototype,
  /** @type {keyof typeof Object.prototype} */
  "__proto__"
), Lo = Object, ni = Lo.getPrototypeOf, mc = Br && typeof Br.get == "function" ? wc([Br.get]) : typeof ni == "function" ? (
  /** @type {import('./get')} */
  function(e) {
    return ni(e == null ? e : Lo(e));
  }
) : !1, ii = Io, oi = xo, si = mc, xn = ii ? function(e) {
  return ii(e);
} : oi ? function(e) {
  if (!e || typeof e != "object" && typeof e != "function")
    throw new TypeError("getProto: not an object");
  return oi(e);
} : si ? function(e) {
  return si(e);
} : null, _c = Function.prototype.call, bc = Object.prototype.hasOwnProperty, Ec = kt, Bo = Ec.call(_c, bc), ne, vc = Oo, Sc = Ma, Tc = Da, Ac = Ua, Rc = ja, wt = Co, yt = Bt, Oc = $a, Cc = Ha, Ic = Wa, xc = qa, Pc = Ga, Fc = za, Lc = Va, Bc = Ja, ko = Function, kr = function(r) {
  try {
    return ko('"use strict"; return (' + r + ").constructor;")();
  } catch {
  }
}, Ft = _t, kc = br, Nr = function() {
  throw new yt();
}, Nc = Ft ? function() {
  try {
    return arguments.callee, Nr;
  } catch {
    try {
      return Ft(arguments, "callee").get;
    } catch {
      return Nr;
    }
  }
}() : Nr, at = Za()(), ve = xn, Mc = xo, Dc = Io, No = Cn, Nt = On, ft = {}, Uc = typeof Uint8Array > "u" || !ve ? ne : ve(Uint8Array), Ze = {
  __proto__: null,
  "%AggregateError%": typeof AggregateError > "u" ? ne : AggregateError,
  "%Array%": Array,
  "%ArrayBuffer%": typeof ArrayBuffer > "u" ? ne : ArrayBuffer,
  "%ArrayIteratorPrototype%": at && ve ? ve([][Symbol.iterator]()) : ne,
  "%AsyncFromSyncIteratorPrototype%": ne,
  "%AsyncFunction%": ft,
  "%AsyncGenerator%": ft,
  "%AsyncGeneratorFunction%": ft,
  "%AsyncIteratorPrototype%": ft,
  "%Atomics%": typeof Atomics > "u" ? ne : Atomics,
  "%BigInt%": typeof BigInt > "u" ? ne : BigInt,
  "%BigInt64Array%": typeof BigInt64Array > "u" ? ne : BigInt64Array,
  "%BigUint64Array%": typeof BigUint64Array > "u" ? ne : BigUint64Array,
  "%Boolean%": Boolean,
  "%DataView%": typeof DataView > "u" ? ne : DataView,
  "%Date%": Date,
  "%decodeURI%": decodeURI,
  "%decodeURIComponent%": decodeURIComponent,
  "%encodeURI%": encodeURI,
  "%encodeURIComponent%": encodeURIComponent,
  "%Error%": Sc,
  "%eval%": eval,
  // eslint-disable-line no-eval
  "%EvalError%": Tc,
  "%Float16Array%": typeof Float16Array > "u" ? ne : Float16Array,
  "%Float32Array%": typeof Float32Array > "u" ? ne : Float32Array,
  "%Float64Array%": typeof Float64Array > "u" ? ne : Float64Array,
  "%FinalizationRegistry%": typeof FinalizationRegistry > "u" ? ne : FinalizationRegistry,
  "%Function%": ko,
  "%GeneratorFunction%": ft,
  "%Int8Array%": typeof Int8Array > "u" ? ne : Int8Array,
  "%Int16Array%": typeof Int16Array > "u" ? ne : Int16Array,
  "%Int32Array%": typeof Int32Array > "u" ? ne : Int32Array,
  "%isFinite%": isFinite,
  "%isNaN%": isNaN,
  "%IteratorPrototype%": at && ve ? ve(ve([][Symbol.iterator]())) : ne,
  "%JSON%": typeof JSON == "object" ? JSON : ne,
  "%Map%": typeof Map > "u" ? ne : Map,
  "%MapIteratorPrototype%": typeof Map > "u" || !at || !ve ? ne : ve((/* @__PURE__ */ new Map())[Symbol.iterator]()),
  "%Math%": Math,
  "%Number%": Number,
  "%Object%": vc,
  "%Object.getOwnPropertyDescriptor%": Ft,
  "%parseFloat%": parseFloat,
  "%parseInt%": parseInt,
  "%Promise%": typeof Promise > "u" ? ne : Promise,
  "%Proxy%": typeof Proxy > "u" ? ne : Proxy,
  "%RangeError%": Ac,
  "%ReferenceError%": Rc,
  "%Reflect%": typeof Reflect > "u" ? ne : Reflect,
  "%RegExp%": RegExp,
  "%Set%": typeof Set > "u" ? ne : Set,
  "%SetIteratorPrototype%": typeof Set > "u" || !at || !ve ? ne : ve((/* @__PURE__ */ new Set())[Symbol.iterator]()),
  "%SharedArrayBuffer%": typeof SharedArrayBuffer > "u" ? ne : SharedArrayBuffer,
  "%String%": String,
  "%StringIteratorPrototype%": at && ve ? ve(""[Symbol.iterator]()) : ne,
  "%Symbol%": at ? Symbol : ne,
  "%SyntaxError%": wt,
  "%ThrowTypeError%": Nc,
  "%TypedArray%": Uc,
  "%TypeError%": yt,
  "%Uint8Array%": typeof Uint8Array > "u" ? ne : Uint8Array,
  "%Uint8ClampedArray%": typeof Uint8ClampedArray > "u" ? ne : Uint8ClampedArray,
  "%Uint16Array%": typeof Uint16Array > "u" ? ne : Uint16Array,
  "%Uint32Array%": typeof Uint32Array > "u" ? ne : Uint32Array,
  "%URIError%": Oc,
  "%WeakMap%": typeof WeakMap > "u" ? ne : WeakMap,
  "%WeakRef%": typeof WeakRef > "u" ? ne : WeakRef,
  "%WeakSet%": typeof WeakSet > "u" ? ne : WeakSet,
  "%Function.prototype.call%": Nt,
  "%Function.prototype.apply%": No,
  "%Object.defineProperty%": kc,
  "%Object.getPrototypeOf%": Mc,
  "%Math.abs%": Cc,
  "%Math.floor%": Ic,
  "%Math.max%": xc,
  "%Math.min%": Pc,
  "%Math.pow%": Fc,
  "%Math.round%": Lc,
  "%Math.sign%": Bc,
  "%Reflect.getPrototypeOf%": Dc
};
if (ve)
  try {
    null.error;
  } catch (r) {
    var jc = ve(ve(r));
    Ze["%Error.prototype%"] = jc;
  }
var $c = function r(e) {
  var t;
  if (e === "%AsyncFunction%")
    t = kr("async function () {}");
  else if (e === "%GeneratorFunction%")
    t = kr("function* () {}");
  else if (e === "%AsyncGeneratorFunction%")
    t = kr("async function* () {}");
  else if (e === "%AsyncGenerator%") {
    var n = r("%AsyncGeneratorFunction%");
    n && (t = n.prototype);
  } else if (e === "%AsyncIteratorPrototype%") {
    var o = r("%AsyncGenerator%");
    o && ve && (t = ve(o.prototype));
  }
  return Ze[e] = t, t;
}, ai = {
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
}, Mt = kt, sr = Bo, Hc = Mt.call(Nt, Array.prototype.concat), Wc = Mt.call(No, Array.prototype.splice), ci = Mt.call(Nt, String.prototype.replace), ar = Mt.call(Nt, String.prototype.slice), qc = Mt.call(Nt, RegExp.prototype.exec), Gc = /[^%.[\]]+|\[(?:(-?\d+(?:\.\d+)?)|(["'])((?:(?!\2)[^\\]|\\.)*?)\2)\]|(?=(?:\.|\[\])(?:\.|\[\]|%$))/g, zc = /\\(\\)?/g, Vc = function(e) {
  var t = ar(e, 0, 1), n = ar(e, -1);
  if (t === "%" && n !== "%")
    throw new wt("invalid intrinsic syntax, expected closing `%`");
  if (n === "%" && t !== "%")
    throw new wt("invalid intrinsic syntax, expected opening `%`");
  var o = [];
  return ci(e, Gc, function(a, c, p, d) {
    o[o.length] = p ? ci(d, zc, "$1") : c || a;
  }), o;
}, Yc = function(e, t) {
  var n = e, o;
  if (sr(ai, n) && (o = ai[n], n = "%" + o[0] + "%"), sr(Ze, n)) {
    var a = Ze[n];
    if (a === ft && (a = $c(n)), typeof a > "u" && !t)
      throw new yt("intrinsic " + e + " exists, but is not available. Please file an issue!");
    return {
      alias: o,
      name: n,
      value: a
    };
  }
  throw new wt("intrinsic " + e + " does not exist!");
}, Mo = function(e, t) {
  if (typeof e != "string" || e.length === 0)
    throw new yt("intrinsic name must be a non-empty string");
  if (arguments.length > 1 && typeof t != "boolean")
    throw new yt('"allowMissing" argument must be a boolean');
  if (qc(/^%?[^%]*%?$/, e) === null)
    throw new wt("`%` may not be present anywhere but at the beginning and end of the intrinsic name");
  var n = Vc(e), o = n.length > 0 ? n[0] : "", a = Yc("%" + o + "%", t), c = a.name, p = a.value, d = !1, g = a.alias;
  g && (o = g[0], Wc(n, Hc([0, 1], g)));
  for (var w = 1, S = !0; w < n.length; w += 1) {
    var O = n[w], N = ar(O, 0, 1), P = ar(O, -1);
    if ((N === '"' || N === "'" || N === "`" || P === '"' || P === "'" || P === "`") && N !== P)
      throw new wt("property names with quotes must have matching quotes");
    if ((O === "constructor" || !S) && (d = !0), o += "." + O, c = "%" + o + "%", sr(Ze, c))
      p = Ze[c];
    else if (p != null) {
      if (!(O in p)) {
        if (!t)
          throw new yt("base intrinsic for " + e + " exists, but the property is not available.");
        return;
      }
      if (Ft && w + 1 >= n.length) {
        var $ = Ft(p, O);
        S = !!$, S && "get" in $ && !("originalValue" in $.get) ? p = $.get : p = p[O];
      } else
        S = sr(p, O), p = p[O];
      S && !d && (Ze[c] = p);
    }
  }
  return p;
}, Do = Mo, Uo = In, Kc = Uo([Do("%String.prototype.indexOf%")]), Dt = function(e, t) {
  var n = (
    /** @type {(this: unknown, ...args: unknown[]) => unknown} */
    Do(e, !!t)
  );
  return typeof n == "function" && Kc(e, ".prototype.") > -1 ? Uo(
    /** @type {const} */
    [n]
  ) : n;
}, Jc = _r(), Xc = Dt, un = Xc("Object.prototype.toString"), Er = function(e) {
  return Jc && e && typeof e == "object" && Symbol.toStringTag in e ? !1 : un(e) === "[object Arguments]";
}, jo = function(e) {
  return Er(e) ? !0 : e !== null && typeof e == "object" && "length" in e && typeof e.length == "number" && e.length >= 0 && un(e) !== "[object Array]" && "callee" in e && un(e.callee) === "[object Function]";
}, Zc = function() {
  return Er(arguments);
}();
Er.isLegacyArguments = jo;
var Qc = Zc ? Er : jo, li = Dt, el = _r(), tl = Bo, rl = _t, hn;
if (el) {
  var nl = li("RegExp.prototype.exec"), fi = {}, Mr = function() {
    throw fi;
  }, ui = {
    toString: Mr,
    valueOf: Mr
  };
  typeof Symbol.toPrimitive == "symbol" && (ui[Symbol.toPrimitive] = Mr), hn = function(e) {
    if (!e || typeof e != "object")
      return !1;
    var t = (
      /** @type {NonNullable<typeof gOPD>} */
      rl(
        /** @type {{ lastIndex?: unknown }} */
        e,
        "lastIndex"
      )
    ), n = t && tl(t, "value");
    if (!n)
      return !1;
    try {
      nl(
        e,
        /** @type {string} */
        /** @type {unknown} */
        ui
      );
    } catch (o) {
      return o === fi;
    }
  };
} else {
  var il = li("Object.prototype.toString"), ol = "[object RegExp]";
  hn = function(e) {
    return !e || typeof e != "object" && typeof e != "function" ? !1 : il(e) === ol;
  };
}
var sl = hn, al = Dt, cl = sl, ll = al("RegExp.prototype.exec"), fl = Bt, ul = function(e) {
  if (!cl(e))
    throw new fl("`regex` must be a RegExp");
  return function(n) {
    return ll(e, n) !== null;
  };
}, Dr, hi;
function hl() {
  if (hi) return Dr;
  hi = 1;
  const r = (
    /** @type {GeneratorFunctionConstructor} */
    (function* () {
    }).constructor
  );
  return Dr = () => r, Dr;
}
var $o = Dt, dl = ul, pl = dl(/^\s*(?:function)?\*/), yl = _r(), di = xn, gl = $o("Object.prototype.toString"), wl = $o("Function.prototype.toString"), ml = hl(), _l = function(e) {
  if (typeof e != "function")
    return !1;
  if (pl(wl(e)))
    return !0;
  if (!yl) {
    var t = gl(e);
    return t === "[object GeneratorFunction]";
  }
  if (!di)
    return !1;
  var n = ml();
  return n && di(e) === n.prototype;
}, Ho = Function.prototype.toString, ht = typeof Reflect == "object" && Reflect !== null && Reflect.apply, dn, Zt;
if (typeof ht == "function" && typeof Object.defineProperty == "function")
  try {
    dn = Object.defineProperty({}, "length", {
      get: function() {
        throw Zt;
      }
    }), Zt = {}, ht(function() {
      throw 42;
    }, null, dn);
  } catch (r) {
    r !== Zt && (ht = null);
  }
else
  ht = null;
var bl = /^\s*class\b/, pn = function(e) {
  try {
    var t = Ho.call(e);
    return bl.test(t);
  } catch {
    return !1;
  }
}, Ur = function(e) {
  try {
    return pn(e) ? !1 : (Ho.call(e), !0);
  } catch {
    return !1;
  }
}, Qt = Object.prototype.toString, El = "[object Object]", vl = "[object Function]", Sl = "[object GeneratorFunction]", Tl = "[object HTMLAllCollection]", Al = "[object HTML document.all class]", Rl = "[object HTMLCollection]", Ol = typeof Symbol == "function" && !!Symbol.toStringTag, Cl = !(0 in [,]), yn = function() {
  return !1;
};
if (typeof document == "object") {
  var Il = document.all;
  Qt.call(Il) === Qt.call(document.all) && (yn = function(e) {
    if ((Cl || !e) && (typeof e > "u" || typeof e == "object"))
      try {
        var t = Qt.call(e);
        return (t === Tl || t === Al || t === Rl || t === El) && e("") == null;
      } catch {
      }
    return !1;
  });
}
var xl = ht ? function(e) {
  if (yn(e))
    return !0;
  if (!e || typeof e != "function" && typeof e != "object")
    return !1;
  try {
    ht(e, null, dn);
  } catch (t) {
    if (t !== Zt)
      return !1;
  }
  return !pn(e) && Ur(e);
} : function(e) {
  if (yn(e))
    return !0;
  if (!e || typeof e != "function" && typeof e != "object")
    return !1;
  if (Ol)
    return Ur(e);
  if (pn(e))
    return !1;
  var t = Qt.call(e);
  return t !== vl && t !== Sl && !/^\[object HTML/.test(t) ? !1 : Ur(e);
}, Pl = xl, Fl = Object.prototype.toString, Wo = Object.prototype.hasOwnProperty, Ll = function(e, t, n) {
  for (var o = 0, a = e.length; o < a; o++)
    Wo.call(e, o) && (n == null ? t(e[o], o, e) : t.call(n, e[o], o, e));
}, Bl = function(e, t, n) {
  for (var o = 0, a = e.length; o < a; o++)
    n == null ? t(e.charAt(o), o, e) : t.call(n, e.charAt(o), o, e);
}, kl = function(e, t, n) {
  for (var o in e)
    Wo.call(e, o) && (n == null ? t(e[o], o, e) : t.call(n, e[o], o, e));
};
function Nl(r) {
  return Fl.call(r) === "[object Array]";
}
var Ml = function(e, t, n) {
  if (!Pl(t))
    throw new TypeError("iterator must be a function");
  var o;
  arguments.length >= 3 && (o = n), Nl(e) ? Ll(e, t, o) : typeof e == "string" ? Bl(e, t, o) : kl(e, t, o);
}, Dl = [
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
], jr = Dl, Ul = typeof globalThis > "u" ? Ce : globalThis, jl = function() {
  for (var e = [], t = 0; t < jr.length; t++)
    typeof Ul[jr[t]] == "function" && (e[e.length] = jr[t]);
  return e;
}, qo = { exports: {} }, pi = br, $l = Co, ct = Bt, yi = _t, Hl = function(e, t, n) {
  if (!e || typeof e != "object" && typeof e != "function")
    throw new ct("`obj` must be an object or a function`");
  if (typeof t != "string" && typeof t != "symbol")
    throw new ct("`property` must be a string or a symbol`");
  if (arguments.length > 3 && typeof arguments[3] != "boolean" && arguments[3] !== null)
    throw new ct("`nonEnumerable`, if provided, must be a boolean or null");
  if (arguments.length > 4 && typeof arguments[4] != "boolean" && arguments[4] !== null)
    throw new ct("`nonWritable`, if provided, must be a boolean or null");
  if (arguments.length > 5 && typeof arguments[5] != "boolean" && arguments[5] !== null)
    throw new ct("`nonConfigurable`, if provided, must be a boolean or null");
  if (arguments.length > 6 && typeof arguments[6] != "boolean")
    throw new ct("`loose`, if provided, must be a boolean");
  var o = arguments.length > 3 ? arguments[3] : null, a = arguments.length > 4 ? arguments[4] : null, c = arguments.length > 5 ? arguments[5] : null, p = arguments.length > 6 ? arguments[6] : !1, d = !!yi && yi(e, t);
  if (pi)
    pi(e, t, {
      configurable: c === null && d ? d.configurable : !c,
      enumerable: o === null && d ? d.enumerable : !o,
      value: n,
      writable: a === null && d ? d.writable : !a
    });
  else if (p || !o && !a && !c)
    e[t] = n;
  else
    throw new $l("This environment does not support defining a property as non-configurable, non-writable, or non-enumerable.");
}, gn = br, Go = function() {
  return !!gn;
};
Go.hasArrayLengthDefineBug = function() {
  if (!gn)
    return null;
  try {
    return gn([], "length", { value: 1 }).length !== 1;
  } catch {
    return !0;
  }
};
var Wl = Go, ql = Mo, gi = Hl, Gl = Wl(), wi = _t, mi = Bt, zl = ql("%Math.floor%"), Vl = function(e, t) {
  if (typeof e != "function")
    throw new mi("`fn` is not a function");
  if (typeof t != "number" || t < 0 || t > 4294967295 || zl(t) !== t)
    throw new mi("`length` must be a positive 32-bit integer");
  var n = arguments.length > 2 && !!arguments[2], o = !0, a = !0;
  if ("length" in e && wi) {
    var c = wi(e, "length");
    c && !c.configurable && (o = !1), c && !c.writable && (a = !1);
  }
  return (o || a || !n) && (Gl ? gi(
    /** @type {Parameters<define>[0]} */
    e,
    "length",
    t,
    !0,
    !0
  ) : gi(
    /** @type {Parameters<define>[0]} */
    e,
    "length",
    t
  )), e;
}, Yl = kt, Kl = Cn, Jl = Po, Xl = function() {
  return Jl(Yl, Kl, arguments);
};
(function(r) {
  var e = Vl, t = br, n = In, o = Xl;
  r.exports = function(c) {
    var p = n(arguments), d = 1 + c.length - (arguments.length - 1);
    return e(
      p,
      d > 0 ? d : 0,
      !0
    );
  }, t ? t(r.exports, "apply", { value: o }) : r.exports.apply = o;
})(qo);
var Zl = qo.exports, cr = Ml, Ql = jl, _i = Zl, Pn = Dt, er = _t, Wt = xn, ef = Pn("Object.prototype.toString"), zo = _r(), bi = typeof globalThis > "u" ? Ce : globalThis, wn = Ql(), Fn = Pn("String.prototype.slice"), tf = Pn("Array.prototype.indexOf", !0) || function(e, t) {
  for (var n = 0; n < e.length; n += 1)
    if (e[n] === t)
      return n;
  return -1;
}, lr = { __proto__: null };
zo && er && Wt ? cr(wn, function(r) {
  var e = new bi[r]();
  if (Symbol.toStringTag in e && Wt) {
    var t = Wt(e), n = er(t, Symbol.toStringTag);
    if (!n && t) {
      var o = Wt(t);
      n = er(o, Symbol.toStringTag);
    }
    if (n && n.get) {
      var a = _i(n.get);
      lr[
        /** @type {`$${TypedArrayName}`} */
        "$" + r
      ] = a;
    }
  }
}) : cr(wn, function(r) {
  var e = new bi[r](), t = e.slice || e.set;
  if (t) {
    var n = (
      /** @type {typeof BoundSlice | typeof BoundSet} */
      // @ts-expect-error TODO FIXME
      _i(t)
    );
    lr[
      /** @type {`$${TypedArrayName}`} */
      "$" + r
    ] = n;
  }
});
function rf(r) {
  var e = !1;
  return cr(
    /** @type {Record<`$${TypedArrayName}`, Getter>} */
    lr,
    /** @param {Getter} getter @param {`$${TypedArrayName}`} typedArray */
    function(t, n) {
      if (!e)
        try {
          "$" + t(r) === n && (e = /** @type {TypedArrayName} */
          Fn(n, 1));
        } catch {
        }
    }
  ), e;
}
function nf(r) {
  var e = !1;
  return cr(
    /** @type {Record<`$${TypedArrayName}`, Getter>} */
    lr,
    /** @param {Getter} getter @param {`$${TypedArrayName}`} name */
    function(t, n) {
      if (!e)
        try {
          t(r), e = /** @type {TypedArrayName} */
          Fn(n, 1);
        } catch {
        }
    }
  ), e;
}
function of(r) {
  return tf(wn, r) > -1;
}
function sf(r) {
  if (!r || typeof r != "object")
    return !1;
  if (!zo) {
    var e = Fn(ef(r), 8, -1);
    return of(e) ? e : e !== "Object" ? !1 : nf(r);
  }
  return er ? rf(r) : null;
}
var Vo = sf, af = Vo, cf = function(e) {
  return !!af(e);
};
(function(r) {
  var e = Qc, t = _l, n = Vo, o = cf;
  function a(M) {
    return M.call.bind(M);
  }
  var c = typeof BigInt < "u", p = typeof Symbol < "u", d = a(Object.prototype.toString), g = a(Number.prototype.valueOf), w = a(String.prototype.valueOf), S = a(Boolean.prototype.valueOf);
  if (c)
    var O = a(BigInt.prototype.valueOf);
  if (p)
    var N = a(Symbol.prototype.valueOf);
  function P(M, tt) {
    if (typeof M != "object")
      return !1;
    try {
      return tt(M), !0;
    } catch {
      return !1;
    }
  }
  r.isArgumentsObject = e, r.isGeneratorFunction = t, r.isTypedArray = o;
  function $(M) {
    return typeof Promise < "u" && M instanceof Promise || M !== null && typeof M == "object" && typeof M.then == "function" && typeof M.catch == "function";
  }
  r.isPromise = $;
  function j(M) {
    return typeof ArrayBuffer < "u" && ArrayBuffer.isView ? ArrayBuffer.isView(M) : o(M) || L(M);
  }
  r.isArrayBufferView = j;
  function y(M) {
    return n(M) === "Uint8Array";
  }
  r.isUint8Array = y;
  function v(M) {
    return n(M) === "Uint8ClampedArray";
  }
  r.isUint8ClampedArray = v;
  function A(M) {
    return n(M) === "Uint16Array";
  }
  r.isUint16Array = A;
  function I(M) {
    return n(M) === "Uint32Array";
  }
  r.isUint32Array = I;
  function T(M) {
    return n(M) === "Int8Array";
  }
  r.isInt8Array = T;
  function B(M) {
    return n(M) === "Int16Array";
  }
  r.isInt16Array = B;
  function C(M) {
    return n(M) === "Int32Array";
  }
  r.isInt32Array = C;
  function D(M) {
    return n(M) === "Float32Array";
  }
  r.isFloat32Array = D;
  function U(M) {
    return n(M) === "Float64Array";
  }
  r.isFloat64Array = U;
  function Y(M) {
    return n(M) === "BigInt64Array";
  }
  r.isBigInt64Array = Y;
  function X(M) {
    return n(M) === "BigUint64Array";
  }
  r.isBigUint64Array = X;
  function E(M) {
    return d(M) === "[object Map]";
  }
  E.working = typeof Map < "u" && E(/* @__PURE__ */ new Map());
  function Z(M) {
    return typeof Map > "u" ? !1 : E.working ? E(M) : M instanceof Map;
  }
  r.isMap = Z;
  function te(M) {
    return d(M) === "[object Set]";
  }
  te.working = typeof Set < "u" && te(/* @__PURE__ */ new Set());
  function oe(M) {
    return typeof Set > "u" ? !1 : te.working ? te(M) : M instanceof Set;
  }
  r.isSet = oe;
  function de(M) {
    return d(M) === "[object WeakMap]";
  }
  de.working = typeof WeakMap < "u" && de(/* @__PURE__ */ new WeakMap());
  function ye(M) {
    return typeof WeakMap > "u" ? !1 : de.working ? de(M) : M instanceof WeakMap;
  }
  r.isWeakMap = ye;
  function ue(M) {
    return d(M) === "[object WeakSet]";
  }
  ue.working = typeof WeakSet < "u" && ue(/* @__PURE__ */ new WeakSet());
  function he(M) {
    return ue(M);
  }
  r.isWeakSet = he;
  function me(M) {
    return d(M) === "[object ArrayBuffer]";
  }
  me.working = typeof ArrayBuffer < "u" && me(new ArrayBuffer());
  function Se(M) {
    return typeof ArrayBuffer > "u" ? !1 : me.working ? me(M) : M instanceof ArrayBuffer;
  }
  r.isArrayBuffer = Se;
  function R(M) {
    return d(M) === "[object DataView]";
  }
  R.working = typeof ArrayBuffer < "u" && typeof DataView < "u" && R(new DataView(new ArrayBuffer(1), 0, 1));
  function L(M) {
    return typeof DataView > "u" ? !1 : R.working ? R(M) : M instanceof DataView;
  }
  r.isDataView = L;
  var W = typeof SharedArrayBuffer < "u" ? SharedArrayBuffer : void 0;
  function J(M) {
    return d(M) === "[object SharedArrayBuffer]";
  }
  function _(M) {
    return typeof W > "u" ? !1 : (typeof J.working > "u" && (J.working = J(new W())), J.working ? J(M) : M instanceof W);
  }
  r.isSharedArrayBuffer = _;
  function b(M) {
    return d(M) === "[object AsyncFunction]";
  }
  r.isAsyncFunction = b;
  function F(M) {
    return d(M) === "[object Map Iterator]";
  }
  r.isMapIterator = F;
  function q(M) {
    return d(M) === "[object Set Iterator]";
  }
  r.isSetIterator = q;
  function K(M) {
    return d(M) === "[object Generator]";
  }
  r.isGeneratorObject = K;
  function f(M) {
    return d(M) === "[object WebAssembly.Module]";
  }
  r.isWebAssemblyCompiledModule = f;
  function h(M) {
    return P(M, g);
  }
  r.isNumberObject = h;
  function H(M) {
    return P(M, w);
  }
  r.isStringObject = H;
  function z(M) {
    return P(M, S);
  }
  r.isBooleanObject = z;
  function ae(M) {
    return c && P(M, O);
  }
  r.isBigIntObject = ae;
  function Q(M) {
    return p && P(M, N);
  }
  r.isSymbolObject = Q;
  function ce(M) {
    return h(M) || H(M) || z(M) || ae(M) || Q(M);
  }
  r.isBoxedPrimitive = ce;
  function Ie(M) {
    return typeof Uint8Array < "u" && (Se(M) || _(M));
  }
  r.isAnyArrayBuffer = Ie, ["isProxy", "isExternal", "isModuleNamespaceObject"].forEach(function(M) {
    Object.defineProperty(r, M, {
      enumerable: !1,
      value: function() {
        throw new Error(M + " is not supported in userland");
      }
    });
  });
})(Ao);
var lf = function(e) {
  return e && typeof e == "object" && typeof e.copy == "function" && typeof e.fill == "function" && typeof e.readUInt8 == "function";
}, mn = { exports: {} };
typeof Object.create == "function" ? mn.exports = function(e, t) {
  t && (e.super_ = t, e.prototype = Object.create(t.prototype, {
    constructor: {
      value: e,
      enumerable: !1,
      writable: !0,
      configurable: !0
    }
  }));
} : mn.exports = function(e, t) {
  if (t) {
    e.super_ = t;
    var n = function() {
    };
    n.prototype = t.prototype, e.prototype = new n(), e.prototype.constructor = e;
  }
};
var bt = mn.exports;
(function(r) {
  var e = Object.getOwnPropertyDescriptors || function(L) {
    for (var W = Object.keys(L), J = {}, _ = 0; _ < W.length; _++)
      J[W[_]] = Object.getOwnPropertyDescriptor(L, W[_]);
    return J;
  }, t = /%[sdj%]/g;
  r.format = function(R) {
    if (!T(R)) {
      for (var L = [], W = 0; W < arguments.length; W++)
        L.push(c(arguments[W]));
      return L.join(" ");
    }
    for (var W = 1, J = arguments, _ = J.length, b = String(R).replace(t, function(q) {
      if (q === "%%") return "%";
      if (W >= _) return q;
      switch (q) {
        case "%s":
          return String(J[W++]);
        case "%d":
          return Number(J[W++]);
        case "%j":
          try {
            return JSON.stringify(J[W++]);
          } catch {
            return "[Circular]";
          }
        default:
          return q;
      }
    }), F = J[W]; W < _; F = J[++W])
      v(F) || !U(F) ? b += " " + F : b += " " + c(F);
    return b;
  }, r.deprecate = function(R, L) {
    if (typeof ee < "u" && ee.noDeprecation === !0)
      return R;
    if (typeof ee > "u")
      return function() {
        return r.deprecate(R, L).apply(this, arguments);
      };
    var W = !1;
    function J() {
      if (!W) {
        if (ee.throwDeprecation)
          throw new Error(L);
        ee.traceDeprecation ? console.trace(L) : console.error(L), W = !0;
      }
      return R.apply(this, arguments);
    }
    return J;
  };
  var n = {}, o = /^$/;
  if (ee.env.NODE_DEBUG) {
    var a = ee.env.NODE_DEBUG;
    a = a.replace(/[|\\{}()[\]^$+?.]/g, "\\$&").replace(/\*/g, ".*").replace(/,/g, "$|^").toUpperCase(), o = new RegExp("^" + a + "$", "i");
  }
  r.debuglog = function(R) {
    if (R = R.toUpperCase(), !n[R])
      if (o.test(R)) {
        var L = ee.pid;
        n[R] = function() {
          var W = r.format.apply(r, arguments);
          console.error("%s %d: %s", R, L, W);
        };
      } else
        n[R] = function() {
        };
    return n[R];
  };
  function c(R, L) {
    var W = {
      seen: [],
      stylize: d
    };
    return arguments.length >= 3 && (W.depth = arguments[2]), arguments.length >= 4 && (W.colors = arguments[3]), y(L) ? W.showHidden = L : L && r._extend(W, L), C(W.showHidden) && (W.showHidden = !1), C(W.depth) && (W.depth = 2), C(W.colors) && (W.colors = !1), C(W.customInspect) && (W.customInspect = !0), W.colors && (W.stylize = p), w(W, R, W.depth);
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
  function p(R, L) {
    var W = c.styles[L];
    return W ? "\x1B[" + c.colors[W][0] + "m" + R + "\x1B[" + c.colors[W][1] + "m" : R;
  }
  function d(R, L) {
    return R;
  }
  function g(R) {
    var L = {};
    return R.forEach(function(W, J) {
      L[W] = !0;
    }), L;
  }
  function w(R, L, W) {
    if (R.customInspect && L && E(L.inspect) && // Filter out the util module, it's inspect function is special
    L.inspect !== r.inspect && // Also filter out any prototype objects using the circular check.
    !(L.constructor && L.constructor.prototype === L)) {
      var J = L.inspect(W, R);
      return T(J) || (J = w(R, J, W)), J;
    }
    var _ = S(R, L);
    if (_)
      return _;
    var b = Object.keys(L), F = g(b);
    if (R.showHidden && (b = Object.getOwnPropertyNames(L)), X(L) && (b.indexOf("message") >= 0 || b.indexOf("description") >= 0))
      return O(L);
    if (b.length === 0) {
      if (E(L)) {
        var q = L.name ? ": " + L.name : "";
        return R.stylize("[Function" + q + "]", "special");
      }
      if (D(L))
        return R.stylize(RegExp.prototype.toString.call(L), "regexp");
      if (Y(L))
        return R.stylize(Date.prototype.toString.call(L), "date");
      if (X(L))
        return O(L);
    }
    var K = "", f = !1, h = ["{", "}"];
    if (j(L) && (f = !0, h = ["[", "]"]), E(L)) {
      var H = L.name ? ": " + L.name : "";
      K = " [Function" + H + "]";
    }
    if (D(L) && (K = " " + RegExp.prototype.toString.call(L)), Y(L) && (K = " " + Date.prototype.toUTCString.call(L)), X(L) && (K = " " + O(L)), b.length === 0 && (!f || L.length == 0))
      return h[0] + K + h[1];
    if (W < 0)
      return D(L) ? R.stylize(RegExp.prototype.toString.call(L), "regexp") : R.stylize("[Object]", "special");
    R.seen.push(L);
    var z;
    return f ? z = N(R, L, W, F, b) : z = b.map(function(ae) {
      return P(R, L, W, F, ae, f);
    }), R.seen.pop(), $(z, K, h);
  }
  function S(R, L) {
    if (C(L))
      return R.stylize("undefined", "undefined");
    if (T(L)) {
      var W = "'" + JSON.stringify(L).replace(/^"|"$/g, "").replace(/'/g, "\\'").replace(/\\"/g, '"') + "'";
      return R.stylize(W, "string");
    }
    if (I(L))
      return R.stylize("" + L, "number");
    if (y(L))
      return R.stylize("" + L, "boolean");
    if (v(L))
      return R.stylize("null", "null");
  }
  function O(R) {
    return "[" + Error.prototype.toString.call(R) + "]";
  }
  function N(R, L, W, J, _) {
    for (var b = [], F = 0, q = L.length; F < q; ++F)
      ue(L, String(F)) ? b.push(P(
        R,
        L,
        W,
        J,
        String(F),
        !0
      )) : b.push("");
    return _.forEach(function(K) {
      K.match(/^\d+$/) || b.push(P(
        R,
        L,
        W,
        J,
        K,
        !0
      ));
    }), b;
  }
  function P(R, L, W, J, _, b) {
    var F, q, K;
    if (K = Object.getOwnPropertyDescriptor(L, _) || { value: L[_] }, K.get ? K.set ? q = R.stylize("[Getter/Setter]", "special") : q = R.stylize("[Getter]", "special") : K.set && (q = R.stylize("[Setter]", "special")), ue(J, _) || (F = "[" + _ + "]"), q || (R.seen.indexOf(K.value) < 0 ? (v(W) ? q = w(R, K.value, null) : q = w(R, K.value, W - 1), q.indexOf(`
`) > -1 && (b ? q = q.split(`
`).map(function(f) {
      return "  " + f;
    }).join(`
`).slice(2) : q = `
` + q.split(`
`).map(function(f) {
      return "   " + f;
    }).join(`
`))) : q = R.stylize("[Circular]", "special")), C(F)) {
      if (b && _.match(/^\d+$/))
        return q;
      F = JSON.stringify("" + _), F.match(/^"([a-zA-Z_][a-zA-Z_0-9]*)"$/) ? (F = F.slice(1, -1), F = R.stylize(F, "name")) : (F = F.replace(/'/g, "\\'").replace(/\\"/g, '"').replace(/(^"|"$)/g, "'"), F = R.stylize(F, "string"));
    }
    return F + ": " + q;
  }
  function $(R, L, W) {
    var J = R.reduce(function(_, b) {
      return b.indexOf(`
`) >= 0, _ + b.replace(/\u001b\[\d\d?m/g, "").length + 1;
    }, 0);
    return J > 60 ? W[0] + (L === "" ? "" : L + `
 `) + " " + R.join(`,
  `) + " " + W[1] : W[0] + L + " " + R.join(", ") + " " + W[1];
  }
  r.types = Ao;
  function j(R) {
    return Array.isArray(R);
  }
  r.isArray = j;
  function y(R) {
    return typeof R == "boolean";
  }
  r.isBoolean = y;
  function v(R) {
    return R === null;
  }
  r.isNull = v;
  function A(R) {
    return R == null;
  }
  r.isNullOrUndefined = A;
  function I(R) {
    return typeof R == "number";
  }
  r.isNumber = I;
  function T(R) {
    return typeof R == "string";
  }
  r.isString = T;
  function B(R) {
    return typeof R == "symbol";
  }
  r.isSymbol = B;
  function C(R) {
    return R === void 0;
  }
  r.isUndefined = C;
  function D(R) {
    return U(R) && te(R) === "[object RegExp]";
  }
  r.isRegExp = D, r.types.isRegExp = D;
  function U(R) {
    return typeof R == "object" && R !== null;
  }
  r.isObject = U;
  function Y(R) {
    return U(R) && te(R) === "[object Date]";
  }
  r.isDate = Y, r.types.isDate = Y;
  function X(R) {
    return U(R) && (te(R) === "[object Error]" || R instanceof Error);
  }
  r.isError = X, r.types.isNativeError = X;
  function E(R) {
    return typeof R == "function";
  }
  r.isFunction = E;
  function Z(R) {
    return R === null || typeof R == "boolean" || typeof R == "number" || typeof R == "string" || typeof R == "symbol" || // ES6 symbol
    typeof R > "u";
  }
  r.isPrimitive = Z, r.isBuffer = lf;
  function te(R) {
    return Object.prototype.toString.call(R);
  }
  function oe(R) {
    return R < 10 ? "0" + R.toString(10) : R.toString(10);
  }
  var de = [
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
    var R = /* @__PURE__ */ new Date(), L = [
      oe(R.getHours()),
      oe(R.getMinutes()),
      oe(R.getSeconds())
    ].join(":");
    return [R.getDate(), de[R.getMonth()], L].join(" ");
  }
  r.log = function() {
    console.log("%s - %s", ye(), r.format.apply(r, arguments));
  }, r.inherits = bt, r._extend = function(R, L) {
    if (!L || !U(L)) return R;
    for (var W = Object.keys(L), J = W.length; J--; )
      R[W[J]] = L[W[J]];
    return R;
  };
  function ue(R, L) {
    return Object.prototype.hasOwnProperty.call(R, L);
  }
  var he = typeof Symbol < "u" ? Symbol("util.promisify.custom") : void 0;
  r.promisify = function(L) {
    if (typeof L != "function")
      throw new TypeError('The "original" argument must be of type Function');
    if (he && L[he]) {
      var W = L[he];
      if (typeof W != "function")
        throw new TypeError('The "util.promisify.custom" argument must be of type Function');
      return Object.defineProperty(W, he, {
        value: W,
        enumerable: !1,
        writable: !1,
        configurable: !0
      }), W;
    }
    function W() {
      for (var J, _, b = new Promise(function(K, f) {
        J = K, _ = f;
      }), F = [], q = 0; q < arguments.length; q++)
        F.push(arguments[q]);
      F.push(function(K, f) {
        K ? _(K) : J(f);
      });
      try {
        L.apply(this, F);
      } catch (K) {
        _(K);
      }
      return b;
    }
    return Object.setPrototypeOf(W, Object.getPrototypeOf(L)), he && Object.defineProperty(W, he, {
      value: W,
      enumerable: !1,
      writable: !1,
      configurable: !0
    }), Object.defineProperties(
      W,
      e(L)
    );
  }, r.promisify.custom = he;
  function me(R, L) {
    if (!R) {
      var W = new Error("Promise was rejected with a falsy value");
      W.reason = R, R = W;
    }
    return L(R);
  }
  function Se(R) {
    if (typeof R != "function")
      throw new TypeError('The "original" argument must be of type Function');
    function L() {
      for (var W = [], J = 0; J < arguments.length; J++)
        W.push(arguments[J]);
      var _ = W.pop();
      if (typeof _ != "function")
        throw new TypeError("The last argument must be of type Function");
      var b = this, F = function() {
        return _.apply(b, arguments);
      };
      R.apply(this, W).then(
        function(q) {
          ee.nextTick(F.bind(null, null, q));
        },
        function(q) {
          ee.nextTick(me.bind(null, q, F));
        }
      );
    }
    return Object.setPrototypeOf(L, Object.getPrototypeOf(R)), Object.defineProperties(
      L,
      e(R)
    ), L;
  }
  r.callbackify = Se;
})(Rn);
var $r, Ei;
function ff() {
  if (Ei) return $r;
  Ei = 1;
  function r(P, $) {
    var j = Object.keys(P);
    if (Object.getOwnPropertySymbols) {
      var y = Object.getOwnPropertySymbols(P);
      $ && (y = y.filter(function(v) {
        return Object.getOwnPropertyDescriptor(P, v).enumerable;
      })), j.push.apply(j, y);
    }
    return j;
  }
  function e(P) {
    for (var $ = 1; $ < arguments.length; $++) {
      var j = arguments[$] != null ? arguments[$] : {};
      $ % 2 ? r(Object(j), !0).forEach(function(y) {
        t(P, y, j[y]);
      }) : Object.getOwnPropertyDescriptors ? Object.defineProperties(P, Object.getOwnPropertyDescriptors(j)) : r(Object(j)).forEach(function(y) {
        Object.defineProperty(P, y, Object.getOwnPropertyDescriptor(j, y));
      });
    }
    return P;
  }
  function t(P, $, j) {
    return $ = c($), $ in P ? Object.defineProperty(P, $, { value: j, enumerable: !0, configurable: !0, writable: !0 }) : P[$] = j, P;
  }
  function n(P, $) {
    if (!(P instanceof $))
      throw new TypeError("Cannot call a class as a function");
  }
  function o(P, $) {
    for (var j = 0; j < $.length; j++) {
      var y = $[j];
      y.enumerable = y.enumerable || !1, y.configurable = !0, "value" in y && (y.writable = !0), Object.defineProperty(P, c(y.key), y);
    }
  }
  function a(P, $, j) {
    return $ && o(P.prototype, $), Object.defineProperty(P, "prototype", { writable: !1 }), P;
  }
  function c(P) {
    var $ = p(P, "string");
    return typeof $ == "symbol" ? $ : String($);
  }
  function p(P, $) {
    if (typeof P != "object" || P === null) return P;
    var j = P[Symbol.toPrimitive];
    if (j !== void 0) {
      var y = j.call(P, $);
      if (typeof y != "object") return y;
      throw new TypeError("@@toPrimitive must return a primitive value.");
    }
    return String(P);
  }
  var d = Qe, g = d.Buffer, w = Rn, S = w.inspect, O = S && S.custom || "inspect";
  function N(P, $, j) {
    g.prototype.copy.call(P, $, j);
  }
  return $r = /* @__PURE__ */ function() {
    function P() {
      n(this, P), this.head = null, this.tail = null, this.length = 0;
    }
    return a(P, [{
      key: "push",
      value: function(j) {
        var y = {
          data: j,
          next: null
        };
        this.length > 0 ? this.tail.next = y : this.head = y, this.tail = y, ++this.length;
      }
    }, {
      key: "unshift",
      value: function(j) {
        var y = {
          data: j,
          next: this.head
        };
        this.length === 0 && (this.tail = y), this.head = y, ++this.length;
      }
    }, {
      key: "shift",
      value: function() {
        if (this.length !== 0) {
          var j = this.head.data;
          return this.length === 1 ? this.head = this.tail = null : this.head = this.head.next, --this.length, j;
        }
      }
    }, {
      key: "clear",
      value: function() {
        this.head = this.tail = null, this.length = 0;
      }
    }, {
      key: "join",
      value: function(j) {
        if (this.length === 0) return "";
        for (var y = this.head, v = "" + y.data; y = y.next; ) v += j + y.data;
        return v;
      }
    }, {
      key: "concat",
      value: function(j) {
        if (this.length === 0) return g.alloc(0);
        for (var y = g.allocUnsafe(j >>> 0), v = this.head, A = 0; v; )
          N(v.data, y, A), A += v.data.length, v = v.next;
        return y;
      }
      // Consumes a specified amount of bytes or characters from the buffered data.
    }, {
      key: "consume",
      value: function(j, y) {
        var v;
        return j < this.head.data.length ? (v = this.head.data.slice(0, j), this.head.data = this.head.data.slice(j)) : j === this.head.data.length ? v = this.shift() : v = y ? this._getString(j) : this._getBuffer(j), v;
      }
    }, {
      key: "first",
      value: function() {
        return this.head.data;
      }
      // Consumes a specified amount of characters from the buffered data.
    }, {
      key: "_getString",
      value: function(j) {
        var y = this.head, v = 1, A = y.data;
        for (j -= A.length; y = y.next; ) {
          var I = y.data, T = j > I.length ? I.length : j;
          if (T === I.length ? A += I : A += I.slice(0, j), j -= T, j === 0) {
            T === I.length ? (++v, y.next ? this.head = y.next : this.head = this.tail = null) : (this.head = y, y.data = I.slice(T));
            break;
          }
          ++v;
        }
        return this.length -= v, A;
      }
      // Consumes a specified amount of bytes from the buffered data.
    }, {
      key: "_getBuffer",
      value: function(j) {
        var y = g.allocUnsafe(j), v = this.head, A = 1;
        for (v.data.copy(y), j -= v.data.length; v = v.next; ) {
          var I = v.data, T = j > I.length ? I.length : j;
          if (I.copy(y, y.length - j, 0, T), j -= T, j === 0) {
            T === I.length ? (++A, v.next ? this.head = v.next : this.head = this.tail = null) : (this.head = v, v.data = I.slice(T));
            break;
          }
          ++A;
        }
        return this.length -= A, y;
      }
      // Make sure the linked list only shows the minimal necessary information.
    }, {
      key: O,
      value: function(j, y) {
        return S(this, e(e({}, y), {}, {
          // Only inspect one level.
          depth: 0,
          // It should not recurse.
          customInspect: !1
        }));
      }
    }]), P;
  }(), $r;
}
function uf(r, e) {
  var t = this, n = this._readableState && this._readableState.destroyed, o = this._writableState && this._writableState.destroyed;
  return n || o ? (e ? e(r) : r && (this._writableState ? this._writableState.errorEmitted || (this._writableState.errorEmitted = !0, ee.nextTick(_n, this, r)) : ee.nextTick(_n, this, r)), this) : (this._readableState && (this._readableState.destroyed = !0), this._writableState && (this._writableState.destroyed = !0), this._destroy(r || null, function(a) {
    !e && a ? t._writableState ? t._writableState.errorEmitted ? ee.nextTick(tr, t) : (t._writableState.errorEmitted = !0, ee.nextTick(vi, t, a)) : ee.nextTick(vi, t, a) : e ? (ee.nextTick(tr, t), e(a)) : ee.nextTick(tr, t);
  }), this);
}
function vi(r, e) {
  _n(r, e), tr(r);
}
function tr(r) {
  r._writableState && !r._writableState.emitClose || r._readableState && !r._readableState.emitClose || r.emit("close");
}
function hf() {
  this._readableState && (this._readableState.destroyed = !1, this._readableState.reading = !1, this._readableState.ended = !1, this._readableState.endEmitted = !1), this._writableState && (this._writableState.destroyed = !1, this._writableState.ended = !1, this._writableState.ending = !1, this._writableState.finalCalled = !1, this._writableState.prefinished = !1, this._writableState.finished = !1, this._writableState.errorEmitted = !1);
}
function _n(r, e) {
  r.emit("error", e);
}
function df(r, e) {
  var t = r._readableState, n = r._writableState;
  t && t.autoDestroy || n && n.autoDestroy ? r.destroy(e) : r.emit("error", e);
}
var Yo = {
  destroy: uf,
  undestroy: hf,
  errorOrDestroy: df
}, et = {};
function pf(r, e) {
  r.prototype = Object.create(e.prototype), r.prototype.constructor = r, r.__proto__ = e;
}
var Ko = {};
function Re(r, e, t) {
  t || (t = Error);
  function n(a, c, p) {
    return typeof e == "string" ? e : e(a, c, p);
  }
  var o = /* @__PURE__ */ function(a) {
    pf(c, a);
    function c(p, d, g) {
      return a.call(this, n(p, d, g)) || this;
    }
    return c;
  }(t);
  o.prototype.name = t.name, o.prototype.code = r, Ko[r] = o;
}
function Si(r, e) {
  if (Array.isArray(r)) {
    var t = r.length;
    return r = r.map(function(n) {
      return String(n);
    }), t > 2 ? "one of ".concat(e, " ").concat(r.slice(0, t - 1).join(", "), ", or ") + r[t - 1] : t === 2 ? "one of ".concat(e, " ").concat(r[0], " or ").concat(r[1]) : "of ".concat(e, " ").concat(r[0]);
  } else
    return "of ".concat(e, " ").concat(String(r));
}
function yf(r, e, t) {
  return r.substr(0, e.length) === e;
}
function gf(r, e, t) {
  return (t === void 0 || t > r.length) && (t = r.length), r.substring(t - e.length, t) === e;
}
function wf(r, e, t) {
  return typeof t != "number" && (t = 0), t + e.length > r.length ? !1 : r.indexOf(e, t) !== -1;
}
Re("ERR_INVALID_OPT_VALUE", function(r, e) {
  return 'The value "' + e + '" is invalid for option "' + r + '"';
}, TypeError);
Re("ERR_INVALID_ARG_TYPE", function(r, e, t) {
  var n;
  typeof e == "string" && yf(e, "not ") ? (n = "must not be", e = e.replace(/^not /, "")) : n = "must be";
  var o;
  if (gf(r, " argument"))
    o = "The ".concat(r, " ").concat(n, " ").concat(Si(e, "type"));
  else {
    var a = wf(r, ".") ? "property" : "argument";
    o = 'The "'.concat(r, '" ').concat(a, " ").concat(n, " ").concat(Si(e, "type"));
  }
  return o += ". Received type ".concat(typeof t), o;
}, TypeError);
Re("ERR_STREAM_PUSH_AFTER_EOF", "stream.push() after EOF");
Re("ERR_METHOD_NOT_IMPLEMENTED", function(r) {
  return "The " + r + " method is not implemented";
});
Re("ERR_STREAM_PREMATURE_CLOSE", "Premature close");
Re("ERR_STREAM_DESTROYED", function(r) {
  return "Cannot call " + r + " after a stream was destroyed";
});
Re("ERR_MULTIPLE_CALLBACK", "Callback called multiple times");
Re("ERR_STREAM_CANNOT_PIPE", "Cannot pipe, not readable");
Re("ERR_STREAM_WRITE_AFTER_END", "write after end");
Re("ERR_STREAM_NULL_VALUES", "May not write null values to stream", TypeError);
Re("ERR_UNKNOWN_ENCODING", function(r) {
  return "Unknown encoding: " + r;
}, TypeError);
Re("ERR_STREAM_UNSHIFT_AFTER_END_EVENT", "stream.unshift() after end event");
et.codes = Ko;
var mf = et.codes.ERR_INVALID_OPT_VALUE;
function _f(r, e, t) {
  return r.highWaterMark != null ? r.highWaterMark : e ? r[t] : null;
}
function bf(r, e, t, n) {
  var o = _f(e, n, t);
  if (o != null) {
    if (!(isFinite(o) && Math.floor(o) === o) || o < 0) {
      var a = n ? t : "highWaterMark";
      throw new mf(a, o);
    }
    return Math.floor(o);
  }
  return r.objectMode ? 16 : 16 * 1024;
}
var Jo = {
  getHighWaterMark: bf
}, Ef = vf;
function vf(r, e) {
  if (Hr("noDeprecation"))
    return r;
  var t = !1;
  function n() {
    if (!t) {
      if (Hr("throwDeprecation"))
        throw new Error(e);
      Hr("traceDeprecation") ? console.trace(e) : console.warn(e), t = !0;
    }
    return r.apply(this, arguments);
  }
  return n;
}
function Hr(r) {
  try {
    if (!Ce.localStorage) return !1;
  } catch {
    return !1;
  }
  var e = Ce.localStorage[r];
  return e == null ? !1 : String(e).toLowerCase() === "true";
}
var Wr, Ti;
function Xo() {
  if (Ti) return Wr;
  Ti = 1, Wr = D;
  function r(_) {
    var b = this;
    this.next = null, this.entry = null, this.finish = function() {
      J(b, _);
    };
  }
  var e;
  D.WritableState = B;
  var t = {
    deprecate: Ef
  }, n = To, o = Qe.Buffer, a = (typeof Ce < "u" ? Ce : typeof window < "u" ? window : typeof self < "u" ? self : {}).Uint8Array || function() {
  };
  function c(_) {
    return o.from(_);
  }
  function p(_) {
    return o.isBuffer(_) || _ instanceof a;
  }
  var d = Yo, g = Jo, w = g.getHighWaterMark, S = et.codes, O = S.ERR_INVALID_ARG_TYPE, N = S.ERR_METHOD_NOT_IMPLEMENTED, P = S.ERR_MULTIPLE_CALLBACK, $ = S.ERR_STREAM_CANNOT_PIPE, j = S.ERR_STREAM_DESTROYED, y = S.ERR_STREAM_NULL_VALUES, v = S.ERR_STREAM_WRITE_AFTER_END, A = S.ERR_UNKNOWN_ENCODING, I = d.errorOrDestroy;
  bt(D, n);
  function T() {
  }
  function B(_, b, F) {
    e = e || mt(), _ = _ || {}, typeof F != "boolean" && (F = b instanceof e), this.objectMode = !!_.objectMode, F && (this.objectMode = this.objectMode || !!_.writableObjectMode), this.highWaterMark = w(this, _, "writableHighWaterMark", F), this.finalCalled = !1, this.needDrain = !1, this.ending = !1, this.ended = !1, this.finished = !1, this.destroyed = !1;
    var q = _.decodeStrings === !1;
    this.decodeStrings = !q, this.defaultEncoding = _.defaultEncoding || "utf8", this.length = 0, this.writing = !1, this.corked = 0, this.sync = !0, this.bufferProcessing = !1, this.onwrite = function(K) {
      de(b, K);
    }, this.writecb = null, this.writelen = 0, this.bufferedRequest = null, this.lastBufferedRequest = null, this.pendingcb = 0, this.prefinished = !1, this.errorEmitted = !1, this.emitClose = _.emitClose !== !1, this.autoDestroy = !!_.autoDestroy, this.bufferedRequestCount = 0, this.corkedRequestsFree = new r(this);
  }
  B.prototype.getBuffer = function() {
    for (var b = this.bufferedRequest, F = []; b; )
      F.push(b), b = b.next;
    return F;
  }, function() {
    try {
      Object.defineProperty(B.prototype, "buffer", {
        get: t.deprecate(function() {
          return this.getBuffer();
        }, "_writableState.buffer is deprecated. Use _writableState.getBuffer instead.", "DEP0003")
      });
    } catch {
    }
  }();
  var C;
  typeof Symbol == "function" && Symbol.hasInstance && typeof Function.prototype[Symbol.hasInstance] == "function" ? (C = Function.prototype[Symbol.hasInstance], Object.defineProperty(D, Symbol.hasInstance, {
    value: function(b) {
      return C.call(this, b) ? !0 : this !== D ? !1 : b && b._writableState instanceof B;
    }
  })) : C = function(b) {
    return b instanceof this;
  };
  function D(_) {
    e = e || mt();
    var b = this instanceof e;
    if (!b && !C.call(D, this)) return new D(_);
    this._writableState = new B(_, this, b), this.writable = !0, _ && (typeof _.write == "function" && (this._write = _.write), typeof _.writev == "function" && (this._writev = _.writev), typeof _.destroy == "function" && (this._destroy = _.destroy), typeof _.final == "function" && (this._final = _.final)), n.call(this);
  }
  D.prototype.pipe = function() {
    I(this, new $());
  };
  function U(_, b) {
    var F = new v();
    I(_, F), ee.nextTick(b, F);
  }
  function Y(_, b, F, q) {
    var K;
    return F === null ? K = new y() : typeof F != "string" && !b.objectMode && (K = new O("chunk", ["string", "Buffer"], F)), K ? (I(_, K), ee.nextTick(q, K), !1) : !0;
  }
  D.prototype.write = function(_, b, F) {
    var q = this._writableState, K = !1, f = !q.objectMode && p(_);
    return f && !o.isBuffer(_) && (_ = c(_)), typeof b == "function" && (F = b, b = null), f ? b = "buffer" : b || (b = q.defaultEncoding), typeof F != "function" && (F = T), q.ending ? U(this, F) : (f || Y(this, q, _, F)) && (q.pendingcb++, K = E(this, q, f, _, b, F)), K;
  }, D.prototype.cork = function() {
    this._writableState.corked++;
  }, D.prototype.uncork = function() {
    var _ = this._writableState;
    _.corked && (_.corked--, !_.writing && !_.corked && !_.bufferProcessing && _.bufferedRequest && he(this, _));
  }, D.prototype.setDefaultEncoding = function(b) {
    if (typeof b == "string" && (b = b.toLowerCase()), !(["hex", "utf8", "utf-8", "ascii", "binary", "base64", "ucs2", "ucs-2", "utf16le", "utf-16le", "raw"].indexOf((b + "").toLowerCase()) > -1)) throw new A(b);
    return this._writableState.defaultEncoding = b, this;
  }, Object.defineProperty(D.prototype, "writableBuffer", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState && this._writableState.getBuffer();
    }
  });
  function X(_, b, F) {
    return !_.objectMode && _.decodeStrings !== !1 && typeof b == "string" && (b = o.from(b, F)), b;
  }
  Object.defineProperty(D.prototype, "writableHighWaterMark", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState.highWaterMark;
    }
  });
  function E(_, b, F, q, K, f) {
    if (!F) {
      var h = X(b, q, K);
      q !== h && (F = !0, K = "buffer", q = h);
    }
    var H = b.objectMode ? 1 : q.length;
    b.length += H;
    var z = b.length < b.highWaterMark;
    if (z || (b.needDrain = !0), b.writing || b.corked) {
      var ae = b.lastBufferedRequest;
      b.lastBufferedRequest = {
        chunk: q,
        encoding: K,
        isBuf: F,
        callback: f,
        next: null
      }, ae ? ae.next = b.lastBufferedRequest : b.bufferedRequest = b.lastBufferedRequest, b.bufferedRequestCount += 1;
    } else
      Z(_, b, !1, H, q, K, f);
    return z;
  }
  function Z(_, b, F, q, K, f, h) {
    b.writelen = q, b.writecb = h, b.writing = !0, b.sync = !0, b.destroyed ? b.onwrite(new j("write")) : F ? _._writev(K, b.onwrite) : _._write(K, f, b.onwrite), b.sync = !1;
  }
  function te(_, b, F, q, K) {
    --b.pendingcb, F ? (ee.nextTick(K, q), ee.nextTick(L, _, b), _._writableState.errorEmitted = !0, I(_, q)) : (K(q), _._writableState.errorEmitted = !0, I(_, q), L(_, b));
  }
  function oe(_) {
    _.writing = !1, _.writecb = null, _.length -= _.writelen, _.writelen = 0;
  }
  function de(_, b) {
    var F = _._writableState, q = F.sync, K = F.writecb;
    if (typeof K != "function") throw new P();
    if (oe(F), b) te(_, F, q, b, K);
    else {
      var f = me(F) || _.destroyed;
      !f && !F.corked && !F.bufferProcessing && F.bufferedRequest && he(_, F), q ? ee.nextTick(ye, _, F, f, K) : ye(_, F, f, K);
    }
  }
  function ye(_, b, F, q) {
    F || ue(_, b), b.pendingcb--, q(), L(_, b);
  }
  function ue(_, b) {
    b.length === 0 && b.needDrain && (b.needDrain = !1, _.emit("drain"));
  }
  function he(_, b) {
    b.bufferProcessing = !0;
    var F = b.bufferedRequest;
    if (_._writev && F && F.next) {
      var q = b.bufferedRequestCount, K = new Array(q), f = b.corkedRequestsFree;
      f.entry = F;
      for (var h = 0, H = !0; F; )
        K[h] = F, F.isBuf || (H = !1), F = F.next, h += 1;
      K.allBuffers = H, Z(_, b, !0, b.length, K, "", f.finish), b.pendingcb++, b.lastBufferedRequest = null, f.next ? (b.corkedRequestsFree = f.next, f.next = null) : b.corkedRequestsFree = new r(b), b.bufferedRequestCount = 0;
    } else {
      for (; F; ) {
        var z = F.chunk, ae = F.encoding, Q = F.callback, ce = b.objectMode ? 1 : z.length;
        if (Z(_, b, !1, ce, z, ae, Q), F = F.next, b.bufferedRequestCount--, b.writing)
          break;
      }
      F === null && (b.lastBufferedRequest = null);
    }
    b.bufferedRequest = F, b.bufferProcessing = !1;
  }
  D.prototype._write = function(_, b, F) {
    F(new N("_write()"));
  }, D.prototype._writev = null, D.prototype.end = function(_, b, F) {
    var q = this._writableState;
    return typeof _ == "function" ? (F = _, _ = null, b = null) : typeof b == "function" && (F = b, b = null), _ != null && this.write(_, b), q.corked && (q.corked = 1, this.uncork()), q.ending || W(this, q, F), this;
  }, Object.defineProperty(D.prototype, "writableLength", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState.length;
    }
  });
  function me(_) {
    return _.ending && _.length === 0 && _.bufferedRequest === null && !_.finished && !_.writing;
  }
  function Se(_, b) {
    _._final(function(F) {
      b.pendingcb--, F && I(_, F), b.prefinished = !0, _.emit("prefinish"), L(_, b);
    });
  }
  function R(_, b) {
    !b.prefinished && !b.finalCalled && (typeof _._final == "function" && !b.destroyed ? (b.pendingcb++, b.finalCalled = !0, ee.nextTick(Se, _, b)) : (b.prefinished = !0, _.emit("prefinish")));
  }
  function L(_, b) {
    var F = me(b);
    if (F && (R(_, b), b.pendingcb === 0 && (b.finished = !0, _.emit("finish"), b.autoDestroy))) {
      var q = _._readableState;
      (!q || q.autoDestroy && q.endEmitted) && _.destroy();
    }
    return F;
  }
  function W(_, b, F) {
    b.ending = !0, L(_, b), F && (b.finished ? ee.nextTick(F) : _.once("finish", F)), b.ended = !0, _.writable = !1;
  }
  function J(_, b, F) {
    var q = _.entry;
    for (_.entry = null; q; ) {
      var K = q.callback;
      b.pendingcb--, K(F), q = q.next;
    }
    b.corkedRequestsFree.next = _;
  }
  return Object.defineProperty(D.prototype, "destroyed", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState === void 0 ? !1 : this._writableState.destroyed;
    },
    set: function(b) {
      this._writableState && (this._writableState.destroyed = b);
    }
  }), D.prototype.destroy = d.destroy, D.prototype._undestroy = d.undestroy, D.prototype._destroy = function(_, b) {
    b(_);
  }, Wr;
}
var qr, Ai;
function mt() {
  if (Ai) return qr;
  Ai = 1;
  var r = Object.keys || function(g) {
    var w = [];
    for (var S in g) w.push(S);
    return w;
  };
  qr = c;
  var e = Qo(), t = Xo();
  bt(c, e);
  for (var n = r(t.prototype), o = 0; o < n.length; o++) {
    var a = n[o];
    c.prototype[a] || (c.prototype[a] = t.prototype[a]);
  }
  function c(g) {
    if (!(this instanceof c)) return new c(g);
    e.call(this, g), t.call(this, g), this.allowHalfOpen = !0, g && (g.readable === !1 && (this.readable = !1), g.writable === !1 && (this.writable = !1), g.allowHalfOpen === !1 && (this.allowHalfOpen = !1, this.once("end", p)));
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
  function p() {
    this._writableState.ended || ee.nextTick(d, this);
  }
  function d(g) {
    g.end();
  }
  return Object.defineProperty(c.prototype, "destroyed", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._readableState === void 0 || this._writableState === void 0 ? !1 : this._readableState.destroyed && this._writableState.destroyed;
    },
    set: function(w) {
      this._readableState === void 0 || this._writableState === void 0 || (this._readableState.destroyed = w, this._writableState.destroyed = w);
    }
  }), qr;
}
var Gr = {}, Ri;
function Oi() {
  if (Ri) return Gr;
  Ri = 1;
  var r = So.Buffer, e = r.isEncoding || function(y) {
    switch (y = "" + y, y && y.toLowerCase()) {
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
  function t(y) {
    if (!y) return "utf8";
    for (var v; ; )
      switch (y) {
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
          return y;
        default:
          if (v) return;
          y = ("" + y).toLowerCase(), v = !0;
      }
  }
  function n(y) {
    var v = t(y);
    if (typeof v != "string" && (r.isEncoding === e || !e(y))) throw new Error("Unknown encoding: " + y);
    return v || y;
  }
  Gr.StringDecoder = o;
  function o(y) {
    this.encoding = n(y);
    var v;
    switch (this.encoding) {
      case "utf16le":
        this.text = S, this.end = O, v = 4;
        break;
      case "utf8":
        this.fillLast = d, v = 4;
        break;
      case "base64":
        this.text = N, this.end = P, v = 3;
        break;
      default:
        this.write = $, this.end = j;
        return;
    }
    this.lastNeed = 0, this.lastTotal = 0, this.lastChar = r.allocUnsafe(v);
  }
  o.prototype.write = function(y) {
    if (y.length === 0) return "";
    var v, A;
    if (this.lastNeed) {
      if (v = this.fillLast(y), v === void 0) return "";
      A = this.lastNeed, this.lastNeed = 0;
    } else
      A = 0;
    return A < y.length ? v ? v + this.text(y, A) : this.text(y, A) : v || "";
  }, o.prototype.end = w, o.prototype.text = g, o.prototype.fillLast = function(y) {
    if (this.lastNeed <= y.length)
      return y.copy(this.lastChar, this.lastTotal - this.lastNeed, 0, this.lastNeed), this.lastChar.toString(this.encoding, 0, this.lastTotal);
    y.copy(this.lastChar, this.lastTotal - this.lastNeed, 0, y.length), this.lastNeed -= y.length;
  };
  function a(y) {
    return y <= 127 ? 0 : y >> 5 === 6 ? 2 : y >> 4 === 14 ? 3 : y >> 3 === 30 ? 4 : y >> 6 === 2 ? -1 : -2;
  }
  function c(y, v, A) {
    var I = v.length - 1;
    if (I < A) return 0;
    var T = a(v[I]);
    return T >= 0 ? (T > 0 && (y.lastNeed = T - 1), T) : --I < A || T === -2 ? 0 : (T = a(v[I]), T >= 0 ? (T > 0 && (y.lastNeed = T - 2), T) : --I < A || T === -2 ? 0 : (T = a(v[I]), T >= 0 ? (T > 0 && (T === 2 ? T = 0 : y.lastNeed = T - 3), T) : 0));
  }
  function p(y, v, A) {
    if ((v[0] & 192) !== 128)
      return y.lastNeed = 0, "�";
    if (y.lastNeed > 1 && v.length > 1) {
      if ((v[1] & 192) !== 128)
        return y.lastNeed = 1, "�";
      if (y.lastNeed > 2 && v.length > 2 && (v[2] & 192) !== 128)
        return y.lastNeed = 2, "�";
    }
  }
  function d(y) {
    var v = this.lastTotal - this.lastNeed, A = p(this, y);
    if (A !== void 0) return A;
    if (this.lastNeed <= y.length)
      return y.copy(this.lastChar, v, 0, this.lastNeed), this.lastChar.toString(this.encoding, 0, this.lastTotal);
    y.copy(this.lastChar, v, 0, y.length), this.lastNeed -= y.length;
  }
  function g(y, v) {
    var A = c(this, y, v);
    if (!this.lastNeed) return y.toString("utf8", v);
    this.lastTotal = A;
    var I = y.length - (A - this.lastNeed);
    return y.copy(this.lastChar, 0, I), y.toString("utf8", v, I);
  }
  function w(y) {
    var v = y && y.length ? this.write(y) : "";
    return this.lastNeed ? v + "�" : v;
  }
  function S(y, v) {
    if ((y.length - v) % 2 === 0) {
      var A = y.toString("utf16le", v);
      if (A) {
        var I = A.charCodeAt(A.length - 1);
        if (I >= 55296 && I <= 56319)
          return this.lastNeed = 2, this.lastTotal = 4, this.lastChar[0] = y[y.length - 2], this.lastChar[1] = y[y.length - 1], A.slice(0, -1);
      }
      return A;
    }
    return this.lastNeed = 1, this.lastTotal = 2, this.lastChar[0] = y[y.length - 1], y.toString("utf16le", v, y.length - 1);
  }
  function O(y) {
    var v = y && y.length ? this.write(y) : "";
    if (this.lastNeed) {
      var A = this.lastTotal - this.lastNeed;
      return v + this.lastChar.toString("utf16le", 0, A);
    }
    return v;
  }
  function N(y, v) {
    var A = (y.length - v) % 3;
    return A === 0 ? y.toString("base64", v) : (this.lastNeed = 3 - A, this.lastTotal = 3, A === 1 ? this.lastChar[0] = y[y.length - 1] : (this.lastChar[0] = y[y.length - 2], this.lastChar[1] = y[y.length - 1]), y.toString("base64", v, y.length - A));
  }
  function P(y) {
    var v = y && y.length ? this.write(y) : "";
    return this.lastNeed ? v + this.lastChar.toString("base64", 0, 3 - this.lastNeed) : v;
  }
  function $(y) {
    return y.toString(this.encoding);
  }
  function j(y) {
    return y && y.length ? this.write(y) : "";
  }
  return Gr;
}
var Ci = et.codes.ERR_STREAM_PREMATURE_CLOSE;
function Sf(r) {
  var e = !1;
  return function() {
    if (!e) {
      e = !0;
      for (var t = arguments.length, n = new Array(t), o = 0; o < t; o++)
        n[o] = arguments[o];
      r.apply(this, n);
    }
  };
}
function Tf() {
}
function Af(r) {
  return r.setHeader && typeof r.abort == "function";
}
function Zo(r, e, t) {
  if (typeof e == "function") return Zo(r, null, e);
  e || (e = {}), t = Sf(t || Tf);
  var n = e.readable || e.readable !== !1 && r.readable, o = e.writable || e.writable !== !1 && r.writable, a = function() {
    r.writable || p();
  }, c = r._writableState && r._writableState.finished, p = function() {
    o = !1, c = !0, n || t.call(r);
  }, d = r._readableState && r._readableState.endEmitted, g = function() {
    n = !1, d = !0, o || t.call(r);
  }, w = function(P) {
    t.call(r, P);
  }, S = function() {
    var P;
    if (n && !d)
      return (!r._readableState || !r._readableState.ended) && (P = new Ci()), t.call(r, P);
    if (o && !c)
      return (!r._writableState || !r._writableState.ended) && (P = new Ci()), t.call(r, P);
  }, O = function() {
    r.req.on("finish", p);
  };
  return Af(r) ? (r.on("complete", p), r.on("abort", S), r.req ? O() : r.on("request", O)) : o && !r._writableState && (r.on("end", a), r.on("close", a)), r.on("end", g), r.on("finish", p), e.error !== !1 && r.on("error", w), r.on("close", S), function() {
    r.removeListener("complete", p), r.removeListener("abort", S), r.removeListener("request", O), r.req && r.req.removeListener("finish", p), r.removeListener("end", a), r.removeListener("close", a), r.removeListener("finish", p), r.removeListener("end", g), r.removeListener("error", w), r.removeListener("close", S);
  };
}
var Ln = Zo, zr, Ii;
function Rf() {
  if (Ii) return zr;
  Ii = 1;
  var r;
  function e(A, I, T) {
    return I = t(I), I in A ? Object.defineProperty(A, I, { value: T, enumerable: !0, configurable: !0, writable: !0 }) : A[I] = T, A;
  }
  function t(A) {
    var I = n(A, "string");
    return typeof I == "symbol" ? I : String(I);
  }
  function n(A, I) {
    if (typeof A != "object" || A === null) return A;
    var T = A[Symbol.toPrimitive];
    if (T !== void 0) {
      var B = T.call(A, I);
      if (typeof B != "object") return B;
      throw new TypeError("@@toPrimitive must return a primitive value.");
    }
    return (I === "string" ? String : Number)(A);
  }
  var o = Ln, a = Symbol("lastResolve"), c = Symbol("lastReject"), p = Symbol("error"), d = Symbol("ended"), g = Symbol("lastPromise"), w = Symbol("handlePromise"), S = Symbol("stream");
  function O(A, I) {
    return {
      value: A,
      done: I
    };
  }
  function N(A) {
    var I = A[a];
    if (I !== null) {
      var T = A[S].read();
      T !== null && (A[g] = null, A[a] = null, A[c] = null, I(O(T, !1)));
    }
  }
  function P(A) {
    ee.nextTick(N, A);
  }
  function $(A, I) {
    return function(T, B) {
      A.then(function() {
        if (I[d]) {
          T(O(void 0, !0));
          return;
        }
        I[w](T, B);
      }, B);
    };
  }
  var j = Object.getPrototypeOf(function() {
  }), y = Object.setPrototypeOf((r = {
    get stream() {
      return this[S];
    },
    next: function() {
      var I = this, T = this[p];
      if (T !== null)
        return Promise.reject(T);
      if (this[d])
        return Promise.resolve(O(void 0, !0));
      if (this[S].destroyed)
        return new Promise(function(U, Y) {
          ee.nextTick(function() {
            I[p] ? Y(I[p]) : U(O(void 0, !0));
          });
        });
      var B = this[g], C;
      if (B)
        C = new Promise($(B, this));
      else {
        var D = this[S].read();
        if (D !== null)
          return Promise.resolve(O(D, !1));
        C = new Promise(this[w]);
      }
      return this[g] = C, C;
    }
  }, e(r, Symbol.asyncIterator, function() {
    return this;
  }), e(r, "return", function() {
    var I = this;
    return new Promise(function(T, B) {
      I[S].destroy(null, function(C) {
        if (C) {
          B(C);
          return;
        }
        T(O(void 0, !0));
      });
    });
  }), r), j), v = function(I) {
    var T, B = Object.create(y, (T = {}, e(T, S, {
      value: I,
      writable: !0
    }), e(T, a, {
      value: null,
      writable: !0
    }), e(T, c, {
      value: null,
      writable: !0
    }), e(T, p, {
      value: null,
      writable: !0
    }), e(T, d, {
      value: I._readableState.endEmitted,
      writable: !0
    }), e(T, w, {
      value: function(D, U) {
        var Y = B[S].read();
        Y ? (B[g] = null, B[a] = null, B[c] = null, D(O(Y, !1))) : (B[a] = D, B[c] = U);
      },
      writable: !0
    }), T));
    return B[g] = null, o(I, function(C) {
      if (C && C.code !== "ERR_STREAM_PREMATURE_CLOSE") {
        var D = B[c];
        D !== null && (B[g] = null, B[a] = null, B[c] = null, D(C)), B[p] = C;
        return;
      }
      var U = B[a];
      U !== null && (B[g] = null, B[a] = null, B[c] = null, U(O(void 0, !0))), B[d] = !0;
    }), I.on("readable", P.bind(null, B)), B;
  };
  return zr = v, zr;
}
var Vr, xi;
function Of() {
  return xi || (xi = 1, Vr = function() {
    throw new Error("Readable.from is not available in the browser");
  }), Vr;
}
var Yr, Pi;
function Qo() {
  if (Pi) return Yr;
  Pi = 1, Yr = U;
  var r;
  U.ReadableState = D, wr.EventEmitter;
  var e = function(h, H) {
    return h.listeners(H).length;
  }, t = To, n = Qe.Buffer, o = (typeof Ce < "u" ? Ce : typeof window < "u" ? window : typeof self < "u" ? self : {}).Uint8Array || function() {
  };
  function a(f) {
    return n.from(f);
  }
  function c(f) {
    return n.isBuffer(f) || f instanceof o;
  }
  var p = Rn, d;
  p && p.debuglog ? d = p.debuglog("stream") : d = function() {
  };
  var g = ff(), w = Yo, S = Jo, O = S.getHighWaterMark, N = et.codes, P = N.ERR_INVALID_ARG_TYPE, $ = N.ERR_STREAM_PUSH_AFTER_EOF, j = N.ERR_METHOD_NOT_IMPLEMENTED, y = N.ERR_STREAM_UNSHIFT_AFTER_END_EVENT, v, A, I;
  bt(U, t);
  var T = w.errorOrDestroy, B = ["error", "close", "destroy", "pause", "resume"];
  function C(f, h, H) {
    if (typeof f.prependListener == "function") return f.prependListener(h, H);
    !f._events || !f._events[h] ? f.on(h, H) : Array.isArray(f._events[h]) ? f._events[h].unshift(H) : f._events[h] = [H, f._events[h]];
  }
  function D(f, h, H) {
    r = r || mt(), f = f || {}, typeof H != "boolean" && (H = h instanceof r), this.objectMode = !!f.objectMode, H && (this.objectMode = this.objectMode || !!f.readableObjectMode), this.highWaterMark = O(this, f, "readableHighWaterMark", H), this.buffer = new g(), this.length = 0, this.pipes = null, this.pipesCount = 0, this.flowing = null, this.ended = !1, this.endEmitted = !1, this.reading = !1, this.sync = !0, this.needReadable = !1, this.emittedReadable = !1, this.readableListening = !1, this.resumeScheduled = !1, this.paused = !0, this.emitClose = f.emitClose !== !1, this.autoDestroy = !!f.autoDestroy, this.destroyed = !1, this.defaultEncoding = f.defaultEncoding || "utf8", this.awaitDrain = 0, this.readingMore = !1, this.decoder = null, this.encoding = null, f.encoding && (v || (v = Oi().StringDecoder), this.decoder = new v(f.encoding), this.encoding = f.encoding);
  }
  function U(f) {
    if (r = r || mt(), !(this instanceof U)) return new U(f);
    var h = this instanceof r;
    this._readableState = new D(f, this, h), this.readable = !0, f && (typeof f.read == "function" && (this._read = f.read), typeof f.destroy == "function" && (this._destroy = f.destroy)), t.call(this);
  }
  Object.defineProperty(U.prototype, "destroyed", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._readableState === void 0 ? !1 : this._readableState.destroyed;
    },
    set: function(h) {
      this._readableState && (this._readableState.destroyed = h);
    }
  }), U.prototype.destroy = w.destroy, U.prototype._undestroy = w.undestroy, U.prototype._destroy = function(f, h) {
    h(f);
  }, U.prototype.push = function(f, h) {
    var H = this._readableState, z;
    return H.objectMode ? z = !0 : typeof f == "string" && (h = h || H.defaultEncoding, h !== H.encoding && (f = n.from(f, h), h = ""), z = !0), Y(this, f, h, !1, z);
  }, U.prototype.unshift = function(f) {
    return Y(this, f, null, !0, !1);
  };
  function Y(f, h, H, z, ae) {
    d("readableAddChunk", h);
    var Q = f._readableState;
    if (h === null)
      Q.reading = !1, de(f, Q);
    else {
      var ce;
      if (ae || (ce = E(Q, h)), ce)
        T(f, ce);
      else if (Q.objectMode || h && h.length > 0)
        if (typeof h != "string" && !Q.objectMode && Object.getPrototypeOf(h) !== n.prototype && (h = a(h)), z)
          Q.endEmitted ? T(f, new y()) : X(f, Q, h, !0);
        else if (Q.ended)
          T(f, new $());
        else {
          if (Q.destroyed)
            return !1;
          Q.reading = !1, Q.decoder && !H ? (h = Q.decoder.write(h), Q.objectMode || h.length !== 0 ? X(f, Q, h, !1) : he(f, Q)) : X(f, Q, h, !1);
        }
      else z || (Q.reading = !1, he(f, Q));
    }
    return !Q.ended && (Q.length < Q.highWaterMark || Q.length === 0);
  }
  function X(f, h, H, z) {
    h.flowing && h.length === 0 && !h.sync ? (h.awaitDrain = 0, f.emit("data", H)) : (h.length += h.objectMode ? 1 : H.length, z ? h.buffer.unshift(H) : h.buffer.push(H), h.needReadable && ye(f)), he(f, h);
  }
  function E(f, h) {
    var H;
    return !c(h) && typeof h != "string" && h !== void 0 && !f.objectMode && (H = new P("chunk", ["string", "Buffer", "Uint8Array"], h)), H;
  }
  U.prototype.isPaused = function() {
    return this._readableState.flowing === !1;
  }, U.prototype.setEncoding = function(f) {
    v || (v = Oi().StringDecoder);
    var h = new v(f);
    this._readableState.decoder = h, this._readableState.encoding = this._readableState.decoder.encoding;
    for (var H = this._readableState.buffer.head, z = ""; H !== null; )
      z += h.write(H.data), H = H.next;
    return this._readableState.buffer.clear(), z !== "" && this._readableState.buffer.push(z), this._readableState.length = z.length, this;
  };
  var Z = 1073741824;
  function te(f) {
    return f >= Z ? f = Z : (f--, f |= f >>> 1, f |= f >>> 2, f |= f >>> 4, f |= f >>> 8, f |= f >>> 16, f++), f;
  }
  function oe(f, h) {
    return f <= 0 || h.length === 0 && h.ended ? 0 : h.objectMode ? 1 : f !== f ? h.flowing && h.length ? h.buffer.head.data.length : h.length : (f > h.highWaterMark && (h.highWaterMark = te(f)), f <= h.length ? f : h.ended ? h.length : (h.needReadable = !0, 0));
  }
  U.prototype.read = function(f) {
    d("read", f), f = parseInt(f, 10);
    var h = this._readableState, H = f;
    if (f !== 0 && (h.emittedReadable = !1), f === 0 && h.needReadable && ((h.highWaterMark !== 0 ? h.length >= h.highWaterMark : h.length > 0) || h.ended))
      return d("read: emitReadable", h.length, h.ended), h.length === 0 && h.ended ? F(this) : ye(this), null;
    if (f = oe(f, h), f === 0 && h.ended)
      return h.length === 0 && F(this), null;
    var z = h.needReadable;
    d("need readable", z), (h.length === 0 || h.length - f < h.highWaterMark) && (z = !0, d("length less than watermark", z)), h.ended || h.reading ? (z = !1, d("reading or ended", z)) : z && (d("do read"), h.reading = !0, h.sync = !0, h.length === 0 && (h.needReadable = !0), this._read(h.highWaterMark), h.sync = !1, h.reading || (f = oe(H, h)));
    var ae;
    return f > 0 ? ae = b(f, h) : ae = null, ae === null ? (h.needReadable = h.length <= h.highWaterMark, f = 0) : (h.length -= f, h.awaitDrain = 0), h.length === 0 && (h.ended || (h.needReadable = !0), H !== f && h.ended && F(this)), ae !== null && this.emit("data", ae), ae;
  };
  function de(f, h) {
    if (d("onEofChunk"), !h.ended) {
      if (h.decoder) {
        var H = h.decoder.end();
        H && H.length && (h.buffer.push(H), h.length += h.objectMode ? 1 : H.length);
      }
      h.ended = !0, h.sync ? ye(f) : (h.needReadable = !1, h.emittedReadable || (h.emittedReadable = !0, ue(f)));
    }
  }
  function ye(f) {
    var h = f._readableState;
    d("emitReadable", h.needReadable, h.emittedReadable), h.needReadable = !1, h.emittedReadable || (d("emitReadable", h.flowing), h.emittedReadable = !0, ee.nextTick(ue, f));
  }
  function ue(f) {
    var h = f._readableState;
    d("emitReadable_", h.destroyed, h.length, h.ended), !h.destroyed && (h.length || h.ended) && (f.emit("readable"), h.emittedReadable = !1), h.needReadable = !h.flowing && !h.ended && h.length <= h.highWaterMark, _(f);
  }
  function he(f, h) {
    h.readingMore || (h.readingMore = !0, ee.nextTick(me, f, h));
  }
  function me(f, h) {
    for (; !h.reading && !h.ended && (h.length < h.highWaterMark || h.flowing && h.length === 0); ) {
      var H = h.length;
      if (d("maybeReadMore read 0"), f.read(0), H === h.length)
        break;
    }
    h.readingMore = !1;
  }
  U.prototype._read = function(f) {
    T(this, new j("_read()"));
  }, U.prototype.pipe = function(f, h) {
    var H = this, z = this._readableState;
    switch (z.pipesCount) {
      case 0:
        z.pipes = f;
        break;
      case 1:
        z.pipes = [z.pipes, f];
        break;
      default:
        z.pipes.push(f);
        break;
    }
    z.pipesCount += 1, d("pipe count=%d opts=%j", z.pipesCount, h);
    var ae = (!h || h.end !== !1) && f !== ee.stdout && f !== ee.stderr, Q = ae ? Ie : qe;
    z.endEmitted ? ee.nextTick(Q) : H.once("end", Q), f.on("unpipe", ce);
    function ce(ke, Ne) {
      d("onunpipe"), ke === H && Ne && Ne.hasUnpiped === !1 && (Ne.hasUnpiped = !0, Ut());
    }
    function Ie() {
      d("onend"), f.end();
    }
    var M = Se(H);
    f.on("drain", M);
    var tt = !1;
    function Ut() {
      d("cleanup"), f.removeListener("close", rt), f.removeListener("finish", nt), f.removeListener("drain", M), f.removeListener("error", Ee), f.removeListener("unpipe", ce), H.removeListener("end", Ie), H.removeListener("end", qe), H.removeListener("data", _e), tt = !0, z.awaitDrain && (!f._writableState || f._writableState.needDrain) && M();
    }
    H.on("data", _e);
    function _e(ke) {
      d("ondata");
      var Ne = f.write(ke);
      d("dest.write", Ne), Ne === !1 && ((z.pipesCount === 1 && z.pipes === f || z.pipesCount > 1 && K(z.pipes, f) !== -1) && !tt && (d("false write response, pause", z.awaitDrain), z.awaitDrain++), H.pause());
    }
    function Ee(ke) {
      d("onerror", ke), qe(), f.removeListener("error", Ee), e(f, "error") === 0 && T(f, ke);
    }
    C(f, "error", Ee);
    function rt() {
      f.removeListener("finish", nt), qe();
    }
    f.once("close", rt);
    function nt() {
      d("onfinish"), f.removeListener("close", rt), qe();
    }
    f.once("finish", nt);
    function qe() {
      d("unpipe"), H.unpipe(f);
    }
    return f.emit("pipe", H), z.flowing || (d("pipe resume"), H.resume()), f;
  };
  function Se(f) {
    return function() {
      var H = f._readableState;
      d("pipeOnDrain", H.awaitDrain), H.awaitDrain && H.awaitDrain--, H.awaitDrain === 0 && e(f, "data") && (H.flowing = !0, _(f));
    };
  }
  U.prototype.unpipe = function(f) {
    var h = this._readableState, H = {
      hasUnpiped: !1
    };
    if (h.pipesCount === 0) return this;
    if (h.pipesCount === 1)
      return f && f !== h.pipes ? this : (f || (f = h.pipes), h.pipes = null, h.pipesCount = 0, h.flowing = !1, f && f.emit("unpipe", this, H), this);
    if (!f) {
      var z = h.pipes, ae = h.pipesCount;
      h.pipes = null, h.pipesCount = 0, h.flowing = !1;
      for (var Q = 0; Q < ae; Q++) z[Q].emit("unpipe", this, {
        hasUnpiped: !1
      });
      return this;
    }
    var ce = K(h.pipes, f);
    return ce === -1 ? this : (h.pipes.splice(ce, 1), h.pipesCount -= 1, h.pipesCount === 1 && (h.pipes = h.pipes[0]), f.emit("unpipe", this, H), this);
  }, U.prototype.on = function(f, h) {
    var H = t.prototype.on.call(this, f, h), z = this._readableState;
    return f === "data" ? (z.readableListening = this.listenerCount("readable") > 0, z.flowing !== !1 && this.resume()) : f === "readable" && !z.endEmitted && !z.readableListening && (z.readableListening = z.needReadable = !0, z.flowing = !1, z.emittedReadable = !1, d("on readable", z.length, z.reading), z.length ? ye(this) : z.reading || ee.nextTick(L, this)), H;
  }, U.prototype.addListener = U.prototype.on, U.prototype.removeListener = function(f, h) {
    var H = t.prototype.removeListener.call(this, f, h);
    return f === "readable" && ee.nextTick(R, this), H;
  }, U.prototype.removeAllListeners = function(f) {
    var h = t.prototype.removeAllListeners.apply(this, arguments);
    return (f === "readable" || f === void 0) && ee.nextTick(R, this), h;
  };
  function R(f) {
    var h = f._readableState;
    h.readableListening = f.listenerCount("readable") > 0, h.resumeScheduled && !h.paused ? h.flowing = !0 : f.listenerCount("data") > 0 && f.resume();
  }
  function L(f) {
    d("readable nexttick read 0"), f.read(0);
  }
  U.prototype.resume = function() {
    var f = this._readableState;
    return f.flowing || (d("resume"), f.flowing = !f.readableListening, W(this, f)), f.paused = !1, this;
  };
  function W(f, h) {
    h.resumeScheduled || (h.resumeScheduled = !0, ee.nextTick(J, f, h));
  }
  function J(f, h) {
    d("resume", h.reading), h.reading || f.read(0), h.resumeScheduled = !1, f.emit("resume"), _(f), h.flowing && !h.reading && f.read(0);
  }
  U.prototype.pause = function() {
    return d("call pause flowing=%j", this._readableState.flowing), this._readableState.flowing !== !1 && (d("pause"), this._readableState.flowing = !1, this.emit("pause")), this._readableState.paused = !0, this;
  };
  function _(f) {
    var h = f._readableState;
    for (d("flow", h.flowing); h.flowing && f.read() !== null; ) ;
  }
  U.prototype.wrap = function(f) {
    var h = this, H = this._readableState, z = !1;
    f.on("end", function() {
      if (d("wrapped end"), H.decoder && !H.ended) {
        var ce = H.decoder.end();
        ce && ce.length && h.push(ce);
      }
      h.push(null);
    }), f.on("data", function(ce) {
      if (d("wrapped data"), H.decoder && (ce = H.decoder.write(ce)), !(H.objectMode && ce == null) && !(!H.objectMode && (!ce || !ce.length))) {
        var Ie = h.push(ce);
        Ie || (z = !0, f.pause());
      }
    });
    for (var ae in f)
      this[ae] === void 0 && typeof f[ae] == "function" && (this[ae] = /* @__PURE__ */ function(Ie) {
        return function() {
          return f[Ie].apply(f, arguments);
        };
      }(ae));
    for (var Q = 0; Q < B.length; Q++)
      f.on(B[Q], this.emit.bind(this, B[Q]));
    return this._read = function(ce) {
      d("wrapped _read", ce), z && (z = !1, f.resume());
    }, this;
  }, typeof Symbol == "function" && (U.prototype[Symbol.asyncIterator] = function() {
    return A === void 0 && (A = Rf()), A(this);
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
    set: function(h) {
      this._readableState && (this._readableState.flowing = h);
    }
  }), U._fromList = b, Object.defineProperty(U.prototype, "readableLength", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._readableState.length;
    }
  });
  function b(f, h) {
    if (h.length === 0) return null;
    var H;
    return h.objectMode ? H = h.buffer.shift() : !f || f >= h.length ? (h.decoder ? H = h.buffer.join("") : h.buffer.length === 1 ? H = h.buffer.first() : H = h.buffer.concat(h.length), h.buffer.clear()) : H = h.buffer.consume(f, h.decoder), H;
  }
  function F(f) {
    var h = f._readableState;
    d("endReadable", h.endEmitted), h.endEmitted || (h.ended = !0, ee.nextTick(q, h, f));
  }
  function q(f, h) {
    if (d("endReadableNT", f.endEmitted, f.length), !f.endEmitted && f.length === 0 && (f.endEmitted = !0, h.readable = !1, h.emit("end"), f.autoDestroy)) {
      var H = h._writableState;
      (!H || H.autoDestroy && H.finished) && h.destroy();
    }
  }
  typeof Symbol == "function" && (U.from = function(f, h) {
    return I === void 0 && (I = Of()), I(U, f, h);
  });
  function K(f, h) {
    for (var H = 0, z = f.length; H < z; H++)
      if (f[H] === h) return H;
    return -1;
  }
  return Yr;
}
var es = He, vr = et.codes, Cf = vr.ERR_METHOD_NOT_IMPLEMENTED, If = vr.ERR_MULTIPLE_CALLBACK, xf = vr.ERR_TRANSFORM_ALREADY_TRANSFORMING, Pf = vr.ERR_TRANSFORM_WITH_LENGTH_0, Sr = mt();
bt(He, Sr);
function Ff(r, e) {
  var t = this._transformState;
  t.transforming = !1;
  var n = t.writecb;
  if (n === null)
    return this.emit("error", new If());
  t.writechunk = null, t.writecb = null, e != null && this.push(e), n(r);
  var o = this._readableState;
  o.reading = !1, (o.needReadable || o.length < o.highWaterMark) && this._read(o.highWaterMark);
}
function He(r) {
  if (!(this instanceof He)) return new He(r);
  Sr.call(this, r), this._transformState = {
    afterTransform: Ff.bind(this),
    needTransform: !1,
    transforming: !1,
    writecb: null,
    writechunk: null,
    writeencoding: null
  }, this._readableState.needReadable = !0, this._readableState.sync = !1, r && (typeof r.transform == "function" && (this._transform = r.transform), typeof r.flush == "function" && (this._flush = r.flush)), this.on("prefinish", Lf);
}
function Lf() {
  var r = this;
  typeof this._flush == "function" && !this._readableState.destroyed ? this._flush(function(e, t) {
    Fi(r, e, t);
  }) : Fi(this, null, null);
}
He.prototype.push = function(r, e) {
  return this._transformState.needTransform = !1, Sr.prototype.push.call(this, r, e);
};
He.prototype._transform = function(r, e, t) {
  t(new Cf("_transform()"));
};
He.prototype._write = function(r, e, t) {
  var n = this._transformState;
  if (n.writecb = t, n.writechunk = r, n.writeencoding = e, !n.transforming) {
    var o = this._readableState;
    (n.needTransform || o.needReadable || o.length < o.highWaterMark) && this._read(o.highWaterMark);
  }
};
He.prototype._read = function(r) {
  var e = this._transformState;
  e.writechunk !== null && !e.transforming ? (e.transforming = !0, this._transform(e.writechunk, e.writeencoding, e.afterTransform)) : e.needTransform = !0;
};
He.prototype._destroy = function(r, e) {
  Sr.prototype._destroy.call(this, r, function(t) {
    e(t);
  });
};
function Fi(r, e, t) {
  if (e) return r.emit("error", e);
  if (t != null && r.push(t), r._writableState.length) throw new Pf();
  if (r._transformState.transforming) throw new xf();
  return r.push(null);
}
var Bf = Lt, ts = es;
bt(Lt, ts);
function Lt(r) {
  if (!(this instanceof Lt)) return new Lt(r);
  ts.call(this, r);
}
Lt.prototype._transform = function(r, e, t) {
  t(null, r);
};
var Kr;
function kf(r) {
  var e = !1;
  return function() {
    e || (e = !0, r.apply(void 0, arguments));
  };
}
var rs = et.codes, Nf = rs.ERR_MISSING_ARGS, Mf = rs.ERR_STREAM_DESTROYED;
function Li(r) {
  if (r) throw r;
}
function Df(r) {
  return r.setHeader && typeof r.abort == "function";
}
function Uf(r, e, t, n) {
  n = kf(n);
  var o = !1;
  r.on("close", function() {
    o = !0;
  }), Kr === void 0 && (Kr = Ln), Kr(r, {
    readable: e,
    writable: t
  }, function(c) {
    if (c) return n(c);
    o = !0, n();
  });
  var a = !1;
  return function(c) {
    if (!o && !a) {
      if (a = !0, Df(r)) return r.abort();
      if (typeof r.destroy == "function") return r.destroy();
      n(c || new Mf("pipe"));
    }
  };
}
function Bi(r) {
  r();
}
function jf(r, e) {
  return r.pipe(e);
}
function $f(r) {
  return !r.length || typeof r[r.length - 1] != "function" ? Li : r.pop();
}
function Hf() {
  for (var r = arguments.length, e = new Array(r), t = 0; t < r; t++)
    e[t] = arguments[t];
  var n = $f(e);
  if (Array.isArray(e[0]) && (e = e[0]), e.length < 2)
    throw new Nf("streams");
  var o, a = e.map(function(c, p) {
    var d = p < e.length - 1, g = p > 0;
    return Uf(c, d, g, function(w) {
      o || (o = w), w && a.forEach(Bi), !d && (a.forEach(Bi), n(o));
    });
  });
  return e.reduce(jf);
}
var Wf = Hf;
(function(r, e) {
  e = r.exports = Qo(), e.Stream = e, e.Readable = e, e.Writable = Xo(), e.Duplex = mt(), e.Transform = es, e.PassThrough = Bf, e.finished = Ln, e.pipeline = Wf;
})(fn, fn.exports);
var ns = fn.exports;
function ki(r, e) {
  for (const t in e)
    Object.defineProperty(r, t, {
      value: e[t],
      enumerable: !0,
      configurable: !0
    });
  return r;
}
function qf(r, e, t) {
  if (!r || typeof r == "string")
    throw new TypeError("Please pass an Error to err-code");
  t || (t = {}), typeof e == "object" && (t = e, e = ""), e && (t.code = e);
  try {
    return ki(r, t);
  } catch {
    t.message = r.message, t.stack = r.stack;
    const o = function() {
    };
    return o.prototype = Object.create(Object.getPrototypeOf(r)), ki(new o(), t);
  }
}
var Gf = qf;
/*! simple-peer. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
const zf = yr("simple-peer"), is = Pa, Ni = An, Vf = ns, Jr = mr, ie = Gf, { Buffer: Yf } = Qe, Xr = 64 * 1024, Kf = 5 * 1e3, Jf = 5 * 1e3;
function Mi(r) {
  return r.replace(/a=ice-options:trickle\s\n/g, "");
}
function Xf(r) {
  console.warn(r);
}
let Tr = class bn extends Vf.Duplex {
  constructor(e) {
    if (e = Object.assign({
      allowHalfOpen: !1
    }, e), super(e), this._id = Ni(4).toString("hex").slice(0, 7), this._debug("new peer %o", e), this.channelName = e.initiator ? e.channelName || Ni(20).toString("hex") : null, this.initiator = e.initiator || !1, this.channelConfig = e.channelConfig || bn.channelConfig, this.channelNegotiated = this.channelConfig.negotiated, this.config = Object.assign({}, bn.config, e.config), this.offerOptions = e.offerOptions || {}, this.answerOptions = e.answerOptions || {}, this.sdpTransform = e.sdpTransform || ((t) => t), this.streams = e.streams || (e.stream ? [e.stream] : []), this.trickle = e.trickle !== void 0 ? e.trickle : !0, this.allowHalfTrickle = e.allowHalfTrickle !== void 0 ? e.allowHalfTrickle : !1, this.iceCompleteTimeout = e.iceCompleteTimeout || Kf, this.destroyed = !1, this.destroying = !1, this._connected = !1, this.remoteAddress = void 0, this.remoteFamily = void 0, this.remotePort = void 0, this.localAddress = void 0, this.localFamily = void 0, this.localPort = void 0, this._wrtc = e.wrtc && typeof e.wrtc == "object" ? e.wrtc : is(), !this._wrtc)
      throw ie(typeof window > "u" ? new Error("No WebRTC support: Specify `opts.wrtc` option in this environment") : new Error("No WebRTC support: Not a supported browser"), "ERR_WEBRTC_SUPPORT");
    this._pcReady = !1, this._channelReady = !1, this._iceComplete = !1, this._iceCompleteTimer = null, this._channel = null, this._pendingCandidates = [], this._isNegotiating = !1, this._firstNegotiation = !0, this._batchedNegotiation = !1, this._queuedNegotiation = !1, this._sendersAwaitingStable = [], this._senderMap = /* @__PURE__ */ new Map(), this._closingInterval = null, this._remoteTracks = [], this._remoteStreams = [], this._chunk = null, this._cb = null, this._interval = null;
    try {
      this._pc = new this._wrtc.RTCPeerConnection(this.config);
    } catch (t) {
      this.destroy(ie(t, "ERR_PC_CONSTRUCTOR"));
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
      this.destroy(ie(t, "ERR_PC_PEER_IDENTITY"));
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
      if (this.destroyed) throw ie(new Error("cannot signal after peer is destroyed"), "ERR_DESTROYED");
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
        this.destroy(ie(t, "ERR_SET_REMOTE_DESCRIPTION"));
      }), !e.sdp && !e.candidate && !e.renegotiate && !e.transceiverRequest && this.destroy(ie(new Error("signal() called with invalid signal data"), "ERR_SIGNALING"));
    }
  }
  _addIceCandidate(e) {
    const t = new this._wrtc.RTCIceCandidate(e);
    this._pc.addIceCandidate(t).catch((n) => {
      !t.address || t.address.endsWith(".local") ? Xf("Ignoring unsupported ICE candidate.") : this.destroy(ie(n, "ERR_ADD_ICE_CANDIDATE"));
    });
  }
  /**
   * Send text/binary data to the remote peer.
   * @param {ArrayBufferView|ArrayBuffer|Buffer|string|Blob} chunk
   */
  send(e) {
    if (!this.destroying) {
      if (this.destroyed) throw ie(new Error("cannot send after peer is destroyed"), "ERR_DESTROYED");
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
      if (this.destroyed) throw ie(new Error("cannot addTransceiver after peer is destroyed"), "ERR_DESTROYED");
      if (this._debug("addTransceiver()"), this.initiator)
        try {
          this._pc.addTransceiver(e, t), this._needsNegotiation();
        } catch (n) {
          this.destroy(ie(n, "ERR_ADD_TRANSCEIVER"));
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
      if (this.destroyed) throw ie(new Error("cannot addStream after peer is destroyed"), "ERR_DESTROYED");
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
    if (this.destroyed) throw ie(new Error("cannot addTrack after peer is destroyed"), "ERR_DESTROYED");
    this._debug("addTrack()");
    const n = this._senderMap.get(e) || /* @__PURE__ */ new Map();
    let o = n.get(t);
    if (!o)
      o = this._pc.addTrack(e, t), n.set(t, o), this._senderMap.set(e, n), this._needsNegotiation();
    else throw o.removed ? ie(new Error("Track has been removed. You should enable/disable tracks that you want to re-add."), "ERR_SENDER_REMOVED") : ie(new Error("Track has already been added to that stream."), "ERR_SENDER_ALREADY_ADDED");
  }
  /**
   * Replace a MediaStreamTrack by another in the connection.
   * @param {MediaStreamTrack} oldTrack
   * @param {MediaStreamTrack} newTrack
   * @param {MediaStream} stream
   */
  replaceTrack(e, t, n) {
    if (this.destroying) return;
    if (this.destroyed) throw ie(new Error("cannot replaceTrack after peer is destroyed"), "ERR_DESTROYED");
    this._debug("replaceTrack()");
    const o = this._senderMap.get(e), a = o ? o.get(n) : null;
    if (!a)
      throw ie(new Error("Cannot replace track that was never added."), "ERR_TRACK_NOT_ADDED");
    t && this._senderMap.set(t, o), a.replaceTrack != null ? a.replaceTrack(t) : this.destroy(ie(new Error("replaceTrack is not supported in this browser"), "ERR_UNSUPPORTED_REPLACETRACK"));
  }
  /**
   * Remove a MediaStreamTrack from the connection.
   * @param {MediaStreamTrack} track
   * @param {MediaStream} stream
   */
  removeTrack(e, t) {
    if (this.destroying) return;
    if (this.destroyed) throw ie(new Error("cannot removeTrack after peer is destroyed"), "ERR_DESTROYED");
    this._debug("removeSender()");
    const n = this._senderMap.get(e), o = n ? n.get(t) : null;
    if (!o)
      throw ie(new Error("Cannot remove track that was never added."), "ERR_TRACK_NOT_ADDED");
    try {
      o.removed = !0, this._pc.removeTrack(o);
    } catch (a) {
      a.name === "NS_ERROR_UNEXPECTED" ? this._sendersAwaitingStable.push(o) : this.destroy(ie(a, "ERR_REMOVE_TRACK"));
    }
    this._needsNegotiation();
  }
  /**
   * Remove a MediaStream from the connection.
   * @param {MediaStream} stream
   */
  removeStream(e) {
    if (!this.destroying) {
      if (this.destroyed) throw ie(new Error("cannot removeStream after peer is destroyed"), "ERR_DESTROYED");
      this._debug("removeSenders()"), e.getTracks().forEach((t) => {
        this.removeTrack(t, e);
      });
    }
  }
  _needsNegotiation() {
    this._debug("_needsNegotiation"), !this._batchedNegotiation && (this._batchedNegotiation = !0, Jr(() => {
      this._batchedNegotiation = !1, this.initiator || !this._firstNegotiation ? (this._debug("starting batched negotiation"), this.negotiate()) : this._debug("non-initiator initial negotiation request discarded"), this._firstNegotiation = !1;
    }));
  }
  negotiate() {
    if (!this.destroying) {
      if (this.destroyed) throw ie(new Error("cannot negotiate after peer is destroyed"), "ERR_DESTROYED");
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
    this.destroyed || this.destroying || (this.destroying = !0, this._debug("destroying (error: %s)", e && (e.message || e)), Jr(() => {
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
      return this.destroy(ie(new Error("Data channel event is missing `channel` property"), "ERR_DATA_CHANNEL"));
    this._channel = e.channel, this._channel.binaryType = "arraybuffer", typeof this._channel.bufferedAmountLowThreshold == "number" && (this._channel.bufferedAmountLowThreshold = Xr), this.channelName = this._channel.label, this._channel.onmessage = (n) => {
      this._onChannelMessage(n);
    }, this._channel.onbufferedamountlow = () => {
      this._onChannelBufferedAmountLow();
    }, this._channel.onopen = () => {
      this._onChannelOpen();
    }, this._channel.onclose = () => {
      this._onChannelClose();
    }, this._channel.onerror = (n) => {
      const o = n.error instanceof Error ? n.error : new Error(`Datachannel error: ${n.message} ${n.filename}:${n.lineno}:${n.colno}`);
      this.destroy(ie(o, "ERR_DATA_CHANNEL"));
    };
    let t = !1;
    this._closingInterval = setInterval(() => {
      this._channel && this._channel.readyState === "closing" ? (t && this._onChannelClose(), t = !0) : t = !1;
    }, Jf);
  }
  _read() {
  }
  _write(e, t, n) {
    if (this.destroyed) return n(ie(new Error("cannot write after peer is destroyed"), "ERR_DATA_CHANNEL"));
    if (this._connected) {
      try {
        this.send(e);
      } catch (o) {
        return this.destroy(ie(o, "ERR_DATA_CHANNEL"));
      }
      this._channel.bufferedAmount > Xr ? (this._debug("start backpressure: bufferedAmount %d", this._channel.bufferedAmount), this._cb = n) : n(null);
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
      !this.trickle && !this.allowHalfTrickle && (e.sdp = Mi(e.sdp)), e.sdp = this.sdpTransform(e.sdp);
      const t = () => {
        if (this.destroyed) return;
        const a = this._pc.localDescription || e;
        this._debug("signal"), this.emit("signal", {
          type: a.type,
          sdp: a.sdp
        });
      }, n = () => {
        this._debug("createOffer success"), !this.destroyed && (this.trickle || this._iceComplete ? t() : this.once("_iceComplete", t));
      }, o = (a) => {
        this.destroy(ie(a, "ERR_SET_LOCAL_DESCRIPTION"));
      };
      this._pc.setLocalDescription(e).then(n).catch(o);
    }).catch((e) => {
      this.destroy(ie(e, "ERR_CREATE_OFFER"));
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
      !this.trickle && !this.allowHalfTrickle && (e.sdp = Mi(e.sdp)), e.sdp = this.sdpTransform(e.sdp);
      const t = () => {
        if (this.destroyed) return;
        const a = this._pc.localDescription || e;
        this._debug("signal"), this.emit("signal", {
          type: a.type,
          sdp: a.sdp
        }), this.initiator || this._requestMissingTransceivers();
      }, n = () => {
        this.destroyed || (this.trickle || this._iceComplete ? t() : this.once("_iceComplete", t));
      }, o = (a) => {
        this.destroy(ie(a, "ERR_SET_LOCAL_DESCRIPTION"));
      };
      this._pc.setLocalDescription(e).then(n).catch(o);
    }).catch((e) => {
      this.destroy(ie(e, "ERR_CREATE_ANSWER"));
    });
  }
  _onConnectionStateChange() {
    this.destroyed || this._pc.connectionState === "failed" && this.destroy(ie(new Error("Connection failed."), "ERR_CONNECTION_FAILURE"));
  }
  _onIceStateChange() {
    if (this.destroyed) return;
    const e = this._pc.iceConnectionState, t = this._pc.iceGatheringState;
    this._debug(
      "iceStateChange (connection: %s) (gathering: %s)",
      e,
      t
    ), this.emit("iceStateChange", e, t), (e === "connected" || e === "completed") && (this._pcReady = !0, this._maybeReady()), e === "failed" && this.destroy(ie(new Error("Ice connection failed."), "ERR_ICE_CONNECTION_FAILURE")), e === "closed" && this.destroy(ie(new Error("Ice connection closed."), "ERR_ICE_CONNECTION_CLOSED"));
  }
  getStats(e) {
    const t = (n) => (Object.prototype.toString.call(n.values) === "[object Array]" && n.values.forEach((o) => {
      Object.assign(n, o);
    }), n);
    this._pc.getStats.length === 0 || this._isReactNativeWebrtc ? this._pc.getStats().then((n) => {
      const o = [];
      n.forEach((a) => {
        o.push(t(a));
      }), e(null, o);
    }, (n) => e(n)) : this._pc.getStats.length > 0 ? this._pc.getStats((n) => {
      if (this.destroyed) return;
      const o = [];
      n.result().forEach((a) => {
        const c = {};
        a.names().forEach((p) => {
          c[p] = a.stat(p);
        }), c.id = a.id, c.type = a.type, c.timestamp = a.timestamp, o.push(t(c));
      }), e(null, o);
    }, (n) => e(n)) : e(null, []);
  }
  _maybeReady() {
    if (this._debug("maybeReady pc %s channel %s", this._pcReady, this._channelReady), this._connected || this._connecting || !this._pcReady || !this._channelReady) return;
    this._connecting = !0;
    const e = () => {
      this.destroyed || this.getStats((t, n) => {
        if (this.destroyed) return;
        t && (n = []);
        const o = {}, a = {}, c = {};
        let p = !1;
        n.forEach((g) => {
          (g.type === "remotecandidate" || g.type === "remote-candidate") && (o[g.id] = g), (g.type === "localcandidate" || g.type === "local-candidate") && (a[g.id] = g), (g.type === "candidatepair" || g.type === "candidate-pair") && (c[g.id] = g);
        });
        const d = (g) => {
          p = !0;
          let w = a[g.localCandidateId];
          w && (w.ip || w.address) ? (this.localAddress = w.ip || w.address, this.localPort = Number(w.port)) : w && w.ipAddress ? (this.localAddress = w.ipAddress, this.localPort = Number(w.portNumber)) : typeof g.googLocalAddress == "string" && (w = g.googLocalAddress.split(":"), this.localAddress = w[0], this.localPort = Number(w[1])), this.localAddress && (this.localFamily = this.localAddress.includes(":") ? "IPv6" : "IPv4");
          let S = o[g.remoteCandidateId];
          S && (S.ip || S.address) ? (this.remoteAddress = S.ip || S.address, this.remotePort = Number(S.port)) : S && S.ipAddress ? (this.remoteAddress = S.ipAddress, this.remotePort = Number(S.portNumber)) : typeof g.googRemoteAddress == "string" && (S = g.googRemoteAddress.split(":"), this.remoteAddress = S[0], this.remotePort = Number(S[1])), this.remoteAddress && (this.remoteFamily = this.remoteAddress.includes(":") ? "IPv6" : "IPv4"), this._debug(
            "connect local: %s:%s remote: %s:%s",
            this.localAddress,
            this.localPort,
            this.remoteAddress,
            this.remotePort
          );
        };
        if (n.forEach((g) => {
          g.type === "transport" && g.selectedCandidatePairId && d(c[g.selectedCandidatePairId]), (g.type === "googCandidatePair" && g.googActiveConnection === "true" || (g.type === "candidatepair" || g.type === "candidate-pair") && g.selected) && d(g);
        }), !p && (!Object.keys(c).length || Object.keys(a).length)) {
          setTimeout(e, 100);
          return;
        } else
          this._connecting = !1, this._connected = !0;
        if (this._chunk) {
          try {
            this.send(this._chunk);
          } catch (w) {
            return this.destroy(ie(w, "ERR_DATA_CHANNEL"));
          }
          this._chunk = null, this._debug('sent chunk from "write before connect"');
          const g = this._cb;
          this._cb = null, g(null);
        }
        typeof this._channel.bufferedAmountLowThreshold != "number" && (this._interval = setInterval(() => this._onInterval(), 150), this._interval.unref && this._interval.unref()), this._debug("connect"), this.emit("connect");
      });
    };
    e();
  }
  _onInterval() {
    !this._cb || !this._channel || this._channel.bufferedAmount > Xr || this._onChannelBufferedAmountLow();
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
    t instanceof ArrayBuffer && (t = Yf.from(t)), this.push(t);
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
      }), !this._remoteStreams.some((n) => n.id === t.id) && (this._remoteStreams.push(t), Jr(() => {
        this._debug("on stream"), this.emit("stream", t);
      }));
    });
  }
  _debug() {
    const e = [].slice.call(arguments);
    e[0] = "[" + this._id + "] " + e[0], zf.apply(null, e);
  }
};
Tr.WEBRTC_SUPPORT = !!is();
Tr.config = {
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
Tr.channelConfig = {};
var os = Tr, Bn = {};
const Zf = {}, Qf = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  default: Zf
}, Symbol.toStringTag, { value: "Module" })), Et = /* @__PURE__ */ ha(Qf);
(function(r) {
  r.DEFAULT_ANNOUNCE_PEERS = 50, r.MAX_ANNOUNCE_PEERS = 82, r.binaryToHex = (t) => (typeof t != "string" && (t = String(t)), Ae.from(t, "binary").toString("hex")), r.hexToBinary = (t) => (typeof t != "string" && (t = String(t)), Ae.from(t, "hex").toString("binary")), r.parseUrl = (t) => {
    const n = new URL(t.replace(/^udp:/, "http:"));
    return t.match(/^udp:/) && Object.defineProperties(n, {
      href: { value: n.href.replace(/^http/, "udp") },
      protocol: { value: n.protocol.replace(/^http/, "udp") },
      origin: { value: n.origin.replace(/^http/, "udp") }
    }), n;
  }, Object.assign(r, Et);
})(Bn);
var ss = { exports: {} };
(function(r) {
  var e = function() {
    function t(O, N) {
      return N != null && O instanceof N;
    }
    var n;
    try {
      n = Map;
    } catch {
      n = function() {
      };
    }
    var o;
    try {
      o = Set;
    } catch {
      o = function() {
      };
    }
    var a;
    try {
      a = Promise;
    } catch {
      a = function() {
      };
    }
    function c(O, N, P, $, j) {
      typeof N == "object" && (P = N.depth, $ = N.prototype, j = N.includeNonEnumerable, N = N.circular);
      var y = [], v = [], A = typeof Ae < "u";
      typeof N > "u" && (N = !0), typeof P > "u" && (P = 1 / 0);
      function I(T, B) {
        if (T === null)
          return null;
        if (B === 0)
          return T;
        var C, D;
        if (typeof T != "object")
          return T;
        if (t(T, n))
          C = new n();
        else if (t(T, o))
          C = new o();
        else if (t(T, a))
          C = new a(function(ye, ue) {
            T.then(function(he) {
              ye(I(he, B - 1));
            }, function(he) {
              ue(I(he, B - 1));
            });
          });
        else if (c.__isArray(T))
          C = [];
        else if (c.__isRegExp(T))
          C = new RegExp(T.source, S(T)), T.lastIndex && (C.lastIndex = T.lastIndex);
        else if (c.__isDate(T))
          C = new Date(T.getTime());
        else {
          if (A && Ae.isBuffer(T))
            return Ae.allocUnsafe ? C = Ae.allocUnsafe(T.length) : C = new Ae(T.length), T.copy(C), C;
          t(T, Error) ? C = Object.create(T) : typeof $ > "u" ? (D = Object.getPrototypeOf(T), C = Object.create(D)) : (C = Object.create($), D = $);
        }
        if (N) {
          var U = y.indexOf(T);
          if (U != -1)
            return v[U];
          y.push(T), v.push(C);
        }
        t(T, n) && T.forEach(function(ye, ue) {
          var he = I(ue, B - 1), me = I(ye, B - 1);
          C.set(he, me);
        }), t(T, o) && T.forEach(function(ye) {
          var ue = I(ye, B - 1);
          C.add(ue);
        });
        for (var Y in T) {
          var X;
          D && (X = Object.getOwnPropertyDescriptor(D, Y)), !(X && X.set == null) && (C[Y] = I(T[Y], B - 1));
        }
        if (Object.getOwnPropertySymbols)
          for (var E = Object.getOwnPropertySymbols(T), Y = 0; Y < E.length; Y++) {
            var Z = E[Y], te = Object.getOwnPropertyDescriptor(T, Z);
            te && !te.enumerable && !j || (C[Z] = I(T[Z], B - 1), te.enumerable || Object.defineProperty(C, Z, {
              enumerable: !1
            }));
          }
        if (j)
          for (var oe = Object.getOwnPropertyNames(T), Y = 0; Y < oe.length; Y++) {
            var de = oe[Y], te = Object.getOwnPropertyDescriptor(T, de);
            te && te.enumerable || (C[de] = I(T[de], B - 1), Object.defineProperty(C, de, {
              enumerable: !1
            }));
          }
        return C;
      }
      return I(O, P);
    }
    c.clonePrototype = function(N) {
      if (N === null)
        return null;
      var P = function() {
      };
      return P.prototype = N, new P();
    };
    function p(O) {
      return Object.prototype.toString.call(O);
    }
    c.__objToStr = p;
    function d(O) {
      return typeof O == "object" && p(O) === "[object Date]";
    }
    c.__isDate = d;
    function g(O) {
      return typeof O == "object" && p(O) === "[object Array]";
    }
    c.__isArray = g;
    function w(O) {
      return typeof O == "object" && p(O) === "[object RegExp]";
    }
    c.__isRegExp = w;
    function S(O) {
      var N = "";
      return O.global && (N += "g"), O.ignoreCase && (N += "i"), O.multiline && (N += "m"), N;
    }
    return c.__getRegExpFlags = S, c;
  }();
  r.exports && (r.exports = e);
})(ss);
var eu = ss.exports;
const tu = yr("simple-websocket"), ru = An, nu = ns, Di = mr, It = Et, Ot = typeof It != "function" ? WebSocket : It, Ui = 64 * 1024;
let as = class extends nu.Duplex {
  constructor(e = {}) {
    if (typeof e == "string" && (e = { url: e }), e = Object.assign({
      allowHalfOpen: !1
    }, e), super(e), e.url == null && e.socket == null)
      throw new Error("Missing required `url` or `socket` option");
    if (e.url != null && e.socket != null)
      throw new Error("Must specify either `url` or `socket` option, not both");
    if (this._id = ru(4).toString("hex").slice(0, 7), this._debug("new websocket: %o", e), this.connected = !1, this.destroyed = !1, this._chunk = null, this._cb = null, this._interval = null, e.socket)
      this.url = e.socket.url, this._ws = e.socket, this.connected = e.socket.readyState === Ot.OPEN;
    else {
      this.url = e.url;
      try {
        typeof It == "function" ? this._ws = new Ot(e.url, null, {
          ...e,
          encoding: void 0
          // encoding option breaks ws internals
        }) : this._ws = new Ot(e.url);
      } catch (t) {
        Di(() => this.destroy(t));
        return;
      }
    }
    this._ws.binaryType = "arraybuffer", e.socket && this.connected ? Di(() => this._handleOpen()) : this._ws.onopen = () => this._handleOpen(), this._ws.onmessage = (t) => this._handleMessage(t), this._ws.onclose = () => this._handleClose(), this._ws.onerror = (t) => this._handleError(t), this._handleFinishBound = () => this._handleFinish(), this.once("finish", this._handleFinishBound);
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
        const n = this._ws, o = () => {
          n.onclose = null;
        };
        if (n.readyState === Ot.CLOSED)
          o();
        else
          try {
            n.onclose = o, n.close();
          } catch {
            o();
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
      } catch (o) {
        return this.destroy(o);
      }
      typeof It != "function" && this._ws.bufferedAmount > Ui ? (this._debug("start backpressure: bufferedAmount %d", this._ws.bufferedAmount), this._cb = n) : n(null);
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
      typeof It != "function" && (this._interval = setInterval(() => this._onInterval(), 150), this._interval.unref && this._interval.unref()), this._debug("connect"), this.emit("connect");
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
    if (!this._cb || !this._ws || this._ws.bufferedAmount > Ui)
      return;
    this._debug("ending backpressure: bufferedAmount %d", this._ws.bufferedAmount);
    const e = this._cb;
    this._cb = null, e(null);
  }
  _debug() {
    const e = [].slice.call(arguments);
    e[0] = "[" + this._id + "] " + e[0], tu.apply(null, e);
  }
};
as.WEBSOCKET_SUPPORT = !!Ot;
var iu = as;
const ou = wr;
let su = class extends ou {
  constructor(e, t) {
    super(), this.client = e, this.announceUrl = t, this.interval = null, this.destroyed = !1;
  }
  setInterval(e) {
    e == null && (e = this.DEFAULT_ANNOUNCE_INTERVAL), clearInterval(this.interval), e && (this.interval = setInterval(() => {
      this.announce(this.client._defaultAnnounceOpts());
    }, e), this.interval.unref && this.interval.unref());
  }
};
var au = su;
const cu = eu, Oe = yr("bittorrent-tracker:websocket-tracker"), lu = os, fu = An, uu = iu, hu = Et, Ye = Bn, du = au, De = {}, pu = 10 * 1e3, yu = 60 * 60 * 1e3, gu = 5 * 60 * 1e3, wu = 50 * 1e3;
let kn = class extends du {
  constructor(e, t) {
    super(e, t), Oe("new websocket tracker %s", t), this.peers = {}, this.socket = null, this.reconnecting = !1, this.retries = 0, this.reconnectTimer = null, this.expectingResponse = !1, this._openSocket();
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
      this._generateOffers(n, (o) => {
        t.numwant = n, t.offers = o, this._send(t);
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
      info_hash: Array.isArray(e.infoHash) && e.infoHash.length > 0 ? e.infoHash.map((o) => o.toString("binary")) : e.infoHash && e.infoHash.toString("binary") || this.client._infoHashBinary
    };
    this._send(n);
  }
  destroy(e = ji) {
    if (this.destroyed) return e(null);
    this.destroyed = !0, clearInterval(this.interval), clearTimeout(this.reconnectTimer);
    for (const a in this.peers) {
      const c = this.peers[a];
      clearTimeout(c.trackerTimeout), c.destroy();
    }
    if (this.peers = null, this.socket && (this.socket.removeListener("connect", this._onSocketConnectBound), this.socket.removeListener("data", this._onSocketDataBound), this.socket.removeListener("close", this._onSocketCloseBound), this.socket.removeListener("error", this._onSocketErrorBound), this.socket = null), this._onSocketConnectBound = null, this._onSocketErrorBound = null, this._onSocketDataBound = null, this._onSocketCloseBound = null, De[this.announceUrl] && (De[this.announceUrl].consumers -= 1), De[this.announceUrl].consumers > 0) return e();
    let t = De[this.announceUrl];
    delete De[this.announceUrl], t.on("error", ji), t.once("close", e);
    let n;
    if (!this.expectingResponse) return o();
    n = setTimeout(o, Ye.DESTROY_TIMEOUT), t.once("data", o);
    function o() {
      n && (clearTimeout(n), n = null), t.removeListener("data", o), t.destroy(), t = null;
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
    }, this.socket = De[this.announceUrl], this.socket)
      De[this.announceUrl].consumers += 1, this.socket.connected && this._onSocketConnectBound();
    else {
      const e = new URL(this.announceUrl);
      let t;
      this.client._proxyOpts && (t = e.protocol === "wss:" ? this.client._proxyOpts.httpsAgent : this.client._proxyOpts.httpAgent, !t && this.client._proxyOpts.socksProxy && (t = new hu.Agent(cu(this.client._proxyOpts.socksProxy), e.protocol === "wss:"))), this.socket = De[this.announceUrl] = new uu({ url: this.announceUrl, agent: t }), this.socket.consumers = 1, this.socket.once("connect", this._onSocketConnectBound);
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
      Oe(
        "ignoring websocket data from %s for %s (looking for %s: reused socket)",
        this.announceUrl,
        Ye.binaryToHex(e.info_hash),
        this.client.infoHash
      );
      return;
    }
    if (e.peer_id && e.peer_id === this.client._peerIdBinary)
      return;
    Oe(
      "received %s from %s for %s",
      JSON.stringify(e),
      this.announceUrl,
      this.client.infoHash
    );
    const t = e["failure reason"];
    if (t) return this.client.emit("warning", new Error(t));
    const n = e["warning message"];
    n && this.client.emit("warning", new Error(n));
    const o = e.interval || e["min interval"];
    o && this.setInterval(o * 1e3);
    const a = e["tracker id"];
    if (a && (this._trackerId = a), e.complete != null) {
      const p = Object.assign({}, e, {
        announce: this.announceUrl,
        infoHash: Ye.binaryToHex(e.info_hash)
      });
      this.client.emit("update", p);
    }
    let c;
    if (e.offer && e.peer_id && (Oe("creating peer (from remote offer)"), c = this._createPeer(), c.id = Ye.binaryToHex(e.peer_id), c.once("signal", (p) => {
      const d = {
        action: "announce",
        info_hash: this.client._infoHashBinary,
        peer_id: this.client._peerIdBinary,
        to_peer_id: e.peer_id,
        answer: p,
        offer_id: e.offer_id
      };
      this._trackerId && (d.trackerid = this._trackerId), this._send(d);
    }), this.client.emit("peer", c), c.signal(e.offer)), e.answer && e.peer_id) {
      const p = Ye.binaryToHex(e.offer_id);
      c = this.peers[p], c ? (c.id = Ye.binaryToHex(e.peer_id), this.client.emit("peer", c), c.signal(e.answer), clearTimeout(c.trackerTimeout), c.trackerTimeout = null, delete this.peers[p]) : Oe(`got unexpected answer: ${JSON.stringify(e.answer)}`);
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
      const o = Object.assign(e[n], {
        announce: this.announceUrl,
        infoHash: Ye.binaryToHex(n)
      });
      this.client.emit("scrape", o);
    });
  }
  _onSocketClose() {
    this.destroyed || (this.destroy(), this._startReconnectTimer());
  }
  _onSocketError(e) {
    this.destroyed || (this.destroy(), this.client.emit("warning", e), this._startReconnectTimer());
  }
  _startReconnectTimer() {
    const e = Math.floor(Math.random() * gu) + Math.min(Math.pow(2, this.retries) * pu, yu);
    this.reconnecting = !0, clearTimeout(this.reconnectTimer), this.reconnectTimer = setTimeout(() => {
      this.retries++, this._openSocket();
    }, e), this.reconnectTimer.unref && this.reconnectTimer.unref(), Oe("reconnecting socket in %s ms", e);
  }
  _send(e) {
    if (this.destroyed) return;
    this.expectingResponse = !0;
    const t = JSON.stringify(e);
    Oe("send %s", t), this.socket.send(t);
  }
  _generateOffers(e, t) {
    const n = this, o = [];
    Oe("generating %s offers", e);
    for (let p = 0; p < e; ++p)
      a();
    c();
    function a() {
      const p = fu(20).toString("hex");
      Oe("creating peer (from _generateOffers)");
      const d = n.peers[p] = n._createPeer({ initiator: !0 });
      d.once("signal", (g) => {
        o.push({
          offer: g,
          offer_id: Ye.hexToBinary(p)
        }), c();
      }), d.trackerTimeout = setTimeout(() => {
        Oe("tracker timeout: destroying peer"), d.trackerTimeout = null, delete n.peers[p], d.destroy();
      }, wu), d.trackerTimeout.unref && d.trackerTimeout.unref();
    }
    function c() {
      o.length === e && (Oe("generated %s offers", e), t(o));
    }
  }
  _createPeer(e) {
    const t = this;
    e = Object.assign({
      trickle: !1,
      config: t.client._rtcConfig,
      wrtc: t.client._wrtc
    }, e);
    const n = new lu(e);
    return n.once("error", o), n.once("connect", a), n;
    function o(c) {
      t.client.emit("warning", new Error(`Connection error: ${c.message}`)), n.destroy();
    }
    function a() {
      n.removeListener("error", o), n.removeListener("connect", a);
    }
  }
};
kn.prototype.DEFAULT_ANNOUNCE_INTERVAL = 30 * 1e3;
kn._socketPool = De;
function ji() {
}
var mu = kn;
const Ke = yr("bittorrent-tracker:client"), _u = wr, bu = Oa, Eu = Ca, vu = os, Su = mr, $i = Bn, Hi = Et, Wi = Et, Tu = mu;
let En = class extends _u {
  constructor(e = {}) {
    if (super(), !e.peerId) throw new Error("Option `peerId` is required");
    if (!e.infoHash) throw new Error("Option `infoHash` is required");
    if (!e.announce) throw new Error("Option `announce` is required");
    if (!ee.browser && !e.port) throw new Error("Option `port` is required");
    this.peerId = typeof e.peerId == "string" ? e.peerId : e.peerId.toString("hex"), this._peerIdBuffer = Ae.from(this.peerId, "hex"), this._peerIdBinary = this._peerIdBuffer.toString("binary"), this.infoHash = typeof e.infoHash == "string" ? e.infoHash.toLowerCase() : e.infoHash.toString("hex"), this._infoHashBuffer = Ae.from(this.infoHash, "hex"), this._infoHashBinary = this._infoHashBuffer.toString("binary"), Ke("new client %s", this.infoHash), this.destroyed = !1, this._port = e.port, this._getAnnounceOpts = e.getAnnounceOpts, this._rtcConfig = e.rtcConfig, this._userAgent = e.userAgent, this._proxyOpts = e.proxyOpts, this._wrtc = typeof e.wrtc == "function" ? e.wrtc() : e.wrtc;
    let t = typeof e.announce == "string" ? [e.announce] : e.announce == null ? [] : e.announce;
    t = t.map((a) => (a = a.toString(), a[a.length - 1] === "/" && (a = a.substring(0, a.length - 1)), a)), t = Array.from(new Set(t));
    const n = this._wrtc !== !1 && (!!this._wrtc || vu.WEBRTC_SUPPORT), o = (a) => {
      Su(() => {
        this.emit("warning", a);
      });
    };
    this._trackers = t.map((a) => {
      let c;
      try {
        c = $i.parseUrl(a);
      } catch {
        return o(new Error(`Invalid tracker URL: ${a}`)), null;
      }
      const p = c.port;
      if (p < 0 || p > 65535)
        return o(new Error(`Invalid tracker port: ${a}`)), null;
      const d = c.protocol;
      return (d === "http:" || d === "https:") && typeof Hi == "function" ? new Hi(this, a) : d === "udp:" && typeof Wi == "function" ? new Wi(this, a) : (d === "ws:" || d === "wss:") && n ? d === "ws:" && typeof window < "u" && window.location.protocol === "https:" ? (o(new Error(`Unsupported tracker protocol: ${a}`)), null) : new Tu(this, a) : (o(new Error(`Unsupported tracker protocol: ${a}`)), null);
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
    e = this._defaultAnnounceOpts(e), e.event = "started", Ke("send `start` %o", e), this._announce(e), this._trackers.forEach((t) => {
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
    e = this._defaultAnnounceOpts(e), e.event = "stopped", Ke("send `stop` %o", e), this._announce(e);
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
    e || (e = {}), e = this._defaultAnnounceOpts(e), e.event = "completed", Ke("send `complete` %o", e), this._announce(e);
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
    e = this._defaultAnnounceOpts(e), e.event && delete e.event, Ke("send `update` %o", e), this._announce(e);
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
    Ke("send `scrape`"), e || (e = {}), this._trackers.forEach((t) => {
      t.scrape(e);
    });
  }
  setInterval(e) {
    Ke("setInterval %d", e), this._trackers.forEach((t) => {
      t.setInterval(e);
    });
  }
  destroy(e) {
    if (this.destroyed) return;
    this.destroyed = !0, Ke("destroy");
    const t = this._trackers.map((n) => (o) => {
      n.destroy(o);
    });
    Eu(t, e), this._trackers = [], this._getAnnounceOpts = null;
  }
  _defaultAnnounceOpts(e = {}) {
    return e.numwant == null && (e.numwant = $i.DEFAULT_ANNOUNCE_PEERS), e.uploaded == null && (e.uploaded = 0), e.downloaded == null && (e.downloaded = 0), this._getAnnounceOpts && (e = Object.assign({}, e, this._getAnnounceOpts())), e;
  }
};
En.scrape = (r, e) => {
  if (e = bu(e), !r.infoHash) throw new Error("Option `infoHash` is required");
  if (!r.announce) throw new Error("Option `announce` is required");
  const t = Object.assign({}, r, {
    infoHash: Array.isArray(r.infoHash) ? r.infoHash[0] : r.infoHash,
    peerId: Ae.from("01234567890123456789"),
    // dummy value
    port: 6881
    // dummy value
  }), n = new En(t);
  n.once("error", e), n.once("warning", e);
  let o = Array.isArray(r.infoHash) ? r.infoHash.length : 1;
  const a = {};
  return n.on("scrape", (c) => {
    if (o -= 1, a[c.infoHash] = c, o === 0) {
      n.destroy();
      const p = Object.keys(a);
      p.length === 1 ? e(null, a[p[0]]) : e(null, a);
    }
  }), r.infoHash = Array.isArray(r.infoHash) ? r.infoHash.map((c) => Ae.from(c, "hex")) : Ae.from(r.infoHash, "hex"), n.scrape({ infoHash: r.infoHash }), n;
};
var Au = En;
/*! bittorrent-tracker. MIT License. WebTorrent LLC <https://webtorrent.io/opensource> */
const cs = Au, Ru = Et;
pr.exports = cs;
pr.exports.Client = cs;
pr.exports.Server = Ru;
var Ou = pr.exports;
const Cu = /* @__PURE__ */ so(Ou), At = dr("tracker"), qi = (r) => {
  if (r instanceof G) return r;
  const e = new G("TRACKER_FAILED", r && r.message ? r.message : String(r));
  return e.cause = r, e;
};
function Iu(r, e, t, n) {
  const o = new Cu({
    infoHash: e,
    peerId: t,
    announce: r.opts.trackers,
    wrtc: r.opts.wrtc,
    rtcConfig: r.opts.rtcConfig,
    port: 6881,
    // Lido a cada anúncio (inclusive os do intervalo do tracker): decide
    // quantas ofertas WebRTC gerar (ver Swarm.offersWanted).
    getAnnounceOpts: () => n.announceOpts()
  });
  return xu(r, o, n), o.start(), o;
}
function xu(r, e, t = r._room) {
  e.on("error", (o) => {
    At("erro: %s", o && o.message), r.emit("error", qi(o));
  }), e.on("warning", (o) => {
    At("aviso: %s", o && o.message), r.emit("trackerwarning", qi(o));
  });
  const n = /* @__PURE__ */ new Set();
  e.on("update", (o) => {
    !o || !o.announce || (At("update de %s: %d seeders, %d leechers", o.announce, o.complete, o.incomplete), t && t.recordCount(o.announce, o.complete, o.incomplete), !(t && t.mode !== "room") && (n.has(o.announce) || (n.add(o.announce), r.emit("trackerconnect", o.announce))));
  }), e.on("peer", (o) => {
    const a = o.id && r.peers.get(o.id);
    if (a && a.isAlive()) {
      At("peer %s já conectado, descartando oferta", ut(o.id)), o.destroy();
      return;
    }
    At("novo peer %s", ut(o.id)), new r.PeerHandle(r, o, t);
  });
}
const qt = dr("swarm"), Gi = 2e3, Zr = 3e4, fr = 5, Pu = 3e3;
class zi {
  // secret: string, null, ou uma função que o devolve (a sala lê o opts.secret
  // atual). Autentica as conexões que chegam por este swarm (HELLO/AUTH).
  constructor(e, { mode: t = "room", secret: n = null } = {}) {
    this.core = e, this.mode = t, this._secret = n, this.infoHash = null, this.client = null, this.counts = /* @__PURE__ */ new Map(), this.announceTimer = null, this.announceDelay = Gi, this.reannounceTimer = null, this.forceOffers = !1;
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
      (n === this || !n && this.mode === "room") && e++;
    }
    return e;
  }
  // Entra no swarm `infoHash` com um cliente de tracker novo (substituindo o
  // anterior, se houver) e começa os anúncios. Retorna o cliente.
  start(e) {
    return this.stop(), this.infoHash = e, qt("start (%s): infoHash %s", this.mode, e.slice(0, 8)), this.client = Iu(this.core, e, this.core.id, this), this.kickAnnounce(), this.client;
  }
  // Sai do swarm: avisa o tracker, para os anúncios e esquece as contagens.
  stop() {
    if (clearTimeout(this.announceTimer), this.announceTimer = null, clearTimeout(this.reannounceTimer), this.reannounceTimer = null, this.client) {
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
    this.counts.clear();
  }
  _active() {
    return !!this.client && !this.core.destroyed;
  }
  // (Re)inicia o backoff de anúncios. Só agenda enquanto não houver peers.
  kickAnnounce() {
    this.announceDelay = Gi, clearTimeout(this.announceTimer), this.announceTimer = null, this._scheduleAnnounce();
  }
  _scheduleAnnounce() {
    if (this.mode === "listen" || !this._active() || this.connectedCount() > 0) return;
    const e = this.announceDelay;
    this.announceTimer = Xe(setTimeout(() => {
      if (this.announceTimer = null, !(!this._active() || this.connectedCount() > 0)) {
        qt("announce (sem peers), próximo em até %d ms", Math.min(e * 2, Zr));
        try {
          this.client.update();
        } catch {
        }
        e >= Zr || (this.announceDelay = Math.min(e * 2, Zr), this._scheduleAnnounce());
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
      this.reannounceTimer || (this.reannounceTimer = Xe(setTimeout(() => {
        if (this.reannounceTimer = null, !!this._active()) {
          qt("peer perdido, re-anunciando");
          try {
            this.client.update();
          } catch {
          }
        }
      }, Pu)));
    }
  }
  // Resposta de anúncio de um tracker: guarda quantos OUTROS peers há no swarm
  // (o tracker conta o próprio anunciante). Trackers sem contagem ficam desconhecidos.
  recordCount(e, t, n) {
    if (!Number.isFinite(t) && !Number.isFinite(n)) return;
    const o = (Number.isFinite(t) ? t : 0) + (Number.isFinite(n) ? n : 0);
    this.counts.set(e, Math.max(0, o - 1));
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
    if (this.forceOffers) return fr;
    const { targetPeers: e, offersWhenConnected: t } = this.core.opts, n = this.connectedCount();
    if (n >= e) return 0;
    const o = n > 0 ? t : fr;
    if (this.counts.size === 0) return o;
    const a = Math.max(...this.counts.values());
    return Math.max(0, Math.min(o, a - n));
  }
  announceOpts() {
    const e = this.offersWanted();
    return qt("anúncio (%s) com %d oferta(s) por tracker (%d peers)", this.mode, e, this.connectedCount()), { numwant: e };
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
const Fu = "peerlink-direct|", Lu = 24 * 60 * 60 * 1e3, Bu = 15 * 60 * 1e3, ls = (r, e) => Math.floor(r / e);
async function ku(r, e, t) {
  return (await r.hmacSha256(e, Fu + t)).slice(0, 40);
}
function Nu(r, e, t) {
  const n = ls(r, e), o = [n];
  return r - n * e < t && o.unshift(n - 1), (n + 1) * e - r <= t && o.push(n + 1), o;
}
function Mu(r, e, t) {
  const n = ls(r, e), o = [n * e + t, (n + 1) * e - t, (n + 1) * e + t];
  return Math.min(...o.filter((a) => a > r));
}
const Du = (r = null) => vn(32, r), lt = dr("core"), Vi = 1024, Uu = /^[0-9a-f]{40}$/i, ju = 2e3;
function $u(r) {
  const e = (n) => Number.isSafeInteger(n) && n > 0;
  if (!e(r.chunkSize) || r.chunkSize < Vi || r.chunkSize > ir)
    throw new RangeError(`chunkSize must be an integer between ${Vi} and ${ir}`);
  if (!e(r.maxMessageSize))
    throw new RangeError("maxMessageSize must be a positive integer");
  const t = r.fileOptions.maxFileSize;
  if (t !== 1 / 0 && !e(t))
    throw new RangeError("fileOptions.maxFileSize must be a positive integer or Infinity");
  if (typeof r.fileOptions.verifyHash != "boolean")
    throw new TypeError("fileOptions.verifyHash must be a boolean");
  if (r.heartbeatInterval !== 0 && !e(r.heartbeatInterval))
    throw new RangeError("heartbeatInterval must be a positive integer (ms) or 0 to disable");
  if (r.heartbeatInterval !== 0 && (!e(r.heartbeatTimeout) || r.heartbeatTimeout <= r.heartbeatInterval))
    throw new RangeError("heartbeatTimeout must be an integer (ms) greater than heartbeatInterval");
  if (!Number.isSafeInteger(r.offersWhenConnected) || r.offersWhenConnected < 0 || r.offersWhenConnected > fr)
    throw new RangeError(`offersWhenConnected must be an integer between 0 and ${fr}`);
  if (r.targetPeers !== 1 / 0 && !e(r.targetPeers))
    throw new RangeError("targetPeers must be a positive integer or Infinity");
  if (!e(r.addressPeriod))
    throw new RangeError("addressPeriod must be a positive integer (ms)");
  if (!Number.isSafeInteger(r.addressSkew) || r.addressSkew < 0 || r.addressSkew * 2 >= r.addressPeriod)
    throw new RangeError("addressSkew must be a non-negative integer (ms) smaller than half of addressPeriod");
  if (r.id != null && (typeof r.id != "string" || !Uu.test(r.id)))
    throw new TypeError("id must be a 40-character hex string (20 bytes)");
  if (r.sdpTransform != null && typeof r.sdpTransform != "function")
    throw new TypeError("sdpTransform must be a function (sdp, peer) => sdp");
  if (r.secret !== void 0 && r.secret !== null) {
    if (typeof r.secret != "string" || r.secret.length === 0)
      throw new TypeError("secret must be a non-empty string");
    if (!r.cryptoAdapter || typeof r.cryptoAdapter.hmacSha256 != "function")
      throw new TypeError("secret requires a cryptoAdapter with hmacSha256");
  }
}
let Hu = class extends xt {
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
      addressPeriod: Lu,
      // modo direto: o endereço muda a cada 24 h
      addressSkew: Bu,
      // ...e perto da virada vale também o vizinho (15 min)
      ...e,
      fileOptions: {
        verifyHash: !0,
        // padrão de sendFile({ hash }) e verificação no receptor
        maxFileSize: 1 / 0,
        // ofertas maiores são rejeitadas automaticamente
        ...e.fileOptions
      }
    }, $u(this.opts), this.id = this.opts.id != null ? this.opts.id.toLowerCase() : this.randomHex(20), this.peers = /* @__PURE__ */ new Map(), this.PeerHandle = ua, this._startTimer = null, this._startFinish = null, this._room = new zi(this, { mode: "room", secret: () => this.opts.secret }), this._roomWanted = !1, this._listen = null, this._listenSync = Promise.resolve(), this._handles = /* @__PURE__ */ new Set(), this.paused = !1, this.destroyed = !1, this.onListenerError = (t, n) => this._reportListenerError(t, n);
  }
  // Hex aleatório criptográfico (peerId, nonces do handshake).
  randomHex(e) {
    const t = this.opts.cryptoAdapter;
    return vn(e, t && t.randomBytes ? t.randomBytes : null);
  }
  _reportListenerError(e, t) {
    if (t === "error" || this.listenerCount("error") === 0) {
      Qi(e);
      return;
    }
    const n = new G("LISTENER", `Listener for "${t}" threw: ${e && e.message ? e.message : e}`);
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
    if (this.destroyed) throw new G("PEER_CLOSED", "Instance destroyed");
    if (!this.opts.identifier) throw new Error("Identifier required");
    const e = this.paused;
    this.paused = !1, this._roomWanted = !0, e && this._listen && this._syncListen();
    const t = this.opts.cryptoAdapter, n = this.opts.secret ? (await t.hmacSha256(this.opts.secret, "peerlink-room|" + this.opts.identifier)).slice(0, 40) : await t.sha1(this.opts.identifier);
    if (this.destroyed) throw new G("PEER_CLOSED", "Instance destroyed");
    if (!this.paused)
      return this._finishStart(), lt("start: infoHash %s, trackers %o", n.slice(0, 8), this.opts.trackers), new Promise((o) => {
        this._startFinish = o, this._room.start(n).once("update", () => this._finishStart()), this._startTimer = Xe(setTimeout(() => this._finishStart(), 1500));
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
    if (this.destroyed || this.paused) return;
    (e && e._swarm || this._room).onPeerRemoved();
  }
  // --- Modo direto: escuta -----------------------------------------------------
  // Segredo de contato novo (32 bytes aleatórios em hex). Quem o recebe pode
  // discar para quem escuta com ele.
  static generateSecret() {
    return Du();
  }
  get listening() {
    return !!this._listen;
  }
  // Fica encontrável no endereço secreto derivado de `secret` (ver direct.js):
  // anuncia sem ofertas e só responde a quem discar. O endereço muda a cada
  // addressPeriod; perto da virada, anuncia nos dois. Com outro segredo,
  // substitui a escuta anterior. Resolve quando os anúncios começam.
  async listen({ secret: e } = {}) {
    if (this.destroyed) throw new G("PEER_CLOSED", "Instance destroyed");
    if (typeof e != "string" || e.length === 0)
      throw new TypeError("listen requires a non-empty secret");
    const t = this.opts.cryptoAdapter;
    if (!t || typeof t.hmacSha256 != "function")
      throw new TypeError("listen requires a cryptoAdapter with hmacSha256");
    return (!this._listen || this._listen.secret !== e) && (this.unlisten(), this._listen = { secret: e, swarms: /* @__PURE__ */ new Map(), timer: null }, lt("listen")), this._syncListen();
  }
  // Deixa de ser encontrável: sai dos endereços (avisando o tracker). As
  // conexões já abertas continuam.
  unlisten() {
    const e = this._listen;
    e && (this._listen = null, this._stopListen(e), lt("unlisten"));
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
    const { addressPeriod: t, addressSkew: n } = this.opts, o = Nu(Date.now(), t, n);
    for (const [c, p] of e.swarms)
      o.includes(c) || (p.stop(), e.swarms.delete(c));
    for (const c of o) {
      if (e.swarms.has(c)) continue;
      const p = await ku(this.opts.cryptoAdapter, e.secret, c);
      if (this._listen !== e || this.destroyed || this.paused) return;
      const d = new zi(this, { mode: "listen", secret: e.secret });
      e.swarms.set(c, d), d.start(p);
    }
    lt("escutando nas épocas %o", o);
    const a = Date.now();
    e.timer = Xe(setTimeout(() => this._syncListen(), Math.max(0, Mu(a, t, n) - a)));
  }
  // Sai da sala sem destruir a instância: fecha todas as conexões (os peers
  // recebem 'peerclose' e transferências em andamento falham com PEER_CLOSED),
  // avisa o tracker (evento 'stopped') e para os anúncios. Nada é gasto
  // enquanto pausada: sem ofertas, conexões nem heartbeat. Listeners e opções
  // são mantidos; resume() (ou start()) volta para a sala.
  // Enquanto pausada a instância também não é encontrada: quem quiser falar
  // com ela precisa esperar o resume().
  pause() {
    this.destroyed || this.paused || (this.paused = !0, lt("pause"), this._leave());
  }
  // Volta para a sala depois de pause(). Resolve como start(). Sem efeito
  // (resolve na hora) se a instância não está pausada.
  resume() {
    if (this.destroyed) return Promise.reject(new G("PEER_CLOSED", "Instance destroyed"));
    if (!this.paused) return Promise.resolve();
    lt("resume"), this.paused = !1;
    const e = [];
    return this._roomWanted && e.push(this.start()), this._listen && e.push(this._syncListen()), Promise.all(e).then(() => {
    });
  }
  // Fecha conexões, timers e o cliente do tracker (comum a pause e destroy).
  _leave() {
    this._finishStart();
    const e = /* @__PURE__ */ new Set([...this._handles, ...this.peers.values()]);
    for (const t of e)
      try {
        t.close();
      } catch {
      }
    this._handles.clear(), this.peers.clear(), this._room.stop(), this._listen && this._stopListen(this._listen);
  }
  destroy() {
    this.destroyed = !0, this._leave(), this.removeAllListeners();
  }
  // Pede mais peers ao tracker agora. Resolve com o mapa de peers quando o
  // tracker responder (ou após REQUEST_PEERS_TIMEOUT). As conexões novas
  // continuam chegando depois, via 'peerconnect'.
  requestMorePeers() {
    return new Promise((e) => {
      const t = this._room.client;
      if (!t || this.destroyed) return e(this.peers);
      let n = null;
      const o = () => {
        clearTimeout(n), t.removeListener ? t.removeListener("update", o) : t.off("update", o), e(this.peers);
      };
      t.on("update", o), n = Xe(setTimeout(o, ju));
      try {
        this._room.update({ force: !0 });
      } catch {
        o();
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
const Qr = (r) => Ct(new Uint8Array(r)), en = () => globalThis.crypto && globalThis.crypto.subtle || null, Wu = (r) => {
  if (r !== "sha256") throw new Error(`Unsupported hash algorithm: ${r}`);
  const e = rn.create();
  return {
    update(t) {
      return e.update(t), this;
    },
    digest(t) {
      const n = e.digest();
      return t === "hex" ? Ct(n) : n;
    }
  };
}, qu = {
  sha1: async (r) => {
    const e = en();
    return e ? Qr(await e.digest("SHA-1", st(r))) : Ct(Ls(st(r)));
  },
  sha256: async (r) => {
    const e = en();
    return e ? Qr(await e.digest("SHA-256", r)) : Ct(rn(r));
  },
  // HMAC-SHA256(key, message) em hex; key e message são strings.
  hmacSha256: async (r, e) => {
    const t = en();
    if (t) {
      const n = await t.importKey("raw", st(r), { name: "HMAC", hash: "SHA-256" }, !1, ["sign"]);
      return Qr(await t.sign("HMAC", n, st(e)));
    }
    return Ct(Bs(rn, st(r), st(e)));
  },
  createHash: Wu
};
class Zu extends Hu {
  constructor(e = {}) {
    super({
      ...e,
      env: "browser",
      wrtc: void 0,
      // uses native WebRTC
      cryptoAdapter: qu
    });
  }
}
export {
  G as PeerlinkError,
  Zu as default
};
