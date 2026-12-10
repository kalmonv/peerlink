var ds = Object.defineProperty;
var ps = (r, e, t) => e in r ? ds(r, e, { enumerable: !0, configurable: !0, writable: !0, value: t }) : r[e] = t;
var oe = (r, e, t) => ps(r, typeof e != "symbol" ? e + "" : e, t);
const ys = (r) => r / 4294967296 | 0, gs = (r) => r >>> 0;
function ws(r, e, t, n) {
  const s = ys(t), a = gs(t);
  r.setUint32(e, n ? a : s, n), r.setUint32(e + 4, n ? s : a, n);
}
function kn(r) {
  return r instanceof Uint8Array || ArrayBuffer.isView(r) && r.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in r && r.BYTES_PER_ELEMENT === 1;
}
const Kr = (r) => r ? `"${r}" ` : "";
function Mn(r, e = "") {
  if (typeof r != "number")
    throw new TypeError(Kr(e) + "expected number, got " + typeof r);
  if (!Number.isSafeInteger(r) || r < 0)
    throw new RangeError(Kr(e) + "expected integer >= 0, got " + r);
  return r;
}
function cr(r, e, t = "") {
  if (kn(r) && e === void 0)
    return r;
  const n = kn(r), s = "", a = n ? `length=${r.length}` : `type=${typeof r}`, l = Kr(t) + "expected Uint8Array" + s + ", got " + a;
  throw n ? new RangeError(l) : new TypeError(l);
}
function _s(r) {
  if (typeof r != "function" || typeof r.create != "function")
    throw new TypeError("expected hash wrapped by utils.createHasher");
  if (Mn(r.outputLen), Mn(r.blockLen), r.outputLen < 1 || r.blockLen < 1)
    throw new Error("hash blockLen / outputLen must be >= 1");
}
const ms = (r, e) => {
  if (r === null || typeof r != "object" || Array.isArray(r))
    throw new TypeError((e === "object" ? "" : `"${e}" `) + "expected object, got type=" + typeof r);
}, Nn = (r, e) => {
  ms(r, e);
  const t = Object.getPrototypeOf(r);
  if (t !== Object.prototype && t !== null)
    throw new TypeError(`"${e}" expected plain object`);
  if (Object.hasOwn(r, "__proto__"))
    throw new TypeError(`"${e}.__proto__" is not allowed`);
};
function tr(r, e = !0) {
  if (r.destroyed)
    throw new Error("hash was destroyed");
  if (e && r.finished)
    throw new Error("digest() was already called");
}
function qi(r, e) {
  cr(r, void 0, "output");
  const t = e.outputLen;
  if (!(r.length >= t))
    throw new RangeError('"output" expected length >= ' + t);
}
function pt(...r) {
  for (let e = 0; e < r.length; e++)
    r[e].fill(0);
}
function Ar(r) {
  return new DataView(r.buffer, r.byteOffset, r.byteLength);
}
function Fe(r, e) {
  return r << 32 - e | r >>> e;
}
function Rr(r, e) {
  return r << e | r >>> 32 - e >>> 0;
}
const bs = /* @ts-ignore */ typeof Uint8Array.from([]).toHex == "function" && typeof Uint8Array.fromHex == "function", Es = /* @__PURE__ */ Array.from({ length: 256 }, (r, e) => e.toString(16).padStart(2, "0"));
function Tt(r) {
  if (cr(r), bs)
    return r.toHex();
  let e = "";
  for (let t = 0; t < r.length; t++)
    e += Es[r[t]];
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
function vs(r, e, t = "opts") {
  return Nn(r, "defaults"), e !== void 0 && Nn(e, t), Object.assign(/* @__PURE__ */ Object.create(null), r, e);
}
function Gi(r, e = {}) {
  if (typeof r != "function")
    throw new TypeError('"hashCons" expected function, got type=' + typeof r);
  e = vs({}, e, "info");
  const t = (s, a) => r(a).update(s).digest(), n = r(void 0);
  return t.outputLen = n.outputLen, t.blockLen = n.blockLen, t.canXOF = n.canXOF, t.create = (s) => r(s), Object.assign(t, e), Object.freeze(t);
}
const Ss = (r) => ({
  // Current NIST hashAlgs suffixes used here fit in one DER subidentifier octet.
  // Larger suffix values would need base-128 OID encoding and a different length byte.
  oid: Uint8Array.from([6, 9, 96, 134, 72, 1, 101, 3, 4, 2, r])
});
function zi(r, e, t) {
  return r & e ^ ~r & t;
}
function Vi(r, e, t) {
  return r & e ^ r & t ^ e & t;
}
class Yi {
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
    this.blockLen = e, this.outputLen = t, this.padOffset = n, this.isLE = s, this.buffer = new Uint8Array(e), this.view = Ar(this.buffer);
  }
  update(e) {
    tr(this), cr(e);
    const { view: t, buffer: n, blockLen: s } = this, a = e.length;
    let l = !1;
    for (let p = 0; p < a; ) {
      const d = Math.min(s - this.pos, a - p);
      if (d === s) {
        const g = Ar(e);
        for (; s <= a - p; p += s)
          this.process(g, p);
        l = !0;
        continue;
      }
      n.set(p === 0 && d === a ? e : e.subarray(p, p + d), this.pos), this.pos += d, p += d, this.pos === s && (this.process(t, 0), this.pos = 0, l = !0);
    }
    return this.length += e.length, l && this.roundClean(), this;
  }
  digestInto(e) {
    tr(this), qi(e, this), this.finished = !0;
    const { buffer: t, view: n, blockLen: s, isLE: a } = this;
    let { pos: l } = this;
    t[l++] = 128, t.fill(0, l), this.padOffset > s - l && (this.process(n, 0), t.fill(0)), ws(n, s - 8, this.length * 8, a), this.process(n, 0), this.roundClean();
    const p = e === t ? n : Ar(e), d = this.outputLen, g = d / 4, w = this.get();
    if (d % 4 || g > w.length)
      throw new Error("invalid outputLen");
    for (let v = 0; v < g; v++)
      p.setUint32(4 * v, w[v], a);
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
const As = /* @__PURE__ */ Uint32Array.from([
  1779033703,
  3144134277,
  1013904242,
  2773480762,
  1359893119,
  2600822924,
  528734635,
  1541459225
]), Rs = /* @__PURE__ */ Uint32Array.from([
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
class Ts extends Yi {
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
    const { A: t, B: n, C: s, D: a, E: l, F: p, G: d, H: g } = this;
    return [t, n, s, a, l, p, d, g];
  }
  // prettier-ignore
  set(t, n, s, a, l, p, d, g) {
    this.A = t | 0, this.B = n | 0, this.C = s | 0, this.D = a | 0, this.E = l | 0, this.F = p | 0, this.G = d | 0, this.H = g | 0;
  }
  _cloneInto(t) {
    return (t || (t = new this.constructor())).set(...this.get()), this._cloneIntoMeta(t);
  }
  process(t, n) {
    for (let O = 0; O < 16; O++, n += 4)
      We[O] = t.getUint32(n, !1);
    for (let O = 16; O < 64; O++) {
      const U = We[O - 15], x = We[O - 2], D = Fe(U, 7) ^ Fe(U, 18) ^ U >>> 3, N = Fe(x, 17) ^ Fe(x, 19) ^ x >>> 10;
      We[O] = N + We[O - 7] + D + We[O - 16] | 0;
    }
    let { A: s, B: a, C: l, D: p, E: d, F: g, G: w, H: v } = this;
    for (let O = 0; O < 64; O++) {
      const U = Fe(d, 6) ^ Fe(d, 11) ^ Fe(d, 25), x = v + U + zi(d, g, w) + Rs[O] + We[O] | 0, N = (Fe(s, 2) ^ Fe(s, 13) ^ Fe(s, 22)) + Vi(s, a, l) | 0;
      v = w, w = g, g = d, d = p + x | 0, p = l, l = a, a = s, s = x + N | 0;
    }
    s = s + this.A | 0, a = a + this.B | 0, l = l + this.C | 0, p = p + this.D | 0, d = d + this.E | 0, g = g + this.F | 0, w = w + this.G | 0, v = v + this.H | 0, this.set(s, a, l, p, d, g, w, v);
  }
  roundClean() {
    pt(We);
  }
  destroy() {
    this.destroyed = !0, this.set(0, 0, 0, 0, 0, 0, 0, 0), pt(this.buffer);
  }
}
class Os extends Ts {
  constructor() {
    super(32, As);
  }
}
const Xr = /* @__PURE__ */ Gi(
  () => new Os(),
  /* @__PURE__ */ Ss(1)
), Et = /* @__PURE__ */ Uint32Array.from([
  1732584193,
  4023233417,
  2562383102,
  271733878,
  3285377520
]), qe = /* @__PURE__ */ new Uint32Array(80);
class Cs extends Yi {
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
    for (let g = 0; g < 16; g++, n += 4)
      qe[g] = t.getUint32(n, !1);
    for (let g = 16; g < 80; g++)
      qe[g] = Rr(qe[g - 3] ^ qe[g - 8] ^ qe[g - 14] ^ qe[g - 16], 1);
    let { A: s, B: a, C: l, D: p, E: d } = this;
    for (let g = 0; g < 80; g++) {
      let w, v;
      g < 20 ? (w = zi(a, l, p), v = 1518500249) : g < 40 ? (w = a ^ l ^ p, v = 1859775393) : g < 60 ? (w = Vi(a, l, p), v = 2400959708) : (w = a ^ l ^ p, v = 3395469782);
      const O = Rr(s, 5) + w + d + v + qe[g] | 0;
      d = p, p = l, l = Rr(a, 30), a = s, s = O;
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
const Is = /* @__PURE__ */ Gi(() => new Cs());
class Dn {
  constructor(e, t) {
    oe(this, "oHash");
    oe(this, "iHash");
    oe(this, "blockLen");
    oe(this, "outputLen");
    oe(this, "canXOF", !1);
    oe(this, "finished", !1);
    oe(this, "destroyed", !1);
    if (_s(e), cr(t, void 0, "key"), this.iHash = e.create(), typeof this.iHash.update != "function")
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
    return tr(this), this.iHash.update(e), this;
  }
  digestInto(e) {
    tr(this), qi(e, this), this.finished = !0;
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
const xs = /* @__PURE__ */ (() => {
  const r = (e, t, n) => new Dn(e, t).update(n).digest();
  return r.create = (e, t) => new Dn(e, t), r;
})(), Ji = (r) => {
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
    Ji(e);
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
}, Wt = 2, jn = 2, rr = { NONE: 0, FIN: 1 }, xt = 9, Zr = 64 * 1024;
function Fs(r, e, t, n, s) {
  const a = new Uint8Array(xt + (s ? s.length : 0)), l = new DataView(a.buffer, a.byteOffset, a.byteLength);
  return l.setUint8(0, r), l.setUint8(1, e), l.setUint32(2, t, !1), l.setUint8(6, n >> 16 & 255), l.setUint8(7, n >> 8 & 255), l.setUint8(8, n & 255), s && a.set(s, xt), a;
}
function Ps(r) {
  if (r.length < xt) return null;
  const e = new DataView(r.buffer, r.byteOffset, r.byteLength), t = e.getUint8(0), n = e.getUint8(1), s = e.getUint32(2, !1), a = e.getUint8(6) << 16 | e.getUint8(7) << 8 | e.getUint8(8), l = r.subarray(xt);
  return { type: t, flags: n, channelId: s, seq: a, payload: l };
}
class G extends Error {
  constructor(e, t) {
    super(t || e), this.name = "PeerlinkError", this.code = e;
  }
}
class Bs extends It {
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
        }, l = () => {
          p(), s(new G("PEER_CLOSED", "Peer closed"));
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
const Ki = (r = 20, e = null) => {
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
}, Ls = (r) => {
  const e = r.reduce((s, a) => s + a.length, 0), t = new Uint8Array(e);
  let n = 0;
  for (const s of r)
    t.set(s, n), n += s.length;
  return t;
}, Xi = (r) => new TextEncoder().encode(JSON.stringify(r)), ks = (r) => JSON.parse(new TextDecoder().decode(r)), Qr = 64 * 1024, Ve = (r) => {
  const e = Xi(r);
  if (e.length > Qr)
    throw new G("TOO_LARGE", `Metadata too large: ${e.length} bytes (max ${Qr})`);
  return e;
}, Ye = (r) => {
  if (!r || r.length > Qr)
    throw new G("PROTOCOL", "Metadata payload missing or too large");
  return ks(r);
}, Zi = 1024, Qi = /* @__PURE__ */ new Set(["ABORTED", "PROTOCOL", "TOO_LARGE", "HASH_MISMATCH"]), Ae = (r, e) => {
  const t = { reason: String(r ?? "").slice(0, Zi) };
  return e && Qi.has(e) && (t.code = e), Ve(t);
}, lr = (r, e) => {
  let t = null;
  try {
    t = Ye(r);
  } catch {
  }
  const n = t && t.reason;
  return {
    reason: typeof n == "string" && n ? n.slice(0, Zi) : e,
    code: t && Qi.has(t.code) ? t.code : "ABORTED"
  };
}, Ms = (r, e) => lr(r, e).reason, Ot = (r) => (r && typeof r.unref == "function" && r.unref(), r), Je = () => globalThis.performance && typeof performance.now == "function" ? performance.now() : Date.now(), Ns = (r, e) => {
  if (typeof r != "string" || typeof e != "string" || r.length !== e.length) return !1;
  let t = 0;
  for (let n = 0; n < r.length; n++) t |= r.charCodeAt(n) ^ e.charCodeAt(n);
  return t === 0;
}, eo = (r) => Number.isSafeInteger(r) && r >= 0, Ds = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i, Un = 255, js = (r) => {
  let e = String(r ?? "").replace(/^.*[\\/]/, "");
  if (e = e.replace(/[\x00-\x1f\x7f<>:"|?*]/g, "_"), e = e.replace(/^[.\s]+|[.\s]+$/g, ""), Ds.test(e) && (e = "_" + e), e.length > Un) {
    const t = (e.match(/\.[^.]{1,16}$/) || [""])[0];
    e = e.slice(0, Un - t.length) + t;
  }
  return e || "file";
}, Ut = (r) => (r.catch(() => {
}), r);
class Us {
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
    if (this.peer.closed) throw new G("PEER_CLOSED", "Peer is closed");
    const a = this.peer.nextChannelId();
    let l = null;
    s.awaitReply && (l = {}, l.promise = new Promise((g, w) => {
      l.resolve = g, l.reject = w;
    }), l.promise.catch(() => {
    }), this.inFlight.set(a, l));
    const p = { abortReason: null, abortCode: null, to: null };
    p.promise = new Promise((g, w) => {
      p.resolve = g, p.reject = w;
    }), p.promise.catch(() => {
    }), this.outgoing.set(a, p);
    try {
      await this._sendChunks(e, a, t, n, p);
    } catch (g) {
      throw this._settleDelivery(a, g), l && this._clearWaiter(a), g;
    }
    const d = this.peer.core.opts.messageTimeout || 3e4;
    return l ? (p.promise.catch((g) => {
      const w = this._clearWaiter(a);
      w && w.reject(g);
    }), this.inFlight.has(a) && (l.to = setTimeout(() => {
      this.inFlight.delete(a), this._settleDelivery(a, null, !0), l.reject(new G("TIMEOUT", "Message timed out waiting for reply"));
    }, d)), l.promise) : (this.outgoing.has(a) && (p.to = setTimeout(() => {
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
      reply: (s, a = {}) => Ut(this._send(V.MSG_REPLY, s, e, a))
    };
  }
  async _sendChunks(e, t, n, s, a) {
    let l, p;
    typeof n == "string" ? (l = new TextEncoder().encode(n), p = 0) : n instanceof Uint8Array ? (l = n, p = 2) : (l = Xi(n), p = 1);
    const d = this.peer.core.opts.maxMessageSize;
    if (l.length > d)
      throw new G("TOO_LARGE", `Message too large: ${l.length} bytes (maxMessageSize ${d}). Use sendFile or createStream.`);
    const g = this.peer.core.opts.chunkSize;
    this.peer.flow.open(t);
    try {
      await this._sendFrames(e, t, l, p, s, g);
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
    const { reason: n, code: s } = lr(e.payload, "Message aborted by remote peer");
    t.abortReason = n, t.abortCode = s, this.peer.flow.release(e.channelId), this._settleDelivery(e.channelId, new G(s, n));
  }
  async _sendFrames(e, t, n, s, a, l) {
    let p = 0, d = 0;
    for (; p < n.length || d === 0; ) {
      if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed during transmission");
      const g = d === 0, w = g && a !== null;
      let v = Math.min(n.length - p, l - (g ? 1 : 0) - (w ? 4 : 0));
      v < 0 && (v = 0);
      const O = p + v >= n.length;
      let U = new Uint8Array(v + (g ? 1 : 0) + (w ? 4 : 0)), x = 0;
      w && (new DataView(U.buffer, U.byteOffset).setUint32(x, a, !1), x += 4), g && (U[x++] = s), U.set(n.subarray(p, p + v), x), await this.peer.flow.acquire(t, U.length), this.peer.sendRaw(e, O ? rr.FIN : 0, t, d++, U), p += v;
    }
  }
  handleMsg(e, t) {
    const n = e.channelId, s = (e.flags & rr.FIN) !== 0;
    if (this.discarded.has(n)) {
      s && this.discarded.delete(n);
      return;
    }
    let a = this.recvBuffers.get(n);
    a || (a = { chunks: [], bytes: 0 }, this.recvBuffers.set(n, a)), a.chunks.push(e.payload), a.bytes += e.payload.length;
    const l = this.peer.core.opts.maxMessageSize + 5;
    if (a.bytes > l) {
      this.recvBuffers.delete(n), s || this.discarded.add(n), this.peer.sendRaw(V.ABORT, 0, n, 0, Ae("Message exceeds maxMessageSize", "TOO_LARGE")), this.peer.core.emit("error", new G("TOO_LARGE", `Incoming message exceeds maxMessageSize (${l - 5} bytes)`));
      return;
    }
    if (this.peer.flow.sendCredits(n, e.payload.length), s) {
      this.recvBuffers.delete(n);
      const p = Ls(a.chunks);
      let d = 0, g = null;
      const w = (y) => {
        this.peer.sendRaw(V.ABORT, 0, n, 0, Ae(y, "PROTOCOL")), this.peer.core.emit("error", new G("PROTOCOL", y));
      };
      if (p.length < (t ? 5 : 1)) return w("Truncated message");
      t && (g = new DataView(p.buffer, p.byteOffset).getUint32(d, !1), d += 4);
      const v = p[d++], O = p.subarray(d);
      let U = O;
      if (v === 0) U = new TextDecoder().decode(O);
      else if (v === 1)
        try {
          U = JSON.parse(new TextDecoder().decode(O));
        } catch {
          return w("Invalid JSON payload");
        }
      else if (v !== 2)
        return w(`Unknown message subtype ${v}`);
      this.peer.sendRaw(V.ACK, 0, n, 0);
      const x = this._makeMsg(n, U, g);
      this.lastReceivedId = n;
      const D = g !== null && this.peer._isLocalChannel(g), N = D ? this._clearWaiter(g) : null;
      D && this._settleDelivery(g, null), N ? N.resolve([this.peer, U, x]) : this.peer.core.emit("msg", this.peer, x);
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
function to(r, e, { onCancel: t, onOverflow: n } = {}) {
  const s = [];
  let a = 0, l = null, p = null, d = !1, g = !1;
  const w = () => {
    if (!p) return;
    const x = p;
    p = null, x();
  }, v = () => {
    const x = s.shift();
    a -= x.length, l.enqueue(x), r.flow.sendCredits(e, x.length);
  }, O = (x) => {
    if (!g) {
      g = !0, s.length = 0, a = 0;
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
        if (s.length > 0) return v();
        if (d) {
          g = !0, l.close();
          return;
        }
        return new Promise((x) => {
          p = x;
        });
      },
      cancel(x) {
        g || (g = !0, s.length = 0, a = 0, w(), t && t(x));
      }
    }, { highWaterMark: 0 }),
    push(x) {
      if (!(g || d)) {
        if (s.push(x), a += x.length, a > r.flow.initialWindow) {
          const D = new G("PROTOCOL", `Flow control violation on channel ${e}`);
          O(D), n && n(D);
          return;
        }
        p && (v(), w());
      }
    },
    // Fim dos dados: fecha o stream depois que a fila for consumida.
    end() {
      g || d || (d = !0, p && s.length === 0 && (g = !0, l.close(), w()));
    },
    error: O,
    get queuedBytes() {
      return a;
    }
  };
}
const ro = /^[0-9a-f]{64}$/i, $n = (r, e) => {
  if (typeof r != "string" || !ro.test(r))
    throw new TypeError(`${e} must be a SHA-256 hex string (64 characters)`);
  return r.toLowerCase();
}, qt = (r) => typeof r == "string" ? "path" : !r || typeof r != "object" && typeof r != "function" ? null : typeof r.getWriter == "function" ? "web" : typeof r.createWritable == "function" ? "handle" : typeof r.write == "function" && typeof r.on == "function" ? "node" : null, $s = (r) => {
  if (!r || typeof r != "object" || qt(r)) return !1;
  const e = Object.getPrototypeOf(r);
  return e === Object.prototype || e === null;
};
function Hs(r) {
  let e;
  try {
    e = Ye(r);
  } catch {
    return null;
  }
  return !e || typeof e != "object" || Array.isArray(e) || e.size !== null && !eo(e.size) || e.name != null && typeof e.name != "string" || e.mime != null && (typeof e.mime != "string" || e.mime.length > 255) || e.sha256 != null && (typeof e.sha256 != "string" || !ro.test(e.sha256)) ? null : {
    name: e.name || "file",
    size: e.size,
    mime: e.mime || "application/octet-stream",
    hash: e.hash === !0 || e.sha256 != null,
    sha256: e.sha256 != null ? e.sha256.toLowerCase() : null
  };
}
class Ws {
  constructor(e) {
    this.peer = e, this.transfers = /* @__PURE__ */ new Map();
  }
  sendFile(e, t = {}) {
    if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
    if (t.size != null && !eo(t.size))
      throw new RangeError("opts.size must be a non-negative integer");
    let n = t.name || "file", s = t.size ?? null, a = null;
    if (typeof Blob < "u" && e instanceof Blob)
      s = s ?? e.size, n = t.name || e.name || "file", a = () => e.stream();
    else if (typeof e == "string") {
      const S = this.peer.core.opts.fsAdapter;
      if (!S) throw new Error("fsAdapter not available for string path");
      s = s ?? S.statSync(e).size;
      const $ = e.replace(/\\/g, "/").split("/").pop() || "file";
      n = t.name || $, a = () => S.createReadStream(e);
    } else if (e && typeof e == "object" && typeof e.pipe == "function") {
      const S = this.peer.core.opts.fsAdapter;
      if (S && S.fromNodeReadable)
        a = () => S.fromNodeReadable(e);
      else
        throw new Error("Node stream source requires fromNodeReadable in fsAdapter");
    } else if (e && typeof e.getReader == "function")
      a = () => e;
    else if (e instanceof Uint8Array) {
      const S = new Uint8Array(e.buffer, e.byteOffset, e.byteLength);
      s = s ?? S.length, a = () => new ReadableStream({
        start($) {
          $.enqueue(S), $.close();
        }
      });
    } else
      throw new Error("Unsupported file source");
    const l = t.sha256 != null ? $n(t.sha256, "opts.sha256") : null, p = l !== null || (t.hash ?? this.peer.core.opts.fileOptions.verifyHash), d = {
      name: String(n),
      size: s,
      mime: String(t.mime || "application/octet-stream"),
      hash: !!p
    };
    l !== null && (d.sha256 = l);
    const g = Ve(d), w = this.peer.nextChannelId(), v = new It();
    v.onListenerError = this.peer.core.onListenerError, v.id = w;
    let O = !1, U = null, x = !1, D = !1, N = !1, y = null, E = null, R = null;
    const I = (S) => {
      if (!(D || O)) {
        if (O = !0, U = S, E)
          try {
            E.cancel(S.message);
          } catch {
          }
        x && !N ? this.peer.flow.release(w) : R(S);
      }
    };
    return v.cancel = (S = "canceled") => {
      D || O || (this.peer.sendRaw(V.ABORT, 0, w, 0, Ae(S)), I(new G("ABORTED", String(S))));
    }, v.promise = new Promise((S, $) => {
      R = (F) => {
        D || (D = !0, clearTimeout(y), this.transfers.delete(w), F ? ($(F), v.emit("error", F)) : (S(), v.emit("done")));
      }, this.transfers.set(w, {
        accept: async () => {
          if (D || O || x) return;
          x = !0, v.emit("accepted");
          const F = p ? this.peer.core.opts.cryptoAdapter.createHash("sha256") : null;
          this.peer.flow.open(w);
          try {
            const W = a().getReader();
            E = W;
            let J = 0, X = 0;
            const A = this.peer.core.opts.chunkSize, ne = Date.now();
            for (; ; ) {
              if (O) throw U;
              if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
              const { done: ce, value: fe } = await W.read();
              if (O) throw U;
              if (ce) break;
              let pe = 0;
              for (; pe < fe.length; ) {
                if (O) throw U;
                if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
                const ue = fe.subarray(pe, pe + A);
                if (s !== null && X + ue.length > s)
                  throw new G("PROTOCOL", `Source is larger than the declared size (${s} bytes)`);
                await this.peer.flow.acquire(w, ue.length), this.peer.sendRaw(V.FILE_DATA, 0, w, J++, ue), pe += ue.length, X += ue.length;
                const he = (Date.now() - ne) / 1e3, be = he > 0 ? Math.round(X / he) : 0;
                v.emit("progress", { sent: X, total: s, speed: be });
              }
              F && F.update(fe);
            }
            if (s !== null && X !== s)
              throw new G("PROTOCOL", `Source ended at ${X} bytes, declared size was ${s}`);
            const ie = F ? F.digest("hex") : null;
            if (l !== null && ie !== l)
              throw new G("HASH_MISMATCH", `Source hash ${ie} does not match opts.sha256 ${l}`);
            if (O) throw U;
            this.peer.sendRaw(V.FILE_END, rr.FIN, w, J, Ve({ sha256: ie })), N = !0, y = setTimeout(() => {
              R(new G("TIMEOUT", "File delivery not acknowledged"));
            }, this.peer.core.opts.messageTimeout || 3e4);
          } catch (k) {
            O ? R(U) : (this.peer.sendRaw(V.ABORT, 0, w, 0, Ae(k.message, k.code)), R(k));
          } finally {
            this.peer.flow.release(w);
          }
        },
        reject: (F) => {
          D || x || (D = !0, this.transfers.delete(w), $(new G("REJECTED", F || "Transfer rejected by remote peer")), v.emit("rejected"));
        },
        ack: () => {
          N && R(null);
        },
        abort: (F, k = "ABORTED") => {
          I(new G(k, F || "Transfer aborted"));
        }
      }), this.peer.sendRaw(V.FILE_OFFER, 0, w, 0, g);
    }), v.promise.catch(() => {
    }), t.signal && (t.signal.aborted ? v.cancel("AbortSignal triggered") : t.signal.addEventListener("abort", () => v.cancel("AbortSignal triggered"), { once: !0 })), v;
  }
  handleOffer(e) {
    const t = e.channelId, n = this.peer.core.opts.fileOptions, s = Hs(e.payload);
    if (!s) {
      this.peer.core.emit("error", new G("PROTOCOL", "Invalid file offer")), this.peer.sendRaw(V.FILE_REJECT, 0, t, 0, Ae("Invalid offer"));
      return;
    }
    if (s.size !== null && s.size > n.maxFileSize) {
      this.peer.sendRaw(V.FILE_REJECT, 0, t, 0, Ae("File too large"));
      return;
    }
    const a = s.size ?? n.maxFileSize, l = new It();
    l.onListenerError = this.peer.core.onListenerError;
    const p = this.peer.core.opts.env;
    let d = 0, g = null, w = !1;
    const v = (y, E) => {
      this.peer.sendRaw(V.ABORT, 0, t, 0, Ae(y || "canceled", E));
    }, O = (y, { notifySender: E = !0 } = {}) => {
      w || (w = !0, this.transfers.delete(t), E && v(y.message, y.code), U.error(y), l.emit("error", y));
    }, U = to(this.peer, t, {
      onCancel: (y) => {
        w = !0, this.transfers.delete(t), v(y);
      },
      onOverflow: (y) => {
        this.peer.core.emit("error", y), O(y);
      }
    }), x = {
      stream: U.readable,
      // SHA-256 calculado na recepção (hex). Preenchido no fim, antes de 'done';
      // null se nada foi calculado (sem expectedHash e sem verificação de hash).
      hash: null,
      blob: async () => {
        const y = [], E = x.stream.getReader();
        for (; ; ) {
          const { done: R, value: I } = await E.read();
          if (R) break;
          y.push(I);
        }
        return new Blob(y, { type: s.mime });
      },
      // Grava em partes, com backpressure (pipeTo só lê quando o destino aceita
      // mais dados; o remetente só envia o que foi lido). O destino só é
      // fechado (close: commit, no caso do FileSystemWritableFileStream) depois
      // de tamanho e hash conferidos; em qualquer falha recebe abort().
      saveTo: async (y) => {
        const E = this.peer.core.opts.fsAdapter, R = qt(y);
        if (!R)
          throw new TypeError("saveTo destination must be a path (Node), a WritableStream, a FileSystemFileHandle or a Node Writable");
        if (R === "path" && !(E && E.createWriteStream))
          throw new G("UNSUPPORTED", "saveTo(path) is only supported in Node");
        if (R === "node" && !(E && E.fromNodeWritable))
          throw new G("UNSUPPORTED", "Node Writable destinations require the Node entry");
        if (x.stream.locked) throw new TypeError("incoming.stream is already being read");
        let I;
        try {
          R === "path" ? I = E.createWriteStream(y) : R === "node" ? I = E.fromNodeWritable(y) : R === "handle" ? I = await y.createWritable() : I = y;
        } catch (S) {
          throw x.cancel("Could not open the destination"), S;
        }
        await x.stream.pipeTo(I);
      },
      cancel: (y = "canceled") => {
        O(new G("ABORTED", String(y)));
      },
      on: l.on.bind(l)
    };
    let D = !1;
    const N = {
      id: t,
      name: js(s.name),
      size: s.size,
      mime: s.mime,
      hash: s.hash,
      sha256: s.sha256,
      // accept(), accept(opções), accept(destino) ou accept(destino, opções).
      accept: async (y, E) => {
        var F;
        if (D) throw new Error("Offer already answered");
        let R = y, I = E || {};
        $s(y) && (R = void 0, I = y);
        const S = I.expectedHash != null ? $n(I.expectedHash, "expectedHash") : null;
        if (qt(R) === "node" && !((F = this.peer.core.opts.fsAdapter) != null && F.fromNodeWritable))
          throw new G("UNSUPPORTED", "Node Writable destinations require the Node entry");
        if (D = !0, S !== null && s.sha256 !== null && s.sha256 !== S)
          throw this.peer.sendRaw(V.FILE_REJECT, 0, t, 0, Ae("Hash mismatch")), new G("HASH_MISMATCH", `Offered hash ${s.sha256} does not match expected ${S}`);
        (S !== null || s.hash && n.verifyHash) && (g = this.peer.core.opts.cryptoAdapter.createHash("sha256")), this.transfers.set(t, {
          data: (k) => {
            if (d + k.length > a) {
              const W = s.size !== null ? new G("PROTOCOL", `Received more data than the declared size (${s.size} bytes)`) : new G("TOO_LARGE", `File exceeds maxFileSize (${n.maxFileSize} bytes)`);
              O(W);
              return;
            }
            U.push(k), d += k.length, l.emit("progress", { received: d, total: s.size }), g && g.update(k);
          },
          end: (k) => {
            if (s.size !== null && d !== s.size) {
              O(new G("PROTOCOL", `File ended at ${d} bytes, declared size was ${s.size}`));
              return;
            }
            if (g) {
              let W = S ?? s.sha256;
              if (W === null) {
                try {
                  W = Ye(k).sha256;
                } catch {
                }
                if (typeof W != "string") {
                  O(new G("HASH_MISMATCH", "Sender announced a hash but did not send it"));
                  return;
                }
              }
              const J = g.digest("hex");
              if (J !== W) {
                O(new G("HASH_MISMATCH", `Hash mismatch: expected ${W}, got ${J}`));
                return;
              }
              x.hash = J;
            }
            w = !0, this.transfers.delete(t), this.peer.sendRaw(V.ACK, 0, t, 0), U.end(), l.emit("done");
          },
          abort: (k, W = "ABORTED") => {
            O(new G(W, k || "Transfer aborted"), { notifySender: !1 });
          }
        }), this.peer.sendRaw(V.FILE_ACCEPT, 0, t, 0);
        const $ = qt(R);
        return ($ === "path" && p === "node" || $ && $ !== "path") && await x.saveTo(R), x;
      },
      reject: (y = "REJECTED") => {
        D || (D = !0, this.peer.sendRaw(V.FILE_REJECT, 0, t, 0, Ae(y)));
      }
    };
    this.peer.core.listenerCount("file") > 0 ? this.peer.core.emit("file", this.peer, N) : N.reject("No handler registered for file offers");
  }
  handleControl(e, t) {
    const n = this.transfers.get(t.channelId);
    if (n) {
      if (e === V.FILE_ACCEPT && n.accept) n.accept();
      else if (e === V.FILE_REJECT && n.reject) n.reject(Ms(t.payload, "REJECTED"));
      else if (e === V.FILE_DATA && n.data) n.data(t.payload);
      else if (e === V.FILE_END && n.end) n.end(t.payload);
      else if (e === V.ACK && n.ack) n.ack();
      else if (e === V.ABORT && n.abort) {
        const { reason: s, code: a } = lr(t.payload, "ABORTED");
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
class qs {
  constructor(e) {
    this.peer = e, this.streams = /* @__PURE__ */ new Map(), this.writers = /* @__PURE__ */ new Map(), this.closing = /* @__PURE__ */ new Map();
  }
  async createStream(e = {}) {
    if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
    const t = Ve(e), n = this.peer.nextChannelId();
    let s = 0;
    this.peer.flow.open(n), this.peer.sendRaw(V.STREAM_OPEN, 0, n, 0, t);
    const a = new WritableStream({
      write: async (l) => {
        if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
        let p = l instanceof Uint8Array ? l : new Uint8Array(l), d = 0;
        const g = this.peer.core.opts.chunkSize;
        for (; d < p.length; ) {
          if (this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
          const w = p.subarray(d, d + g);
          await this.peer.flow.acquire(n, w.length), this.peer.sendRaw(V.STREAM_DATA, 0, n, s++, w), d += w.length;
        }
      },
      // close() resolve quando o receptor confirmar o END (ACK).
      close: () => {
        if (this.writers.delete(n), this.peer.flow.release(n), this.peer.closed) throw new G("PEER_CLOSED", "Peer closed");
        return new Promise((l, p) => {
          const d = setTimeout(() => {
            this.closing.delete(n), p(new G("TIMEOUT", "Stream end not acknowledged"));
          }, this.peer.core.opts.messageTimeout || 3e4);
          this.closing.set(n, { resolve: l, reject: p, to: d }), this.peer.sendRaw(V.STREAM_END, rr.FIN, n, s);
        });
      },
      abort: (l) => {
        this.writers.delete(n), this.peer.flow.release(n), this.peer.sendRaw(V.ABORT, 0, n, 0, Ae(l || "ABORTED"));
      }
    });
    return this.writers.set(n, a), a;
  }
  handleOpen(e) {
    const t = e.channelId, n = (l) => {
      this.peer.sendRaw(V.ABORT, 0, t, 0, Ae(l || "ABORTED"));
    };
    let s;
    try {
      s = Ye(e.payload);
    } catch {
      this.peer.core.emit("error", new G("PROTOCOL", "Invalid stream metadata")), n("Invalid stream metadata");
      return;
    }
    if (this.peer.core.listenerCount("stream") === 0) {
      n("No handler registered for streams");
      return;
    }
    const a = to(this.peer, t, {
      onCancel: (l) => {
        this.streams.delete(t), n(l);
      },
      onOverflow: (l) => {
        this.streams.delete(t), this.peer.sendRaw(V.ABORT, 0, t, 0, Ae(l.message, l.code)), this.peer.core.emit("error", l);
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
    const t = e.channelId, { reason: n, code: s } = lr(e.payload, "Stream aborted by remote peer"), a = this.streams.get(t);
    a && (a.error(new G(s, n)), this.streams.delete(t)), this.writers.delete(t) && this.peer.flow.release(t);
    const l = this.closing.get(t);
    l && (clearTimeout(l.to), this.closing.delete(t), l.reject(new G(s, n)));
  }
  destroy() {
    for (const e of this.streams.values())
      e.error(new G("PEER_CLOSED", "Peer closed"));
    for (const e of this.closing.values())
      clearTimeout(e.to), e.reject(new G("PEER_CLOSED", "Peer closed"));
    this.streams.clear(), this.writers.clear(), this.closing.clear();
  }
}
const Gs = 32, zs = 2500;
class Vs {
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
      this.peer.core.emit("error", new G("PROTOCOL", "Invalid MEDIA_INFO payload"));
      return;
    }
    if (this.waitingStreams.get(t.id)) {
      this._emit(t.id, t.meta);
      return;
    }
    this.pendingMeta.size >= Gs && this.pendingMeta.delete(this.pendingMeta.keys().next().value), this.pendingMeta.set(t.id, t.meta);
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
    const t = setTimeout(() => this._emit(e.id, { type: "unknown" }), zs);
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
const Ys = () => {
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
}, Hn = (r) => new RegExp("^" + r.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$"), Js = (r, e) => {
  let t = !1;
  for (const n of String(r).split(/[\s,]+/).filter(Boolean))
    if (n.startsWith("-")) {
      if (Hn(n.slice(1)).test(e)) return !1;
    } else Hn(n).test(e) && (t = !0);
  return t;
};
let Gt = null;
const Ks = () => {
  Gt = Ys();
}, _n = (r) => {
  const e = "peerlink:" + r;
  return (...t) => {
    if (Gt === null && Ks(), !Gt || !Js(Gt, e)) return;
    const [n, ...s] = t;
    try {
      typeof n == "string" ? console.debug(`[${e}] ${n}`, ...s) : console.debug(`[${e}]`, ...t);
    } catch {
    }
  };
}, lt = (r) => typeof r == "string" ? r.slice(0, 8) : String(r), vt = _n("peer"), $t = 8, Wn = 15e3, Xs = 64, Zs = /^[0-9a-f]{32}$/, Qs = /^[0-9a-f]{64}$/, ea = /^a=fingerprint:[ \t]*(\S+)[ \t]+(\S+)/im, qn = (r) => {
  const e = r && typeof r.sdp == "string" ? r.sdp.match(ea) : null;
  return e ? (e[1] + " " + e[2]).toLowerCase() : "";
}, Gn = (r, e) => [
  "peerlink-auth-v" + Wt,
  r.id,
  e.id,
  r.nonce,
  e.nonce,
  r.fingerprint,
  e.fingerprint
].join("|"), Me = "remote", At = "local", ta = {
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
}, ra = 4294967295;
class na extends It {
  constructor(e, t) {
    super(), this.core = e, this.peer = t, this.onListenerError = e.onListenerError, this.channel = t._channel || null, this.closed = !1, this.id = t.id || null, this.latency = 0, this.lastSeen = Je(), this._heartbeatTimer = null, this.ready = !1, this._helloReceived = !1, this.isArbiter = !1, this._channelParity = null, this._channelCounter = 0, this.protocolVersion = null, this.authenticated = !1, this._nonce = Ki(16, e.opts.cryptoAdapter && e.opts.cryptoAdapter.randomBytes), this._remoteNonce = null, this._heldFrames = null, this._handshakeTimer = Ot(setTimeout(() => {
      this.ready || this.closed || (vt("handshake não concluído em %d ms, fechando", Wn), this.close());
    }, Wn)), this.flow = new Bs(this), this.msg = new Us(this), this.files = new Ws(this), this.streams = new qs(this), this.media = new Vs(this), this.peer.on("data", (n) => this._onData(n)), this.peer.on("close", () => this.close()), this.peer.on("error", (n) => {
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
      throw new G("PROTOCOL", "Peer handshake not complete");
    const e = this._channelCounter;
    return this._channelCounter += 2, this._channelCounter > ra && (this._channelCounter = this._firstChannelId()), e;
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
        this.peer.send(Fs(e, t, n, s, a));
      } catch {
        this.close();
      }
  }
  _onData(e) {
    if (this.closed) return;
    this.lastSeen = Je();
    const t = e instanceof Uint8Array ? e : new Uint8Array(e);
    if (t.length > xt + Zr) {
      this.core.emit("error", new G("PROTOCOL", `Frame too large: ${t.length} bytes`));
      return;
    }
    const n = Ps(t);
    if (!n) {
      this.core.emit("error", new G("PROTOCOL", "Malformed binary frame received"));
      return;
    }
    if (this._heldFrames) {
      if (this._heldFrames.length >= Xs) {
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
    const t = ta[e.type];
    if (t) {
      const n = e.channelId !== 0 && this._isLocalChannel(e.channelId), s = e.channelId !== 0 && !n;
      if (t === At && !n || t === Me && !s) {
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
      if (t = Ye(e.payload), !t || typeof t != "object") throw new Error("not an object");
    } catch {
      this.core.emit("error", new G("PROTOCOL", "Invalid HELLO payload")), this.close();
      return;
    }
    const n = t.v === void 0 ? 1 : t.v;
    if (!Number.isSafeInteger(n) || n < jn) {
      this.core.emit("error", new G(
        "PROTOCOL",
        `Incompatible peer protocol version ${n} (this peer speaks ${jn}..${Wt})`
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
      if (typeof t.nonce != "string" || !Zs.test(t.nonce)) {
        this.core.emit("error", new G("PROTOCOL", "Invalid HELLO nonce")), this.close();
        return;
      }
    } else if (a) {
      this.core.emit("error", new G("AUTH_FAILED", "Peer did not authenticate with the secret")), this.close();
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
      return { local: qn(e && e.localDescription), remote: qn(e && e.remoteDescription) };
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
    const { local: e, remote: t } = this._authParties(), n = await this.core.opts.cryptoAdapter.hmacSha256(this.core.opts.secret, Gn(e, t));
    this.sendRaw(V.AUTH, 0, 0, 0, Ve({ proof: n }));
  }
  _onAuth(e) {
    if (!this.core.opts.secret || !this._helloReceived || this.authenticated) {
      this.core.emit("error", new G("PROTOCOL", "Unexpected AUTH")), this.close();
      return;
    }
    let t;
    try {
      t = Ye(e.payload).proof;
    } catch {
    }
    if (typeof t != "string" || !Qs.test(t)) {
      this.core.emit("error", new G("PROTOCOL", "Invalid AUTH payload")), this.close();
      return;
    }
    this._holdFrames(this._verifyAuth(t));
  }
  async _verifyAuth(e) {
    const { local: t, remote: n } = this._authParties(), s = await this.core.opts.cryptoAdapter.hmacSha256(this.core.opts.secret, Gn(n, t));
    if (!this.closed) {
      if (!Ns(e, s)) {
        vt("peer %s falhou na autenticação", lt(this.id));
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
    this.id && this.core.peers.get(this.id) === this && (this.core.peers.delete(this.id), e = !0), this.ready && vt("peer %s fechado", lt(this.id)), this.flow.destroy(), this.msg.destroy(), this.files.destroy(), this.streams.destroy(), this.media.destroy();
    try {
      this.peer.destroy();
    } catch {
    }
    this.emit("close"), this.ready && this.core.emit("peerclose", this), e && typeof this.core._onPeerRemoved == "function" && this.core._onPeerRemoved();
  }
}
var Oe = typeof globalThis < "u" ? globalThis : typeof window < "u" ? window : typeof global < "u" ? global : typeof self < "u" ? self : {};
function no(r) {
  return r && r.__esModule && Object.prototype.hasOwnProperty.call(r, "default") ? r.default : r;
}
function ia(r) {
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
var fr = { exports: {} };
function oa(r) {
  return r && r.__esModule && Object.prototype.hasOwnProperty.call(r, "default") ? r.default : r;
}
var io = { exports: {} }, me = io.exports = {}, Pe, Be;
function en() {
  throw new Error("setTimeout has not been defined");
}
function tn() {
  throw new Error("clearTimeout has not been defined");
}
(function() {
  try {
    typeof setTimeout == "function" ? Pe = setTimeout : Pe = en;
  } catch {
    Pe = en;
  }
  try {
    typeof clearTimeout == "function" ? Be = clearTimeout : Be = tn;
  } catch {
    Be = tn;
  }
})();
function oo(r) {
  if (Pe === setTimeout)
    return setTimeout(r, 0);
  if ((Pe === en || !Pe) && setTimeout)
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
function sa(r) {
  if (Be === clearTimeout)
    return clearTimeout(r);
  if ((Be === tn || !Be) && clearTimeout)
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
var De = [], ut = !1, Ke, zt = -1;
function aa() {
  !ut || !Ke || (ut = !1, Ke.length ? De = Ke.concat(De) : zt = -1, De.length && so());
}
function so() {
  if (!ut) {
    var r = oo(aa);
    ut = !0;
    for (var e = De.length; e; ) {
      for (Ke = De, De = []; ++zt < e; )
        Ke && Ke[zt].run();
      zt = -1, e = De.length;
    }
    Ke = null, ut = !1, sa(r);
  }
}
me.nextTick = function(r) {
  var e = new Array(arguments.length - 1);
  if (arguments.length > 1)
    for (var t = 1; t < arguments.length; t++)
      e[t - 1] = arguments[t];
  De.push(new ao(r, e)), De.length === 1 && !ut && oo(so);
};
function ao(r, e) {
  this.fun = r, this.array = e;
}
ao.prototype.run = function() {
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
var ca = io.exports;
const Q = /* @__PURE__ */ oa(ca);
var Ze = {};
(function(r) {
  Object.defineProperties(r, { __esModule: { value: !0 }, [Symbol.toStringTag]: { value: "Module" } });
  var e = {}, t = {};
  t.byteLength = w, t.toByteArray = O, t.fromByteArray = D;
  for (var n = [], s = [], a = typeof Uint8Array < "u" ? Uint8Array : Array, l = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", p = 0, d = l.length; p < d; ++p)
    n[p] = l[p], s[l.charCodeAt(p)] = p;
  s[45] = 62, s[95] = 63;
  function g(E) {
    var R = E.length;
    if (R % 4 > 0)
      throw new Error("Invalid string. Length must be a multiple of 4");
    var I = E.indexOf("=");
    I === -1 && (I = R);
    var S = I === R ? 0 : 4 - I % 4;
    return [I, S];
  }
  function w(E) {
    var R = g(E), I = R[0], S = R[1];
    return (I + S) * 3 / 4 - S;
  }
  function v(E, R, I) {
    return (R + I) * 3 / 4 - I;
  }
  function O(E) {
    var R, I = g(E), S = I[0], $ = I[1], F = new a(v(E, S, $)), k = 0, W = $ > 0 ? S - 4 : S, J;
    for (J = 0; J < W; J += 4)
      R = s[E.charCodeAt(J)] << 18 | s[E.charCodeAt(J + 1)] << 12 | s[E.charCodeAt(J + 2)] << 6 | s[E.charCodeAt(J + 3)], F[k++] = R >> 16 & 255, F[k++] = R >> 8 & 255, F[k++] = R & 255;
    return $ === 2 && (R = s[E.charCodeAt(J)] << 2 | s[E.charCodeAt(J + 1)] >> 4, F[k++] = R & 255), $ === 1 && (R = s[E.charCodeAt(J)] << 10 | s[E.charCodeAt(J + 1)] << 4 | s[E.charCodeAt(J + 2)] >> 2, F[k++] = R >> 8 & 255, F[k++] = R & 255), F;
  }
  function U(E) {
    return n[E >> 18 & 63] + n[E >> 12 & 63] + n[E >> 6 & 63] + n[E & 63];
  }
  function x(E, R, I) {
    for (var S, $ = [], F = R; F < I; F += 3)
      S = (E[F] << 16 & 16711680) + (E[F + 1] << 8 & 65280) + (E[F + 2] & 255), $.push(U(S));
    return $.join("");
  }
  function D(E) {
    for (var R, I = E.length, S = I % 3, $ = [], F = 16383, k = 0, W = I - S; k < W; k += F)
      $.push(x(E, k, k + F > W ? W : k + F));
    return S === 1 ? (R = E[I - 1], $.push(
      n[R >> 2] + n[R << 4 & 63] + "=="
    )) : S === 2 && (R = (E[I - 2] << 8) + E[I - 1], $.push(
      n[R >> 10] + n[R >> 4 & 63] + n[R << 2 & 63] + "="
    )), $.join("");
  }
  var N = {};
  /*! ieee754. BSD-3-Clause License. Feross Aboukhadijeh <https://feross.org/opensource> */
  N.read = function(E, R, I, S, $) {
    var F, k, W = $ * 8 - S - 1, J = (1 << W) - 1, X = J >> 1, A = -7, ne = I ? $ - 1 : 0, ie = I ? -1 : 1, ce = E[R + ne];
    for (ne += ie, F = ce & (1 << -A) - 1, ce >>= -A, A += W; A > 0; F = F * 256 + E[R + ne], ne += ie, A -= 8)
      ;
    for (k = F & (1 << -A) - 1, F >>= -A, A += S; A > 0; k = k * 256 + E[R + ne], ne += ie, A -= 8)
      ;
    if (F === 0)
      F = 1 - X;
    else {
      if (F === J)
        return k ? NaN : (ce ? -1 : 1) * (1 / 0);
      k = k + Math.pow(2, S), F = F - X;
    }
    return (ce ? -1 : 1) * k * Math.pow(2, F - S);
  }, N.write = function(E, R, I, S, $, F) {
    var k, W, J, X = F * 8 - $ - 1, A = (1 << X) - 1, ne = A >> 1, ie = $ === 23 ? Math.pow(2, -24) - Math.pow(2, -77) : 0, ce = S ? 0 : F - 1, fe = S ? 1 : -1, pe = R < 0 || R === 0 && 1 / R < 0 ? 1 : 0;
    for (R = Math.abs(R), isNaN(R) || R === 1 / 0 ? (W = isNaN(R) ? 1 : 0, k = A) : (k = Math.floor(Math.log(R) / Math.LN2), R * (J = Math.pow(2, -k)) < 1 && (k--, J *= 2), k + ne >= 1 ? R += ie / J : R += ie * Math.pow(2, 1 - ne), R * J >= 2 && (k++, J /= 2), k + ne >= A ? (W = 0, k = A) : k + ne >= 1 ? (W = (R * J - 1) * Math.pow(2, $), k = k + ne) : (W = R * Math.pow(2, ne - 1) * Math.pow(2, $), k = 0)); $ >= 8; E[I + ce] = W & 255, ce += fe, W /= 256, $ -= 8)
      ;
    for (k = k << $ | W, X += $; X > 0; E[I + ce] = k & 255, ce += fe, k /= 256, X -= 8)
      ;
    E[I + ce - fe] |= pe * 128;
  };
  /*!
   * The buffer module from node.js, for the browser.
   *
   * @author   Feross Aboukhadijeh <https://feross.org>
   * @license  MIT
   */
  (function(E) {
    const R = t, I = N, S = typeof Symbol == "function" && typeof Symbol.for == "function" ? Symbol.for("nodejs.util.inspect.custom") : null;
    E.Buffer = A, E.SlowBuffer = B, E.INSPECT_MAX_BYTES = 50;
    const $ = 2147483647;
    E.kMaxLength = $;
    const { Uint8Array: F, ArrayBuffer: k, SharedArrayBuffer: W } = globalThis;
    A.TYPED_ARRAY_SUPPORT = J(), !A.TYPED_ARRAY_SUPPORT && typeof console < "u" && typeof console.error == "function" && console.error(
      "This browser lacks typed array (Uint8Array) support which is required by `buffer` v5.x. Use `buffer` v4.x if you require old browser support."
    );
    function J() {
      try {
        const c = new F(1), i = { foo: function() {
          return 42;
        } };
        return Object.setPrototypeOf(i, F.prototype), Object.setPrototypeOf(c, i), c.foo() === 42;
      } catch {
        return !1;
      }
    }
    Object.defineProperty(A.prototype, "parent", {
      enumerable: !0,
      get: function() {
        if (A.isBuffer(this))
          return this.buffer;
      }
    }), Object.defineProperty(A.prototype, "offset", {
      enumerable: !0,
      get: function() {
        if (A.isBuffer(this))
          return this.byteOffset;
      }
    });
    function X(c) {
      if (c > $)
        throw new RangeError('The value "' + c + '" is invalid for option "size"');
      const i = new F(c);
      return Object.setPrototypeOf(i, A.prototype), i;
    }
    function A(c, i, o) {
      if (typeof c == "number") {
        if (typeof i == "string")
          throw new TypeError(
            'The "string" argument must be of type string. Received type number'
          );
        return fe(c);
      }
      return ne(c, i, o);
    }
    A.poolSize = 8192;
    function ne(c, i, o) {
      if (typeof c == "string")
        return pe(c, i);
      if (k.isView(c))
        return he(c);
      if (c == null)
        throw new TypeError(
          "The first argument must be one of type string, Buffer, ArrayBuffer, Array, or Array-like Object. Received type " + typeof c
        );
      if (xe(c, k) || c && xe(c.buffer, k) || typeof W < "u" && (xe(c, W) || c && xe(c.buffer, W)))
        return be(c, i, o);
      if (typeof c == "number")
        throw new TypeError(
          'The "value" argument must not be of type number. Received type number'
        );
      const u = c.valueOf && c.valueOf();
      if (u != null && u !== c)
        return A.from(u, i, o);
      const _ = Ce(c);
      if (_) return _;
      if (typeof Symbol < "u" && Symbol.toPrimitive != null && typeof c[Symbol.toPrimitive] == "function")
        return A.from(c[Symbol.toPrimitive]("string"), i, o);
      throw new TypeError(
        "The first argument must be one of type string, Buffer, ArrayBuffer, Array, or Array-like Object. Received type " + typeof c
      );
    }
    A.from = function(c, i, o) {
      return ne(c, i, o);
    }, Object.setPrototypeOf(A.prototype, F.prototype), Object.setPrototypeOf(A, F);
    function ie(c) {
      if (typeof c != "number")
        throw new TypeError('"size" argument must be of type number');
      if (c < 0)
        throw new RangeError('The value "' + c + '" is invalid for option "size"');
    }
    function ce(c, i, o) {
      return ie(c), c <= 0 ? X(c) : i !== void 0 ? typeof o == "string" ? X(c).fill(i, o) : X(c).fill(i) : X(c);
    }
    A.alloc = function(c, i, o) {
      return ce(c, i, o);
    };
    function fe(c) {
      return ie(c), X(c < 0 ? 0 : T(c) | 0);
    }
    A.allocUnsafe = function(c) {
      return fe(c);
    }, A.allocUnsafeSlow = function(c) {
      return fe(c);
    };
    function pe(c, i) {
      if ((typeof i != "string" || i === "") && (i = "utf8"), !A.isEncoding(i))
        throw new TypeError("Unknown encoding: " + i);
      const o = H(c, i) | 0;
      let u = X(o);
      const _ = u.write(c, i);
      return _ !== o && (u = u.slice(0, _)), u;
    }
    function ue(c) {
      const i = c.length < 0 ? 0 : T(c.length) | 0, o = X(i);
      for (let u = 0; u < i; u += 1)
        o[u] = c[u] & 255;
      return o;
    }
    function he(c) {
      if (xe(c, F)) {
        const i = new F(c);
        return be(i.buffer, i.byteOffset, i.byteLength);
      }
      return ue(c);
    }
    function be(c, i, o) {
      if (i < 0 || c.byteLength < i)
        throw new RangeError('"offset" is outside of buffer bounds');
      if (c.byteLength < i + (o || 0))
        throw new RangeError('"length" is outside of buffer bounds');
      let u;
      return i === void 0 && o === void 0 ? u = new F(c) : o === void 0 ? u = new F(c, i) : u = new F(c, i, o), Object.setPrototypeOf(u, A.prototype), u;
    }
    function Ce(c) {
      if (A.isBuffer(c)) {
        const i = T(c.length) | 0, o = X(i);
        return o.length === 0 || c.copy(o, 0, 0, i), o;
      }
      if (c.length !== void 0)
        return typeof c.length != "number" || Sr(c.length) ? X(0) : ue(c);
      if (c.type === "Buffer" && Array.isArray(c.data))
        return ue(c.data);
    }
    function T(c) {
      if (c >= $)
        throw new RangeError("Attempt to allocate Buffer larger than maximum size: 0x" + $.toString(16) + " bytes");
      return c | 0;
    }
    function B(c) {
      return +c != c && (c = 0), A.alloc(+c);
    }
    A.isBuffer = function(i) {
      return i != null && i._isBuffer === !0 && i !== A.prototype;
    }, A.compare = function(i, o) {
      if (xe(i, F) && (i = A.from(i, i.offset, i.byteLength)), xe(o, F) && (o = A.from(o, o.offset, o.byteLength)), !A.isBuffer(i) || !A.isBuffer(o))
        throw new TypeError(
          'The "buf1", "buf2" arguments must be one of type Buffer or Uint8Array'
        );
      if (i === o) return 0;
      let u = i.length, _ = o.length;
      for (let C = 0, L = Math.min(u, _); C < L; ++C)
        if (i[C] !== o[C]) {
          u = i[C], _ = o[C];
          break;
        }
      return u < _ ? -1 : _ < u ? 1 : 0;
    }, A.isEncoding = function(i) {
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
    }, A.concat = function(i, o) {
      if (!Array.isArray(i))
        throw new TypeError('"list" argument must be an Array of Buffers');
      if (i.length === 0)
        return A.alloc(0);
      let u;
      if (o === void 0)
        for (o = 0, u = 0; u < i.length; ++u)
          o += i[u].length;
      const _ = A.allocUnsafe(o);
      let C = 0;
      for (u = 0; u < i.length; ++u) {
        let L = i[u];
        if (xe(L, F))
          C + L.length > _.length ? (A.isBuffer(L) || (L = A.from(L)), L.copy(_, C)) : F.prototype.set.call(
            _,
            L,
            C
          );
        else if (A.isBuffer(L))
          L.copy(_, C);
        else
          throw new TypeError('"list" argument must be an Array of Buffers');
        C += L.length;
      }
      return _;
    };
    function H(c, i) {
      if (A.isBuffer(c))
        return c.length;
      if (k.isView(c) || xe(c, k))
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
            return vr(c).length;
          case "ucs2":
          case "ucs-2":
          case "utf16le":
          case "utf-16le":
            return o * 2;
          case "hex":
            return o >>> 1;
          case "base64":
            return Ln(c).length;
          default:
            if (_)
              return u ? -1 : vr(c).length;
            i = ("" + i).toLowerCase(), _ = !0;
        }
    }
    A.byteLength = H;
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
            return se(this, i, o);
          case "ascii":
            return Ie(this, i, o);
          case "latin1":
          case "binary":
            return M(this, i, o);
          case "base64":
            return z(this, i, o);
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
    A.prototype._isBuffer = !0;
    function m(c, i, o) {
      const u = c[i];
      c[i] = c[o], c[o] = u;
    }
    A.prototype.swap16 = function() {
      const i = this.length;
      if (i % 2 !== 0)
        throw new RangeError("Buffer size must be a multiple of 16-bits");
      for (let o = 0; o < i; o += 2)
        m(this, o, o + 1);
      return this;
    }, A.prototype.swap32 = function() {
      const i = this.length;
      if (i % 4 !== 0)
        throw new RangeError("Buffer size must be a multiple of 32-bits");
      for (let o = 0; o < i; o += 4)
        m(this, o, o + 3), m(this, o + 1, o + 2);
      return this;
    }, A.prototype.swap64 = function() {
      const i = this.length;
      if (i % 8 !== 0)
        throw new RangeError("Buffer size must be a multiple of 64-bits");
      for (let o = 0; o < i; o += 8)
        m(this, o, o + 7), m(this, o + 1, o + 6), m(this, o + 2, o + 5), m(this, o + 3, o + 4);
      return this;
    }, A.prototype.toString = function() {
      const i = this.length;
      return i === 0 ? "" : arguments.length === 0 ? se(this, 0, i) : K.apply(this, arguments);
    }, A.prototype.toLocaleString = A.prototype.toString, A.prototype.equals = function(i) {
      if (!A.isBuffer(i)) throw new TypeError("Argument must be a Buffer");
      return this === i ? !0 : A.compare(this, i) === 0;
    }, A.prototype.inspect = function() {
      let i = "";
      const o = E.INSPECT_MAX_BYTES;
      return i = this.toString("hex", 0, o).replace(/(.{2})/g, "$1 ").trim(), this.length > o && (i += " ... "), "<Buffer " + i + ">";
    }, S && (A.prototype[S] = A.prototype.inspect), A.prototype.compare = function(i, o, u, _, C) {
      if (xe(i, F) && (i = A.from(i, i.offset, i.byteLength)), !A.isBuffer(i))
        throw new TypeError(
          'The "target" argument must be one of type Buffer or Uint8Array. Received type ' + typeof i
        );
      if (o === void 0 && (o = 0), u === void 0 && (u = i ? i.length : 0), _ === void 0 && (_ = 0), C === void 0 && (C = this.length), o < 0 || u > i.length || _ < 0 || C > this.length)
        throw new RangeError("out of range index");
      if (_ >= C && o >= u)
        return 0;
      if (_ >= C)
        return -1;
      if (o >= u)
        return 1;
      if (o >>>= 0, u >>>= 0, _ >>>= 0, C >>>= 0, this === i) return 0;
      let L = C - _, ee = u - o;
      const ge = Math.min(L, ee), ye = this.slice(_, C), we = i.slice(o, u);
      for (let de = 0; de < ge; ++de)
        if (ye[de] !== we[de]) {
          L = ye[de], ee = we[de];
          break;
        }
      return L < ee ? -1 : ee < L ? 1 : 0;
    };
    function b(c, i, o, u, _) {
      if (c.length === 0) return -1;
      if (typeof o == "string" ? (u = o, o = 0) : o > 2147483647 ? o = 2147483647 : o < -2147483648 && (o = -2147483648), o = +o, Sr(o) && (o = _ ? 0 : c.length - 1), o < 0 && (o = c.length + o), o >= c.length) {
        if (_) return -1;
        o = c.length - 1;
      } else if (o < 0)
        if (_) o = 0;
        else return -1;
      if (typeof i == "string" && (i = A.from(i, u)), A.isBuffer(i))
        return i.length === 0 ? -1 : P(c, i, o, u, _);
      if (typeof i == "number")
        return i = i & 255, typeof F.prototype.indexOf == "function" ? _ ? F.prototype.indexOf.call(c, i, o) : F.prototype.lastIndexOf.call(c, i, o) : P(c, [i], o, u, _);
      throw new TypeError("val must be string, number or Buffer");
    }
    function P(c, i, o, u, _) {
      let C = 1, L = c.length, ee = i.length;
      if (u !== void 0 && (u = String(u).toLowerCase(), u === "ucs2" || u === "ucs-2" || u === "utf16le" || u === "utf-16le")) {
        if (c.length < 2 || i.length < 2)
          return -1;
        C = 2, L /= 2, ee /= 2, o /= 2;
      }
      function ge(we, de) {
        return C === 1 ? we[de] : we.readUInt16BE(de * C);
      }
      let ye;
      if (_) {
        let we = -1;
        for (ye = o; ye < L; ye++)
          if (ge(c, ye) === ge(i, we === -1 ? 0 : ye - we)) {
            if (we === -1 && (we = ye), ye - we + 1 === ee) return we * C;
          } else
            we !== -1 && (ye -= ye - we), we = -1;
      } else
        for (o + ee > L && (o = L - ee), ye = o; ye >= 0; ye--) {
          let we = !0;
          for (let de = 0; de < ee; de++)
            if (ge(c, ye + de) !== ge(i, de)) {
              we = !1;
              break;
            }
          if (we) return ye;
        }
      return -1;
    }
    A.prototype.includes = function(i, o, u) {
      return this.indexOf(i, o, u) !== -1;
    }, A.prototype.indexOf = function(i, o, u) {
      return b(this, i, o, u, !0);
    }, A.prototype.lastIndexOf = function(i, o, u) {
      return b(this, i, o, u, !1);
    };
    function q(c, i, o, u) {
      o = Number(o) || 0;
      const _ = c.length - o;
      u ? (u = Number(u), u > _ && (u = _)) : u = _;
      const C = i.length;
      u > C / 2 && (u = C / 2);
      let L;
      for (L = 0; L < u; ++L) {
        const ee = parseInt(i.substr(L * 2, 2), 16);
        if (Sr(ee)) return L;
        c[o + L] = ee;
      }
      return L;
    }
    function Y(c, i, o, u) {
      return jt(vr(i, c.length - o), c, o, u);
    }
    function f(c, i, o, u) {
      return jt(ls(i), c, o, u);
    }
    function h(c, i, o, u) {
      return jt(Ln(i), c, o, u);
    }
    function j(c, i, o, u) {
      return jt(fs(i, c.length - o), c, o, u);
    }
    A.prototype.write = function(i, o, u, _) {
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
      const C = this.length - o;
      if ((u === void 0 || u > C) && (u = C), i.length > 0 && (u < 0 || o < 0) || o > this.length)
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
            return j(this, i, o, u);
          default:
            if (L) throw new TypeError("Unknown encoding: " + _);
            _ = ("" + _).toLowerCase(), L = !0;
        }
    }, A.prototype.toJSON = function() {
      return {
        type: "Buffer",
        data: Array.prototype.slice.call(this._arr || this, 0)
      };
    };
    function z(c, i, o) {
      return i === 0 && o === c.length ? R.fromByteArray(c) : R.fromByteArray(c.slice(i, o));
    }
    function se(c, i, o) {
      o = Math.min(c.length, o);
      const u = [];
      let _ = i;
      for (; _ < o; ) {
        const C = c[_];
        let L = null, ee = C > 239 ? 4 : C > 223 ? 3 : C > 191 ? 2 : 1;
        if (_ + ee <= o) {
          let ge, ye, we, de;
          switch (ee) {
            case 1:
              C < 128 && (L = C);
              break;
            case 2:
              ge = c[_ + 1], (ge & 192) === 128 && (de = (C & 31) << 6 | ge & 63, de > 127 && (L = de));
              break;
            case 3:
              ge = c[_ + 1], ye = c[_ + 2], (ge & 192) === 128 && (ye & 192) === 128 && (de = (C & 15) << 12 | (ge & 63) << 6 | ye & 63, de > 2047 && (de < 55296 || de > 57343) && (L = de));
              break;
            case 4:
              ge = c[_ + 1], ye = c[_ + 2], we = c[_ + 3], (ge & 192) === 128 && (ye & 192) === 128 && (we & 192) === 128 && (de = (C & 15) << 18 | (ge & 63) << 12 | (ye & 63) << 6 | we & 63, de > 65535 && de < 1114112 && (L = de));
          }
        }
        L === null ? (L = 65533, ee = 1) : L > 65535 && (L -= 65536, u.push(L >>> 10 & 1023 | 55296), L = 56320 | L & 1023), u.push(L), _ += ee;
      }
      return ae(u);
    }
    const Z = 4096;
    function ae(c) {
      const i = c.length;
      if (i <= Z)
        return String.fromCharCode.apply(String, c);
      let o = "", u = 0;
      for (; u < i; )
        o += String.fromCharCode.apply(
          String,
          c.slice(u, u += Z)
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
    function M(c, i, o) {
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
      for (let C = i; C < o; ++C)
        _ += us[c[C]];
      return _;
    }
    function Dt(c, i, o) {
      const u = c.slice(i, o);
      let _ = "";
      for (let C = 0; C < u.length - 1; C += 2)
        _ += String.fromCharCode(u[C] + u[C + 1] * 256);
      return _;
    }
    A.prototype.slice = function(i, o) {
      const u = this.length;
      i = ~~i, o = o === void 0 ? u : ~~o, i < 0 ? (i += u, i < 0 && (i = 0)) : i > u && (i = u), o < 0 ? (o += u, o < 0 && (o = 0)) : o > u && (o = u), o < i && (o = i);
      const _ = this.subarray(i, o);
      return Object.setPrototypeOf(_, A.prototype), _;
    };
    function _e(c, i, o) {
      if (c % 1 !== 0 || c < 0) throw new RangeError("offset is not uint");
      if (c + i > o) throw new RangeError("Trying to access beyond buffer length");
    }
    A.prototype.readUintLE = A.prototype.readUIntLE = function(i, o, u) {
      i = i >>> 0, o = o >>> 0, u || _e(i, o, this.length);
      let _ = this[i], C = 1, L = 0;
      for (; ++L < o && (C *= 256); )
        _ += this[i + L] * C;
      return _;
    }, A.prototype.readUintBE = A.prototype.readUIntBE = function(i, o, u) {
      i = i >>> 0, o = o >>> 0, u || _e(i, o, this.length);
      let _ = this[i + --o], C = 1;
      for (; o > 0 && (C *= 256); )
        _ += this[i + --o] * C;
      return _;
    }, A.prototype.readUint8 = A.prototype.readUInt8 = function(i, o) {
      return i = i >>> 0, o || _e(i, 1, this.length), this[i];
    }, A.prototype.readUint16LE = A.prototype.readUInt16LE = function(i, o) {
      return i = i >>> 0, o || _e(i, 2, this.length), this[i] | this[i + 1] << 8;
    }, A.prototype.readUint16BE = A.prototype.readUInt16BE = function(i, o) {
      return i = i >>> 0, o || _e(i, 2, this.length), this[i] << 8 | this[i + 1];
    }, A.prototype.readUint32LE = A.prototype.readUInt32LE = function(i, o) {
      return i = i >>> 0, o || _e(i, 4, this.length), (this[i] | this[i + 1] << 8 | this[i + 2] << 16) + this[i + 3] * 16777216;
    }, A.prototype.readUint32BE = A.prototype.readUInt32BE = function(i, o) {
      return i = i >>> 0, o || _e(i, 4, this.length), this[i] * 16777216 + (this[i + 1] << 16 | this[i + 2] << 8 | this[i + 3]);
    }, A.prototype.readBigUInt64LE = He(function(i) {
      i = i >>> 0, it(i, "offset");
      const o = this[i], u = this[i + 7];
      (o === void 0 || u === void 0) && bt(i, this.length - 8);
      const _ = o + this[++i] * 2 ** 8 + this[++i] * 2 ** 16 + this[++i] * 2 ** 24, C = this[++i] + this[++i] * 2 ** 8 + this[++i] * 2 ** 16 + u * 2 ** 24;
      return BigInt(_) + (BigInt(C) << BigInt(32));
    }), A.prototype.readBigUInt64BE = He(function(i) {
      i = i >>> 0, it(i, "offset");
      const o = this[i], u = this[i + 7];
      (o === void 0 || u === void 0) && bt(i, this.length - 8);
      const _ = o * 2 ** 24 + this[++i] * 2 ** 16 + this[++i] * 2 ** 8 + this[++i], C = this[++i] * 2 ** 24 + this[++i] * 2 ** 16 + this[++i] * 2 ** 8 + u;
      return (BigInt(_) << BigInt(32)) + BigInt(C);
    }), A.prototype.readIntLE = function(i, o, u) {
      i = i >>> 0, o = o >>> 0, u || _e(i, o, this.length);
      let _ = this[i], C = 1, L = 0;
      for (; ++L < o && (C *= 256); )
        _ += this[i + L] * C;
      return C *= 128, _ >= C && (_ -= Math.pow(2, 8 * o)), _;
    }, A.prototype.readIntBE = function(i, o, u) {
      i = i >>> 0, o = o >>> 0, u || _e(i, o, this.length);
      let _ = o, C = 1, L = this[i + --_];
      for (; _ > 0 && (C *= 256); )
        L += this[i + --_] * C;
      return C *= 128, L >= C && (L -= Math.pow(2, 8 * o)), L;
    }, A.prototype.readInt8 = function(i, o) {
      return i = i >>> 0, o || _e(i, 1, this.length), this[i] & 128 ? (255 - this[i] + 1) * -1 : this[i];
    }, A.prototype.readInt16LE = function(i, o) {
      i = i >>> 0, o || _e(i, 2, this.length);
      const u = this[i] | this[i + 1] << 8;
      return u & 32768 ? u | 4294901760 : u;
    }, A.prototype.readInt16BE = function(i, o) {
      i = i >>> 0, o || _e(i, 2, this.length);
      const u = this[i + 1] | this[i] << 8;
      return u & 32768 ? u | 4294901760 : u;
    }, A.prototype.readInt32LE = function(i, o) {
      return i = i >>> 0, o || _e(i, 4, this.length), this[i] | this[i + 1] << 8 | this[i + 2] << 16 | this[i + 3] << 24;
    }, A.prototype.readInt32BE = function(i, o) {
      return i = i >>> 0, o || _e(i, 4, this.length), this[i] << 24 | this[i + 1] << 16 | this[i + 2] << 8 | this[i + 3];
    }, A.prototype.readBigInt64LE = He(function(i) {
      i = i >>> 0, it(i, "offset");
      const o = this[i], u = this[i + 7];
      (o === void 0 || u === void 0) && bt(i, this.length - 8);
      const _ = this[i + 4] + this[i + 5] * 2 ** 8 + this[i + 6] * 2 ** 16 + (u << 24);
      return (BigInt(_) << BigInt(32)) + BigInt(o + this[++i] * 2 ** 8 + this[++i] * 2 ** 16 + this[++i] * 2 ** 24);
    }), A.prototype.readBigInt64BE = He(function(i) {
      i = i >>> 0, it(i, "offset");
      const o = this[i], u = this[i + 7];
      (o === void 0 || u === void 0) && bt(i, this.length - 8);
      const _ = (o << 24) + // Overflow
      this[++i] * 2 ** 16 + this[++i] * 2 ** 8 + this[++i];
      return (BigInt(_) << BigInt(32)) + BigInt(this[++i] * 2 ** 24 + this[++i] * 2 ** 16 + this[++i] * 2 ** 8 + u);
    }), A.prototype.readFloatLE = function(i, o) {
      return i = i >>> 0, o || _e(i, 4, this.length), I.read(this, i, !0, 23, 4);
    }, A.prototype.readFloatBE = function(i, o) {
      return i = i >>> 0, o || _e(i, 4, this.length), I.read(this, i, !1, 23, 4);
    }, A.prototype.readDoubleLE = function(i, o) {
      return i = i >>> 0, o || _e(i, 8, this.length), I.read(this, i, !0, 52, 8);
    }, A.prototype.readDoubleBE = function(i, o) {
      return i = i >>> 0, o || _e(i, 8, this.length), I.read(this, i, !1, 52, 8);
    };
    function Ee(c, i, o, u, _, C) {
      if (!A.isBuffer(c)) throw new TypeError('"buffer" argument must be a Buffer instance');
      if (i > _ || i < C) throw new RangeError('"value" argument is out of bounds');
      if (o + u > c.length) throw new RangeError("Index out of range");
    }
    A.prototype.writeUintLE = A.prototype.writeUIntLE = function(i, o, u, _) {
      if (i = +i, o = o >>> 0, u = u >>> 0, !_) {
        const ee = Math.pow(2, 8 * u) - 1;
        Ee(this, i, o, u, ee, 0);
      }
      let C = 1, L = 0;
      for (this[o] = i & 255; ++L < u && (C *= 256); )
        this[o + L] = i / C & 255;
      return o + u;
    }, A.prototype.writeUintBE = A.prototype.writeUIntBE = function(i, o, u, _) {
      if (i = +i, o = o >>> 0, u = u >>> 0, !_) {
        const ee = Math.pow(2, 8 * u) - 1;
        Ee(this, i, o, u, ee, 0);
      }
      let C = u - 1, L = 1;
      for (this[o + C] = i & 255; --C >= 0 && (L *= 256); )
        this[o + C] = i / L & 255;
      return o + u;
    }, A.prototype.writeUint8 = A.prototype.writeUInt8 = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 1, 255, 0), this[o] = i & 255, o + 1;
    }, A.prototype.writeUint16LE = A.prototype.writeUInt16LE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 2, 65535, 0), this[o] = i & 255, this[o + 1] = i >>> 8, o + 2;
    }, A.prototype.writeUint16BE = A.prototype.writeUInt16BE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 2, 65535, 0), this[o] = i >>> 8, this[o + 1] = i & 255, o + 2;
    }, A.prototype.writeUint32LE = A.prototype.writeUInt32LE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 4, 4294967295, 0), this[o + 3] = i >>> 24, this[o + 2] = i >>> 16, this[o + 1] = i >>> 8, this[o] = i & 255, o + 4;
    }, A.prototype.writeUint32BE = A.prototype.writeUInt32BE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 4, 4294967295, 0), this[o] = i >>> 24, this[o + 1] = i >>> 16, this[o + 2] = i >>> 8, this[o + 3] = i & 255, o + 4;
    };
    function tt(c, i, o, u, _) {
      Bn(i, u, _, c, o, 7);
      let C = Number(i & BigInt(4294967295));
      c[o++] = C, C = C >> 8, c[o++] = C, C = C >> 8, c[o++] = C, C = C >> 8, c[o++] = C;
      let L = Number(i >> BigInt(32) & BigInt(4294967295));
      return c[o++] = L, L = L >> 8, c[o++] = L, L = L >> 8, c[o++] = L, L = L >> 8, c[o++] = L, o;
    }
    function rt(c, i, o, u, _) {
      Bn(i, u, _, c, o, 7);
      let C = Number(i & BigInt(4294967295));
      c[o + 7] = C, C = C >> 8, c[o + 6] = C, C = C >> 8, c[o + 5] = C, C = C >> 8, c[o + 4] = C;
      let L = Number(i >> BigInt(32) & BigInt(4294967295));
      return c[o + 3] = L, L = L >> 8, c[o + 2] = L, L = L >> 8, c[o + 1] = L, L = L >> 8, c[o] = L, o + 8;
    }
    A.prototype.writeBigUInt64LE = He(function(i, o = 0) {
      return tt(this, i, o, BigInt(0), BigInt("0xffffffffffffffff"));
    }), A.prototype.writeBigUInt64BE = He(function(i, o = 0) {
      return rt(this, i, o, BigInt(0), BigInt("0xffffffffffffffff"));
    }), A.prototype.writeIntLE = function(i, o, u, _) {
      if (i = +i, o = o >>> 0, !_) {
        const ge = Math.pow(2, 8 * u - 1);
        Ee(this, i, o, u, ge - 1, -ge);
      }
      let C = 0, L = 1, ee = 0;
      for (this[o] = i & 255; ++C < u && (L *= 256); )
        i < 0 && ee === 0 && this[o + C - 1] !== 0 && (ee = 1), this[o + C] = (i / L >> 0) - ee & 255;
      return o + u;
    }, A.prototype.writeIntBE = function(i, o, u, _) {
      if (i = +i, o = o >>> 0, !_) {
        const ge = Math.pow(2, 8 * u - 1);
        Ee(this, i, o, u, ge - 1, -ge);
      }
      let C = u - 1, L = 1, ee = 0;
      for (this[o + C] = i & 255; --C >= 0 && (L *= 256); )
        i < 0 && ee === 0 && this[o + C + 1] !== 0 && (ee = 1), this[o + C] = (i / L >> 0) - ee & 255;
      return o + u;
    }, A.prototype.writeInt8 = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 1, 127, -128), i < 0 && (i = 255 + i + 1), this[o] = i & 255, o + 1;
    }, A.prototype.writeInt16LE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 2, 32767, -32768), this[o] = i & 255, this[o + 1] = i >>> 8, o + 2;
    }, A.prototype.writeInt16BE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 2, 32767, -32768), this[o] = i >>> 8, this[o + 1] = i & 255, o + 2;
    }, A.prototype.writeInt32LE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 4, 2147483647, -2147483648), this[o] = i & 255, this[o + 1] = i >>> 8, this[o + 2] = i >>> 16, this[o + 3] = i >>> 24, o + 4;
    }, A.prototype.writeInt32BE = function(i, o, u) {
      return i = +i, o = o >>> 0, u || Ee(this, i, o, 4, 2147483647, -2147483648), i < 0 && (i = 4294967295 + i + 1), this[o] = i >>> 24, this[o + 1] = i >>> 16, this[o + 2] = i >>> 8, this[o + 3] = i & 255, o + 4;
    }, A.prototype.writeBigInt64LE = He(function(i, o = 0) {
      return tt(this, i, o, -BigInt("0x8000000000000000"), BigInt("0x7fffffffffffffff"));
    }), A.prototype.writeBigInt64BE = He(function(i, o = 0) {
      return rt(this, i, o, -BigInt("0x8000000000000000"), BigInt("0x7fffffffffffffff"));
    });
    function $e(c, i, o, u, _, C) {
      if (o + u > c.length) throw new RangeError("Index out of range");
      if (o < 0) throw new RangeError("Index out of range");
    }
    function Le(c, i, o, u, _) {
      return i = +i, o = o >>> 0, _ || $e(c, i, o, 4), I.write(c, i, o, u, 23, 4), o + 4;
    }
    A.prototype.writeFloatLE = function(i, o, u) {
      return Le(this, i, o, !0, u);
    }, A.prototype.writeFloatBE = function(i, o, u) {
      return Le(this, i, o, !1, u);
    };
    function ke(c, i, o, u, _) {
      return i = +i, o = o >>> 0, _ || $e(c, i, o, 8), I.write(c, i, o, u, 52, 8), o + 8;
    }
    A.prototype.writeDoubleLE = function(i, o, u) {
      return ke(this, i, o, !0, u);
    }, A.prototype.writeDoubleBE = function(i, o, u) {
      return ke(this, i, o, !1, u);
    }, A.prototype.copy = function(i, o, u, _) {
      if (!A.isBuffer(i)) throw new TypeError("argument should be a Buffer");
      if (u || (u = 0), !_ && _ !== 0 && (_ = this.length), o >= i.length && (o = i.length), o || (o = 0), _ > 0 && _ < u && (_ = u), _ === u || i.length === 0 || this.length === 0) return 0;
      if (o < 0)
        throw new RangeError("targetStart out of bounds");
      if (u < 0 || u >= this.length) throw new RangeError("Index out of range");
      if (_ < 0) throw new RangeError("sourceEnd out of bounds");
      _ > this.length && (_ = this.length), i.length - o < _ - u && (_ = i.length - o + u);
      const C = _ - u;
      return this === i && typeof F.prototype.copyWithin == "function" ? this.copyWithin(o, u, _) : F.prototype.set.call(
        i,
        this.subarray(u, _),
        o
      ), C;
    }, A.prototype.fill = function(i, o, u, _) {
      if (typeof i == "string") {
        if (typeof o == "string" ? (_ = o, o = 0, u = this.length) : typeof u == "string" && (_ = u, u = this.length), _ !== void 0 && typeof _ != "string")
          throw new TypeError("encoding must be a string");
        if (typeof _ == "string" && !A.isEncoding(_))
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
      let C;
      if (typeof i == "number")
        for (C = o; C < u; ++C)
          this[C] = i;
      else {
        const L = A.isBuffer(i) ? i : A.from(i, _), ee = L.length;
        if (ee === 0)
          throw new TypeError('The value "' + i + '" is invalid for argument "value"');
        for (C = 0; C < u - o; ++C)
          this[C + o] = L[C % ee];
      }
      return this;
    };
    const nt = {};
    function Er(c, i, o) {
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
    Er(
      "ERR_BUFFER_OUT_OF_BOUNDS",
      function(c) {
        return c ? `${c} is outside of buffer bounds` : "Attempt to access memory outside buffer bounds";
      },
      RangeError
    ), Er(
      "ERR_INVALID_ARG_TYPE",
      function(c, i) {
        return `The "${c}" argument must be of type number. Received type ${typeof i}`;
      },
      TypeError
    ), Er(
      "ERR_OUT_OF_RANGE",
      function(c, i, o) {
        let u = `The value of "${c}" is out of range.`, _ = o;
        return Number.isInteger(o) && Math.abs(o) > 2 ** 32 ? _ = Pn(String(o)) : typeof o == "bigint" && (_ = String(o), (o > BigInt(2) ** BigInt(32) || o < -(BigInt(2) ** BigInt(32))) && (_ = Pn(_)), _ += "n"), u += ` It must be ${i}. Received ${_}`, u;
      },
      RangeError
    );
    function Pn(c) {
      let i = "", o = c.length;
      const u = c[0] === "-" ? 1 : 0;
      for (; o >= u + 4; o -= 3)
        i = `_${c.slice(o - 3, o)}${i}`;
      return `${c.slice(0, o)}${i}`;
    }
    function ss(c, i, o) {
      it(i, "offset"), (c[i] === void 0 || c[i + o] === void 0) && bt(i, c.length - (o + 1));
    }
    function Bn(c, i, o, u, _, C) {
      if (c > o || c < i) {
        const L = typeof i == "bigint" ? "n" : "";
        let ee;
        throw i === 0 || i === BigInt(0) ? ee = `>= 0${L} and < 2${L} ** ${(C + 1) * 8}${L}` : ee = `>= -(2${L} ** ${(C + 1) * 8 - 1}${L}) and < 2 ** ${(C + 1) * 8 - 1}${L}`, new nt.ERR_OUT_OF_RANGE("value", ee, c);
      }
      ss(u, _, C);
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
    const as = /[^+/0-9A-Za-z-_]/g;
    function cs(c) {
      if (c = c.split("=")[0], c = c.trim().replace(as, ""), c.length < 2) return "";
      for (; c.length % 4 !== 0; )
        c = c + "=";
      return c;
    }
    function vr(c, i) {
      i = i || 1 / 0;
      let o;
      const u = c.length;
      let _ = null;
      const C = [];
      for (let L = 0; L < u; ++L) {
        if (o = c.charCodeAt(L), o > 55295 && o < 57344) {
          if (!_) {
            if (o > 56319) {
              (i -= 3) > -1 && C.push(239, 191, 189);
              continue;
            } else if (L + 1 === u) {
              (i -= 3) > -1 && C.push(239, 191, 189);
              continue;
            }
            _ = o;
            continue;
          }
          if (o < 56320) {
            (i -= 3) > -1 && C.push(239, 191, 189), _ = o;
            continue;
          }
          o = (_ - 55296 << 10 | o - 56320) + 65536;
        } else _ && (i -= 3) > -1 && C.push(239, 191, 189);
        if (_ = null, o < 128) {
          if ((i -= 1) < 0) break;
          C.push(o);
        } else if (o < 2048) {
          if ((i -= 2) < 0) break;
          C.push(
            o >> 6 | 192,
            o & 63 | 128
          );
        } else if (o < 65536) {
          if ((i -= 3) < 0) break;
          C.push(
            o >> 12 | 224,
            o >> 6 & 63 | 128,
            o & 63 | 128
          );
        } else if (o < 1114112) {
          if ((i -= 4) < 0) break;
          C.push(
            o >> 18 | 240,
            o >> 12 & 63 | 128,
            o >> 6 & 63 | 128,
            o & 63 | 128
          );
        } else
          throw new Error("Invalid code point");
      }
      return C;
    }
    function ls(c) {
      const i = [];
      for (let o = 0; o < c.length; ++o)
        i.push(c.charCodeAt(o) & 255);
      return i;
    }
    function fs(c, i) {
      let o, u, _;
      const C = [];
      for (let L = 0; L < c.length && !((i -= 2) < 0); ++L)
        o = c.charCodeAt(L), u = o >> 8, _ = o % 256, C.push(_), C.push(u);
      return C;
    }
    function Ln(c) {
      return R.toByteArray(cs(c));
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
    function Sr(c) {
      return c !== c;
    }
    const us = function() {
      const c = "0123456789abcdef", i = new Array(256);
      for (let o = 0; o < 16; ++o) {
        const u = o * 16;
        for (let _ = 0; _ < 16; ++_)
          i[u + _] = c[o] + c[_];
      }
      return i;
    }();
    function He(c) {
      return typeof BigInt > "u" ? hs : c;
    }
    function hs() {
      throw new Error("BigInt not supported");
    }
  })(e);
  const y = e.Buffer;
  r.Blob = e.Blob, r.BlobOptions = e.BlobOptions, r.Buffer = e.Buffer, r.File = e.File, r.FileOptions = e.FileOptions, r.INSPECT_MAX_BYTES = e.INSPECT_MAX_BYTES, r.SlowBuffer = e.SlowBuffer, r.TranscodeEncoding = e.TranscodeEncoding, r.atob = e.atob, r.btoa = e.btoa, r.constants = e.constants, r.default = y, r.isAscii = e.isAscii, r.isUtf8 = e.isUtf8, r.kMaxLength = e.kMaxLength, r.kStringMaxLength = e.kStringMaxLength, r.resolveObjectURL = e.resolveObjectURL, r.transcode = e.transcode;
})(Ze);
const Se = /* @__PURE__ */ no(Ze);
var rn = { exports: {} }, Tr, zn;
function la() {
  if (zn) return Tr;
  zn = 1;
  var r = 1e3, e = r * 60, t = e * 60, n = t * 24, s = n * 7, a = n * 365.25;
  Tr = function(w, v) {
    v = v || {};
    var O = typeof w;
    if (O === "string" && w.length > 0)
      return l(w);
    if (O === "number" && isFinite(w))
      return v.long ? d(w) : p(w);
    throw new Error(
      "val is not a non-empty string or a valid number. val=" + JSON.stringify(w)
    );
  };
  function l(w) {
    if (w = String(w), !(w.length > 100)) {
      var v = /^(-?(?:\d+)?\.?\d+) *(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)?$/i.exec(
        w
      );
      if (v) {
        var O = parseFloat(v[1]), U = (v[2] || "ms").toLowerCase();
        switch (U) {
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
    var v = Math.abs(w);
    return v >= n ? Math.round(w / n) + "d" : v >= t ? Math.round(w / t) + "h" : v >= e ? Math.round(w / e) + "m" : v >= r ? Math.round(w / r) + "s" : w + "ms";
  }
  function d(w) {
    var v = Math.abs(w);
    return v >= n ? g(w, v, n, "day") : v >= t ? g(w, v, t, "hour") : v >= e ? g(w, v, e, "minute") : v >= r ? g(w, v, r, "second") : w + " ms";
  }
  function g(w, v, O, U) {
    var x = v >= O * 1.5;
    return Math.round(w / O) + " " + U + (x ? "s" : "");
  }
  return Tr;
}
function fa(r) {
  t.debug = t, t.default = t, t.coerce = d, t.disable = l, t.enable = s, t.enabled = p, t.humanize = la(), t.destroy = g, Object.keys(r).forEach((w) => {
    t[w] = r[w];
  }), t.names = [], t.skips = [], t.formatters = {};
  function e(w) {
    let v = 0;
    for (let O = 0; O < w.length; O++)
      v = (v << 5) - v + w.charCodeAt(O), v |= 0;
    return t.colors[Math.abs(v) % t.colors.length];
  }
  t.selectColor = e;
  function t(w) {
    let v, O = null, U, x;
    function D(...N) {
      if (!D.enabled)
        return;
      const y = D, E = Number(/* @__PURE__ */ new Date()), R = E - (v || E);
      y.diff = R, y.prev = v, y.curr = E, v = E, N[0] = t.coerce(N[0]), typeof N[0] != "string" && N.unshift("%O");
      let I = 0;
      N[0] = N[0].replace(/%([a-zA-Z%])/g, ($, F) => {
        if ($ === "%%")
          return "%";
        I++;
        const k = t.formatters[F];
        if (typeof k == "function") {
          const W = N[I];
          $ = k.call(y, W), N.splice(I, 1), I--;
        }
        return $;
      }), t.formatArgs.call(y, N), (y.log || t.log).apply(y, N);
    }
    return D.namespace = w, D.useColors = t.useColors(), D.color = t.selectColor(w), D.extend = n, D.destroy = t.destroy, Object.defineProperty(D, "enabled", {
      enumerable: !0,
      configurable: !1,
      get: () => O !== null ? O : (U !== t.namespaces && (U = t.namespaces, x = t.enabled(w)), x),
      set: (N) => {
        O = N;
      }
    }), typeof t.init == "function" && t.init(D), D;
  }
  function n(w, v) {
    const O = t(this.namespace + (typeof v > "u" ? ":" : v) + w);
    return O.log = this.log, O;
  }
  function s(w) {
    t.save(w), t.namespaces = w, t.names = [], t.skips = [];
    const v = (typeof w == "string" ? w : "").trim().replace(/\s+/g, ",").split(",").filter(Boolean);
    for (const O of v)
      O[0] === "-" ? t.skips.push(O.slice(1)) : t.names.push(O);
  }
  function a(w, v) {
    let O = 0, U = 0, x = -1, D = 0;
    for (; O < w.length; )
      if (U < v.length && (v[U] === w[O] || v[U] === "*"))
        v[U] === "*" ? (x = U, D = O, U++) : (O++, U++);
      else if (x !== -1)
        U = x + 1, D++, O = D;
      else
        return !1;
    for (; U < v.length && v[U] === "*"; )
      U++;
    return U === v.length;
  }
  function l() {
    const w = [
      ...t.names,
      ...t.skips.map((v) => "-" + v)
    ].join(",");
    return t.enable(""), w;
  }
  function p(w) {
    for (const v of t.skips)
      if (a(w, v))
        return !1;
    for (const v of t.names)
      if (a(w, v))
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
var ua = fa;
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
    const g = "color: " + this.color;
    d.splice(1, 0, g, "color: inherit");
    let w = 0, v = 0;
    d[0].replace(/%[a-zA-Z%]/g, (O) => {
      O !== "%%" && (w++, O === "%c" && (v = w));
    }), d.splice(v, 0, g);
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
    return !d && typeof Q < "u" && "env" in Q && (d = Q.env.DEBUG), d;
  }
  function l() {
    try {
      return localStorage;
    } catch {
    }
  }
  r.exports = ua(e);
  const { formatters: p } = r.exports;
  p.j = function(d) {
    try {
      return JSON.stringify(d);
    } catch (g) {
      return "[UnexpectedJSONParseError]: " + g.message;
    }
  };
})(rn, rn.exports);
var ur = rn.exports, mn = { exports: {} }, ht = typeof Reflect == "object" ? Reflect : null, Vn = ht && typeof ht.apply == "function" ? ht.apply : function(e, t, n) {
  return Function.prototype.apply.call(e, t, n);
}, Vt;
ht && typeof ht.ownKeys == "function" ? Vt = ht.ownKeys : Object.getOwnPropertySymbols ? Vt = function(e) {
  return Object.getOwnPropertyNames(e).concat(Object.getOwnPropertySymbols(e));
} : Vt = function(e) {
  return Object.getOwnPropertyNames(e);
};
function ha(r) {
  console && console.warn && console.warn(r);
}
var co = Number.isNaN || function(e) {
  return e !== e;
};
function le() {
  le.init.call(this);
}
mn.exports = le;
mn.exports.once = ga;
le.EventEmitter = le;
le.prototype._events = void 0;
le.prototype._eventsCount = 0;
le.prototype._maxListeners = void 0;
var Yn = 10;
function hr(r) {
  if (typeof r != "function")
    throw new TypeError('The "listener" argument must be of type Function. Received type ' + typeof r);
}
Object.defineProperty(le, "defaultMaxListeners", {
  enumerable: !0,
  get: function() {
    return Yn;
  },
  set: function(r) {
    if (typeof r != "number" || r < 0 || co(r))
      throw new RangeError('The value of "defaultMaxListeners" is out of range. It must be a non-negative number. Received ' + r + ".");
    Yn = r;
  }
});
le.init = function() {
  (this._events === void 0 || this._events === Object.getPrototypeOf(this)._events) && (this._events = /* @__PURE__ */ Object.create(null), this._eventsCount = 0), this._maxListeners = this._maxListeners || void 0;
};
le.prototype.setMaxListeners = function(e) {
  if (typeof e != "number" || e < 0 || co(e))
    throw new RangeError('The value of "n" is out of range. It must be a non-negative number. Received ' + e + ".");
  return this._maxListeners = e, this;
};
function lo(r) {
  return r._maxListeners === void 0 ? le.defaultMaxListeners : r._maxListeners;
}
le.prototype.getMaxListeners = function() {
  return lo(this);
};
le.prototype.emit = function(e) {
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
    Vn(d, this, t);
  else
    for (var g = d.length, w = yo(d, g), n = 0; n < g; ++n)
      Vn(w[n], this, t);
  return !0;
};
function fo(r, e, t, n) {
  var s, a, l;
  if (hr(t), a = r._events, a === void 0 ? (a = r._events = /* @__PURE__ */ Object.create(null), r._eventsCount = 0) : (a.newListener !== void 0 && (r.emit(
    "newListener",
    e,
    t.listener ? t.listener : t
  ), a = r._events), l = a[e]), l === void 0)
    l = a[e] = t, ++r._eventsCount;
  else if (typeof l == "function" ? l = a[e] = n ? [t, l] : [l, t] : n ? l.unshift(t) : l.push(t), s = lo(r), s > 0 && l.length > s && !l.warned) {
    l.warned = !0;
    var p = new Error("Possible EventEmitter memory leak detected. " + l.length + " " + String(e) + " listeners added. Use emitter.setMaxListeners() to increase limit");
    p.name = "MaxListenersExceededWarning", p.emitter = r, p.type = e, p.count = l.length, ha(p);
  }
  return r;
}
le.prototype.addListener = function(e, t) {
  return fo(this, e, t, !1);
};
le.prototype.on = le.prototype.addListener;
le.prototype.prependListener = function(e, t) {
  return fo(this, e, t, !0);
};
function da() {
  if (!this.fired)
    return this.target.removeListener(this.type, this.wrapFn), this.fired = !0, arguments.length === 0 ? this.listener.call(this.target) : this.listener.apply(this.target, arguments);
}
function uo(r, e, t) {
  var n = { fired: !1, wrapFn: void 0, target: r, type: e, listener: t }, s = da.bind(n);
  return s.listener = t, n.wrapFn = s, s;
}
le.prototype.once = function(e, t) {
  return hr(t), this.on(e, uo(this, e, t)), this;
};
le.prototype.prependOnceListener = function(e, t) {
  return hr(t), this.prependListener(e, uo(this, e, t)), this;
};
le.prototype.removeListener = function(e, t) {
  var n, s, a, l, p;
  if (hr(t), s = this._events, s === void 0)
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
    a === 0 ? n.shift() : pa(n, a), n.length === 1 && (s[e] = n[0]), s.removeListener !== void 0 && this.emit("removeListener", e, p || t);
  }
  return this;
};
le.prototype.off = le.prototype.removeListener;
le.prototype.removeAllListeners = function(e) {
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
function ho(r, e, t) {
  var n = r._events;
  if (n === void 0)
    return [];
  var s = n[e];
  return s === void 0 ? [] : typeof s == "function" ? t ? [s.listener || s] : [s] : t ? ya(s) : yo(s, s.length);
}
le.prototype.listeners = function(e) {
  return ho(this, e, !0);
};
le.prototype.rawListeners = function(e) {
  return ho(this, e, !1);
};
le.listenerCount = function(r, e) {
  return typeof r.listenerCount == "function" ? r.listenerCount(e) : po.call(r, e);
};
le.prototype.listenerCount = po;
function po(r) {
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
  return this._eventsCount > 0 ? Vt(this._events) : [];
};
function yo(r, e) {
  for (var t = new Array(e), n = 0; n < e; ++n)
    t[n] = r[n];
  return t;
}
function pa(r, e) {
  for (; e + 1 < r.length; e++)
    r[e] = r[e + 1];
  r.pop();
}
function ya(r) {
  for (var e = new Array(r.length), t = 0; t < e.length; ++t)
    e[t] = r[t].listener || r[t];
  return e;
}
function ga(r, e) {
  return new Promise(function(t, n) {
    function s(l) {
      r.removeListener(e, a), n(l);
    }
    function a() {
      typeof r.removeListener == "function" && r.removeListener("error", s), t([].slice.call(arguments));
    }
    go(r, e, a, { once: !0 }), e !== "error" && wa(r, s, { once: !0 });
  });
}
function wa(r, e, t) {
  typeof r.on == "function" && go(r, "error", e, t);
}
function go(r, e, t, n) {
  if (typeof r.on == "function")
    n.once ? r.once(e, t) : r.on(e, t);
  else if (typeof r.addEventListener == "function")
    r.addEventListener(e, function s(a) {
      n.once && r.removeEventListener(e, s), t(a);
    });
  else
    throw new TypeError('The "emitter" argument must be of type EventEmitter. Received type ' + typeof r);
}
var dr = mn.exports, bn = { exports: {} }, _a = wo;
function wo(r, e) {
  if (r && e) return wo(r)(e);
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
var _o = _a;
bn.exports = _o(Yt);
bn.exports.strict = _o(mo);
Yt.proto = Yt(function() {
  Object.defineProperty(Function.prototype, "once", {
    value: function() {
      return Yt(this);
    },
    configurable: !0
  }), Object.defineProperty(Function.prototype, "onceStrict", {
    value: function() {
      return mo(this);
    },
    configurable: !0
  });
});
function Yt(r) {
  var e = function() {
    return e.called ? e.value : (e.called = !0, e.value = r.apply(this, arguments));
  };
  return e.called = !1, e;
}
function mo(r) {
  var e = function() {
    if (e.called)
      throw new Error(e.onceError);
    return e.called = !0, e.value = r.apply(this, arguments);
  }, t = r.name || "Function wrapped with `once`";
  return e.onceError = t + " shouldn't be called more than once", e.called = !1, e;
}
var ma = bn.exports;
/*! queue-microtask. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
let Jn;
var pr = typeof queueMicrotask == "function" ? queueMicrotask.bind(typeof window < "u" ? window : Oe) : (r) => (Jn || (Jn = Promise.resolve())).then(r).catch((e) => setTimeout(() => {
  throw e;
}, 0));
/*! run-parallel. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
var ba = va;
const Ea = pr;
function va(r, e) {
  let t, n, s, a = !0;
  Array.isArray(r) ? (t = [], n = r.length) : (s = Object.keys(r), t = {}, n = s.length);
  function l(d) {
    function g() {
      e && e(d, t), e = null;
    }
    a ? Ea(g) : g();
  }
  function p(d, g, w) {
    t[d] = w, (--n === 0 || g) && l(g);
  }
  n ? s ? s.forEach(function(d) {
    r[d](function(g, w) {
      p(d, g, w);
    });
  }) : r.forEach(function(d, g) {
    d(function(w, v) {
      p(g, w, v);
    });
  }) : l(null), a = !1;
}
var Sa = function() {
  if (typeof globalThis > "u") return null;
  var e = {
    RTCPeerConnection: globalThis.RTCPeerConnection || globalThis.mozRTCPeerConnection || globalThis.webkitRTCPeerConnection,
    RTCSessionDescription: globalThis.RTCSessionDescription || globalThis.mozRTCSessionDescription || globalThis.webkitRTCSessionDescription,
    RTCIceCandidate: globalThis.RTCIceCandidate || globalThis.mozRTCIceCandidate || globalThis.webkitRTCIceCandidate
  };
  return e.RTCPeerConnection ? e : null;
}, nn = { exports: {} }, on = { exports: {} };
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
    var g = n(l);
    return p !== void 0 ? typeof d == "string" ? g.fill(p, d) : g.fill(p) : g.fill(0), g;
  }, a.allocUnsafe = function(l) {
    if (typeof l != "number")
      throw new TypeError("Argument must be a number");
    return n(l);
  }, a.allocUnsafeSlow = function(l) {
    if (typeof l != "number")
      throw new TypeError("Argument must be a number");
    return t.SlowBuffer(l);
  };
})(on, on.exports);
var bo = on.exports, Or = 65536, Aa = 4294967295;
function Ra() {
  throw new Error(`Secure random number generation is not supported by this browser.
Use Chrome, Firefox or Internet Explorer 11`);
}
var Ta = bo.Buffer, nr = Oe.crypto || Oe.msCrypto;
nr && nr.getRandomValues ? nn.exports = Oa : nn.exports = Ra;
function Oa(r, e) {
  if (r > Aa) throw new RangeError("requested too many random bytes");
  var t = Ta.allocUnsafe(r);
  if (r > 0)
    if (r > Or)
      for (var n = 0; n < r; n += Or)
        nr.getRandomValues(t.slice(n, n + Or));
    else
      nr.getRandomValues(t);
  return typeof e == "function" ? Q.nextTick(function() {
    e(null, t);
  }) : t;
}
var En = nn.exports, sn = { exports: {} }, Eo = dr.EventEmitter, vn = {}, vo = {}, So = function() {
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
}, Ca = So, yr = function() {
  return Ca() && !!Symbol.toStringTag;
}, Ao = Object, Ia = Error, xa = EvalError, Fa = RangeError, Pa = ReferenceError, Ro = SyntaxError, Bt = TypeError, Ba = URIError, La = Math.abs, ka = Math.floor, Ma = Math.max, Na = Math.min, Da = Math.pow, ja = Math.round, Ua = Number.isNaN || function(e) {
  return e !== e;
}, $a = Ua, Ha = function(e) {
  return $a(e) || e === 0 ? e : e < 0 ? -1 : 1;
}, Wa = Object.getOwnPropertyDescriptor, Jt = Wa;
if (Jt)
  try {
    Jt([], "length");
  } catch {
    Jt = null;
  }
var wt = Jt, Kt = Object.defineProperty || !1;
if (Kt)
  try {
    Kt({}, "a", { value: 1 });
  } catch {
    Kt = !1;
  }
var gr = Kt, Cr, Kn;
function qa() {
  if (Kn) return Cr;
  Kn = 1;
  var r = typeof Symbol < "u" && Symbol, e = So;
  return Cr = function() {
    return typeof r != "function" || typeof Symbol != "function" || typeof r("foo") != "symbol" || typeof Symbol("bar") != "symbol" ? !1 : e();
  }, Cr;
}
var To = typeof Reflect < "u" && Reflect.getPrototypeOf || null, Ga = Ao, Oo = Ga.getPrototypeOf || null, za = "Function.prototype.bind called on incompatible ", Va = Object.prototype.toString, Ya = Math.max, Ja = "[object Function]", Xn = function(e, t) {
  for (var n = [], s = 0; s < e.length; s += 1)
    n[s] = e[s];
  for (var a = 0; a < t.length; a += 1)
    n[a + e.length] = t[a];
  return n;
}, Ka = function(e, t) {
  for (var n = [], s = t, a = 0; s < e.length; s += 1, a += 1)
    n[a] = e[s];
  return n;
}, Xa = function(r, e) {
  for (var t = "", n = 0; n < r.length; n += 1)
    t += r[n], n + 1 < r.length && (t += e);
  return t;
}, Za = function(e) {
  var t = this;
  if (typeof t != "function" || Va.apply(t) !== Ja)
    throw new TypeError(za + t);
  for (var n = Ka(arguments, 1), s, a = function() {
    if (this instanceof s) {
      var w = t.apply(
        this,
        Xn(n, arguments)
      );
      return Object(w) === w ? w : this;
    }
    return t.apply(
      e,
      Xn(n, arguments)
    );
  }, l = Ya(0, t.length - n.length), p = [], d = 0; d < l; d++)
    p[d] = "$" + d;
  if (s = Function("binder", "return function (" + Xa(p, ",") + "){ return binder.apply(this,arguments); }")(a), t.prototype) {
    var g = function() {
    };
    g.prototype = t.prototype, s.prototype = new g(), g.prototype = null;
  }
  return s;
}, Qa = Za, Lt = Function.prototype.bind || Qa, Sn = Function.prototype.call, An = Function.prototype.apply, ec = typeof Reflect < "u" && Reflect && Reflect.apply, tc = Lt, rc = An, nc = Sn, ic = ec, Co = ic || tc.call(nc, rc), oc = Lt, sc = Bt, ac = Sn, cc = Co, Rn = function(e) {
  if (e.length < 1 || typeof e[0] != "function")
    throw new sc("a function is required");
  return cc(oc, ac, e);
}, lc = Rn, Zn = wt, Io;
try {
  Io = /** @type {{ __proto__?: typeof Array.prototype }} */
  [].__proto__ === Array.prototype;
} catch (r) {
  if (!r || typeof r != "object" || !("code" in r) || r.code !== "ERR_PROTO_ACCESS")
    throw r;
}
var Ir = !!Io && Zn && Zn(
  Object.prototype,
  /** @type {keyof typeof Object.prototype} */
  "__proto__"
), xo = Object, Qn = xo.getPrototypeOf, fc = Ir && typeof Ir.get == "function" ? lc([Ir.get]) : typeof Qn == "function" ? (
  /** @type {import('./get')} */
  function(e) {
    return Qn(e == null ? e : xo(e));
  }
) : !1, ei = To, ti = Oo, ri = fc, Tn = ei ? function(e) {
  return ei(e);
} : ti ? function(e) {
  if (!e || typeof e != "object" && typeof e != "function")
    throw new TypeError("getProto: not an object");
  return ti(e);
} : ri ? function(e) {
  return ri(e);
} : null, uc = Function.prototype.call, hc = Object.prototype.hasOwnProperty, dc = Lt, Fo = dc.call(uc, hc), te, pc = Ao, yc = Ia, gc = xa, wc = Fa, _c = Pa, yt = Ro, dt = Bt, mc = Ba, bc = La, Ec = ka, vc = Ma, Sc = Na, Ac = Da, Rc = ja, Tc = Ha, Po = Function, xr = function(r) {
  try {
    return Po('"use strict"; return (' + r + ").constructor;")();
  } catch {
  }
}, Ft = wt, Oc = gr, Fr = function() {
  throw new dt();
}, Cc = Ft ? function() {
  try {
    return arguments.callee, Fr;
  } catch {
    try {
      return Ft(arguments, "callee").get;
    } catch {
      return Fr;
    }
  }
}() : Fr, st = qa()(), ve = Tn, Ic = Oo, xc = To, Bo = An, kt = Sn, ct = {}, Fc = typeof Uint8Array > "u" || !ve ? te : ve(Uint8Array), Xe = {
  __proto__: null,
  "%AggregateError%": typeof AggregateError > "u" ? te : AggregateError,
  "%Array%": Array,
  "%ArrayBuffer%": typeof ArrayBuffer > "u" ? te : ArrayBuffer,
  "%ArrayIteratorPrototype%": st && ve ? ve([][Symbol.iterator]()) : te,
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
  "%Error%": yc,
  "%eval%": eval,
  // eslint-disable-line no-eval
  "%EvalError%": gc,
  "%Float16Array%": typeof Float16Array > "u" ? te : Float16Array,
  "%Float32Array%": typeof Float32Array > "u" ? te : Float32Array,
  "%Float64Array%": typeof Float64Array > "u" ? te : Float64Array,
  "%FinalizationRegistry%": typeof FinalizationRegistry > "u" ? te : FinalizationRegistry,
  "%Function%": Po,
  "%GeneratorFunction%": ct,
  "%Int8Array%": typeof Int8Array > "u" ? te : Int8Array,
  "%Int16Array%": typeof Int16Array > "u" ? te : Int16Array,
  "%Int32Array%": typeof Int32Array > "u" ? te : Int32Array,
  "%isFinite%": isFinite,
  "%isNaN%": isNaN,
  "%IteratorPrototype%": st && ve ? ve(ve([][Symbol.iterator]())) : te,
  "%JSON%": typeof JSON == "object" ? JSON : te,
  "%Map%": typeof Map > "u" ? te : Map,
  "%MapIteratorPrototype%": typeof Map > "u" || !st || !ve ? te : ve((/* @__PURE__ */ new Map())[Symbol.iterator]()),
  "%Math%": Math,
  "%Number%": Number,
  "%Object%": pc,
  "%Object.getOwnPropertyDescriptor%": Ft,
  "%parseFloat%": parseFloat,
  "%parseInt%": parseInt,
  "%Promise%": typeof Promise > "u" ? te : Promise,
  "%Proxy%": typeof Proxy > "u" ? te : Proxy,
  "%RangeError%": wc,
  "%ReferenceError%": _c,
  "%Reflect%": typeof Reflect > "u" ? te : Reflect,
  "%RegExp%": RegExp,
  "%Set%": typeof Set > "u" ? te : Set,
  "%SetIteratorPrototype%": typeof Set > "u" || !st || !ve ? te : ve((/* @__PURE__ */ new Set())[Symbol.iterator]()),
  "%SharedArrayBuffer%": typeof SharedArrayBuffer > "u" ? te : SharedArrayBuffer,
  "%String%": String,
  "%StringIteratorPrototype%": st && ve ? ve(""[Symbol.iterator]()) : te,
  "%Symbol%": st ? Symbol : te,
  "%SyntaxError%": yt,
  "%ThrowTypeError%": Cc,
  "%TypedArray%": Fc,
  "%TypeError%": dt,
  "%Uint8Array%": typeof Uint8Array > "u" ? te : Uint8Array,
  "%Uint8ClampedArray%": typeof Uint8ClampedArray > "u" ? te : Uint8ClampedArray,
  "%Uint16Array%": typeof Uint16Array > "u" ? te : Uint16Array,
  "%Uint32Array%": typeof Uint32Array > "u" ? te : Uint32Array,
  "%URIError%": mc,
  "%WeakMap%": typeof WeakMap > "u" ? te : WeakMap,
  "%WeakRef%": typeof WeakRef > "u" ? te : WeakRef,
  "%WeakSet%": typeof WeakSet > "u" ? te : WeakSet,
  "%Function.prototype.call%": kt,
  "%Function.prototype.apply%": Bo,
  "%Object.defineProperty%": Oc,
  "%Object.getPrototypeOf%": Ic,
  "%Math.abs%": bc,
  "%Math.floor%": Ec,
  "%Math.max%": vc,
  "%Math.min%": Sc,
  "%Math.pow%": Ac,
  "%Math.round%": Rc,
  "%Math.sign%": Tc,
  "%Reflect.getPrototypeOf%": xc
};
if (ve)
  try {
    null.error;
  } catch (r) {
    var Pc = ve(ve(r));
    Xe["%Error.prototype%"] = Pc;
  }
var Bc = function r(e) {
  var t;
  if (e === "%AsyncFunction%")
    t = xr("async function () {}");
  else if (e === "%GeneratorFunction%")
    t = xr("function* () {}");
  else if (e === "%AsyncGeneratorFunction%")
    t = xr("async function* () {}");
  else if (e === "%AsyncGenerator%") {
    var n = r("%AsyncGeneratorFunction%");
    n && (t = n.prototype);
  } else if (e === "%AsyncIteratorPrototype%") {
    var s = r("%AsyncGenerator%");
    s && ve && (t = ve(s.prototype));
  }
  return Xe[e] = t, t;
}, ni = {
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
}, Mt = Lt, ir = Fo, Lc = Mt.call(kt, Array.prototype.concat), kc = Mt.call(Bo, Array.prototype.splice), ii = Mt.call(kt, String.prototype.replace), or = Mt.call(kt, String.prototype.slice), Mc = Mt.call(kt, RegExp.prototype.exec), Nc = /[^%.[\]]+|\[(?:(-?\d+(?:\.\d+)?)|(["'])((?:(?!\2)[^\\]|\\.)*?)\2)\]|(?=(?:\.|\[\])(?:\.|\[\]|%$))/g, Dc = /\\(\\)?/g, jc = function(e) {
  var t = or(e, 0, 1), n = or(e, -1);
  if (t === "%" && n !== "%")
    throw new yt("invalid intrinsic syntax, expected closing `%`");
  if (n === "%" && t !== "%")
    throw new yt("invalid intrinsic syntax, expected opening `%`");
  var s = [];
  return ii(e, Nc, function(a, l, p, d) {
    s[s.length] = p ? ii(d, Dc, "$1") : l || a;
  }), s;
}, Uc = function(e, t) {
  var n = e, s;
  if (ir(ni, n) && (s = ni[n], n = "%" + s[0] + "%"), ir(Xe, n)) {
    var a = Xe[n];
    if (a === ct && (a = Bc(n)), typeof a > "u" && !t)
      throw new dt("intrinsic " + e + " exists, but is not available. Please file an issue!");
    return {
      alias: s,
      name: n,
      value: a
    };
  }
  throw new yt("intrinsic " + e + " does not exist!");
}, Lo = function(e, t) {
  if (typeof e != "string" || e.length === 0)
    throw new dt("intrinsic name must be a non-empty string");
  if (arguments.length > 1 && typeof t != "boolean")
    throw new dt('"allowMissing" argument must be a boolean');
  if (Mc(/^%?[^%]*%?$/, e) === null)
    throw new yt("`%` may not be present anywhere but at the beginning and end of the intrinsic name");
  var n = jc(e), s = n.length > 0 ? n[0] : "", a = Uc("%" + s + "%", t), l = a.name, p = a.value, d = !1, g = a.alias;
  g && (s = g[0], kc(n, Lc([0, 1], g)));
  for (var w = 1, v = !0; w < n.length; w += 1) {
    var O = n[w], U = or(O, 0, 1), x = or(O, -1);
    if ((U === '"' || U === "'" || U === "`" || x === '"' || x === "'" || x === "`") && U !== x)
      throw new yt("property names with quotes must have matching quotes");
    if ((O === "constructor" || !v) && (d = !0), s += "." + O, l = "%" + s + "%", ir(Xe, l))
      p = Xe[l];
    else if (p != null) {
      if (!(O in p)) {
        if (!t)
          throw new dt("base intrinsic for " + e + " exists, but the property is not available.");
        return;
      }
      if (Ft && w + 1 >= n.length) {
        var D = Ft(p, O);
        v = !!D, v && "get" in D && !("originalValue" in D.get) ? p = D.get : p = p[O];
      } else
        v = ir(p, O), p = p[O];
      v && !d && (Xe[l] = p);
    }
  }
  return p;
}, ko = Lo, Mo = Rn, $c = Mo([ko("%String.prototype.indexOf%")]), Nt = function(e, t) {
  var n = (
    /** @type {(this: unknown, ...args: unknown[]) => unknown} */
    ko(e, !!t)
  );
  return typeof n == "function" && $c(e, ".prototype.") > -1 ? Mo(
    /** @type {const} */
    [n]
  ) : n;
}, Hc = yr(), Wc = Nt, an = Wc("Object.prototype.toString"), wr = function(e) {
  return Hc && e && typeof e == "object" && Symbol.toStringTag in e ? !1 : an(e) === "[object Arguments]";
}, No = function(e) {
  return wr(e) ? !0 : e !== null && typeof e == "object" && "length" in e && typeof e.length == "number" && e.length >= 0 && an(e) !== "[object Array]" && "callee" in e && an(e.callee) === "[object Function]";
}, qc = function() {
  return wr(arguments);
}();
wr.isLegacyArguments = No;
var Gc = qc ? wr : No, oi = Nt, zc = yr(), Vc = Fo, Yc = wt, cn;
if (zc) {
  var Jc = oi("RegExp.prototype.exec"), si = {}, Pr = function() {
    throw si;
  }, ai = {
    toString: Pr,
    valueOf: Pr
  };
  typeof Symbol.toPrimitive == "symbol" && (ai[Symbol.toPrimitive] = Pr), cn = function(e) {
    if (!e || typeof e != "object")
      return !1;
    var t = (
      /** @type {NonNullable<typeof gOPD>} */
      Yc(
        /** @type {{ lastIndex?: unknown }} */
        e,
        "lastIndex"
      )
    ), n = t && Vc(t, "value");
    if (!n)
      return !1;
    try {
      Jc(
        e,
        /** @type {string} */
        /** @type {unknown} */
        ai
      );
    } catch (s) {
      return s === si;
    }
  };
} else {
  var Kc = oi("Object.prototype.toString"), Xc = "[object RegExp]";
  cn = function(e) {
    return !e || typeof e != "object" && typeof e != "function" ? !1 : Kc(e) === Xc;
  };
}
var Zc = cn, Qc = Nt, el = Zc, tl = Qc("RegExp.prototype.exec"), rl = Bt, nl = function(e) {
  if (!el(e))
    throw new rl("`regex` must be a RegExp");
  return function(n) {
    return tl(e, n) !== null;
  };
}, Br, ci;
function il() {
  if (ci) return Br;
  ci = 1;
  const r = (
    /** @type {GeneratorFunctionConstructor} */
    (function* () {
    }).constructor
  );
  return Br = () => r, Br;
}
var Do = Nt, ol = nl, sl = ol(/^\s*(?:function)?\*/), al = yr(), li = Tn, cl = Do("Object.prototype.toString"), ll = Do("Function.prototype.toString"), fl = il(), ul = function(e) {
  if (typeof e != "function")
    return !1;
  if (sl(ll(e)))
    return !0;
  if (!al) {
    var t = cl(e);
    return t === "[object GeneratorFunction]";
  }
  if (!li)
    return !1;
  var n = fl();
  return n && li(e) === n.prototype;
}, jo = Function.prototype.toString, ft = typeof Reflect == "object" && Reflect !== null && Reflect.apply, ln, Xt;
if (typeof ft == "function" && typeof Object.defineProperty == "function")
  try {
    ln = Object.defineProperty({}, "length", {
      get: function() {
        throw Xt;
      }
    }), Xt = {}, ft(function() {
      throw 42;
    }, null, ln);
  } catch (r) {
    r !== Xt && (ft = null);
  }
else
  ft = null;
var hl = /^\s*class\b/, fn = function(e) {
  try {
    var t = jo.call(e);
    return hl.test(t);
  } catch {
    return !1;
  }
}, Lr = function(e) {
  try {
    return fn(e) ? !1 : (jo.call(e), !0);
  } catch {
    return !1;
  }
}, Zt = Object.prototype.toString, dl = "[object Object]", pl = "[object Function]", yl = "[object GeneratorFunction]", gl = "[object HTMLAllCollection]", wl = "[object HTML document.all class]", _l = "[object HTMLCollection]", ml = typeof Symbol == "function" && !!Symbol.toStringTag, bl = !(0 in [,]), un = function() {
  return !1;
};
if (typeof document == "object") {
  var El = document.all;
  Zt.call(El) === Zt.call(document.all) && (un = function(e) {
    if ((bl || !e) && (typeof e > "u" || typeof e == "object"))
      try {
        var t = Zt.call(e);
        return (t === gl || t === wl || t === _l || t === dl) && e("") == null;
      } catch {
      }
    return !1;
  });
}
var vl = ft ? function(e) {
  if (un(e))
    return !0;
  if (!e || typeof e != "function" && typeof e != "object")
    return !1;
  try {
    ft(e, null, ln);
  } catch (t) {
    if (t !== Xt)
      return !1;
  }
  return !fn(e) && Lr(e);
} : function(e) {
  if (un(e))
    return !0;
  if (!e || typeof e != "function" && typeof e != "object")
    return !1;
  if (ml)
    return Lr(e);
  if (fn(e))
    return !1;
  var t = Zt.call(e);
  return t !== pl && t !== yl && !/^\[object HTML/.test(t) ? !1 : Lr(e);
}, Sl = vl, Al = Object.prototype.toString, Uo = Object.prototype.hasOwnProperty, Rl = function(e, t, n) {
  for (var s = 0, a = e.length; s < a; s++)
    Uo.call(e, s) && (n == null ? t(e[s], s, e) : t.call(n, e[s], s, e));
}, Tl = function(e, t, n) {
  for (var s = 0, a = e.length; s < a; s++)
    n == null ? t(e.charAt(s), s, e) : t.call(n, e.charAt(s), s, e);
}, Ol = function(e, t, n) {
  for (var s in e)
    Uo.call(e, s) && (n == null ? t(e[s], s, e) : t.call(n, e[s], s, e));
};
function Cl(r) {
  return Al.call(r) === "[object Array]";
}
var Il = function(e, t, n) {
  if (!Sl(t))
    throw new TypeError("iterator must be a function");
  var s;
  arguments.length >= 3 && (s = n), Cl(e) ? Rl(e, t, s) : typeof e == "string" ? Tl(e, t, s) : Ol(e, t, s);
}, xl = [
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
], kr = xl, Fl = typeof globalThis > "u" ? Oe : globalThis, Pl = function() {
  for (var e = [], t = 0; t < kr.length; t++)
    typeof Fl[kr[t]] == "function" && (e[e.length] = kr[t]);
  return e;
}, $o = { exports: {} }, fi = gr, Bl = Ro, at = Bt, ui = wt, Ll = function(e, t, n) {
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
  var s = arguments.length > 3 ? arguments[3] : null, a = arguments.length > 4 ? arguments[4] : null, l = arguments.length > 5 ? arguments[5] : null, p = arguments.length > 6 ? arguments[6] : !1, d = !!ui && ui(e, t);
  if (fi)
    fi(e, t, {
      configurable: l === null && d ? d.configurable : !l,
      enumerable: s === null && d ? d.enumerable : !s,
      value: n,
      writable: a === null && d ? d.writable : !a
    });
  else if (p || !s && !a && !l)
    e[t] = n;
  else
    throw new Bl("This environment does not support defining a property as non-configurable, non-writable, or non-enumerable.");
}, hn = gr, Ho = function() {
  return !!hn;
};
Ho.hasArrayLengthDefineBug = function() {
  if (!hn)
    return null;
  try {
    return hn([], "length", { value: 1 }).length !== 1;
  } catch {
    return !0;
  }
};
var kl = Ho, Ml = Lo, hi = Ll, Nl = kl(), di = wt, pi = Bt, Dl = Ml("%Math.floor%"), jl = function(e, t) {
  if (typeof e != "function")
    throw new pi("`fn` is not a function");
  if (typeof t != "number" || t < 0 || t > 4294967295 || Dl(t) !== t)
    throw new pi("`length` must be a positive 32-bit integer");
  var n = arguments.length > 2 && !!arguments[2], s = !0, a = !0;
  if ("length" in e && di) {
    var l = di(e, "length");
    l && !l.configurable && (s = !1), l && !l.writable && (a = !1);
  }
  return (s || a || !n) && (Nl ? hi(
    /** @type {Parameters<define>[0]} */
    e,
    "length",
    t,
    !0,
    !0
  ) : hi(
    /** @type {Parameters<define>[0]} */
    e,
    "length",
    t
  )), e;
}, Ul = Lt, $l = An, Hl = Co, Wl = function() {
  return Hl(Ul, $l, arguments);
};
(function(r) {
  var e = jl, t = gr, n = Rn, s = Wl;
  r.exports = function(l) {
    var p = n(arguments), d = 1 + l.length - (arguments.length - 1);
    return e(
      p,
      d > 0 ? d : 0,
      !0
    );
  }, t ? t(r.exports, "apply", { value: s }) : r.exports.apply = s;
})($o);
var ql = $o.exports, sr = Il, Gl = Pl, yi = ql, On = Nt, Qt = wt, Ht = Tn, zl = On("Object.prototype.toString"), Wo = yr(), gi = typeof globalThis > "u" ? Oe : globalThis, dn = Gl(), Cn = On("String.prototype.slice"), Vl = On("Array.prototype.indexOf", !0) || function(e, t) {
  for (var n = 0; n < e.length; n += 1)
    if (e[n] === t)
      return n;
  return -1;
}, ar = { __proto__: null };
Wo && Qt && Ht ? sr(dn, function(r) {
  var e = new gi[r]();
  if (Symbol.toStringTag in e && Ht) {
    var t = Ht(e), n = Qt(t, Symbol.toStringTag);
    if (!n && t) {
      var s = Ht(t);
      n = Qt(s, Symbol.toStringTag);
    }
    if (n && n.get) {
      var a = yi(n.get);
      ar[
        /** @type {`$${TypedArrayName}`} */
        "$" + r
      ] = a;
    }
  }
}) : sr(dn, function(r) {
  var e = new gi[r](), t = e.slice || e.set;
  if (t) {
    var n = (
      /** @type {typeof BoundSlice | typeof BoundSet} */
      // @ts-expect-error TODO FIXME
      yi(t)
    );
    ar[
      /** @type {`$${TypedArrayName}`} */
      "$" + r
    ] = n;
  }
});
function Yl(r) {
  var e = !1;
  return sr(
    /** @type {Record<`$${TypedArrayName}`, Getter>} */
    ar,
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
function Jl(r) {
  var e = !1;
  return sr(
    /** @type {Record<`$${TypedArrayName}`, Getter>} */
    ar,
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
function Kl(r) {
  return Vl(dn, r) > -1;
}
function Xl(r) {
  if (!r || typeof r != "object")
    return !1;
  if (!Wo) {
    var e = Cn(zl(r), 8, -1);
    return Kl(e) ? e : e !== "Object" ? !1 : Jl(r);
  }
  return Qt ? Yl(r) : null;
}
var qo = Xl, Zl = qo, Ql = function(e) {
  return !!Zl(e);
};
(function(r) {
  var e = Gc, t = ul, n = qo, s = Ql;
  function a(M) {
    return M.call.bind(M);
  }
  var l = typeof BigInt < "u", p = typeof Symbol < "u", d = a(Object.prototype.toString), g = a(Number.prototype.valueOf), w = a(String.prototype.valueOf), v = a(Boolean.prototype.valueOf);
  if (l)
    var O = a(BigInt.prototype.valueOf);
  if (p)
    var U = a(Symbol.prototype.valueOf);
  function x(M, et) {
    if (typeof M != "object")
      return !1;
    try {
      return et(M), !0;
    } catch {
      return !1;
    }
  }
  r.isArgumentsObject = e, r.isGeneratorFunction = t, r.isTypedArray = s;
  function D(M) {
    return typeof Promise < "u" && M instanceof Promise || M !== null && typeof M == "object" && typeof M.then == "function" && typeof M.catch == "function";
  }
  r.isPromise = D;
  function N(M) {
    return typeof ArrayBuffer < "u" && ArrayBuffer.isView ? ArrayBuffer.isView(M) : s(M) || B(M);
  }
  r.isArrayBufferView = N;
  function y(M) {
    return n(M) === "Uint8Array";
  }
  r.isUint8Array = y;
  function E(M) {
    return n(M) === "Uint8ClampedArray";
  }
  r.isUint8ClampedArray = E;
  function R(M) {
    return n(M) === "Uint16Array";
  }
  r.isUint16Array = R;
  function I(M) {
    return n(M) === "Uint32Array";
  }
  r.isUint32Array = I;
  function S(M) {
    return n(M) === "Int8Array";
  }
  r.isInt8Array = S;
  function $(M) {
    return n(M) === "Int16Array";
  }
  r.isInt16Array = $;
  function F(M) {
    return n(M) === "Int32Array";
  }
  r.isInt32Array = F;
  function k(M) {
    return n(M) === "Float32Array";
  }
  r.isFloat32Array = k;
  function W(M) {
    return n(M) === "Float64Array";
  }
  r.isFloat64Array = W;
  function J(M) {
    return n(M) === "BigInt64Array";
  }
  r.isBigInt64Array = J;
  function X(M) {
    return n(M) === "BigUint64Array";
  }
  r.isBigUint64Array = X;
  function A(M) {
    return d(M) === "[object Map]";
  }
  A.working = typeof Map < "u" && A(/* @__PURE__ */ new Map());
  function ne(M) {
    return typeof Map > "u" ? !1 : A.working ? A(M) : M instanceof Map;
  }
  r.isMap = ne;
  function ie(M) {
    return d(M) === "[object Set]";
  }
  ie.working = typeof Set < "u" && ie(/* @__PURE__ */ new Set());
  function ce(M) {
    return typeof Set > "u" ? !1 : ie.working ? ie(M) : M instanceof Set;
  }
  r.isSet = ce;
  function fe(M) {
    return d(M) === "[object WeakMap]";
  }
  fe.working = typeof WeakMap < "u" && fe(/* @__PURE__ */ new WeakMap());
  function pe(M) {
    return typeof WeakMap > "u" ? !1 : fe.working ? fe(M) : M instanceof WeakMap;
  }
  r.isWeakMap = pe;
  function ue(M) {
    return d(M) === "[object WeakSet]";
  }
  ue.working = typeof WeakSet < "u" && ue(/* @__PURE__ */ new WeakSet());
  function he(M) {
    return ue(M);
  }
  r.isWeakSet = he;
  function be(M) {
    return d(M) === "[object ArrayBuffer]";
  }
  be.working = typeof ArrayBuffer < "u" && be(new ArrayBuffer());
  function Ce(M) {
    return typeof ArrayBuffer > "u" ? !1 : be.working ? be(M) : M instanceof ArrayBuffer;
  }
  r.isArrayBuffer = Ce;
  function T(M) {
    return d(M) === "[object DataView]";
  }
  T.working = typeof ArrayBuffer < "u" && typeof DataView < "u" && T(new DataView(new ArrayBuffer(1), 0, 1));
  function B(M) {
    return typeof DataView > "u" ? !1 : T.working ? T(M) : M instanceof DataView;
  }
  r.isDataView = B;
  var H = typeof SharedArrayBuffer < "u" ? SharedArrayBuffer : void 0;
  function K(M) {
    return d(M) === "[object SharedArrayBuffer]";
  }
  function m(M) {
    return typeof H > "u" ? !1 : (typeof K.working > "u" && (K.working = K(new H())), K.working ? K(M) : M instanceof H);
  }
  r.isSharedArrayBuffer = m;
  function b(M) {
    return d(M) === "[object AsyncFunction]";
  }
  r.isAsyncFunction = b;
  function P(M) {
    return d(M) === "[object Map Iterator]";
  }
  r.isMapIterator = P;
  function q(M) {
    return d(M) === "[object Set Iterator]";
  }
  r.isSetIterator = q;
  function Y(M) {
    return d(M) === "[object Generator]";
  }
  r.isGeneratorObject = Y;
  function f(M) {
    return d(M) === "[object WebAssembly.Module]";
  }
  r.isWebAssemblyCompiledModule = f;
  function h(M) {
    return x(M, g);
  }
  r.isNumberObject = h;
  function j(M) {
    return x(M, w);
  }
  r.isStringObject = j;
  function z(M) {
    return x(M, v);
  }
  r.isBooleanObject = z;
  function se(M) {
    return l && x(M, O);
  }
  r.isBigIntObject = se;
  function Z(M) {
    return p && x(M, U);
  }
  r.isSymbolObject = Z;
  function ae(M) {
    return h(M) || j(M) || z(M) || se(M) || Z(M);
  }
  r.isBoxedPrimitive = ae;
  function Ie(M) {
    return typeof Uint8Array < "u" && (Ce(M) || m(M));
  }
  r.isAnyArrayBuffer = Ie, ["isProxy", "isExternal", "isModuleNamespaceObject"].forEach(function(M) {
    Object.defineProperty(r, M, {
      enumerable: !1,
      value: function() {
        throw new Error(M + " is not supported in userland");
      }
    });
  });
})(vo);
var ef = function(e) {
  return e && typeof e == "object" && typeof e.copy == "function" && typeof e.fill == "function" && typeof e.readUInt8 == "function";
}, pn = { exports: {} };
typeof Object.create == "function" ? pn.exports = function(e, t) {
  t && (e.super_ = t, e.prototype = Object.create(t.prototype, {
    constructor: {
      value: e,
      enumerable: !1,
      writable: !0,
      configurable: !0
    }
  }));
} : pn.exports = function(e, t) {
  if (t) {
    e.super_ = t;
    var n = function() {
    };
    n.prototype = t.prototype, e.prototype = new n(), e.prototype.constructor = e;
  }
};
var _t = pn.exports;
(function(r) {
  var e = Object.getOwnPropertyDescriptors || function(B) {
    for (var H = Object.keys(B), K = {}, m = 0; m < H.length; m++)
      K[H[m]] = Object.getOwnPropertyDescriptor(B, H[m]);
    return K;
  }, t = /%[sdj%]/g;
  r.format = function(T) {
    if (!S(T)) {
      for (var B = [], H = 0; H < arguments.length; H++)
        B.push(l(arguments[H]));
      return B.join(" ");
    }
    for (var H = 1, K = arguments, m = K.length, b = String(T).replace(t, function(q) {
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
    }), P = K[H]; H < m; P = K[++H])
      E(P) || !W(P) ? b += " " + P : b += " " + l(P);
    return b;
  }, r.deprecate = function(T, B) {
    if (typeof Q < "u" && Q.noDeprecation === !0)
      return T;
    if (typeof Q > "u")
      return function() {
        return r.deprecate(T, B).apply(this, arguments);
      };
    var H = !1;
    function K() {
      if (!H) {
        if (Q.throwDeprecation)
          throw new Error(B);
        Q.traceDeprecation ? console.trace(B) : console.error(B), H = !0;
      }
      return T.apply(this, arguments);
    }
    return K;
  };
  var n = {}, s = /^$/;
  if (Q.env.NODE_DEBUG) {
    var a = Q.env.NODE_DEBUG;
    a = a.replace(/[|\\{}()[\]^$+?.]/g, "\\$&").replace(/\*/g, ".*").replace(/,/g, "$|^").toUpperCase(), s = new RegExp("^" + a + "$", "i");
  }
  r.debuglog = function(T) {
    if (T = T.toUpperCase(), !n[T])
      if (s.test(T)) {
        var B = Q.pid;
        n[T] = function() {
          var H = r.format.apply(r, arguments);
          console.error("%s %d: %s", T, B, H);
        };
      } else
        n[T] = function() {
        };
    return n[T];
  };
  function l(T, B) {
    var H = {
      seen: [],
      stylize: d
    };
    return arguments.length >= 3 && (H.depth = arguments[2]), arguments.length >= 4 && (H.colors = arguments[3]), y(B) ? H.showHidden = B : B && r._extend(H, B), F(H.showHidden) && (H.showHidden = !1), F(H.depth) && (H.depth = 2), F(H.colors) && (H.colors = !1), F(H.customInspect) && (H.customInspect = !0), H.colors && (H.stylize = p), w(H, T, H.depth);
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
  function p(T, B) {
    var H = l.styles[B];
    return H ? "\x1B[" + l.colors[H][0] + "m" + T + "\x1B[" + l.colors[H][1] + "m" : T;
  }
  function d(T, B) {
    return T;
  }
  function g(T) {
    var B = {};
    return T.forEach(function(H, K) {
      B[H] = !0;
    }), B;
  }
  function w(T, B, H) {
    if (T.customInspect && B && A(B.inspect) && // Filter out the util module, it's inspect function is special
    B.inspect !== r.inspect && // Also filter out any prototype objects using the circular check.
    !(B.constructor && B.constructor.prototype === B)) {
      var K = B.inspect(H, T);
      return S(K) || (K = w(T, K, H)), K;
    }
    var m = v(T, B);
    if (m)
      return m;
    var b = Object.keys(B), P = g(b);
    if (T.showHidden && (b = Object.getOwnPropertyNames(B)), X(B) && (b.indexOf("message") >= 0 || b.indexOf("description") >= 0))
      return O(B);
    if (b.length === 0) {
      if (A(B)) {
        var q = B.name ? ": " + B.name : "";
        return T.stylize("[Function" + q + "]", "special");
      }
      if (k(B))
        return T.stylize(RegExp.prototype.toString.call(B), "regexp");
      if (J(B))
        return T.stylize(Date.prototype.toString.call(B), "date");
      if (X(B))
        return O(B);
    }
    var Y = "", f = !1, h = ["{", "}"];
    if (N(B) && (f = !0, h = ["[", "]"]), A(B)) {
      var j = B.name ? ": " + B.name : "";
      Y = " [Function" + j + "]";
    }
    if (k(B) && (Y = " " + RegExp.prototype.toString.call(B)), J(B) && (Y = " " + Date.prototype.toUTCString.call(B)), X(B) && (Y = " " + O(B)), b.length === 0 && (!f || B.length == 0))
      return h[0] + Y + h[1];
    if (H < 0)
      return k(B) ? T.stylize(RegExp.prototype.toString.call(B), "regexp") : T.stylize("[Object]", "special");
    T.seen.push(B);
    var z;
    return f ? z = U(T, B, H, P, b) : z = b.map(function(se) {
      return x(T, B, H, P, se, f);
    }), T.seen.pop(), D(z, Y, h);
  }
  function v(T, B) {
    if (F(B))
      return T.stylize("undefined", "undefined");
    if (S(B)) {
      var H = "'" + JSON.stringify(B).replace(/^"|"$/g, "").replace(/'/g, "\\'").replace(/\\"/g, '"') + "'";
      return T.stylize(H, "string");
    }
    if (I(B))
      return T.stylize("" + B, "number");
    if (y(B))
      return T.stylize("" + B, "boolean");
    if (E(B))
      return T.stylize("null", "null");
  }
  function O(T) {
    return "[" + Error.prototype.toString.call(T) + "]";
  }
  function U(T, B, H, K, m) {
    for (var b = [], P = 0, q = B.length; P < q; ++P)
      ue(B, String(P)) ? b.push(x(
        T,
        B,
        H,
        K,
        String(P),
        !0
      )) : b.push("");
    return m.forEach(function(Y) {
      Y.match(/^\d+$/) || b.push(x(
        T,
        B,
        H,
        K,
        Y,
        !0
      ));
    }), b;
  }
  function x(T, B, H, K, m, b) {
    var P, q, Y;
    if (Y = Object.getOwnPropertyDescriptor(B, m) || { value: B[m] }, Y.get ? Y.set ? q = T.stylize("[Getter/Setter]", "special") : q = T.stylize("[Getter]", "special") : Y.set && (q = T.stylize("[Setter]", "special")), ue(K, m) || (P = "[" + m + "]"), q || (T.seen.indexOf(Y.value) < 0 ? (E(H) ? q = w(T, Y.value, null) : q = w(T, Y.value, H - 1), q.indexOf(`
`) > -1 && (b ? q = q.split(`
`).map(function(f) {
      return "  " + f;
    }).join(`
`).slice(2) : q = `
` + q.split(`
`).map(function(f) {
      return "   " + f;
    }).join(`
`))) : q = T.stylize("[Circular]", "special")), F(P)) {
      if (b && m.match(/^\d+$/))
        return q;
      P = JSON.stringify("" + m), P.match(/^"([a-zA-Z_][a-zA-Z_0-9]*)"$/) ? (P = P.slice(1, -1), P = T.stylize(P, "name")) : (P = P.replace(/'/g, "\\'").replace(/\\"/g, '"').replace(/(^"|"$)/g, "'"), P = T.stylize(P, "string"));
    }
    return P + ": " + q;
  }
  function D(T, B, H) {
    var K = T.reduce(function(m, b) {
      return b.indexOf(`
`) >= 0, m + b.replace(/\u001b\[\d\d?m/g, "").length + 1;
    }, 0);
    return K > 60 ? H[0] + (B === "" ? "" : B + `
 `) + " " + T.join(`,
  `) + " " + H[1] : H[0] + B + " " + T.join(", ") + " " + H[1];
  }
  r.types = vo;
  function N(T) {
    return Array.isArray(T);
  }
  r.isArray = N;
  function y(T) {
    return typeof T == "boolean";
  }
  r.isBoolean = y;
  function E(T) {
    return T === null;
  }
  r.isNull = E;
  function R(T) {
    return T == null;
  }
  r.isNullOrUndefined = R;
  function I(T) {
    return typeof T == "number";
  }
  r.isNumber = I;
  function S(T) {
    return typeof T == "string";
  }
  r.isString = S;
  function $(T) {
    return typeof T == "symbol";
  }
  r.isSymbol = $;
  function F(T) {
    return T === void 0;
  }
  r.isUndefined = F;
  function k(T) {
    return W(T) && ie(T) === "[object RegExp]";
  }
  r.isRegExp = k, r.types.isRegExp = k;
  function W(T) {
    return typeof T == "object" && T !== null;
  }
  r.isObject = W;
  function J(T) {
    return W(T) && ie(T) === "[object Date]";
  }
  r.isDate = J, r.types.isDate = J;
  function X(T) {
    return W(T) && (ie(T) === "[object Error]" || T instanceof Error);
  }
  r.isError = X, r.types.isNativeError = X;
  function A(T) {
    return typeof T == "function";
  }
  r.isFunction = A;
  function ne(T) {
    return T === null || typeof T == "boolean" || typeof T == "number" || typeof T == "string" || typeof T == "symbol" || // ES6 symbol
    typeof T > "u";
  }
  r.isPrimitive = ne, r.isBuffer = ef;
  function ie(T) {
    return Object.prototype.toString.call(T);
  }
  function ce(T) {
    return T < 10 ? "0" + T.toString(10) : T.toString(10);
  }
  var fe = [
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
  function pe() {
    var T = /* @__PURE__ */ new Date(), B = [
      ce(T.getHours()),
      ce(T.getMinutes()),
      ce(T.getSeconds())
    ].join(":");
    return [T.getDate(), fe[T.getMonth()], B].join(" ");
  }
  r.log = function() {
    console.log("%s - %s", pe(), r.format.apply(r, arguments));
  }, r.inherits = _t, r._extend = function(T, B) {
    if (!B || !W(B)) return T;
    for (var H = Object.keys(B), K = H.length; K--; )
      T[H[K]] = B[H[K]];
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
      var H = B[he];
      if (typeof H != "function")
        throw new TypeError('The "util.promisify.custom" argument must be of type Function');
      return Object.defineProperty(H, he, {
        value: H,
        enumerable: !1,
        writable: !1,
        configurable: !0
      }), H;
    }
    function H() {
      for (var K, m, b = new Promise(function(Y, f) {
        K = Y, m = f;
      }), P = [], q = 0; q < arguments.length; q++)
        P.push(arguments[q]);
      P.push(function(Y, f) {
        Y ? m(Y) : K(f);
      });
      try {
        B.apply(this, P);
      } catch (Y) {
        m(Y);
      }
      return b;
    }
    return Object.setPrototypeOf(H, Object.getPrototypeOf(B)), he && Object.defineProperty(H, he, {
      value: H,
      enumerable: !1,
      writable: !1,
      configurable: !0
    }), Object.defineProperties(
      H,
      e(B)
    );
  }, r.promisify.custom = he;
  function be(T, B) {
    if (!T) {
      var H = new Error("Promise was rejected with a falsy value");
      H.reason = T, T = H;
    }
    return B(T);
  }
  function Ce(T) {
    if (typeof T != "function")
      throw new TypeError('The "original" argument must be of type Function');
    function B() {
      for (var H = [], K = 0; K < arguments.length; K++)
        H.push(arguments[K]);
      var m = H.pop();
      if (typeof m != "function")
        throw new TypeError("The last argument must be of type Function");
      var b = this, P = function() {
        return m.apply(b, arguments);
      };
      T.apply(this, H).then(
        function(q) {
          Q.nextTick(P.bind(null, null, q));
        },
        function(q) {
          Q.nextTick(be.bind(null, q, P));
        }
      );
    }
    return Object.setPrototypeOf(B, Object.getPrototypeOf(T)), Object.defineProperties(
      B,
      e(T)
    ), B;
  }
  r.callbackify = Ce;
})(vn);
var Mr, wi;
function tf() {
  if (wi) return Mr;
  wi = 1;
  function r(x, D) {
    var N = Object.keys(x);
    if (Object.getOwnPropertySymbols) {
      var y = Object.getOwnPropertySymbols(x);
      D && (y = y.filter(function(E) {
        return Object.getOwnPropertyDescriptor(x, E).enumerable;
      })), N.push.apply(N, y);
    }
    return N;
  }
  function e(x) {
    for (var D = 1; D < arguments.length; D++) {
      var N = arguments[D] != null ? arguments[D] : {};
      D % 2 ? r(Object(N), !0).forEach(function(y) {
        t(x, y, N[y]);
      }) : Object.getOwnPropertyDescriptors ? Object.defineProperties(x, Object.getOwnPropertyDescriptors(N)) : r(Object(N)).forEach(function(y) {
        Object.defineProperty(x, y, Object.getOwnPropertyDescriptor(N, y));
      });
    }
    return x;
  }
  function t(x, D, N) {
    return D = l(D), D in x ? Object.defineProperty(x, D, { value: N, enumerable: !0, configurable: !0, writable: !0 }) : x[D] = N, x;
  }
  function n(x, D) {
    if (!(x instanceof D))
      throw new TypeError("Cannot call a class as a function");
  }
  function s(x, D) {
    for (var N = 0; N < D.length; N++) {
      var y = D[N];
      y.enumerable = y.enumerable || !1, y.configurable = !0, "value" in y && (y.writable = !0), Object.defineProperty(x, l(y.key), y);
    }
  }
  function a(x, D, N) {
    return D && s(x.prototype, D), Object.defineProperty(x, "prototype", { writable: !1 }), x;
  }
  function l(x) {
    var D = p(x, "string");
    return typeof D == "symbol" ? D : String(D);
  }
  function p(x, D) {
    if (typeof x != "object" || x === null) return x;
    var N = x[Symbol.toPrimitive];
    if (N !== void 0) {
      var y = N.call(x, D);
      if (typeof y != "object") return y;
      throw new TypeError("@@toPrimitive must return a primitive value.");
    }
    return String(x);
  }
  var d = Ze, g = d.Buffer, w = vn, v = w.inspect, O = v && v.custom || "inspect";
  function U(x, D, N) {
    g.prototype.copy.call(x, D, N);
  }
  return Mr = /* @__PURE__ */ function() {
    function x() {
      n(this, x), this.head = null, this.tail = null, this.length = 0;
    }
    return a(x, [{
      key: "push",
      value: function(N) {
        var y = {
          data: N,
          next: null
        };
        this.length > 0 ? this.tail.next = y : this.head = y, this.tail = y, ++this.length;
      }
    }, {
      key: "unshift",
      value: function(N) {
        var y = {
          data: N,
          next: this.head
        };
        this.length === 0 && (this.tail = y), this.head = y, ++this.length;
      }
    }, {
      key: "shift",
      value: function() {
        if (this.length !== 0) {
          var N = this.head.data;
          return this.length === 1 ? this.head = this.tail = null : this.head = this.head.next, --this.length, N;
        }
      }
    }, {
      key: "clear",
      value: function() {
        this.head = this.tail = null, this.length = 0;
      }
    }, {
      key: "join",
      value: function(N) {
        if (this.length === 0) return "";
        for (var y = this.head, E = "" + y.data; y = y.next; ) E += N + y.data;
        return E;
      }
    }, {
      key: "concat",
      value: function(N) {
        if (this.length === 0) return g.alloc(0);
        for (var y = g.allocUnsafe(N >>> 0), E = this.head, R = 0; E; )
          U(E.data, y, R), R += E.data.length, E = E.next;
        return y;
      }
      // Consumes a specified amount of bytes or characters from the buffered data.
    }, {
      key: "consume",
      value: function(N, y) {
        var E;
        return N < this.head.data.length ? (E = this.head.data.slice(0, N), this.head.data = this.head.data.slice(N)) : N === this.head.data.length ? E = this.shift() : E = y ? this._getString(N) : this._getBuffer(N), E;
      }
    }, {
      key: "first",
      value: function() {
        return this.head.data;
      }
      // Consumes a specified amount of characters from the buffered data.
    }, {
      key: "_getString",
      value: function(N) {
        var y = this.head, E = 1, R = y.data;
        for (N -= R.length; y = y.next; ) {
          var I = y.data, S = N > I.length ? I.length : N;
          if (S === I.length ? R += I : R += I.slice(0, N), N -= S, N === 0) {
            S === I.length ? (++E, y.next ? this.head = y.next : this.head = this.tail = null) : (this.head = y, y.data = I.slice(S));
            break;
          }
          ++E;
        }
        return this.length -= E, R;
      }
      // Consumes a specified amount of bytes from the buffered data.
    }, {
      key: "_getBuffer",
      value: function(N) {
        var y = g.allocUnsafe(N), E = this.head, R = 1;
        for (E.data.copy(y), N -= E.data.length; E = E.next; ) {
          var I = E.data, S = N > I.length ? I.length : N;
          if (I.copy(y, y.length - N, 0, S), N -= S, N === 0) {
            S === I.length ? (++R, E.next ? this.head = E.next : this.head = this.tail = null) : (this.head = E, E.data = I.slice(S));
            break;
          }
          ++R;
        }
        return this.length -= R, y;
      }
      // Make sure the linked list only shows the minimal necessary information.
    }, {
      key: O,
      value: function(N, y) {
        return v(this, e(e({}, y), {}, {
          // Only inspect one level.
          depth: 0,
          // It should not recurse.
          customInspect: !1
        }));
      }
    }]), x;
  }(), Mr;
}
function rf(r, e) {
  var t = this, n = this._readableState && this._readableState.destroyed, s = this._writableState && this._writableState.destroyed;
  return n || s ? (e ? e(r) : r && (this._writableState ? this._writableState.errorEmitted || (this._writableState.errorEmitted = !0, Q.nextTick(yn, this, r)) : Q.nextTick(yn, this, r)), this) : (this._readableState && (this._readableState.destroyed = !0), this._writableState && (this._writableState.destroyed = !0), this._destroy(r || null, function(a) {
    !e && a ? t._writableState ? t._writableState.errorEmitted ? Q.nextTick(er, t) : (t._writableState.errorEmitted = !0, Q.nextTick(_i, t, a)) : Q.nextTick(_i, t, a) : e ? (Q.nextTick(er, t), e(a)) : Q.nextTick(er, t);
  }), this);
}
function _i(r, e) {
  yn(r, e), er(r);
}
function er(r) {
  r._writableState && !r._writableState.emitClose || r._readableState && !r._readableState.emitClose || r.emit("close");
}
function nf() {
  this._readableState && (this._readableState.destroyed = !1, this._readableState.reading = !1, this._readableState.ended = !1, this._readableState.endEmitted = !1), this._writableState && (this._writableState.destroyed = !1, this._writableState.ended = !1, this._writableState.ending = !1, this._writableState.finalCalled = !1, this._writableState.prefinished = !1, this._writableState.finished = !1, this._writableState.errorEmitted = !1);
}
function yn(r, e) {
  r.emit("error", e);
}
function of(r, e) {
  var t = r._readableState, n = r._writableState;
  t && t.autoDestroy || n && n.autoDestroy ? r.destroy(e) : r.emit("error", e);
}
var Go = {
  destroy: rf,
  undestroy: nf,
  errorOrDestroy: of
}, Qe = {};
function sf(r, e) {
  r.prototype = Object.create(e.prototype), r.prototype.constructor = r, r.__proto__ = e;
}
var zo = {};
function Re(r, e, t) {
  t || (t = Error);
  function n(a, l, p) {
    return typeof e == "string" ? e : e(a, l, p);
  }
  var s = /* @__PURE__ */ function(a) {
    sf(l, a);
    function l(p, d, g) {
      return a.call(this, n(p, d, g)) || this;
    }
    return l;
  }(t);
  s.prototype.name = t.name, s.prototype.code = r, zo[r] = s;
}
function mi(r, e) {
  if (Array.isArray(r)) {
    var t = r.length;
    return r = r.map(function(n) {
      return String(n);
    }), t > 2 ? "one of ".concat(e, " ").concat(r.slice(0, t - 1).join(", "), ", or ") + r[t - 1] : t === 2 ? "one of ".concat(e, " ").concat(r[0], " or ").concat(r[1]) : "of ".concat(e, " ").concat(r[0]);
  } else
    return "of ".concat(e, " ").concat(String(r));
}
function af(r, e, t) {
  return r.substr(0, e.length) === e;
}
function cf(r, e, t) {
  return (t === void 0 || t > r.length) && (t = r.length), r.substring(t - e.length, t) === e;
}
function lf(r, e, t) {
  return typeof t != "number" && (t = 0), t + e.length > r.length ? !1 : r.indexOf(e, t) !== -1;
}
Re("ERR_INVALID_OPT_VALUE", function(r, e) {
  return 'The value "' + e + '" is invalid for option "' + r + '"';
}, TypeError);
Re("ERR_INVALID_ARG_TYPE", function(r, e, t) {
  var n;
  typeof e == "string" && af(e, "not ") ? (n = "must not be", e = e.replace(/^not /, "")) : n = "must be";
  var s;
  if (cf(r, " argument"))
    s = "The ".concat(r, " ").concat(n, " ").concat(mi(e, "type"));
  else {
    var a = lf(r, ".") ? "property" : "argument";
    s = 'The "'.concat(r, '" ').concat(a, " ").concat(n, " ").concat(mi(e, "type"));
  }
  return s += ". Received type ".concat(typeof t), s;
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
Qe.codes = zo;
var ff = Qe.codes.ERR_INVALID_OPT_VALUE;
function uf(r, e, t) {
  return r.highWaterMark != null ? r.highWaterMark : e ? r[t] : null;
}
function hf(r, e, t, n) {
  var s = uf(e, n, t);
  if (s != null) {
    if (!(isFinite(s) && Math.floor(s) === s) || s < 0) {
      var a = n ? t : "highWaterMark";
      throw new ff(a, s);
    }
    return Math.floor(s);
  }
  return r.objectMode ? 16 : 16 * 1024;
}
var Vo = {
  getHighWaterMark: hf
}, df = pf;
function pf(r, e) {
  if (Nr("noDeprecation"))
    return r;
  var t = !1;
  function n() {
    if (!t) {
      if (Nr("throwDeprecation"))
        throw new Error(e);
      Nr("traceDeprecation") ? console.trace(e) : console.warn(e), t = !0;
    }
    return r.apply(this, arguments);
  }
  return n;
}
function Nr(r) {
  try {
    if (!Oe.localStorage) return !1;
  } catch {
    return !1;
  }
  var e = Oe.localStorage[r];
  return e == null ? !1 : String(e).toLowerCase() === "true";
}
var Dr, bi;
function Yo() {
  if (bi) return Dr;
  bi = 1, Dr = k;
  function r(m) {
    var b = this;
    this.next = null, this.entry = null, this.finish = function() {
      K(b, m);
    };
  }
  var e;
  k.WritableState = $;
  var t = {
    deprecate: df
  }, n = Eo, s = Ze.Buffer, a = (typeof Oe < "u" ? Oe : typeof window < "u" ? window : typeof self < "u" ? self : {}).Uint8Array || function() {
  };
  function l(m) {
    return s.from(m);
  }
  function p(m) {
    return s.isBuffer(m) || m instanceof a;
  }
  var d = Go, g = Vo, w = g.getHighWaterMark, v = Qe.codes, O = v.ERR_INVALID_ARG_TYPE, U = v.ERR_METHOD_NOT_IMPLEMENTED, x = v.ERR_MULTIPLE_CALLBACK, D = v.ERR_STREAM_CANNOT_PIPE, N = v.ERR_STREAM_DESTROYED, y = v.ERR_STREAM_NULL_VALUES, E = v.ERR_STREAM_WRITE_AFTER_END, R = v.ERR_UNKNOWN_ENCODING, I = d.errorOrDestroy;
  _t(k, n);
  function S() {
  }
  function $(m, b, P) {
    e = e || gt(), m = m || {}, typeof P != "boolean" && (P = b instanceof e), this.objectMode = !!m.objectMode, P && (this.objectMode = this.objectMode || !!m.writableObjectMode), this.highWaterMark = w(this, m, "writableHighWaterMark", P), this.finalCalled = !1, this.needDrain = !1, this.ending = !1, this.ended = !1, this.finished = !1, this.destroyed = !1;
    var q = m.decodeStrings === !1;
    this.decodeStrings = !q, this.defaultEncoding = m.defaultEncoding || "utf8", this.length = 0, this.writing = !1, this.corked = 0, this.sync = !0, this.bufferProcessing = !1, this.onwrite = function(Y) {
      fe(b, Y);
    }, this.writecb = null, this.writelen = 0, this.bufferedRequest = null, this.lastBufferedRequest = null, this.pendingcb = 0, this.prefinished = !1, this.errorEmitted = !1, this.emitClose = m.emitClose !== !1, this.autoDestroy = !!m.autoDestroy, this.bufferedRequestCount = 0, this.corkedRequestsFree = new r(this);
  }
  $.prototype.getBuffer = function() {
    for (var b = this.bufferedRequest, P = []; b; )
      P.push(b), b = b.next;
    return P;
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
  var F;
  typeof Symbol == "function" && Symbol.hasInstance && typeof Function.prototype[Symbol.hasInstance] == "function" ? (F = Function.prototype[Symbol.hasInstance], Object.defineProperty(k, Symbol.hasInstance, {
    value: function(b) {
      return F.call(this, b) ? !0 : this !== k ? !1 : b && b._writableState instanceof $;
    }
  })) : F = function(b) {
    return b instanceof this;
  };
  function k(m) {
    e = e || gt();
    var b = this instanceof e;
    if (!b && !F.call(k, this)) return new k(m);
    this._writableState = new $(m, this, b), this.writable = !0, m && (typeof m.write == "function" && (this._write = m.write), typeof m.writev == "function" && (this._writev = m.writev), typeof m.destroy == "function" && (this._destroy = m.destroy), typeof m.final == "function" && (this._final = m.final)), n.call(this);
  }
  k.prototype.pipe = function() {
    I(this, new D());
  };
  function W(m, b) {
    var P = new E();
    I(m, P), Q.nextTick(b, P);
  }
  function J(m, b, P, q) {
    var Y;
    return P === null ? Y = new y() : typeof P != "string" && !b.objectMode && (Y = new O("chunk", ["string", "Buffer"], P)), Y ? (I(m, Y), Q.nextTick(q, Y), !1) : !0;
  }
  k.prototype.write = function(m, b, P) {
    var q = this._writableState, Y = !1, f = !q.objectMode && p(m);
    return f && !s.isBuffer(m) && (m = l(m)), typeof b == "function" && (P = b, b = null), f ? b = "buffer" : b || (b = q.defaultEncoding), typeof P != "function" && (P = S), q.ending ? W(this, P) : (f || J(this, q, m, P)) && (q.pendingcb++, Y = A(this, q, f, m, b, P)), Y;
  }, k.prototype.cork = function() {
    this._writableState.corked++;
  }, k.prototype.uncork = function() {
    var m = this._writableState;
    m.corked && (m.corked--, !m.writing && !m.corked && !m.bufferProcessing && m.bufferedRequest && he(this, m));
  }, k.prototype.setDefaultEncoding = function(b) {
    if (typeof b == "string" && (b = b.toLowerCase()), !(["hex", "utf8", "utf-8", "ascii", "binary", "base64", "ucs2", "ucs-2", "utf16le", "utf-16le", "raw"].indexOf((b + "").toLowerCase()) > -1)) throw new R(b);
    return this._writableState.defaultEncoding = b, this;
  }, Object.defineProperty(k.prototype, "writableBuffer", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState && this._writableState.getBuffer();
    }
  });
  function X(m, b, P) {
    return !m.objectMode && m.decodeStrings !== !1 && typeof b == "string" && (b = s.from(b, P)), b;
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
  function A(m, b, P, q, Y, f) {
    if (!P) {
      var h = X(b, q, Y);
      q !== h && (P = !0, Y = "buffer", q = h);
    }
    var j = b.objectMode ? 1 : q.length;
    b.length += j;
    var z = b.length < b.highWaterMark;
    if (z || (b.needDrain = !0), b.writing || b.corked) {
      var se = b.lastBufferedRequest;
      b.lastBufferedRequest = {
        chunk: q,
        encoding: Y,
        isBuf: P,
        callback: f,
        next: null
      }, se ? se.next = b.lastBufferedRequest : b.bufferedRequest = b.lastBufferedRequest, b.bufferedRequestCount += 1;
    } else
      ne(m, b, !1, j, q, Y, f);
    return z;
  }
  function ne(m, b, P, q, Y, f, h) {
    b.writelen = q, b.writecb = h, b.writing = !0, b.sync = !0, b.destroyed ? b.onwrite(new N("write")) : P ? m._writev(Y, b.onwrite) : m._write(Y, f, b.onwrite), b.sync = !1;
  }
  function ie(m, b, P, q, Y) {
    --b.pendingcb, P ? (Q.nextTick(Y, q), Q.nextTick(B, m, b), m._writableState.errorEmitted = !0, I(m, q)) : (Y(q), m._writableState.errorEmitted = !0, I(m, q), B(m, b));
  }
  function ce(m) {
    m.writing = !1, m.writecb = null, m.length -= m.writelen, m.writelen = 0;
  }
  function fe(m, b) {
    var P = m._writableState, q = P.sync, Y = P.writecb;
    if (typeof Y != "function") throw new x();
    if (ce(P), b) ie(m, P, q, b, Y);
    else {
      var f = be(P) || m.destroyed;
      !f && !P.corked && !P.bufferProcessing && P.bufferedRequest && he(m, P), q ? Q.nextTick(pe, m, P, f, Y) : pe(m, P, f, Y);
    }
  }
  function pe(m, b, P, q) {
    P || ue(m, b), b.pendingcb--, q(), B(m, b);
  }
  function ue(m, b) {
    b.length === 0 && b.needDrain && (b.needDrain = !1, m.emit("drain"));
  }
  function he(m, b) {
    b.bufferProcessing = !0;
    var P = b.bufferedRequest;
    if (m._writev && P && P.next) {
      var q = b.bufferedRequestCount, Y = new Array(q), f = b.corkedRequestsFree;
      f.entry = P;
      for (var h = 0, j = !0; P; )
        Y[h] = P, P.isBuf || (j = !1), P = P.next, h += 1;
      Y.allBuffers = j, ne(m, b, !0, b.length, Y, "", f.finish), b.pendingcb++, b.lastBufferedRequest = null, f.next ? (b.corkedRequestsFree = f.next, f.next = null) : b.corkedRequestsFree = new r(b), b.bufferedRequestCount = 0;
    } else {
      for (; P; ) {
        var z = P.chunk, se = P.encoding, Z = P.callback, ae = b.objectMode ? 1 : z.length;
        if (ne(m, b, !1, ae, z, se, Z), P = P.next, b.bufferedRequestCount--, b.writing)
          break;
      }
      P === null && (b.lastBufferedRequest = null);
    }
    b.bufferedRequest = P, b.bufferProcessing = !1;
  }
  k.prototype._write = function(m, b, P) {
    P(new U("_write()"));
  }, k.prototype._writev = null, k.prototype.end = function(m, b, P) {
    var q = this._writableState;
    return typeof m == "function" ? (P = m, m = null, b = null) : typeof b == "function" && (P = b, b = null), m != null && this.write(m, b), q.corked && (q.corked = 1, this.uncork()), q.ending || H(this, q, P), this;
  }, Object.defineProperty(k.prototype, "writableLength", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState.length;
    }
  });
  function be(m) {
    return m.ending && m.length === 0 && m.bufferedRequest === null && !m.finished && !m.writing;
  }
  function Ce(m, b) {
    m._final(function(P) {
      b.pendingcb--, P && I(m, P), b.prefinished = !0, m.emit("prefinish"), B(m, b);
    });
  }
  function T(m, b) {
    !b.prefinished && !b.finalCalled && (typeof m._final == "function" && !b.destroyed ? (b.pendingcb++, b.finalCalled = !0, Q.nextTick(Ce, m, b)) : (b.prefinished = !0, m.emit("prefinish")));
  }
  function B(m, b) {
    var P = be(b);
    if (P && (T(m, b), b.pendingcb === 0 && (b.finished = !0, m.emit("finish"), b.autoDestroy))) {
      var q = m._readableState;
      (!q || q.autoDestroy && q.endEmitted) && m.destroy();
    }
    return P;
  }
  function H(m, b, P) {
    b.ending = !0, B(m, b), P && (b.finished ? Q.nextTick(P) : m.once("finish", P)), b.ended = !0, m.writable = !1;
  }
  function K(m, b, P) {
    var q = m.entry;
    for (m.entry = null; q; ) {
      var Y = q.callback;
      b.pendingcb--, Y(P), q = q.next;
    }
    b.corkedRequestsFree.next = m;
  }
  return Object.defineProperty(k.prototype, "destroyed", {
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
  }), k.prototype.destroy = d.destroy, k.prototype._undestroy = d.undestroy, k.prototype._destroy = function(m, b) {
    b(m);
  }, Dr;
}
var jr, Ei;
function gt() {
  if (Ei) return jr;
  Ei = 1;
  var r = Object.keys || function(g) {
    var w = [];
    for (var v in g) w.push(v);
    return w;
  };
  jr = l;
  var e = Ko(), t = Yo();
  _t(l, e);
  for (var n = r(t.prototype), s = 0; s < n.length; s++) {
    var a = n[s];
    l.prototype[a] || (l.prototype[a] = t.prototype[a]);
  }
  function l(g) {
    if (!(this instanceof l)) return new l(g);
    e.call(this, g), t.call(this, g), this.allowHalfOpen = !0, g && (g.readable === !1 && (this.readable = !1), g.writable === !1 && (this.writable = !1), g.allowHalfOpen === !1 && (this.allowHalfOpen = !1, this.once("end", p)));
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
    this._writableState.ended || Q.nextTick(d, this);
  }
  function d(g) {
    g.end();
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
  }), jr;
}
var Ur = {}, vi;
function Si() {
  if (vi) return Ur;
  vi = 1;
  var r = bo.Buffer, e = r.isEncoding || function(y) {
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
    for (var E; ; )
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
          if (E) return;
          y = ("" + y).toLowerCase(), E = !0;
      }
  }
  function n(y) {
    var E = t(y);
    if (typeof E != "string" && (r.isEncoding === e || !e(y))) throw new Error("Unknown encoding: " + y);
    return E || y;
  }
  Ur.StringDecoder = s;
  function s(y) {
    this.encoding = n(y);
    var E;
    switch (this.encoding) {
      case "utf16le":
        this.text = v, this.end = O, E = 4;
        break;
      case "utf8":
        this.fillLast = d, E = 4;
        break;
      case "base64":
        this.text = U, this.end = x, E = 3;
        break;
      default:
        this.write = D, this.end = N;
        return;
    }
    this.lastNeed = 0, this.lastTotal = 0, this.lastChar = r.allocUnsafe(E);
  }
  s.prototype.write = function(y) {
    if (y.length === 0) return "";
    var E, R;
    if (this.lastNeed) {
      if (E = this.fillLast(y), E === void 0) return "";
      R = this.lastNeed, this.lastNeed = 0;
    } else
      R = 0;
    return R < y.length ? E ? E + this.text(y, R) : this.text(y, R) : E || "";
  }, s.prototype.end = w, s.prototype.text = g, s.prototype.fillLast = function(y) {
    if (this.lastNeed <= y.length)
      return y.copy(this.lastChar, this.lastTotal - this.lastNeed, 0, this.lastNeed), this.lastChar.toString(this.encoding, 0, this.lastTotal);
    y.copy(this.lastChar, this.lastTotal - this.lastNeed, 0, y.length), this.lastNeed -= y.length;
  };
  function a(y) {
    return y <= 127 ? 0 : y >> 5 === 6 ? 2 : y >> 4 === 14 ? 3 : y >> 3 === 30 ? 4 : y >> 6 === 2 ? -1 : -2;
  }
  function l(y, E, R) {
    var I = E.length - 1;
    if (I < R) return 0;
    var S = a(E[I]);
    return S >= 0 ? (S > 0 && (y.lastNeed = S - 1), S) : --I < R || S === -2 ? 0 : (S = a(E[I]), S >= 0 ? (S > 0 && (y.lastNeed = S - 2), S) : --I < R || S === -2 ? 0 : (S = a(E[I]), S >= 0 ? (S > 0 && (S === 2 ? S = 0 : y.lastNeed = S - 3), S) : 0));
  }
  function p(y, E, R) {
    if ((E[0] & 192) !== 128)
      return y.lastNeed = 0, "�";
    if (y.lastNeed > 1 && E.length > 1) {
      if ((E[1] & 192) !== 128)
        return y.lastNeed = 1, "�";
      if (y.lastNeed > 2 && E.length > 2 && (E[2] & 192) !== 128)
        return y.lastNeed = 2, "�";
    }
  }
  function d(y) {
    var E = this.lastTotal - this.lastNeed, R = p(this, y);
    if (R !== void 0) return R;
    if (this.lastNeed <= y.length)
      return y.copy(this.lastChar, E, 0, this.lastNeed), this.lastChar.toString(this.encoding, 0, this.lastTotal);
    y.copy(this.lastChar, E, 0, y.length), this.lastNeed -= y.length;
  }
  function g(y, E) {
    var R = l(this, y, E);
    if (!this.lastNeed) return y.toString("utf8", E);
    this.lastTotal = R;
    var I = y.length - (R - this.lastNeed);
    return y.copy(this.lastChar, 0, I), y.toString("utf8", E, I);
  }
  function w(y) {
    var E = y && y.length ? this.write(y) : "";
    return this.lastNeed ? E + "�" : E;
  }
  function v(y, E) {
    if ((y.length - E) % 2 === 0) {
      var R = y.toString("utf16le", E);
      if (R) {
        var I = R.charCodeAt(R.length - 1);
        if (I >= 55296 && I <= 56319)
          return this.lastNeed = 2, this.lastTotal = 4, this.lastChar[0] = y[y.length - 2], this.lastChar[1] = y[y.length - 1], R.slice(0, -1);
      }
      return R;
    }
    return this.lastNeed = 1, this.lastTotal = 2, this.lastChar[0] = y[y.length - 1], y.toString("utf16le", E, y.length - 1);
  }
  function O(y) {
    var E = y && y.length ? this.write(y) : "";
    if (this.lastNeed) {
      var R = this.lastTotal - this.lastNeed;
      return E + this.lastChar.toString("utf16le", 0, R);
    }
    return E;
  }
  function U(y, E) {
    var R = (y.length - E) % 3;
    return R === 0 ? y.toString("base64", E) : (this.lastNeed = 3 - R, this.lastTotal = 3, R === 1 ? this.lastChar[0] = y[y.length - 1] : (this.lastChar[0] = y[y.length - 2], this.lastChar[1] = y[y.length - 1]), y.toString("base64", E, y.length - R));
  }
  function x(y) {
    var E = y && y.length ? this.write(y) : "";
    return this.lastNeed ? E + this.lastChar.toString("base64", 0, 3 - this.lastNeed) : E;
  }
  function D(y) {
    return y.toString(this.encoding);
  }
  function N(y) {
    return y && y.length ? this.write(y) : "";
  }
  return Ur;
}
var Ai = Qe.codes.ERR_STREAM_PREMATURE_CLOSE;
function yf(r) {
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
function gf() {
}
function wf(r) {
  return r.setHeader && typeof r.abort == "function";
}
function Jo(r, e, t) {
  if (typeof e == "function") return Jo(r, null, e);
  e || (e = {}), t = yf(t || gf);
  var n = e.readable || e.readable !== !1 && r.readable, s = e.writable || e.writable !== !1 && r.writable, a = function() {
    r.writable || p();
  }, l = r._writableState && r._writableState.finished, p = function() {
    s = !1, l = !0, n || t.call(r);
  }, d = r._readableState && r._readableState.endEmitted, g = function() {
    n = !1, d = !0, s || t.call(r);
  }, w = function(x) {
    t.call(r, x);
  }, v = function() {
    var x;
    if (n && !d)
      return (!r._readableState || !r._readableState.ended) && (x = new Ai()), t.call(r, x);
    if (s && !l)
      return (!r._writableState || !r._writableState.ended) && (x = new Ai()), t.call(r, x);
  }, O = function() {
    r.req.on("finish", p);
  };
  return wf(r) ? (r.on("complete", p), r.on("abort", v), r.req ? O() : r.on("request", O)) : s && !r._writableState && (r.on("end", a), r.on("close", a)), r.on("end", g), r.on("finish", p), e.error !== !1 && r.on("error", w), r.on("close", v), function() {
    r.removeListener("complete", p), r.removeListener("abort", v), r.removeListener("request", O), r.req && r.req.removeListener("finish", p), r.removeListener("end", a), r.removeListener("close", a), r.removeListener("finish", p), r.removeListener("end", g), r.removeListener("error", w), r.removeListener("close", v);
  };
}
var In = Jo, $r, Ri;
function _f() {
  if (Ri) return $r;
  Ri = 1;
  var r;
  function e(R, I, S) {
    return I = t(I), I in R ? Object.defineProperty(R, I, { value: S, enumerable: !0, configurable: !0, writable: !0 }) : R[I] = S, R;
  }
  function t(R) {
    var I = n(R, "string");
    return typeof I == "symbol" ? I : String(I);
  }
  function n(R, I) {
    if (typeof R != "object" || R === null) return R;
    var S = R[Symbol.toPrimitive];
    if (S !== void 0) {
      var $ = S.call(R, I);
      if (typeof $ != "object") return $;
      throw new TypeError("@@toPrimitive must return a primitive value.");
    }
    return (I === "string" ? String : Number)(R);
  }
  var s = In, a = Symbol("lastResolve"), l = Symbol("lastReject"), p = Symbol("error"), d = Symbol("ended"), g = Symbol("lastPromise"), w = Symbol("handlePromise"), v = Symbol("stream");
  function O(R, I) {
    return {
      value: R,
      done: I
    };
  }
  function U(R) {
    var I = R[a];
    if (I !== null) {
      var S = R[v].read();
      S !== null && (R[g] = null, R[a] = null, R[l] = null, I(O(S, !1)));
    }
  }
  function x(R) {
    Q.nextTick(U, R);
  }
  function D(R, I) {
    return function(S, $) {
      R.then(function() {
        if (I[d]) {
          S(O(void 0, !0));
          return;
        }
        I[w](S, $);
      }, $);
    };
  }
  var N = Object.getPrototypeOf(function() {
  }), y = Object.setPrototypeOf((r = {
    get stream() {
      return this[v];
    },
    next: function() {
      var I = this, S = this[p];
      if (S !== null)
        return Promise.reject(S);
      if (this[d])
        return Promise.resolve(O(void 0, !0));
      if (this[v].destroyed)
        return new Promise(function(W, J) {
          Q.nextTick(function() {
            I[p] ? J(I[p]) : W(O(void 0, !0));
          });
        });
      var $ = this[g], F;
      if ($)
        F = new Promise(D($, this));
      else {
        var k = this[v].read();
        if (k !== null)
          return Promise.resolve(O(k, !1));
        F = new Promise(this[w]);
      }
      return this[g] = F, F;
    }
  }, e(r, Symbol.asyncIterator, function() {
    return this;
  }), e(r, "return", function() {
    var I = this;
    return new Promise(function(S, $) {
      I[v].destroy(null, function(F) {
        if (F) {
          $(F);
          return;
        }
        S(O(void 0, !0));
      });
    });
  }), r), N), E = function(I) {
    var S, $ = Object.create(y, (S = {}, e(S, v, {
      value: I,
      writable: !0
    }), e(S, a, {
      value: null,
      writable: !0
    }), e(S, l, {
      value: null,
      writable: !0
    }), e(S, p, {
      value: null,
      writable: !0
    }), e(S, d, {
      value: I._readableState.endEmitted,
      writable: !0
    }), e(S, w, {
      value: function(k, W) {
        var J = $[v].read();
        J ? ($[g] = null, $[a] = null, $[l] = null, k(O(J, !1))) : ($[a] = k, $[l] = W);
      },
      writable: !0
    }), S));
    return $[g] = null, s(I, function(F) {
      if (F && F.code !== "ERR_STREAM_PREMATURE_CLOSE") {
        var k = $[l];
        k !== null && ($[g] = null, $[a] = null, $[l] = null, k(F)), $[p] = F;
        return;
      }
      var W = $[a];
      W !== null && ($[g] = null, $[a] = null, $[l] = null, W(O(void 0, !0))), $[d] = !0;
    }), I.on("readable", x.bind(null, $)), $;
  };
  return $r = E, $r;
}
var Hr, Ti;
function mf() {
  return Ti || (Ti = 1, Hr = function() {
    throw new Error("Readable.from is not available in the browser");
  }), Hr;
}
var Wr, Oi;
function Ko() {
  if (Oi) return Wr;
  Oi = 1, Wr = W;
  var r;
  W.ReadableState = k, dr.EventEmitter;
  var e = function(h, j) {
    return h.listeners(j).length;
  }, t = Eo, n = Ze.Buffer, s = (typeof Oe < "u" ? Oe : typeof window < "u" ? window : typeof self < "u" ? self : {}).Uint8Array || function() {
  };
  function a(f) {
    return n.from(f);
  }
  function l(f) {
    return n.isBuffer(f) || f instanceof s;
  }
  var p = vn, d;
  p && p.debuglog ? d = p.debuglog("stream") : d = function() {
  };
  var g = tf(), w = Go, v = Vo, O = v.getHighWaterMark, U = Qe.codes, x = U.ERR_INVALID_ARG_TYPE, D = U.ERR_STREAM_PUSH_AFTER_EOF, N = U.ERR_METHOD_NOT_IMPLEMENTED, y = U.ERR_STREAM_UNSHIFT_AFTER_END_EVENT, E, R, I;
  _t(W, t);
  var S = w.errorOrDestroy, $ = ["error", "close", "destroy", "pause", "resume"];
  function F(f, h, j) {
    if (typeof f.prependListener == "function") return f.prependListener(h, j);
    !f._events || !f._events[h] ? f.on(h, j) : Array.isArray(f._events[h]) ? f._events[h].unshift(j) : f._events[h] = [j, f._events[h]];
  }
  function k(f, h, j) {
    r = r || gt(), f = f || {}, typeof j != "boolean" && (j = h instanceof r), this.objectMode = !!f.objectMode, j && (this.objectMode = this.objectMode || !!f.readableObjectMode), this.highWaterMark = O(this, f, "readableHighWaterMark", j), this.buffer = new g(), this.length = 0, this.pipes = null, this.pipesCount = 0, this.flowing = null, this.ended = !1, this.endEmitted = !1, this.reading = !1, this.sync = !0, this.needReadable = !1, this.emittedReadable = !1, this.readableListening = !1, this.resumeScheduled = !1, this.paused = !0, this.emitClose = f.emitClose !== !1, this.autoDestroy = !!f.autoDestroy, this.destroyed = !1, this.defaultEncoding = f.defaultEncoding || "utf8", this.awaitDrain = 0, this.readingMore = !1, this.decoder = null, this.encoding = null, f.encoding && (E || (E = Si().StringDecoder), this.decoder = new E(f.encoding), this.encoding = f.encoding);
  }
  function W(f) {
    if (r = r || gt(), !(this instanceof W)) return new W(f);
    var h = this instanceof r;
    this._readableState = new k(f, this, h), this.readable = !0, f && (typeof f.read == "function" && (this._read = f.read), typeof f.destroy == "function" && (this._destroy = f.destroy)), t.call(this);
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
    var j = this._readableState, z;
    return j.objectMode ? z = !0 : typeof f == "string" && (h = h || j.defaultEncoding, h !== j.encoding && (f = n.from(f, h), h = ""), z = !0), J(this, f, h, !1, z);
  }, W.prototype.unshift = function(f) {
    return J(this, f, null, !0, !1);
  };
  function J(f, h, j, z, se) {
    d("readableAddChunk", h);
    var Z = f._readableState;
    if (h === null)
      Z.reading = !1, fe(f, Z);
    else {
      var ae;
      if (se || (ae = A(Z, h)), ae)
        S(f, ae);
      else if (Z.objectMode || h && h.length > 0)
        if (typeof h != "string" && !Z.objectMode && Object.getPrototypeOf(h) !== n.prototype && (h = a(h)), z)
          Z.endEmitted ? S(f, new y()) : X(f, Z, h, !0);
        else if (Z.ended)
          S(f, new D());
        else {
          if (Z.destroyed)
            return !1;
          Z.reading = !1, Z.decoder && !j ? (h = Z.decoder.write(h), Z.objectMode || h.length !== 0 ? X(f, Z, h, !1) : he(f, Z)) : X(f, Z, h, !1);
        }
      else z || (Z.reading = !1, he(f, Z));
    }
    return !Z.ended && (Z.length < Z.highWaterMark || Z.length === 0);
  }
  function X(f, h, j, z) {
    h.flowing && h.length === 0 && !h.sync ? (h.awaitDrain = 0, f.emit("data", j)) : (h.length += h.objectMode ? 1 : j.length, z ? h.buffer.unshift(j) : h.buffer.push(j), h.needReadable && pe(f)), he(f, h);
  }
  function A(f, h) {
    var j;
    return !l(h) && typeof h != "string" && h !== void 0 && !f.objectMode && (j = new x("chunk", ["string", "Buffer", "Uint8Array"], h)), j;
  }
  W.prototype.isPaused = function() {
    return this._readableState.flowing === !1;
  }, W.prototype.setEncoding = function(f) {
    E || (E = Si().StringDecoder);
    var h = new E(f);
    this._readableState.decoder = h, this._readableState.encoding = this._readableState.decoder.encoding;
    for (var j = this._readableState.buffer.head, z = ""; j !== null; )
      z += h.write(j.data), j = j.next;
    return this._readableState.buffer.clear(), z !== "" && this._readableState.buffer.push(z), this._readableState.length = z.length, this;
  };
  var ne = 1073741824;
  function ie(f) {
    return f >= ne ? f = ne : (f--, f |= f >>> 1, f |= f >>> 2, f |= f >>> 4, f |= f >>> 8, f |= f >>> 16, f++), f;
  }
  function ce(f, h) {
    return f <= 0 || h.length === 0 && h.ended ? 0 : h.objectMode ? 1 : f !== f ? h.flowing && h.length ? h.buffer.head.data.length : h.length : (f > h.highWaterMark && (h.highWaterMark = ie(f)), f <= h.length ? f : h.ended ? h.length : (h.needReadable = !0, 0));
  }
  W.prototype.read = function(f) {
    d("read", f), f = parseInt(f, 10);
    var h = this._readableState, j = f;
    if (f !== 0 && (h.emittedReadable = !1), f === 0 && h.needReadable && ((h.highWaterMark !== 0 ? h.length >= h.highWaterMark : h.length > 0) || h.ended))
      return d("read: emitReadable", h.length, h.ended), h.length === 0 && h.ended ? P(this) : pe(this), null;
    if (f = ce(f, h), f === 0 && h.ended)
      return h.length === 0 && P(this), null;
    var z = h.needReadable;
    d("need readable", z), (h.length === 0 || h.length - f < h.highWaterMark) && (z = !0, d("length less than watermark", z)), h.ended || h.reading ? (z = !1, d("reading or ended", z)) : z && (d("do read"), h.reading = !0, h.sync = !0, h.length === 0 && (h.needReadable = !0), this._read(h.highWaterMark), h.sync = !1, h.reading || (f = ce(j, h)));
    var se;
    return f > 0 ? se = b(f, h) : se = null, se === null ? (h.needReadable = h.length <= h.highWaterMark, f = 0) : (h.length -= f, h.awaitDrain = 0), h.length === 0 && (h.ended || (h.needReadable = !0), j !== f && h.ended && P(this)), se !== null && this.emit("data", se), se;
  };
  function fe(f, h) {
    if (d("onEofChunk"), !h.ended) {
      if (h.decoder) {
        var j = h.decoder.end();
        j && j.length && (h.buffer.push(j), h.length += h.objectMode ? 1 : j.length);
      }
      h.ended = !0, h.sync ? pe(f) : (h.needReadable = !1, h.emittedReadable || (h.emittedReadable = !0, ue(f)));
    }
  }
  function pe(f) {
    var h = f._readableState;
    d("emitReadable", h.needReadable, h.emittedReadable), h.needReadable = !1, h.emittedReadable || (d("emitReadable", h.flowing), h.emittedReadable = !0, Q.nextTick(ue, f));
  }
  function ue(f) {
    var h = f._readableState;
    d("emitReadable_", h.destroyed, h.length, h.ended), !h.destroyed && (h.length || h.ended) && (f.emit("readable"), h.emittedReadable = !1), h.needReadable = !h.flowing && !h.ended && h.length <= h.highWaterMark, m(f);
  }
  function he(f, h) {
    h.readingMore || (h.readingMore = !0, Q.nextTick(be, f, h));
  }
  function be(f, h) {
    for (; !h.reading && !h.ended && (h.length < h.highWaterMark || h.flowing && h.length === 0); ) {
      var j = h.length;
      if (d("maybeReadMore read 0"), f.read(0), j === h.length)
        break;
    }
    h.readingMore = !1;
  }
  W.prototype._read = function(f) {
    S(this, new N("_read()"));
  }, W.prototype.pipe = function(f, h) {
    var j = this, z = this._readableState;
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
    var se = (!h || h.end !== !1) && f !== Q.stdout && f !== Q.stderr, Z = se ? Ie : $e;
    z.endEmitted ? Q.nextTick(Z) : j.once("end", Z), f.on("unpipe", ae);
    function ae(Le, ke) {
      d("onunpipe"), Le === j && ke && ke.hasUnpiped === !1 && (ke.hasUnpiped = !0, Dt());
    }
    function Ie() {
      d("onend"), f.end();
    }
    var M = Ce(j);
    f.on("drain", M);
    var et = !1;
    function Dt() {
      d("cleanup"), f.removeListener("close", tt), f.removeListener("finish", rt), f.removeListener("drain", M), f.removeListener("error", Ee), f.removeListener("unpipe", ae), j.removeListener("end", Ie), j.removeListener("end", $e), j.removeListener("data", _e), et = !0, z.awaitDrain && (!f._writableState || f._writableState.needDrain) && M();
    }
    j.on("data", _e);
    function _e(Le) {
      d("ondata");
      var ke = f.write(Le);
      d("dest.write", ke), ke === !1 && ((z.pipesCount === 1 && z.pipes === f || z.pipesCount > 1 && Y(z.pipes, f) !== -1) && !et && (d("false write response, pause", z.awaitDrain), z.awaitDrain++), j.pause());
    }
    function Ee(Le) {
      d("onerror", Le), $e(), f.removeListener("error", Ee), e(f, "error") === 0 && S(f, Le);
    }
    F(f, "error", Ee);
    function tt() {
      f.removeListener("finish", rt), $e();
    }
    f.once("close", tt);
    function rt() {
      d("onfinish"), f.removeListener("close", tt), $e();
    }
    f.once("finish", rt);
    function $e() {
      d("unpipe"), j.unpipe(f);
    }
    return f.emit("pipe", j), z.flowing || (d("pipe resume"), j.resume()), f;
  };
  function Ce(f) {
    return function() {
      var j = f._readableState;
      d("pipeOnDrain", j.awaitDrain), j.awaitDrain && j.awaitDrain--, j.awaitDrain === 0 && e(f, "data") && (j.flowing = !0, m(f));
    };
  }
  W.prototype.unpipe = function(f) {
    var h = this._readableState, j = {
      hasUnpiped: !1
    };
    if (h.pipesCount === 0) return this;
    if (h.pipesCount === 1)
      return f && f !== h.pipes ? this : (f || (f = h.pipes), h.pipes = null, h.pipesCount = 0, h.flowing = !1, f && f.emit("unpipe", this, j), this);
    if (!f) {
      var z = h.pipes, se = h.pipesCount;
      h.pipes = null, h.pipesCount = 0, h.flowing = !1;
      for (var Z = 0; Z < se; Z++) z[Z].emit("unpipe", this, {
        hasUnpiped: !1
      });
      return this;
    }
    var ae = Y(h.pipes, f);
    return ae === -1 ? this : (h.pipes.splice(ae, 1), h.pipesCount -= 1, h.pipesCount === 1 && (h.pipes = h.pipes[0]), f.emit("unpipe", this, j), this);
  }, W.prototype.on = function(f, h) {
    var j = t.prototype.on.call(this, f, h), z = this._readableState;
    return f === "data" ? (z.readableListening = this.listenerCount("readable") > 0, z.flowing !== !1 && this.resume()) : f === "readable" && !z.endEmitted && !z.readableListening && (z.readableListening = z.needReadable = !0, z.flowing = !1, z.emittedReadable = !1, d("on readable", z.length, z.reading), z.length ? pe(this) : z.reading || Q.nextTick(B, this)), j;
  }, W.prototype.addListener = W.prototype.on, W.prototype.removeListener = function(f, h) {
    var j = t.prototype.removeListener.call(this, f, h);
    return f === "readable" && Q.nextTick(T, this), j;
  }, W.prototype.removeAllListeners = function(f) {
    var h = t.prototype.removeAllListeners.apply(this, arguments);
    return (f === "readable" || f === void 0) && Q.nextTick(T, this), h;
  };
  function T(f) {
    var h = f._readableState;
    h.readableListening = f.listenerCount("readable") > 0, h.resumeScheduled && !h.paused ? h.flowing = !0 : f.listenerCount("data") > 0 && f.resume();
  }
  function B(f) {
    d("readable nexttick read 0"), f.read(0);
  }
  W.prototype.resume = function() {
    var f = this._readableState;
    return f.flowing || (d("resume"), f.flowing = !f.readableListening, H(this, f)), f.paused = !1, this;
  };
  function H(f, h) {
    h.resumeScheduled || (h.resumeScheduled = !0, Q.nextTick(K, f, h));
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
    var h = this, j = this._readableState, z = !1;
    f.on("end", function() {
      if (d("wrapped end"), j.decoder && !j.ended) {
        var ae = j.decoder.end();
        ae && ae.length && h.push(ae);
      }
      h.push(null);
    }), f.on("data", function(ae) {
      if (d("wrapped data"), j.decoder && (ae = j.decoder.write(ae)), !(j.objectMode && ae == null) && !(!j.objectMode && (!ae || !ae.length))) {
        var Ie = h.push(ae);
        Ie || (z = !0, f.pause());
      }
    });
    for (var se in f)
      this[se] === void 0 && typeof f[se] == "function" && (this[se] = /* @__PURE__ */ function(Ie) {
        return function() {
          return f[Ie].apply(f, arguments);
        };
      }(se));
    for (var Z = 0; Z < $.length; Z++)
      f.on($[Z], this.emit.bind(this, $[Z]));
    return this._read = function(ae) {
      d("wrapped _read", ae), z && (z = !1, f.resume());
    }, this;
  }, typeof Symbol == "function" && (W.prototype[Symbol.asyncIterator] = function() {
    return R === void 0 && (R = _f()), R(this);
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
  }), W._fromList = b, Object.defineProperty(W.prototype, "readableLength", {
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
    var j;
    return h.objectMode ? j = h.buffer.shift() : !f || f >= h.length ? (h.decoder ? j = h.buffer.join("") : h.buffer.length === 1 ? j = h.buffer.first() : j = h.buffer.concat(h.length), h.buffer.clear()) : j = h.buffer.consume(f, h.decoder), j;
  }
  function P(f) {
    var h = f._readableState;
    d("endReadable", h.endEmitted), h.endEmitted || (h.ended = !0, Q.nextTick(q, h, f));
  }
  function q(f, h) {
    if (d("endReadableNT", f.endEmitted, f.length), !f.endEmitted && f.length === 0 && (f.endEmitted = !0, h.readable = !1, h.emit("end"), f.autoDestroy)) {
      var j = h._writableState;
      (!j || j.autoDestroy && j.finished) && h.destroy();
    }
  }
  typeof Symbol == "function" && (W.from = function(f, h) {
    return I === void 0 && (I = mf()), I(W, f, h);
  });
  function Y(f, h) {
    for (var j = 0, z = f.length; j < z; j++)
      if (f[j] === h) return j;
    return -1;
  }
  return Wr;
}
var Xo = je, _r = Qe.codes, bf = _r.ERR_METHOD_NOT_IMPLEMENTED, Ef = _r.ERR_MULTIPLE_CALLBACK, vf = _r.ERR_TRANSFORM_ALREADY_TRANSFORMING, Sf = _r.ERR_TRANSFORM_WITH_LENGTH_0, mr = gt();
_t(je, mr);
function Af(r, e) {
  var t = this._transformState;
  t.transforming = !1;
  var n = t.writecb;
  if (n === null)
    return this.emit("error", new Ef());
  t.writechunk = null, t.writecb = null, e != null && this.push(e), n(r);
  var s = this._readableState;
  s.reading = !1, (s.needReadable || s.length < s.highWaterMark) && this._read(s.highWaterMark);
}
function je(r) {
  if (!(this instanceof je)) return new je(r);
  mr.call(this, r), this._transformState = {
    afterTransform: Af.bind(this),
    needTransform: !1,
    transforming: !1,
    writecb: null,
    writechunk: null,
    writeencoding: null
  }, this._readableState.needReadable = !0, this._readableState.sync = !1, r && (typeof r.transform == "function" && (this._transform = r.transform), typeof r.flush == "function" && (this._flush = r.flush)), this.on("prefinish", Rf);
}
function Rf() {
  var r = this;
  typeof this._flush == "function" && !this._readableState.destroyed ? this._flush(function(e, t) {
    Ci(r, e, t);
  }) : Ci(this, null, null);
}
je.prototype.push = function(r, e) {
  return this._transformState.needTransform = !1, mr.prototype.push.call(this, r, e);
};
je.prototype._transform = function(r, e, t) {
  t(new bf("_transform()"));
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
  mr.prototype._destroy.call(this, r, function(t) {
    e(t);
  });
};
function Ci(r, e, t) {
  if (e) return r.emit("error", e);
  if (t != null && r.push(t), r._writableState.length) throw new Sf();
  if (r._transformState.transforming) throw new vf();
  return r.push(null);
}
var Tf = Pt, Zo = Xo;
_t(Pt, Zo);
function Pt(r) {
  if (!(this instanceof Pt)) return new Pt(r);
  Zo.call(this, r);
}
Pt.prototype._transform = function(r, e, t) {
  t(null, r);
};
var qr;
function Of(r) {
  var e = !1;
  return function() {
    e || (e = !0, r.apply(void 0, arguments));
  };
}
var Qo = Qe.codes, Cf = Qo.ERR_MISSING_ARGS, If = Qo.ERR_STREAM_DESTROYED;
function Ii(r) {
  if (r) throw r;
}
function xf(r) {
  return r.setHeader && typeof r.abort == "function";
}
function Ff(r, e, t, n) {
  n = Of(n);
  var s = !1;
  r.on("close", function() {
    s = !0;
  }), qr === void 0 && (qr = In), qr(r, {
    readable: e,
    writable: t
  }, function(l) {
    if (l) return n(l);
    s = !0, n();
  });
  var a = !1;
  return function(l) {
    if (!s && !a) {
      if (a = !0, xf(r)) return r.abort();
      if (typeof r.destroy == "function") return r.destroy();
      n(l || new If("pipe"));
    }
  };
}
function xi(r) {
  r();
}
function Pf(r, e) {
  return r.pipe(e);
}
function Bf(r) {
  return !r.length || typeof r[r.length - 1] != "function" ? Ii : r.pop();
}
function Lf() {
  for (var r = arguments.length, e = new Array(r), t = 0; t < r; t++)
    e[t] = arguments[t];
  var n = Bf(e);
  if (Array.isArray(e[0]) && (e = e[0]), e.length < 2)
    throw new Cf("streams");
  var s, a = e.map(function(l, p) {
    var d = p < e.length - 1, g = p > 0;
    return Ff(l, d, g, function(w) {
      s || (s = w), w && a.forEach(xi), !d && (a.forEach(xi), n(s));
    });
  });
  return e.reduce(Pf);
}
var kf = Lf;
(function(r, e) {
  e = r.exports = Ko(), e.Stream = e, e.Readable = e, e.Writable = Yo(), e.Duplex = gt(), e.Transform = Xo, e.PassThrough = Tf, e.finished = In, e.pipeline = kf;
})(sn, sn.exports);
var es = sn.exports;
function Fi(r, e) {
  for (const t in e)
    Object.defineProperty(r, t, {
      value: e[t],
      enumerable: !0,
      configurable: !0
    });
  return r;
}
function Mf(r, e, t) {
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
var Nf = Mf;
/*! simple-peer. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
const Df = ur("simple-peer"), ts = Sa, Pi = En, jf = es, Gr = pr, re = Nf, { Buffer: Uf } = Ze, zr = 64 * 1024, $f = 5 * 1e3, Hf = 5 * 1e3;
function Bi(r) {
  return r.replace(/a=ice-options:trickle\s\n/g, "");
}
function Wf(r) {
  console.warn(r);
}
let br = class gn extends jf.Duplex {
  constructor(e) {
    if (e = Object.assign({
      allowHalfOpen: !1
    }, e), super(e), this._id = Pi(4).toString("hex").slice(0, 7), this._debug("new peer %o", e), this.channelName = e.initiator ? e.channelName || Pi(20).toString("hex") : null, this.initiator = e.initiator || !1, this.channelConfig = e.channelConfig || gn.channelConfig, this.channelNegotiated = this.channelConfig.negotiated, this.config = Object.assign({}, gn.config, e.config), this.offerOptions = e.offerOptions || {}, this.answerOptions = e.answerOptions || {}, this.sdpTransform = e.sdpTransform || ((t) => t), this.streams = e.streams || (e.stream ? [e.stream] : []), this.trickle = e.trickle !== void 0 ? e.trickle : !0, this.allowHalfTrickle = e.allowHalfTrickle !== void 0 ? e.allowHalfTrickle : !1, this.iceCompleteTimeout = e.iceCompleteTimeout || $f, this.destroyed = !1, this.destroying = !1, this._connected = !1, this.remoteAddress = void 0, this.remoteFamily = void 0, this.remotePort = void 0, this.localAddress = void 0, this.localFamily = void 0, this.localPort = void 0, this._wrtc = e.wrtc && typeof e.wrtc == "object" ? e.wrtc : ts(), !this._wrtc)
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
      !t.address || t.address.endsWith(".local") ? Wf("Ignoring unsupported ICE candidate.") : this.destroy(re(n, "ERR_ADD_ICE_CANDIDATE"));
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
    this._debug("_needsNegotiation"), !this._batchedNegotiation && (this._batchedNegotiation = !0, Gr(() => {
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
    this.destroyed || this.destroying || (this.destroying = !0, this._debug("destroying (error: %s)", e && (e.message || e)), Gr(() => {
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
    this._channel = e.channel, this._channel.binaryType = "arraybuffer", typeof this._channel.bufferedAmountLowThreshold == "number" && (this._channel.bufferedAmountLowThreshold = zr), this.channelName = this._channel.label, this._channel.onmessage = (n) => {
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
    }, Hf);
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
      this._channel.bufferedAmount > zr ? (this._debug("start backpressure: bufferedAmount %d", this._channel.bufferedAmount), this._cb = n) : n(null);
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
      !this.trickle && !this.allowHalfTrickle && (e.sdp = Bi(e.sdp)), e.sdp = this.sdpTransform(e.sdp);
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
      !this.trickle && !this.allowHalfTrickle && (e.sdp = Bi(e.sdp)), e.sdp = this.sdpTransform(e.sdp);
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
        n.forEach((g) => {
          (g.type === "remotecandidate" || g.type === "remote-candidate") && (s[g.id] = g), (g.type === "localcandidate" || g.type === "local-candidate") && (a[g.id] = g), (g.type === "candidatepair" || g.type === "candidate-pair") && (l[g.id] = g);
        });
        const d = (g) => {
          p = !0;
          let w = a[g.localCandidateId];
          w && (w.ip || w.address) ? (this.localAddress = w.ip || w.address, this.localPort = Number(w.port)) : w && w.ipAddress ? (this.localAddress = w.ipAddress, this.localPort = Number(w.portNumber)) : typeof g.googLocalAddress == "string" && (w = g.googLocalAddress.split(":"), this.localAddress = w[0], this.localPort = Number(w[1])), this.localAddress && (this.localFamily = this.localAddress.includes(":") ? "IPv6" : "IPv4");
          let v = s[g.remoteCandidateId];
          v && (v.ip || v.address) ? (this.remoteAddress = v.ip || v.address, this.remotePort = Number(v.port)) : v && v.ipAddress ? (this.remoteAddress = v.ipAddress, this.remotePort = Number(v.portNumber)) : typeof g.googRemoteAddress == "string" && (v = g.googRemoteAddress.split(":"), this.remoteAddress = v[0], this.remotePort = Number(v[1])), this.remoteAddress && (this.remoteFamily = this.remoteAddress.includes(":") ? "IPv6" : "IPv4"), this._debug(
            "connect local: %s:%s remote: %s:%s",
            this.localAddress,
            this.localPort,
            this.remoteAddress,
            this.remotePort
          );
        };
        if (n.forEach((g) => {
          g.type === "transport" && g.selectedCandidatePairId && d(l[g.selectedCandidatePairId]), (g.type === "googCandidatePair" && g.googActiveConnection === "true" || (g.type === "candidatepair" || g.type === "candidate-pair") && g.selected) && d(g);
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
          const g = this._cb;
          this._cb = null, g(null);
        }
        typeof this._channel.bufferedAmountLowThreshold != "number" && (this._interval = setInterval(() => this._onInterval(), 150), this._interval.unref && this._interval.unref()), this._debug("connect"), this.emit("connect");
      });
    };
    e();
  }
  _onInterval() {
    !this._cb || !this._channel || this._channel.bufferedAmount > zr || this._onChannelBufferedAmountLow();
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
    t instanceof ArrayBuffer && (t = Uf.from(t)), this.push(t);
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
      }), !this._remoteStreams.some((n) => n.id === t.id) && (this._remoteStreams.push(t), Gr(() => {
        this._debug("on stream"), this.emit("stream", t);
      }));
    });
  }
  _debug() {
    const e = [].slice.call(arguments);
    e[0] = "[" + this._id + "] " + e[0], Df.apply(null, e);
  }
};
br.WEBRTC_SUPPORT = !!ts();
br.config = {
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
br.channelConfig = {};
var rs = br, xn = {};
const qf = {}, Gf = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  default: qf
}, Symbol.toStringTag, { value: "Module" })), mt = /* @__PURE__ */ ia(Gf);
(function(r) {
  r.DEFAULT_ANNOUNCE_PEERS = 50, r.MAX_ANNOUNCE_PEERS = 82, r.binaryToHex = (t) => (typeof t != "string" && (t = String(t)), Se.from(t, "binary").toString("hex")), r.hexToBinary = (t) => (typeof t != "string" && (t = String(t)), Se.from(t, "hex").toString("binary")), r.parseUrl = (t) => {
    const n = new URL(t.replace(/^udp:/, "http:"));
    return t.match(/^udp:/) && Object.defineProperties(n, {
      href: { value: n.href.replace(/^http/, "udp") },
      protocol: { value: n.protocol.replace(/^http/, "udp") },
      origin: { value: n.origin.replace(/^http/, "udp") }
    }), n;
  }, Object.assign(r, mt);
})(xn);
var ns = { exports: {} };
(function(r) {
  var e = function() {
    function t(O, U) {
      return U != null && O instanceof U;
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
    function l(O, U, x, D, N) {
      typeof U == "object" && (x = U.depth, D = U.prototype, N = U.includeNonEnumerable, U = U.circular);
      var y = [], E = [], R = typeof Se < "u";
      typeof U > "u" && (U = !0), typeof x > "u" && (x = 1 / 0);
      function I(S, $) {
        if (S === null)
          return null;
        if ($ === 0)
          return S;
        var F, k;
        if (typeof S != "object")
          return S;
        if (t(S, n))
          F = new n();
        else if (t(S, s))
          F = new s();
        else if (t(S, a))
          F = new a(function(pe, ue) {
            S.then(function(he) {
              pe(I(he, $ - 1));
            }, function(he) {
              ue(I(he, $ - 1));
            });
          });
        else if (l.__isArray(S))
          F = [];
        else if (l.__isRegExp(S))
          F = new RegExp(S.source, v(S)), S.lastIndex && (F.lastIndex = S.lastIndex);
        else if (l.__isDate(S))
          F = new Date(S.getTime());
        else {
          if (R && Se.isBuffer(S))
            return Se.allocUnsafe ? F = Se.allocUnsafe(S.length) : F = new Se(S.length), S.copy(F), F;
          t(S, Error) ? F = Object.create(S) : typeof D > "u" ? (k = Object.getPrototypeOf(S), F = Object.create(k)) : (F = Object.create(D), k = D);
        }
        if (U) {
          var W = y.indexOf(S);
          if (W != -1)
            return E[W];
          y.push(S), E.push(F);
        }
        t(S, n) && S.forEach(function(pe, ue) {
          var he = I(ue, $ - 1), be = I(pe, $ - 1);
          F.set(he, be);
        }), t(S, s) && S.forEach(function(pe) {
          var ue = I(pe, $ - 1);
          F.add(ue);
        });
        for (var J in S) {
          var X;
          k && (X = Object.getOwnPropertyDescriptor(k, J)), !(X && X.set == null) && (F[J] = I(S[J], $ - 1));
        }
        if (Object.getOwnPropertySymbols)
          for (var A = Object.getOwnPropertySymbols(S), J = 0; J < A.length; J++) {
            var ne = A[J], ie = Object.getOwnPropertyDescriptor(S, ne);
            ie && !ie.enumerable && !N || (F[ne] = I(S[ne], $ - 1), ie.enumerable || Object.defineProperty(F, ne, {
              enumerable: !1
            }));
          }
        if (N)
          for (var ce = Object.getOwnPropertyNames(S), J = 0; J < ce.length; J++) {
            var fe = ce[J], ie = Object.getOwnPropertyDescriptor(S, fe);
            ie && ie.enumerable || (F[fe] = I(S[fe], $ - 1), Object.defineProperty(F, fe, {
              enumerable: !1
            }));
          }
        return F;
      }
      return I(O, x);
    }
    l.clonePrototype = function(U) {
      if (U === null)
        return null;
      var x = function() {
      };
      return x.prototype = U, new x();
    };
    function p(O) {
      return Object.prototype.toString.call(O);
    }
    l.__objToStr = p;
    function d(O) {
      return typeof O == "object" && p(O) === "[object Date]";
    }
    l.__isDate = d;
    function g(O) {
      return typeof O == "object" && p(O) === "[object Array]";
    }
    l.__isArray = g;
    function w(O) {
      return typeof O == "object" && p(O) === "[object RegExp]";
    }
    l.__isRegExp = w;
    function v(O) {
      var U = "";
      return O.global && (U += "g"), O.ignoreCase && (U += "i"), O.multiline && (U += "m"), U;
    }
    return l.__getRegExpFlags = v, l;
  }();
  r.exports && (r.exports = e);
})(ns);
var zf = ns.exports;
const Vf = ur("simple-websocket"), Yf = En, Jf = es, Li = pr, Ct = mt, Rt = typeof Ct != "function" ? WebSocket : Ct, ki = 64 * 1024;
let is = class extends Jf.Duplex {
  constructor(e = {}) {
    if (typeof e == "string" && (e = { url: e }), e = Object.assign({
      allowHalfOpen: !1
    }, e), super(e), e.url == null && e.socket == null)
      throw new Error("Missing required `url` or `socket` option");
    if (e.url != null && e.socket != null)
      throw new Error("Must specify either `url` or `socket` option, not both");
    if (this._id = Yf(4).toString("hex").slice(0, 7), this._debug("new websocket: %o", e), this.connected = !1, this.destroyed = !1, this._chunk = null, this._cb = null, this._interval = null, e.socket)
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
        Li(() => this.destroy(t));
        return;
      }
    }
    this._ws.binaryType = "arraybuffer", e.socket && this.connected ? Li(() => this._handleOpen()) : this._ws.onopen = () => this._handleOpen(), this._ws.onmessage = (t) => this._handleMessage(t), this._ws.onclose = () => this._handleClose(), this._ws.onerror = (t) => this._handleError(t), this._handleFinishBound = () => this._handleFinish(), this.once("finish", this._handleFinishBound);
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
      typeof Ct != "function" && this._ws.bufferedAmount > ki ? (this._debug("start backpressure: bufferedAmount %d", this._ws.bufferedAmount), this._cb = n) : n(null);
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
    if (!this._cb || !this._ws || this._ws.bufferedAmount > ki)
      return;
    this._debug("ending backpressure: bufferedAmount %d", this._ws.bufferedAmount);
    const e = this._cb;
    this._cb = null, e(null);
  }
  _debug() {
    const e = [].slice.call(arguments);
    e[0] = "[" + this._id + "] " + e[0], Vf.apply(null, e);
  }
};
is.WEBSOCKET_SUPPORT = !!Rt;
var Kf = is;
const Xf = dr;
let Zf = class extends Xf {
  constructor(e, t) {
    super(), this.client = e, this.announceUrl = t, this.interval = null, this.destroyed = !1;
  }
  setInterval(e) {
    e == null && (e = this.DEFAULT_ANNOUNCE_INTERVAL), clearInterval(this.interval), e && (this.interval = setInterval(() => {
      this.announce(this.client._defaultAnnounceOpts());
    }, e), this.interval.unref && this.interval.unref());
  }
};
var Qf = Zf;
const eu = zf, Te = ur("bittorrent-tracker:websocket-tracker"), tu = rs, ru = En, nu = Kf, iu = mt, Ge = xn, ou = Qf, Ne = {}, su = 10 * 1e3, au = 60 * 60 * 1e3, cu = 5 * 60 * 1e3, lu = 50 * 1e3;
let Fn = class extends ou {
  constructor(e, t) {
    super(e, t), Te("new websocket tracker %s", t), this.peers = {}, this.socket = null, this.reconnecting = !1, this.retries = 0, this.reconnectTimer = null, this.expectingResponse = !1, this._openSocket();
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
  destroy(e = Mi) {
    if (this.destroyed) return e(null);
    this.destroyed = !0, clearInterval(this.interval), clearTimeout(this.reconnectTimer);
    for (const a in this.peers) {
      const l = this.peers[a];
      clearTimeout(l.trackerTimeout), l.destroy();
    }
    if (this.peers = null, this.socket && (this.socket.removeListener("connect", this._onSocketConnectBound), this.socket.removeListener("data", this._onSocketDataBound), this.socket.removeListener("close", this._onSocketCloseBound), this.socket.removeListener("error", this._onSocketErrorBound), this.socket = null), this._onSocketConnectBound = null, this._onSocketErrorBound = null, this._onSocketDataBound = null, this._onSocketCloseBound = null, Ne[this.announceUrl] && (Ne[this.announceUrl].consumers -= 1), Ne[this.announceUrl].consumers > 0) return e();
    let t = Ne[this.announceUrl];
    delete Ne[this.announceUrl], t.on("error", Mi), t.once("close", e);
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
      this.client._proxyOpts && (t = e.protocol === "wss:" ? this.client._proxyOpts.httpsAgent : this.client._proxyOpts.httpAgent, !t && this.client._proxyOpts.socksProxy && (t = new iu.Agent(eu(this.client._proxyOpts.socksProxy), e.protocol === "wss:"))), this.socket = Ne[this.announceUrl] = new nu({ url: this.announceUrl, agent: t }), this.socket.consumers = 1, this.socket.once("connect", this._onSocketConnectBound);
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
      Te(
        "ignoring websocket data from %s for %s (looking for %s: reused socket)",
        this.announceUrl,
        Ge.binaryToHex(e.info_hash),
        this.client.infoHash
      );
      return;
    }
    if (e.peer_id && e.peer_id === this.client._peerIdBinary)
      return;
    Te(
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
    if (e.offer && e.peer_id && (Te("creating peer (from remote offer)"), l = this._createPeer(), l.id = Ge.binaryToHex(e.peer_id), l.once("signal", (p) => {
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
      l = this.peers[p], l ? (l.id = Ge.binaryToHex(e.peer_id), this.client.emit("peer", l), l.signal(e.answer), clearTimeout(l.trackerTimeout), l.trackerTimeout = null, delete this.peers[p]) : Te(`got unexpected answer: ${JSON.stringify(e.answer)}`);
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
    const e = Math.floor(Math.random() * cu) + Math.min(Math.pow(2, this.retries) * su, au);
    this.reconnecting = !0, clearTimeout(this.reconnectTimer), this.reconnectTimer = setTimeout(() => {
      this.retries++, this._openSocket();
    }, e), this.reconnectTimer.unref && this.reconnectTimer.unref(), Te("reconnecting socket in %s ms", e);
  }
  _send(e) {
    if (this.destroyed) return;
    this.expectingResponse = !0;
    const t = JSON.stringify(e);
    Te("send %s", t), this.socket.send(t);
  }
  _generateOffers(e, t) {
    const n = this, s = [];
    Te("generating %s offers", e);
    for (let p = 0; p < e; ++p)
      a();
    l();
    function a() {
      const p = ru(20).toString("hex");
      Te("creating peer (from _generateOffers)");
      const d = n.peers[p] = n._createPeer({ initiator: !0 });
      d.once("signal", (g) => {
        s.push({
          offer: g,
          offer_id: Ge.hexToBinary(p)
        }), l();
      }), d.trackerTimeout = setTimeout(() => {
        Te("tracker timeout: destroying peer"), d.trackerTimeout = null, delete n.peers[p], d.destroy();
      }, lu), d.trackerTimeout.unref && d.trackerTimeout.unref();
    }
    function l() {
      s.length === e && (Te("generated %s offers", e), t(s));
    }
  }
  _createPeer(e) {
    const t = this;
    e = Object.assign({
      trickle: !1,
      config: t.client._rtcConfig,
      wrtc: t.client._wrtc
    }, e);
    const n = new tu(e);
    return n.once("error", s), n.once("connect", a), n;
    function s(l) {
      t.client.emit("warning", new Error(`Connection error: ${l.message}`)), n.destroy();
    }
    function a() {
      n.removeListener("error", s), n.removeListener("connect", a);
    }
  }
};
Fn.prototype.DEFAULT_ANNOUNCE_INTERVAL = 30 * 1e3;
Fn._socketPool = Ne;
function Mi() {
}
var fu = Fn;
const ze = ur("bittorrent-tracker:client"), uu = dr, hu = ma, du = ba, pu = rs, yu = pr, Ni = xn, Di = mt, ji = mt, gu = fu;
let wn = class extends uu {
  constructor(e = {}) {
    if (super(), !e.peerId) throw new Error("Option `peerId` is required");
    if (!e.infoHash) throw new Error("Option `infoHash` is required");
    if (!e.announce) throw new Error("Option `announce` is required");
    if (!Q.browser && !e.port) throw new Error("Option `port` is required");
    this.peerId = typeof e.peerId == "string" ? e.peerId : e.peerId.toString("hex"), this._peerIdBuffer = Se.from(this.peerId, "hex"), this._peerIdBinary = this._peerIdBuffer.toString("binary"), this.infoHash = typeof e.infoHash == "string" ? e.infoHash.toLowerCase() : e.infoHash.toString("hex"), this._infoHashBuffer = Se.from(this.infoHash, "hex"), this._infoHashBinary = this._infoHashBuffer.toString("binary"), ze("new client %s", this.infoHash), this.destroyed = !1, this._port = e.port, this._getAnnounceOpts = e.getAnnounceOpts, this._rtcConfig = e.rtcConfig, this._userAgent = e.userAgent, this._proxyOpts = e.proxyOpts, this._wrtc = typeof e.wrtc == "function" ? e.wrtc() : e.wrtc;
    let t = typeof e.announce == "string" ? [e.announce] : e.announce == null ? [] : e.announce;
    t = t.map((a) => (a = a.toString(), a[a.length - 1] === "/" && (a = a.substring(0, a.length - 1)), a)), t = Array.from(new Set(t));
    const n = this._wrtc !== !1 && (!!this._wrtc || pu.WEBRTC_SUPPORT), s = (a) => {
      yu(() => {
        this.emit("warning", a);
      });
    };
    this._trackers = t.map((a) => {
      let l;
      try {
        l = Ni.parseUrl(a);
      } catch {
        return s(new Error(`Invalid tracker URL: ${a}`)), null;
      }
      const p = l.port;
      if (p < 0 || p > 65535)
        return s(new Error(`Invalid tracker port: ${a}`)), null;
      const d = l.protocol;
      return (d === "http:" || d === "https:") && typeof Di == "function" ? new Di(this, a) : d === "udp:" && typeof ji == "function" ? new ji(this, a) : (d === "ws:" || d === "wss:") && n ? d === "ws:" && typeof window < "u" && window.location.protocol === "https:" ? (s(new Error(`Unsupported tracker protocol: ${a}`)), null) : new gu(this, a) : (s(new Error(`Unsupported tracker protocol: ${a}`)), null);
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
    du(t, e), this._trackers = [], this._getAnnounceOpts = null;
  }
  _defaultAnnounceOpts(e = {}) {
    return e.numwant == null && (e.numwant = Ni.DEFAULT_ANNOUNCE_PEERS), e.uploaded == null && (e.uploaded = 0), e.downloaded == null && (e.downloaded = 0), this._getAnnounceOpts && (e = Object.assign({}, e, this._getAnnounceOpts())), e;
  }
};
wn.scrape = (r, e) => {
  if (e = hu(e), !r.infoHash) throw new Error("Option `infoHash` is required");
  if (!r.announce) throw new Error("Option `announce` is required");
  const t = Object.assign({}, r, {
    infoHash: Array.isArray(r.infoHash) ? r.infoHash[0] : r.infoHash,
    peerId: Se.from("01234567890123456789"),
    // dummy value
    port: 6881
    // dummy value
  }), n = new wn(t);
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
var wu = wn;
/*! bittorrent-tracker. MIT License. WebTorrent LLC <https://webtorrent.io/opensource> */
const os = wu, _u = mt;
fr.exports = os;
fr.exports.Client = os;
fr.exports.Server = _u;
var mu = fr.exports;
const bu = /* @__PURE__ */ no(mu), St = _n("tracker"), Ui = (r) => {
  if (r instanceof G) return r;
  const e = new G("TRACKER_FAILED", r && r.message ? r.message : String(r));
  return e.cause = r, e;
};
function Eu(r, e, t) {
  const n = new bu({
    infoHash: e,
    peerId: t,
    announce: r.opts.trackers,
    wrtc: r.opts.wrtc,
    rtcConfig: r.opts.rtcConfig,
    port: 6881
  });
  return vu(r, n), n.start(), n;
}
function vu(r, e) {
  e.on("error", (n) => {
    St("erro: %s", n && n.message), r.emit("error", Ui(n));
  }), e.on("warning", (n) => {
    St("aviso: %s", n && n.message), r.emit("trackerwarning", Ui(n));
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
const $i = _n("core"), Hi = 1024, Wi = 2e3, Vr = 3e4, Su = 2e3;
function Au(r) {
  const e = (n) => Number.isSafeInteger(n) && n > 0;
  if (!e(r.chunkSize) || r.chunkSize < Hi || r.chunkSize > Zr)
    throw new RangeError(`chunkSize must be an integer between ${Hi} and ${Zr}`);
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
let Ru = class extends It {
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
    }, Au(this.opts), this.id = this.randomHex(20), this.peers = /* @__PURE__ */ new Map(), this.client = null, this.PeerHandle = na, this._announceTimer = null, this._announceDelay = Wi, this._startTimer = null, this._startFinish = null, this._infoHash = null, this.destroyed = !1, this.onListenerError = (t, n) => this._reportListenerError(t, n);
  }
  // Hex aleatório criptográfico (peerId, nonces do handshake).
  randomHex(e) {
    const t = this.opts.cryptoAdapter;
    return Ki(e, t && t.randomBytes ? t.randomBytes : null);
  }
  _reportListenerError(e, t) {
    if (t === "error" || this.listenerCount("error") === 0) {
      Ji(e);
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
    return this._infoHash = t, $i("start: infoHash %s, trackers %o", t.slice(0, 8), this.opts.trackers), new Promise((n) => {
      this.client = Eu(this, t, this.id), this._startFinish = n, this.client.once("update", () => this._finishStart()), this._startTimer = Ot(setTimeout(() => this._finishStart(), 1500)), this._kickAnnounce();
    });
  }
  _finishStart() {
    clearTimeout(this._startTimer), this._startTimer = null;
    const e = this._startFinish;
    this._startFinish = null, e && e();
  }
  // (Re)inicia o backoff de anúncios. Só agenda enquanto não houver peers.
  _kickAnnounce() {
    this._announceDelay = Wi, clearTimeout(this._announceTimer), this._announceTimer = null, this._scheduleAnnounce();
  }
  _scheduleAnnounce() {
    if (this.destroyed || !this.client || this.peers.size > 0) return;
    const e = this._announceDelay;
    this._announceTimer = Ot(setTimeout(() => {
      if (this._announceTimer = null, !(this.destroyed || !this.client || this.peers.size > 0)) {
        $i("announce (sem peers), próximo em até %d ms", Math.min(e * 2, Vr));
        try {
          this.client.update();
        } catch {
        }
        e >= Vr || (this._announceDelay = Math.min(e * 2, Vr), this._scheduleAnnounce());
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
      t.on("update", s), n = Ot(setTimeout(s, Su));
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
const Yr = (r) => Tt(new Uint8Array(r)), Jr = () => globalThis.crypto && globalThis.crypto.subtle || null, Tu = (r) => {
  if (r !== "sha256") throw new Error(`Unsupported hash algorithm: ${r}`);
  const e = Xr.create();
  return {
    update(t) {
      return e.update(t), this;
    },
    digest(t) {
      const n = e.digest();
      return t === "hex" ? Tt(n) : n;
    }
  };
}, Ou = {
  sha1: async (r) => {
    const e = Jr();
    return e ? Yr(await e.digest("SHA-1", ot(r))) : Tt(Is(ot(r)));
  },
  sha256: async (r) => {
    const e = Jr();
    return e ? Yr(await e.digest("SHA-256", r)) : Tt(Xr(r));
  },
  // HMAC-SHA256(key, message) em hex; key e message são strings.
  hmacSha256: async (r, e) => {
    const t = Jr();
    if (t) {
      const n = await t.importKey("raw", ot(r), { name: "HMAC", hash: "SHA-256" }, !1, ["sign"]);
      return Yr(await t.sign("HMAC", n, ot(e)));
    }
    return Tt(xs(Xr, ot(r), ot(e)));
  },
  createHash: Tu
};
class ku extends Ru {
  constructor(e = {}) {
    super({
      ...e,
      env: "browser",
      wrtc: void 0,
      // uses native WebRTC
      cryptoAdapter: Ou
    });
  }
}
export {
  G as PeerlinkError,
  ku as default
};
