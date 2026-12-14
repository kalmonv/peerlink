var xs = Object.defineProperty;
var Ps = (r, e, t) => e in r ? xs(r, e, { enumerable: !0, configurable: !0, writable: !0, value: t }) : r[e] = t;
var se = (r, e, t) => Ps(r, typeof e != "symbol" ? e + "" : e, t);
const ks = (r) => r / 4294967296 | 0, Fs = (r) => r >>> 0;
function Ls(r, e, t, n) {
  const i = ks(t), a = Fs(t);
  r.setUint32(e, n ? a : i, n), r.setUint32(e + 4, n ? i : a, n);
}
function Yn(r) {
  return r instanceof Uint8Array || ArrayBuffer.isView(r) && r.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in r && r.BYTES_PER_ELEMENT === 1;
}
const ln = (r) => r ? `"${r}" ` : "";
function Kn(r, e = "") {
  if (typeof r != "number")
    throw new TypeError(ln(e) + "expected number, got " + typeof r);
  if (!Number.isSafeInteger(r) || r < 0)
    throw new RangeError(ln(e) + "expected integer >= 0, got " + r);
  return r;
}
function pr(r, e, t = "") {
  if (Yn(r) && e === void 0)
    return r;
  const n = Yn(r), i = "", a = n ? `length=${r.length}` : `type=${typeof r}`, c = ln(t) + "expected Uint8Array" + i + ", got " + a;
  throw n ? new RangeError(c) : new TypeError(c);
}
function Bs(r) {
  if (typeof r != "function" || typeof r.create != "function")
    throw new TypeError("expected hash wrapped by utils.createHasher");
  if (Kn(r.outputLen), Kn(r.blockLen), r.outputLen < 1 || r.blockLen < 1)
    throw new Error("hash blockLen / outputLen must be >= 1");
}
const Ms = (r, e) => {
  if (r === null || typeof r != "object" || Array.isArray(r))
    throw new TypeError((e === "object" ? "" : `"${e}" `) + "expected object, got type=" + typeof r);
}, Jn = (r, e) => {
  Ms(r, e);
  const t = Object.getPrototypeOf(r);
  if (t !== Object.prototype && t !== null)
    throw new TypeError(`"${e}" expected plain object`);
  if (Object.hasOwn(r, "__proto__"))
    throw new TypeError(`"${e}.__proto__" is not allowed`);
};
function sr(r, e = !0) {
  if (r.destroyed)
    throw new Error("hash was destroyed");
  if (e && r.finished)
    throw new Error("digest() was already called");
}
function io(r, e) {
  pr(r, void 0, "output");
  const t = e.outputLen;
  if (!(r.length >= t))
    throw new RangeError('"output" expected length >= ' + t);
}
function wt(...r) {
  for (let e = 0; e < r.length; e++)
    r[e].fill(0);
}
function xr(r) {
  return new DataView(r.buffer, r.byteOffset, r.byteLength);
}
function Fe(r, e) {
  return r << 32 - e | r >>> e;
}
function Pr(r, e) {
  return r << e | r >>> 32 - e >>> 0;
}
const Ds = /* @ts-ignore */ typeof Uint8Array.from([]).toHex == "function" && typeof Uint8Array.fromHex == "function", Ns = /* @__PURE__ */ Array.from({ length: 256 }, (r, e) => e.toString(16).padStart(2, "0"));
function Pt(r) {
  if (pr(r), Ds)
    return r.toHex();
  let e = "";
  for (let t = 0; t < r.length; t++)
    e += Ns[r[t]];
  return e;
}
function ct(r) {
  if (typeof r != "string")
    throw new TypeError("string expected");
  const e = new TextEncoder().encode(r);
  try {
    return new Uint8Array(e);
  } finally {
    wt(e);
  }
}
function Us(r, e, t = "opts") {
  return Jn(r, "defaults"), e !== void 0 && Jn(e, t), Object.assign(/* @__PURE__ */ Object.create(null), r, e);
}
function oo(r, e = {}) {
  if (typeof r != "function")
    throw new TypeError('"hashCons" expected function, got type=' + typeof r);
  e = Us({}, e, "info");
  const t = (i, a) => r(a).update(i).digest(), n = r(void 0);
  return t.outputLen = n.outputLen, t.blockLen = n.blockLen, t.canXOF = n.canXOF, t.create = (i) => r(i), Object.assign(t, e), Object.freeze(t);
}
const js = (r) => ({
  // Current NIST hashAlgs suffixes used here fit in one DER subidentifier octet.
  // Larger suffix values would need base-128 OID encoding and a different length byte.
  oid: Uint8Array.from([6, 9, 96, 134, 72, 1, 101, 3, 4, 2, r])
});
function so(r, e, t) {
  return r & e ^ ~r & t;
}
function ao(r, e, t) {
  return r & e ^ r & t ^ e & t;
}
class co {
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
    this.blockLen = e, this.outputLen = t, this.padOffset = n, this.isLE = i, this.buffer = new Uint8Array(e), this.view = xr(this.buffer);
  }
  update(e) {
    sr(this), pr(e);
    const { view: t, buffer: n, blockLen: i } = this, a = e.length;
    let c = !1;
    for (let p = 0; p < a; ) {
      const h = Math.min(i - this.pos, a - p);
      if (h === i) {
        const y = xr(e);
        for (; i <= a - p; p += i)
          this.process(y, p);
        c = !0;
        continue;
      }
      n.set(p === 0 && h === a ? e : e.subarray(p, p + h), this.pos), this.pos += h, p += h, this.pos === i && (this.process(t, 0), this.pos = 0, c = !0);
    }
    return this.length += e.length, c && this.roundClean(), this;
  }
  digestInto(e) {
    sr(this), io(e, this), this.finished = !0;
    const { buffer: t, view: n, blockLen: i, isLE: a } = this;
    let { pos: c } = this;
    t[c++] = 128, t.fill(0, c), this.padOffset > i - c && (this.process(n, 0), t.fill(0)), Ls(n, i - 8, this.length * 8, a), this.process(n, 0), this.roundClean();
    const p = e === t ? n : xr(e), h = this.outputLen, y = h / 4, m = this.get();
    if (h % 4 || y > m.length)
      throw new Error("invalid outputLen");
    for (let S = 0; S < y; S++)
      p.setUint32(4 * S, m[S], a);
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
const $s = /* @__PURE__ */ Uint32Array.from([
  1779033703,
  3144134277,
  1013904242,
  2773480762,
  1359893119,
  2600822924,
  528734635,
  1541459225
]), Hs = /* @__PURE__ */ Uint32Array.from([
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
]), Ye = /* @__PURE__ */ new Uint32Array(64);
class Ws extends co {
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
    const { A: t, B: n, C: i, D: a, E: c, F: p, G: h, H: y } = this;
    return [t, n, i, a, c, p, h, y];
  }
  // prettier-ignore
  set(t, n, i, a, c, p, h, y) {
    this.A = t | 0, this.B = n | 0, this.C = i | 0, this.D = a | 0, this.E = c | 0, this.F = p | 0, this.G = h | 0, this.H = y | 0;
  }
  _cloneInto(t) {
    return (t || (t = new this.constructor())).set(...this.get()), this._cloneIntoMeta(t);
  }
  process(t, n) {
    for (let R = 0; R < 16; R++, n += 4)
      Ye[R] = t.getUint32(n, !1);
    for (let R = 16; R < 64; R++) {
      const D = Ye[R - 15], P = Ye[R - 2], H = Fe(D, 7) ^ Fe(D, 18) ^ D >>> 3, F = Fe(P, 17) ^ Fe(P, 19) ^ P >>> 10;
      Ye[R] = F + Ye[R - 7] + H + Ye[R - 16] | 0;
    }
    let { A: i, B: a, C: c, D: p, E: h, F: y, G: m, H: S } = this;
    for (let R = 0; R < 64; R++) {
      const D = Fe(h, 6) ^ Fe(h, 11) ^ Fe(h, 25), P = S + D + so(h, y, m) + Hs[R] + Ye[R] | 0, F = (Fe(i, 2) ^ Fe(i, 13) ^ Fe(i, 22)) + ao(i, a, c) | 0;
      S = m, m = y, y = h, h = p + P | 0, p = c, c = a, a = i, i = P + F | 0;
    }
    i = i + this.A | 0, a = a + this.B | 0, c = c + this.C | 0, p = p + this.D | 0, h = h + this.E | 0, y = y + this.F | 0, m = m + this.G | 0, S = S + this.H | 0, this.set(i, a, c, p, h, y, m, S);
  }
  roundClean() {
    wt(Ye);
  }
  destroy() {
    this.destroyed = !0, this.set(0, 0, 0, 0, 0, 0, 0, 0), wt(this.buffer);
  }
}
class qs extends Ws {
  constructor() {
    super(32, $s);
  }
}
const fn = /* @__PURE__ */ oo(
  () => new qs(),
  /* @__PURE__ */ js(1)
), Ot = /* @__PURE__ */ Uint32Array.from([
  1732584193,
  4023233417,
  2562383102,
  271733878,
  3285377520
]), Ke = /* @__PURE__ */ new Uint32Array(80);
class Gs extends co {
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
      Ke[y] = t.getUint32(n, !1);
    for (let y = 16; y < 80; y++)
      Ke[y] = Pr(Ke[y - 3] ^ Ke[y - 8] ^ Ke[y - 14] ^ Ke[y - 16], 1);
    let { A: i, B: a, C: c, D: p, E: h } = this;
    for (let y = 0; y < 80; y++) {
      let m, S;
      y < 20 ? (m = so(a, c, p), S = 1518500249) : y < 40 ? (m = a ^ c ^ p, S = 1859775393) : y < 60 ? (m = ao(a, c, p), S = 2400959708) : (m = a ^ c ^ p, S = 3395469782);
      const R = Pr(i, 5) + m + h + S + Ke[y] | 0;
      h = p, p = c, c = Pr(a, 30), a = i, i = R;
    }
    i = i + this.A | 0, a = a + this.B | 0, c = c + this.C | 0, p = p + this.D | 0, h = h + this.E | 0, this.set(i, a, c, p, h);
  }
  roundClean() {
    wt(Ke);
  }
  destroy() {
    this.destroyed = !0, this.set(0, 0, 0, 0, 0), wt(this.buffer);
  }
}
const zs = /* @__PURE__ */ oo(() => new Gs());
class Xn {
  constructor(e, t) {
    se(this, "oHash");
    se(this, "iHash");
    se(this, "blockLen");
    se(this, "outputLen");
    se(this, "canXOF", !1);
    se(this, "finished", !1);
    se(this, "destroyed", !1);
    if (Bs(e), pr(t, void 0, "key"), this.iHash = e.create(), typeof this.iHash.update != "function")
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
    return sr(this), this.iHash.update(e), this;
  }
  digestInto(e) {
    sr(this), io(e, this), this.finished = !0;
    const t = e.subarray(0, this.outputLen);
    this.iHash.digestInto(t), this.oHash.update(t), this.oHash.digestInto(t), this.destroy();
  }
  digest() {
    const e = new Uint8Array(this.oHash.outputLen);
    return this.digestInto(e), e;
  }
  _cloneInto(e) {
    e || (e = Object.create(Object.getPrototypeOf(this), {}));
    const { oHash: t, iHash: n, finished: i, destroyed: a, blockLen: c, outputLen: p, canXOF: h } = this;
    return e = e, e.finished = i, e.destroyed = a, e.blockLen = c, e.outputLen = p, e.canXOF = h, e.oHash = t._cloneInto(e.oHash), e.iHash = n._cloneInto(e.iHash), e;
  }
  clone() {
    return this._cloneInto();
  }
  destroy() {
    this.destroyed = !0, this.oHash.destroy(), this.iHash.destroy();
  }
}
const Vs = /* @__PURE__ */ (() => {
  const r = (e, t, n) => new Xn(e, t).update(n).digest();
  return r.create = (e, t) => new Xn(e, t), r;
})(), lo = (r) => {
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
    lo(e);
  }
  removeAllListeners() {
    this.events.clear();
  }
}
const z = {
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
}, kr = 3, Zn = 2, Ys = 3, Ks = "peerlink-auth-v2", ar = { NONE: 0, FIN: 1 }, Bt = 9, cr = 64 * 1024;
function Js(r, e, t, n, i) {
  const a = new Uint8Array(Bt + (i ? i.length : 0)), c = new DataView(a.buffer, a.byteOffset, a.byteLength);
  return c.setUint8(0, r), c.setUint8(1, e), c.setUint32(2, t, !1), c.setUint8(6, n >> 16 & 255), c.setUint8(7, n >> 8 & 255), c.setUint8(8, n & 255), i && a.set(i, Bt), a;
}
function Xs(r) {
  if (r.length < Bt) return null;
  const e = new DataView(r.buffer, r.byteOffset, r.byteLength), t = e.getUint8(0), n = e.getUint8(1), i = e.getUint32(2, !1), a = e.getUint8(6) << 16 | e.getUint8(7) << 8 | e.getUint8(8), c = r.subarray(Bt);
  return { type: t, flags: n, channelId: i, seq: a, payload: c };
}
class q extends Error {
  constructor(e, t) {
    super(t || e), this.name = "PeerlinkError", this.code = e;
  }
}
class Zs extends Lt {
  constructor(e, t = 512 * 1024) {
    super(), this.peer = e, this.initialWindow = t, this.credits = /* @__PURE__ */ new Map(), this.localHighWatermark = 256 * 1024, this.creditBatch = Math.min(64 * 1024, t - cr), this.pendingCredits = /* @__PURE__ */ new Map();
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
          p(), n();
        }, c = () => {
          p(), i(new q("PEER_CLOSED", "Peer closed"));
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
      let i;
      const a = () => {
        p(), n();
      }, c = () => {
        p(), n();
      }, p = () => {
        clearInterval(i), e.removeEventListener("bufferedamountlow", a), this.peer.off("close", c);
      };
      e.addEventListener("bufferedamountlow", a), this.peer.on("close", c), i = setInterval(() => {
        (e.readyState !== "open" || e.bufferedAmount <= 64 * 1024) && (p(), n());
      }, 50);
    }));
  }
  sendCredits(e, t) {
    const n = new Uint8Array(4);
    new DataView(n.buffer, n.byteOffset).setUint32(0, t, !1), this.peer.sendRaw(z.CREDIT, 0, e, 0, n);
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
const xn = (r = 20, e = null) => {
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
}, Qs = (r) => {
  const e = r.reduce((i, a) => i + a.length, 0), t = new Uint8Array(e);
  let n = 0;
  for (const i of r)
    t.set(i, n), n += i.length;
  return t;
}, fo = (r) => new TextEncoder().encode(JSON.stringify(r)), ea = (r) => JSON.parse(new TextDecoder().decode(r)), un = 64 * 1024, He = (r) => {
  const e = fo(r);
  if (e.length > un)
    throw new q("TOO_LARGE", `Metadata too large: ${e.length} bytes (max ${un})`);
  return e;
}, We = (r) => {
  if (!r || r.length > un)
    throw new q("PROTOCOL", "Metadata payload missing or too large");
  return ea(r);
}, uo = 1024, ho = /* @__PURE__ */ new Set(["ABORTED", "PROTOCOL", "TOO_LARGE", "HASH_MISMATCH"]), Te = (r, e) => {
  const t = { reason: String(r ?? "").slice(0, uo) };
  return e && ho.has(e) && (t.code = e), He(t);
}, yr = (r, e) => {
  let t = null;
  try {
    t = We(r);
  } catch {
  }
  const n = t && t.reason;
  return {
    reason: typeof n == "string" && n ? n.slice(0, uo) : e,
    code: t && ho.has(t.code) ? t.code : "ABORTED"
  };
}, ta = (r, e) => yr(r, e).reason, Re = (r) => (r && typeof r.unref == "function" && r.unref(), r), Le = () => globalThis.performance && typeof performance.now == "function" ? performance.now() : Date.now(), ra = (r, e) => {
  if (typeof r != "string" || typeof e != "string" || r.length !== e.length) return !1;
  let t = 0;
  for (let n = 0; n < r.length; n++) t |= r.charCodeAt(n) ^ e.charCodeAt(n);
  return t === 0;
}, po = (r) => Number.isSafeInteger(r) && r >= 0, na = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i, Qn = 255, ia = (r) => {
  let e = String(r ?? "").replace(/^.*[\\/]/, "");
  if (e = e.replace(/[\x00-\x1f\x7f<>:"|?*]/g, "_"), e = e.replace(/^[.\s]+|[.\s]+$/g, ""), na.test(e) && (e = "_" + e), e.length > Qn) {
    const t = (e.match(/\.[^.]{1,16}$/) || [""])[0];
    e = e.slice(0, Qn - t.length) + t;
  }
  return e || "file";
}, Gt = (r) => (r.catch(() => {
}), r), ei = 64, oa = 256;
class sa {
  constructor(e) {
    this.peer = e, this.inFlight = /* @__PURE__ */ new Map(), this.recvBuffers = /* @__PURE__ */ new Map(), this.discarded = /* @__PURE__ */ new Set(), this.pendingBytes = 0, this.outgoing = /* @__PURE__ */ new Map(), this.lastReceivedId = null;
  }
  send(e, t = {}) {
    return Gt(this._send(z.MSG, e, null, t));
  }
  // Responde à última mensagem recebida deste peer (peer.respond do P2PT).
  // Sem mensagem recebida ainda, envia uma mensagem nova. Aguarda a resposta por padrão.
  respond(e, t = {}) {
    const n = { ...t, awaitReply: t.awaitReply !== !1 };
    return this.lastReceivedId === null ? Gt(this._send(z.MSG, e, null, n)) : Gt(this._send(z.MSG_REPLY, e, this.lastReceivedId, n));
  }
  async _send(e, t, n, i) {
    if (this.peer.closed) throw new q("PEER_CLOSED", "Peer is closed");
    const a = this.peer.nextChannelId();
    let c = null;
    i.awaitReply && (c = {}, c.promise = new Promise((y, m) => {
      c.resolve = y, c.reject = m;
    }), c.promise.catch(() => {
    }), this.inFlight.set(a, c));
    const p = { abortReason: null, abortCode: null, to: null };
    p.promise = new Promise((y, m) => {
      p.resolve = y, p.reject = m;
    }), p.promise.catch(() => {
    }), this.outgoing.set(a, p);
    try {
      await this._sendChunks(e, a, t, n, p);
    } catch (y) {
      throw this._settleDelivery(a, y), c && this._clearWaiter(a), y;
    }
    const h = this.peer.core.opts.messageTimeout || 3e4;
    return c ? (p.promise.catch((y) => {
      const m = this._clearWaiter(a);
      m && m.reject(y);
    }), this.inFlight.has(a) && (c.to = setTimeout(() => {
      this.inFlight.delete(a), this._settleDelivery(a, null, !0), c.reject(new q("TIMEOUT", "Message timed out waiting for reply"));
    }, h)), c.promise) : (this.outgoing.has(a) && (p.to = setTimeout(() => {
      this._settleDelivery(a, new q("TIMEOUT", "Message delivery not acknowledged"));
    }, h)), await p.promise, [this.peer, null]);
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
      reply: (i, a = {}) => Gt(this._send(z.MSG_REPLY, i, e, a))
    };
  }
  async _sendChunks(e, t, n, i, a) {
    let c, p;
    typeof n == "string" ? (c = new TextEncoder().encode(n), p = 0) : n instanceof Uint8Array ? (c = n, p = 2) : (c = fo(n), p = 1);
    const h = this.peer.core.opts.maxMessageSize;
    if (c.length > h)
      throw new q("TOO_LARGE", `Message too large: ${c.length} bytes (maxMessageSize ${h}). Use sendFile or createStream.`);
    const y = this.peer.core.opts.chunkSize;
    this.peer.flow.open(t);
    try {
      await this._sendFrames(e, t, c, p, i, y);
    } catch (m) {
      throw a.abortReason !== null ? new q(a.abortCode, a.abortReason) : m;
    } finally {
      this.peer.flow.release(t);
    }
  }
  // ABORT do receptor para uma mensagem nossa (durante ou após o envio).
  handleAbort(e) {
    const t = this.outgoing.get(e.channelId);
    if (!t) return;
    const { reason: n, code: i } = yr(e.payload, "Message aborted by remote peer");
    t.abortReason = n, t.abortCode = i, this.peer.flow.release(e.channelId), this._settleDelivery(e.channelId, new q(i, n));
  }
  async _sendFrames(e, t, n, i, a, c) {
    let p = 0, h = 0;
    for (; p < n.length || h === 0; ) {
      if (this.peer.closed) throw new q("PEER_CLOSED", "Peer closed during transmission");
      const y = h === 0, m = y && a !== null;
      let S = Math.min(n.length - p, c - (y ? 1 : 0) - (m ? 4 : 0));
      S < 0 && (S = 0);
      const R = p + S >= n.length;
      let D = new Uint8Array(S + (y ? 1 : 0) + (m ? 4 : 0)), P = 0;
      m && (new DataView(D.buffer, D.byteOffset).setUint32(P, a, !1), P += 4), y && (D[P++] = i), D.set(n.subarray(p, p + S), P), await this.peer.flow.acquire(t, D.length), this.peer.sendRaw(e, R ? ar.FIN : 0, t, h++, D), p += S;
    }
  }
  handleMsg(e, t) {
    const n = e.channelId, i = (e.flags & ar.FIN) !== 0;
    if (this.discarded.has(n)) {
      i && this.discarded.delete(n);
      return;
    }
    const a = (y, m, S) => {
      this._dropBuffer(n), i || this._markDiscarded(n), this.peer.sendRaw(z.ABORT, 0, n, 0, Te(m, y)), this.peer.core.emit("error", new q(y, S));
    };
    let c = this.recvBuffers.get(n);
    if (!c) {
      if (!i && this.recvBuffers.size >= ei)
        return a(
          "TOO_LARGE",
          "Too many incomplete messages",
          `Peer has more than ${ei} incomplete messages`
        );
      c = { chunks: [], bytes: 0, granted: 0, deferred: 0 }, this.recvBuffers.set(n, c);
    }
    const p = e.payload.length;
    c.chunks.push(e.payload), c.bytes += p, this.pendingBytes += p;
    const h = this.peer.core.opts.maxMessageSize + 5;
    if (c.bytes > h)
      return a(
        "TOO_LARGE",
        "Message exceeds maxMessageSize",
        `Incoming message exceeds maxMessageSize (${h - 5} bytes)`
      );
    if (c.bytes - c.granted > this.peer.flow.initialWindow)
      return a(
        "PROTOCOL",
        "Flow control violation",
        `Flow control violation on message channel ${n}`
      );
    if (i || (this.recvBuffers.keys().next().value === n || this.pendingBytes <= this._budget() ? (this._grant(n, c, c.deferred + p), c.deferred = 0) : c.deferred += p), i) {
      this._dropBuffer(n);
      const y = Qs(c.chunks);
      let m = 0, S = null;
      const R = (T) => {
        this.peer.sendRaw(z.ABORT, 0, n, 0, Te(T, "PROTOCOL")), this.peer.core.emit("error", new q("PROTOCOL", T));
      };
      if (y.length < (t ? 5 : 1)) return R("Truncated message");
      t && (S = new DataView(y.buffer, y.byteOffset).getUint32(m, !1), m += 4);
      const D = y[m++], P = y.subarray(m);
      let H = P;
      if (D === 0) H = new TextDecoder().decode(P);
      else if (D === 1)
        try {
          H = JSON.parse(new TextDecoder().decode(P));
        } catch {
          return R("Invalid JSON payload");
        }
      else if (D !== 2)
        return R(`Unknown message subtype ${D}`);
      this.peer.sendRaw(z.ACK, 0, n, 0);
      const F = this._makeMsg(n, H, S);
      this.lastReceivedId = n;
      const g = S !== null && this.peer._isLocalChannel(S), E = g ? this._clearWaiter(S) : null;
      g && this._settleDelivery(S, null), E ? E.resolve([this.peer, H, F]) : this.peer.core.emit("msg", this.peer, F);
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
    this.discarded.size >= oa && this.discarded.delete(this.discarded.values().next().value), this.discarded.add(e);
  }
  destroy() {
    for (const e of this.outgoing.values())
      clearTimeout(e.to), e.reject(new q("PEER_CLOSED", "Peer closed"));
    for (const e of this.inFlight.values())
      clearTimeout(e.to), e.reject(new q("PEER_CLOSED", "Peer closed"));
    this.inFlight.clear(), this.recvBuffers.clear(), this.pendingBytes = 0, this.discarded.clear(), this.outgoing.clear();
  }
}
function yo(r, e, { onCancel: t, onOverflow: n, onFinish: i } = {}) {
  const a = [];
  let c = 0, p = null, h = null, y = !1, m = !1;
  const S = () => {
    m = !0, i && i();
  }, R = () => {
    if (!h) return;
    const F = h;
    h = null, F();
  }, D = () => {
    const F = a.shift();
    c -= F.length, p.enqueue(F), y || r.flow.grant(e, F.length);
  }, P = (F) => {
    if (!m) {
      S(), r.flow.forget(e), a.length = 0, c = 0;
      try {
        p.error(F);
      } catch {
      }
      R();
    }
  };
  return {
    readable: new ReadableStream({
      start(F) {
        p = F;
      },
      pull() {
        if (a.length > 0) return D();
        if (y) {
          S(), p.close();
          return;
        }
        return new Promise((F) => {
          h = F;
        });
      },
      cancel(F) {
        m || (S(), r.flow.forget(e), a.length = 0, c = 0, R(), t && t(F));
      }
    }, { highWaterMark: 0 }),
    push(F) {
      if (!(m || y)) {
        if (a.push(F), c += F.length, c > r.flow.initialWindow) {
          const g = new q("PROTOCOL", `Flow control violation on channel ${e}`);
          P(g), n && n(g);
          return;
        }
        h && (D(), R());
      }
    },
    // Fim dos dados: fecha o stream depois que a fila for consumida.
    end() {
      m || y || (y = !0, r.flow.forget(e), h && a.length === 0 && (S(), p.close(), R()));
    },
    error: P,
    get queuedBytes() {
      return c;
    }
  };
}
const go = /^[0-9a-f]{64}$/i, ti = (r, e) => {
  if (typeof r != "string" || !go.test(r))
    throw new TypeError(`${e} must be a SHA-256 hex string (64 characters)`);
  return r.toLowerCase();
}, Kt = (r) => typeof r == "string" ? "path" : !r || typeof r != "object" && typeof r != "function" ? null : typeof r.getWriter == "function" ? "web" : typeof r.createWritable == "function" ? "handle" : typeof r.write == "function" && typeof r.on == "function" ? "node" : null, aa = /* @__PURE__ */ new Set(["PEER_CLOSED", "ABORTED", "TIMEOUT"]), ca = (r) => {
  if (!r || typeof r != "object" || Kt(r)) return !1;
  const e = Object.getPrototypeOf(r);
  return e === Object.prototype || e === null;
};
function la(r) {
  let e;
  try {
    e = We(r);
  } catch {
    return null;
  }
  return !e || typeof e != "object" || Array.isArray(e) || e.size !== null && !po(e.size) || e.name != null && typeof e.name != "string" || e.mime != null && (typeof e.mime != "string" || e.mime.length > 255) || e.sha256 != null && (typeof e.sha256 != "string" || !go.test(e.sha256)) ? null : {
    name: e.name || "file",
    size: e.size,
    mime: e.mime || "application/octet-stream",
    hash: e.hash === !0 || e.sha256 != null,
    sha256: e.sha256 != null ? e.sha256.toLowerCase() : null,
    // resumable (v3): o remetente aceita começar de um offset. Só vale com tamanho conhecido.
    resumable: e.resumable === !0 && e.size !== null && e.size > 0
  };
}
class fa {
  constructor(e) {
    this.peer = e, this.transfers = /* @__PURE__ */ new Map();
  }
  sendFile(e, t = {}) {
    if (this.peer.closed) throw new q("PEER_CLOSED", "Peer closed");
    if (t.size != null && !po(t.size))
      throw new RangeError("opts.size must be a non-negative integer");
    let n = t.name || "file", i = t.size ?? null, a = null, c = !1;
    if (typeof Blob < "u" && e instanceof Blob)
      i = i ?? e.size, n = t.name || e.name || "file", c = !0, a = (C) => (C > 0 ? e.slice(C) : e).stream();
    else if (typeof e == "string") {
      const C = this.peer.core.opts.fsAdapter;
      if (!C) throw new Error("fsAdapter not available for string path");
      i = i ?? C.statSync(e).size;
      const U = e.replace(/\\/g, "/").split("/").pop() || "file";
      n = t.name || U, c = !0, a = (j) => C.createReadStream(e, j);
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
      i = i ?? C.length, c = !0, a = (U) => new ReadableStream({
        start(j) {
          j.enqueue(U > 0 ? C.subarray(U) : C), j.close();
        }
      });
    } else
      throw new Error("Unsupported file source");
    const p = t.sha256 != null ? ti(t.sha256, "opts.sha256") : null, h = p !== null || (t.hash ?? this.peer.core.opts.fileOptions.verifyHash), y = {
      name: String(n),
      size: i,
      mime: String(t.mime || "application/octet-stream"),
      hash: !!h
    };
    p !== null && (y.sha256 = p);
    const m = c && i !== null && i > 0 && (this.peer.protocolVersion ?? 0) >= Ys;
    m && (y.resumable = !0);
    const S = He(y), R = this.peer.nextChannelId(), D = new Lt();
    D.onListenerError = this.peer.core.onListenerError, D.id = R, D.offset = 0;
    let P = !1, H = null, F = !1, g = !1, E = !1, T = null, I = null, A = null;
    const B = (C) => {
      if (!(g || P)) {
        if (P = !0, H = C, I)
          try {
            I.cancel(C.message);
          } catch {
          }
        F && !E ? this.peer.flow.release(R) : A(C);
      }
    };
    return D.cancel = (C = "canceled") => {
      g || P || (this.peer.sendRaw(z.ABORT, 0, R, 0, Te(C)), B(new q("ABORTED", String(C))));
    }, D.promise = new Promise((C, U) => {
      A = (j) => {
        g || (g = !0, clearTimeout(T), this.transfers.delete(R), j ? (U(j), D.emit("error", j)) : (C(), D.emit("done")));
      }, this.transfers.set(R, {
        accept: async (j) => {
          if (g || P || F) return;
          let Y = 0;
          if (j && j.length > 0) {
            let v = null;
            try {
              v = We(j);
            } catch {
            }
            const Z = v && typeof v == "object" ? v.offset : void 0;
            if (Z !== void 0) {
              if (!m || !Number.isSafeInteger(Z) || Z <= 0 || Z >= i) {
                const te = new q("PROTOCOL", `Invalid resume offset ${Z}`);
                this.peer.sendRaw(z.ABORT, 0, R, 0, Te(te.message, te.code)), A(te);
                return;
              }
              Y = Z;
            }
          }
          F = !0, D.offset = Y, D.emit("accepted");
          const X = h && Y === 0 ? this.peer.core.opts.cryptoAdapter.createHash("sha256") : null;
          this.peer.flow.open(R);
          try {
            const Z = a(Y).getReader();
            I = Z;
            let te = 0, oe = Y;
            const de = this.peer.core.opts.chunkSize, ye = Date.now();
            for (; ; ) {
              if (P) throw H;
              if (this.peer.closed) throw new q("PEER_CLOSED", "Peer closed");
              const { done: he, value: _e } = await Z.read();
              if (P) throw H;
              if (he) break;
              let Se = 0;
              for (; Se < _e.length; ) {
                if (P) throw H;
                if (this.peer.closed) throw new q("PEER_CLOSED", "Peer closed");
                const O = _e.subarray(Se, Se + de);
                if (i !== null && oe + O.length > i)
                  throw new q("PROTOCOL", `Source is larger than the declared size (${i} bytes)`);
                await this.peer.flow.acquire(R, O.length), this.peer.sendRaw(z.FILE_DATA, 0, R, te++, O), Se += O.length, oe += O.length;
                const L = (Date.now() - ye) / 1e3, W = L > 0 ? Math.round((oe - Y) / L) : 0;
                D.emit("progress", { sent: oe, total: i, speed: W });
              }
              X && X.update(_e);
            }
            if (i !== null && oe !== i)
              throw new q("PROTOCOL", `Source ended at ${oe} bytes, declared size was ${i}`);
            const ue = X ? X.digest("hex") : null;
            if (p !== null && ue !== null && ue !== p)
              throw new q("HASH_MISMATCH", `Source hash ${ue} does not match opts.sha256 ${p}`);
            if (P) throw H;
            this.peer.sendRaw(z.FILE_END, ar.FIN, R, te, He({ sha256: ue ?? p })), E = !0, T = setTimeout(() => {
              A(new q("TIMEOUT", "File delivery not acknowledged"));
            }, this.peer.core.opts.messageTimeout || 3e4);
          } catch (v) {
            P ? A(H) : (this.peer.sendRaw(z.ABORT, 0, R, 0, Te(v.message, v.code)), A(v));
          } finally {
            this.peer.flow.release(R);
          }
        },
        reject: (j) => {
          g || F || (g = !0, this.transfers.delete(R), U(new q("REJECTED", j || "Transfer rejected by remote peer")), D.emit("rejected"));
        },
        ack: () => {
          E && A(null);
        },
        abort: (j, Y = "ABORTED") => {
          B(new q(Y, j || "Transfer aborted"));
        }
      }), this.peer.sendRaw(z.FILE_OFFER, 0, R, 0, S);
    }), D.promise.catch(() => {
    }), t.signal && (t.signal.aborted ? D.cancel("AbortSignal triggered") : t.signal.addEventListener("abort", () => D.cancel("AbortSignal triggered"), { once: !0 })), D;
  }
  handleOffer(e) {
    const t = e.channelId, n = this.peer.core.opts.fileOptions, i = la(e.payload);
    if (!i) {
      this.peer.core.emit("error", new q("PROTOCOL", "Invalid file offer")), this.peer.sendRaw(z.FILE_REJECT, 0, t, 0, Te("Invalid offer"));
      return;
    }
    if (i.size !== null && i.size > n.maxFileSize) {
      this.peer.sendRaw(z.FILE_REJECT, 0, t, 0, Te("File too large"));
      return;
    }
    const a = i.size ?? n.maxFileSize, c = new Lt();
    c.onListenerError = this.peer.core.onListenerError;
    const p = this.peer.core.opts.env;
    let h = 0, y = null, m = !1;
    const S = (g, E) => {
      this.peer.sendRaw(z.ABORT, 0, t, 0, Te(g || "canceled", E));
    }, R = (g, { notifySender: E = !0 } = {}) => {
      m || (m = !0, this.transfers.delete(t), E && S(g.message, g.code), D.error(g), c.emit("error", g));
    }, D = yo(this.peer, t, {
      onCancel: (g) => {
        m = !0, this.transfers.delete(t), S(g);
      },
      onOverflow: (g) => {
        this.peer.core.emit("error", g), R(g);
      }
    }), P = {
      stream: D.readable,
      // SHA-256 calculado na recepção (hex). Preenchido no fim, antes de 'done';
      // null se nada foi calculado (sem expectedHash e sem verificação de hash).
      hash: null,
      // Retomada: o stream entrega só os bytes a partir deste offset.
      offset: 0,
      // Junta tudo na memória, até fileOptions.maxBlobSize. Tamanho declarado
      // acima do limite: lança antes de ler (a recepção continua utilizável, ex.
      // com saveTo). Sem tamanho declarado: cancela a recepção ao passar do limite.
      blob: async () => {
        const g = n.maxBlobSize;
        if (i.size !== null && i.size - P.offset > g)
          throw new q("TOO_LARGE", `File exceeds maxBlobSize (${g} bytes): use saveTo() or read incoming.stream`);
        const E = [];
        let T = 0;
        const I = P.stream.getReader();
        for (; ; ) {
          const { done: A, value: B } = await I.read();
          if (A) break;
          if (T += B.length, T > g) {
            const C = new q("TOO_LARGE", `File exceeds maxBlobSize (${g} bytes): use saveTo() or read incoming.stream`);
            throw I.releaseLock(), R(C), C;
          }
          E.push(B);
        }
        return new Blob(E, { type: i.mime });
      },
      // Grava em partes, com backpressure (pipeTo só lê quando o destino aceita
      // mais dados; o remetente só envia o que foi lido). O destino só é
      // fechado (close: commit, no caso do FileSystemWritableFileStream e do
      // caminho no Node, que grava num temporário e renomeia) depois de tamanho
      // e hash conferidos; em qualquer falha recebe abort(). WritableStream e
      // Writable genéricos recebem os bytes antes da verificação.
      saveTo: async (g, { keepPartial: E = !1 } = {}) => {
        const T = this.peer.core.opts.fsAdapter, I = Kt(g);
        if (!I)
          throw new TypeError("saveTo destination must be a path (Node), a WritableStream, a FileSystemFileHandle or a Node Writable");
        if (I === "path" && !(T && T.createWriteStream))
          throw new q("UNSUPPORTED", "saveTo(path) is only supported in Node");
        if (I === "node" && !(T && T.fromNodeWritable))
          throw new q("UNSUPPORTED", "Node Writable destinations require the Node entry");
        if (P.stream.locked) throw new TypeError("incoming.stream is already being read");
        const A = P.offset;
        let B;
        try {
          I === "path" ? B = T.createWriteStream(g, A) : I === "node" ? B = T.fromNodeWritable(g) : I === "handle" ? A > 0 ? (B = await g.createWritable({ keepExistingData: !0 }), await B.truncate(A), await B.seek(A)) : B = await g.createWritable() : B = g;
        } catch (C) {
          throw B && typeof B.abort == "function" && B.abort(C).catch(() => {
          }), P.cancel("Could not open the destination"), C;
        }
        try {
          await P.stream.pipeTo(B, { preventAbort: !0 });
        } catch (C) {
          const U = E && C && aa.has(C.code);
          try {
            U ? await B.close() : await B.abort(C);
          } catch {
          }
          throw C;
        }
      },
      cancel: (g = "canceled") => {
        R(new q("ABORTED", String(g)));
      },
      on: c.on.bind(c)
    };
    let H = !1;
    const F = {
      id: t,
      name: ia(i.name),
      size: i.size,
      mime: i.mime,
      hash: i.hash,
      sha256: i.sha256,
      resumable: i.resumable,
      // accept(), accept(opções), accept(destino) ou accept(destino, opções).
      accept: async (g, E) => {
        var U;
        if (H) throw new Error("Offer already answered");
        let T = g, I = E || {};
        ca(g) && (T = void 0, I = g);
        const A = I.expectedHash != null ? ti(I.expectedHash, "expectedHash") : null;
        if (Kt(T) === "node" && !((U = this.peer.core.opts.fsAdapter) != null && U.fromNodeWritable))
          throw new q("UNSUPPORTED", "Node Writable destinations require the Node entry");
        const B = I.offset ?? 0;
        if (!Number.isSafeInteger(B) || B < 0)
          throw new RangeError("offset must be a non-negative integer");
        if (B > 0) {
          if (!i.resumable)
            throw new q("UNSUPPORTED", "The sender does not support resuming this file");
          if (B >= i.size)
            throw new RangeError(`offset must be between 1 and ${i.size - 1} (file size ${i.size})`);
          if (A === null) throw new TypeError("Resuming requires expectedHash");
          if (I.prefix == null)
            throw new TypeError("Resuming requires prefix: the first offset bytes already received");
        }
        if (H = !0, A !== null && i.sha256 !== null && i.sha256 !== A)
          throw this.peer.sendRaw(z.FILE_REJECT, 0, t, 0, Te("Hash mismatch")), new q("HASH_MISMATCH", `Offered hash ${i.sha256} does not match expected ${A}`);
        if ((A !== null || i.hash && n.verifyHash) && (y = this.peer.core.opts.cryptoAdapter.createHash("sha256")), B > 0) {
          try {
            await this._hashPrefix(I.prefix, B, y);
          } catch (j) {
            throw H = !1, y = null, j;
          }
          if (this.peer.closed) throw new q("PEER_CLOSED", "Peer closed");
          h = B, P.offset = B;
        }
        this.transfers.set(t, {
          data: (j) => {
            if (h + j.length > a) {
              const Y = i.size !== null ? new q("PROTOCOL", `Received more data than the declared size (${i.size} bytes)`) : new q("TOO_LARGE", `File exceeds maxFileSize (${n.maxFileSize} bytes)`);
              R(Y);
              return;
            }
            D.push(j), h += j.length, c.emit("progress", { received: h, total: i.size }), y && y.update(j);
          },
          end: (j) => {
            if (i.size !== null && h !== i.size) {
              R(new q("PROTOCOL", `File ended at ${h} bytes, declared size was ${i.size}`));
              return;
            }
            if (y) {
              let Y = A ?? i.sha256;
              if (Y === null) {
                try {
                  Y = We(j).sha256;
                } catch {
                }
                if (typeof Y != "string") {
                  R(new q("HASH_MISMATCH", "Sender announced a hash but did not send it"));
                  return;
                }
              }
              const X = y.digest("hex");
              if (X !== Y) {
                R(new q("HASH_MISMATCH", `Hash mismatch: expected ${Y}, got ${X}`));
                return;
              }
              P.hash = X;
            }
            m = !0, this.transfers.delete(t), this.peer.sendRaw(z.ACK, 0, t, 0), D.end(), c.emit("done");
          },
          abort: (j, Y = "ABORTED") => {
            R(new q(Y, j || "Transfer aborted"), { notifySender: !1 });
          }
        }), this.peer.sendRaw(z.FILE_ACCEPT, 0, t, 0, B > 0 ? He({ offset: B }) : void 0);
        const C = Kt(T);
        return (C === "path" && p === "node" || C && C !== "path") && await P.saveTo(T, { keepPartial: !!I.keepPartial }), P;
      },
      reject: (g = "REJECTED") => {
        H || (H = !0, this.peer.sendRaw(z.FILE_REJECT, 0, t, 0, Te(g)));
      }
    };
    this.peer.core.listenerCount("file") > 0 ? this.peer.core.emit("file", this.peer, F) : F.reject("No handler registered for file offers");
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
    const p = c().getReader();
    let h = 0;
    for (; ; ) {
      const { done: y, value: m } = await p.read();
      if (y) break;
      if (h += m.length, h > t)
        throw p.cancel().catch(() => {
        }), new RangeError(`prefix has more than ${t} bytes`);
      n.update(m);
    }
    if (h !== t) throw new RangeError(`prefix has ${h} bytes, expected exactly ${t}`);
  }
  handleControl(e, t) {
    const n = this.transfers.get(t.channelId);
    if (n) {
      if (e === z.FILE_ACCEPT && n.accept) n.accept(t.payload);
      else if (e === z.FILE_REJECT && n.reject) n.reject(ta(t.payload, "REJECTED"));
      else if (e === z.FILE_DATA && n.data) n.data(t.payload);
      else if (e === z.FILE_END && n.end) n.end(t.payload);
      else if (e === z.ACK && n.ack) n.ack();
      else if (e === z.ABORT && n.abort) {
        const { reason: i, code: a } = yr(t.payload, "ABORTED");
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
const Fr = 64;
class ua {
  constructor(e) {
    this.peer = e, this.streams = /* @__PURE__ */ new Map(), this.writers = /* @__PURE__ */ new Map(), this.closing = /* @__PURE__ */ new Map(), this.live = /* @__PURE__ */ new Set();
  }
  async createStream(e = {}) {
    if (this.peer.closed) throw new q("PEER_CLOSED", "Peer closed");
    const t = He(e), n = this.peer.nextChannelId();
    let i = 0;
    this.peer.flow.open(n), this.peer.sendRaw(z.STREAM_OPEN, 0, n, 0, t);
    const a = new WritableStream({
      write: async (c) => {
        if (this.peer.closed) throw new q("PEER_CLOSED", "Peer closed");
        let p = c instanceof Uint8Array ? c : new Uint8Array(c), h = 0;
        const y = this.peer.core.opts.chunkSize;
        for (; h < p.length; ) {
          if (this.peer.closed) throw new q("PEER_CLOSED", "Peer closed");
          const m = p.subarray(h, h + y);
          await this.peer.flow.acquire(n, m.length), this.peer.sendRaw(z.STREAM_DATA, 0, n, i++, m), h += m.length;
        }
      },
      // close() resolve quando o receptor confirmar o END (ACK).
      close: () => {
        if (this.writers.delete(n), this.peer.flow.release(n), this.peer.closed) throw new q("PEER_CLOSED", "Peer closed");
        return new Promise((c, p) => {
          const h = setTimeout(() => {
            this.closing.delete(n), p(new q("TIMEOUT", "Stream end not acknowledged"));
          }, this.peer.core.opts.messageTimeout || 3e4);
          this.closing.set(n, { resolve: c, reject: p, to: h }), this.peer.sendRaw(z.STREAM_END, ar.FIN, n, i);
        });
      },
      abort: (c) => {
        this.writers.delete(n), this.peer.flow.release(n), this.peer.sendRaw(z.ABORT, 0, n, 0, Te(c || "ABORTED"));
      }
    });
    return this.writers.set(n, a), a;
  }
  handleOpen(e) {
    const t = e.channelId, n = (c) => {
      this.peer.sendRaw(z.ABORT, 0, t, 0, Te(c || "ABORTED"));
    };
    if (this.streams.has(t)) {
      this.peer.core.emit("error", new q("PROTOCOL", `Duplicate STREAM_OPEN on channel ${t}`));
      return;
    }
    if (this.live.size >= Fr) {
      this.peer.sendRaw(
        z.ABORT,
        0,
        t,
        0,
        Te(`Too many open streams (max ${Fr})`, "TOO_LARGE")
      ), this.peer.core.emit("error", new q("TOO_LARGE", `Peer opened more than ${Fr} simultaneous streams`));
      return;
    }
    let i;
    try {
      i = We(e.payload);
    } catch {
      this.peer.core.emit("error", new q("PROTOCOL", "Invalid stream metadata")), n("Invalid stream metadata");
      return;
    }
    if (this.peer.core.listenerCount("stream") === 0) {
      n("No handler registered for streams");
      return;
    }
    const a = yo(this.peer, t, {
      onCancel: (c) => {
        this.streams.delete(t), n(c);
      },
      onOverflow: (c) => {
        this.streams.delete(t), this.peer.sendRaw(z.ABORT, 0, t, 0, Te(c.message, c.code)), this.peer.core.emit("error", c);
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
    t && (t.end(), this.streams.delete(e.channelId), this.peer.sendRaw(z.ACK, 0, e.channelId, 0));
  }
  handleAck(e) {
    const t = this.closing.get(e.channelId);
    t && (clearTimeout(t.to), this.closing.delete(e.channelId), t.resolve());
  }
  handleAbort(e) {
    const t = e.channelId, { reason: n, code: i } = yr(e.payload, "Stream aborted by remote peer"), a = this.streams.get(t);
    a && (a.error(new q(i, n)), this.streams.delete(t)), this.writers.delete(t) && this.peer.flow.release(t);
    const c = this.closing.get(t);
    c && (clearTimeout(c.to), this.closing.delete(t), c.reject(new q(i, n)));
  }
  destroy() {
    for (const e of this.streams.values())
      e.error(new q("PEER_CLOSED", "Peer closed"));
    for (const e of this.closing.values())
      clearTimeout(e.to), e.reject(new q("PEER_CLOSED", "Peer closed"));
    this.streams.clear(), this.live.clear(), this.writers.clear(), this.closing.clear();
  }
}
const ha = 32, da = 2500;
class pa {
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
    return this.peer.sendRaw(z.MEDIA_INFO, 0, 0, 0, He({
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
      if (t = We(e.payload), !t || typeof t.id != "string") throw new Error("invalid");
    } catch {
      this.peer.core.emit("error", new q("PROTOCOL", "Invalid MEDIA_INFO payload"));
      return;
    }
    if (this.waitingStreams.get(t.id)) {
      this._emit(t.id, t.meta);
      return;
    }
    this.pendingMeta.size >= ha && this.pendingMeta.delete(this.pendingMeta.keys().next().value), this.pendingMeta.set(t.id, t.meta);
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
    const t = setTimeout(() => this._emit(e.id, { type: "unknown" }), da);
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
const ya = () => {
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
}, ri = (r) => new RegExp("^" + r.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$"), ga = (r, e) => {
  let t = !1;
  for (const n of String(r).split(/[\s,]+/).filter(Boolean))
    if (n.startsWith("-")) {
      if (ri(n.slice(1)).test(e)) return !1;
    } else ri(n).test(e) && (t = !0);
  return t;
};
let Jt = null;
const ma = () => {
  Jt = ya();
}, vt = (r) => {
  const e = "peerlink:" + r;
  return (...t) => {
    if (Jt === null && ma(), !Jt || !ga(Jt, e)) return;
    const [n, ...i] = t;
    try {
      typeof n == "string" ? console.debug(`[${e}] ${n}`, ...i) : console.debug(`[${e}]`, ...t);
    } catch {
    }
  };
}, Ie = (r) => typeof r == "string" ? r.slice(0, 8) : String(r), Ct = vt("peer"), zt = 8, _a = 3e4, ni = 15e3, wa = 64, ba = /^[0-9a-f]{32}$/, Ea = /^[0-9a-f]{64}$/, va = /^a=fingerprint:[ \t]*(\S+)[ \t]+(\S+)/im, ii = (r) => {
  const e = r && typeof r.sdp == "string" ? r.sdp.match(va) : null;
  return e ? (e[1] + " " + e[2]).toLowerCase() : "";
}, oi = (r, e) => [
  Ks,
  // fixo em v2 (ver protocol.js): igual entre v2 e v3
  r.id,
  e.id,
  r.nonce,
  e.nonce,
  r.fingerprint,
  e.fingerprint
].join("|"), Ue = "remote", It = "local", Sa = {
  [z.MSG]: Ue,
  [z.MSG_REPLY]: Ue,
  [z.FILE_OFFER]: Ue,
  [z.FILE_DATA]: Ue,
  [z.FILE_END]: Ue,
  [z.STREAM_OPEN]: Ue,
  [z.STREAM_DATA]: Ue,
  [z.STREAM_END]: Ue,
  [z.CREDIT]: It,
  [z.ACK]: It,
  [z.FILE_ACCEPT]: It,
  [z.FILE_REJECT]: It
}, Ta = 4294967295;
class Aa extends Lt {
  // swarm: o Swarm por onde a conexão chegou (autenticação e peer.source).
  // Sem ele (ex.: testes), vale a sala da instância.
  constructor(e, t, n = null) {
    super(), this.core = e, this._swarm = n || e._room || null, this.peer = t, this.onListenerError = e.onListenerError, this.channel = t._channel || null, this.closed = !1, this._closeReason = null, this.id = t.id || null, this.latency = 0, this.lastSeen = Le(), this._lastTrafficSent = -1 / 0, this._lastTrafficSeen = -1 / 0, this._lastPong = -1 / 0, this._heartbeatTimer = null, this.ready = !1, this._helloReceived = !1, this.isArbiter = !1, this._channelParity = null, this._channelCounter = 0, this.protocolVersion = null, this.authenticated = !1, this._nonce = xn(16, e.opts.cryptoAdapter && e.opts.cryptoAdapter.randomBytes), this._remoteNonce = null, this._heldFrames = null, this._handshakeTimer = Re(setTimeout(() => {
      this.ready || this.closed || (Ct("handshake não concluído em %d ms, fechando", ni), this._close("timeout"));
    }, ni)), e._handles && e._handles.add(this), this.flow = new Zs(this), this.msg = new sa(this), this.files = new fa(this), this.streams = new ua(this), this.media = new pa(this), this._sdpTransforms = [];
    const i = typeof this.peer.sdpTransform == "function" ? this.peer.sdpTransform : (a) => a;
    this.peer.sdpTransform = (a) => this._applySdpTransforms(i(a)), typeof e.opts.sdpTransform == "function" && this.addSdpTransform(e.opts.sdpTransform), this.peer.on("data", (a) => this._onData(a)), this.peer.on("close", () => this._close("connection")), this.peer.on("error", (a) => {
      this._close("connection");
    }), this.peer.on("signal", (a) => {
      this.peer.connected && !this.closed && this.sendRaw(z.RENEGOTIATE, 0, 0, 0, He(a));
    }), this.peer.on("stream", (a) => {
      this.media.handleStream(a);
    }), this.peer.connected ? this._onConnect() : (this._heldFrames = [], this.peer.once("connect", () => this._onConnect()));
  }
  _onConnect() {
    if (this.closed) return;
    this.channel = this.peer._channel;
    const e = { v: kr, id: this.core.id, auth: !!this._secret() };
    e.auth && (e.nonce = this._nonce), this.sendRaw(z.HELLO, 0, 0, 0, He(e)), this._releaseFrames();
  }
  nextChannelId() {
    if (this._channelParity === null)
      throw new q("PROTOCOL", "Peer handshake not complete");
    const e = this._channelCounter;
    return this._channelCounter += 2, this._channelCounter > Ta && (this._channelCounter = this._firstChannelId()), e;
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
        this.peer.send(Js(e, t, n, i, a)), e !== z.PING && e !== z.PONG && (this._lastTrafficSent = Le());
      } catch {
        this._close("connection");
      }
  }
  _onData(e) {
    if (this.closed) return;
    this.lastSeen = Le();
    const t = e instanceof Uint8Array ? e : new Uint8Array(e);
    if (t.length > Bt + cr) {
      this.core.emit("error", new q("PROTOCOL", `Frame too large: ${t.length} bytes`));
      return;
    }
    const n = Xs(t);
    if (!n) {
      this.core.emit("error", new q("PROTOCOL", "Malformed binary frame received"));
      return;
    }
    if (n.type !== z.PING && n.type !== z.PONG && (this._lastTrafficSeen = this.lastSeen), this._heldFrames) {
      if (this._heldFrames.length >= wa) {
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
    if (e.type === z.HELLO) {
      this._onHello(e);
      return;
    }
    if (e.type === z.AUTH) {
      this._onAuth(e);
      return;
    }
    if (e.type === z.HELLO_ACK) {
      this._onHelloAck();
      return;
    }
    if (!this.ready) {
      this.core.emit("error", new q("PROTOCOL", `Frame type ${e.type} received before HELLO`));
      return;
    }
    const t = Sa[e.type];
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
      if (t = We(e.payload), !t || typeof t != "object") throw new Error("not an object");
    } catch {
      this.core.emit("error", new q("PROTOCOL", "Invalid HELLO payload")), this._close("protocol");
      return;
    }
    const n = t.v === void 0 ? 1 : t.v;
    if (!Number.isSafeInteger(n) || n < Zn) {
      this.core.emit("error", new q(
        "PROTOCOL",
        `Incompatible peer protocol version ${n} (this peer speaks ${Zn}..${kr})`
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
      if (typeof t.nonce != "string" || !ba.test(t.nonce)) {
        this.core.emit("error", new q("PROTOCOL", "Invalid HELLO nonce")), this._close("protocol");
        return;
      }
    } else if (a) {
      this.core.emit("error", new q("AUTH_FAILED", "Peer did not authenticate with the secret")), this._close("auth");
      return;
    }
    if (this._helloReceived = !0, this.id = i, this.protocolVersion = Math.min(n, kr), this._channelParity = this.core.id < i ? 0 : 1, this._channelCounter = this._firstChannelId(), this.isArbiter = this.core.id < i, a) {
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
      return { local: ii(e && e.localDescription), remote: ii(e && e.remoteDescription) };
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
    const { local: e, remote: t } = this._authParties(), n = await this.core.opts.cryptoAdapter.hmacSha256(this._secret(), oi(e, t));
    this.sendRaw(z.AUTH, 0, 0, 0, He({ proof: n }));
  }
  _onAuth(e) {
    if (!this._secret() || !this._helloReceived || this.authenticated) {
      this.core.emit("error", new q("PROTOCOL", "Unexpected AUTH")), this._close("protocol");
      return;
    }
    let t;
    try {
      t = We(e.payload).proof;
    } catch {
    }
    if (typeof t != "string" || !Ea.test(t)) {
      this.core.emit("error", new q("PROTOCOL", "Invalid AUTH payload")), this._close("protocol");
      return;
    }
    this._holdFrames(this._verifyAuth(t));
  }
  async _verifyAuth(e) {
    const { local: t, remote: n } = this._authParties(), i = await this.core.opts.cryptoAdapter.hmacSha256(this._secret(), oi(n, t));
    if (!this.closed) {
      if (!ra(e, i)) {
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
    this.sendRaw(z.HELLO_ACK, 0, 0, 0), this._announce();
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
    return this.isArbiter ? !(n - this._lastTrafficSeen < e && n - this._lastTrafficSent < e) : i > 1.5 * e || n - this._lastPong > _a;
  }
  _sendPing() {
    const e = new Uint8Array(zt);
    new DataView(e.buffer).setFloat64(0, Le(), !1), this.sendRaw(z.PING, 0, 0, 0, e);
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
    if (e.type === z.CREDIT) {
      if (e.payload && e.payload.byteLength >= 4) {
        const t = new DataView(e.payload.buffer, e.payload.byteOffset).getUint32(0, !1);
        this.flow.addCredits(e.channelId, t);
      }
      return;
    }
    if (e.type === z.MSG)
      this.msg.handleMsg(e, !1);
    else if (e.type === z.MSG_REPLY)
      this.msg.handleMsg(e, !0);
    else if (e.type === z.FILE_OFFER)
      this.files.handleOffer(e);
    else if (e.type >= 17 && e.type <= 20)
      this.files.handleControl(e.type, e);
    else if (e.type === z.STREAM_OPEN)
      this.streams.handleOpen(e);
    else if (e.type === z.STREAM_DATA)
      this.streams.handleData(e);
    else if (e.type === z.STREAM_END)
      this.streams.handleEnd(e);
    else if (e.type === z.ACK)
      this.msg.handleAck(e), this.files.handleControl(e.type, e), this.streams.handleAck(e);
    else if (e.type === z.ABORT)
      this.msg.handleAbort(e), this.files.handleControl(e.type, e), this.streams.handleAbort(e);
    else if (e.type === z.MEDIA_INFO)
      this.media.handleMediaInfo(e);
    else if (e.type === z.PING)
      e.payload && e.payload.byteLength === zt && this.sendRaw(z.PONG, 0, 0, 0, e.payload);
    else if (e.type === z.PONG)
      this._onPong(e.payload);
    else if (e.type === z.RENEGOTIATE) {
      let t;
      try {
        t = We(e.payload);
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
function mo(r) {
  return r && r.__esModule && Object.prototype.hasOwnProperty.call(r, "default") ? r.default : r;
}
function Ra(r) {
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
var gr = { exports: {} };
function Oa(r) {
  return r && r.__esModule && Object.prototype.hasOwnProperty.call(r, "default") ? r.default : r;
}
var _o = { exports: {} }, be = _o.exports = {}, Be, Me;
function hn() {
  throw new Error("setTimeout has not been defined");
}
function dn() {
  throw new Error("clearTimeout has not been defined");
}
(function() {
  try {
    typeof setTimeout == "function" ? Be = setTimeout : Be = hn;
  } catch {
    Be = hn;
  }
  try {
    typeof clearTimeout == "function" ? Me = clearTimeout : Me = dn;
  } catch {
    Me = dn;
  }
})();
function wo(r) {
  if (Be === setTimeout)
    return setTimeout(r, 0);
  if ((Be === hn || !Be) && setTimeout)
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
function Ca(r) {
  if (Me === clearTimeout)
    return clearTimeout(r);
  if ((Me === dn || !Me) && clearTimeout)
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
var $e = [], gt = !1, Qe, Xt = -1;
function Ia() {
  !gt || !Qe || (gt = !1, Qe.length ? $e = Qe.concat($e) : Xt = -1, $e.length && bo());
}
function bo() {
  if (!gt) {
    var r = wo(Ia);
    gt = !0;
    for (var e = $e.length; e; ) {
      for (Qe = $e, $e = []; ++Xt < e; )
        Qe && Qe[Xt].run();
      Xt = -1, e = $e.length;
    }
    Qe = null, gt = !1, Ca(r);
  }
}
be.nextTick = function(r) {
  var e = new Array(arguments.length - 1);
  if (arguments.length > 1)
    for (var t = 1; t < arguments.length; t++)
      e[t - 1] = arguments[t];
  $e.push(new Eo(r, e)), $e.length === 1 && !gt && wo(bo);
};
function Eo(r, e) {
  this.fun = r, this.array = e;
}
Eo.prototype.run = function() {
  this.fun.apply(null, this.array);
};
be.title = "browser";
be.browser = !0;
be.env = {};
be.argv = [];
be.version = "";
be.versions = {};
function Ge() {
}
be.on = Ge;
be.addListener = Ge;
be.once = Ge;
be.off = Ge;
be.removeListener = Ge;
be.removeAllListeners = Ge;
be.emit = Ge;
be.prependListener = Ge;
be.prependOnceListener = Ge;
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
var xa = _o.exports;
const ee = /* @__PURE__ */ Oa(xa);
var tt = {};
(function(r) {
  Object.defineProperties(r, { __esModule: { value: !0 }, [Symbol.toStringTag]: { value: "Module" } });
  var e = {}, t = {};
  t.byteLength = m, t.toByteArray = R, t.fromByteArray = H;
  for (var n = [], i = [], a = typeof Uint8Array < "u" ? Uint8Array : Array, c = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", p = 0, h = c.length; p < h; ++p)
    n[p] = c[p], i[c.charCodeAt(p)] = p;
  i[45] = 62, i[95] = 63;
  function y(E) {
    var T = E.length;
    if (T % 4 > 0)
      throw new Error("Invalid string. Length must be a multiple of 4");
    var I = E.indexOf("=");
    I === -1 && (I = T);
    var A = I === T ? 0 : 4 - I % 4;
    return [I, A];
  }
  function m(E) {
    var T = y(E), I = T[0], A = T[1];
    return (I + A) * 3 / 4 - A;
  }
  function S(E, T, I) {
    return (T + I) * 3 / 4 - I;
  }
  function R(E) {
    var T, I = y(E), A = I[0], B = I[1], C = new a(S(E, A, B)), U = 0, j = B > 0 ? A - 4 : A, Y;
    for (Y = 0; Y < j; Y += 4)
      T = i[E.charCodeAt(Y)] << 18 | i[E.charCodeAt(Y + 1)] << 12 | i[E.charCodeAt(Y + 2)] << 6 | i[E.charCodeAt(Y + 3)], C[U++] = T >> 16 & 255, C[U++] = T >> 8 & 255, C[U++] = T & 255;
    return B === 2 && (T = i[E.charCodeAt(Y)] << 2 | i[E.charCodeAt(Y + 1)] >> 4, C[U++] = T & 255), B === 1 && (T = i[E.charCodeAt(Y)] << 10 | i[E.charCodeAt(Y + 1)] << 4 | i[E.charCodeAt(Y + 2)] >> 2, C[U++] = T >> 8 & 255, C[U++] = T & 255), C;
  }
  function D(E) {
    return n[E >> 18 & 63] + n[E >> 12 & 63] + n[E >> 6 & 63] + n[E & 63];
  }
  function P(E, T, I) {
    for (var A, B = [], C = T; C < I; C += 3)
      A = (E[C] << 16 & 16711680) + (E[C + 1] << 8 & 65280) + (E[C + 2] & 255), B.push(D(A));
    return B.join("");
  }
  function H(E) {
    for (var T, I = E.length, A = I % 3, B = [], C = 16383, U = 0, j = I - A; U < j; U += C)
      B.push(P(E, U, U + C > j ? j : U + C));
    return A === 1 ? (T = E[I - 1], B.push(
      n[T >> 2] + n[T << 4 & 63] + "=="
    )) : A === 2 && (T = (E[I - 2] << 8) + E[I - 1], B.push(
      n[T >> 10] + n[T >> 4 & 63] + n[T << 2 & 63] + "="
    )), B.join("");
  }
  var F = {};
  /*! ieee754. BSD-3-Clause License. Feross Aboukhadijeh <https://feross.org/opensource> */
  F.read = function(E, T, I, A, B) {
    var C, U, j = B * 8 - A - 1, Y = (1 << j) - 1, X = Y >> 1, v = -7, Z = I ? B - 1 : 0, te = I ? -1 : 1, oe = E[T + Z];
    for (Z += te, C = oe & (1 << -v) - 1, oe >>= -v, v += j; v > 0; C = C * 256 + E[T + Z], Z += te, v -= 8)
      ;
    for (U = C & (1 << -v) - 1, C >>= -v, v += A; v > 0; U = U * 256 + E[T + Z], Z += te, v -= 8)
      ;
    if (C === 0)
      C = 1 - X;
    else {
      if (C === Y)
        return U ? NaN : (oe ? -1 : 1) * (1 / 0);
      U = U + Math.pow(2, A), C = C - X;
    }
    return (oe ? -1 : 1) * U * Math.pow(2, C - A);
  }, F.write = function(E, T, I, A, B, C) {
    var U, j, Y, X = C * 8 - B - 1, v = (1 << X) - 1, Z = v >> 1, te = B === 23 ? Math.pow(2, -24) - Math.pow(2, -77) : 0, oe = A ? 0 : C - 1, de = A ? 1 : -1, ye = T < 0 || T === 0 && 1 / T < 0 ? 1 : 0;
    for (T = Math.abs(T), isNaN(T) || T === 1 / 0 ? (j = isNaN(T) ? 1 : 0, U = v) : (U = Math.floor(Math.log(T) / Math.LN2), T * (Y = Math.pow(2, -U)) < 1 && (U--, Y *= 2), U + Z >= 1 ? T += te / Y : T += te * Math.pow(2, 1 - Z), T * Y >= 2 && (U++, Y /= 2), U + Z >= v ? (j = 0, U = v) : U + Z >= 1 ? (j = (T * Y - 1) * Math.pow(2, B), U = U + Z) : (j = T * Math.pow(2, Z - 1) * Math.pow(2, B), U = 0)); B >= 8; E[I + oe] = j & 255, oe += de, j /= 256, B -= 8)
      ;
    for (U = U << B | j, X += B; X > 0; E[I + oe] = U & 255, oe += de, U /= 256, X -= 8)
      ;
    E[I + oe - de] |= ye * 128;
  };
  /*!
   * The buffer module from node.js, for the browser.
   *
   * @author   Feross Aboukhadijeh <https://feross.org>
   * @license  MIT
   */
  (function(E) {
    const T = t, I = F, A = typeof Symbol == "function" && typeof Symbol.for == "function" ? Symbol.for("nodejs.util.inspect.custom") : null;
    E.Buffer = v, E.SlowBuffer = L, E.INSPECT_MAX_BYTES = 50;
    const B = 2147483647;
    E.kMaxLength = B;
    const { Uint8Array: C, ArrayBuffer: U, SharedArrayBuffer: j } = globalThis;
    v.TYPED_ARRAY_SUPPORT = Y(), !v.TYPED_ARRAY_SUPPORT && typeof console < "u" && typeof console.error == "function" && console.error(
      "This browser lacks typed array (Uint8Array) support which is required by `buffer` v5.x. Use `buffer` v4.x if you require old browser support."
    );
    function Y() {
      try {
        const l = new C(1), o = { foo: function() {
          return 42;
        } };
        return Object.setPrototypeOf(o, C.prototype), Object.setPrototypeOf(l, o), l.foo() === 42;
      } catch {
        return !1;
      }
    }
    Object.defineProperty(v.prototype, "parent", {
      enumerable: !0,
      get: function() {
        if (v.isBuffer(this))
          return this.buffer;
      }
    }), Object.defineProperty(v.prototype, "offset", {
      enumerable: !0,
      get: function() {
        if (v.isBuffer(this))
          return this.byteOffset;
      }
    });
    function X(l) {
      if (l > B)
        throw new RangeError('The value "' + l + '" is invalid for option "size"');
      const o = new C(l);
      return Object.setPrototypeOf(o, v.prototype), o;
    }
    function v(l, o, s) {
      if (typeof l == "number") {
        if (typeof o == "string")
          throw new TypeError(
            'The "string" argument must be of type string. Received type number'
          );
        return de(l);
      }
      return Z(l, o, s);
    }
    v.poolSize = 8192;
    function Z(l, o, s) {
      if (typeof l == "string")
        return ye(l, o);
      if (U.isView(l))
        return he(l);
      if (l == null)
        throw new TypeError(
          "The first argument must be one of type string, Buffer, ArrayBuffer, Array, or Array-like Object. Received type " + typeof l
        );
      if (ke(l, U) || l && ke(l.buffer, U) || typeof j < "u" && (ke(l, j) || l && ke(l.buffer, j)))
        return _e(l, o, s);
      if (typeof l == "number")
        throw new TypeError(
          'The "value" argument must not be of type number. Received type number'
        );
      const u = l.valueOf && l.valueOf();
      if (u != null && u !== l)
        return v.from(u, o, s);
      const _ = Se(l);
      if (_) return _;
      if (typeof Symbol < "u" && Symbol.toPrimitive != null && typeof l[Symbol.toPrimitive] == "function")
        return v.from(l[Symbol.toPrimitive]("string"), o, s);
      throw new TypeError(
        "The first argument must be one of type string, Buffer, ArrayBuffer, Array, or Array-like Object. Received type " + typeof l
      );
    }
    v.from = function(l, o, s) {
      return Z(l, o, s);
    }, Object.setPrototypeOf(v.prototype, C.prototype), Object.setPrototypeOf(v, C);
    function te(l) {
      if (typeof l != "number")
        throw new TypeError('"size" argument must be of type number');
      if (l < 0)
        throw new RangeError('The value "' + l + '" is invalid for option "size"');
    }
    function oe(l, o, s) {
      return te(l), l <= 0 ? X(l) : o !== void 0 ? typeof s == "string" ? X(l).fill(o, s) : X(l).fill(o) : X(l);
    }
    v.alloc = function(l, o, s) {
      return oe(l, o, s);
    };
    function de(l) {
      return te(l), X(l < 0 ? 0 : O(l) | 0);
    }
    v.allocUnsafe = function(l) {
      return de(l);
    }, v.allocUnsafeSlow = function(l) {
      return de(l);
    };
    function ye(l, o) {
      if ((typeof o != "string" || o === "") && (o = "utf8"), !v.isEncoding(o))
        throw new TypeError("Unknown encoding: " + o);
      const s = W(l, o) | 0;
      let u = X(s);
      const _ = u.write(l, o);
      return _ !== s && (u = u.slice(0, _)), u;
    }
    function ue(l) {
      const o = l.length < 0 ? 0 : O(l.length) | 0, s = X(o);
      for (let u = 0; u < o; u += 1)
        s[u] = l[u] & 255;
      return s;
    }
    function he(l) {
      if (ke(l, C)) {
        const o = new C(l);
        return _e(o.buffer, o.byteOffset, o.byteLength);
      }
      return ue(l);
    }
    function _e(l, o, s) {
      if (o < 0 || l.byteLength < o)
        throw new RangeError('"offset" is outside of buffer bounds');
      if (l.byteLength < o + (s || 0))
        throw new RangeError('"length" is outside of buffer bounds');
      let u;
      return o === void 0 && s === void 0 ? u = new C(l) : s === void 0 ? u = new C(l, o) : u = new C(l, o, s), Object.setPrototypeOf(u, v.prototype), u;
    }
    function Se(l) {
      if (v.isBuffer(l)) {
        const o = O(l.length) | 0, s = X(o);
        return s.length === 0 || l.copy(s, 0, 0, o), s;
      }
      if (l.length !== void 0)
        return typeof l.length != "number" || Ir(l.length) ? X(0) : ue(l);
      if (l.type === "Buffer" && Array.isArray(l.data))
        return ue(l.data);
    }
    function O(l) {
      if (l >= B)
        throw new RangeError("Attempt to allocate Buffer larger than maximum size: 0x" + B.toString(16) + " bytes");
      return l | 0;
    }
    function L(l) {
      return +l != l && (l = 0), v.alloc(+l);
    }
    v.isBuffer = function(o) {
      return o != null && o._isBuffer === !0 && o !== v.prototype;
    }, v.compare = function(o, s) {
      if (ke(o, C) && (o = v.from(o, o.offset, o.byteLength)), ke(s, C) && (s = v.from(s, s.offset, s.byteLength)), !v.isBuffer(o) || !v.isBuffer(s))
        throw new TypeError(
          'The "buf1", "buf2" arguments must be one of type Buffer or Uint8Array'
        );
      if (o === s) return 0;
      let u = o.length, _ = s.length;
      for (let x = 0, M = Math.min(u, _); x < M; ++x)
        if (o[x] !== s[x]) {
          u = o[x], _ = s[x];
          break;
        }
      return u < _ ? -1 : _ < u ? 1 : 0;
    }, v.isEncoding = function(o) {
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
    }, v.concat = function(o, s) {
      if (!Array.isArray(o))
        throw new TypeError('"list" argument must be an Array of Buffers');
      if (o.length === 0)
        return v.alloc(0);
      let u;
      if (s === void 0)
        for (s = 0, u = 0; u < o.length; ++u)
          s += o[u].length;
      const _ = v.allocUnsafe(s);
      let x = 0;
      for (u = 0; u < o.length; ++u) {
        let M = o[u];
        if (ke(M, C))
          x + M.length > _.length ? (v.isBuffer(M) || (M = v.from(M)), M.copy(_, x)) : C.prototype.set.call(
            _,
            M,
            x
          );
        else if (v.isBuffer(M))
          M.copy(_, x);
        else
          throw new TypeError('"list" argument must be an Array of Buffers');
        x += M.length;
      }
      return _;
    };
    function W(l, o) {
      if (v.isBuffer(l))
        return l.length;
      if (U.isView(l) || ke(l, U))
        return l.byteLength;
      if (typeof l != "string")
        throw new TypeError(
          'The "string" argument must be one of type string, Buffer, or ArrayBuffer. Received type ' + typeof l
        );
      const s = l.length, u = arguments.length > 2 && arguments[2] === !0;
      if (!u && s === 0) return 0;
      let _ = !1;
      for (; ; )
        switch (o) {
          case "ascii":
          case "latin1":
          case "binary":
            return s;
          case "utf8":
          case "utf-8":
            return Cr(l).length;
          case "ucs2":
          case "ucs-2":
          case "utf16le":
          case "utf-16le":
            return s * 2;
          case "hex":
            return s >>> 1;
          case "base64":
            return Vn(l).length;
          default:
            if (_)
              return u ? -1 : Cr(l).length;
            o = ("" + o).toLowerCase(), _ = !0;
        }
    }
    v.byteLength = W;
    function J(l, o, s) {
      let u = !1;
      if ((o === void 0 || o < 0) && (o = 0), o > this.length || ((s === void 0 || s > this.length) && (s = this.length), s <= 0) || (s >>>= 0, o >>>= 0, s <= o))
        return "";
      for (l || (l = "utf8"); ; )
        switch (l) {
          case "hex":
            return nt(this, o, s);
          case "utf8":
          case "utf-8":
            return ae(this, o, s);
          case "ascii":
            return Pe(this, o, s);
          case "latin1":
          case "binary":
            return N(this, o, s);
          case "base64":
            return V(this, o, s);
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
    v.prototype._isBuffer = !0;
    function w(l, o, s) {
      const u = l[o];
      l[o] = l[s], l[s] = u;
    }
    v.prototype.swap16 = function() {
      const o = this.length;
      if (o % 2 !== 0)
        throw new RangeError("Buffer size must be a multiple of 16-bits");
      for (let s = 0; s < o; s += 2)
        w(this, s, s + 1);
      return this;
    }, v.prototype.swap32 = function() {
      const o = this.length;
      if (o % 4 !== 0)
        throw new RangeError("Buffer size must be a multiple of 32-bits");
      for (let s = 0; s < o; s += 4)
        w(this, s, s + 3), w(this, s + 1, s + 2);
      return this;
    }, v.prototype.swap64 = function() {
      const o = this.length;
      if (o % 8 !== 0)
        throw new RangeError("Buffer size must be a multiple of 64-bits");
      for (let s = 0; s < o; s += 8)
        w(this, s, s + 7), w(this, s + 1, s + 6), w(this, s + 2, s + 5), w(this, s + 3, s + 4);
      return this;
    }, v.prototype.toString = function() {
      const o = this.length;
      return o === 0 ? "" : arguments.length === 0 ? ae(this, 0, o) : J.apply(this, arguments);
    }, v.prototype.toLocaleString = v.prototype.toString, v.prototype.equals = function(o) {
      if (!v.isBuffer(o)) throw new TypeError("Argument must be a Buffer");
      return this === o ? !0 : v.compare(this, o) === 0;
    }, v.prototype.inspect = function() {
      let o = "";
      const s = E.INSPECT_MAX_BYTES;
      return o = this.toString("hex", 0, s).replace(/(.{2})/g, "$1 ").trim(), this.length > s && (o += " ... "), "<Buffer " + o + ">";
    }, A && (v.prototype[A] = v.prototype.inspect), v.prototype.compare = function(o, s, u, _, x) {
      if (ke(o, C) && (o = v.from(o, o.offset, o.byteLength)), !v.isBuffer(o))
        throw new TypeError(
          'The "target" argument must be one of type Buffer or Uint8Array. Received type ' + typeof o
        );
      if (s === void 0 && (s = 0), u === void 0 && (u = o ? o.length : 0), _ === void 0 && (_ = 0), x === void 0 && (x = this.length), s < 0 || u > o.length || _ < 0 || x > this.length)
        throw new RangeError("out of range index");
      if (_ >= x && s >= u)
        return 0;
      if (_ >= x)
        return -1;
      if (s >= u)
        return 1;
      if (s >>>= 0, u >>>= 0, _ >>>= 0, x >>>= 0, this === o) return 0;
      let M = x - _, re = u - s;
      const ge = Math.min(M, re), pe = this.slice(_, x), me = o.slice(s, u);
      for (let fe = 0; fe < ge; ++fe)
        if (pe[fe] !== me[fe]) {
          M = pe[fe], re = me[fe];
          break;
        }
      return M < re ? -1 : re < M ? 1 : 0;
    };
    function b(l, o, s, u, _) {
      if (l.length === 0) return -1;
      if (typeof s == "string" ? (u = s, s = 0) : s > 2147483647 ? s = 2147483647 : s < -2147483648 && (s = -2147483648), s = +s, Ir(s) && (s = _ ? 0 : l.length - 1), s < 0 && (s = l.length + s), s >= l.length) {
        if (_) return -1;
        s = l.length - 1;
      } else if (s < 0)
        if (_) s = 0;
        else return -1;
      if (typeof o == "string" && (o = v.from(o, u)), v.isBuffer(o))
        return o.length === 0 ? -1 : k(l, o, s, u, _);
      if (typeof o == "number")
        return o = o & 255, typeof C.prototype.indexOf == "function" ? _ ? C.prototype.indexOf.call(l, o, s) : C.prototype.lastIndexOf.call(l, o, s) : k(l, [o], s, u, _);
      throw new TypeError("val must be string, number or Buffer");
    }
    function k(l, o, s, u, _) {
      let x = 1, M = l.length, re = o.length;
      if (u !== void 0 && (u = String(u).toLowerCase(), u === "ucs2" || u === "ucs-2" || u === "utf16le" || u === "utf-16le")) {
        if (l.length < 2 || o.length < 2)
          return -1;
        x = 2, M /= 2, re /= 2, s /= 2;
      }
      function ge(me, fe) {
        return x === 1 ? me[fe] : me.readUInt16BE(fe * x);
      }
      let pe;
      if (_) {
        let me = -1;
        for (pe = s; pe < M; pe++)
          if (ge(l, pe) === ge(o, me === -1 ? 0 : pe - me)) {
            if (me === -1 && (me = pe), pe - me + 1 === re) return me * x;
          } else
            me !== -1 && (pe -= pe - me), me = -1;
      } else
        for (s + re > M && (s = M - re), pe = s; pe >= 0; pe--) {
          let me = !0;
          for (let fe = 0; fe < re; fe++)
            if (ge(l, pe + fe) !== ge(o, fe)) {
              me = !1;
              break;
            }
          if (me) return pe;
        }
      return -1;
    }
    v.prototype.includes = function(o, s, u) {
      return this.indexOf(o, s, u) !== -1;
    }, v.prototype.indexOf = function(o, s, u) {
      return b(this, o, s, u, !0);
    }, v.prototype.lastIndexOf = function(o, s, u) {
      return b(this, o, s, u, !1);
    };
    function G(l, o, s, u) {
      s = Number(s) || 0;
      const _ = l.length - s;
      u ? (u = Number(u), u > _ && (u = _)) : u = _;
      const x = o.length;
      u > x / 2 && (u = x / 2);
      let M;
      for (M = 0; M < u; ++M) {
        const re = parseInt(o.substr(M * 2, 2), 16);
        if (Ir(re)) return M;
        l[s + M] = re;
      }
      return M;
    }
    function K(l, o, s, u) {
      return qt(Cr(o, l.length - s), l, s, u);
    }
    function f(l, o, s, u) {
      return qt(Rs(o), l, s, u);
    }
    function d(l, o, s, u) {
      return qt(Vn(o), l, s, u);
    }
    function $(l, o, s, u) {
      return qt(Os(o, l.length - s), l, s, u);
    }
    v.prototype.write = function(o, s, u, _) {
      if (s === void 0)
        _ = "utf8", u = this.length, s = 0;
      else if (u === void 0 && typeof s == "string")
        _ = s, u = this.length, s = 0;
      else if (isFinite(s))
        s = s >>> 0, isFinite(u) ? (u = u >>> 0, _ === void 0 && (_ = "utf8")) : (_ = u, u = void 0);
      else
        throw new Error(
          "Buffer.write(string, encoding, offset[, length]) is no longer supported"
        );
      const x = this.length - s;
      if ((u === void 0 || u > x) && (u = x), o.length > 0 && (u < 0 || s < 0) || s > this.length)
        throw new RangeError("Attempt to write outside buffer bounds");
      _ || (_ = "utf8");
      let M = !1;
      for (; ; )
        switch (_) {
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
            return d(this, o, s, u);
          case "ucs2":
          case "ucs-2":
          case "utf16le":
          case "utf-16le":
            return $(this, o, s, u);
          default:
            if (M) throw new TypeError("Unknown encoding: " + _);
            _ = ("" + _).toLowerCase(), M = !0;
        }
    }, v.prototype.toJSON = function() {
      return {
        type: "Buffer",
        data: Array.prototype.slice.call(this._arr || this, 0)
      };
    };
    function V(l, o, s) {
      return o === 0 && s === l.length ? T.fromByteArray(l) : T.fromByteArray(l.slice(o, s));
    }
    function ae(l, o, s) {
      s = Math.min(l.length, s);
      const u = [];
      let _ = o;
      for (; _ < s; ) {
        const x = l[_];
        let M = null, re = x > 239 ? 4 : x > 223 ? 3 : x > 191 ? 2 : 1;
        if (_ + re <= s) {
          let ge, pe, me, fe;
          switch (re) {
            case 1:
              x < 128 && (M = x);
              break;
            case 2:
              ge = l[_ + 1], (ge & 192) === 128 && (fe = (x & 31) << 6 | ge & 63, fe > 127 && (M = fe));
              break;
            case 3:
              ge = l[_ + 1], pe = l[_ + 2], (ge & 192) === 128 && (pe & 192) === 128 && (fe = (x & 15) << 12 | (ge & 63) << 6 | pe & 63, fe > 2047 && (fe < 55296 || fe > 57343) && (M = fe));
              break;
            case 4:
              ge = l[_ + 1], pe = l[_ + 2], me = l[_ + 3], (ge & 192) === 128 && (pe & 192) === 128 && (me & 192) === 128 && (fe = (x & 15) << 18 | (ge & 63) << 12 | (pe & 63) << 6 | me & 63, fe > 65535 && fe < 1114112 && (M = fe));
          }
        }
        M === null ? (M = 65533, re = 1) : M > 65535 && (M -= 65536, u.push(M >>> 10 & 1023 | 55296), M = 56320 | M & 1023), u.push(M), _ += re;
      }
      return ce(u);
    }
    const Q = 4096;
    function ce(l) {
      const o = l.length;
      if (o <= Q)
        return String.fromCharCode.apply(String, l);
      let s = "", u = 0;
      for (; u < o; )
        s += String.fromCharCode.apply(
          String,
          l.slice(u, u += Q)
        );
      return s;
    }
    function Pe(l, o, s) {
      let u = "";
      s = Math.min(l.length, s);
      for (let _ = o; _ < s; ++_)
        u += String.fromCharCode(l[_] & 127);
      return u;
    }
    function N(l, o, s) {
      let u = "";
      s = Math.min(l.length, s);
      for (let _ = o; _ < s; ++_)
        u += String.fromCharCode(l[_]);
      return u;
    }
    function nt(l, o, s) {
      const u = l.length;
      (!o || o < 0) && (o = 0), (!s || s < 0 || s > u) && (s = u);
      let _ = "";
      for (let x = o; x < s; ++x)
        _ += Cs[l[x]];
      return _;
    }
    function Wt(l, o, s) {
      const u = l.slice(o, s);
      let _ = "";
      for (let x = 0; x < u.length - 1; x += 2)
        _ += String.fromCharCode(u[x] + u[x + 1] * 256);
      return _;
    }
    v.prototype.slice = function(o, s) {
      const u = this.length;
      o = ~~o, s = s === void 0 ? u : ~~s, o < 0 ? (o += u, o < 0 && (o = 0)) : o > u && (o = u), s < 0 ? (s += u, s < 0 && (s = 0)) : s > u && (s = u), s < o && (s = o);
      const _ = this.subarray(o, s);
      return Object.setPrototypeOf(_, v.prototype), _;
    };
    function we(l, o, s) {
      if (l % 1 !== 0 || l < 0) throw new RangeError("offset is not uint");
      if (l + o > s) throw new RangeError("Trying to access beyond buffer length");
    }
    v.prototype.readUintLE = v.prototype.readUIntLE = function(o, s, u) {
      o = o >>> 0, s = s >>> 0, u || we(o, s, this.length);
      let _ = this[o], x = 1, M = 0;
      for (; ++M < s && (x *= 256); )
        _ += this[o + M] * x;
      return _;
    }, v.prototype.readUintBE = v.prototype.readUIntBE = function(o, s, u) {
      o = o >>> 0, s = s >>> 0, u || we(o, s, this.length);
      let _ = this[o + --s], x = 1;
      for (; s > 0 && (x *= 256); )
        _ += this[o + --s] * x;
      return _;
    }, v.prototype.readUint8 = v.prototype.readUInt8 = function(o, s) {
      return o = o >>> 0, s || we(o, 1, this.length), this[o];
    }, v.prototype.readUint16LE = v.prototype.readUInt16LE = function(o, s) {
      return o = o >>> 0, s || we(o, 2, this.length), this[o] | this[o + 1] << 8;
    }, v.prototype.readUint16BE = v.prototype.readUInt16BE = function(o, s) {
      return o = o >>> 0, s || we(o, 2, this.length), this[o] << 8 | this[o + 1];
    }, v.prototype.readUint32LE = v.prototype.readUInt32LE = function(o, s) {
      return o = o >>> 0, s || we(o, 4, this.length), (this[o] | this[o + 1] << 8 | this[o + 2] << 16) + this[o + 3] * 16777216;
    }, v.prototype.readUint32BE = v.prototype.readUInt32BE = function(o, s) {
      return o = o >>> 0, s || we(o, 4, this.length), this[o] * 16777216 + (this[o + 1] << 16 | this[o + 2] << 8 | this[o + 3]);
    }, v.prototype.readBigUInt64LE = Ve(function(o) {
      o = o >>> 0, at(o, "offset");
      const s = this[o], u = this[o + 7];
      (s === void 0 || u === void 0) && Rt(o, this.length - 8);
      const _ = s + this[++o] * 2 ** 8 + this[++o] * 2 ** 16 + this[++o] * 2 ** 24, x = this[++o] + this[++o] * 2 ** 8 + this[++o] * 2 ** 16 + u * 2 ** 24;
      return BigInt(_) + (BigInt(x) << BigInt(32));
    }), v.prototype.readBigUInt64BE = Ve(function(o) {
      o = o >>> 0, at(o, "offset");
      const s = this[o], u = this[o + 7];
      (s === void 0 || u === void 0) && Rt(o, this.length - 8);
      const _ = s * 2 ** 24 + this[++o] * 2 ** 16 + this[++o] * 2 ** 8 + this[++o], x = this[++o] * 2 ** 24 + this[++o] * 2 ** 16 + this[++o] * 2 ** 8 + u;
      return (BigInt(_) << BigInt(32)) + BigInt(x);
    }), v.prototype.readIntLE = function(o, s, u) {
      o = o >>> 0, s = s >>> 0, u || we(o, s, this.length);
      let _ = this[o], x = 1, M = 0;
      for (; ++M < s && (x *= 256); )
        _ += this[o + M] * x;
      return x *= 128, _ >= x && (_ -= Math.pow(2, 8 * s)), _;
    }, v.prototype.readIntBE = function(o, s, u) {
      o = o >>> 0, s = s >>> 0, u || we(o, s, this.length);
      let _ = s, x = 1, M = this[o + --_];
      for (; _ > 0 && (x *= 256); )
        M += this[o + --_] * x;
      return x *= 128, M >= x && (M -= Math.pow(2, 8 * s)), M;
    }, v.prototype.readInt8 = function(o, s) {
      return o = o >>> 0, s || we(o, 1, this.length), this[o] & 128 ? (255 - this[o] + 1) * -1 : this[o];
    }, v.prototype.readInt16LE = function(o, s) {
      o = o >>> 0, s || we(o, 2, this.length);
      const u = this[o] | this[o + 1] << 8;
      return u & 32768 ? u | 4294901760 : u;
    }, v.prototype.readInt16BE = function(o, s) {
      o = o >>> 0, s || we(o, 2, this.length);
      const u = this[o + 1] | this[o] << 8;
      return u & 32768 ? u | 4294901760 : u;
    }, v.prototype.readInt32LE = function(o, s) {
      return o = o >>> 0, s || we(o, 4, this.length), this[o] | this[o + 1] << 8 | this[o + 2] << 16 | this[o + 3] << 24;
    }, v.prototype.readInt32BE = function(o, s) {
      return o = o >>> 0, s || we(o, 4, this.length), this[o] << 24 | this[o + 1] << 16 | this[o + 2] << 8 | this[o + 3];
    }, v.prototype.readBigInt64LE = Ve(function(o) {
      o = o >>> 0, at(o, "offset");
      const s = this[o], u = this[o + 7];
      (s === void 0 || u === void 0) && Rt(o, this.length - 8);
      const _ = this[o + 4] + this[o + 5] * 2 ** 8 + this[o + 6] * 2 ** 16 + (u << 24);
      return (BigInt(_) << BigInt(32)) + BigInt(s + this[++o] * 2 ** 8 + this[++o] * 2 ** 16 + this[++o] * 2 ** 24);
    }), v.prototype.readBigInt64BE = Ve(function(o) {
      o = o >>> 0, at(o, "offset");
      const s = this[o], u = this[o + 7];
      (s === void 0 || u === void 0) && Rt(o, this.length - 8);
      const _ = (s << 24) + // Overflow
      this[++o] * 2 ** 16 + this[++o] * 2 ** 8 + this[++o];
      return (BigInt(_) << BigInt(32)) + BigInt(this[++o] * 2 ** 24 + this[++o] * 2 ** 16 + this[++o] * 2 ** 8 + u);
    }), v.prototype.readFloatLE = function(o, s) {
      return o = o >>> 0, s || we(o, 4, this.length), I.read(this, o, !0, 23, 4);
    }, v.prototype.readFloatBE = function(o, s) {
      return o = o >>> 0, s || we(o, 4, this.length), I.read(this, o, !1, 23, 4);
    }, v.prototype.readDoubleLE = function(o, s) {
      return o = o >>> 0, s || we(o, 8, this.length), I.read(this, o, !0, 52, 8);
    }, v.prototype.readDoubleBE = function(o, s) {
      return o = o >>> 0, s || we(o, 8, this.length), I.read(this, o, !1, 52, 8);
    };
    function Ee(l, o, s, u, _, x) {
      if (!v.isBuffer(l)) throw new TypeError('"buffer" argument must be a Buffer instance');
      if (o > _ || o < x) throw new RangeError('"value" argument is out of bounds');
      if (s + u > l.length) throw new RangeError("Index out of range");
    }
    v.prototype.writeUintLE = v.prototype.writeUIntLE = function(o, s, u, _) {
      if (o = +o, s = s >>> 0, u = u >>> 0, !_) {
        const re = Math.pow(2, 8 * u) - 1;
        Ee(this, o, s, u, re, 0);
      }
      let x = 1, M = 0;
      for (this[s] = o & 255; ++M < u && (x *= 256); )
        this[s + M] = o / x & 255;
      return s + u;
    }, v.prototype.writeUintBE = v.prototype.writeUIntBE = function(o, s, u, _) {
      if (o = +o, s = s >>> 0, u = u >>> 0, !_) {
        const re = Math.pow(2, 8 * u) - 1;
        Ee(this, o, s, u, re, 0);
      }
      let x = u - 1, M = 1;
      for (this[s + x] = o & 255; --x >= 0 && (M *= 256); )
        this[s + x] = o / M & 255;
      return s + u;
    }, v.prototype.writeUint8 = v.prototype.writeUInt8 = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 1, 255, 0), this[s] = o & 255, s + 1;
    }, v.prototype.writeUint16LE = v.prototype.writeUInt16LE = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 2, 65535, 0), this[s] = o & 255, this[s + 1] = o >>> 8, s + 2;
    }, v.prototype.writeUint16BE = v.prototype.writeUInt16BE = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 2, 65535, 0), this[s] = o >>> 8, this[s + 1] = o & 255, s + 2;
    }, v.prototype.writeUint32LE = v.prototype.writeUInt32LE = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 4, 4294967295, 0), this[s + 3] = o >>> 24, this[s + 2] = o >>> 16, this[s + 1] = o >>> 8, this[s] = o & 255, s + 4;
    }, v.prototype.writeUint32BE = v.prototype.writeUInt32BE = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 4, 4294967295, 0), this[s] = o >>> 24, this[s + 1] = o >>> 16, this[s + 2] = o >>> 8, this[s + 3] = o & 255, s + 4;
    };
    function it(l, o, s, u, _) {
      zn(o, u, _, l, s, 7);
      let x = Number(o & BigInt(4294967295));
      l[s++] = x, x = x >> 8, l[s++] = x, x = x >> 8, l[s++] = x, x = x >> 8, l[s++] = x;
      let M = Number(o >> BigInt(32) & BigInt(4294967295));
      return l[s++] = M, M = M >> 8, l[s++] = M, M = M >> 8, l[s++] = M, M = M >> 8, l[s++] = M, s;
    }
    function ot(l, o, s, u, _) {
      zn(o, u, _, l, s, 7);
      let x = Number(o & BigInt(4294967295));
      l[s + 7] = x, x = x >> 8, l[s + 6] = x, x = x >> 8, l[s + 5] = x, x = x >> 8, l[s + 4] = x;
      let M = Number(o >> BigInt(32) & BigInt(4294967295));
      return l[s + 3] = M, M = M >> 8, l[s + 2] = M, M = M >> 8, l[s + 1] = M, M = M >> 8, l[s] = M, s + 8;
    }
    v.prototype.writeBigUInt64LE = Ve(function(o, s = 0) {
      return it(this, o, s, BigInt(0), BigInt("0xffffffffffffffff"));
    }), v.prototype.writeBigUInt64BE = Ve(function(o, s = 0) {
      return ot(this, o, s, BigInt(0), BigInt("0xffffffffffffffff"));
    }), v.prototype.writeIntLE = function(o, s, u, _) {
      if (o = +o, s = s >>> 0, !_) {
        const ge = Math.pow(2, 8 * u - 1);
        Ee(this, o, s, u, ge - 1, -ge);
      }
      let x = 0, M = 1, re = 0;
      for (this[s] = o & 255; ++x < u && (M *= 256); )
        o < 0 && re === 0 && this[s + x - 1] !== 0 && (re = 1), this[s + x] = (o / M >> 0) - re & 255;
      return s + u;
    }, v.prototype.writeIntBE = function(o, s, u, _) {
      if (o = +o, s = s >>> 0, !_) {
        const ge = Math.pow(2, 8 * u - 1);
        Ee(this, o, s, u, ge - 1, -ge);
      }
      let x = u - 1, M = 1, re = 0;
      for (this[s + x] = o & 255; --x >= 0 && (M *= 256); )
        o < 0 && re === 0 && this[s + x + 1] !== 0 && (re = 1), this[s + x] = (o / M >> 0) - re & 255;
      return s + u;
    }, v.prototype.writeInt8 = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 1, 127, -128), o < 0 && (o = 255 + o + 1), this[s] = o & 255, s + 1;
    }, v.prototype.writeInt16LE = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 2, 32767, -32768), this[s] = o & 255, this[s + 1] = o >>> 8, s + 2;
    }, v.prototype.writeInt16BE = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 2, 32767, -32768), this[s] = o >>> 8, this[s + 1] = o & 255, s + 2;
    }, v.prototype.writeInt32LE = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 4, 2147483647, -2147483648), this[s] = o & 255, this[s + 1] = o >>> 8, this[s + 2] = o >>> 16, this[s + 3] = o >>> 24, s + 4;
    }, v.prototype.writeInt32BE = function(o, s, u) {
      return o = +o, s = s >>> 0, u || Ee(this, o, s, 4, 2147483647, -2147483648), o < 0 && (o = 4294967295 + o + 1), this[s] = o >>> 24, this[s + 1] = o >>> 16, this[s + 2] = o >>> 8, this[s + 3] = o & 255, s + 4;
    }, v.prototype.writeBigInt64LE = Ve(function(o, s = 0) {
      return it(this, o, s, -BigInt("0x8000000000000000"), BigInt("0x7fffffffffffffff"));
    }), v.prototype.writeBigInt64BE = Ve(function(o, s = 0) {
      return ot(this, o, s, -BigInt("0x8000000000000000"), BigInt("0x7fffffffffffffff"));
    });
    function ze(l, o, s, u, _, x) {
      if (s + u > l.length) throw new RangeError("Index out of range");
      if (s < 0) throw new RangeError("Index out of range");
    }
    function De(l, o, s, u, _) {
      return o = +o, s = s >>> 0, _ || ze(l, o, s, 4), I.write(l, o, s, u, 23, 4), s + 4;
    }
    v.prototype.writeFloatLE = function(o, s, u) {
      return De(this, o, s, !0, u);
    }, v.prototype.writeFloatBE = function(o, s, u) {
      return De(this, o, s, !1, u);
    };
    function Ne(l, o, s, u, _) {
      return o = +o, s = s >>> 0, _ || ze(l, o, s, 8), I.write(l, o, s, u, 52, 8), s + 8;
    }
    v.prototype.writeDoubleLE = function(o, s, u) {
      return Ne(this, o, s, !0, u);
    }, v.prototype.writeDoubleBE = function(o, s, u) {
      return Ne(this, o, s, !1, u);
    }, v.prototype.copy = function(o, s, u, _) {
      if (!v.isBuffer(o)) throw new TypeError("argument should be a Buffer");
      if (u || (u = 0), !_ && _ !== 0 && (_ = this.length), s >= o.length && (s = o.length), s || (s = 0), _ > 0 && _ < u && (_ = u), _ === u || o.length === 0 || this.length === 0) return 0;
      if (s < 0)
        throw new RangeError("targetStart out of bounds");
      if (u < 0 || u >= this.length) throw new RangeError("Index out of range");
      if (_ < 0) throw new RangeError("sourceEnd out of bounds");
      _ > this.length && (_ = this.length), o.length - s < _ - u && (_ = o.length - s + u);
      const x = _ - u;
      return this === o && typeof C.prototype.copyWithin == "function" ? this.copyWithin(s, u, _) : C.prototype.set.call(
        o,
        this.subarray(u, _),
        s
      ), x;
    }, v.prototype.fill = function(o, s, u, _) {
      if (typeof o == "string") {
        if (typeof s == "string" ? (_ = s, s = 0, u = this.length) : typeof u == "string" && (_ = u, u = this.length), _ !== void 0 && typeof _ != "string")
          throw new TypeError("encoding must be a string");
        if (typeof _ == "string" && !v.isEncoding(_))
          throw new TypeError("Unknown encoding: " + _);
        if (o.length === 1) {
          const M = o.charCodeAt(0);
          (_ === "utf8" && M < 128 || _ === "latin1") && (o = M);
        }
      } else typeof o == "number" ? o = o & 255 : typeof o == "boolean" && (o = Number(o));
      if (s < 0 || this.length < s || this.length < u)
        throw new RangeError("Out of range index");
      if (u <= s)
        return this;
      s = s >>> 0, u = u === void 0 ? this.length : u >>> 0, o || (o = 0);
      let x;
      if (typeof o == "number")
        for (x = s; x < u; ++x)
          this[x] = o;
      else {
        const M = v.isBuffer(o) ? o : v.from(o, _), re = M.length;
        if (re === 0)
          throw new TypeError('The value "' + o + '" is invalid for argument "value"');
        for (x = 0; x < u - s; ++x)
          this[x + s] = M[x % re];
      }
      return this;
    };
    const st = {};
    function Or(l, o, s) {
      st[l] = class extends s {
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
    Or(
      "ERR_BUFFER_OUT_OF_BOUNDS",
      function(l) {
        return l ? `${l} is outside of buffer bounds` : "Attempt to access memory outside buffer bounds";
      },
      RangeError
    ), Or(
      "ERR_INVALID_ARG_TYPE",
      function(l, o) {
        return `The "${l}" argument must be of type number. Received type ${typeof o}`;
      },
      TypeError
    ), Or(
      "ERR_OUT_OF_RANGE",
      function(l, o, s) {
        let u = `The value of "${l}" is out of range.`, _ = s;
        return Number.isInteger(s) && Math.abs(s) > 2 ** 32 ? _ = Gn(String(s)) : typeof s == "bigint" && (_ = String(s), (s > BigInt(2) ** BigInt(32) || s < -(BigInt(2) ** BigInt(32))) && (_ = Gn(_)), _ += "n"), u += ` It must be ${o}. Received ${_}`, u;
      },
      RangeError
    );
    function Gn(l) {
      let o = "", s = l.length;
      const u = l[0] === "-" ? 1 : 0;
      for (; s >= u + 4; s -= 3)
        o = `_${l.slice(s - 3, s)}${o}`;
      return `${l.slice(0, s)}${o}`;
    }
    function Ss(l, o, s) {
      at(o, "offset"), (l[o] === void 0 || l[o + s] === void 0) && Rt(o, l.length - (s + 1));
    }
    function zn(l, o, s, u, _, x) {
      if (l > s || l < o) {
        const M = typeof o == "bigint" ? "n" : "";
        let re;
        throw o === 0 || o === BigInt(0) ? re = `>= 0${M} and < 2${M} ** ${(x + 1) * 8}${M}` : re = `>= -(2${M} ** ${(x + 1) * 8 - 1}${M}) and < 2 ** ${(x + 1) * 8 - 1}${M}`, new st.ERR_OUT_OF_RANGE("value", re, l);
      }
      Ss(u, _, x);
    }
    function at(l, o) {
      if (typeof l != "number")
        throw new st.ERR_INVALID_ARG_TYPE(o, "number", l);
    }
    function Rt(l, o, s) {
      throw Math.floor(l) !== l ? (at(l, s), new st.ERR_OUT_OF_RANGE("offset", "an integer", l)) : o < 0 ? new st.ERR_BUFFER_OUT_OF_BOUNDS() : new st.ERR_OUT_OF_RANGE(
        "offset",
        `>= 0 and <= ${o}`,
        l
      );
    }
    const Ts = /[^+/0-9A-Za-z-_]/g;
    function As(l) {
      if (l = l.split("=")[0], l = l.trim().replace(Ts, ""), l.length < 2) return "";
      for (; l.length % 4 !== 0; )
        l = l + "=";
      return l;
    }
    function Cr(l, o) {
      o = o || 1 / 0;
      let s;
      const u = l.length;
      let _ = null;
      const x = [];
      for (let M = 0; M < u; ++M) {
        if (s = l.charCodeAt(M), s > 55295 && s < 57344) {
          if (!_) {
            if (s > 56319) {
              (o -= 3) > -1 && x.push(239, 191, 189);
              continue;
            } else if (M + 1 === u) {
              (o -= 3) > -1 && x.push(239, 191, 189);
              continue;
            }
            _ = s;
            continue;
          }
          if (s < 56320) {
            (o -= 3) > -1 && x.push(239, 191, 189), _ = s;
            continue;
          }
          s = (_ - 55296 << 10 | s - 56320) + 65536;
        } else _ && (o -= 3) > -1 && x.push(239, 191, 189);
        if (_ = null, s < 128) {
          if ((o -= 1) < 0) break;
          x.push(s);
        } else if (s < 2048) {
          if ((o -= 2) < 0) break;
          x.push(
            s >> 6 | 192,
            s & 63 | 128
          );
        } else if (s < 65536) {
          if ((o -= 3) < 0) break;
          x.push(
            s >> 12 | 224,
            s >> 6 & 63 | 128,
            s & 63 | 128
          );
        } else if (s < 1114112) {
          if ((o -= 4) < 0) break;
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
    function Rs(l) {
      const o = [];
      for (let s = 0; s < l.length; ++s)
        o.push(l.charCodeAt(s) & 255);
      return o;
    }
    function Os(l, o) {
      let s, u, _;
      const x = [];
      for (let M = 0; M < l.length && !((o -= 2) < 0); ++M)
        s = l.charCodeAt(M), u = s >> 8, _ = s % 256, x.push(_), x.push(u);
      return x;
    }
    function Vn(l) {
      return T.toByteArray(As(l));
    }
    function qt(l, o, s, u) {
      let _;
      for (_ = 0; _ < u && !(_ + s >= o.length || _ >= l.length); ++_)
        o[_ + s] = l[_];
      return _;
    }
    function ke(l, o) {
      return l instanceof o || l != null && l.constructor != null && l.constructor.name != null && l.constructor.name === o.name;
    }
    function Ir(l) {
      return l !== l;
    }
    const Cs = function() {
      const l = "0123456789abcdef", o = new Array(256);
      for (let s = 0; s < 16; ++s) {
        const u = s * 16;
        for (let _ = 0; _ < 16; ++_)
          o[u + _] = l[s] + l[_];
      }
      return o;
    }();
    function Ve(l) {
      return typeof BigInt > "u" ? Is : l;
    }
    function Is() {
      throw new Error("BigInt not supported");
    }
  })(e);
  const g = e.Buffer;
  r.Blob = e.Blob, r.BlobOptions = e.BlobOptions, r.Buffer = e.Buffer, r.File = e.File, r.FileOptions = e.FileOptions, r.INSPECT_MAX_BYTES = e.INSPECT_MAX_BYTES, r.SlowBuffer = e.SlowBuffer, r.TranscodeEncoding = e.TranscodeEncoding, r.atob = e.atob, r.btoa = e.btoa, r.constants = e.constants, r.default = g, r.isAscii = e.isAscii, r.isUtf8 = e.isUtf8, r.kMaxLength = e.kMaxLength, r.kStringMaxLength = e.kStringMaxLength, r.resolveObjectURL = e.resolveObjectURL, r.transcode = e.transcode;
})(tt);
const Ae = /* @__PURE__ */ mo(tt);
var pn = { exports: {} }, Lr, si;
function Pa() {
  if (si) return Lr;
  si = 1;
  var r = 1e3, e = r * 60, t = e * 60, n = t * 24, i = n * 7, a = n * 365.25;
  Lr = function(m, S) {
    S = S || {};
    var R = typeof m;
    if (R === "string" && m.length > 0)
      return c(m);
    if (R === "number" && isFinite(m))
      return S.long ? h(m) : p(m);
    throw new Error(
      "val is not a non-empty string or a valid number. val=" + JSON.stringify(m)
    );
  };
  function c(m) {
    if (m = String(m), !(m.length > 100)) {
      var S = /^(-?(?:\d+)?\.?\d+) *(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)?$/i.exec(
        m
      );
      if (S) {
        var R = parseFloat(S[1]), D = (S[2] || "ms").toLowerCase();
        switch (D) {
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
  function p(m) {
    var S = Math.abs(m);
    return S >= n ? Math.round(m / n) + "d" : S >= t ? Math.round(m / t) + "h" : S >= e ? Math.round(m / e) + "m" : S >= r ? Math.round(m / r) + "s" : m + "ms";
  }
  function h(m) {
    var S = Math.abs(m);
    return S >= n ? y(m, S, n, "day") : S >= t ? y(m, S, t, "hour") : S >= e ? y(m, S, e, "minute") : S >= r ? y(m, S, r, "second") : m + " ms";
  }
  function y(m, S, R, D) {
    var P = S >= R * 1.5;
    return Math.round(m / R) + " " + D + (P ? "s" : "");
  }
  return Lr;
}
function ka(r) {
  t.debug = t, t.default = t, t.coerce = h, t.disable = c, t.enable = i, t.enabled = p, t.humanize = Pa(), t.destroy = y, Object.keys(r).forEach((m) => {
    t[m] = r[m];
  }), t.names = [], t.skips = [], t.formatters = {};
  function e(m) {
    let S = 0;
    for (let R = 0; R < m.length; R++)
      S = (S << 5) - S + m.charCodeAt(R), S |= 0;
    return t.colors[Math.abs(S) % t.colors.length];
  }
  t.selectColor = e;
  function t(m) {
    let S, R = null, D, P;
    function H(...F) {
      if (!H.enabled)
        return;
      const g = H, E = Number(/* @__PURE__ */ new Date()), T = E - (S || E);
      g.diff = T, g.prev = S, g.curr = E, S = E, F[0] = t.coerce(F[0]), typeof F[0] != "string" && F.unshift("%O");
      let I = 0;
      F[0] = F[0].replace(/%([a-zA-Z%])/g, (B, C) => {
        if (B === "%%")
          return "%";
        I++;
        const U = t.formatters[C];
        if (typeof U == "function") {
          const j = F[I];
          B = U.call(g, j), F.splice(I, 1), I--;
        }
        return B;
      }), t.formatArgs.call(g, F), (g.log || t.log).apply(g, F);
    }
    return H.namespace = m, H.useColors = t.useColors(), H.color = t.selectColor(m), H.extend = n, H.destroy = t.destroy, Object.defineProperty(H, "enabled", {
      enumerable: !0,
      configurable: !1,
      get: () => R !== null ? R : (D !== t.namespaces && (D = t.namespaces, P = t.enabled(m)), P),
      set: (F) => {
        R = F;
      }
    }), typeof t.init == "function" && t.init(H), H;
  }
  function n(m, S) {
    const R = t(this.namespace + (typeof S > "u" ? ":" : S) + m);
    return R.log = this.log, R;
  }
  function i(m) {
    t.save(m), t.namespaces = m, t.names = [], t.skips = [];
    const S = (typeof m == "string" ? m : "").trim().replace(/\s+/g, ",").split(",").filter(Boolean);
    for (const R of S)
      R[0] === "-" ? t.skips.push(R.slice(1)) : t.names.push(R);
  }
  function a(m, S) {
    let R = 0, D = 0, P = -1, H = 0;
    for (; R < m.length; )
      if (D < S.length && (S[D] === m[R] || S[D] === "*"))
        S[D] === "*" ? (P = D, H = R, D++) : (R++, D++);
      else if (P !== -1)
        D = P + 1, H++, R = H;
      else
        return !1;
    for (; D < S.length && S[D] === "*"; )
      D++;
    return D === S.length;
  }
  function c() {
    const m = [
      ...t.names,
      ...t.skips.map((S) => "-" + S)
    ].join(",");
    return t.enable(""), m;
  }
  function p(m) {
    for (const S of t.skips)
      if (a(m, S))
        return !1;
    for (const S of t.names)
      if (a(m, S))
        return !0;
    return !1;
  }
  function h(m) {
    return m instanceof Error ? m.stack || m.message : m;
  }
  function y() {
    console.warn("Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`.");
  }
  return t.enable(t.load()), t;
}
var Fa = ka;
(function(r, e) {
  e.formatArgs = n, e.save = i, e.load = a, e.useColors = t, e.storage = c(), e.destroy = /* @__PURE__ */ (() => {
    let h = !1;
    return () => {
      h || (h = !0, console.warn("Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`."));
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
    let h;
    return typeof document < "u" && document.documentElement && document.documentElement.style && document.documentElement.style.WebkitAppearance || // Is firebug? http://stackoverflow.com/a/398120/376773
    typeof window < "u" && window.console && (window.console.firebug || window.console.exception && window.console.table) || // Is firefox >= v31?
    // https://developer.mozilla.org/en-US/docs/Tools/Web_Console#Styling_messages
    typeof navigator < "u" && navigator.userAgent && (h = navigator.userAgent.toLowerCase().match(/firefox\/(\d+)/)) && parseInt(h[1], 10) >= 31 || // Double check webkit in userAgent just in case we are in a worker
    typeof navigator < "u" && navigator.userAgent && navigator.userAgent.toLowerCase().match(/applewebkit\/(\d+)/);
  }
  function n(h) {
    if (h[0] = (this.useColors ? "%c" : "") + this.namespace + (this.useColors ? " %c" : " ") + h[0] + (this.useColors ? "%c " : " ") + "+" + r.exports.humanize(this.diff), !this.useColors)
      return;
    const y = "color: " + this.color;
    h.splice(1, 0, y, "color: inherit");
    let m = 0, S = 0;
    h[0].replace(/%[a-zA-Z%]/g, (R) => {
      R !== "%%" && (m++, R === "%c" && (S = m));
    }), h.splice(S, 0, y);
  }
  e.log = console.debug || console.log || (() => {
  });
  function i(h) {
    try {
      h ? e.storage.setItem("debug", h) : e.storage.removeItem("debug");
    } catch {
    }
  }
  function a() {
    let h;
    try {
      h = e.storage.getItem("debug") || e.storage.getItem("DEBUG");
    } catch {
    }
    return !h && typeof ee < "u" && "env" in ee && (h = ee.env.DEBUG), h;
  }
  function c() {
    try {
      return localStorage;
    } catch {
    }
  }
  r.exports = Fa(e);
  const { formatters: p } = r.exports;
  p.j = function(h) {
    try {
      return JSON.stringify(h);
    } catch (y) {
      return "[UnexpectedJSONParseError]: " + y.message;
    }
  };
})(pn, pn.exports);
var mr = pn.exports, Pn = { exports: {} }, mt = typeof Reflect == "object" ? Reflect : null, ai = mt && typeof mt.apply == "function" ? mt.apply : function(e, t, n) {
  return Function.prototype.apply.call(e, t, n);
}, Zt;
mt && typeof mt.ownKeys == "function" ? Zt = mt.ownKeys : Object.getOwnPropertySymbols ? Zt = function(e) {
  return Object.getOwnPropertyNames(e).concat(Object.getOwnPropertySymbols(e));
} : Zt = function(e) {
  return Object.getOwnPropertyNames(e);
};
function La(r) {
  console && console.warn && console.warn(r);
}
var vo = Number.isNaN || function(e) {
  return e !== e;
};
function le() {
  le.init.call(this);
}
Pn.exports = le;
Pn.exports.once = Na;
le.EventEmitter = le;
le.prototype._events = void 0;
le.prototype._eventsCount = 0;
le.prototype._maxListeners = void 0;
var ci = 10;
function _r(r) {
  if (typeof r != "function")
    throw new TypeError('The "listener" argument must be of type Function. Received type ' + typeof r);
}
Object.defineProperty(le, "defaultMaxListeners", {
  enumerable: !0,
  get: function() {
    return ci;
  },
  set: function(r) {
    if (typeof r != "number" || r < 0 || vo(r))
      throw new RangeError('The value of "defaultMaxListeners" is out of range. It must be a non-negative number. Received ' + r + ".");
    ci = r;
  }
});
le.init = function() {
  (this._events === void 0 || this._events === Object.getPrototypeOf(this)._events) && (this._events = /* @__PURE__ */ Object.create(null), this._eventsCount = 0), this._maxListeners = this._maxListeners || void 0;
};
le.prototype.setMaxListeners = function(e) {
  if (typeof e != "number" || e < 0 || vo(e))
    throw new RangeError('The value of "n" is out of range. It must be a non-negative number. Received ' + e + ".");
  return this._maxListeners = e, this;
};
function So(r) {
  return r._maxListeners === void 0 ? le.defaultMaxListeners : r._maxListeners;
}
le.prototype.getMaxListeners = function() {
  return So(this);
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
    var p = new Error("Unhandled error." + (c ? " (" + c.message + ")" : ""));
    throw p.context = c, p;
  }
  var h = a[e];
  if (h === void 0)
    return !1;
  if (typeof h == "function")
    ai(h, this, t);
  else
    for (var y = h.length, m = Co(h, y), n = 0; n < y; ++n)
      ai(m[n], this, t);
  return !0;
};
function To(r, e, t, n) {
  var i, a, c;
  if (_r(t), a = r._events, a === void 0 ? (a = r._events = /* @__PURE__ */ Object.create(null), r._eventsCount = 0) : (a.newListener !== void 0 && (r.emit(
    "newListener",
    e,
    t.listener ? t.listener : t
  ), a = r._events), c = a[e]), c === void 0)
    c = a[e] = t, ++r._eventsCount;
  else if (typeof c == "function" ? c = a[e] = n ? [t, c] : [c, t] : n ? c.unshift(t) : c.push(t), i = So(r), i > 0 && c.length > i && !c.warned) {
    c.warned = !0;
    var p = new Error("Possible EventEmitter memory leak detected. " + c.length + " " + String(e) + " listeners added. Use emitter.setMaxListeners() to increase limit");
    p.name = "MaxListenersExceededWarning", p.emitter = r, p.type = e, p.count = c.length, La(p);
  }
  return r;
}
le.prototype.addListener = function(e, t) {
  return To(this, e, t, !1);
};
le.prototype.on = le.prototype.addListener;
le.prototype.prependListener = function(e, t) {
  return To(this, e, t, !0);
};
function Ba() {
  if (!this.fired)
    return this.target.removeListener(this.type, this.wrapFn), this.fired = !0, arguments.length === 0 ? this.listener.call(this.target) : this.listener.apply(this.target, arguments);
}
function Ao(r, e, t) {
  var n = { fired: !1, wrapFn: void 0, target: r, type: e, listener: t }, i = Ba.bind(n);
  return i.listener = t, n.wrapFn = i, i;
}
le.prototype.once = function(e, t) {
  return _r(t), this.on(e, Ao(this, e, t)), this;
};
le.prototype.prependOnceListener = function(e, t) {
  return _r(t), this.prependListener(e, Ao(this, e, t)), this;
};
le.prototype.removeListener = function(e, t) {
  var n, i, a, c, p;
  if (_r(t), i = this._events, i === void 0)
    return this;
  if (n = i[e], n === void 0)
    return this;
  if (n === t || n.listener === t)
    --this._eventsCount === 0 ? this._events = /* @__PURE__ */ Object.create(null) : (delete i[e], i.removeListener && this.emit("removeListener", e, n.listener || t));
  else if (typeof n != "function") {
    for (a = -1, c = n.length - 1; c >= 0; c--)
      if (n[c] === t || n[c].listener === t) {
        p = n[c].listener, a = c;
        break;
      }
    if (a < 0)
      return this;
    a === 0 ? n.shift() : Ma(n, a), n.length === 1 && (i[e] = n[0]), i.removeListener !== void 0 && this.emit("removeListener", e, p || t);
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
function Ro(r, e, t) {
  var n = r._events;
  if (n === void 0)
    return [];
  var i = n[e];
  return i === void 0 ? [] : typeof i == "function" ? t ? [i.listener || i] : [i] : t ? Da(i) : Co(i, i.length);
}
le.prototype.listeners = function(e) {
  return Ro(this, e, !0);
};
le.prototype.rawListeners = function(e) {
  return Ro(this, e, !1);
};
le.listenerCount = function(r, e) {
  return typeof r.listenerCount == "function" ? r.listenerCount(e) : Oo.call(r, e);
};
le.prototype.listenerCount = Oo;
function Oo(r) {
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
function Co(r, e) {
  for (var t = new Array(e), n = 0; n < e; ++n)
    t[n] = r[n];
  return t;
}
function Ma(r, e) {
  for (; e + 1 < r.length; e++)
    r[e] = r[e + 1];
  r.pop();
}
function Da(r) {
  for (var e = new Array(r.length), t = 0; t < e.length; ++t)
    e[t] = r[t].listener || r[t];
  return e;
}
function Na(r, e) {
  return new Promise(function(t, n) {
    function i(c) {
      r.removeListener(e, a), n(c);
    }
    function a() {
      typeof r.removeListener == "function" && r.removeListener("error", i), t([].slice.call(arguments));
    }
    Io(r, e, a, { once: !0 }), e !== "error" && Ua(r, i, { once: !0 });
  });
}
function Ua(r, e, t) {
  typeof r.on == "function" && Io(r, "error", e, t);
}
function Io(r, e, t, n) {
  if (typeof r.on == "function")
    n.once ? r.once(e, t) : r.on(e, t);
  else if (typeof r.addEventListener == "function")
    r.addEventListener(e, function i(a) {
      n.once && r.removeEventListener(e, i), t(a);
    });
  else
    throw new TypeError('The "emitter" argument must be of type EventEmitter. Received type ' + typeof r);
}
var wr = Pn.exports, kn = { exports: {} }, ja = xo;
function xo(r, e) {
  if (r && e) return xo(r)(e);
  if (typeof r != "function")
    throw new TypeError("need wrapper function");
  return Object.keys(r).forEach(function(n) {
    t[n] = r[n];
  }), t;
  function t() {
    for (var n = new Array(arguments.length), i = 0; i < n.length; i++)
      n[i] = arguments[i];
    var a = r.apply(this, n), c = n[n.length - 1];
    return typeof a == "function" && a !== c && Object.keys(c).forEach(function(p) {
      a[p] = c[p];
    }), a;
  }
}
var Po = ja;
kn.exports = Po(Qt);
kn.exports.strict = Po(ko);
Qt.proto = Qt(function() {
  Object.defineProperty(Function.prototype, "once", {
    value: function() {
      return Qt(this);
    },
    configurable: !0
  }), Object.defineProperty(Function.prototype, "onceStrict", {
    value: function() {
      return ko(this);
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
function ko(r) {
  var e = function() {
    if (e.called)
      throw new Error(e.onceError);
    return e.called = !0, e.value = r.apply(this, arguments);
  }, t = r.name || "Function wrapped with `once`";
  return e.onceError = t + " shouldn't be called more than once", e.called = !1, e;
}
var $a = kn.exports;
/*! queue-microtask. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
let li;
var br = typeof queueMicrotask == "function" ? queueMicrotask.bind(typeof window < "u" ? window : xe) : (r) => (li || (li = Promise.resolve())).then(r).catch((e) => setTimeout(() => {
  throw e;
}, 0));
/*! run-parallel. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
var Ha = qa;
const Wa = br;
function qa(r, e) {
  let t, n, i, a = !0;
  Array.isArray(r) ? (t = [], n = r.length) : (i = Object.keys(r), t = {}, n = i.length);
  function c(h) {
    function y() {
      e && e(h, t), e = null;
    }
    a ? Wa(y) : y();
  }
  function p(h, y, m) {
    t[h] = m, (--n === 0 || y) && c(y);
  }
  n ? i ? i.forEach(function(h) {
    r[h](function(y, m) {
      p(h, y, m);
    });
  }) : r.forEach(function(h, y) {
    h(function(m, S) {
      p(y, m, S);
    });
  }) : c(null), a = !1;
}
var Ga = function() {
  if (typeof globalThis > "u") return null;
  var e = {
    RTCPeerConnection: globalThis.RTCPeerConnection || globalThis.mozRTCPeerConnection || globalThis.webkitRTCPeerConnection,
    RTCSessionDescription: globalThis.RTCSessionDescription || globalThis.mozRTCSessionDescription || globalThis.webkitRTCSessionDescription,
    RTCIceCandidate: globalThis.RTCIceCandidate || globalThis.mozRTCIceCandidate || globalThis.webkitRTCIceCandidate
  };
  return e.RTCPeerConnection ? e : null;
}, yn = { exports: {} }, gn = { exports: {} };
/*! safe-buffer. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
(function(r, e) {
  var t = tt, n = t.Buffer;
  function i(c, p) {
    for (var h in c)
      p[h] = c[h];
  }
  n.from && n.alloc && n.allocUnsafe && n.allocUnsafeSlow ? r.exports = t : (i(t, e), e.Buffer = a);
  function a(c, p, h) {
    return n(c, p, h);
  }
  a.prototype = Object.create(n.prototype), i(n, a), a.from = function(c, p, h) {
    if (typeof c == "number")
      throw new TypeError("Argument must not be a number");
    return n(c, p, h);
  }, a.alloc = function(c, p, h) {
    if (typeof c != "number")
      throw new TypeError("Argument must be a number");
    var y = n(c);
    return p !== void 0 ? typeof h == "string" ? y.fill(p, h) : y.fill(p) : y.fill(0), y;
  }, a.allocUnsafe = function(c) {
    if (typeof c != "number")
      throw new TypeError("Argument must be a number");
    return n(c);
  }, a.allocUnsafeSlow = function(c) {
    if (typeof c != "number")
      throw new TypeError("Argument must be a number");
    return t.SlowBuffer(c);
  };
})(gn, gn.exports);
var Fo = gn.exports, Br = 65536, za = 4294967295;
function Va() {
  throw new Error(`Secure random number generation is not supported by this browser.
Use Chrome, Firefox or Internet Explorer 11`);
}
var Ya = Fo.Buffer, lr = xe.crypto || xe.msCrypto;
lr && lr.getRandomValues ? yn.exports = Ka : yn.exports = Va;
function Ka(r, e) {
  if (r > za) throw new RangeError("requested too many random bytes");
  var t = Ya.allocUnsafe(r);
  if (r > 0)
    if (r > Br)
      for (var n = 0; n < r; n += Br)
        lr.getRandomValues(t.slice(n, n + Br));
    else
      lr.getRandomValues(t);
  return typeof e == "function" ? ee.nextTick(function() {
    e(null, t);
  }) : t;
}
var Fn = yn.exports, mn = { exports: {} }, Lo = wr.EventEmitter, Ln = {}, Bo = {}, Mo = function() {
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
    var p = (
      /** @type {PropertyDescriptor} */
      Object.getOwnPropertyDescriptor(e, t)
    );
    if (p.value !== i || p.enumerable !== !0)
      return !1;
  }
  return !0;
}, Ja = Mo, Er = function() {
  return Ja() && !!Symbol.toStringTag;
}, Do = Object, Xa = Error, Za = EvalError, Qa = RangeError, ec = ReferenceError, No = SyntaxError, Nt = TypeError, tc = URIError, rc = Math.abs, nc = Math.floor, ic = Math.max, oc = Math.min, sc = Math.pow, ac = Math.round, cc = Number.isNaN || function(e) {
  return e !== e;
}, lc = cc, fc = function(e) {
  return lc(e) || e === 0 ? e : e < 0 ? -1 : 1;
}, uc = Object.getOwnPropertyDescriptor, er = uc;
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
var vr = tr, Mr, fi;
function hc() {
  if (fi) return Mr;
  fi = 1;
  var r = typeof Symbol < "u" && Symbol, e = Mo;
  return Mr = function() {
    return typeof r != "function" || typeof Symbol != "function" || typeof r("foo") != "symbol" || typeof Symbol("bar") != "symbol" ? !1 : e();
  }, Mr;
}
var Uo = typeof Reflect < "u" && Reflect.getPrototypeOf || null, dc = Do, jo = dc.getPrototypeOf || null, pc = "Function.prototype.bind called on incompatible ", yc = Object.prototype.toString, gc = Math.max, mc = "[object Function]", ui = function(e, t) {
  for (var n = [], i = 0; i < e.length; i += 1)
    n[i] = e[i];
  for (var a = 0; a < t.length; a += 1)
    n[a + e.length] = t[a];
  return n;
}, _c = function(e, t) {
  for (var n = [], i = t, a = 0; i < e.length; i += 1, a += 1)
    n[a] = e[i];
  return n;
}, wc = function(r, e) {
  for (var t = "", n = 0; n < r.length; n += 1)
    t += r[n], n + 1 < r.length && (t += e);
  return t;
}, bc = function(e) {
  var t = this;
  if (typeof t != "function" || yc.apply(t) !== mc)
    throw new TypeError(pc + t);
  for (var n = _c(arguments, 1), i, a = function() {
    if (this instanceof i) {
      var m = t.apply(
        this,
        ui(n, arguments)
      );
      return Object(m) === m ? m : this;
    }
    return t.apply(
      e,
      ui(n, arguments)
    );
  }, c = gc(0, t.length - n.length), p = [], h = 0; h < c; h++)
    p[h] = "$" + h;
  if (i = Function("binder", "return function (" + wc(p, ",") + "){ return binder.apply(this,arguments); }")(a), t.prototype) {
    var y = function() {
    };
    y.prototype = t.prototype, i.prototype = new y(), y.prototype = null;
  }
  return i;
}, Ec = bc, Ut = Function.prototype.bind || Ec, Bn = Function.prototype.call, Mn = Function.prototype.apply, vc = typeof Reflect < "u" && Reflect && Reflect.apply, Sc = Ut, Tc = Mn, Ac = Bn, Rc = vc, $o = Rc || Sc.call(Ac, Tc), Oc = Ut, Cc = Nt, Ic = Bn, xc = $o, Dn = function(e) {
  if (e.length < 1 || typeof e[0] != "function")
    throw new Cc("a function is required");
  return xc(Oc, Ic, e);
}, Pc = Dn, hi = St, Ho;
try {
  Ho = /** @type {{ __proto__?: typeof Array.prototype }} */
  [].__proto__ === Array.prototype;
} catch (r) {
  if (!r || typeof r != "object" || !("code" in r) || r.code !== "ERR_PROTO_ACCESS")
    throw r;
}
var Dr = !!Ho && hi && hi(
  Object.prototype,
  /** @type {keyof typeof Object.prototype} */
  "__proto__"
), Wo = Object, di = Wo.getPrototypeOf, kc = Dr && typeof Dr.get == "function" ? Pc([Dr.get]) : typeof di == "function" ? (
  /** @type {import('./get')} */
  function(e) {
    return di(e == null ? e : Wo(e));
  }
) : !1, pi = Uo, yi = jo, gi = kc, Nn = pi ? function(e) {
  return pi(e);
} : yi ? function(e) {
  if (!e || typeof e != "object" && typeof e != "function")
    throw new TypeError("getProto: not an object");
  return yi(e);
} : gi ? function(e) {
  return gi(e);
} : null, Fc = Function.prototype.call, Lc = Object.prototype.hasOwnProperty, Bc = Ut, qo = Bc.call(Fc, Lc), ne, Mc = Do, Dc = Xa, Nc = Za, Uc = Qa, jc = ec, bt = No, _t = Nt, $c = tc, Hc = rc, Wc = nc, qc = ic, Gc = oc, zc = sc, Vc = ac, Yc = fc, Go = Function, Nr = function(r) {
  try {
    return Go('"use strict"; return (' + r + ").constructor;")();
  } catch {
  }
}, Mt = St, Kc = vr, Ur = function() {
  throw new _t();
}, Jc = Mt ? function() {
  try {
    return arguments.callee, Ur;
  } catch {
    try {
      return Mt(arguments, "callee").get;
    } catch {
      return Ur;
    }
  }
}() : Ur, lt = hc()(), ve = Nn, Xc = jo, Zc = Uo, zo = Mn, jt = Bn, pt = {}, Qc = typeof Uint8Array > "u" || !ve ? ne : ve(Uint8Array), et = {
  __proto__: null,
  "%AggregateError%": typeof AggregateError > "u" ? ne : AggregateError,
  "%Array%": Array,
  "%ArrayBuffer%": typeof ArrayBuffer > "u" ? ne : ArrayBuffer,
  "%ArrayIteratorPrototype%": lt && ve ? ve([][Symbol.iterator]()) : ne,
  "%AsyncFromSyncIteratorPrototype%": ne,
  "%AsyncFunction%": pt,
  "%AsyncGenerator%": pt,
  "%AsyncGeneratorFunction%": pt,
  "%AsyncIteratorPrototype%": pt,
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
  "%Error%": Dc,
  "%eval%": eval,
  // eslint-disable-line no-eval
  "%EvalError%": Nc,
  "%Float16Array%": typeof Float16Array > "u" ? ne : Float16Array,
  "%Float32Array%": typeof Float32Array > "u" ? ne : Float32Array,
  "%Float64Array%": typeof Float64Array > "u" ? ne : Float64Array,
  "%FinalizationRegistry%": typeof FinalizationRegistry > "u" ? ne : FinalizationRegistry,
  "%Function%": Go,
  "%GeneratorFunction%": pt,
  "%Int8Array%": typeof Int8Array > "u" ? ne : Int8Array,
  "%Int16Array%": typeof Int16Array > "u" ? ne : Int16Array,
  "%Int32Array%": typeof Int32Array > "u" ? ne : Int32Array,
  "%isFinite%": isFinite,
  "%isNaN%": isNaN,
  "%IteratorPrototype%": lt && ve ? ve(ve([][Symbol.iterator]())) : ne,
  "%JSON%": typeof JSON == "object" ? JSON : ne,
  "%Map%": typeof Map > "u" ? ne : Map,
  "%MapIteratorPrototype%": typeof Map > "u" || !lt || !ve ? ne : ve((/* @__PURE__ */ new Map())[Symbol.iterator]()),
  "%Math%": Math,
  "%Number%": Number,
  "%Object%": Mc,
  "%Object.getOwnPropertyDescriptor%": Mt,
  "%parseFloat%": parseFloat,
  "%parseInt%": parseInt,
  "%Promise%": typeof Promise > "u" ? ne : Promise,
  "%Proxy%": typeof Proxy > "u" ? ne : Proxy,
  "%RangeError%": Uc,
  "%ReferenceError%": jc,
  "%Reflect%": typeof Reflect > "u" ? ne : Reflect,
  "%RegExp%": RegExp,
  "%Set%": typeof Set > "u" ? ne : Set,
  "%SetIteratorPrototype%": typeof Set > "u" || !lt || !ve ? ne : ve((/* @__PURE__ */ new Set())[Symbol.iterator]()),
  "%SharedArrayBuffer%": typeof SharedArrayBuffer > "u" ? ne : SharedArrayBuffer,
  "%String%": String,
  "%StringIteratorPrototype%": lt && ve ? ve(""[Symbol.iterator]()) : ne,
  "%Symbol%": lt ? Symbol : ne,
  "%SyntaxError%": bt,
  "%ThrowTypeError%": Jc,
  "%TypedArray%": Qc,
  "%TypeError%": _t,
  "%Uint8Array%": typeof Uint8Array > "u" ? ne : Uint8Array,
  "%Uint8ClampedArray%": typeof Uint8ClampedArray > "u" ? ne : Uint8ClampedArray,
  "%Uint16Array%": typeof Uint16Array > "u" ? ne : Uint16Array,
  "%Uint32Array%": typeof Uint32Array > "u" ? ne : Uint32Array,
  "%URIError%": $c,
  "%WeakMap%": typeof WeakMap > "u" ? ne : WeakMap,
  "%WeakRef%": typeof WeakRef > "u" ? ne : WeakRef,
  "%WeakSet%": typeof WeakSet > "u" ? ne : WeakSet,
  "%Function.prototype.call%": jt,
  "%Function.prototype.apply%": zo,
  "%Object.defineProperty%": Kc,
  "%Object.getPrototypeOf%": Xc,
  "%Math.abs%": Hc,
  "%Math.floor%": Wc,
  "%Math.max%": qc,
  "%Math.min%": Gc,
  "%Math.pow%": zc,
  "%Math.round%": Vc,
  "%Math.sign%": Yc,
  "%Reflect.getPrototypeOf%": Zc
};
if (ve)
  try {
    null.error;
  } catch (r) {
    var el = ve(ve(r));
    et["%Error.prototype%"] = el;
  }
var tl = function r(e) {
  var t;
  if (e === "%AsyncFunction%")
    t = Nr("async function () {}");
  else if (e === "%GeneratorFunction%")
    t = Nr("function* () {}");
  else if (e === "%AsyncGeneratorFunction%")
    t = Nr("async function* () {}");
  else if (e === "%AsyncGenerator%") {
    var n = r("%AsyncGeneratorFunction%");
    n && (t = n.prototype);
  } else if (e === "%AsyncIteratorPrototype%") {
    var i = r("%AsyncGenerator%");
    i && ve && (t = ve(i.prototype));
  }
  return et[e] = t, t;
}, mi = {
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
}, $t = Ut, fr = qo, rl = $t.call(jt, Array.prototype.concat), nl = $t.call(zo, Array.prototype.splice), _i = $t.call(jt, String.prototype.replace), ur = $t.call(jt, String.prototype.slice), il = $t.call(jt, RegExp.prototype.exec), ol = /[^%.[\]]+|\[(?:(-?\d+(?:\.\d+)?)|(["'])((?:(?!\2)[^\\]|\\.)*?)\2)\]|(?=(?:\.|\[\])(?:\.|\[\]|%$))/g, sl = /\\(\\)?/g, al = function(e) {
  var t = ur(e, 0, 1), n = ur(e, -1);
  if (t === "%" && n !== "%")
    throw new bt("invalid intrinsic syntax, expected closing `%`");
  if (n === "%" && t !== "%")
    throw new bt("invalid intrinsic syntax, expected opening `%`");
  var i = [];
  return _i(e, ol, function(a, c, p, h) {
    i[i.length] = p ? _i(h, sl, "$1") : c || a;
  }), i;
}, cl = function(e, t) {
  var n = e, i;
  if (fr(mi, n) && (i = mi[n], n = "%" + i[0] + "%"), fr(et, n)) {
    var a = et[n];
    if (a === pt && (a = tl(n)), typeof a > "u" && !t)
      throw new _t("intrinsic " + e + " exists, but is not available. Please file an issue!");
    return {
      alias: i,
      name: n,
      value: a
    };
  }
  throw new bt("intrinsic " + e + " does not exist!");
}, Vo = function(e, t) {
  if (typeof e != "string" || e.length === 0)
    throw new _t("intrinsic name must be a non-empty string");
  if (arguments.length > 1 && typeof t != "boolean")
    throw new _t('"allowMissing" argument must be a boolean');
  if (il(/^%?[^%]*%?$/, e) === null)
    throw new bt("`%` may not be present anywhere but at the beginning and end of the intrinsic name");
  var n = al(e), i = n.length > 0 ? n[0] : "", a = cl("%" + i + "%", t), c = a.name, p = a.value, h = !1, y = a.alias;
  y && (i = y[0], nl(n, rl([0, 1], y)));
  for (var m = 1, S = !0; m < n.length; m += 1) {
    var R = n[m], D = ur(R, 0, 1), P = ur(R, -1);
    if ((D === '"' || D === "'" || D === "`" || P === '"' || P === "'" || P === "`") && D !== P)
      throw new bt("property names with quotes must have matching quotes");
    if ((R === "constructor" || !S) && (h = !0), i += "." + R, c = "%" + i + "%", fr(et, c))
      p = et[c];
    else if (p != null) {
      if (!(R in p)) {
        if (!t)
          throw new _t("base intrinsic for " + e + " exists, but the property is not available.");
        return;
      }
      if (Mt && m + 1 >= n.length) {
        var H = Mt(p, R);
        S = !!H, S && "get" in H && !("originalValue" in H.get) ? p = H.get : p = p[R];
      } else
        S = fr(p, R), p = p[R];
      S && !h && (et[c] = p);
    }
  }
  return p;
}, Yo = Vo, Ko = Dn, ll = Ko([Yo("%String.prototype.indexOf%")]), Ht = function(e, t) {
  var n = (
    /** @type {(this: unknown, ...args: unknown[]) => unknown} */
    Yo(e, !!t)
  );
  return typeof n == "function" && ll(e, ".prototype.") > -1 ? Ko(
    /** @type {const} */
    [n]
  ) : n;
}, fl = Er(), ul = Ht, _n = ul("Object.prototype.toString"), Sr = function(e) {
  return fl && e && typeof e == "object" && Symbol.toStringTag in e ? !1 : _n(e) === "[object Arguments]";
}, Jo = function(e) {
  return Sr(e) ? !0 : e !== null && typeof e == "object" && "length" in e && typeof e.length == "number" && e.length >= 0 && _n(e) !== "[object Array]" && "callee" in e && _n(e.callee) === "[object Function]";
}, hl = function() {
  return Sr(arguments);
}();
Sr.isLegacyArguments = Jo;
var dl = hl ? Sr : Jo, wi = Ht, pl = Er(), yl = qo, gl = St, wn;
if (pl) {
  var ml = wi("RegExp.prototype.exec"), bi = {}, jr = function() {
    throw bi;
  }, Ei = {
    toString: jr,
    valueOf: jr
  };
  typeof Symbol.toPrimitive == "symbol" && (Ei[Symbol.toPrimitive] = jr), wn = function(e) {
    if (!e || typeof e != "object")
      return !1;
    var t = (
      /** @type {NonNullable<typeof gOPD>} */
      gl(
        /** @type {{ lastIndex?: unknown }} */
        e,
        "lastIndex"
      )
    ), n = t && yl(t, "value");
    if (!n)
      return !1;
    try {
      ml(
        e,
        /** @type {string} */
        /** @type {unknown} */
        Ei
      );
    } catch (i) {
      return i === bi;
    }
  };
} else {
  var _l = wi("Object.prototype.toString"), wl = "[object RegExp]";
  wn = function(e) {
    return !e || typeof e != "object" && typeof e != "function" ? !1 : _l(e) === wl;
  };
}
var bl = wn, El = Ht, vl = bl, Sl = El("RegExp.prototype.exec"), Tl = Nt, Al = function(e) {
  if (!vl(e))
    throw new Tl("`regex` must be a RegExp");
  return function(n) {
    return Sl(e, n) !== null;
  };
}, $r, vi;
function Rl() {
  if (vi) return $r;
  vi = 1;
  const r = (
    /** @type {GeneratorFunctionConstructor} */
    (function* () {
    }).constructor
  );
  return $r = () => r, $r;
}
var Xo = Ht, Ol = Al, Cl = Ol(/^\s*(?:function)?\*/), Il = Er(), Si = Nn, xl = Xo("Object.prototype.toString"), Pl = Xo("Function.prototype.toString"), kl = Rl(), Fl = function(e) {
  if (typeof e != "function")
    return !1;
  if (Cl(Pl(e)))
    return !0;
  if (!Il) {
    var t = xl(e);
    return t === "[object GeneratorFunction]";
  }
  if (!Si)
    return !1;
  var n = kl();
  return n && Si(e) === n.prototype;
}, Zo = Function.prototype.toString, yt = typeof Reflect == "object" && Reflect !== null && Reflect.apply, bn, rr;
if (typeof yt == "function" && typeof Object.defineProperty == "function")
  try {
    bn = Object.defineProperty({}, "length", {
      get: function() {
        throw rr;
      }
    }), rr = {}, yt(function() {
      throw 42;
    }, null, bn);
  } catch (r) {
    r !== rr && (yt = null);
  }
else
  yt = null;
var Ll = /^\s*class\b/, En = function(e) {
  try {
    var t = Zo.call(e);
    return Ll.test(t);
  } catch {
    return !1;
  }
}, Hr = function(e) {
  try {
    return En(e) ? !1 : (Zo.call(e), !0);
  } catch {
    return !1;
  }
}, nr = Object.prototype.toString, Bl = "[object Object]", Ml = "[object Function]", Dl = "[object GeneratorFunction]", Nl = "[object HTMLAllCollection]", Ul = "[object HTML document.all class]", jl = "[object HTMLCollection]", $l = typeof Symbol == "function" && !!Symbol.toStringTag, Hl = !(0 in [,]), vn = function() {
  return !1;
};
if (typeof document == "object") {
  var Wl = document.all;
  nr.call(Wl) === nr.call(document.all) && (vn = function(e) {
    if ((Hl || !e) && (typeof e > "u" || typeof e == "object"))
      try {
        var t = nr.call(e);
        return (t === Nl || t === Ul || t === jl || t === Bl) && e("") == null;
      } catch {
      }
    return !1;
  });
}
var ql = yt ? function(e) {
  if (vn(e))
    return !0;
  if (!e || typeof e != "function" && typeof e != "object")
    return !1;
  try {
    yt(e, null, bn);
  } catch (t) {
    if (t !== rr)
      return !1;
  }
  return !En(e) && Hr(e);
} : function(e) {
  if (vn(e))
    return !0;
  if (!e || typeof e != "function" && typeof e != "object")
    return !1;
  if ($l)
    return Hr(e);
  if (En(e))
    return !1;
  var t = nr.call(e);
  return t !== Ml && t !== Dl && !/^\[object HTML/.test(t) ? !1 : Hr(e);
}, Gl = ql, zl = Object.prototype.toString, Qo = Object.prototype.hasOwnProperty, Vl = function(e, t, n) {
  for (var i = 0, a = e.length; i < a; i++)
    Qo.call(e, i) && (n == null ? t(e[i], i, e) : t.call(n, e[i], i, e));
}, Yl = function(e, t, n) {
  for (var i = 0, a = e.length; i < a; i++)
    n == null ? t(e.charAt(i), i, e) : t.call(n, e.charAt(i), i, e);
}, Kl = function(e, t, n) {
  for (var i in e)
    Qo.call(e, i) && (n == null ? t(e[i], i, e) : t.call(n, e[i], i, e));
};
function Jl(r) {
  return zl.call(r) === "[object Array]";
}
var Xl = function(e, t, n) {
  if (!Gl(t))
    throw new TypeError("iterator must be a function");
  var i;
  arguments.length >= 3 && (i = n), Jl(e) ? Vl(e, t, i) : typeof e == "string" ? Yl(e, t, i) : Kl(e, t, i);
}, Zl = [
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
], Wr = Zl, Ql = typeof globalThis > "u" ? xe : globalThis, ef = function() {
  for (var e = [], t = 0; t < Wr.length; t++)
    typeof Ql[Wr[t]] == "function" && (e[e.length] = Wr[t]);
  return e;
}, es = { exports: {} }, Ti = vr, tf = No, ft = Nt, Ai = St, rf = function(e, t, n) {
  if (!e || typeof e != "object" && typeof e != "function")
    throw new ft("`obj` must be an object or a function`");
  if (typeof t != "string" && typeof t != "symbol")
    throw new ft("`property` must be a string or a symbol`");
  if (arguments.length > 3 && typeof arguments[3] != "boolean" && arguments[3] !== null)
    throw new ft("`nonEnumerable`, if provided, must be a boolean or null");
  if (arguments.length > 4 && typeof arguments[4] != "boolean" && arguments[4] !== null)
    throw new ft("`nonWritable`, if provided, must be a boolean or null");
  if (arguments.length > 5 && typeof arguments[5] != "boolean" && arguments[5] !== null)
    throw new ft("`nonConfigurable`, if provided, must be a boolean or null");
  if (arguments.length > 6 && typeof arguments[6] != "boolean")
    throw new ft("`loose`, if provided, must be a boolean");
  var i = arguments.length > 3 ? arguments[3] : null, a = arguments.length > 4 ? arguments[4] : null, c = arguments.length > 5 ? arguments[5] : null, p = arguments.length > 6 ? arguments[6] : !1, h = !!Ai && Ai(e, t);
  if (Ti)
    Ti(e, t, {
      configurable: c === null && h ? h.configurable : !c,
      enumerable: i === null && h ? h.enumerable : !i,
      value: n,
      writable: a === null && h ? h.writable : !a
    });
  else if (p || !i && !a && !c)
    e[t] = n;
  else
    throw new tf("This environment does not support defining a property as non-configurable, non-writable, or non-enumerable.");
}, Sn = vr, ts = function() {
  return !!Sn;
};
ts.hasArrayLengthDefineBug = function() {
  if (!Sn)
    return null;
  try {
    return Sn([], "length", { value: 1 }).length !== 1;
  } catch {
    return !0;
  }
};
var nf = ts, of = Vo, Ri = rf, sf = nf(), Oi = St, Ci = Nt, af = of("%Math.floor%"), cf = function(e, t) {
  if (typeof e != "function")
    throw new Ci("`fn` is not a function");
  if (typeof t != "number" || t < 0 || t > 4294967295 || af(t) !== t)
    throw new Ci("`length` must be a positive 32-bit integer");
  var n = arguments.length > 2 && !!arguments[2], i = !0, a = !0;
  if ("length" in e && Oi) {
    var c = Oi(e, "length");
    c && !c.configurable && (i = !1), c && !c.writable && (a = !1);
  }
  return (i || a || !n) && (sf ? Ri(
    /** @type {Parameters<define>[0]} */
    e,
    "length",
    t,
    !0,
    !0
  ) : Ri(
    /** @type {Parameters<define>[0]} */
    e,
    "length",
    t
  )), e;
}, lf = Ut, ff = Mn, uf = $o, hf = function() {
  return uf(lf, ff, arguments);
};
(function(r) {
  var e = cf, t = vr, n = Dn, i = hf;
  r.exports = function(c) {
    var p = n(arguments), h = 1 + c.length - (arguments.length - 1);
    return e(
      p,
      h > 0 ? h : 0,
      !0
    );
  }, t ? t(r.exports, "apply", { value: i }) : r.exports.apply = i;
})(es);
var df = es.exports, hr = Xl, pf = ef, Ii = df, Un = Ht, ir = St, Vt = Nn, yf = Un("Object.prototype.toString"), rs = Er(), xi = typeof globalThis > "u" ? xe : globalThis, Tn = pf(), jn = Un("String.prototype.slice"), gf = Un("Array.prototype.indexOf", !0) || function(e, t) {
  for (var n = 0; n < e.length; n += 1)
    if (e[n] === t)
      return n;
  return -1;
}, dr = { __proto__: null };
rs && ir && Vt ? hr(Tn, function(r) {
  var e = new xi[r]();
  if (Symbol.toStringTag in e && Vt) {
    var t = Vt(e), n = ir(t, Symbol.toStringTag);
    if (!n && t) {
      var i = Vt(t);
      n = ir(i, Symbol.toStringTag);
    }
    if (n && n.get) {
      var a = Ii(n.get);
      dr[
        /** @type {`$${TypedArrayName}`} */
        "$" + r
      ] = a;
    }
  }
}) : hr(Tn, function(r) {
  var e = new xi[r](), t = e.slice || e.set;
  if (t) {
    var n = (
      /** @type {typeof BoundSlice | typeof BoundSet} */
      // @ts-expect-error TODO FIXME
      Ii(t)
    );
    dr[
      /** @type {`$${TypedArrayName}`} */
      "$" + r
    ] = n;
  }
});
function mf(r) {
  var e = !1;
  return hr(
    /** @type {Record<`$${TypedArrayName}`, Getter>} */
    dr,
    /** @param {Getter} getter @param {`$${TypedArrayName}`} typedArray */
    function(t, n) {
      if (!e)
        try {
          "$" + t(r) === n && (e = /** @type {TypedArrayName} */
          jn(n, 1));
        } catch {
        }
    }
  ), e;
}
function _f(r) {
  var e = !1;
  return hr(
    /** @type {Record<`$${TypedArrayName}`, Getter>} */
    dr,
    /** @param {Getter} getter @param {`$${TypedArrayName}`} name */
    function(t, n) {
      if (!e)
        try {
          t(r), e = /** @type {TypedArrayName} */
          jn(n, 1);
        } catch {
        }
    }
  ), e;
}
function wf(r) {
  return gf(Tn, r) > -1;
}
function bf(r) {
  if (!r || typeof r != "object")
    return !1;
  if (!rs) {
    var e = jn(yf(r), 8, -1);
    return wf(e) ? e : e !== "Object" ? !1 : _f(r);
  }
  return ir ? mf(r) : null;
}
var ns = bf, Ef = ns, vf = function(e) {
  return !!Ef(e);
};
(function(r) {
  var e = dl, t = Fl, n = ns, i = vf;
  function a(N) {
    return N.call.bind(N);
  }
  var c = typeof BigInt < "u", p = typeof Symbol < "u", h = a(Object.prototype.toString), y = a(Number.prototype.valueOf), m = a(String.prototype.valueOf), S = a(Boolean.prototype.valueOf);
  if (c)
    var R = a(BigInt.prototype.valueOf);
  if (p)
    var D = a(Symbol.prototype.valueOf);
  function P(N, nt) {
    if (typeof N != "object")
      return !1;
    try {
      return nt(N), !0;
    } catch {
      return !1;
    }
  }
  r.isArgumentsObject = e, r.isGeneratorFunction = t, r.isTypedArray = i;
  function H(N) {
    return typeof Promise < "u" && N instanceof Promise || N !== null && typeof N == "object" && typeof N.then == "function" && typeof N.catch == "function";
  }
  r.isPromise = H;
  function F(N) {
    return typeof ArrayBuffer < "u" && ArrayBuffer.isView ? ArrayBuffer.isView(N) : i(N) || L(N);
  }
  r.isArrayBufferView = F;
  function g(N) {
    return n(N) === "Uint8Array";
  }
  r.isUint8Array = g;
  function E(N) {
    return n(N) === "Uint8ClampedArray";
  }
  r.isUint8ClampedArray = E;
  function T(N) {
    return n(N) === "Uint16Array";
  }
  r.isUint16Array = T;
  function I(N) {
    return n(N) === "Uint32Array";
  }
  r.isUint32Array = I;
  function A(N) {
    return n(N) === "Int8Array";
  }
  r.isInt8Array = A;
  function B(N) {
    return n(N) === "Int16Array";
  }
  r.isInt16Array = B;
  function C(N) {
    return n(N) === "Int32Array";
  }
  r.isInt32Array = C;
  function U(N) {
    return n(N) === "Float32Array";
  }
  r.isFloat32Array = U;
  function j(N) {
    return n(N) === "Float64Array";
  }
  r.isFloat64Array = j;
  function Y(N) {
    return n(N) === "BigInt64Array";
  }
  r.isBigInt64Array = Y;
  function X(N) {
    return n(N) === "BigUint64Array";
  }
  r.isBigUint64Array = X;
  function v(N) {
    return h(N) === "[object Map]";
  }
  v.working = typeof Map < "u" && v(/* @__PURE__ */ new Map());
  function Z(N) {
    return typeof Map > "u" ? !1 : v.working ? v(N) : N instanceof Map;
  }
  r.isMap = Z;
  function te(N) {
    return h(N) === "[object Set]";
  }
  te.working = typeof Set < "u" && te(/* @__PURE__ */ new Set());
  function oe(N) {
    return typeof Set > "u" ? !1 : te.working ? te(N) : N instanceof Set;
  }
  r.isSet = oe;
  function de(N) {
    return h(N) === "[object WeakMap]";
  }
  de.working = typeof WeakMap < "u" && de(/* @__PURE__ */ new WeakMap());
  function ye(N) {
    return typeof WeakMap > "u" ? !1 : de.working ? de(N) : N instanceof WeakMap;
  }
  r.isWeakMap = ye;
  function ue(N) {
    return h(N) === "[object WeakSet]";
  }
  ue.working = typeof WeakSet < "u" && ue(/* @__PURE__ */ new WeakSet());
  function he(N) {
    return ue(N);
  }
  r.isWeakSet = he;
  function _e(N) {
    return h(N) === "[object ArrayBuffer]";
  }
  _e.working = typeof ArrayBuffer < "u" && _e(new ArrayBuffer());
  function Se(N) {
    return typeof ArrayBuffer > "u" ? !1 : _e.working ? _e(N) : N instanceof ArrayBuffer;
  }
  r.isArrayBuffer = Se;
  function O(N) {
    return h(N) === "[object DataView]";
  }
  O.working = typeof ArrayBuffer < "u" && typeof DataView < "u" && O(new DataView(new ArrayBuffer(1), 0, 1));
  function L(N) {
    return typeof DataView > "u" ? !1 : O.working ? O(N) : N instanceof DataView;
  }
  r.isDataView = L;
  var W = typeof SharedArrayBuffer < "u" ? SharedArrayBuffer : void 0;
  function J(N) {
    return h(N) === "[object SharedArrayBuffer]";
  }
  function w(N) {
    return typeof W > "u" ? !1 : (typeof J.working > "u" && (J.working = J(new W())), J.working ? J(N) : N instanceof W);
  }
  r.isSharedArrayBuffer = w;
  function b(N) {
    return h(N) === "[object AsyncFunction]";
  }
  r.isAsyncFunction = b;
  function k(N) {
    return h(N) === "[object Map Iterator]";
  }
  r.isMapIterator = k;
  function G(N) {
    return h(N) === "[object Set Iterator]";
  }
  r.isSetIterator = G;
  function K(N) {
    return h(N) === "[object Generator]";
  }
  r.isGeneratorObject = K;
  function f(N) {
    return h(N) === "[object WebAssembly.Module]";
  }
  r.isWebAssemblyCompiledModule = f;
  function d(N) {
    return P(N, y);
  }
  r.isNumberObject = d;
  function $(N) {
    return P(N, m);
  }
  r.isStringObject = $;
  function V(N) {
    return P(N, S);
  }
  r.isBooleanObject = V;
  function ae(N) {
    return c && P(N, R);
  }
  r.isBigIntObject = ae;
  function Q(N) {
    return p && P(N, D);
  }
  r.isSymbolObject = Q;
  function ce(N) {
    return d(N) || $(N) || V(N) || ae(N) || Q(N);
  }
  r.isBoxedPrimitive = ce;
  function Pe(N) {
    return typeof Uint8Array < "u" && (Se(N) || w(N));
  }
  r.isAnyArrayBuffer = Pe, ["isProxy", "isExternal", "isModuleNamespaceObject"].forEach(function(N) {
    Object.defineProperty(r, N, {
      enumerable: !1,
      value: function() {
        throw new Error(N + " is not supported in userland");
      }
    });
  });
})(Bo);
var Sf = function(e) {
  return e && typeof e == "object" && typeof e.copy == "function" && typeof e.fill == "function" && typeof e.readUInt8 == "function";
}, An = { exports: {} };
typeof Object.create == "function" ? An.exports = function(e, t) {
  t && (e.super_ = t, e.prototype = Object.create(t.prototype, {
    constructor: {
      value: e,
      enumerable: !1,
      writable: !0,
      configurable: !0
    }
  }));
} : An.exports = function(e, t) {
  if (t) {
    e.super_ = t;
    var n = function() {
    };
    n.prototype = t.prototype, e.prototype = new n(), e.prototype.constructor = e;
  }
};
var Tt = An.exports;
(function(r) {
  var e = Object.getOwnPropertyDescriptors || function(L) {
    for (var W = Object.keys(L), J = {}, w = 0; w < W.length; w++)
      J[W[w]] = Object.getOwnPropertyDescriptor(L, W[w]);
    return J;
  }, t = /%[sdj%]/g;
  r.format = function(O) {
    if (!A(O)) {
      for (var L = [], W = 0; W < arguments.length; W++)
        L.push(c(arguments[W]));
      return L.join(" ");
    }
    for (var W = 1, J = arguments, w = J.length, b = String(O).replace(t, function(G) {
      if (G === "%%") return "%";
      if (W >= w) return G;
      switch (G) {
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
          return G;
      }
    }), k = J[W]; W < w; k = J[++W])
      E(k) || !j(k) ? b += " " + k : b += " " + c(k);
    return b;
  }, r.deprecate = function(O, L) {
    if (typeof ee < "u" && ee.noDeprecation === !0)
      return O;
    if (typeof ee > "u")
      return function() {
        return r.deprecate(O, L).apply(this, arguments);
      };
    var W = !1;
    function J() {
      if (!W) {
        if (ee.throwDeprecation)
          throw new Error(L);
        ee.traceDeprecation ? console.trace(L) : console.error(L), W = !0;
      }
      return O.apply(this, arguments);
    }
    return J;
  };
  var n = {}, i = /^$/;
  if (ee.env.NODE_DEBUG) {
    var a = ee.env.NODE_DEBUG;
    a = a.replace(/[|\\{}()[\]^$+?.]/g, "\\$&").replace(/\*/g, ".*").replace(/,/g, "$|^").toUpperCase(), i = new RegExp("^" + a + "$", "i");
  }
  r.debuglog = function(O) {
    if (O = O.toUpperCase(), !n[O])
      if (i.test(O)) {
        var L = ee.pid;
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
      stylize: h
    };
    return arguments.length >= 3 && (W.depth = arguments[2]), arguments.length >= 4 && (W.colors = arguments[3]), g(L) ? W.showHidden = L : L && r._extend(W, L), C(W.showHidden) && (W.showHidden = !1), C(W.depth) && (W.depth = 2), C(W.colors) && (W.colors = !1), C(W.customInspect) && (W.customInspect = !0), W.colors && (W.stylize = p), m(W, O, W.depth);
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
  function p(O, L) {
    var W = c.styles[L];
    return W ? "\x1B[" + c.colors[W][0] + "m" + O + "\x1B[" + c.colors[W][1] + "m" : O;
  }
  function h(O, L) {
    return O;
  }
  function y(O) {
    var L = {};
    return O.forEach(function(W, J) {
      L[W] = !0;
    }), L;
  }
  function m(O, L, W) {
    if (O.customInspect && L && v(L.inspect) && // Filter out the util module, it's inspect function is special
    L.inspect !== r.inspect && // Also filter out any prototype objects using the circular check.
    !(L.constructor && L.constructor.prototype === L)) {
      var J = L.inspect(W, O);
      return A(J) || (J = m(O, J, W)), J;
    }
    var w = S(O, L);
    if (w)
      return w;
    var b = Object.keys(L), k = y(b);
    if (O.showHidden && (b = Object.getOwnPropertyNames(L)), X(L) && (b.indexOf("message") >= 0 || b.indexOf("description") >= 0))
      return R(L);
    if (b.length === 0) {
      if (v(L)) {
        var G = L.name ? ": " + L.name : "";
        return O.stylize("[Function" + G + "]", "special");
      }
      if (U(L))
        return O.stylize(RegExp.prototype.toString.call(L), "regexp");
      if (Y(L))
        return O.stylize(Date.prototype.toString.call(L), "date");
      if (X(L))
        return R(L);
    }
    var K = "", f = !1, d = ["{", "}"];
    if (F(L) && (f = !0, d = ["[", "]"]), v(L)) {
      var $ = L.name ? ": " + L.name : "";
      K = " [Function" + $ + "]";
    }
    if (U(L) && (K = " " + RegExp.prototype.toString.call(L)), Y(L) && (K = " " + Date.prototype.toUTCString.call(L)), X(L) && (K = " " + R(L)), b.length === 0 && (!f || L.length == 0))
      return d[0] + K + d[1];
    if (W < 0)
      return U(L) ? O.stylize(RegExp.prototype.toString.call(L), "regexp") : O.stylize("[Object]", "special");
    O.seen.push(L);
    var V;
    return f ? V = D(O, L, W, k, b) : V = b.map(function(ae) {
      return P(O, L, W, k, ae, f);
    }), O.seen.pop(), H(V, K, d);
  }
  function S(O, L) {
    if (C(L))
      return O.stylize("undefined", "undefined");
    if (A(L)) {
      var W = "'" + JSON.stringify(L).replace(/^"|"$/g, "").replace(/'/g, "\\'").replace(/\\"/g, '"') + "'";
      return O.stylize(W, "string");
    }
    if (I(L))
      return O.stylize("" + L, "number");
    if (g(L))
      return O.stylize("" + L, "boolean");
    if (E(L))
      return O.stylize("null", "null");
  }
  function R(O) {
    return "[" + Error.prototype.toString.call(O) + "]";
  }
  function D(O, L, W, J, w) {
    for (var b = [], k = 0, G = L.length; k < G; ++k)
      ue(L, String(k)) ? b.push(P(
        O,
        L,
        W,
        J,
        String(k),
        !0
      )) : b.push("");
    return w.forEach(function(K) {
      K.match(/^\d+$/) || b.push(P(
        O,
        L,
        W,
        J,
        K,
        !0
      ));
    }), b;
  }
  function P(O, L, W, J, w, b) {
    var k, G, K;
    if (K = Object.getOwnPropertyDescriptor(L, w) || { value: L[w] }, K.get ? K.set ? G = O.stylize("[Getter/Setter]", "special") : G = O.stylize("[Getter]", "special") : K.set && (G = O.stylize("[Setter]", "special")), ue(J, w) || (k = "[" + w + "]"), G || (O.seen.indexOf(K.value) < 0 ? (E(W) ? G = m(O, K.value, null) : G = m(O, K.value, W - 1), G.indexOf(`
`) > -1 && (b ? G = G.split(`
`).map(function(f) {
      return "  " + f;
    }).join(`
`).slice(2) : G = `
` + G.split(`
`).map(function(f) {
      return "   " + f;
    }).join(`
`))) : G = O.stylize("[Circular]", "special")), C(k)) {
      if (b && w.match(/^\d+$/))
        return G;
      k = JSON.stringify("" + w), k.match(/^"([a-zA-Z_][a-zA-Z_0-9]*)"$/) ? (k = k.slice(1, -1), k = O.stylize(k, "name")) : (k = k.replace(/'/g, "\\'").replace(/\\"/g, '"').replace(/(^"|"$)/g, "'"), k = O.stylize(k, "string"));
    }
    return k + ": " + G;
  }
  function H(O, L, W) {
    var J = O.reduce(function(w, b) {
      return b.indexOf(`
`) >= 0, w + b.replace(/\u001b\[\d\d?m/g, "").length + 1;
    }, 0);
    return J > 60 ? W[0] + (L === "" ? "" : L + `
 `) + " " + O.join(`,
  `) + " " + W[1] : W[0] + L + " " + O.join(", ") + " " + W[1];
  }
  r.types = Bo;
  function F(O) {
    return Array.isArray(O);
  }
  r.isArray = F;
  function g(O) {
    return typeof O == "boolean";
  }
  r.isBoolean = g;
  function E(O) {
    return O === null;
  }
  r.isNull = E;
  function T(O) {
    return O == null;
  }
  r.isNullOrUndefined = T;
  function I(O) {
    return typeof O == "number";
  }
  r.isNumber = I;
  function A(O) {
    return typeof O == "string";
  }
  r.isString = A;
  function B(O) {
    return typeof O == "symbol";
  }
  r.isSymbol = B;
  function C(O) {
    return O === void 0;
  }
  r.isUndefined = C;
  function U(O) {
    return j(O) && te(O) === "[object RegExp]";
  }
  r.isRegExp = U, r.types.isRegExp = U;
  function j(O) {
    return typeof O == "object" && O !== null;
  }
  r.isObject = j;
  function Y(O) {
    return j(O) && te(O) === "[object Date]";
  }
  r.isDate = Y, r.types.isDate = Y;
  function X(O) {
    return j(O) && (te(O) === "[object Error]" || O instanceof Error);
  }
  r.isError = X, r.types.isNativeError = X;
  function v(O) {
    return typeof O == "function";
  }
  r.isFunction = v;
  function Z(O) {
    return O === null || typeof O == "boolean" || typeof O == "number" || typeof O == "string" || typeof O == "symbol" || // ES6 symbol
    typeof O > "u";
  }
  r.isPrimitive = Z, r.isBuffer = Sf;
  function te(O) {
    return Object.prototype.toString.call(O);
  }
  function oe(O) {
    return O < 10 ? "0" + O.toString(10) : O.toString(10);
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
    var O = /* @__PURE__ */ new Date(), L = [
      oe(O.getHours()),
      oe(O.getMinutes()),
      oe(O.getSeconds())
    ].join(":");
    return [O.getDate(), de[O.getMonth()], L].join(" ");
  }
  r.log = function() {
    console.log("%s - %s", ye(), r.format.apply(r, arguments));
  }, r.inherits = Tt, r._extend = function(O, L) {
    if (!L || !j(L)) return O;
    for (var W = Object.keys(L), J = W.length; J--; )
      O[W[J]] = L[W[J]];
    return O;
  };
  function ue(O, L) {
    return Object.prototype.hasOwnProperty.call(O, L);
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
      for (var J, w, b = new Promise(function(K, f) {
        J = K, w = f;
      }), k = [], G = 0; G < arguments.length; G++)
        k.push(arguments[G]);
      k.push(function(K, f) {
        K ? w(K) : J(f);
      });
      try {
        L.apply(this, k);
      } catch (K) {
        w(K);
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
      for (var W = [], J = 0; J < arguments.length; J++)
        W.push(arguments[J]);
      var w = W.pop();
      if (typeof w != "function")
        throw new TypeError("The last argument must be of type Function");
      var b = this, k = function() {
        return w.apply(b, arguments);
      };
      O.apply(this, W).then(
        function(G) {
          ee.nextTick(k.bind(null, null, G));
        },
        function(G) {
          ee.nextTick(_e.bind(null, G, k));
        }
      );
    }
    return Object.setPrototypeOf(L, Object.getPrototypeOf(O)), Object.defineProperties(
      L,
      e(O)
    ), L;
  }
  r.callbackify = Se;
})(Ln);
var qr, Pi;
function Tf() {
  if (Pi) return qr;
  Pi = 1;
  function r(P, H) {
    var F = Object.keys(P);
    if (Object.getOwnPropertySymbols) {
      var g = Object.getOwnPropertySymbols(P);
      H && (g = g.filter(function(E) {
        return Object.getOwnPropertyDescriptor(P, E).enumerable;
      })), F.push.apply(F, g);
    }
    return F;
  }
  function e(P) {
    for (var H = 1; H < arguments.length; H++) {
      var F = arguments[H] != null ? arguments[H] : {};
      H % 2 ? r(Object(F), !0).forEach(function(g) {
        t(P, g, F[g]);
      }) : Object.getOwnPropertyDescriptors ? Object.defineProperties(P, Object.getOwnPropertyDescriptors(F)) : r(Object(F)).forEach(function(g) {
        Object.defineProperty(P, g, Object.getOwnPropertyDescriptor(F, g));
      });
    }
    return P;
  }
  function t(P, H, F) {
    return H = c(H), H in P ? Object.defineProperty(P, H, { value: F, enumerable: !0, configurable: !0, writable: !0 }) : P[H] = F, P;
  }
  function n(P, H) {
    if (!(P instanceof H))
      throw new TypeError("Cannot call a class as a function");
  }
  function i(P, H) {
    for (var F = 0; F < H.length; F++) {
      var g = H[F];
      g.enumerable = g.enumerable || !1, g.configurable = !0, "value" in g && (g.writable = !0), Object.defineProperty(P, c(g.key), g);
    }
  }
  function a(P, H, F) {
    return H && i(P.prototype, H), Object.defineProperty(P, "prototype", { writable: !1 }), P;
  }
  function c(P) {
    var H = p(P, "string");
    return typeof H == "symbol" ? H : String(H);
  }
  function p(P, H) {
    if (typeof P != "object" || P === null) return P;
    var F = P[Symbol.toPrimitive];
    if (F !== void 0) {
      var g = F.call(P, H);
      if (typeof g != "object") return g;
      throw new TypeError("@@toPrimitive must return a primitive value.");
    }
    return String(P);
  }
  var h = tt, y = h.Buffer, m = Ln, S = m.inspect, R = S && S.custom || "inspect";
  function D(P, H, F) {
    y.prototype.copy.call(P, H, F);
  }
  return qr = /* @__PURE__ */ function() {
    function P() {
      n(this, P), this.head = null, this.tail = null, this.length = 0;
    }
    return a(P, [{
      key: "push",
      value: function(F) {
        var g = {
          data: F,
          next: null
        };
        this.length > 0 ? this.tail.next = g : this.head = g, this.tail = g, ++this.length;
      }
    }, {
      key: "unshift",
      value: function(F) {
        var g = {
          data: F,
          next: this.head
        };
        this.length === 0 && (this.tail = g), this.head = g, ++this.length;
      }
    }, {
      key: "shift",
      value: function() {
        if (this.length !== 0) {
          var F = this.head.data;
          return this.length === 1 ? this.head = this.tail = null : this.head = this.head.next, --this.length, F;
        }
      }
    }, {
      key: "clear",
      value: function() {
        this.head = this.tail = null, this.length = 0;
      }
    }, {
      key: "join",
      value: function(F) {
        if (this.length === 0) return "";
        for (var g = this.head, E = "" + g.data; g = g.next; ) E += F + g.data;
        return E;
      }
    }, {
      key: "concat",
      value: function(F) {
        if (this.length === 0) return y.alloc(0);
        for (var g = y.allocUnsafe(F >>> 0), E = this.head, T = 0; E; )
          D(E.data, g, T), T += E.data.length, E = E.next;
        return g;
      }
      // Consumes a specified amount of bytes or characters from the buffered data.
    }, {
      key: "consume",
      value: function(F, g) {
        var E;
        return F < this.head.data.length ? (E = this.head.data.slice(0, F), this.head.data = this.head.data.slice(F)) : F === this.head.data.length ? E = this.shift() : E = g ? this._getString(F) : this._getBuffer(F), E;
      }
    }, {
      key: "first",
      value: function() {
        return this.head.data;
      }
      // Consumes a specified amount of characters from the buffered data.
    }, {
      key: "_getString",
      value: function(F) {
        var g = this.head, E = 1, T = g.data;
        for (F -= T.length; g = g.next; ) {
          var I = g.data, A = F > I.length ? I.length : F;
          if (A === I.length ? T += I : T += I.slice(0, F), F -= A, F === 0) {
            A === I.length ? (++E, g.next ? this.head = g.next : this.head = this.tail = null) : (this.head = g, g.data = I.slice(A));
            break;
          }
          ++E;
        }
        return this.length -= E, T;
      }
      // Consumes a specified amount of bytes from the buffered data.
    }, {
      key: "_getBuffer",
      value: function(F) {
        var g = y.allocUnsafe(F), E = this.head, T = 1;
        for (E.data.copy(g), F -= E.data.length; E = E.next; ) {
          var I = E.data, A = F > I.length ? I.length : F;
          if (I.copy(g, g.length - F, 0, A), F -= A, F === 0) {
            A === I.length ? (++T, E.next ? this.head = E.next : this.head = this.tail = null) : (this.head = E, E.data = I.slice(A));
            break;
          }
          ++T;
        }
        return this.length -= T, g;
      }
      // Make sure the linked list only shows the minimal necessary information.
    }, {
      key: R,
      value: function(F, g) {
        return S(this, e(e({}, g), {}, {
          // Only inspect one level.
          depth: 0,
          // It should not recurse.
          customInspect: !1
        }));
      }
    }]), P;
  }(), qr;
}
function Af(r, e) {
  var t = this, n = this._readableState && this._readableState.destroyed, i = this._writableState && this._writableState.destroyed;
  return n || i ? (e ? e(r) : r && (this._writableState ? this._writableState.errorEmitted || (this._writableState.errorEmitted = !0, ee.nextTick(Rn, this, r)) : ee.nextTick(Rn, this, r)), this) : (this._readableState && (this._readableState.destroyed = !0), this._writableState && (this._writableState.destroyed = !0), this._destroy(r || null, function(a) {
    !e && a ? t._writableState ? t._writableState.errorEmitted ? ee.nextTick(or, t) : (t._writableState.errorEmitted = !0, ee.nextTick(ki, t, a)) : ee.nextTick(ki, t, a) : e ? (ee.nextTick(or, t), e(a)) : ee.nextTick(or, t);
  }), this);
}
function ki(r, e) {
  Rn(r, e), or(r);
}
function or(r) {
  r._writableState && !r._writableState.emitClose || r._readableState && !r._readableState.emitClose || r.emit("close");
}
function Rf() {
  this._readableState && (this._readableState.destroyed = !1, this._readableState.reading = !1, this._readableState.ended = !1, this._readableState.endEmitted = !1), this._writableState && (this._writableState.destroyed = !1, this._writableState.ended = !1, this._writableState.ending = !1, this._writableState.finalCalled = !1, this._writableState.prefinished = !1, this._writableState.finished = !1, this._writableState.errorEmitted = !1);
}
function Rn(r, e) {
  r.emit("error", e);
}
function Of(r, e) {
  var t = r._readableState, n = r._writableState;
  t && t.autoDestroy || n && n.autoDestroy ? r.destroy(e) : r.emit("error", e);
}
var is = {
  destroy: Af,
  undestroy: Rf,
  errorOrDestroy: Of
}, rt = {};
function Cf(r, e) {
  r.prototype = Object.create(e.prototype), r.prototype.constructor = r, r.__proto__ = e;
}
var os = {};
function Oe(r, e, t) {
  t || (t = Error);
  function n(a, c, p) {
    return typeof e == "string" ? e : e(a, c, p);
  }
  var i = /* @__PURE__ */ function(a) {
    Cf(c, a);
    function c(p, h, y) {
      return a.call(this, n(p, h, y)) || this;
    }
    return c;
  }(t);
  i.prototype.name = t.name, i.prototype.code = r, os[r] = i;
}
function Fi(r, e) {
  if (Array.isArray(r)) {
    var t = r.length;
    return r = r.map(function(n) {
      return String(n);
    }), t > 2 ? "one of ".concat(e, " ").concat(r.slice(0, t - 1).join(", "), ", or ") + r[t - 1] : t === 2 ? "one of ".concat(e, " ").concat(r[0], " or ").concat(r[1]) : "of ".concat(e, " ").concat(r[0]);
  } else
    return "of ".concat(e, " ").concat(String(r));
}
function If(r, e, t) {
  return r.substr(0, e.length) === e;
}
function xf(r, e, t) {
  return (t === void 0 || t > r.length) && (t = r.length), r.substring(t - e.length, t) === e;
}
function Pf(r, e, t) {
  return typeof t != "number" && (t = 0), t + e.length > r.length ? !1 : r.indexOf(e, t) !== -1;
}
Oe("ERR_INVALID_OPT_VALUE", function(r, e) {
  return 'The value "' + e + '" is invalid for option "' + r + '"';
}, TypeError);
Oe("ERR_INVALID_ARG_TYPE", function(r, e, t) {
  var n;
  typeof e == "string" && If(e, "not ") ? (n = "must not be", e = e.replace(/^not /, "")) : n = "must be";
  var i;
  if (xf(r, " argument"))
    i = "The ".concat(r, " ").concat(n, " ").concat(Fi(e, "type"));
  else {
    var a = Pf(r, ".") ? "property" : "argument";
    i = 'The "'.concat(r, '" ').concat(a, " ").concat(n, " ").concat(Fi(e, "type"));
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
rt.codes = os;
var kf = rt.codes.ERR_INVALID_OPT_VALUE;
function Ff(r, e, t) {
  return r.highWaterMark != null ? r.highWaterMark : e ? r[t] : null;
}
function Lf(r, e, t, n) {
  var i = Ff(e, n, t);
  if (i != null) {
    if (!(isFinite(i) && Math.floor(i) === i) || i < 0) {
      var a = n ? t : "highWaterMark";
      throw new kf(a, i);
    }
    return Math.floor(i);
  }
  return r.objectMode ? 16 : 16 * 1024;
}
var ss = {
  getHighWaterMark: Lf
}, Bf = Mf;
function Mf(r, e) {
  if (Gr("noDeprecation"))
    return r;
  var t = !1;
  function n() {
    if (!t) {
      if (Gr("throwDeprecation"))
        throw new Error(e);
      Gr("traceDeprecation") ? console.trace(e) : console.warn(e), t = !0;
    }
    return r.apply(this, arguments);
  }
  return n;
}
function Gr(r) {
  try {
    if (!xe.localStorage) return !1;
  } catch {
    return !1;
  }
  var e = xe.localStorage[r];
  return e == null ? !1 : String(e).toLowerCase() === "true";
}
var zr, Li;
function as() {
  if (Li) return zr;
  Li = 1, zr = U;
  function r(w) {
    var b = this;
    this.next = null, this.entry = null, this.finish = function() {
      J(b, w);
    };
  }
  var e;
  U.WritableState = B;
  var t = {
    deprecate: Bf
  }, n = Lo, i = tt.Buffer, a = (typeof xe < "u" ? xe : typeof window < "u" ? window : typeof self < "u" ? self : {}).Uint8Array || function() {
  };
  function c(w) {
    return i.from(w);
  }
  function p(w) {
    return i.isBuffer(w) || w instanceof a;
  }
  var h = is, y = ss, m = y.getHighWaterMark, S = rt.codes, R = S.ERR_INVALID_ARG_TYPE, D = S.ERR_METHOD_NOT_IMPLEMENTED, P = S.ERR_MULTIPLE_CALLBACK, H = S.ERR_STREAM_CANNOT_PIPE, F = S.ERR_STREAM_DESTROYED, g = S.ERR_STREAM_NULL_VALUES, E = S.ERR_STREAM_WRITE_AFTER_END, T = S.ERR_UNKNOWN_ENCODING, I = h.errorOrDestroy;
  Tt(U, n);
  function A() {
  }
  function B(w, b, k) {
    e = e || Et(), w = w || {}, typeof k != "boolean" && (k = b instanceof e), this.objectMode = !!w.objectMode, k && (this.objectMode = this.objectMode || !!w.writableObjectMode), this.highWaterMark = m(this, w, "writableHighWaterMark", k), this.finalCalled = !1, this.needDrain = !1, this.ending = !1, this.ended = !1, this.finished = !1, this.destroyed = !1;
    var G = w.decodeStrings === !1;
    this.decodeStrings = !G, this.defaultEncoding = w.defaultEncoding || "utf8", this.length = 0, this.writing = !1, this.corked = 0, this.sync = !0, this.bufferProcessing = !1, this.onwrite = function(K) {
      de(b, K);
    }, this.writecb = null, this.writelen = 0, this.bufferedRequest = null, this.lastBufferedRequest = null, this.pendingcb = 0, this.prefinished = !1, this.errorEmitted = !1, this.emitClose = w.emitClose !== !1, this.autoDestroy = !!w.autoDestroy, this.bufferedRequestCount = 0, this.corkedRequestsFree = new r(this);
  }
  B.prototype.getBuffer = function() {
    for (var b = this.bufferedRequest, k = []; b; )
      k.push(b), b = b.next;
    return k;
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
  typeof Symbol == "function" && Symbol.hasInstance && typeof Function.prototype[Symbol.hasInstance] == "function" ? (C = Function.prototype[Symbol.hasInstance], Object.defineProperty(U, Symbol.hasInstance, {
    value: function(b) {
      return C.call(this, b) ? !0 : this !== U ? !1 : b && b._writableState instanceof B;
    }
  })) : C = function(b) {
    return b instanceof this;
  };
  function U(w) {
    e = e || Et();
    var b = this instanceof e;
    if (!b && !C.call(U, this)) return new U(w);
    this._writableState = new B(w, this, b), this.writable = !0, w && (typeof w.write == "function" && (this._write = w.write), typeof w.writev == "function" && (this._writev = w.writev), typeof w.destroy == "function" && (this._destroy = w.destroy), typeof w.final == "function" && (this._final = w.final)), n.call(this);
  }
  U.prototype.pipe = function() {
    I(this, new H());
  };
  function j(w, b) {
    var k = new E();
    I(w, k), ee.nextTick(b, k);
  }
  function Y(w, b, k, G) {
    var K;
    return k === null ? K = new g() : typeof k != "string" && !b.objectMode && (K = new R("chunk", ["string", "Buffer"], k)), K ? (I(w, K), ee.nextTick(G, K), !1) : !0;
  }
  U.prototype.write = function(w, b, k) {
    var G = this._writableState, K = !1, f = !G.objectMode && p(w);
    return f && !i.isBuffer(w) && (w = c(w)), typeof b == "function" && (k = b, b = null), f ? b = "buffer" : b || (b = G.defaultEncoding), typeof k != "function" && (k = A), G.ending ? j(this, k) : (f || Y(this, G, w, k)) && (G.pendingcb++, K = v(this, G, f, w, b, k)), K;
  }, U.prototype.cork = function() {
    this._writableState.corked++;
  }, U.prototype.uncork = function() {
    var w = this._writableState;
    w.corked && (w.corked--, !w.writing && !w.corked && !w.bufferProcessing && w.bufferedRequest && he(this, w));
  }, U.prototype.setDefaultEncoding = function(b) {
    if (typeof b == "string" && (b = b.toLowerCase()), !(["hex", "utf8", "utf-8", "ascii", "binary", "base64", "ucs2", "ucs-2", "utf16le", "utf-16le", "raw"].indexOf((b + "").toLowerCase()) > -1)) throw new T(b);
    return this._writableState.defaultEncoding = b, this;
  }, Object.defineProperty(U.prototype, "writableBuffer", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState && this._writableState.getBuffer();
    }
  });
  function X(w, b, k) {
    return !w.objectMode && w.decodeStrings !== !1 && typeof b == "string" && (b = i.from(b, k)), b;
  }
  Object.defineProperty(U.prototype, "writableHighWaterMark", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState.highWaterMark;
    }
  });
  function v(w, b, k, G, K, f) {
    if (!k) {
      var d = X(b, G, K);
      G !== d && (k = !0, K = "buffer", G = d);
    }
    var $ = b.objectMode ? 1 : G.length;
    b.length += $;
    var V = b.length < b.highWaterMark;
    if (V || (b.needDrain = !0), b.writing || b.corked) {
      var ae = b.lastBufferedRequest;
      b.lastBufferedRequest = {
        chunk: G,
        encoding: K,
        isBuf: k,
        callback: f,
        next: null
      }, ae ? ae.next = b.lastBufferedRequest : b.bufferedRequest = b.lastBufferedRequest, b.bufferedRequestCount += 1;
    } else
      Z(w, b, !1, $, G, K, f);
    return V;
  }
  function Z(w, b, k, G, K, f, d) {
    b.writelen = G, b.writecb = d, b.writing = !0, b.sync = !0, b.destroyed ? b.onwrite(new F("write")) : k ? w._writev(K, b.onwrite) : w._write(K, f, b.onwrite), b.sync = !1;
  }
  function te(w, b, k, G, K) {
    --b.pendingcb, k ? (ee.nextTick(K, G), ee.nextTick(L, w, b), w._writableState.errorEmitted = !0, I(w, G)) : (K(G), w._writableState.errorEmitted = !0, I(w, G), L(w, b));
  }
  function oe(w) {
    w.writing = !1, w.writecb = null, w.length -= w.writelen, w.writelen = 0;
  }
  function de(w, b) {
    var k = w._writableState, G = k.sync, K = k.writecb;
    if (typeof K != "function") throw new P();
    if (oe(k), b) te(w, k, G, b, K);
    else {
      var f = _e(k) || w.destroyed;
      !f && !k.corked && !k.bufferProcessing && k.bufferedRequest && he(w, k), G ? ee.nextTick(ye, w, k, f, K) : ye(w, k, f, K);
    }
  }
  function ye(w, b, k, G) {
    k || ue(w, b), b.pendingcb--, G(), L(w, b);
  }
  function ue(w, b) {
    b.length === 0 && b.needDrain && (b.needDrain = !1, w.emit("drain"));
  }
  function he(w, b) {
    b.bufferProcessing = !0;
    var k = b.bufferedRequest;
    if (w._writev && k && k.next) {
      var G = b.bufferedRequestCount, K = new Array(G), f = b.corkedRequestsFree;
      f.entry = k;
      for (var d = 0, $ = !0; k; )
        K[d] = k, k.isBuf || ($ = !1), k = k.next, d += 1;
      K.allBuffers = $, Z(w, b, !0, b.length, K, "", f.finish), b.pendingcb++, b.lastBufferedRequest = null, f.next ? (b.corkedRequestsFree = f.next, f.next = null) : b.corkedRequestsFree = new r(b), b.bufferedRequestCount = 0;
    } else {
      for (; k; ) {
        var V = k.chunk, ae = k.encoding, Q = k.callback, ce = b.objectMode ? 1 : V.length;
        if (Z(w, b, !1, ce, V, ae, Q), k = k.next, b.bufferedRequestCount--, b.writing)
          break;
      }
      k === null && (b.lastBufferedRequest = null);
    }
    b.bufferedRequest = k, b.bufferProcessing = !1;
  }
  U.prototype._write = function(w, b, k) {
    k(new D("_write()"));
  }, U.prototype._writev = null, U.prototype.end = function(w, b, k) {
    var G = this._writableState;
    return typeof w == "function" ? (k = w, w = null, b = null) : typeof b == "function" && (k = b, b = null), w != null && this.write(w, b), G.corked && (G.corked = 1, this.uncork()), G.ending || W(this, G, k), this;
  }, Object.defineProperty(U.prototype, "writableLength", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._writableState.length;
    }
  });
  function _e(w) {
    return w.ending && w.length === 0 && w.bufferedRequest === null && !w.finished && !w.writing;
  }
  function Se(w, b) {
    w._final(function(k) {
      b.pendingcb--, k && I(w, k), b.prefinished = !0, w.emit("prefinish"), L(w, b);
    });
  }
  function O(w, b) {
    !b.prefinished && !b.finalCalled && (typeof w._final == "function" && !b.destroyed ? (b.pendingcb++, b.finalCalled = !0, ee.nextTick(Se, w, b)) : (b.prefinished = !0, w.emit("prefinish")));
  }
  function L(w, b) {
    var k = _e(b);
    if (k && (O(w, b), b.pendingcb === 0 && (b.finished = !0, w.emit("finish"), b.autoDestroy))) {
      var G = w._readableState;
      (!G || G.autoDestroy && G.endEmitted) && w.destroy();
    }
    return k;
  }
  function W(w, b, k) {
    b.ending = !0, L(w, b), k && (b.finished ? ee.nextTick(k) : w.once("finish", k)), b.ended = !0, w.writable = !1;
  }
  function J(w, b, k) {
    var G = w.entry;
    for (w.entry = null; G; ) {
      var K = G.callback;
      b.pendingcb--, K(k), G = G.next;
    }
    b.corkedRequestsFree.next = w;
  }
  return Object.defineProperty(U.prototype, "destroyed", {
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
  }), U.prototype.destroy = h.destroy, U.prototype._undestroy = h.undestroy, U.prototype._destroy = function(w, b) {
    b(w);
  }, zr;
}
var Vr, Bi;
function Et() {
  if (Bi) return Vr;
  Bi = 1;
  var r = Object.keys || function(y) {
    var m = [];
    for (var S in y) m.push(S);
    return m;
  };
  Vr = c;
  var e = ls(), t = as();
  Tt(c, e);
  for (var n = r(t.prototype), i = 0; i < n.length; i++) {
    var a = n[i];
    c.prototype[a] || (c.prototype[a] = t.prototype[a]);
  }
  function c(y) {
    if (!(this instanceof c)) return new c(y);
    e.call(this, y), t.call(this, y), this.allowHalfOpen = !0, y && (y.readable === !1 && (this.readable = !1), y.writable === !1 && (this.writable = !1), y.allowHalfOpen === !1 && (this.allowHalfOpen = !1, this.once("end", p)));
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
    this._writableState.ended || ee.nextTick(h, this);
  }
  function h(y) {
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
    set: function(m) {
      this._readableState === void 0 || this._writableState === void 0 || (this._readableState.destroyed = m, this._writableState.destroyed = m);
    }
  }), Vr;
}
var Yr = {}, Mi;
function Di() {
  if (Mi) return Yr;
  Mi = 1;
  var r = Fo.Buffer, e = r.isEncoding || function(g) {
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
    for (var E; ; )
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
          if (E) return;
          g = ("" + g).toLowerCase(), E = !0;
      }
  }
  function n(g) {
    var E = t(g);
    if (typeof E != "string" && (r.isEncoding === e || !e(g))) throw new Error("Unknown encoding: " + g);
    return E || g;
  }
  Yr.StringDecoder = i;
  function i(g) {
    this.encoding = n(g);
    var E;
    switch (this.encoding) {
      case "utf16le":
        this.text = S, this.end = R, E = 4;
        break;
      case "utf8":
        this.fillLast = h, E = 4;
        break;
      case "base64":
        this.text = D, this.end = P, E = 3;
        break;
      default:
        this.write = H, this.end = F;
        return;
    }
    this.lastNeed = 0, this.lastTotal = 0, this.lastChar = r.allocUnsafe(E);
  }
  i.prototype.write = function(g) {
    if (g.length === 0) return "";
    var E, T;
    if (this.lastNeed) {
      if (E = this.fillLast(g), E === void 0) return "";
      T = this.lastNeed, this.lastNeed = 0;
    } else
      T = 0;
    return T < g.length ? E ? E + this.text(g, T) : this.text(g, T) : E || "";
  }, i.prototype.end = m, i.prototype.text = y, i.prototype.fillLast = function(g) {
    if (this.lastNeed <= g.length)
      return g.copy(this.lastChar, this.lastTotal - this.lastNeed, 0, this.lastNeed), this.lastChar.toString(this.encoding, 0, this.lastTotal);
    g.copy(this.lastChar, this.lastTotal - this.lastNeed, 0, g.length), this.lastNeed -= g.length;
  };
  function a(g) {
    return g <= 127 ? 0 : g >> 5 === 6 ? 2 : g >> 4 === 14 ? 3 : g >> 3 === 30 ? 4 : g >> 6 === 2 ? -1 : -2;
  }
  function c(g, E, T) {
    var I = E.length - 1;
    if (I < T) return 0;
    var A = a(E[I]);
    return A >= 0 ? (A > 0 && (g.lastNeed = A - 1), A) : --I < T || A === -2 ? 0 : (A = a(E[I]), A >= 0 ? (A > 0 && (g.lastNeed = A - 2), A) : --I < T || A === -2 ? 0 : (A = a(E[I]), A >= 0 ? (A > 0 && (A === 2 ? A = 0 : g.lastNeed = A - 3), A) : 0));
  }
  function p(g, E, T) {
    if ((E[0] & 192) !== 128)
      return g.lastNeed = 0, "�";
    if (g.lastNeed > 1 && E.length > 1) {
      if ((E[1] & 192) !== 128)
        return g.lastNeed = 1, "�";
      if (g.lastNeed > 2 && E.length > 2 && (E[2] & 192) !== 128)
        return g.lastNeed = 2, "�";
    }
  }
  function h(g) {
    var E = this.lastTotal - this.lastNeed, T = p(this, g);
    if (T !== void 0) return T;
    if (this.lastNeed <= g.length)
      return g.copy(this.lastChar, E, 0, this.lastNeed), this.lastChar.toString(this.encoding, 0, this.lastTotal);
    g.copy(this.lastChar, E, 0, g.length), this.lastNeed -= g.length;
  }
  function y(g, E) {
    var T = c(this, g, E);
    if (!this.lastNeed) return g.toString("utf8", E);
    this.lastTotal = T;
    var I = g.length - (T - this.lastNeed);
    return g.copy(this.lastChar, 0, I), g.toString("utf8", E, I);
  }
  function m(g) {
    var E = g && g.length ? this.write(g) : "";
    return this.lastNeed ? E + "�" : E;
  }
  function S(g, E) {
    if ((g.length - E) % 2 === 0) {
      var T = g.toString("utf16le", E);
      if (T) {
        var I = T.charCodeAt(T.length - 1);
        if (I >= 55296 && I <= 56319)
          return this.lastNeed = 2, this.lastTotal = 4, this.lastChar[0] = g[g.length - 2], this.lastChar[1] = g[g.length - 1], T.slice(0, -1);
      }
      return T;
    }
    return this.lastNeed = 1, this.lastTotal = 2, this.lastChar[0] = g[g.length - 1], g.toString("utf16le", E, g.length - 1);
  }
  function R(g) {
    var E = g && g.length ? this.write(g) : "";
    if (this.lastNeed) {
      var T = this.lastTotal - this.lastNeed;
      return E + this.lastChar.toString("utf16le", 0, T);
    }
    return E;
  }
  function D(g, E) {
    var T = (g.length - E) % 3;
    return T === 0 ? g.toString("base64", E) : (this.lastNeed = 3 - T, this.lastTotal = 3, T === 1 ? this.lastChar[0] = g[g.length - 1] : (this.lastChar[0] = g[g.length - 2], this.lastChar[1] = g[g.length - 1]), g.toString("base64", E, g.length - T));
  }
  function P(g) {
    var E = g && g.length ? this.write(g) : "";
    return this.lastNeed ? E + this.lastChar.toString("base64", 0, 3 - this.lastNeed) : E;
  }
  function H(g) {
    return g.toString(this.encoding);
  }
  function F(g) {
    return g && g.length ? this.write(g) : "";
  }
  return Yr;
}
var Ni = rt.codes.ERR_STREAM_PREMATURE_CLOSE;
function Df(r) {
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
function Nf() {
}
function Uf(r) {
  return r.setHeader && typeof r.abort == "function";
}
function cs(r, e, t) {
  if (typeof e == "function") return cs(r, null, e);
  e || (e = {}), t = Df(t || Nf);
  var n = e.readable || e.readable !== !1 && r.readable, i = e.writable || e.writable !== !1 && r.writable, a = function() {
    r.writable || p();
  }, c = r._writableState && r._writableState.finished, p = function() {
    i = !1, c = !0, n || t.call(r);
  }, h = r._readableState && r._readableState.endEmitted, y = function() {
    n = !1, h = !0, i || t.call(r);
  }, m = function(P) {
    t.call(r, P);
  }, S = function() {
    var P;
    if (n && !h)
      return (!r._readableState || !r._readableState.ended) && (P = new Ni()), t.call(r, P);
    if (i && !c)
      return (!r._writableState || !r._writableState.ended) && (P = new Ni()), t.call(r, P);
  }, R = function() {
    r.req.on("finish", p);
  };
  return Uf(r) ? (r.on("complete", p), r.on("abort", S), r.req ? R() : r.on("request", R)) : i && !r._writableState && (r.on("end", a), r.on("close", a)), r.on("end", y), r.on("finish", p), e.error !== !1 && r.on("error", m), r.on("close", S), function() {
    r.removeListener("complete", p), r.removeListener("abort", S), r.removeListener("request", R), r.req && r.req.removeListener("finish", p), r.removeListener("end", a), r.removeListener("close", a), r.removeListener("finish", p), r.removeListener("end", y), r.removeListener("error", m), r.removeListener("close", S);
  };
}
var $n = cs, Kr, Ui;
function jf() {
  if (Ui) return Kr;
  Ui = 1;
  var r;
  function e(T, I, A) {
    return I = t(I), I in T ? Object.defineProperty(T, I, { value: A, enumerable: !0, configurable: !0, writable: !0 }) : T[I] = A, T;
  }
  function t(T) {
    var I = n(T, "string");
    return typeof I == "symbol" ? I : String(I);
  }
  function n(T, I) {
    if (typeof T != "object" || T === null) return T;
    var A = T[Symbol.toPrimitive];
    if (A !== void 0) {
      var B = A.call(T, I);
      if (typeof B != "object") return B;
      throw new TypeError("@@toPrimitive must return a primitive value.");
    }
    return (I === "string" ? String : Number)(T);
  }
  var i = $n, a = Symbol("lastResolve"), c = Symbol("lastReject"), p = Symbol("error"), h = Symbol("ended"), y = Symbol("lastPromise"), m = Symbol("handlePromise"), S = Symbol("stream");
  function R(T, I) {
    return {
      value: T,
      done: I
    };
  }
  function D(T) {
    var I = T[a];
    if (I !== null) {
      var A = T[S].read();
      A !== null && (T[y] = null, T[a] = null, T[c] = null, I(R(A, !1)));
    }
  }
  function P(T) {
    ee.nextTick(D, T);
  }
  function H(T, I) {
    return function(A, B) {
      T.then(function() {
        if (I[h]) {
          A(R(void 0, !0));
          return;
        }
        I[m](A, B);
      }, B);
    };
  }
  var F = Object.getPrototypeOf(function() {
  }), g = Object.setPrototypeOf((r = {
    get stream() {
      return this[S];
    },
    next: function() {
      var I = this, A = this[p];
      if (A !== null)
        return Promise.reject(A);
      if (this[h])
        return Promise.resolve(R(void 0, !0));
      if (this[S].destroyed)
        return new Promise(function(j, Y) {
          ee.nextTick(function() {
            I[p] ? Y(I[p]) : j(R(void 0, !0));
          });
        });
      var B = this[y], C;
      if (B)
        C = new Promise(H(B, this));
      else {
        var U = this[S].read();
        if (U !== null)
          return Promise.resolve(R(U, !1));
        C = new Promise(this[m]);
      }
      return this[y] = C, C;
    }
  }, e(r, Symbol.asyncIterator, function() {
    return this;
  }), e(r, "return", function() {
    var I = this;
    return new Promise(function(A, B) {
      I[S].destroy(null, function(C) {
        if (C) {
          B(C);
          return;
        }
        A(R(void 0, !0));
      });
    });
  }), r), F), E = function(I) {
    var A, B = Object.create(g, (A = {}, e(A, S, {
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
    }), e(A, h, {
      value: I._readableState.endEmitted,
      writable: !0
    }), e(A, m, {
      value: function(U, j) {
        var Y = B[S].read();
        Y ? (B[y] = null, B[a] = null, B[c] = null, U(R(Y, !1))) : (B[a] = U, B[c] = j);
      },
      writable: !0
    }), A));
    return B[y] = null, i(I, function(C) {
      if (C && C.code !== "ERR_STREAM_PREMATURE_CLOSE") {
        var U = B[c];
        U !== null && (B[y] = null, B[a] = null, B[c] = null, U(C)), B[p] = C;
        return;
      }
      var j = B[a];
      j !== null && (B[y] = null, B[a] = null, B[c] = null, j(R(void 0, !0))), B[h] = !0;
    }), I.on("readable", P.bind(null, B)), B;
  };
  return Kr = E, Kr;
}
var Jr, ji;
function $f() {
  return ji || (ji = 1, Jr = function() {
    throw new Error("Readable.from is not available in the browser");
  }), Jr;
}
var Xr, $i;
function ls() {
  if ($i) return Xr;
  $i = 1, Xr = j;
  var r;
  j.ReadableState = U, wr.EventEmitter;
  var e = function(d, $) {
    return d.listeners($).length;
  }, t = Lo, n = tt.Buffer, i = (typeof xe < "u" ? xe : typeof window < "u" ? window : typeof self < "u" ? self : {}).Uint8Array || function() {
  };
  function a(f) {
    return n.from(f);
  }
  function c(f) {
    return n.isBuffer(f) || f instanceof i;
  }
  var p = Ln, h;
  p && p.debuglog ? h = p.debuglog("stream") : h = function() {
  };
  var y = Tf(), m = is, S = ss, R = S.getHighWaterMark, D = rt.codes, P = D.ERR_INVALID_ARG_TYPE, H = D.ERR_STREAM_PUSH_AFTER_EOF, F = D.ERR_METHOD_NOT_IMPLEMENTED, g = D.ERR_STREAM_UNSHIFT_AFTER_END_EVENT, E, T, I;
  Tt(j, t);
  var A = m.errorOrDestroy, B = ["error", "close", "destroy", "pause", "resume"];
  function C(f, d, $) {
    if (typeof f.prependListener == "function") return f.prependListener(d, $);
    !f._events || !f._events[d] ? f.on(d, $) : Array.isArray(f._events[d]) ? f._events[d].unshift($) : f._events[d] = [$, f._events[d]];
  }
  function U(f, d, $) {
    r = r || Et(), f = f || {}, typeof $ != "boolean" && ($ = d instanceof r), this.objectMode = !!f.objectMode, $ && (this.objectMode = this.objectMode || !!f.readableObjectMode), this.highWaterMark = R(this, f, "readableHighWaterMark", $), this.buffer = new y(), this.length = 0, this.pipes = null, this.pipesCount = 0, this.flowing = null, this.ended = !1, this.endEmitted = !1, this.reading = !1, this.sync = !0, this.needReadable = !1, this.emittedReadable = !1, this.readableListening = !1, this.resumeScheduled = !1, this.paused = !0, this.emitClose = f.emitClose !== !1, this.autoDestroy = !!f.autoDestroy, this.destroyed = !1, this.defaultEncoding = f.defaultEncoding || "utf8", this.awaitDrain = 0, this.readingMore = !1, this.decoder = null, this.encoding = null, f.encoding && (E || (E = Di().StringDecoder), this.decoder = new E(f.encoding), this.encoding = f.encoding);
  }
  function j(f) {
    if (r = r || Et(), !(this instanceof j)) return new j(f);
    var d = this instanceof r;
    this._readableState = new U(f, this, d), this.readable = !0, f && (typeof f.read == "function" && (this._read = f.read), typeof f.destroy == "function" && (this._destroy = f.destroy)), t.call(this);
  }
  Object.defineProperty(j.prototype, "destroyed", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._readableState === void 0 ? !1 : this._readableState.destroyed;
    },
    set: function(d) {
      this._readableState && (this._readableState.destroyed = d);
    }
  }), j.prototype.destroy = m.destroy, j.prototype._undestroy = m.undestroy, j.prototype._destroy = function(f, d) {
    d(f);
  }, j.prototype.push = function(f, d) {
    var $ = this._readableState, V;
    return $.objectMode ? V = !0 : typeof f == "string" && (d = d || $.defaultEncoding, d !== $.encoding && (f = n.from(f, d), d = ""), V = !0), Y(this, f, d, !1, V);
  }, j.prototype.unshift = function(f) {
    return Y(this, f, null, !0, !1);
  };
  function Y(f, d, $, V, ae) {
    h("readableAddChunk", d);
    var Q = f._readableState;
    if (d === null)
      Q.reading = !1, de(f, Q);
    else {
      var ce;
      if (ae || (ce = v(Q, d)), ce)
        A(f, ce);
      else if (Q.objectMode || d && d.length > 0)
        if (typeof d != "string" && !Q.objectMode && Object.getPrototypeOf(d) !== n.prototype && (d = a(d)), V)
          Q.endEmitted ? A(f, new g()) : X(f, Q, d, !0);
        else if (Q.ended)
          A(f, new H());
        else {
          if (Q.destroyed)
            return !1;
          Q.reading = !1, Q.decoder && !$ ? (d = Q.decoder.write(d), Q.objectMode || d.length !== 0 ? X(f, Q, d, !1) : he(f, Q)) : X(f, Q, d, !1);
        }
      else V || (Q.reading = !1, he(f, Q));
    }
    return !Q.ended && (Q.length < Q.highWaterMark || Q.length === 0);
  }
  function X(f, d, $, V) {
    d.flowing && d.length === 0 && !d.sync ? (d.awaitDrain = 0, f.emit("data", $)) : (d.length += d.objectMode ? 1 : $.length, V ? d.buffer.unshift($) : d.buffer.push($), d.needReadable && ye(f)), he(f, d);
  }
  function v(f, d) {
    var $;
    return !c(d) && typeof d != "string" && d !== void 0 && !f.objectMode && ($ = new P("chunk", ["string", "Buffer", "Uint8Array"], d)), $;
  }
  j.prototype.isPaused = function() {
    return this._readableState.flowing === !1;
  }, j.prototype.setEncoding = function(f) {
    E || (E = Di().StringDecoder);
    var d = new E(f);
    this._readableState.decoder = d, this._readableState.encoding = this._readableState.decoder.encoding;
    for (var $ = this._readableState.buffer.head, V = ""; $ !== null; )
      V += d.write($.data), $ = $.next;
    return this._readableState.buffer.clear(), V !== "" && this._readableState.buffer.push(V), this._readableState.length = V.length, this;
  };
  var Z = 1073741824;
  function te(f) {
    return f >= Z ? f = Z : (f--, f |= f >>> 1, f |= f >>> 2, f |= f >>> 4, f |= f >>> 8, f |= f >>> 16, f++), f;
  }
  function oe(f, d) {
    return f <= 0 || d.length === 0 && d.ended ? 0 : d.objectMode ? 1 : f !== f ? d.flowing && d.length ? d.buffer.head.data.length : d.length : (f > d.highWaterMark && (d.highWaterMark = te(f)), f <= d.length ? f : d.ended ? d.length : (d.needReadable = !0, 0));
  }
  j.prototype.read = function(f) {
    h("read", f), f = parseInt(f, 10);
    var d = this._readableState, $ = f;
    if (f !== 0 && (d.emittedReadable = !1), f === 0 && d.needReadable && ((d.highWaterMark !== 0 ? d.length >= d.highWaterMark : d.length > 0) || d.ended))
      return h("read: emitReadable", d.length, d.ended), d.length === 0 && d.ended ? k(this) : ye(this), null;
    if (f = oe(f, d), f === 0 && d.ended)
      return d.length === 0 && k(this), null;
    var V = d.needReadable;
    h("need readable", V), (d.length === 0 || d.length - f < d.highWaterMark) && (V = !0, h("length less than watermark", V)), d.ended || d.reading ? (V = !1, h("reading or ended", V)) : V && (h("do read"), d.reading = !0, d.sync = !0, d.length === 0 && (d.needReadable = !0), this._read(d.highWaterMark), d.sync = !1, d.reading || (f = oe($, d)));
    var ae;
    return f > 0 ? ae = b(f, d) : ae = null, ae === null ? (d.needReadable = d.length <= d.highWaterMark, f = 0) : (d.length -= f, d.awaitDrain = 0), d.length === 0 && (d.ended || (d.needReadable = !0), $ !== f && d.ended && k(this)), ae !== null && this.emit("data", ae), ae;
  };
  function de(f, d) {
    if (h("onEofChunk"), !d.ended) {
      if (d.decoder) {
        var $ = d.decoder.end();
        $ && $.length && (d.buffer.push($), d.length += d.objectMode ? 1 : $.length);
      }
      d.ended = !0, d.sync ? ye(f) : (d.needReadable = !1, d.emittedReadable || (d.emittedReadable = !0, ue(f)));
    }
  }
  function ye(f) {
    var d = f._readableState;
    h("emitReadable", d.needReadable, d.emittedReadable), d.needReadable = !1, d.emittedReadable || (h("emitReadable", d.flowing), d.emittedReadable = !0, ee.nextTick(ue, f));
  }
  function ue(f) {
    var d = f._readableState;
    h("emitReadable_", d.destroyed, d.length, d.ended), !d.destroyed && (d.length || d.ended) && (f.emit("readable"), d.emittedReadable = !1), d.needReadable = !d.flowing && !d.ended && d.length <= d.highWaterMark, w(f);
  }
  function he(f, d) {
    d.readingMore || (d.readingMore = !0, ee.nextTick(_e, f, d));
  }
  function _e(f, d) {
    for (; !d.reading && !d.ended && (d.length < d.highWaterMark || d.flowing && d.length === 0); ) {
      var $ = d.length;
      if (h("maybeReadMore read 0"), f.read(0), $ === d.length)
        break;
    }
    d.readingMore = !1;
  }
  j.prototype._read = function(f) {
    A(this, new F("_read()"));
  }, j.prototype.pipe = function(f, d) {
    var $ = this, V = this._readableState;
    switch (V.pipesCount) {
      case 0:
        V.pipes = f;
        break;
      case 1:
        V.pipes = [V.pipes, f];
        break;
      default:
        V.pipes.push(f);
        break;
    }
    V.pipesCount += 1, h("pipe count=%d opts=%j", V.pipesCount, d);
    var ae = (!d || d.end !== !1) && f !== ee.stdout && f !== ee.stderr, Q = ae ? Pe : ze;
    V.endEmitted ? ee.nextTick(Q) : $.once("end", Q), f.on("unpipe", ce);
    function ce(De, Ne) {
      h("onunpipe"), De === $ && Ne && Ne.hasUnpiped === !1 && (Ne.hasUnpiped = !0, Wt());
    }
    function Pe() {
      h("onend"), f.end();
    }
    var N = Se($);
    f.on("drain", N);
    var nt = !1;
    function Wt() {
      h("cleanup"), f.removeListener("close", it), f.removeListener("finish", ot), f.removeListener("drain", N), f.removeListener("error", Ee), f.removeListener("unpipe", ce), $.removeListener("end", Pe), $.removeListener("end", ze), $.removeListener("data", we), nt = !0, V.awaitDrain && (!f._writableState || f._writableState.needDrain) && N();
    }
    $.on("data", we);
    function we(De) {
      h("ondata");
      var Ne = f.write(De);
      h("dest.write", Ne), Ne === !1 && ((V.pipesCount === 1 && V.pipes === f || V.pipesCount > 1 && K(V.pipes, f) !== -1) && !nt && (h("false write response, pause", V.awaitDrain), V.awaitDrain++), $.pause());
    }
    function Ee(De) {
      h("onerror", De), ze(), f.removeListener("error", Ee), e(f, "error") === 0 && A(f, De);
    }
    C(f, "error", Ee);
    function it() {
      f.removeListener("finish", ot), ze();
    }
    f.once("close", it);
    function ot() {
      h("onfinish"), f.removeListener("close", it), ze();
    }
    f.once("finish", ot);
    function ze() {
      h("unpipe"), $.unpipe(f);
    }
    return f.emit("pipe", $), V.flowing || (h("pipe resume"), $.resume()), f;
  };
  function Se(f) {
    return function() {
      var $ = f._readableState;
      h("pipeOnDrain", $.awaitDrain), $.awaitDrain && $.awaitDrain--, $.awaitDrain === 0 && e(f, "data") && ($.flowing = !0, w(f));
    };
  }
  j.prototype.unpipe = function(f) {
    var d = this._readableState, $ = {
      hasUnpiped: !1
    };
    if (d.pipesCount === 0) return this;
    if (d.pipesCount === 1)
      return f && f !== d.pipes ? this : (f || (f = d.pipes), d.pipes = null, d.pipesCount = 0, d.flowing = !1, f && f.emit("unpipe", this, $), this);
    if (!f) {
      var V = d.pipes, ae = d.pipesCount;
      d.pipes = null, d.pipesCount = 0, d.flowing = !1;
      for (var Q = 0; Q < ae; Q++) V[Q].emit("unpipe", this, {
        hasUnpiped: !1
      });
      return this;
    }
    var ce = K(d.pipes, f);
    return ce === -1 ? this : (d.pipes.splice(ce, 1), d.pipesCount -= 1, d.pipesCount === 1 && (d.pipes = d.pipes[0]), f.emit("unpipe", this, $), this);
  }, j.prototype.on = function(f, d) {
    var $ = t.prototype.on.call(this, f, d), V = this._readableState;
    return f === "data" ? (V.readableListening = this.listenerCount("readable") > 0, V.flowing !== !1 && this.resume()) : f === "readable" && !V.endEmitted && !V.readableListening && (V.readableListening = V.needReadable = !0, V.flowing = !1, V.emittedReadable = !1, h("on readable", V.length, V.reading), V.length ? ye(this) : V.reading || ee.nextTick(L, this)), $;
  }, j.prototype.addListener = j.prototype.on, j.prototype.removeListener = function(f, d) {
    var $ = t.prototype.removeListener.call(this, f, d);
    return f === "readable" && ee.nextTick(O, this), $;
  }, j.prototype.removeAllListeners = function(f) {
    var d = t.prototype.removeAllListeners.apply(this, arguments);
    return (f === "readable" || f === void 0) && ee.nextTick(O, this), d;
  };
  function O(f) {
    var d = f._readableState;
    d.readableListening = f.listenerCount("readable") > 0, d.resumeScheduled && !d.paused ? d.flowing = !0 : f.listenerCount("data") > 0 && f.resume();
  }
  function L(f) {
    h("readable nexttick read 0"), f.read(0);
  }
  j.prototype.resume = function() {
    var f = this._readableState;
    return f.flowing || (h("resume"), f.flowing = !f.readableListening, W(this, f)), f.paused = !1, this;
  };
  function W(f, d) {
    d.resumeScheduled || (d.resumeScheduled = !0, ee.nextTick(J, f, d));
  }
  function J(f, d) {
    h("resume", d.reading), d.reading || f.read(0), d.resumeScheduled = !1, f.emit("resume"), w(f), d.flowing && !d.reading && f.read(0);
  }
  j.prototype.pause = function() {
    return h("call pause flowing=%j", this._readableState.flowing), this._readableState.flowing !== !1 && (h("pause"), this._readableState.flowing = !1, this.emit("pause")), this._readableState.paused = !0, this;
  };
  function w(f) {
    var d = f._readableState;
    for (h("flow", d.flowing); d.flowing && f.read() !== null; ) ;
  }
  j.prototype.wrap = function(f) {
    var d = this, $ = this._readableState, V = !1;
    f.on("end", function() {
      if (h("wrapped end"), $.decoder && !$.ended) {
        var ce = $.decoder.end();
        ce && ce.length && d.push(ce);
      }
      d.push(null);
    }), f.on("data", function(ce) {
      if (h("wrapped data"), $.decoder && (ce = $.decoder.write(ce)), !($.objectMode && ce == null) && !(!$.objectMode && (!ce || !ce.length))) {
        var Pe = d.push(ce);
        Pe || (V = !0, f.pause());
      }
    });
    for (var ae in f)
      this[ae] === void 0 && typeof f[ae] == "function" && (this[ae] = /* @__PURE__ */ function(Pe) {
        return function() {
          return f[Pe].apply(f, arguments);
        };
      }(ae));
    for (var Q = 0; Q < B.length; Q++)
      f.on(B[Q], this.emit.bind(this, B[Q]));
    return this._read = function(ce) {
      h("wrapped _read", ce), V && (V = !1, f.resume());
    }, this;
  }, typeof Symbol == "function" && (j.prototype[Symbol.asyncIterator] = function() {
    return T === void 0 && (T = jf()), T(this);
  }), Object.defineProperty(j.prototype, "readableHighWaterMark", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._readableState.highWaterMark;
    }
  }), Object.defineProperty(j.prototype, "readableBuffer", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._readableState && this._readableState.buffer;
    }
  }), Object.defineProperty(j.prototype, "readableFlowing", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._readableState.flowing;
    },
    set: function(d) {
      this._readableState && (this._readableState.flowing = d);
    }
  }), j._fromList = b, Object.defineProperty(j.prototype, "readableLength", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: !1,
    get: function() {
      return this._readableState.length;
    }
  });
  function b(f, d) {
    if (d.length === 0) return null;
    var $;
    return d.objectMode ? $ = d.buffer.shift() : !f || f >= d.length ? (d.decoder ? $ = d.buffer.join("") : d.buffer.length === 1 ? $ = d.buffer.first() : $ = d.buffer.concat(d.length), d.buffer.clear()) : $ = d.buffer.consume(f, d.decoder), $;
  }
  function k(f) {
    var d = f._readableState;
    h("endReadable", d.endEmitted), d.endEmitted || (d.ended = !0, ee.nextTick(G, d, f));
  }
  function G(f, d) {
    if (h("endReadableNT", f.endEmitted, f.length), !f.endEmitted && f.length === 0 && (f.endEmitted = !0, d.readable = !1, d.emit("end"), f.autoDestroy)) {
      var $ = d._writableState;
      (!$ || $.autoDestroy && $.finished) && d.destroy();
    }
  }
  typeof Symbol == "function" && (j.from = function(f, d) {
    return I === void 0 && (I = $f()), I(j, f, d);
  });
  function K(f, d) {
    for (var $ = 0, V = f.length; $ < V; $++)
      if (f[$] === d) return $;
    return -1;
  }
  return Xr;
}
var fs = qe, Tr = rt.codes, Hf = Tr.ERR_METHOD_NOT_IMPLEMENTED, Wf = Tr.ERR_MULTIPLE_CALLBACK, qf = Tr.ERR_TRANSFORM_ALREADY_TRANSFORMING, Gf = Tr.ERR_TRANSFORM_WITH_LENGTH_0, Ar = Et();
Tt(qe, Ar);
function zf(r, e) {
  var t = this._transformState;
  t.transforming = !1;
  var n = t.writecb;
  if (n === null)
    return this.emit("error", new Wf());
  t.writechunk = null, t.writecb = null, e != null && this.push(e), n(r);
  var i = this._readableState;
  i.reading = !1, (i.needReadable || i.length < i.highWaterMark) && this._read(i.highWaterMark);
}
function qe(r) {
  if (!(this instanceof qe)) return new qe(r);
  Ar.call(this, r), this._transformState = {
    afterTransform: zf.bind(this),
    needTransform: !1,
    transforming: !1,
    writecb: null,
    writechunk: null,
    writeencoding: null
  }, this._readableState.needReadable = !0, this._readableState.sync = !1, r && (typeof r.transform == "function" && (this._transform = r.transform), typeof r.flush == "function" && (this._flush = r.flush)), this.on("prefinish", Vf);
}
function Vf() {
  var r = this;
  typeof this._flush == "function" && !this._readableState.destroyed ? this._flush(function(e, t) {
    Hi(r, e, t);
  }) : Hi(this, null, null);
}
qe.prototype.push = function(r, e) {
  return this._transformState.needTransform = !1, Ar.prototype.push.call(this, r, e);
};
qe.prototype._transform = function(r, e, t) {
  t(new Hf("_transform()"));
};
qe.prototype._write = function(r, e, t) {
  var n = this._transformState;
  if (n.writecb = t, n.writechunk = r, n.writeencoding = e, !n.transforming) {
    var i = this._readableState;
    (n.needTransform || i.needReadable || i.length < i.highWaterMark) && this._read(i.highWaterMark);
  }
};
qe.prototype._read = function(r) {
  var e = this._transformState;
  e.writechunk !== null && !e.transforming ? (e.transforming = !0, this._transform(e.writechunk, e.writeencoding, e.afterTransform)) : e.needTransform = !0;
};
qe.prototype._destroy = function(r, e) {
  Ar.prototype._destroy.call(this, r, function(t) {
    e(t);
  });
};
function Hi(r, e, t) {
  if (e) return r.emit("error", e);
  if (t != null && r.push(t), r._writableState.length) throw new Gf();
  if (r._transformState.transforming) throw new qf();
  return r.push(null);
}
var Yf = Dt, us = fs;
Tt(Dt, us);
function Dt(r) {
  if (!(this instanceof Dt)) return new Dt(r);
  us.call(this, r);
}
Dt.prototype._transform = function(r, e, t) {
  t(null, r);
};
var Zr;
function Kf(r) {
  var e = !1;
  return function() {
    e || (e = !0, r.apply(void 0, arguments));
  };
}
var hs = rt.codes, Jf = hs.ERR_MISSING_ARGS, Xf = hs.ERR_STREAM_DESTROYED;
function Wi(r) {
  if (r) throw r;
}
function Zf(r) {
  return r.setHeader && typeof r.abort == "function";
}
function Qf(r, e, t, n) {
  n = Kf(n);
  var i = !1;
  r.on("close", function() {
    i = !0;
  }), Zr === void 0 && (Zr = $n), Zr(r, {
    readable: e,
    writable: t
  }, function(c) {
    if (c) return n(c);
    i = !0, n();
  });
  var a = !1;
  return function(c) {
    if (!i && !a) {
      if (a = !0, Zf(r)) return r.abort();
      if (typeof r.destroy == "function") return r.destroy();
      n(c || new Xf("pipe"));
    }
  };
}
function qi(r) {
  r();
}
function eu(r, e) {
  return r.pipe(e);
}
function tu(r) {
  return !r.length || typeof r[r.length - 1] != "function" ? Wi : r.pop();
}
function ru() {
  for (var r = arguments.length, e = new Array(r), t = 0; t < r; t++)
    e[t] = arguments[t];
  var n = tu(e);
  if (Array.isArray(e[0]) && (e = e[0]), e.length < 2)
    throw new Jf("streams");
  var i, a = e.map(function(c, p) {
    var h = p < e.length - 1, y = p > 0;
    return Qf(c, h, y, function(m) {
      i || (i = m), m && a.forEach(qi), !h && (a.forEach(qi), n(i));
    });
  });
  return e.reduce(eu);
}
var nu = ru;
(function(r, e) {
  e = r.exports = ls(), e.Stream = e, e.Readable = e, e.Writable = as(), e.Duplex = Et(), e.Transform = fs, e.PassThrough = Yf, e.finished = $n, e.pipeline = nu;
})(mn, mn.exports);
var ds = mn.exports;
function Gi(r, e) {
  for (const t in e)
    Object.defineProperty(r, t, {
      value: e[t],
      enumerable: !0,
      configurable: !0
    });
  return r;
}
function iu(r, e, t) {
  if (!r || typeof r == "string")
    throw new TypeError("Please pass an Error to err-code");
  t || (t = {}), typeof e == "object" && (t = e, e = ""), e && (t.code = e);
  try {
    return Gi(r, t);
  } catch {
    t.message = r.message, t.stack = r.stack;
    const i = function() {
    };
    return i.prototype = Object.create(Object.getPrototypeOf(r)), Gi(new i(), t);
  }
}
var ou = iu;
/*! simple-peer. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
const su = mr("simple-peer"), ps = Ga, zi = Fn, au = ds, Qr = br, ie = ou, { Buffer: cu } = tt, en = 64 * 1024, lu = 5 * 1e3, fu = 5 * 1e3;
function Vi(r) {
  return r.replace(/a=ice-options:trickle\s\n/g, "");
}
function uu(r) {
  console.warn(r);
}
let Rr = class On extends au.Duplex {
  constructor(e) {
    if (e = Object.assign({
      allowHalfOpen: !1
    }, e), super(e), this._id = zi(4).toString("hex").slice(0, 7), this._debug("new peer %o", e), this.channelName = e.initiator ? e.channelName || zi(20).toString("hex") : null, this.initiator = e.initiator || !1, this.channelConfig = e.channelConfig || On.channelConfig, this.channelNegotiated = this.channelConfig.negotiated, this.config = Object.assign({}, On.config, e.config), this.offerOptions = e.offerOptions || {}, this.answerOptions = e.answerOptions || {}, this.sdpTransform = e.sdpTransform || ((t) => t), this.streams = e.streams || (e.stream ? [e.stream] : []), this.trickle = e.trickle !== void 0 ? e.trickle : !0, this.allowHalfTrickle = e.allowHalfTrickle !== void 0 ? e.allowHalfTrickle : !1, this.iceCompleteTimeout = e.iceCompleteTimeout || lu, this.destroyed = !1, this.destroying = !1, this._connected = !1, this.remoteAddress = void 0, this.remoteFamily = void 0, this.remotePort = void 0, this.localAddress = void 0, this.localFamily = void 0, this.localPort = void 0, this._wrtc = e.wrtc && typeof e.wrtc == "object" ? e.wrtc : ps(), !this._wrtc)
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
      !t.address || t.address.endsWith(".local") ? uu("Ignoring unsupported ICE candidate.") : this.destroy(ie(n, "ERR_ADD_ICE_CANDIDATE"));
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
    let i = n.get(t);
    if (!i)
      i = this._pc.addTrack(e, t), n.set(t, i), this._senderMap.set(e, n), this._needsNegotiation();
    else throw i.removed ? ie(new Error("Track has been removed. You should enable/disable tracks that you want to re-add."), "ERR_SENDER_REMOVED") : ie(new Error("Track has already been added to that stream."), "ERR_SENDER_ALREADY_ADDED");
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
    const i = this._senderMap.get(e), a = i ? i.get(n) : null;
    if (!a)
      throw ie(new Error("Cannot replace track that was never added."), "ERR_TRACK_NOT_ADDED");
    t && this._senderMap.set(t, i), a.replaceTrack != null ? a.replaceTrack(t) : this.destroy(ie(new Error("replaceTrack is not supported in this browser"), "ERR_UNSUPPORTED_REPLACETRACK"));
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
    const n = this._senderMap.get(e), i = n ? n.get(t) : null;
    if (!i)
      throw ie(new Error("Cannot remove track that was never added."), "ERR_TRACK_NOT_ADDED");
    try {
      i.removed = !0, this._pc.removeTrack(i);
    } catch (a) {
      a.name === "NS_ERROR_UNEXPECTED" ? this._sendersAwaitingStable.push(i) : this.destroy(ie(a, "ERR_REMOVE_TRACK"));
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
    this._debug("_needsNegotiation"), !this._batchedNegotiation && (this._batchedNegotiation = !0, Qr(() => {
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
    this.destroyed || this.destroying || (this.destroying = !0, this._debug("destroying (error: %s)", e && (e.message || e)), Qr(() => {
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
    this._channel = e.channel, this._channel.binaryType = "arraybuffer", typeof this._channel.bufferedAmountLowThreshold == "number" && (this._channel.bufferedAmountLowThreshold = en), this.channelName = this._channel.label, this._channel.onmessage = (n) => {
      this._onChannelMessage(n);
    }, this._channel.onbufferedamountlow = () => {
      this._onChannelBufferedAmountLow();
    }, this._channel.onopen = () => {
      this._onChannelOpen();
    }, this._channel.onclose = () => {
      this._onChannelClose();
    }, this._channel.onerror = (n) => {
      const i = n.error instanceof Error ? n.error : new Error(`Datachannel error: ${n.message} ${n.filename}:${n.lineno}:${n.colno}`);
      this.destroy(ie(i, "ERR_DATA_CHANNEL"));
    };
    let t = !1;
    this._closingInterval = setInterval(() => {
      this._channel && this._channel.readyState === "closing" ? (t && this._onChannelClose(), t = !0) : t = !1;
    }, fu);
  }
  _read() {
  }
  _write(e, t, n) {
    if (this.destroyed) return n(ie(new Error("cannot write after peer is destroyed"), "ERR_DATA_CHANNEL"));
    if (this._connected) {
      try {
        this.send(e);
      } catch (i) {
        return this.destroy(ie(i, "ERR_DATA_CHANNEL"));
      }
      this._channel.bufferedAmount > en ? (this._debug("start backpressure: bufferedAmount %d", this._channel.bufferedAmount), this._cb = n) : n(null);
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
      !this.trickle && !this.allowHalfTrickle && (e.sdp = Vi(e.sdp)), e.sdp = this.sdpTransform(e.sdp);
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
        this.destroy(ie(a, "ERR_SET_LOCAL_DESCRIPTION"));
      };
      this._pc.setLocalDescription(e).then(n).catch(i);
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
      !this.trickle && !this.allowHalfTrickle && (e.sdp = Vi(e.sdp)), e.sdp = this.sdpTransform(e.sdp);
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
        this.destroy(ie(a, "ERR_SET_LOCAL_DESCRIPTION"));
      };
      this._pc.setLocalDescription(e).then(n).catch(i);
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
        a.names().forEach((p) => {
          c[p] = a.stat(p);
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
        let p = !1;
        n.forEach((y) => {
          (y.type === "remotecandidate" || y.type === "remote-candidate") && (i[y.id] = y), (y.type === "localcandidate" || y.type === "local-candidate") && (a[y.id] = y), (y.type === "candidatepair" || y.type === "candidate-pair") && (c[y.id] = y);
        });
        const h = (y) => {
          p = !0;
          let m = a[y.localCandidateId];
          m && (m.ip || m.address) ? (this.localAddress = m.ip || m.address, this.localPort = Number(m.port)) : m && m.ipAddress ? (this.localAddress = m.ipAddress, this.localPort = Number(m.portNumber)) : typeof y.googLocalAddress == "string" && (m = y.googLocalAddress.split(":"), this.localAddress = m[0], this.localPort = Number(m[1])), this.localAddress && (this.localFamily = this.localAddress.includes(":") ? "IPv6" : "IPv4");
          let S = i[y.remoteCandidateId];
          S && (S.ip || S.address) ? (this.remoteAddress = S.ip || S.address, this.remotePort = Number(S.port)) : S && S.ipAddress ? (this.remoteAddress = S.ipAddress, this.remotePort = Number(S.portNumber)) : typeof y.googRemoteAddress == "string" && (S = y.googRemoteAddress.split(":"), this.remoteAddress = S[0], this.remotePort = Number(S[1])), this.remoteAddress && (this.remoteFamily = this.remoteAddress.includes(":") ? "IPv6" : "IPv4"), this._debug(
            "connect local: %s:%s remote: %s:%s",
            this.localAddress,
            this.localPort,
            this.remoteAddress,
            this.remotePort
          );
        };
        if (n.forEach((y) => {
          y.type === "transport" && y.selectedCandidatePairId && h(c[y.selectedCandidatePairId]), (y.type === "googCandidatePair" && y.googActiveConnection === "true" || (y.type === "candidatepair" || y.type === "candidate-pair") && y.selected) && h(y);
        }), !p && (!Object.keys(c).length || Object.keys(a).length)) {
          setTimeout(e, 100);
          return;
        } else
          this._connecting = !1, this._connected = !0;
        if (this._chunk) {
          try {
            this.send(this._chunk);
          } catch (m) {
            return this.destroy(ie(m, "ERR_DATA_CHANNEL"));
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
    !this._cb || !this._channel || this._channel.bufferedAmount > en || this._onChannelBufferedAmountLow();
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
    t instanceof ArrayBuffer && (t = cu.from(t)), this.push(t);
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
      }), !this._remoteStreams.some((n) => n.id === t.id) && (this._remoteStreams.push(t), Qr(() => {
        this._debug("on stream"), this.emit("stream", t);
      }));
    });
  }
  _debug() {
    const e = [].slice.call(arguments);
    e[0] = "[" + this._id + "] " + e[0], su.apply(null, e);
  }
};
Rr.WEBRTC_SUPPORT = !!ps();
Rr.config = {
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
Rr.channelConfig = {};
var ys = Rr, Hn = {};
const hu = {}, du = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  default: hu
}, Symbol.toStringTag, { value: "Module" })), At = /* @__PURE__ */ Ra(du);
(function(r) {
  r.DEFAULT_ANNOUNCE_PEERS = 50, r.MAX_ANNOUNCE_PEERS = 82, r.binaryToHex = (t) => (typeof t != "string" && (t = String(t)), Ae.from(t, "binary").toString("hex")), r.hexToBinary = (t) => (typeof t != "string" && (t = String(t)), Ae.from(t, "hex").toString("binary")), r.parseUrl = (t) => {
    const n = new URL(t.replace(/^udp:/, "http:"));
    return t.match(/^udp:/) && Object.defineProperties(n, {
      href: { value: n.href.replace(/^http/, "udp") },
      protocol: { value: n.protocol.replace(/^http/, "udp") },
      origin: { value: n.origin.replace(/^http/, "udp") }
    }), n;
  }, Object.assign(r, At);
})(Hn);
var gs = { exports: {} };
(function(r) {
  var e = function() {
    function t(R, D) {
      return D != null && R instanceof D;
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
    function c(R, D, P, H, F) {
      typeof D == "object" && (P = D.depth, H = D.prototype, F = D.includeNonEnumerable, D = D.circular);
      var g = [], E = [], T = typeof Ae < "u";
      typeof D > "u" && (D = !0), typeof P > "u" && (P = 1 / 0);
      function I(A, B) {
        if (A === null)
          return null;
        if (B === 0)
          return A;
        var C, U;
        if (typeof A != "object")
          return A;
        if (t(A, n))
          C = new n();
        else if (t(A, i))
          C = new i();
        else if (t(A, a))
          C = new a(function(ye, ue) {
            A.then(function(he) {
              ye(I(he, B - 1));
            }, function(he) {
              ue(I(he, B - 1));
            });
          });
        else if (c.__isArray(A))
          C = [];
        else if (c.__isRegExp(A))
          C = new RegExp(A.source, S(A)), A.lastIndex && (C.lastIndex = A.lastIndex);
        else if (c.__isDate(A))
          C = new Date(A.getTime());
        else {
          if (T && Ae.isBuffer(A))
            return Ae.allocUnsafe ? C = Ae.allocUnsafe(A.length) : C = new Ae(A.length), A.copy(C), C;
          t(A, Error) ? C = Object.create(A) : typeof H > "u" ? (U = Object.getPrototypeOf(A), C = Object.create(U)) : (C = Object.create(H), U = H);
        }
        if (D) {
          var j = g.indexOf(A);
          if (j != -1)
            return E[j];
          g.push(A), E.push(C);
        }
        t(A, n) && A.forEach(function(ye, ue) {
          var he = I(ue, B - 1), _e = I(ye, B - 1);
          C.set(he, _e);
        }), t(A, i) && A.forEach(function(ye) {
          var ue = I(ye, B - 1);
          C.add(ue);
        });
        for (var Y in A) {
          var X;
          U && (X = Object.getOwnPropertyDescriptor(U, Y)), !(X && X.set == null) && (C[Y] = I(A[Y], B - 1));
        }
        if (Object.getOwnPropertySymbols)
          for (var v = Object.getOwnPropertySymbols(A), Y = 0; Y < v.length; Y++) {
            var Z = v[Y], te = Object.getOwnPropertyDescriptor(A, Z);
            te && !te.enumerable && !F || (C[Z] = I(A[Z], B - 1), te.enumerable || Object.defineProperty(C, Z, {
              enumerable: !1
            }));
          }
        if (F)
          for (var oe = Object.getOwnPropertyNames(A), Y = 0; Y < oe.length; Y++) {
            var de = oe[Y], te = Object.getOwnPropertyDescriptor(A, de);
            te && te.enumerable || (C[de] = I(A[de], B - 1), Object.defineProperty(C, de, {
              enumerable: !1
            }));
          }
        return C;
      }
      return I(R, P);
    }
    c.clonePrototype = function(D) {
      if (D === null)
        return null;
      var P = function() {
      };
      return P.prototype = D, new P();
    };
    function p(R) {
      return Object.prototype.toString.call(R);
    }
    c.__objToStr = p;
    function h(R) {
      return typeof R == "object" && p(R) === "[object Date]";
    }
    c.__isDate = h;
    function y(R) {
      return typeof R == "object" && p(R) === "[object Array]";
    }
    c.__isArray = y;
    function m(R) {
      return typeof R == "object" && p(R) === "[object RegExp]";
    }
    c.__isRegExp = m;
    function S(R) {
      var D = "";
      return R.global && (D += "g"), R.ignoreCase && (D += "i"), R.multiline && (D += "m"), D;
    }
    return c.__getRegExpFlags = S, c;
  }();
  r.exports && (r.exports = e);
})(gs);
var pu = gs.exports;
const yu = mr("simple-websocket"), gu = Fn, mu = ds, Yi = br, kt = At, xt = typeof kt != "function" ? WebSocket : kt, Ki = 64 * 1024;
let ms = class extends mu.Duplex {
  constructor(e = {}) {
    if (typeof e == "string" && (e = { url: e }), e = Object.assign({
      allowHalfOpen: !1
    }, e), super(e), e.url == null && e.socket == null)
      throw new Error("Missing required `url` or `socket` option");
    if (e.url != null && e.socket != null)
      throw new Error("Must specify either `url` or `socket` option, not both");
    if (this._id = gu(4).toString("hex").slice(0, 7), this._debug("new websocket: %o", e), this.connected = !1, this.destroyed = !1, this._chunk = null, this._cb = null, this._interval = null, e.socket)
      this.url = e.socket.url, this._ws = e.socket, this.connected = e.socket.readyState === xt.OPEN;
    else {
      this.url = e.url;
      try {
        typeof kt == "function" ? this._ws = new xt(e.url, null, {
          ...e,
          encoding: void 0
          // encoding option breaks ws internals
        }) : this._ws = new xt(e.url);
      } catch (t) {
        Yi(() => this.destroy(t));
        return;
      }
    }
    this._ws.binaryType = "arraybuffer", e.socket && this.connected ? Yi(() => this._handleOpen()) : this._ws.onopen = () => this._handleOpen(), this._ws.onmessage = (t) => this._handleMessage(t), this._ws.onclose = () => this._handleClose(), this._ws.onerror = (t) => this._handleError(t), this._handleFinishBound = () => this._handleFinish(), this.once("finish", this._handleFinishBound);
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
      typeof kt != "function" && this._ws.bufferedAmount > Ki ? (this._debug("start backpressure: bufferedAmount %d", this._ws.bufferedAmount), this._cb = n) : n(null);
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
      typeof kt != "function" && (this._interval = setInterval(() => this._onInterval(), 150), this._interval.unref && this._interval.unref()), this._debug("connect"), this.emit("connect");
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
    if (!this._cb || !this._ws || this._ws.bufferedAmount > Ki)
      return;
    this._debug("ending backpressure: bufferedAmount %d", this._ws.bufferedAmount);
    const e = this._cb;
    this._cb = null, e(null);
  }
  _debug() {
    const e = [].slice.call(arguments);
    e[0] = "[" + this._id + "] " + e[0], yu.apply(null, e);
  }
};
ms.WEBSOCKET_SUPPORT = !!xt;
var _u = ms;
const wu = wr;
let bu = class extends wu {
  constructor(e, t) {
    super(), this.client = e, this.announceUrl = t, this.interval = null, this.destroyed = !1;
  }
  setInterval(e) {
    e == null && (e = this.DEFAULT_ANNOUNCE_INTERVAL), clearInterval(this.interval), e && (this.interval = setInterval(() => {
      this.announce(this.client._defaultAnnounceOpts());
    }, e), this.interval.unref && this.interval.unref());
  }
};
var Eu = bu;
const vu = pu, Ce = mr("bittorrent-tracker:websocket-tracker"), Su = ys, Tu = Fn, Au = _u, Ru = At, Je = Hn, Ou = Eu, je = {}, Cu = 10 * 1e3, Iu = 60 * 60 * 1e3, xu = 5 * 60 * 1e3, Pu = 50 * 1e3;
let Wn = class extends Ou {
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
  destroy(e = Ji) {
    if (this.destroyed) return e(null);
    this.destroyed = !0, clearInterval(this.interval), clearTimeout(this.reconnectTimer);
    for (const a in this.peers) {
      const c = this.peers[a];
      clearTimeout(c.trackerTimeout), c.destroy();
    }
    if (this.peers = null, this.socket && (this.socket.removeListener("connect", this._onSocketConnectBound), this.socket.removeListener("data", this._onSocketDataBound), this.socket.removeListener("close", this._onSocketCloseBound), this.socket.removeListener("error", this._onSocketErrorBound), this.socket = null), this._onSocketConnectBound = null, this._onSocketErrorBound = null, this._onSocketDataBound = null, this._onSocketCloseBound = null, je[this.announceUrl] && (je[this.announceUrl].consumers -= 1), je[this.announceUrl].consumers > 0) return e();
    let t = je[this.announceUrl];
    delete je[this.announceUrl], t.on("error", Ji), t.once("close", e);
    let n;
    if (!this.expectingResponse) return i();
    n = setTimeout(i, Je.DESTROY_TIMEOUT), t.once("data", i);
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
      this.client._proxyOpts && (t = e.protocol === "wss:" ? this.client._proxyOpts.httpsAgent : this.client._proxyOpts.httpAgent, !t && this.client._proxyOpts.socksProxy && (t = new Ru.Agent(vu(this.client._proxyOpts.socksProxy), e.protocol === "wss:"))), this.socket = je[this.announceUrl] = new Au({ url: this.announceUrl, agent: t }), this.socket.consumers = 1, this.socket.once("connect", this._onSocketConnectBound);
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
        Je.binaryToHex(e.info_hash),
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
      const p = Object.assign({}, e, {
        announce: this.announceUrl,
        infoHash: Je.binaryToHex(e.info_hash)
      });
      this.client.emit("update", p);
    }
    let c;
    if (e.offer && e.peer_id && (Ce("creating peer (from remote offer)"), c = this._createPeer(), c.id = Je.binaryToHex(e.peer_id), c.once("signal", (p) => {
      const h = {
        action: "announce",
        info_hash: this.client._infoHashBinary,
        peer_id: this.client._peerIdBinary,
        to_peer_id: e.peer_id,
        answer: p,
        offer_id: e.offer_id
      };
      this._trackerId && (h.trackerid = this._trackerId), this._send(h);
    }), this.client.emit("peer", c), c.signal(e.offer)), e.answer && e.peer_id) {
      const p = Je.binaryToHex(e.offer_id);
      c = this.peers[p], c ? (c.id = Je.binaryToHex(e.peer_id), this.client.emit("peer", c), c.signal(e.answer), clearTimeout(c.trackerTimeout), c.trackerTimeout = null, delete this.peers[p]) : Ce(`got unexpected answer: ${JSON.stringify(e.answer)}`);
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
        infoHash: Je.binaryToHex(n)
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
    const e = Math.floor(Math.random() * xu) + Math.min(Math.pow(2, this.retries) * Cu, Iu);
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
    for (let p = 0; p < e; ++p)
      a();
    c();
    function a() {
      const p = Tu(20).toString("hex");
      Ce("creating peer (from _generateOffers)");
      const h = n.peers[p] = n._createPeer({ initiator: !0 });
      h.once("signal", (y) => {
        i.push({
          offer: y,
          offer_id: Je.hexToBinary(p)
        }), c();
      }), h.trackerTimeout = setTimeout(() => {
        Ce("tracker timeout: destroying peer"), h.trackerTimeout = null, delete n.peers[p], h.destroy();
      }, Pu), h.trackerTimeout.unref && h.trackerTimeout.unref();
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
    const n = new Su(e);
    return n.once("error", i), n.once("connect", a), n;
    function i(c) {
      t.client.emit("warning", new Error(`Connection error: ${c.message}`)), n.destroy();
    }
    function a() {
      n.removeListener("error", i), n.removeListener("connect", a);
    }
  }
};
Wn.prototype.DEFAULT_ANNOUNCE_INTERVAL = 30 * 1e3;
Wn._socketPool = je;
function Ji() {
}
var ku = Wn;
const Xe = mr("bittorrent-tracker:client"), Fu = wr, Lu = $a, Bu = Ha, Mu = ys, Du = br, Xi = Hn, Zi = At, Qi = At, Nu = ku;
let Cn = class extends Fu {
  constructor(e = {}) {
    if (super(), !e.peerId) throw new Error("Option `peerId` is required");
    if (!e.infoHash) throw new Error("Option `infoHash` is required");
    if (!e.announce) throw new Error("Option `announce` is required");
    if (!ee.browser && !e.port) throw new Error("Option `port` is required");
    this.peerId = typeof e.peerId == "string" ? e.peerId : e.peerId.toString("hex"), this._peerIdBuffer = Ae.from(this.peerId, "hex"), this._peerIdBinary = this._peerIdBuffer.toString("binary"), this.infoHash = typeof e.infoHash == "string" ? e.infoHash.toLowerCase() : e.infoHash.toString("hex"), this._infoHashBuffer = Ae.from(this.infoHash, "hex"), this._infoHashBinary = this._infoHashBuffer.toString("binary"), Xe("new client %s", this.infoHash), this.destroyed = !1, this._port = e.port, this._getAnnounceOpts = e.getAnnounceOpts, this._rtcConfig = e.rtcConfig, this._userAgent = e.userAgent, this._proxyOpts = e.proxyOpts, this._wrtc = typeof e.wrtc == "function" ? e.wrtc() : e.wrtc;
    let t = typeof e.announce == "string" ? [e.announce] : e.announce == null ? [] : e.announce;
    t = t.map((a) => (a = a.toString(), a[a.length - 1] === "/" && (a = a.substring(0, a.length - 1)), a)), t = Array.from(new Set(t));
    const n = this._wrtc !== !1 && (!!this._wrtc || Mu.WEBRTC_SUPPORT), i = (a) => {
      Du(() => {
        this.emit("warning", a);
      });
    };
    this._trackers = t.map((a) => {
      let c;
      try {
        c = Xi.parseUrl(a);
      } catch {
        return i(new Error(`Invalid tracker URL: ${a}`)), null;
      }
      const p = c.port;
      if (p < 0 || p > 65535)
        return i(new Error(`Invalid tracker port: ${a}`)), null;
      const h = c.protocol;
      return (h === "http:" || h === "https:") && typeof Zi == "function" ? new Zi(this, a) : h === "udp:" && typeof Qi == "function" ? new Qi(this, a) : (h === "ws:" || h === "wss:") && n ? h === "ws:" && typeof window < "u" && window.location.protocol === "https:" ? (i(new Error(`Unsupported tracker protocol: ${a}`)), null) : new Nu(this, a) : (i(new Error(`Unsupported tracker protocol: ${a}`)), null);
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
    e = this._defaultAnnounceOpts(e), e.event = "started", Xe("send `start` %o", e), this._announce(e), this._trackers.forEach((t) => {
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
    e = this._defaultAnnounceOpts(e), e.event = "stopped", Xe("send `stop` %o", e), this._announce(e);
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
    e || (e = {}), e = this._defaultAnnounceOpts(e), e.event = "completed", Xe("send `complete` %o", e), this._announce(e);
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
    e = this._defaultAnnounceOpts(e), e.event && delete e.event, Xe("send `update` %o", e), this._announce(e);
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
    Xe("send `scrape`"), e || (e = {}), this._trackers.forEach((t) => {
      t.scrape(e);
    });
  }
  setInterval(e) {
    Xe("setInterval %d", e), this._trackers.forEach((t) => {
      t.setInterval(e);
    });
  }
  destroy(e) {
    if (this.destroyed) return;
    this.destroyed = !0, Xe("destroy");
    const t = this._trackers.map((n) => (i) => {
      n.destroy(i);
    });
    Bu(t, e), this._trackers = [], this._getAnnounceOpts = null;
  }
  _defaultAnnounceOpts(e = {}) {
    return e.numwant == null && (e.numwant = Xi.DEFAULT_ANNOUNCE_PEERS), e.uploaded == null && (e.uploaded = 0), e.downloaded == null && (e.downloaded = 0), this._getAnnounceOpts && (e = Object.assign({}, e, this._getAnnounceOpts())), e;
  }
};
Cn.scrape = (r, e) => {
  if (e = Lu(e), !r.infoHash) throw new Error("Option `infoHash` is required");
  if (!r.announce) throw new Error("Option `announce` is required");
  const t = Object.assign({}, r, {
    infoHash: Array.isArray(r.infoHash) ? r.infoHash[0] : r.infoHash,
    peerId: Ae.from("01234567890123456789"),
    // dummy value
    port: 6881
    // dummy value
  }), n = new Cn(t);
  n.once("error", e), n.once("warning", e);
  let i = Array.isArray(r.infoHash) ? r.infoHash.length : 1;
  const a = {};
  return n.on("scrape", (c) => {
    if (i -= 1, a[c.infoHash] = c, i === 0) {
      n.destroy();
      const p = Object.keys(a);
      p.length === 1 ? e(null, a[p[0]]) : e(null, a);
    }
  }), r.infoHash = Array.isArray(r.infoHash) ? r.infoHash.map((c) => Ae.from(c, "hex")) : Ae.from(r.infoHash, "hex"), n.scrape({ infoHash: r.infoHash }), n;
};
var Uu = Cn;
/*! bittorrent-tracker. MIT License. WebTorrent LLC <https://webtorrent.io/opensource> */
const _s = Uu, ju = At;
gr.exports = _s;
gr.exports.Client = _s;
gr.exports.Server = ju;
var $u = gr.exports;
const Hu = /* @__PURE__ */ mo($u), Ze = vt("tracker"), eo = (r) => {
  if (r instanceof q) return r;
  const e = new q("TRACKER_FAILED", r && r.message ? r.message : String(r));
  return e.cause = r, e;
};
function Wu(r, e, t, n) {
  const i = new Hu({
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
  a && a.attach(i, n), qu(r, i, n);
  const c = i.destroy;
  return i.destroy = function(...p) {
    try {
      return c.apply(this, p);
    } finally {
      a && a.release(i);
    }
  }, i.start(), i;
}
function qu(r, e, t = r._room) {
  e.on("error", (a) => {
    Ze("erro: %s", a && a.message), r.emit("error", eo(a));
  }), e.on("warning", (a) => {
    Ze("aviso: %s", a && a.message), r.emit("trackerwarning", eo(a));
  });
  const n = /* @__PURE__ */ new Set(), i = !t || t.mode === "room";
  if (e.on("update", (a) => {
    !a || !a.announce || (Ze("update de %s: %d seeders, %d leechers", a.announce, a.complete, a.incomplete), t && t.recordCount(a.announce, a.complete, a.incomplete), i && (n.has(a.announce) || (n.add(a.announce), r.emit("trackerconnect", a.announce))));
  }), e.on("trackerdisconnect", (a) => {
    n.delete(a) && (Ze("desconectado de %s", a), r.emit("trackerdisconnect", a));
  }), i && typeof e.destroy == "function") {
    const a = e.destroy;
    e.destroy = function(...c) {
      const p = [...n];
      n.clear();
      for (const h of p) r.emit("trackerdisconnect", h);
      return a.apply(this, c);
    };
  }
  e.on("peer", (a) => {
    const c = !!t && t.mode === "dial";
    if (c && !a.initiator) {
      Ze("oferta de %s no endereço discado, descartando", Ie(a.id)), a.destroy();
      return;
    }
    const p = a.id && r.peers.get(a.id);
    if (p && p.isAlive() && !c) {
      t && p._swarm !== t && t.noteMember(a.id), Ze("peer %s já conectado, descartando oferta", Ie(a.id)), a.destroy();
      return;
    }
    Ze("novo peer %s", Ie(a.id)), new r.PeerHandle(r, a, t);
  });
}
const Yt = vt("swarm"), to = 2e3, tn = 3e4, Ft = 5, Gu = 3e3, zu = 1e4;
class In {
  // secret: string, null, ou uma função que o devolve (a sala lê o opts.secret
  // atual). Autentica as conexões que chegam por este swarm (HELLO/AUTH).
  constructor(e, { mode: t = "room", secret: n = null } = {}) {
    this.core = e, this.mode = t, this._secret = n, this.infoHash = null, this.client = null, this.counts = /* @__PURE__ */ new Map(), this.announceTimer = null, this.announceDelay = to, this.reannounceTimer = null, this.forceOffers = !1, this._offeredAt = -1 / 0, this._offerTimer = null, this.members = /* @__PURE__ */ new Set();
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
    return this.stop(), this.infoHash = e, this._offeredAt = -1 / 0, Yt("start (%s): infoHash %s", this.mode, e.slice(0, 8)), this.client = Wu(this.core, e, this.core.id, this), this.kickAnnounce(), this.client;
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
    this.announceDelay = to, clearTimeout(this.announceTimer), this.announceTimer = null, this._scheduleAnnounce();
  }
  _scheduleAnnounce() {
    if (this.mode === "listen" || !this._active() || this.connectedCount() > 0) return;
    const e = this.announceDelay;
    this.announceTimer = Re(setTimeout(() => {
      if (this.announceTimer = null, !(!this._active() || this.connectedCount() > 0)) {
        Yt("announce (sem peers), próximo em até %d ms", Math.min(e * 2, tn));
        try {
          this.client.update();
        } catch {
        }
        e >= tn || (this.announceDelay = Math.min(e * 2, tn), this._scheduleAnnounce());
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
      }, Gu)));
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
    return e === 0 || Date.now() - this._offeredAt < zu ? 0 : Math.min(Ft, e);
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
const Vu = "peerlink-direct|", Yu = 24 * 60 * 60 * 1e3, Ku = 15 * 60 * 1e3, qn = (r, e) => Math.floor(r / e);
async function ws(r, e, t) {
  return (await r.hmacSha256(e, Vu + t)).slice(0, 40);
}
function Ju(r, e, t) {
  const n = qn(r, e), i = [n];
  return r - n * e < t && i.unshift(n - 1), (n + 1) * e - r <= t && i.push(n + 1), i;
}
function Xu(r, e, t) {
  const n = qn(r, e), i = [n * e + t, (n + 1) * e - t, (n + 1) * e + t];
  return Math.min(...i.filter((a) => a > r));
}
const Zu = (r = null) => xn(32, r), rn = vt("dial"), bs = 3e4;
class Qu {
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
    const e = this.core.opts.addressPeriod, t = qn(Date.now(), e), n = await ws(this.core.opts.cryptoAdapter, this.secret, t);
    if (this.done) return;
    this.swarm && this.swarm.stop();
    const i = new In(this.core, { mode: "dial", secret: this.secret });
    i.acceptPeer = (a) => this._accept(a), i.onPeerConnect = (a) => this._finish(a), i.onDuplicate = (a) => {
      this._matches(a) && this._finish(a);
    }, this.swarm = i, rn("discando (época %d)%s", t, this.expectId ? " para " + Ie(this.expectId) : ""), i.start(n), this._rotateTimer = Re(setTimeout(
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
    return this._matches(e) ? !0 : (rn("respondeu %s, esperado %s: descartando", Ie(e.id), Ie(this.expectId)), !1);
  }
  _finish(e) {
    this.done || (rn("conectado a %s", Ie(e.id)), this._settle((t) => t.resolve(e)));
  }
  fail(e) {
    this._settle((t) => t.reject(e));
  }
  // Espera o resultado da tentativa. timeout (ms, ou Infinity) e signal valem só
  // para esta espera; a tentativa acaba quando não sobra ninguém esperando.
  wait({ timeout: e = bs, signal: t = null } = {}) {
    return new Promise((n, i) => {
      const a = { resolve: n, reject: i, timer: null, signal: t, onAbort: null }, c = (p) => {
        this.waiters.delete(a) && (this._release(a), i(p), this.waiters.size === 0 && this._settle(() => {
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
const ut = vt("tracker"), Es = Object.freeze({ min: 1e3, max: 3e4, timeout: 15e3 });
function eh(r, e, t, n = Math.random) {
  const i = Math.min(t, e * 2 ** Math.min(r, 30));
  return Math.max(1, Math.round(i * (0.5 + n() * 0.5)));
}
const th = [
  "_startReconnectTimer",
  "_openSocket",
  "_onSocketConnect",
  "_onSocketClose",
  "_onSocketError",
  "_onSocketData",
  "_send",
  "destroy"
], rh = (r) => !!r && typeof r.announceUrl == "string" && /^wss?:/i.test(r.announceUrl), nh = (r) => th.every((e) => typeof r[e] == "function") && "reconnecting" in r, ih = () => typeof navigator < "u" && !!navigator && navigator.onLine === !1, nn = (r) => r.reconnecting && r.destroyed && !r._peerlink.released, ht = /* @__PURE__ */ new Map();
function ro(r) {
  clearTimeout(r.reconnectTimer), r.reconnectTimer = null, r.retries = 0, r._openSocket();
}
function on(r) {
  clearTimeout(r.probe), r.probe = null;
}
function sn(r) {
  if (r.watched)
    try {
      r.watched.removeListener("connect", r.onWatchedConnect);
    } catch {
    }
  r.watched = null, r.onWatchedConnect = null;
}
class oh {
  constructor(e) {
    this.core = e, this.trackers = /* @__PURE__ */ new Set(), this._listening = !1, this._onOnline = () => this._wake("online"), this._onVisibility = () => {
      globalThis.document && globalThis.document.visibilityState === "visible" && this._wake("visible");
    };
  }
  get config() {
    return this.core.opts.trackerReconnect || Es;
  }
  // Liga os trackers WebSocket de um cliente recém-criado (antes de start()).
  attach(e, t) {
    const n = e && Array.isArray(e._trackers) ? e._trackers : [];
    for (const i of n)
      if (!(!rh(i) || i._peerlink)) {
        if (!nh(i)) {
          ut("internos do bittorrent-tracker mudaram: %s fica com a reconexão original", i.announceUrl);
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
      n.released = !0, clearTimeout(t.reconnectTimer), t.reconnectTimer = null, on(n), sn(n), this.trackers.delete(t);
      const i = ht.get(t.announceUrl);
      i && (i.delete(t), i.size === 0 && ht.delete(t.announceUrl));
    }
    this._syncListeners();
  }
  releaseAll() {
    for (const e of [...this.trackers]) this.release(e._peerlink.client);
    this._syncListeners();
  }
  // Reconecta agora os trackers caídos (zerando o backoff) e anuncia nos
  // swarms. Os conectados não são tocados; o anúncio serve de sonda para eles
  // (sem resposta em trackerReconnect.timeout, o socket é reciclado).
  reconnect() {
    const e = this.core;
    if (e.destroyed || e.paused) return;
    const t = /* @__PURE__ */ new Set();
    let n = 0;
    for (const i of [...this.trackers]) {
      const a = i._peerlink;
      a.released || (a.swarm && t.add(a.swarm), nn(i) && (ro(i), n++));
    }
    ut("reconnect(): %d tracker(s) caído(s) religado(s)", n);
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
  _wake(e) {
    this.core.destroyed || this.core.paused || (ut("%s: reconectando trackers", e), this.reconnect());
  }
  // online/visibilitychange só enquanto há trackers ligados: pausada ou
  // destruída a instância não tem nenhum, e os listeners saem.
  _syncListeners() {
    const e = this.trackers.size > 0 && !this.core.destroyed && !this.core.paused;
    if (e === this._listening) return;
    const t = globalThis, n = t.document;
    e ? (typeof t.addEventListener == "function" && t.addEventListener("online", this._onOnline), n && typeof n.addEventListener == "function" && n.addEventListener("visibilitychange", this._onVisibility)) : (typeof t.removeEventListener == "function" && t.removeEventListener("online", this._onOnline), n && typeof n.removeEventListener == "function" && n.removeEventListener("visibilitychange", this._onVisibility)), this._listening = e;
  }
  _patch(e, t, n) {
    const i = this, a = e.announceUrl, c = {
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
    e._peerlink = c, this.trackers.add(e), ht.has(a) || ht.set(a, /* @__PURE__ */ new Set()), ht.get(a).add(e);
    const p = {
      open: e._openSocket,
      connect: e._onSocketConnect,
      close: e._onSocketClose,
      error: e._onSocketError,
      data: e._onSocketData,
      send: e._send
    };
    e._startReconnectTimer = function() {
      if (this.reconnecting = !0, clearTimeout(this.reconnectTimer), this.reconnectTimer = null, c.released) return;
      const { min: y, max: m } = i.config, S = eh(this.retries, y, m);
      ut("reconectando a %s em %d ms (tentativa %d)", a, S, this.retries + 1), this.reconnectTimer = Re(setTimeout(() => {
        if (this.reconnectTimer = null, !(c.released || !nn(this))) {
          if (this.retries++, ih()) {
            this._startReconnectTimer();
            return;
          }
          this._openSocket();
        }
      }, S));
    }, e._openSocket = function() {
      sn(c), p.open.call(this);
      const y = this.socket;
      !y || y.connected || c.released || (c.watched = y, c.onWatchedConnect = () => {
        c.watched = null, c.onWatchedConnect = null, !this.destroyed && this.socket === y && c.connectedSocket !== y && this._onSocketConnect();
      }, y.once("connect", c.onWatchedConnect));
    }, e._onSocketConnect = function() {
      if (this.destroyed || c.connectedSocket === this.socket) return;
      c.connectedSocket = this.socket, c.lastData = Date.now();
      const y = this.reconnecting;
      if (p.connect.call(this), !(!y || c.released)) {
        ut("reconectado a %s", a);
        for (const m of [...ht.get(a) || []])
          m !== this && nn(m) && ro(m);
        c.swarm && typeof c.swarm.kickAnnounce == "function" && c.swarm.kickAnnounce();
      }
    };
    const h = (y) => function(...m) {
      const S = !this.destroyed && !c.released;
      on(c), sn(c), c.connectedSocket = null;
      const R = y.apply(this, m);
      return S && t.emit("trackerdisconnect", a), R;
    };
    e._onSocketClose = h(p.close), e._onSocketError = h(p.error), e._onSocketData = function(y) {
      return on(c), c.lastData = Date.now(), p.data.call(this, y);
    }, e._send = function(y) {
      p.send.call(this, y);
      const { timeout: m } = i.config;
      if (!m || this.destroyed || c.released || c.probe || !y || y.action !== "announce" || y.answer || y.event === "stopped" || y.event === "completed") return;
      const S = this.socket;
      c.probe = Re(setTimeout(() => {
        if (c.probe = null, !(c.released || this.destroyed || this.socket !== S || !S)) {
          ut("%s não respondeu ao anúncio em %d ms: fechando o socket", a, m), t.emit("warning", new Error(`Tracker did not respond in ${m} ms: ${a}`));
          try {
            S.destroy();
          } catch {
          }
        }
      }, m));
    };
  }
}
const dt = vt("core"), no = 1024, vs = /^[0-9a-f]{40}$/i, sh = 2e3;
function ah(r) {
  const e = (a) => Number.isSafeInteger(a) && a > 0;
  if (!e(r.chunkSize) || r.chunkSize < no || r.chunkSize > cr)
    throw new RangeError(`chunkSize must be an integer between ${no} and ${cr}`);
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
  if (r.id != null && (typeof r.id != "string" || !vs.test(r.id)))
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
let ch = class extends Lt {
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
      addressPeriod: Yu,
      // modo direto: o endereço muda a cada 24 h
      addressSkew: Ku,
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
        ...Es,
        ...e.trackerReconnect
      }
    }, ah(this.opts), this.id = this.opts.id != null ? this.opts.id.toLowerCase() : this.randomHex(20), this.peers = /* @__PURE__ */ new Map(), this.PeerHandle = Aa, this._startTimer = null, this._startFinish = null, this._room = new In(this, { mode: "room", secret: () => this.opts.secret }), this._roomWanted = !1, this._listen = null, this._listenSync = Promise.resolve(), this._dials = /* @__PURE__ */ new Map(), this._handles = /* @__PURE__ */ new Set(), this.paused = !1, this.destroyed = !1, this._trackerSockets = new oh(this), this.onListenerError = (t, n) => this._reportListenerError(t, n);
  }
  // Hex aleatório criptográfico (peerId, nonces do handshake).
  randomHex(e) {
    const t = this.opts.cryptoAdapter;
    return xn(e, t && t.randomBytes ? t.randomBytes : null);
  }
  _reportListenerError(e, t) {
    if (t === "error" || this.listenerCount("error") === 0) {
      lo(e);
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
    return Zu();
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
    const { addressPeriod: t, addressSkew: n } = this.opts, i = Ju(Date.now(), t, n);
    for (const [c, p] of e.swarms)
      i.includes(c) || (p.stop(), e.swarms.delete(c));
    for (const c of i) {
      if (e.swarms.has(c)) continue;
      const p = await ws(this.opts.cryptoAdapter, e.secret, c);
      if (this._listen !== e || this.destroyed || this.paused) return;
      const h = new In(this, { mode: "listen", secret: e.secret });
      e.swarms.set(c, h), h.start(p);
    }
    dt("escutando nas épocas %o", i);
    const a = Date.now();
    e.timer = Re(setTimeout(() => this._syncListen(), Math.max(0, Xu(a, t, n) - a)));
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
  async dial({ secret: e, expectId: t = null, timeout: n = bs, signal: i = null } = {}) {
    if (this.destroyed) throw new q("PEER_CLOSED", "Instance destroyed");
    if (this.paused) throw new q("PEER_CLOSED", "Instance paused");
    if (typeof e != "string" || e.length === 0)
      throw new TypeError("dial requires a non-empty secret");
    if (t != null && (typeof t != "string" || !vs.test(t)))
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
    const p = e + "|" + (c || "");
    let h = this._dials.get(p);
    return h || (h = new Qu(this, {
      secret: e,
      expectId: c,
      onEnd: (y) => {
        this._dials.get(p) === y && this._dials.delete(p);
      }
    }), this._dials.set(p, h), h.start()), h.wait({ timeout: n, signal: i });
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
  // recebem um anúncio, e sem resposta o socket é reciclado. No browser roda
  // sozinho nos eventos 'online' e 'visibilitychange' (visível). Sem efeito
  // pausada ou destruída.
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
      t.on("update", i), n = Re(setTimeout(i, sh));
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
const an = (r) => Pt(new Uint8Array(r)), cn = () => globalThis.crypto && globalThis.crypto.subtle || null, lh = (r) => {
  if (r !== "sha256") throw new Error(`Unsupported hash algorithm: ${r}`);
  const e = fn.create();
  return {
    update(t) {
      return e.update(t), this;
    },
    digest(t) {
      const n = e.digest();
      return t === "hex" ? Pt(n) : n;
    }
  };
}, fh = {
  sha1: async (r) => {
    const e = cn();
    return e ? an(await e.digest("SHA-1", ct(r))) : Pt(zs(ct(r)));
  },
  sha256: async (r) => {
    const e = cn();
    return e ? an(await e.digest("SHA-256", r)) : Pt(fn(r));
  },
  // HMAC-SHA256(key, message) em hex; key e message são strings.
  hmacSha256: async (r, e) => {
    const t = cn();
    if (t) {
      const n = await t.importKey("raw", ct(r), { name: "HMAC", hash: "SHA-256" }, !1, ["sign"]);
      return an(await t.sign("HMAC", n, ct(e)));
    }
    return Pt(Vs(fn, ct(r), ct(e)));
  },
  createHash: lh
};
class _h extends ch {
  constructor(e = {}) {
    super({
      ...e,
      env: "browser",
      wrtc: void 0,
      // uses native WebRTC
      cryptoAdapter: fh
    });
  }
}
export {
  q as PeerlinkError,
  _h as default
};
