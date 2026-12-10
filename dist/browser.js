var ps = Object.defineProperty;
var ys = (r, e, t) => e in r ? ps(r, e, { enumerable: !0, configurable: !0, writable: !0, value: t }) : r[e] = t;
var se = (r, e, t) => ys(r, typeof e != "symbol" ? e + "" : e, t);
const gs = (r) => r / 4294967296 | 0, ws = (r) => r >>> 0;
function _s(r, e, t, n) {
  const s = gs(t), a = ws(t);
  r.setUint32(e, n ? a : s, n), r.setUint32(e + 4, n ? s : a, n);
}
function kn(r) {
  return r instanceof Uint8Array || ArrayBuffer.isView(r) && r.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in r && r.BYTES_PER_ELEMENT === 1;
}
const Jr = (r) => r ? `"${r}" ` : "";
function Mn(r, e = "") {
  if (typeof r != "number")
    throw new TypeError(Jr(e) + "expected number, got " + typeof r);
  if (!Number.isSafeInteger(r) || r < 0)
    throw new RangeError(Jr(e) + "expected integer >= 0, got " + r);
  return r;
}
function wn(r, e, t = "") {
  if (kn(r) && e === void 0)
    return r;
  const n = kn(r), s = "", a = n ? `length=${r.length}` : `type=${typeof r}`, c = Jr(t) + "expected Uint8Array" + s + ", got " + a;
  throw n ? new RangeError(c) : new TypeError(c);
}
function ms(r) {
  if (typeof r != "function" || typeof r.create != "function")
    throw new TypeError("expected hash wrapped by utils.createHasher");
  if (Mn(r.outputLen), Mn(r.blockLen), r.outputLen < 1 || r.blockLen < 1)
    throw new Error("hash blockLen / outputLen must be >= 1");
}
const bs = (r, e) => {
  if (r === null || typeof r != "object" || Array.isArray(r))
    throw new TypeError((e === "object" ? "" : `"${e}" `) + "expected object, got type=" + typeof r);
}, Nn = (r, e) => {
  bs(r, e);
  const t = Object.getPrototypeOf(r);
  if (t !== Object.prototype && t !== null)
    throw new TypeError(`"${e}" expected plain object`);
  if (Object.hasOwn(r, "__proto__"))
    throw new TypeError(`"${e}.__proto__" is not allowed`);
};
function er(r, e = !0) {
  if (r.destroyed)
    throw new Error("hash was destroyed");
  if (e && r.finished)
    throw new Error("digest() was already called");
}
function Gi(r, e) {
  wn(r, void 0, "output");
  const t = e.outputLen;
  if (!(r.length >= t))
    throw new RangeError('"output" expected length >= ' + t);
}
function Ct(...r) {
  for (let e = 0; e < r.length; e++)
    r[e].fill(0);
}
function vr(r) {
  return new DataView(r.buffer, r.byteOffset, r.byteLength);
}
function Pe(r, e) {
  return r << 32 - e | r >>> e;
}
function Sr(r, e) {
  return r << e | r >>> 32 - e >>> 0;
}
function Es(r, e, t = "opts") {
  return Nn(r, "defaults"), e !== void 0 && Nn(e, t), Object.assign(/* @__PURE__ */ Object.create(null), r, e);
}
function zi(r, e = {}) {
  if (typeof r != "function")
    throw new TypeError('"hashCons" expected function, got type=' + typeof r);
  e = Es({}, e, "info");
  const t = (s, a) => r(a).update(s).digest(), n = r(void 0);
  return t.outputLen = n.outputLen, t.blockLen = n.blockLen, t.canXOF = n.canXOF, t.create = (s) => r(s), Object.assign(t, e), Object.freeze(t);
}
const vs = (r) => ({
  // Current NIST hashAlgs suffixes used here fit in one DER subidentifier octet.
  // Larger suffix values would need base-128 OID encoding and a different length byte.
  oid: Uint8Array.from([6, 9, 96, 134, 72, 1, 101, 3, 4, 2, r])
});
function Vi(r, e, t) {
  return r & e ^ ~r & t;
}
function Yi(r, e, t) {
  return r & e ^ r & t ^ e & t;
}
class Ji {
  constructor(e, t, n, s) {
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
    this.blockLen = e, this.outputLen = t, this.padOffset = n, this.isLE = s, this.buffer = new Uint8Array(e), this.view = vr(this.buffer);
  }
  update(e) {
    er(this), wn(e);
    const { view: t, buffer: n, blockLen: s } = this, a = e.length;
    let c = !1;
    for (let p = 0; p < a; ) {
      const d = Math.min(s - this.pos, a - p);
      if (d === s) {
        const g = vr(e);
        for (; s <= a - p; p += s)
          this.process(g, p);
        c = !0;
        continue;
      }
      n.set(p === 0 && d === a ? e : e.subarray(p, p + d), this.pos), this.pos += d, p += d, this.pos === s && (this.process(t, 0), this.pos = 0, c = !0);
    }
    return this.length += e.length, c && this.roundClean(), this;
  }
  digestInto(e) {
    er(this), Gi(e, this), this.finished = !0;
    const { buffer: t, view: n, blockLen: s, isLE: a } = this;
    let { pos: c } = this;
    t[c++] = 128, t.fill(0, c), this.padOffset > s - c && (this.process(n, 0), t.fill(0)), _s(n, s - 8, this.length * 8, a), this.process(n, 0), this.roundClean();
    const p = e === t ? n : vr(e), d = this.outputLen, g = d / 4, w = this.get();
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
    const { buffer: t, length: n, finished: s, destroyed: a, pos: c } = this;
    return e.destroyed = a, e.finished = s, e.length = n, e.pos = c, c && e.buffer.set(t), e;
  }
  clone() {
    return this._cloneInto();
  }
}
const Ss = /* @__PURE__ */ Uint32Array.from([
  1779033703,
  3144134277,
  1013904242,
  2773480762,
  1359893119,
  2600822924,
  528734635,
  1541459225
]), As = /* @__PURE__ */ Uint32Array.from([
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
]), Ge = /* @__PURE__ */ new Uint32Array(64);
class Rs extends Ji {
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
    const { A: t, B: n, C: s, D: a, E: c, F: p, G: d, H: g } = this;
    return [t, n, s, a, c, p, d, g];
  }
  // prettier-ignore
  set(t, n, s, a, c, p, d, g) {
    this.A = t | 0, this.B = n | 0, this.C = s | 0, this.D = a | 0, this.E = c | 0, this.F = p | 0, this.G = d | 0, this.H = g | 0;
  }
  _cloneInto(t) {
    return (t || (t = new this.constructor())).set(...this.get()), this._cloneIntoMeta(t);
  }
  process(t, n) {
    for (let O = 0; O < 16; O++, n += 4)
      Ge[O] = t.getUint32(n, !1);
    for (let O = 16; O < 64; O++) {
      const M = Ge[O - 15], P = Ge[O - 2], $ = Pe(M, 7) ^ Pe(M, 18) ^ M >>> 3, j = Pe(P, 17) ^ Pe(P, 19) ^ P >>> 10;
      Ge[O] = j + Ge[O - 7] + $ + Ge[O - 16] | 0;
    }
    let { A: s, B: a, C: c, D: p, E: d, F: g, G: w, H: S } = this;
    for (let O = 0; O < 64; O++) {
      const M = Pe(d, 6) ^ Pe(d, 11) ^ Pe(d, 25), P = S + M + Vi(d, g, w) + As[O] + Ge[O] | 0, j = (Pe(s, 2) ^ Pe(s, 13) ^ Pe(s, 22)) + Yi(s, a, c) | 0;
      S = w, w = g, g = d, d = p + P | 0, p = c, c = a, a = s, s = P + j | 0;
    }
    s = s + this.A | 0, a = a + this.B | 0, c = c + this.C | 0, p = p + this.D | 0, d = d + this.E | 0, g = g + this.F | 0, w = w + this.G | 0, S = S + this.H | 0, this.set(s, a, c, p, d, g, w, S);
  }
  roundClean() {
    Ct(Ge);
  }
  destroy() {
    this.destroyed = !0, this.set(0, 0, 0, 0, 0, 0, 0, 0), Ct(this.buffer);
  }
}
class Ts extends Rs {
  constructor() {
    super(32, Ss);
  }
}
const Kr = /* @__PURE__ */ zi(
  () => new Ts(),
  /* @__PURE__ */ vs(1)
), bt = /* @__PURE__ */ Uint32Array.from([
  1732584193,
  4023233417,
  2562383102,
  271733878,
  3285377520
]), ze = /* @__PURE__ */ new Uint32Array(80);
class Os extends Ji {
  constructor() {
    super(64, 20, 8, !1);
    se(this, "A", bt[0] | 0);
    se(this, "B", bt[1] | 0);
    se(this, "C", bt[2] | 0);
    se(this, "D", bt[3] | 0);
    se(this, "E", bt[4] | 0);
  }
  get() {
    const { A: t, B: n, C: s, D: a, E: c } = this;
    return [t, n, s, a, c];
  }
  set(t, n, s, a, c) {
    this.A = t | 0, this.B = n | 0, this.C = s | 0, this.D = a | 0, this.E = c | 0;
  }
  _cloneInto(t) {
    return (t || (t = new this.constructor())).set(...this.get()), this._cloneIntoMeta(t);
  }
  process(t, n) {
    for (let g = 0; g < 16; g++, n += 4)
      ze[g] = t.getUint32(n, !1);
    for (let g = 16; g < 80; g++)
      ze[g] = Sr(ze[g - 3] ^ ze[g - 8] ^ ze[g - 14] ^ ze[g - 16], 1);
    let { A: s, B: a, C: c, D: p, E: d } = this;
    for (let g = 0; g < 80; g++) {
      let w, S;
      g < 20 ? (w = Vi(a, c, p), S = 1518500249) : g < 40 ? (w = a ^ c ^ p, S = 1859775393) : g < 60 ? (w = Yi(a, c, p), S = 2400959708) : (w = a ^ c ^ p, S = 3395469782);
      const O = Sr(s, 5) + w + d + S + ze[g] | 0;
      d = p, p = c, c = Sr(a, 30), a = s, s = O;
    }
    s = s + this.A | 0, a = a + this.B | 0, c = c + this.C | 0, p = p + this.D | 0, d = d + this.E | 0, this.set(s, a, c, p, d);
  }
  roundClean() {
    Ct(ze);
  }
  destroy() {
    this.destroyed = !0, this.set(0, 0, 0, 0, 0), Ct(this.buffer);
  }
}
const Cs = /* @__PURE__ */ zi(() => new Os());
class Dn {
  constructor(e, t) {
    se(this, "oHash");
    se(this, "iHash");
    se(this, "blockLen");
    se(this, "outputLen");
    se(this, "canXOF", !1);
    se(this, "finished", !1);
    se(this, "destroyed", !1);
    if (ms(e), wn(t, void 0, "key"), this.iHash = e.create(), typeof this.iHash.update != "function")
      throw new Error("expected Hash instance");
    this.blockLen = this.iHash.blockLen, this.outputLen = this.iHash.outputLen;
    const n = this.blockLen, s = new Uint8Array(n);
    s.set(t.length > n ? e.create().update(t).digest() : t);
    for (let a = 0; a < s.length; a++)
      s[a] ^= 54;
    this.iHash.update(s), this.oHash = e.create();
    for (let a = 0; a < s.length; a++)
      s[a] ^= 106;
    this.oHash.update(s), Ct(s);
  }
  update(e) {
    return er(this), this.iHash.update(e), this;
  }
  digestInto(e) {
    er(this), Gi(e, this), this.finished = !0;
    const t = e.subarray(0, this.outputLen);
    this.iHash.digestInto(t), this.oHash.update(t), this.oHash.digestInto(t), this.destroy();
  }
  digest() {
    const e = new Uint8Array(this.oHash.outputLen);
    return this.digestInto(e), e;
  }
  _cloneInto(e) {
    e || (e = Object.create(Object.getPrototypeOf(this), {}));
    const { oHash: t, iHash: n, finished: s, destroyed: a, blockLen: c, outputLen: p, canXOF: d } = this;
    return e = e, e.finished = s, e.destroyed = a, e.blockLen = c, e.outputLen = p, e.canXOF = d, e.oHash = t._cloneInto(e.oHash), e.iHash = n._cloneInto(e.iHash), e;
  }
  clone() {
    return this._cloneInto();
  }
  destroy() {
    this.destroyed = !0, this.oHash.destroy(), this.iHash.destroy();
  }
}
const Is = /* @__PURE__ */ (() => {
  const r = (e, t, n) => new Dn(e, t).update(n).digest();
  return r.create = (e, t) => new Dn(e, t), r;
})();
function Un(r) {
  return r instanceof Uint8Array || ArrayBuffer.isView(r) && r.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in r && r.BYTES_PER_ELEMENT === 1;
}
const xs = (r) => r ? `"${r}" ` : "";
function Ps(r, e, t = "") {
  if (Un(r) && e === void 0)
    return r;
  const n = Un(r), s = "", a = n ? `length=${r.length}` : `type=${typeof r}`, c = xs(t) + "expected Uint8Array" + s + ", got " + a;
  throw n ? new RangeError(c) : new TypeError(c);
}
function Fs(...r) {
  for (let e = 0; e < r.length; e++)
    r[e].fill(0);
}
const Bs = /* @ts-ignore */ typeof Uint8Array.from([]).toHex == "function" && typeof Uint8Array.fromHex == "function", Ls = /* @__PURE__ */ Array.from({ length: 256 }, (r, e) => e.toString(16).padStart(2, "0"));
function Rt(r) {
  if (Ps(r), Bs)
    return r.toHex();
  let e = "";
  for (let t = 0; t < r.length; t++)
    e += Ls[r[t]];
  return e;
}
function ot(r) {
  if (typeof r != "string")
    throw new TypeError("string expected");
  const e = new TextEncoder().encode(r);
  try {
    return new Uint8Array(e);
  } finally {
    Fs(e);
  }
}
const Ki = (r) => {
  setTimeout(() => {
    throw r;
  }, 0);
};
class It {
  constructor() {
    this.events = /* @__PURE__ */ new Map(), this.onListenerError = null;
  }
  on(e, t) {
    return this.events.has(e) || this.events.set(e, []), this.events.get(e).push(t), this;
  }
  once(e, t) {
    const n = (...s) => (this.off(e, n), t(...s));
    return n.listener = t, this.on(e, n);
  }
  off(e, t) {
    const n = this.events.get(e);
    return n && this.events.set(e, n.filter((s) => s !== t && s.listener !== t)), this;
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
      for (const s of n.slice())
        try {
          const a = s(...t);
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
    Ki(e);
  }
  removeAllListeners() {
    this.events.clear();
  }
}
const Y = {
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
}, Ar = 3, jn = 2, ks = 3, Ms = "peerlink-auth-v2", tr = { NONE: 0, FIN: 1 }, xt = 9, Xr = 64 * 1024;
function Ns(r, e, t, n, s) {
  const a = new Uint8Array(xt + (s ? s.length : 0)), c = new DataView(a.buffer, a.byteOffset, a.byteLength);
  return c.setUint8(0, r), c.setUint8(1, e), c.setUint32(2, t, !1), c.setUint8(6, n >> 16 & 255), c.setUint8(7, n >> 8 & 255), c.setUint8(8, n & 255), s && a.set(s, xt), a;
}
function Ds(r) {
  if (r.length < xt) return null;
  const e = new DataView(r.buffer, r.byteOffset, r.byteLength), t = e.getUint8(0), n = e.getUint8(1), s = e.getUint32(2, !1), a = e.getUint8(6) << 16 | e.getUint8(7) << 8 | e.getUint8(8), c = r.subarray(xt);
  return { type: t, flags: n, channelId: s, seq: a, payload: c };
}
class G extends Error {
  constructor(e, t) {
    super(t || e), this.name = "PeerlinkError", this.code = e;
  }
}
class Us extends It {
  constructor(e, t = 512 * 1024) {
    super(), this.peer = e, this.initialWindow = t, this.credits = /* @__PURE__ */ new Map(), this.localHighWatermark = 256 * 1024;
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
      await new Promise((n, s) => {
        const a = () => {
          p(), n();
        }, c = () => {
          p(), s(new G("PEER_CLOSED", "Peer closed"));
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
      let s;
      const a = () => {
        p(), n();
      }, c = () => {
        p(), n();
      }, p = () => {
        clearInterval(s), e.removeEventListener("bufferedamountlow", a), this.peer.off("close", c);
      };
      e.addEventListener("bufferedamountlow", a), this.peer.on("close", c), s = setInterval(() => {
        (e.readyState !== "open" || e.bufferedAmount <= 64 * 1024) && (p(), n());
      }, 50);
    }));
  }
  sendCredits(e, t) {
    const n = new Uint8Array(4);
    new DataView(n.buffer, n.byteOffset).setUint32(0, t, !1), this.peer.sendRaw(Y.CREDIT, 0, e, 0, n);
  }
  destroy() {
    this.credits.clear(), this.removeAllListeners();
  }
}
const Xi = (r = 20, e = null) => {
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
  const e = r.reduce((s, a) => s + a.length, 0), t = new Uint8Array(e);
  let n = 0;
  for (const s of r)
    t.set(s, n), n += s.length;
  return t;
}, Zi = (r) => new TextEncoder().encode(JSON.stringify(r)), $s = (r) => JSON.parse(new TextDecoder().decode(r)), Zr = 64 * 1024, Ue = (r) => {
  const e = Zi(r);
  if (e.length > Zr)
    throw new G("TOO_LARGE", `Metadata too large: ${e.length} bytes (max ${Zr})`);
  return e;
}, je = (r) => {
  if (!r || r.length > Zr)
    throw new G("PROTOCOL", "Metadata payload missing or too large");
  return $s(r);
}, Qi = 1024, eo = /* @__PURE__ */ new Set(["ABORTED", "PROTOCOL", "TOO_LARGE", "HASH_MISMATCH"]), Ae = (r, e) => {
  const t = { reason: String(r ?? "").slice(0, Qi) };
  return e && eo.has(e) && (t.code = e), Ue(t);
}, ar = (r, e) => {
  let t = null;
  try {
    t = je(r);
  } catch {
  }
  const n = t && t.reason;
  return {
    reason: typeof n == "string" && n ? n.slice(0, Qi) : e,
    code: t && eo.has(t.code) ? t.code : "ABORTED"
  };
}, Hs = (r, e) => ar(r, e).reason, Tt = (r) => (r && typeof r.unref == "function" && r.unref(), r), Je = () => globalThis.performance && typeof performance.now == "function" ? performance.now() : Date.now(), Ws = (r, e) => {
  if (typeof r != "string" || typeof e != "string" || r.length !== e.length) return !1;
  let t = 0;
  for (let n = 0; n < r.length; n++) t |= r.charCodeAt(n) ^ e.charCodeAt(n);
  return t === 0;
}, to = (r) => Number.isSafeInteger(r) && r >= 0, qs = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i, $n = 255, Gs = (r) => {
  let e = String(r ?? "").replace(/^.*[\\/]/, "");
  if (e = e.replace(/[\x00-\x1f\x7f<>:"|?*]/g, "_"), e = e.replace(/^[.\s]+|[.\s]+$/g, ""), qs.test(e) && (e = "_" + e), e.length > $n) {
    const t = (e.match(/\.[^.]{1,16}$/) || [""])[0];
    e = e.slice(0, $n - t.length) + t;
  }
  return e || "file";
}, jt = (r) => (r.catch(() => {
}), r);
class zs {
  constructor(e) {
    this.peer = e, this.inFlight = /* @__PURE__ */ new Map(), this.recvBuffers = /* @__PURE__ */ new Map(), this.discarded = /* @__PURE__ */ new Set(), this.outgoing = /* @__PURE__ */ new Map(), this.lastReceivedId = null;
  }
  send(e, t = {}) {
    return jt(this._send(Y.MSG, e, null, t));
  }
  // Responde à última mensagem recebida deste peer (peer.respond do P2PT).
  // Sem mensagem recebida ainda, envia uma mensagem nova. Aguarda a resposta por padrão.
  respond(e, t = {}) {
    const n = { ...t, awaitReply: t.awaitReply !== !1 };
    return this.lastReceivedId === null ? jt(this._send(Y.MSG, e, null, n)) : jt(this._send(Y.MSG_REPLY, e, this.lastReceivedId, n));
  }
  async _send(e, t, n, s) {
    if (this.peer.closed) throw new G("PEER_CLOSED", "Peer is closed");
    const a = this.peer.nextChannelId();
    let c = null;
    s.awaitReply && (c = {}, c.promise = new Promise((g, w) => {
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
    const s = this.outgoing.get(e);
    s && (clearTimeout(s.to), this.outgoing.delete(e), !n && (t ? s.reject(t) : s.resolve()));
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
      reply: (s, a = {}) => jt(this._send(Y.MSG_REPLY, s, e, a))
    };
  }
  async _sendChunks(e, t, n, s, a) {
    let c, p;
    typeof n == "string" ? (c = new TextEncoder().encode(n), p = 0) : n instanceof Uint8Array ? (c = n, p = 2) : (c = Zi(n), p = 1);
    const d = this.peer.core.opts.maxMessageSize;
    if (c.length > d)
      throw new G("TOO_LARGE", `Message too large: ${c.length} bytes (maxMessageSize ${d}). Use sendFile or createStream.`);
    const g = this.peer.core.opts.chunkSize;
    this.peer.flow.open(t);
    try {
      await this._sendFrames(e, t, c, p, s, g);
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
    const { reason: n, code: s } = ar(e.payload, "Message aborted by remote peer");
    t.abortReason = n, t.abortCode = s, this.peer.flow.release(e.channelId), this._settleDelivery(e.channelId, new G(s, n));
  }
  async _sendFrames(e, t, n, s, a, c) {
    let p = 0, d = 0;
    for (; p < n.length || d === 0; ) {
      if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed during transmission");
      const g = d === 0, w = g && a !== null;
      let S = Math.min(n.length - p, c - (g ? 1 : 0) - (w ? 4 : 0));
      S < 0 && (S = 0);
      const O = p + S >= n.length;
      let M = new Uint8Array(S + (g ? 1 : 0) + (w ? 4 : 0)), P = 0;
      w && (new DataView(M.buffer, M.byteOffset).setUint32(P, a, !1), P += 4), g && (M[P++] = s), M.set(n.subarray(p, p + S), P), await this.peer.flow.acquire(t, M.length), this.peer.sendRaw(e, O ? tr.FIN : 0, t, d++, M), p += S;
    }
  }
  handleMsg(e, t) {
    const n = e.channelId, s = (e.flags & tr.FIN) !== 0;
    if (this.discarded.has(n)) {
      s && this.discarded.delete(n);
      return;
    }
    let a = this.recvBuffers.get(n);
    a || (a = { chunks: [], bytes: 0 }, this.recvBuffers.set(n, a)), a.chunks.push(e.payload), a.bytes += e.payload.length;
    const c = this.peer.core.opts.maxMessageSize + 5;
    if (a.bytes > c) {
      this.recvBuffers.delete(n), s || this.discarded.add(n), this.peer.sendRaw(Y.ABORT, 0, n, 0, Ae("Message exceeds maxMessageSize", "TOO_LARGE")), this.peer.core.emit("error", new G("TOO_LARGE", `Incoming message exceeds maxMessageSize (${c - 5} bytes)`));
      return;
    }
    if (this.peer.flow.sendCredits(n, e.payload.length), s) {
      this.recvBuffers.delete(n);
      const p = js(a.chunks);
      let d = 0, g = null;
      const w = (y) => {
        this.peer.sendRaw(Y.ABORT, 0, n, 0, Ae(y, "PROTOCOL")), this.peer.core.emit("error", new G("PROTOCOL", y));
      };
      if (p.length < (t ? 5 : 1)) return w("Truncated message");
      t && (g = new DataView(p.buffer, p.byteOffset).getUint32(d, !1), d += 4);
      const S = p[d++], O = p.subarray(d);
      let M = O;
      if (S === 0) M = new TextDecoder().decode(O);
      else if (S === 1)
        try {
          M = JSON.parse(new TextDecoder().decode(O));
        } catch {
          return w("Invalid JSON payload");
        }
      else if (S !== 2)
        return w(`Unknown message subtype ${S}`);
      this.peer.sendRaw(Y.ACK, 0, n, 0);
      const P = this._makeMsg(n, M, g);
      this.lastReceivedId = n;
      const $ = g !== null && this.peer._isLocalChannel(g), j = $ ? this._clearWaiter(g) : null;
      $ && this._settleDelivery(g, null), j ? j.resolve([this.peer, M, P]) : this.peer.core.emit("msg", this.peer, P);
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
function ro(r, e, { onCancel: t, onOverflow: n } = {}) {
  const s = [];
  let a = 0, c = null, p = null, d = !1, g = !1;
  const w = () => {
    if (!p) return;
    const P = p;
    p = null, P();
  }, S = () => {
    const P = s.shift();
    a -= P.length, c.enqueue(P), r.flow.sendCredits(e, P.length);
  }, O = (P) => {
    if (!g) {
      g = !0, s.length = 0, a = 0;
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
        if (s.length > 0) return S();
        if (d) {
          g = !0, c.close();
          return;
        }
        return new Promise((P) => {
          p = P;
        });
      },
      cancel(P) {
        g || (g = !0, s.length = 0, a = 0, w(), t && t(P));
      }
    }, { highWaterMark: 0 }),
    push(P) {
      if (!(g || d)) {
        if (s.push(P), a += P.length, a > r.flow.initialWindow) {
          const $ = new G("PROTOCOL", `Flow control violation on channel ${e}`);
          O($), n && n($);
          return;
        }
        p && (S(), w());
      }
    },
    // Fim dos dados: fecha o stream depois que a fila for consumida.
    end() {
      g || d || (d = !0, p && s.length === 0 && (g = !0, c.close(), w()));
    },
    error: O,
    get queuedBytes() {
      return a;
    }
  };
}
const no = /^[0-9a-f]{64}$/i, Hn = (r, e) => {
  if (typeof r != "string" || !no.test(r))
    throw new TypeError(`${e} must be a SHA-256 hex string (64 characters)`);
  return r.toLowerCase();
}, Wt = (r) => typeof r == "string" ? "path" : !r || typeof r != "object" && typeof r != "function" ? null : typeof r.getWriter == "function" ? "web" : typeof r.createWritable == "function" ? "handle" : typeof r.write == "function" && typeof r.on == "function" ? "node" : null, Vs = /* @__PURE__ */ new Set(["PEER_CLOSED", "ABORTED", "TIMEOUT"]), Ys = (r) => {
  if (!r || typeof r != "object" || Wt(r)) return !1;
  const e = Object.getPrototypeOf(r);
  return e === Object.prototype || e === null;
};
function Js(r) {
  let e;
  try {
    e = je(r);
  } catch {
    return null;
  }
  return !e || typeof e != "object" || Array.isArray(e) || e.size !== null && !to(e.size) || e.name != null && typeof e.name != "string" || e.mime != null && (typeof e.mime != "string" || e.mime.length > 255) || e.sha256 != null && (typeof e.sha256 != "string" || !no.test(e.sha256)) ? null : {
    name: e.name || "file",
    size: e.size,
    mime: e.mime || "application/octet-stream",
    hash: e.hash === !0 || e.sha256 != null,
    sha256: e.sha256 != null ? e.sha256.toLowerCase() : null,
    // resumable (v3): o remetente aceita começar de um offset. Só vale com tamanho conhecido.
    resumable: e.resumable === !0 && e.size !== null && e.size > 0
  };
}
class Ks {
  constructor(e) {
    this.peer = e, this.transfers = /* @__PURE__ */ new Map();
  }
  sendFile(e, t = {}) {
    if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
    if (t.size != null && !to(t.size))
      throw new RangeError("opts.size must be a non-negative integer");
    let n = t.name || "file", s = t.size ?? null, a = null, c = !1;
    if (typeof Blob < "u" && e instanceof Blob)
      s = s ?? e.size, n = t.name || e.name || "file", c = !0, a = (C) => (C > 0 ? e.slice(C) : e).stream();
    else if (typeof e == "string") {
      const C = this.peer.core.opts.fsAdapter;
      if (!C) throw new Error("fsAdapter not available for string path");
      s = s ?? C.statSync(e).size;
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
      s = s ?? C.length, c = !0, a = (D) => new ReadableStream({
        start(U) {
          U.enqueue(D > 0 ? C.subarray(D) : C), U.close();
        }
      });
    } else
      throw new Error("Unsupported file source");
    const p = t.sha256 != null ? Hn(t.sha256, "opts.sha256") : null, d = p !== null || (t.hash ?? this.peer.core.opts.fileOptions.verifyHash), g = {
      name: String(n),
      size: s,
      mime: String(t.mime || "application/octet-stream"),
      hash: !!d
    };
    p !== null && (g.sha256 = p);
    const w = c && s !== null && s > 0 && (this.peer.protocolVersion ?? 0) >= ks;
    w && (g.resumable = !0);
    const S = Ue(g), O = this.peer.nextChannelId(), M = new It();
    M.onListenerError = this.peer.core.onListenerError, M.id = O, M.offset = 0;
    let P = !1, $ = null, j = !1, y = !1, v = !1, R = null, I = null, A = null;
    const L = (C) => {
      if (!(y || P)) {
        if (P = !0, $ = C, I)
          try {
            I.cancel(C.message);
          } catch {
          }
        j && !v ? this.peer.flow.release(O) : A(C);
      }
    };
    return M.cancel = (C = "canceled") => {
      y || P || (this.peer.sendRaw(Y.ABORT, 0, O, 0, Ae(C)), L(new G("ABORTED", String(C))));
    }, M.promise = new Promise((C, D) => {
      A = (U) => {
        y || (y = !0, clearTimeout(R), this.transfers.delete(O), U ? (D(U), M.emit("error", U)) : (C(), M.emit("done")));
      }, this.transfers.set(O, {
        accept: async (U) => {
          if (y || P || j) return;
          let V = 0;
          if (U && U.length > 0) {
            let E = null;
            try {
              E = je(U);
            } catch {
            }
            const Z = E && typeof E == "object" ? E.offset : void 0;
            if (Z !== void 0) {
              if (!w || !Number.isSafeInteger(Z) || Z <= 0 || Z >= s) {
                const te = new G("PROTOCOL", `Invalid resume offset ${Z}`);
                this.peer.sendRaw(Y.ABORT, 0, O, 0, Ae(te.message, te.code)), A(te);
                return;
              }
              V = Z;
            }
          }
          j = !0, M.offset = V, M.emit("accepted");
          const X = d && V === 0 ? this.peer.core.opts.cryptoAdapter.createHash("sha256") : null;
          this.peer.flow.open(O);
          try {
            const Z = a(V).getReader();
            I = Z;
            let te = 0, oe = V;
            const de = this.peer.core.opts.chunkSize, ye = Date.now();
            for (; ; ) {
              if (P) throw $;
              if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
              const { done: he, value: _e } = await Z.read();
              if (P) throw $;
              if (he) break;
              let Se = 0;
              for (; Se < _e.length; ) {
                if (P) throw $;
                if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
                const T = _e.subarray(Se, Se + de);
                if (s !== null && oe + T.length > s)
                  throw new G("PROTOCOL", `Source is larger than the declared size (${s} bytes)`);
                await this.peer.flow.acquire(O, T.length), this.peer.sendRaw(Y.FILE_DATA, 0, O, te++, T), Se += T.length, oe += T.length;
                const B = (Date.now() - ye) / 1e3, W = B > 0 ? Math.round((oe - V) / B) : 0;
                M.emit("progress", { sent: oe, total: s, speed: W });
              }
              X && X.update(_e);
            }
            if (s !== null && oe !== s)
              throw new G("PROTOCOL", `Source ended at ${oe} bytes, declared size was ${s}`);
            const ue = X ? X.digest("hex") : null;
            if (p !== null && ue !== null && ue !== p)
              throw new G("HASH_MISMATCH", `Source hash ${ue} does not match opts.sha256 ${p}`);
            if (P) throw $;
            this.peer.sendRaw(Y.FILE_END, tr.FIN, O, te, Ue({ sha256: ue ?? p })), v = !0, R = setTimeout(() => {
              A(new G("TIMEOUT", "File delivery not acknowledged"));
            }, this.peer.core.opts.messageTimeout || 3e4);
          } catch (E) {
            P ? A($) : (this.peer.sendRaw(Y.ABORT, 0, O, 0, Ae(E.message, E.code)), A(E));
          } finally {
            this.peer.flow.release(O);
          }
        },
        reject: (U) => {
          y || j || (y = !0, this.transfers.delete(O), D(new G("REJECTED", U || "Transfer rejected by remote peer")), M.emit("rejected"));
        },
        ack: () => {
          v && A(null);
        },
        abort: (U, V = "ABORTED") => {
          L(new G(V, U || "Transfer aborted"));
        }
      }), this.peer.sendRaw(Y.FILE_OFFER, 0, O, 0, S);
    }), M.promise.catch(() => {
    }), t.signal && (t.signal.aborted ? M.cancel("AbortSignal triggered") : t.signal.addEventListener("abort", () => M.cancel("AbortSignal triggered"), { once: !0 })), M;
  }
  handleOffer(e) {
    const t = e.channelId, n = this.peer.core.opts.fileOptions, s = Js(e.payload);
    if (!s) {
      this.peer.core.emit("error", new G("PROTOCOL", "Invalid file offer")), this.peer.sendRaw(Y.FILE_REJECT, 0, t, 0, Ae("Invalid offer"));
      return;
    }
    if (s.size !== null && s.size > n.maxFileSize) {
      this.peer.sendRaw(Y.FILE_REJECT, 0, t, 0, Ae("File too large"));
      return;
    }
    const a = s.size ?? n.maxFileSize, c = new It();
    c.onListenerError = this.peer.core.onListenerError;
    const p = this.peer.core.opts.env;
    let d = 0, g = null, w = !1;
    const S = (y, v) => {
      this.peer.sendRaw(Y.ABORT, 0, t, 0, Ae(y || "canceled", v));
    }, O = (y, { notifySender: v = !0 } = {}) => {
      w || (w = !0, this.transfers.delete(t), v && S(y.message, y.code), M.error(y), c.emit("error", y));
    }, M = ro(this.peer, t, {
      onCancel: (y) => {
        w = !0, this.transfers.delete(t), S(y);
      },
      onOverflow: (y) => {
        this.peer.core.emit("error", y), O(y);
      }
    }), P = {
      stream: M.readable,
      // SHA-256 calculado na recepção (hex). Preenchido no fim, antes de 'done';
      // null se nada foi calculado (sem expectedHash e sem verificação de hash).
      hash: null,
      // Retomada: o stream entrega só os bytes a partir deste offset.
      offset: 0,
      blob: async () => {
        const y = [], v = P.stream.getReader();
        for (; ; ) {
          const { done: R, value: I } = await v.read();
          if (R) break;
          y.push(I);
        }
        return new Blob(y, { type: s.mime });
      },
      // Grava em partes, com backpressure (pipeTo só lê quando o destino aceita
      // mais dados; o remetente só envia o que foi lido). O destino só é
      // fechado (close: commit, no caso do FileSystemWritableFileStream) depois
      // de tamanho e hash conferidos; em qualquer falha recebe abort().
      saveTo: async (y, { keepPartial: v = !1 } = {}) => {
        const R = this.peer.core.opts.fsAdapter, I = Wt(y);
        if (!I)
          throw new TypeError("saveTo destination must be a path (Node), a WritableStream, a FileSystemFileHandle or a Node Writable");
        if (I === "path" && !(R && R.createWriteStream))
          throw new G("UNSUPPORTED", "saveTo(path) is only supported in Node");
        if (I === "node" && !(R && R.fromNodeWritable))
          throw new G("UNSUPPORTED", "Node Writable destinations require the Node entry");
        if (P.stream.locked) throw new TypeError("incoming.stream is already being read");
        const A = P.offset;
        let L;
        try {
          I === "path" ? L = R.createWriteStream(y, A) : I === "node" ? L = R.fromNodeWritable(y) : I === "handle" ? A > 0 ? (L = await y.createWritable({ keepExistingData: !0 }), await L.truncate(A), await L.seek(A)) : L = await y.createWritable() : L = y;
        } catch (C) {
          throw L && typeof L.abort == "function" && L.abort(C).catch(() => {
          }), P.cancel("Could not open the destination"), C;
        }
        try {
          await P.stream.pipeTo(L, { preventAbort: !0 });
        } catch (C) {
          const D = v && C && Vs.has(C.code);
          try {
            D ? await L.close() : await L.abort(C);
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
      name: Gs(s.name),
      size: s.size,
      mime: s.mime,
      hash: s.hash,
      sha256: s.sha256,
      resumable: s.resumable,
      // accept(), accept(opções), accept(destino) ou accept(destino, opções).
      accept: async (y, v) => {
        var D;
        if ($) throw new Error("Offer already answered");
        let R = y, I = v || {};
        Ys(y) && (R = void 0, I = y);
        const A = I.expectedHash != null ? Hn(I.expectedHash, "expectedHash") : null;
        if (Wt(R) === "node" && !((D = this.peer.core.opts.fsAdapter) != null && D.fromNodeWritable))
          throw new G("UNSUPPORTED", "Node Writable destinations require the Node entry");
        const L = I.offset ?? 0;
        if (!Number.isSafeInteger(L) || L < 0)
          throw new RangeError("offset must be a non-negative integer");
        if (L > 0) {
          if (!s.resumable)
            throw new G("UNSUPPORTED", "The sender does not support resuming this file");
          if (L >= s.size)
            throw new RangeError(`offset must be between 1 and ${s.size - 1} (file size ${s.size})`);
          if (A === null) throw new TypeError("Resuming requires expectedHash");
          if (I.prefix == null)
            throw new TypeError("Resuming requires prefix: the first offset bytes already received");
        }
        if ($ = !0, A !== null && s.sha256 !== null && s.sha256 !== A)
          throw this.peer.sendRaw(Y.FILE_REJECT, 0, t, 0, Ae("Hash mismatch")), new G("HASH_MISMATCH", `Offered hash ${s.sha256} does not match expected ${A}`);
        if ((A !== null || s.hash && n.verifyHash) && (g = this.peer.core.opts.cryptoAdapter.createHash("sha256")), L > 0) {
          try {
            await this._hashPrefix(I.prefix, L, g);
          } catch (U) {
            throw $ = !1, g = null, U;
          }
          if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
          d = L, P.offset = L;
        }
        this.transfers.set(t, {
          data: (U) => {
            if (d + U.length > a) {
              const V = s.size !== null ? new G("PROTOCOL", `Received more data than the declared size (${s.size} bytes)`) : new G("TOO_LARGE", `File exceeds maxFileSize (${n.maxFileSize} bytes)`);
              O(V);
              return;
            }
            M.push(U), d += U.length, c.emit("progress", { received: d, total: s.size }), g && g.update(U);
          },
          end: (U) => {
            if (s.size !== null && d !== s.size) {
              O(new G("PROTOCOL", `File ended at ${d} bytes, declared size was ${s.size}`));
              return;
            }
            if (g) {
              let V = A ?? s.sha256;
              if (V === null) {
                try {
                  V = je(U).sha256;
                } catch {
                }
                if (typeof V != "string") {
                  O(new G("HASH_MISMATCH", "Sender announced a hash but did not send it"));
                  return;
                }
              }
              const X = g.digest("hex");
              if (X !== V) {
                O(new G("HASH_MISMATCH", `Hash mismatch: expected ${V}, got ${X}`));
                return;
              }
              P.hash = X;
            }
            w = !0, this.transfers.delete(t), this.peer.sendRaw(Y.ACK, 0, t, 0), M.end(), c.emit("done");
          },
          abort: (U, V = "ABORTED") => {
            O(new G(V, U || "Transfer aborted"), { notifySender: !1 });
          }
        }), this.peer.sendRaw(Y.FILE_ACCEPT, 0, t, 0, L > 0 ? Ue({ offset: L }) : void 0);
        const C = Wt(R);
        return (C === "path" && p === "node" || C && C !== "path") && await P.saveTo(R, { keepPartial: !!I.keepPartial }), P;
      },
      reject: (y = "REJECTED") => {
        $ || ($ = !0, this.peer.sendRaw(Y.FILE_REJECT, 0, t, 0, Ae(y)));
      }
    };
    this.peer.core.listenerCount("file") > 0 ? this.peer.core.emit("file", this.peer, j) : j.reject("No handler registered for file offers");
  }
  // Lê o prefixo (os primeiros `offset` bytes, já recebidos) em partes e o
  // passa pelo hash. Precisa ter exatamente `offset` bytes.
  async _hashPrefix(e, t, n) {
    const s = this.peer.core.opts.fsAdapter;
    let a = null, c = null;
    if (e instanceof Uint8Array)
      a = e.length, c = () => new ReadableStream({ start(g) {
        g.enqueue(e), g.close();
      } });
    else if (typeof Blob < "u" && e instanceof Blob)
      a = e.size, c = () => e.stream();
    else if (typeof e == "string") {
      if (!s || !s.createReadStream) throw new G("UNSUPPORTED", "A path prefix is only supported in Node");
      a = s.statSync(e).size, c = () => s.createReadStream(e);
    } else if (e && typeof e.getReader == "function")
      c = () => e;
    else if (e && typeof e.pipe == "function" && s && s.fromNodeReadable)
      c = () => s.fromNodeReadable(e);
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
      if (e === Y.FILE_ACCEPT && n.accept) n.accept(t.payload);
      else if (e === Y.FILE_REJECT && n.reject) n.reject(Hs(t.payload, "REJECTED"));
      else if (e === Y.FILE_DATA && n.data) n.data(t.payload);
      else if (e === Y.FILE_END && n.end) n.end(t.payload);
      else if (e === Y.ACK && n.ack) n.ack();
      else if (e === Y.ABORT && n.abort) {
        const { reason: s, code: a } = ar(t.payload, "ABORTED");
        n.abort(s, a);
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
    const t = Ue(e), n = this.peer.nextChannelId();
    let s = 0;
    this.peer.flow.open(n), this.peer.sendRaw(Y.STREAM_OPEN, 0, n, 0, t);
    const a = new WritableStream({
      write: async (c) => {
        if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
        let p = c instanceof Uint8Array ? c : new Uint8Array(c), d = 0;
        const g = this.peer.core.opts.chunkSize;
        for (; d < p.length; ) {
          if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
          const w = p.subarray(d, d + g);
          await this.peer.flow.acquire(n, w.length), this.peer.sendRaw(Y.STREAM_DATA, 0, n, s++, w), d += w.length;
        }
      },
      // close() resolve quando o receptor confirmar o END (ACK).
      close: () => {
        if (this.writers.delete(n), this.peer.flow.release(n), this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
        return new Promise((c, p) => {
          const d = setTimeout(() => {
            this.closing.delete(n), p(new G("TIMEOUT", "Stream end not acknowledged"));
          }, this.peer.core.opts.messageTimeout || 3e4);
          this.closing.set(n, { resolve: c, reject: p, to: d }), this.peer.sendRaw(Y.STREAM_END, tr.FIN, n, s);
        });
      },
      abort: (c) => {
        this.writers.delete(n), this.peer.flow.release(n), this.peer.sendRaw(Y.ABORT, 0, n, 0, Ae(c || "ABORTED"));
      }
    });
    return this.writers.set(n, a), a;
  }
  handleOpen(e) {
    const t = e.channelId, n = (c) => {
      this.peer.sendRaw(Y.ABORT, 0, t, 0, Ae(c || "ABORTED"));
    };
    let s;
    try {
      s = je(e.payload);
    } catch {
      this.peer.core.emit("error", new G("PROTOCOL", "Invalid stream metadata")), n("Invalid stream metadata");
      return;
    }
    if (this.peer.core.listenerCount("stream") === 0) {
      n("No handler registered for streams");
      return;
    }
    const a = ro(this.peer, t, {
      onCancel: (c) => {
        this.streams.delete(t), n(c);
      },
      onOverflow: (c) => {
        this.streams.delete(t), this.peer.sendRaw(Y.ABORT, 0, t, 0, Ae(c.message, c.code)), this.peer.core.emit("error", c);
      }
    });
    this.streams.set(t, a), this.peer.core.emit("stream", this.peer, a.readable, s);
  }
  handleData(e) {
    const t = this.streams.get(e.channelId);
    t && t.push(e.payload);
  }
  handleEnd(e) {
    const t = this.streams.get(e.channelId);
    t && (t.end(), this.streams.delete(e.channelId), this.peer.sendRaw(Y.ACK, 0, e.channelId, 0));
  }
  handleAck(e) {
    const t = this.closing.get(e.channelId);
    t && (clearTimeout(t.to), this.closing.delete(e.channelId), t.resolve());
  }
  handleAbort(e) {
    const t = e.channelId, { reason: n, code: s } = ar(e.payload, "Stream aborted by remote peer"), a = this.streams.get(t);
    a && (a.error(new G(s, n)), this.streams.delete(t)), this.writers.delete(t) && this.peer.flow.release(t);
    const c = this.closing.get(t);
    c && (clearTimeout(c.to), this.closing.delete(t), c.reject(new G(s, n)));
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
    return this.peer.sendRaw(Y.MEDIA_INFO, 0, 0, 0, Ue({
      id: n,
      meta: t
    })), this.peer.peer.addStream(e), {
      stream: e,
      stop: () => {
        e.getTracks().forEach((s) => s.stop());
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
      if (t = je(e.payload), !t || typeof t.id != "string") throw new Error("invalid");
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
}, Wn = (r) => new RegExp("^" + r.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$"), ra = (r, e) => {
  let t = !1;
  for (const n of String(r).split(/[\s,]+/).filter(Boolean))
    if (n.startsWith("-")) {
      if (Wn(n.slice(1)).test(e)) return !1;
    } else Wn(n).test(e) && (t = !0);
  return t;
};
let qt = null;
const na = () => {
  qt = ta();
}, _n = (r) => {
  const e = "peerlink:" + r;
  return (...t) => {
    if (qt === null && na(), !qt || !ra(qt, e)) return;
    const [n, ...s] = t;
    try {
      typeof n == "string" ? console.debug(`[${e}] ${n}`, ...s) : console.debug(`[${e}]`, ...t);
    } catch {
    }
  };
}, ct = (r) => typeof r == "string" ? r.slice(0, 8) : String(r), Et = _n("peer"), $t = 8, qn = 15e3, ia = 64, oa = /^[0-9a-f]{32}$/, sa = /^[0-9a-f]{64}$/, aa = /^a=fingerprint:[ \t]*(\S+)[ \t]+(\S+)/im, Gn = (r) => {
  const e = r && typeof r.sdp == "string" ? r.sdp.match(aa) : null;
  return e ? (e[1] + " " + e[2]).toLowerCase() : "";
}, zn = (r, e) => [
  Ms,
  // fixo em v2 (ver protocol.js): igual entre v2 e v3
  r.id,
  e.id,
  r.nonce,
  e.nonce,
  r.fingerprint,
  e.fingerprint
].join("|"), Me = "remote", St = "local", la = {
  [Y.MSG]: Me,
  [Y.MSG_REPLY]: Me,
  [Y.FILE_OFFER]: Me,
  [Y.FILE_DATA]: Me,
  [Y.FILE_END]: Me,
  [Y.STREAM_OPEN]: Me,
  [Y.STREAM_DATA]: Me,
  [Y.STREAM_END]: Me,
  [Y.CREDIT]: St,
  [Y.ACK]: St,
  [Y.FILE_ACCEPT]: St,
  [Y.FILE_REJECT]: St
}, ca = 4294967295;
class fa extends It {
  constructor(e, t) {
    super(), this.core = e, this.peer = t, this.onListenerError = e.onListenerError, this.channel = t._channel || null, this.closed = !1, this.id = t.id || null, this.latency = 0, this.lastSeen = Je(), this._heartbeatTimer = null, this.ready = !1, this._helloReceived = !1, this.isArbiter = !1, this._channelParity = null, this._channelCounter = 0, this.protocolVersion = null, this.authenticated = !1, this._nonce = Xi(16, e.opts.cryptoAdapter && e.opts.cryptoAdapter.randomBytes), this._remoteNonce = null, this._heldFrames = null, this._handshakeTimer = Tt(setTimeout(() => {
      this.ready || this.closed || (Et("handshake não concluído em %d ms, fechando", qn), this.close());
    }, qn)), this.flow = new Us(this), this.msg = new zs(this), this.files = new Ks(this), this.streams = new Xs(this), this.media = new ea(this), this.peer.on("data", (n) => this._onData(n)), this.peer.on("close", () => this.close()), this.peer.on("error", (n) => {
      this.close();
    }), this.peer.on("signal", (n) => {
      this.peer.connected && !this.closed && this.sendRaw(Y.RENEGOTIATE, 0, 0, 0, Ue(n));
    }), this.peer.on("stream", (n) => {
      this.media.handleStream(n);
    }), this.peer.connected ? this._onConnect() : (this._heldFrames = [], this.peer.once("connect", () => this._onConnect()));
  }
  _onConnect() {
    if (this.closed) return;
    this.channel = this.peer._channel;
    const e = { v: Ar, id: this.core.id, auth: !!this.core.opts.secret };
    e.auth && (e.nonce = this._nonce), this.sendRaw(Y.HELLO, 0, 0, 0, Ue(e)), this._releaseFrames();
  }
  nextChannelId() {
    if (this._channelParity === null)
      throw new G("PROTOCOL", "Peer handshake not complete");
    const e = this._channelCounter;
    return this._channelCounter += 2, this._channelCounter > ca && (this._channelCounter = this._firstChannelId()), e;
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
  sendRaw(e, t, n, s, a = null) {
    if (!(this.closed || !this.peer.connected))
      try {
        this.peer.send(Ns(e, t, n, s, a));
      } catch {
        this.close();
      }
  }
  _onData(e) {
    if (this.closed) return;
    this.lastSeen = Je();
    const t = e instanceof Uint8Array ? e : new Uint8Array(e);
    if (t.length > xt + Xr) {
      this.core.emit("error", new G("PROTOCOL", `Frame too large: ${t.length} bytes`));
      return;
    }
    const n = Ds(t);
    if (!n) {
      this.core.emit("error", new G("PROTOCOL", "Malformed binary frame received"));
      return;
    }
    if (this._heldFrames) {
      if (this._heldFrames.length >= ia) {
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
    if (e.type === Y.HELLO) {
      this._onHello(e);
      return;
    }
    if (e.type === Y.AUTH) {
      this._onAuth(e);
      return;
    }
    if (e.type === Y.HELLO_ACK) {
      this._onHelloAck();
      return;
    }
    if (!this.ready) {
      this.core.emit("error", new G("PROTOCOL", `Frame type ${e.type} received before HELLO`));
      return;
    }
    const t = la[e.type];
    if (t) {
      const n = e.channelId !== 0 && this._isLocalChannel(e.channelId), s = e.channelId !== 0 && !n;
      if (t === St && !n || t === Me && !s) {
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
      if (t = je(e.payload), !t || typeof t != "object") throw new Error("not an object");
    } catch {
      this.core.emit("error", new G("PROTOCOL", "Invalid HELLO payload")), this.close();
      return;
    }
    const n = t.v === void 0 ? 1 : t.v;
    if (!Number.isSafeInteger(n) || n < jn) {
      this.core.emit("error", new G(
        "PROTOCOL",
        `Incompatible peer protocol version ${n} (this peer speaks ${jn}..${Ar})`
      )), this.close();
      return;
    }
    const s = t.id;
    if (typeof s != "string" || s.length === 0 || s.length > 128) {
      this.core.emit("error", new G("PROTOCOL", "Invalid HELLO peer id")), this.close();
      return;
    }
    if (s === this.core.id) {
      this.close();
      return;
    }
    const a = !!this.core.opts.secret;
    if (t.auth === !0) {
      if (!a) {
        this.core.emit("error", new G("AUTH_FAILED", "Peer requires a secret, but none is configured")), this.close();
        return;
      }
      if (typeof t.nonce != "string" || !oa.test(t.nonce)) {
        this.core.emit("error", new G("PROTOCOL", "Invalid HELLO nonce")), this.close();
        return;
      }
    } else if (a) {
      this.core.emit("error", new G("AUTH_FAILED", "Peer did not authenticate with the secret")), this.close();
      return;
    }
    if (this._helloReceived = !0, this.id = s, this.protocolVersion = Math.min(n, Ar), this._channelParity = this.core.id < s ? 0 : 1, this._channelCounter = this._firstChannelId(), this.isArbiter = this.core.id < s, a) {
      this._remoteNonce = t.nonce, this._holdFrames(this._sendAuth());
      return;
    }
    this._onAuthenticated();
  }
  _fingerprints() {
    const e = this.peer && this.peer._pc;
    try {
      return { local: Gn(e && e.localDescription), remote: Gn(e && e.remoteDescription) };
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
    const { local: e, remote: t } = this._authParties(), n = await this.core.opts.cryptoAdapter.hmacSha256(this.core.opts.secret, zn(e, t));
    this.sendRaw(Y.AUTH, 0, 0, 0, Ue({ proof: n }));
  }
  _onAuth(e) {
    if (!this.core.opts.secret || !this._helloReceived || this.authenticated) {
      this.core.emit("error", new G("PROTOCOL", "Unexpected AUTH")), this.close();
      return;
    }
    let t;
    try {
      t = je(e.payload).proof;
    } catch {
    }
    if (typeof t != "string" || !sa.test(t)) {
      this.core.emit("error", new G("PROTOCOL", "Invalid AUTH payload")), this.close();
      return;
    }
    this._holdFrames(this._verifyAuth(t));
  }
  async _verifyAuth(e) {
    const { local: t, remote: n } = this._authParties(), s = await this.core.opts.cryptoAdapter.hmacSha256(this.core.opts.secret, zn(n, t));
    if (!this.closed) {
      if (!Ws(e, s)) {
        Et("peer %s falhou na autenticação", ct(this.id));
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
    this.sendRaw(Y.HELLO_ACK, 0, 0, 0), this._announce();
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
    clearTimeout(this._handshakeTimer), this._handshakeTimer = null, this.ready = !0, this.core.peers.set(this.id, this), Et("peer %s conectado (%s)", ct(this.id), this.isArbiter ? "árbitro" : "não árbitro"), this._startHeartbeat(), this.core.emit("peerconnect", this);
  }
  // Heartbeat: PING periódico no canal 0; o remoto devolve PONG com o mesmo
  // timestamp, o que dá a latência (RTT). Qualquer frame recebido conta como
  // sinal de vida; sem nenhum por heartbeatTimeout, a conexão é dada como
  // morta e fechada (o ICE pode levar bem mais tempo para perceber).
  _startHeartbeat() {
    const { heartbeatInterval: e, heartbeatTimeout: t } = this.core.opts;
    e && (this.lastSeen = Je(), this._heartbeatTimer = Tt(setInterval(() => {
      if (this.closed) return;
      const n = Je() - this.lastSeen;
      if (n > t) {
        Et("peer %s sem resposta há %d ms, fechando", ct(this.id), Math.round(n)), this.close();
        return;
      }
      this._sendPing();
    }, e)));
  }
  _sendPing() {
    const e = new Uint8Array($t);
    new DataView(e.buffer).setFloat64(0, Je(), !1), this.sendRaw(Y.PING, 0, 0, 0, e);
  }
  _onPong(e) {
    if (!e || e.byteLength !== $t) return;
    const t = new DataView(e.buffer, e.byteOffset, $t).getFloat64(0, !1), n = Je() - t;
    !Number.isFinite(n) || n < 0 || n > 10 * 60 * 1e3 || (this.latency = Math.round(n));
  }
  isAlive() {
    if (this.closed || !this.peer.connected) return !1;
    const { heartbeatInterval: e, heartbeatTimeout: t } = this.core.opts;
    return !e || Je() - this.lastSeen <= t;
  }
  _dispatch(e) {
    if (e.type === Y.CREDIT) {
      if (e.payload && e.payload.byteLength >= 4) {
        const t = new DataView(e.payload.buffer, e.payload.byteOffset).getUint32(0, !1);
        this.flow.addCredits(e.channelId, t);
      }
      return;
    }
    if (e.type === Y.MSG)
      this.msg.handleMsg(e, !1);
    else if (e.type === Y.MSG_REPLY)
      this.msg.handleMsg(e, !0);
    else if (e.type === Y.FILE_OFFER)
      this.files.handleOffer(e);
    else if (e.type >= 17 && e.type <= 20)
      this.files.handleControl(e.type, e);
    else if (e.type === Y.STREAM_OPEN)
      this.streams.handleOpen(e);
    else if (e.type === Y.STREAM_DATA)
      this.streams.handleData(e);
    else if (e.type === Y.STREAM_END)
      this.streams.handleEnd(e);
    else if (e.type === Y.ACK)
      this.msg.handleAck(e), this.files.handleControl(e.type, e), this.streams.handleAck(e);
    else if (e.type === Y.ABORT)
      this.msg.handleAbort(e), this.files.handleControl(e.type, e), this.streams.handleAbort(e);
    else if (e.type === Y.MEDIA_INFO)
      this.media.handleMediaInfo(e);
    else if (e.type === Y.PING)
      e.payload && e.payload.byteLength === $t && this.sendRaw(Y.PONG, 0, 0, 0, e.payload);
    else if (e.type === Y.PONG)
      this._onPong(e.payload);
    else if (e.type === Y.RENEGOTIATE) {
      let t;
      try {
        t = je(e.payload);
      } catch {
        this.core.emit("error", new G("PROTOCOL", "Invalid RENEGOTIATE payload"));
        return;
      }
      try {
        this.peer.signal(t);
      } catch (n) {
        const s = new G("PROTOCOL", `Renegotiation failed: ${n && n.message ? n.message : n}`);
        s.cause = n, this.core.emit("error", s);
      }
    } else
      this.core.emit("error", new G("PROTOCOL", `Unknown frame type: ${e.type}`));
  }
  close() {
    if (this.closed) return;
    this.closed = !0, clearInterval(this._heartbeatTimer), this._heartbeatTimer = null, clearTimeout(this._handshakeTimer), this._handshakeTimer = null, this._heldFrames = null;
    let e = !1;
    this.id && this.core.peers.get(this.id) === this && (this.core.peers.delete(this.id), e = !0), this.ready && Et("peer %s fechado", ct(this.id)), this.flow.destroy(), this.msg.destroy(), this.files.destroy(), this.streams.destroy(), this.media.destroy();
    try {
      this.peer.destroy();
    } catch {
    }
    this.emit("close"), this.ready && this.core.emit("peerclose", this), e && typeof this.core._onPeerRemoved == "function" && this.core._onPeerRemoved();
  }
}
var Ce = typeof globalThis < "u" ? globalThis : typeof window < "u" ? window : typeof global < "u" ? global : typeof self < "u" ? self : {};
function io(r) {
  return r && r.__esModule && Object.prototype.hasOwnProperty.call(r, "default") ? r.default : r;
}
function ua(r) {
  if (r.__esModule) return r;
  var e = r.default;
  if (typeof e == "function") {
    var t = function n() {
      return this instanceof n ? Reflect.construct(e, arguments, this.constructor) : e.apply(this, arguments);
    };
    t.prototype = e.prototype;
  } else t = {};
  return Object.defineProperty(t, "__esModule", { value: !0 }), Object.keys(r).forEach(function(n) {
    var s = Object.getOwnPropertyDescriptor(r, n);
    Object.defineProperty(t, n, s.get ? s : {
      enumerable: !0,
      get: function() {
        return r[n];
      }
    });
  }), t;
}
var lr = { exports: {} };
function ha(r) {
  return r && r.__esModule && Object.prototype.hasOwnProperty.call(r, "default") ? r.default : r;
}
var oo = { exports: {} }, be = oo.exports = {}, Fe, Be;
function Qr() {
  throw new Error("setTimeout has not been defined");
}
function en() {
  throw new Error("clearTimeout has not been defined");
}
(function() {
  try {
    typeof setTimeout == "function" ? Fe = setTimeout : Fe = Qr;
  } catch {
    Fe = Qr;
  }
  try {
    typeof clearTimeout == "function" ? Be = clearTimeout : Be = en;
  } catch {
    Be = en;
  }
})();
function so(r) {
  if (Fe === setTimeout)
    return setTimeout(r, 0);
  if ((Fe === Qr || !Fe) && setTimeout)
    return Fe = setTimeout, setTimeout(r, 0);
  try {
    return Fe(r, 0);
  } catch {
    try {
      return Fe.call(null, r, 0);
    } catch {
      return Fe.call(this, r, 0);
    }
  }
}
function da(r) {
  if (Be === clearTimeout)
    return clearTimeout(r);
  if ((Be === en || !Be) && clearTimeout)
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
var De = [], ut = !1, Ke, Gt = -1;
function pa() {
  !ut || !Ke || (ut = !1, Ke.length ? De = Ke.concat(De) : Gt = -1, De.length && ao());
}
function ao() {
  if (!ut) {
    var r = so(pa);
    ut = !0;
    for (var e = De.length; e; ) {
      for (Ke = De, De = []; ++Gt < e; )
        Ke && Ke[Gt].run();
      Gt = -1, e = De.length;
    }
    Ke = null, ut = !1, da(r);
  }
}
be.nextTick = function(r) {
  var e = new Array(arguments.length - 1);
  if (arguments.length > 1)
    for (var t = 1; t < arguments.length; t++)
      e[t - 1] = arguments[t];
  De.push(new lo(r, e)), De.length === 1 && !ut && so(ao);
};
function lo(r, e) {
  this.fun = r, this.array = e;
}
lo.prototype.run = function() {
  this.fun.apply(null, this.array);
};
be.title = "browser";
be.browser = !0;
be.env = {};
be.argv = [];
be.version = "";
be.versions = {};
function He() {
}
be.on = He;
be.addListener = He;
be.once = He;
be.off = He;
be.removeListener = He;
be.removeAllListeners = He;
be.emit = He;
be.prependListener = He;
be.prependOnceListener = He;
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
var ya = oo.exports;
const ee = /* @__PURE__ */ ha(ya);
var Ze = {};
(function(r) {
  Object.defineProperties(r, { __esModule: { value: !0 }, [Symbol.toStringTag]: { value: "Module" } });
  var e = {}, t = {};
  t.byteLength = w, t.toByteArray = O, t.fromByteArray = $;
  for (var n = [], s = [], a = typeof Uint8Array < "u" ? Uint8Array : Array, c = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", p = 0, d = c.length; p < d; ++p)
    n[p] = c[p], s[c.charCodeAt(p)] = p;
  s[45] = 62, s[95] = 63;
  function g(v) {
    var R = v.length;
    if (R % 4 > 0)
      throw new Error("Invalid string. Length must be a multiple of 4");
    var I = v.indexOf("=");
    I === -1 && (I = R);
    var A = I === R ? 0 : 4 - I % 4;
    return [I, A];
  }
  function w(v) {
    var R = g(v), I = R[0], A = R[1];
    return (I + A) * 3 / 4 - A;
  }
  function S(v, R, I) {
    return (R + I) * 3 / 4 - I;
  }
  function O(v) {
    var R, I = g(v), A = I[0], L = I[1], C = new a(S(v, A, L)), D = 0, U = L > 0 ? A - 4 : A, V;
    for (V = 0; V < U; V += 4)
      R = s[v.charCodeAt(V)] << 18 | s[v.charCodeAt(V + 1)] << 12 | s[v.charCodeAt(V + 2)] << 6 | s[v.charCodeAt(V + 3)], C[D++] = R >> 16 & 255, C[D++] = R >> 8 & 255, C[D++] = R & 255;
    return L === 2 && (R = s[v.charCodeAt(V)] << 2 | s[v.charCodeAt(V + 1)] >> 4, C[D++] = R & 255), L === 1 && (R = s[v.charCodeAt(V)] << 10 | s[v.charCodeAt(V + 1)] << 4 | s[v.charCodeAt(V + 2)] >> 2, C[D++] = R >> 8 & 255, C[D++] = R & 255), C;
  }
  function M(v) {
    return n[v >> 18 & 63] + n[v >> 12 & 63] + n[v >> 6 & 63] + n[v & 63];
  }
  function P(v, R, I) {
    for (var A, L = [], C = R; C < I; C += 3)
      A = (v[C] << 16 & 16711680) + (v[C + 1] << 8 & 65280) + (v[C + 2] & 255), L.push(M(A));
    return L.join("");
  }
  function $(v) {
    for (var R, I = v.length, A = I % 3, L = [], C = 16383, D = 0, U = I - A; D < U; D += C)
      L.push(P(v, D, D + C > U ? U : D + C));
    return A === 1 ? (R = v[I - 1], L.push(
      n[R >> 2] + n[R << 4 & 63] + "=="
    )) : A === 2 && (R = (v[I - 2] << 8) + v[I - 1], L.push(
      n[R >> 10] + n[R >> 4 & 63] + n[R << 2 & 63] + "="
    )), L.join("");
  }
  var j = {};
  /*! ieee754. BSD-3-Clause License. Feross Aboukhadijeh <https://feross.org/opensource> */
  j.read = function(v, R, I, A, L) {
    var C, D, U = L * 8 - A - 1, V = (1 << U) - 1, X = V >> 1, E = -7, Z = I ? L - 1 : 0, te = I ? -1 : 1, oe = v[R + Z];
    for (Z += te, C = oe & (1 << -E) - 1, oe >>= -E, E += U; E > 0; C = C * 256 + v[R + Z], Z += te, E -= 8)
      ;
    for (D = C & (1 << -E) - 1, C >>= -E, E += A; E > 0; D = D * 256 + v[R + Z], Z += te, E -= 8)
      ;
    if (C === 0)
      C = 1 - X;
    else {
      if (C === V)
        return D ? NaN : (oe ? -1 : 1) * (1 / 0);
      D = D + Math.pow(2, A), C = C - X;
    }
    return (oe ? -1 : 1) * D * Math.pow(2, C - A);
  }, j.write = function(v, R, I, A, L, C) {
    var D, U, V, X = C * 8 - L - 1, E = (1 << X) - 1, Z = E >> 1, te = L === 23 ? Math.pow(2, -24) - Math.pow(2, -77) : 0, oe = A ? 0 : C - 1, de = A ? 1 : -1, ye = R < 0 || R === 0 && 1 / R < 0 ? 1 : 0;
    for (R = Math.abs(R), isNaN(R) || R === 1 / 0 ? (U = isNaN(R) ? 1 : 0, D = E) : (D = Math.floor(Math.log(R) / Math.LN2), R * (V = Math.pow(2, -D)) < 1 && (D--, V *= 2), D + Z >= 1 ? R += te / V : R += te * Math.pow(2, 1 - Z), R * V >= 2 && (D++, V /= 2), D + Z >= E ? (U = 0, D = E) : D + Z >= 1 ? (U = (R * V - 1) * Math.pow(2, L), D = D + Z) : (U = R * Math.pow(2, Z - 1) * Math.pow(2, L), D = 0)); L >= 8; v[I + oe] = U & 255, oe += de, U /= 256, L -= 8)
      ;
    for (D = D << L | U, X += L; X > 0; v[I + oe] = D & 255, oe += de, D /= 256, X -= 8)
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
    const R = t, I = j, A = typeof Symbol == "function" && typeof Symbol.for == "function" ? Symbol.for("nodejs.util.inspect.custom") : null;
    v.Buffer = E, v.SlowBuffer = B, v.INSPECT_MAX_BYTES = 50;
    const L = 2147483647;
    v.kMaxLength = L;
    const { Uint8Array: C, ArrayBuffer: D, SharedArrayBuffer: U } = globalThis;
    E.TYPED_ARRAY_SUPPORT = V(), !E.TYPED_ARRAY_SUPPORT && typeof console < "u" && typeof console.error == "function" && console.error(
      "This browser lacks typed array (Uint8Array) support which is required by `buffer` v5.x. Use `buffer` v4.x if you require old browser support."
    );
    function V() {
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
      if (l > L)
        throw new RangeError('The value "' + l + '" is invalid for option "size"');
      const i = new C(l);
      return Object.setPrototypeOf(i, E.prototype), i;
    }
    function E(l, i, o) {
      if (typeof l == "number") {
        if (typeof i == "string")
          throw new TypeError(
            'The "string" argument must be of type string. Received type number'
          );
        return de(l);
      }
      return Z(l, i, o);
    }
    E.poolSize = 8192;
    function Z(l, i, o) {
      if (typeof l == "string")
        return ye(l, i);
      if (D.isView(l))
        return he(l);
      if (l == null)
        throw new TypeError(
          "The first argument must be one of type string, Buffer, ArrayBuffer, Array, or Array-like Object. Received type " + typeof l
        );
      if (xe(l, D) || l && xe(l.buffer, D) || typeof U < "u" && (xe(l, U) || l && xe(l.buffer, U)))
        return _e(l, i, o);
      if (typeof l == "number")
        throw new TypeError(
          'The "value" argument must not be of type number. Received type number'
        );
      const u = l.valueOf && l.valueOf();
      if (u != null && u !== l)
        return E.from(u, i, o);
      const _ = Se(l);
      if (_) return _;
      if (typeof Symbol < "u" && Symbol.toPrimitive != null && typeof l[Symbol.toPrimitive] == "function")
        return E.from(l[Symbol.toPrimitive]("string"), i, o);
      throw new TypeError(
        "The first argument must be one of type string, Buffer, ArrayBuffer, Array, or Array-like Object. Received type " + typeof l
      );
    }
    E.from = function(l, i, o) {
      return Z(l, i, o);
    }, Object.setPrototypeOf(E.prototype, C.prototype), Object.setPrototypeOf(E, C);
    function te(l) {
      if (typeof l != "number")
        throw new TypeError('"size" argument must be of type number');
      if (l < 0)
        throw new RangeError('The value "' + l + '" is invalid for option "size"');
    }
    function oe(l, i, o) {
      return te(l), l <= 0 ? X(l) : i !== void 0 ? typeof o == "string" ? X(l).fill(i, o) : X(l).fill(i) : X(l);
    }
    E.alloc = function(l, i, o) {
      return oe(l, i, o);
    };
    function de(l) {
      return te(l), X(l < 0 ? 0 : T(l) | 0);
    }
    E.allocUnsafe = function(l) {
      return de(l);
    }, E.allocUnsafeSlow = function(l) {
      return de(l);
    };
    function ye(l, i) {
      if ((typeof i != "string" || i === "") && (i = "utf8"), !E.isEncoding(i))
        throw new TypeError("Unknown encoding: " + i);
      const o = W(l, i) | 0;
      let u = X(o);
      const _ = u.write(l, i);
      return _ !== o && (u = u.slice(0, _)), u;
    }
    function ue(l) {
      const i = l.length < 0 ? 0 : T(l.length) | 0, o = X(i);
      for (let u = 0; u < i; u += 1)
        o[u] = l[u] & 255;
      return o;
    }
    function he(l) {
      if (xe(l, C)) {
        const i = new C(l);
        return _e(i.buffer, i.byteOffset, i.byteLength);
      }
      return ue(l);
    }
    function _e(l, i, o) {
      if (i < 0 || l.byteLength < i)
        throw new RangeError('"offset" is outside of buffer bounds');
      if (l.byteLength < i + (o || 0))
        throw new RangeError('"length" is outside of buffer bounds');
      let u;
      return i === void 0 && o === void 0 ? u = new C(l) : o === void 0 ? u = new C(l, i) : u = new C(l, i, o), Object.setPrototypeOf(u, E.prototype), u;
    }
    function Se(l) {
      if (E.isBuffer(l)) {
        const i = T(l.length) | 0, o = X(i);
        return o.length === 0 || l.copy(o, 0, 0, i), o;
      }
      if (l.length !== void 0)
        return typeof l.length != "number" || Er(l.length) ? X(0) : ue(l);
      if (l.type === "Buffer" && Array.isArray(l.data))
        return ue(l.data);
    }
    function T(l) {
      if (l >= L)
        throw new RangeError("Attempt to allocate Buffer larger than maximum size: 0x" + L.toString(16) + " bytes");
      return l | 0;
    }
    function B(l) {
      return +l != l && (l = 0), E.alloc(+l);
    }
    E.isBuffer = function(i) {
      return i != null && i._isBuffer === !0 && i !== E.prototype;
    }, E.compare = function(i, o) {
      if (xe(i, C) && (i = E.from(i, i.offset, i.byteLength)), xe(o, C) && (o = E.from(o, o.offset, o.byteLength)), !E.isBuffer(i) || !E.isBuffer(o))
        throw new TypeError(
          'The "buf1", "buf2" arguments must be one of type Buffer or Uint8Array'
        );
      if (i === o) return 0;
      let u = i.length, _ = o.length;
      for (let x = 0, k = Math.min(u, _); x < k; ++x)
        if (i[x] !== o[x]) {
          u = i[x], _ = o[x];
          break;
        }
      return u < _ ? -1 : _ < u ? 1 : 0;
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
    }, E.concat = function(i, o) {
      if (!Array.isArray(i))
        throw new TypeError('"list" argument must be an Array of Buffers');
      if (i.length === 0)
        return E.alloc(0);
      let u;
      if (o === void 0)
        for (o = 0, u = 0; u < i.length; ++u)
          o += i[u].length;
      const _ = E.allocUnsafe(o);
      let x = 0;
      for (u = 0; u < i.length; ++u) {
        let k = i[u];
        if (xe(k, C))
          x + k.length > _.length ? (E.isBuffer(k) || (k = E.from(k)), k.copy(_, x)) : C.prototype.set.call(
            _,
            k,
            x
          );
        else if (E.isBuffer(k))
          k.copy(_, x);
        else
          throw new TypeError('"list" argument must be an Array of Buffers');
        x += k.length;
      }
      return _;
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
      const o = l.length, u = arguments.length > 2 && arguments[2] === !0;
      if (!u && o === 0) return 0;
      let _ = !1;
      for (; ; )
        switch (i) {
          case "ascii":
          case "latin1":
          case "binary":
            return o;
          case "utf8":
          case "utf-8":
            return br(l).length;
          case "ucs2":
          case "ucs-2":
          case "utf16le":
          case "utf-16le":
            return o * 2;
          case "hex":
            return o >>> 1;
          case "base64":
            return Ln(l).length;
          default:
            if (_)
              return u ? -1 : br(l).length;
            i = ("" + i).toLowerCase(), _ = !0;
        }
    }
    E.byteLength = W;
    function K(l, i, o) {
      let u = !1;
      if ((i === void 0 || i < 0) && (i = 0), i > this.length || ((o === void 0 || o > this.length) && (o = this.length), o <= 0) || (o >>>= 0, i >>>= 0, o <= i))
        return "";
      for (l || (l = "utf8"); ; )
        switch (l) {
          case "hex":
            return et(this, i, o);
          case "utf8":
          case "utf-8":
            return ae(this, i, o);
          case "ascii":
            return Ie(this, i, o);
          case "latin1":
          case "binary":
            return N(this, i, o);
          case "base64":
            return z(this, i, o);
          case "ucs2":
          case "ucs-2":
          case "utf16le":
          case "utf-16le":
            return Dt(this, i, o);
          default:
            if (u) throw new TypeError("Unknown encoding: " + l);
            l = (l + "").toLowerCase(), u = !0;
        }
    }
    E.prototype._isBuffer = !0;
    function m(l, i, o) {
      const u = l[i];
      l[i] = l[o], l[o] = u;
    }
    E.prototype.swap16 = function() {
      const i = this.length;
      if (i % 2 !== 0)
        throw new RangeError("Buffer size must be a multiple of 16-bits");
      for (let o = 0; o < i; o += 2)
        m(this, o, o + 1);
      return this;
    }, E.prototype.swap32 = function() {
      const i = this.length;
      if (i % 4 !== 0)
        throw new RangeError("Buffer size must be a multiple of 32-bits");
      for (let o = 0; o < i; o += 4)
        m(this, o, o + 3), m(this, o + 1, o + 2);
      return this;
    }, E.prototype.swap64 = function() {
      const i = this.length;
      if (i % 8 !== 0)
        throw new RangeError("Buffer size must be a multiple of 64-bits");
      for (let o = 0; o < i; o += 8)
        m(this, o, o + 7), m(this, o + 1, o + 6), m(this, o + 2, o + 5), m(this, o + 3, o + 4);
      return this;
    }, E.prototype.toString = function() {
      const i = this.length;
      return i === 0 ? "" : arguments.length === 0 ? ae(this, 0, i) : K.apply(this, arguments);
    }, E.prototype.toLocaleString = E.prototype.toString, E.prototype.equals = function(i) {
      if (!E.isBuffer(i)) throw new TypeError("Argument must be a Buffer");
      return this === i ? !0 : E.compare(this, i) === 0;
    }, E.prototype.inspect = function() {
      let i = "";
      const o = v.INSPECT_MAX_BYTES;
      return i = this.toString("hex", 0, o).replace(/(.{2})/g, "$1 ").trim(), this.length > o && (i += " ... "), "<Buffer " + i + ">";
    }, A && (E.prototype[A] = E.prototype.inspect), E.prototype.compare = function(i, o, u, _, x) {
      if (xe(i, C) && (i = E.from(i, i.offset, i.byteLength)), !E.isBuffer(i))
        throw new TypeError(
          'The "target" argument must be one of type Buffer or Uint8Array. Received type ' + typeof i
        );
      if (o === void 0 && (o = 0), u === void 0 && (u = i ? i.length : 0), _ === void 0 && (_ = 0), x === void 0 && (x = this.length), o < 0 || u > i.length || _ < 0 || x > this.length)
        throw new RangeError("out of range index");
      if (_ >= x && o >= u)
        return 0;
      if (_ >= x)
        return -1;
      if (o >= u)
        return 1;
      if (o >>>= 0, u >>>= 0, _ >>>= 0, x >>>= 0, this === i) return 0;
      let k = x - _, re = u - o;
      const ge = Math.min(k, re), pe = this.slice(_, x), we = i.slice(o, u);
      for (let fe = 0; fe < ge; ++fe)
        if (pe[fe] !== we[fe]) {
          k = pe[fe], re = we[fe];
          break;
        }
      return k < re ? -1 : re < k ? 1 : 0;
    };
    function b(l, i, o, u, _) {
      if (l.length === 0) return -1;
      if (typeof o == "string" ? (u = o, o = 0) : o > 2147483647 ? o = 2147483647 : o < -2147483648 && (o = -2147483648), o = +o, Er(o) && (o = _ ? 0 : l.length - 1), o < 0 && (o = l.length + o), o >= l.length) {
        if (_) return -1;
        o = l.length - 1;
      } else if (o < 0)
        if (_) o = 0;
        else return -1;
      if (typeof i == "string" && (i = E.from(i, u)), E.isBuffer(i))
        return i.length === 0 ? -1 : F(l, i, o, u, _);
      if (typeof i == "number")
        return i = i & 255, typeof C.prototype.indexOf == "function" ? _ ? C.prototype.indexOf.call(l, i, o) : C.prototype.lastIndexOf.call(l, i, o) : F(l, [i], o, u, _);
      throw new TypeError("val must be string, number or Buffer");
    }
    function F(l, i, o, u, _) {
      let x = 1, k = l.length, re = i.length;
      if (u !== void 0 && (u = String(u).toLowerCase(), u === "ucs2" || u === "ucs-2" || u === "utf16le" || u === "utf-16le")) {
        if (l.length < 2 || i.length < 2)
          return -1;
        x = 2, k /= 2, re /= 2, o /= 2;
      }
      function ge(we, fe) {
        return x === 1 ? we[fe] : we.readUInt16BE(fe * x);
      }
      let pe;
      if (_) {
        let we = -1;
        for (pe = o; pe < k; pe++)
          if (ge(l, pe) === ge(i, we === -1 ? 0 : pe - we)) {
            if (we === -1 && (we = pe), pe - we + 1 === re) return we * x;
          } else
            we !== -1 && (pe -= pe - we), we = -1;
      } else
        for (o + re > k && (o = k - re), pe = o; pe >= 0; pe--) {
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
    E.prototype.includes = function(i, o, u) {
      return this.indexOf(i, o, u) !== -1;
    }, E.prototype.indexOf = function(i, o, u) {
      return b(this, i, o, u, !0);
    }, E.prototype.lastIndexOf = function(i, o, u) {
      return b(this, i, o, u, !1);
    };
    function q(l, i, o, u) {
      o = Number(o) || 0;
      const _ = l.length - o;
      u ? (u = Number(u), u > _ && (u = _)) : u = _;
      const x = i.length;
      u > x / 2 && (u = x / 2);
      let k;
      for (k = 0; k < u; ++k) {
        const re = parseInt(i.substr(k * 2, 2), 16);
        if (Er(re)) return k;
        l[o + k] = re;
      }
      return k;
    }
    function J(l, i, o, u) {
      return Ut(br(i, l.length - o), l, o, u);
    }
    function f(l, i, o, u) {
      return Ut(fs(i), l, o, u);
    }
    function h(l, i, o, u) {
      return Ut(Ln(i), l, o, u);
    }
    function H(l, i, o, u) {
      return Ut(us(i, l.length - o), l, o, u);
    }
    E.prototype.write = function(i, o, u, _) {
      if (o === void 0)
        _ = "utf8", u = this.length, o = 0;
      else if (u === void 0 && typeof o == "string")
        _ = o, u = this.length, o = 0;
      else if (isFinite(o))
        o = o >>> 0, isFinite(u) ? (u = u >>> 0, _ === void 0 && (_ = "utf8")) : (_ = u, u = void 0);
      else
        throw new Error(
          "Buffer.write(string, encoding, offset[, length]) is no longer supported"
        );
      const x = this.length - o;
      if ((u === void 0 || u > x) && (u = x), i.length > 0 && (u < 0 || o < 0) || o > this.length)
        throw new RangeError("Attempt to write outside buffer bounds");
      _ || (_ = "utf8");
      let k = !1;
      for (; ; )
        switch (_) {
          case "hex":
            return q(this, i, o, u);
          case "utf8":
          case "utf-8":
            return J(this, i, o, u);
          case "ascii":
          case "latin1":
          case "binary":
            return f(this, i, o, u);
          case "base64":
            return h(this, i, o, u);
          case "ucs2":
          case "ucs-2":
          case "utf16le":
          case "utf-16le":
            return H(this, i, o, u);
          default:
            if (k) throw new TypeError("Unknown encoding: " + _);
            _ = ("" + _).toLowerCase(), k = !0;
        }
    }, E.prototype.toJSON = function() {
      return {
        type: "Buffer",
        data: Array.prototype.slice.call(this._arr || this, 0)
      };
    };
    function z(l, i, o) {
      return i === 0 && o === l.length ? R.fromByteArray(l) : R.fromByteArray(l.slice(i, o));
    }
    function ae(l, i, o) {
      o = Math.min(l.length, o);
      const u = [];
      let _ = i;
      for (; _ < o; ) {
        const x = l[_];
        let k = null, re = x > 239 ? 4 : x > 223 ? 3 : x > 191 ? 2 : 1;
        if (_ + re <= o) {
          let ge, pe, we, fe;
          switch (re) {
            case 1:
              x < 128 && (k = x);
              break;
            case 2:
              ge = l[_ + 1], (ge & 192) === 128 && (fe = (x & 31) << 6 | ge & 63, fe > 127 && (k = fe));
              break;
            case 3:
              ge = l[_ + 1], pe = l[_ + 2], (ge & 192) === 128 && (pe & 192) === 128 && (fe = (x & 15) << 12 | (ge & 63) << 6 | pe & 63, fe > 2047 && (fe < 55296 || fe > 57343) && (k = fe));
              break;
            case 4:
              ge = l[_ + 1], pe = l[_ + 2], we = l[_ + 3], (ge & 192) === 128 && (pe & 192) === 128 && (we & 192) === 128 && (fe = (x & 15) << 18 | (ge & 63) << 12 | (pe & 63) << 6 | we & 63, fe > 65535 && fe < 1114112 && (k = fe));
          }
        }
        k === null ? (k = 65533, re = 1) : k > 65535 && (k -= 65536, u.push(k >>> 10 & 1023 | 55296), k = 56320 | k & 1023), u.push(k), _ += re;
      }
      return le(u);
    }
    const Q = 4096;
    function le(l) {
      const i = l.length;
      if (i <= Q)
        return String.fromCharCode.apply(String, l);
      let o = "", u = 0;
      for (; u < i; )
        o += String.fromCharCode.apply(
          String,
          l.slice(u, u += Q)
        );
      return o;
    }
    function Ie(l, i, o) {
      let u = "";
      o = Math.min(l.length, o);
      for (let _ = i; _ < o; ++_)
        u += String.fromCharCode(l[_] & 127);
      return u;
    }
    function N(l, i, o) {
      let u = "";
      o = Math.min(l.length, o);
      for (let _ = i; _ < o; ++_)
        u += String.fromCharCode(l[_]);
      return u;
    }
    function et(l, i, o) {
      const u = l.length;
      (!i || i < 0) && (i = 0), (!o || o < 0 || o > u) && (o = u);
      let _ = "";
      for (let x = i; x < o; ++x)
        _ += hs[l[x]];
      return _;
    }
    function Dt(l, i, o) {
      const u = l.slice(i, o);
      let _ = "";
      for (let x = 0; x < u.length - 1; x += 2)
        _ += String.fromCharCode(u[x] + u[x + 1] * 256);
      return _;
    }
    E.prototype.slice = function(i, o) {
      const u = this.length;
      i = ~~i, o = o === void 0 ? u : ~~o, i < 0 ? (i += u, i < 0 && (i = 0)) : i > u && (i = u), o < 0 ? (o += u, o < 0 && (o = 0)) : o > u && (o = u), o < i && (o = i);
      const _ = this.subarray(i, o);
      return Object.setPrototypeOf(_, E.prototype), _;
    };
    function me(l, i, o) {
      if (l % 1 !== 0 || l < 0) throw new RangeError("offset is not uint");
      if (l + i > o) throw new RangeError("Trying to access beyond buffer length");
    }
    E.prototype.readUintLE = E.prototype.readUIntLE = function(i, o, u) {
      i = i >>> 0, o = o >>> 0, u || me(i, o, this.length);
      let _ = this[i], x = 1, k = 0;
      for (; ++k < o && (x *= 256); )
        _ += this[i + k] * x;
      return _;
    }, E.prototype.readUintBE = E.prototype.readUIntBE = function(i, o, u) {
      i = i >>> 0, o = o >>> 0, u || me(i, o, this.length);
      let _ = this[i + --o], x = 1;
      for (; o > 0 && (x *= 256); )
        _ += this[i + --o] * x;
      return _;
    }, E.prototype.readUint8 = E.prototype.readUInt8 = function(i, o) {
      return i = i >>> 0, o || me(i, 1, this.length), this[i];
    }, E.prototype.readUint16LE = E.prototype.readUInt16LE = function(i, o) {
      return i = i >>> 0, o || me(i, 2, this.length), this[i] | this[i + 1] << 8;
    }, E.prototype.readUint16BE = E.prototype.readUInt16BE = function(i, o) {
      return i = i >>> 0, o || me(i, 2, this.length), this[i] << 8 | this[i + 1];
    }, E.prototype.readUint32LE = E.prototype.readUInt32LE = function(i, o) {
      return i = i >>> 0, o || me(i, 4, this.length), (this[i] | this[i + 1] << 8 | this[i + 2] << 16) + this[i + 3] * 16777216;
    }, E.prototype.readUint32BE = E.prototype.readUInt32BE = function(i, o) {
      return i = i >>> 0, o || me(i, 4, this.length), this[i] * 16777216 + (this[i + 1] << 16 | this[i + 2] << 8 | this[i + 3]);
    }, E.prototype.readBigUInt64LE = qe(function(i) {
      i = i >>> 0, it(i, "offset");
      const o = this[i], u = this[i + 7];
      (o === void 0 || u === void 0) && mt(i, this.length - 8);
      const _ = o + this[++i] * 2 ** 8 + this[++i] * 2 ** 16 + this[++i] * 2 ** 24, x = this[++i] + this[++i] * 2 ** 8 + this[++i] * 2 ** 16 + u * 2 ** 24;
      return BigInt(_) + (BigInt(x) << BigInt(32));
    }), E.prototype.readBigUInt64BE = qe(function(i) {
      i = i >>> 0, it(i, "offset");
      const o = this[i], u = this[i + 7];
      (o === void 0 || u === void 0) && mt(i, this.length - 8);
      const _ = o * 2 ** 24 + this[++i] * 2 ** 16 + this[++i] * 2 ** 8 + this[++i], x = this[++i] * 2 ** 24 + this[++i] * 2 ** 16 + this[++i] * 2 ** 8 + u;
      return (BigInt(_) << BigInt(32)) + BigInt(x);
    }), E.prototype.readIntLE = function(i, o, u) {
      i = i >>> 0, o = o >>> 0, u || me(i, o, this.length);
      let _ = this[i], x = 1, k = 0;
      for (; ++k < o && (x *= 256); )
        _ += this[i + k] * x;
      return x *= 128, _ >= x && (_ -= Math.pow(2, 8 * o)), _;
    }, E.prototype.readIntBE = function(i, o, u) {
      i = i >>> 0, o = o >>> 0, u || me(i, o, this.length);
      let _ = o, x = 1, k = this[i + --_];
      for (; _ > 0 && (x *= 256); )
        k += this[i + --_] * x;
      return x *= 128, k >= x && (k -= Math.pow(2, 8 * o)), k;
    }, E.prototype.readInt8 = function(i, o) {
      return i = i >>> 0, o || me(i, 1, this.length), this[i] & 128 ? (255 - this[i] + 1) * -1 : this[i];
    }, E.prototype.readInt16LE = function(i, o) {
      i = i >>> 0, o || me(i, 2, this.length);
      const u = this[i] | this[i + 1] << 8;
      return u & 32768 ? u | 4294901760 : u;
    }, E.prototype.readInt16BE = function(i, o) {
      i = i >>> 0, o || me(i, 2, this.length);
      const u = this[i + 1] | this[i] << 8;
      return u & 32768 ? u | 4294901760 : u;
    }, E.prototype.readInt32LE = function(i, o) {
      return i = i >>> 0, o || me(i, 4, this.length), this[i] | this[i + 1] << 8 | this[i + 2] << 16 | this[i + 3] << 24;
    }, E.prototype.readInt32BE = function(i, o) {
      return i = i >>> 0, o || me(i, 4, this.length), this[i] << 24 | this[i + 1] << 16 | this[i + 2] << 8 | this[i + 3];
    }, E.prototype.readBigInt64LE = qe(function(i) {
      i = i >>> 0, it(i, "offset");
      const o = this[i], u = this[i + 7];
      (o === void 0 || u === void 0) && mt(i, this.length - 8);
      const _ = this[i + 4] + this[i + 5] * 2 ** 8 + this[i + 6] * 2 ** 16 + (u << 24);
      return (BigInt(_) << BigInt(32)) + BigInt(o + this[++i] * 2 ** 8 + this[++i] * 2 ** 16 + this[++i] * 2 ** 24);
    }), E.prototype.readBigInt64BE = qe(function(i) {
      i = i >>> 0, it(i, "offset");
      const o = this[i], u = this[i + 7];
      (o === void 0 || u === void 0) && mt(i, this.length - 8);
      const _ = (o << 24) + // Overflow
      this[++i] * 2 ** 16 + this[++i] * 2 ** 8 + this[++i];
      return (BigInt(_) << BigInt(32)) + BigInt(this[++i] * 2 ** 24 + this[++i] * 2 ** 16 + this[++i] * 2 ** 8 + u);
    }), E.prototype.readFloatLE = function(i, o) {
      return i = i >>> 0, o || me(i, 4, this.length), I.read(this, i, !0, 23, 4);
    }, E.prototype.readFloatBE = function(i, o) {
      return i = i >>> 0, o || me(i, 4, this.length), I.read(this, i, !1, 23, 4);
    }, E.prototype.readDoubleLE = function(i, o) {
      return i = i >>> 0, o || me(i, 8, this.length), I.read(this, i, !0, 52, 8);
    }, E.prototype.readDoubleBE = function(i, o) {
      return i = i >>> 0, o || me(i, 8, this.length), I.read(this, i, !1, 52, 8);
    };
    function Ee(l, i, o, u, _, x) {
      if (!E.isBuffer(l)) throw new TypeError('"buffer" argument must be a Buffer instance');
      if (i > _ || i < x) throw new RangeError('"value" argument is out of bounds');
      if (o + u > l.length) throw new RangeError("Index out of range");
    }
    E.prototype.writeUintLE = E.prototype.writeUIntLE = function(i, o, u, _) {
      if (i = +i, o = o >>> 0, u = u >>> 0, !_) {
        const re = Math.pow(2, 8 * u) - 1;
        Ee(this, i, o, u, re, 0);
      }
      let x = 1, k = 0;
      for (this[o] = i & 255; ++k < u && (x *= 256); )
        this[o + k] = i / x & 255;
      return o + u;
    }, E.prototype.writeUintBE = E.prototype.writeUIntBE = function(i, o, u, _) {
      if (i = +i, o = o >>> 0, u = u >>> 0, !_) {
        const re = Math.pow(2, 8 * u) - 1;
        Ee(this, i, o, u, re, 0);
      }
      let x = u - 1, k = 1;
      for (this[o + x] = i & 255; --x >= 0 && (k *= 256); )
        this[o + x] = i / k & 255;
      return o + u;
    }, E.prototype.writeUint8 = E.prototype.writeUInt8 = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 1, 255, 0), this[o] = i & 255, o + 1;
    }, E.prototype.writeUint16LE = E.prototype.writeUInt16LE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 2, 65535, 0), this[o] = i & 255, this[o + 1] = i >>> 8, o + 2;
    }, E.prototype.writeUint16BE = E.prototype.writeUInt16BE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 2, 65535, 0), this[o] = i >>> 8, this[o + 1] = i & 255, o + 2;
    }, E.prototype.writeUint32LE = E.prototype.writeUInt32LE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 4, 4294967295, 0), this[o + 3] = i >>> 24, this[o + 2] = i >>> 16, this[o + 1] = i >>> 8, this[o] = i & 255, o + 4;
    }, E.prototype.writeUint32BE = E.prototype.writeUInt32BE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 4, 4294967295, 0), this[o] = i >>> 24, this[o + 1] = i >>> 16, this[o + 2] = i >>> 8, this[o + 3] = i & 255, o + 4;
    };
    function tt(l, i, o, u, _) {
      Bn(i, u, _, l, o, 7);
      let x = Number(i & BigInt(4294967295));
      l[o++] = x, x = x >> 8, l[o++] = x, x = x >> 8, l[o++] = x, x = x >> 8, l[o++] = x;
      let k = Number(i >> BigInt(32) & BigInt(4294967295));
      return l[o++] = k, k = k >> 8, l[o++] = k, k = k >> 8, l[o++] = k, k = k >> 8, l[o++] = k, o;
    }
    function rt(l, i, o, u, _) {
      Bn(i, u, _, l, o, 7);
      let x = Number(i & BigInt(4294967295));
      l[o + 7] = x, x = x >> 8, l[o + 6] = x, x = x >> 8, l[o + 5] = x, x = x >> 8, l[o + 4] = x;
      let k = Number(i >> BigInt(32) & BigInt(4294967295));
      return l[o + 3] = k, k = k >> 8, l[o + 2] = k, k = k >> 8, l[o + 1] = k, k = k >> 8, l[o] = k, o + 8;
    }
    E.prototype.writeBigUInt64LE = qe(function(i, o = 0) {
      return tt(this, i, o, BigInt(0), BigInt("0xffffffffffffffff"));
    }), E.prototype.writeBigUInt64BE = qe(function(i, o = 0) {
      return rt(this, i, o, BigInt(0), BigInt("0xffffffffffffffff"));
    }), E.prototype.writeIntLE = function(i, o, u, _) {
      if (i = +i, o = o >>> 0, !_) {
        const ge = Math.pow(2, 8 * u - 1);
        Ee(this, i, o, u, ge - 1, -ge);
      }
      let x = 0, k = 1, re = 0;
      for (this[o] = i & 255; ++x < u && (k *= 256); )
        i < 0 && re === 0 && this[o + x - 1] !== 0 && (re = 1), this[o + x] = (i / k >> 0) - re & 255;
      return o + u;
    }, E.prototype.writeIntBE = function(i, o, u, _) {
      if (i = +i, o = o >>> 0, !_) {
        const ge = Math.pow(2, 8 * u - 1);
        Ee(this, i, o, u, ge - 1, -ge);
      }
      let x = u - 1, k = 1, re = 0;
      for (this[o + x] = i & 255; --x >= 0 && (k *= 256); )
        i < 0 && re === 0 && this[o + x + 1] !== 0 && (re = 1), this[o + x] = (i / k >> 0) - re & 255;
      return o + u;
    }, E.prototype.writeInt8 = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 1, 127, -128), i < 0 && (i = 255 + i + 1), this[o] = i & 255, o + 1;
    }, E.prototype.writeInt16LE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 2, 32767, -32768), this[o] = i & 255, this[o + 1] = i >>> 8, o + 2;
    }, E.prototype.writeInt16BE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 2, 32767, -32768), this[o] = i >>> 8, this[o + 1] = i & 255, o + 2;
    }, E.prototype.writeInt32LE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 4, 2147483647, -2147483648), this[o] = i & 255, this[o + 1] = i >>> 8, this[o + 2] = i >>> 16, this[o + 3] = i >>> 24, o + 4;
    }, E.prototype.writeInt32BE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 4, 2147483647, -2147483648), i < 0 && (i = 4294967295 + i + 1), this[o] = i >>> 24, this[o + 1] = i >>> 16, this[o + 2] = i >>> 8, this[o + 3] = i & 255, o + 4;
    }, E.prototype.writeBigInt64LE = qe(function(i, o = 0) {
      return tt(this, i, o, -BigInt("0x8000000000000000"), BigInt("0x7fffffffffffffff"));
    }), E.prototype.writeBigInt64BE = qe(function(i, o = 0) {
      return rt(this, i, o, -BigInt("0x8000000000000000"), BigInt("0x7fffffffffffffff"));
    });
    function We(l, i, o, u, _, x) {
      if (o + u > l.length) throw new RangeError("Index out of range");
      if (o < 0) throw new RangeError("Index out of range");
    }
    function Le(l, i, o, u, _) {
      return i = +i, o = o >>> 0, _ || We(l, i, o, 4), I.write(l, i, o, u, 23, 4), o + 4;
    }
    E.prototype.writeFloatLE = function(i, o, u) {
      return Le(this, i, o, !0, u);
    }, E.prototype.writeFloatBE = function(i, o, u) {
      return Le(this, i, o, !1, u);
    };
    function ke(l, i, o, u, _) {
      return i = +i, o = o >>> 0, _ || We(l, i, o, 8), I.write(l, i, o, u, 52, 8), o + 8;
    }
    E.prototype.writeDoubleLE = function(i, o, u) {
      return ke(this, i, o, !0, u);
    }, E.prototype.writeDoubleBE = function(i, o, u) {
      return ke(this, i, o, !1, u);
    }, E.prototype.copy = function(i, o, u, _) {
      if (!E.isBuffer(i)) throw new TypeError("argument should be a Buffer");
      if (u || (u = 0), !_ && _ !== 0 && (_ = this.length), o >= i.length && (o = i.length), o || (o = 0), _ > 0 && _ < u && (_ = u), _ === u || i.length === 0 || this.length === 0) return 0;
      if (o < 0)
        throw new RangeError("targetStart out of bounds");
      if (u < 0 || u >= this.length) throw new RangeError("Index out of range");
      if (_ < 0) throw new RangeError("sourceEnd out of bounds");
      _ > this.length && (_ = this.length), i.length - o < _ - u && (_ = i.length - o + u);
      const x = _ - u;
      return this === i && typeof C.prototype.copyWithin == "function" ? this.copyWithin(o, u, _) : C.prototype.set.call(
        i,
        this.subarray(u, _),
        o
      ), x;
    }, E.prototype.fill = function(i, o, u, _) {
      if (typeof i == "string") {
        if (typeof o == "string" ? (_ = o, o = 0, u = this.length) : typeof u == "string" && (_ = u, u = this.length), _ !== void 0 && typeof _ != "string")
          throw new TypeError("encoding must be a string");
        if (typeof _ == "string" && !E.isEncoding(_))
          throw new TypeError("Unknown encoding: " + _);
        if (i.length === 1) {
          const k = i.charCodeAt(0);
          (_ === "utf8" && k < 128 || _ === "latin1") && (i = k);
        }
      } else typeof i == "number" ? i = i & 255 : typeof i == "boolean" && (i = Number(i));
      if (o < 0 || this.length < o || this.length < u)
        throw new RangeError("Out of range index");
      if (u <= o)
        return this;
      o = o >>> 0, u = u === void 0 ? this.length : u >>> 0, i || (i = 0);
      let x;
      if (typeof i == "number")
        for (x = o; x < u; ++x)
          this[x] = i;
      else {
        const k = E.isBuffer(i) ? i : E.from(i, _), re = k.length;
        if (re === 0)
          throw new TypeError('The value "' + i + '" is invalid for argument "value"');
        for (x = 0; x < u - o; ++x)
          this[x + o] = k[x % re];
      }
      return this;
    };
    const nt = {};
    function mr(l, i, o) {
      nt[l] = class extends o {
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
        set code(_) {
          Object.defineProperty(this, "code", {
            configurable: !0,
            enumerable: !0,
            value: _,
            writable: !0
          });
        }
        toString() {
          return `${this.name} [${l}]: ${this.message}`;
        }
      };
    }
    mr(
      "ERR_BUFFER_OUT_OF_BOUNDS",
      function(l) {
        return l ? `${l} is outside of buffer bounds` : "Attempt to access memory outside buffer bounds";
      },
      RangeError
    ), mr(
      "ERR_INVALID_ARG_TYPE",
      function(l, i) {
        return `The "${l}" argument must be of type number. Received type ${typeof i}`;
      },
      TypeError
    ), mr(
      "ERR_OUT_OF_RANGE",
      function(l, i, o) {
        let u = `The value of "${l}" is out of range.`, _ = o;
        return Number.isInteger(o) && Math.abs(o) > 2 ** 32 ? _ = Fn(String(o)) : typeof o == "bigint" && (_ = String(o), (o > BigInt(2) ** BigInt(32) || o < -(BigInt(2) ** BigInt(32))) && (_ = Fn(_)), _ += "n"), u += ` It must be ${i}. Received ${_}`, u;
      },
      RangeError
    );
    function Fn(l) {
      let i = "", o = l.length;
      const u = l[0] === "-" ? 1 : 0;
      for (; o >= u + 4; o -= 3)
        i = `_${l.slice(o - 3, o)}${i}`;
      return `${l.slice(0, o)}${i}`;
    }
    function as(l, i, o) {
      it(i, "offset"), (l[i] === void 0 || l[i + o] === void 0) && mt(i, l.length - (o + 1));
    }
    function Bn(l, i, o, u, _, x) {
      if (l > o || l < i) {
        const k = typeof i == "bigint" ? "n" : "";
        let re;
        throw i === 0 || i === BigInt(0) ? re = `>= 0${k} and < 2${k} ** ${(x + 1) * 8}${k}` : re = `>= -(2${k} ** ${(x + 1) * 8 - 1}${k}) and < 2 ** ${(x + 1) * 8 - 1}${k}`, new nt.ERR_OUT_OF_RANGE("value", re, l);
      }
      as(u, _, x);
    }
    function it(l, i) {
      if (typeof l != "number")
        throw new nt.ERR_INVALID_ARG_TYPE(i, "number", l);
    }
    function mt(l, i, o) {
      throw Math.floor(l) !== l ? (it(l, o), new nt.ERR_OUT_OF_RANGE("offset", "an integer", l)) : i < 0 ? new nt.ERR_BUFFER_OUT_OF_BOUNDS() : new nt.ERR_OUT_OF_RANGE(
        "offset",
        `>= 0 and <= ${i}`,
        l
      );
    }
    const ls = /[^+/0-9A-Za-z-_]/g;
    function cs(l) {
      if (l = l.split("=")[0], l = l.trim().replace(ls, ""), l.length < 2) return "";
      for (; l.length % 4 !== 0; )
        l = l + "=";
      return l;
    }
    function br(l, i) {
      i = i || 1 / 0;
      let o;
      const u = l.length;
      let _ = null;
      const x = [];
      for (let k = 0; k < u; ++k) {
        if (o = l.charCodeAt(k), o > 55295 && o < 57344) {
          if (!_) {
            if (o > 56319) {
              (i -= 3) > -1 && x.push(239, 191, 189);
              continue;
            } else if (k + 1 === u) {
              (i -= 3) > -1 && x.push(239, 191, 189);
              continue;
            }
            _ = o;
            continue;
          }
          if (o < 56320) {
            (i -= 3) > -1 && x.push(239, 191, 189), _ = o;
            continue;
          }
          o = (_ - 55296 << 10 | o - 56320) + 65536;
        } else _ && (i -= 3) > -1 && x.push(239, 191, 189);
        if (_ = null, o < 128) {
          if ((i -= 1) < 0) break;
          x.push(o);
        } else if (o < 2048) {
          if ((i -= 2) < 0) break;
          x.push(
            o >> 6 | 192,
            o & 63 | 128
          );
        } else if (o < 65536) {
          if ((i -= 3) < 0) break;
          x.push(
            o >> 12 | 224,
            o >> 6 & 63 | 128,
            o & 63 | 128
          );
        } else if (o < 1114112) {
          if ((i -= 4) < 0) break;
          x.push(
            o >> 18 | 240,
            o >> 12 & 63 | 128,
            o >> 6 & 63 | 128,
            o & 63 | 128
          );
        } else
          throw new Error("Invalid code point");
      }
      return x;
    }
    function fs(l) {
      const i = [];
      for (let o = 0; o < l.length; ++o)
        i.push(l.charCodeAt(o) & 255);
      return i;
    }
    function us(l, i) {
      let o, u, _;
      const x = [];
      for (let k = 0; k < l.length && !((i -= 2) < 0); ++k)
        o = l.charCodeAt(k), u = o >> 8, _ = o % 256, x.push(_), x.push(u);
      return x;
    }
    function Ln(l) {
      return R.toByteArray(cs(l));
    }
    function Ut(l, i, o, u) {
      let _;
      for (_ = 0; _ < u && !(_ + o >= i.length || _ >= l.length); ++_)
        i[_ + o] = l[_];
      return _;
    }
    function xe(l, i) {
      return l instanceof i || l != null && l.constructor != null && l.constructor.name != null && l.constructor.name === i.name;
    }
    function Er(l) {
      return l !== l;
    }
    const hs = function() {
      const l = "0123456789abcdef", i = new Array(256);
      for (let o = 0; o < 16; ++o) {
        const u = o * 16;
        for (let _ = 0; _ < 16; ++_)
          i[u + _] = l[o] + l[_];
      }
      return i;
    }();
    function qe(l) {
      return typeof BigInt > "u" ? ds : l;
    }
    function ds() {
      throw new Error("BigInt not supported");
    }
  })(e);
  const y = e.Buffer;
  r.Blob = e.Blob, r.BlobOptions = e.BlobOptions, r.Buffer = e.Buffer, r.File = e.File, r.FileOptions = e.FileOptions, r.INSPECT_MAX_BYTES = e.INSPECT_MAX_BYTES, r.SlowBuffer = e.SlowBuffer, r.TranscodeEncoding = e.TranscodeEncoding, r.atob = e.atob, r.btoa = e.btoa, r.constants = e.constants, r.default = y, r.isAscii = e.isAscii, r.isUtf8 = e.isUtf8, r.kMaxLength = e.kMaxLength, r.kStringMaxLength = e.kStringMaxLength, r.resolveObjectURL = e.resolveObjectURL, r.transcode = e.transcode;
})(Ze);
const Re = /* @__PURE__ */ io(Ze);
var tn = { exports: {} }, Rr, Vn;
function ga() {
  if (Vn) return Rr;
  Vn = 1;
  var r = 1e3, e = r * 60, t = e * 60, n = t * 24, s = n * 7, a = n * 365.25;
  Rr = function(w, S) {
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
        var O = parseFloat(S[1]), M = (S[2] || "ms").toLowerCase();
        switch (M) {
          case "years":
          case "year":
          case "yrs":
          case "yr":
          case "y":
            return O * a;
          case "weeks":
          case "week":
          case "w":
            return O * s;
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
  function g(w, S, O, M) {
    var P = S >= O * 1.5;
    return Math.round(w / O) + " " + M + (P ? "s" : "");
  }
  return Rr;
}
function wa(r) {
  t.debug = t, t.default = t, t.coerce = d, t.disable = c, t.enable = s, t.enabled = p, t.humanize = ga(), t.destroy = g, Object.keys(r).forEach((w) => {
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
    let S, O = null, M, P;
    function $(...j) {
      if (!$.enabled)
        return;
      const y = $, v = Number(/* @__PURE__ */ new Date()), R = v - (S || v);
      y.diff = R, y.prev = S, y.curr = v, S = v, j[0] = t.coerce(j[0]), typeof j[0] != "string" && j.unshift("%O");
      let I = 0;
      j[0] = j[0].replace(/%([a-zA-Z%])/g, (L, C) => {
        if (L === "%%")
          return "%";
        I++;
        const D = t.formatters[C];
        if (typeof D == "function") {
          const U = j[I];
          L = D.call(y, U), j.splice(I, 1), I--;
        }
        return L;
      }), t.formatArgs.call(y, j), (y.log || t.log).apply(y, j);
    }
    return $.namespace = w, $.useColors = t.useColors(), $.color = t.selectColor(w), $.extend = n, $.destroy = t.destroy, Object.defineProperty($, "enabled", {
      enumerable: !0,
      configurable: !1,
      get: () => O !== null ? O : (M !== t.namespaces && (M = t.namespaces, P = t.enabled(w)), P),
      set: (j) => {
        O = j;
      }
    }), typeof t.init == "function" && t.init($), $;
  }
  function n(w, S) {
    const O = t(this.namespace + (typeof S > "u" ? ":" : S) + w);
    return O.log = this.log, O;
  }
  function s(w) {
    t.save(w), t.namespaces = w, t.names = [], t.skips = [];
    const S = (typeof w == "string" ? w : "").trim().replace(/\s+/g, ",").split(",").filter(Boolean);
    for (const O of S)
      O[0] === "-" ? t.skips.push(O.slice(1)) : t.names.push(O);
  }
  function a(w, S) {
    let O = 0, M = 0, P = -1, $ = 0;
    for (; O < w.length; )
      if (M < S.length && (S[M] === w[O] || S[M] === "*"))
        S[M] === "*" ? (P = M, $ = O, M++) : (O++, M++);
      else if (P !== -1)
        M = P + 1, $++, O = $;
      else
        return !1;
    for (; M < S.length && S[M] === "*"; )
      M++;
    return M === S.length;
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
var _a = wa;
(function(r, e) {
  e.formatArgs = n, e.save = s, e.load = a, e.useColors = t, e.storage = c(), e.destroy = /* @__PURE__ */ (() => {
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
  function s(d) {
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
})(tn, tn.exports);
var cr = tn.exports, mn = { exports: {} }, ht = typeof Reflect == "object" ? Reflect : null, Yn = ht && typeof ht.apply == "function" ? ht.apply : function(e, t, n) {
  return Function.prototype.apply.call(e, t, n);
}, zt;
ht && typeof ht.ownKeys == "function" ? zt = ht.ownKeys : Object.getOwnPropertySymbols ? zt = function(e) {
  return Object.getOwnPropertyNames(e).concat(Object.getOwnPropertySymbols(e));
} : zt = function(e) {
  return Object.getOwnPropertyNames(e);
};
function ma(r) {
  console && console.warn && console.warn(r);
}
var co = Number.isNaN || function(e) {
  return e !== e;
};
function ce() {
  ce.init.call(this);
}
mn.exports = ce;
mn.exports.once = Sa;
ce.EventEmitter = ce;
ce.prototype._events = void 0;
ce.prototype._eventsCount = 0;
ce.prototype._maxListeners = void 0;
var Jn = 10;
function fr(r) {
  if (typeof r != "function")
    throw new TypeError('The "listener" argument must be of type Function. Received type ' + typeof r);
}
Object.defineProperty(ce, "defaultMaxListeners", {
  enumerable: !0,
  get: function() {
    return Jn;
  },
  set: function(r) {
    if (typeof r != "number" || r < 0 || co(r))
      throw new RangeError('The value of "defaultMaxListeners" is out of range. It must be a non-negative number. Received ' + r + ".");
    Jn = r;
  }
});
ce.init = function() {
  (this._events === void 0 || this._events === Object.getPrototypeOf(this)._events) && (this._events = /* @__PURE__ */ Object.create(null), this._eventsCount = 0), this._maxListeners = this._maxListeners || void 0;
};
ce.prototype.setMaxListeners = function(e) {
  if (typeof e != "number" || e < 0 || co(e))
    throw new RangeError('The value of "n" is out of range. It must be a non-negative number. Received ' + e + ".");
  return this._maxListeners = e, this;
};
function fo(r) {
  return r._maxListeners === void 0 ? ce.defaultMaxListeners : r._maxListeners;
}
ce.prototype.getMaxListeners = function() {
  return fo(this);
};
ce.prototype.emit = function(e) {
  for (var t = [], n = 1; n < arguments.length; n++) t.push(arguments[n]);
  var s = e === "error", a = this._events;
  if (a !== void 0)
    s = s && a.error === void 0;
  else if (!s)
    return !1;
  if (s) {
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
    Yn(d, this, t);
  else
    for (var g = d.length, w = go(d, g), n = 0; n < g; ++n)
      Yn(w[n], this, t);
  return !0;
};
function uo(r, e, t, n) {
  var s, a, c;
  if (fr(t), a = r._events, a === void 0 ? (a = r._events = /* @__PURE__ */ Object.create(null), r._eventsCount = 0) : (a.newListener !== void 0 && (r.emit(
    "newListener",
    e,
    t.listener ? t.listener : t
  ), a = r._events), c = a[e]), c === void 0)
    c = a[e] = t, ++r._eventsCount;
  else if (typeof c == "function" ? c = a[e] = n ? [t, c] : [c, t] : n ? c.unshift(t) : c.push(t), s = fo(r), s > 0 && c.length > s && !c.warned) {
    c.warned = !0;
    var p = new Error("Possible EventEmitter memory leak detected. " + c.length + " " + String(e) + " listeners added. Use emitter.setMaxListeners() to increase limit");
    p.name = "MaxListenersExceededWarning", p.emitter = r, p.type = e, p.count = c.length, ma(p);
  }
  return r;
}
ce.prototype.addListener = function(e, t) {
  return uo(this, e, t, !1);
};
ce.prototype.on = ce.prototype.addListener;
ce.prototype.prependListener = function(e, t) {
  return uo(this, e, t, !0);
};
function ba() {
  if (!this.fired)
    return this.target.removeListener(this.type, this.wrapFn), this.fired = !0, arguments.length === 0 ? this.listener.call(this.target) : this.listener.apply(this.target, arguments);
}
function ho(r, e, t) {
  var n = { fired: !1, wrapFn: void 0, target: r, type: e, listener: t }, s = ba.bind(n);
  return s.listener = t, n.wrapFn = s, s;
}
ce.prototype.once = function(e, t) {
  return fr(t), this.on(e, ho(this, e, t)), this;
};
ce.prototype.prependOnceListener = function(e, t) {
  return fr(t), this.prependListener(e, ho(this, e, t)), this;
};
ce.prototype.removeListener = function(e, t) {
  var n, s, a, c, p;
  if (fr(t), s = this._events, s === void 0)
    return this;
  if (n = s[e], n === void 0)
    return this;
  if (n === t || n.listener === t)
    --this._eventsCount === 0 ? this._events = /* @__PURE__ */ Object.create(null) : (delete s[e], s.removeListener && this.emit("removeListener", e, n.listener || t));
  else if (typeof n != "function") {
    for (a = -1, c = n.length - 1; c >= 0; c--)
      if (n[c] === t || n[c].listener === t) {
        p = n[c].listener, a = c;
        break;
      }
    if (a < 0)
      return this;
    a === 0 ? n.shift() : Ea(n, a), n.length === 1 && (s[e] = n[0]), s.removeListener !== void 0 && this.emit("removeListener", e, p || t);
  }
  return this;
};
ce.prototype.off = ce.prototype.removeListener;
ce.prototype.removeAllListeners = function(e) {
  var t, n, s;
  if (n = this._events, n === void 0)
    return this;
  if (n.removeListener === void 0)
    return arguments.length === 0 ? (this._events = /* @__PURE__ */ Object.create(null), this._eventsCount = 0) : n[e] !== void 0 && (--this._eventsCount === 0 ? this._events = /* @__PURE__ */ Object.create(null) : delete n[e]), this;
  if (arguments.length === 0) {
    var a = Object.keys(n), c;
    for (s = 0; s < a.length; ++s)
      c = a[s], c !== "removeListener" && this.removeAllListeners(c);
    return this.removeAllListeners("removeListener"), this._events = /* @__PURE__ */ Object.create(null), this._eventsCount = 0, this;
  }
  if (t = n[e], typeof t == "function")
    this.removeListener(e, t);
  else if (t !== void 0)
    for (s = t.length - 1; s >= 0; s--)
      this.removeListener(e, t[s]);
  return this;
};
function po(r, e, t) {
  var n = r._events;
  if (n === void 0)
    return [];
  var s = n[e];
  return s === void 0 ? [] : typeof s == "function" ? t ? [s.listener || s] : [s] : t ? va(s) : go(s, s.length);
}
ce.prototype.listeners = function(e) {
  return po(this, e, !0);
};
ce.prototype.rawListeners = function(e) {
  return po(this, e, !1);
};
ce.listenerCount = function(r, e) {
  return typeof r.listenerCount == "function" ? r.listenerCount(e) : yo.call(r, e);
};
ce.prototype.listenerCount = yo;
function yo(r) {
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
ce.prototype.eventNames = function() {
  return this._eventsCount > 0 ? zt(this._events) : [];
};
function go(r, e) {
  for (var t = new Array(e), n = 0; n < e; ++n)
    t[n] = r[n];
  return t;
}
function Ea(r, e) {
  for (; e + 1 < r.length; e++)
    r[e] = r[e + 1];
  r.pop();
}
function va(r) {
  for (var e = new Array(r.length), t = 0; t < e.length; ++t)
    e[t] = r[t].listener || r[t];
  return e;
}
function Sa(r, e) {
  return new Promise(function(t, n) {
    function s(c) {
      r.removeListener(e, a), n(c);
    }
    function a() {
      typeof r.removeListener == "function" && r.removeListener("error", s), t([].slice.call(arguments));
    }
    wo(r, e, a, { once: !0 }), e !== "error" && Aa(r, s, { once: !0 });
  });
}
function Aa(r, e, t) {
  typeof r.on == "function" && wo(r, "error", e, t);
}
function wo(r, e, t, n) {
  if (typeof r.on == "function")
    n.once ? r.once(e, t) : r.on(e, t);
  else if (typeof r.addEventListener == "function")
    r.addEventListener(e, function s(a) {
      n.once && r.removeEventListener(e, s), t(a);
    });
  else
    throw new TypeError('The "emitter" argument must be of type EventEmitter. Received type ' + typeof r);
}
var ur = mn.exports, bn = { exports: {} }, Ra = _o;
function _o(r, e) {
  if (r && e) return _o(r)(e);
  if (typeof r != "function")
    throw new TypeError("need wrapper function");
  return Object.keys(r).forEach(function(n) {
    t[n] = r[n];
  }), t;
  function t() {
    for (var n = new Array(arguments.length), s = 0; s < n.length; s++)
      n[s] = arguments[s];
    var a = r.apply(this, n), c = n[n.length - 1];
    return typeof a == "function" && a !== c && Object.keys(c).forEach(function(p) {
      a[p] = c[p];
    }), a;
  }
}
var mo = Ra;
bn.exports = mo(Vt);
bn.exports.strict = mo(bo);
Vt.proto = Vt(function() {
  Object.defineProperty(Function.prototype, "once", {
    value: function() {
      return Vt(this);
    },
    configurable: !0
  }), Object.defineProperty(Function.prototype, "onceStrict", {
    value: function() {
      return bo(this);
    },
    configurable: !0
  });
});
function Vt(r) {
  var e = function() {
    return e.called ? e.value : (e.called = !0, e.value = r.apply(this, arguments));
  };
  return e.called = !1, e;
}
function bo(r) {
  var e = function() {
    if (e.called)
      throw new Error(e.onceError);
    return e.called = !0, e.value = r.apply(this, arguments);
  }, t = r.name || "Function wrapped with `once`";
  return e.onceError = t + " shouldn't be called more than once", e.called = !1, e;
}
var Ta = bn.exports;
/*! queue-microtask. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
let Kn;
var hr = typeof queueMicrotask == "function" ? queueMicrotask.bind(typeof window < "u" ? window : Ce) : (r) => (Kn || (Kn = Promise.resolve())).then(r).catch((e) => setTimeout(() => {
  throw e;
}, 0));
/*! run-parallel. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
var Oa = Ia;
const Ca = hr;
function Ia(r, e) {
  let t, n, s, a = !0;
  Array.isArray(r) ? (t = [], n = r.length) : (s = Object.keys(r), t = {}, n = s.length);
  function c(d) {
    function g() {
      e && e(d, t), e = null;
    }
    a ? Ca(g) : g();
  }
  function p(d, g, w) {
    t[d] = w, (--n === 0 || g) && c(g);
  }
  n ? s ? s.forEach(function(d) {
    r[d](function(g, w) {
      p(d, g, w);
    });
  }) : r.forEach(function(d, g) {
    d(function(w, S) {
      p(g, w, S);
    });
  }) : c(null), a = !1;
}
var xa = function() {
  if (typeof globalThis > "u") return null;
  var e = {
    RTCPeerConnection: globalThis.RTCPeerConnection || globalThis.mozRTCPeerConnection || globalThis.webkitRTCPeerConnection,
    RTCSessionDescription: globalThis.RTCSessionDescription || globalThis.mozRTCSessionDescription || globalThis.webkitRTCSessionDescription,
    RTCIceCandidate: globalThis.RTCIceCandidate || globalThis.mozRTCIceCandidate || globalThis.webkitRTCIceCandidate
  };
  return e.RTCPeerConnection ? e : null;
}, rn = { exports: {} }, nn = { exports: {} };
/*! safe-buffer. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
(function(r, e) {
  var t = Ze, n = t.Buffer;
  function s(c, p) {
    for (var d in c)
      p[d] = c[d];
  }
  n.from && n.alloc && n.allocUnsafe && n.allocUnsafeSlow ? r.exports = t : (s(t, e), e.Buffer = a);
  function a(c, p, d) {
    return n(c, p, d);
  }
  a.prototype = Object.create(n.prototype), s(n, a), a.from = function(c, p, d) {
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
})(nn, nn.exports);
var Eo = nn.exports, Tr = 65536, Pa = 4294967295;
function Fa() {
  throw new Error(`Secure random number generation is not supported by this browser.
Use Chrome, Firefox or Internet Explorer 11`);
}
var Ba = Eo.Buffer, rr = Ce.crypto || Ce.msCrypto;
rr && rr.getRandomValues ? rn.exports = La : rn.exports = Fa;
function La(r, e) {
  if (r > Pa) throw new RangeError("requested too many random bytes");
  var t = Ba.allocUnsafe(r);
  if (r > 0)
    if (r > Tr)
      for (var n = 0; n < r; n += Tr)
        rr.getRandomValues(t.slice(n, n + Tr));
    else
      rr.getRandomValues(t);
  return typeof e == "function" ? ee.nextTick(function() {
    e(null, t);
  }) : t;
}
var En = rn.exports, on = { exports: {} }, vo = ur.EventEmitter, vn = {}, So = {}, Ao = function() {
  if (typeof Symbol != "function" || typeof Object.getOwnPropertySymbols != "function")
    return !1;
  if (typeof Symbol.iterator == "symbol")
    return !0;
  var e = {}, t = Symbol("test"), n = Object(t);
  if (typeof t == "string" || Object.prototype.toString.call(t) !== "[object Symbol]" || Object.prototype.toString.call(n) !== "[object Symbol]")
    return !1;
  var s = 42;
  e[t] = s;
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
    if (p.value !== s || p.enumerable !== !0)
      return !1;
  }
  return !0;
}, ka = Ao, dr = function() {
  return ka() && !!Symbol.toStringTag;
}, Ro = Object, Ma = Error, Na = EvalError, Da = RangeError, Ua = ReferenceError, To = SyntaxError, Bt = TypeError, ja = URIError, $a = Math.abs, Ha = Math.floor, Wa = Math.max, qa = Math.min, Ga = Math.pow, za = Math.round, Va = Number.isNaN || function(e) {
  return e !== e;
}, Ya = Va, Ja = function(e) {
  return Ya(e) || e === 0 ? e : e < 0 ? -1 : 1;
}, Ka = Object.getOwnPropertyDescriptor, Yt = Ka;
if (Yt)
  try {
    Yt([], "length");
  } catch {
    Yt = null;
  }
var gt = Yt, Jt = Object.defineProperty || !1;
if (Jt)
  try {
    Jt({}, "a", { value: 1 });
  } catch {
    Jt = !1;
  }
var pr = Jt, Or, Xn;
function Xa() {
  if (Xn) return Or;
  Xn = 1;
  var r = typeof Symbol < "u" && Symbol, e = Ao;
  return Or = function() {
    return typeof r != "function" || typeof Symbol != "function" || typeof r("foo") != "symbol" || typeof Symbol("bar") != "symbol" ? !1 : e();
  }, Or;
}
var Oo = typeof Reflect < "u" && Reflect.getPrototypeOf || null, Za = Ro, Co = Za.getPrototypeOf || null, Qa = "Function.prototype.bind called on incompatible ", el = Object.prototype.toString, tl = Math.max, rl = "[object Function]", Zn = function(e, t) {
  for (var n = [], s = 0; s < e.length; s += 1)
    n[s] = e[s];
  for (var a = 0; a < t.length; a += 1)
    n[a + e.length] = t[a];
  return n;
}, nl = function(e, t) {
  for (var n = [], s = t, a = 0; s < e.length; s += 1, a += 1)
    n[a] = e[s];
  return n;
}, il = function(r, e) {
  for (var t = "", n = 0; n < r.length; n += 1)
    t += r[n], n + 1 < r.length && (t += e);
  return t;
}, ol = function(e) {
  var t = this;
  if (typeof t != "function" || el.apply(t) !== rl)
    throw new TypeError(Qa + t);
  for (var n = nl(arguments, 1), s, a = function() {
    if (this instanceof s) {
      var w = t.apply(
        this,
        Zn(n, arguments)
      );
      return Object(w) === w ? w : this;
    }
    return t.apply(
      e,
      Zn(n, arguments)
    );
  }, c = tl(0, t.length - n.length), p = [], d = 0; d < c; d++)
    p[d] = "$" + d;
  if (s = Function("binder", "return function (" + il(p, ",") + "){ return binder.apply(this,arguments); }")(a), t.prototype) {
    var g = function() {
    };
    g.prototype = t.prototype, s.prototype = new g(), g.prototype = null;
  }
  return s;
}, sl = ol, Lt = Function.prototype.bind || sl, Sn = Function.prototype.call, An = Function.prototype.apply, al = typeof Reflect < "u" && Reflect && Reflect.apply, ll = Lt, cl = An, fl = Sn, ul = al, Io = ul || ll.call(fl, cl), hl = Lt, dl = Bt, pl = Sn, yl = Io, Rn = function(e) {
  if (e.length < 1 || typeof e[0] != "function")
    throw new dl("a function is required");
  return yl(hl, pl, e);
}, gl = Rn, Qn = gt, xo;
try {
  xo = /** @type {{ __proto__?: typeof Array.prototype }} */
  [].__proto__ === Array.prototype;
} catch (r) {
  if (!r || typeof r != "object" || !("code" in r) || r.code !== "ERR_PROTO_ACCESS")
    throw r;
}
var Cr = !!xo && Qn && Qn(
  Object.prototype,
  /** @type {keyof typeof Object.prototype} */
  "__proto__"
), Po = Object, ei = Po.getPrototypeOf, wl = Cr && typeof Cr.get == "function" ? gl([Cr.get]) : typeof ei == "function" ? (
  /** @type {import('./get')} */
  function(e) {
    return ei(e == null ? e : Po(e));
  }
) : !1, ti = Oo, ri = Co, ni = wl, Tn = ti ? function(e) {
  return ti(e);
} : ri ? function(e) {
  if (!e || typeof e != "object" && typeof e != "function")
    throw new TypeError("getProto: not an object");
  return ri(e);
} : ni ? function(e) {
  return ni(e);
} : null, _l = Function.prototype.call, ml = Object.prototype.hasOwnProperty, bl = Lt, Fo = bl.call(_l, ml), ne, El = Ro, vl = Ma, Sl = Na, Al = Da, Rl = Ua, pt = To, dt = Bt, Tl = ja, Ol = $a, Cl = Ha, Il = Wa, xl = qa, Pl = Ga, Fl = za, Bl = Ja, Bo = Function, Ir = function(r) {
  try {
    return Bo('"use strict"; return (' + r + ").constructor;")();
  } catch {
  }
}, Pt = gt, Ll = pr, xr = function() {
  throw new dt();
}, kl = Pt ? function() {
  try {
    return arguments.callee, xr;
  } catch {
    try {
      return Pt(arguments, "callee").get;
    } catch {
      return xr;
    }
  }
}() : xr, st = Xa()(), ve = Tn, Ml = Co, Nl = Oo, Lo = An, kt = Sn, lt = {}, Dl = typeof Uint8Array > "u" || !ve ? ne : ve(Uint8Array), Xe = {
  __proto__: null,
  "%AggregateError%": typeof AggregateError > "u" ? ne : AggregateError,
  "%Array%": Array,
  "%ArrayBuffer%": typeof ArrayBuffer > "u" ? ne : ArrayBuffer,
  "%ArrayIteratorPrototype%": st && ve ? ve([][Symbol.iterator]()) : ne,
  "%AsyncFromSyncIteratorPrototype%": ne,
  "%AsyncFunction%": lt,
  "%AsyncGenerator%": lt,
  "%AsyncGeneratorFunction%": lt,
  "%AsyncIteratorPrototype%": lt,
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
  "%Error%": vl,
  "%eval%": eval,
  // eslint-disable-line no-eval
  "%EvalError%": Sl,
  "%Float16Array%": typeof Float16Array > "u" ? ne : Float16Array,
  "%Float32Array%": typeof Float32Array > "u" ? ne : Float32Array,
  "%Float64Array%": typeof Float64Array > "u" ? ne : Float64Array,
  "%FinalizationRegistry%": typeof FinalizationRegistry > "u" ? ne : FinalizationRegistry,
  "%Function%": Bo,
  "%GeneratorFunction%": lt,
  "%Int8Array%": typeof Int8Array > "u" ? ne : Int8Array,
  "%Int16Array%": typeof Int16Array > "u" ? ne : Int16Array,
  "%Int32Array%": typeof Int32Array > "u" ? ne : Int32Array,
  "%isFinite%": isFinite,
  "%isNaN%": isNaN,
  "%IteratorPrototype%": st && ve ? ve(ve([][Symbol.iterator]())) : ne,
  "%JSON%": typeof JSON == "object" ? JSON : ne,
  "%Map%": typeof Map > "u" ? ne : Map,
  "%MapIteratorPrototype%": typeof Map > "u" || !st || !ve ? ne : ve((/* @__PURE__ */ new Map())[Symbol.iterator]()),
  "%Math%": Math,
  "%Number%": Number,
  "%Object%": El,
  "%Object.getOwnPropertyDescriptor%": Pt,
  "%parseFloat%": parseFloat,
  "%parseInt%": parseInt,
  "%Promise%": typeof Promise > "u" ? ne : Promise,
  "%Proxy%": typeof Proxy > "u" ? ne : Proxy,
  "%RangeError%": Al,
  "%ReferenceError%": Rl,
  "%Reflect%": typeof Reflect > "u" ? ne : Reflect,
  "%RegExp%": RegExp,
  "%Set%": typeof Set > "u" ? ne : Set,
  "%SetIteratorPrototype%": typeof Set > "u" || !st || !ve ? ne : ve((/* @__PURE__ */ new Set())[Symbol.iterator]()),
  "%SharedArrayBuffer%": typeof SharedArrayBuffer > "u" ? ne : SharedArrayBuffer,
  "%String%": String,
  "%StringIteratorPrototype%": st && ve ? ve(""[Symbol.iterator]()) : ne,
  "%Symbol%": st ? Symbol : ne,
  "%SyntaxError%": pt,
  "%ThrowTypeError%": kl,
  "%TypedArray%": Dl,
  "%TypeError%": dt,
  "%Uint8Array%": typeof Uint8Array > "u" ? ne : Uint8Array,
  "%Uint8ClampedArray%": typeof Uint8ClampedArray > "u" ? ne : Uint8ClampedArray,
  "%Uint16Array%": typeof Uint16Array > "u" ? ne : Uint16Array,
  "%Uint32Array%": typeof Uint32Array > "u" ? ne : Uint32Array,
  "%URIError%": Tl,
  "%WeakMap%": typeof WeakMap > "u" ? ne : WeakMap,
  "%WeakRef%": typeof WeakRef > "u" ? ne : WeakRef,
  "%WeakSet%": typeof WeakSet > "u" ? ne : WeakSet,
  "%Function.prototype.call%": kt,
  "%Function.prototype.apply%": Lo,
  "%Object.defineProperty%": Ll,
  "%Object.getPrototypeOf%": Ml,
  "%Math.abs%": Ol,
  "%Math.floor%": Cl,
  "%Math.max%": Il,
  "%Math.min%": xl,
  "%Math.pow%": Pl,
  "%Math.round%": Fl,
  "%Math.sign%": Bl,
  "%Reflect.getPrototypeOf%": Nl
};
if (ve)
  try {
    null.error;
  } catch (r) {
    var Ul = ve(ve(r));
    Xe["%Error.prototype%"] = Ul;
  }
var jl = function r(e) {
  var t;
  if (e === "%AsyncFunction%")
    t = Ir("async function () {}");
  else if (e === "%GeneratorFunction%")
    t = Ir("function* () {}");
  else if (e === "%AsyncGeneratorFunction%")
    t = Ir("async function* () {}");
  else if (e === "%AsyncGenerator%") {
    var n = r("%AsyncGeneratorFunction%");
    n && (t = n.prototype);
  } else if (e === "%AsyncIteratorPrototype%") {
    var s = r("%AsyncGenerator%");
    s && ve && (t = ve(s.prototype));
  }
  return Xe[e] = t, t;
}, ii = {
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
}, Mt = Lt, nr = Fo, $l = Mt.call(kt, Array.prototype.concat), Hl = Mt.call(Lo, Array.prototype.splice), oi = Mt.call(kt, String.prototype.replace), ir = Mt.call(kt, String.prototype.slice), Wl = Mt.call(kt, RegExp.prototype.exec), ql = /[^%.[\]]+|\[(?:(-?\d+(?:\.\d+)?)|(["'])((?:(?!\2)[^\\]|\\.)*?)\2)\]|(?=(?:\.|\[\])(?:\.|\[\]|%$))/g, Gl = /\\(\\)?/g, zl = function(e) {
  var t = ir(e, 0, 1), n = ir(e, -1);
  if (t === "%" && n !== "%")
    throw new pt("invalid intrinsic syntax, expected closing `%`");
  if (n === "%" && t !== "%")
    throw new pt("invalid intrinsic syntax, expected opening `%`");
  var s = [];
  return oi(e, ql, function(a, c, p, d) {
    s[s.length] = p ? oi(d, Gl, "$1") : c || a;
  }), s;
}, Vl = function(e, t) {
  var n = e, s;
  if (nr(ii, n) && (s = ii[n], n = "%" + s[0] + "%"), nr(Xe, n)) {
    var a = Xe[n];
    if (a === lt && (a = jl(n)), typeof a > "u" && !t)
      throw new dt("intrinsic " + e + " exists, but is not available. Please file an issue!");
    return {
      alias: s,
      name: n,
      value: a
    };
  }
  throw new pt("intrinsic " + e + " does not exist!");
}, ko = function(e, t) {
  if (typeof e != "string" || e.length === 0)
    throw new dt("intrinsic name must be a non-empty string");
  if (arguments.length > 1 && typeof t != "boolean")
    throw new dt('"allowMissing" argument must be a boolean');
  if (Wl(/^%?[^%]*%?$/, e) === null)
    throw new pt("`%` may not be present anywhere but at the beginning and end of the intrinsic name");
  var n = zl(e), s = n.length > 0 ? n[0] : "", a = Vl("%" + s + "%", t), c = a.name, p = a.value, d = !1, g = a.alias;
  g && (s = g[0], Hl(n, $l([0, 1], g)));
  for (var w = 1, S = !0; w < n.length; w += 1) {
    var O = n[w], M = ir(O, 0, 1), P = ir(O, -1);
    if ((M === '"' || M === "'" || M === "`" || P === '"' || P === "'" || P === "`") && M !== P)
      throw new pt("property names with quotes must have matching quotes");
    if ((O === "constructor" || !S) && (d = !0), s += "." + O, c = "%" + s + "%", nr(Xe, c))
      p = Xe[c];
    else if (p != null) {
      if (!(O in p)) {
        if (!t)
          throw new dt("base intrinsic for " + e + " exists, but the property is not available.");
        return;
      }
      if (Pt && w + 1 >= n.length) {
        var $ = Pt(p, O);
        S = !!$, S && "get" in $ && !("originalValue" in $.get) ? p = $.get : p = p[O];
      } else
        S = nr(p, O), p = p[O];
      S && !d && (Xe[c] = p);
    }
  }
  return p;
}, Mo = ko, No = Rn, Yl = No([Mo("%String.prototype.indexOf%")]), Nt = function(e, t) {
  var n = (
    /** @type {(this: unknown, ...args: unknown[]) => unknown} */
    Mo(e, !!t)
  );
  return typeof n == "function" && Yl(e, ".prototype.") > -1 ? No(
    /** @type {const} */
    [n]
  ) : n;
}, Jl = dr(), Kl = Nt, sn = Kl("Object.prototype.toString"), yr = function(e) {
  return Jl && e && typeof e == "object" && Symbol.toStringTag in e ? !1 : sn(e) === "[object Arguments]";
}, Do = function(e) {
  return yr(e) ? !0 : e !== null && typeof e == "object" && "length" in e && typeof e.length == "number" && e.length >= 0 && sn(e) !== "[object Array]" && "callee" in e && sn(e.callee) === "[object Function]";
}, Xl = function() {
  return yr(arguments);
}();
yr.isLegacyArguments = Do;
var Zl = Xl ? yr : Do, si = Nt, Ql = dr(), ec = Fo, tc = gt, an;
if (Ql) {
  var rc = si("RegExp.prototype.exec"), ai = {}, Pr = function() {
    throw ai;
  }, li = {
    toString: Pr,
    valueOf: Pr
  };
  typeof Symbol.toPrimitive == "symbol" && (li[Symbol.toPrimitive] = Pr), an = function(e) {
    if (!e || typeof e != "object")
      return !1;
    var t = (
      /** @type {NonNullable<typeof gOPD>} */
      tc(
        /** @type {{ lastIndex?: unknown }} */
        e,
        "lastIndex"
      )
    ), n = t && ec(t, "value");
    if (!n)
      return !1;
    try {
      rc(
        e,
        /** @type {string} */
        /** @type {unknown} */
        li
      );
    } catch (s) {
      return s === ai;
    }
  };
} else {
  var nc = si("Object.prototype.toString"), ic = "[object RegExp]";
  an = function(e) {
    return !e || typeof e != "object" && typeof e != "function" ? !1 : nc(e) === ic;
  };
}
var oc = an, sc = Nt, ac = oc, lc = sc("RegExp.prototype.exec"), cc = Bt, fc = function(e) {
  if (!ac(e))
    throw new cc("`regex` must be a RegExp");
  return function(n) {
    return lc(e, n) !== null;
  };
}, Fr, ci;
function uc() {
  if (ci) return Fr;
  ci = 1;
  const r = (
    /** @type {GeneratorFunctionConstructor} */
    (function* () {
    }).constructor
  );
  return Fr = () => r, Fr;
}
var Uo = Nt, hc = fc, dc = hc(/^\s*(?:function)?\*/), pc = dr(), fi = Tn, yc = Uo("Object.prototype.toString"), gc = Uo("Function.prototype.toString"), wc = uc(), _c = function(e) {
  if (typeof e != "function")
    return !1;
  if (dc(gc(e)))
    return !0;
  if (!pc) {
    var t = yc(e);
    return t === "[object GeneratorFunction]";
  }
  if (!fi)
    return !1;
  var n = wc();
  return n && fi(e) === n.prototype;
}, jo = Function.prototype.toString, ft = typeof Reflect == "object" && Reflect !== null && Reflect.apply, ln, Kt;
if (typeof ft == "function" && typeof Object.defineProperty == "function")
  try {
    ln = Object.defineProperty({}, "length", {
      get: function() {
        throw Kt;
      }
    }), Kt = {}, ft(function() {
      throw 42;
    }, null, ln);
  } catch (r) {
    r !== Kt && (ft = null);
  }
else
  ft = null;
var mc = /^\s*class\b/, cn = function(e) {
  try {
    var t = jo.call(e);
    return mc.test(t);
  } catch {
    return !1;
  }
}, Br = function(e) {
  try {
    return cn(e) ? !1 : (jo.call(e), !0);
  } catch {
    return !1;
  }
}, Xt = Object.prototype.toString, bc = "[object Object]", Ec = "[object Function]", vc = "[object GeneratorFunction]", Sc = "[object HTMLAllCollection]", Ac = "[object HTML document.all class]", Rc = "[object HTMLCollection]", Tc = typeof Symbol == "function" && !!Symbol.toStringTag, Oc = !(0 in [,]), fn = function() {
  return !1;
};
if (typeof document == "object") {
  var Cc = document.all;
  Xt.call(Cc) === Xt.call(document.all) && (fn = function(e) {
    if ((Oc || !e) && (typeof e > "u" || typeof e == "object"))
      try {
        var t = Xt.call(e);
        return (t === Sc || t === Ac || t === Rc || t === bc) && e("") == null;
      } catch {
      }
    return !1;
  });
}
var Ic = ft ? function(e) {
  if (fn(e))
    return !0;
  if (!e || typeof e != "function" && typeof e != "object")
    return !1;
  try {
    ft(e, null, ln);
  } catch (t) {
    if (t !== Kt)
      return !1;
  }
  return !cn(e) && Br(e);
} : function(e) {
  if (fn(e))
    return !0;
  if (!e || typeof e != "function" && typeof e != "object")
    return !1;
  if (Tc)
    return Br(e);
  if (cn(e))
    return !1;
  var t = Xt.call(e);
  return t !== Ec && t !== vc && !/^\[object HTML/.test(t) ? !1 : Br(e);
}, xc = Ic, Pc = Object.prototype.toString, $o = Object.prototype.hasOwnProperty, Fc = function(e, t, n) {
  for (var s = 0, a = e.length; s < a; s++)
    $o.call(e, s) && (n == null ? t(e[s], s, e) : t.call(n, e[s], s, e));
}, Bc = function(e, t, n) {
  for (var s = 0, a = e.length; s < a; s++)
    n == null ? t(e.charAt(s), s, e) : t.call(n, e.charAt(s), s, e);
}, Lc = function(e, t, n) {
  for (var s in e)
    $o.call(e, s) && (n == null ? t(e[s], s, e) : t.call(n, e[s], s, e));
};
function kc(r) {
  return Pc.call(r) === "[object Array]";
}
var Mc = function(e, t, n) {
  if (!xc(t))
    throw new TypeError("iterator must be a function");
  var s;
  arguments.length >= 3 && (s = n), kc(e) ? Fc(e, t, s) : typeof e == "string" ? Bc(e, t, s) : Lc(e, t, s);
}, Nc = [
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
], Lr = Nc, Dc = typeof globalThis > "u" ? Ce : globalThis, Uc = function() {
  for (var e = [], t = 0; t < Lr.length; t++)
    typeof Dc[Lr[t]] == "function" && (e[e.length] = Lr[t]);
  return e;
}, Ho = { exports: {} }, ui = pr, jc = To, at = Bt, hi = gt, $c = function(e, t, n) {
  if (!e || typeof e != "object" && typeof e != "function")
    throw new at("`obj` must be an object or a function`");
  if (typeof t != "string" && typeof t != "symbol")
    throw new at("`property` must be a string or a symbol`");
  if (arguments.length > 3 && typeof arguments[3] != "boolean" && arguments[3] !== null)
    throw new at("`nonEnumerable`, if provided, must be a boolean or null");
  if (arguments.length > 4 && typeof arguments[4] != "boolean" && arguments[4] !== null)
    throw new at("`nonWritable`, if provided, must be a boolean or null");
  if (arguments.length > 5 && typeof arguments[5] != "boolean" && arguments[5] !== null)
    throw new at("`nonConfigurable`, if provided, must be a boolean or null");
  if (arguments.length > 6 && typeof arguments[6] != "boolean")
    throw new at("`loose`, if provided, must be a boolean");
  var s = arguments.length > 3 ? arguments[3] : null, a = arguments.length > 4 ? arguments[4] : null, c = arguments.length > 5 ? arguments[5] : null, p = arguments.length > 6 ? arguments[6] : !1, d = !!hi && hi(e, t);
  if (ui)
    ui(e, t, {
      configurable: c === null && d ? d.configurable : !c,
      enumerable: s === null && d ? d.enumerable : !s,
      value: n,
      writable: a === null && d ? d.writable : !a
    });
  else if (p || !s && !a && !c)
    e[t] = n;
  else
    throw new jc("This environment does not support defining a property as non-configurable, non-writable, or non-enumerable.");
}, un = pr, Wo = function() {
  return !!un;
};
Wo.hasArrayLengthDefineBug = function() {
  if (!un)
    return null;
  try {
    return un([], "length", { value: 1 }).length !== 1;
  } catch {
    return !0;
  }
};
var Hc = Wo, Wc = ko, di = $c, qc = Hc(), pi = gt, yi = Bt, Gc = Wc("%Math.floor%"), zc = function(e, t) {
  if (typeof e != "function")
    throw new yi("`fn` is not a function");
  if (typeof t != "number" || t < 0 || t > 4294967295 || Gc(t) !== t)
    throw new yi("`length` must be a positive 32-bit integer");
  var n = arguments.length > 2 && !!arguments[2], s = !0, a = !0;
  if ("length" in e && pi) {
    var c = pi(e, "length");
    c && !c.configurable && (s = !1), c && !c.writable && (a = !1);
  }
  return (s || a || !n) && (qc ? di(
    /** @type {Parameters<define>[0]} */
    e,
    "length",
    t,
    !0,
    !0
  ) : di(
    /** @type {Parameters<define>[0]} */
    e,
    "length",
    t
  )), e;
}, Vc = Lt, Yc = An, Jc = Io, Kc = function() {
  return Jc(Vc, Yc, arguments);
};
(function(r) {
  var e = zc, t = pr, n = Rn, s = Kc;
  r.exports = function(c) {
    var p = n(arguments), d = 1 + c.length - (arguments.length - 1);
    return e(
      p,
      d > 0 ? d : 0,
      !0
    );
  }, t ? t(r.exports, "apply", { value: s }) : r.exports.apply = s;
})(Ho);
var Xc = Ho.exports, or = Mc, Zc = Uc, gi = Xc, On = Nt, Zt = gt, Ht = Tn, Qc = On("Object.prototype.toString"), qo = dr(), wi = typeof globalThis > "u" ? Ce : globalThis, hn = Zc(), Cn = On("String.prototype.slice"), ef = On("Array.prototype.indexOf", !0) || function(e, t) {
  for (var n = 0; n < e.length; n += 1)
    if (e[n] === t)
      return n;
  return -1;
}, sr = { __proto__: null };
qo && Zt && Ht ? or(hn, function(r) {
  var e = new wi[r]();
  if (Symbol.toStringTag in e && Ht) {
    var t = Ht(e), n = Zt(t, Symbol.toStringTag);
    if (!n && t) {
      var s = Ht(t);
      n = Zt(s, Symbol.toStringTag);
    }
    if (n && n.get) {
      var a = gi(n.get);
      sr[
        /** @type {`$${TypedArrayName}`} */
        "$" + r
      ] = a;
    }
  }
}) : or(hn, function(r) {
  var e = new wi[r](), t = e.slice || e.set;
  if (t) {
    var n = (
      /** @type {typeof BoundSlice | typeof BoundSet} */
      // @ts-expect-error TODO FIXME
      gi(t)
    );
    sr[
      /** @type {`$${TypedArrayName}`} */
      "$" + r
    ] = n;
  }
});
function tf(r) {
  var e = !1;
  return or(
    /** @type {Record<`$${TypedArrayName}`, Getter>} */
    sr,
    /** @param {Getter} getter @param {`$${TypedArrayName}`} typedArray */
    function(t, n) {
      if (!e)
        try {
          "$" + t(r) === n && (e = /** @type {TypedArrayName} */
          Cn(n, 1));
        } catch {
        }
    }
  ), e;
}
function rf(r) {
  var e = !1;
  return or(
    /** @type {Record<`$${TypedArrayName}`, Getter>} */
    sr,
    /** @param {Getter} getter @param {`$${TypedArrayName}`} name */
    function(t, n) {
      if (!e)
        try {
          t(r), e = /** @type {TypedArrayName} */
          Cn(n, 1);
        } catch {
        }
    }
  ), e;
}
function nf(r) {
  return ef(hn, r) > -1;
}
function of(r) {
  if (!r || typeof r != "object")
    return !1;
  if (!qo) {
    var e = Cn(Qc(r), 8, -1);
    return nf(e) ? e : e !== "Object" ? !1 : rf(r);
  }
  return Zt ? tf(r) : null;
}
var Go = of, sf = Go, af = function(e) {
  return !!sf(e);
};
(function(r) {
  var e = Zl, t = _c, n = Go, s = af;
  function a(N) {
    return N.call.bind(N);
  }
  var c = typeof BigInt < "u", p = typeof Symbol < "u", d = a(Object.prototype.toString), g = a(Number.prototype.valueOf), w = a(String.prototype.valueOf), S = a(Boolean.prototype.valueOf);
  if (c)
    var O = a(BigInt.prototype.valueOf);
  if (p)
    var M = a(Symbol.prototype.valueOf);
  function P(N, et) {
    if (typeof N != "object")
      return !1;
    try {
      return et(N), !0;
    } catch {
      return !1;
    }
  }
  r.isArgumentsObject = e, r.isGeneratorFunction = t, r.isTypedArray = s;
  function $(N) {
    return typeof Promise < "u" && N instanceof Promise || N !== null && typeof N == "object" && typeof N.then == "function" && typeof N.catch == "function";
  }
  r.isPromise = $;
  function j(N) {
    return typeof ArrayBuffer < "u" && ArrayBuffer.isView ? ArrayBuffer.isView(N) : s(N) || B(N);
  }
  r.isArrayBufferView = j;
  function y(N) {
    return n(N) === "Uint8Array";
  }
  r.isUint8Array = y;
  function v(N) {
    return n(N) === "Uint8ClampedArray";
  }
  r.isUint8ClampedArray = v;
  function R(N) {
    return n(N) === "Uint16Array";
  }
  r.isUint16Array = R;
  function I(N) {
    return n(N) === "Uint32Array";
  }
  r.isUint32Array = I;
  function A(N) {
    return n(N) === "Int8Array";
  }
  r.isInt8Array = A;
  function L(N) {
    return n(N) === "Int16Array";
  }
  r.isInt16Array = L;
  function C(N) {
    return n(N) === "Int32Array";
  }
  r.isInt32Array = C;
  function D(N) {
    return n(N) === "Float32Array";
  }
  r.isFloat32Array = D;
  function U(N) {
    return n(N) === "Float64Array";
  }
  r.isFloat64Array = U;
  function V(N) {
    return n(N) === "BigInt64Array";
  }
  r.isBigInt64Array = V;
  function X(N) {
    return n(N) === "BigUint64Array";
  }
  r.isBigUint64Array = X;
  function E(N) {
    return d(N) === "[object Map]";
  }
  E.working = typeof Map < "u" && E(/* @__PURE__ */ new Map());
  function Z(N) {
    return typeof Map > "u" ? !1 : E.working ? E(N) : N instanceof Map;
  }
  r.isMap = Z;
  function te(N) {
    return d(N) === "[object Set]";
  }
  te.working = typeof Set < "u" && te(/* @__PURE__ */ new Set());
  function oe(N) {
    return typeof Set > "u" ? !1 : te.working ? te(N) : N instanceof Set;
  }
  r.isSet = oe;
  function de(N) {
    return d(N) === "[object WeakMap]";
  }
  de.working = typeof WeakMap < "u" && de(/* @__PURE__ */ new WeakMap());
  function ye(N) {
    return typeof WeakMap > "u" ? !1 : de.working ? de(N) : N instanceof WeakMap;
  }
  r.isWeakMap = ye;
  function ue(N) {
    return d(N) === "[object WeakSet]";
  }
  ue.working = typeof WeakSet < "u" && ue(/* @__PURE__ */ new WeakSet());
  function he(N) {
    return ue(N);
  }
  r.isWeakSet = he;
  function _e(N) {
    return d(N) === "[object ArrayBuffer]";
  }
  _e.working = typeof ArrayBuffer < "u" && _e(new ArrayBuffer());
  function Se(N) {
    return typeof ArrayBuffer > "u" ? !1 : _e.working ? _e(N) : N instanceof ArrayBuffer;
  }
  r.isArrayBuffer = Se;
  function T(N) {
    return d(N) === "[object DataView]";
  }
  T.working = typeof ArrayBuffer < "u" && typeof DataView < "u" && T(new DataView(new ArrayBuffer(1), 0, 1));
  function B(N) {
    return typeof DataView > "u" ? !1 : T.working ? T(N) : N instanceof DataView;
  }
  r.isDataView = B;
  var W = typeof SharedArrayBuffer < "u" ? SharedArrayBuffer : void 0;
  function K(N) {
    return d(N) === "[object SharedArrayBuffer]";
  }
  function m(N) {
    return typeof W > "u" ? !1 : (typeof K.working > "u" && (K.working = K(new W())), K.working ? K(N) : N instanceof W);
  }
  r.isSharedArrayBuffer = m;
  function b(N) {
    return d(N) === "[object AsyncFunction]";
  }
  r.isAsyncFunction = b;
  function F(N) {
    return d(N) === "[object Map Iterator]";
  }
  r.isMapIterator = F;
  function q(N) {
    return d(N) === "[object Set Iterator]";
  }
  r.isSetIterator = q;
  function J(N) {
    return d(N) === "[object Generator]";
  }
  r.isGeneratorObject = J;
  function f(N) {
    return d(N) === "[object WebAssembly.Module]";
  }
  r.isWebAssemblyCompiledModule = f;
  function h(N) {
    return P(N, g);
  }
  r.isNumberObject = h;
  function H(N) {
    return P(N, w);
  }
  r.isStringObject = H;
  function z(N) {
    return P(N, S);
  }
  r.isBooleanObject = z;
  function ae(N) {
    return c && P(N, O);
  }
  r.isBigIntObject = ae;
  function Q(N) {
    return p && P(N, M);
  }
  r.isSymbolObject = Q;
  function le(N) {
    return h(N) || H(N) || z(N) || ae(N) || Q(N);
  }
  r.isBoxedPrimitive = le;
  function Ie(N) {
    return typeof Uint8Array < "u" && (Se(N) || m(N));
  }
  r.isAnyArrayBuffer = Ie, ["isProxy", "isExternal", "isModuleNamespaceObject"].forEach(function(N) {
    Object.defineProperty(r, N, {
      enumerable: !1,
      value: function() {
        throw new Error(N + " is not supported in userland");
      }
    });
  });
})(So);
var lf = function(e) {
  return e && typeof e == "object" && typeof e.copy == "function" && typeof e.fill == "function" && typeof e.readUInt8 == "function";
}, dn = { exports: {} };
typeof Object.create == "function" ? dn.exports = function(e, t) {
  t && (e.super_ = t, e.prototype = Object.create(t.prototype, {
    constructor: {
      value: e,
      enumerable: !1,
      writable: !0,
      configurable: !0
    }
  }));
} : dn.exports = function(e, t) {
  if (t) {
    e.super_ = t;
    var n = function() {
    };
    n.prototype = t.prototype, e.prototype = new n(), e.prototype.constructor = e;
  }
};
var wt = dn.exports;
(function(r) {
  var e = Object.getOwnPropertyDescriptors || function(B) {
    for (var W = Object.keys(B), K = {}, m = 0; m < W.length; m++)
      K[W[m]] = Object.getOwnPropertyDescriptor(B, W[m]);
    return K;
  }, t = /%[sdj%]/g;
  r.format = function(T) {
    if (!A(T)) {
      for (var B = [], W = 0; W < arguments.length; W++)
        B.push(c(arguments[W]));
      return B.join(" ");
    }
    for (var W = 1, K = arguments, m = K.length, b = String(T).replace(t, function(q) {
      if (q === "%%") return "%";
      if (W >= m) return q;
      switch (q) {
        case "%s":
          return String(K[W++]);
        case "%d":
          return Number(K[W++]);
        case "%j":
          try {
            return JSON.stringify(K[W++]);
          } catch {
            return "[Circular]";
          }
        default:
          return q;
      }
    }), F = K[W]; W < m; F = K[++W])
      v(F) || !U(F) ? b += " " + F : b += " " + c(F);
    return b;
  }, r.deprecate = function(T, B) {
    if (typeof ee < "u" && ee.noDeprecation === !0)
      return T;
    if (typeof ee > "u")
      return function() {
        return r.deprecate(T, B).apply(this, arguments);
      };
    var W = !1;
    function K() {
      if (!W) {
        if (ee.throwDeprecation)
          throw new Error(B);
        ee.traceDeprecation ? console.trace(B) : console.error(B), W = !0;
      }
      return T.apply(this, arguments);
    }
    return K;
  };
  var n = {}, s = /^$/;
  if (ee.env.NODE_DEBUG) {
    var a = ee.env.NODE_DEBUG;
    a = a.replace(/[|\\{}()[\]^$+?.]/g, "\\$&").replace(/\*/g, ".*").replace(/,/g, "$|^").toUpperCase(), s = new RegExp("^" + a + "$", "i");
  }
  r.debuglog = function(T) {
    if (T = T.toUpperCase(), !n[T])
      if (s.test(T)) {
        var B = ee.pid;
        n[T] = function() {
          var W = r.format.apply(r, arguments);
          console.error("%s %d: %s", T, B, W);
        };
      } else
        n[T] = function() {
        };
    return n[T];
  };
  function c(T, B) {
    var W = {
      seen: [],
      stylize: d
    };
    return arguments.length >= 3 && (W.depth = arguments[2]), arguments.length >= 4 && (W.colors = arguments[3]), y(B) ? W.showHidden = B : B && r._extend(W, B), C(W.showHidden) && (W.showHidden = !1), C(W.depth) && (W.depth = 2), C(W.colors) && (W.colors = !1), C(W.customInspect) && (W.customInspect = !0), W.colors && (W.stylize = p), w(W, T, W.depth);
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
  function p(T, B) {
    var W = c.styles[B];
    return W ? "\x1B[" + c.colors[W][0] + "m" + T + "\x1B[" + c.colors[W][1] + "m" : T;
  }
  function d(T, B) {
    return T;
  }
  function g(T) {
    var B = {};
    return T.forEach(function(W, K) {
      B[W] = !0;
    }), B;
  }
  function w(T, B, W) {
    if (T.customInspect && B && E(B.inspect) && // Filter out the util module, it's inspect function is special
    B.inspect !== r.inspect && // Also filter out any prototype objects using the circular check.
    !(B.constructor && B.constructor.prototype === B)) {
      var K = B.inspect(W, T);
      return A(K) || (K = w(T, K, W)), K;
    }
    var m = S(T, B);
    if (m)
      return m;
    var b = Object.keys(B), F = g(b);
    if (T.showHidden && (b = Object.getOwnPropertyNames(B)), X(B) && (b.indexOf("message") >= 0 || b.indexOf("description") >= 0))
      return O(B);
    if (b.length === 0) {
      if (E(B)) {
        var q = B.name ? ": " + B.name : "";
        return T.stylize("[Function" + q + "]", "special");
      }
      if (D(B))
        return T.stylize(RegExp.prototype.toString.call(B), "regexp");
      if (V(B))
        return T.stylize(Date.prototype.toString.call(B), "date");
      if (X(B))
        return O(B);
    }
    var J = "", f = !1, h = ["{", "}"];
    if (j(B) && (f = !0, h = ["[", "]"]), E(B)) {
      var H = B.name ? ": " + B.name : "";
      J = " [Function" + H + "]";
    }
    if (D(B) && (J = " " + RegExp.prototype.toString.call(B)), V(B) && (J = " " + Date.prototype.toUTCString.call(B)), X(B) && (J = " " + O(B)), b.length === 0 && (!f || B.length == 0))
      return h[0] + J + h[1];
    if (W < 0)
      return D(B) ? T.stylize(RegExp.prototype.toString.call(B), "regexp") : T.stylize("[Object]", "special");
    T.seen.push(B);
    var z;
    return f ? z = M(T, B, W, F, b) : z = b.map(function(ae) {
      return P(T, B, W, F, ae, f);
    }), T.seen.pop(), $(z, J, h);
  }
  function S(T, B) {
    if (C(B))
      return T.stylize("undefined", "undefined");
    if (A(B)) {
      var W = "'" + JSON.stringify(B).replace(/^"|"$/g, "").replace(/'/g, "\\'").replace(/\\"/g, '"') + "'";
      return T.stylize(W, "string");
    }
    if (I(B))
      return T.stylize("" + B, "number");
    if (y(B))
      return T.stylize("" + B, "boolean");
    if (v(B))
      return T.stylize("null", "null");
  }
  function O(T) {
    return "[" + Error.prototype.toString.call(T) + "]";
  }
  function M(T, B, W, K, m) {
    for (var b = [], F = 0, q = B.length; F < q; ++F)
      ue(B, String(F)) ? b.push(P(
        T,
        B,
        W,
        K,
        String(F),
        !0
      )) : b.push("");
    return m.forEach(function(J) {
      J.match(/^\d+$/) || b.push(P(
        T,
        B,
        W,
        K,
        J,
        !0
      ));
    }), b;
  }
  function P(T, B, W, K, m, b) {
    var F, q, J;
    if (J = Object.getOwnPropertyDescriptor(B, m) || { value: B[m] }, J.get ? J.set ? q = T.stylize("[Getter/Setter]", "special") : q = T.stylize("[Getter]", "special") : J.set && (q = T.stylize("[Setter]", "special")), ue(K, m) || (F = "[" + m + "]"), q || (T.seen.indexOf(J.value) < 0 ? (v(W) ? q = w(T, J.value, null) : q = w(T, J.value, W - 1), q.indexOf(`
`) > -1 && (b ? q = q.split(`
`).map(function(f) {
      return "  " + f;
    }).join(`
`).slice(2) : q = `
` + q.split(`
`).map(function(f) {
      return "   " + f;
    }).join(`
`))) : q = T.stylize("[Circular]", "special")), C(F)) {
      if (b && m.match(/^\d+$/))
        return q;
      F = JSON.stringify("" + m), F.match(/^"([a-zA-Z_][a-zA-Z_0-9]*)"$/) ? (F = F.slice(1, -1), F = T.stylize(F, "name")) : (F = F.replace(/'/g, "\\'").replace(/\\"/g, '"').replace(/(^"|"$)/g, "'"), F = T.stylize(F, "string"));
    }
    return F + ": " + q;
  }
  function $(T, B, W) {
    var K = T.reduce(function(m, b) {
      return b.indexOf(`
`) >= 0, m + b.replace(/\u001b\[\d\d?m/g, "").length + 1;
    }, 0);
    return K > 60 ? W[0] + (B === "" ? "" : B + `
 `) + " " + T.join(`,
  `) + " " + W[1] : W[0] + B + " " + T.join(", ") + " " + W[1];
  }
  r.types = So;
  function j(T) {
    return Array.isArray(T);
  }
  r.isArray = j;
  function y(T) {
    return typeof T == "boolean";
  }
  r.isBoolean = y;
  function v(T) {
    return T === null;
  }
  r.isNull = v;
  function R(T) {
    return T == null;
  }
  r.isNullOrUndefined = R;
  function I(T) {
    return typeof T == "number";
  }
  r.isNumber = I;
  function A(T) {
    return typeof T == "string";
  }
  r.isString = A;
  function L(T) {
    return typeof T == "symbol";
  }
  r.isSymbol = L;
  function C(T) {
    return T === void 0;
  }
  r.isUndefined = C;
  function D(T) {
    return U(T) && te(T) === "[object RegExp]";
  }
  r.isRegExp = D, r.types.isRegExp = D;
  function U(T) {
    return typeof T == "object" && T !== null;
  }
  r.isObject = U;
  function V(T) {
    return U(T) && te(T) === "[object Date]";
  }
  r.isDate = V, r.types.isDate = V;
  function X(T) {
    return U(T) && (te(T) === "[object Error]" || T instanceof Error);
  }
  r.isError = X, r.types.isNativeError = X;
  function E(T) {
    return typeof T == "function";
  }
  r.isFunction = E;
  function Z(T) {
    return T === null || typeof T == "boolean" || typeof T == "number" || typeof T == "string" || typeof T == "symbol" || // ES6 symbol
    typeof T > "u";
  }
  r.isPrimitive = Z, r.isBuffer = lf;
  function te(T) {
    return Object.prototype.toString.call(T);
  }
  function oe(T) {
    return T < 10 ? "0" + T.toString(10) : T.toString(10);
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
    var T = /* @__PURE__ */ new Date(), B = [
      oe(T.getHours()),
      oe(T.getMinutes()),
      oe(T.getSeconds())
    ].join(":");
    return [T.getDate(), de[T.getMonth()], B].join(" ");
  }
  r.log = function() {
    console.log("%s - %s", ye(), r.format.apply(r, arguments));
  }, r.inherits = wt, r._extend = function(T, B) {
    if (!B || !U(B)) return T;
    for (var W = Object.keys(B), K = W.length; K--; )
      T[W[K]] = B[W[K]];
    return T;
  };
  function ue(T, B) {
    return Object.prototype.hasOwnProperty.call(T, B);
  }
  var he = typeof Symbol < "u" ? Symbol("util.promisify.custom") : void 0;
  r.promisify = function(B) {
    if (typeof B != "function")
      throw new TypeError('The "original" argument must be of type Function');
    if (he && B[he]) {
      var W = B[he];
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
      for (var K, m, b = new Promise(function(J, f) {
        K = J, m = f;
      }), F = [], q = 0; q < arguments.length; q++)
        F.push(arguments[q]);
      F.push(function(J, f) {
        J ? m(J) : K(f);
      });
      try {
        B.apply(this, F);
      } catch (J) {
        m(J);
      }
      return b;
    }
    return Object.setPrototypeOf(W, Object.getPrototypeOf(B)), he && Object.defineProperty(W, he, {
      value: W,
      enumerable: !1,
      writable: !1,
      configurable: !0
    }), Object.defineProperties(
      W,
      e(B)
    );
  }, r.promisify.custom = he;
  function _e(T, B) {
    if (!T) {
      var W = new Error("Promise was rejected with a falsy value");
      W.reason = T, T = W;
    }
    return B(T);
  }
  function Se(T) {
    if (typeof T != "function")
      throw new TypeError('The "original" argument must be of type Function');
    function B() {
      for (var W = [], K = 0; K < arguments.length; K++)
        W.push(arguments[K]);
      var m = W.pop();
      if (typeof m != "function")
        throw new TypeError("The last argument must be of type Function");
      var b = this, F = function() {
        return m.apply(b, arguments);
      };
      T.apply(this, W).then(
        function(q) {
          ee.nextTick(F.bind(null, null, q));
        },
        function(q) {
          ee.nextTick(_e.bind(null, q, F));
        }
      );
    }
    return Object.setPrototypeOf(B, Object.getPrototypeOf(T)), Object.defineProperties(
      B,
      e(T)
    ), B;
  }
  r.callbackify = Se;
})(vn);
var kr, _i;
function cf() {
  if (_i) return kr;
  _i = 1;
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
  function s(P, $) {
    for (var j = 0; j < $.length; j++) {
      var y = $[j];
      y.enumerable = y.enumerable || !1, y.configurable = !0, "value" in y && (y.writable = !0), Object.defineProperty(P, c(y.key), y);
    }
  }
  function a(P, $, j) {
    return $ && s(P.prototype, $), Object.defineProperty(P, "prototype", { writable: !1 }), P;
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
  var d = Ze, g = d.Buffer, w = vn, S = w.inspect, O = S && S.custom || "inspect";
  function M(P, $, j) {
    g.prototype.copy.call(P, $, j);
  }
  return kr = /* @__PURE__ */ function() {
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
        for (var y = g.allocUnsafe(j >>> 0), v = this.head, R = 0; v; )
          M(v.data, y, R), R += v.data.length, v = v.next;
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
        var y = this.head, v = 1, R = y.data;
        for (j -= R.length; y = y.next; ) {
          var I = y.data, A = j > I.length ? I.length : j;
          if (A === I.length ? R += I : R += I.slice(0, j), j -= A, j === 0) {
            A === I.length ? (++v, y.next ? this.head = y.next : this.head = this.tail = null) : (this.head = y, y.data = I.slice(A));
            break;
          }
          ++v;
        }
        return this.length -= v, R;
      }
      // Consumes a specified amount of bytes from the buffered data.
    }, {
      key: "_getBuffer",
      value: function(j) {
        var y = g.allocUnsafe(j), v = this.head, R = 1;
        for (v.data.copy(y), j -= v.data.length; v = v.next; ) {
          var I = v.data, A = j > I.length ? I.length : j;
          if (I.copy(y, y.length - j, 0, A), j -= A, j === 0) {
            A === I.length ? (++R, v.next ? this.head = v.next : this.head = this.tail = null) : (this.head = v, v.data = I.slice(A));
            break;
          }
          ++R;
        }
        return this.length -= R, y;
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
  }(), kr;
}
function ff(r, e) {
  var t = this, n = this._readableState && this._readableState.destroyed, s = this._writableState && this._writableState.destroyed;
  return n || s ? (e ? e(r) : r && (this._writableState ? this._writableState.errorEmitted || (this._writableState.errorEmitted = !0, ee.nextTick(pn, this, r)) : ee.nextTick(pn, this, r)), this) : (this._readableState && (this._readableState.destroyed = !0), this._writableState && (this._writableState.destroyed = !0), this._destroy(r || null, function(a) {
    !e && a ? t._writableState ? t._writableState.errorEmitted ? ee.nextTick(Qt, t) : (t._writableState.errorEmitted = !0, ee.nextTick(mi, t, a)) : ee.nextTick(mi, t, a) : e ? (ee.nextTick(Qt, t), e(a)) : ee.nextTick(Qt, t);
  }), this);
}
function mi(r, e) {
  pn(r, e), Qt(r);
}
function Qt(r) {
  r._writableState && !r._writableState.emitClose || r._readableState && !r._readableState.emitClose || r.emit("close");
}
function uf() {
  this._readableState && (this._readableState.destroyed = !1, this._readableState.reading = !1, this._readableState.ended = !1, this._readableState.endEmitted = !1), this._writableState && (this._writableState.destroyed = !1, this._writableState.ended = !1, this._writableState.ending = !1, this._writableState.finalCalled = !1, this._writableState.prefinished = !1, this._writableState.finished = !1, this._writableState.errorEmitted = !1);
}
function pn(r, e) {
  r.emit("error", e);
}
function hf(r, e) {
  var t = r._readableState, n = r._writableState;
  t && t.autoDestroy || n && n.autoDestroy ? r.destroy(e) : r.emit("error", e);
}
var zo = {
  destroy: ff,
  undestroy: uf,
  errorOrDestroy: hf
}, Qe = {};
function df(r, e) {
  r.prototype = Object.create(e.prototype), r.prototype.constructor = r, r.__proto__ = e;
}
var Vo = {};
function Te(r, e, t) {
  t || (t = Error);
  function n(a, c, p) {
    return typeof e == "string" ? e : e(a, c, p);
  }
  var s = /* @__PURE__ */ function(a) {
    df(c, a);
    function c(p, d, g) {
      return a.call(this, n(p, d, g)) || this;
    }
    return c;
  }(t);
  s.prototype.name = t.name, s.prototype.code = r, Vo[r] = s;
}
function bi(r, e) {
  if (Array.isArray(r)) {
    var t = r.length;
    return r = r.map(function(n) {
      return String(n);
    }), t > 2 ? "one of ".concat(e, " ").concat(r.slice(0, t - 1).join(", "), ", or ") + r[t - 1] : t === 2 ? "one of ".concat(e, " ").concat(r[0], " or ").concat(r[1]) : "of ".concat(e, " ").concat(r[0]);
  } else
    return "of ".concat(e, " ").concat(String(r));
}
function pf(r, e, t) {
  return r.substr(0, e.length) === e;
}
function yf(r, e, t) {
  return (t === void 0 || t > r.length) && (t = r.length), r.substring(t - e.length, t) === e;
}
function gf(r, e, t) {
  return typeof t != "number" && (t = 0), t + e.length > r.length ? !1 : r.indexOf(e, t) !== -1;
}
Te("ERR_INVALID_OPT_VALUE", function(r, e) {
  return 'The value "' + e + '" is invalid for option "' + r + '"';
}, TypeError);
Te("ERR_INVALID_ARG_TYPE", function(r, e, t) {
  var n;
  typeof e == "string" && pf(e, "not ") ? (n = "must not be", e = e.replace(/^not /, "")) : n = "must be";
  var s;
  if (yf(r, " argument"))
    s = "The ".concat(r, " ").concat(n, " ").concat(bi(e, "type"));
  else {
    var a = gf(r, ".") ? "property" : "argument";
    s = 'The "'.concat(r, '" ').concat(a, " ").concat(n, " ").concat(bi(e, "type"));
  }
  return s += ". Received type ".concat(typeof t), s;
}, TypeError);
Te("ERR_STREAM_PUSH_AFTER_EOF", "stream.push() after EOF");
Te("ERR_METHOD_NOT_IMPLEMENTED", function(r) {
  return "The " + r + " method is not implemented";
});
Te("ERR_STREAM_PREMATURE_CLOSE", "Premature close");
Te("ERR_STREAM_DESTROYED", function(r) {
  return "Cannot call " + r + " after a stream was destroyed";
});
Te("ERR_MULTIPLE_CALLBACK", "Callback called multiple times");
Te("ERR_STREAM_CANNOT_PIPE", "Cannot pipe, not readable");
Te("ERR_STREAM_WRITE_AFTER_END", "write after end");
Te("ERR_STREAM_NULL_VALUES", "May not write null values to stream", TypeError);
Te("ERR_UNKNOWN_ENCODING", function(r) {
  return "Unknown encoding: " + r;
}, TypeError);
Te("ERR_STREAM_UNSHIFT_AFTER_END_EVENT", "stream.unshift() after end event");
Qe.codes = Vo;
var wf = Qe.codes.ERR_INVALID_OPT_VALUE;
function _f(r, e, t) {
  return r.highWaterMark != null ? r.highWaterMark : e ? r[t] : null;
}
function mf(r, e, t, n) {
  var s = _f(e, n, t);
  if (s != null) {
    if (!(isFinite(s) && Math.floor(s) === s) || s < 0) {
      var a = n ? t : "highWaterMark";
      throw new wf(a, s);
    }
    return Math.floor(s);
  }
  return r.objectMode ? 16 : 16 * 1024;
}
var Yo = {
  getHighWaterMark: mf
}, bf = Ef;
function Ef(r, e) {
  if (Mr("noDeprecation"))
    return r;
  var t = !1;
  function n() {
    if (!t) {
      if (Mr("throwDeprecation"))
        throw new Error(e);
      Mr("traceDeprecation") ? console.trace(e) : console.warn(e), t = !0;
    }
    return r.apply(this, arguments);
  }
  return n;
}
function Mr(r) {
  try {
    if (!Ce.localStorage) return !1;
  } catch {
    return !1;
  }
  var e = Ce.localStorage[r];
  return e == null ? !1 : String(e).toLowerCase() === "true";
}
var Nr, Ei;
function Jo() {
  if (Ei) return Nr;
  Ei = 1, Nr = D;
  function r(m) {
    var b = this;
    this.next = null, this.entry = null, this.finish = function() {
      K(b, m);
    };
  }
  var e;
  D.WritableState = L;
  var t = {
    deprecate: bf
  }, n = vo, s = Ze.Buffer, a = (typeof Ce < "u" ? Ce : typeof window < "u" ? window : typeof self < "u" ? self : {}).Uint8Array || function() {
  };
  function c(m) {
    return s.from(m);
  }
  function p(m) {
    return s.isBuffer(m) || m instanceof a;
  }
  var d = zo, g = Yo, w = g.getHighWaterMark, S = Qe.codes, O = S.ERR_INVALID_ARG_TYPE, M = S.ERR_METHOD_NOT_IMPLEMENTED, P = S.ERR_MULTIPLE_CALLBACK, $ = S.ERR_STREAM_CANNOT_PIPE, j = S.ERR_STREAM_DESTROYED, y = S.ERR_STREAM_NULL_VALUES, v = S.ERR_STREAM_WRITE_AFTER_END, R = S.ERR_UNKNOWN_ENCODING, I = d.errorOrDestroy;
  wt(D, n);
  function A() {
  }
  function L(m, b, F) {
    e = e || yt(), m = m || {}, typeof F != "boolean" && (F = b instanceof e), this.objectMode = !!m.objectMode, F && (this.objectMode = this.objectMode || !!m.writableObjectMode), this.highWaterMark = w(this, m, "writableHighWaterMark", F), this.finalCalled = !1, this.needDrain = !1, this.ending = !1, this.ended = !1, this.finished = !1, this.destroyed = !1;
    var q = m.decodeStrings === !1;
    this.decodeStrings = !q, this.defaultEncoding = m.defaultEncoding || "utf8", this.length = 0, this.writing = !1, this.corked = 0, this.sync = !0, this.bufferProcessing = !1, this.onwrite = function(J) {
      de(b, J);
    }, this.writecb = null, this.writelen = 0, this.bufferedRequest = null, this.lastBufferedRequest = null, this.pendingcb = 0, this.prefinished = !1, this.errorEmitted = !1, this.emitClose = m.emitClose !== !1, this.autoDestroy = !!m.autoDestroy, this.bufferedRequestCount = 0, this.corkedRequestsFree = new r(this);
  }
  L.prototype.getBuffer = function() {
    for (var b = this.bufferedRequest, F = []; b; )
      F.push(b), b = b.next;
    return F;
  }, function() {
    try {
      Object.defineProperty(L.prototype, "buffer", {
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
      return C.call(this, b) ? !0 : this !== D ? !1 : b && b._writableState instanceof L;
    }
  })) : C = function(b) {
    return b instanceof this;
  };
  function D(m) {
    e = e || yt();
    var b = this instanceof e;
    if (!b && !C.call(D, this)) return new D(m);
    this._writableState = new L(m, this, b), this.writable = !0, m && (typeof m.write == "function" && (this._write = m.write), typeof m.writev == "function" && (this._writev = m.writev), typeof m.destroy == "function" && (this._destroy = m.destroy), typeof m.final == "function" && (this._final = m.final)), n.call(this);
  }
  D.prototype.pipe = function() {
    I(this, new $());
  };
  function U(m, b) {
    var F = new v();
    I(m, F), ee.nextTick(b, F);
  }
  function V(m, b, F, q) {
    var J;
    return F === null ? J = new y() : typeof F != "string" && !b.objectMode && (J = new O("chunk", ["string", "Buffer"], F)), J ? (I(m, J), ee.nextTick(q, J), !1) : !0;
  }
  D.prototype.write = function(m, b, F) {
    var q = this._writableState, J = !1, f = !q.objectMode && p(m);
    return f && !s.isBuffer(m) && (m = c(m)), typeof b == "function" && (F = b, b = null), f ? b = "buffer" : b || (b = q.defaultEncoding), typeof F != "function" && (F = A), q.ending ? U(this, F) : (f || V(this, q, m, F)) && (q.pendingcb++, J = E(this, q, f, m, b, F)), J;
  }, D.prototype.cork = function() {
    this._writableState.corked++;
  }, D.prototype.uncork = function() {
    var m = this._writableState;
    m.corked && (m.corked--, !m.writing && !m.corked && !m.bufferProcessing && m.bufferedRequest && he(this, m));
  }, D.prototype.setDefaultEncoding = function(b) {
    if (typeof b == "string" && (b = b.toLowerCase()), !(["hex", "utf8", "utf-8", "ascii", "binary", "base64", "ucs2", "ucs-2", "utf16le", "utf-16le", "raw"].indexOf((b + "").toLowerCase()) > -1)) throw new R(b);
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
  function X(m, b, F) {
    return !m.objectMode && m.decodeStrings !== !1 && typeof b == "string" && (b = s.from(b, F)), b;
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
  function E(m, b, F, q, J, f) {
    if (!F) {
      var h = X(b, q, J);
      q !== h && (F = !0, J = "buffer", q = h);
    }
    var H = b.objectMode ? 1 : q.length;
    b.length += H;
    var z = b.length < b.highWaterMark;
    if (z || (b.needDrain = !0), b.writing || b.corked) {
      var ae = b.lastBufferedRequest;
      b.lastBufferedRequest = {
        chunk: q,
        encoding: J,
        isBuf: F,
        callback: f,
        next: null
      }, ae ? ae.next = b.lastBufferedRequest : b.bufferedRequest = b.lastBufferedRequest, b.bufferedRequestCount += 1;
    } else
      Z(m, b, !1, H, q, J, f);
    return z;
  }
  function Z(m, b, F, q, J, f, h) {
    b.writelen = q, b.writecb = h, b.writing = !0, b.sync = !0, b.destroyed ? b.onwrite(new j("write")) : F ? m._writev(J, b.onwrite) : m._write(J, f, b.onwrite), b.sync = !1;
  }
  function te(m, b, F, q, J) {
    --b.pendingcb, F ? (ee.nextTick(J, q), ee.nextTick(B, m, b), m._writableState.errorEmitted = !0, I(m, q)) : (J(q), m._writableState.errorEmitted = !0, I(m, q), B(m, b));
  }
  function oe(m) {
    m.writing = !1, m.writecb = null, m.length -= m.writelen, m.writelen = 0;
  }
  function de(m, b) {
    var F = m._writableState, q = F.sync, J = F.writecb;
    if (typeof J != "function") throw new P();
    if (oe(F), b) te(m, F, q, b, J);
    else {
      var f = _e(F) || m.destroyed;
      !f && !F.corked && !F.bufferProcessing && F.bufferedRequest && he(m, F), q ? ee.nextTick(ye, m, F, f, J) : ye(m, F, f, J);
    }
  }
  function ye(m, b, F, q) {
    F || ue(m, b), b.pendingcb--, q(), B(m, b);
  }
  function ue(m, b) {
    b.length === 0 && b.needDrain && (b.needDrain = !1, m.emit("drain"));
  }
  function he(m, b) {
    b.bufferProcessing = !0;
    var F = b.bufferedRequest;
    if (m._writev && F && F.next) {
      var q = b.bufferedRequestCount, J = new Array(q), f = b.corkedRequestsFree;
      f.entry = F;
      for (var h = 0, H = !0; F; )
        J[h] = F, F.isBuf || (H = !1), F = F.next, h += 1;
      J.allBuffers = H, Z(m, b, !0, b.length, J, "", f.finish), b.pendingcb++, b.lastBufferedRequest = null, f.next ? (b.corkedRequestsFree = f.next, f.next = null) : b.corkedRequestsFree = new r(b), b.bufferedRequestCount = 0;
    } else {
      for (; F; ) {
        var z = F.chunk, ae = F.encoding, Q = F.callback, le = b.objectMode ? 1 : z.length;
        if (Z(m, b, !1, le, z, ae, Q), F = F.next, b.bufferedRequestCount--, b.writing)
          break;
      }
      F === null && (b.lastBufferedRequest = null);
    }
    b.bufferedRequest = F, b.bufferProcessing = !1;
  }
  D.prototype._write = function(m, b, F) {
    F(new M("_write()"));
  }, D.prototype._writev = null, D.prototype.end = function(m, b, F) {
    var q = this._writableState;
    return typeof m == "function" ? (F = m, m = null, b = null) : typeof b == "function" && (F = b, b = null), m != null && this.write(m, b), q.corked && (q.corked = 1, this.uncork()), q.ending || W(this, q, F), this;
  }, Object.defineProperty(D.prototype, "writableLength", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState.length;
    }
  });
  function _e(m) {
    return m.ending && m.length === 0 && m.bufferedRequest === null && !m.finished && !m.writing;
  }
  function Se(m, b) {
    m._final(function(F) {
      b.pendingcb--, F && I(m, F), b.prefinished = !0, m.emit("prefinish"), B(m, b);
    });
  }
  function T(m, b) {
    !b.prefinished && !b.finalCalled && (typeof m._final == "function" && !b.destroyed ? (b.pendingcb++, b.finalCalled = !0, ee.nextTick(Se, m, b)) : (b.prefinished = !0, m.emit("prefinish")));
  }
  function B(m, b) {
    var F = _e(b);
    if (F && (T(m, b), b.pendingcb === 0 && (b.finished = !0, m.emit("finish"), b.autoDestroy))) {
      var q = m._readableState;
      (!q || q.autoDestroy && q.endEmitted) && m.destroy();
    }
    return F;
  }
  function W(m, b, F) {
    b.ending = !0, B(m, b), F && (b.finished ? ee.nextTick(F) : m.once("finish", F)), b.ended = !0, m.writable = !1;
  }
  function K(m, b, F) {
    var q = m.entry;
    for (m.entry = null; q; ) {
      var J = q.callback;
      b.pendingcb--, J(F), q = q.next;
    }
    b.corkedRequestsFree.next = m;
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
  }), D.prototype.destroy = d.destroy, D.prototype._undestroy = d.undestroy, D.prototype._destroy = function(m, b) {
    b(m);
  }, Nr;
}
var Dr, vi;
function yt() {
  if (vi) return Dr;
  vi = 1;
  var r = Object.keys || function(g) {
    var w = [];
    for (var S in g) w.push(S);
    return w;
  };
  Dr = c;
  var e = Xo(), t = Jo();
  wt(c, e);
  for (var n = r(t.prototype), s = 0; s < n.length; s++) {
    var a = n[s];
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
  }), Dr;
}
var Ur = {}, Si;
function Ai() {
  if (Si) return Ur;
  Si = 1;
  var r = Eo.Buffer, e = r.isEncoding || function(y) {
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
  Ur.StringDecoder = s;
  function s(y) {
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
        this.text = M, this.end = P, v = 3;
        break;
      default:
        this.write = $, this.end = j;
        return;
    }
    this.lastNeed = 0, this.lastTotal = 0, this.lastChar = r.allocUnsafe(v);
  }
  s.prototype.write = function(y) {
    if (y.length === 0) return "";
    var v, R;
    if (this.lastNeed) {
      if (v = this.fillLast(y), v === void 0) return "";
      R = this.lastNeed, this.lastNeed = 0;
    } else
      R = 0;
    return R < y.length ? v ? v + this.text(y, R) : this.text(y, R) : v || "";
  }, s.prototype.end = w, s.prototype.text = g, s.prototype.fillLast = function(y) {
    if (this.lastNeed <= y.length)
      return y.copy(this.lastChar, this.lastTotal - this.lastNeed, 0, this.lastNeed), this.lastChar.toString(this.encoding, 0, this.lastTotal);
    y.copy(this.lastChar, this.lastTotal - this.lastNeed, 0, y.length), this.lastNeed -= y.length;
  };
  function a(y) {
    return y <= 127 ? 0 : y >> 5 === 6 ? 2 : y >> 4 === 14 ? 3 : y >> 3 === 30 ? 4 : y >> 6 === 2 ? -1 : -2;
  }
  function c(y, v, R) {
    var I = v.length - 1;
    if (I < R) return 0;
    var A = a(v[I]);
    return A >= 0 ? (A > 0 && (y.lastNeed = A - 1), A) : --I < R || A === -2 ? 0 : (A = a(v[I]), A >= 0 ? (A > 0 && (y.lastNeed = A - 2), A) : --I < R || A === -2 ? 0 : (A = a(v[I]), A >= 0 ? (A > 0 && (A === 2 ? A = 0 : y.lastNeed = A - 3), A) : 0));
  }
  function p(y, v, R) {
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
    var v = this.lastTotal - this.lastNeed, R = p(this, y);
    if (R !== void 0) return R;
    if (this.lastNeed <= y.length)
      return y.copy(this.lastChar, v, 0, this.lastNeed), this.lastChar.toString(this.encoding, 0, this.lastTotal);
    y.copy(this.lastChar, v, 0, y.length), this.lastNeed -= y.length;
  }
  function g(y, v) {
    var R = c(this, y, v);
    if (!this.lastNeed) return y.toString("utf8", v);
    this.lastTotal = R;
    var I = y.length - (R - this.lastNeed);
    return y.copy(this.lastChar, 0, I), y.toString("utf8", v, I);
  }
  function w(y) {
    var v = y && y.length ? this.write(y) : "";
    return this.lastNeed ? v + "�" : v;
  }
  function S(y, v) {
    if ((y.length - v) % 2 === 0) {
      var R = y.toString("utf16le", v);
      if (R) {
        var I = R.charCodeAt(R.length - 1);
        if (I >= 55296 && I <= 56319)
          return this.lastNeed = 2, this.lastTotal = 4, this.lastChar[0] = y[y.length - 2], this.lastChar[1] = y[y.length - 1], R.slice(0, -1);
      }
      return R;
    }
    return this.lastNeed = 1, this.lastTotal = 2, this.lastChar[0] = y[y.length - 1], y.toString("utf16le", v, y.length - 1);
  }
  function O(y) {
    var v = y && y.length ? this.write(y) : "";
    if (this.lastNeed) {
      var R = this.lastTotal - this.lastNeed;
      return v + this.lastChar.toString("utf16le", 0, R);
    }
    return v;
  }
  function M(y, v) {
    var R = (y.length - v) % 3;
    return R === 0 ? y.toString("base64", v) : (this.lastNeed = 3 - R, this.lastTotal = 3, R === 1 ? this.lastChar[0] = y[y.length - 1] : (this.lastChar[0] = y[y.length - 2], this.lastChar[1] = y[y.length - 1]), y.toString("base64", v, y.length - R));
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
  return Ur;
}
var Ri = Qe.codes.ERR_STREAM_PREMATURE_CLOSE;
function vf(r) {
  var e = !1;
  return function() {
    if (!e) {
      e = !0;
      for (var t = arguments.length, n = new Array(t), s = 0; s < t; s++)
        n[s] = arguments[s];
      r.apply(this, n);
    }
  };
}
function Sf() {
}
function Af(r) {
  return r.setHeader && typeof r.abort == "function";
}
function Ko(r, e, t) {
  if (typeof e == "function") return Ko(r, null, e);
  e || (e = {}), t = vf(t || Sf);
  var n = e.readable || e.readable !== !1 && r.readable, s = e.writable || e.writable !== !1 && r.writable, a = function() {
    r.writable || p();
  }, c = r._writableState && r._writableState.finished, p = function() {
    s = !1, c = !0, n || t.call(r);
  }, d = r._readableState && r._readableState.endEmitted, g = function() {
    n = !1, d = !0, s || t.call(r);
  }, w = function(P) {
    t.call(r, P);
  }, S = function() {
    var P;
    if (n && !d)
      return (!r._readableState || !r._readableState.ended) && (P = new Ri()), t.call(r, P);
    if (s && !c)
      return (!r._writableState || !r._writableState.ended) && (P = new Ri()), t.call(r, P);
  }, O = function() {
    r.req.on("finish", p);
  };
  return Af(r) ? (r.on("complete", p), r.on("abort", S), r.req ? O() : r.on("request", O)) : s && !r._writableState && (r.on("end", a), r.on("close", a)), r.on("end", g), r.on("finish", p), e.error !== !1 && r.on("error", w), r.on("close", S), function() {
    r.removeListener("complete", p), r.removeListener("abort", S), r.removeListener("request", O), r.req && r.req.removeListener("finish", p), r.removeListener("end", a), r.removeListener("close", a), r.removeListener("finish", p), r.removeListener("end", g), r.removeListener("error", w), r.removeListener("close", S);
  };
}
var In = Ko, jr, Ti;
function Rf() {
  if (Ti) return jr;
  Ti = 1;
  var r;
  function e(R, I, A) {
    return I = t(I), I in R ? Object.defineProperty(R, I, { value: A, enumerable: !0, configurable: !0, writable: !0 }) : R[I] = A, R;
  }
  function t(R) {
    var I = n(R, "string");
    return typeof I == "symbol" ? I : String(I);
  }
  function n(R, I) {
    if (typeof R != "object" || R === null) return R;
    var A = R[Symbol.toPrimitive];
    if (A !== void 0) {
      var L = A.call(R, I);
      if (typeof L != "object") return L;
      throw new TypeError("@@toPrimitive must return a primitive value.");
    }
    return (I === "string" ? String : Number)(R);
  }
  var s = In, a = Symbol("lastResolve"), c = Symbol("lastReject"), p = Symbol("error"), d = Symbol("ended"), g = Symbol("lastPromise"), w = Symbol("handlePromise"), S = Symbol("stream");
  function O(R, I) {
    return {
      value: R,
      done: I
    };
  }
  function M(R) {
    var I = R[a];
    if (I !== null) {
      var A = R[S].read();
      A !== null && (R[g] = null, R[a] = null, R[c] = null, I(O(A, !1)));
    }
  }
  function P(R) {
    ee.nextTick(M, R);
  }
  function $(R, I) {
    return function(A, L) {
      R.then(function() {
        if (I[d]) {
          A(O(void 0, !0));
          return;
        }
        I[w](A, L);
      }, L);
    };
  }
  var j = Object.getPrototypeOf(function() {
  }), y = Object.setPrototypeOf((r = {
    get stream() {
      return this[S];
    },
    next: function() {
      var I = this, A = this[p];
      if (A !== null)
        return Promise.reject(A);
      if (this[d])
        return Promise.resolve(O(void 0, !0));
      if (this[S].destroyed)
        return new Promise(function(U, V) {
          ee.nextTick(function() {
            I[p] ? V(I[p]) : U(O(void 0, !0));
          });
        });
      var L = this[g], C;
      if (L)
        C = new Promise($(L, this));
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
    return new Promise(function(A, L) {
      I[S].destroy(null, function(C) {
        if (C) {
          L(C);
          return;
        }
        A(O(void 0, !0));
      });
    });
  }), r), j), v = function(I) {
    var A, L = Object.create(y, (A = {}, e(A, S, {
      value: I,
      writable: !0
    }), e(A, a, {
      value: null,
      writable: !0
    }), e(A, c, {
      value: null,
      writable: !0
    }), e(A, p, {
      value: null,
      writable: !0
    }), e(A, d, {
      value: I._readableState.endEmitted,
      writable: !0
    }), e(A, w, {
      value: function(D, U) {
        var V = L[S].read();
        V ? (L[g] = null, L[a] = null, L[c] = null, D(O(V, !1))) : (L[a] = D, L[c] = U);
      },
      writable: !0
    }), A));
    return L[g] = null, s(I, function(C) {
      if (C && C.code !== "ERR_STREAM_PREMATURE_CLOSE") {
        var D = L[c];
        D !== null && (L[g] = null, L[a] = null, L[c] = null, D(C)), L[p] = C;
        return;
      }
      var U = L[a];
      U !== null && (L[g] = null, L[a] = null, L[c] = null, U(O(void 0, !0))), L[d] = !0;
    }), I.on("readable", P.bind(null, L)), L;
  };
  return jr = v, jr;
}
var $r, Oi;
function Tf() {
  return Oi || (Oi = 1, $r = function() {
    throw new Error("Readable.from is not available in the browser");
  }), $r;
}
var Hr, Ci;
function Xo() {
  if (Ci) return Hr;
  Ci = 1, Hr = U;
  var r;
  U.ReadableState = D, ur.EventEmitter;
  var e = function(h, H) {
    return h.listeners(H).length;
  }, t = vo, n = Ze.Buffer, s = (typeof Ce < "u" ? Ce : typeof window < "u" ? window : typeof self < "u" ? self : {}).Uint8Array || function() {
  };
  function a(f) {
    return n.from(f);
  }
  function c(f) {
    return n.isBuffer(f) || f instanceof s;
  }
  var p = vn, d;
  p && p.debuglog ? d = p.debuglog("stream") : d = function() {
  };
  var g = cf(), w = zo, S = Yo, O = S.getHighWaterMark, M = Qe.codes, P = M.ERR_INVALID_ARG_TYPE, $ = M.ERR_STREAM_PUSH_AFTER_EOF, j = M.ERR_METHOD_NOT_IMPLEMENTED, y = M.ERR_STREAM_UNSHIFT_AFTER_END_EVENT, v, R, I;
  wt(U, t);
  var A = w.errorOrDestroy, L = ["error", "close", "destroy", "pause", "resume"];
  function C(f, h, H) {
    if (typeof f.prependListener == "function") return f.prependListener(h, H);
    !f._events || !f._events[h] ? f.on(h, H) : Array.isArray(f._events[h]) ? f._events[h].unshift(H) : f._events[h] = [H, f._events[h]];
  }
  function D(f, h, H) {
    r = r || yt(), f = f || {}, typeof H != "boolean" && (H = h instanceof r), this.objectMode = !!f.objectMode, H && (this.objectMode = this.objectMode || !!f.readableObjectMode), this.highWaterMark = O(this, f, "readableHighWaterMark", H), this.buffer = new g(), this.length = 0, this.pipes = null, this.pipesCount = 0, this.flowing = null, this.ended = !1, this.endEmitted = !1, this.reading = !1, this.sync = !0, this.needReadable = !1, this.emittedReadable = !1, this.readableListening = !1, this.resumeScheduled = !1, this.paused = !0, this.emitClose = f.emitClose !== !1, this.autoDestroy = !!f.autoDestroy, this.destroyed = !1, this.defaultEncoding = f.defaultEncoding || "utf8", this.awaitDrain = 0, this.readingMore = !1, this.decoder = null, this.encoding = null, f.encoding && (v || (v = Ai().StringDecoder), this.decoder = new v(f.encoding), this.encoding = f.encoding);
  }
  function U(f) {
    if (r = r || yt(), !(this instanceof U)) return new U(f);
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
    return H.objectMode ? z = !0 : typeof f == "string" && (h = h || H.defaultEncoding, h !== H.encoding && (f = n.from(f, h), h = ""), z = !0), V(this, f, h, !1, z);
  }, U.prototype.unshift = function(f) {
    return V(this, f, null, !0, !1);
  };
  function V(f, h, H, z, ae) {
    d("readableAddChunk", h);
    var Q = f._readableState;
    if (h === null)
      Q.reading = !1, de(f, Q);
    else {
      var le;
      if (ae || (le = E(Q, h)), le)
        A(f, le);
      else if (Q.objectMode || h && h.length > 0)
        if (typeof h != "string" && !Q.objectMode && Object.getPrototypeOf(h) !== n.prototype && (h = a(h)), z)
          Q.endEmitted ? A(f, new y()) : X(f, Q, h, !0);
        else if (Q.ended)
          A(f, new $());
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
    v || (v = Ai().StringDecoder);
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
    d("emitReadable_", h.destroyed, h.length, h.ended), !h.destroyed && (h.length || h.ended) && (f.emit("readable"), h.emittedReadable = !1), h.needReadable = !h.flowing && !h.ended && h.length <= h.highWaterMark, m(f);
  }
  function he(f, h) {
    h.readingMore || (h.readingMore = !0, ee.nextTick(_e, f, h));
  }
  function _e(f, h) {
    for (; !h.reading && !h.ended && (h.length < h.highWaterMark || h.flowing && h.length === 0); ) {
      var H = h.length;
      if (d("maybeReadMore read 0"), f.read(0), H === h.length)
        break;
    }
    h.readingMore = !1;
  }
  U.prototype._read = function(f) {
    A(this, new j("_read()"));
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
    var ae = (!h || h.end !== !1) && f !== ee.stdout && f !== ee.stderr, Q = ae ? Ie : We;
    z.endEmitted ? ee.nextTick(Q) : H.once("end", Q), f.on("unpipe", le);
    function le(Le, ke) {
      d("onunpipe"), Le === H && ke && ke.hasUnpiped === !1 && (ke.hasUnpiped = !0, Dt());
    }
    function Ie() {
      d("onend"), f.end();
    }
    var N = Se(H);
    f.on("drain", N);
    var et = !1;
    function Dt() {
      d("cleanup"), f.removeListener("close", tt), f.removeListener("finish", rt), f.removeListener("drain", N), f.removeListener("error", Ee), f.removeListener("unpipe", le), H.removeListener("end", Ie), H.removeListener("end", We), H.removeListener("data", me), et = !0, z.awaitDrain && (!f._writableState || f._writableState.needDrain) && N();
    }
    H.on("data", me);
    function me(Le) {
      d("ondata");
      var ke = f.write(Le);
      d("dest.write", ke), ke === !1 && ((z.pipesCount === 1 && z.pipes === f || z.pipesCount > 1 && J(z.pipes, f) !== -1) && !et && (d("false write response, pause", z.awaitDrain), z.awaitDrain++), H.pause());
    }
    function Ee(Le) {
      d("onerror", Le), We(), f.removeListener("error", Ee), e(f, "error") === 0 && A(f, Le);
    }
    C(f, "error", Ee);
    function tt() {
      f.removeListener("finish", rt), We();
    }
    f.once("close", tt);
    function rt() {
      d("onfinish"), f.removeListener("close", tt), We();
    }
    f.once("finish", rt);
    function We() {
      d("unpipe"), H.unpipe(f);
    }
    return f.emit("pipe", H), z.flowing || (d("pipe resume"), H.resume()), f;
  };
  function Se(f) {
    return function() {
      var H = f._readableState;
      d("pipeOnDrain", H.awaitDrain), H.awaitDrain && H.awaitDrain--, H.awaitDrain === 0 && e(f, "data") && (H.flowing = !0, m(f));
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
    var le = J(h.pipes, f);
    return le === -1 ? this : (h.pipes.splice(le, 1), h.pipesCount -= 1, h.pipesCount === 1 && (h.pipes = h.pipes[0]), f.emit("unpipe", this, H), this);
  }, U.prototype.on = function(f, h) {
    var H = t.prototype.on.call(this, f, h), z = this._readableState;
    return f === "data" ? (z.readableListening = this.listenerCount("readable") > 0, z.flowing !== !1 && this.resume()) : f === "readable" && !z.endEmitted && !z.readableListening && (z.readableListening = z.needReadable = !0, z.flowing = !1, z.emittedReadable = !1, d("on readable", z.length, z.reading), z.length ? ye(this) : z.reading || ee.nextTick(B, this)), H;
  }, U.prototype.addListener = U.prototype.on, U.prototype.removeListener = function(f, h) {
    var H = t.prototype.removeListener.call(this, f, h);
    return f === "readable" && ee.nextTick(T, this), H;
  }, U.prototype.removeAllListeners = function(f) {
    var h = t.prototype.removeAllListeners.apply(this, arguments);
    return (f === "readable" || f === void 0) && ee.nextTick(T, this), h;
  };
  function T(f) {
    var h = f._readableState;
    h.readableListening = f.listenerCount("readable") > 0, h.resumeScheduled && !h.paused ? h.flowing = !0 : f.listenerCount("data") > 0 && f.resume();
  }
  function B(f) {
    d("readable nexttick read 0"), f.read(0);
  }
  U.prototype.resume = function() {
    var f = this._readableState;
    return f.flowing || (d("resume"), f.flowing = !f.readableListening, W(this, f)), f.paused = !1, this;
  };
  function W(f, h) {
    h.resumeScheduled || (h.resumeScheduled = !0, ee.nextTick(K, f, h));
  }
  function K(f, h) {
    d("resume", h.reading), h.reading || f.read(0), h.resumeScheduled = !1, f.emit("resume"), m(f), h.flowing && !h.reading && f.read(0);
  }
  U.prototype.pause = function() {
    return d("call pause flowing=%j", this._readableState.flowing), this._readableState.flowing !== !1 && (d("pause"), this._readableState.flowing = !1, this.emit("pause")), this._readableState.paused = !0, this;
  };
  function m(f) {
    var h = f._readableState;
    for (d("flow", h.flowing); h.flowing && f.read() !== null; ) ;
  }
  U.prototype.wrap = function(f) {
    var h = this, H = this._readableState, z = !1;
    f.on("end", function() {
      if (d("wrapped end"), H.decoder && !H.ended) {
        var le = H.decoder.end();
        le && le.length && h.push(le);
      }
      h.push(null);
    }), f.on("data", function(le) {
      if (d("wrapped data"), H.decoder && (le = H.decoder.write(le)), !(H.objectMode && le == null) && !(!H.objectMode && (!le || !le.length))) {
        var Ie = h.push(le);
        Ie || (z = !0, f.pause());
      }
    });
    for (var ae in f)
      this[ae] === void 0 && typeof f[ae] == "function" && (this[ae] = /* @__PURE__ */ function(Ie) {
        return function() {
          return f[Ie].apply(f, arguments);
        };
      }(ae));
    for (var Q = 0; Q < L.length; Q++)
      f.on(L[Q], this.emit.bind(this, L[Q]));
    return this._read = function(le) {
      d("wrapped _read", le), z && (z = !1, f.resume());
    }, this;
  }, typeof Symbol == "function" && (U.prototype[Symbol.asyncIterator] = function() {
    return R === void 0 && (R = Rf()), R(this);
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
    return I === void 0 && (I = Tf()), I(U, f, h);
  });
  function J(f, h) {
    for (var H = 0, z = f.length; H < z; H++)
      if (f[H] === h) return H;
    return -1;
  }
  return Hr;
}
var Zo = $e, gr = Qe.codes, Of = gr.ERR_METHOD_NOT_IMPLEMENTED, Cf = gr.ERR_MULTIPLE_CALLBACK, If = gr.ERR_TRANSFORM_ALREADY_TRANSFORMING, xf = gr.ERR_TRANSFORM_WITH_LENGTH_0, wr = yt();
wt($e, wr);
function Pf(r, e) {
  var t = this._transformState;
  t.transforming = !1;
  var n = t.writecb;
  if (n === null)
    return this.emit("error", new Cf());
  t.writechunk = null, t.writecb = null, e != null && this.push(e), n(r);
  var s = this._readableState;
  s.reading = !1, (s.needReadable || s.length < s.highWaterMark) && this._read(s.highWaterMark);
}
function $e(r) {
  if (!(this instanceof $e)) return new $e(r);
  wr.call(this, r), this._transformState = {
    afterTransform: Pf.bind(this),
    needTransform: !1,
    transforming: !1,
    writecb: null,
    writechunk: null,
    writeencoding: null
  }, this._readableState.needReadable = !0, this._readableState.sync = !1, r && (typeof r.transform == "function" && (this._transform = r.transform), typeof r.flush == "function" && (this._flush = r.flush)), this.on("prefinish", Ff);
}
function Ff() {
  var r = this;
  typeof this._flush == "function" && !this._readableState.destroyed ? this._flush(function(e, t) {
    Ii(r, e, t);
  }) : Ii(this, null, null);
}
$e.prototype.push = function(r, e) {
  return this._transformState.needTransform = !1, wr.prototype.push.call(this, r, e);
};
$e.prototype._transform = function(r, e, t) {
  t(new Of("_transform()"));
};
$e.prototype._write = function(r, e, t) {
  var n = this._transformState;
  if (n.writecb = t, n.writechunk = r, n.writeencoding = e, !n.transforming) {
    var s = this._readableState;
    (n.needTransform || s.needReadable || s.length < s.highWaterMark) && this._read(s.highWaterMark);
  }
};
$e.prototype._read = function(r) {
  var e = this._transformState;
  e.writechunk !== null && !e.transforming ? (e.transforming = !0, this._transform(e.writechunk, e.writeencoding, e.afterTransform)) : e.needTransform = !0;
};
$e.prototype._destroy = function(r, e) {
  wr.prototype._destroy.call(this, r, function(t) {
    e(t);
  });
};
function Ii(r, e, t) {
  if (e) return r.emit("error", e);
  if (t != null && r.push(t), r._writableState.length) throw new xf();
  if (r._transformState.transforming) throw new If();
  return r.push(null);
}
var Bf = Ft, Qo = Zo;
wt(Ft, Qo);
function Ft(r) {
  if (!(this instanceof Ft)) return new Ft(r);
  Qo.call(this, r);
}
Ft.prototype._transform = function(r, e, t) {
  t(null, r);
};
var Wr;
function Lf(r) {
  var e = !1;
  return function() {
    e || (e = !0, r.apply(void 0, arguments));
  };
}
var es = Qe.codes, kf = es.ERR_MISSING_ARGS, Mf = es.ERR_STREAM_DESTROYED;
function xi(r) {
  if (r) throw r;
}
function Nf(r) {
  return r.setHeader && typeof r.abort == "function";
}
function Df(r, e, t, n) {
  n = Lf(n);
  var s = !1;
  r.on("close", function() {
    s = !0;
  }), Wr === void 0 && (Wr = In), Wr(r, {
    readable: e,
    writable: t
  }, function(c) {
    if (c) return n(c);
    s = !0, n();
  });
  var a = !1;
  return function(c) {
    if (!s && !a) {
      if (a = !0, Nf(r)) return r.abort();
      if (typeof r.destroy == "function") return r.destroy();
      n(c || new Mf("pipe"));
    }
  };
}
function Pi(r) {
  r();
}
function Uf(r, e) {
  return r.pipe(e);
}
function jf(r) {
  return !r.length || typeof r[r.length - 1] != "function" ? xi : r.pop();
}
function $f() {
  for (var r = arguments.length, e = new Array(r), t = 0; t < r; t++)
    e[t] = arguments[t];
  var n = jf(e);
  if (Array.isArray(e[0]) && (e = e[0]), e.length < 2)
    throw new kf("streams");
  var s, a = e.map(function(c, p) {
    var d = p < e.length - 1, g = p > 0;
    return Df(c, d, g, function(w) {
      s || (s = w), w && a.forEach(Pi), !d && (a.forEach(Pi), n(s));
    });
  });
  return e.reduce(Uf);
}
var Hf = $f;
(function(r, e) {
  e = r.exports = Xo(), e.Stream = e, e.Readable = e, e.Writable = Jo(), e.Duplex = yt(), e.Transform = Zo, e.PassThrough = Bf, e.finished = In, e.pipeline = Hf;
})(on, on.exports);
var ts = on.exports;
function Fi(r, e) {
  for (const t in e)
    Object.defineProperty(r, t, {
      value: e[t],
      enumerable: !0,
      configurable: !0
    });
  return r;
}
function Wf(r, e, t) {
  if (!r || typeof r == "string")
    throw new TypeError("Please pass an Error to err-code");
  t || (t = {}), typeof e == "object" && (t = e, e = ""), e && (t.code = e);
  try {
    return Fi(r, t);
  } catch {
    t.message = r.message, t.stack = r.stack;
    const s = function() {
    };
    return s.prototype = Object.create(Object.getPrototypeOf(r)), Fi(new s(), t);
  }
}
var qf = Wf;
/*! simple-peer. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
const Gf = cr("simple-peer"), rs = xa, Bi = En, zf = ts, qr = hr, ie = qf, { Buffer: Vf } = Ze, Gr = 64 * 1024, Yf = 5 * 1e3, Jf = 5 * 1e3;
function Li(r) {
  return r.replace(/a=ice-options:trickle\s\n/g, "");
}
function Kf(r) {
  console.warn(r);
}
let _r = class yn extends zf.Duplex {
  constructor(e) {
    if (e = Object.assign({
      allowHalfOpen: !1
    }, e), super(e), this._id = Bi(4).toString("hex").slice(0, 7), this._debug("new peer %o", e), this.channelName = e.initiator ? e.channelName || Bi(20).toString("hex") : null, this.initiator = e.initiator || !1, this.channelConfig = e.channelConfig || yn.channelConfig, this.channelNegotiated = this.channelConfig.negotiated, this.config = Object.assign({}, yn.config, e.config), this.offerOptions = e.offerOptions || {}, this.answerOptions = e.answerOptions || {}, this.sdpTransform = e.sdpTransform || ((t) => t), this.streams = e.streams || (e.stream ? [e.stream] : []), this.trickle = e.trickle !== void 0 ? e.trickle : !0, this.allowHalfTrickle = e.allowHalfTrickle !== void 0 ? e.allowHalfTrickle : !1, this.iceCompleteTimeout = e.iceCompleteTimeout || Yf, this.destroyed = !1, this.destroying = !1, this._connected = !1, this.remoteAddress = void 0, this.remoteFamily = void 0, this.remotePort = void 0, this.localAddress = void 0, this.localFamily = void 0, this.localPort = void 0, this._wrtc = e.wrtc && typeof e.wrtc == "object" ? e.wrtc : rs(), !this._wrtc)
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
      !t.address || t.address.endsWith(".local") ? Kf("Ignoring unsupported ICE candidate.") : this.destroy(ie(n, "ERR_ADD_ICE_CANDIDATE"));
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
    let s = n.get(t);
    if (!s)
      s = this._pc.addTrack(e, t), n.set(t, s), this._senderMap.set(e, n), this._needsNegotiation();
    else throw s.removed ? ie(new Error("Track has been removed. You should enable/disable tracks that you want to re-add."), "ERR_SENDER_REMOVED") : ie(new Error("Track has already been added to that stream."), "ERR_SENDER_ALREADY_ADDED");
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
    const s = this._senderMap.get(e), a = s ? s.get(n) : null;
    if (!a)
      throw ie(new Error("Cannot replace track that was never added."), "ERR_TRACK_NOT_ADDED");
    t && this._senderMap.set(t, s), a.replaceTrack != null ? a.replaceTrack(t) : this.destroy(ie(new Error("replaceTrack is not supported in this browser"), "ERR_UNSUPPORTED_REPLACETRACK"));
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
    const n = this._senderMap.get(e), s = n ? n.get(t) : null;
    if (!s)
      throw ie(new Error("Cannot remove track that was never added."), "ERR_TRACK_NOT_ADDED");
    try {
      s.removed = !0, this._pc.removeTrack(s);
    } catch (a) {
      a.name === "NS_ERROR_UNEXPECTED" ? this._sendersAwaitingStable.push(s) : this.destroy(ie(a, "ERR_REMOVE_TRACK"));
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
    this._debug("_needsNegotiation"), !this._batchedNegotiation && (this._batchedNegotiation = !0, qr(() => {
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
    this.destroyed || this.destroying || (this.destroying = !0, this._debug("destroying (error: %s)", e && (e.message || e)), qr(() => {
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
    this._channel = e.channel, this._channel.binaryType = "arraybuffer", typeof this._channel.bufferedAmountLowThreshold == "number" && (this._channel.bufferedAmountLowThreshold = Gr), this.channelName = this._channel.label, this._channel.onmessage = (n) => {
      this._onChannelMessage(n);
    }, this._channel.onbufferedamountlow = () => {
      this._onChannelBufferedAmountLow();
    }, this._channel.onopen = () => {
      this._onChannelOpen();
    }, this._channel.onclose = () => {
      this._onChannelClose();
    }, this._channel.onerror = (n) => {
      const s = n.error instanceof Error ? n.error : new Error(`Datachannel error: ${n.message} ${n.filename}:${n.lineno}:${n.colno}`);
      this.destroy(ie(s, "ERR_DATA_CHANNEL"));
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
      } catch (s) {
        return this.destroy(ie(s, "ERR_DATA_CHANNEL"));
      }
      this._channel.bufferedAmount > Gr ? (this._debug("start backpressure: bufferedAmount %d", this._channel.bufferedAmount), this._cb = n) : n(null);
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
      !this.trickle && !this.allowHalfTrickle && (e.sdp = Li(e.sdp)), e.sdp = this.sdpTransform(e.sdp);
      const t = () => {
        if (this.destroyed) return;
        const a = this._pc.localDescription || e;
        this._debug("signal"), this.emit("signal", {
          type: a.type,
          sdp: a.sdp
        });
      }, n = () => {
        this._debug("createOffer success"), !this.destroyed && (this.trickle || this._iceComplete ? t() : this.once("_iceComplete", t));
      }, s = (a) => {
        this.destroy(ie(a, "ERR_SET_LOCAL_DESCRIPTION"));
      };
      this._pc.setLocalDescription(e).then(n).catch(s);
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
      !this.trickle && !this.allowHalfTrickle && (e.sdp = Li(e.sdp)), e.sdp = this.sdpTransform(e.sdp);
      const t = () => {
        if (this.destroyed) return;
        const a = this._pc.localDescription || e;
        this._debug("signal"), this.emit("signal", {
          type: a.type,
          sdp: a.sdp
        }), this.initiator || this._requestMissingTransceivers();
      }, n = () => {
        this.destroyed || (this.trickle || this._iceComplete ? t() : this.once("_iceComplete", t));
      }, s = (a) => {
        this.destroy(ie(a, "ERR_SET_LOCAL_DESCRIPTION"));
      };
      this._pc.setLocalDescription(e).then(n).catch(s);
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
    const t = (n) => (Object.prototype.toString.call(n.values) === "[object Array]" && n.values.forEach((s) => {
      Object.assign(n, s);
    }), n);
    this._pc.getStats.length === 0 || this._isReactNativeWebrtc ? this._pc.getStats().then((n) => {
      const s = [];
      n.forEach((a) => {
        s.push(t(a));
      }), e(null, s);
    }, (n) => e(n)) : this._pc.getStats.length > 0 ? this._pc.getStats((n) => {
      if (this.destroyed) return;
      const s = [];
      n.result().forEach((a) => {
        const c = {};
        a.names().forEach((p) => {
          c[p] = a.stat(p);
        }), c.id = a.id, c.type = a.type, c.timestamp = a.timestamp, s.push(t(c));
      }), e(null, s);
    }, (n) => e(n)) : e(null, []);
  }
  _maybeReady() {
    if (this._debug("maybeReady pc %s channel %s", this._pcReady, this._channelReady), this._connected || this._connecting || !this._pcReady || !this._channelReady) return;
    this._connecting = !0;
    const e = () => {
      this.destroyed || this.getStats((t, n) => {
        if (this.destroyed) return;
        t && (n = []);
        const s = {}, a = {}, c = {};
        let p = !1;
        n.forEach((g) => {
          (g.type === "remotecandidate" || g.type === "remote-candidate") && (s[g.id] = g), (g.type === "localcandidate" || g.type === "local-candidate") && (a[g.id] = g), (g.type === "candidatepair" || g.type === "candidate-pair") && (c[g.id] = g);
        });
        const d = (g) => {
          p = !0;
          let w = a[g.localCandidateId];
          w && (w.ip || w.address) ? (this.localAddress = w.ip || w.address, this.localPort = Number(w.port)) : w && w.ipAddress ? (this.localAddress = w.ipAddress, this.localPort = Number(w.portNumber)) : typeof g.googLocalAddress == "string" && (w = g.googLocalAddress.split(":"), this.localAddress = w[0], this.localPort = Number(w[1])), this.localAddress && (this.localFamily = this.localAddress.includes(":") ? "IPv6" : "IPv4");
          let S = s[g.remoteCandidateId];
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
    !this._cb || !this._channel || this._channel.bufferedAmount > Gr || this._onChannelBufferedAmountLow();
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
    t instanceof ArrayBuffer && (t = Vf.from(t)), this.push(t);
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
      }), !this._remoteStreams.some((n) => n.id === t.id) && (this._remoteStreams.push(t), qr(() => {
        this._debug("on stream"), this.emit("stream", t);
      }));
    });
  }
  _debug() {
    const e = [].slice.call(arguments);
    e[0] = "[" + this._id + "] " + e[0], Gf.apply(null, e);
  }
};
_r.WEBRTC_SUPPORT = !!rs();
_r.config = {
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
_r.channelConfig = {};
var ns = _r, xn = {};
const Xf = {}, Zf = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  default: Xf
}, Symbol.toStringTag, { value: "Module" })), _t = /* @__PURE__ */ ua(Zf);
(function(r) {
  r.DEFAULT_ANNOUNCE_PEERS = 50, r.MAX_ANNOUNCE_PEERS = 82, r.binaryToHex = (t) => (typeof t != "string" && (t = String(t)), Re.from(t, "binary").toString("hex")), r.hexToBinary = (t) => (typeof t != "string" && (t = String(t)), Re.from(t, "hex").toString("binary")), r.parseUrl = (t) => {
    const n = new URL(t.replace(/^udp:/, "http:"));
    return t.match(/^udp:/) && Object.defineProperties(n, {
      href: { value: n.href.replace(/^http/, "udp") },
      protocol: { value: n.protocol.replace(/^http/, "udp") },
      origin: { value: n.origin.replace(/^http/, "udp") }
    }), n;
  }, Object.assign(r, _t);
})(xn);
var is = { exports: {} };
(function(r) {
  var e = function() {
    function t(O, M) {
      return M != null && O instanceof M;
    }
    var n;
    try {
      n = Map;
    } catch {
      n = function() {
      };
    }
    var s;
    try {
      s = Set;
    } catch {
      s = function() {
      };
    }
    var a;
    try {
      a = Promise;
    } catch {
      a = function() {
      };
    }
    function c(O, M, P, $, j) {
      typeof M == "object" && (P = M.depth, $ = M.prototype, j = M.includeNonEnumerable, M = M.circular);
      var y = [], v = [], R = typeof Re < "u";
      typeof M > "u" && (M = !0), typeof P > "u" && (P = 1 / 0);
      function I(A, L) {
        if (A === null)
          return null;
        if (L === 0)
          return A;
        var C, D;
        if (typeof A != "object")
          return A;
        if (t(A, n))
          C = new n();
        else if (t(A, s))
          C = new s();
        else if (t(A, a))
          C = new a(function(ye, ue) {
            A.then(function(he) {
              ye(I(he, L - 1));
            }, function(he) {
              ue(I(he, L - 1));
            });
          });
        else if (c.__isArray(A))
          C = [];
        else if (c.__isRegExp(A))
          C = new RegExp(A.source, S(A)), A.lastIndex && (C.lastIndex = A.lastIndex);
        else if (c.__isDate(A))
          C = new Date(A.getTime());
        else {
          if (R && Re.isBuffer(A))
            return Re.allocUnsafe ? C = Re.allocUnsafe(A.length) : C = new Re(A.length), A.copy(C), C;
          t(A, Error) ? C = Object.create(A) : typeof $ > "u" ? (D = Object.getPrototypeOf(A), C = Object.create(D)) : (C = Object.create($), D = $);
        }
        if (M) {
          var U = y.indexOf(A);
          if (U != -1)
            return v[U];
          y.push(A), v.push(C);
        }
        t(A, n) && A.forEach(function(ye, ue) {
          var he = I(ue, L - 1), _e = I(ye, L - 1);
          C.set(he, _e);
        }), t(A, s) && A.forEach(function(ye) {
          var ue = I(ye, L - 1);
          C.add(ue);
        });
        for (var V in A) {
          var X;
          D && (X = Object.getOwnPropertyDescriptor(D, V)), !(X && X.set == null) && (C[V] = I(A[V], L - 1));
        }
        if (Object.getOwnPropertySymbols)
          for (var E = Object.getOwnPropertySymbols(A), V = 0; V < E.length; V++) {
            var Z = E[V], te = Object.getOwnPropertyDescriptor(A, Z);
            te && !te.enumerable && !j || (C[Z] = I(A[Z], L - 1), te.enumerable || Object.defineProperty(C, Z, {
              enumerable: !1
            }));
          }
        if (j)
          for (var oe = Object.getOwnPropertyNames(A), V = 0; V < oe.length; V++) {
            var de = oe[V], te = Object.getOwnPropertyDescriptor(A, de);
            te && te.enumerable || (C[de] = I(A[de], L - 1), Object.defineProperty(C, de, {
              enumerable: !1
            }));
          }
        return C;
      }
      return I(O, P);
    }
    c.clonePrototype = function(M) {
      if (M === null)
        return null;
      var P = function() {
      };
      return P.prototype = M, new P();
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
      var M = "";
      return O.global && (M += "g"), O.ignoreCase && (M += "i"), O.multiline && (M += "m"), M;
    }
    return c.__getRegExpFlags = S, c;
  }();
  r.exports && (r.exports = e);
})(is);
var Qf = is.exports;
const eu = cr("simple-websocket"), tu = En, ru = ts, ki = hr, Ot = _t, At = typeof Ot != "function" ? WebSocket : Ot, Mi = 64 * 1024;
let os = class extends ru.Duplex {
  constructor(e = {}) {
    if (typeof e == "string" && (e = { url: e }), e = Object.assign({
      allowHalfOpen: !1
    }, e), super(e), e.url == null && e.socket == null)
      throw new Error("Missing required `url` or `socket` option");
    if (e.url != null && e.socket != null)
      throw new Error("Must specify either `url` or `socket` option, not both");
    if (this._id = tu(4).toString("hex").slice(0, 7), this._debug("new websocket: %o", e), this.connected = !1, this.destroyed = !1, this._chunk = null, this._cb = null, this._interval = null, e.socket)
      this.url = e.socket.url, this._ws = e.socket, this.connected = e.socket.readyState === At.OPEN;
    else {
      this.url = e.url;
      try {
        typeof Ot == "function" ? this._ws = new At(e.url, null, {
          ...e,
          encoding: void 0
          // encoding option breaks ws internals
        }) : this._ws = new At(e.url);
      } catch (t) {
        ki(() => this.destroy(t));
        return;
      }
    }
    this._ws.binaryType = "arraybuffer", e.socket && this.connected ? ki(() => this._handleOpen()) : this._ws.onopen = () => this._handleOpen(), this._ws.onmessage = (t) => this._handleMessage(t), this._ws.onclose = () => this._handleClose(), this._ws.onerror = (t) => this._handleError(t), this._handleFinishBound = () => this._handleFinish(), this.once("finish", this._handleFinishBound);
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
        const n = this._ws, s = () => {
          n.onclose = null;
        };
        if (n.readyState === At.CLOSED)
          s();
        else
          try {
            n.onclose = s, n.close();
          } catch {
            s();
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
      } catch (s) {
        return this.destroy(s);
      }
      typeof Ot != "function" && this._ws.bufferedAmount > Mi ? (this._debug("start backpressure: bufferedAmount %d", this._ws.bufferedAmount), this._cb = n) : n(null);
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
      typeof Ot != "function" && (this._interval = setInterval(() => this._onInterval(), 150), this._interval.unref && this._interval.unref()), this._debug("connect"), this.emit("connect");
    }
  }
  _handleMessage(e) {
    if (this.destroyed) return;
    let t = e.data;
    t instanceof ArrayBuffer && (t = Re.from(t)), this.push(t);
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
    if (!this._cb || !this._ws || this._ws.bufferedAmount > Mi)
      return;
    this._debug("ending backpressure: bufferedAmount %d", this._ws.bufferedAmount);
    const e = this._cb;
    this._cb = null, e(null);
  }
  _debug() {
    const e = [].slice.call(arguments);
    e[0] = "[" + this._id + "] " + e[0], eu.apply(null, e);
  }
};
os.WEBSOCKET_SUPPORT = !!At;
var nu = os;
const iu = ur;
let ou = class extends iu {
  constructor(e, t) {
    super(), this.client = e, this.announceUrl = t, this.interval = null, this.destroyed = !1;
  }
  setInterval(e) {
    e == null && (e = this.DEFAULT_ANNOUNCE_INTERVAL), clearInterval(this.interval), e && (this.interval = setInterval(() => {
      this.announce(this.client._defaultAnnounceOpts());
    }, e), this.interval.unref && this.interval.unref());
  }
};
var su = ou;
const au = Qf, Oe = cr("bittorrent-tracker:websocket-tracker"), lu = ns, cu = En, fu = nu, uu = _t, Ve = xn, hu = su, Ne = {}, du = 10 * 1e3, pu = 60 * 60 * 1e3, yu = 5 * 60 * 1e3, gu = 50 * 1e3;
let Pn = class extends hu {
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
      this._generateOffers(n, (s) => {
        t.numwant = n, t.offers = s, this._send(t);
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
      info_hash: Array.isArray(e.infoHash) && e.infoHash.length > 0 ? e.infoHash.map((s) => s.toString("binary")) : e.infoHash && e.infoHash.toString("binary") || this.client._infoHashBinary
    };
    this._send(n);
  }
  destroy(e = Ni) {
    if (this.destroyed) return e(null);
    this.destroyed = !0, clearInterval(this.interval), clearTimeout(this.reconnectTimer);
    for (const a in this.peers) {
      const c = this.peers[a];
      clearTimeout(c.trackerTimeout), c.destroy();
    }
    if (this.peers = null, this.socket && (this.socket.removeListener("connect", this._onSocketConnectBound), this.socket.removeListener("data", this._onSocketDataBound), this.socket.removeListener("close", this._onSocketCloseBound), this.socket.removeListener("error", this._onSocketErrorBound), this.socket = null), this._onSocketConnectBound = null, this._onSocketErrorBound = null, this._onSocketDataBound = null, this._onSocketCloseBound = null, Ne[this.announceUrl] && (Ne[this.announceUrl].consumers -= 1), Ne[this.announceUrl].consumers > 0) return e();
    let t = Ne[this.announceUrl];
    delete Ne[this.announceUrl], t.on("error", Ni), t.once("close", e);
    let n;
    if (!this.expectingResponse) return s();
    n = setTimeout(s, Ve.DESTROY_TIMEOUT), t.once("data", s);
    function s() {
      n && (clearTimeout(n), n = null), t.removeListener("data", s), t.destroy(), t = null;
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
    }, this.socket = Ne[this.announceUrl], this.socket)
      Ne[this.announceUrl].consumers += 1, this.socket.connected && this._onSocketConnectBound();
    else {
      const e = new URL(this.announceUrl);
      let t;
      this.client._proxyOpts && (t = e.protocol === "wss:" ? this.client._proxyOpts.httpsAgent : this.client._proxyOpts.httpAgent, !t && this.client._proxyOpts.socksProxy && (t = new uu.Agent(au(this.client._proxyOpts.socksProxy), e.protocol === "wss:"))), this.socket = Ne[this.announceUrl] = new fu({ url: this.announceUrl, agent: t }), this.socket.consumers = 1, this.socket.once("connect", this._onSocketConnectBound);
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
        Ve.binaryToHex(e.info_hash),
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
    const s = e.interval || e["min interval"];
    s && this.setInterval(s * 1e3);
    const a = e["tracker id"];
    if (a && (this._trackerId = a), e.complete != null) {
      const p = Object.assign({}, e, {
        announce: this.announceUrl,
        infoHash: Ve.binaryToHex(e.info_hash)
      });
      this.client.emit("update", p);
    }
    let c;
    if (e.offer && e.peer_id && (Oe("creating peer (from remote offer)"), c = this._createPeer(), c.id = Ve.binaryToHex(e.peer_id), c.once("signal", (p) => {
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
      const p = Ve.binaryToHex(e.offer_id);
      c = this.peers[p], c ? (c.id = Ve.binaryToHex(e.peer_id), this.client.emit("peer", c), c.signal(e.answer), clearTimeout(c.trackerTimeout), c.trackerTimeout = null, delete this.peers[p]) : Oe(`got unexpected answer: ${JSON.stringify(e.answer)}`);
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
      const s = Object.assign(e[n], {
        announce: this.announceUrl,
        infoHash: Ve.binaryToHex(n)
      });
      this.client.emit("scrape", s);
    });
  }
  _onSocketClose() {
    this.destroyed || (this.destroy(), this._startReconnectTimer());
  }
  _onSocketError(e) {
    this.destroyed || (this.destroy(), this.client.emit("warning", e), this._startReconnectTimer());
  }
  _startReconnectTimer() {
    const e = Math.floor(Math.random() * yu) + Math.min(Math.pow(2, this.retries) * du, pu);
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
    const n = this, s = [];
    Oe("generating %s offers", e);
    for (let p = 0; p < e; ++p)
      a();
    c();
    function a() {
      const p = cu(20).toString("hex");
      Oe("creating peer (from _generateOffers)");
      const d = n.peers[p] = n._createPeer({ initiator: !0 });
      d.once("signal", (g) => {
        s.push({
          offer: g,
          offer_id: Ve.hexToBinary(p)
        }), c();
      }), d.trackerTimeout = setTimeout(() => {
        Oe("tracker timeout: destroying peer"), d.trackerTimeout = null, delete n.peers[p], d.destroy();
      }, gu), d.trackerTimeout.unref && d.trackerTimeout.unref();
    }
    function c() {
      s.length === e && (Oe("generated %s offers", e), t(s));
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
    return n.once("error", s), n.once("connect", a), n;
    function s(c) {
      t.client.emit("warning", new Error(`Connection error: ${c.message}`)), n.destroy();
    }
    function a() {
      n.removeListener("error", s), n.removeListener("connect", a);
    }
  }
};
Pn.prototype.DEFAULT_ANNOUNCE_INTERVAL = 30 * 1e3;
Pn._socketPool = Ne;
function Ni() {
}
var wu = Pn;
const Ye = cr("bittorrent-tracker:client"), _u = ur, mu = Ta, bu = Oa, Eu = ns, vu = hr, Di = xn, Ui = _t, ji = _t, Su = wu;
let gn = class extends _u {
  constructor(e = {}) {
    if (super(), !e.peerId) throw new Error("Option `peerId` is required");
    if (!e.infoHash) throw new Error("Option `infoHash` is required");
    if (!e.announce) throw new Error("Option `announce` is required");
    if (!ee.browser && !e.port) throw new Error("Option `port` is required");
    this.peerId = typeof e.peerId == "string" ? e.peerId : e.peerId.toString("hex"), this._peerIdBuffer = Re.from(this.peerId, "hex"), this._peerIdBinary = this._peerIdBuffer.toString("binary"), this.infoHash = typeof e.infoHash == "string" ? e.infoHash.toLowerCase() : e.infoHash.toString("hex"), this._infoHashBuffer = Re.from(this.infoHash, "hex"), this._infoHashBinary = this._infoHashBuffer.toString("binary"), Ye("new client %s", this.infoHash), this.destroyed = !1, this._port = e.port, this._getAnnounceOpts = e.getAnnounceOpts, this._rtcConfig = e.rtcConfig, this._userAgent = e.userAgent, this._proxyOpts = e.proxyOpts, this._wrtc = typeof e.wrtc == "function" ? e.wrtc() : e.wrtc;
    let t = typeof e.announce == "string" ? [e.announce] : e.announce == null ? [] : e.announce;
    t = t.map((a) => (a = a.toString(), a[a.length - 1] === "/" && (a = a.substring(0, a.length - 1)), a)), t = Array.from(new Set(t));
    const n = this._wrtc !== !1 && (!!this._wrtc || Eu.WEBRTC_SUPPORT), s = (a) => {
      vu(() => {
        this.emit("warning", a);
      });
    };
    this._trackers = t.map((a) => {
      let c;
      try {
        c = Di.parseUrl(a);
      } catch {
        return s(new Error(`Invalid tracker URL: ${a}`)), null;
      }
      const p = c.port;
      if (p < 0 || p > 65535)
        return s(new Error(`Invalid tracker port: ${a}`)), null;
      const d = c.protocol;
      return (d === "http:" || d === "https:") && typeof Ui == "function" ? new Ui(this, a) : d === "udp:" && typeof ji == "function" ? new ji(this, a) : (d === "ws:" || d === "wss:") && n ? d === "ws:" && typeof window < "u" && window.location.protocol === "https:" ? (s(new Error(`Unsupported tracker protocol: ${a}`)), null) : new Su(this, a) : (s(new Error(`Unsupported tracker protocol: ${a}`)), null);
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
    e = this._defaultAnnounceOpts(e), e.event = "started", Ye("send `start` %o", e), this._announce(e), this._trackers.forEach((t) => {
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
    e = this._defaultAnnounceOpts(e), e.event = "stopped", Ye("send `stop` %o", e), this._announce(e);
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
    e || (e = {}), e = this._defaultAnnounceOpts(e), e.event = "completed", Ye("send `complete` %o", e), this._announce(e);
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
    e = this._defaultAnnounceOpts(e), e.event && delete e.event, Ye("send `update` %o", e), this._announce(e);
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
    Ye("send `scrape`"), e || (e = {}), this._trackers.forEach((t) => {
      t.scrape(e);
    });
  }
  setInterval(e) {
    Ye("setInterval %d", e), this._trackers.forEach((t) => {
      t.setInterval(e);
    });
  }
  destroy(e) {
    if (this.destroyed) return;
    this.destroyed = !0, Ye("destroy");
    const t = this._trackers.map((n) => (s) => {
      n.destroy(s);
    });
    bu(t, e), this._trackers = [], this._getAnnounceOpts = null;
  }
  _defaultAnnounceOpts(e = {}) {
    return e.numwant == null && (e.numwant = Di.DEFAULT_ANNOUNCE_PEERS), e.uploaded == null && (e.uploaded = 0), e.downloaded == null && (e.downloaded = 0), this._getAnnounceOpts && (e = Object.assign({}, e, this._getAnnounceOpts())), e;
  }
};
gn.scrape = (r, e) => {
  if (e = mu(e), !r.infoHash) throw new Error("Option `infoHash` is required");
  if (!r.announce) throw new Error("Option `announce` is required");
  const t = Object.assign({}, r, {
    infoHash: Array.isArray(r.infoHash) ? r.infoHash[0] : r.infoHash,
    peerId: Re.from("01234567890123456789"),
    // dummy value
    port: 6881
    // dummy value
  }), n = new gn(t);
  n.once("error", e), n.once("warning", e);
  let s = Array.isArray(r.infoHash) ? r.infoHash.length : 1;
  const a = {};
  return n.on("scrape", (c) => {
    if (s -= 1, a[c.infoHash] = c, s === 0) {
      n.destroy();
      const p = Object.keys(a);
      p.length === 1 ? e(null, a[p[0]]) : e(null, a);
    }
  }), r.infoHash = Array.isArray(r.infoHash) ? r.infoHash.map((c) => Re.from(c, "hex")) : Re.from(r.infoHash, "hex"), n.scrape({ infoHash: r.infoHash }), n;
};
var Au = gn;
/*! bittorrent-tracker. MIT License. WebTorrent LLC <https://webtorrent.io/opensource> */
const ss = Au, Ru = _t;
lr.exports = ss;
lr.exports.Client = ss;
lr.exports.Server = Ru;
var Tu = lr.exports;
const Ou = /* @__PURE__ */ io(Tu), vt = _n("tracker"), $i = (r) => {
  if (r instanceof G) return r;
  const e = new G("TRACKER_FAILED", r && r.message ? r.message : String(r));
  return e.cause = r, e;
};
function Cu(r, e, t) {
  const n = new Ou({
    infoHash: e,
    peerId: t,
    announce: r.opts.trackers,
    wrtc: r.opts.wrtc,
    rtcConfig: r.opts.rtcConfig,
    port: 6881
  });
  return Iu(r, n), n.start(), n;
}
function Iu(r, e) {
  e.on("error", (n) => {
    vt("erro: %s", n && n.message), r.emit("error", $i(n));
  }), e.on("warning", (n) => {
    vt("aviso: %s", n && n.message), r.emit("trackerwarning", $i(n));
  });
  const t = /* @__PURE__ */ new Set();
  e.on("update", (n) => {
    !n || !n.announce || (vt("update de %s: %d seeders, %d leechers", n.announce, n.complete, n.incomplete), !t.has(n.announce) && (t.add(n.announce), r.emit("trackerconnect", n.announce)));
  }), e.on("peer", (n) => {
    const s = n.id && r.peers.get(n.id);
    if (s && s.isAlive()) {
      vt("peer %s já conectado, descartando oferta", ct(n.id)), n.destroy();
      return;
    }
    vt("novo peer %s", ct(n.id)), new r.PeerHandle(r, n);
  });
}
const Hi = _n("core"), Wi = 1024, qi = 2e3, zr = 3e4, xu = 2e3;
function Pu(r) {
  const e = (n) => Number.isSafeInteger(n) && n > 0;
  if (!e(r.chunkSize) || r.chunkSize < Wi || r.chunkSize > Xr)
    throw new RangeError(`chunkSize must be an integer between ${Wi} and ${Xr}`);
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
  if (r.secret !== void 0 && r.secret !== null) {
    if (typeof r.secret != "string" || r.secret.length === 0)
      throw new TypeError("secret must be a non-empty string");
    if (!r.cryptoAdapter || typeof r.cryptoAdapter.hmacSha256 != "function")
      throw new TypeError("secret requires a cryptoAdapter with hmacSha256");
  }
}
let Fu = class extends It {
  constructor(e = {}) {
    super(), this.opts = {
      trackers: ["wss://tracker.openwebtorrent.com", "wss://tracker.webtorrent.dev"],
      chunkSize: 16 * 1024,
      maxMessageSize: 16 * 1024 * 1024,
      heartbeatInterval: 5e3,
      // PING a cada 5 s (0 desliga o heartbeat)
      heartbeatTimeout: 15e3,
      // sem nenhum frame do peer por 15 s: conexão morta
      ...e,
      fileOptions: {
        verifyHash: !0,
        // padrão de sendFile({ hash }) e verificação no receptor
        maxFileSize: 1 / 0,
        // ofertas maiores são rejeitadas automaticamente
        ...e.fileOptions
      }
    }, Pu(this.opts), this.id = this.randomHex(20), this.peers = /* @__PURE__ */ new Map(), this.client = null, this.PeerHandle = fa, this._announceTimer = null, this._announceDelay = qi, this._startTimer = null, this._startFinish = null, this._infoHash = null, this.destroyed = !1, this.onListenerError = (t, n) => this._reportListenerError(t, n);
  }
  // Hex aleatório criptográfico (peerId, nonces do handshake).
  randomHex(e) {
    const t = this.opts.cryptoAdapter;
    return Xi(e, t && t.randomBytes ? t.randomBytes : null);
  }
  _reportListenerError(e, t) {
    if (t === "error" || this.listenerCount("error") === 0) {
      Ki(e);
      return;
    }
    const n = new G("LISTENER", `Listener for "${t}" threw: ${e && e.message ? e.message : e}`);
    n.cause = e, n.event = t, this.emit("error", n);
  }
  // Troca a sala. Se a instância já foi iniciada, re-anuncia na nova sala
  // (o mesmo que chamar start() de novo); as conexões existentes são mantidas.
  setIdentifier(e) {
    return this.opts.identifier === e ? Promise.resolve() : (this.opts.identifier = e, this.client && !this.destroyed ? this.start() : Promise.resolve());
  }
  async start() {
    if (this.destroyed) throw new G("PEER_CLOSED", "Instance destroyed");
    if (!this.opts.identifier) throw new Error("Identifier required");
    const e = this.opts.cryptoAdapter, t = this.opts.secret ? (await e.hmacSha256(this.opts.secret, "peerlink-room|" + this.opts.identifier)).slice(0, 40) : await e.sha1(this.opts.identifier);
    if (this.destroyed) throw new G("PEER_CLOSED", "Instance destroyed");
    if (this._finishStart(), this.client)
      try {
        this.client.destroy();
      } catch {
      }
    return this._infoHash = t, Hi("start: infoHash %s, trackers %o", t.slice(0, 8), this.opts.trackers), new Promise((n) => {
      this.client = Cu(this, t, this.id), this._startFinish = n, this.client.once("update", () => this._finishStart()), this._startTimer = Tt(setTimeout(() => this._finishStart(), 1500)), this._kickAnnounce();
    });
  }
  _finishStart() {
    clearTimeout(this._startTimer), this._startTimer = null;
    const e = this._startFinish;
    this._startFinish = null, e && e();
  }
  // (Re)inicia o backoff de anúncios. Só agenda enquanto não houver peers.
  _kickAnnounce() {
    this._announceDelay = qi, clearTimeout(this._announceTimer), this._announceTimer = null, this._scheduleAnnounce();
  }
  _scheduleAnnounce() {
    if (this.destroyed || !this.client || this.peers.size > 0) return;
    const e = this._announceDelay;
    this._announceTimer = Tt(setTimeout(() => {
      if (this._announceTimer = null, !(this.destroyed || !this.client || this.peers.size > 0)) {
        Hi("announce (sem peers), próximo em até %d ms", Math.min(e * 2, zr));
        try {
          this.client.update();
        } catch {
        }
        e >= zr || (this._announceDelay = Math.min(e * 2, zr), this._scheduleAnnounce());
      }
    }, e));
  }
  // Chamado pelo PeerHandle quando um peer anunciado é removido.
  _onPeerRemoved() {
    this.peers.size === 0 && !this.destroyed && this._kickAnnounce();
  }
  destroy() {
    this.destroyed = !0, this._finishStart(), clearTimeout(this._announceTimer), this._announceTimer = null;
    const e = Array.from(this.peers.values());
    for (const t of e)
      try {
        t.close();
      } catch {
      }
    if (this.peers.clear(), this.client) {
      try {
        this.client.destroy();
      } catch {
      }
      this.client = null;
    }
    this.removeAllListeners();
  }
  // Pede mais peers ao tracker agora. Resolve com o mapa de peers quando o
  // tracker responder (ou após REQUEST_PEERS_TIMEOUT). As conexões novas
  // continuam chegando depois, via 'peerconnect'.
  requestMorePeers() {
    return new Promise((e) => {
      const t = this.client;
      if (!t || this.destroyed) return e(this.peers);
      let n = null;
      const s = () => {
        clearTimeout(n), t.removeListener ? t.removeListener("update", s) : t.off("update", s), e(this.peers);
      };
      t.on("update", s), n = Tt(setTimeout(s, xu));
      try {
        t.update();
      } catch {
        s();
      }
      this._kickAnnounce();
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
const Vr = (r) => Rt(new Uint8Array(r)), Yr = () => globalThis.crypto && globalThis.crypto.subtle || null, Bu = (r) => {
  if (r !== "sha256") throw new Error(`Unsupported hash algorithm: ${r}`);
  const e = Kr.create();
  return {
    update(t) {
      return e.update(t), this;
    },
    digest(t) {
      const n = e.digest();
      return t === "hex" ? Rt(n) : n;
    }
  };
}, Lu = {
  sha1: async (r) => {
    const e = Yr();
    return e ? Vr(await e.digest("SHA-1", ot(r))) : Rt(Cs(ot(r)));
  },
  sha256: async (r) => {
    const e = Yr();
    return e ? Vr(await e.digest("SHA-256", r)) : Rt(Kr(r));
  },
  // HMAC-SHA256(key, message) em hex; key e message são strings.
  hmacSha256: async (r, e) => {
    const t = Yr();
    if (t) {
      const n = await t.importKey("raw", ot(r), { name: "HMAC", hash: "SHA-256" }, !1, ["sign"]);
      return Vr(await t.sign("HMAC", n, ot(e)));
    }
    return Rt(Is(Kr, ot(r), ot(e)));
  },
  createHash: Bu
};
class Hu extends Fu {
  constructor(e = {}) {
    super({
      ...e,
      env: "browser",
      wrtc: void 0,
      // uses native WebRTC
      cryptoAdapter: Lu
    });
  }
}
export {
  G as PeerlinkError,
  Hu as default
};
