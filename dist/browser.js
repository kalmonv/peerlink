var fs = Object.defineProperty;
var us = (r, e, t) => e in r ? fs(r, e, { enumerable: !0, configurable: !0, writable: !0, value: t }) : r[e] = t;
var oe = (r, e, t) => us(r, typeof e != "symbol" ? e + "" : e, t);
const hs = (r) => r / 4294967296 | 0, ds = (r) => r >>> 0;
function ps(r, e, t, n) {
  const s = hs(t), a = ds(t);
  r.setUint32(e, n ? a : s, n), r.setUint32(e + 4, n ? s : a, n);
}
function Ln(r) {
  return r instanceof Uint8Array || ArrayBuffer.isView(r) && r.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in r && r.BYTES_PER_ELEMENT === 1;
}
const Jr = (r) => r ? `"${r}" ` : "";
function kn(r, e = "") {
  if (typeof r != "number")
    throw new TypeError(Jr(e) + "expected number, got " + typeof r);
  if (!Number.isSafeInteger(r) || r < 0)
    throw new RangeError(Jr(e) + "expected integer >= 0, got " + r);
  return r;
}
function ar(r, e, t = "") {
  if (Ln(r) && e === void 0)
    return r;
  const n = Ln(r), s = "", a = n ? `length=${r.length}` : `type=${typeof r}`, l = Jr(t) + "expected Uint8Array" + s + ", got " + a;
  throw n ? new RangeError(l) : new TypeError(l);
}
function ys(r) {
  if (typeof r != "function" || typeof r.create != "function")
    throw new TypeError("expected hash wrapped by utils.createHasher");
  if (kn(r.outputLen), kn(r.blockLen), r.outputLen < 1 || r.blockLen < 1)
    throw new Error("hash blockLen / outputLen must be >= 1");
}
const gs = (r, e) => {
  if (r === null || typeof r != "object" || Array.isArray(r))
    throw new TypeError((e === "object" ? "" : `"${e}" `) + "expected object, got type=" + typeof r);
}, Mn = (r, e) => {
  gs(r, e);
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
function Hi(r, e) {
  ar(r, void 0, "output");
  const t = e.outputLen;
  if (!(r.length >= t))
    throw new RangeError('"output" expected length >= ' + t);
}
function pt(...r) {
  for (let e = 0; e < r.length; e++)
    r[e].fill(0);
}
function Sr(r) {
  return new DataView(r.buffer, r.byteOffset, r.byteLength);
}
function Fe(r, e) {
  return r << 32 - e | r >>> e;
}
function Ar(r, e) {
  return r << e | r >>> 32 - e >>> 0;
}
const ws = /* @ts-ignore */ typeof Uint8Array.from([]).toHex == "function" && typeof Uint8Array.fromHex == "function", _s = /* @__PURE__ */ Array.from({ length: 256 }, (r, e) => e.toString(16).padStart(2, "0"));
function Tt(r) {
  if (ar(r), ws)
    return r.toHex();
  let e = "";
  for (let t = 0; t < r.length; t++)
    e += _s[r[t]];
  return e;
}
function ot(r) {
  if (typeof r != "string")
    throw new TypeError("string expected");
  const e = new TextEncoder().encode(r);
  try {
    return new Uint8Array(e);
  } finally {
    pt(e);
  }
}
function ms(r, e, t = "opts") {
  return Mn(r, "defaults"), e !== void 0 && Mn(e, t), Object.assign(/* @__PURE__ */ Object.create(null), r, e);
}
function Wi(r, e = {}) {
  if (typeof r != "function")
    throw new TypeError('"hashCons" expected function, got type=' + typeof r);
  e = ms({}, e, "info");
  const t = (s, a) => r(a).update(s).digest(), n = r(void 0);
  return t.outputLen = n.outputLen, t.blockLen = n.blockLen, t.canXOF = n.canXOF, t.create = (s) => r(s), Object.assign(t, e), Object.freeze(t);
}
const bs = (r) => ({
  // Current NIST hashAlgs suffixes used here fit in one DER subidentifier octet.
  // Larger suffix values would need base-128 OID encoding and a different length byte.
  oid: Uint8Array.from([6, 9, 96, 134, 72, 1, 101, 3, 4, 2, r])
});
function qi(r, e, t) {
  return r & e ^ ~r & t;
}
function Gi(r, e, t) {
  return r & e ^ r & t ^ e & t;
}
class zi {
  constructor(e, t, n, s) {
    oe(this, "blockLen");
    oe(this, "outputLen");
    oe(this, "canXOF", !1);
    oe(this, "padOffset");
    oe(this, "isLE");
    // For partial updates less than block size
    oe(this, "buffer");
    oe(this, "view");
    oe(this, "finished", !1);
    oe(this, "length", 0);
    oe(this, "pos", 0);
    oe(this, "destroyed", !1);
    this.blockLen = e, this.outputLen = t, this.padOffset = n, this.isLE = s, this.buffer = new Uint8Array(e), this.view = Sr(this.buffer);
  }
  update(e) {
    er(this), ar(e);
    const { view: t, buffer: n, blockLen: s } = this, a = e.length;
    let l = !1;
    for (let p = 0; p < a; ) {
      const d = Math.min(s - this.pos, a - p);
      if (d === s) {
        const y = Sr(e);
        for (; s <= a - p; p += s)
          this.process(y, p);
        l = !0;
        continue;
      }
      n.set(p === 0 && d === a ? e : e.subarray(p, p + d), this.pos), this.pos += d, p += d, this.pos === s && (this.process(t, 0), this.pos = 0, l = !0);
    }
    return this.length += e.length, l && this.roundClean(), this;
  }
  digestInto(e) {
    er(this), Hi(e, this), this.finished = !0;
    const { buffer: t, view: n, blockLen: s, isLE: a } = this;
    let { pos: l } = this;
    t[l++] = 128, t.fill(0, l), this.padOffset > s - l && (this.process(n, 0), t.fill(0)), ps(n, s - 8, this.length * 8, a), this.process(n, 0), this.roundClean();
    const p = e === t ? n : Sr(e), d = this.outputLen, y = d / 4, w = this.get();
    if (d % 4 || y > w.length)
      throw new Error("invalid outputLen");
    for (let A = 0; A < y; A++)
      p.setUint32(4 * A, w[A], a);
  }
  digest() {
    const { buffer: e, outputLen: t } = this;
    this.digestInto(e);
    const n = e.slice(0, t);
    return this.destroy(), n;
  }
  _cloneIntoMeta(e) {
    const { buffer: t, length: n, finished: s, destroyed: a, pos: l } = this;
    return e.destroyed = a, e.finished = s, e.length = n, e.pos = l, l && e.buffer.set(t), e;
  }
  clone() {
    return this._cloneInto();
  }
}
const Es = /* @__PURE__ */ Uint32Array.from([
  1779033703,
  3144134277,
  1013904242,
  2773480762,
  1359893119,
  2600822924,
  528734635,
  1541459225
]), vs = /* @__PURE__ */ Uint32Array.from([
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
]), We = /* @__PURE__ */ new Uint32Array(64);
class Ss extends zi {
  constructor(t, n) {
    super(64, t, 8, !1);
    // We cannot use array here since array allows indexing by variable
    // which means optimizer/compiler cannot use registers.
    // Numeric initializers matter: starting the fields as `undefined` changes
    // V8's field representation and makes sha256 3x slower (measured).
    oe(this, "A", 0);
    oe(this, "B", 0);
    oe(this, "C", 0);
    oe(this, "D", 0);
    oe(this, "E", 0);
    oe(this, "F", 0);
    oe(this, "G", 0);
    oe(this, "H", 0);
    this.A = n[0] | 0, this.B = n[1] | 0, this.C = n[2] | 0, this.D = n[3] | 0, this.E = n[4] | 0, this.F = n[5] | 0, this.G = n[6] | 0, this.H = n[7] | 0;
  }
  get() {
    const { A: t, B: n, C: s, D: a, E: l, F: p, G: d, H: y } = this;
    return [t, n, s, a, l, p, d, y];
  }
  // prettier-ignore
  set(t, n, s, a, l, p, d, y) {
    this.A = t | 0, this.B = n | 0, this.C = s | 0, this.D = a | 0, this.E = l | 0, this.F = p | 0, this.G = d | 0, this.H = y | 0;
  }
  _cloneInto(t) {
    return (t || (t = new this.constructor())).set(...this.get()), this._cloneIntoMeta(t);
  }
  process(t, n) {
    for (let C = 0; C < 16; C++, n += 4)
      We[C] = t.getUint32(n, !1);
    for (let C = 16; C < 64; C++) {
      const N = We[C - 15], x = We[C - 2], U = Fe(N, 7) ^ Fe(N, 18) ^ N >>> 3, M = Fe(x, 17) ^ Fe(x, 19) ^ x >>> 10;
      We[C] = M + We[C - 7] + U + We[C - 16] | 0;
    }
    let { A: s, B: a, C: l, D: p, E: d, F: y, G: w, H: A } = this;
    for (let C = 0; C < 64; C++) {
      const N = Fe(d, 6) ^ Fe(d, 11) ^ Fe(d, 25), x = A + N + qi(d, y, w) + vs[C] + We[C] | 0, M = (Fe(s, 2) ^ Fe(s, 13) ^ Fe(s, 22)) + Gi(s, a, l) | 0;
      A = w, w = y, y = d, d = p + x | 0, p = l, l = a, a = s, s = x + M | 0;
    }
    s = s + this.A | 0, a = a + this.B | 0, l = l + this.C | 0, p = p + this.D | 0, d = d + this.E | 0, y = y + this.F | 0, w = w + this.G | 0, A = A + this.H | 0, this.set(s, a, l, p, d, y, w, A);
  }
  roundClean() {
    pt(We);
  }
  destroy() {
    this.destroyed = !0, this.set(0, 0, 0, 0, 0, 0, 0, 0), pt(this.buffer);
  }
}
class As extends Ss {
  constructor() {
    super(32, Es);
  }
}
const Kr = /* @__PURE__ */ Wi(
  () => new As(),
  /* @__PURE__ */ bs(1)
), Et = /* @__PURE__ */ Uint32Array.from([
  1732584193,
  4023233417,
  2562383102,
  271733878,
  3285377520
]), qe = /* @__PURE__ */ new Uint32Array(80);
class Rs extends zi {
  constructor() {
    super(64, 20, 8, !1);
    oe(this, "A", Et[0] | 0);
    oe(this, "B", Et[1] | 0);
    oe(this, "C", Et[2] | 0);
    oe(this, "D", Et[3] | 0);
    oe(this, "E", Et[4] | 0);
  }
  get() {
    const { A: t, B: n, C: s, D: a, E: l } = this;
    return [t, n, s, a, l];
  }
  set(t, n, s, a, l) {
    this.A = t | 0, this.B = n | 0, this.C = s | 0, this.D = a | 0, this.E = l | 0;
  }
  _cloneInto(t) {
    return (t || (t = new this.constructor())).set(...this.get()), this._cloneIntoMeta(t);
  }
  process(t, n) {
    for (let y = 0; y < 16; y++, n += 4)
      qe[y] = t.getUint32(n, !1);
    for (let y = 16; y < 80; y++)
      qe[y] = Ar(qe[y - 3] ^ qe[y - 8] ^ qe[y - 14] ^ qe[y - 16], 1);
    let { A: s, B: a, C: l, D: p, E: d } = this;
    for (let y = 0; y < 80; y++) {
      let w, A;
      y < 20 ? (w = qi(a, l, p), A = 1518500249) : y < 40 ? (w = a ^ l ^ p, A = 1859775393) : y < 60 ? (w = Gi(a, l, p), A = 2400959708) : (w = a ^ l ^ p, A = 3395469782);
      const C = Ar(s, 5) + w + d + A + qe[y] | 0;
      d = p, p = l, l = Ar(a, 30), a = s, s = C;
    }
    s = s + this.A | 0, a = a + this.B | 0, l = l + this.C | 0, p = p + this.D | 0, d = d + this.E | 0, this.set(s, a, l, p, d);
  }
  roundClean() {
    pt(qe);
  }
  destroy() {
    this.destroyed = !0, this.set(0, 0, 0, 0, 0), pt(this.buffer);
  }
}
const Ts = /* @__PURE__ */ Wi(() => new Rs());
class Nn {
  constructor(e, t) {
    oe(this, "oHash");
    oe(this, "iHash");
    oe(this, "blockLen");
    oe(this, "outputLen");
    oe(this, "canXOF", !1);
    oe(this, "finished", !1);
    oe(this, "destroyed", !1);
    if (ys(e), ar(t, void 0, "key"), this.iHash = e.create(), typeof this.iHash.update != "function")
      throw new Error("expected Hash instance");
    this.blockLen = this.iHash.blockLen, this.outputLen = this.iHash.outputLen;
    const n = this.blockLen, s = new Uint8Array(n);
    s.set(t.length > n ? e.create().update(t).digest() : t);
    for (let a = 0; a < s.length; a++)
      s[a] ^= 54;
    this.iHash.update(s), this.oHash = e.create();
    for (let a = 0; a < s.length; a++)
      s[a] ^= 106;
    this.oHash.update(s), pt(s);
  }
  update(e) {
    return er(this), this.iHash.update(e), this;
  }
  digestInto(e) {
    er(this), Hi(e, this), this.finished = !0;
    const t = e.subarray(0, this.outputLen);
    this.iHash.digestInto(t), this.oHash.update(t), this.oHash.digestInto(t), this.destroy();
  }
  digest() {
    const e = new Uint8Array(this.oHash.outputLen);
    return this.digestInto(e), e;
  }
  _cloneInto(e) {
    e || (e = Object.create(Object.getPrototypeOf(this), {}));
    const { oHash: t, iHash: n, finished: s, destroyed: a, blockLen: l, outputLen: p, canXOF: d } = this;
    return e = e, e.finished = s, e.destroyed = a, e.blockLen = l, e.outputLen = p, e.canXOF = d, e.oHash = t._cloneInto(e.oHash), e.iHash = n._cloneInto(e.iHash), e;
  }
  clone() {
    return this._cloneInto();
  }
  destroy() {
    this.destroyed = !0, this.oHash.destroy(), this.iHash.destroy();
  }
}
const Os = /* @__PURE__ */ (() => {
  const r = (e, t, n) => new Nn(e, t).update(n).digest();
  return r.create = (e, t) => new Nn(e, t), r;
})(), Vi = (r) => {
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
          a && typeof a.then == "function" && a.then(void 0, (l) => this._listenerFailed(l, e));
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
    Vi(e);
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
}, Wt = 2, Dn = 2, tr = { NONE: 0, FIN: 1 }, xt = 9, Xr = 64 * 1024;
function Cs(r, e, t, n, s) {
  const a = new Uint8Array(xt + (s ? s.length : 0)), l = new DataView(a.buffer, a.byteOffset, a.byteLength);
  return l.setUint8(0, r), l.setUint8(1, e), l.setUint32(2, t, !1), l.setUint8(6, n >> 16 & 255), l.setUint8(7, n >> 8 & 255), l.setUint8(8, n & 255), s && a.set(s, xt), a;
}
function Is(r) {
  if (r.length < xt) return null;
  const e = new DataView(r.buffer, r.byteOffset, r.byteLength), t = e.getUint8(0), n = e.getUint8(1), s = e.getUint32(2, !1), a = e.getUint8(6) << 16 | e.getUint8(7) << 8 | e.getUint8(8), l = r.subarray(xt);
  return { type: t, flags: n, channelId: s, seq: a, payload: l };
}
class z extends Error {
  constructor(e, t) {
    super(t || e), this.name = "PeerlinkError", this.code = e;
  }
}
class xs extends It {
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
      if (this.peer.closed) throw new z("PEER_CLOSED", "Peer closed");
      if (!this.credits.has(e)) throw new z("ABORTED", `Channel ${e} is closed`);
      if (this.credits.get(e) >= t) break;
      await new Promise((n, s) => {
        const a = () => {
          p(), n();
        }, l = () => {
          p(), s(new z("PEER_CLOSED", "Peer closed"));
        }, p = () => {
          this.off(`credit:${e}`, a), this.peer.off("close", l);
        };
        this.on(`credit:${e}`, a), this.peer.on("close", l);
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
      }, l = () => {
        p(), n();
      }, p = () => {
        clearInterval(s), e.removeEventListener("bufferedamountlow", a), this.peer.off("close", l);
      };
      e.addEventListener("bufferedamountlow", a), this.peer.on("close", l), s = setInterval(() => {
        (e.readyState !== "open" || e.bufferedAmount <= 64 * 1024) && (p(), n());
      }, 50);
    }));
  }
  sendCredits(e, t) {
    const n = new Uint8Array(4);
    new DataView(n.buffer, n.byteOffset).setUint32(0, t, !1), this.peer.sendRaw(V.CREDIT, 0, e, 0, n);
  }
  destroy() {
    this.credits.clear(), this.removeAllListeners();
  }
}
const Yi = (r = 20, e = null) => {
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
}, Fs = (r) => {
  const e = r.reduce((s, a) => s + a.length, 0), t = new Uint8Array(e);
  let n = 0;
  for (const s of r)
    t.set(s, n), n += s.length;
  return t;
}, Ji = (r) => new TextEncoder().encode(JSON.stringify(r)), Ps = (r) => JSON.parse(new TextDecoder().decode(r)), Zr = 64 * 1024, Ve = (r) => {
  const e = Ji(r);
  if (e.length > Zr)
    throw new z("TOO_LARGE", `Metadata too large: ${e.length} bytes (max ${Zr})`);
  return e;
}, Ye = (r) => {
  if (!r || r.length > Zr)
    throw new z("PROTOCOL", "Metadata payload missing or too large");
  return Ps(r);
}, Ki = 1024, Xi = /* @__PURE__ */ new Set(["ABORTED", "PROTOCOL", "TOO_LARGE", "HASH_MISMATCH"]), Te = (r, e) => {
  const t = { reason: String(r ?? "").slice(0, Ki) };
  return e && Xi.has(e) && (t.code = e), Ve(t);
}, cr = (r, e) => {
  let t = null;
  try {
    t = Ye(r);
  } catch {
  }
  const n = t && t.reason;
  return {
    reason: typeof n == "string" && n ? n.slice(0, Ki) : e,
    code: t && Xi.has(t.code) ? t.code : "ABORTED"
  };
}, Bs = (r, e) => cr(r, e).reason, Ot = (r) => (r && typeof r.unref == "function" && r.unref(), r), Je = () => globalThis.performance && typeof performance.now == "function" ? performance.now() : Date.now(), Ls = (r, e) => {
  if (typeof r != "string" || typeof e != "string" || r.length !== e.length) return !1;
  let t = 0;
  for (let n = 0; n < r.length; n++) t |= r.charCodeAt(n) ^ e.charCodeAt(n);
  return t === 0;
}, Zi = (r) => Number.isSafeInteger(r) && r >= 0, ks = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i, jn = 255, Ms = (r) => {
  let e = String(r ?? "").replace(/^.*[\\/]/, "");
  if (e = e.replace(/[\x00-\x1f\x7f<>:"|?*]/g, "_"), e = e.replace(/^[.\s]+|[.\s]+$/g, ""), ks.test(e) && (e = "_" + e), e.length > jn) {
    const t = (e.match(/\.[^.]{1,16}$/) || [""])[0];
    e = e.slice(0, jn - t.length) + t;
  }
  return e || "file";
}, Ut = (r) => (r.catch(() => {
}), r);
class Ns {
  constructor(e) {
    this.peer = e, this.inFlight = /* @__PURE__ */ new Map(), this.recvBuffers = /* @__PURE__ */ new Map(), this.discarded = /* @__PURE__ */ new Set(), this.outgoing = /* @__PURE__ */ new Map(), this.lastReceivedId = null;
  }
  send(e, t = {}) {
    return Ut(this._send(V.MSG, e, null, t));
  }
  // Responde à última mensagem recebida deste peer (peer.respond do P2PT).
  // Sem mensagem recebida ainda, envia uma mensagem nova. Aguarda a resposta por padrão.
  respond(e, t = {}) {
    const n = { ...t, awaitReply: t.awaitReply !== !1 };
    return this.lastReceivedId === null ? Ut(this._send(V.MSG, e, null, n)) : Ut(this._send(V.MSG_REPLY, e, this.lastReceivedId, n));
  }
  async _send(e, t, n, s) {
    if (this.peer.closed) throw new z("PEER_CLOSED", "Peer is closed");
    const a = this.peer.nextChannelId();
    let l = null;
    s.awaitReply && (l = {}, l.promise = new Promise((y, w) => {
      l.resolve = y, l.reject = w;
    }), l.promise.catch(() => {
    }), this.inFlight.set(a, l));
    const p = { abortReason: null, abortCode: null, to: null };
    p.promise = new Promise((y, w) => {
      p.resolve = y, p.reject = w;
    }), p.promise.catch(() => {
    }), this.outgoing.set(a, p);
    try {
      await this._sendChunks(e, a, t, n, p);
    } catch (y) {
      throw this._settleDelivery(a, y), l && this._clearWaiter(a), y;
    }
    const d = this.peer.core.opts.messageTimeout || 3e4;
    return l ? (p.promise.catch((y) => {
      const w = this._clearWaiter(a);
      w && w.reject(y);
    }), this.inFlight.has(a) && (l.to = setTimeout(() => {
      this.inFlight.delete(a), this._settleDelivery(a, null, !0), l.reject(new z("TIMEOUT", "Message timed out waiting for reply"));
    }, d)), l.promise) : (this.outgoing.has(a) && (p.to = setTimeout(() => {
      this._settleDelivery(a, new z("TIMEOUT", "Message delivery not acknowledged"));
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
      reply: (s, a = {}) => Ut(this._send(V.MSG_REPLY, s, e, a))
    };
  }
  async _sendChunks(e, t, n, s, a) {
    let l, p;
    typeof n == "string" ? (l = new TextEncoder().encode(n), p = 0) : n instanceof Uint8Array ? (l = n, p = 2) : (l = Ji(n), p = 1);
    const d = this.peer.core.opts.maxMessageSize;
    if (l.length > d)
      throw new z("TOO_LARGE", `Message too large: ${l.length} bytes (maxMessageSize ${d}). Use sendFile or createStream.`);
    const y = this.peer.core.opts.chunkSize;
    this.peer.flow.open(t);
    try {
      await this._sendFrames(e, t, l, p, s, y);
    } catch (w) {
      throw a.abortReason !== null ? new z(a.abortCode, a.abortReason) : w;
    } finally {
      this.peer.flow.release(t);
    }
  }
  // ABORT do receptor para uma mensagem nossa (durante ou após o envio).
  handleAbort(e) {
    const t = this.outgoing.get(e.channelId);
    if (!t) return;
    const { reason: n, code: s } = cr(e.payload, "Message aborted by remote peer");
    t.abortReason = n, t.abortCode = s, this.peer.flow.release(e.channelId), this._settleDelivery(e.channelId, new z(s, n));
  }
  async _sendFrames(e, t, n, s, a, l) {
    let p = 0, d = 0;
    for (; p < n.length || d === 0; ) {
      if (this.peer.closed) throw new z("PEER_CLOSED", "Peer closed during transmission");
      const y = d === 0, w = y && a !== null;
      let A = Math.min(n.length - p, l - (y ? 1 : 0) - (w ? 4 : 0));
      A < 0 && (A = 0);
      const C = p + A >= n.length;
      let N = new Uint8Array(A + (y ? 1 : 0) + (w ? 4 : 0)), x = 0;
      w && (new DataView(N.buffer, N.byteOffset).setUint32(x, a, !1), x += 4), y && (N[x++] = s), N.set(n.subarray(p, p + A), x), await this.peer.flow.acquire(t, N.length), this.peer.sendRaw(e, C ? tr.FIN : 0, t, d++, N), p += A;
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
    const l = this.peer.core.opts.maxMessageSize + 5;
    if (a.bytes > l) {
      this.recvBuffers.delete(n), s || this.discarded.add(n), this.peer.sendRaw(V.ABORT, 0, n, 0, Te("Message exceeds maxMessageSize", "TOO_LARGE")), this.peer.core.emit("error", new z("TOO_LARGE", `Incoming message exceeds maxMessageSize (${l - 5} bytes)`));
      return;
    }
    if (this.peer.flow.sendCredits(n, e.payload.length), s) {
      this.recvBuffers.delete(n);
      const p = Fs(a.chunks);
      let d = 0, y = null;
      const w = (g) => {
        this.peer.sendRaw(V.ABORT, 0, n, 0, Te(g, "PROTOCOL")), this.peer.core.emit("error", new z("PROTOCOL", g));
      };
      if (p.length < (t ? 5 : 1)) return w("Truncated message");
      t && (y = new DataView(p.buffer, p.byteOffset).getUint32(d, !1), d += 4);
      const A = p[d++], C = p.subarray(d);
      let N = C;
      if (A === 0) N = new TextDecoder().decode(C);
      else if (A === 1)
        try {
          N = JSON.parse(new TextDecoder().decode(C));
        } catch {
          return w("Invalid JSON payload");
        }
      else if (A !== 2)
        return w(`Unknown message subtype ${A}`);
      this.peer.sendRaw(V.ACK, 0, n, 0);
      const x = this._makeMsg(n, N, y);
      this.lastReceivedId = n;
      const U = y !== null && this.peer._isLocalChannel(y), M = U ? this._clearWaiter(y) : null;
      U && this._settleDelivery(y, null), M ? M.resolve([this.peer, N, x]) : this.peer.core.emit("msg", this.peer, x);
    }
  }
  destroy() {
    for (const e of this.outgoing.values())
      clearTimeout(e.to), e.reject(new z("PEER_CLOSED", "Peer closed"));
    for (const e of this.inFlight.values())
      clearTimeout(e.to), e.reject(new z("PEER_CLOSED", "Peer closed"));
    this.inFlight.clear(), this.recvBuffers.clear(), this.discarded.clear(), this.outgoing.clear();
  }
}
function Qi(r, e, { onCancel: t, onOverflow: n } = {}) {
  const s = [];
  let a = 0, l = null, p = null, d = !1, y = !1;
  const w = () => {
    if (!p) return;
    const x = p;
    p = null, x();
  }, A = () => {
    const x = s.shift();
    a -= x.length, l.enqueue(x), r.flow.sendCredits(e, x.length);
  }, C = (x) => {
    if (!y) {
      y = !0, s.length = 0, a = 0;
      try {
        l.error(x);
      } catch {
      }
      w();
    }
  };
  return {
    readable: new ReadableStream({
      start(x) {
        l = x;
      },
      pull() {
        if (s.length > 0) return A();
        if (d) {
          y = !0, l.close();
          return;
        }
        return new Promise((x) => {
          p = x;
        });
      },
      cancel(x) {
        y || (y = !0, s.length = 0, a = 0, w(), t && t(x));
      }
    }, { highWaterMark: 0 }),
    push(x) {
      if (!(y || d)) {
        if (s.push(x), a += x.length, a > r.flow.initialWindow) {
          const U = new z("PROTOCOL", `Flow control violation on channel ${e}`);
          C(U), n && n(U);
          return;
        }
        p && (A(), w());
      }
    },
    // Fim dos dados: fecha o stream depois que a fila for consumida.
    end() {
      y || d || (d = !0, p && s.length === 0 && (y = !0, l.close(), w()));
    },
    error: C,
    get queuedBytes() {
      return a;
    }
  };
}
function Ds(r) {
  let e;
  try {
    e = Ye(r);
  } catch {
    return null;
  }
  return !e || typeof e != "object" || Array.isArray(e) || e.size !== null && !Zi(e.size) || e.name != null && typeof e.name != "string" || e.mime != null && (typeof e.mime != "string" || e.mime.length > 255) ? null : {
    name: e.name || "file",
    size: e.size,
    mime: e.mime || "application/octet-stream",
    hash: e.hash === !0
  };
}
class js {
  constructor(e) {
    this.peer = e, this.transfers = /* @__PURE__ */ new Map();
  }
  sendFile(e, t = {}) {
    if (this.peer.closed) throw new z("PEER_CLOSED", "Peer closed");
    if (t.size != null && !Zi(t.size))
      throw new RangeError("opts.size must be a non-negative integer");
    let n = t.name || "file", s = t.size ?? null, a = null;
    if (typeof Blob < "u" && e instanceof Blob)
      s = s ?? e.size, n = t.name || e.name || "file", a = () => e.stream();
    else if (typeof e == "string") {
      const v = this.peer.core.opts.fsAdapter;
      if (!v) throw new Error("fsAdapter not available for string path");
      s = s ?? v.statSync(e).size;
      const I = e.replace(/\\/g, "/").split("/").pop() || "file";
      n = t.name || I, a = () => v.createReadStream(e);
    } else if (e && typeof e == "object" && typeof e.pipe == "function") {
      const v = this.peer.core.opts.fsAdapter;
      if (v && v.fromNodeReadable)
        a = () => v.fromNodeReadable(e);
      else
        throw new Error("Node stream source requires fromNodeReadable in fsAdapter");
    } else if (e && typeof e.getReader == "function")
      a = () => e;
    else if (e instanceof Uint8Array) {
      const v = new Uint8Array(e.buffer, e.byteOffset, e.byteLength);
      s = s ?? v.length, a = () => new ReadableStream({
        start(I) {
          I.enqueue(v), I.close();
        }
      });
    } else
      throw new Error("Unsupported file source");
    const l = t.hash ?? this.peer.core.opts.fileOptions.verifyHash, p = Ve({
      name: String(n),
      size: s,
      mime: String(t.mime || "application/octet-stream"),
      hash: !!l
    }), d = this.peer.nextChannelId(), y = new It();
    y.onListenerError = this.peer.core.onListenerError, y.id = d;
    let w = !1, A = null, C = !1, N = !1, x = !1, U = null, M = null, g = null;
    const b = (v) => {
      if (!(N || w)) {
        if (w = !0, A = v, M)
          try {
            M.cancel(v.message);
          } catch {
          }
        C && !x ? this.peer.flow.release(d) : g(v);
      }
    };
    return y.cancel = (v = "canceled") => {
      N || w || (this.peer.sendRaw(V.ABORT, 0, d, 0, Te(v)), b(new z("ABORTED", String(v))));
    }, y.promise = new Promise((v, I) => {
      g = (R) => {
        N || (N = !0, clearTimeout(U), this.transfers.delete(d), R ? (I(R), y.emit("error", R)) : (v(), y.emit("done")));
      }, this.transfers.set(d, {
        accept: async () => {
          if (N || w || C) return;
          C = !0, y.emit("accepted");
          const R = l ? this.peer.core.opts.cryptoAdapter.createHash("sha256") : null;
          this.peer.flow.open(d);
          try {
            const B = a().getReader();
            M = B;
            let j = 0, W = 0;
            const J = this.peer.core.opts.chunkSize, Q = Date.now();
            for (; ; ) {
              if (w) throw A;
              if (this.peer.closed) throw new z("PEER_CLOSED", "Peer closed");
              const { done: ne, value: ie } = await B.read();
              if (w) throw A;
              if (ne) break;
              let se = 0;
              for (; se < ie.length; ) {
                if (w) throw A;
                if (this.peer.closed) throw new z("PEER_CLOSED", "Peer closed");
                const le = ie.subarray(se, se + J);
                if (s !== null && W + le.length > s)
                  throw new z("PROTOCOL", `Source is larger than the declared size (${s} bytes)`);
                await this.peer.flow.acquire(d, le.length), this.peer.sendRaw(V.FILE_DATA, 0, d, j++, le), se += le.length, W += le.length;
                const he = (Date.now() - Q) / 1e3, ye = he > 0 ? Math.round(W / he) : 0;
                y.emit("progress", { sent: W, total: s, speed: ye });
              }
              R && R.update(ie);
            }
            if (s !== null && W !== s)
              throw new z("PROTOCOL", `Source ended at ${W} bytes, declared size was ${s}`);
            const S = R ? R.digest("hex") : null;
            if (w) throw A;
            this.peer.sendRaw(V.FILE_END, tr.FIN, d, j, Ve({ sha256: S })), x = !0, U = setTimeout(() => {
              g(new z("TIMEOUT", "File delivery not acknowledged"));
            }, this.peer.core.opts.messageTimeout || 3e4);
          } catch ($) {
            w ? g(A) : (this.peer.sendRaw(V.ABORT, 0, d, 0, Te($.message, $.code)), g($));
          } finally {
            this.peer.flow.release(d);
          }
        },
        reject: (R) => {
          N || C || (N = !0, this.transfers.delete(d), I(new z("REJECTED", R || "Transfer rejected by remote peer")), y.emit("rejected"));
        },
        ack: () => {
          x && g(null);
        },
        abort: (R, $ = "ABORTED") => {
          b(new z($, R || "Transfer aborted"));
        }
      }), this.peer.sendRaw(V.FILE_OFFER, 0, d, 0, p);
    }), y.promise.catch(() => {
    }), t.signal && (t.signal.aborted ? y.cancel("AbortSignal triggered") : t.signal.addEventListener("abort", () => y.cancel("AbortSignal triggered"), { once: !0 })), y;
  }
  handleOffer(e) {
    const t = e.channelId, n = this.peer.core.opts.fileOptions, s = Ds(e.payload);
    if (!s) {
      this.peer.core.emit("error", new z("PROTOCOL", "Invalid file offer")), this.peer.sendRaw(V.FILE_REJECT, 0, t, 0, Te("Invalid offer"));
      return;
    }
    if (s.size !== null && s.size > n.maxFileSize) {
      this.peer.sendRaw(V.FILE_REJECT, 0, t, 0, Te("File too large"));
      return;
    }
    const a = s.size ?? n.maxFileSize, l = new It();
    l.onListenerError = this.peer.core.onListenerError;
    const p = this.peer.core.opts.env;
    let d = 0, y = null, w = !1;
    const A = (g, b) => {
      this.peer.sendRaw(V.ABORT, 0, t, 0, Te(g || "canceled", b));
    }, C = (g, { notifySender: b = !0 } = {}) => {
      w || (w = !0, this.transfers.delete(t), b && A(g.message, g.code), N.error(g), l.emit("error", g));
    }, N = Qi(this.peer, t, {
      onCancel: (g) => {
        w = !0, this.transfers.delete(t), A(g);
      },
      onOverflow: (g) => {
        this.peer.core.emit("error", g), C(g);
      }
    }), x = {
      stream: N.readable,
      blob: async () => {
        const g = [], b = x.stream.getReader();
        for (; ; ) {
          const { done: v, value: I } = await b.read();
          if (v) break;
          g.push(I);
        }
        return new Blob(g, { type: s.mime });
      },
      saveTo: async (g) => {
        const b = this.peer.core.opts.fsAdapter;
        if (!b || !b.createWriteStream) throw new Error("saveTo only supported in Node");
        const v = b.createWriteStream(g);
        await x.stream.pipeTo(v);
      },
      cancel: (g = "canceled") => {
        C(new z("ABORTED", String(g)));
      },
      on: l.on.bind(l)
    };
    let U = !1;
    const M = {
      id: t,
      name: Ms(s.name),
      size: s.size,
      mime: s.mime,
      hash: s.hash,
      accept: async (g) => {
        if (U) throw new Error("Offer already answered");
        return U = !0, s.hash && n.verifyHash && (y = this.peer.core.opts.cryptoAdapter.createHash("sha256")), this.transfers.set(t, {
          data: (b) => {
            if (d + b.length > a) {
              const v = s.size !== null ? new z("PROTOCOL", `Received more data than the declared size (${s.size} bytes)`) : new z("TOO_LARGE", `File exceeds maxFileSize (${n.maxFileSize} bytes)`);
              C(v);
              return;
            }
            N.push(b), d += b.length, l.emit("progress", { received: d, total: s.size }), y && y.update(b);
          },
          end: (b) => {
            if (s.size !== null && d !== s.size) {
              C(new z("PROTOCOL", `File ended at ${d} bytes, declared size was ${s.size}`));
              return;
            }
            if (y) {
              let v = null;
              try {
                v = Ye(b).sha256;
              } catch {
              }
              if (typeof v != "string") {
                C(new z("HASH_MISMATCH", "Sender announced a hash but did not send it"));
                return;
              }
              const I = y.digest("hex");
              if (I !== v) {
                C(new z("HASH_MISMATCH", `Hash mismatch: expected ${v}, got ${I}`));
                return;
              }
            }
            w = !0, this.transfers.delete(t), this.peer.sendRaw(V.ACK, 0, t, 0), N.end(), l.emit("done");
          },
          abort: (b, v = "ABORTED") => {
            C(new z(v, b || "Transfer aborted"), { notifySender: !1 });
          }
        }), this.peer.sendRaw(V.FILE_ACCEPT, 0, t, 0), g && typeof g == "string" && p === "node" && await x.saveTo(g), x;
      },
      reject: (g = "REJECTED") => {
        U || (U = !0, this.peer.sendRaw(V.FILE_REJECT, 0, t, 0, Te(g)));
      }
    };
    this.peer.core.listenerCount("file") > 0 ? this.peer.core.emit("file", this.peer, M) : M.reject("No handler registered for file offers");
  }
  handleControl(e, t) {
    const n = this.transfers.get(t.channelId);
    if (n) {
      if (e === V.FILE_ACCEPT && n.accept) n.accept();
      else if (e === V.FILE_REJECT && n.reject) n.reject(Bs(t.payload, "REJECTED"));
      else if (e === V.FILE_DATA && n.data) n.data(t.payload);
      else if (e === V.FILE_END && n.end) n.end(t.payload);
      else if (e === V.ACK && n.ack) n.ack();
      else if (e === V.ABORT && n.abort) {
        const { reason: s, code: a } = cr(t.payload, "ABORTED");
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
class Us {
  constructor(e) {
    this.peer = e, this.streams = /* @__PURE__ */ new Map(), this.writers = /* @__PURE__ */ new Map(), this.closing = /* @__PURE__ */ new Map();
  }
  async createStream(e = {}) {
    if (this.peer.closed) throw new z("PEER_CLOSED", "Peer closed");
    const t = Ve(e), n = this.peer.nextChannelId();
    let s = 0;
    this.peer.flow.open(n), this.peer.sendRaw(V.STREAM_OPEN, 0, n, 0, t);
    const a = new WritableStream({
      write: async (l) => {
        if (this.peer.closed) throw new z("PEER_CLOSED", "Peer closed");
        let p = l instanceof Uint8Array ? l : new Uint8Array(l), d = 0;
        const y = this.peer.core.opts.chunkSize;
        for (; d < p.length; ) {
          if (this.peer.closed) throw new z("PEER_CLOSED", "Peer closed");
          const w = p.subarray(d, d + y);
          await this.peer.flow.acquire(n, w.length), this.peer.sendRaw(V.STREAM_DATA, 0, n, s++, w), d += w.length;
        }
      },
      // close() resolve quando o receptor confirmar o END (ACK).
      close: () => {
        if (this.writers.delete(n), this.peer.flow.release(n), this.peer.closed) throw new z("PEER_CLOSED", "Peer closed");
        return new Promise((l, p) => {
          const d = setTimeout(() => {
            this.closing.delete(n), p(new z("TIMEOUT", "Stream end not acknowledged"));
          }, this.peer.core.opts.messageTimeout || 3e4);
          this.closing.set(n, { resolve: l, reject: p, to: d }), this.peer.sendRaw(V.STREAM_END, tr.FIN, n, s);
        });
      },
      abort: (l) => {
        this.writers.delete(n), this.peer.flow.release(n), this.peer.sendRaw(V.ABORT, 0, n, 0, Te(l || "ABORTED"));
      }
    });
    return this.writers.set(n, a), a;
  }
  handleOpen(e) {
    const t = e.channelId, n = (l) => {
      this.peer.sendRaw(V.ABORT, 0, t, 0, Te(l || "ABORTED"));
    };
    let s;
    try {
      s = Ye(e.payload);
    } catch {
      this.peer.core.emit("error", new z("PROTOCOL", "Invalid stream metadata")), n("Invalid stream metadata");
      return;
    }
    if (this.peer.core.listenerCount("stream") === 0) {
      n("No handler registered for streams");
      return;
    }
    const a = Qi(this.peer, t, {
      onCancel: (l) => {
        this.streams.delete(t), n(l);
      },
      onOverflow: (l) => {
        this.streams.delete(t), this.peer.sendRaw(V.ABORT, 0, t, 0, Te(l.message, l.code)), this.peer.core.emit("error", l);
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
    t && (t.end(), this.streams.delete(e.channelId), this.peer.sendRaw(V.ACK, 0, e.channelId, 0));
  }
  handleAck(e) {
    const t = this.closing.get(e.channelId);
    t && (clearTimeout(t.to), this.closing.delete(e.channelId), t.resolve());
  }
  handleAbort(e) {
    const t = e.channelId, { reason: n, code: s } = cr(e.payload, "Stream aborted by remote peer"), a = this.streams.get(t);
    a && (a.error(new z(s, n)), this.streams.delete(t)), this.writers.delete(t) && this.peer.flow.release(t);
    const l = this.closing.get(t);
    l && (clearTimeout(l.to), this.closing.delete(t), l.reject(new z(s, n)));
  }
  destroy() {
    for (const e of this.streams.values())
      e.error(new z("PEER_CLOSED", "Peer closed"));
    for (const e of this.closing.values())
      clearTimeout(e.to), e.reject(new z("PEER_CLOSED", "Peer closed"));
    this.streams.clear(), this.writers.clear(), this.closing.clear();
  }
}
const $s = 32, Hs = 2500;
class Ws {
  constructor(e) {
    this.peer = e, this.pendingMeta = /* @__PURE__ */ new Map(), this.activeStreams = /* @__PURE__ */ new Set(), this.waitingStreams = /* @__PURE__ */ new Map();
  }
  sendMedia(e, t = {}) {
    if (this.peer.core.opts.env === "node")
      throw new z("UNSUPPORTED", "sendMedia is only available in browsers");
    if (!e || typeof e.getTracks != "function" || typeof e.id != "string")
      throw new TypeError("sendMedia expects a MediaStream");
    if (this.peer.closed) throw new z("PEER_CLOSED", "Peer closed");
    const n = e.id;
    return this.peer.sendRaw(V.MEDIA_INFO, 0, 0, 0, Ve({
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
      if (t = Ye(e.payload), !t || typeof t.id != "string") throw new Error("invalid");
    } catch {
      this.peer.core.emit("error", new z("PROTOCOL", "Invalid MEDIA_INFO payload"));
      return;
    }
    if (this.waitingStreams.get(t.id)) {
      this._emit(t.id, t.meta);
      return;
    }
    this.pendingMeta.size >= $s && this.pendingMeta.delete(this.pendingMeta.keys().next().value), this.pendingMeta.set(t.id, t.meta);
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
    const t = setTimeout(() => this._emit(e.id, { type: "unknown" }), Hs);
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
const qs = () => {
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
}, Un = (r) => new RegExp("^" + r.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$"), Gs = (r, e) => {
  let t = !1;
  for (const n of String(r).split(/[\s,]+/).filter(Boolean))
    if (n.startsWith("-")) {
      if (Un(n.slice(1)).test(e)) return !1;
    } else Un(n).test(e) && (t = !0);
  return t;
};
let qt = null;
const zs = () => {
  qt = qs();
}, wn = (r) => {
  const e = "peerlink:" + r;
  return (...t) => {
    if (qt === null && zs(), !qt || !Gs(qt, e)) return;
    const [n, ...s] = t;
    try {
      typeof n == "string" ? console.debug(`[${e}] ${n}`, ...s) : console.debug(`[${e}]`, ...t);
    } catch {
    }
  };
}, lt = (r) => typeof r == "string" ? r.slice(0, 8) : String(r), vt = wn("peer"), $t = 8, $n = 15e3, Vs = 64, Ys = /^[0-9a-f]{32}$/, Js = /^[0-9a-f]{64}$/, Ks = /^a=fingerprint:[ \t]*(\S+)[ \t]+(\S+)/im, Hn = (r) => {
  const e = r && typeof r.sdp == "string" ? r.sdp.match(Ks) : null;
  return e ? (e[1] + " " + e[2]).toLowerCase() : "";
}, Wn = (r, e) => [
  "peerlink-auth-v" + Wt,
  r.id,
  e.id,
  r.nonce,
  e.nonce,
  r.fingerprint,
  e.fingerprint
].join("|"), Me = "remote", At = "local", Xs = {
  [V.MSG]: Me,
  [V.MSG_REPLY]: Me,
  [V.FILE_OFFER]: Me,
  [V.FILE_DATA]: Me,
  [V.FILE_END]: Me,
  [V.STREAM_OPEN]: Me,
  [V.STREAM_DATA]: Me,
  [V.STREAM_END]: Me,
  [V.CREDIT]: At,
  [V.ACK]: At,
  [V.FILE_ACCEPT]: At,
  [V.FILE_REJECT]: At
}, Zs = 4294967295;
class Qs extends It {
  constructor(e, t) {
    super(), this.core = e, this.peer = t, this.onListenerError = e.onListenerError, this.channel = t._channel || null, this.closed = !1, this.id = t.id || null, this.latency = 0, this.lastSeen = Je(), this._heartbeatTimer = null, this.ready = !1, this._helloReceived = !1, this.isArbiter = !1, this._channelParity = null, this._channelCounter = 0, this.protocolVersion = null, this.authenticated = !1, this._nonce = Yi(16, e.opts.cryptoAdapter && e.opts.cryptoAdapter.randomBytes), this._remoteNonce = null, this._heldFrames = null, this._handshakeTimer = Ot(setTimeout(() => {
      this.ready || this.closed || (vt("handshake não concluído em %d ms, fechando", $n), this.close());
    }, $n)), this.flow = new xs(this), this.msg = new Ns(this), this.files = new js(this), this.streams = new Us(this), this.media = new Ws(this), this.peer.on("data", (n) => this._onData(n)), this.peer.on("close", () => this.close()), this.peer.on("error", (n) => {
      this.close();
    }), this.peer.on("signal", (n) => {
      this.peer.connected && !this.closed && this.sendRaw(V.RENEGOTIATE, 0, 0, 0, Ve(n));
    }), this.peer.on("stream", (n) => {
      this.media.handleStream(n);
    }), this.peer.connected ? this._onConnect() : (this._heldFrames = [], this.peer.once("connect", () => this._onConnect()));
  }
  _onConnect() {
    if (this.closed) return;
    this.channel = this.peer._channel;
    const e = { v: Wt, id: this.core.id, auth: !!this.core.opts.secret };
    e.auth && (e.nonce = this._nonce), this.sendRaw(V.HELLO, 0, 0, 0, Ve(e)), this._releaseFrames();
  }
  nextChannelId() {
    if (this._channelParity === null)
      throw new z("PROTOCOL", "Peer handshake not complete");
    const e = this._channelCounter;
    return this._channelCounter += 2, this._channelCounter > Zs && (this._channelCounter = this._firstChannelId()), e;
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
        this.peer.send(Cs(e, t, n, s, a));
      } catch {
        this.close();
      }
  }
  _onData(e) {
    if (this.closed) return;
    this.lastSeen = Je();
    const t = e instanceof Uint8Array ? e : new Uint8Array(e);
    if (t.length > xt + Xr) {
      this.core.emit("error", new z("PROTOCOL", `Frame too large: ${t.length} bytes`));
      return;
    }
    const n = Is(t);
    if (!n) {
      this.core.emit("error", new z("PROTOCOL", "Malformed binary frame received"));
      return;
    }
    if (this._heldFrames) {
      if (this._heldFrames.length >= Vs) {
        this.core.emit("error", new z("PROTOCOL", "Too many frames during handshake")), this.close();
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
      const n = new z("AUTH_FAILED", `Handshake failed: ${t && t.message ? t.message : t}`);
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
      this.core.emit("error", new z("PROTOCOL", `Frame type ${e.type} received before HELLO`));
      return;
    }
    const t = Xs[e.type];
    if (t) {
      const n = e.channelId !== 0 && this._isLocalChannel(e.channelId), s = e.channelId !== 0 && !n;
      if (t === At && !n || t === Me && !s) {
        this.core.emit("error", new z("PROTOCOL", `Invalid channelId ${e.channelId} for frame type ${e.type}`));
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
      if (t = Ye(e.payload), !t || typeof t != "object") throw new Error("not an object");
    } catch {
      this.core.emit("error", new z("PROTOCOL", "Invalid HELLO payload")), this.close();
      return;
    }
    const n = t.v === void 0 ? 1 : t.v;
    if (!Number.isSafeInteger(n) || n < Dn) {
      this.core.emit("error", new z(
        "PROTOCOL",
        `Incompatible peer protocol version ${n} (this peer speaks ${Dn}..${Wt})`
      )), this.close();
      return;
    }
    const s = t.id;
    if (typeof s != "string" || s.length === 0 || s.length > 128) {
      this.core.emit("error", new z("PROTOCOL", "Invalid HELLO peer id")), this.close();
      return;
    }
    if (s === this.core.id) {
      this.close();
      return;
    }
    const a = !!this.core.opts.secret;
    if (t.auth === !0) {
      if (!a) {
        this.core.emit("error", new z("AUTH_FAILED", "Peer requires a secret, but none is configured")), this.close();
        return;
      }
      if (typeof t.nonce != "string" || !Ys.test(t.nonce)) {
        this.core.emit("error", new z("PROTOCOL", "Invalid HELLO nonce")), this.close();
        return;
      }
    } else if (a) {
      this.core.emit("error", new z("AUTH_FAILED", "Peer did not authenticate with the secret")), this.close();
      return;
    }
    if (this._helloReceived = !0, this.id = s, this.protocolVersion = Math.min(n, Wt), this._channelParity = this.core.id < s ? 0 : 1, this._channelCounter = this._firstChannelId(), this.isArbiter = this.core.id < s, a) {
      this._remoteNonce = t.nonce, this._holdFrames(this._sendAuth());
      return;
    }
    this._onAuthenticated();
  }
  _fingerprints() {
    const e = this.peer && this.peer._pc;
    try {
      return { local: Hn(e && e.localDescription), remote: Hn(e && e.remoteDescription) };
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
    const { local: e, remote: t } = this._authParties(), n = await this.core.opts.cryptoAdapter.hmacSha256(this.core.opts.secret, Wn(e, t));
    this.sendRaw(V.AUTH, 0, 0, 0, Ve({ proof: n }));
  }
  _onAuth(e) {
    if (!this.core.opts.secret || !this._helloReceived || this.authenticated) {
      this.core.emit("error", new z("PROTOCOL", "Unexpected AUTH")), this.close();
      return;
    }
    let t;
    try {
      t = Ye(e.payload).proof;
    } catch {
    }
    if (typeof t != "string" || !Js.test(t)) {
      this.core.emit("error", new z("PROTOCOL", "Invalid AUTH payload")), this.close();
      return;
    }
    this._holdFrames(this._verifyAuth(t));
  }
  async _verifyAuth(e) {
    const { local: t, remote: n } = this._authParties(), s = await this.core.opts.cryptoAdapter.hmacSha256(this.core.opts.secret, Wn(n, t));
    if (!this.closed) {
      if (!Ls(e, s)) {
        vt("peer %s falhou na autenticação", lt(this.id));
        const a = new z("AUTH_FAILED", "Peer failed to prove the shared secret");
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
      this.core.emit("error", new z("PROTOCOL", "Unexpected HELLO_ACK"));
      return;
    }
    const e = this.core.peers.get(this.id);
    e && e !== this && e.close(), this._announce();
  }
  _announce() {
    clearTimeout(this._handshakeTimer), this._handshakeTimer = null, this.ready = !0, this.core.peers.set(this.id, this), vt("peer %s conectado (%s)", lt(this.id), this.isArbiter ? "árbitro" : "não árbitro"), this._startHeartbeat(), this.core.emit("peerconnect", this);
  }
  // Heartbeat: PING periódico no canal 0; o remoto devolve PONG com o mesmo
  // timestamp, o que dá a latência (RTT). Qualquer frame recebido conta como
  // sinal de vida; sem nenhum por heartbeatTimeout, a conexão é dada como
  // morta e fechada (o ICE pode levar bem mais tempo para perceber).
  _startHeartbeat() {
    const { heartbeatInterval: e, heartbeatTimeout: t } = this.core.opts;
    e && (this.lastSeen = Je(), this._heartbeatTimer = Ot(setInterval(() => {
      if (this.closed) return;
      const n = Je() - this.lastSeen;
      if (n > t) {
        vt("peer %s sem resposta há %d ms, fechando", lt(this.id), Math.round(n)), this.close();
        return;
      }
      this._sendPing();
    }, e)));
  }
  _sendPing() {
    const e = new Uint8Array($t);
    new DataView(e.buffer).setFloat64(0, Je(), !1), this.sendRaw(V.PING, 0, 0, 0, e);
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
      e.payload && e.payload.byteLength === $t && this.sendRaw(V.PONG, 0, 0, 0, e.payload);
    else if (e.type === V.PONG)
      this._onPong(e.payload);
    else if (e.type === V.RENEGOTIATE) {
      let t;
      try {
        t = Ye(e.payload);
      } catch {
        this.core.emit("error", new z("PROTOCOL", "Invalid RENEGOTIATE payload"));
        return;
      }
      try {
        this.peer.signal(t);
      } catch (n) {
        const s = new z("PROTOCOL", `Renegotiation failed: ${n && n.message ? n.message : n}`);
        s.cause = n, this.core.emit("error", s);
      }
    } else
      this.core.emit("error", new z("PROTOCOL", `Unknown frame type: ${e.type}`));
  }
  close() {
    if (this.closed) return;
    this.closed = !0, clearInterval(this._heartbeatTimer), this._heartbeatTimer = null, clearTimeout(this._handshakeTimer), this._handshakeTimer = null, this._heldFrames = null;
    let e = !1;
    this.id && this.core.peers.get(this.id) === this && (this.core.peers.delete(this.id), e = !0), this.ready && vt("peer %s fechado", lt(this.id)), this.flow.destroy(), this.msg.destroy(), this.files.destroy(), this.streams.destroy(), this.media.destroy();
    try {
      this.peer.destroy();
    } catch {
    }
    this.emit("close"), this.ready && this.core.emit("peerclose", this), e && typeof this.core._onPeerRemoved == "function" && this.core._onPeerRemoved();
  }
}
var Oe = typeof globalThis < "u" ? globalThis : typeof window < "u" ? window : typeof global < "u" ? global : typeof self < "u" ? self : {};
function eo(r) {
  return r && r.__esModule && Object.prototype.hasOwnProperty.call(r, "default") ? r.default : r;
}
function ea(r) {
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
function ta(r) {
  return r && r.__esModule && Object.prototype.hasOwnProperty.call(r, "default") ? r.default : r;
}
var to = { exports: {} }, me = to.exports = {}, Pe, Be;
function Qr() {
  throw new Error("setTimeout has not been defined");
}
function en() {
  throw new Error("clearTimeout has not been defined");
}
(function() {
  try {
    typeof setTimeout == "function" ? Pe = setTimeout : Pe = Qr;
  } catch {
    Pe = Qr;
  }
  try {
    typeof clearTimeout == "function" ? Be = clearTimeout : Be = en;
  } catch {
    Be = en;
  }
})();
function ro(r) {
  if (Pe === setTimeout)
    return setTimeout(r, 0);
  if ((Pe === Qr || !Pe) && setTimeout)
    return Pe = setTimeout, setTimeout(r, 0);
  try {
    return Pe(r, 0);
  } catch {
    try {
      return Pe.call(null, r, 0);
    } catch {
      return Pe.call(this, r, 0);
    }
  }
}
function ra(r) {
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
function na() {
  !ut || !Ke || (ut = !1, Ke.length ? De = Ke.concat(De) : Gt = -1, De.length && no());
}
function no() {
  if (!ut) {
    var r = ro(na);
    ut = !0;
    for (var e = De.length; e; ) {
      for (Ke = De, De = []; ++Gt < e; )
        Ke && Ke[Gt].run();
      Gt = -1, e = De.length;
    }
    Ke = null, ut = !1, ra(r);
  }
}
me.nextTick = function(r) {
  var e = new Array(arguments.length - 1);
  if (arguments.length > 1)
    for (var t = 1; t < arguments.length; t++)
      e[t - 1] = arguments[t];
  De.push(new io(r, e)), De.length === 1 && !ut && ro(no);
};
function io(r, e) {
  this.fun = r, this.array = e;
}
io.prototype.run = function() {
  this.fun.apply(null, this.array);
};
me.title = "browser";
me.browser = !0;
me.env = {};
me.argv = [];
me.version = "";
me.versions = {};
function Ue() {
}
me.on = Ue;
me.addListener = Ue;
me.once = Ue;
me.off = Ue;
me.removeListener = Ue;
me.removeAllListeners = Ue;
me.emit = Ue;
me.prependListener = Ue;
me.prependOnceListener = Ue;
me.listeners = function(r) {
  return [];
};
me.binding = function(r) {
  throw new Error("process.binding is not supported");
};
me.cwd = function() {
  return "/";
};
me.chdir = function(r) {
  throw new Error("process.chdir is not supported");
};
me.umask = function() {
  return 0;
};
var ia = to.exports;
const Z = /* @__PURE__ */ ta(ia);
var Ze = {};
(function(r) {
  Object.defineProperties(r, { __esModule: { value: !0 }, [Symbol.toStringTag]: { value: "Module" } });
  var e = {}, t = {};
  t.byteLength = w, t.toByteArray = C, t.fromByteArray = U;
  for (var n = [], s = [], a = typeof Uint8Array < "u" ? Uint8Array : Array, l = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", p = 0, d = l.length; p < d; ++p)
    n[p] = l[p], s[l.charCodeAt(p)] = p;
  s[45] = 62, s[95] = 63;
  function y(b) {
    var v = b.length;
    if (v % 4 > 0)
      throw new Error("Invalid string. Length must be a multiple of 4");
    var I = b.indexOf("=");
    I === -1 && (I = v);
    var R = I === v ? 0 : 4 - I % 4;
    return [I, R];
  }
  function w(b) {
    var v = y(b), I = v[0], R = v[1];
    return (I + R) * 3 / 4 - R;
  }
  function A(b, v, I) {
    return (v + I) * 3 / 4 - I;
  }
  function C(b) {
    var v, I = y(b), R = I[0], $ = I[1], B = new a(A(b, R, $)), j = 0, W = $ > 0 ? R - 4 : R, J;
    for (J = 0; J < W; J += 4)
      v = s[b.charCodeAt(J)] << 18 | s[b.charCodeAt(J + 1)] << 12 | s[b.charCodeAt(J + 2)] << 6 | s[b.charCodeAt(J + 3)], B[j++] = v >> 16 & 255, B[j++] = v >> 8 & 255, B[j++] = v & 255;
    return $ === 2 && (v = s[b.charCodeAt(J)] << 2 | s[b.charCodeAt(J + 1)] >> 4, B[j++] = v & 255), $ === 1 && (v = s[b.charCodeAt(J)] << 10 | s[b.charCodeAt(J + 1)] << 4 | s[b.charCodeAt(J + 2)] >> 2, B[j++] = v >> 8 & 255, B[j++] = v & 255), B;
  }
  function N(b) {
    return n[b >> 18 & 63] + n[b >> 12 & 63] + n[b >> 6 & 63] + n[b & 63];
  }
  function x(b, v, I) {
    for (var R, $ = [], B = v; B < I; B += 3)
      R = (b[B] << 16 & 16711680) + (b[B + 1] << 8 & 65280) + (b[B + 2] & 255), $.push(N(R));
    return $.join("");
  }
  function U(b) {
    for (var v, I = b.length, R = I % 3, $ = [], B = 16383, j = 0, W = I - R; j < W; j += B)
      $.push(x(b, j, j + B > W ? W : j + B));
    return R === 1 ? (v = b[I - 1], $.push(
      n[v >> 2] + n[v << 4 & 63] + "=="
    )) : R === 2 && (v = (b[I - 2] << 8) + b[I - 1], $.push(
      n[v >> 10] + n[v >> 4 & 63] + n[v << 2 & 63] + "="
    )), $.join("");
  }
  var M = {};
  /*! ieee754. BSD-3-Clause License. Feross Aboukhadijeh <https://feross.org/opensource> */
  M.read = function(b, v, I, R, $) {
    var B, j, W = $ * 8 - R - 1, J = (1 << W) - 1, Q = J >> 1, S = -7, ne = I ? $ - 1 : 0, ie = I ? -1 : 1, se = b[v + ne];
    for (ne += ie, B = se & (1 << -S) - 1, se >>= -S, S += W; S > 0; B = B * 256 + b[v + ne], ne += ie, S -= 8)
      ;
    for (j = B & (1 << -S) - 1, B >>= -S, S += R; S > 0; j = j * 256 + b[v + ne], ne += ie, S -= 8)
      ;
    if (B === 0)
      B = 1 - Q;
    else {
      if (B === J)
        return j ? NaN : (se ? -1 : 1) * (1 / 0);
      j = j + Math.pow(2, R), B = B - Q;
    }
    return (se ? -1 : 1) * j * Math.pow(2, B - R);
  }, M.write = function(b, v, I, R, $, B) {
    var j, W, J, Q = B * 8 - $ - 1, S = (1 << Q) - 1, ne = S >> 1, ie = $ === 23 ? Math.pow(2, -24) - Math.pow(2, -77) : 0, se = R ? 0 : B - 1, le = R ? 1 : -1, he = v < 0 || v === 0 && 1 / v < 0 ? 1 : 0;
    for (v = Math.abs(v), isNaN(v) || v === 1 / 0 ? (W = isNaN(v) ? 1 : 0, j = S) : (j = Math.floor(Math.log(v) / Math.LN2), v * (J = Math.pow(2, -j)) < 1 && (j--, J *= 2), j + ne >= 1 ? v += ie / J : v += ie * Math.pow(2, 1 - ne), v * J >= 2 && (j++, J /= 2), j + ne >= S ? (W = 0, j = S) : j + ne >= 1 ? (W = (v * J - 1) * Math.pow(2, $), j = j + ne) : (W = v * Math.pow(2, ne - 1) * Math.pow(2, $), j = 0)); $ >= 8; b[I + se] = W & 255, se += le, W /= 256, $ -= 8)
      ;
    for (j = j << $ | W, Q += $; Q > 0; b[I + se] = j & 255, se += le, j /= 256, Q -= 8)
      ;
    b[I + se - le] |= he * 128;
  };
  /*!
   * The buffer module from node.js, for the browser.
   *
   * @author   Feross Aboukhadijeh <https://feross.org>
   * @license  MIT
   */
  (function(b) {
    const v = t, I = M, R = typeof Symbol == "function" && typeof Symbol.for == "function" ? Symbol.for("nodejs.util.inspect.custom") : null;
    b.Buffer = S, b.SlowBuffer = P, b.INSPECT_MAX_BYTES = 50;
    const $ = 2147483647;
    b.kMaxLength = $;
    const { Uint8Array: B, ArrayBuffer: j, SharedArrayBuffer: W } = globalThis;
    S.TYPED_ARRAY_SUPPORT = J(), !S.TYPED_ARRAY_SUPPORT && typeof console < "u" && typeof console.error == "function" && console.error(
      "This browser lacks typed array (Uint8Array) support which is required by `buffer` v5.x. Use `buffer` v4.x if you require old browser support."
    );
    function J() {
      try {
        const c = new B(1), i = { foo: function() {
          return 42;
        } };
        return Object.setPrototypeOf(i, B.prototype), Object.setPrototypeOf(c, i), c.foo() === 42;
      } catch {
        return !1;
      }
    }
    Object.defineProperty(S.prototype, "parent", {
      enumerable: !0,
      get: function() {
        if (S.isBuffer(this))
          return this.buffer;
      }
    }), Object.defineProperty(S.prototype, "offset", {
      enumerable: !0,
      get: function() {
        if (S.isBuffer(this))
          return this.byteOffset;
      }
    });
    function Q(c) {
      if (c > $)
        throw new RangeError('The value "' + c + '" is invalid for option "size"');
      const i = new B(c);
      return Object.setPrototypeOf(i, S.prototype), i;
    }
    function S(c, i, o) {
      if (typeof c == "number") {
        if (typeof i == "string")
          throw new TypeError(
            'The "string" argument must be of type string. Received type number'
          );
        return le(c);
      }
      return ne(c, i, o);
    }
    S.poolSize = 8192;
    function ne(c, i, o) {
      if (typeof c == "string")
        return he(c, i);
      if (j.isView(c))
        return de(c);
      if (c == null)
        throw new TypeError(
          "The first argument must be one of type string, Buffer, ArrayBuffer, Array, or Array-like Object. Received type " + typeof c
        );
      if (xe(c, j) || c && xe(c.buffer, j) || typeof W < "u" && (xe(c, W) || c && xe(c.buffer, W)))
        return ve(c, i, o);
      if (typeof c == "number")
        throw new TypeError(
          'The "value" argument must not be of type number. Received type number'
        );
      const u = c.valueOf && c.valueOf();
      if (u != null && u !== c)
        return S.from(u, i, o);
      const _ = Ce(c);
      if (_) return _;
      if (typeof Symbol < "u" && Symbol.toPrimitive != null && typeof c[Symbol.toPrimitive] == "function")
        return S.from(c[Symbol.toPrimitive]("string"), i, o);
      throw new TypeError(
        "The first argument must be one of type string, Buffer, ArrayBuffer, Array, or Array-like Object. Received type " + typeof c
      );
    }
    S.from = function(c, i, o) {
      return ne(c, i, o);
    }, Object.setPrototypeOf(S.prototype, B.prototype), Object.setPrototypeOf(S, B);
    function ie(c) {
      if (typeof c != "number")
        throw new TypeError('"size" argument must be of type number');
      if (c < 0)
        throw new RangeError('The value "' + c + '" is invalid for option "size"');
    }
    function se(c, i, o) {
      return ie(c), c <= 0 ? Q(c) : i !== void 0 ? typeof o == "string" ? Q(c).fill(i, o) : Q(c).fill(i) : Q(c);
    }
    S.alloc = function(c, i, o) {
      return se(c, i, o);
    };
    function le(c) {
      return ie(c), Q(c < 0 ? 0 : T(c) | 0);
    }
    S.allocUnsafe = function(c) {
      return le(c);
    }, S.allocUnsafeSlow = function(c) {
      return le(c);
    };
    function he(c, i) {
      if ((typeof i != "string" || i === "") && (i = "utf8"), !S.isEncoding(i))
        throw new TypeError("Unknown encoding: " + i);
      const o = H(c, i) | 0;
      let u = Q(o);
      const _ = u.write(c, i);
      return _ !== o && (u = u.slice(0, _)), u;
    }
    function ye(c) {
      const i = c.length < 0 ? 0 : T(c.length) | 0, o = Q(i);
      for (let u = 0; u < i; u += 1)
        o[u] = c[u] & 255;
      return o;
    }
    function de(c) {
      if (xe(c, B)) {
        const i = new B(c);
        return ve(i.buffer, i.byteOffset, i.byteLength);
      }
      return ye(c);
    }
    function ve(c, i, o) {
      if (i < 0 || c.byteLength < i)
        throw new RangeError('"offset" is outside of buffer bounds');
      if (c.byteLength < i + (o || 0))
        throw new RangeError('"length" is outside of buffer bounds');
      let u;
      return i === void 0 && o === void 0 ? u = new B(c) : o === void 0 ? u = new B(c, i) : u = new B(c, i, o), Object.setPrototypeOf(u, S.prototype), u;
    }
    function Ce(c) {
      if (S.isBuffer(c)) {
        const i = T(c.length) | 0, o = Q(i);
        return o.length === 0 || c.copy(o, 0, 0, i), o;
      }
      if (c.length !== void 0)
        return typeof c.length != "number" || vr(c.length) ? Q(0) : ye(c);
      if (c.type === "Buffer" && Array.isArray(c.data))
        return ye(c.data);
    }
    function T(c) {
      if (c >= $)
        throw new RangeError("Attempt to allocate Buffer larger than maximum size: 0x" + $.toString(16) + " bytes");
      return c | 0;
    }
    function P(c) {
      return +c != c && (c = 0), S.alloc(+c);
    }
    S.isBuffer = function(i) {
      return i != null && i._isBuffer === !0 && i !== S.prototype;
    }, S.compare = function(i, o) {
      if (xe(i, B) && (i = S.from(i, i.offset, i.byteLength)), xe(o, B) && (o = S.from(o, o.offset, o.byteLength)), !S.isBuffer(i) || !S.isBuffer(o))
        throw new TypeError(
          'The "buf1", "buf2" arguments must be one of type Buffer or Uint8Array'
        );
      if (i === o) return 0;
      let u = i.length, _ = o.length;
      for (let O = 0, L = Math.min(u, _); O < L; ++O)
        if (i[O] !== o[O]) {
          u = i[O], _ = o[O];
          break;
        }
      return u < _ ? -1 : _ < u ? 1 : 0;
    }, S.isEncoding = function(i) {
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
    }, S.concat = function(i, o) {
      if (!Array.isArray(i))
        throw new TypeError('"list" argument must be an Array of Buffers');
      if (i.length === 0)
        return S.alloc(0);
      let u;
      if (o === void 0)
        for (o = 0, u = 0; u < i.length; ++u)
          o += i[u].length;
      const _ = S.allocUnsafe(o);
      let O = 0;
      for (u = 0; u < i.length; ++u) {
        let L = i[u];
        if (xe(L, B))
          O + L.length > _.length ? (S.isBuffer(L) || (L = S.from(L)), L.copy(_, O)) : B.prototype.set.call(
            _,
            L,
            O
          );
        else if (S.isBuffer(L))
          L.copy(_, O);
        else
          throw new TypeError('"list" argument must be an Array of Buffers');
        O += L.length;
      }
      return _;
    };
    function H(c, i) {
      if (S.isBuffer(c))
        return c.length;
      if (j.isView(c) || xe(c, j))
        return c.byteLength;
      if (typeof c != "string")
        throw new TypeError(
          'The "string" argument must be one of type string, Buffer, or ArrayBuffer. Received type ' + typeof c
        );
      const o = c.length, u = arguments.length > 2 && arguments[2] === !0;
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
            return Er(c).length;
          case "ucs2":
          case "ucs-2":
          case "utf16le":
          case "utf-16le":
            return o * 2;
          case "hex":
            return o >>> 1;
          case "base64":
            return Bn(c).length;
          default:
            if (_)
              return u ? -1 : Er(c).length;
            i = ("" + i).toLowerCase(), _ = !0;
        }
    }
    S.byteLength = H;
    function K(c, i, o) {
      let u = !1;
      if ((i === void 0 || i < 0) && (i = 0), i > this.length || ((o === void 0 || o > this.length) && (o = this.length), o <= 0) || (o >>>= 0, i >>>= 0, o <= i))
        return "";
      for (c || (c = "utf8"); ; )
        switch (c) {
          case "hex":
            return et(this, i, o);
          case "utf8":
          case "utf-8":
            return ae(this, i, o);
          case "ascii":
            return Ie(this, i, o);
          case "latin1":
          case "binary":
            return k(this, i, o);
          case "base64":
            return G(this, i, o);
          case "ucs2":
          case "ucs-2":
          case "utf16le":
          case "utf-16le":
            return Dt(this, i, o);
          default:
            if (u) throw new TypeError("Unknown encoding: " + c);
            c = (c + "").toLowerCase(), u = !0;
        }
    }
    S.prototype._isBuffer = !0;
    function m(c, i, o) {
      const u = c[i];
      c[i] = c[o], c[o] = u;
    }
    S.prototype.swap16 = function() {
      const i = this.length;
      if (i % 2 !== 0)
        throw new RangeError("Buffer size must be a multiple of 16-bits");
      for (let o = 0; o < i; o += 2)
        m(this, o, o + 1);
      return this;
    }, S.prototype.swap32 = function() {
      const i = this.length;
      if (i % 4 !== 0)
        throw new RangeError("Buffer size must be a multiple of 32-bits");
      for (let o = 0; o < i; o += 4)
        m(this, o, o + 3), m(this, o + 1, o + 2);
      return this;
    }, S.prototype.swap64 = function() {
      const i = this.length;
      if (i % 8 !== 0)
        throw new RangeError("Buffer size must be a multiple of 64-bits");
      for (let o = 0; o < i; o += 8)
        m(this, o, o + 7), m(this, o + 1, o + 6), m(this, o + 2, o + 5), m(this, o + 3, o + 4);
      return this;
    }, S.prototype.toString = function() {
      const i = this.length;
      return i === 0 ? "" : arguments.length === 0 ? ae(this, 0, i) : K.apply(this, arguments);
    }, S.prototype.toLocaleString = S.prototype.toString, S.prototype.equals = function(i) {
      if (!S.isBuffer(i)) throw new TypeError("Argument must be a Buffer");
      return this === i ? !0 : S.compare(this, i) === 0;
    }, S.prototype.inspect = function() {
      let i = "";
      const o = b.INSPECT_MAX_BYTES;
      return i = this.toString("hex", 0, o).replace(/(.{2})/g, "$1 ").trim(), this.length > o && (i += " ... "), "<Buffer " + i + ">";
    }, R && (S.prototype[R] = S.prototype.inspect), S.prototype.compare = function(i, o, u, _, O) {
      if (xe(i, B) && (i = S.from(i, i.offset, i.byteLength)), !S.isBuffer(i))
        throw new TypeError(
          'The "target" argument must be one of type Buffer or Uint8Array. Received type ' + typeof i
        );
      if (o === void 0 && (o = 0), u === void 0 && (u = i ? i.length : 0), _ === void 0 && (_ = 0), O === void 0 && (O = this.length), o < 0 || u > i.length || _ < 0 || O > this.length)
        throw new RangeError("out of range index");
      if (_ >= O && o >= u)
        return 0;
      if (_ >= O)
        return -1;
      if (o >= u)
        return 1;
      if (o >>>= 0, u >>>= 0, _ >>>= 0, O >>>= 0, this === i) return 0;
      let L = O - _, ee = u - o;
      const ge = Math.min(L, ee), pe = this.slice(_, O), we = i.slice(o, u);
      for (let ue = 0; ue < ge; ++ue)
        if (pe[ue] !== we[ue]) {
          L = pe[ue], ee = we[ue];
          break;
        }
      return L < ee ? -1 : ee < L ? 1 : 0;
    };
    function E(c, i, o, u, _) {
      if (c.length === 0) return -1;
      if (typeof o == "string" ? (u = o, o = 0) : o > 2147483647 ? o = 2147483647 : o < -2147483648 && (o = -2147483648), o = +o, vr(o) && (o = _ ? 0 : c.length - 1), o < 0 && (o = c.length + o), o >= c.length) {
        if (_) return -1;
        o = c.length - 1;
      } else if (o < 0)
        if (_) o = 0;
        else return -1;
      if (typeof i == "string" && (i = S.from(i, u)), S.isBuffer(i))
        return i.length === 0 ? -1 : F(c, i, o, u, _);
      if (typeof i == "number")
        return i = i & 255, typeof B.prototype.indexOf == "function" ? _ ? B.prototype.indexOf.call(c, i, o) : B.prototype.lastIndexOf.call(c, i, o) : F(c, [i], o, u, _);
      throw new TypeError("val must be string, number or Buffer");
    }
    function F(c, i, o, u, _) {
      let O = 1, L = c.length, ee = i.length;
      if (u !== void 0 && (u = String(u).toLowerCase(), u === "ucs2" || u === "ucs-2" || u === "utf16le" || u === "utf-16le")) {
        if (c.length < 2 || i.length < 2)
          return -1;
        O = 2, L /= 2, ee /= 2, o /= 2;
      }
      function ge(we, ue) {
        return O === 1 ? we[ue] : we.readUInt16BE(ue * O);
      }
      let pe;
      if (_) {
        let we = -1;
        for (pe = o; pe < L; pe++)
          if (ge(c, pe) === ge(i, we === -1 ? 0 : pe - we)) {
            if (we === -1 && (we = pe), pe - we + 1 === ee) return we * O;
          } else
            we !== -1 && (pe -= pe - we), we = -1;
      } else
        for (o + ee > L && (o = L - ee), pe = o; pe >= 0; pe--) {
          let we = !0;
          for (let ue = 0; ue < ee; ue++)
            if (ge(c, pe + ue) !== ge(i, ue)) {
              we = !1;
              break;
            }
          if (we) return pe;
        }
      return -1;
    }
    S.prototype.includes = function(i, o, u) {
      return this.indexOf(i, o, u) !== -1;
    }, S.prototype.indexOf = function(i, o, u) {
      return E(this, i, o, u, !0);
    }, S.prototype.lastIndexOf = function(i, o, u) {
      return E(this, i, o, u, !1);
    };
    function q(c, i, o, u) {
      o = Number(o) || 0;
      const _ = c.length - o;
      u ? (u = Number(u), u > _ && (u = _)) : u = _;
      const O = i.length;
      u > O / 2 && (u = O / 2);
      let L;
      for (L = 0; L < u; ++L) {
        const ee = parseInt(i.substr(L * 2, 2), 16);
        if (vr(ee)) return L;
        c[o + L] = ee;
      }
      return L;
    }
    function Y(c, i, o, u) {
      return jt(Er(i, c.length - o), c, o, u);
    }
    function f(c, i, o, u) {
      return jt(ss(i), c, o, u);
    }
    function h(c, i, o, u) {
      return jt(Bn(i), c, o, u);
    }
    function D(c, i, o, u) {
      return jt(as(i, c.length - o), c, o, u);
    }
    S.prototype.write = function(i, o, u, _) {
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
      const O = this.length - o;
      if ((u === void 0 || u > O) && (u = O), i.length > 0 && (u < 0 || o < 0) || o > this.length)
        throw new RangeError("Attempt to write outside buffer bounds");
      _ || (_ = "utf8");
      let L = !1;
      for (; ; )
        switch (_) {
          case "hex":
            return q(this, i, o, u);
          case "utf8":
          case "utf-8":
            return Y(this, i, o, u);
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
            return D(this, i, o, u);
          default:
            if (L) throw new TypeError("Unknown encoding: " + _);
            _ = ("" + _).toLowerCase(), L = !0;
        }
    }, S.prototype.toJSON = function() {
      return {
        type: "Buffer",
        data: Array.prototype.slice.call(this._arr || this, 0)
      };
    };
    function G(c, i, o) {
      return i === 0 && o === c.length ? v.fromByteArray(c) : v.fromByteArray(c.slice(i, o));
    }
    function ae(c, i, o) {
      o = Math.min(c.length, o);
      const u = [];
      let _ = i;
      for (; _ < o; ) {
        const O = c[_];
        let L = null, ee = O > 239 ? 4 : O > 223 ? 3 : O > 191 ? 2 : 1;
        if (_ + ee <= o) {
          let ge, pe, we, ue;
          switch (ee) {
            case 1:
              O < 128 && (L = O);
              break;
            case 2:
              ge = c[_ + 1], (ge & 192) === 128 && (ue = (O & 31) << 6 | ge & 63, ue > 127 && (L = ue));
              break;
            case 3:
              ge = c[_ + 1], pe = c[_ + 2], (ge & 192) === 128 && (pe & 192) === 128 && (ue = (O & 15) << 12 | (ge & 63) << 6 | pe & 63, ue > 2047 && (ue < 55296 || ue > 57343) && (L = ue));
              break;
            case 4:
              ge = c[_ + 1], pe = c[_ + 2], we = c[_ + 3], (ge & 192) === 128 && (pe & 192) === 128 && (we & 192) === 128 && (ue = (O & 15) << 18 | (ge & 63) << 12 | (pe & 63) << 6 | we & 63, ue > 65535 && ue < 1114112 && (L = ue));
          }
        }
        L === null ? (L = 65533, ee = 1) : L > 65535 && (L -= 65536, u.push(L >>> 10 & 1023 | 55296), L = 56320 | L & 1023), u.push(L), _ += ee;
      }
      return ce(u);
    }
    const X = 4096;
    function ce(c) {
      const i = c.length;
      if (i <= X)
        return String.fromCharCode.apply(String, c);
      let o = "", u = 0;
      for (; u < i; )
        o += String.fromCharCode.apply(
          String,
          c.slice(u, u += X)
        );
      return o;
    }
    function Ie(c, i, o) {
      let u = "";
      o = Math.min(c.length, o);
      for (let _ = i; _ < o; ++_)
        u += String.fromCharCode(c[_] & 127);
      return u;
    }
    function k(c, i, o) {
      let u = "";
      o = Math.min(c.length, o);
      for (let _ = i; _ < o; ++_)
        u += String.fromCharCode(c[_]);
      return u;
    }
    function et(c, i, o) {
      const u = c.length;
      (!i || i < 0) && (i = 0), (!o || o < 0 || o > u) && (o = u);
      let _ = "";
      for (let O = i; O < o; ++O)
        _ += cs[c[O]];
      return _;
    }
    function Dt(c, i, o) {
      const u = c.slice(i, o);
      let _ = "";
      for (let O = 0; O < u.length - 1; O += 2)
        _ += String.fromCharCode(u[O] + u[O + 1] * 256);
      return _;
    }
    S.prototype.slice = function(i, o) {
      const u = this.length;
      i = ~~i, o = o === void 0 ? u : ~~o, i < 0 ? (i += u, i < 0 && (i = 0)) : i > u && (i = u), o < 0 ? (o += u, o < 0 && (o = 0)) : o > u && (o = u), o < i && (o = i);
      const _ = this.subarray(i, o);
      return Object.setPrototypeOf(_, S.prototype), _;
    };
    function _e(c, i, o) {
      if (c % 1 !== 0 || c < 0) throw new RangeError("offset is not uint");
      if (c + i > o) throw new RangeError("Trying to access beyond buffer length");
    }
    S.prototype.readUintLE = S.prototype.readUIntLE = function(i, o, u) {
      i = i >>> 0, o = o >>> 0, u || _e(i, o, this.length);
      let _ = this[i], O = 1, L = 0;
      for (; ++L < o && (O *= 256); )
        _ += this[i + L] * O;
      return _;
    }, S.prototype.readUintBE = S.prototype.readUIntBE = function(i, o, u) {
      i = i >>> 0, o = o >>> 0, u || _e(i, o, this.length);
      let _ = this[i + --o], O = 1;
      for (; o > 0 && (O *= 256); )
        _ += this[i + --o] * O;
      return _;
    }, S.prototype.readUint8 = S.prototype.readUInt8 = function(i, o) {
      return i = i >>> 0, o || _e(i, 1, this.length), this[i];
    }, S.prototype.readUint16LE = S.prototype.readUInt16LE = function(i, o) {
      return i = i >>> 0, o || _e(i, 2, this.length), this[i] | this[i + 1] << 8;
    }, S.prototype.readUint16BE = S.prototype.readUInt16BE = function(i, o) {
      return i = i >>> 0, o || _e(i, 2, this.length), this[i] << 8 | this[i + 1];
    }, S.prototype.readUint32LE = S.prototype.readUInt32LE = function(i, o) {
      return i = i >>> 0, o || _e(i, 4, this.length), (this[i] | this[i + 1] << 8 | this[i + 2] << 16) + this[i + 3] * 16777216;
    }, S.prototype.readUint32BE = S.prototype.readUInt32BE = function(i, o) {
      return i = i >>> 0, o || _e(i, 4, this.length), this[i] * 16777216 + (this[i + 1] << 16 | this[i + 2] << 8 | this[i + 3]);
    }, S.prototype.readBigUInt64LE = He(function(i) {
      i = i >>> 0, it(i, "offset");
      const o = this[i], u = this[i + 7];
      (o === void 0 || u === void 0) && bt(i, this.length - 8);
      const _ = o + this[++i] * 2 ** 8 + this[++i] * 2 ** 16 + this[++i] * 2 ** 24, O = this[++i] + this[++i] * 2 ** 8 + this[++i] * 2 ** 16 + u * 2 ** 24;
      return BigInt(_) + (BigInt(O) << BigInt(32));
    }), S.prototype.readBigUInt64BE = He(function(i) {
      i = i >>> 0, it(i, "offset");
      const o = this[i], u = this[i + 7];
      (o === void 0 || u === void 0) && bt(i, this.length - 8);
      const _ = o * 2 ** 24 + this[++i] * 2 ** 16 + this[++i] * 2 ** 8 + this[++i], O = this[++i] * 2 ** 24 + this[++i] * 2 ** 16 + this[++i] * 2 ** 8 + u;
      return (BigInt(_) << BigInt(32)) + BigInt(O);
    }), S.prototype.readIntLE = function(i, o, u) {
      i = i >>> 0, o = o >>> 0, u || _e(i, o, this.length);
      let _ = this[i], O = 1, L = 0;
      for (; ++L < o && (O *= 256); )
        _ += this[i + L] * O;
      return O *= 128, _ >= O && (_ -= Math.pow(2, 8 * o)), _;
    }, S.prototype.readIntBE = function(i, o, u) {
      i = i >>> 0, o = o >>> 0, u || _e(i, o, this.length);
      let _ = o, O = 1, L = this[i + --_];
      for (; _ > 0 && (O *= 256); )
        L += this[i + --_] * O;
      return O *= 128, L >= O && (L -= Math.pow(2, 8 * o)), L;
    }, S.prototype.readInt8 = function(i, o) {
      return i = i >>> 0, o || _e(i, 1, this.length), this[i] & 128 ? (255 - this[i] + 1) * -1 : this[i];
    }, S.prototype.readInt16LE = function(i, o) {
      i = i >>> 0, o || _e(i, 2, this.length);
      const u = this[i] | this[i + 1] << 8;
      return u & 32768 ? u | 4294901760 : u;
    }, S.prototype.readInt16BE = function(i, o) {
      i = i >>> 0, o || _e(i, 2, this.length);
      const u = this[i + 1] | this[i] << 8;
      return u & 32768 ? u | 4294901760 : u;
    }, S.prototype.readInt32LE = function(i, o) {
      return i = i >>> 0, o || _e(i, 4, this.length), this[i] | this[i + 1] << 8 | this[i + 2] << 16 | this[i + 3] << 24;
    }, S.prototype.readInt32BE = function(i, o) {
      return i = i >>> 0, o || _e(i, 4, this.length), this[i] << 24 | this[i + 1] << 16 | this[i + 2] << 8 | this[i + 3];
    }, S.prototype.readBigInt64LE = He(function(i) {
      i = i >>> 0, it(i, "offset");
      const o = this[i], u = this[i + 7];
      (o === void 0 || u === void 0) && bt(i, this.length - 8);
      const _ = this[i + 4] + this[i + 5] * 2 ** 8 + this[i + 6] * 2 ** 16 + (u << 24);
      return (BigInt(_) << BigInt(32)) + BigInt(o + this[++i] * 2 ** 8 + this[++i] * 2 ** 16 + this[++i] * 2 ** 24);
    }), S.prototype.readBigInt64BE = He(function(i) {
      i = i >>> 0, it(i, "offset");
      const o = this[i], u = this[i + 7];
      (o === void 0 || u === void 0) && bt(i, this.length - 8);
      const _ = (o << 24) + // Overflow
      this[++i] * 2 ** 16 + this[++i] * 2 ** 8 + this[++i];
      return (BigInt(_) << BigInt(32)) + BigInt(this[++i] * 2 ** 24 + this[++i] * 2 ** 16 + this[++i] * 2 ** 8 + u);
    }), S.prototype.readFloatLE = function(i, o) {
      return i = i >>> 0, o || _e(i, 4, this.length), I.read(this, i, !0, 23, 4);
    }, S.prototype.readFloatBE = function(i, o) {
      return i = i >>> 0, o || _e(i, 4, this.length), I.read(this, i, !1, 23, 4);
    }, S.prototype.readDoubleLE = function(i, o) {
      return i = i >>> 0, o || _e(i, 8, this.length), I.read(this, i, !0, 52, 8);
    }, S.prototype.readDoubleBE = function(i, o) {
      return i = i >>> 0, o || _e(i, 8, this.length), I.read(this, i, !1, 52, 8);
    };
    function be(c, i, o, u, _, O) {
      if (!S.isBuffer(c)) throw new TypeError('"buffer" argument must be a Buffer instance');
      if (i > _ || i < O) throw new RangeError('"value" argument is out of bounds');
      if (o + u > c.length) throw new RangeError("Index out of range");
    }
    S.prototype.writeUintLE = S.prototype.writeUIntLE = function(i, o, u, _) {
      if (i = +i, o = o >>> 0, u = u >>> 0, !_) {
        const ee = Math.pow(2, 8 * u) - 1;
        be(this, i, o, u, ee, 0);
      }
      let O = 1, L = 0;
      for (this[o] = i & 255; ++L < u && (O *= 256); )
        this[o + L] = i / O & 255;
      return o + u;
    }, S.prototype.writeUintBE = S.prototype.writeUIntBE = function(i, o, u, _) {
      if (i = +i, o = o >>> 0, u = u >>> 0, !_) {
        const ee = Math.pow(2, 8 * u) - 1;
        be(this, i, o, u, ee, 0);
      }
      let O = u - 1, L = 1;
      for (this[o + O] = i & 255; --O >= 0 && (L *= 256); )
        this[o + O] = i / L & 255;
      return o + u;
    }, S.prototype.writeUint8 = S.prototype.writeUInt8 = function(i, o, u) {
      return i = +i, o = o >>> 0, u || be(this, i, o, 1, 255, 0), this[o] = i & 255, o + 1;
    }, S.prototype.writeUint16LE = S.prototype.writeUInt16LE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || be(this, i, o, 2, 65535, 0), this[o] = i & 255, this[o + 1] = i >>> 8, o + 2;
    }, S.prototype.writeUint16BE = S.prototype.writeUInt16BE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || be(this, i, o, 2, 65535, 0), this[o] = i >>> 8, this[o + 1] = i & 255, o + 2;
    }, S.prototype.writeUint32LE = S.prototype.writeUInt32LE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || be(this, i, o, 4, 4294967295, 0), this[o + 3] = i >>> 24, this[o + 2] = i >>> 16, this[o + 1] = i >>> 8, this[o] = i & 255, o + 4;
    }, S.prototype.writeUint32BE = S.prototype.writeUInt32BE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || be(this, i, o, 4, 4294967295, 0), this[o] = i >>> 24, this[o + 1] = i >>> 16, this[o + 2] = i >>> 8, this[o + 3] = i & 255, o + 4;
    };
    function tt(c, i, o, u, _) {
      Pn(i, u, _, c, o, 7);
      let O = Number(i & BigInt(4294967295));
      c[o++] = O, O = O >> 8, c[o++] = O, O = O >> 8, c[o++] = O, O = O >> 8, c[o++] = O;
      let L = Number(i >> BigInt(32) & BigInt(4294967295));
      return c[o++] = L, L = L >> 8, c[o++] = L, L = L >> 8, c[o++] = L, L = L >> 8, c[o++] = L, o;
    }
    function rt(c, i, o, u, _) {
      Pn(i, u, _, c, o, 7);
      let O = Number(i & BigInt(4294967295));
      c[o + 7] = O, O = O >> 8, c[o + 6] = O, O = O >> 8, c[o + 5] = O, O = O >> 8, c[o + 4] = O;
      let L = Number(i >> BigInt(32) & BigInt(4294967295));
      return c[o + 3] = L, L = L >> 8, c[o + 2] = L, L = L >> 8, c[o + 1] = L, L = L >> 8, c[o] = L, o + 8;
    }
    S.prototype.writeBigUInt64LE = He(function(i, o = 0) {
      return tt(this, i, o, BigInt(0), BigInt("0xffffffffffffffff"));
    }), S.prototype.writeBigUInt64BE = He(function(i, o = 0) {
      return rt(this, i, o, BigInt(0), BigInt("0xffffffffffffffff"));
    }), S.prototype.writeIntLE = function(i, o, u, _) {
      if (i = +i, o = o >>> 0, !_) {
        const ge = Math.pow(2, 8 * u - 1);
        be(this, i, o, u, ge - 1, -ge);
      }
      let O = 0, L = 1, ee = 0;
      for (this[o] = i & 255; ++O < u && (L *= 256); )
        i < 0 && ee === 0 && this[o + O - 1] !== 0 && (ee = 1), this[o + O] = (i / L >> 0) - ee & 255;
      return o + u;
    }, S.prototype.writeIntBE = function(i, o, u, _) {
      if (i = +i, o = o >>> 0, !_) {
        const ge = Math.pow(2, 8 * u - 1);
        be(this, i, o, u, ge - 1, -ge);
      }
      let O = u - 1, L = 1, ee = 0;
      for (this[o + O] = i & 255; --O >= 0 && (L *= 256); )
        i < 0 && ee === 0 && this[o + O + 1] !== 0 && (ee = 1), this[o + O] = (i / L >> 0) - ee & 255;
      return o + u;
    }, S.prototype.writeInt8 = function(i, o, u) {
      return i = +i, o = o >>> 0, u || be(this, i, o, 1, 127, -128), i < 0 && (i = 255 + i + 1), this[o] = i & 255, o + 1;
    }, S.prototype.writeInt16LE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || be(this, i, o, 2, 32767, -32768), this[o] = i & 255, this[o + 1] = i >>> 8, o + 2;
    }, S.prototype.writeInt16BE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || be(this, i, o, 2, 32767, -32768), this[o] = i >>> 8, this[o + 1] = i & 255, o + 2;
    }, S.prototype.writeInt32LE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || be(this, i, o, 4, 2147483647, -2147483648), this[o] = i & 255, this[o + 1] = i >>> 8, this[o + 2] = i >>> 16, this[o + 3] = i >>> 24, o + 4;
    }, S.prototype.writeInt32BE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || be(this, i, o, 4, 2147483647, -2147483648), i < 0 && (i = 4294967295 + i + 1), this[o] = i >>> 24, this[o + 1] = i >>> 16, this[o + 2] = i >>> 8, this[o + 3] = i & 255, o + 4;
    }, S.prototype.writeBigInt64LE = He(function(i, o = 0) {
      return tt(this, i, o, -BigInt("0x8000000000000000"), BigInt("0x7fffffffffffffff"));
    }), S.prototype.writeBigInt64BE = He(function(i, o = 0) {
      return rt(this, i, o, -BigInt("0x8000000000000000"), BigInt("0x7fffffffffffffff"));
    });
    function $e(c, i, o, u, _, O) {
      if (o + u > c.length) throw new RangeError("Index out of range");
      if (o < 0) throw new RangeError("Index out of range");
    }
    function Le(c, i, o, u, _) {
      return i = +i, o = o >>> 0, _ || $e(c, i, o, 4), I.write(c, i, o, u, 23, 4), o + 4;
    }
    S.prototype.writeFloatLE = function(i, o, u) {
      return Le(this, i, o, !0, u);
    }, S.prototype.writeFloatBE = function(i, o, u) {
      return Le(this, i, o, !1, u);
    };
    function ke(c, i, o, u, _) {
      return i = +i, o = o >>> 0, _ || $e(c, i, o, 8), I.write(c, i, o, u, 52, 8), o + 8;
    }
    S.prototype.writeDoubleLE = function(i, o, u) {
      return ke(this, i, o, !0, u);
    }, S.prototype.writeDoubleBE = function(i, o, u) {
      return ke(this, i, o, !1, u);
    }, S.prototype.copy = function(i, o, u, _) {
      if (!S.isBuffer(i)) throw new TypeError("argument should be a Buffer");
      if (u || (u = 0), !_ && _ !== 0 && (_ = this.length), o >= i.length && (o = i.length), o || (o = 0), _ > 0 && _ < u && (_ = u), _ === u || i.length === 0 || this.length === 0) return 0;
      if (o < 0)
        throw new RangeError("targetStart out of bounds");
      if (u < 0 || u >= this.length) throw new RangeError("Index out of range");
      if (_ < 0) throw new RangeError("sourceEnd out of bounds");
      _ > this.length && (_ = this.length), i.length - o < _ - u && (_ = i.length - o + u);
      const O = _ - u;
      return this === i && typeof B.prototype.copyWithin == "function" ? this.copyWithin(o, u, _) : B.prototype.set.call(
        i,
        this.subarray(u, _),
        o
      ), O;
    }, S.prototype.fill = function(i, o, u, _) {
      if (typeof i == "string") {
        if (typeof o == "string" ? (_ = o, o = 0, u = this.length) : typeof u == "string" && (_ = u, u = this.length), _ !== void 0 && typeof _ != "string")
          throw new TypeError("encoding must be a string");
        if (typeof _ == "string" && !S.isEncoding(_))
          throw new TypeError("Unknown encoding: " + _);
        if (i.length === 1) {
          const L = i.charCodeAt(0);
          (_ === "utf8" && L < 128 || _ === "latin1") && (i = L);
        }
      } else typeof i == "number" ? i = i & 255 : typeof i == "boolean" && (i = Number(i));
      if (o < 0 || this.length < o || this.length < u)
        throw new RangeError("Out of range index");
      if (u <= o)
        return this;
      o = o >>> 0, u = u === void 0 ? this.length : u >>> 0, i || (i = 0);
      let O;
      if (typeof i == "number")
        for (O = o; O < u; ++O)
          this[O] = i;
      else {
        const L = S.isBuffer(i) ? i : S.from(i, _), ee = L.length;
        if (ee === 0)
          throw new TypeError('The value "' + i + '" is invalid for argument "value"');
        for (O = 0; O < u - o; ++O)
          this[O + o] = L[O % ee];
      }
      return this;
    };
    const nt = {};
    function br(c, i, o) {
      nt[c] = class extends o {
        constructor() {
          super(), Object.defineProperty(this, "message", {
            value: i.apply(this, arguments),
            writable: !0,
            configurable: !0
          }), this.name = `${this.name} [${c}]`, this.stack, delete this.name;
        }
        get code() {
          return c;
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
          return `${this.name} [${c}]: ${this.message}`;
        }
      };
    }
    br(
      "ERR_BUFFER_OUT_OF_BOUNDS",
      function(c) {
        return c ? `${c} is outside of buffer bounds` : "Attempt to access memory outside buffer bounds";
      },
      RangeError
    ), br(
      "ERR_INVALID_ARG_TYPE",
      function(c, i) {
        return `The "${c}" argument must be of type number. Received type ${typeof i}`;
      },
      TypeError
    ), br(
      "ERR_OUT_OF_RANGE",
      function(c, i, o) {
        let u = `The value of "${c}" is out of range.`, _ = o;
        return Number.isInteger(o) && Math.abs(o) > 2 ** 32 ? _ = Fn(String(o)) : typeof o == "bigint" && (_ = String(o), (o > BigInt(2) ** BigInt(32) || o < -(BigInt(2) ** BigInt(32))) && (_ = Fn(_)), _ += "n"), u += ` It must be ${i}. Received ${_}`, u;
      },
      RangeError
    );
    function Fn(c) {
      let i = "", o = c.length;
      const u = c[0] === "-" ? 1 : 0;
      for (; o >= u + 4; o -= 3)
        i = `_${c.slice(o - 3, o)}${i}`;
      return `${c.slice(0, o)}${i}`;
    }
    function ns(c, i, o) {
      it(i, "offset"), (c[i] === void 0 || c[i + o] === void 0) && bt(i, c.length - (o + 1));
    }
    function Pn(c, i, o, u, _, O) {
      if (c > o || c < i) {
        const L = typeof i == "bigint" ? "n" : "";
        let ee;
        throw i === 0 || i === BigInt(0) ? ee = `>= 0${L} and < 2${L} ** ${(O + 1) * 8}${L}` : ee = `>= -(2${L} ** ${(O + 1) * 8 - 1}${L}) and < 2 ** ${(O + 1) * 8 - 1}${L}`, new nt.ERR_OUT_OF_RANGE("value", ee, c);
      }
      ns(u, _, O);
    }
    function it(c, i) {
      if (typeof c != "number")
        throw new nt.ERR_INVALID_ARG_TYPE(i, "number", c);
    }
    function bt(c, i, o) {
      throw Math.floor(c) !== c ? (it(c, o), new nt.ERR_OUT_OF_RANGE("offset", "an integer", c)) : i < 0 ? new nt.ERR_BUFFER_OUT_OF_BOUNDS() : new nt.ERR_OUT_OF_RANGE(
        "offset",
        `>= 0 and <= ${i}`,
        c
      );
    }
    const is = /[^+/0-9A-Za-z-_]/g;
    function os(c) {
      if (c = c.split("=")[0], c = c.trim().replace(is, ""), c.length < 2) return "";
      for (; c.length % 4 !== 0; )
        c = c + "=";
      return c;
    }
    function Er(c, i) {
      i = i || 1 / 0;
      let o;
      const u = c.length;
      let _ = null;
      const O = [];
      for (let L = 0; L < u; ++L) {
        if (o = c.charCodeAt(L), o > 55295 && o < 57344) {
          if (!_) {
            if (o > 56319) {
              (i -= 3) > -1 && O.push(239, 191, 189);
              continue;
            } else if (L + 1 === u) {
              (i -= 3) > -1 && O.push(239, 191, 189);
              continue;
            }
            _ = o;
            continue;
          }
          if (o < 56320) {
            (i -= 3) > -1 && O.push(239, 191, 189), _ = o;
            continue;
          }
          o = (_ - 55296 << 10 | o - 56320) + 65536;
        } else _ && (i -= 3) > -1 && O.push(239, 191, 189);
        if (_ = null, o < 128) {
          if ((i -= 1) < 0) break;
          O.push(o);
        } else if (o < 2048) {
          if ((i -= 2) < 0) break;
          O.push(
            o >> 6 | 192,
            o & 63 | 128
          );
        } else if (o < 65536) {
          if ((i -= 3) < 0) break;
          O.push(
            o >> 12 | 224,
            o >> 6 & 63 | 128,
            o & 63 | 128
          );
        } else if (o < 1114112) {
          if ((i -= 4) < 0) break;
          O.push(
            o >> 18 | 240,
            o >> 12 & 63 | 128,
            o >> 6 & 63 | 128,
            o & 63 | 128
          );
        } else
          throw new Error("Invalid code point");
      }
      return O;
    }
    function ss(c) {
      const i = [];
      for (let o = 0; o < c.length; ++o)
        i.push(c.charCodeAt(o) & 255);
      return i;
    }
    function as(c, i) {
      let o, u, _;
      const O = [];
      for (let L = 0; L < c.length && !((i -= 2) < 0); ++L)
        o = c.charCodeAt(L), u = o >> 8, _ = o % 256, O.push(_), O.push(u);
      return O;
    }
    function Bn(c) {
      return v.toByteArray(os(c));
    }
    function jt(c, i, o, u) {
      let _;
      for (_ = 0; _ < u && !(_ + o >= i.length || _ >= c.length); ++_)
        i[_ + o] = c[_];
      return _;
    }
    function xe(c, i) {
      return c instanceof i || c != null && c.constructor != null && c.constructor.name != null && c.constructor.name === i.name;
    }
    function vr(c) {
      return c !== c;
    }
    const cs = function() {
      const c = "0123456789abcdef", i = new Array(256);
      for (let o = 0; o < 16; ++o) {
        const u = o * 16;
        for (let _ = 0; _ < 16; ++_)
          i[u + _] = c[o] + c[_];
      }
      return i;
    }();
    function He(c) {
      return typeof BigInt > "u" ? ls : c;
    }
    function ls() {
      throw new Error("BigInt not supported");
    }
  })(e);
  const g = e.Buffer;
  r.Blob = e.Blob, r.BlobOptions = e.BlobOptions, r.Buffer = e.Buffer, r.File = e.File, r.FileOptions = e.FileOptions, r.INSPECT_MAX_BYTES = e.INSPECT_MAX_BYTES, r.SlowBuffer = e.SlowBuffer, r.TranscodeEncoding = e.TranscodeEncoding, r.atob = e.atob, r.btoa = e.btoa, r.constants = e.constants, r.default = g, r.isAscii = e.isAscii, r.isUtf8 = e.isUtf8, r.kMaxLength = e.kMaxLength, r.kStringMaxLength = e.kStringMaxLength, r.resolveObjectURL = e.resolveObjectURL, r.transcode = e.transcode;
})(Ze);
const Se = /* @__PURE__ */ eo(Ze);
var tn = { exports: {} }, Rr, qn;
function oa() {
  if (qn) return Rr;
  qn = 1;
  var r = 1e3, e = r * 60, t = e * 60, n = t * 24, s = n * 7, a = n * 365.25;
  Rr = function(w, A) {
    A = A || {};
    var C = typeof w;
    if (C === "string" && w.length > 0)
      return l(w);
    if (C === "number" && isFinite(w))
      return A.long ? d(w) : p(w);
    throw new Error(
      "val is not a non-empty string or a valid number. val=" + JSON.stringify(w)
    );
  };
  function l(w) {
    if (w = String(w), !(w.length > 100)) {
      var A = /^(-?(?:\d+)?\.?\d+) *(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)?$/i.exec(
        w
      );
      if (A) {
        var C = parseFloat(A[1]), N = (A[2] || "ms").toLowerCase();
        switch (N) {
          case "years":
          case "year":
          case "yrs":
          case "yr":
          case "y":
            return C * a;
          case "weeks":
          case "week":
          case "w":
            return C * s;
          case "days":
          case "day":
          case "d":
            return C * n;
          case "hours":
          case "hour":
          case "hrs":
          case "hr":
          case "h":
            return C * t;
          case "minutes":
          case "minute":
          case "mins":
          case "min":
          case "m":
            return C * e;
          case "seconds":
          case "second":
          case "secs":
          case "sec":
          case "s":
            return C * r;
          case "milliseconds":
          case "millisecond":
          case "msecs":
          case "msec":
          case "ms":
            return C;
          default:
            return;
        }
      }
    }
  }
  function p(w) {
    var A = Math.abs(w);
    return A >= n ? Math.round(w / n) + "d" : A >= t ? Math.round(w / t) + "h" : A >= e ? Math.round(w / e) + "m" : A >= r ? Math.round(w / r) + "s" : w + "ms";
  }
  function d(w) {
    var A = Math.abs(w);
    return A >= n ? y(w, A, n, "day") : A >= t ? y(w, A, t, "hour") : A >= e ? y(w, A, e, "minute") : A >= r ? y(w, A, r, "second") : w + " ms";
  }
  function y(w, A, C, N) {
    var x = A >= C * 1.5;
    return Math.round(w / C) + " " + N + (x ? "s" : "");
  }
  return Rr;
}
function sa(r) {
  t.debug = t, t.default = t, t.coerce = d, t.disable = l, t.enable = s, t.enabled = p, t.humanize = oa(), t.destroy = y, Object.keys(r).forEach((w) => {
    t[w] = r[w];
  }), t.names = [], t.skips = [], t.formatters = {};
  function e(w) {
    let A = 0;
    for (let C = 0; C < w.length; C++)
      A = (A << 5) - A + w.charCodeAt(C), A |= 0;
    return t.colors[Math.abs(A) % t.colors.length];
  }
  t.selectColor = e;
  function t(w) {
    let A, C = null, N, x;
    function U(...M) {
      if (!U.enabled)
        return;
      const g = U, b = Number(/* @__PURE__ */ new Date()), v = b - (A || b);
      g.diff = v, g.prev = A, g.curr = b, A = b, M[0] = t.coerce(M[0]), typeof M[0] != "string" && M.unshift("%O");
      let I = 0;
      M[0] = M[0].replace(/%([a-zA-Z%])/g, ($, B) => {
        if ($ === "%%")
          return "%";
        I++;
        const j = t.formatters[B];
        if (typeof j == "function") {
          const W = M[I];
          $ = j.call(g, W), M.splice(I, 1), I--;
        }
        return $;
      }), t.formatArgs.call(g, M), (g.log || t.log).apply(g, M);
    }
    return U.namespace = w, U.useColors = t.useColors(), U.color = t.selectColor(w), U.extend = n, U.destroy = t.destroy, Object.defineProperty(U, "enabled", {
      enumerable: !0,
      configurable: !1,
      get: () => C !== null ? C : (N !== t.namespaces && (N = t.namespaces, x = t.enabled(w)), x),
      set: (M) => {
        C = M;
      }
    }), typeof t.init == "function" && t.init(U), U;
  }
  function n(w, A) {
    const C = t(this.namespace + (typeof A > "u" ? ":" : A) + w);
    return C.log = this.log, C;
  }
  function s(w) {
    t.save(w), t.namespaces = w, t.names = [], t.skips = [];
    const A = (typeof w == "string" ? w : "").trim().replace(/\s+/g, ",").split(",").filter(Boolean);
    for (const C of A)
      C[0] === "-" ? t.skips.push(C.slice(1)) : t.names.push(C);
  }
  function a(w, A) {
    let C = 0, N = 0, x = -1, U = 0;
    for (; C < w.length; )
      if (N < A.length && (A[N] === w[C] || A[N] === "*"))
        A[N] === "*" ? (x = N, U = C, N++) : (C++, N++);
      else if (x !== -1)
        N = x + 1, U++, C = U;
      else
        return !1;
    for (; N < A.length && A[N] === "*"; )
      N++;
    return N === A.length;
  }
  function l() {
    const w = [
      ...t.names,
      ...t.skips.map((A) => "-" + A)
    ].join(",");
    return t.enable(""), w;
  }
  function p(w) {
    for (const A of t.skips)
      if (a(w, A))
        return !1;
    for (const A of t.names)
      if (a(w, A))
        return !0;
    return !1;
  }
  function d(w) {
    return w instanceof Error ? w.stack || w.message : w;
  }
  function y() {
    console.warn("Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`.");
  }
  return t.enable(t.load()), t;
}
var aa = sa;
(function(r, e) {
  e.formatArgs = n, e.save = s, e.load = a, e.useColors = t, e.storage = l(), e.destroy = /* @__PURE__ */ (() => {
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
    let w = 0, A = 0;
    d[0].replace(/%[a-zA-Z%]/g, (C) => {
      C !== "%%" && (w++, C === "%c" && (A = w));
    }), d.splice(A, 0, y);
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
    return !d && typeof Z < "u" && "env" in Z && (d = Z.env.DEBUG), d;
  }
  function l() {
    try {
      return localStorage;
    } catch {
    }
  }
  r.exports = aa(e);
  const { formatters: p } = r.exports;
  p.j = function(d) {
    try {
      return JSON.stringify(d);
    } catch (y) {
      return "[UnexpectedJSONParseError]: " + y.message;
    }
  };
})(tn, tn.exports);
var fr = tn.exports, _n = { exports: {} }, ht = typeof Reflect == "object" ? Reflect : null, Gn = ht && typeof ht.apply == "function" ? ht.apply : function(e, t, n) {
  return Function.prototype.apply.call(e, t, n);
}, zt;
ht && typeof ht.ownKeys == "function" ? zt = ht.ownKeys : Object.getOwnPropertySymbols ? zt = function(e) {
  return Object.getOwnPropertyNames(e).concat(Object.getOwnPropertySymbols(e));
} : zt = function(e) {
  return Object.getOwnPropertyNames(e);
};
function ca(r) {
  console && console.warn && console.warn(r);
}
var oo = Number.isNaN || function(e) {
  return e !== e;
};
function fe() {
  fe.init.call(this);
}
_n.exports = fe;
_n.exports.once = ha;
fe.EventEmitter = fe;
fe.prototype._events = void 0;
fe.prototype._eventsCount = 0;
fe.prototype._maxListeners = void 0;
var zn = 10;
function ur(r) {
  if (typeof r != "function")
    throw new TypeError('The "listener" argument must be of type Function. Received type ' + typeof r);
}
Object.defineProperty(fe, "defaultMaxListeners", {
  enumerable: !0,
  get: function() {
    return zn;
  },
  set: function(r) {
    if (typeof r != "number" || r < 0 || oo(r))
      throw new RangeError('The value of "defaultMaxListeners" is out of range. It must be a non-negative number. Received ' + r + ".");
    zn = r;
  }
});
fe.init = function() {
  (this._events === void 0 || this._events === Object.getPrototypeOf(this)._events) && (this._events = /* @__PURE__ */ Object.create(null), this._eventsCount = 0), this._maxListeners = this._maxListeners || void 0;
};
fe.prototype.setMaxListeners = function(e) {
  if (typeof e != "number" || e < 0 || oo(e))
    throw new RangeError('The value of "n" is out of range. It must be a non-negative number. Received ' + e + ".");
  return this._maxListeners = e, this;
};
function so(r) {
  return r._maxListeners === void 0 ? fe.defaultMaxListeners : r._maxListeners;
}
fe.prototype.getMaxListeners = function() {
  return so(this);
};
fe.prototype.emit = function(e) {
  for (var t = [], n = 1; n < arguments.length; n++) t.push(arguments[n]);
  var s = e === "error", a = this._events;
  if (a !== void 0)
    s = s && a.error === void 0;
  else if (!s)
    return !1;
  if (s) {
    var l;
    if (t.length > 0 && (l = t[0]), l instanceof Error)
      throw l;
    var p = new Error("Unhandled error." + (l ? " (" + l.message + ")" : ""));
    throw p.context = l, p;
  }
  var d = a[e];
  if (d === void 0)
    return !1;
  if (typeof d == "function")
    Gn(d, this, t);
  else
    for (var y = d.length, w = uo(d, y), n = 0; n < y; ++n)
      Gn(w[n], this, t);
  return !0;
};
function ao(r, e, t, n) {
  var s, a, l;
  if (ur(t), a = r._events, a === void 0 ? (a = r._events = /* @__PURE__ */ Object.create(null), r._eventsCount = 0) : (a.newListener !== void 0 && (r.emit(
    "newListener",
    e,
    t.listener ? t.listener : t
  ), a = r._events), l = a[e]), l === void 0)
    l = a[e] = t, ++r._eventsCount;
  else if (typeof l == "function" ? l = a[e] = n ? [t, l] : [l, t] : n ? l.unshift(t) : l.push(t), s = so(r), s > 0 && l.length > s && !l.warned) {
    l.warned = !0;
    var p = new Error("Possible EventEmitter memory leak detected. " + l.length + " " + String(e) + " listeners added. Use emitter.setMaxListeners() to increase limit");
    p.name = "MaxListenersExceededWarning", p.emitter = r, p.type = e, p.count = l.length, ca(p);
  }
  return r;
}
fe.prototype.addListener = function(e, t) {
  return ao(this, e, t, !1);
};
fe.prototype.on = fe.prototype.addListener;
fe.prototype.prependListener = function(e, t) {
  return ao(this, e, t, !0);
};
function la() {
  if (!this.fired)
    return this.target.removeListener(this.type, this.wrapFn), this.fired = !0, arguments.length === 0 ? this.listener.call(this.target) : this.listener.apply(this.target, arguments);
}
function co(r, e, t) {
  var n = { fired: !1, wrapFn: void 0, target: r, type: e, listener: t }, s = la.bind(n);
  return s.listener = t, n.wrapFn = s, s;
}
fe.prototype.once = function(e, t) {
  return ur(t), this.on(e, co(this, e, t)), this;
};
fe.prototype.prependOnceListener = function(e, t) {
  return ur(t), this.prependListener(e, co(this, e, t)), this;
};
fe.prototype.removeListener = function(e, t) {
  var n, s, a, l, p;
  if (ur(t), s = this._events, s === void 0)
    return this;
  if (n = s[e], n === void 0)
    return this;
  if (n === t || n.listener === t)
    --this._eventsCount === 0 ? this._events = /* @__PURE__ */ Object.create(null) : (delete s[e], s.removeListener && this.emit("removeListener", e, n.listener || t));
  else if (typeof n != "function") {
    for (a = -1, l = n.length - 1; l >= 0; l--)
      if (n[l] === t || n[l].listener === t) {
        p = n[l].listener, a = l;
        break;
      }
    if (a < 0)
      return this;
    a === 0 ? n.shift() : fa(n, a), n.length === 1 && (s[e] = n[0]), s.removeListener !== void 0 && this.emit("removeListener", e, p || t);
  }
  return this;
};
fe.prototype.off = fe.prototype.removeListener;
fe.prototype.removeAllListeners = function(e) {
  var t, n, s;
  if (n = this._events, n === void 0)
    return this;
  if (n.removeListener === void 0)
    return arguments.length === 0 ? (this._events = /* @__PURE__ */ Object.create(null), this._eventsCount = 0) : n[e] !== void 0 && (--this._eventsCount === 0 ? this._events = /* @__PURE__ */ Object.create(null) : delete n[e]), this;
  if (arguments.length === 0) {
    var a = Object.keys(n), l;
    for (s = 0; s < a.length; ++s)
      l = a[s], l !== "removeListener" && this.removeAllListeners(l);
    return this.removeAllListeners("removeListener"), this._events = /* @__PURE__ */ Object.create(null), this._eventsCount = 0, this;
  }
  if (t = n[e], typeof t == "function")
    this.removeListener(e, t);
  else if (t !== void 0)
    for (s = t.length - 1; s >= 0; s--)
      this.removeListener(e, t[s]);
  return this;
};
function lo(r, e, t) {
  var n = r._events;
  if (n === void 0)
    return [];
  var s = n[e];
  return s === void 0 ? [] : typeof s == "function" ? t ? [s.listener || s] : [s] : t ? ua(s) : uo(s, s.length);
}
fe.prototype.listeners = function(e) {
  return lo(this, e, !0);
};
fe.prototype.rawListeners = function(e) {
  return lo(this, e, !1);
};
fe.listenerCount = function(r, e) {
  return typeof r.listenerCount == "function" ? r.listenerCount(e) : fo.call(r, e);
};
fe.prototype.listenerCount = fo;
function fo(r) {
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
fe.prototype.eventNames = function() {
  return this._eventsCount > 0 ? zt(this._events) : [];
};
function uo(r, e) {
  for (var t = new Array(e), n = 0; n < e; ++n)
    t[n] = r[n];
  return t;
}
function fa(r, e) {
  for (; e + 1 < r.length; e++)
    r[e] = r[e + 1];
  r.pop();
}
function ua(r) {
  for (var e = new Array(r.length), t = 0; t < e.length; ++t)
    e[t] = r[t].listener || r[t];
  return e;
}
function ha(r, e) {
  return new Promise(function(t, n) {
    function s(l) {
      r.removeListener(e, a), n(l);
    }
    function a() {
      typeof r.removeListener == "function" && r.removeListener("error", s), t([].slice.call(arguments));
    }
    ho(r, e, a, { once: !0 }), e !== "error" && da(r, s, { once: !0 });
  });
}
function da(r, e, t) {
  typeof r.on == "function" && ho(r, "error", e, t);
}
function ho(r, e, t, n) {
  if (typeof r.on == "function")
    n.once ? r.once(e, t) : r.on(e, t);
  else if (typeof r.addEventListener == "function")
    r.addEventListener(e, function s(a) {
      n.once && r.removeEventListener(e, s), t(a);
    });
  else
    throw new TypeError('The "emitter" argument must be of type EventEmitter. Received type ' + typeof r);
}
var hr = _n.exports, mn = { exports: {} }, pa = po;
function po(r, e) {
  if (r && e) return po(r)(e);
  if (typeof r != "function")
    throw new TypeError("need wrapper function");
  return Object.keys(r).forEach(function(n) {
    t[n] = r[n];
  }), t;
  function t() {
    for (var n = new Array(arguments.length), s = 0; s < n.length; s++)
      n[s] = arguments[s];
    var a = r.apply(this, n), l = n[n.length - 1];
    return typeof a == "function" && a !== l && Object.keys(l).forEach(function(p) {
      a[p] = l[p];
    }), a;
  }
}
var yo = pa;
mn.exports = yo(Vt);
mn.exports.strict = yo(go);
Vt.proto = Vt(function() {
  Object.defineProperty(Function.prototype, "once", {
    value: function() {
      return Vt(this);
    },
    configurable: !0
  }), Object.defineProperty(Function.prototype, "onceStrict", {
    value: function() {
      return go(this);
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
function go(r) {
  var e = function() {
    if (e.called)
      throw new Error(e.onceError);
    return e.called = !0, e.value = r.apply(this, arguments);
  }, t = r.name || "Function wrapped with `once`";
  return e.onceError = t + " shouldn't be called more than once", e.called = !1, e;
}
var ya = mn.exports;
/*! queue-microtask. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
let Vn;
var dr = typeof queueMicrotask == "function" ? queueMicrotask.bind(typeof window < "u" ? window : Oe) : (r) => (Vn || (Vn = Promise.resolve())).then(r).catch((e) => setTimeout(() => {
  throw e;
}, 0));
/*! run-parallel. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
var ga = _a;
const wa = dr;
function _a(r, e) {
  let t, n, s, a = !0;
  Array.isArray(r) ? (t = [], n = r.length) : (s = Object.keys(r), t = {}, n = s.length);
  function l(d) {
    function y() {
      e && e(d, t), e = null;
    }
    a ? wa(y) : y();
  }
  function p(d, y, w) {
    t[d] = w, (--n === 0 || y) && l(y);
  }
  n ? s ? s.forEach(function(d) {
    r[d](function(y, w) {
      p(d, y, w);
    });
  }) : r.forEach(function(d, y) {
    d(function(w, A) {
      p(y, w, A);
    });
  }) : l(null), a = !1;
}
var ma = function() {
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
  function s(l, p) {
    for (var d in l)
      p[d] = l[d];
  }
  n.from && n.alloc && n.allocUnsafe && n.allocUnsafeSlow ? r.exports = t : (s(t, e), e.Buffer = a);
  function a(l, p, d) {
    return n(l, p, d);
  }
  a.prototype = Object.create(n.prototype), s(n, a), a.from = function(l, p, d) {
    if (typeof l == "number")
      throw new TypeError("Argument must not be a number");
    return n(l, p, d);
  }, a.alloc = function(l, p, d) {
    if (typeof l != "number")
      throw new TypeError("Argument must be a number");
    var y = n(l);
    return p !== void 0 ? typeof d == "string" ? y.fill(p, d) : y.fill(p) : y.fill(0), y;
  }, a.allocUnsafe = function(l) {
    if (typeof l != "number")
      throw new TypeError("Argument must be a number");
    return n(l);
  }, a.allocUnsafeSlow = function(l) {
    if (typeof l != "number")
      throw new TypeError("Argument must be a number");
    return t.SlowBuffer(l);
  };
})(nn, nn.exports);
var wo = nn.exports, Tr = 65536, ba = 4294967295;
function Ea() {
  throw new Error(`Secure random number generation is not supported by this browser.
Use Chrome, Firefox or Internet Explorer 11`);
}
var va = wo.Buffer, rr = Oe.crypto || Oe.msCrypto;
rr && rr.getRandomValues ? rn.exports = Sa : rn.exports = Ea;
function Sa(r, e) {
  if (r > ba) throw new RangeError("requested too many random bytes");
  var t = va.allocUnsafe(r);
  if (r > 0)
    if (r > Tr)
      for (var n = 0; n < r; n += Tr)
        rr.getRandomValues(t.slice(n, n + Tr));
    else
      rr.getRandomValues(t);
  return typeof e == "function" ? Z.nextTick(function() {
    e(null, t);
  }) : t;
}
var bn = rn.exports, on = { exports: {} }, _o = hr.EventEmitter, En = {}, mo = {}, bo = function() {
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
  var l = Object.getOwnPropertySymbols(e);
  if (l.length !== 1 || l[0] !== t || !Object.prototype.propertyIsEnumerable.call(e, t))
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
}, Aa = bo, pr = function() {
  return Aa() && !!Symbol.toStringTag;
}, Eo = Object, Ra = Error, Ta = EvalError, Oa = RangeError, Ca = ReferenceError, vo = SyntaxError, Bt = TypeError, Ia = URIError, xa = Math.abs, Fa = Math.floor, Pa = Math.max, Ba = Math.min, La = Math.pow, ka = Math.round, Ma = Number.isNaN || function(e) {
  return e !== e;
}, Na = Ma, Da = function(e) {
  return Na(e) || e === 0 ? e : e < 0 ? -1 : 1;
}, ja = Object.getOwnPropertyDescriptor, Yt = ja;
if (Yt)
  try {
    Yt([], "length");
  } catch {
    Yt = null;
  }
var wt = Yt, Jt = Object.defineProperty || !1;
if (Jt)
  try {
    Jt({}, "a", { value: 1 });
  } catch {
    Jt = !1;
  }
var yr = Jt, Or, Yn;
function Ua() {
  if (Yn) return Or;
  Yn = 1;
  var r = typeof Symbol < "u" && Symbol, e = bo;
  return Or = function() {
    return typeof r != "function" || typeof Symbol != "function" || typeof r("foo") != "symbol" || typeof Symbol("bar") != "symbol" ? !1 : e();
  }, Or;
}
var So = typeof Reflect < "u" && Reflect.getPrototypeOf || null, $a = Eo, Ao = $a.getPrototypeOf || null, Ha = "Function.prototype.bind called on incompatible ", Wa = Object.prototype.toString, qa = Math.max, Ga = "[object Function]", Jn = function(e, t) {
  for (var n = [], s = 0; s < e.length; s += 1)
    n[s] = e[s];
  for (var a = 0; a < t.length; a += 1)
    n[a + e.length] = t[a];
  return n;
}, za = function(e, t) {
  for (var n = [], s = t, a = 0; s < e.length; s += 1, a += 1)
    n[a] = e[s];
  return n;
}, Va = function(r, e) {
  for (var t = "", n = 0; n < r.length; n += 1)
    t += r[n], n + 1 < r.length && (t += e);
  return t;
}, Ya = function(e) {
  var t = this;
  if (typeof t != "function" || Wa.apply(t) !== Ga)
    throw new TypeError(Ha + t);
  for (var n = za(arguments, 1), s, a = function() {
    if (this instanceof s) {
      var w = t.apply(
        this,
        Jn(n, arguments)
      );
      return Object(w) === w ? w : this;
    }
    return t.apply(
      e,
      Jn(n, arguments)
    );
  }, l = qa(0, t.length - n.length), p = [], d = 0; d < l; d++)
    p[d] = "$" + d;
  if (s = Function("binder", "return function (" + Va(p, ",") + "){ return binder.apply(this,arguments); }")(a), t.prototype) {
    var y = function() {
    };
    y.prototype = t.prototype, s.prototype = new y(), y.prototype = null;
  }
  return s;
}, Ja = Ya, Lt = Function.prototype.bind || Ja, vn = Function.prototype.call, Sn = Function.prototype.apply, Ka = typeof Reflect < "u" && Reflect && Reflect.apply, Xa = Lt, Za = Sn, Qa = vn, ec = Ka, Ro = ec || Xa.call(Qa, Za), tc = Lt, rc = Bt, nc = vn, ic = Ro, An = function(e) {
  if (e.length < 1 || typeof e[0] != "function")
    throw new rc("a function is required");
  return ic(tc, nc, e);
}, oc = An, Kn = wt, To;
try {
  To = /** @type {{ __proto__?: typeof Array.prototype }} */
  [].__proto__ === Array.prototype;
} catch (r) {
  if (!r || typeof r != "object" || !("code" in r) || r.code !== "ERR_PROTO_ACCESS")
    throw r;
}
var Cr = !!To && Kn && Kn(
  Object.prototype,
  /** @type {keyof typeof Object.prototype} */
  "__proto__"
), Oo = Object, Xn = Oo.getPrototypeOf, sc = Cr && typeof Cr.get == "function" ? oc([Cr.get]) : typeof Xn == "function" ? (
  /** @type {import('./get')} */
  function(e) {
    return Xn(e == null ? e : Oo(e));
  }
) : !1, Zn = So, Qn = Ao, ei = sc, Rn = Zn ? function(e) {
  return Zn(e);
} : Qn ? function(e) {
  if (!e || typeof e != "object" && typeof e != "function")
    throw new TypeError("getProto: not an object");
  return Qn(e);
} : ei ? function(e) {
  return ei(e);
} : null, ac = Function.prototype.call, cc = Object.prototype.hasOwnProperty, lc = Lt, Co = lc.call(ac, cc), te, fc = Eo, uc = Ra, hc = Ta, dc = Oa, pc = Ca, yt = vo, dt = Bt, yc = Ia, gc = xa, wc = Fa, _c = Pa, mc = Ba, bc = La, Ec = ka, vc = Da, Io = Function, Ir = function(r) {
  try {
    return Io('"use strict"; return (' + r + ").constructor;")();
  } catch {
  }
}, Ft = wt, Sc = yr, xr = function() {
  throw new dt();
}, Ac = Ft ? function() {
  try {
    return arguments.callee, xr;
  } catch {
    try {
      return Ft(arguments, "callee").get;
    } catch {
      return xr;
    }
  }
}() : xr, st = Ua()(), Ee = Rn, Rc = Ao, Tc = So, xo = Sn, kt = vn, ct = {}, Oc = typeof Uint8Array > "u" || !Ee ? te : Ee(Uint8Array), Xe = {
  __proto__: null,
  "%AggregateError%": typeof AggregateError > "u" ? te : AggregateError,
  "%Array%": Array,
  "%ArrayBuffer%": typeof ArrayBuffer > "u" ? te : ArrayBuffer,
  "%ArrayIteratorPrototype%": st && Ee ? Ee([][Symbol.iterator]()) : te,
  "%AsyncFromSyncIteratorPrototype%": te,
  "%AsyncFunction%": ct,
  "%AsyncGenerator%": ct,
  "%AsyncGeneratorFunction%": ct,
  "%AsyncIteratorPrototype%": ct,
  "%Atomics%": typeof Atomics > "u" ? te : Atomics,
  "%BigInt%": typeof BigInt > "u" ? te : BigInt,
  "%BigInt64Array%": typeof BigInt64Array > "u" ? te : BigInt64Array,
  "%BigUint64Array%": typeof BigUint64Array > "u" ? te : BigUint64Array,
  "%Boolean%": Boolean,
  "%DataView%": typeof DataView > "u" ? te : DataView,
  "%Date%": Date,
  "%decodeURI%": decodeURI,
  "%decodeURIComponent%": decodeURIComponent,
  "%encodeURI%": encodeURI,
  "%encodeURIComponent%": encodeURIComponent,
  "%Error%": uc,
  "%eval%": eval,
  // eslint-disable-line no-eval
  "%EvalError%": hc,
  "%Float16Array%": typeof Float16Array > "u" ? te : Float16Array,
  "%Float32Array%": typeof Float32Array > "u" ? te : Float32Array,
  "%Float64Array%": typeof Float64Array > "u" ? te : Float64Array,
  "%FinalizationRegistry%": typeof FinalizationRegistry > "u" ? te : FinalizationRegistry,
  "%Function%": Io,
  "%GeneratorFunction%": ct,
  "%Int8Array%": typeof Int8Array > "u" ? te : Int8Array,
  "%Int16Array%": typeof Int16Array > "u" ? te : Int16Array,
  "%Int32Array%": typeof Int32Array > "u" ? te : Int32Array,
  "%isFinite%": isFinite,
  "%isNaN%": isNaN,
  "%IteratorPrototype%": st && Ee ? Ee(Ee([][Symbol.iterator]())) : te,
  "%JSON%": typeof JSON == "object" ? JSON : te,
  "%Map%": typeof Map > "u" ? te : Map,
  "%MapIteratorPrototype%": typeof Map > "u" || !st || !Ee ? te : Ee((/* @__PURE__ */ new Map())[Symbol.iterator]()),
  "%Math%": Math,
  "%Number%": Number,
  "%Object%": fc,
  "%Object.getOwnPropertyDescriptor%": Ft,
  "%parseFloat%": parseFloat,
  "%parseInt%": parseInt,
  "%Promise%": typeof Promise > "u" ? te : Promise,
  "%Proxy%": typeof Proxy > "u" ? te : Proxy,
  "%RangeError%": dc,
  "%ReferenceError%": pc,
  "%Reflect%": typeof Reflect > "u" ? te : Reflect,
  "%RegExp%": RegExp,
  "%Set%": typeof Set > "u" ? te : Set,
  "%SetIteratorPrototype%": typeof Set > "u" || !st || !Ee ? te : Ee((/* @__PURE__ */ new Set())[Symbol.iterator]()),
  "%SharedArrayBuffer%": typeof SharedArrayBuffer > "u" ? te : SharedArrayBuffer,
  "%String%": String,
  "%StringIteratorPrototype%": st && Ee ? Ee(""[Symbol.iterator]()) : te,
  "%Symbol%": st ? Symbol : te,
  "%SyntaxError%": yt,
  "%ThrowTypeError%": Ac,
  "%TypedArray%": Oc,
  "%TypeError%": dt,
  "%Uint8Array%": typeof Uint8Array > "u" ? te : Uint8Array,
  "%Uint8ClampedArray%": typeof Uint8ClampedArray > "u" ? te : Uint8ClampedArray,
  "%Uint16Array%": typeof Uint16Array > "u" ? te : Uint16Array,
  "%Uint32Array%": typeof Uint32Array > "u" ? te : Uint32Array,
  "%URIError%": yc,
  "%WeakMap%": typeof WeakMap > "u" ? te : WeakMap,
  "%WeakRef%": typeof WeakRef > "u" ? te : WeakRef,
  "%WeakSet%": typeof WeakSet > "u" ? te : WeakSet,
  "%Function.prototype.call%": kt,
  "%Function.prototype.apply%": xo,
  "%Object.defineProperty%": Sc,
  "%Object.getPrototypeOf%": Rc,
  "%Math.abs%": gc,
  "%Math.floor%": wc,
  "%Math.max%": _c,
  "%Math.min%": mc,
  "%Math.pow%": bc,
  "%Math.round%": Ec,
  "%Math.sign%": vc,
  "%Reflect.getPrototypeOf%": Tc
};
if (Ee)
  try {
    null.error;
  } catch (r) {
    var Cc = Ee(Ee(r));
    Xe["%Error.prototype%"] = Cc;
  }
var Ic = function r(e) {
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
    s && Ee && (t = Ee(s.prototype));
  }
  return Xe[e] = t, t;
}, ti = {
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
}, Mt = Lt, nr = Co, xc = Mt.call(kt, Array.prototype.concat), Fc = Mt.call(xo, Array.prototype.splice), ri = Mt.call(kt, String.prototype.replace), ir = Mt.call(kt, String.prototype.slice), Pc = Mt.call(kt, RegExp.prototype.exec), Bc = /[^%.[\]]+|\[(?:(-?\d+(?:\.\d+)?)|(["'])((?:(?!\2)[^\\]|\\.)*?)\2)\]|(?=(?:\.|\[\])(?:\.|\[\]|%$))/g, Lc = /\\(\\)?/g, kc = function(e) {
  var t = ir(e, 0, 1), n = ir(e, -1);
  if (t === "%" && n !== "%")
    throw new yt("invalid intrinsic syntax, expected closing `%`");
  if (n === "%" && t !== "%")
    throw new yt("invalid intrinsic syntax, expected opening `%`");
  var s = [];
  return ri(e, Bc, function(a, l, p, d) {
    s[s.length] = p ? ri(d, Lc, "$1") : l || a;
  }), s;
}, Mc = function(e, t) {
  var n = e, s;
  if (nr(ti, n) && (s = ti[n], n = "%" + s[0] + "%"), nr(Xe, n)) {
    var a = Xe[n];
    if (a === ct && (a = Ic(n)), typeof a > "u" && !t)
      throw new dt("intrinsic " + e + " exists, but is not available. Please file an issue!");
    return {
      alias: s,
      name: n,
      value: a
    };
  }
  throw new yt("intrinsic " + e + " does not exist!");
}, Fo = function(e, t) {
  if (typeof e != "string" || e.length === 0)
    throw new dt("intrinsic name must be a non-empty string");
  if (arguments.length > 1 && typeof t != "boolean")
    throw new dt('"allowMissing" argument must be a boolean');
  if (Pc(/^%?[^%]*%?$/, e) === null)
    throw new yt("`%` may not be present anywhere but at the beginning and end of the intrinsic name");
  var n = kc(e), s = n.length > 0 ? n[0] : "", a = Mc("%" + s + "%", t), l = a.name, p = a.value, d = !1, y = a.alias;
  y && (s = y[0], Fc(n, xc([0, 1], y)));
  for (var w = 1, A = !0; w < n.length; w += 1) {
    var C = n[w], N = ir(C, 0, 1), x = ir(C, -1);
    if ((N === '"' || N === "'" || N === "`" || x === '"' || x === "'" || x === "`") && N !== x)
      throw new yt("property names with quotes must have matching quotes");
    if ((C === "constructor" || !A) && (d = !0), s += "." + C, l = "%" + s + "%", nr(Xe, l))
      p = Xe[l];
    else if (p != null) {
      if (!(C in p)) {
        if (!t)
          throw new dt("base intrinsic for " + e + " exists, but the property is not available.");
        return;
      }
      if (Ft && w + 1 >= n.length) {
        var U = Ft(p, C);
        A = !!U, A && "get" in U && !("originalValue" in U.get) ? p = U.get : p = p[C];
      } else
        A = nr(p, C), p = p[C];
      A && !d && (Xe[l] = p);
    }
  }
  return p;
}, Po = Fo, Bo = An, Nc = Bo([Po("%String.prototype.indexOf%")]), Nt = function(e, t) {
  var n = (
    /** @type {(this: unknown, ...args: unknown[]) => unknown} */
    Po(e, !!t)
  );
  return typeof n == "function" && Nc(e, ".prototype.") > -1 ? Bo(
    /** @type {const} */
    [n]
  ) : n;
}, Dc = pr(), jc = Nt, sn = jc("Object.prototype.toString"), gr = function(e) {
  return Dc && e && typeof e == "object" && Symbol.toStringTag in e ? !1 : sn(e) === "[object Arguments]";
}, Lo = function(e) {
  return gr(e) ? !0 : e !== null && typeof e == "object" && "length" in e && typeof e.length == "number" && e.length >= 0 && sn(e) !== "[object Array]" && "callee" in e && sn(e.callee) === "[object Function]";
}, Uc = function() {
  return gr(arguments);
}();
gr.isLegacyArguments = Lo;
var $c = Uc ? gr : Lo, ni = Nt, Hc = pr(), Wc = Co, qc = wt, an;
if (Hc) {
  var Gc = ni("RegExp.prototype.exec"), ii = {}, Fr = function() {
    throw ii;
  }, oi = {
    toString: Fr,
    valueOf: Fr
  };
  typeof Symbol.toPrimitive == "symbol" && (oi[Symbol.toPrimitive] = Fr), an = function(e) {
    if (!e || typeof e != "object")
      return !1;
    var t = (
      /** @type {NonNullable<typeof gOPD>} */
      qc(
        /** @type {{ lastIndex?: unknown }} */
        e,
        "lastIndex"
      )
    ), n = t && Wc(t, "value");
    if (!n)
      return !1;
    try {
      Gc(
        e,
        /** @type {string} */
        /** @type {unknown} */
        oi
      );
    } catch (s) {
      return s === ii;
    }
  };
} else {
  var zc = ni("Object.prototype.toString"), Vc = "[object RegExp]";
  an = function(e) {
    return !e || typeof e != "object" && typeof e != "function" ? !1 : zc(e) === Vc;
  };
}
var Yc = an, Jc = Nt, Kc = Yc, Xc = Jc("RegExp.prototype.exec"), Zc = Bt, Qc = function(e) {
  if (!Kc(e))
    throw new Zc("`regex` must be a RegExp");
  return function(n) {
    return Xc(e, n) !== null;
  };
}, Pr, si;
function el() {
  if (si) return Pr;
  si = 1;
  const r = (
    /** @type {GeneratorFunctionConstructor} */
    (function* () {
    }).constructor
  );
  return Pr = () => r, Pr;
}
var ko = Nt, tl = Qc, rl = tl(/^\s*(?:function)?\*/), nl = pr(), ai = Rn, il = ko("Object.prototype.toString"), ol = ko("Function.prototype.toString"), sl = el(), al = function(e) {
  if (typeof e != "function")
    return !1;
  if (rl(ol(e)))
    return !0;
  if (!nl) {
    var t = il(e);
    return t === "[object GeneratorFunction]";
  }
  if (!ai)
    return !1;
  var n = sl();
  return n && ai(e) === n.prototype;
}, Mo = Function.prototype.toString, ft = typeof Reflect == "object" && Reflect !== null && Reflect.apply, cn, Kt;
if (typeof ft == "function" && typeof Object.defineProperty == "function")
  try {
    cn = Object.defineProperty({}, "length", {
      get: function() {
        throw Kt;
      }
    }), Kt = {}, ft(function() {
      throw 42;
    }, null, cn);
  } catch (r) {
    r !== Kt && (ft = null);
  }
else
  ft = null;
var cl = /^\s*class\b/, ln = function(e) {
  try {
    var t = Mo.call(e);
    return cl.test(t);
  } catch {
    return !1;
  }
}, Br = function(e) {
  try {
    return ln(e) ? !1 : (Mo.call(e), !0);
  } catch {
    return !1;
  }
}, Xt = Object.prototype.toString, ll = "[object Object]", fl = "[object Function]", ul = "[object GeneratorFunction]", hl = "[object HTMLAllCollection]", dl = "[object HTML document.all class]", pl = "[object HTMLCollection]", yl = typeof Symbol == "function" && !!Symbol.toStringTag, gl = !(0 in [,]), fn = function() {
  return !1;
};
if (typeof document == "object") {
  var wl = document.all;
  Xt.call(wl) === Xt.call(document.all) && (fn = function(e) {
    if ((gl || !e) && (typeof e > "u" || typeof e == "object"))
      try {
        var t = Xt.call(e);
        return (t === hl || t === dl || t === pl || t === ll) && e("") == null;
      } catch {
      }
    return !1;
  });
}
var _l = ft ? function(e) {
  if (fn(e))
    return !0;
  if (!e || typeof e != "function" && typeof e != "object")
    return !1;
  try {
    ft(e, null, cn);
  } catch (t) {
    if (t !== Kt)
      return !1;
  }
  return !ln(e) && Br(e);
} : function(e) {
  if (fn(e))
    return !0;
  if (!e || typeof e != "function" && typeof e != "object")
    return !1;
  if (yl)
    return Br(e);
  if (ln(e))
    return !1;
  var t = Xt.call(e);
  return t !== fl && t !== ul && !/^\[object HTML/.test(t) ? !1 : Br(e);
}, ml = _l, bl = Object.prototype.toString, No = Object.prototype.hasOwnProperty, El = function(e, t, n) {
  for (var s = 0, a = e.length; s < a; s++)
    No.call(e, s) && (n == null ? t(e[s], s, e) : t.call(n, e[s], s, e));
}, vl = function(e, t, n) {
  for (var s = 0, a = e.length; s < a; s++)
    n == null ? t(e.charAt(s), s, e) : t.call(n, e.charAt(s), s, e);
}, Sl = function(e, t, n) {
  for (var s in e)
    No.call(e, s) && (n == null ? t(e[s], s, e) : t.call(n, e[s], s, e));
};
function Al(r) {
  return bl.call(r) === "[object Array]";
}
var Rl = function(e, t, n) {
  if (!ml(t))
    throw new TypeError("iterator must be a function");
  var s;
  arguments.length >= 3 && (s = n), Al(e) ? El(e, t, s) : typeof e == "string" ? vl(e, t, s) : Sl(e, t, s);
}, Tl = [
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
], Lr = Tl, Ol = typeof globalThis > "u" ? Oe : globalThis, Cl = function() {
  for (var e = [], t = 0; t < Lr.length; t++)
    typeof Ol[Lr[t]] == "function" && (e[e.length] = Lr[t]);
  return e;
}, Do = { exports: {} }, ci = yr, Il = vo, at = Bt, li = wt, xl = function(e, t, n) {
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
  var s = arguments.length > 3 ? arguments[3] : null, a = arguments.length > 4 ? arguments[4] : null, l = arguments.length > 5 ? arguments[5] : null, p = arguments.length > 6 ? arguments[6] : !1, d = !!li && li(e, t);
  if (ci)
    ci(e, t, {
      configurable: l === null && d ? d.configurable : !l,
      enumerable: s === null && d ? d.enumerable : !s,
      value: n,
      writable: a === null && d ? d.writable : !a
    });
  else if (p || !s && !a && !l)
    e[t] = n;
  else
    throw new Il("This environment does not support defining a property as non-configurable, non-writable, or non-enumerable.");
}, un = yr, jo = function() {
  return !!un;
};
jo.hasArrayLengthDefineBug = function() {
  if (!un)
    return null;
  try {
    return un([], "length", { value: 1 }).length !== 1;
  } catch {
    return !0;
  }
};
var Fl = jo, Pl = Fo, fi = xl, Bl = Fl(), ui = wt, hi = Bt, Ll = Pl("%Math.floor%"), kl = function(e, t) {
  if (typeof e != "function")
    throw new hi("`fn` is not a function");
  if (typeof t != "number" || t < 0 || t > 4294967295 || Ll(t) !== t)
    throw new hi("`length` must be a positive 32-bit integer");
  var n = arguments.length > 2 && !!arguments[2], s = !0, a = !0;
  if ("length" in e && ui) {
    var l = ui(e, "length");
    l && !l.configurable && (s = !1), l && !l.writable && (a = !1);
  }
  return (s || a || !n) && (Bl ? fi(
    /** @type {Parameters<define>[0]} */
    e,
    "length",
    t,
    !0,
    !0
  ) : fi(
    /** @type {Parameters<define>[0]} */
    e,
    "length",
    t
  )), e;
}, Ml = Lt, Nl = Sn, Dl = Ro, jl = function() {
  return Dl(Ml, Nl, arguments);
};
(function(r) {
  var e = kl, t = yr, n = An, s = jl;
  r.exports = function(l) {
    var p = n(arguments), d = 1 + l.length - (arguments.length - 1);
    return e(
      p,
      d > 0 ? d : 0,
      !0
    );
  }, t ? t(r.exports, "apply", { value: s }) : r.exports.apply = s;
})(Do);
var Ul = Do.exports, or = Rl, $l = Cl, di = Ul, Tn = Nt, Zt = wt, Ht = Rn, Hl = Tn("Object.prototype.toString"), Uo = pr(), pi = typeof globalThis > "u" ? Oe : globalThis, hn = $l(), On = Tn("String.prototype.slice"), Wl = Tn("Array.prototype.indexOf", !0) || function(e, t) {
  for (var n = 0; n < e.length; n += 1)
    if (e[n] === t)
      return n;
  return -1;
}, sr = { __proto__: null };
Uo && Zt && Ht ? or(hn, function(r) {
  var e = new pi[r]();
  if (Symbol.toStringTag in e && Ht) {
    var t = Ht(e), n = Zt(t, Symbol.toStringTag);
    if (!n && t) {
      var s = Ht(t);
      n = Zt(s, Symbol.toStringTag);
    }
    if (n && n.get) {
      var a = di(n.get);
      sr[
        /** @type {`$${TypedArrayName}`} */
        "$" + r
      ] = a;
    }
  }
}) : or(hn, function(r) {
  var e = new pi[r](), t = e.slice || e.set;
  if (t) {
    var n = (
      /** @type {typeof BoundSlice | typeof BoundSet} */
      // @ts-expect-error TODO FIXME
      di(t)
    );
    sr[
      /** @type {`$${TypedArrayName}`} */
      "$" + r
    ] = n;
  }
});
function ql(r) {
  var e = !1;
  return or(
    /** @type {Record<`$${TypedArrayName}`, Getter>} */
    sr,
    /** @param {Getter} getter @param {`$${TypedArrayName}`} typedArray */
    function(t, n) {
      if (!e)
        try {
          "$" + t(r) === n && (e = /** @type {TypedArrayName} */
          On(n, 1));
        } catch {
        }
    }
  ), e;
}
function Gl(r) {
  var e = !1;
  return or(
    /** @type {Record<`$${TypedArrayName}`, Getter>} */
    sr,
    /** @param {Getter} getter @param {`$${TypedArrayName}`} name */
    function(t, n) {
      if (!e)
        try {
          t(r), e = /** @type {TypedArrayName} */
          On(n, 1);
        } catch {
        }
    }
  ), e;
}
function zl(r) {
  return Wl(hn, r) > -1;
}
function Vl(r) {
  if (!r || typeof r != "object")
    return !1;
  if (!Uo) {
    var e = On(Hl(r), 8, -1);
    return zl(e) ? e : e !== "Object" ? !1 : Gl(r);
  }
  return Zt ? ql(r) : null;
}
var $o = Vl, Yl = $o, Jl = function(e) {
  return !!Yl(e);
};
(function(r) {
  var e = $c, t = al, n = $o, s = Jl;
  function a(k) {
    return k.call.bind(k);
  }
  var l = typeof BigInt < "u", p = typeof Symbol < "u", d = a(Object.prototype.toString), y = a(Number.prototype.valueOf), w = a(String.prototype.valueOf), A = a(Boolean.prototype.valueOf);
  if (l)
    var C = a(BigInt.prototype.valueOf);
  if (p)
    var N = a(Symbol.prototype.valueOf);
  function x(k, et) {
    if (typeof k != "object")
      return !1;
    try {
      return et(k), !0;
    } catch {
      return !1;
    }
  }
  r.isArgumentsObject = e, r.isGeneratorFunction = t, r.isTypedArray = s;
  function U(k) {
    return typeof Promise < "u" && k instanceof Promise || k !== null && typeof k == "object" && typeof k.then == "function" && typeof k.catch == "function";
  }
  r.isPromise = U;
  function M(k) {
    return typeof ArrayBuffer < "u" && ArrayBuffer.isView ? ArrayBuffer.isView(k) : s(k) || P(k);
  }
  r.isArrayBufferView = M;
  function g(k) {
    return n(k) === "Uint8Array";
  }
  r.isUint8Array = g;
  function b(k) {
    return n(k) === "Uint8ClampedArray";
  }
  r.isUint8ClampedArray = b;
  function v(k) {
    return n(k) === "Uint16Array";
  }
  r.isUint16Array = v;
  function I(k) {
    return n(k) === "Uint32Array";
  }
  r.isUint32Array = I;
  function R(k) {
    return n(k) === "Int8Array";
  }
  r.isInt8Array = R;
  function $(k) {
    return n(k) === "Int16Array";
  }
  r.isInt16Array = $;
  function B(k) {
    return n(k) === "Int32Array";
  }
  r.isInt32Array = B;
  function j(k) {
    return n(k) === "Float32Array";
  }
  r.isFloat32Array = j;
  function W(k) {
    return n(k) === "Float64Array";
  }
  r.isFloat64Array = W;
  function J(k) {
    return n(k) === "BigInt64Array";
  }
  r.isBigInt64Array = J;
  function Q(k) {
    return n(k) === "BigUint64Array";
  }
  r.isBigUint64Array = Q;
  function S(k) {
    return d(k) === "[object Map]";
  }
  S.working = typeof Map < "u" && S(/* @__PURE__ */ new Map());
  function ne(k) {
    return typeof Map > "u" ? !1 : S.working ? S(k) : k instanceof Map;
  }
  r.isMap = ne;
  function ie(k) {
    return d(k) === "[object Set]";
  }
  ie.working = typeof Set < "u" && ie(/* @__PURE__ */ new Set());
  function se(k) {
    return typeof Set > "u" ? !1 : ie.working ? ie(k) : k instanceof Set;
  }
  r.isSet = se;
  function le(k) {
    return d(k) === "[object WeakMap]";
  }
  le.working = typeof WeakMap < "u" && le(/* @__PURE__ */ new WeakMap());
  function he(k) {
    return typeof WeakMap > "u" ? !1 : le.working ? le(k) : k instanceof WeakMap;
  }
  r.isWeakMap = he;
  function ye(k) {
    return d(k) === "[object WeakSet]";
  }
  ye.working = typeof WeakSet < "u" && ye(/* @__PURE__ */ new WeakSet());
  function de(k) {
    return ye(k);
  }
  r.isWeakSet = de;
  function ve(k) {
    return d(k) === "[object ArrayBuffer]";
  }
  ve.working = typeof ArrayBuffer < "u" && ve(new ArrayBuffer());
  function Ce(k) {
    return typeof ArrayBuffer > "u" ? !1 : ve.working ? ve(k) : k instanceof ArrayBuffer;
  }
  r.isArrayBuffer = Ce;
  function T(k) {
    return d(k) === "[object DataView]";
  }
  T.working = typeof ArrayBuffer < "u" && typeof DataView < "u" && T(new DataView(new ArrayBuffer(1), 0, 1));
  function P(k) {
    return typeof DataView > "u" ? !1 : T.working ? T(k) : k instanceof DataView;
  }
  r.isDataView = P;
  var H = typeof SharedArrayBuffer < "u" ? SharedArrayBuffer : void 0;
  function K(k) {
    return d(k) === "[object SharedArrayBuffer]";
  }
  function m(k) {
    return typeof H > "u" ? !1 : (typeof K.working > "u" && (K.working = K(new H())), K.working ? K(k) : k instanceof H);
  }
  r.isSharedArrayBuffer = m;
  function E(k) {
    return d(k) === "[object AsyncFunction]";
  }
  r.isAsyncFunction = E;
  function F(k) {
    return d(k) === "[object Map Iterator]";
  }
  r.isMapIterator = F;
  function q(k) {
    return d(k) === "[object Set Iterator]";
  }
  r.isSetIterator = q;
  function Y(k) {
    return d(k) === "[object Generator]";
  }
  r.isGeneratorObject = Y;
  function f(k) {
    return d(k) === "[object WebAssembly.Module]";
  }
  r.isWebAssemblyCompiledModule = f;
  function h(k) {
    return x(k, y);
  }
  r.isNumberObject = h;
  function D(k) {
    return x(k, w);
  }
  r.isStringObject = D;
  function G(k) {
    return x(k, A);
  }
  r.isBooleanObject = G;
  function ae(k) {
    return l && x(k, C);
  }
  r.isBigIntObject = ae;
  function X(k) {
    return p && x(k, N);
  }
  r.isSymbolObject = X;
  function ce(k) {
    return h(k) || D(k) || G(k) || ae(k) || X(k);
  }
  r.isBoxedPrimitive = ce;
  function Ie(k) {
    return typeof Uint8Array < "u" && (Ce(k) || m(k));
  }
  r.isAnyArrayBuffer = Ie, ["isProxy", "isExternal", "isModuleNamespaceObject"].forEach(function(k) {
    Object.defineProperty(r, k, {
      enumerable: !1,
      value: function() {
        throw new Error(k + " is not supported in userland");
      }
    });
  });
})(mo);
var Kl = function(e) {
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
var _t = dn.exports;
(function(r) {
  var e = Object.getOwnPropertyDescriptors || function(P) {
    for (var H = Object.keys(P), K = {}, m = 0; m < H.length; m++)
      K[H[m]] = Object.getOwnPropertyDescriptor(P, H[m]);
    return K;
  }, t = /%[sdj%]/g;
  r.format = function(T) {
    if (!R(T)) {
      for (var P = [], H = 0; H < arguments.length; H++)
        P.push(l(arguments[H]));
      return P.join(" ");
    }
    for (var H = 1, K = arguments, m = K.length, E = String(T).replace(t, function(q) {
      if (q === "%%") return "%";
      if (H >= m) return q;
      switch (q) {
        case "%s":
          return String(K[H++]);
        case "%d":
          return Number(K[H++]);
        case "%j":
          try {
            return JSON.stringify(K[H++]);
          } catch {
            return "[Circular]";
          }
        default:
          return q;
      }
    }), F = K[H]; H < m; F = K[++H])
      b(F) || !W(F) ? E += " " + F : E += " " + l(F);
    return E;
  }, r.deprecate = function(T, P) {
    if (typeof Z < "u" && Z.noDeprecation === !0)
      return T;
    if (typeof Z > "u")
      return function() {
        return r.deprecate(T, P).apply(this, arguments);
      };
    var H = !1;
    function K() {
      if (!H) {
        if (Z.throwDeprecation)
          throw new Error(P);
        Z.traceDeprecation ? console.trace(P) : console.error(P), H = !0;
      }
      return T.apply(this, arguments);
    }
    return K;
  };
  var n = {}, s = /^$/;
  if (Z.env.NODE_DEBUG) {
    var a = Z.env.NODE_DEBUG;
    a = a.replace(/[|\\{}()[\]^$+?.]/g, "\\$&").replace(/\*/g, ".*").replace(/,/g, "$|^").toUpperCase(), s = new RegExp("^" + a + "$", "i");
  }
  r.debuglog = function(T) {
    if (T = T.toUpperCase(), !n[T])
      if (s.test(T)) {
        var P = Z.pid;
        n[T] = function() {
          var H = r.format.apply(r, arguments);
          console.error("%s %d: %s", T, P, H);
        };
      } else
        n[T] = function() {
        };
    return n[T];
  };
  function l(T, P) {
    var H = {
      seen: [],
      stylize: d
    };
    return arguments.length >= 3 && (H.depth = arguments[2]), arguments.length >= 4 && (H.colors = arguments[3]), g(P) ? H.showHidden = P : P && r._extend(H, P), B(H.showHidden) && (H.showHidden = !1), B(H.depth) && (H.depth = 2), B(H.colors) && (H.colors = !1), B(H.customInspect) && (H.customInspect = !0), H.colors && (H.stylize = p), w(H, T, H.depth);
  }
  r.inspect = l, l.colors = {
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
  }, l.styles = {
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
  function p(T, P) {
    var H = l.styles[P];
    return H ? "\x1B[" + l.colors[H][0] + "m" + T + "\x1B[" + l.colors[H][1] + "m" : T;
  }
  function d(T, P) {
    return T;
  }
  function y(T) {
    var P = {};
    return T.forEach(function(H, K) {
      P[H] = !0;
    }), P;
  }
  function w(T, P, H) {
    if (T.customInspect && P && S(P.inspect) && // Filter out the util module, it's inspect function is special
    P.inspect !== r.inspect && // Also filter out any prototype objects using the circular check.
    !(P.constructor && P.constructor.prototype === P)) {
      var K = P.inspect(H, T);
      return R(K) || (K = w(T, K, H)), K;
    }
    var m = A(T, P);
    if (m)
      return m;
    var E = Object.keys(P), F = y(E);
    if (T.showHidden && (E = Object.getOwnPropertyNames(P)), Q(P) && (E.indexOf("message") >= 0 || E.indexOf("description") >= 0))
      return C(P);
    if (E.length === 0) {
      if (S(P)) {
        var q = P.name ? ": " + P.name : "";
        return T.stylize("[Function" + q + "]", "special");
      }
      if (j(P))
        return T.stylize(RegExp.prototype.toString.call(P), "regexp");
      if (J(P))
        return T.stylize(Date.prototype.toString.call(P), "date");
      if (Q(P))
        return C(P);
    }
    var Y = "", f = !1, h = ["{", "}"];
    if (M(P) && (f = !0, h = ["[", "]"]), S(P)) {
      var D = P.name ? ": " + P.name : "";
      Y = " [Function" + D + "]";
    }
    if (j(P) && (Y = " " + RegExp.prototype.toString.call(P)), J(P) && (Y = " " + Date.prototype.toUTCString.call(P)), Q(P) && (Y = " " + C(P)), E.length === 0 && (!f || P.length == 0))
      return h[0] + Y + h[1];
    if (H < 0)
      return j(P) ? T.stylize(RegExp.prototype.toString.call(P), "regexp") : T.stylize("[Object]", "special");
    T.seen.push(P);
    var G;
    return f ? G = N(T, P, H, F, E) : G = E.map(function(ae) {
      return x(T, P, H, F, ae, f);
    }), T.seen.pop(), U(G, Y, h);
  }
  function A(T, P) {
    if (B(P))
      return T.stylize("undefined", "undefined");
    if (R(P)) {
      var H = "'" + JSON.stringify(P).replace(/^"|"$/g, "").replace(/'/g, "\\'").replace(/\\"/g, '"') + "'";
      return T.stylize(H, "string");
    }
    if (I(P))
      return T.stylize("" + P, "number");
    if (g(P))
      return T.stylize("" + P, "boolean");
    if (b(P))
      return T.stylize("null", "null");
  }
  function C(T) {
    return "[" + Error.prototype.toString.call(T) + "]";
  }
  function N(T, P, H, K, m) {
    for (var E = [], F = 0, q = P.length; F < q; ++F)
      ye(P, String(F)) ? E.push(x(
        T,
        P,
        H,
        K,
        String(F),
        !0
      )) : E.push("");
    return m.forEach(function(Y) {
      Y.match(/^\d+$/) || E.push(x(
        T,
        P,
        H,
        K,
        Y,
        !0
      ));
    }), E;
  }
  function x(T, P, H, K, m, E) {
    var F, q, Y;
    if (Y = Object.getOwnPropertyDescriptor(P, m) || { value: P[m] }, Y.get ? Y.set ? q = T.stylize("[Getter/Setter]", "special") : q = T.stylize("[Getter]", "special") : Y.set && (q = T.stylize("[Setter]", "special")), ye(K, m) || (F = "[" + m + "]"), q || (T.seen.indexOf(Y.value) < 0 ? (b(H) ? q = w(T, Y.value, null) : q = w(T, Y.value, H - 1), q.indexOf(`
`) > -1 && (E ? q = q.split(`
`).map(function(f) {
      return "  " + f;
    }).join(`
`).slice(2) : q = `
` + q.split(`
`).map(function(f) {
      return "   " + f;
    }).join(`
`))) : q = T.stylize("[Circular]", "special")), B(F)) {
      if (E && m.match(/^\d+$/))
        return q;
      F = JSON.stringify("" + m), F.match(/^"([a-zA-Z_][a-zA-Z_0-9]*)"$/) ? (F = F.slice(1, -1), F = T.stylize(F, "name")) : (F = F.replace(/'/g, "\\'").replace(/\\"/g, '"').replace(/(^"|"$)/g, "'"), F = T.stylize(F, "string"));
    }
    return F + ": " + q;
  }
  function U(T, P, H) {
    var K = T.reduce(function(m, E) {
      return E.indexOf(`
`) >= 0, m + E.replace(/\u001b\[\d\d?m/g, "").length + 1;
    }, 0);
    return K > 60 ? H[0] + (P === "" ? "" : P + `
 `) + " " + T.join(`,
  `) + " " + H[1] : H[0] + P + " " + T.join(", ") + " " + H[1];
  }
  r.types = mo;
  function M(T) {
    return Array.isArray(T);
  }
  r.isArray = M;
  function g(T) {
    return typeof T == "boolean";
  }
  r.isBoolean = g;
  function b(T) {
    return T === null;
  }
  r.isNull = b;
  function v(T) {
    return T == null;
  }
  r.isNullOrUndefined = v;
  function I(T) {
    return typeof T == "number";
  }
  r.isNumber = I;
  function R(T) {
    return typeof T == "string";
  }
  r.isString = R;
  function $(T) {
    return typeof T == "symbol";
  }
  r.isSymbol = $;
  function B(T) {
    return T === void 0;
  }
  r.isUndefined = B;
  function j(T) {
    return W(T) && ie(T) === "[object RegExp]";
  }
  r.isRegExp = j, r.types.isRegExp = j;
  function W(T) {
    return typeof T == "object" && T !== null;
  }
  r.isObject = W;
  function J(T) {
    return W(T) && ie(T) === "[object Date]";
  }
  r.isDate = J, r.types.isDate = J;
  function Q(T) {
    return W(T) && (ie(T) === "[object Error]" || T instanceof Error);
  }
  r.isError = Q, r.types.isNativeError = Q;
  function S(T) {
    return typeof T == "function";
  }
  r.isFunction = S;
  function ne(T) {
    return T === null || typeof T == "boolean" || typeof T == "number" || typeof T == "string" || typeof T == "symbol" || // ES6 symbol
    typeof T > "u";
  }
  r.isPrimitive = ne, r.isBuffer = Kl;
  function ie(T) {
    return Object.prototype.toString.call(T);
  }
  function se(T) {
    return T < 10 ? "0" + T.toString(10) : T.toString(10);
  }
  var le = [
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
  function he() {
    var T = /* @__PURE__ */ new Date(), P = [
      se(T.getHours()),
      se(T.getMinutes()),
      se(T.getSeconds())
    ].join(":");
    return [T.getDate(), le[T.getMonth()], P].join(" ");
  }
  r.log = function() {
    console.log("%s - %s", he(), r.format.apply(r, arguments));
  }, r.inherits = _t, r._extend = function(T, P) {
    if (!P || !W(P)) return T;
    for (var H = Object.keys(P), K = H.length; K--; )
      T[H[K]] = P[H[K]];
    return T;
  };
  function ye(T, P) {
    return Object.prototype.hasOwnProperty.call(T, P);
  }
  var de = typeof Symbol < "u" ? Symbol("util.promisify.custom") : void 0;
  r.promisify = function(P) {
    if (typeof P != "function")
      throw new TypeError('The "original" argument must be of type Function');
    if (de && P[de]) {
      var H = P[de];
      if (typeof H != "function")
        throw new TypeError('The "util.promisify.custom" argument must be of type Function');
      return Object.defineProperty(H, de, {
        value: H,
        enumerable: !1,
        writable: !1,
        configurable: !0
      }), H;
    }
    function H() {
      for (var K, m, E = new Promise(function(Y, f) {
        K = Y, m = f;
      }), F = [], q = 0; q < arguments.length; q++)
        F.push(arguments[q]);
      F.push(function(Y, f) {
        Y ? m(Y) : K(f);
      });
      try {
        P.apply(this, F);
      } catch (Y) {
        m(Y);
      }
      return E;
    }
    return Object.setPrototypeOf(H, Object.getPrototypeOf(P)), de && Object.defineProperty(H, de, {
      value: H,
      enumerable: !1,
      writable: !1,
      configurable: !0
    }), Object.defineProperties(
      H,
      e(P)
    );
  }, r.promisify.custom = de;
  function ve(T, P) {
    if (!T) {
      var H = new Error("Promise was rejected with a falsy value");
      H.reason = T, T = H;
    }
    return P(T);
  }
  function Ce(T) {
    if (typeof T != "function")
      throw new TypeError('The "original" argument must be of type Function');
    function P() {
      for (var H = [], K = 0; K < arguments.length; K++)
        H.push(arguments[K]);
      var m = H.pop();
      if (typeof m != "function")
        throw new TypeError("The last argument must be of type Function");
      var E = this, F = function() {
        return m.apply(E, arguments);
      };
      T.apply(this, H).then(
        function(q) {
          Z.nextTick(F.bind(null, null, q));
        },
        function(q) {
          Z.nextTick(ve.bind(null, q, F));
        }
      );
    }
    return Object.setPrototypeOf(P, Object.getPrototypeOf(T)), Object.defineProperties(
      P,
      e(T)
    ), P;
  }
  r.callbackify = Ce;
})(En);
var kr, yi;
function Xl() {
  if (yi) return kr;
  yi = 1;
  function r(x, U) {
    var M = Object.keys(x);
    if (Object.getOwnPropertySymbols) {
      var g = Object.getOwnPropertySymbols(x);
      U && (g = g.filter(function(b) {
        return Object.getOwnPropertyDescriptor(x, b).enumerable;
      })), M.push.apply(M, g);
    }
    return M;
  }
  function e(x) {
    for (var U = 1; U < arguments.length; U++) {
      var M = arguments[U] != null ? arguments[U] : {};
      U % 2 ? r(Object(M), !0).forEach(function(g) {
        t(x, g, M[g]);
      }) : Object.getOwnPropertyDescriptors ? Object.defineProperties(x, Object.getOwnPropertyDescriptors(M)) : r(Object(M)).forEach(function(g) {
        Object.defineProperty(x, g, Object.getOwnPropertyDescriptor(M, g));
      });
    }
    return x;
  }
  function t(x, U, M) {
    return U = l(U), U in x ? Object.defineProperty(x, U, { value: M, enumerable: !0, configurable: !0, writable: !0 }) : x[U] = M, x;
  }
  function n(x, U) {
    if (!(x instanceof U))
      throw new TypeError("Cannot call a class as a function");
  }
  function s(x, U) {
    for (var M = 0; M < U.length; M++) {
      var g = U[M];
      g.enumerable = g.enumerable || !1, g.configurable = !0, "value" in g && (g.writable = !0), Object.defineProperty(x, l(g.key), g);
    }
  }
  function a(x, U, M) {
    return U && s(x.prototype, U), Object.defineProperty(x, "prototype", { writable: !1 }), x;
  }
  function l(x) {
    var U = p(x, "string");
    return typeof U == "symbol" ? U : String(U);
  }
  function p(x, U) {
    if (typeof x != "object" || x === null) return x;
    var M = x[Symbol.toPrimitive];
    if (M !== void 0) {
      var g = M.call(x, U);
      if (typeof g != "object") return g;
      throw new TypeError("@@toPrimitive must return a primitive value.");
    }
    return String(x);
  }
  var d = Ze, y = d.Buffer, w = En, A = w.inspect, C = A && A.custom || "inspect";
  function N(x, U, M) {
    y.prototype.copy.call(x, U, M);
  }
  return kr = /* @__PURE__ */ function() {
    function x() {
      n(this, x), this.head = null, this.tail = null, this.length = 0;
    }
    return a(x, [{
      key: "push",
      value: function(M) {
        var g = {
          data: M,
          next: null
        };
        this.length > 0 ? this.tail.next = g : this.head = g, this.tail = g, ++this.length;
      }
    }, {
      key: "unshift",
      value: function(M) {
        var g = {
          data: M,
          next: this.head
        };
        this.length === 0 && (this.tail = g), this.head = g, ++this.length;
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
        for (var g = this.head, b = "" + g.data; g = g.next; ) b += M + g.data;
        return b;
      }
    }, {
      key: "concat",
      value: function(M) {
        if (this.length === 0) return y.alloc(0);
        for (var g = y.allocUnsafe(M >>> 0), b = this.head, v = 0; b; )
          N(b.data, g, v), v += b.data.length, b = b.next;
        return g;
      }
      // Consumes a specified amount of bytes or characters from the buffered data.
    }, {
      key: "consume",
      value: function(M, g) {
        var b;
        return M < this.head.data.length ? (b = this.head.data.slice(0, M), this.head.data = this.head.data.slice(M)) : M === this.head.data.length ? b = this.shift() : b = g ? this._getString(M) : this._getBuffer(M), b;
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
        var g = this.head, b = 1, v = g.data;
        for (M -= v.length; g = g.next; ) {
          var I = g.data, R = M > I.length ? I.length : M;
          if (R === I.length ? v += I : v += I.slice(0, M), M -= R, M === 0) {
            R === I.length ? (++b, g.next ? this.head = g.next : this.head = this.tail = null) : (this.head = g, g.data = I.slice(R));
            break;
          }
          ++b;
        }
        return this.length -= b, v;
      }
      // Consumes a specified amount of bytes from the buffered data.
    }, {
      key: "_getBuffer",
      value: function(M) {
        var g = y.allocUnsafe(M), b = this.head, v = 1;
        for (b.data.copy(g), M -= b.data.length; b = b.next; ) {
          var I = b.data, R = M > I.length ? I.length : M;
          if (I.copy(g, g.length - M, 0, R), M -= R, M === 0) {
            R === I.length ? (++v, b.next ? this.head = b.next : this.head = this.tail = null) : (this.head = b, b.data = I.slice(R));
            break;
          }
          ++v;
        }
        return this.length -= v, g;
      }
      // Make sure the linked list only shows the minimal necessary information.
    }, {
      key: C,
      value: function(M, g) {
        return A(this, e(e({}, g), {}, {
          // Only inspect one level.
          depth: 0,
          // It should not recurse.
          customInspect: !1
        }));
      }
    }]), x;
  }(), kr;
}
function Zl(r, e) {
  var t = this, n = this._readableState && this._readableState.destroyed, s = this._writableState && this._writableState.destroyed;
  return n || s ? (e ? e(r) : r && (this._writableState ? this._writableState.errorEmitted || (this._writableState.errorEmitted = !0, Z.nextTick(pn, this, r)) : Z.nextTick(pn, this, r)), this) : (this._readableState && (this._readableState.destroyed = !0), this._writableState && (this._writableState.destroyed = !0), this._destroy(r || null, function(a) {
    !e && a ? t._writableState ? t._writableState.errorEmitted ? Z.nextTick(Qt, t) : (t._writableState.errorEmitted = !0, Z.nextTick(gi, t, a)) : Z.nextTick(gi, t, a) : e ? (Z.nextTick(Qt, t), e(a)) : Z.nextTick(Qt, t);
  }), this);
}
function gi(r, e) {
  pn(r, e), Qt(r);
}
function Qt(r) {
  r._writableState && !r._writableState.emitClose || r._readableState && !r._readableState.emitClose || r.emit("close");
}
function Ql() {
  this._readableState && (this._readableState.destroyed = !1, this._readableState.reading = !1, this._readableState.ended = !1, this._readableState.endEmitted = !1), this._writableState && (this._writableState.destroyed = !1, this._writableState.ended = !1, this._writableState.ending = !1, this._writableState.finalCalled = !1, this._writableState.prefinished = !1, this._writableState.finished = !1, this._writableState.errorEmitted = !1);
}
function pn(r, e) {
  r.emit("error", e);
}
function ef(r, e) {
  var t = r._readableState, n = r._writableState;
  t && t.autoDestroy || n && n.autoDestroy ? r.destroy(e) : r.emit("error", e);
}
var Ho = {
  destroy: Zl,
  undestroy: Ql,
  errorOrDestroy: ef
}, Qe = {};
function tf(r, e) {
  r.prototype = Object.create(e.prototype), r.prototype.constructor = r, r.__proto__ = e;
}
var Wo = {};
function Ae(r, e, t) {
  t || (t = Error);
  function n(a, l, p) {
    return typeof e == "string" ? e : e(a, l, p);
  }
  var s = /* @__PURE__ */ function(a) {
    tf(l, a);
    function l(p, d, y) {
      return a.call(this, n(p, d, y)) || this;
    }
    return l;
  }(t);
  s.prototype.name = t.name, s.prototype.code = r, Wo[r] = s;
}
function wi(r, e) {
  if (Array.isArray(r)) {
    var t = r.length;
    return r = r.map(function(n) {
      return String(n);
    }), t > 2 ? "one of ".concat(e, " ").concat(r.slice(0, t - 1).join(", "), ", or ") + r[t - 1] : t === 2 ? "one of ".concat(e, " ").concat(r[0], " or ").concat(r[1]) : "of ".concat(e, " ").concat(r[0]);
  } else
    return "of ".concat(e, " ").concat(String(r));
}
function rf(r, e, t) {
  return r.substr(0, e.length) === e;
}
function nf(r, e, t) {
  return (t === void 0 || t > r.length) && (t = r.length), r.substring(t - e.length, t) === e;
}
function of(r, e, t) {
  return typeof t != "number" && (t = 0), t + e.length > r.length ? !1 : r.indexOf(e, t) !== -1;
}
Ae("ERR_INVALID_OPT_VALUE", function(r, e) {
  return 'The value "' + e + '" is invalid for option "' + r + '"';
}, TypeError);
Ae("ERR_INVALID_ARG_TYPE", function(r, e, t) {
  var n;
  typeof e == "string" && rf(e, "not ") ? (n = "must not be", e = e.replace(/^not /, "")) : n = "must be";
  var s;
  if (nf(r, " argument"))
    s = "The ".concat(r, " ").concat(n, " ").concat(wi(e, "type"));
  else {
    var a = of(r, ".") ? "property" : "argument";
    s = 'The "'.concat(r, '" ').concat(a, " ").concat(n, " ").concat(wi(e, "type"));
  }
  return s += ". Received type ".concat(typeof t), s;
}, TypeError);
Ae("ERR_STREAM_PUSH_AFTER_EOF", "stream.push() after EOF");
Ae("ERR_METHOD_NOT_IMPLEMENTED", function(r) {
  return "The " + r + " method is not implemented";
});
Ae("ERR_STREAM_PREMATURE_CLOSE", "Premature close");
Ae("ERR_STREAM_DESTROYED", function(r) {
  return "Cannot call " + r + " after a stream was destroyed";
});
Ae("ERR_MULTIPLE_CALLBACK", "Callback called multiple times");
Ae("ERR_STREAM_CANNOT_PIPE", "Cannot pipe, not readable");
Ae("ERR_STREAM_WRITE_AFTER_END", "write after end");
Ae("ERR_STREAM_NULL_VALUES", "May not write null values to stream", TypeError);
Ae("ERR_UNKNOWN_ENCODING", function(r) {
  return "Unknown encoding: " + r;
}, TypeError);
Ae("ERR_STREAM_UNSHIFT_AFTER_END_EVENT", "stream.unshift() after end event");
Qe.codes = Wo;
var sf = Qe.codes.ERR_INVALID_OPT_VALUE;
function af(r, e, t) {
  return r.highWaterMark != null ? r.highWaterMark : e ? r[t] : null;
}
function cf(r, e, t, n) {
  var s = af(e, n, t);
  if (s != null) {
    if (!(isFinite(s) && Math.floor(s) === s) || s < 0) {
      var a = n ? t : "highWaterMark";
      throw new sf(a, s);
    }
    return Math.floor(s);
  }
  return r.objectMode ? 16 : 16 * 1024;
}
var qo = {
  getHighWaterMark: cf
}, lf = ff;
function ff(r, e) {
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
    if (!Oe.localStorage) return !1;
  } catch {
    return !1;
  }
  var e = Oe.localStorage[r];
  return e == null ? !1 : String(e).toLowerCase() === "true";
}
var Nr, _i;
function Go() {
  if (_i) return Nr;
  _i = 1, Nr = j;
  function r(m) {
    var E = this;
    this.next = null, this.entry = null, this.finish = function() {
      K(E, m);
    };
  }
  var e;
  j.WritableState = $;
  var t = {
    deprecate: lf
  }, n = _o, s = Ze.Buffer, a = (typeof Oe < "u" ? Oe : typeof window < "u" ? window : typeof self < "u" ? self : {}).Uint8Array || function() {
  };
  function l(m) {
    return s.from(m);
  }
  function p(m) {
    return s.isBuffer(m) || m instanceof a;
  }
  var d = Ho, y = qo, w = y.getHighWaterMark, A = Qe.codes, C = A.ERR_INVALID_ARG_TYPE, N = A.ERR_METHOD_NOT_IMPLEMENTED, x = A.ERR_MULTIPLE_CALLBACK, U = A.ERR_STREAM_CANNOT_PIPE, M = A.ERR_STREAM_DESTROYED, g = A.ERR_STREAM_NULL_VALUES, b = A.ERR_STREAM_WRITE_AFTER_END, v = A.ERR_UNKNOWN_ENCODING, I = d.errorOrDestroy;
  _t(j, n);
  function R() {
  }
  function $(m, E, F) {
    e = e || gt(), m = m || {}, typeof F != "boolean" && (F = E instanceof e), this.objectMode = !!m.objectMode, F && (this.objectMode = this.objectMode || !!m.writableObjectMode), this.highWaterMark = w(this, m, "writableHighWaterMark", F), this.finalCalled = !1, this.needDrain = !1, this.ending = !1, this.ended = !1, this.finished = !1, this.destroyed = !1;
    var q = m.decodeStrings === !1;
    this.decodeStrings = !q, this.defaultEncoding = m.defaultEncoding || "utf8", this.length = 0, this.writing = !1, this.corked = 0, this.sync = !0, this.bufferProcessing = !1, this.onwrite = function(Y) {
      le(E, Y);
    }, this.writecb = null, this.writelen = 0, this.bufferedRequest = null, this.lastBufferedRequest = null, this.pendingcb = 0, this.prefinished = !1, this.errorEmitted = !1, this.emitClose = m.emitClose !== !1, this.autoDestroy = !!m.autoDestroy, this.bufferedRequestCount = 0, this.corkedRequestsFree = new r(this);
  }
  $.prototype.getBuffer = function() {
    for (var E = this.bufferedRequest, F = []; E; )
      F.push(E), E = E.next;
    return F;
  }, function() {
    try {
      Object.defineProperty($.prototype, "buffer", {
        get: t.deprecate(function() {
          return this.getBuffer();
        }, "_writableState.buffer is deprecated. Use _writableState.getBuffer instead.", "DEP0003")
      });
    } catch {
    }
  }();
  var B;
  typeof Symbol == "function" && Symbol.hasInstance && typeof Function.prototype[Symbol.hasInstance] == "function" ? (B = Function.prototype[Symbol.hasInstance], Object.defineProperty(j, Symbol.hasInstance, {
    value: function(E) {
      return B.call(this, E) ? !0 : this !== j ? !1 : E && E._writableState instanceof $;
    }
  })) : B = function(E) {
    return E instanceof this;
  };
  function j(m) {
    e = e || gt();
    var E = this instanceof e;
    if (!E && !B.call(j, this)) return new j(m);
    this._writableState = new $(m, this, E), this.writable = !0, m && (typeof m.write == "function" && (this._write = m.write), typeof m.writev == "function" && (this._writev = m.writev), typeof m.destroy == "function" && (this._destroy = m.destroy), typeof m.final == "function" && (this._final = m.final)), n.call(this);
  }
  j.prototype.pipe = function() {
    I(this, new U());
  };
  function W(m, E) {
    var F = new b();
    I(m, F), Z.nextTick(E, F);
  }
  function J(m, E, F, q) {
    var Y;
    return F === null ? Y = new g() : typeof F != "string" && !E.objectMode && (Y = new C("chunk", ["string", "Buffer"], F)), Y ? (I(m, Y), Z.nextTick(q, Y), !1) : !0;
  }
  j.prototype.write = function(m, E, F) {
    var q = this._writableState, Y = !1, f = !q.objectMode && p(m);
    return f && !s.isBuffer(m) && (m = l(m)), typeof E == "function" && (F = E, E = null), f ? E = "buffer" : E || (E = q.defaultEncoding), typeof F != "function" && (F = R), q.ending ? W(this, F) : (f || J(this, q, m, F)) && (q.pendingcb++, Y = S(this, q, f, m, E, F)), Y;
  }, j.prototype.cork = function() {
    this._writableState.corked++;
  }, j.prototype.uncork = function() {
    var m = this._writableState;
    m.corked && (m.corked--, !m.writing && !m.corked && !m.bufferProcessing && m.bufferedRequest && de(this, m));
  }, j.prototype.setDefaultEncoding = function(E) {
    if (typeof E == "string" && (E = E.toLowerCase()), !(["hex", "utf8", "utf-8", "ascii", "binary", "base64", "ucs2", "ucs-2", "utf16le", "utf-16le", "raw"].indexOf((E + "").toLowerCase()) > -1)) throw new v(E);
    return this._writableState.defaultEncoding = E, this;
  }, Object.defineProperty(j.prototype, "writableBuffer", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState && this._writableState.getBuffer();
    }
  });
  function Q(m, E, F) {
    return !m.objectMode && m.decodeStrings !== !1 && typeof E == "string" && (E = s.from(E, F)), E;
  }
  Object.defineProperty(j.prototype, "writableHighWaterMark", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState.highWaterMark;
    }
  });
  function S(m, E, F, q, Y, f) {
    if (!F) {
      var h = Q(E, q, Y);
      q !== h && (F = !0, Y = "buffer", q = h);
    }
    var D = E.objectMode ? 1 : q.length;
    E.length += D;
    var G = E.length < E.highWaterMark;
    if (G || (E.needDrain = !0), E.writing || E.corked) {
      var ae = E.lastBufferedRequest;
      E.lastBufferedRequest = {
        chunk: q,
        encoding: Y,
        isBuf: F,
        callback: f,
        next: null
      }, ae ? ae.next = E.lastBufferedRequest : E.bufferedRequest = E.lastBufferedRequest, E.bufferedRequestCount += 1;
    } else
      ne(m, E, !1, D, q, Y, f);
    return G;
  }
  function ne(m, E, F, q, Y, f, h) {
    E.writelen = q, E.writecb = h, E.writing = !0, E.sync = !0, E.destroyed ? E.onwrite(new M("write")) : F ? m._writev(Y, E.onwrite) : m._write(Y, f, E.onwrite), E.sync = !1;
  }
  function ie(m, E, F, q, Y) {
    --E.pendingcb, F ? (Z.nextTick(Y, q), Z.nextTick(P, m, E), m._writableState.errorEmitted = !0, I(m, q)) : (Y(q), m._writableState.errorEmitted = !0, I(m, q), P(m, E));
  }
  function se(m) {
    m.writing = !1, m.writecb = null, m.length -= m.writelen, m.writelen = 0;
  }
  function le(m, E) {
    var F = m._writableState, q = F.sync, Y = F.writecb;
    if (typeof Y != "function") throw new x();
    if (se(F), E) ie(m, F, q, E, Y);
    else {
      var f = ve(F) || m.destroyed;
      !f && !F.corked && !F.bufferProcessing && F.bufferedRequest && de(m, F), q ? Z.nextTick(he, m, F, f, Y) : he(m, F, f, Y);
    }
  }
  function he(m, E, F, q) {
    F || ye(m, E), E.pendingcb--, q(), P(m, E);
  }
  function ye(m, E) {
    E.length === 0 && E.needDrain && (E.needDrain = !1, m.emit("drain"));
  }
  function de(m, E) {
    E.bufferProcessing = !0;
    var F = E.bufferedRequest;
    if (m._writev && F && F.next) {
      var q = E.bufferedRequestCount, Y = new Array(q), f = E.corkedRequestsFree;
      f.entry = F;
      for (var h = 0, D = !0; F; )
        Y[h] = F, F.isBuf || (D = !1), F = F.next, h += 1;
      Y.allBuffers = D, ne(m, E, !0, E.length, Y, "", f.finish), E.pendingcb++, E.lastBufferedRequest = null, f.next ? (E.corkedRequestsFree = f.next, f.next = null) : E.corkedRequestsFree = new r(E), E.bufferedRequestCount = 0;
    } else {
      for (; F; ) {
        var G = F.chunk, ae = F.encoding, X = F.callback, ce = E.objectMode ? 1 : G.length;
        if (ne(m, E, !1, ce, G, ae, X), F = F.next, E.bufferedRequestCount--, E.writing)
          break;
      }
      F === null && (E.lastBufferedRequest = null);
    }
    E.bufferedRequest = F, E.bufferProcessing = !1;
  }
  j.prototype._write = function(m, E, F) {
    F(new N("_write()"));
  }, j.prototype._writev = null, j.prototype.end = function(m, E, F) {
    var q = this._writableState;
    return typeof m == "function" ? (F = m, m = null, E = null) : typeof E == "function" && (F = E, E = null), m != null && this.write(m, E), q.corked && (q.corked = 1, this.uncork()), q.ending || H(this, q, F), this;
  }, Object.defineProperty(j.prototype, "writableLength", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState.length;
    }
  });
  function ve(m) {
    return m.ending && m.length === 0 && m.bufferedRequest === null && !m.finished && !m.writing;
  }
  function Ce(m, E) {
    m._final(function(F) {
      E.pendingcb--, F && I(m, F), E.prefinished = !0, m.emit("prefinish"), P(m, E);
    });
  }
  function T(m, E) {
    !E.prefinished && !E.finalCalled && (typeof m._final == "function" && !E.destroyed ? (E.pendingcb++, E.finalCalled = !0, Z.nextTick(Ce, m, E)) : (E.prefinished = !0, m.emit("prefinish")));
  }
  function P(m, E) {
    var F = ve(E);
    if (F && (T(m, E), E.pendingcb === 0 && (E.finished = !0, m.emit("finish"), E.autoDestroy))) {
      var q = m._readableState;
      (!q || q.autoDestroy && q.endEmitted) && m.destroy();
    }
    return F;
  }
  function H(m, E, F) {
    E.ending = !0, P(m, E), F && (E.finished ? Z.nextTick(F) : m.once("finish", F)), E.ended = !0, m.writable = !1;
  }
  function K(m, E, F) {
    var q = m.entry;
    for (m.entry = null; q; ) {
      var Y = q.callback;
      E.pendingcb--, Y(F), q = q.next;
    }
    E.corkedRequestsFree.next = m;
  }
  return Object.defineProperty(j.prototype, "destroyed", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState === void 0 ? !1 : this._writableState.destroyed;
    },
    set: function(E) {
      this._writableState && (this._writableState.destroyed = E);
    }
  }), j.prototype.destroy = d.destroy, j.prototype._undestroy = d.undestroy, j.prototype._destroy = function(m, E) {
    E(m);
  }, Nr;
}
var Dr, mi;
function gt() {
  if (mi) return Dr;
  mi = 1;
  var r = Object.keys || function(y) {
    var w = [];
    for (var A in y) w.push(A);
    return w;
  };
  Dr = l;
  var e = Vo(), t = Go();
  _t(l, e);
  for (var n = r(t.prototype), s = 0; s < n.length; s++) {
    var a = n[s];
    l.prototype[a] || (l.prototype[a] = t.prototype[a]);
  }
  function l(y) {
    if (!(this instanceof l)) return new l(y);
    e.call(this, y), t.call(this, y), this.allowHalfOpen = !0, y && (y.readable === !1 && (this.readable = !1), y.writable === !1 && (this.writable = !1), y.allowHalfOpen === !1 && (this.allowHalfOpen = !1, this.once("end", p)));
  }
  Object.defineProperty(l.prototype, "writableHighWaterMark", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState.highWaterMark;
    }
  }), Object.defineProperty(l.prototype, "writableBuffer", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState && this._writableState.getBuffer();
    }
  }), Object.defineProperty(l.prototype, "writableLength", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState.length;
    }
  });
  function p() {
    this._writableState.ended || Z.nextTick(d, this);
  }
  function d(y) {
    y.end();
  }
  return Object.defineProperty(l.prototype, "destroyed", {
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
var jr = {}, bi;
function Ei() {
  if (bi) return jr;
  bi = 1;
  var r = wo.Buffer, e = r.isEncoding || function(g) {
    switch (g = "" + g, g && g.toLowerCase()) {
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
  function t(g) {
    if (!g) return "utf8";
    for (var b; ; )
      switch (g) {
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
          return g;
        default:
          if (b) return;
          g = ("" + g).toLowerCase(), b = !0;
      }
  }
  function n(g) {
    var b = t(g);
    if (typeof b != "string" && (r.isEncoding === e || !e(g))) throw new Error("Unknown encoding: " + g);
    return b || g;
  }
  jr.StringDecoder = s;
  function s(g) {
    this.encoding = n(g);
    var b;
    switch (this.encoding) {
      case "utf16le":
        this.text = A, this.end = C, b = 4;
        break;
      case "utf8":
        this.fillLast = d, b = 4;
        break;
      case "base64":
        this.text = N, this.end = x, b = 3;
        break;
      default:
        this.write = U, this.end = M;
        return;
    }
    this.lastNeed = 0, this.lastTotal = 0, this.lastChar = r.allocUnsafe(b);
  }
  s.prototype.write = function(g) {
    if (g.length === 0) return "";
    var b, v;
    if (this.lastNeed) {
      if (b = this.fillLast(g), b === void 0) return "";
      v = this.lastNeed, this.lastNeed = 0;
    } else
      v = 0;
    return v < g.length ? b ? b + this.text(g, v) : this.text(g, v) : b || "";
  }, s.prototype.end = w, s.prototype.text = y, s.prototype.fillLast = function(g) {
    if (this.lastNeed <= g.length)
      return g.copy(this.lastChar, this.lastTotal - this.lastNeed, 0, this.lastNeed), this.lastChar.toString(this.encoding, 0, this.lastTotal);
    g.copy(this.lastChar, this.lastTotal - this.lastNeed, 0, g.length), this.lastNeed -= g.length;
  };
  function a(g) {
    return g <= 127 ? 0 : g >> 5 === 6 ? 2 : g >> 4 === 14 ? 3 : g >> 3 === 30 ? 4 : g >> 6 === 2 ? -1 : -2;
  }
  function l(g, b, v) {
    var I = b.length - 1;
    if (I < v) return 0;
    var R = a(b[I]);
    return R >= 0 ? (R > 0 && (g.lastNeed = R - 1), R) : --I < v || R === -2 ? 0 : (R = a(b[I]), R >= 0 ? (R > 0 && (g.lastNeed = R - 2), R) : --I < v || R === -2 ? 0 : (R = a(b[I]), R >= 0 ? (R > 0 && (R === 2 ? R = 0 : g.lastNeed = R - 3), R) : 0));
  }
  function p(g, b, v) {
    if ((b[0] & 192) !== 128)
      return g.lastNeed = 0, "�";
    if (g.lastNeed > 1 && b.length > 1) {
      if ((b[1] & 192) !== 128)
        return g.lastNeed = 1, "�";
      if (g.lastNeed > 2 && b.length > 2 && (b[2] & 192) !== 128)
        return g.lastNeed = 2, "�";
    }
  }
  function d(g) {
    var b = this.lastTotal - this.lastNeed, v = p(this, g);
    if (v !== void 0) return v;
    if (this.lastNeed <= g.length)
      return g.copy(this.lastChar, b, 0, this.lastNeed), this.lastChar.toString(this.encoding, 0, this.lastTotal);
    g.copy(this.lastChar, b, 0, g.length), this.lastNeed -= g.length;
  }
  function y(g, b) {
    var v = l(this, g, b);
    if (!this.lastNeed) return g.toString("utf8", b);
    this.lastTotal = v;
    var I = g.length - (v - this.lastNeed);
    return g.copy(this.lastChar, 0, I), g.toString("utf8", b, I);
  }
  function w(g) {
    var b = g && g.length ? this.write(g) : "";
    return this.lastNeed ? b + "�" : b;
  }
  function A(g, b) {
    if ((g.length - b) % 2 === 0) {
      var v = g.toString("utf16le", b);
      if (v) {
        var I = v.charCodeAt(v.length - 1);
        if (I >= 55296 && I <= 56319)
          return this.lastNeed = 2, this.lastTotal = 4, this.lastChar[0] = g[g.length - 2], this.lastChar[1] = g[g.length - 1], v.slice(0, -1);
      }
      return v;
    }
    return this.lastNeed = 1, this.lastTotal = 2, this.lastChar[0] = g[g.length - 1], g.toString("utf16le", b, g.length - 1);
  }
  function C(g) {
    var b = g && g.length ? this.write(g) : "";
    if (this.lastNeed) {
      var v = this.lastTotal - this.lastNeed;
      return b + this.lastChar.toString("utf16le", 0, v);
    }
    return b;
  }
  function N(g, b) {
    var v = (g.length - b) % 3;
    return v === 0 ? g.toString("base64", b) : (this.lastNeed = 3 - v, this.lastTotal = 3, v === 1 ? this.lastChar[0] = g[g.length - 1] : (this.lastChar[0] = g[g.length - 2], this.lastChar[1] = g[g.length - 1]), g.toString("base64", b, g.length - v));
  }
  function x(g) {
    var b = g && g.length ? this.write(g) : "";
    return this.lastNeed ? b + this.lastChar.toString("base64", 0, 3 - this.lastNeed) : b;
  }
  function U(g) {
    return g.toString(this.encoding);
  }
  function M(g) {
    return g && g.length ? this.write(g) : "";
  }
  return jr;
}
var vi = Qe.codes.ERR_STREAM_PREMATURE_CLOSE;
function uf(r) {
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
function hf() {
}
function df(r) {
  return r.setHeader && typeof r.abort == "function";
}
function zo(r, e, t) {
  if (typeof e == "function") return zo(r, null, e);
  e || (e = {}), t = uf(t || hf);
  var n = e.readable || e.readable !== !1 && r.readable, s = e.writable || e.writable !== !1 && r.writable, a = function() {
    r.writable || p();
  }, l = r._writableState && r._writableState.finished, p = function() {
    s = !1, l = !0, n || t.call(r);
  }, d = r._readableState && r._readableState.endEmitted, y = function() {
    n = !1, d = !0, s || t.call(r);
  }, w = function(x) {
    t.call(r, x);
  }, A = function() {
    var x;
    if (n && !d)
      return (!r._readableState || !r._readableState.ended) && (x = new vi()), t.call(r, x);
    if (s && !l)
      return (!r._writableState || !r._writableState.ended) && (x = new vi()), t.call(r, x);
  }, C = function() {
    r.req.on("finish", p);
  };
  return df(r) ? (r.on("complete", p), r.on("abort", A), r.req ? C() : r.on("request", C)) : s && !r._writableState && (r.on("end", a), r.on("close", a)), r.on("end", y), r.on("finish", p), e.error !== !1 && r.on("error", w), r.on("close", A), function() {
    r.removeListener("complete", p), r.removeListener("abort", A), r.removeListener("request", C), r.req && r.req.removeListener("finish", p), r.removeListener("end", a), r.removeListener("close", a), r.removeListener("finish", p), r.removeListener("end", y), r.removeListener("error", w), r.removeListener("close", A);
  };
}
var Cn = zo, Ur, Si;
function pf() {
  if (Si) return Ur;
  Si = 1;
  var r;
  function e(v, I, R) {
    return I = t(I), I in v ? Object.defineProperty(v, I, { value: R, enumerable: !0, configurable: !0, writable: !0 }) : v[I] = R, v;
  }
  function t(v) {
    var I = n(v, "string");
    return typeof I == "symbol" ? I : String(I);
  }
  function n(v, I) {
    if (typeof v != "object" || v === null) return v;
    var R = v[Symbol.toPrimitive];
    if (R !== void 0) {
      var $ = R.call(v, I);
      if (typeof $ != "object") return $;
      throw new TypeError("@@toPrimitive must return a primitive value.");
    }
    return (I === "string" ? String : Number)(v);
  }
  var s = Cn, a = Symbol("lastResolve"), l = Symbol("lastReject"), p = Symbol("error"), d = Symbol("ended"), y = Symbol("lastPromise"), w = Symbol("handlePromise"), A = Symbol("stream");
  function C(v, I) {
    return {
      value: v,
      done: I
    };
  }
  function N(v) {
    var I = v[a];
    if (I !== null) {
      var R = v[A].read();
      R !== null && (v[y] = null, v[a] = null, v[l] = null, I(C(R, !1)));
    }
  }
  function x(v) {
    Z.nextTick(N, v);
  }
  function U(v, I) {
    return function(R, $) {
      v.then(function() {
        if (I[d]) {
          R(C(void 0, !0));
          return;
        }
        I[w](R, $);
      }, $);
    };
  }
  var M = Object.getPrototypeOf(function() {
  }), g = Object.setPrototypeOf((r = {
    get stream() {
      return this[A];
    },
    next: function() {
      var I = this, R = this[p];
      if (R !== null)
        return Promise.reject(R);
      if (this[d])
        return Promise.resolve(C(void 0, !0));
      if (this[A].destroyed)
        return new Promise(function(W, J) {
          Z.nextTick(function() {
            I[p] ? J(I[p]) : W(C(void 0, !0));
          });
        });
      var $ = this[y], B;
      if ($)
        B = new Promise(U($, this));
      else {
        var j = this[A].read();
        if (j !== null)
          return Promise.resolve(C(j, !1));
        B = new Promise(this[w]);
      }
      return this[y] = B, B;
    }
  }, e(r, Symbol.asyncIterator, function() {
    return this;
  }), e(r, "return", function() {
    var I = this;
    return new Promise(function(R, $) {
      I[A].destroy(null, function(B) {
        if (B) {
          $(B);
          return;
        }
        R(C(void 0, !0));
      });
    });
  }), r), M), b = function(I) {
    var R, $ = Object.create(g, (R = {}, e(R, A, {
      value: I,
      writable: !0
    }), e(R, a, {
      value: null,
      writable: !0
    }), e(R, l, {
      value: null,
      writable: !0
    }), e(R, p, {
      value: null,
      writable: !0
    }), e(R, d, {
      value: I._readableState.endEmitted,
      writable: !0
    }), e(R, w, {
      value: function(j, W) {
        var J = $[A].read();
        J ? ($[y] = null, $[a] = null, $[l] = null, j(C(J, !1))) : ($[a] = j, $[l] = W);
      },
      writable: !0
    }), R));
    return $[y] = null, s(I, function(B) {
      if (B && B.code !== "ERR_STREAM_PREMATURE_CLOSE") {
        var j = $[l];
        j !== null && ($[y] = null, $[a] = null, $[l] = null, j(B)), $[p] = B;
        return;
      }
      var W = $[a];
      W !== null && ($[y] = null, $[a] = null, $[l] = null, W(C(void 0, !0))), $[d] = !0;
    }), I.on("readable", x.bind(null, $)), $;
  };
  return Ur = b, Ur;
}
var $r, Ai;
function yf() {
  return Ai || (Ai = 1, $r = function() {
    throw new Error("Readable.from is not available in the browser");
  }), $r;
}
var Hr, Ri;
function Vo() {
  if (Ri) return Hr;
  Ri = 1, Hr = W;
  var r;
  W.ReadableState = j, hr.EventEmitter;
  var e = function(h, D) {
    return h.listeners(D).length;
  }, t = _o, n = Ze.Buffer, s = (typeof Oe < "u" ? Oe : typeof window < "u" ? window : typeof self < "u" ? self : {}).Uint8Array || function() {
  };
  function a(f) {
    return n.from(f);
  }
  function l(f) {
    return n.isBuffer(f) || f instanceof s;
  }
  var p = En, d;
  p && p.debuglog ? d = p.debuglog("stream") : d = function() {
  };
  var y = Xl(), w = Ho, A = qo, C = A.getHighWaterMark, N = Qe.codes, x = N.ERR_INVALID_ARG_TYPE, U = N.ERR_STREAM_PUSH_AFTER_EOF, M = N.ERR_METHOD_NOT_IMPLEMENTED, g = N.ERR_STREAM_UNSHIFT_AFTER_END_EVENT, b, v, I;
  _t(W, t);
  var R = w.errorOrDestroy, $ = ["error", "close", "destroy", "pause", "resume"];
  function B(f, h, D) {
    if (typeof f.prependListener == "function") return f.prependListener(h, D);
    !f._events || !f._events[h] ? f.on(h, D) : Array.isArray(f._events[h]) ? f._events[h].unshift(D) : f._events[h] = [D, f._events[h]];
  }
  function j(f, h, D) {
    r = r || gt(), f = f || {}, typeof D != "boolean" && (D = h instanceof r), this.objectMode = !!f.objectMode, D && (this.objectMode = this.objectMode || !!f.readableObjectMode), this.highWaterMark = C(this, f, "readableHighWaterMark", D), this.buffer = new y(), this.length = 0, this.pipes = null, this.pipesCount = 0, this.flowing = null, this.ended = !1, this.endEmitted = !1, this.reading = !1, this.sync = !0, this.needReadable = !1, this.emittedReadable = !1, this.readableListening = !1, this.resumeScheduled = !1, this.paused = !0, this.emitClose = f.emitClose !== !1, this.autoDestroy = !!f.autoDestroy, this.destroyed = !1, this.defaultEncoding = f.defaultEncoding || "utf8", this.awaitDrain = 0, this.readingMore = !1, this.decoder = null, this.encoding = null, f.encoding && (b || (b = Ei().StringDecoder), this.decoder = new b(f.encoding), this.encoding = f.encoding);
  }
  function W(f) {
    if (r = r || gt(), !(this instanceof W)) return new W(f);
    var h = this instanceof r;
    this._readableState = new j(f, this, h), this.readable = !0, f && (typeof f.read == "function" && (this._read = f.read), typeof f.destroy == "function" && (this._destroy = f.destroy)), t.call(this);
  }
  Object.defineProperty(W.prototype, "destroyed", {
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
  }), W.prototype.destroy = w.destroy, W.prototype._undestroy = w.undestroy, W.prototype._destroy = function(f, h) {
    h(f);
  }, W.prototype.push = function(f, h) {
    var D = this._readableState, G;
    return D.objectMode ? G = !0 : typeof f == "string" && (h = h || D.defaultEncoding, h !== D.encoding && (f = n.from(f, h), h = ""), G = !0), J(this, f, h, !1, G);
  }, W.prototype.unshift = function(f) {
    return J(this, f, null, !0, !1);
  };
  function J(f, h, D, G, ae) {
    d("readableAddChunk", h);
    var X = f._readableState;
    if (h === null)
      X.reading = !1, le(f, X);
    else {
      var ce;
      if (ae || (ce = S(X, h)), ce)
        R(f, ce);
      else if (X.objectMode || h && h.length > 0)
        if (typeof h != "string" && !X.objectMode && Object.getPrototypeOf(h) !== n.prototype && (h = a(h)), G)
          X.endEmitted ? R(f, new g()) : Q(f, X, h, !0);
        else if (X.ended)
          R(f, new U());
        else {
          if (X.destroyed)
            return !1;
          X.reading = !1, X.decoder && !D ? (h = X.decoder.write(h), X.objectMode || h.length !== 0 ? Q(f, X, h, !1) : de(f, X)) : Q(f, X, h, !1);
        }
      else G || (X.reading = !1, de(f, X));
    }
    return !X.ended && (X.length < X.highWaterMark || X.length === 0);
  }
  function Q(f, h, D, G) {
    h.flowing && h.length === 0 && !h.sync ? (h.awaitDrain = 0, f.emit("data", D)) : (h.length += h.objectMode ? 1 : D.length, G ? h.buffer.unshift(D) : h.buffer.push(D), h.needReadable && he(f)), de(f, h);
  }
  function S(f, h) {
    var D;
    return !l(h) && typeof h != "string" && h !== void 0 && !f.objectMode && (D = new x("chunk", ["string", "Buffer", "Uint8Array"], h)), D;
  }
  W.prototype.isPaused = function() {
    return this._readableState.flowing === !1;
  }, W.prototype.setEncoding = function(f) {
    b || (b = Ei().StringDecoder);
    var h = new b(f);
    this._readableState.decoder = h, this._readableState.encoding = this._readableState.decoder.encoding;
    for (var D = this._readableState.buffer.head, G = ""; D !== null; )
      G += h.write(D.data), D = D.next;
    return this._readableState.buffer.clear(), G !== "" && this._readableState.buffer.push(G), this._readableState.length = G.length, this;
  };
  var ne = 1073741824;
  function ie(f) {
    return f >= ne ? f = ne : (f--, f |= f >>> 1, f |= f >>> 2, f |= f >>> 4, f |= f >>> 8, f |= f >>> 16, f++), f;
  }
  function se(f, h) {
    return f <= 0 || h.length === 0 && h.ended ? 0 : h.objectMode ? 1 : f !== f ? h.flowing && h.length ? h.buffer.head.data.length : h.length : (f > h.highWaterMark && (h.highWaterMark = ie(f)), f <= h.length ? f : h.ended ? h.length : (h.needReadable = !0, 0));
  }
  W.prototype.read = function(f) {
    d("read", f), f = parseInt(f, 10);
    var h = this._readableState, D = f;
    if (f !== 0 && (h.emittedReadable = !1), f === 0 && h.needReadable && ((h.highWaterMark !== 0 ? h.length >= h.highWaterMark : h.length > 0) || h.ended))
      return d("read: emitReadable", h.length, h.ended), h.length === 0 && h.ended ? F(this) : he(this), null;
    if (f = se(f, h), f === 0 && h.ended)
      return h.length === 0 && F(this), null;
    var G = h.needReadable;
    d("need readable", G), (h.length === 0 || h.length - f < h.highWaterMark) && (G = !0, d("length less than watermark", G)), h.ended || h.reading ? (G = !1, d("reading or ended", G)) : G && (d("do read"), h.reading = !0, h.sync = !0, h.length === 0 && (h.needReadable = !0), this._read(h.highWaterMark), h.sync = !1, h.reading || (f = se(D, h)));
    var ae;
    return f > 0 ? ae = E(f, h) : ae = null, ae === null ? (h.needReadable = h.length <= h.highWaterMark, f = 0) : (h.length -= f, h.awaitDrain = 0), h.length === 0 && (h.ended || (h.needReadable = !0), D !== f && h.ended && F(this)), ae !== null && this.emit("data", ae), ae;
  };
  function le(f, h) {
    if (d("onEofChunk"), !h.ended) {
      if (h.decoder) {
        var D = h.decoder.end();
        D && D.length && (h.buffer.push(D), h.length += h.objectMode ? 1 : D.length);
      }
      h.ended = !0, h.sync ? he(f) : (h.needReadable = !1, h.emittedReadable || (h.emittedReadable = !0, ye(f)));
    }
  }
  function he(f) {
    var h = f._readableState;
    d("emitReadable", h.needReadable, h.emittedReadable), h.needReadable = !1, h.emittedReadable || (d("emitReadable", h.flowing), h.emittedReadable = !0, Z.nextTick(ye, f));
  }
  function ye(f) {
    var h = f._readableState;
    d("emitReadable_", h.destroyed, h.length, h.ended), !h.destroyed && (h.length || h.ended) && (f.emit("readable"), h.emittedReadable = !1), h.needReadable = !h.flowing && !h.ended && h.length <= h.highWaterMark, m(f);
  }
  function de(f, h) {
    h.readingMore || (h.readingMore = !0, Z.nextTick(ve, f, h));
  }
  function ve(f, h) {
    for (; !h.reading && !h.ended && (h.length < h.highWaterMark || h.flowing && h.length === 0); ) {
      var D = h.length;
      if (d("maybeReadMore read 0"), f.read(0), D === h.length)
        break;
    }
    h.readingMore = !1;
  }
  W.prototype._read = function(f) {
    R(this, new M("_read()"));
  }, W.prototype.pipe = function(f, h) {
    var D = this, G = this._readableState;
    switch (G.pipesCount) {
      case 0:
        G.pipes = f;
        break;
      case 1:
        G.pipes = [G.pipes, f];
        break;
      default:
        G.pipes.push(f);
        break;
    }
    G.pipesCount += 1, d("pipe count=%d opts=%j", G.pipesCount, h);
    var ae = (!h || h.end !== !1) && f !== Z.stdout && f !== Z.stderr, X = ae ? Ie : $e;
    G.endEmitted ? Z.nextTick(X) : D.once("end", X), f.on("unpipe", ce);
    function ce(Le, ke) {
      d("onunpipe"), Le === D && ke && ke.hasUnpiped === !1 && (ke.hasUnpiped = !0, Dt());
    }
    function Ie() {
      d("onend"), f.end();
    }
    var k = Ce(D);
    f.on("drain", k);
    var et = !1;
    function Dt() {
      d("cleanup"), f.removeListener("close", tt), f.removeListener("finish", rt), f.removeListener("drain", k), f.removeListener("error", be), f.removeListener("unpipe", ce), D.removeListener("end", Ie), D.removeListener("end", $e), D.removeListener("data", _e), et = !0, G.awaitDrain && (!f._writableState || f._writableState.needDrain) && k();
    }
    D.on("data", _e);
    function _e(Le) {
      d("ondata");
      var ke = f.write(Le);
      d("dest.write", ke), ke === !1 && ((G.pipesCount === 1 && G.pipes === f || G.pipesCount > 1 && Y(G.pipes, f) !== -1) && !et && (d("false write response, pause", G.awaitDrain), G.awaitDrain++), D.pause());
    }
    function be(Le) {
      d("onerror", Le), $e(), f.removeListener("error", be), e(f, "error") === 0 && R(f, Le);
    }
    B(f, "error", be);
    function tt() {
      f.removeListener("finish", rt), $e();
    }
    f.once("close", tt);
    function rt() {
      d("onfinish"), f.removeListener("close", tt), $e();
    }
    f.once("finish", rt);
    function $e() {
      d("unpipe"), D.unpipe(f);
    }
    return f.emit("pipe", D), G.flowing || (d("pipe resume"), D.resume()), f;
  };
  function Ce(f) {
    return function() {
      var D = f._readableState;
      d("pipeOnDrain", D.awaitDrain), D.awaitDrain && D.awaitDrain--, D.awaitDrain === 0 && e(f, "data") && (D.flowing = !0, m(f));
    };
  }
  W.prototype.unpipe = function(f) {
    var h = this._readableState, D = {
      hasUnpiped: !1
    };
    if (h.pipesCount === 0) return this;
    if (h.pipesCount === 1)
      return f && f !== h.pipes ? this : (f || (f = h.pipes), h.pipes = null, h.pipesCount = 0, h.flowing = !1, f && f.emit("unpipe", this, D), this);
    if (!f) {
      var G = h.pipes, ae = h.pipesCount;
      h.pipes = null, h.pipesCount = 0, h.flowing = !1;
      for (var X = 0; X < ae; X++) G[X].emit("unpipe", this, {
        hasUnpiped: !1
      });
      return this;
    }
    var ce = Y(h.pipes, f);
    return ce === -1 ? this : (h.pipes.splice(ce, 1), h.pipesCount -= 1, h.pipesCount === 1 && (h.pipes = h.pipes[0]), f.emit("unpipe", this, D), this);
  }, W.prototype.on = function(f, h) {
    var D = t.prototype.on.call(this, f, h), G = this._readableState;
    return f === "data" ? (G.readableListening = this.listenerCount("readable") > 0, G.flowing !== !1 && this.resume()) : f === "readable" && !G.endEmitted && !G.readableListening && (G.readableListening = G.needReadable = !0, G.flowing = !1, G.emittedReadable = !1, d("on readable", G.length, G.reading), G.length ? he(this) : G.reading || Z.nextTick(P, this)), D;
  }, W.prototype.addListener = W.prototype.on, W.prototype.removeListener = function(f, h) {
    var D = t.prototype.removeListener.call(this, f, h);
    return f === "readable" && Z.nextTick(T, this), D;
  }, W.prototype.removeAllListeners = function(f) {
    var h = t.prototype.removeAllListeners.apply(this, arguments);
    return (f === "readable" || f === void 0) && Z.nextTick(T, this), h;
  };
  function T(f) {
    var h = f._readableState;
    h.readableListening = f.listenerCount("readable") > 0, h.resumeScheduled && !h.paused ? h.flowing = !0 : f.listenerCount("data") > 0 && f.resume();
  }
  function P(f) {
    d("readable nexttick read 0"), f.read(0);
  }
  W.prototype.resume = function() {
    var f = this._readableState;
    return f.flowing || (d("resume"), f.flowing = !f.readableListening, H(this, f)), f.paused = !1, this;
  };
  function H(f, h) {
    h.resumeScheduled || (h.resumeScheduled = !0, Z.nextTick(K, f, h));
  }
  function K(f, h) {
    d("resume", h.reading), h.reading || f.read(0), h.resumeScheduled = !1, f.emit("resume"), m(f), h.flowing && !h.reading && f.read(0);
  }
  W.prototype.pause = function() {
    return d("call pause flowing=%j", this._readableState.flowing), this._readableState.flowing !== !1 && (d("pause"), this._readableState.flowing = !1, this.emit("pause")), this._readableState.paused = !0, this;
  };
  function m(f) {
    var h = f._readableState;
    for (d("flow", h.flowing); h.flowing && f.read() !== null; ) ;
  }
  W.prototype.wrap = function(f) {
    var h = this, D = this._readableState, G = !1;
    f.on("end", function() {
      if (d("wrapped end"), D.decoder && !D.ended) {
        var ce = D.decoder.end();
        ce && ce.length && h.push(ce);
      }
      h.push(null);
    }), f.on("data", function(ce) {
      if (d("wrapped data"), D.decoder && (ce = D.decoder.write(ce)), !(D.objectMode && ce == null) && !(!D.objectMode && (!ce || !ce.length))) {
        var Ie = h.push(ce);
        Ie || (G = !0, f.pause());
      }
    });
    for (var ae in f)
      this[ae] === void 0 && typeof f[ae] == "function" && (this[ae] = /* @__PURE__ */ function(Ie) {
        return function() {
          return f[Ie].apply(f, arguments);
        };
      }(ae));
    for (var X = 0; X < $.length; X++)
      f.on($[X], this.emit.bind(this, $[X]));
    return this._read = function(ce) {
      d("wrapped _read", ce), G && (G = !1, f.resume());
    }, this;
  }, typeof Symbol == "function" && (W.prototype[Symbol.asyncIterator] = function() {
    return v === void 0 && (v = pf()), v(this);
  }), Object.defineProperty(W.prototype, "readableHighWaterMark", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._readableState.highWaterMark;
    }
  }), Object.defineProperty(W.prototype, "readableBuffer", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._readableState && this._readableState.buffer;
    }
  }), Object.defineProperty(W.prototype, "readableFlowing", {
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
  }), W._fromList = E, Object.defineProperty(W.prototype, "readableLength", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._readableState.length;
    }
  });
  function E(f, h) {
    if (h.length === 0) return null;
    var D;
    return h.objectMode ? D = h.buffer.shift() : !f || f >= h.length ? (h.decoder ? D = h.buffer.join("") : h.buffer.length === 1 ? D = h.buffer.first() : D = h.buffer.concat(h.length), h.buffer.clear()) : D = h.buffer.consume(f, h.decoder), D;
  }
  function F(f) {
    var h = f._readableState;
    d("endReadable", h.endEmitted), h.endEmitted || (h.ended = !0, Z.nextTick(q, h, f));
  }
  function q(f, h) {
    if (d("endReadableNT", f.endEmitted, f.length), !f.endEmitted && f.length === 0 && (f.endEmitted = !0, h.readable = !1, h.emit("end"), f.autoDestroy)) {
      var D = h._writableState;
      (!D || D.autoDestroy && D.finished) && h.destroy();
    }
  }
  typeof Symbol == "function" && (W.from = function(f, h) {
    return I === void 0 && (I = yf()), I(W, f, h);
  });
  function Y(f, h) {
    for (var D = 0, G = f.length; D < G; D++)
      if (f[D] === h) return D;
    return -1;
  }
  return Hr;
}
var Yo = je, wr = Qe.codes, gf = wr.ERR_METHOD_NOT_IMPLEMENTED, wf = wr.ERR_MULTIPLE_CALLBACK, _f = wr.ERR_TRANSFORM_ALREADY_TRANSFORMING, mf = wr.ERR_TRANSFORM_WITH_LENGTH_0, _r = gt();
_t(je, _r);
function bf(r, e) {
  var t = this._transformState;
  t.transforming = !1;
  var n = t.writecb;
  if (n === null)
    return this.emit("error", new wf());
  t.writechunk = null, t.writecb = null, e != null && this.push(e), n(r);
  var s = this._readableState;
  s.reading = !1, (s.needReadable || s.length < s.highWaterMark) && this._read(s.highWaterMark);
}
function je(r) {
  if (!(this instanceof je)) return new je(r);
  _r.call(this, r), this._transformState = {
    afterTransform: bf.bind(this),
    needTransform: !1,
    transforming: !1,
    writecb: null,
    writechunk: null,
    writeencoding: null
  }, this._readableState.needReadable = !0, this._readableState.sync = !1, r && (typeof r.transform == "function" && (this._transform = r.transform), typeof r.flush == "function" && (this._flush = r.flush)), this.on("prefinish", Ef);
}
function Ef() {
  var r = this;
  typeof this._flush == "function" && !this._readableState.destroyed ? this._flush(function(e, t) {
    Ti(r, e, t);
  }) : Ti(this, null, null);
}
je.prototype.push = function(r, e) {
  return this._transformState.needTransform = !1, _r.prototype.push.call(this, r, e);
};
je.prototype._transform = function(r, e, t) {
  t(new gf("_transform()"));
};
je.prototype._write = function(r, e, t) {
  var n = this._transformState;
  if (n.writecb = t, n.writechunk = r, n.writeencoding = e, !n.transforming) {
    var s = this._readableState;
    (n.needTransform || s.needReadable || s.length < s.highWaterMark) && this._read(s.highWaterMark);
  }
};
je.prototype._read = function(r) {
  var e = this._transformState;
  e.writechunk !== null && !e.transforming ? (e.transforming = !0, this._transform(e.writechunk, e.writeencoding, e.afterTransform)) : e.needTransform = !0;
};
je.prototype._destroy = function(r, e) {
  _r.prototype._destroy.call(this, r, function(t) {
    e(t);
  });
};
function Ti(r, e, t) {
  if (e) return r.emit("error", e);
  if (t != null && r.push(t), r._writableState.length) throw new mf();
  if (r._transformState.transforming) throw new _f();
  return r.push(null);
}
var vf = Pt, Jo = Yo;
_t(Pt, Jo);
function Pt(r) {
  if (!(this instanceof Pt)) return new Pt(r);
  Jo.call(this, r);
}
Pt.prototype._transform = function(r, e, t) {
  t(null, r);
};
var Wr;
function Sf(r) {
  var e = !1;
  return function() {
    e || (e = !0, r.apply(void 0, arguments));
  };
}
var Ko = Qe.codes, Af = Ko.ERR_MISSING_ARGS, Rf = Ko.ERR_STREAM_DESTROYED;
function Oi(r) {
  if (r) throw r;
}
function Tf(r) {
  return r.setHeader && typeof r.abort == "function";
}
function Of(r, e, t, n) {
  n = Sf(n);
  var s = !1;
  r.on("close", function() {
    s = !0;
  }), Wr === void 0 && (Wr = Cn), Wr(r, {
    readable: e,
    writable: t
  }, function(l) {
    if (l) return n(l);
    s = !0, n();
  });
  var a = !1;
  return function(l) {
    if (!s && !a) {
      if (a = !0, Tf(r)) return r.abort();
      if (typeof r.destroy == "function") return r.destroy();
      n(l || new Rf("pipe"));
    }
  };
}
function Ci(r) {
  r();
}
function Cf(r, e) {
  return r.pipe(e);
}
function If(r) {
  return !r.length || typeof r[r.length - 1] != "function" ? Oi : r.pop();
}
function xf() {
  for (var r = arguments.length, e = new Array(r), t = 0; t < r; t++)
    e[t] = arguments[t];
  var n = If(e);
  if (Array.isArray(e[0]) && (e = e[0]), e.length < 2)
    throw new Af("streams");
  var s, a = e.map(function(l, p) {
    var d = p < e.length - 1, y = p > 0;
    return Of(l, d, y, function(w) {
      s || (s = w), w && a.forEach(Ci), !d && (a.forEach(Ci), n(s));
    });
  });
  return e.reduce(Cf);
}
var Ff = xf;
(function(r, e) {
  e = r.exports = Vo(), e.Stream = e, e.Readable = e, e.Writable = Go(), e.Duplex = gt(), e.Transform = Yo, e.PassThrough = vf, e.finished = Cn, e.pipeline = Ff;
})(on, on.exports);
var Xo = on.exports;
function Ii(r, e) {
  for (const t in e)
    Object.defineProperty(r, t, {
      value: e[t],
      enumerable: !0,
      configurable: !0
    });
  return r;
}
function Pf(r, e, t) {
  if (!r || typeof r == "string")
    throw new TypeError("Please pass an Error to err-code");
  t || (t = {}), typeof e == "object" && (t = e, e = ""), e && (t.code = e);
  try {
    return Ii(r, t);
  } catch {
    t.message = r.message, t.stack = r.stack;
    const s = function() {
    };
    return s.prototype = Object.create(Object.getPrototypeOf(r)), Ii(new s(), t);
  }
}
var Bf = Pf;
/*! simple-peer. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
const Lf = fr("simple-peer"), Zo = ma, xi = bn, kf = Xo, qr = dr, re = Bf, { Buffer: Mf } = Ze, Gr = 64 * 1024, Nf = 5 * 1e3, Df = 5 * 1e3;
function Fi(r) {
  return r.replace(/a=ice-options:trickle\s\n/g, "");
}
function jf(r) {
  console.warn(r);
}
let mr = class yn extends kf.Duplex {
  constructor(e) {
    if (e = Object.assign({
      allowHalfOpen: !1
    }, e), super(e), this._id = xi(4).toString("hex").slice(0, 7), this._debug("new peer %o", e), this.channelName = e.initiator ? e.channelName || xi(20).toString("hex") : null, this.initiator = e.initiator || !1, this.channelConfig = e.channelConfig || yn.channelConfig, this.channelNegotiated = this.channelConfig.negotiated, this.config = Object.assign({}, yn.config, e.config), this.offerOptions = e.offerOptions || {}, this.answerOptions = e.answerOptions || {}, this.sdpTransform = e.sdpTransform || ((t) => t), this.streams = e.streams || (e.stream ? [e.stream] : []), this.trickle = e.trickle !== void 0 ? e.trickle : !0, this.allowHalfTrickle = e.allowHalfTrickle !== void 0 ? e.allowHalfTrickle : !1, this.iceCompleteTimeout = e.iceCompleteTimeout || Nf, this.destroyed = !1, this.destroying = !1, this._connected = !1, this.remoteAddress = void 0, this.remoteFamily = void 0, this.remotePort = void 0, this.localAddress = void 0, this.localFamily = void 0, this.localPort = void 0, this._wrtc = e.wrtc && typeof e.wrtc == "object" ? e.wrtc : Zo(), !this._wrtc)
      throw re(typeof window > "u" ? new Error("No WebRTC support: Specify `opts.wrtc` option in this environment") : new Error("No WebRTC support: Not a supported browser"), "ERR_WEBRTC_SUPPORT");
    this._pcReady = !1, this._channelReady = !1, this._iceComplete = !1, this._iceCompleteTimer = null, this._channel = null, this._pendingCandidates = [], this._isNegotiating = !1, this._firstNegotiation = !0, this._batchedNegotiation = !1, this._queuedNegotiation = !1, this._sendersAwaitingStable = [], this._senderMap = /* @__PURE__ */ new Map(), this._closingInterval = null, this._remoteTracks = [], this._remoteStreams = [], this._chunk = null, this._cb = null, this._interval = null;
    try {
      this._pc = new this._wrtc.RTCPeerConnection(this.config);
    } catch (t) {
      this.destroy(re(t, "ERR_PC_CONSTRUCTOR"));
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
      this.destroy(re(t, "ERR_PC_PEER_IDENTITY"));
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
      if (this.destroyed) throw re(new Error("cannot signal after peer is destroyed"), "ERR_DESTROYED");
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
        this.destroy(re(t, "ERR_SET_REMOTE_DESCRIPTION"));
      }), !e.sdp && !e.candidate && !e.renegotiate && !e.transceiverRequest && this.destroy(re(new Error("signal() called with invalid signal data"), "ERR_SIGNALING"));
    }
  }
  _addIceCandidate(e) {
    const t = new this._wrtc.RTCIceCandidate(e);
    this._pc.addIceCandidate(t).catch((n) => {
      !t.address || t.address.endsWith(".local") ? jf("Ignoring unsupported ICE candidate.") : this.destroy(re(n, "ERR_ADD_ICE_CANDIDATE"));
    });
  }
  /**
   * Send text/binary data to the remote peer.
   * @param {ArrayBufferView|ArrayBuffer|Buffer|string|Blob} chunk
   */
  send(e) {
    if (!this.destroying) {
      if (this.destroyed) throw re(new Error("cannot send after peer is destroyed"), "ERR_DESTROYED");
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
      if (this.destroyed) throw re(new Error("cannot addTransceiver after peer is destroyed"), "ERR_DESTROYED");
      if (this._debug("addTransceiver()"), this.initiator)
        try {
          this._pc.addTransceiver(e, t), this._needsNegotiation();
        } catch (n) {
          this.destroy(re(n, "ERR_ADD_TRANSCEIVER"));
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
      if (this.destroyed) throw re(new Error("cannot addStream after peer is destroyed"), "ERR_DESTROYED");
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
    if (this.destroyed) throw re(new Error("cannot addTrack after peer is destroyed"), "ERR_DESTROYED");
    this._debug("addTrack()");
    const n = this._senderMap.get(e) || /* @__PURE__ */ new Map();
    let s = n.get(t);
    if (!s)
      s = this._pc.addTrack(e, t), n.set(t, s), this._senderMap.set(e, n), this._needsNegotiation();
    else throw s.removed ? re(new Error("Track has been removed. You should enable/disable tracks that you want to re-add."), "ERR_SENDER_REMOVED") : re(new Error("Track has already been added to that stream."), "ERR_SENDER_ALREADY_ADDED");
  }
  /**
   * Replace a MediaStreamTrack by another in the connection.
   * @param {MediaStreamTrack} oldTrack
   * @param {MediaStreamTrack} newTrack
   * @param {MediaStream} stream
   */
  replaceTrack(e, t, n) {
    if (this.destroying) return;
    if (this.destroyed) throw re(new Error("cannot replaceTrack after peer is destroyed"), "ERR_DESTROYED");
    this._debug("replaceTrack()");
    const s = this._senderMap.get(e), a = s ? s.get(n) : null;
    if (!a)
      throw re(new Error("Cannot replace track that was never added."), "ERR_TRACK_NOT_ADDED");
    t && this._senderMap.set(t, s), a.replaceTrack != null ? a.replaceTrack(t) : this.destroy(re(new Error("replaceTrack is not supported in this browser"), "ERR_UNSUPPORTED_REPLACETRACK"));
  }
  /**
   * Remove a MediaStreamTrack from the connection.
   * @param {MediaStreamTrack} track
   * @param {MediaStream} stream
   */
  removeTrack(e, t) {
    if (this.destroying) return;
    if (this.destroyed) throw re(new Error("cannot removeTrack after peer is destroyed"), "ERR_DESTROYED");
    this._debug("removeSender()");
    const n = this._senderMap.get(e), s = n ? n.get(t) : null;
    if (!s)
      throw re(new Error("Cannot remove track that was never added."), "ERR_TRACK_NOT_ADDED");
    try {
      s.removed = !0, this._pc.removeTrack(s);
    } catch (a) {
      a.name === "NS_ERROR_UNEXPECTED" ? this._sendersAwaitingStable.push(s) : this.destroy(re(a, "ERR_REMOVE_TRACK"));
    }
    this._needsNegotiation();
  }
  /**
   * Remove a MediaStream from the connection.
   * @param {MediaStream} stream
   */
  removeStream(e) {
    if (!this.destroying) {
      if (this.destroyed) throw re(new Error("cannot removeStream after peer is destroyed"), "ERR_DESTROYED");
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
      if (this.destroyed) throw re(new Error("cannot negotiate after peer is destroyed"), "ERR_DESTROYED");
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
      return this.destroy(re(new Error("Data channel event is missing `channel` property"), "ERR_DATA_CHANNEL"));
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
      this.destroy(re(s, "ERR_DATA_CHANNEL"));
    };
    let t = !1;
    this._closingInterval = setInterval(() => {
      this._channel && this._channel.readyState === "closing" ? (t && this._onChannelClose(), t = !0) : t = !1;
    }, Df);
  }
  _read() {
  }
  _write(e, t, n) {
    if (this.destroyed) return n(re(new Error("cannot write after peer is destroyed"), "ERR_DATA_CHANNEL"));
    if (this._connected) {
      try {
        this.send(e);
      } catch (s) {
        return this.destroy(re(s, "ERR_DATA_CHANNEL"));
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
      !this.trickle && !this.allowHalfTrickle && (e.sdp = Fi(e.sdp)), e.sdp = this.sdpTransform(e.sdp);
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
        this.destroy(re(a, "ERR_SET_LOCAL_DESCRIPTION"));
      };
      this._pc.setLocalDescription(e).then(n).catch(s);
    }).catch((e) => {
      this.destroy(re(e, "ERR_CREATE_OFFER"));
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
      !this.trickle && !this.allowHalfTrickle && (e.sdp = Fi(e.sdp)), e.sdp = this.sdpTransform(e.sdp);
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
        this.destroy(re(a, "ERR_SET_LOCAL_DESCRIPTION"));
      };
      this._pc.setLocalDescription(e).then(n).catch(s);
    }).catch((e) => {
      this.destroy(re(e, "ERR_CREATE_ANSWER"));
    });
  }
  _onConnectionStateChange() {
    this.destroyed || this._pc.connectionState === "failed" && this.destroy(re(new Error("Connection failed."), "ERR_CONNECTION_FAILURE"));
  }
  _onIceStateChange() {
    if (this.destroyed) return;
    const e = this._pc.iceConnectionState, t = this._pc.iceGatheringState;
    this._debug(
      "iceStateChange (connection: %s) (gathering: %s)",
      e,
      t
    ), this.emit("iceStateChange", e, t), (e === "connected" || e === "completed") && (this._pcReady = !0, this._maybeReady()), e === "failed" && this.destroy(re(new Error("Ice connection failed."), "ERR_ICE_CONNECTION_FAILURE")), e === "closed" && this.destroy(re(new Error("Ice connection closed."), "ERR_ICE_CONNECTION_CLOSED"));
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
        const l = {};
        a.names().forEach((p) => {
          l[p] = a.stat(p);
        }), l.id = a.id, l.type = a.type, l.timestamp = a.timestamp, s.push(t(l));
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
        const s = {}, a = {}, l = {};
        let p = !1;
        n.forEach((y) => {
          (y.type === "remotecandidate" || y.type === "remote-candidate") && (s[y.id] = y), (y.type === "localcandidate" || y.type === "local-candidate") && (a[y.id] = y), (y.type === "candidatepair" || y.type === "candidate-pair") && (l[y.id] = y);
        });
        const d = (y) => {
          p = !0;
          let w = a[y.localCandidateId];
          w && (w.ip || w.address) ? (this.localAddress = w.ip || w.address, this.localPort = Number(w.port)) : w && w.ipAddress ? (this.localAddress = w.ipAddress, this.localPort = Number(w.portNumber)) : typeof y.googLocalAddress == "string" && (w = y.googLocalAddress.split(":"), this.localAddress = w[0], this.localPort = Number(w[1])), this.localAddress && (this.localFamily = this.localAddress.includes(":") ? "IPv6" : "IPv4");
          let A = s[y.remoteCandidateId];
          A && (A.ip || A.address) ? (this.remoteAddress = A.ip || A.address, this.remotePort = Number(A.port)) : A && A.ipAddress ? (this.remoteAddress = A.ipAddress, this.remotePort = Number(A.portNumber)) : typeof y.googRemoteAddress == "string" && (A = y.googRemoteAddress.split(":"), this.remoteAddress = A[0], this.remotePort = Number(A[1])), this.remoteAddress && (this.remoteFamily = this.remoteAddress.includes(":") ? "IPv6" : "IPv4"), this._debug(
            "connect local: %s:%s remote: %s:%s",
            this.localAddress,
            this.localPort,
            this.remoteAddress,
            this.remotePort
          );
        };
        if (n.forEach((y) => {
          y.type === "transport" && y.selectedCandidatePairId && d(l[y.selectedCandidatePairId]), (y.type === "googCandidatePair" && y.googActiveConnection === "true" || (y.type === "candidatepair" || y.type === "candidate-pair") && y.selected) && d(y);
        }), !p && (!Object.keys(l).length || Object.keys(a).length)) {
          setTimeout(e, 100);
          return;
        } else
          this._connecting = !1, this._connected = !0;
        if (this._chunk) {
          try {
            this.send(this._chunk);
          } catch (w) {
            return this.destroy(re(w, "ERR_DATA_CHANNEL"));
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
    t instanceof ArrayBuffer && (t = Mf.from(t)), this.push(t);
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
    e[0] = "[" + this._id + "] " + e[0], Lf.apply(null, e);
  }
};
mr.WEBRTC_SUPPORT = !!Zo();
mr.config = {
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
mr.channelConfig = {};
var Qo = mr, In = {};
const Uf = {}, $f = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  default: Uf
}, Symbol.toStringTag, { value: "Module" })), mt = /* @__PURE__ */ ea($f);
(function(r) {
  r.DEFAULT_ANNOUNCE_PEERS = 50, r.MAX_ANNOUNCE_PEERS = 82, r.binaryToHex = (t) => (typeof t != "string" && (t = String(t)), Se.from(t, "binary").toString("hex")), r.hexToBinary = (t) => (typeof t != "string" && (t = String(t)), Se.from(t, "hex").toString("binary")), r.parseUrl = (t) => {
    const n = new URL(t.replace(/^udp:/, "http:"));
    return t.match(/^udp:/) && Object.defineProperties(n, {
      href: { value: n.href.replace(/^http/, "udp") },
      protocol: { value: n.protocol.replace(/^http/, "udp") },
      origin: { value: n.origin.replace(/^http/, "udp") }
    }), n;
  }, Object.assign(r, mt);
})(In);
var es = { exports: {} };
(function(r) {
  var e = function() {
    function t(C, N) {
      return N != null && C instanceof N;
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
    function l(C, N, x, U, M) {
      typeof N == "object" && (x = N.depth, U = N.prototype, M = N.includeNonEnumerable, N = N.circular);
      var g = [], b = [], v = typeof Se < "u";
      typeof N > "u" && (N = !0), typeof x > "u" && (x = 1 / 0);
      function I(R, $) {
        if (R === null)
          return null;
        if ($ === 0)
          return R;
        var B, j;
        if (typeof R != "object")
          return R;
        if (t(R, n))
          B = new n();
        else if (t(R, s))
          B = new s();
        else if (t(R, a))
          B = new a(function(he, ye) {
            R.then(function(de) {
              he(I(de, $ - 1));
            }, function(de) {
              ye(I(de, $ - 1));
            });
          });
        else if (l.__isArray(R))
          B = [];
        else if (l.__isRegExp(R))
          B = new RegExp(R.source, A(R)), R.lastIndex && (B.lastIndex = R.lastIndex);
        else if (l.__isDate(R))
          B = new Date(R.getTime());
        else {
          if (v && Se.isBuffer(R))
            return Se.allocUnsafe ? B = Se.allocUnsafe(R.length) : B = new Se(R.length), R.copy(B), B;
          t(R, Error) ? B = Object.create(R) : typeof U > "u" ? (j = Object.getPrototypeOf(R), B = Object.create(j)) : (B = Object.create(U), j = U);
        }
        if (N) {
          var W = g.indexOf(R);
          if (W != -1)
            return b[W];
          g.push(R), b.push(B);
        }
        t(R, n) && R.forEach(function(he, ye) {
          var de = I(ye, $ - 1), ve = I(he, $ - 1);
          B.set(de, ve);
        }), t(R, s) && R.forEach(function(he) {
          var ye = I(he, $ - 1);
          B.add(ye);
        });
        for (var J in R) {
          var Q;
          j && (Q = Object.getOwnPropertyDescriptor(j, J)), !(Q && Q.set == null) && (B[J] = I(R[J], $ - 1));
        }
        if (Object.getOwnPropertySymbols)
          for (var S = Object.getOwnPropertySymbols(R), J = 0; J < S.length; J++) {
            var ne = S[J], ie = Object.getOwnPropertyDescriptor(R, ne);
            ie && !ie.enumerable && !M || (B[ne] = I(R[ne], $ - 1), ie.enumerable || Object.defineProperty(B, ne, {
              enumerable: !1
            }));
          }
        if (M)
          for (var se = Object.getOwnPropertyNames(R), J = 0; J < se.length; J++) {
            var le = se[J], ie = Object.getOwnPropertyDescriptor(R, le);
            ie && ie.enumerable || (B[le] = I(R[le], $ - 1), Object.defineProperty(B, le, {
              enumerable: !1
            }));
          }
        return B;
      }
      return I(C, x);
    }
    l.clonePrototype = function(N) {
      if (N === null)
        return null;
      var x = function() {
      };
      return x.prototype = N, new x();
    };
    function p(C) {
      return Object.prototype.toString.call(C);
    }
    l.__objToStr = p;
    function d(C) {
      return typeof C == "object" && p(C) === "[object Date]";
    }
    l.__isDate = d;
    function y(C) {
      return typeof C == "object" && p(C) === "[object Array]";
    }
    l.__isArray = y;
    function w(C) {
      return typeof C == "object" && p(C) === "[object RegExp]";
    }
    l.__isRegExp = w;
    function A(C) {
      var N = "";
      return C.global && (N += "g"), C.ignoreCase && (N += "i"), C.multiline && (N += "m"), N;
    }
    return l.__getRegExpFlags = A, l;
  }();
  r.exports && (r.exports = e);
})(es);
var Hf = es.exports;
const Wf = fr("simple-websocket"), qf = bn, Gf = Xo, Pi = dr, Ct = mt, Rt = typeof Ct != "function" ? WebSocket : Ct, Bi = 64 * 1024;
let ts = class extends Gf.Duplex {
  constructor(e = {}) {
    if (typeof e == "string" && (e = { url: e }), e = Object.assign({
      allowHalfOpen: !1
    }, e), super(e), e.url == null && e.socket == null)
      throw new Error("Missing required `url` or `socket` option");
    if (e.url != null && e.socket != null)
      throw new Error("Must specify either `url` or `socket` option, not both");
    if (this._id = qf(4).toString("hex").slice(0, 7), this._debug("new websocket: %o", e), this.connected = !1, this.destroyed = !1, this._chunk = null, this._cb = null, this._interval = null, e.socket)
      this.url = e.socket.url, this._ws = e.socket, this.connected = e.socket.readyState === Rt.OPEN;
    else {
      this.url = e.url;
      try {
        typeof Ct == "function" ? this._ws = new Rt(e.url, null, {
          ...e,
          encoding: void 0
          // encoding option breaks ws internals
        }) : this._ws = new Rt(e.url);
      } catch (t) {
        Pi(() => this.destroy(t));
        return;
      }
    }
    this._ws.binaryType = "arraybuffer", e.socket && this.connected ? Pi(() => this._handleOpen()) : this._ws.onopen = () => this._handleOpen(), this._ws.onmessage = (t) => this._handleMessage(t), this._ws.onclose = () => this._handleClose(), this._ws.onerror = (t) => this._handleError(t), this._handleFinishBound = () => this._handleFinish(), this.once("finish", this._handleFinishBound);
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
        if (n.readyState === Rt.CLOSED)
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
      typeof Ct != "function" && this._ws.bufferedAmount > Bi ? (this._debug("start backpressure: bufferedAmount %d", this._ws.bufferedAmount), this._cb = n) : n(null);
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
      typeof Ct != "function" && (this._interval = setInterval(() => this._onInterval(), 150), this._interval.unref && this._interval.unref()), this._debug("connect"), this.emit("connect");
    }
  }
  _handleMessage(e) {
    if (this.destroyed) return;
    let t = e.data;
    t instanceof ArrayBuffer && (t = Se.from(t)), this.push(t);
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
    if (!this._cb || !this._ws || this._ws.bufferedAmount > Bi)
      return;
    this._debug("ending backpressure: bufferedAmount %d", this._ws.bufferedAmount);
    const e = this._cb;
    this._cb = null, e(null);
  }
  _debug() {
    const e = [].slice.call(arguments);
    e[0] = "[" + this._id + "] " + e[0], Wf.apply(null, e);
  }
};
ts.WEBSOCKET_SUPPORT = !!Rt;
var zf = ts;
const Vf = hr;
let Yf = class extends Vf {
  constructor(e, t) {
    super(), this.client = e, this.announceUrl = t, this.interval = null, this.destroyed = !1;
  }
  setInterval(e) {
    e == null && (e = this.DEFAULT_ANNOUNCE_INTERVAL), clearInterval(this.interval), e && (this.interval = setInterval(() => {
      this.announce(this.client._defaultAnnounceOpts());
    }, e), this.interval.unref && this.interval.unref());
  }
};
var Jf = Yf;
const Kf = Hf, Re = fr("bittorrent-tracker:websocket-tracker"), Xf = Qo, Zf = bn, Qf = zf, eu = mt, Ge = In, tu = Jf, Ne = {}, ru = 10 * 1e3, nu = 60 * 60 * 1e3, iu = 5 * 60 * 1e3, ou = 50 * 1e3;
let xn = class extends tu {
  constructor(e, t) {
    super(e, t), Re("new websocket tracker %s", t), this.peers = {}, this.socket = null, this.reconnecting = !1, this.retries = 0, this.reconnectTimer = null, this.expectingResponse = !1, this._openSocket();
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
  destroy(e = Li) {
    if (this.destroyed) return e(null);
    this.destroyed = !0, clearInterval(this.interval), clearTimeout(this.reconnectTimer);
    for (const a in this.peers) {
      const l = this.peers[a];
      clearTimeout(l.trackerTimeout), l.destroy();
    }
    if (this.peers = null, this.socket && (this.socket.removeListener("connect", this._onSocketConnectBound), this.socket.removeListener("data", this._onSocketDataBound), this.socket.removeListener("close", this._onSocketCloseBound), this.socket.removeListener("error", this._onSocketErrorBound), this.socket = null), this._onSocketConnectBound = null, this._onSocketErrorBound = null, this._onSocketDataBound = null, this._onSocketCloseBound = null, Ne[this.announceUrl] && (Ne[this.announceUrl].consumers -= 1), Ne[this.announceUrl].consumers > 0) return e();
    let t = Ne[this.announceUrl];
    delete Ne[this.announceUrl], t.on("error", Li), t.once("close", e);
    let n;
    if (!this.expectingResponse) return s();
    n = setTimeout(s, Ge.DESTROY_TIMEOUT), t.once("data", s);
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
      this.client._proxyOpts && (t = e.protocol === "wss:" ? this.client._proxyOpts.httpsAgent : this.client._proxyOpts.httpAgent, !t && this.client._proxyOpts.socksProxy && (t = new eu.Agent(Kf(this.client._proxyOpts.socksProxy), e.protocol === "wss:"))), this.socket = Ne[this.announceUrl] = new Qf({ url: this.announceUrl, agent: t }), this.socket.consumers = 1, this.socket.once("connect", this._onSocketConnectBound);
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
      Re(
        "ignoring websocket data from %s for %s (looking for %s: reused socket)",
        this.announceUrl,
        Ge.binaryToHex(e.info_hash),
        this.client.infoHash
      );
      return;
    }
    if (e.peer_id && e.peer_id === this.client._peerIdBinary)
      return;
    Re(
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
        infoHash: Ge.binaryToHex(e.info_hash)
      });
      this.client.emit("update", p);
    }
    let l;
    if (e.offer && e.peer_id && (Re("creating peer (from remote offer)"), l = this._createPeer(), l.id = Ge.binaryToHex(e.peer_id), l.once("signal", (p) => {
      const d = {
        action: "announce",
        info_hash: this.client._infoHashBinary,
        peer_id: this.client._peerIdBinary,
        to_peer_id: e.peer_id,
        answer: p,
        offer_id: e.offer_id
      };
      this._trackerId && (d.trackerid = this._trackerId), this._send(d);
    }), this.client.emit("peer", l), l.signal(e.offer)), e.answer && e.peer_id) {
      const p = Ge.binaryToHex(e.offer_id);
      l = this.peers[p], l ? (l.id = Ge.binaryToHex(e.peer_id), this.client.emit("peer", l), l.signal(e.answer), clearTimeout(l.trackerTimeout), l.trackerTimeout = null, delete this.peers[p]) : Re(`got unexpected answer: ${JSON.stringify(e.answer)}`);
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
        infoHash: Ge.binaryToHex(n)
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
    const e = Math.floor(Math.random() * iu) + Math.min(Math.pow(2, this.retries) * ru, nu);
    this.reconnecting = !0, clearTimeout(this.reconnectTimer), this.reconnectTimer = setTimeout(() => {
      this.retries++, this._openSocket();
    }, e), this.reconnectTimer.unref && this.reconnectTimer.unref(), Re("reconnecting socket in %s ms", e);
  }
  _send(e) {
    if (this.destroyed) return;
    this.expectingResponse = !0;
    const t = JSON.stringify(e);
    Re("send %s", t), this.socket.send(t);
  }
  _generateOffers(e, t) {
    const n = this, s = [];
    Re("generating %s offers", e);
    for (let p = 0; p < e; ++p)
      a();
    l();
    function a() {
      const p = Zf(20).toString("hex");
      Re("creating peer (from _generateOffers)");
      const d = n.peers[p] = n._createPeer({ initiator: !0 });
      d.once("signal", (y) => {
        s.push({
          offer: y,
          offer_id: Ge.hexToBinary(p)
        }), l();
      }), d.trackerTimeout = setTimeout(() => {
        Re("tracker timeout: destroying peer"), d.trackerTimeout = null, delete n.peers[p], d.destroy();
      }, ou), d.trackerTimeout.unref && d.trackerTimeout.unref();
    }
    function l() {
      s.length === e && (Re("generated %s offers", e), t(s));
    }
  }
  _createPeer(e) {
    const t = this;
    e = Object.assign({
      trickle: !1,
      config: t.client._rtcConfig,
      wrtc: t.client._wrtc
    }, e);
    const n = new Xf(e);
    return n.once("error", s), n.once("connect", a), n;
    function s(l) {
      t.client.emit("warning", new Error(`Connection error: ${l.message}`)), n.destroy();
    }
    function a() {
      n.removeListener("error", s), n.removeListener("connect", a);
    }
  }
};
xn.prototype.DEFAULT_ANNOUNCE_INTERVAL = 30 * 1e3;
xn._socketPool = Ne;
function Li() {
}
var su = xn;
const ze = fr("bittorrent-tracker:client"), au = hr, cu = ya, lu = ga, fu = Qo, uu = dr, ki = In, Mi = mt, Ni = mt, hu = su;
let gn = class extends au {
  constructor(e = {}) {
    if (super(), !e.peerId) throw new Error("Option `peerId` is required");
    if (!e.infoHash) throw new Error("Option `infoHash` is required");
    if (!e.announce) throw new Error("Option `announce` is required");
    if (!Z.browser && !e.port) throw new Error("Option `port` is required");
    this.peerId = typeof e.peerId == "string" ? e.peerId : e.peerId.toString("hex"), this._peerIdBuffer = Se.from(this.peerId, "hex"), this._peerIdBinary = this._peerIdBuffer.toString("binary"), this.infoHash = typeof e.infoHash == "string" ? e.infoHash.toLowerCase() : e.infoHash.toString("hex"), this._infoHashBuffer = Se.from(this.infoHash, "hex"), this._infoHashBinary = this._infoHashBuffer.toString("binary"), ze("new client %s", this.infoHash), this.destroyed = !1, this._port = e.port, this._getAnnounceOpts = e.getAnnounceOpts, this._rtcConfig = e.rtcConfig, this._userAgent = e.userAgent, this._proxyOpts = e.proxyOpts, this._wrtc = typeof e.wrtc == "function" ? e.wrtc() : e.wrtc;
    let t = typeof e.announce == "string" ? [e.announce] : e.announce == null ? [] : e.announce;
    t = t.map((a) => (a = a.toString(), a[a.length - 1] === "/" && (a = a.substring(0, a.length - 1)), a)), t = Array.from(new Set(t));
    const n = this._wrtc !== !1 && (!!this._wrtc || fu.WEBRTC_SUPPORT), s = (a) => {
      uu(() => {
        this.emit("warning", a);
      });
    };
    this._trackers = t.map((a) => {
      let l;
      try {
        l = ki.parseUrl(a);
      } catch {
        return s(new Error(`Invalid tracker URL: ${a}`)), null;
      }
      const p = l.port;
      if (p < 0 || p > 65535)
        return s(new Error(`Invalid tracker port: ${a}`)), null;
      const d = l.protocol;
      return (d === "http:" || d === "https:") && typeof Mi == "function" ? new Mi(this, a) : d === "udp:" && typeof Ni == "function" ? new Ni(this, a) : (d === "ws:" || d === "wss:") && n ? d === "ws:" && typeof window < "u" && window.location.protocol === "https:" ? (s(new Error(`Unsupported tracker protocol: ${a}`)), null) : new hu(this, a) : (s(new Error(`Unsupported tracker protocol: ${a}`)), null);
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
    e = this._defaultAnnounceOpts(e), e.event = "started", ze("send `start` %o", e), this._announce(e), this._trackers.forEach((t) => {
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
    e = this._defaultAnnounceOpts(e), e.event = "stopped", ze("send `stop` %o", e), this._announce(e);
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
    e || (e = {}), e = this._defaultAnnounceOpts(e), e.event = "completed", ze("send `complete` %o", e), this._announce(e);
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
    e = this._defaultAnnounceOpts(e), e.event && delete e.event, ze("send `update` %o", e), this._announce(e);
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
    ze("send `scrape`"), e || (e = {}), this._trackers.forEach((t) => {
      t.scrape(e);
    });
  }
  setInterval(e) {
    ze("setInterval %d", e), this._trackers.forEach((t) => {
      t.setInterval(e);
    });
  }
  destroy(e) {
    if (this.destroyed) return;
    this.destroyed = !0, ze("destroy");
    const t = this._trackers.map((n) => (s) => {
      n.destroy(s);
    });
    lu(t, e), this._trackers = [], this._getAnnounceOpts = null;
  }
  _defaultAnnounceOpts(e = {}) {
    return e.numwant == null && (e.numwant = ki.DEFAULT_ANNOUNCE_PEERS), e.uploaded == null && (e.uploaded = 0), e.downloaded == null && (e.downloaded = 0), this._getAnnounceOpts && (e = Object.assign({}, e, this._getAnnounceOpts())), e;
  }
};
gn.scrape = (r, e) => {
  if (e = cu(e), !r.infoHash) throw new Error("Option `infoHash` is required");
  if (!r.announce) throw new Error("Option `announce` is required");
  const t = Object.assign({}, r, {
    infoHash: Array.isArray(r.infoHash) ? r.infoHash[0] : r.infoHash,
    peerId: Se.from("01234567890123456789"),
    // dummy value
    port: 6881
    // dummy value
  }), n = new gn(t);
  n.once("error", e), n.once("warning", e);
  let s = Array.isArray(r.infoHash) ? r.infoHash.length : 1;
  const a = {};
  return n.on("scrape", (l) => {
    if (s -= 1, a[l.infoHash] = l, s === 0) {
      n.destroy();
      const p = Object.keys(a);
      p.length === 1 ? e(null, a[p[0]]) : e(null, a);
    }
  }), r.infoHash = Array.isArray(r.infoHash) ? r.infoHash.map((l) => Se.from(l, "hex")) : Se.from(r.infoHash, "hex"), n.scrape({ infoHash: r.infoHash }), n;
};
var du = gn;
/*! bittorrent-tracker. MIT License. WebTorrent LLC <https://webtorrent.io/opensource> */
const rs = du, pu = mt;
lr.exports = rs;
lr.exports.Client = rs;
lr.exports.Server = pu;
var yu = lr.exports;
const gu = /* @__PURE__ */ eo(yu), St = wn("tracker"), Di = (r) => {
  if (r instanceof z) return r;
  const e = new z("TRACKER_FAILED", r && r.message ? r.message : String(r));
  return e.cause = r, e;
};
function wu(r, e, t) {
  const n = new gu({
    infoHash: e,
    peerId: t,
    announce: r.opts.trackers,
    wrtc: r.opts.wrtc,
    rtcConfig: r.opts.rtcConfig,
    port: 6881
  });
  return _u(r, n), n.start(), n;
}
function _u(r, e) {
  e.on("error", (n) => {
    St("erro: %s", n && n.message), r.emit("error", Di(n));
  }), e.on("warning", (n) => {
    St("aviso: %s", n && n.message), r.emit("trackerwarning", Di(n));
  });
  const t = /* @__PURE__ */ new Set();
  e.on("update", (n) => {
    !n || !n.announce || (St("update de %s: %d seeders, %d leechers", n.announce, n.complete, n.incomplete), !t.has(n.announce) && (t.add(n.announce), r.emit("trackerconnect", n.announce)));
  }), e.on("peer", (n) => {
    const s = n.id && r.peers.get(n.id);
    if (s && s.isAlive()) {
      St("peer %s já conectado, descartando oferta", lt(n.id)), n.destroy();
      return;
    }
    St("novo peer %s", lt(n.id)), new r.PeerHandle(r, n);
  });
}
const ji = wn("core"), Ui = 1024, $i = 2e3, zr = 3e4, mu = 2e3;
function bu(r) {
  const e = (n) => Number.isSafeInteger(n) && n > 0;
  if (!e(r.chunkSize) || r.chunkSize < Ui || r.chunkSize > Xr)
    throw new RangeError(`chunkSize must be an integer between ${Ui} and ${Xr}`);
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
let Eu = class extends It {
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
    }, bu(this.opts), this.id = this.randomHex(20), this.peers = /* @__PURE__ */ new Map(), this.client = null, this.PeerHandle = Qs, this._announceTimer = null, this._announceDelay = $i, this._startTimer = null, this._startFinish = null, this._infoHash = null, this.destroyed = !1, this.onListenerError = (t, n) => this._reportListenerError(t, n);
  }
  // Hex aleatório criptográfico (peerId, nonces do handshake).
  randomHex(e) {
    const t = this.opts.cryptoAdapter;
    return Yi(e, t && t.randomBytes ? t.randomBytes : null);
  }
  _reportListenerError(e, t) {
    if (t === "error" || this.listenerCount("error") === 0) {
      Vi(e);
      return;
    }
    const n = new z("LISTENER", `Listener for "${t}" threw: ${e && e.message ? e.message : e}`);
    n.cause = e, n.event = t, this.emit("error", n);
  }
  // Troca a sala. Se a instância já foi iniciada, re-anuncia na nova sala
  // (o mesmo que chamar start() de novo); as conexões existentes são mantidas.
  setIdentifier(e) {
    return this.opts.identifier === e ? Promise.resolve() : (this.opts.identifier = e, this.client && !this.destroyed ? this.start() : Promise.resolve());
  }
  async start() {
    if (this.destroyed) throw new z("PEER_CLOSED", "Instance destroyed");
    if (!this.opts.identifier) throw new Error("Identifier required");
    const e = this.opts.cryptoAdapter, t = this.opts.secret ? (await e.hmacSha256(this.opts.secret, "peerlink-room|" + this.opts.identifier)).slice(0, 40) : await e.sha1(this.opts.identifier);
    if (this.destroyed) throw new z("PEER_CLOSED", "Instance destroyed");
    if (this._finishStart(), this.client)
      try {
        this.client.destroy();
      } catch {
      }
    return this._infoHash = t, ji("start: infoHash %s, trackers %o", t.slice(0, 8), this.opts.trackers), new Promise((n) => {
      this.client = wu(this, t, this.id), this._startFinish = n, this.client.once("update", () => this._finishStart()), this._startTimer = Ot(setTimeout(() => this._finishStart(), 1500)), this._kickAnnounce();
    });
  }
  _finishStart() {
    clearTimeout(this._startTimer), this._startTimer = null;
    const e = this._startFinish;
    this._startFinish = null, e && e();
  }
  // (Re)inicia o backoff de anúncios. Só agenda enquanto não houver peers.
  _kickAnnounce() {
    this._announceDelay = $i, clearTimeout(this._announceTimer), this._announceTimer = null, this._scheduleAnnounce();
  }
  _scheduleAnnounce() {
    if (this.destroyed || !this.client || this.peers.size > 0) return;
    const e = this._announceDelay;
    this._announceTimer = Ot(setTimeout(() => {
      if (this._announceTimer = null, !(this.destroyed || !this.client || this.peers.size > 0)) {
        ji("announce (sem peers), próximo em até %d ms", Math.min(e * 2, zr));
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
      t.on("update", s), n = Ot(setTimeout(s, mu));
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
const Vr = (r) => Tt(new Uint8Array(r)), Yr = () => globalThis.crypto && globalThis.crypto.subtle || null, vu = (r) => {
  if (r !== "sha256") throw new Error(`Unsupported hash algorithm: ${r}`);
  const e = Kr.create();
  return {
    update(t) {
      return e.update(t), this;
    },
    digest(t) {
      const n = e.digest();
      return t === "hex" ? Tt(n) : n;
    }
  };
}, Su = {
  sha1: async (r) => {
    const e = Yr();
    return e ? Vr(await e.digest("SHA-1", ot(r))) : Tt(Ts(ot(r)));
  },
  sha256: async (r) => {
    const e = Yr();
    return e ? Vr(await e.digest("SHA-256", r)) : Tt(Kr(r));
  },
  // HMAC-SHA256(key, message) em hex; key e message são strings.
  hmacSha256: async (r, e) => {
    const t = Yr();
    if (t) {
      const n = await t.importKey("raw", ot(r), { name: "HMAC", hash: "SHA-256" }, !1, ["sign"]);
      return Vr(await t.sign("HMAC", n, ot(e)));
    }
    return Tt(Os(Kr, ot(r), ot(e)));
  },
  createHash: vu
};
class Fu extends Eu {
  constructor(e = {}) {
    super({
      ...e,
      env: "browser",
      wrtc: void 0,
      // uses native WebRTC
      cryptoAdapter: Su
    });
  }
}
export {
  z as PeerlinkError,
  Fu as default
};
