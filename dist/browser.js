var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
const reportAsync = (err) => {
  setTimeout(() => {
    throw err;
  }, 0);
};
class Emitter {
  constructor() {
    this.events = /* @__PURE__ */ new Map();
    this.onListenerError = null;
  }
  on(evt, cb) {
    if (!this.events.has(evt)) this.events.set(evt, []);
    this.events.get(evt).push(cb);
    return this;
  }
  once(evt, cb) {
    const fn2 = (...args) => {
      this.off(evt, fn2);
      return cb(...args);
    };
    fn2.listener = cb;
    return this.on(evt, fn2);
  }
  off(evt, cb) {
    const evts = this.events.get(evt);
    if (evts) this.events.set(evt, evts.filter((f) => f !== cb && f.listener !== cb));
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
        if (result && typeof result.then === "function") {
          result.then(void 0, (err) => this._listenerFailed(err, evt));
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
  removeAllListeners() {
    this.events.clear();
  }
}
const TYPES = {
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
  // Mensagem do relay (broadcast/sendTo) no modo degradado: o frame que o
  // servidor entregaria, levado pela conexão WebRTC (ver relayMessaging.js).
  RELAY: 96,
  // Handshake: os dois lados enviam HELLO; com `secret`, cada um prova o segredo
  // com AUTH (HMAC sobre os nonces e as fingerprints DTLS). O peer de menor id
  // (árbitro) responde HELLO_ACK quando aceita a conexão (deduplicação determinística).
  HELLO: 153,
  HELLO_ACK: 154,
  AUTH: 155
};
const PROTOCOL_VERSION = 4;
const MIN_PROTOCOL_VERSION = 2;
const RESUME_MIN_VERSION = 3;
const RELAY_MIN_VERSION = 4;
const AUTH_CONTEXT = "peerlink-auth-v2";
const FLAGS = { NONE: 0, FIN: 1 };
const HEADER_SIZE = 9;
const MAX_PAYLOAD = 64 * 1024;
function encodeFrame(type2, flags, channelId, seq, payload) {
  const buf = new Uint8Array(HEADER_SIZE + (payload ? payload.length : 0));
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  view.setUint8(0, type2);
  view.setUint8(1, flags);
  view.setUint32(2, channelId, false);
  view.setUint8(6, seq >> 16 & 255);
  view.setUint8(7, seq >> 8 & 255);
  view.setUint8(8, seq & 255);
  if (payload) buf.set(payload, HEADER_SIZE);
  return buf;
}
function decodeFrame(buf) {
  if (buf.length < HEADER_SIZE) return null;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const type2 = view.getUint8(0);
  const flags = view.getUint8(1);
  const channelId = view.getUint32(2, false);
  const seq = view.getUint8(6) << 16 | view.getUint8(7) << 8 | view.getUint8(8);
  const payload = buf.subarray(HEADER_SIZE);
  return { type: type2, flags, channelId, seq, payload };
}
class PeerlinkError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = "PeerlinkError";
    this.code = code;
  }
}
class FlowController extends Emitter {
  constructor(peerHandle, initialWindow = 512 * 1024) {
    super();
    this.peer = peerHandle;
    this.initialWindow = initialWindow;
    this.credits = /* @__PURE__ */ new Map();
    this.localHighWatermark = 256 * 1024;
    this.creditBatch = Math.min(64 * 1024, initialWindow - MAX_PAYLOAD);
    this.pendingCredits = /* @__PURE__ */ new Map();
  }
  // Abre a janela de um canal de envio. Deve ser chamado antes do primeiro acquire().
  open(channelId) {
    if (!this.credits.has(channelId)) this.credits.set(channelId, this.initialWindow);
  }
  getCredits(channelId) {
    return this.credits.get(channelId) ?? 0;
  }
  addCredits(channelId, amount) {
    if (!this.credits.has(channelId)) return;
    this.credits.set(channelId, this.credits.get(channelId) + amount);
    this.emit(`credit:${channelId}`);
  }
  // Libera a janela de um canal de envio que terminou (fim, erro ou abort).
  release(channelId) {
    this.credits.delete(channelId);
    this.emit(`credit:${channelId}`);
  }
  async acquire(channelId, size) {
    for (; ; ) {
      if (this.peer.closed) throw new PeerlinkError("PEER_CLOSED", "Peer closed");
      if (!this.credits.has(channelId)) throw new PeerlinkError("ABORTED", `Channel ${channelId} is closed`);
      if (this.credits.get(channelId) >= size) break;
      await new Promise((resolve, reject) => {
        const onCredit = () => {
          cleanup();
          resolve();
        };
        const onClose = () => {
          cleanup();
          reject(new PeerlinkError("PEER_CLOSED", "Peer closed"));
        };
        const cleanup = () => {
          this.off(`credit:${channelId}`, onCredit);
          this.peer.off("close", onClose);
        };
        this.on(`credit:${channelId}`, onCredit);
        this.peer.on("close", onClose);
      });
    }
    this.credits.set(channelId, this.credits.get(channelId) - size);
    await this.waitLocalBuffer();
  }
  async waitLocalBuffer() {
    var _a;
    const channel = this.peer.channel || ((_a = this.peer.peer) == null ? void 0 : _a._channel);
    if (!channel || channel.readyState !== "open") return;
    if (channel.bufferedAmount > this.localHighWatermark) {
      if (!channel.bufferedAmountLowThreshold) {
        channel.bufferedAmountLowThreshold = 64 * 1024;
      }
      await new Promise((resolve) => {
        let fallbackCheck;
        const onLow = () => {
          cleanup();
          resolve();
        };
        const onClose = () => {
          cleanup();
          resolve();
        };
        const cleanup = () => {
          clearInterval(fallbackCheck);
          channel.removeEventListener("bufferedamountlow", onLow);
          this.peer.off("close", onClose);
        };
        channel.addEventListener("bufferedamountlow", onLow);
        this.peer.on("close", onClose);
        fallbackCheck = setInterval(() => {
          if (channel.readyState !== "open" || channel.bufferedAmount <= 64 * 1024) {
            cleanup();
            resolve();
          }
        }, 50);
      });
    }
  }
  sendCredits(channelId, amount) {
    const buf = new Uint8Array(4);
    new DataView(buf.buffer, buf.byteOffset).setUint32(0, amount, false);
    this.peer.sendRaw(TYPES.CREDIT, 0, channelId, 0, buf);
  }
  // Devolve `amount` bytes de crédito de um canal recebido, agrupando: só
  // envia o CREDIT quando o acumulado chega a creditBatch.
  grant(channelId, amount) {
    if (amount <= 0) return;
    const total = (this.pendingCredits.get(channelId) || 0) + amount;
    if (total >= this.creditBatch) {
      this.pendingCredits.delete(channelId);
      this.sendCredits(channelId, total);
    } else {
      this.pendingCredits.set(channelId, total);
    }
  }
  // O canal recebido terminou (FIN/END, erro ou cancelamento): o remetente já
  // não precisa de crédito, então o acumulado é descartado sem enviar.
  forget(channelId) {
    this.pendingCredits.delete(channelId);
  }
  destroy() {
    this.credits.clear();
    this.pendingCredits.clear();
    this.removeAllListeners();
  }
}
const randomHex = (bytes = 20, randomBytes2 = null) => {
  let arr;
  if (randomBytes2) {
    arr = randomBytes2(bytes);
  } else {
    const c = globalThis.crypto;
    if (!c || typeof c.getRandomValues !== "function") {
      throw new Error("crypto.getRandomValues is not available");
    }
    arr = c.getRandomValues(new Uint8Array(bytes));
  }
  return Array.from(arr).map((b) => b.toString(16).padStart(2, "0")).join("");
};
const concatUint8 = (arrays) => {
  const total = arrays.reduce((acc, a) => acc + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
};
const encodeJSON = (obj) => new TextEncoder().encode(JSON.stringify(obj));
const decodeJSON = (buf) => JSON.parse(new TextDecoder().decode(buf));
const MAX_META_BYTES = 64 * 1024;
const encodeMeta = (obj) => {
  const u8 = encodeJSON(obj);
  if (u8.length > MAX_META_BYTES) {
    throw new PeerlinkError("TOO_LARGE", `Metadata too large: ${u8.length} bytes (max ${MAX_META_BYTES})`);
  }
  return u8;
};
const decodeMeta = (buf) => {
  if (!buf || buf.length > MAX_META_BYTES) {
    throw new PeerlinkError("PROTOCOL", "Metadata payload missing or too large");
  }
  return decodeJSON(buf);
};
const MAX_REASON_LENGTH = 1024;
const REMOTE_ABORT_CODES = /* @__PURE__ */ new Set(["ABORTED", "PROTOCOL", "TOO_LARGE", "HASH_MISMATCH"]);
const encodeReason = (reason, code) => {
  const payload = { reason: String(reason ?? "").slice(0, MAX_REASON_LENGTH) };
  if (code && REMOTE_ABORT_CODES.has(code)) payload.code = code;
  return encodeMeta(payload);
};
const decodeAbort = (buf, fallbackReason) => {
  let o = null;
  try {
    o = decodeMeta(buf);
  } catch (e) {
  }
  const r = o && o.reason;
  return {
    reason: typeof r === "string" && r ? r.slice(0, MAX_REASON_LENGTH) : fallbackReason,
    code: o && REMOTE_ABORT_CODES.has(o.code) ? o.code : "ABORTED"
  };
};
const decodeReason = (buf, fallback) => decodeAbort(buf, fallback).reason;
const unrefTimer = (t) => {
  if (t && typeof t.unref === "function") t.unref();
  return t;
};
const now = () => globalThis.performance && typeof performance.now === "function" ? performance.now() : Date.now();
const safeEqual = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};
const isSize = (n) => Number.isSafeInteger(n) && n >= 0;
const RESERVED_WIN_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
const MAX_NAME_LENGTH = 255;
const sanitizeFileName = (name) => {
  let n = String(name ?? "").replace(/^.*[\\/]/, "");
  n = n.replace(/[\x00-\x1f\x7f<>:"|?*]/g, "_");
  n = n.replace(/^[.\s]+|[.\s]+$/g, "");
  if (RESERVED_WIN_NAMES.test(n)) n = "_" + n;
  if (n.length > MAX_NAME_LENGTH) {
    const ext = (n.match(/\.[^.]{1,16}$/) || [""])[0];
    n = n.slice(0, MAX_NAME_LENGTH - ext.length) + ext;
  }
  return n || "file";
};
const settledSafely = (promise2) => {
  promise2.catch(() => {
  });
  return promise2;
};
const MAX_INCOMPLETE_MESSAGES = 64;
const MAX_OUTGOING_MULTIFRAME = MAX_INCOMPLETE_MESSAGES / 2;
const MAX_DISCARDED = 256;
const GLOBAL_BUDGET_FACTOR = 4;
let globalPendingBytes = 0;
const reassembling = /* @__PURE__ */ new Set();
class MessagingHandler {
  constructor(peer) {
    this.peer = peer;
    this.inFlight = /* @__PURE__ */ new Map();
    this.recvBuffers = /* @__PURE__ */ new Map();
    this.discarded = /* @__PURE__ */ new Set();
    this.pendingBytes = 0;
    this.staleTimer = null;
    this.outgoing = /* @__PURE__ */ new Map();
    this.lastReceivedId = null;
    this.multiActive = 0;
    this.multiWaiters = [];
  }
  // Vaga para enviar uma mensagem de vários frames (ver MAX_OUTGOING_MULTIFRAME).
  async _acquireMultiSlot() {
    if (this.multiActive < MAX_OUTGOING_MULTIFRAME) {
      this.multiActive++;
      return;
    }
    const got = await new Promise((resolve) => this.multiWaiters.push(resolve));
    if (!got) throw new PeerlinkError("PEER_CLOSED", "Peer closed");
  }
  // Passa a vaga para o próximo da fila (sem decrementar) ou a devolve.
  _releaseMultiSlot() {
    const next = this.multiWaiters.shift();
    if (next) next(true);
    else this.multiActive--;
  }
  send(data, opts = {}) {
    return settledSafely(this._send(TYPES.MSG, data, null, opts));
  }
  // Responde à última mensagem recebida deste peer (peer.respond do P2PT).
  // Sem mensagem recebida ainda, envia uma mensagem nova. Aguarda a resposta por padrão.
  respond(data, opts = {}) {
    const awaitOpts = { ...opts, awaitReply: opts.awaitReply !== false };
    if (this.lastReceivedId === null) return settledSafely(this._send(TYPES.MSG, data, null, awaitOpts));
    return settledSafely(this._send(TYPES.MSG_REPLY, data, this.lastReceivedId, awaitOpts));
  }
  async _send(type2, data, replyTo, opts) {
    if (this.peer.closed) throw new PeerlinkError("PEER_CLOSED", "Peer is closed");
    const channelId = this.peer.nextChannelId();
    let waiter = null;
    if (opts.awaitReply) {
      waiter = {};
      waiter.promise = new Promise((resolve, reject) => {
        waiter.resolve = resolve;
        waiter.reject = reject;
      });
      waiter.promise.catch(() => {
      });
      this.inFlight.set(channelId, waiter);
    }
    const delivery = { abortReason: null, abortCode: null, to: null };
    delivery.promise = new Promise((resolve, reject) => {
      delivery.resolve = resolve;
      delivery.reject = reject;
    });
    delivery.promise.catch(() => {
    });
    this.outgoing.set(channelId, delivery);
    try {
      await this._sendChunks(type2, channelId, data, replyTo, delivery);
    } catch (e) {
      this._settleDelivery(channelId, e);
      if (waiter) this._clearWaiter(channelId);
      throw e;
    }
    const timeout = this.peer.core.opts.messageTimeout || 3e4;
    if (waiter) {
      delivery.promise.catch((err) => {
        const w = this._clearWaiter(channelId);
        if (w) w.reject(err);
      });
      if (this.inFlight.has(channelId)) {
        waiter.to = setTimeout(() => {
          this.inFlight.delete(channelId);
          this._settleDelivery(channelId, null, true);
          waiter.reject(new PeerlinkError("TIMEOUT", "Message timed out waiting for reply"));
        }, timeout);
      }
      return waiter.promise;
    }
    if (this.outgoing.has(channelId)) {
      delivery.to = setTimeout(() => {
        this._settleDelivery(channelId, new PeerlinkError("TIMEOUT", "Message delivery not acknowledged"));
      }, timeout);
    }
    await delivery.promise;
    return [this.peer, null];
  }
  // Encerra o acompanhamento de entrega de um canal enviado.
  // silent: só limpa, sem resolver/rejeitar (ex.: timeout da resposta já reportado).
  _settleDelivery(channelId, err, silent = false) {
    const d = this.outgoing.get(channelId);
    if (!d) return;
    clearTimeout(d.to);
    this.outgoing.delete(channelId);
    if (silent) return;
    if (err) d.reject(err);
    else d.resolve();
  }
  handleAck(frame) {
    this._settleDelivery(frame.channelId, null);
  }
  _clearWaiter(channelId) {
    const w = this.inFlight.get(channelId);
    if (!w) return null;
    clearTimeout(w.to);
    this.inFlight.delete(channelId);
    return w;
  }
  _makeMsg(channelId, data, replyTo) {
    return {
      id: channelId,
      data,
      replyTo,
      reply: (payload, opts = {}) => settledSafely(this._send(TYPES.MSG_REPLY, payload, channelId, opts))
    };
  }
  async _sendChunks(type2, channelId, data, replyTo, delivery) {
    let payload, subType;
    if (typeof data === "string") {
      payload = new TextEncoder().encode(data);
      subType = 0;
    } else if (data instanceof Uint8Array) {
      payload = data;
      subType = 2;
    } else {
      payload = encodeJSON(data);
      subType = 1;
    }
    const max2 = this.peer.core.opts.maxMessageSize;
    if (payload.length > max2) {
      throw new PeerlinkError("TOO_LARGE", `Message too large: ${payload.length} bytes (maxMessageSize ${max2}). Use sendFile or createStream.`);
    }
    const cs = this.peer.core.opts.chunkSize;
    const multiFrame = payload.length > cs - 1 - (replyTo !== null ? 4 : 0);
    if (multiFrame) await this._acquireMultiSlot();
    this.peer.flow.open(channelId);
    try {
      await this._sendFrames(type2, channelId, payload, subType, replyTo, cs);
    } catch (e) {
      if (delivery.abortReason !== null) throw new PeerlinkError(delivery.abortCode, delivery.abortReason);
      throw e;
    } finally {
      this.peer.flow.release(channelId);
      if (multiFrame) this._releaseMultiSlot();
    }
  }
  // ABORT do receptor para uma mensagem nossa (durante ou após o envio).
  handleAbort(frame) {
    const delivery = this.outgoing.get(frame.channelId);
    if (!delivery) return;
    const { reason, code } = decodeAbort(frame.payload, "Message aborted by remote peer");
    delivery.abortReason = reason;
    delivery.abortCode = code;
    this.peer.flow.release(frame.channelId);
    this._settleDelivery(frame.channelId, new PeerlinkError(code, reason));
  }
  async _sendFrames(type2, channelId, payload, subType, replyTo, cs) {
    let offset = 0, seq = 0;
    while (offset < payload.length || seq === 0) {
      if (this.peer.closed) throw new PeerlinkError("PEER_CLOSED", "Peer closed during transmission");
      const isFirst = seq === 0;
      const hasReplyTo = isFirst && replyTo !== null;
      let chunkLen = Math.min(payload.length - offset, cs - (isFirst ? 1 : 0) - (hasReplyTo ? 4 : 0));
      if (chunkLen < 0) chunkLen = 0;
      const isFin = offset + chunkLen >= payload.length;
      let chunk = new Uint8Array(chunkLen + (isFirst ? 1 : 0) + (hasReplyTo ? 4 : 0));
      let ptr = 0;
      if (hasReplyTo) {
        new DataView(chunk.buffer, chunk.byteOffset).setUint32(ptr, replyTo, false);
        ptr += 4;
      }
      if (isFirst) {
        chunk[ptr++] = subType;
      }
      chunk.set(payload.subarray(offset, offset + chunkLen), ptr);
      await this.peer.flow.acquire(channelId, chunk.length);
      this.peer.sendRaw(type2, isFin ? FLAGS.FIN : 0, channelId, seq++, chunk);
      offset += chunkLen;
    }
  }
  handleMsg(frame, isReply) {
    const channelId = frame.channelId;
    const isFin = (frame.flags & FLAGS.FIN) !== 0;
    if (this.discarded.has(channelId)) {
      if (isFin) this.discarded.delete(channelId);
      return;
    }
    const refuse = (code, reason, localMessage) => {
      this._dropBuffer(channelId);
      if (!isFin) this._markDiscarded(channelId);
      this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0, encodeReason(reason, code));
      this.peer.core.emit("error", new PeerlinkError(code, localMessage));
    };
    let buf = this.recvBuffers.get(channelId);
    if (!buf) {
      if (!isFin && this.recvBuffers.size >= MAX_INCOMPLETE_MESSAGES) {
        return refuse(
          "TOO_LARGE",
          "Too many incomplete messages",
          `Peer has more than ${MAX_INCOMPLETE_MESSAGES} incomplete messages`
        );
      }
      buf = { chunks: [], bytes: 0, granted: 0, deferred: 0, lastAt: Date.now() };
      this.recvBuffers.set(channelId, buf);
      reassembling.add(this);
      this._ensureSweep();
    }
    const len = frame.payload.length;
    buf.chunks.push(frame.payload);
    buf.bytes += len;
    buf.lastAt = Date.now();
    this.pendingBytes += len;
    globalPendingBytes += len;
    const max2 = this.peer.core.opts.maxMessageSize + 5;
    if (buf.bytes > max2) {
      return refuse(
        "TOO_LARGE",
        "Message exceeds maxMessageSize",
        `Incoming message exceeds maxMessageSize (${max2 - 5} bytes)`
      );
    }
    if (buf.bytes - buf.granted > this.peer.flow.initialWindow) {
      return refuse(
        "PROTOCOL",
        "Flow control violation",
        `Flow control violation on message channel ${channelId}`
      );
    }
    if (!isFin) {
      const oldest = this.recvBuffers.keys().next().value === channelId;
      if (oldest || this._hasRoom()) {
        this._grant(channelId, buf, buf.deferred + len);
        buf.deferred = 0;
      } else {
        buf.deferred += len;
      }
    }
    if (isFin) {
      this._dropBuffer(channelId);
      const full = concatUint8(buf.chunks);
      let ptr = 0, replyTo = null;
      const reject = (reason) => {
        this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0, encodeReason(reason, "PROTOCOL"));
        this.peer.core.emit("error", new PeerlinkError("PROTOCOL", reason));
      };
      if (full.length < (isReply ? 5 : 1)) return reject("Truncated message");
      if (isReply) {
        replyTo = new DataView(full.buffer, full.byteOffset).getUint32(ptr, false);
        ptr += 4;
      }
      const subType = full[ptr++];
      const dataBytes = full.subarray(ptr);
      let data = dataBytes;
      if (subType === 0) data = new TextDecoder().decode(dataBytes);
      else if (subType === 1) {
        try {
          data = JSON.parse(new TextDecoder().decode(dataBytes));
        } catch (e) {
          return reject("Invalid JSON payload");
        }
      } else if (subType !== 2) {
        return reject(`Unknown message subtype ${subType}`);
      }
      this.peer.sendRaw(TYPES.ACK, 0, channelId, 0);
      const msg = this._makeMsg(channelId, data, replyTo);
      this.lastReceivedId = channelId;
      const isOurs = replyTo !== null && this.peer._isLocalChannel(replyTo);
      const waiter = isOurs ? this._clearWaiter(replyTo) : null;
      if (isOurs) this._settleDelivery(replyTo, null);
      if (waiter) {
        waiter.resolve([this.peer, data, msg]);
      } else {
        this.peer.core.emit("msg", this.peer, msg);
      }
    }
  }
  // Orçamento de bytes em remontagem por peer (todas as mensagens incompletas).
  _budget() {
    return 2 * (this.peer.core.opts.maxMessageSize + 5);
  }
  // Orçamento somado de todos os peers do processo (ver GLOBAL_BUDGET_FACTOR).
  _globalBudget() {
    return GLOBAL_BUDGET_FACTOR * (this.peer.core.opts.maxMessageSize + 5);
  }
  _hasRoom() {
    return this.pendingBytes <= this._budget() && globalPendingBytes <= this._globalBudget();
  }
  _grant(channelId, buf, amount) {
    if (amount <= 0) return;
    buf.granted += amount;
    buf.lastAt = Date.now();
    this.peer.flow.grant(channelId, amount);
  }
  // Devolve o crédito retido: a mensagem mais antiga sempre, as demais
  // enquanto o total (do peer e do processo) couber no orçamento.
  _regrant() {
    let first = true;
    for (const [id, b] of this.recvBuffers) {
      if (b.deferred > 0 && (first || this._hasRoom())) {
        this._grant(id, b, b.deferred);
        b.deferred = 0;
      }
      first = false;
    }
  }
  // Tira uma mensagem da remontagem (completa ou recusada) e, com o espaço
  // liberado, devolve o crédito retido das outras, deste peer e dos demais.
  _dropBuffer(channelId) {
    const buf = this.recvBuffers.get(channelId);
    if (!buf) return;
    this.recvBuffers.delete(channelId);
    this.pendingBytes -= buf.bytes;
    globalPendingBytes -= buf.bytes;
    this.peer.flow.forget(channelId);
    if (this.recvBuffers.size === 0) this._stopReassembling();
    this._regrant();
    this._regrantOthers();
  }
  _regrantOthers() {
    for (const h of [...reassembling]) if (h !== this) h._regrant();
  }
  _stopReassembling() {
    reassembling.delete(this);
    clearInterval(this.staleTimer);
    this.staleTimer = null;
  }
  // Prazo de inatividade das mensagens incompletas: uma que fica
  // messageTimeout sem receber frame (tendo crédito para enviar) é descartada
  // com TIMEOUT. Sem isso, um peer seguraria a memória de remontagem (e a vaga
  // de "mais antiga") para sempre, mantendo a conexão viva só com heartbeats.
  // As que esperam crédito retido por nós não contam: o relógio delas começa
  // quando o crédito volta.
  _ensureSweep() {
    if (this.staleTimer) return;
    const timeout = this.peer.core.opts.messageTimeout || 3e4;
    this.staleTimer = unrefTimer(setInterval(() => this._sweepStale(), Math.max(250, timeout / 4)));
  }
  _sweepStale() {
    const timeout = this.peer.core.opts.messageTimeout || 3e4;
    const now2 = Date.now();
    for (const [id, b] of [...this.recvBuffers]) {
      if (b.deferred > 0 || now2 - b.lastAt <= timeout) continue;
      this._dropBuffer(id);
      this._markDiscarded(id);
      this.peer.sendRaw(TYPES.ABORT, 0, id, 0, encodeReason("Message stalled: no data received in time", "ABORTED"));
      this.peer.core.emit("error", new PeerlinkError(
        "TIMEOUT",
        `Incoming message stalled: no data for ${timeout} ms (discarded)`
      ));
    }
  }
  // Lembra uma mensagem recusada para ignorar os frames dela ainda em voo.
  // Limitado: um peer que nunca manda o FIN não faz o Set crescer sem fim
  // (a entrada mais antiga sai; frames dela que ainda cheguem contam como
  // mensagem nova, sujeita aos mesmos limites).
  _markDiscarded(channelId) {
    if (this.discarded.size >= MAX_DISCARDED) {
      this.discarded.delete(this.discarded.values().next().value);
    }
    this.discarded.add(channelId);
  }
  destroy() {
    for (const d of this.outgoing.values()) {
      clearTimeout(d.to);
      d.reject(new PeerlinkError("PEER_CLOSED", "Peer closed"));
    }
    for (const req of this.inFlight.values()) {
      clearTimeout(req.to);
      req.reject(new PeerlinkError("PEER_CLOSED", "Peer closed"));
    }
    this.inFlight.clear();
    for (const wake of this.multiWaiters.splice(0)) wake(false);
    this.recvBuffers.clear();
    globalPendingBytes -= this.pendingBytes;
    this.pendingBytes = 0;
    this._stopReassembling();
    this._regrantOthers();
    this.discarded.clear();
    this.outgoing.clear();
  }
}
function createInboundStream(peer, channelId, { onCancel, onOverflow, onFinish } = {}) {
  const queue2 = [];
  let queuedBytes = 0;
  let controller = null;
  let waiting = null;
  let ended = false;
  let finished = false;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    if (onFinish) onFinish();
  };
  const finish = () => {
    finished = true;
    release();
  };
  const wake = () => {
    if (!waiting) return;
    const resolve = waiting;
    waiting = null;
    resolve();
  };
  const deliver = () => {
    const chunk = queue2.shift();
    queuedBytes -= chunk.length;
    controller.enqueue(chunk);
    if (!ended) peer.flow.grant(channelId, chunk.length);
    else if (queue2.length === 0) release();
  };
  const fail = (err) => {
    if (finished) return;
    finish();
    peer.flow.forget(channelId);
    queue2.length = 0;
    queuedBytes = 0;
    try {
      controller.error(err);
    } catch (e) {
    }
    wake();
  };
  const readable = new ReadableStream({
    start(c) {
      controller = c;
    },
    pull() {
      if (queue2.length > 0) return deliver();
      if (ended) {
        finish();
        controller.close();
        return;
      }
      return new Promise((resolve) => {
        waiting = resolve;
      });
    },
    cancel(reason) {
      if (finished) return;
      finish();
      peer.flow.forget(channelId);
      queue2.length = 0;
      queuedBytes = 0;
      wake();
      if (onCancel) onCancel(reason);
    }
  }, { highWaterMark: 0 });
  return {
    readable,
    push(chunk) {
      if (finished || ended) return;
      queue2.push(chunk);
      queuedBytes += chunk.length;
      if (queuedBytes > peer.flow.initialWindow) {
        const err = new PeerlinkError("PROTOCOL", `Flow control violation on channel ${channelId}`);
        fail(err);
        if (onOverflow) onOverflow(err);
        return;
      }
      if (waiting) {
        deliver();
        wake();
      }
    },
    // Fim dos dados: fecha o stream depois que a fila for consumida.
    end() {
      if (finished || ended) return;
      ended = true;
      peer.flow.forget(channelId);
      if (queue2.length === 0) release();
      if (waiting && queue2.length === 0) {
        finish();
        controller.close();
        wake();
      }
    },
    error: fail,
    get queuedBytes() {
      return queuedBytes;
    }
  };
}
const SHA256_RE = /^[0-9a-f]{64}$/i;
const parseSha256 = (h, what) => {
  if (typeof h !== "string" || !SHA256_RE.test(h)) {
    throw new TypeError(`${what} must be a SHA-256 hex string (64 characters)`);
  }
  return h.toLowerCase();
};
const destinationKind = (d) => {
  if (typeof d === "string") return "path";
  if (!d || typeof d !== "object" && typeof d !== "function") return null;
  if (typeof d.getWriter === "function") return "web";
  if (typeof d.createWritable === "function") return "handle";
  if (typeof d.write === "function" && typeof d.on === "function") return "node";
  return null;
};
const INTERRUPTED = /* @__PURE__ */ new Set(["PEER_CLOSED", "ABORTED", "TIMEOUT"]);
const isOptionsObject = (v) => {
  if (!v || typeof v !== "object" || destinationKind(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};
function parseOffer(payload) {
  let o;
  try {
    o = decodeMeta(payload);
  } catch (e) {
    return null;
  }
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  if (o.size !== null && !isSize(o.size)) return null;
  if (o.name != null && typeof o.name !== "string") return null;
  if (o.mime != null && (typeof o.mime !== "string" || o.mime.length > 255)) return null;
  if (o.sha256 != null && (typeof o.sha256 !== "string" || !SHA256_RE.test(o.sha256))) return null;
  return {
    name: o.name || "file",
    size: o.size,
    mime: o.mime || "application/octet-stream",
    hash: o.hash === true || o.sha256 != null,
    sha256: o.sha256 != null ? o.sha256.toLowerCase() : null,
    // resumable (v3): o remetente aceita começar de um offset. Só vale com tamanho conhecido.
    resumable: o.resumable === true && o.size !== null && o.size > 0
  };
}
class FileHandler {
  constructor(peer) {
    this.peer = peer;
    this.transfers = /* @__PURE__ */ new Map();
  }
  sendFile(source, opts = {}) {
    if (this.peer.closed) throw new PeerlinkError("PEER_CLOSED", "Peer closed");
    if (opts.size != null && !isSize(opts.size)) {
      throw new RangeError("opts.size must be a non-negative integer");
    }
    let name = opts.name || "file";
    let size = opts.size ?? null;
    let streamFactory = null;
    let seekable = false;
    if (typeof Blob !== "undefined" && source instanceof Blob) {
      size = size ?? source.size;
      name = opts.name || source.name || "file";
      seekable = true;
      streamFactory = (off) => (off > 0 ? source.slice(off) : source).stream();
    } else if (typeof source === "string") {
      const fs = this.peer.core.opts.fsAdapter;
      if (!fs) throw new Error("fsAdapter not available for string path");
      size = size ?? fs.statSync(source).size;
      const baseName = source.replace(/\\/g, "/").split("/").pop() || "file";
      name = opts.name || baseName;
      seekable = true;
      streamFactory = (off) => fs.createReadStream(source, off);
    } else if (source && typeof source === "object" && typeof source.pipe === "function") {
      const fs = this.peer.core.opts.fsAdapter;
      if (fs && fs.fromNodeReadable) {
        streamFactory = () => fs.fromNodeReadable(source);
      } else {
        throw new Error("Node stream source requires fromNodeReadable in fsAdapter");
      }
    } else if (source && typeof source.getReader === "function") {
      streamFactory = () => source;
    } else if (source instanceof Uint8Array) {
      const u8 = new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
      size = size ?? u8.length;
      seekable = true;
      streamFactory = (off) => new ReadableStream({
        start(c) {
          c.enqueue(off > 0 ? u8.subarray(off) : u8);
          c.close();
        }
      });
    } else {
      throw new Error("Unsupported file source");
    }
    const declaredHash = opts.sha256 != null ? parseSha256(opts.sha256, "opts.sha256") : null;
    const useHash = declaredHash !== null || (opts.hash ?? this.peer.core.opts.fileOptions.verifyHash);
    const offerMeta = {
      name: String(name),
      size,
      mime: String(opts.mime || "application/octet-stream"),
      hash: !!useHash
    };
    if (declaredHash !== null) offerMeta.sha256 = declaredHash;
    const resumable = seekable && size !== null && size > 0 && (this.peer.protocolVersion ?? 0) >= RESUME_MIN_VERSION;
    if (resumable) offerMeta.resumable = true;
    const offerPayload = encodeMeta(offerMeta);
    const channelId = this.peer.nextChannelId();
    const tx = new Emitter();
    tx.onListenerError = this.peer.core.onListenerError;
    tx.id = channelId;
    tx.offset = 0;
    let canceled = false;
    let stopError = null;
    let sending = false;
    let settled = false;
    let awaitingAck = false;
    let ackTimer = null;
    let currentReader = null;
    let settle = null;
    const stop = (err) => {
      if (settled || canceled) return;
      canceled = true;
      stopError = err;
      if (currentReader) {
        try {
          currentReader.cancel(err.message);
        } catch (e) {
        }
      }
      if (sending && !awaitingAck) this.peer.flow.release(channelId);
      else settle(err);
    };
    tx.cancel = (reason = "canceled") => {
      if (settled || canceled) return;
      this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0, encodeReason(reason));
      stop(new PeerlinkError("ABORTED", String(reason)));
    };
    tx.promise = new Promise((resolve, reject) => {
      settle = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(ackTimer);
        this.transfers.delete(channelId);
        if (err) {
          reject(err);
          tx.emit("error", err);
        } else {
          resolve();
          tx.emit("done");
        }
      };
      this.transfers.set(channelId, {
        accept: async (acceptPayload) => {
          if (settled || canceled || sending) return;
          let startAt = 0;
          if (acceptPayload && acceptPayload.length > 0) {
            let req = null;
            try {
              req = decodeMeta(acceptPayload);
            } catch (e) {
            }
            const off = req && typeof req === "object" ? req.offset : void 0;
            if (off !== void 0) {
              if (!resumable || !Number.isSafeInteger(off) || off <= 0 || off >= size) {
                const err = new PeerlinkError("PROTOCOL", `Invalid resume offset ${off}`);
                this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0, encodeReason(err.message, err.code));
                settle(err);
                return;
              }
              startAt = off;
            }
          }
          sending = true;
          tx.offset = startAt;
          tx.emit("accepted");
          const hashCtx = useHash && startAt === 0 ? this.peer.core.opts.cryptoAdapter.createHash("sha256") : null;
          this.peer.flow.open(channelId);
          try {
            const readable = streamFactory(startAt);
            const reader = readable.getReader();
            currentReader = reader;
            let seq = 0, sent = startAt;
            const cs = this.peer.core.opts.chunkSize;
            const startTime = Date.now();
            while (true) {
              if (canceled) throw stopError;
              if (this.peer.closed) throw new PeerlinkError("PEER_CLOSED", "Peer closed");
              const { done: done2, value } = await reader.read();
              if (canceled) throw stopError;
              if (done2) break;
              let offset = 0;
              while (offset < value.length) {
                if (canceled) throw stopError;
                if (this.peer.closed) throw new PeerlinkError("PEER_CLOSED", "Peer closed");
                const chunk = value.subarray(offset, offset + cs);
                if (size !== null && sent + chunk.length > size) {
                  throw new PeerlinkError("PROTOCOL", `Source is larger than the declared size (${size} bytes)`);
                }
                await this.peer.flow.acquire(channelId, chunk.length);
                this.peer.sendRaw(TYPES.FILE_DATA, 0, channelId, seq++, chunk);
                offset += chunk.length;
                sent += chunk.length;
                const elapsed = (Date.now() - startTime) / 1e3;
                const speed = elapsed > 0 ? Math.round((sent - startAt) / elapsed) : 0;
                tx.emit("progress", { sent, total: size, speed });
              }
              if (hashCtx) hashCtx.update(value);
            }
            if (size !== null && sent !== size) {
              throw new PeerlinkError("PROTOCOL", `Source ended at ${sent} bytes, declared size was ${size}`);
            }
            const computedHash = hashCtx ? hashCtx.digest("hex") : null;
            if (declaredHash !== null && computedHash !== null && computedHash !== declaredHash) {
              throw new PeerlinkError("HASH_MISMATCH", `Source hash ${computedHash} does not match opts.sha256 ${declaredHash}`);
            }
            if (canceled) throw stopError;
            this.peer.sendRaw(TYPES.FILE_END, FLAGS.FIN, channelId, seq, encodeMeta({ sha256: computedHash ?? declaredHash }));
            awaitingAck = true;
            ackTimer = setTimeout(() => {
              settle(new PeerlinkError("TIMEOUT", "File delivery not acknowledged"));
            }, this.peer.core.opts.messageTimeout || 3e4);
          } catch (e) {
            if (canceled) {
              settle(stopError);
            } else {
              this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0, encodeReason(e.message, e.code));
              settle(e);
            }
          } finally {
            this.peer.flow.release(channelId);
          }
        },
        reject: (reason) => {
          if (settled || sending) return;
          settled = true;
          this.transfers.delete(channelId);
          reject(new PeerlinkError("REJECTED", reason || "Transfer rejected by remote peer"));
          tx.emit("rejected");
        },
        ack: () => {
          if (awaitingAck) settle(null);
        },
        abort: (reason, code = "ABORTED") => {
          stop(new PeerlinkError(code, reason || "Transfer aborted"));
        }
      });
      this.peer.sendRaw(TYPES.FILE_OFFER, 0, channelId, 0, offerPayload);
    });
    tx.promise.catch(() => {
    });
    if (opts.signal) {
      if (opts.signal.aborted) {
        tx.cancel("AbortSignal triggered");
      } else {
        opts.signal.addEventListener("abort", () => tx.cancel("AbortSignal triggered"), { once: true });
      }
    }
    return tx;
  }
  handleOffer(frame) {
    const channelId = frame.channelId;
    const fileOpts = this.peer.core.opts.fileOptions;
    const offer = parseOffer(frame.payload);
    if (!offer) {
      this.peer.core.emit("error", new PeerlinkError("PROTOCOL", "Invalid file offer"));
      this.peer.sendRaw(TYPES.FILE_REJECT, 0, channelId, 0, encodeReason("Invalid offer"));
      return;
    }
    if (offer.size !== null && offer.size > fileOpts.maxFileSize) {
      this.peer.sendRaw(TYPES.FILE_REJECT, 0, channelId, 0, encodeReason("File too large"));
      return;
    }
    const limit = offer.size ?? fileOpts.maxFileSize;
    const recvTx = new Emitter();
    recvTx.onListenerError = this.peer.core.onListenerError;
    const env = this.peer.core.opts.env;
    let received = 0;
    let hashCtx = null;
    let finished = false;
    let verified = false;
    let commitGated = false;
    let acked = false;
    const sendAbort = (reason, code) => {
      this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0, encodeReason(reason || "canceled", code));
    };
    const confirm = () => {
      if (acked) return;
      acked = true;
      this.peer.sendRaw(TYPES.ACK, 0, channelId, 0);
      recvTx.emit("done");
    };
    const fail = (err, { notifySender = true } = {}) => {
      if (finished) return;
      finished = true;
      this.transfers.delete(channelId);
      if (notifySender) sendAbort(err.message, err.code);
      inbound.error(err);
      recvTx.emit("error", err);
    };
    const inbound = createInboundStream(this.peer, channelId, {
      onCancel: (reason) => {
        finished = true;
        this.transfers.delete(channelId);
        sendAbort(reason);
      },
      onOverflow: (err) => {
        this.peer.core.emit("error", err);
        fail(err);
      }
    });
    const incoming = {
      stream: inbound.readable,
      // SHA-256 calculado na recepção (hex). Preenchido no fim, antes de 'done';
      // null se nada foi calculado (sem expectedHash e sem verificação de hash).
      hash: null,
      // Retomada: o stream entrega só os bytes a partir deste offset.
      offset: 0,
      // Junta tudo na memória, até fileOptions.maxBlobSize. Tamanho declarado
      // acima do limite: lança antes de ler (a recepção continua utilizável, ex.
      // com saveTo). Sem tamanho declarado: cancela a recepção ao passar do limite.
      blob: async () => {
        const maxBlob = fileOpts.maxBlobSize;
        if (offer.size !== null && offer.size - incoming.offset > maxBlob) {
          throw new PeerlinkError("TOO_LARGE", `File exceeds maxBlobSize (${maxBlob} bytes): use saveTo() or read incoming.stream`);
        }
        const chunks = [];
        let bytes = 0;
        const reader = incoming.stream.getReader();
        while (true) {
          const { done: done2, value } = await reader.read();
          if (done2) break;
          bytes += value.length;
          if (bytes > maxBlob) {
            const err = new PeerlinkError("TOO_LARGE", `File exceeds maxBlobSize (${maxBlob} bytes): use saveTo() or read incoming.stream`);
            reader.releaseLock();
            fail(err);
            throw err;
          }
          chunks.push(value);
        }
        return new Blob(chunks, { type: offer.mime });
      },
      // Grava em partes, com backpressure (pipeTo só lê quando o destino aceita
      // mais dados; o remetente só envia o que foi lido). O destino só é
      // fechado (close: commit, no caso do FileSystemWritableFileStream e do
      // caminho no Node) depois de tamanho e hash conferidos; em qualquer falha
      // recebe abort(). WritableStream e Writable genéricos recebem os bytes
      // antes da verificação. Caminho e FileSystemFileHandle: o ACK ao
      // remetente espera o commit (falhou? o remetente recebe ABORT).
      saveTo: async (dest, { keepPartial = false } = {}) => {
        const fs = this.peer.core.opts.fsAdapter;
        const kind = destinationKind(dest);
        if (!kind) {
          throw new TypeError("saveTo destination must be a path (Node), a WritableStream, a FileSystemFileHandle or a Node Writable");
        }
        if (kind === "path" && !(fs && fs.createWriteStream)) {
          throw new PeerlinkError("UNSUPPORTED", "saveTo(path) is only supported in Node");
        }
        if (kind === "node" && !(fs && fs.fromNodeWritable)) {
          throw new PeerlinkError("UNSUPPORTED", "Node Writable destinations require the Node entry");
        }
        if (incoming.stream.locked) throw new TypeError("incoming.stream is already being read");
        const gated = (kind === "path" || kind === "handle") && !acked;
        if (gated) commitGated = true;
        const at = incoming.offset;
        let writable;
        try {
          if (kind === "path") writable = fs.createWriteStream(dest, at, { keepPartial });
          else if (kind === "node") writable = fs.fromNodeWritable(dest);
          else if (kind === "handle") {
            if (at > 0) {
              writable = await dest.createWritable({ keepExistingData: true });
              await writable.truncate(at);
              await writable.seek(at);
            } else {
              writable = await dest.createWritable();
            }
          } else writable = dest;
        } catch (e) {
          if (writable && typeof writable.abort === "function") writable.abort(e).catch(() => {
          });
          incoming.cancel("Could not open the destination");
          throw e;
        }
        try {
          await incoming.stream.pipeTo(writable, { preventAbort: true });
        } catch (err) {
          if (gated && verified && !acked) {
            acked = true;
            sendAbort(`Receiver could not save the file: ${err && err.message}`, "ABORTED");
            recvTx.emit("error", err);
          }
          const keep = keepPartial && err && INTERRUPTED.has(err.code);
          try {
            if (keep) await writable.close();
            else await writable.abort(err);
          } catch (e) {
          }
          if (keepPartial && at > 0 && err && err.code === "HASH_MISMATCH" && (kind === "path" || kind === "handle")) {
            try {
              if (kind === "path") await fs.truncate(dest, 0);
              else await (await dest.createWritable()).close();
              err.partialDiscarded = true;
            } catch (e) {
            }
          }
          throw err;
        }
        if (gated) confirm();
      },
      cancel: (reason = "canceled") => {
        fail(new PeerlinkError("ABORTED", String(reason)));
      },
      on: recvTx.on.bind(recvTx)
    };
    let answered = false;
    const offerObj = {
      id: channelId,
      name: sanitizeFileName(offer.name),
      size: offer.size,
      mime: offer.mime,
      hash: offer.hash,
      sha256: offer.sha256,
      resumable: offer.resumable,
      // accept(), accept(opções), accept(destino) ou accept(destino, opções).
      accept: async (destOrOpts, maybeOpts) => {
        var _a;
        if (answered) throw new Error("Offer already answered");
        let dest = destOrOpts;
        let acceptOpts = maybeOpts || {};
        if (isOptionsObject(destOrOpts)) {
          dest = void 0;
          acceptOpts = destOrOpts;
        }
        const expectedHash = acceptOpts.expectedHash != null ? parseSha256(acceptOpts.expectedHash, "expectedHash") : null;
        if (destinationKind(dest) === "node" && !((_a = this.peer.core.opts.fsAdapter) == null ? void 0 : _a.fromNodeWritable)) {
          throw new PeerlinkError("UNSUPPORTED", "Node Writable destinations require the Node entry");
        }
        const offset = acceptOpts.offset ?? 0;
        if (!Number.isSafeInteger(offset) || offset < 0) {
          throw new RangeError("offset must be a non-negative integer");
        }
        if (offset > 0) {
          if (!offer.resumable) {
            throw new PeerlinkError("UNSUPPORTED", "The sender does not support resuming this file");
          }
          if (offset >= offer.size) {
            throw new RangeError(`offset must be between 1 and ${offer.size - 1} (file size ${offer.size})`);
          }
          if (expectedHash === null) throw new TypeError("Resuming requires expectedHash");
          if (acceptOpts.prefix == null) {
            throw new TypeError("Resuming requires prefix: the first offset bytes already received");
          }
        }
        answered = true;
        if (expectedHash !== null && offer.sha256 !== null && offer.sha256 !== expectedHash) {
          this.peer.sendRaw(TYPES.FILE_REJECT, 0, channelId, 0, encodeReason("Hash mismatch"));
          throw new PeerlinkError("HASH_MISMATCH", `Offered hash ${offer.sha256} does not match expected ${expectedHash}`);
        }
        if (expectedHash !== null || offer.hash && fileOpts.verifyHash) {
          hashCtx = this.peer.core.opts.cryptoAdapter.createHash("sha256");
        }
        if (offset > 0) {
          try {
            await this._hashPrefix(acceptOpts.prefix, offset, hashCtx);
          } catch (e) {
            answered = false;
            hashCtx = null;
            throw e;
          }
          if (this.peer.closed) throw new PeerlinkError("PEER_CLOSED", "Peer closed");
          received = offset;
          incoming.offset = offset;
        }
        this.transfers.set(channelId, {
          data: (payload) => {
            if (received + payload.length > limit) {
              const err = offer.size !== null ? new PeerlinkError("PROTOCOL", `Received more data than the declared size (${offer.size} bytes)`) : new PeerlinkError("TOO_LARGE", `File exceeds maxFileSize (${fileOpts.maxFileSize} bytes)`);
              fail(err);
              return;
            }
            inbound.push(payload);
            received += payload.length;
            recvTx.emit("progress", { received, total: offer.size });
            if (hashCtx) hashCtx.update(payload);
          },
          end: (payload) => {
            if (offer.size !== null && received !== offer.size) {
              fail(new PeerlinkError("PROTOCOL", `File ended at ${received} bytes, declared size was ${offer.size}`));
              return;
            }
            if (hashCtx) {
              let expected = expectedHash ?? offer.sha256;
              if (expected === null) {
                try {
                  expected = decodeMeta(payload).sha256;
                } catch (e) {
                }
                if (typeof expected !== "string") {
                  fail(new PeerlinkError("HASH_MISMATCH", "Sender announced a hash but did not send it"));
                  return;
                }
              }
              const computed = hashCtx.digest("hex");
              if (computed !== expected) {
                fail(new PeerlinkError("HASH_MISMATCH", `Hash mismatch: expected ${expected}, got ${computed}`));
                return;
              }
              incoming.hash = computed;
            }
            finished = true;
            verified = true;
            this.transfers.delete(channelId);
            inbound.end();
            if (!commitGated) confirm();
          },
          abort: (reason, code = "ABORTED") => {
            fail(new PeerlinkError(code, reason || "Transfer aborted"), { notifySender: false });
          }
        });
        this.peer.sendRaw(TYPES.FILE_ACCEPT, 0, channelId, 0, offset > 0 ? encodeMeta({ offset }) : void 0);
        const kind = destinationKind(dest);
        if (kind === "path" && env === "node" || kind && kind !== "path") {
          await incoming.saveTo(dest, { keepPartial: !!acceptOpts.keepPartial });
        }
        return incoming;
      },
      reject: (reason = "REJECTED") => {
        if (answered) return;
        answered = true;
        this.peer.sendRaw(TYPES.FILE_REJECT, 0, channelId, 0, encodeReason(reason));
      }
    };
    if (this.peer.core.listenerCount("file") > 0) {
      this.peer.core.emit("file", this.peer, offerObj);
    } else {
      offerObj.reject("No handler registered for file offers");
    }
  }
  // Lê o prefixo (os primeiros `offset` bytes, já recebidos) em partes e o
  // passa pelo hash. Precisa ter exatamente `offset` bytes.
  async _hashPrefix(prefix, offset, hashCtx) {
    const fs = this.peer.core.opts.fsAdapter;
    let knownSize = null;
    let open = null;
    if (prefix instanceof Uint8Array) {
      knownSize = prefix.length;
      open = () => new ReadableStream({ start(c) {
        c.enqueue(prefix);
        c.close();
      } });
    } else if (typeof Blob !== "undefined" && prefix instanceof Blob) {
      knownSize = prefix.size;
      open = () => prefix.stream();
    } else if (typeof prefix === "string") {
      if (!fs || !fs.createReadStream) throw new PeerlinkError("UNSUPPORTED", "A path prefix is only supported in Node");
      knownSize = fs.statSync(prefix).size;
      open = () => fs.createReadStream(prefix);
    } else if (prefix && typeof prefix.getReader === "function") {
      open = () => prefix;
    } else if (prefix && typeof prefix.pipe === "function" && fs && fs.fromNodeReadable) {
      open = () => fs.fromNodeReadable(prefix);
    } else {
      throw new TypeError("prefix must be a Blob, Uint8Array, ReadableStream or (Node) a path / Readable");
    }
    if (knownSize !== null && knownSize !== offset) {
      throw new RangeError(`prefix has ${knownSize} bytes, expected exactly ${offset}`);
    }
    const reader = open().getReader();
    let total = 0;
    for (; ; ) {
      const { done: done2, value } = await reader.read();
      if (done2) break;
      total += value.length;
      if (total > offset) {
        reader.cancel().catch(() => {
        });
        throw new RangeError(`prefix has more than ${offset} bytes`);
      }
      hashCtx.update(value);
    }
    if (total !== offset) throw new RangeError(`prefix has ${total} bytes, expected exactly ${offset}`);
  }
  handleControl(type2, frame) {
    const tx = this.transfers.get(frame.channelId);
    if (!tx) return;
    if (type2 === TYPES.FILE_ACCEPT && tx.accept) tx.accept(frame.payload);
    else if (type2 === TYPES.FILE_REJECT && tx.reject) tx.reject(decodeReason(frame.payload, "REJECTED"));
    else if (type2 === TYPES.FILE_DATA && tx.data) tx.data(frame.payload);
    else if (type2 === TYPES.FILE_END && tx.end) tx.end(frame.payload);
    else if (type2 === TYPES.ACK && tx.ack) tx.ack();
    else if (type2 === TYPES.ABORT && tx.abort) {
      const { reason, code } = decodeAbort(frame.payload, "ABORTED");
      tx.abort(reason, code);
    }
  }
  destroy() {
    for (const [channelId, tx] of this.transfers.entries()) {
      if (tx.abort) tx.abort("Peer closed", "PEER_CLOSED");
    }
    this.transfers.clear();
  }
}
const MAX_INCOMING_STREAMS = 64;
class StreamsHandler {
  constructor(peer) {
    this.peer = peer;
    this.streams = /* @__PURE__ */ new Map();
    this.writers = /* @__PURE__ */ new Map();
    this.closing = /* @__PURE__ */ new Map();
    this.live = /* @__PURE__ */ new Set();
  }
  async createStream(meta = {}) {
    if (this.peer.closed) throw new PeerlinkError("PEER_CLOSED", "Peer closed");
    const metaPayload = encodeMeta(meta);
    const channelId = this.peer.nextChannelId();
    let seq = 0;
    this.peer.flow.open(channelId);
    this.peer.sendRaw(TYPES.STREAM_OPEN, 0, channelId, 0, metaPayload);
    const state2 = { remoteAbort: null };
    const writable = new WritableStream({
      write: async (chunk) => {
        if (state2.remoteAbort) throw state2.remoteAbort;
        if (this.peer.closed) throw new PeerlinkError("PEER_CLOSED", "Peer closed");
        let u8 = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
        let offset = 0;
        const cs = this.peer.core.opts.chunkSize;
        while (offset < u8.length) {
          if (this.peer.closed) throw new PeerlinkError("PEER_CLOSED", "Peer closed");
          const slice = u8.subarray(offset, offset + cs);
          try {
            await this.peer.flow.acquire(channelId, slice.length);
          } catch (e) {
            throw state2.remoteAbort || e;
          }
          this.peer.sendRaw(TYPES.STREAM_DATA, 0, channelId, seq++, slice);
          offset += slice.length;
        }
      },
      // close() resolve quando o receptor confirmar o END (ACK).
      close: () => {
        this.writers.delete(channelId);
        this.peer.flow.release(channelId);
        if (state2.remoteAbort) throw state2.remoteAbort;
        if (this.peer.closed) throw new PeerlinkError("PEER_CLOSED", "Peer closed");
        return new Promise((resolve, reject) => {
          const to = setTimeout(() => {
            this.closing.delete(channelId);
            reject(new PeerlinkError("TIMEOUT", "Stream end not acknowledged"));
          }, this.peer.core.opts.messageTimeout || 3e4);
          this.closing.set(channelId, { resolve, reject, to });
          this.peer.sendRaw(TYPES.STREAM_END, FLAGS.FIN, channelId, seq);
        });
      },
      abort: (reason) => {
        this.writers.delete(channelId);
        this.peer.flow.release(channelId);
        this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0, encodeReason(reason || "ABORTED"));
      }
    });
    this.writers.set(channelId, state2);
    return writable;
  }
  handleOpen(frame) {
    const channelId = frame.channelId;
    const sendAbort = (reason) => {
      this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0, encodeReason(reason || "ABORTED"));
    };
    if (this.streams.has(channelId)) {
      this.peer.core.emit("error", new PeerlinkError("PROTOCOL", `Duplicate STREAM_OPEN on channel ${channelId}`));
      return;
    }
    if (this.live.size >= MAX_INCOMING_STREAMS) {
      this.peer.sendRaw(
        TYPES.ABORT,
        0,
        channelId,
        0,
        encodeReason(`Receiver has too many unread streams from this peer (max ${MAX_INCOMING_STREAMS})`, "TOO_LARGE")
      );
      this.peer.core.emit("error", new PeerlinkError(
        "TOO_LARGE",
        `Stream refused: ${MAX_INCOMING_STREAMS} incoming streams from this peer are still unread (read each one to the end or cancel it to free a slot)`
      ));
      return;
    }
    let meta;
    try {
      meta = decodeMeta(frame.payload);
    } catch (e) {
      this.peer.core.emit("error", new PeerlinkError("PROTOCOL", "Invalid stream metadata"));
      sendAbort("Invalid stream metadata");
      return;
    }
    if (this.peer.core.listenerCount("stream") === 0) {
      sendAbort("No handler registered for streams");
      return;
    }
    const inbound = createInboundStream(this.peer, channelId, {
      onCancel: (reason) => {
        this.streams.delete(channelId);
        sendAbort(reason);
      },
      onOverflow: (err) => {
        this.streams.delete(channelId);
        this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0, encodeReason(err.message, err.code));
        this.peer.core.emit("error", err);
      },
      onFinish: () => {
        this.live.delete(inbound);
      }
    });
    this.streams.set(channelId, inbound);
    this.live.add(inbound);
    this.peer.core.emit("stream", this.peer, inbound.readable, meta);
  }
  handleData(frame) {
    const s = this.streams.get(frame.channelId);
    if (s) s.push(frame.payload);
  }
  handleEnd(frame) {
    const s = this.streams.get(frame.channelId);
    if (s) {
      s.end();
      this.streams.delete(frame.channelId);
      this.peer.sendRaw(TYPES.ACK, 0, frame.channelId, 0);
    }
  }
  handleAck(frame) {
    const c = this.closing.get(frame.channelId);
    if (!c) return;
    clearTimeout(c.to);
    this.closing.delete(frame.channelId);
    c.resolve();
  }
  handleAbort(frame) {
    const channelId = frame.channelId;
    const { reason, code } = decodeAbort(frame.payload, "Stream aborted by remote peer");
    const s = this.streams.get(channelId);
    if (s) {
      s.error(new PeerlinkError(code, reason));
      this.streams.delete(channelId);
    }
    const writer = this.writers.get(channelId);
    if (writer) {
      writer.remoteAbort = new PeerlinkError(code, reason);
      this.writers.delete(channelId);
      this.peer.flow.release(channelId);
    }
    const c = this.closing.get(channelId);
    if (c) {
      clearTimeout(c.to);
      this.closing.delete(channelId);
      c.reject(new PeerlinkError(code, reason));
    }
  }
  destroy() {
    for (const s of this.streams.values()) {
      s.error(new PeerlinkError("PEER_CLOSED", "Peer closed"));
    }
    for (const c of this.closing.values()) {
      clearTimeout(c.to);
      c.reject(new PeerlinkError("PEER_CLOSED", "Peer closed"));
    }
    this.streams.clear();
    this.live.clear();
    this.writers.clear();
    this.closing.clear();
  }
}
const MAX_PENDING_META = 32;
const META_WAIT_MS = 2500;
class MediaHandler {
  constructor(peerHandle) {
    this.peer = peerHandle;
    this.pendingMeta = /* @__PURE__ */ new Map();
    this.activeStreams = /* @__PURE__ */ new Set();
    this.waitingStreams = /* @__PURE__ */ new Map();
  }
  sendMedia(stream2, meta = {}) {
    if (this.peer.core.opts.env === "node") {
      throw new PeerlinkError("UNSUPPORTED", "sendMedia is only available in browsers");
    }
    if (!stream2 || typeof stream2.getTracks !== "function" || typeof stream2.id !== "string") {
      throw new TypeError("sendMedia expects a MediaStream");
    }
    if (this.peer.closed) throw new PeerlinkError("PEER_CLOSED", "Peer closed");
    const streamId = stream2.id;
    this.peer.sendRaw(TYPES.MEDIA_INFO, 0, 0, 0, encodeMeta({
      id: streamId,
      meta
    }));
    this.peer.peer.addStream(stream2);
    return {
      stream: stream2,
      stop: () => {
        stream2.getTracks().forEach((track) => track.stop());
        try {
          this.peer.peer.removeStream(stream2);
        } catch (e) {
        }
      }
    };
  }
  handleMediaInfo(frame) {
    let data;
    try {
      data = decodeMeta(frame.payload);
      if (!data || typeof data.id !== "string") throw new Error("invalid");
    } catch (e) {
      this.peer.core.emit("error", new PeerlinkError("PROTOCOL", "Invalid MEDIA_INFO payload"));
      return;
    }
    const waiting = this.waitingStreams.get(data.id);
    if (waiting) {
      this._emit(data.id, data.meta);
      return;
    }
    if (this.pendingMeta.size >= MAX_PENDING_META) {
      this.pendingMeta.delete(this.pendingMeta.keys().next().value);
    }
    this.pendingMeta.set(data.id, data.meta);
  }
  // MEDIA_INFO (DataChannel) e o stream (renegociação WebRTC) chegam por
  // caminhos diferentes, em qualquer ordem. Quem chegar por último dispara o
  // evento 'media'; sem metadados em META_WAIT_MS, emite com metadados genéricos.
  handleStream(stream2) {
    if (this.peer.closed || this.activeStreams.has(stream2.id)) return;
    this.activeStreams.add(stream2.id);
    if (this.pendingMeta.has(stream2.id)) {
      const meta = this.pendingMeta.get(stream2.id);
      this.pendingMeta.delete(stream2.id);
      this.peer.core.emit("media", this.peer, stream2, meta);
      return;
    }
    const timer = setTimeout(() => this._emit(stream2.id, { type: "unknown" }), META_WAIT_MS);
    this.waitingStreams.set(stream2.id, { stream: stream2, timer });
  }
  _emit(streamId, meta) {
    const waiting = this.waitingStreams.get(streamId);
    if (!waiting) return;
    clearTimeout(waiting.timer);
    this.waitingStreams.delete(streamId);
    if (this.peer.closed) return;
    this.peer.core.emit("media", this.peer, waiting.stream, meta);
  }
  destroy() {
    for (const { timer } of this.waitingStreams.values()) clearTimeout(timer);
    this.waitingStreams.clear();
    this.pendingMeta.clear();
    this.activeStreams.clear();
  }
}
const readPattern = () => {
  try {
    const env = globalThis.process && globalThis.process.env;
    if (env && env.DEBUG) return env.DEBUG;
  } catch (e) {
  }
  try {
    return globalThis.localStorage && globalThis.localStorage.getItem("debug") || "";
  } catch (e) {
    return "";
  }
};
const toRegex = (p) => new RegExp("^" + p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");
const matchesDebug = (pattern2, name) => {
  let enabled = false;
  for (const part of String(pattern2).split(/[\s,]+/).filter(Boolean)) {
    if (part.startsWith("-")) {
      if (toRegex(part.slice(1)).test(name)) return false;
    } else if (toRegex(part).test(name)) {
      enabled = true;
    }
  }
  return enabled;
};
let pattern = null;
const refreshDebug = () => {
  pattern = readPattern();
};
const createDebug = (ns) => {
  const name = "peerlink:" + ns;
  return (...args) => {
    if (pattern === null) refreshDebug();
    if (!pattern || !matchesDebug(pattern, name)) return;
    const [first, ...rest] = args;
    try {
      if (typeof first === "string") console.debug(`[${name}] ${first}`, ...rest);
      else console.debug(`[${name}]`, ...args);
    } catch (e) {
    }
  };
};
const shortId = (id) => typeof id === "string" ? id.slice(0, 8) : String(id);
const debug$d = createDebug("peer");
const PING_PAYLOAD_SIZE = 8;
const LATENCY_REFRESH = 3e4;
const HANDSHAKE_TIMEOUT = 15e3;
const MAX_HELD_FRAMES = 64;
const NONCE_RE = /^[0-9a-f]{32}$/;
const PROOF_RE = /^[0-9a-f]{64}$/;
const FINGERPRINT_RE = /^a=fingerprint:[ \t]*(\S+)[ \t]+(\S+)/im;
const fingerprintOf = (desc2) => {
  const m = desc2 && typeof desc2.sdp === "string" ? desc2.sdp.match(FINGERPRINT_RE) : null;
  return m ? (m[1] + " " + m[2]).toLowerCase() : "";
};
const authMessage = (from, to) => [
  AUTH_CONTEXT,
  // fixo em v2 (ver protocol.js): igual entre v2 e v3
  from.id,
  to.id,
  from.nonce,
  to.nonce,
  from.fingerprint,
  to.fingerprint
].join("|");
const REMOTE = "remote";
const LOCAL = "local";
const CHANNEL_OWNER = {
  [TYPES.MSG]: REMOTE,
  [TYPES.MSG_REPLY]: REMOTE,
  [TYPES.FILE_OFFER]: REMOTE,
  [TYPES.FILE_DATA]: REMOTE,
  [TYPES.FILE_END]: REMOTE,
  [TYPES.STREAM_OPEN]: REMOTE,
  [TYPES.STREAM_DATA]: REMOTE,
  [TYPES.STREAM_END]: REMOTE,
  [TYPES.CREDIT]: LOCAL,
  [TYPES.ACK]: LOCAL,
  [TYPES.FILE_ACCEPT]: LOCAL,
  [TYPES.FILE_REJECT]: LOCAL
};
const MAX_CHANNEL_ID = 4294967295;
class PeerHandle extends Emitter {
  // swarm: o Swarm por onde a conexão chegou (autenticação e peer.source).
  // Sem ele (ex.: testes), vale a sala da instância.
  constructor(core, simplePeer2, swarm = null) {
    super();
    this.core = core;
    this._swarm = swarm || core._room || null;
    this.peer = simplePeer2;
    this.onListenerError = core.onListenerError;
    this.channel = simplePeer2._channel || null;
    this.closed = false;
    this._closeReason = null;
    this.id = simplePeer2.id || null;
    this.latency = 0;
    this.lastSeen = now();
    this._lastTrafficSent = -Infinity;
    this._lastTrafficSeen = -Infinity;
    this._lastPong = -Infinity;
    this._heartbeatTimer = null;
    this.ready = false;
    this._helloReceived = false;
    this.isArbiter = false;
    this._channelParity = null;
    this._channelCounter = 0;
    this.protocolVersion = null;
    this.authenticated = false;
    this._nonce = randomHex(16, core.opts.cryptoAdapter && core.opts.cryptoAdapter.randomBytes);
    this._remoteNonce = null;
    this._heldFrames = null;
    this._handshakeTimer = unrefTimer(setTimeout(() => {
      if (this.ready || this.closed) return;
      debug$d("handshake não concluído em %d ms, fechando", HANDSHAKE_TIMEOUT);
      this._close("timeout");
    }, HANDSHAKE_TIMEOUT));
    if (core._handles) core._handles.add(this);
    this.flow = new FlowController(this);
    this.msg = new MessagingHandler(this);
    this.files = new FileHandler(this);
    this.streams = new StreamsHandler(this);
    this.media = new MediaHandler(this);
    this._sdpTransforms = [];
    const base = typeof this.peer.sdpTransform === "function" ? this.peer.sdpTransform : (sdp) => sdp;
    this.peer.sdpTransform = (sdp) => this._applySdpTransforms(base(sdp));
    if (typeof core.opts.sdpTransform === "function") this.addSdpTransform(core.opts.sdpTransform);
    this.peer.on("data", (d) => this._onData(d));
    this.peer.on("close", () => this._close("connection"));
    this.peer.on("error", (err) => {
      this._close("connection");
    });
    this.peer.on("signal", (data) => {
      if (this.peer.connected && !this.closed) {
        this.sendRaw(TYPES.RENEGOTIATE, 0, 0, 0, encodeMeta(data));
      }
    });
    this.peer.on("stream", (stream2) => {
      this.media.handleStream(stream2);
    });
    if (this.peer.connected) {
      this._onConnect();
    } else {
      this._heldFrames = [];
      this.peer.once("connect", () => this._onConnect());
    }
  }
  _onConnect() {
    if (this.closed) return;
    this.channel = this.peer._channel;
    const hello = { v: PROTOCOL_VERSION, id: this.core.id, auth: !!this._secret() };
    if (hello.auth) hello.nonce = this._nonce;
    this.sendRaw(TYPES.HELLO, 0, 0, 0, encodeMeta(hello));
    this._releaseFrames();
  }
  nextChannelId() {
    if (this._channelParity === null) {
      throw new PeerlinkError("PROTOCOL", "Peer handshake not complete");
    }
    const id = this._channelCounter;
    this._channelCounter += 2;
    if (this._channelCounter > MAX_CHANNEL_ID) this._channelCounter = this._firstChannelId();
    return id;
  }
  _firstChannelId() {
    return this._channelParity === 0 ? 2 : 1;
  }
  _isLocalChannel(channelId) {
    return (channelId & 1) === this._channelParity;
  }
  // Responde à última mensagem recebida deste peer (semântica do P2PT).
  respond(msg, opts = {}) {
    return this.msg.respond(msg, opts);
  }
  sendRaw(type2, flags, channelId, seq, payload = null) {
    if (this.closed || !this.peer.connected) return;
    try {
      this.peer.send(encodeFrame(type2, flags, channelId, seq, payload));
      if (type2 !== TYPES.PING && type2 !== TYPES.PONG) this._lastTrafficSent = now();
    } catch (e) {
      this._close("connection");
    }
  }
  _onData(data) {
    if (this.closed) return;
    this.lastSeen = now();
    const u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (u8.length > HEADER_SIZE + MAX_PAYLOAD) {
      this.core.emit("error", new PeerlinkError("PROTOCOL", `Frame too large: ${u8.length} bytes`));
      return;
    }
    const frame = decodeFrame(u8);
    if (!frame) {
      this.core.emit("error", new PeerlinkError("PROTOCOL", "Malformed binary frame received"));
      return;
    }
    if (frame.type !== TYPES.PING && frame.type !== TYPES.PONG) this._lastTrafficSeen = this.lastSeen;
    if (this._heldFrames) {
      if (this._heldFrames.length >= MAX_HELD_FRAMES) {
        this.core.emit("error", new PeerlinkError("PROTOCOL", "Too many frames during handshake"));
        this._close("protocol");
        return;
      }
      this._heldFrames.push(frame);
      return;
    }
    this._handleFrame(frame);
  }
  // Segura os frames recebidos até `promise` terminar e então os processa em ordem.
  _holdFrames(promise2) {
    this._heldFrames = [];
    promise2.then(() => this._releaseFrames(), (err) => {
      this._heldFrames = null;
      if (this.closed) return;
      const e = new PeerlinkError("AUTH_FAILED", `Handshake failed: ${err && err.message ? err.message : err}`);
      e.cause = err;
      this.core.emit("error", e);
      this._close("auth");
    });
  }
  // Processa, em ordem, os frames guardados por _holdFrames / antes do 'connect'.
  _releaseFrames() {
    const held = this._heldFrames;
    if (!held) return;
    this._heldFrames = null;
    while (held.length && !this.closed) {
      this._handleFrame(held.shift());
      if (this._heldFrames) {
        this._heldFrames.push(...held);
        return;
      }
    }
  }
  _handleFrame(frame) {
    if (this.closed) return;
    if (frame.type === TYPES.HELLO) {
      this._onHello(frame);
      return;
    }
    if (frame.type === TYPES.AUTH) {
      this._onAuth(frame);
      return;
    }
    if (frame.type === TYPES.HELLO_ACK) {
      this._onHelloAck();
      return;
    }
    if (!this.ready) {
      this.core.emit("error", new PeerlinkError("PROTOCOL", `Frame type ${frame.type} received before HELLO`));
      return;
    }
    const owner = CHANNEL_OWNER[frame.type];
    if (owner) {
      const isLocal = frame.channelId !== 0 && this._isLocalChannel(frame.channelId);
      const isRemote = frame.channelId !== 0 && !isLocal;
      if (owner === LOCAL && !isLocal || owner === REMOTE && !isRemote) {
        this.core.emit("error", new PeerlinkError("PROTOCOL", `Invalid channelId ${frame.channelId} for frame type ${frame.type}`));
        return;
      }
    }
    this._dispatch(frame);
  }
  // Deduplicação: o mesmo peer pode chegar por várias conexões (um tracker
  // diferente cada). Para os dois lados manterem a MESMA conexão, só o peer de
  // menor id decide (árbitro): aceita a primeira conexão viva e fecha as demais,
  // confirmando a escolhida com HELLO_ACK. O outro lado só registra/anuncia a
  // conexão ao receber o HELLO_ACK.
  _onHello(frame) {
    if (this._helloReceived) return;
    let hello;
    try {
      hello = decodeMeta(frame.payload);
      if (!hello || typeof hello !== "object") throw new Error("not an object");
    } catch (e) {
      this.core.emit("error", new PeerlinkError("PROTOCOL", "Invalid HELLO payload"));
      this._close("protocol");
      return;
    }
    const v = hello.v === void 0 ? 1 : hello.v;
    if (!Number.isSafeInteger(v) || v < MIN_PROTOCOL_VERSION) {
      this.core.emit("error", new PeerlinkError(
        "PROTOCOL",
        `Incompatible peer protocol version ${v} (this peer speaks ${MIN_PROTOCOL_VERSION}..${PROTOCOL_VERSION})`
      ));
      this._close("protocol");
      return;
    }
    const remoteId = hello.id;
    if (typeof remoteId !== "string" || remoteId.length === 0 || remoteId.length > 128) {
      this.core.emit("error", new PeerlinkError("PROTOCOL", "Invalid HELLO peer id"));
      this._close("protocol");
      return;
    }
    if (remoteId === this.core.id) {
      this._close("protocol");
      return;
    }
    const useAuth = !!this._secret();
    if (hello.auth === true) {
      if (!useAuth) {
        this.core.emit("error", new PeerlinkError("AUTH_FAILED", "Peer requires a secret, but none is configured"));
        this._close("auth");
        return;
      }
      if (typeof hello.nonce !== "string" || !NONCE_RE.test(hello.nonce)) {
        this.core.emit("error", new PeerlinkError("PROTOCOL", "Invalid HELLO nonce"));
        this._close("protocol");
        return;
      }
    } else if (useAuth) {
      this.core.emit("error", new PeerlinkError("AUTH_FAILED", "Peer did not authenticate with the secret"));
      this._close("auth");
      return;
    }
    this._helloReceived = true;
    this.id = remoteId;
    this.protocolVersion = Math.min(v, PROTOCOL_VERSION);
    this._channelParity = this.core.id < remoteId ? 0 : 1;
    this._channelCounter = this._firstChannelId();
    this.isArbiter = this.core.id < remoteId;
    if (useAuth) {
      this._remoteNonce = hello.nonce;
      this._holdFrames(this._sendAuth());
      return;
    }
    this._onAuthenticated();
  }
  // --- API pública da conexão WebRTC -----------------------------------------
  // RTCPeerConnection desta conexão (null se indisponível, ex.: já fechada).
  // Para ajustes avançados: getSenders()/setParameters(), eventos de sinalização...
  get connection() {
    if (this.closed) return null;
    return this.peer && this.peer._pc || null;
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
    const pc = this.connection;
    if (!pc || typeof pc.getStats !== "function") return null;
    try {
      return await pc.getStats();
    } catch (e) {
      return null;
    }
  }
  // Rota em uso: { type: 'direct' | 'relay', local, remote, protocol,
  // relayProtocol, rtt } a partir do par de candidatos selecionado, ou null
  // enquanto não há par selecionado (ou sem getStats).
  async getConnectionInfo() {
    const stats = await this.getStats();
    if (!stats || typeof stats.forEach !== "function" || typeof stats.get !== "function") return null;
    let pair = null;
    stats.forEach((s) => {
      if (!pair && s.type === "transport" && s.selectedCandidatePairId) pair = stats.get(s.selectedCandidatePairId) || null;
    });
    if (!pair) {
      stats.forEach((s) => {
        if (!pair && s.type === "candidate-pair" && (s.selected || s.nominated) && s.state === "succeeded") pair = s;
      });
    }
    if (!pair) return null;
    const local = stats.get(pair.localCandidateId) || {};
    const remote = stats.get(pair.remoteCandidateId) || {};
    const relay = local.candidateType === "relay" || remote.candidateType === "relay";
    return {
      type: relay ? "relay" : "direct",
      local: local.candidateType || null,
      // host | srflx | prflx | relay
      remote: remote.candidateType || null,
      protocol: local.protocol || null,
      // udp | tcp
      relayProtocol: local.relayProtocol || null,
      // udp | tcp | tls (só com relay local)
      rtt: Number.isFinite(pair.currentRoundTripTime) ? Math.round(pair.currentRoundTripTime * 1e3) : null
    };
  }
  // Acrescenta uma transformação ao SDP das próximas ofertas/respostas desta
  // conexão (renegociações, ex.: ao adicionar mídia). As transformações rodam
  // na ordem em que foram adicionadas. Retorna uma função que a remove.
  addSdpTransform(fn2) {
    if (typeof fn2 !== "function") throw new TypeError("addSdpTransform expects a function (sdp) => sdp");
    this._sdpTransforms.push(fn2);
    return () => {
      const i = this._sdpTransforms.indexOf(fn2);
      if (i !== -1) this._sdpTransforms.splice(i, 1);
    };
  }
  // Uma transformação que lança ou não devolve string é ignorada (o SDP segue
  // sem ela) e reportada como 'error' LISTENER: nunca derruba a negociação.
  _applySdpTransforms(sdp) {
    let out = sdp;
    for (const fn2 of this._sdpTransforms.slice()) {
      try {
        const r = fn2(out, this);
        if (typeof r === "string") out = r;
        else throw new TypeError("sdpTransform must return a string");
      } catch (err) {
        this.core.onListenerError(err, "sdpTransform");
      }
    }
    return out;
  }
  _fingerprints() {
    const pc = this.peer && this.peer._pc;
    try {
      return { local: fingerprintOf(pc && pc.localDescription), remote: fingerprintOf(pc && pc.remoteDescription) };
    } catch (e) {
      return { local: "", remote: "" };
    }
  }
  _authParties() {
    const fp = this._fingerprints();
    return {
      local: { id: this.core.id, nonce: this._nonce, fingerprint: fp.local },
      remote: { id: this.id, nonce: this._remoteNonce, fingerprint: fp.remote }
    };
  }
  async _sendAuth() {
    const { local, remote } = this._authParties();
    const proof = await this.core.opts.cryptoAdapter.hmacSha256(this._secret(), authMessage(local, remote));
    this.sendRaw(TYPES.AUTH, 0, 0, 0, encodeMeta({ proof }));
  }
  _onAuth(frame) {
    if (!this._secret() || !this._helloReceived || this.authenticated) {
      this.core.emit("error", new PeerlinkError("PROTOCOL", "Unexpected AUTH"));
      this._close("protocol");
      return;
    }
    let proof;
    try {
      proof = decodeMeta(frame.payload).proof;
    } catch (e) {
    }
    if (typeof proof !== "string" || !PROOF_RE.test(proof)) {
      this.core.emit("error", new PeerlinkError("PROTOCOL", "Invalid AUTH payload"));
      this._close("protocol");
      return;
    }
    this._holdFrames(this._verifyAuth(proof));
  }
  async _verifyAuth(proof) {
    const { local, remote } = this._authParties();
    const expected = await this.core.opts.cryptoAdapter.hmacSha256(this._secret(), authMessage(remote, local));
    if (this.closed) return;
    if (!safeEqual(proof, expected)) {
      debug$d("peer %s falhou na autenticação", shortId(this.id));
      const err = new PeerlinkError("AUTH_FAILED", "Peer failed to prove the shared secret");
      err.peerId = this.id;
      this.core.emit("error", err);
      this._close("auth");
      return;
    }
    this._onAuthenticated();
  }
  // HELLO (e, com secret, AUTH) conferidos: o árbitro decide a deduplicação.
  _onAuthenticated() {
    this.authenticated = true;
    if (!this.isArbiter) return;
    const remoteId = this.id;
    const existing = this.core.peers.get(remoteId);
    if (existing && existing !== this) {
      if (existing.isAlive()) {
        this._close("replaced");
        return;
      }
      existing._close("replaced");
    }
    this.sendRaw(TYPES.HELLO_ACK, 0, 0, 0);
    this._announce();
  }
  _onHelloAck() {
    if (!this._helloReceived || !this.authenticated || this.isArbiter || this.ready) {
      this.core.emit("error", new PeerlinkError("PROTOCOL", "Unexpected HELLO_ACK"));
      return;
    }
    const existing = this.core.peers.get(this.id);
    if (existing && existing !== this) existing._close("replaced");
    this._announce();
  }
  _announce() {
    if (this.core.paused || this.core.destroyed) {
      this._close(this.core.destroyed ? "destroyed" : "paused");
      return;
    }
    const swarm = this._swarm;
    if (swarm && typeof swarm.acceptPeer === "function" && !swarm.acceptPeer(this)) {
      this._close("auth");
      return;
    }
    clearTimeout(this._handshakeTimer);
    this._handshakeTimer = null;
    this.ready = true;
    this.core.peers.set(this.id, this);
    debug$d("peer %s conectado (%s)", shortId(this.id), this.isArbiter ? "árbitro" : "não árbitro");
    this._startHeartbeat();
    this.core.emit("peerconnect", this);
    if (swarm && typeof swarm.onPeerConnect === "function") swarm.onPeerConnect(this);
  }
  // Heartbeat: PING no canal 0; o remoto devolve PONG com o mesmo timestamp, o
  // que dá a latência (RTT). Qualquer frame recebido conta como sinal de vida;
  // sem nenhum por heartbeatTimeout, a conexão é dada como morta e fechada (o
  // ICE pode levar bem mais tempo para perceber).
  _startHeartbeat() {
    const { heartbeatInterval: interval, heartbeatTimeout: timeout } = this.core.opts;
    if (!interval) return;
    this.lastSeen = now();
    this._heartbeatTimer = unrefTimer(setInterval(() => {
      if (this.closed) return;
      const silent = now() - this.lastSeen;
      if (silent > timeout) {
        debug$d("peer %s sem resposta há %d ms, fechando", shortId(this.id), Math.round(silent));
        this._close("timeout");
        return;
      }
      if (this._shouldPing(interval, timeout)) this._sendPing();
    }, interval));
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
  _shouldPing(interval, timeout) {
    if (timeout < 3 * interval) return true;
    const t = now();
    const silent = t - this.lastSeen;
    if (this.isArbiter) {
      const busy = t - this._lastTrafficSeen < interval && t - this._lastTrafficSent < interval;
      return !busy;
    }
    return silent > 1.5 * interval || t - this._lastPong > LATENCY_REFRESH;
  }
  _sendPing() {
    const payload = new Uint8Array(PING_PAYLOAD_SIZE);
    new DataView(payload.buffer).setFloat64(0, now(), false);
    this.sendRaw(TYPES.PING, 0, 0, 0, payload);
  }
  _onPong(payload) {
    if (!payload || payload.byteLength !== PING_PAYLOAD_SIZE) return;
    const sentAt = new DataView(payload.buffer, payload.byteOffset, PING_PAYLOAD_SIZE).getFloat64(0, false);
    const rtt = now() - sentAt;
    if (!Number.isFinite(rtt) || rtt < 0 || rtt > 10 * 60 * 1e3) return;
    this.latency = Math.round(rtt);
    this._lastPong = now();
  }
  // Há transferência em andamento (mensagem de vários frames, arquivo, stream
  // ou mídia)? Usado para não fechar uma conexão no meio de uma transferência.
  isBusy() {
    if (this.closed) return false;
    const m = this.msg, s = this.streams;
    const localStreams = this.peer && Array.isArray(this.peer.streams) ? this.peer.streams.length : 0;
    return m.inFlight.size > 0 || m.recvBuffers.size > 0 || this.files.transfers.size > 0 || s.streams.size > 0 || s.writers.size > 0 || s.closing.size > 0 || this.media.activeStreams.size > 0 || localStreams > 0;
  }
  isAlive() {
    if (this.closed || !this.peer.connected) return false;
    const { heartbeatInterval, heartbeatTimeout } = this.core.opts;
    return !heartbeatInterval || now() - this.lastSeen <= heartbeatTimeout;
  }
  _dispatch(frame) {
    if (frame.type === TYPES.CREDIT) {
      if (frame.payload && frame.payload.byteLength >= 4) {
        const amount = new DataView(frame.payload.buffer, frame.payload.byteOffset).getUint32(0, false);
        this.flow.addCredits(frame.channelId, amount);
      }
      return;
    }
    if (frame.type === TYPES.MSG) {
      this.msg.handleMsg(frame, false);
    } else if (frame.type === TYPES.MSG_REPLY) {
      this.msg.handleMsg(frame, true);
    } else if (frame.type === TYPES.FILE_OFFER) {
      this.files.handleOffer(frame);
    } else if (frame.type >= 17 && frame.type <= 20) {
      this.files.handleControl(frame.type, frame);
    } else if (frame.type === TYPES.STREAM_OPEN) {
      this.streams.handleOpen(frame);
    } else if (frame.type === TYPES.STREAM_DATA) {
      this.streams.handleData(frame);
    } else if (frame.type === TYPES.STREAM_END) {
      this.streams.handleEnd(frame);
    } else if (frame.type === TYPES.ACK) {
      this.msg.handleAck(frame);
      this.files.handleControl(frame.type, frame);
      this.streams.handleAck(frame);
    } else if (frame.type === TYPES.ABORT) {
      this.msg.handleAbort(frame);
      this.files.handleControl(frame.type, frame);
      this.streams.handleAbort(frame);
    } else if (frame.type === TYPES.MEDIA_INFO) {
      this.media.handleMediaInfo(frame);
    } else if (frame.type === TYPES.PING) {
      if (frame.payload && frame.payload.byteLength === PING_PAYLOAD_SIZE) {
        this.sendRaw(TYPES.PONG, 0, 0, 0, frame.payload);
      }
    } else if (frame.type === TYPES.PONG) {
      this._onPong(frame.payload);
    } else if (frame.type === TYPES.RELAY) {
      if (this.core._relayMsg) this.core._relayMsg.receiveFromPeer(this, frame.payload);
    } else if (frame.type === TYPES.RENEGOTIATE) {
      let signalData;
      try {
        signalData = decodeMeta(frame.payload);
      } catch (e) {
        this.core.emit("error", new PeerlinkError("PROTOCOL", "Invalid RENEGOTIATE payload"));
        return;
      }
      try {
        this.peer.signal(signalData);
      } catch (e) {
        const err = new PeerlinkError("PROTOCOL", `Renegotiation failed: ${e && e.message ? e.message : e}`);
        err.cause = e;
        this.core.emit("error", err);
      }
    } else {
      this.core.emit("error", new PeerlinkError("PROTOCOL", `Unknown frame type: ${frame.type}`));
    }
  }
  // Fecha a conexão a pedido do app.
  close() {
    this._close("local");
  }
  _close(reason) {
    if (this.closed) return;
    this.closed = true;
    this._closeReason = reason;
    clearInterval(this._heartbeatTimer);
    this._heartbeatTimer = null;
    clearTimeout(this._handshakeTimer);
    this._handshakeTimer = null;
    this._heldFrames = null;
    if (this.core._handles) this.core._handles.delete(this);
    let removed = false;
    if (this.id && this.core.peers.get(this.id) === this) {
      this.core.peers.delete(this.id);
      removed = true;
    }
    if (this.ready) debug$d("peer %s fechado", shortId(this.id));
    this.flow.destroy();
    this.msg.destroy();
    this.files.destroy();
    this.streams.destroy();
    this.media.destroy();
    try {
      this.peer.destroy();
    } catch (e) {
    }
    this.emit("close");
    if (this.ready) this.core.emit("peerclose", this, reason);
    if (removed && typeof this.core._onPeerRemoved === "function") this.core._onPeerRemoved(this);
    if (!this.ready && this.authenticated && this._swarm && typeof this._swarm.onDuplicate === "function") {
      const existing = this.id && this.core.peers.get(this.id);
      if (existing && existing !== this && existing.isAlive()) this._swarm.onDuplicate(existing);
    }
  }
}
var commonjsGlobal = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : typeof global !== "undefined" ? global : typeof self !== "undefined" ? self : {};
function getDefaultExportFromCjs$1(x) {
  return x && x.__esModule && Object.prototype.hasOwnProperty.call(x, "default") ? x["default"] : x;
}
function getAugmentedNamespace(n) {
  if (n.__esModule) return n;
  var f = n.default;
  if (typeof f == "function") {
    var a = function a2() {
      if (this instanceof a2) {
        return Reflect.construct(f, arguments, this.constructor);
      }
      return f.apply(this, arguments);
    };
    a.prototype = f.prototype;
  } else a = {};
  Object.defineProperty(a, "__esModule", { value: true });
  Object.keys(n).forEach(function(k) {
    var d = Object.getOwnPropertyDescriptor(n, k);
    Object.defineProperty(a, k, d.get ? d : {
      enumerable: true,
      get: function() {
        return n[k];
      }
    });
  });
  return a;
}
var bittorrentTracker = { exports: {} };
function getDefaultExportFromCjs(x) {
  return x && x.__esModule && Object.prototype.hasOwnProperty.call(x, "default") ? x["default"] : x;
}
var browser$3 = { exports: {} };
var process = browser$3.exports = {};
var cachedSetTimeout;
var cachedClearTimeout;
function defaultSetTimout() {
  throw new Error("setTimeout has not been defined");
}
function defaultClearTimeout() {
  throw new Error("clearTimeout has not been defined");
}
(function() {
  try {
    if (typeof setTimeout === "function") {
      cachedSetTimeout = setTimeout;
    } else {
      cachedSetTimeout = defaultSetTimout;
    }
  } catch (e) {
    cachedSetTimeout = defaultSetTimout;
  }
  try {
    if (typeof clearTimeout === "function") {
      cachedClearTimeout = clearTimeout;
    } else {
      cachedClearTimeout = defaultClearTimeout;
    }
  } catch (e) {
    cachedClearTimeout = defaultClearTimeout;
  }
})();
function runTimeout(fun) {
  if (cachedSetTimeout === setTimeout) {
    return setTimeout(fun, 0);
  }
  if ((cachedSetTimeout === defaultSetTimout || !cachedSetTimeout) && setTimeout) {
    cachedSetTimeout = setTimeout;
    return setTimeout(fun, 0);
  }
  try {
    return cachedSetTimeout(fun, 0);
  } catch (e) {
    try {
      return cachedSetTimeout.call(null, fun, 0);
    } catch (e2) {
      return cachedSetTimeout.call(this, fun, 0);
    }
  }
}
function runClearTimeout(marker) {
  if (cachedClearTimeout === clearTimeout) {
    return clearTimeout(marker);
  }
  if ((cachedClearTimeout === defaultClearTimeout || !cachedClearTimeout) && clearTimeout) {
    cachedClearTimeout = clearTimeout;
    return clearTimeout(marker);
  }
  try {
    return cachedClearTimeout(marker);
  } catch (e) {
    try {
      return cachedClearTimeout.call(null, marker);
    } catch (e2) {
      return cachedClearTimeout.call(this, marker);
    }
  }
}
var queue = [];
var draining = false;
var currentQueue;
var queueIndex = -1;
function cleanUpNextTick() {
  if (!draining || !currentQueue) {
    return;
  }
  draining = false;
  if (currentQueue.length) {
    queue = currentQueue.concat(queue);
  } else {
    queueIndex = -1;
  }
  if (queue.length) {
    drainQueue();
  }
}
function drainQueue() {
  if (draining) {
    return;
  }
  var timeout = runTimeout(cleanUpNextTick);
  draining = true;
  var len = queue.length;
  while (len) {
    currentQueue = queue;
    queue = [];
    while (++queueIndex < len) {
      if (currentQueue) {
        currentQueue[queueIndex].run();
      }
    }
    queueIndex = -1;
    len = queue.length;
  }
  currentQueue = null;
  draining = false;
  runClearTimeout(timeout);
}
process.nextTick = function(fun) {
  var args = new Array(arguments.length - 1);
  if (arguments.length > 1) {
    for (var i = 1; i < arguments.length; i++) {
      args[i - 1] = arguments[i];
    }
  }
  queue.push(new Item(fun, args));
  if (queue.length === 1 && !draining) {
    runTimeout(drainQueue);
  }
};
function Item(fun, array) {
  this.fun = fun;
  this.array = array;
}
Item.prototype.run = function() {
  this.fun.apply(null, this.array);
};
process.title = "browser";
process.browser = true;
process.env = {};
process.argv = [];
process.version = "";
process.versions = {};
function noop$3() {
}
process.on = noop$3;
process.addListener = noop$3;
process.once = noop$3;
process.off = noop$3;
process.removeListener = noop$3;
process.removeAllListeners = noop$3;
process.emit = noop$3;
process.prependListener = noop$3;
process.prependOnceListener = noop$3;
process.listeners = function(name) {
  return [];
};
process.binding = function(name) {
  throw new Error("process.binding is not supported");
};
process.cwd = function() {
  return "/";
};
process.chdir = function(dir) {
  throw new Error("process.chdir is not supported");
};
process.umask = function() {
  return 0;
};
var browserExports$2 = browser$3.exports;
const process$1 = /* @__PURE__ */ getDefaultExportFromCjs(browserExports$2);
var dist = {};
(function(exports) {
  Object.defineProperties(exports, { __esModule: { value: true }, [Symbol.toStringTag]: { value: "Module" } });
  var buffer = {};
  var base64Js = {};
  base64Js.byteLength = byteLength;
  base64Js.toByteArray = toByteArray;
  base64Js.fromByteArray = fromByteArray;
  var lookup = [];
  var revLookup = [];
  var Arr = typeof Uint8Array !== "undefined" ? Uint8Array : Array;
  var code = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  for (var i = 0, len = code.length; i < len; ++i) {
    lookup[i] = code[i];
    revLookup[code.charCodeAt(i)] = i;
  }
  revLookup["-".charCodeAt(0)] = 62;
  revLookup["_".charCodeAt(0)] = 63;
  function getLens(b64) {
    var len2 = b64.length;
    if (len2 % 4 > 0) {
      throw new Error("Invalid string. Length must be a multiple of 4");
    }
    var validLen = b64.indexOf("=");
    if (validLen === -1) validLen = len2;
    var placeHoldersLen = validLen === len2 ? 0 : 4 - validLen % 4;
    return [validLen, placeHoldersLen];
  }
  function byteLength(b64) {
    var lens = getLens(b64);
    var validLen = lens[0];
    var placeHoldersLen = lens[1];
    return (validLen + placeHoldersLen) * 3 / 4 - placeHoldersLen;
  }
  function _byteLength(b64, validLen, placeHoldersLen) {
    return (validLen + placeHoldersLen) * 3 / 4 - placeHoldersLen;
  }
  function toByteArray(b64) {
    var tmp;
    var lens = getLens(b64);
    var validLen = lens[0];
    var placeHoldersLen = lens[1];
    var arr = new Arr(_byteLength(b64, validLen, placeHoldersLen));
    var curByte = 0;
    var len2 = placeHoldersLen > 0 ? validLen - 4 : validLen;
    var i2;
    for (i2 = 0; i2 < len2; i2 += 4) {
      tmp = revLookup[b64.charCodeAt(i2)] << 18 | revLookup[b64.charCodeAt(i2 + 1)] << 12 | revLookup[b64.charCodeAt(i2 + 2)] << 6 | revLookup[b64.charCodeAt(i2 + 3)];
      arr[curByte++] = tmp >> 16 & 255;
      arr[curByte++] = tmp >> 8 & 255;
      arr[curByte++] = tmp & 255;
    }
    if (placeHoldersLen === 2) {
      tmp = revLookup[b64.charCodeAt(i2)] << 2 | revLookup[b64.charCodeAt(i2 + 1)] >> 4;
      arr[curByte++] = tmp & 255;
    }
    if (placeHoldersLen === 1) {
      tmp = revLookup[b64.charCodeAt(i2)] << 10 | revLookup[b64.charCodeAt(i2 + 1)] << 4 | revLookup[b64.charCodeAt(i2 + 2)] >> 2;
      arr[curByte++] = tmp >> 8 & 255;
      arr[curByte++] = tmp & 255;
    }
    return arr;
  }
  function tripletToBase64(num) {
    return lookup[num >> 18 & 63] + lookup[num >> 12 & 63] + lookup[num >> 6 & 63] + lookup[num & 63];
  }
  function encodeChunk(uint8, start, end) {
    var tmp;
    var output = [];
    for (var i2 = start; i2 < end; i2 += 3) {
      tmp = (uint8[i2] << 16 & 16711680) + (uint8[i2 + 1] << 8 & 65280) + (uint8[i2 + 2] & 255);
      output.push(tripletToBase64(tmp));
    }
    return output.join("");
  }
  function fromByteArray(uint8) {
    var tmp;
    var len2 = uint8.length;
    var extraBytes = len2 % 3;
    var parts = [];
    var maxChunkLength = 16383;
    for (var i2 = 0, len22 = len2 - extraBytes; i2 < len22; i2 += maxChunkLength) {
      parts.push(encodeChunk(uint8, i2, i2 + maxChunkLength > len22 ? len22 : i2 + maxChunkLength));
    }
    if (extraBytes === 1) {
      tmp = uint8[len2 - 1];
      parts.push(
        lookup[tmp >> 2] + lookup[tmp << 4 & 63] + "=="
      );
    } else if (extraBytes === 2) {
      tmp = (uint8[len2 - 2] << 8) + uint8[len2 - 1];
      parts.push(
        lookup[tmp >> 10] + lookup[tmp >> 4 & 63] + lookup[tmp << 2 & 63] + "="
      );
    }
    return parts.join("");
  }
  var ieee754 = {};
  /*! ieee754. BSD-3-Clause License. Feross Aboukhadijeh <https://feross.org/opensource> */
  ieee754.read = function(buffer2, offset, isLE2, mLen, nBytes) {
    var e, m;
    var eLen = nBytes * 8 - mLen - 1;
    var eMax = (1 << eLen) - 1;
    var eBias = eMax >> 1;
    var nBits = -7;
    var i2 = isLE2 ? nBytes - 1 : 0;
    var d = isLE2 ? -1 : 1;
    var s = buffer2[offset + i2];
    i2 += d;
    e = s & (1 << -nBits) - 1;
    s >>= -nBits;
    nBits += eLen;
    for (; nBits > 0; e = e * 256 + buffer2[offset + i2], i2 += d, nBits -= 8) {
    }
    m = e & (1 << -nBits) - 1;
    e >>= -nBits;
    nBits += mLen;
    for (; nBits > 0; m = m * 256 + buffer2[offset + i2], i2 += d, nBits -= 8) {
    }
    if (e === 0) {
      e = 1 - eBias;
    } else if (e === eMax) {
      return m ? NaN : (s ? -1 : 1) * Infinity;
    } else {
      m = m + Math.pow(2, mLen);
      e = e - eBias;
    }
    return (s ? -1 : 1) * m * Math.pow(2, e - mLen);
  };
  ieee754.write = function(buffer2, value, offset, isLE2, mLen, nBytes) {
    var e, m, c;
    var eLen = nBytes * 8 - mLen - 1;
    var eMax = (1 << eLen) - 1;
    var eBias = eMax >> 1;
    var rt = mLen === 23 ? Math.pow(2, -24) - Math.pow(2, -77) : 0;
    var i2 = isLE2 ? 0 : nBytes - 1;
    var d = isLE2 ? 1 : -1;
    var s = value < 0 || value === 0 && 1 / value < 0 ? 1 : 0;
    value = Math.abs(value);
    if (isNaN(value) || value === Infinity) {
      m = isNaN(value) ? 1 : 0;
      e = eMax;
    } else {
      e = Math.floor(Math.log(value) / Math.LN2);
      if (value * (c = Math.pow(2, -e)) < 1) {
        e--;
        c *= 2;
      }
      if (e + eBias >= 1) {
        value += rt / c;
      } else {
        value += rt * Math.pow(2, 1 - eBias);
      }
      if (value * c >= 2) {
        e++;
        c /= 2;
      }
      if (e + eBias >= eMax) {
        m = 0;
        e = eMax;
      } else if (e + eBias >= 1) {
        m = (value * c - 1) * Math.pow(2, mLen);
        e = e + eBias;
      } else {
        m = value * Math.pow(2, eBias - 1) * Math.pow(2, mLen);
        e = 0;
      }
    }
    for (; mLen >= 8; buffer2[offset + i2] = m & 255, i2 += d, m /= 256, mLen -= 8) {
    }
    e = e << mLen | m;
    eLen += mLen;
    for (; eLen > 0; buffer2[offset + i2] = e & 255, i2 += d, e /= 256, eLen -= 8) {
    }
    buffer2[offset + i2 - d] |= s * 128;
  };
  /*!
   * The buffer module from node.js, for the browser.
   *
   * @author   Feross Aboukhadijeh <https://feross.org>
   * @license  MIT
   */
  (function(exports2) {
    const base64 = base64Js;
    const ieee754$1 = ieee754;
    const customInspectSymbol = typeof Symbol === "function" && typeof Symbol["for"] === "function" ? Symbol["for"]("nodejs.util.inspect.custom") : null;
    exports2.Buffer = Buffer4;
    exports2.SlowBuffer = SlowBuffer;
    exports2.INSPECT_MAX_BYTES = 50;
    const K_MAX_LENGTH = 2147483647;
    exports2.kMaxLength = K_MAX_LENGTH;
    const { Uint8Array: GlobalUint8Array, ArrayBuffer: GlobalArrayBuffer, SharedArrayBuffer: GlobalSharedArrayBuffer } = globalThis;
    Buffer4.TYPED_ARRAY_SUPPORT = typedArraySupport();
    if (!Buffer4.TYPED_ARRAY_SUPPORT && typeof console !== "undefined" && typeof console.error === "function") {
      console.error(
        "This browser lacks typed array (Uint8Array) support which is required by `buffer` v5.x. Use `buffer` v4.x if you require old browser support."
      );
    }
    function typedArraySupport() {
      try {
        const arr = new GlobalUint8Array(1);
        const proto = { foo: function() {
          return 42;
        } };
        Object.setPrototypeOf(proto, GlobalUint8Array.prototype);
        Object.setPrototypeOf(arr, proto);
        return arr.foo() === 42;
      } catch (e) {
        return false;
      }
    }
    Object.defineProperty(Buffer4.prototype, "parent", {
      enumerable: true,
      get: function() {
        if (!Buffer4.isBuffer(this)) return void 0;
        return this.buffer;
      }
    });
    Object.defineProperty(Buffer4.prototype, "offset", {
      enumerable: true,
      get: function() {
        if (!Buffer4.isBuffer(this)) return void 0;
        return this.byteOffset;
      }
    });
    function createBuffer(length) {
      if (length > K_MAX_LENGTH) {
        throw new RangeError('The value "' + length + '" is invalid for option "size"');
      }
      const buf = new GlobalUint8Array(length);
      Object.setPrototypeOf(buf, Buffer4.prototype);
      return buf;
    }
    function Buffer4(arg, encodingOrOffset, length) {
      if (typeof arg === "number") {
        if (typeof encodingOrOffset === "string") {
          throw new TypeError(
            'The "string" argument must be of type string. Received type number'
          );
        }
        return allocUnsafe(arg);
      }
      return from(arg, encodingOrOffset, length);
    }
    Buffer4.poolSize = 8192;
    function from(value, encodingOrOffset, length) {
      if (typeof value === "string") {
        return fromString(value, encodingOrOffset);
      }
      if (GlobalArrayBuffer.isView(value)) {
        return fromArrayView(value);
      }
      if (value == null) {
        throw new TypeError(
          "The first argument must be one of type string, Buffer, ArrayBuffer, Array, or Array-like Object. Received type " + typeof value
        );
      }
      if (isInstance(value, GlobalArrayBuffer) || value && isInstance(value.buffer, GlobalArrayBuffer)) {
        return fromArrayBuffer(value, encodingOrOffset, length);
      }
      if (typeof GlobalSharedArrayBuffer !== "undefined" && (isInstance(value, GlobalSharedArrayBuffer) || value && isInstance(value.buffer, GlobalSharedArrayBuffer))) {
        return fromArrayBuffer(value, encodingOrOffset, length);
      }
      if (typeof value === "number") {
        throw new TypeError(
          'The "value" argument must not be of type number. Received type number'
        );
      }
      const valueOf = value.valueOf && value.valueOf();
      if (valueOf != null && valueOf !== value) {
        return Buffer4.from(valueOf, encodingOrOffset, length);
      }
      const b = fromObject(value);
      if (b) return b;
      if (typeof Symbol !== "undefined" && Symbol.toPrimitive != null && typeof value[Symbol.toPrimitive] === "function") {
        return Buffer4.from(value[Symbol.toPrimitive]("string"), encodingOrOffset, length);
      }
      throw new TypeError(
        "The first argument must be one of type string, Buffer, ArrayBuffer, Array, or Array-like Object. Received type " + typeof value
      );
    }
    Buffer4.from = function(value, encodingOrOffset, length) {
      return from(value, encodingOrOffset, length);
    };
    Object.setPrototypeOf(Buffer4.prototype, GlobalUint8Array.prototype);
    Object.setPrototypeOf(Buffer4, GlobalUint8Array);
    function assertSize(size) {
      if (typeof size !== "number") {
        throw new TypeError('"size" argument must be of type number');
      } else if (size < 0) {
        throw new RangeError('The value "' + size + '" is invalid for option "size"');
      }
    }
    function alloc(size, fill, encoding) {
      assertSize(size);
      if (size <= 0) {
        return createBuffer(size);
      }
      if (fill !== void 0) {
        return typeof encoding === "string" ? createBuffer(size).fill(fill, encoding) : createBuffer(size).fill(fill);
      }
      return createBuffer(size);
    }
    Buffer4.alloc = function(size, fill, encoding) {
      return alloc(size, fill, encoding);
    };
    function allocUnsafe(size) {
      assertSize(size);
      return createBuffer(size < 0 ? 0 : checked(size) | 0);
    }
    Buffer4.allocUnsafe = function(size) {
      return allocUnsafe(size);
    };
    Buffer4.allocUnsafeSlow = function(size) {
      return allocUnsafe(size);
    };
    function fromString(string, encoding) {
      if (typeof encoding !== "string" || encoding === "") {
        encoding = "utf8";
      }
      if (!Buffer4.isEncoding(encoding)) {
        throw new TypeError("Unknown encoding: " + encoding);
      }
      const length = byteLength2(string, encoding) | 0;
      let buf = createBuffer(length);
      const actual = buf.write(string, encoding);
      if (actual !== length) {
        buf = buf.slice(0, actual);
      }
      return buf;
    }
    function fromArrayLike(array) {
      const length = array.length < 0 ? 0 : checked(array.length) | 0;
      const buf = createBuffer(length);
      for (let i2 = 0; i2 < length; i2 += 1) {
        buf[i2] = array[i2] & 255;
      }
      return buf;
    }
    function fromArrayView(arrayView) {
      if (isInstance(arrayView, GlobalUint8Array)) {
        const copy = new GlobalUint8Array(arrayView);
        return fromArrayBuffer(copy.buffer, copy.byteOffset, copy.byteLength);
      }
      return fromArrayLike(arrayView);
    }
    function fromArrayBuffer(array, byteOffset, length) {
      if (byteOffset < 0 || array.byteLength < byteOffset) {
        throw new RangeError('"offset" is outside of buffer bounds');
      }
      if (array.byteLength < byteOffset + (length || 0)) {
        throw new RangeError('"length" is outside of buffer bounds');
      }
      let buf;
      if (byteOffset === void 0 && length === void 0) {
        buf = new GlobalUint8Array(array);
      } else if (length === void 0) {
        buf = new GlobalUint8Array(array, byteOffset);
      } else {
        buf = new GlobalUint8Array(array, byteOffset, length);
      }
      Object.setPrototypeOf(buf, Buffer4.prototype);
      return buf;
    }
    function fromObject(obj) {
      if (Buffer4.isBuffer(obj)) {
        const len2 = checked(obj.length) | 0;
        const buf = createBuffer(len2);
        if (buf.length === 0) {
          return buf;
        }
        obj.copy(buf, 0, 0, len2);
        return buf;
      }
      if (obj.length !== void 0) {
        if (typeof obj.length !== "number" || numberIsNaN(obj.length)) {
          return createBuffer(0);
        }
        return fromArrayLike(obj);
      }
      if (obj.type === "Buffer" && Array.isArray(obj.data)) {
        return fromArrayLike(obj.data);
      }
    }
    function checked(length) {
      if (length >= K_MAX_LENGTH) {
        throw new RangeError("Attempt to allocate Buffer larger than maximum size: 0x" + K_MAX_LENGTH.toString(16) + " bytes");
      }
      return length | 0;
    }
    function SlowBuffer(length) {
      if (+length != length) {
        length = 0;
      }
      return Buffer4.alloc(+length);
    }
    Buffer4.isBuffer = function isBuffer2(b) {
      return b != null && b._isBuffer === true && b !== Buffer4.prototype;
    };
    Buffer4.compare = function compare(a, b) {
      if (isInstance(a, GlobalUint8Array)) a = Buffer4.from(a, a.offset, a.byteLength);
      if (isInstance(b, GlobalUint8Array)) b = Buffer4.from(b, b.offset, b.byteLength);
      if (!Buffer4.isBuffer(a) || !Buffer4.isBuffer(b)) {
        throw new TypeError(
          'The "buf1", "buf2" arguments must be one of type Buffer or Uint8Array'
        );
      }
      if (a === b) return 0;
      let x = a.length;
      let y = b.length;
      for (let i2 = 0, len2 = Math.min(x, y); i2 < len2; ++i2) {
        if (a[i2] !== b[i2]) {
          x = a[i2];
          y = b[i2];
          break;
        }
      }
      if (x < y) return -1;
      if (y < x) return 1;
      return 0;
    };
    Buffer4.isEncoding = function isEncoding(encoding) {
      switch (String(encoding).toLowerCase()) {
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
          return true;
        default:
          return false;
      }
    };
    Buffer4.concat = function concat(list, length) {
      if (!Array.isArray(list)) {
        throw new TypeError('"list" argument must be an Array of Buffers');
      }
      if (list.length === 0) {
        return Buffer4.alloc(0);
      }
      let i2;
      if (length === void 0) {
        length = 0;
        for (i2 = 0; i2 < list.length; ++i2) {
          length += list[i2].length;
        }
      }
      const buffer2 = Buffer4.allocUnsafe(length);
      let pos = 0;
      for (i2 = 0; i2 < list.length; ++i2) {
        let buf = list[i2];
        if (isInstance(buf, GlobalUint8Array)) {
          if (pos + buf.length > buffer2.length) {
            if (!Buffer4.isBuffer(buf)) buf = Buffer4.from(buf);
            buf.copy(buffer2, pos);
          } else {
            GlobalUint8Array.prototype.set.call(
              buffer2,
              buf,
              pos
            );
          }
        } else if (!Buffer4.isBuffer(buf)) {
          throw new TypeError('"list" argument must be an Array of Buffers');
        } else {
          buf.copy(buffer2, pos);
        }
        pos += buf.length;
      }
      return buffer2;
    };
    function byteLength2(string, encoding) {
      if (Buffer4.isBuffer(string)) {
        return string.length;
      }
      if (GlobalArrayBuffer.isView(string) || isInstance(string, GlobalArrayBuffer)) {
        return string.byteLength;
      }
      if (typeof string !== "string") {
        throw new TypeError(
          'The "string" argument must be one of type string, Buffer, or ArrayBuffer. Received type ' + typeof string
        );
      }
      const len2 = string.length;
      const mustMatch = arguments.length > 2 && arguments[2] === true;
      if (!mustMatch && len2 === 0) return 0;
      let loweredCase = false;
      for (; ; ) {
        switch (encoding) {
          case "ascii":
          case "latin1":
          case "binary":
            return len2;
          case "utf8":
          case "utf-8":
            return utf8ToBytes2(string).length;
          case "ucs2":
          case "ucs-2":
          case "utf16le":
          case "utf-16le":
            return len2 * 2;
          case "hex":
            return len2 >>> 1;
          case "base64":
            return base64ToBytes(string).length;
          default:
            if (loweredCase) {
              return mustMatch ? -1 : utf8ToBytes2(string).length;
            }
            encoding = ("" + encoding).toLowerCase();
            loweredCase = true;
        }
      }
    }
    Buffer4.byteLength = byteLength2;
    function slowToString(encoding, start, end) {
      let loweredCase = false;
      if (start === void 0 || start < 0) {
        start = 0;
      }
      if (start > this.length) {
        return "";
      }
      if (end === void 0 || end > this.length) {
        end = this.length;
      }
      if (end <= 0) {
        return "";
      }
      end >>>= 0;
      start >>>= 0;
      if (end <= start) {
        return "";
      }
      if (!encoding) encoding = "utf8";
      while (true) {
        switch (encoding) {
          case "hex":
            return hexSlice(this, start, end);
          case "utf8":
          case "utf-8":
            return utf8Slice(this, start, end);
          case "ascii":
            return asciiSlice(this, start, end);
          case "latin1":
          case "binary":
            return latin1Slice(this, start, end);
          case "base64":
            return base64Slice(this, start, end);
          case "ucs2":
          case "ucs-2":
          case "utf16le":
          case "utf-16le":
            return utf16leSlice(this, start, end);
          default:
            if (loweredCase) throw new TypeError("Unknown encoding: " + encoding);
            encoding = (encoding + "").toLowerCase();
            loweredCase = true;
        }
      }
    }
    Buffer4.prototype._isBuffer = true;
    function swap(b, n, m) {
      const i2 = b[n];
      b[n] = b[m];
      b[m] = i2;
    }
    Buffer4.prototype.swap16 = function swap16() {
      const len2 = this.length;
      if (len2 % 2 !== 0) {
        throw new RangeError("Buffer size must be a multiple of 16-bits");
      }
      for (let i2 = 0; i2 < len2; i2 += 2) {
        swap(this, i2, i2 + 1);
      }
      return this;
    };
    Buffer4.prototype.swap32 = function swap32() {
      const len2 = this.length;
      if (len2 % 4 !== 0) {
        throw new RangeError("Buffer size must be a multiple of 32-bits");
      }
      for (let i2 = 0; i2 < len2; i2 += 4) {
        swap(this, i2, i2 + 3);
        swap(this, i2 + 1, i2 + 2);
      }
      return this;
    };
    Buffer4.prototype.swap64 = function swap64() {
      const len2 = this.length;
      if (len2 % 8 !== 0) {
        throw new RangeError("Buffer size must be a multiple of 64-bits");
      }
      for (let i2 = 0; i2 < len2; i2 += 8) {
        swap(this, i2, i2 + 7);
        swap(this, i2 + 1, i2 + 6);
        swap(this, i2 + 2, i2 + 5);
        swap(this, i2 + 3, i2 + 4);
      }
      return this;
    };
    Buffer4.prototype.toString = function toString() {
      const length = this.length;
      if (length === 0) return "";
      if (arguments.length === 0) return utf8Slice(this, 0, length);
      return slowToString.apply(this, arguments);
    };
    Buffer4.prototype.toLocaleString = Buffer4.prototype.toString;
    Buffer4.prototype.equals = function equals(b) {
      if (!Buffer4.isBuffer(b)) throw new TypeError("Argument must be a Buffer");
      if (this === b) return true;
      return Buffer4.compare(this, b) === 0;
    };
    Buffer4.prototype.inspect = function inspect() {
      let str = "";
      const max2 = exports2.INSPECT_MAX_BYTES;
      str = this.toString("hex", 0, max2).replace(/(.{2})/g, "$1 ").trim();
      if (this.length > max2) str += " ... ";
      return "<Buffer " + str + ">";
    };
    if (customInspectSymbol) {
      Buffer4.prototype[customInspectSymbol] = Buffer4.prototype.inspect;
    }
    Buffer4.prototype.compare = function compare(target, start, end, thisStart, thisEnd) {
      if (isInstance(target, GlobalUint8Array)) {
        target = Buffer4.from(target, target.offset, target.byteLength);
      }
      if (!Buffer4.isBuffer(target)) {
        throw new TypeError(
          'The "target" argument must be one of type Buffer or Uint8Array. Received type ' + typeof target
        );
      }
      if (start === void 0) {
        start = 0;
      }
      if (end === void 0) {
        end = target ? target.length : 0;
      }
      if (thisStart === void 0) {
        thisStart = 0;
      }
      if (thisEnd === void 0) {
        thisEnd = this.length;
      }
      if (start < 0 || end > target.length || thisStart < 0 || thisEnd > this.length) {
        throw new RangeError("out of range index");
      }
      if (thisStart >= thisEnd && start >= end) {
        return 0;
      }
      if (thisStart >= thisEnd) {
        return -1;
      }
      if (start >= end) {
        return 1;
      }
      start >>>= 0;
      end >>>= 0;
      thisStart >>>= 0;
      thisEnd >>>= 0;
      if (this === target) return 0;
      let x = thisEnd - thisStart;
      let y = end - start;
      const len2 = Math.min(x, y);
      const thisCopy = this.slice(thisStart, thisEnd);
      const targetCopy = target.slice(start, end);
      for (let i2 = 0; i2 < len2; ++i2) {
        if (thisCopy[i2] !== targetCopy[i2]) {
          x = thisCopy[i2];
          y = targetCopy[i2];
          break;
        }
      }
      if (x < y) return -1;
      if (y < x) return 1;
      return 0;
    };
    function bidirectionalIndexOf(buffer2, val, byteOffset, encoding, dir) {
      if (buffer2.length === 0) return -1;
      if (typeof byteOffset === "string") {
        encoding = byteOffset;
        byteOffset = 0;
      } else if (byteOffset > 2147483647) {
        byteOffset = 2147483647;
      } else if (byteOffset < -2147483648) {
        byteOffset = -2147483648;
      }
      byteOffset = +byteOffset;
      if (numberIsNaN(byteOffset)) {
        byteOffset = dir ? 0 : buffer2.length - 1;
      }
      if (byteOffset < 0) byteOffset = buffer2.length + byteOffset;
      if (byteOffset >= buffer2.length) {
        if (dir) return -1;
        else byteOffset = buffer2.length - 1;
      } else if (byteOffset < 0) {
        if (dir) byteOffset = 0;
        else return -1;
      }
      if (typeof val === "string") {
        val = Buffer4.from(val, encoding);
      }
      if (Buffer4.isBuffer(val)) {
        if (val.length === 0) {
          return -1;
        }
        return arrayIndexOf(buffer2, val, byteOffset, encoding, dir);
      } else if (typeof val === "number") {
        val = val & 255;
        if (typeof GlobalUint8Array.prototype.indexOf === "function") {
          if (dir) {
            return GlobalUint8Array.prototype.indexOf.call(buffer2, val, byteOffset);
          } else {
            return GlobalUint8Array.prototype.lastIndexOf.call(buffer2, val, byteOffset);
          }
        }
        return arrayIndexOf(buffer2, [val], byteOffset, encoding, dir);
      }
      throw new TypeError("val must be string, number or Buffer");
    }
    function arrayIndexOf(arr, val, byteOffset, encoding, dir) {
      let indexSize = 1;
      let arrLength = arr.length;
      let valLength = val.length;
      if (encoding !== void 0) {
        encoding = String(encoding).toLowerCase();
        if (encoding === "ucs2" || encoding === "ucs-2" || encoding === "utf16le" || encoding === "utf-16le") {
          if (arr.length < 2 || val.length < 2) {
            return -1;
          }
          indexSize = 2;
          arrLength /= 2;
          valLength /= 2;
          byteOffset /= 2;
        }
      }
      function read(buf, i3) {
        if (indexSize === 1) {
          return buf[i3];
        } else {
          return buf.readUInt16BE(i3 * indexSize);
        }
      }
      let i2;
      if (dir) {
        let foundIndex = -1;
        for (i2 = byteOffset; i2 < arrLength; i2++) {
          if (read(arr, i2) === read(val, foundIndex === -1 ? 0 : i2 - foundIndex)) {
            if (foundIndex === -1) foundIndex = i2;
            if (i2 - foundIndex + 1 === valLength) return foundIndex * indexSize;
          } else {
            if (foundIndex !== -1) i2 -= i2 - foundIndex;
            foundIndex = -1;
          }
        }
      } else {
        if (byteOffset + valLength > arrLength) byteOffset = arrLength - valLength;
        for (i2 = byteOffset; i2 >= 0; i2--) {
          let found = true;
          for (let j = 0; j < valLength; j++) {
            if (read(arr, i2 + j) !== read(val, j)) {
              found = false;
              break;
            }
          }
          if (found) return i2;
        }
      }
      return -1;
    }
    Buffer4.prototype.includes = function includes2(val, byteOffset, encoding) {
      return this.indexOf(val, byteOffset, encoding) !== -1;
    };
    Buffer4.prototype.indexOf = function indexOf2(val, byteOffset, encoding) {
      return bidirectionalIndexOf(this, val, byteOffset, encoding, true);
    };
    Buffer4.prototype.lastIndexOf = function lastIndexOf(val, byteOffset, encoding) {
      return bidirectionalIndexOf(this, val, byteOffset, encoding, false);
    };
    function hexWrite(buf, string, offset, length) {
      offset = Number(offset) || 0;
      const remaining = buf.length - offset;
      if (!length) {
        length = remaining;
      } else {
        length = Number(length);
        if (length > remaining) {
          length = remaining;
        }
      }
      const strLen = string.length;
      if (length > strLen / 2) {
        length = strLen / 2;
      }
      let i2;
      for (i2 = 0; i2 < length; ++i2) {
        const parsed = parseInt(string.substr(i2 * 2, 2), 16);
        if (numberIsNaN(parsed)) return i2;
        buf[offset + i2] = parsed;
      }
      return i2;
    }
    function utf8Write(buf, string, offset, length) {
      return blitBuffer(utf8ToBytes2(string, buf.length - offset), buf, offset, length);
    }
    function asciiWrite(buf, string, offset, length) {
      return blitBuffer(asciiToBytes(string), buf, offset, length);
    }
    function base64Write(buf, string, offset, length) {
      return blitBuffer(base64ToBytes(string), buf, offset, length);
    }
    function ucs2Write(buf, string, offset, length) {
      return blitBuffer(utf16leToBytes(string, buf.length - offset), buf, offset, length);
    }
    Buffer4.prototype.write = function write(string, offset, length, encoding) {
      if (offset === void 0) {
        encoding = "utf8";
        length = this.length;
        offset = 0;
      } else if (length === void 0 && typeof offset === "string") {
        encoding = offset;
        length = this.length;
        offset = 0;
      } else if (isFinite(offset)) {
        offset = offset >>> 0;
        if (isFinite(length)) {
          length = length >>> 0;
          if (encoding === void 0) encoding = "utf8";
        } else {
          encoding = length;
          length = void 0;
        }
      } else {
        throw new Error(
          "Buffer.write(string, encoding, offset[, length]) is no longer supported"
        );
      }
      const remaining = this.length - offset;
      if (length === void 0 || length > remaining) length = remaining;
      if (string.length > 0 && (length < 0 || offset < 0) || offset > this.length) {
        throw new RangeError("Attempt to write outside buffer bounds");
      }
      if (!encoding) encoding = "utf8";
      let loweredCase = false;
      for (; ; ) {
        switch (encoding) {
          case "hex":
            return hexWrite(this, string, offset, length);
          case "utf8":
          case "utf-8":
            return utf8Write(this, string, offset, length);
          case "ascii":
          case "latin1":
          case "binary":
            return asciiWrite(this, string, offset, length);
          case "base64":
            return base64Write(this, string, offset, length);
          case "ucs2":
          case "ucs-2":
          case "utf16le":
          case "utf-16le":
            return ucs2Write(this, string, offset, length);
          default:
            if (loweredCase) throw new TypeError("Unknown encoding: " + encoding);
            encoding = ("" + encoding).toLowerCase();
            loweredCase = true;
        }
      }
    };
    Buffer4.prototype.toJSON = function toJSON() {
      return {
        type: "Buffer",
        data: Array.prototype.slice.call(this._arr || this, 0)
      };
    };
    function base64Slice(buf, start, end) {
      if (start === 0 && end === buf.length) {
        return base64.fromByteArray(buf);
      } else {
        return base64.fromByteArray(buf.slice(start, end));
      }
    }
    function utf8Slice(buf, start, end) {
      end = Math.min(buf.length, end);
      const res = [];
      let i2 = start;
      while (i2 < end) {
        const firstByte = buf[i2];
        let codePoint = null;
        let bytesPerSequence = firstByte > 239 ? 4 : firstByte > 223 ? 3 : firstByte > 191 ? 2 : 1;
        if (i2 + bytesPerSequence <= end) {
          let secondByte, thirdByte, fourthByte, tempCodePoint;
          switch (bytesPerSequence) {
            case 1:
              if (firstByte < 128) {
                codePoint = firstByte;
              }
              break;
            case 2:
              secondByte = buf[i2 + 1];
              if ((secondByte & 192) === 128) {
                tempCodePoint = (firstByte & 31) << 6 | secondByte & 63;
                if (tempCodePoint > 127) {
                  codePoint = tempCodePoint;
                }
              }
              break;
            case 3:
              secondByte = buf[i2 + 1];
              thirdByte = buf[i2 + 2];
              if ((secondByte & 192) === 128 && (thirdByte & 192) === 128) {
                tempCodePoint = (firstByte & 15) << 12 | (secondByte & 63) << 6 | thirdByte & 63;
                if (tempCodePoint > 2047 && (tempCodePoint < 55296 || tempCodePoint > 57343)) {
                  codePoint = tempCodePoint;
                }
              }
              break;
            case 4:
              secondByte = buf[i2 + 1];
              thirdByte = buf[i2 + 2];
              fourthByte = buf[i2 + 3];
              if ((secondByte & 192) === 128 && (thirdByte & 192) === 128 && (fourthByte & 192) === 128) {
                tempCodePoint = (firstByte & 15) << 18 | (secondByte & 63) << 12 | (thirdByte & 63) << 6 | fourthByte & 63;
                if (tempCodePoint > 65535 && tempCodePoint < 1114112) {
                  codePoint = tempCodePoint;
                }
              }
          }
        }
        if (codePoint === null) {
          codePoint = 65533;
          bytesPerSequence = 1;
        } else if (codePoint > 65535) {
          codePoint -= 65536;
          res.push(codePoint >>> 10 & 1023 | 55296);
          codePoint = 56320 | codePoint & 1023;
        }
        res.push(codePoint);
        i2 += bytesPerSequence;
      }
      return decodeCodePointsArray(res);
    }
    const MAX_ARGUMENTS_LENGTH = 4096;
    function decodeCodePointsArray(codePoints) {
      const len2 = codePoints.length;
      if (len2 <= MAX_ARGUMENTS_LENGTH) {
        return String.fromCharCode.apply(String, codePoints);
      }
      let res = "";
      let i2 = 0;
      while (i2 < len2) {
        res += String.fromCharCode.apply(
          String,
          codePoints.slice(i2, i2 += MAX_ARGUMENTS_LENGTH)
        );
      }
      return res;
    }
    function asciiSlice(buf, start, end) {
      let ret = "";
      end = Math.min(buf.length, end);
      for (let i2 = start; i2 < end; ++i2) {
        ret += String.fromCharCode(buf[i2] & 127);
      }
      return ret;
    }
    function latin1Slice(buf, start, end) {
      let ret = "";
      end = Math.min(buf.length, end);
      for (let i2 = start; i2 < end; ++i2) {
        ret += String.fromCharCode(buf[i2]);
      }
      return ret;
    }
    function hexSlice(buf, start, end) {
      const len2 = buf.length;
      if (!start || start < 0) start = 0;
      if (!end || end < 0 || end > len2) end = len2;
      let out = "";
      for (let i2 = start; i2 < end; ++i2) {
        out += hexSliceLookupTable[buf[i2]];
      }
      return out;
    }
    function utf16leSlice(buf, start, end) {
      const bytes = buf.slice(start, end);
      let res = "";
      for (let i2 = 0; i2 < bytes.length - 1; i2 += 2) {
        res += String.fromCharCode(bytes[i2] + bytes[i2 + 1] * 256);
      }
      return res;
    }
    Buffer4.prototype.slice = function slice(start, end) {
      const len2 = this.length;
      start = ~~start;
      end = end === void 0 ? len2 : ~~end;
      if (start < 0) {
        start += len2;
        if (start < 0) start = 0;
      } else if (start > len2) {
        start = len2;
      }
      if (end < 0) {
        end += len2;
        if (end < 0) end = 0;
      } else if (end > len2) {
        end = len2;
      }
      if (end < start) end = start;
      const newBuf = this.subarray(start, end);
      Object.setPrototypeOf(newBuf, Buffer4.prototype);
      return newBuf;
    };
    function checkOffset(offset, ext, length) {
      if (offset % 1 !== 0 || offset < 0) throw new RangeError("offset is not uint");
      if (offset + ext > length) throw new RangeError("Trying to access beyond buffer length");
    }
    Buffer4.prototype.readUintLE = Buffer4.prototype.readUIntLE = function readUIntLE(offset, byteLength3, noAssert) {
      offset = offset >>> 0;
      byteLength3 = byteLength3 >>> 0;
      if (!noAssert) checkOffset(offset, byteLength3, this.length);
      let val = this[offset];
      let mul3 = 1;
      let i2 = 0;
      while (++i2 < byteLength3 && (mul3 *= 256)) {
        val += this[offset + i2] * mul3;
      }
      return val;
    };
    Buffer4.prototype.readUintBE = Buffer4.prototype.readUIntBE = function readUIntBE(offset, byteLength3, noAssert) {
      offset = offset >>> 0;
      byteLength3 = byteLength3 >>> 0;
      if (!noAssert) {
        checkOffset(offset, byteLength3, this.length);
      }
      let val = this[offset + --byteLength3];
      let mul3 = 1;
      while (byteLength3 > 0 && (mul3 *= 256)) {
        val += this[offset + --byteLength3] * mul3;
      }
      return val;
    };
    Buffer4.prototype.readUint8 = Buffer4.prototype.readUInt8 = function readUInt8(offset, noAssert) {
      offset = offset >>> 0;
      if (!noAssert) checkOffset(offset, 1, this.length);
      return this[offset];
    };
    Buffer4.prototype.readUint16LE = Buffer4.prototype.readUInt16LE = function readUInt16LE(offset, noAssert) {
      offset = offset >>> 0;
      if (!noAssert) checkOffset(offset, 2, this.length);
      return this[offset] | this[offset + 1] << 8;
    };
    Buffer4.prototype.readUint16BE = Buffer4.prototype.readUInt16BE = function readUInt16BE(offset, noAssert) {
      offset = offset >>> 0;
      if (!noAssert) checkOffset(offset, 2, this.length);
      return this[offset] << 8 | this[offset + 1];
    };
    Buffer4.prototype.readUint32LE = Buffer4.prototype.readUInt32LE = function readUInt32LE(offset, noAssert) {
      offset = offset >>> 0;
      if (!noAssert) checkOffset(offset, 4, this.length);
      return (this[offset] | this[offset + 1] << 8 | this[offset + 2] << 16) + this[offset + 3] * 16777216;
    };
    Buffer4.prototype.readUint32BE = Buffer4.prototype.readUInt32BE = function readUInt32BE(offset, noAssert) {
      offset = offset >>> 0;
      if (!noAssert) checkOffset(offset, 4, this.length);
      return this[offset] * 16777216 + (this[offset + 1] << 16 | this[offset + 2] << 8 | this[offset + 3]);
    };
    Buffer4.prototype.readBigUInt64LE = defineBigIntMethod(function readBigUInt64LE(offset) {
      offset = offset >>> 0;
      validateNumber(offset, "offset");
      const first = this[offset];
      const last = this[offset + 7];
      if (first === void 0 || last === void 0) {
        boundsError(offset, this.length - 8);
      }
      const lo = first + this[++offset] * 2 ** 8 + this[++offset] * 2 ** 16 + this[++offset] * 2 ** 24;
      const hi = this[++offset] + this[++offset] * 2 ** 8 + this[++offset] * 2 ** 16 + last * 2 ** 24;
      return BigInt(lo) + (BigInt(hi) << BigInt(32));
    });
    Buffer4.prototype.readBigUInt64BE = defineBigIntMethod(function readBigUInt64BE(offset) {
      offset = offset >>> 0;
      validateNumber(offset, "offset");
      const first = this[offset];
      const last = this[offset + 7];
      if (first === void 0 || last === void 0) {
        boundsError(offset, this.length - 8);
      }
      const hi = first * 2 ** 24 + this[++offset] * 2 ** 16 + this[++offset] * 2 ** 8 + this[++offset];
      const lo = this[++offset] * 2 ** 24 + this[++offset] * 2 ** 16 + this[++offset] * 2 ** 8 + last;
      return (BigInt(hi) << BigInt(32)) + BigInt(lo);
    });
    Buffer4.prototype.readIntLE = function readIntLE(offset, byteLength3, noAssert) {
      offset = offset >>> 0;
      byteLength3 = byteLength3 >>> 0;
      if (!noAssert) checkOffset(offset, byteLength3, this.length);
      let val = this[offset];
      let mul3 = 1;
      let i2 = 0;
      while (++i2 < byteLength3 && (mul3 *= 256)) {
        val += this[offset + i2] * mul3;
      }
      mul3 *= 128;
      if (val >= mul3) val -= Math.pow(2, 8 * byteLength3);
      return val;
    };
    Buffer4.prototype.readIntBE = function readIntBE(offset, byteLength3, noAssert) {
      offset = offset >>> 0;
      byteLength3 = byteLength3 >>> 0;
      if (!noAssert) checkOffset(offset, byteLength3, this.length);
      let i2 = byteLength3;
      let mul3 = 1;
      let val = this[offset + --i2];
      while (i2 > 0 && (mul3 *= 256)) {
        val += this[offset + --i2] * mul3;
      }
      mul3 *= 128;
      if (val >= mul3) val -= Math.pow(2, 8 * byteLength3);
      return val;
    };
    Buffer4.prototype.readInt8 = function readInt8(offset, noAssert) {
      offset = offset >>> 0;
      if (!noAssert) checkOffset(offset, 1, this.length);
      if (!(this[offset] & 128)) return this[offset];
      return (255 - this[offset] + 1) * -1;
    };
    Buffer4.prototype.readInt16LE = function readInt16LE(offset, noAssert) {
      offset = offset >>> 0;
      if (!noAssert) checkOffset(offset, 2, this.length);
      const val = this[offset] | this[offset + 1] << 8;
      return val & 32768 ? val | 4294901760 : val;
    };
    Buffer4.prototype.readInt16BE = function readInt16BE(offset, noAssert) {
      offset = offset >>> 0;
      if (!noAssert) checkOffset(offset, 2, this.length);
      const val = this[offset + 1] | this[offset] << 8;
      return val & 32768 ? val | 4294901760 : val;
    };
    Buffer4.prototype.readInt32LE = function readInt32LE(offset, noAssert) {
      offset = offset >>> 0;
      if (!noAssert) checkOffset(offset, 4, this.length);
      return this[offset] | this[offset + 1] << 8 | this[offset + 2] << 16 | this[offset + 3] << 24;
    };
    Buffer4.prototype.readInt32BE = function readInt32BE(offset, noAssert) {
      offset = offset >>> 0;
      if (!noAssert) checkOffset(offset, 4, this.length);
      return this[offset] << 24 | this[offset + 1] << 16 | this[offset + 2] << 8 | this[offset + 3];
    };
    Buffer4.prototype.readBigInt64LE = defineBigIntMethod(function readBigInt64LE(offset) {
      offset = offset >>> 0;
      validateNumber(offset, "offset");
      const first = this[offset];
      const last = this[offset + 7];
      if (first === void 0 || last === void 0) {
        boundsError(offset, this.length - 8);
      }
      const val = this[offset + 4] + this[offset + 5] * 2 ** 8 + this[offset + 6] * 2 ** 16 + (last << 24);
      return (BigInt(val) << BigInt(32)) + BigInt(first + this[++offset] * 2 ** 8 + this[++offset] * 2 ** 16 + this[++offset] * 2 ** 24);
    });
    Buffer4.prototype.readBigInt64BE = defineBigIntMethod(function readBigInt64BE(offset) {
      offset = offset >>> 0;
      validateNumber(offset, "offset");
      const first = this[offset];
      const last = this[offset + 7];
      if (first === void 0 || last === void 0) {
        boundsError(offset, this.length - 8);
      }
      const val = (first << 24) + // Overflow
      this[++offset] * 2 ** 16 + this[++offset] * 2 ** 8 + this[++offset];
      return (BigInt(val) << BigInt(32)) + BigInt(this[++offset] * 2 ** 24 + this[++offset] * 2 ** 16 + this[++offset] * 2 ** 8 + last);
    });
    Buffer4.prototype.readFloatLE = function readFloatLE(offset, noAssert) {
      offset = offset >>> 0;
      if (!noAssert) checkOffset(offset, 4, this.length);
      return ieee754$1.read(this, offset, true, 23, 4);
    };
    Buffer4.prototype.readFloatBE = function readFloatBE(offset, noAssert) {
      offset = offset >>> 0;
      if (!noAssert) checkOffset(offset, 4, this.length);
      return ieee754$1.read(this, offset, false, 23, 4);
    };
    Buffer4.prototype.readDoubleLE = function readDoubleLE(offset, noAssert) {
      offset = offset >>> 0;
      if (!noAssert) checkOffset(offset, 8, this.length);
      return ieee754$1.read(this, offset, true, 52, 8);
    };
    Buffer4.prototype.readDoubleBE = function readDoubleBE(offset, noAssert) {
      offset = offset >>> 0;
      if (!noAssert) checkOffset(offset, 8, this.length);
      return ieee754$1.read(this, offset, false, 52, 8);
    };
    function checkInt(buf, value, offset, ext, max2, min2) {
      if (!Buffer4.isBuffer(buf)) throw new TypeError('"buffer" argument must be a Buffer instance');
      if (value > max2 || value < min2) throw new RangeError('"value" argument is out of bounds');
      if (offset + ext > buf.length) throw new RangeError("Index out of range");
    }
    Buffer4.prototype.writeUintLE = Buffer4.prototype.writeUIntLE = function writeUIntLE(value, offset, byteLength3, noAssert) {
      value = +value;
      offset = offset >>> 0;
      byteLength3 = byteLength3 >>> 0;
      if (!noAssert) {
        const maxBytes = Math.pow(2, 8 * byteLength3) - 1;
        checkInt(this, value, offset, byteLength3, maxBytes, 0);
      }
      let mul3 = 1;
      let i2 = 0;
      this[offset] = value & 255;
      while (++i2 < byteLength3 && (mul3 *= 256)) {
        this[offset + i2] = value / mul3 & 255;
      }
      return offset + byteLength3;
    };
    Buffer4.prototype.writeUintBE = Buffer4.prototype.writeUIntBE = function writeUIntBE(value, offset, byteLength3, noAssert) {
      value = +value;
      offset = offset >>> 0;
      byteLength3 = byteLength3 >>> 0;
      if (!noAssert) {
        const maxBytes = Math.pow(2, 8 * byteLength3) - 1;
        checkInt(this, value, offset, byteLength3, maxBytes, 0);
      }
      let i2 = byteLength3 - 1;
      let mul3 = 1;
      this[offset + i2] = value & 255;
      while (--i2 >= 0 && (mul3 *= 256)) {
        this[offset + i2] = value / mul3 & 255;
      }
      return offset + byteLength3;
    };
    Buffer4.prototype.writeUint8 = Buffer4.prototype.writeUInt8 = function writeUInt8(value, offset, noAssert) {
      value = +value;
      offset = offset >>> 0;
      if (!noAssert) checkInt(this, value, offset, 1, 255, 0);
      this[offset] = value & 255;
      return offset + 1;
    };
    Buffer4.prototype.writeUint16LE = Buffer4.prototype.writeUInt16LE = function writeUInt16LE(value, offset, noAssert) {
      value = +value;
      offset = offset >>> 0;
      if (!noAssert) checkInt(this, value, offset, 2, 65535, 0);
      this[offset] = value & 255;
      this[offset + 1] = value >>> 8;
      return offset + 2;
    };
    Buffer4.prototype.writeUint16BE = Buffer4.prototype.writeUInt16BE = function writeUInt16BE(value, offset, noAssert) {
      value = +value;
      offset = offset >>> 0;
      if (!noAssert) checkInt(this, value, offset, 2, 65535, 0);
      this[offset] = value >>> 8;
      this[offset + 1] = value & 255;
      return offset + 2;
    };
    Buffer4.prototype.writeUint32LE = Buffer4.prototype.writeUInt32LE = function writeUInt32LE(value, offset, noAssert) {
      value = +value;
      offset = offset >>> 0;
      if (!noAssert) checkInt(this, value, offset, 4, 4294967295, 0);
      this[offset + 3] = value >>> 24;
      this[offset + 2] = value >>> 16;
      this[offset + 1] = value >>> 8;
      this[offset] = value & 255;
      return offset + 4;
    };
    Buffer4.prototype.writeUint32BE = Buffer4.prototype.writeUInt32BE = function writeUInt32BE(value, offset, noAssert) {
      value = +value;
      offset = offset >>> 0;
      if (!noAssert) checkInt(this, value, offset, 4, 4294967295, 0);
      this[offset] = value >>> 24;
      this[offset + 1] = value >>> 16;
      this[offset + 2] = value >>> 8;
      this[offset + 3] = value & 255;
      return offset + 4;
    };
    function wrtBigUInt64LE(buf, value, offset, min2, max2) {
      checkIntBI(value, min2, max2, buf, offset, 7);
      let lo = Number(value & BigInt(4294967295));
      buf[offset++] = lo;
      lo = lo >> 8;
      buf[offset++] = lo;
      lo = lo >> 8;
      buf[offset++] = lo;
      lo = lo >> 8;
      buf[offset++] = lo;
      let hi = Number(value >> BigInt(32) & BigInt(4294967295));
      buf[offset++] = hi;
      hi = hi >> 8;
      buf[offset++] = hi;
      hi = hi >> 8;
      buf[offset++] = hi;
      hi = hi >> 8;
      buf[offset++] = hi;
      return offset;
    }
    function wrtBigUInt64BE(buf, value, offset, min2, max2) {
      checkIntBI(value, min2, max2, buf, offset, 7);
      let lo = Number(value & BigInt(4294967295));
      buf[offset + 7] = lo;
      lo = lo >> 8;
      buf[offset + 6] = lo;
      lo = lo >> 8;
      buf[offset + 5] = lo;
      lo = lo >> 8;
      buf[offset + 4] = lo;
      let hi = Number(value >> BigInt(32) & BigInt(4294967295));
      buf[offset + 3] = hi;
      hi = hi >> 8;
      buf[offset + 2] = hi;
      hi = hi >> 8;
      buf[offset + 1] = hi;
      hi = hi >> 8;
      buf[offset] = hi;
      return offset + 8;
    }
    Buffer4.prototype.writeBigUInt64LE = defineBigIntMethod(function writeBigUInt64LE(value, offset = 0) {
      return wrtBigUInt64LE(this, value, offset, BigInt(0), BigInt("0xffffffffffffffff"));
    });
    Buffer4.prototype.writeBigUInt64BE = defineBigIntMethod(function writeBigUInt64BE(value, offset = 0) {
      return wrtBigUInt64BE(this, value, offset, BigInt(0), BigInt("0xffffffffffffffff"));
    });
    Buffer4.prototype.writeIntLE = function writeIntLE(value, offset, byteLength3, noAssert) {
      value = +value;
      offset = offset >>> 0;
      if (!noAssert) {
        const limit = Math.pow(2, 8 * byteLength3 - 1);
        checkInt(this, value, offset, byteLength3, limit - 1, -limit);
      }
      let i2 = 0;
      let mul3 = 1;
      let sub = 0;
      this[offset] = value & 255;
      while (++i2 < byteLength3 && (mul3 *= 256)) {
        if (value < 0 && sub === 0 && this[offset + i2 - 1] !== 0) {
          sub = 1;
        }
        this[offset + i2] = (value / mul3 >> 0) - sub & 255;
      }
      return offset + byteLength3;
    };
    Buffer4.prototype.writeIntBE = function writeIntBE(value, offset, byteLength3, noAssert) {
      value = +value;
      offset = offset >>> 0;
      if (!noAssert) {
        const limit = Math.pow(2, 8 * byteLength3 - 1);
        checkInt(this, value, offset, byteLength3, limit - 1, -limit);
      }
      let i2 = byteLength3 - 1;
      let mul3 = 1;
      let sub = 0;
      this[offset + i2] = value & 255;
      while (--i2 >= 0 && (mul3 *= 256)) {
        if (value < 0 && sub === 0 && this[offset + i2 + 1] !== 0) {
          sub = 1;
        }
        this[offset + i2] = (value / mul3 >> 0) - sub & 255;
      }
      return offset + byteLength3;
    };
    Buffer4.prototype.writeInt8 = function writeInt8(value, offset, noAssert) {
      value = +value;
      offset = offset >>> 0;
      if (!noAssert) checkInt(this, value, offset, 1, 127, -128);
      if (value < 0) value = 255 + value + 1;
      this[offset] = value & 255;
      return offset + 1;
    };
    Buffer4.prototype.writeInt16LE = function writeInt16LE(value, offset, noAssert) {
      value = +value;
      offset = offset >>> 0;
      if (!noAssert) checkInt(this, value, offset, 2, 32767, -32768);
      this[offset] = value & 255;
      this[offset + 1] = value >>> 8;
      return offset + 2;
    };
    Buffer4.prototype.writeInt16BE = function writeInt16BE(value, offset, noAssert) {
      value = +value;
      offset = offset >>> 0;
      if (!noAssert) checkInt(this, value, offset, 2, 32767, -32768);
      this[offset] = value >>> 8;
      this[offset + 1] = value & 255;
      return offset + 2;
    };
    Buffer4.prototype.writeInt32LE = function writeInt32LE(value, offset, noAssert) {
      value = +value;
      offset = offset >>> 0;
      if (!noAssert) checkInt(this, value, offset, 4, 2147483647, -2147483648);
      this[offset] = value & 255;
      this[offset + 1] = value >>> 8;
      this[offset + 2] = value >>> 16;
      this[offset + 3] = value >>> 24;
      return offset + 4;
    };
    Buffer4.prototype.writeInt32BE = function writeInt32BE(value, offset, noAssert) {
      value = +value;
      offset = offset >>> 0;
      if (!noAssert) checkInt(this, value, offset, 4, 2147483647, -2147483648);
      if (value < 0) value = 4294967295 + value + 1;
      this[offset] = value >>> 24;
      this[offset + 1] = value >>> 16;
      this[offset + 2] = value >>> 8;
      this[offset + 3] = value & 255;
      return offset + 4;
    };
    Buffer4.prototype.writeBigInt64LE = defineBigIntMethod(function writeBigInt64LE(value, offset = 0) {
      return wrtBigUInt64LE(this, value, offset, -BigInt("0x8000000000000000"), BigInt("0x7fffffffffffffff"));
    });
    Buffer4.prototype.writeBigInt64BE = defineBigIntMethod(function writeBigInt64BE(value, offset = 0) {
      return wrtBigUInt64BE(this, value, offset, -BigInt("0x8000000000000000"), BigInt("0x7fffffffffffffff"));
    });
    function checkIEEE754(buf, value, offset, ext, max2, min2) {
      if (offset + ext > buf.length) throw new RangeError("Index out of range");
      if (offset < 0) throw new RangeError("Index out of range");
    }
    function writeFloat(buf, value, offset, littleEndian, noAssert) {
      value = +value;
      offset = offset >>> 0;
      if (!noAssert) {
        checkIEEE754(buf, value, offset, 4);
      }
      ieee754$1.write(buf, value, offset, littleEndian, 23, 4);
      return offset + 4;
    }
    Buffer4.prototype.writeFloatLE = function writeFloatLE(value, offset, noAssert) {
      return writeFloat(this, value, offset, true, noAssert);
    };
    Buffer4.prototype.writeFloatBE = function writeFloatBE(value, offset, noAssert) {
      return writeFloat(this, value, offset, false, noAssert);
    };
    function writeDouble(buf, value, offset, littleEndian, noAssert) {
      value = +value;
      offset = offset >>> 0;
      if (!noAssert) {
        checkIEEE754(buf, value, offset, 8);
      }
      ieee754$1.write(buf, value, offset, littleEndian, 52, 8);
      return offset + 8;
    }
    Buffer4.prototype.writeDoubleLE = function writeDoubleLE(value, offset, noAssert) {
      return writeDouble(this, value, offset, true, noAssert);
    };
    Buffer4.prototype.writeDoubleBE = function writeDoubleBE(value, offset, noAssert) {
      return writeDouble(this, value, offset, false, noAssert);
    };
    Buffer4.prototype.copy = function copy(target, targetStart, start, end) {
      if (!Buffer4.isBuffer(target)) throw new TypeError("argument should be a Buffer");
      if (!start) start = 0;
      if (!end && end !== 0) end = this.length;
      if (targetStart >= target.length) targetStart = target.length;
      if (!targetStart) targetStart = 0;
      if (end > 0 && end < start) end = start;
      if (end === start) return 0;
      if (target.length === 0 || this.length === 0) return 0;
      if (targetStart < 0) {
        throw new RangeError("targetStart out of bounds");
      }
      if (start < 0 || start >= this.length) throw new RangeError("Index out of range");
      if (end < 0) throw new RangeError("sourceEnd out of bounds");
      if (end > this.length) end = this.length;
      if (target.length - targetStart < end - start) {
        end = target.length - targetStart + start;
      }
      const len2 = end - start;
      if (this === target && typeof GlobalUint8Array.prototype.copyWithin === "function") {
        this.copyWithin(targetStart, start, end);
      } else {
        GlobalUint8Array.prototype.set.call(
          target,
          this.subarray(start, end),
          targetStart
        );
      }
      return len2;
    };
    Buffer4.prototype.fill = function fill(val, start, end, encoding) {
      if (typeof val === "string") {
        if (typeof start === "string") {
          encoding = start;
          start = 0;
          end = this.length;
        } else if (typeof end === "string") {
          encoding = end;
          end = this.length;
        }
        if (encoding !== void 0 && typeof encoding !== "string") {
          throw new TypeError("encoding must be a string");
        }
        if (typeof encoding === "string" && !Buffer4.isEncoding(encoding)) {
          throw new TypeError("Unknown encoding: " + encoding);
        }
        if (val.length === 1) {
          const code2 = val.charCodeAt(0);
          if (encoding === "utf8" && code2 < 128 || encoding === "latin1") {
            val = code2;
          }
        }
      } else if (typeof val === "number") {
        val = val & 255;
      } else if (typeof val === "boolean") {
        val = Number(val);
      }
      if (start < 0 || this.length < start || this.length < end) {
        throw new RangeError("Out of range index");
      }
      if (end <= start) {
        return this;
      }
      start = start >>> 0;
      end = end === void 0 ? this.length : end >>> 0;
      if (!val) val = 0;
      let i2;
      if (typeof val === "number") {
        for (i2 = start; i2 < end; ++i2) {
          this[i2] = val;
        }
      } else {
        const bytes = Buffer4.isBuffer(val) ? val : Buffer4.from(val, encoding);
        const len2 = bytes.length;
        if (len2 === 0) {
          throw new TypeError('The value "' + val + '" is invalid for argument "value"');
        }
        for (i2 = 0; i2 < end - start; ++i2) {
          this[i2 + start] = bytes[i2 % len2];
        }
      }
      return this;
    };
    const errors = {};
    function E(sym, getMessage, Base) {
      errors[sym] = class NodeError extends Base {
        constructor() {
          super();
          Object.defineProperty(this, "message", {
            value: getMessage.apply(this, arguments),
            writable: true,
            configurable: true
          });
          this.name = `${this.name} [${sym}]`;
          this.stack;
          delete this.name;
        }
        get code() {
          return sym;
        }
        set code(value) {
          Object.defineProperty(this, "code", {
            configurable: true,
            enumerable: true,
            value,
            writable: true
          });
        }
        toString() {
          return `${this.name} [${sym}]: ${this.message}`;
        }
      };
    }
    E(
      "ERR_BUFFER_OUT_OF_BOUNDS",
      function(name) {
        if (name) {
          return `${name} is outside of buffer bounds`;
        }
        return "Attempt to access memory outside buffer bounds";
      },
      RangeError
    );
    E(
      "ERR_INVALID_ARG_TYPE",
      function(name, actual) {
        return `The "${name}" argument must be of type number. Received type ${typeof actual}`;
      },
      TypeError
    );
    E(
      "ERR_OUT_OF_RANGE",
      function(str, range2, input) {
        let msg = `The value of "${str}" is out of range.`;
        let received = input;
        if (Number.isInteger(input) && Math.abs(input) > 2 ** 32) {
          received = addNumericalSeparator(String(input));
        } else if (typeof input === "bigint") {
          received = String(input);
          if (input > BigInt(2) ** BigInt(32) || input < -(BigInt(2) ** BigInt(32))) {
            received = addNumericalSeparator(received);
          }
          received += "n";
        }
        msg += ` It must be ${range2}. Received ${received}`;
        return msg;
      },
      RangeError
    );
    function addNumericalSeparator(val) {
      let res = "";
      let i2 = val.length;
      const start = val[0] === "-" ? 1 : 0;
      for (; i2 >= start + 4; i2 -= 3) {
        res = `_${val.slice(i2 - 3, i2)}${res}`;
      }
      return `${val.slice(0, i2)}${res}`;
    }
    function checkBounds(buf, offset, byteLength3) {
      validateNumber(offset, "offset");
      if (buf[offset] === void 0 || buf[offset + byteLength3] === void 0) {
        boundsError(offset, buf.length - (byteLength3 + 1));
      }
    }
    function checkIntBI(value, min2, max2, buf, offset, byteLength3) {
      if (value > max2 || value < min2) {
        const n = typeof min2 === "bigint" ? "n" : "";
        let range2;
        {
          if (min2 === 0 || min2 === BigInt(0)) {
            range2 = `>= 0${n} and < 2${n} ** ${(byteLength3 + 1) * 8}${n}`;
          } else {
            range2 = `>= -(2${n} ** ${(byteLength3 + 1) * 8 - 1}${n}) and < 2 ** ${(byteLength3 + 1) * 8 - 1}${n}`;
          }
        }
        throw new errors.ERR_OUT_OF_RANGE("value", range2, value);
      }
      checkBounds(buf, offset, byteLength3);
    }
    function validateNumber(value, name) {
      if (typeof value !== "number") {
        throw new errors.ERR_INVALID_ARG_TYPE(name, "number", value);
      }
    }
    function boundsError(value, length, type2) {
      if (Math.floor(value) !== value) {
        validateNumber(value, type2);
        throw new errors.ERR_OUT_OF_RANGE("offset", "an integer", value);
      }
      if (length < 0) {
        throw new errors.ERR_BUFFER_OUT_OF_BOUNDS();
      }
      throw new errors.ERR_OUT_OF_RANGE(
        "offset",
        `>= ${0} and <= ${length}`,
        value
      );
    }
    const INVALID_BASE64_RE = /[^+/0-9A-Za-z-_]/g;
    function base64clean(str) {
      str = str.split("=")[0];
      str = str.trim().replace(INVALID_BASE64_RE, "");
      if (str.length < 2) return "";
      while (str.length % 4 !== 0) {
        str = str + "=";
      }
      return str;
    }
    function utf8ToBytes2(string, units) {
      units = units || Infinity;
      let codePoint;
      const length = string.length;
      let leadSurrogate = null;
      const bytes = [];
      for (let i2 = 0; i2 < length; ++i2) {
        codePoint = string.charCodeAt(i2);
        if (codePoint > 55295 && codePoint < 57344) {
          if (!leadSurrogate) {
            if (codePoint > 56319) {
              if ((units -= 3) > -1) bytes.push(239, 191, 189);
              continue;
            } else if (i2 + 1 === length) {
              if ((units -= 3) > -1) bytes.push(239, 191, 189);
              continue;
            }
            leadSurrogate = codePoint;
            continue;
          }
          if (codePoint < 56320) {
            if ((units -= 3) > -1) bytes.push(239, 191, 189);
            leadSurrogate = codePoint;
            continue;
          }
          codePoint = (leadSurrogate - 55296 << 10 | codePoint - 56320) + 65536;
        } else if (leadSurrogate) {
          if ((units -= 3) > -1) bytes.push(239, 191, 189);
        }
        leadSurrogate = null;
        if (codePoint < 128) {
          if ((units -= 1) < 0) break;
          bytes.push(codePoint);
        } else if (codePoint < 2048) {
          if ((units -= 2) < 0) break;
          bytes.push(
            codePoint >> 6 | 192,
            codePoint & 63 | 128
          );
        } else if (codePoint < 65536) {
          if ((units -= 3) < 0) break;
          bytes.push(
            codePoint >> 12 | 224,
            codePoint >> 6 & 63 | 128,
            codePoint & 63 | 128
          );
        } else if (codePoint < 1114112) {
          if ((units -= 4) < 0) break;
          bytes.push(
            codePoint >> 18 | 240,
            codePoint >> 12 & 63 | 128,
            codePoint >> 6 & 63 | 128,
            codePoint & 63 | 128
          );
        } else {
          throw new Error("Invalid code point");
        }
      }
      return bytes;
    }
    function asciiToBytes(str) {
      const byteArray = [];
      for (let i2 = 0; i2 < str.length; ++i2) {
        byteArray.push(str.charCodeAt(i2) & 255);
      }
      return byteArray;
    }
    function utf16leToBytes(str, units) {
      let c, hi, lo;
      const byteArray = [];
      for (let i2 = 0; i2 < str.length; ++i2) {
        if ((units -= 2) < 0) break;
        c = str.charCodeAt(i2);
        hi = c >> 8;
        lo = c % 256;
        byteArray.push(lo);
        byteArray.push(hi);
      }
      return byteArray;
    }
    function base64ToBytes(str) {
      return base64.toByteArray(base64clean(str));
    }
    function blitBuffer(src, dst, offset, length) {
      let i2;
      for (i2 = 0; i2 < length; ++i2) {
        if (i2 + offset >= dst.length || i2 >= src.length) break;
        dst[i2 + offset] = src[i2];
      }
      return i2;
    }
    function isInstance(obj, type2) {
      return obj instanceof type2 || obj != null && obj.constructor != null && obj.constructor.name != null && obj.constructor.name === type2.name;
    }
    function numberIsNaN(obj) {
      return obj !== obj;
    }
    const hexSliceLookupTable = function() {
      const alphabet = "0123456789abcdef";
      const table = new Array(256);
      for (let i2 = 0; i2 < 16; ++i2) {
        const i16 = i2 * 16;
        for (let j = 0; j < 16; ++j) {
          table[i16 + j] = alphabet[i2] + alphabet[j];
        }
      }
      return table;
    }();
    function defineBigIntMethod(fn2) {
      return typeof BigInt === "undefined" ? BufferBigIntNotDefined : fn2;
    }
    function BufferBigIntNotDefined() {
      throw new Error("BigInt not supported");
    }
  })(buffer);
  const Buffer3 = buffer.Buffer;
  exports.Blob = buffer.Blob;
  exports.BlobOptions = buffer.BlobOptions;
  exports.Buffer = buffer.Buffer;
  exports.File = buffer.File;
  exports.FileOptions = buffer.FileOptions;
  exports.INSPECT_MAX_BYTES = buffer.INSPECT_MAX_BYTES;
  exports.SlowBuffer = buffer.SlowBuffer;
  exports.TranscodeEncoding = buffer.TranscodeEncoding;
  exports.atob = buffer.atob;
  exports.btoa = buffer.btoa;
  exports.constants = buffer.constants;
  exports.default = Buffer3;
  exports.isAscii = buffer.isAscii;
  exports.isUtf8 = buffer.isUtf8;
  exports.kMaxLength = buffer.kMaxLength;
  exports.kStringMaxLength = buffer.kStringMaxLength;
  exports.resolveObjectURL = buffer.resolveObjectURL;
  exports.transcode = buffer.transcode;
})(dist);
const Buffer$2 = /* @__PURE__ */ getDefaultExportFromCjs$1(dist);
var browser$2 = { exports: {} };
var ms;
var hasRequiredMs;
function requireMs() {
  if (hasRequiredMs) return ms;
  hasRequiredMs = 1;
  var s = 1e3;
  var m = s * 60;
  var h = m * 60;
  var d = h * 24;
  var w = d * 7;
  var y = d * 365.25;
  ms = function(val, options) {
    options = options || {};
    var type2 = typeof val;
    if (type2 === "string" && val.length > 0) {
      return parse(val);
    } else if (type2 === "number" && isFinite(val)) {
      return options.long ? fmtLong(val) : fmtShort(val);
    }
    throw new Error(
      "val is not a non-empty string or a valid number. val=" + JSON.stringify(val)
    );
  };
  function parse(str) {
    str = String(str);
    if (str.length > 100) {
      return;
    }
    var match = /^(-?(?:\d+)?\.?\d+) *(milliseconds?|msecs?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|weeks?|w|years?|yrs?|y)?$/i.exec(
      str
    );
    if (!match) {
      return;
    }
    var n = parseFloat(match[1]);
    var type2 = (match[2] || "ms").toLowerCase();
    switch (type2) {
      case "years":
      case "year":
      case "yrs":
      case "yr":
      case "y":
        return n * y;
      case "weeks":
      case "week":
      case "w":
        return n * w;
      case "days":
      case "day":
      case "d":
        return n * d;
      case "hours":
      case "hour":
      case "hrs":
      case "hr":
      case "h":
        return n * h;
      case "minutes":
      case "minute":
      case "mins":
      case "min":
      case "m":
        return n * m;
      case "seconds":
      case "second":
      case "secs":
      case "sec":
      case "s":
        return n * s;
      case "milliseconds":
      case "millisecond":
      case "msecs":
      case "msec":
      case "ms":
        return n;
      default:
        return void 0;
    }
  }
  function fmtShort(ms2) {
    var msAbs = Math.abs(ms2);
    if (msAbs >= d) {
      return Math.round(ms2 / d) + "d";
    }
    if (msAbs >= h) {
      return Math.round(ms2 / h) + "h";
    }
    if (msAbs >= m) {
      return Math.round(ms2 / m) + "m";
    }
    if (msAbs >= s) {
      return Math.round(ms2 / s) + "s";
    }
    return ms2 + "ms";
  }
  function fmtLong(ms2) {
    var msAbs = Math.abs(ms2);
    if (msAbs >= d) {
      return plural(ms2, msAbs, d, "day");
    }
    if (msAbs >= h) {
      return plural(ms2, msAbs, h, "hour");
    }
    if (msAbs >= m) {
      return plural(ms2, msAbs, m, "minute");
    }
    if (msAbs >= s) {
      return plural(ms2, msAbs, s, "second");
    }
    return ms2 + " ms";
  }
  function plural(ms2, msAbs, n, name) {
    var isPlural = msAbs >= n * 1.5;
    return Math.round(ms2 / n) + " " + name + (isPlural ? "s" : "");
  }
  return ms;
}
function setup(env) {
  createDebug2.debug = createDebug2;
  createDebug2.default = createDebug2;
  createDebug2.coerce = coerce;
  createDebug2.disable = disable;
  createDebug2.enable = enable;
  createDebug2.enabled = enabled;
  createDebug2.humanize = requireMs();
  createDebug2.destroy = destroy2;
  Object.keys(env).forEach((key) => {
    createDebug2[key] = env[key];
  });
  createDebug2.names = [];
  createDebug2.skips = [];
  createDebug2.formatters = {};
  function selectColor(namespace) {
    let hash = 0;
    for (let i = 0; i < namespace.length; i++) {
      hash = (hash << 5) - hash + namespace.charCodeAt(i);
      hash |= 0;
    }
    return createDebug2.colors[Math.abs(hash) % createDebug2.colors.length];
  }
  createDebug2.selectColor = selectColor;
  function createDebug2(namespace) {
    let prevTime;
    let enableOverride = null;
    let namespacesCache;
    let enabledCache;
    function debug2(...args) {
      if (!debug2.enabled) {
        return;
      }
      const self2 = debug2;
      const curr = Number(/* @__PURE__ */ new Date());
      const ms2 = curr - (prevTime || curr);
      self2.diff = ms2;
      self2.prev = prevTime;
      self2.curr = curr;
      prevTime = curr;
      args[0] = createDebug2.coerce(args[0]);
      if (typeof args[0] !== "string") {
        args.unshift("%O");
      }
      let index = 0;
      args[0] = args[0].replace(/%([a-zA-Z%])/g, (match, format) => {
        if (match === "%%") {
          return "%";
        }
        index++;
        const formatter = createDebug2.formatters[format];
        if (typeof formatter === "function") {
          const val = args[index];
          match = formatter.call(self2, val);
          args.splice(index, 1);
          index--;
        }
        return match;
      });
      createDebug2.formatArgs.call(self2, args);
      const logFn = self2.log || createDebug2.log;
      logFn.apply(self2, args);
    }
    debug2.namespace = namespace;
    debug2.useColors = createDebug2.useColors();
    debug2.color = createDebug2.selectColor(namespace);
    debug2.extend = extend;
    debug2.destroy = createDebug2.destroy;
    Object.defineProperty(debug2, "enabled", {
      enumerable: true,
      configurable: false,
      get: () => {
        if (enableOverride !== null) {
          return enableOverride;
        }
        if (namespacesCache !== createDebug2.namespaces) {
          namespacesCache = createDebug2.namespaces;
          enabledCache = createDebug2.enabled(namespace);
        }
        return enabledCache;
      },
      set: (v) => {
        enableOverride = v;
      }
    });
    if (typeof createDebug2.init === "function") {
      createDebug2.init(debug2);
    }
    return debug2;
  }
  function extend(namespace, delimiter) {
    const newDebug = createDebug2(this.namespace + (typeof delimiter === "undefined" ? ":" : delimiter) + namespace);
    newDebug.log = this.log;
    return newDebug;
  }
  function enable(namespaces) {
    createDebug2.save(namespaces);
    createDebug2.namespaces = namespaces;
    createDebug2.names = [];
    createDebug2.skips = [];
    const split = (typeof namespaces === "string" ? namespaces : "").trim().replace(/\s+/g, ",").split(",").filter(Boolean);
    for (const ns of split) {
      if (ns[0] === "-") {
        createDebug2.skips.push(ns.slice(1));
      } else {
        createDebug2.names.push(ns);
      }
    }
  }
  function matchesTemplate(search, template) {
    let searchIndex = 0;
    let templateIndex = 0;
    let starIndex = -1;
    let matchIndex = 0;
    while (searchIndex < search.length) {
      if (templateIndex < template.length && (template[templateIndex] === search[searchIndex] || template[templateIndex] === "*")) {
        if (template[templateIndex] === "*") {
          starIndex = templateIndex;
          matchIndex = searchIndex;
          templateIndex++;
        } else {
          searchIndex++;
          templateIndex++;
        }
      } else if (starIndex !== -1) {
        templateIndex = starIndex + 1;
        matchIndex++;
        searchIndex = matchIndex;
      } else {
        return false;
      }
    }
    while (templateIndex < template.length && template[templateIndex] === "*") {
      templateIndex++;
    }
    return templateIndex === template.length;
  }
  function disable() {
    const namespaces = [
      ...createDebug2.names,
      ...createDebug2.skips.map((namespace) => "-" + namespace)
    ].join(",");
    createDebug2.enable("");
    return namespaces;
  }
  function enabled(name) {
    for (const skip of createDebug2.skips) {
      if (matchesTemplate(name, skip)) {
        return false;
      }
    }
    for (const ns of createDebug2.names) {
      if (matchesTemplate(name, ns)) {
        return true;
      }
    }
    return false;
  }
  function coerce(val) {
    if (val instanceof Error) {
      return val.stack || val.message;
    }
    return val;
  }
  function destroy2() {
    console.warn("Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`.");
  }
  createDebug2.enable(createDebug2.load());
  return createDebug2;
}
var common$3 = setup;
(function(module, exports) {
  exports.formatArgs = formatArgs;
  exports.save = save;
  exports.load = load;
  exports.useColors = useColors;
  exports.storage = localstorage();
  exports.destroy = /* @__PURE__ */ (() => {
    let warned = false;
    return () => {
      if (!warned) {
        warned = true;
        console.warn("Instance method `debug.destroy()` is deprecated and no longer does anything. It will be removed in the next major version of `debug`.");
      }
    };
  })();
  exports.colors = [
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
  function useColors() {
    if (typeof window !== "undefined" && window.process && (window.process.type === "renderer" || window.process.__nwjs)) {
      return true;
    }
    if (typeof navigator !== "undefined" && navigator.userAgent && navigator.userAgent.toLowerCase().match(/(edge|trident)\/(\d+)/)) {
      return false;
    }
    let m;
    return typeof document !== "undefined" && document.documentElement && document.documentElement.style && document.documentElement.style.WebkitAppearance || // Is firebug? http://stackoverflow.com/a/398120/376773
    typeof window !== "undefined" && window.console && (window.console.firebug || window.console.exception && window.console.table) || // Is firefox >= v31?
    // https://developer.mozilla.org/en-US/docs/Tools/Web_Console#Styling_messages
    typeof navigator !== "undefined" && navigator.userAgent && (m = navigator.userAgent.toLowerCase().match(/firefox\/(\d+)/)) && parseInt(m[1], 10) >= 31 || // Double check webkit in userAgent just in case we are in a worker
    typeof navigator !== "undefined" && navigator.userAgent && navigator.userAgent.toLowerCase().match(/applewebkit\/(\d+)/);
  }
  function formatArgs(args) {
    args[0] = (this.useColors ? "%c" : "") + this.namespace + (this.useColors ? " %c" : " ") + args[0] + (this.useColors ? "%c " : " ") + "+" + module.exports.humanize(this.diff);
    if (!this.useColors) {
      return;
    }
    const c = "color: " + this.color;
    args.splice(1, 0, c, "color: inherit");
    let index = 0;
    let lastC = 0;
    args[0].replace(/%[a-zA-Z%]/g, (match) => {
      if (match === "%%") {
        return;
      }
      index++;
      if (match === "%c") {
        lastC = index;
      }
    });
    args.splice(lastC, 0, c);
  }
  exports.log = console.debug || console.log || (() => {
  });
  function save(namespaces) {
    try {
      if (namespaces) {
        exports.storage.setItem("debug", namespaces);
      } else {
        exports.storage.removeItem("debug");
      }
    } catch (error) {
    }
  }
  function load() {
    let r;
    try {
      r = exports.storage.getItem("debug") || exports.storage.getItem("DEBUG");
    } catch (error) {
    }
    if (!r && typeof process$1 !== "undefined" && "env" in process$1) {
      r = process$1.env.DEBUG;
    }
    return r;
  }
  function localstorage() {
    try {
      return localStorage;
    } catch (error) {
    }
  }
  module.exports = common$3(exports);
  const { formatters } = module.exports;
  formatters.j = function(v) {
    try {
      return JSON.stringify(v);
    } catch (error) {
      return "[UnexpectedJSONParseError]: " + error.message;
    }
  };
})(browser$2, browser$2.exports);
var browserExports$1 = browser$2.exports;
var events = { exports: {} };
var R = typeof Reflect === "object" ? Reflect : null;
var ReflectApply = R && typeof R.apply === "function" ? R.apply : function ReflectApply2(target, receiver, args) {
  return Function.prototype.apply.call(target, receiver, args);
};
var ReflectOwnKeys;
if (R && typeof R.ownKeys === "function") {
  ReflectOwnKeys = R.ownKeys;
} else if (Object.getOwnPropertySymbols) {
  ReflectOwnKeys = function ReflectOwnKeys2(target) {
    return Object.getOwnPropertyNames(target).concat(Object.getOwnPropertySymbols(target));
  };
} else {
  ReflectOwnKeys = function ReflectOwnKeys2(target) {
    return Object.getOwnPropertyNames(target);
  };
}
function ProcessEmitWarning(warning) {
  if (console && console.warn) console.warn(warning);
}
var NumberIsNaN = Number.isNaN || function NumberIsNaN2(value) {
  return value !== value;
};
function EventEmitter$2() {
  EventEmitter$2.init.call(this);
}
events.exports = EventEmitter$2;
events.exports.once = once$5;
EventEmitter$2.EventEmitter = EventEmitter$2;
EventEmitter$2.prototype._events = void 0;
EventEmitter$2.prototype._eventsCount = 0;
EventEmitter$2.prototype._maxListeners = void 0;
var defaultMaxListeners = 10;
function checkListener(listener) {
  if (typeof listener !== "function") {
    throw new TypeError('The "listener" argument must be of type Function. Received type ' + typeof listener);
  }
}
Object.defineProperty(EventEmitter$2, "defaultMaxListeners", {
  enumerable: true,
  get: function() {
    return defaultMaxListeners;
  },
  set: function(arg) {
    if (typeof arg !== "number" || arg < 0 || NumberIsNaN(arg)) {
      throw new RangeError('The value of "defaultMaxListeners" is out of range. It must be a non-negative number. Received ' + arg + ".");
    }
    defaultMaxListeners = arg;
  }
});
EventEmitter$2.init = function() {
  if (this._events === void 0 || this._events === Object.getPrototypeOf(this)._events) {
    this._events = /* @__PURE__ */ Object.create(null);
    this._eventsCount = 0;
  }
  this._maxListeners = this._maxListeners || void 0;
};
EventEmitter$2.prototype.setMaxListeners = function setMaxListeners(n) {
  if (typeof n !== "number" || n < 0 || NumberIsNaN(n)) {
    throw new RangeError('The value of "n" is out of range. It must be a non-negative number. Received ' + n + ".");
  }
  this._maxListeners = n;
  return this;
};
function _getMaxListeners(that) {
  if (that._maxListeners === void 0)
    return EventEmitter$2.defaultMaxListeners;
  return that._maxListeners;
}
EventEmitter$2.prototype.getMaxListeners = function getMaxListeners() {
  return _getMaxListeners(this);
};
EventEmitter$2.prototype.emit = function emit(type2) {
  var args = [];
  for (var i = 1; i < arguments.length; i++) args.push(arguments[i]);
  var doError = type2 === "error";
  var events2 = this._events;
  if (events2 !== void 0)
    doError = doError && events2.error === void 0;
  else if (!doError)
    return false;
  if (doError) {
    var er;
    if (args.length > 0)
      er = args[0];
    if (er instanceof Error) {
      throw er;
    }
    var err = new Error("Unhandled error." + (er ? " (" + er.message + ")" : ""));
    err.context = er;
    throw err;
  }
  var handler = events2[type2];
  if (handler === void 0)
    return false;
  if (typeof handler === "function") {
    ReflectApply(handler, this, args);
  } else {
    var len = handler.length;
    var listeners2 = arrayClone(handler, len);
    for (var i = 0; i < len; ++i)
      ReflectApply(listeners2[i], this, args);
  }
  return true;
};
function _addListener(target, type2, listener, prepend) {
  var m;
  var events2;
  var existing;
  checkListener(listener);
  events2 = target._events;
  if (events2 === void 0) {
    events2 = target._events = /* @__PURE__ */ Object.create(null);
    target._eventsCount = 0;
  } else {
    if (events2.newListener !== void 0) {
      target.emit(
        "newListener",
        type2,
        listener.listener ? listener.listener : listener
      );
      events2 = target._events;
    }
    existing = events2[type2];
  }
  if (existing === void 0) {
    existing = events2[type2] = listener;
    ++target._eventsCount;
  } else {
    if (typeof existing === "function") {
      existing = events2[type2] = prepend ? [listener, existing] : [existing, listener];
    } else if (prepend) {
      existing.unshift(listener);
    } else {
      existing.push(listener);
    }
    m = _getMaxListeners(target);
    if (m > 0 && existing.length > m && !existing.warned) {
      existing.warned = true;
      var w = new Error("Possible EventEmitter memory leak detected. " + existing.length + " " + String(type2) + " listeners added. Use emitter.setMaxListeners() to increase limit");
      w.name = "MaxListenersExceededWarning";
      w.emitter = target;
      w.type = type2;
      w.count = existing.length;
      ProcessEmitWarning(w);
    }
  }
  return target;
}
EventEmitter$2.prototype.addListener = function addListener(type2, listener) {
  return _addListener(this, type2, listener, false);
};
EventEmitter$2.prototype.on = EventEmitter$2.prototype.addListener;
EventEmitter$2.prototype.prependListener = function prependListener(type2, listener) {
  return _addListener(this, type2, listener, true);
};
function onceWrapper() {
  if (!this.fired) {
    this.target.removeListener(this.type, this.wrapFn);
    this.fired = true;
    if (arguments.length === 0)
      return this.listener.call(this.target);
    return this.listener.apply(this.target, arguments);
  }
}
function _onceWrap(target, type2, listener) {
  var state2 = { fired: false, wrapFn: void 0, target, type: type2, listener };
  var wrapped = onceWrapper.bind(state2);
  wrapped.listener = listener;
  state2.wrapFn = wrapped;
  return wrapped;
}
EventEmitter$2.prototype.once = function once(type2, listener) {
  checkListener(listener);
  this.on(type2, _onceWrap(this, type2, listener));
  return this;
};
EventEmitter$2.prototype.prependOnceListener = function prependOnceListener(type2, listener) {
  checkListener(listener);
  this.prependListener(type2, _onceWrap(this, type2, listener));
  return this;
};
EventEmitter$2.prototype.removeListener = function removeListener(type2, listener) {
  var list, events2, position, i, originalListener;
  checkListener(listener);
  events2 = this._events;
  if (events2 === void 0)
    return this;
  list = events2[type2];
  if (list === void 0)
    return this;
  if (list === listener || list.listener === listener) {
    if (--this._eventsCount === 0)
      this._events = /* @__PURE__ */ Object.create(null);
    else {
      delete events2[type2];
      if (events2.removeListener)
        this.emit("removeListener", type2, list.listener || listener);
    }
  } else if (typeof list !== "function") {
    position = -1;
    for (i = list.length - 1; i >= 0; i--) {
      if (list[i] === listener || list[i].listener === listener) {
        originalListener = list[i].listener;
        position = i;
        break;
      }
    }
    if (position < 0)
      return this;
    if (position === 0)
      list.shift();
    else {
      spliceOne(list, position);
    }
    if (list.length === 1)
      events2[type2] = list[0];
    if (events2.removeListener !== void 0)
      this.emit("removeListener", type2, originalListener || listener);
  }
  return this;
};
EventEmitter$2.prototype.off = EventEmitter$2.prototype.removeListener;
EventEmitter$2.prototype.removeAllListeners = function removeAllListeners(type2) {
  var listeners2, events2, i;
  events2 = this._events;
  if (events2 === void 0)
    return this;
  if (events2.removeListener === void 0) {
    if (arguments.length === 0) {
      this._events = /* @__PURE__ */ Object.create(null);
      this._eventsCount = 0;
    } else if (events2[type2] !== void 0) {
      if (--this._eventsCount === 0)
        this._events = /* @__PURE__ */ Object.create(null);
      else
        delete events2[type2];
    }
    return this;
  }
  if (arguments.length === 0) {
    var keys = Object.keys(events2);
    var key;
    for (i = 0; i < keys.length; ++i) {
      key = keys[i];
      if (key === "removeListener") continue;
      this.removeAllListeners(key);
    }
    this.removeAllListeners("removeListener");
    this._events = /* @__PURE__ */ Object.create(null);
    this._eventsCount = 0;
    return this;
  }
  listeners2 = events2[type2];
  if (typeof listeners2 === "function") {
    this.removeListener(type2, listeners2);
  } else if (listeners2 !== void 0) {
    for (i = listeners2.length - 1; i >= 0; i--) {
      this.removeListener(type2, listeners2[i]);
    }
  }
  return this;
};
function _listeners(target, type2, unwrap) {
  var events2 = target._events;
  if (events2 === void 0)
    return [];
  var evlistener = events2[type2];
  if (evlistener === void 0)
    return [];
  if (typeof evlistener === "function")
    return unwrap ? [evlistener.listener || evlistener] : [evlistener];
  return unwrap ? unwrapListeners(evlistener) : arrayClone(evlistener, evlistener.length);
}
EventEmitter$2.prototype.listeners = function listeners(type2) {
  return _listeners(this, type2, true);
};
EventEmitter$2.prototype.rawListeners = function rawListeners(type2) {
  return _listeners(this, type2, false);
};
EventEmitter$2.listenerCount = function(emitter, type2) {
  if (typeof emitter.listenerCount === "function") {
    return emitter.listenerCount(type2);
  } else {
    return listenerCount.call(emitter, type2);
  }
};
EventEmitter$2.prototype.listenerCount = listenerCount;
function listenerCount(type2) {
  var events2 = this._events;
  if (events2 !== void 0) {
    var evlistener = events2[type2];
    if (typeof evlistener === "function") {
      return 1;
    } else if (evlistener !== void 0) {
      return evlistener.length;
    }
  }
  return 0;
}
EventEmitter$2.prototype.eventNames = function eventNames() {
  return this._eventsCount > 0 ? ReflectOwnKeys(this._events) : [];
};
function arrayClone(arr, n) {
  var copy = new Array(n);
  for (var i = 0; i < n; ++i)
    copy[i] = arr[i];
  return copy;
}
function spliceOne(list, index) {
  for (; index + 1 < list.length; index++)
    list[index] = list[index + 1];
  list.pop();
}
function unwrapListeners(arr) {
  var ret = new Array(arr.length);
  for (var i = 0; i < ret.length; ++i) {
    ret[i] = arr[i].listener || arr[i];
  }
  return ret;
}
function once$5(emitter, name) {
  return new Promise(function(resolve, reject) {
    function errorListener(err) {
      emitter.removeListener(name, resolver);
      reject(err);
    }
    function resolver() {
      if (typeof emitter.removeListener === "function") {
        emitter.removeListener("error", errorListener);
      }
      resolve([].slice.call(arguments));
    }
    eventTargetAgnosticAddListener(emitter, name, resolver, { once: true });
    if (name !== "error") {
      addErrorHandlerIfEventEmitter(emitter, errorListener, { once: true });
    }
  });
}
function addErrorHandlerIfEventEmitter(emitter, handler, flags) {
  if (typeof emitter.on === "function") {
    eventTargetAgnosticAddListener(emitter, "error", handler, flags);
  }
}
function eventTargetAgnosticAddListener(emitter, name, listener, flags) {
  if (typeof emitter.on === "function") {
    if (flags.once) {
      emitter.once(name, listener);
    } else {
      emitter.on(name, listener);
    }
  } else if (typeof emitter.addEventListener === "function") {
    emitter.addEventListener(name, function wrapListener(arg) {
      if (flags.once) {
        emitter.removeEventListener(name, wrapListener);
      }
      listener(arg);
    });
  } else {
    throw new TypeError('The "emitter" argument must be of type EventEmitter. Received type ' + typeof emitter);
  }
}
var eventsExports = events.exports;
var once$4 = { exports: {} };
var wrappy_1 = wrappy$1;
function wrappy$1(fn2, cb) {
  if (fn2 && cb) return wrappy$1(fn2)(cb);
  if (typeof fn2 !== "function")
    throw new TypeError("need wrapper function");
  Object.keys(fn2).forEach(function(k) {
    wrapper[k] = fn2[k];
  });
  return wrapper;
  function wrapper() {
    var args = new Array(arguments.length);
    for (var i = 0; i < args.length; i++) {
      args[i] = arguments[i];
    }
    var ret = fn2.apply(this, args);
    var cb2 = args[args.length - 1];
    if (typeof ret === "function" && ret !== cb2) {
      Object.keys(cb2).forEach(function(k) {
        ret[k] = cb2[k];
      });
    }
    return ret;
  }
}
var wrappy = wrappy_1;
once$4.exports = wrappy(once$3);
once$4.exports.strict = wrappy(onceStrict);
once$3.proto = once$3(function() {
  Object.defineProperty(Function.prototype, "once", {
    value: function() {
      return once$3(this);
    },
    configurable: true
  });
  Object.defineProperty(Function.prototype, "onceStrict", {
    value: function() {
      return onceStrict(this);
    },
    configurable: true
  });
});
function once$3(fn2) {
  var f = function() {
    if (f.called) return f.value;
    f.called = true;
    return f.value = fn2.apply(this, arguments);
  };
  f.called = false;
  return f;
}
function onceStrict(fn2) {
  var f = function() {
    if (f.called)
      throw new Error(f.onceError);
    f.called = true;
    return f.value = fn2.apply(this, arguments);
  };
  var name = fn2.name || "Function wrapped with `once`";
  f.onceError = name + " shouldn't be called more than once";
  f.called = false;
  return f;
}
var onceExports = once$4.exports;
/*! queue-microtask. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
let promise;
var queueMicrotask_1 = typeof queueMicrotask === "function" ? queueMicrotask.bind(typeof window !== "undefined" ? window : commonjsGlobal) : (cb) => (promise || (promise = Promise.resolve())).then(cb).catch((err) => setTimeout(() => {
  throw err;
}, 0));
/*! run-parallel. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
var runParallel_1 = runParallel;
const queueMicrotask$4 = queueMicrotask_1;
function runParallel(tasks, cb) {
  let results, pending, keys;
  let isSync = true;
  if (Array.isArray(tasks)) {
    results = [];
    pending = tasks.length;
  } else {
    keys = Object.keys(tasks);
    results = {};
    pending = keys.length;
  }
  function done2(err) {
    function end() {
      if (cb) cb(err, results);
      cb = null;
    }
    if (isSync) queueMicrotask$4(end);
    else end();
  }
  function each(i, err, result) {
    results[i] = result;
    if (--pending === 0 || err) {
      done2(err);
    }
  }
  if (!pending) {
    done2(null);
  } else if (keys) {
    keys.forEach(function(key) {
      tasks[key](function(err, result) {
        each(key, err, result);
      });
    });
  } else {
    tasks.forEach(function(task, i) {
      task(function(err, result) {
        each(i, err, result);
      });
    });
  }
  isSync = false;
}
var getBrowserRtc = function getBrowserRTC() {
  if (typeof globalThis === "undefined") return null;
  var wrtc = {
    RTCPeerConnection: globalThis.RTCPeerConnection || globalThis.mozRTCPeerConnection || globalThis.webkitRTCPeerConnection,
    RTCSessionDescription: globalThis.RTCSessionDescription || globalThis.mozRTCSessionDescription || globalThis.webkitRTCSessionDescription,
    RTCIceCandidate: globalThis.RTCIceCandidate || globalThis.mozRTCIceCandidate || globalThis.webkitRTCIceCandidate
  };
  if (!wrtc.RTCPeerConnection) return null;
  return wrtc;
};
var browser$1 = { exports: {} };
var safeBuffer = { exports: {} };
/*! safe-buffer. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
(function(module, exports) {
  var buffer = dist;
  var Buffer3 = buffer.Buffer;
  function copyProps(src, dst) {
    for (var key in src) {
      dst[key] = src[key];
    }
  }
  if (Buffer3.from && Buffer3.alloc && Buffer3.allocUnsafe && Buffer3.allocUnsafeSlow) {
    module.exports = buffer;
  } else {
    copyProps(buffer, exports);
    exports.Buffer = SafeBuffer;
  }
  function SafeBuffer(arg, encodingOrOffset, length) {
    return Buffer3(arg, encodingOrOffset, length);
  }
  SafeBuffer.prototype = Object.create(Buffer3.prototype);
  copyProps(Buffer3, SafeBuffer);
  SafeBuffer.from = function(arg, encodingOrOffset, length) {
    if (typeof arg === "number") {
      throw new TypeError("Argument must not be a number");
    }
    return Buffer3(arg, encodingOrOffset, length);
  };
  SafeBuffer.alloc = function(size, fill, encoding) {
    if (typeof size !== "number") {
      throw new TypeError("Argument must be a number");
    }
    var buf = Buffer3(size);
    if (fill !== void 0) {
      if (typeof encoding === "string") {
        buf.fill(fill, encoding);
      } else {
        buf.fill(fill);
      }
    } else {
      buf.fill(0);
    }
    return buf;
  };
  SafeBuffer.allocUnsafe = function(size) {
    if (typeof size !== "number") {
      throw new TypeError("Argument must be a number");
    }
    return Buffer3(size);
  };
  SafeBuffer.allocUnsafeSlow = function(size) {
    if (typeof size !== "number") {
      throw new TypeError("Argument must be a number");
    }
    return buffer.SlowBuffer(size);
  };
})(safeBuffer, safeBuffer.exports);
var safeBufferExports = safeBuffer.exports;
var MAX_BYTES = 65536;
var MAX_UINT32 = 4294967295;
function oldBrowser() {
  throw new Error("Secure random number generation is not supported by this browser.\nUse Chrome, Firefox or Internet Explorer 11");
}
var Buffer$1 = safeBufferExports.Buffer;
var crypto = commonjsGlobal.crypto || commonjsGlobal.msCrypto;
if (crypto && crypto.getRandomValues) {
  browser$1.exports = randomBytes$1;
} else {
  browser$1.exports = oldBrowser;
}
function randomBytes$1(size, cb) {
  if (size > MAX_UINT32) throw new RangeError("requested too many random bytes");
  var bytes = Buffer$1.allocUnsafe(size);
  if (size > 0) {
    if (size > MAX_BYTES) {
      for (var generated = 0; generated < size; generated += MAX_BYTES) {
        crypto.getRandomValues(bytes.slice(generated, generated + MAX_BYTES));
      }
    } else {
      crypto.getRandomValues(bytes);
    }
  }
  if (typeof cb === "function") {
    return process$1.nextTick(function() {
      cb(null, bytes);
    });
  }
  return bytes;
}
var browserExports = browser$1.exports;
var readableBrowser = { exports: {} };
var streamBrowser = eventsExports.EventEmitter;
var util = {};
var types = {};
var shams$1 = function hasSymbols() {
  if (typeof Symbol !== "function" || typeof Object.getOwnPropertySymbols !== "function") {
    return false;
  }
  if (typeof Symbol.iterator === "symbol") {
    return true;
  }
  var obj = {};
  var sym = Symbol("test");
  var symObj = Object(sym);
  if (typeof sym === "string") {
    return false;
  }
  if (Object.prototype.toString.call(sym) !== "[object Symbol]") {
    return false;
  }
  if (Object.prototype.toString.call(symObj) !== "[object Symbol]") {
    return false;
  }
  var symVal = 42;
  obj[sym] = symVal;
  for (var _ in obj) {
    return false;
  }
  if (typeof Object.keys === "function" && Object.keys(obj).length !== 0) {
    return false;
  }
  if (typeof Object.getOwnPropertyNames === "function" && Object.getOwnPropertyNames(obj).length !== 0) {
    return false;
  }
  var syms = Object.getOwnPropertySymbols(obj);
  if (syms.length !== 1 || syms[0] !== sym) {
    return false;
  }
  if (!Object.prototype.propertyIsEnumerable.call(obj, sym)) {
    return false;
  }
  if (typeof Object.getOwnPropertyDescriptor === "function") {
    var descriptor = (
      /** @type {PropertyDescriptor} */
      Object.getOwnPropertyDescriptor(obj, sym)
    );
    if (descriptor.value !== symVal || descriptor.enumerable !== true) {
      return false;
    }
  }
  return true;
};
var hasSymbols$2 = shams$1;
var shams = function hasToStringTagShams() {
  return hasSymbols$2() && !!Symbol.toStringTag;
};
var esObjectAtoms = Object;
var esErrors = Error;
var _eval = EvalError;
var range = RangeError;
var ref = ReferenceError;
var syntax = SyntaxError;
var type;
var hasRequiredType;
function requireType() {
  if (hasRequiredType) return type;
  hasRequiredType = 1;
  type = TypeError;
  return type;
}
var uri = URIError;
var abs$1 = Math.abs;
var floor$1 = Math.floor;
var max$2 = Math.max;
var min$1 = Math.min;
var pow$1 = Math.pow;
var round$1 = Math.round;
var _isNaN = Number.isNaN || function isNaN2(a) {
  return a !== a;
};
var $isNaN = _isNaN;
var sign$1 = function sign(number) {
  if ($isNaN(number) || number === 0) {
    return number;
  }
  return number < 0 ? -1 : 1;
};
var gOPD$4 = Object.getOwnPropertyDescriptor;
var $gOPD$1 = gOPD$4;
if ($gOPD$1) {
  try {
    $gOPD$1([], "length");
  } catch (e) {
    $gOPD$1 = null;
  }
}
var gopd$1 = $gOPD$1;
var $defineProperty$3 = Object.defineProperty || false;
if ($defineProperty$3) {
  try {
    $defineProperty$3({}, "a", { value: 1 });
  } catch (e) {
    $defineProperty$3 = false;
  }
}
var esDefineProperty = $defineProperty$3;
var hasSymbols$1;
var hasRequiredHasSymbols;
function requireHasSymbols() {
  if (hasRequiredHasSymbols) return hasSymbols$1;
  hasRequiredHasSymbols = 1;
  var origSymbol = typeof Symbol !== "undefined" && Symbol;
  var hasSymbolSham = shams$1;
  hasSymbols$1 = function hasNativeSymbols() {
    if (typeof origSymbol !== "function") {
      return false;
    }
    if (typeof Symbol !== "function") {
      return false;
    }
    if (typeof origSymbol("foo") !== "symbol") {
      return false;
    }
    if (typeof Symbol("bar") !== "symbol") {
      return false;
    }
    return hasSymbolSham();
  };
  return hasSymbols$1;
}
var Reflect_getPrototypeOf = typeof Reflect !== "undefined" && Reflect.getPrototypeOf || null;
var $Object$2 = esObjectAtoms;
var Object_getPrototypeOf = $Object$2.getPrototypeOf || null;
var ERROR_MESSAGE = "Function.prototype.bind called on incompatible ";
var toStr$3 = Object.prototype.toString;
var max$1 = Math.max;
var funcType = "[object Function]";
var concatty = function concatty2(a, b) {
  var arr = [];
  for (var i = 0; i < a.length; i += 1) {
    arr[i] = a[i];
  }
  for (var j = 0; j < b.length; j += 1) {
    arr[j + a.length] = b[j];
  }
  return arr;
};
var slicy = function slicy2(arrLike, offset) {
  var arr = [];
  for (var i = offset, j = 0; i < arrLike.length; i += 1, j += 1) {
    arr[j] = arrLike[i];
  }
  return arr;
};
var joiny = function(arr, joiner) {
  var str = "";
  for (var i = 0; i < arr.length; i += 1) {
    str += arr[i];
    if (i + 1 < arr.length) {
      str += joiner;
    }
  }
  return str;
};
var implementation$1 = function bind(that) {
  var target = this;
  if (typeof target !== "function" || toStr$3.apply(target) !== funcType) {
    throw new TypeError(ERROR_MESSAGE + target);
  }
  var args = slicy(arguments, 1);
  var bound;
  var binder = function() {
    if (this instanceof bound) {
      var result = target.apply(
        this,
        concatty(args, arguments)
      );
      if (Object(result) === result) {
        return result;
      }
      return this;
    }
    return target.apply(
      that,
      concatty(args, arguments)
    );
  };
  var boundLength = max$1(0, target.length - args.length);
  var boundArgs = [];
  for (var i = 0; i < boundLength; i++) {
    boundArgs[i] = "$" + i;
  }
  bound = Function("binder", "return function (" + joiny(boundArgs, ",") + "){ return binder.apply(this,arguments); }")(binder);
  if (target.prototype) {
    var Empty = function Empty2() {
    };
    Empty.prototype = target.prototype;
    bound.prototype = new Empty();
    Empty.prototype = null;
  }
  return bound;
};
var implementation = implementation$1;
var functionBind = Function.prototype.bind || implementation;
var functionCall = Function.prototype.call;
var functionApply = Function.prototype.apply;
var reflectApply$1 = typeof Reflect !== "undefined" && Reflect && Reflect.apply;
var bind$4 = functionBind;
var $apply$2 = functionApply;
var $call$2 = functionCall;
var $reflectApply = reflectApply$1;
var actualApply$1 = $reflectApply || bind$4.call($call$2, $apply$2);
var bind$3 = functionBind;
var $TypeError$4 = requireType();
var $call$1 = functionCall;
var $actualApply = actualApply$1;
var callBindApplyHelpers = function callBindBasic(args) {
  if (args.length < 1 || typeof args[0] !== "function") {
    throw new $TypeError$4("a function is required");
  }
  return $actualApply(bind$3, $call$1, args);
};
var callBind$2 = callBindApplyHelpers;
var gOPD$3 = gopd$1;
var hasProtoAccessor;
try {
  hasProtoAccessor = /** @type {{ __proto__?: typeof Array.prototype }} */
  [].__proto__ === Array.prototype;
} catch (e) {
  if (!e || typeof e !== "object" || !("code" in e) || e.code !== "ERR_PROTO_ACCESS") {
    throw e;
  }
}
var desc = !!hasProtoAccessor && gOPD$3 && gOPD$3(
  Object.prototype,
  /** @type {keyof typeof Object.prototype} */
  "__proto__"
);
var $Object$1 = Object;
var $getPrototypeOf = $Object$1.getPrototypeOf;
var get = desc && typeof desc.get === "function" ? callBind$2([desc.get]) : typeof $getPrototypeOf === "function" ? (
  /** @type {import('./get')} */
  function getDunder(value) {
    return $getPrototypeOf(value == null ? value : $Object$1(value));
  }
) : false;
var reflectGetProto = Reflect_getPrototypeOf;
var originalGetProto = Object_getPrototypeOf;
var getDunderProto = get;
var getProto$3 = reflectGetProto ? function getProto(O) {
  return reflectGetProto(O);
} : originalGetProto ? function getProto2(O) {
  if (!O || typeof O !== "object" && typeof O !== "function") {
    throw new TypeError("getProto: not an object");
  }
  return originalGetProto(O);
} : getDunderProto ? function getProto3(O) {
  return getDunderProto(O);
} : null;
var call$1 = Function.prototype.call;
var $hasOwn = Object.prototype.hasOwnProperty;
var bind$2 = functionBind;
var hasown = bind$2.call(call$1, $hasOwn);
var undefined$1;
var $Object = esObjectAtoms;
var $Error = esErrors;
var $EvalError = _eval;
var $RangeError = range;
var $ReferenceError = ref;
var $SyntaxError$1 = syntax;
var $TypeError$3 = requireType();
var $URIError = uri;
var abs = abs$1;
var floor = floor$1;
var max = max$2;
var min = min$1;
var pow = pow$1;
var round = round$1;
var sign2 = sign$1;
var $Function = Function;
var getEvalledConstructor = function(expressionSyntax) {
  try {
    return $Function('"use strict"; return (' + expressionSyntax + ").constructor;")();
  } catch (e) {
  }
};
var $gOPD = gopd$1;
var $defineProperty$2 = esDefineProperty;
var throwTypeError = function() {
  throw new $TypeError$3();
};
var ThrowTypeError = $gOPD ? function() {
  try {
    arguments.callee;
    return throwTypeError;
  } catch (calleeThrows) {
    try {
      return $gOPD(arguments, "callee").get;
    } catch (gOPDthrows) {
      return throwTypeError;
    }
  }
}() : throwTypeError;
var hasSymbols2 = requireHasSymbols()();
var getProto$2 = getProto$3;
var $ObjectGPO = Object_getPrototypeOf;
var $ReflectGPO = Reflect_getPrototypeOf;
var $apply$1 = functionApply;
var $call = functionCall;
var needsEval = {};
var TypedArray = typeof Uint8Array === "undefined" || !getProto$2 ? undefined$1 : getProto$2(Uint8Array);
var INTRINSICS = {
  __proto__: null,
  "%AggregateError%": typeof AggregateError === "undefined" ? undefined$1 : AggregateError,
  "%Array%": Array,
  "%ArrayBuffer%": typeof ArrayBuffer === "undefined" ? undefined$1 : ArrayBuffer,
  "%ArrayIteratorPrototype%": hasSymbols2 && getProto$2 ? getProto$2([][Symbol.iterator]()) : undefined$1,
  "%AsyncFromSyncIteratorPrototype%": undefined$1,
  "%AsyncFunction%": needsEval,
  "%AsyncGenerator%": needsEval,
  "%AsyncGeneratorFunction%": needsEval,
  "%AsyncIteratorPrototype%": needsEval,
  "%Atomics%": typeof Atomics === "undefined" ? undefined$1 : Atomics,
  "%BigInt%": typeof BigInt === "undefined" ? undefined$1 : BigInt,
  "%BigInt64Array%": typeof BigInt64Array === "undefined" ? undefined$1 : BigInt64Array,
  "%BigUint64Array%": typeof BigUint64Array === "undefined" ? undefined$1 : BigUint64Array,
  "%Boolean%": Boolean,
  "%DataView%": typeof DataView === "undefined" ? undefined$1 : DataView,
  "%Date%": Date,
  "%decodeURI%": decodeURI,
  "%decodeURIComponent%": decodeURIComponent,
  "%encodeURI%": encodeURI,
  "%encodeURIComponent%": encodeURIComponent,
  "%Error%": $Error,
  "%eval%": eval,
  // eslint-disable-line no-eval
  "%EvalError%": $EvalError,
  "%Float16Array%": typeof Float16Array === "undefined" ? undefined$1 : Float16Array,
  "%Float32Array%": typeof Float32Array === "undefined" ? undefined$1 : Float32Array,
  "%Float64Array%": typeof Float64Array === "undefined" ? undefined$1 : Float64Array,
  "%FinalizationRegistry%": typeof FinalizationRegistry === "undefined" ? undefined$1 : FinalizationRegistry,
  "%Function%": $Function,
  "%GeneratorFunction%": needsEval,
  "%Int8Array%": typeof Int8Array === "undefined" ? undefined$1 : Int8Array,
  "%Int16Array%": typeof Int16Array === "undefined" ? undefined$1 : Int16Array,
  "%Int32Array%": typeof Int32Array === "undefined" ? undefined$1 : Int32Array,
  "%isFinite%": isFinite,
  "%isNaN%": isNaN,
  "%IteratorPrototype%": hasSymbols2 && getProto$2 ? getProto$2(getProto$2([][Symbol.iterator]())) : undefined$1,
  "%JSON%": typeof JSON === "object" ? JSON : undefined$1,
  "%Map%": typeof Map === "undefined" ? undefined$1 : Map,
  "%MapIteratorPrototype%": typeof Map === "undefined" || !hasSymbols2 || !getProto$2 ? undefined$1 : getProto$2((/* @__PURE__ */ new Map())[Symbol.iterator]()),
  "%Math%": Math,
  "%Number%": Number,
  "%Object%": $Object,
  "%Object.getOwnPropertyDescriptor%": $gOPD,
  "%parseFloat%": parseFloat,
  "%parseInt%": parseInt,
  "%Promise%": typeof Promise === "undefined" ? undefined$1 : Promise,
  "%Proxy%": typeof Proxy === "undefined" ? undefined$1 : Proxy,
  "%RangeError%": $RangeError,
  "%ReferenceError%": $ReferenceError,
  "%Reflect%": typeof Reflect === "undefined" ? undefined$1 : Reflect,
  "%RegExp%": RegExp,
  "%Set%": typeof Set === "undefined" ? undefined$1 : Set,
  "%SetIteratorPrototype%": typeof Set === "undefined" || !hasSymbols2 || !getProto$2 ? undefined$1 : getProto$2((/* @__PURE__ */ new Set())[Symbol.iterator]()),
  "%SharedArrayBuffer%": typeof SharedArrayBuffer === "undefined" ? undefined$1 : SharedArrayBuffer,
  "%String%": String,
  "%StringIteratorPrototype%": hasSymbols2 && getProto$2 ? getProto$2(""[Symbol.iterator]()) : undefined$1,
  "%Symbol%": hasSymbols2 ? Symbol : undefined$1,
  "%SyntaxError%": $SyntaxError$1,
  "%ThrowTypeError%": ThrowTypeError,
  "%TypedArray%": TypedArray,
  "%TypeError%": $TypeError$3,
  "%Uint8Array%": typeof Uint8Array === "undefined" ? undefined$1 : Uint8Array,
  "%Uint8ClampedArray%": typeof Uint8ClampedArray === "undefined" ? undefined$1 : Uint8ClampedArray,
  "%Uint16Array%": typeof Uint16Array === "undefined" ? undefined$1 : Uint16Array,
  "%Uint32Array%": typeof Uint32Array === "undefined" ? undefined$1 : Uint32Array,
  "%URIError%": $URIError,
  "%WeakMap%": typeof WeakMap === "undefined" ? undefined$1 : WeakMap,
  "%WeakRef%": typeof WeakRef === "undefined" ? undefined$1 : WeakRef,
  "%WeakSet%": typeof WeakSet === "undefined" ? undefined$1 : WeakSet,
  "%Function.prototype.call%": $call,
  "%Function.prototype.apply%": $apply$1,
  "%Object.defineProperty%": $defineProperty$2,
  "%Object.getPrototypeOf%": $ObjectGPO,
  "%Math.abs%": abs,
  "%Math.floor%": floor,
  "%Math.max%": max,
  "%Math.min%": min,
  "%Math.pow%": pow,
  "%Math.round%": round,
  "%Math.sign%": sign2,
  "%Reflect.getPrototypeOf%": $ReflectGPO
};
if (getProto$2) {
  try {
    null.error;
  } catch (e) {
    var errorProto = getProto$2(getProto$2(e));
    INTRINSICS["%Error.prototype%"] = errorProto;
  }
}
var doEval = function doEval2(name) {
  var value;
  if (name === "%AsyncFunction%") {
    value = getEvalledConstructor("async function () {}");
  } else if (name === "%GeneratorFunction%") {
    value = getEvalledConstructor("function* () {}");
  } else if (name === "%AsyncGeneratorFunction%") {
    value = getEvalledConstructor("async function* () {}");
  } else if (name === "%AsyncGenerator%") {
    var fn2 = doEval2("%AsyncGeneratorFunction%");
    if (fn2) {
      value = fn2.prototype;
    }
  } else if (name === "%AsyncIteratorPrototype%") {
    var gen = doEval2("%AsyncGenerator%");
    if (gen && getProto$2) {
      value = getProto$2(gen.prototype);
    }
  }
  INTRINSICS[name] = value;
  return value;
};
var LEGACY_ALIASES = {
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
};
var bind$1 = functionBind;
var hasOwn$1 = hasown;
var $concat = bind$1.call($call, Array.prototype.concat);
var $spliceApply = bind$1.call($apply$1, Array.prototype.splice);
var $replace = bind$1.call($call, String.prototype.replace);
var $strSlice = bind$1.call($call, String.prototype.slice);
var $exec$2 = bind$1.call($call, RegExp.prototype.exec);
var rePropName = /[^%.[\]]+|\[(?:(-?\d+(?:\.\d+)?)|(["'])((?:(?!\2)[^\\]|\\.)*?)\2)\]|(?=(?:\.|\[\])(?:\.|\[\]|%$))/g;
var reEscapeChar = /\\(\\)?/g;
var stringToPath = function stringToPath2(string) {
  var first = $strSlice(string, 0, 1);
  var last = $strSlice(string, -1);
  if (first === "%" && last !== "%") {
    throw new $SyntaxError$1("invalid intrinsic syntax, expected closing `%`");
  } else if (last === "%" && first !== "%") {
    throw new $SyntaxError$1("invalid intrinsic syntax, expected opening `%`");
  }
  var result = [];
  $replace(string, rePropName, function(match, number, quote, subString) {
    result[result.length] = quote ? $replace(subString, reEscapeChar, "$1") : number || match;
  });
  return result;
};
var getBaseIntrinsic = function getBaseIntrinsic2(name, allowMissing) {
  var intrinsicName = name;
  var alias;
  if (hasOwn$1(LEGACY_ALIASES, intrinsicName)) {
    alias = LEGACY_ALIASES[intrinsicName];
    intrinsicName = "%" + alias[0] + "%";
  }
  if (hasOwn$1(INTRINSICS, intrinsicName)) {
    var value = INTRINSICS[intrinsicName];
    if (value === needsEval) {
      value = doEval(intrinsicName);
    }
    if (typeof value === "undefined" && !allowMissing) {
      throw new $TypeError$3("intrinsic " + name + " exists, but is not available. Please file an issue!");
    }
    return {
      alias,
      name: intrinsicName,
      value
    };
  }
  throw new $SyntaxError$1("intrinsic " + name + " does not exist!");
};
var getIntrinsic = function GetIntrinsic(name, allowMissing) {
  if (typeof name !== "string" || name.length === 0) {
    throw new $TypeError$3("intrinsic name must be a non-empty string");
  }
  if (arguments.length > 1 && typeof allowMissing !== "boolean") {
    throw new $TypeError$3('"allowMissing" argument must be a boolean');
  }
  if ($exec$2(/^%?[^%]*%?$/, name) === null) {
    throw new $SyntaxError$1("`%` may not be present anywhere but at the beginning and end of the intrinsic name");
  }
  var parts = stringToPath(name);
  var intrinsicBaseName = parts.length > 0 ? parts[0] : "";
  var intrinsic = getBaseIntrinsic("%" + intrinsicBaseName + "%", allowMissing);
  var intrinsicRealName = intrinsic.name;
  var value = intrinsic.value;
  var skipFurtherCaching = false;
  var alias = intrinsic.alias;
  if (alias) {
    intrinsicBaseName = alias[0];
    $spliceApply(parts, $concat([0, 1], alias));
  }
  for (var i = 1, isOwn = true; i < parts.length; i += 1) {
    var part = parts[i];
    var first = $strSlice(part, 0, 1);
    var last = $strSlice(part, -1);
    if ((first === '"' || first === "'" || first === "`" || (last === '"' || last === "'" || last === "`")) && first !== last) {
      throw new $SyntaxError$1("property names with quotes must have matching quotes");
    }
    if (part === "constructor" || !isOwn) {
      skipFurtherCaching = true;
    }
    intrinsicBaseName += "." + part;
    intrinsicRealName = "%" + intrinsicBaseName + "%";
    if (hasOwn$1(INTRINSICS, intrinsicRealName)) {
      value = INTRINSICS[intrinsicRealName];
    } else if (value != null) {
      if (!(part in value)) {
        if (!allowMissing) {
          throw new $TypeError$3("base intrinsic for " + name + " exists, but the property is not available.");
        }
        return void 0;
      }
      if ($gOPD && i + 1 >= parts.length) {
        var desc2 = $gOPD(value, part);
        isOwn = !!desc2;
        if (isOwn && "get" in desc2 && !("originalValue" in desc2.get)) {
          value = desc2.get;
        } else {
          value = value[part];
        }
      } else {
        isOwn = hasOwn$1(value, part);
        value = value[part];
      }
      if (isOwn && !skipFurtherCaching) {
        INTRINSICS[intrinsicRealName] = value;
      }
    }
  }
  return value;
};
var GetIntrinsic$1 = getIntrinsic;
var callBindBasic2 = callBindApplyHelpers;
var $indexOf$1 = callBindBasic2([GetIntrinsic$1("%String.prototype.indexOf%")]);
var callBound$5 = function callBoundIntrinsic(name, allowMissing) {
  var intrinsic = (
    /** @type {(this: unknown, ...args: unknown[]) => unknown} */
    GetIntrinsic$1(name, !!allowMissing)
  );
  if (typeof intrinsic === "function" && $indexOf$1(name, ".prototype.") > -1) {
    return callBindBasic2(
      /** @type {const} */
      [intrinsic]
    );
  }
  return intrinsic;
};
var hasToStringTag$4 = shams();
var callBound$4 = callBound$5;
var $toString$2 = callBound$4("Object.prototype.toString");
var isStandardArguments = function isArguments(value) {
  if (hasToStringTag$4 && value && typeof value === "object" && Symbol.toStringTag in value) {
    return false;
  }
  return $toString$2(value) === "[object Arguments]";
};
var isLegacyArguments = function isArguments2(value) {
  if (isStandardArguments(value)) {
    return true;
  }
  return value !== null && typeof value === "object" && "length" in value && typeof value.length === "number" && value.length >= 0 && $toString$2(value) !== "[object Array]" && "callee" in value && $toString$2(value.callee) === "[object Function]";
};
var supportsStandardArguments = function() {
  return isStandardArguments(arguments);
}();
isStandardArguments.isLegacyArguments = isLegacyArguments;
var isArguments3 = supportsStandardArguments ? isStandardArguments : isLegacyArguments;
var callBound$3 = callBound$5;
var hasToStringTag$3 = shams();
var hasOwn = hasown;
var gOPD$2 = gopd$1;
var fn;
if (hasToStringTag$3) {
  var $exec$1 = callBound$3("RegExp.prototype.exec");
  var isRegexMarker = {};
  var throwRegexMarker = function() {
    throw isRegexMarker;
  };
  var badStringifier = {
    toString: throwRegexMarker,
    valueOf: throwRegexMarker
  };
  if (typeof Symbol.toPrimitive === "symbol") {
    badStringifier[Symbol.toPrimitive] = throwRegexMarker;
  }
  fn = function isRegex2(value) {
    if (!value || typeof value !== "object") {
      return false;
    }
    var descriptor = (
      /** @type {NonNullable<typeof gOPD>} */
      gOPD$2(
        /** @type {{ lastIndex?: unknown }} */
        value,
        "lastIndex"
      )
    );
    var hasLastIndexDataProperty = descriptor && hasOwn(descriptor, "value");
    if (!hasLastIndexDataProperty) {
      return false;
    }
    try {
      $exec$1(
        value,
        /** @type {string} */
        /** @type {unknown} */
        badStringifier
      );
    } catch (e) {
      return e === isRegexMarker;
    }
  };
} else {
  var $toString$1 = callBound$3("Object.prototype.toString");
  var regexClass = "[object RegExp]";
  fn = function isRegex2(value) {
    if (!value || typeof value !== "object" && typeof value !== "function") {
      return false;
    }
    return $toString$1(value) === regexClass;
  };
}
var isRegex$1 = fn;
var callBound$2 = callBound$5;
var isRegex = isRegex$1;
var $exec = callBound$2("RegExp.prototype.exec");
var $TypeError$2 = requireType();
var safeRegexTest$1 = function regexTester(regex) {
  if (!isRegex(regex)) {
    throw new $TypeError$2("`regex` must be a RegExp");
  }
  return function test(s) {
    return $exec(regex, s) !== null;
  };
};
var generatorFunction;
var hasRequiredGeneratorFunction;
function requireGeneratorFunction() {
  if (hasRequiredGeneratorFunction) return generatorFunction;
  hasRequiredGeneratorFunction = 1;
  const cached = (
    /** @type {GeneratorFunctionConstructor} */
    (function* () {
    }).constructor
  );
  generatorFunction = () => cached;
  return generatorFunction;
}
var callBound$1 = callBound$5;
var safeRegexTest = safeRegexTest$1;
var isFnRegex = safeRegexTest(/^\s*(?:function)?\*/);
var hasToStringTag$2 = shams();
var getProto$1 = getProto$3;
var toStr$2 = callBound$1("Object.prototype.toString");
var fnToStr$1 = callBound$1("Function.prototype.toString");
var getGeneratorFunction = requireGeneratorFunction();
var isGeneratorFunction = function isGeneratorFunction2(fn2) {
  if (typeof fn2 !== "function") {
    return false;
  }
  if (isFnRegex(fnToStr$1(fn2))) {
    return true;
  }
  if (!hasToStringTag$2) {
    var str = toStr$2(fn2);
    return str === "[object GeneratorFunction]";
  }
  if (!getProto$1) {
    return false;
  }
  var GeneratorFunction = getGeneratorFunction();
  return GeneratorFunction && getProto$1(fn2) === GeneratorFunction.prototype;
};
var fnToStr = Function.prototype.toString;
var reflectApply = typeof Reflect === "object" && Reflect !== null && Reflect.apply;
var badArrayLike;
var isCallableMarker;
if (typeof reflectApply === "function" && typeof Object.defineProperty === "function") {
  try {
    badArrayLike = Object.defineProperty({}, "length", {
      get: function() {
        throw isCallableMarker;
      }
    });
    isCallableMarker = {};
    reflectApply(function() {
      throw 42;
    }, null, badArrayLike);
  } catch (_) {
    if (_ !== isCallableMarker) {
      reflectApply = null;
    }
  }
} else {
  reflectApply = null;
}
var constructorRegex = /^\s*class\b/;
var isES6ClassFn = function isES6ClassFunction(value) {
  try {
    var fnStr = fnToStr.call(value);
    return constructorRegex.test(fnStr);
  } catch (e) {
    return false;
  }
};
var tryFunctionObject = function tryFunctionToStr(value) {
  try {
    if (isES6ClassFn(value)) {
      return false;
    }
    fnToStr.call(value);
    return true;
  } catch (e) {
    return false;
  }
};
var toStr$1 = Object.prototype.toString;
var objectClass = "[object Object]";
var fnClass = "[object Function]";
var genClass = "[object GeneratorFunction]";
var ddaClass = "[object HTMLAllCollection]";
var ddaClass2 = "[object HTML document.all class]";
var ddaClass3 = "[object HTMLCollection]";
var hasToStringTag$1 = typeof Symbol === "function" && !!Symbol.toStringTag;
var isIE68 = !(0 in [,]);
var isDDA = function isDocumentDotAll() {
  return false;
};
if (typeof document === "object") {
  var all = document.all;
  if (toStr$1.call(all) === toStr$1.call(document.all)) {
    isDDA = function isDocumentDotAll2(value) {
      if ((isIE68 || !value) && (typeof value === "undefined" || typeof value === "object")) {
        try {
          var str = toStr$1.call(value);
          return (str === ddaClass || str === ddaClass2 || str === ddaClass3 || str === objectClass) && value("") == null;
        } catch (e) {
        }
      }
      return false;
    };
  }
}
var isCallable$1 = reflectApply ? function isCallable(value) {
  if (isDDA(value)) {
    return true;
  }
  if (!value) {
    return false;
  }
  if (typeof value !== "function" && typeof value !== "object") {
    return false;
  }
  try {
    reflectApply(value, null, badArrayLike);
  } catch (e) {
    if (e !== isCallableMarker) {
      return false;
    }
  }
  return !isES6ClassFn(value) && tryFunctionObject(value);
} : function isCallable2(value) {
  if (isDDA(value)) {
    return true;
  }
  if (!value) {
    return false;
  }
  if (typeof value !== "function" && typeof value !== "object") {
    return false;
  }
  if (hasToStringTag$1) {
    return tryFunctionObject(value);
  }
  if (isES6ClassFn(value)) {
    return false;
  }
  var strClass = toStr$1.call(value);
  if (strClass !== fnClass && strClass !== genClass && !/^\[object HTML/.test(strClass)) {
    return false;
  }
  return tryFunctionObject(value);
};
var isCallable3 = isCallable$1;
var toStr = Object.prototype.toString;
var hasOwnProperty = Object.prototype.hasOwnProperty;
var forEachArray = function forEachArray2(array, iterator, receiver) {
  for (var i = 0, len = array.length; i < len; i++) {
    if (hasOwnProperty.call(array, i)) {
      if (receiver == null) {
        iterator(array[i], i, array);
      } else {
        iterator.call(receiver, array[i], i, array);
      }
    }
  }
};
var forEachString = function forEachString2(string, iterator, receiver) {
  for (var i = 0, len = string.length; i < len; i++) {
    if (receiver == null) {
      iterator(string.charAt(i), i, string);
    } else {
      iterator.call(receiver, string.charAt(i), i, string);
    }
  }
};
var forEachObject = function forEachObject2(object, iterator, receiver) {
  for (var k in object) {
    if (hasOwnProperty.call(object, k)) {
      if (receiver == null) {
        iterator(object[k], k, object);
      } else {
        iterator.call(receiver, object[k], k, object);
      }
    }
  }
};
function isArray(x) {
  return toStr.call(x) === "[object Array]";
}
var forEach$1 = function forEach(list, iterator, thisArg) {
  if (!isCallable3(iterator)) {
    throw new TypeError("iterator must be a function");
  }
  var receiver;
  if (arguments.length >= 3) {
    receiver = thisArg;
  }
  if (isArray(list)) {
    forEachArray(list, iterator, receiver);
  } else if (typeof list === "string") {
    forEachString(list, iterator, receiver);
  } else {
    forEachObject(list, iterator, receiver);
  }
};
var possibleTypedArrayNames = [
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
];
var possibleNames = possibleTypedArrayNames;
var g$1 = typeof globalThis === "undefined" ? commonjsGlobal : globalThis;
var availableTypedArrays$1 = function availableTypedArrays() {
  var out = [];
  for (var i = 0; i < possibleNames.length; i++) {
    if (typeof g$1[possibleNames[i]] === "function") {
      out[out.length] = possibleNames[i];
    }
  }
  return out;
};
var callBind$1 = { exports: {} };
var $defineProperty$1 = esDefineProperty;
var $SyntaxError = syntax;
var $TypeError$1 = requireType();
var gopd = gopd$1;
var defineDataProperty = function defineDataProperty2(obj, property, value) {
  if (!obj || typeof obj !== "object" && typeof obj !== "function") {
    throw new $TypeError$1("`obj` must be an object or a function`");
  }
  if (typeof property !== "string" && typeof property !== "symbol") {
    throw new $TypeError$1("`property` must be a string or a symbol`");
  }
  if (arguments.length > 3 && typeof arguments[3] !== "boolean" && arguments[3] !== null) {
    throw new $TypeError$1("`nonEnumerable`, if provided, must be a boolean or null");
  }
  if (arguments.length > 4 && typeof arguments[4] !== "boolean" && arguments[4] !== null) {
    throw new $TypeError$1("`nonWritable`, if provided, must be a boolean or null");
  }
  if (arguments.length > 5 && typeof arguments[5] !== "boolean" && arguments[5] !== null) {
    throw new $TypeError$1("`nonConfigurable`, if provided, must be a boolean or null");
  }
  if (arguments.length > 6 && typeof arguments[6] !== "boolean") {
    throw new $TypeError$1("`loose`, if provided, must be a boolean");
  }
  var nonEnumerable = arguments.length > 3 ? arguments[3] : null;
  var nonWritable = arguments.length > 4 ? arguments[4] : null;
  var nonConfigurable = arguments.length > 5 ? arguments[5] : null;
  var loose = arguments.length > 6 ? arguments[6] : false;
  var desc2 = !!gopd && gopd(obj, property);
  if ($defineProperty$1) {
    $defineProperty$1(obj, property, {
      configurable: nonConfigurable === null && desc2 ? desc2.configurable : !nonConfigurable,
      enumerable: nonEnumerable === null && desc2 ? desc2.enumerable : !nonEnumerable,
      value,
      writable: nonWritable === null && desc2 ? desc2.writable : !nonWritable
    });
  } else if (loose || !nonEnumerable && !nonWritable && !nonConfigurable) {
    obj[property] = value;
  } else {
    throw new $SyntaxError("This environment does not support defining a property as non-configurable, non-writable, or non-enumerable.");
  }
};
var $defineProperty = esDefineProperty;
var hasPropertyDescriptors = function hasPropertyDescriptors2() {
  return !!$defineProperty;
};
hasPropertyDescriptors.hasArrayLengthDefineBug = function hasArrayLengthDefineBug() {
  if (!$defineProperty) {
    return null;
  }
  try {
    return $defineProperty([], "length", { value: 1 }).length !== 1;
  } catch (e) {
    return true;
  }
};
var hasPropertyDescriptors_1 = hasPropertyDescriptors;
var GetIntrinsic2 = getIntrinsic;
var define = defineDataProperty;
var hasDescriptors = hasPropertyDescriptors_1();
var gOPD$1 = gopd$1;
var $TypeError = requireType();
var $floor = GetIntrinsic2("%Math.floor%");
var setFunctionLength = function setFunctionLength2(fn2, length) {
  if (typeof fn2 !== "function") {
    throw new $TypeError("`fn` is not a function");
  }
  if (typeof length !== "number" || length < 0 || length > 4294967295 || $floor(length) !== length) {
    throw new $TypeError("`length` must be a positive 32-bit integer");
  }
  var loose = arguments.length > 2 && !!arguments[2];
  var functionLengthIsConfigurable = true;
  var functionLengthIsWritable = true;
  if ("length" in fn2 && gOPD$1) {
    var desc2 = gOPD$1(fn2, "length");
    if (desc2 && !desc2.configurable) {
      functionLengthIsConfigurable = false;
    }
    if (desc2 && !desc2.writable) {
      functionLengthIsWritable = false;
    }
  }
  if (functionLengthIsConfigurable || functionLengthIsWritable || !loose) {
    if (hasDescriptors) {
      define(
        /** @type {Parameters<define>[0]} */
        fn2,
        "length",
        length,
        true,
        true
      );
    } else {
      define(
        /** @type {Parameters<define>[0]} */
        fn2,
        "length",
        length
      );
    }
  }
  return fn2;
};
var bind2 = functionBind;
var $apply = functionApply;
var actualApply = actualApply$1;
var applyBind = function applyBind2() {
  return actualApply(bind2, $apply, arguments);
};
(function(module) {
  var setFunctionLength$1 = setFunctionLength;
  var $defineProperty2 = esDefineProperty;
  var callBindBasic3 = callBindApplyHelpers;
  var applyBind$1 = applyBind;
  module.exports = function callBind2(originalFunction) {
    var func = callBindBasic3(arguments);
    var adjustedLength = 1 + originalFunction.length - (arguments.length - 1);
    return setFunctionLength$1(
      func,
      adjustedLength > 0 ? adjustedLength : 0,
      true
    );
  };
  if ($defineProperty2) {
    $defineProperty2(module.exports, "apply", { value: applyBind$1 });
  } else {
    module.exports.apply = applyBind$1;
  }
})(callBind$1);
var callBindExports = callBind$1.exports;
var forEach2 = forEach$1;
var availableTypedArrays2 = availableTypedArrays$1;
var callBind = callBindExports;
var callBound = callBound$5;
var gOPD = gopd$1;
var getProto4 = getProto$3;
var $toString = callBound("Object.prototype.toString");
var hasToStringTag = shams();
var g = typeof globalThis === "undefined" ? commonjsGlobal : globalThis;
var typedArrays = availableTypedArrays2();
var $slice = callBound("String.prototype.slice");
var $indexOf = callBound("Array.prototype.indexOf", true) || function indexOf(array, value) {
  for (var i = 0; i < array.length; i += 1) {
    if (array[i] === value) {
      return i;
    }
  }
  return -1;
};
var cache = { __proto__: null };
if (hasToStringTag && gOPD && getProto4) {
  forEach2(typedArrays, function(typedArray) {
    var arr = new g[typedArray]();
    if (Symbol.toStringTag in arr && getProto4) {
      var proto = getProto4(arr);
      var descriptor = gOPD(proto, Symbol.toStringTag);
      if (!descriptor && proto) {
        var superProto = getProto4(proto);
        descriptor = gOPD(superProto, Symbol.toStringTag);
      }
      if (descriptor && descriptor.get) {
        var bound = callBind(descriptor.get);
        cache[
          /** @type {`$${TypedArrayName}`} */
          "$" + typedArray
        ] = bound;
      }
    }
  });
} else {
  forEach2(typedArrays, function(typedArray) {
    var arr = new g[typedArray]();
    var fn2 = arr.slice || arr.set;
    if (fn2) {
      var bound = (
        /** @type {typeof BoundSlice | typeof BoundSet} */
        // @ts-expect-error TODO FIXME
        callBind(fn2)
      );
      cache[
        /** @type {`$${TypedArrayName}`} */
        "$" + typedArray
      ] = bound;
    }
  });
}
function tryTypedArrays(value) {
  var found = false;
  forEach2(
    /** @type {Record<`$${TypedArrayName}`, Getter>} */
    cache,
    /** @param {Getter} getter @param {`$${TypedArrayName}`} typedArray */
    function(getter, typedArray) {
      if (!found) {
        try {
          if ("$" + getter(value) === typedArray) {
            found = /** @type {TypedArrayName} */
            $slice(typedArray, 1);
          }
        } catch (e) {
        }
      }
    }
  );
  return found;
}
function trySlices(value) {
  var found = false;
  forEach2(
    /** @type {Record<`$${TypedArrayName}`, Getter>} */
    cache,
    /** @param {Getter} getter @param {`$${TypedArrayName}`} name */
    function(getter, name) {
      if (!found) {
        try {
          getter(value);
          found = /** @type {TypedArrayName} */
          $slice(name, 1);
        } catch (e) {
        }
      }
    }
  );
  return found;
}
function isTATag(tag) {
  return $indexOf(typedArrays, tag) > -1;
}
function whichTypedArray$1(value) {
  if (!value || typeof value !== "object") {
    return false;
  }
  if (!hasToStringTag) {
    var tag = $slice($toString(value), 8, -1);
    if (isTATag(tag)) {
      return tag;
    }
    if (tag !== "Object") {
      return false;
    }
    return trySlices(value);
  }
  if (!gOPD) {
    return null;
  }
  return tryTypedArrays(value);
}
var whichTypedArray_1 = whichTypedArray$1;
var whichTypedArray = whichTypedArray_1;
var isTypedArray = function isTypedArray2(value) {
  return !!whichTypedArray(value);
};
(function(exports) {
  var isArgumentsObject = isArguments3;
  var isGeneratorFunction$1 = isGeneratorFunction;
  var whichTypedArray2 = whichTypedArray_1;
  var isTypedArray$1 = isTypedArray;
  function uncurryThis(f) {
    return f.call.bind(f);
  }
  var BigIntSupported = typeof BigInt !== "undefined";
  var SymbolSupported = typeof Symbol !== "undefined";
  var ObjectToString = uncurryThis(Object.prototype.toString);
  var numberValue = uncurryThis(Number.prototype.valueOf);
  var stringValue = uncurryThis(String.prototype.valueOf);
  var booleanValue = uncurryThis(Boolean.prototype.valueOf);
  if (BigIntSupported) {
    var bigIntValue = uncurryThis(BigInt.prototype.valueOf);
  }
  if (SymbolSupported) {
    var symbolValue = uncurryThis(Symbol.prototype.valueOf);
  }
  function checkBoxedPrimitive(value, prototypeValueOf) {
    if (typeof value !== "object") {
      return false;
    }
    try {
      prototypeValueOf(value);
      return true;
    } catch (e) {
      return false;
    }
  }
  exports.isArgumentsObject = isArgumentsObject;
  exports.isGeneratorFunction = isGeneratorFunction$1;
  exports.isTypedArray = isTypedArray$1;
  function isPromise(input) {
    return typeof Promise !== "undefined" && input instanceof Promise || input !== null && typeof input === "object" && typeof input.then === "function" && typeof input.catch === "function";
  }
  exports.isPromise = isPromise;
  function isArrayBufferView(value) {
    if (typeof ArrayBuffer !== "undefined" && ArrayBuffer.isView) {
      return ArrayBuffer.isView(value);
    }
    return isTypedArray$1(value) || isDataView(value);
  }
  exports.isArrayBufferView = isArrayBufferView;
  function isUint8Array(value) {
    return whichTypedArray2(value) === "Uint8Array";
  }
  exports.isUint8Array = isUint8Array;
  function isUint8ClampedArray(value) {
    return whichTypedArray2(value) === "Uint8ClampedArray";
  }
  exports.isUint8ClampedArray = isUint8ClampedArray;
  function isUint16Array(value) {
    return whichTypedArray2(value) === "Uint16Array";
  }
  exports.isUint16Array = isUint16Array;
  function isUint32Array(value) {
    return whichTypedArray2(value) === "Uint32Array";
  }
  exports.isUint32Array = isUint32Array;
  function isInt8Array(value) {
    return whichTypedArray2(value) === "Int8Array";
  }
  exports.isInt8Array = isInt8Array;
  function isInt16Array(value) {
    return whichTypedArray2(value) === "Int16Array";
  }
  exports.isInt16Array = isInt16Array;
  function isInt32Array(value) {
    return whichTypedArray2(value) === "Int32Array";
  }
  exports.isInt32Array = isInt32Array;
  function isFloat32Array(value) {
    return whichTypedArray2(value) === "Float32Array";
  }
  exports.isFloat32Array = isFloat32Array;
  function isFloat64Array(value) {
    return whichTypedArray2(value) === "Float64Array";
  }
  exports.isFloat64Array = isFloat64Array;
  function isBigInt64Array(value) {
    return whichTypedArray2(value) === "BigInt64Array";
  }
  exports.isBigInt64Array = isBigInt64Array;
  function isBigUint64Array(value) {
    return whichTypedArray2(value) === "BigUint64Array";
  }
  exports.isBigUint64Array = isBigUint64Array;
  function isMapToString(value) {
    return ObjectToString(value) === "[object Map]";
  }
  isMapToString.working = typeof Map !== "undefined" && isMapToString(/* @__PURE__ */ new Map());
  function isMap(value) {
    if (typeof Map === "undefined") {
      return false;
    }
    return isMapToString.working ? isMapToString(value) : value instanceof Map;
  }
  exports.isMap = isMap;
  function isSetToString(value) {
    return ObjectToString(value) === "[object Set]";
  }
  isSetToString.working = typeof Set !== "undefined" && isSetToString(/* @__PURE__ */ new Set());
  function isSet(value) {
    if (typeof Set === "undefined") {
      return false;
    }
    return isSetToString.working ? isSetToString(value) : value instanceof Set;
  }
  exports.isSet = isSet;
  function isWeakMapToString(value) {
    return ObjectToString(value) === "[object WeakMap]";
  }
  isWeakMapToString.working = typeof WeakMap !== "undefined" && isWeakMapToString(/* @__PURE__ */ new WeakMap());
  function isWeakMap(value) {
    if (typeof WeakMap === "undefined") {
      return false;
    }
    return isWeakMapToString.working ? isWeakMapToString(value) : value instanceof WeakMap;
  }
  exports.isWeakMap = isWeakMap;
  function isWeakSetToString(value) {
    return ObjectToString(value) === "[object WeakSet]";
  }
  isWeakSetToString.working = typeof WeakSet !== "undefined" && isWeakSetToString(/* @__PURE__ */ new WeakSet());
  function isWeakSet(value) {
    return isWeakSetToString(value);
  }
  exports.isWeakSet = isWeakSet;
  function isArrayBufferToString(value) {
    return ObjectToString(value) === "[object ArrayBuffer]";
  }
  isArrayBufferToString.working = typeof ArrayBuffer !== "undefined" && isArrayBufferToString(new ArrayBuffer());
  function isArrayBuffer(value) {
    if (typeof ArrayBuffer === "undefined") {
      return false;
    }
    return isArrayBufferToString.working ? isArrayBufferToString(value) : value instanceof ArrayBuffer;
  }
  exports.isArrayBuffer = isArrayBuffer;
  function isDataViewToString(value) {
    return ObjectToString(value) === "[object DataView]";
  }
  isDataViewToString.working = typeof ArrayBuffer !== "undefined" && typeof DataView !== "undefined" && isDataViewToString(new DataView(new ArrayBuffer(1), 0, 1));
  function isDataView(value) {
    if (typeof DataView === "undefined") {
      return false;
    }
    return isDataViewToString.working ? isDataViewToString(value) : value instanceof DataView;
  }
  exports.isDataView = isDataView;
  var SharedArrayBufferCopy = typeof SharedArrayBuffer !== "undefined" ? SharedArrayBuffer : void 0;
  function isSharedArrayBufferToString(value) {
    return ObjectToString(value) === "[object SharedArrayBuffer]";
  }
  function isSharedArrayBuffer(value) {
    if (typeof SharedArrayBufferCopy === "undefined") {
      return false;
    }
    if (typeof isSharedArrayBufferToString.working === "undefined") {
      isSharedArrayBufferToString.working = isSharedArrayBufferToString(new SharedArrayBufferCopy());
    }
    return isSharedArrayBufferToString.working ? isSharedArrayBufferToString(value) : value instanceof SharedArrayBufferCopy;
  }
  exports.isSharedArrayBuffer = isSharedArrayBuffer;
  function isAsyncFunction(value) {
    return ObjectToString(value) === "[object AsyncFunction]";
  }
  exports.isAsyncFunction = isAsyncFunction;
  function isMapIterator(value) {
    return ObjectToString(value) === "[object Map Iterator]";
  }
  exports.isMapIterator = isMapIterator;
  function isSetIterator(value) {
    return ObjectToString(value) === "[object Set Iterator]";
  }
  exports.isSetIterator = isSetIterator;
  function isGeneratorObject(value) {
    return ObjectToString(value) === "[object Generator]";
  }
  exports.isGeneratorObject = isGeneratorObject;
  function isWebAssemblyCompiledModule(value) {
    return ObjectToString(value) === "[object WebAssembly.Module]";
  }
  exports.isWebAssemblyCompiledModule = isWebAssemblyCompiledModule;
  function isNumberObject(value) {
    return checkBoxedPrimitive(value, numberValue);
  }
  exports.isNumberObject = isNumberObject;
  function isStringObject(value) {
    return checkBoxedPrimitive(value, stringValue);
  }
  exports.isStringObject = isStringObject;
  function isBooleanObject(value) {
    return checkBoxedPrimitive(value, booleanValue);
  }
  exports.isBooleanObject = isBooleanObject;
  function isBigIntObject(value) {
    return BigIntSupported && checkBoxedPrimitive(value, bigIntValue);
  }
  exports.isBigIntObject = isBigIntObject;
  function isSymbolObject(value) {
    return SymbolSupported && checkBoxedPrimitive(value, symbolValue);
  }
  exports.isSymbolObject = isSymbolObject;
  function isBoxedPrimitive(value) {
    return isNumberObject(value) || isStringObject(value) || isBooleanObject(value) || isBigIntObject(value) || isSymbolObject(value);
  }
  exports.isBoxedPrimitive = isBoxedPrimitive;
  function isAnyArrayBuffer(value) {
    return typeof Uint8Array !== "undefined" && (isArrayBuffer(value) || isSharedArrayBuffer(value));
  }
  exports.isAnyArrayBuffer = isAnyArrayBuffer;
  ["isProxy", "isExternal", "isModuleNamespaceObject"].forEach(function(method) {
    Object.defineProperty(exports, method, {
      enumerable: false,
      value: function() {
        throw new Error(method + " is not supported in userland");
      }
    });
  });
})(types);
var isBufferBrowser = function isBuffer(arg) {
  return arg && typeof arg === "object" && typeof arg.copy === "function" && typeof arg.fill === "function" && typeof arg.readUInt8 === "function";
};
var inherits_browser = { exports: {} };
if (typeof Object.create === "function") {
  inherits_browser.exports = function inherits(ctor, superCtor) {
    if (superCtor) {
      ctor.super_ = superCtor;
      ctor.prototype = Object.create(superCtor.prototype, {
        constructor: {
          value: ctor,
          enumerable: false,
          writable: true,
          configurable: true
        }
      });
    }
  };
} else {
  inherits_browser.exports = function inherits(ctor, superCtor) {
    if (superCtor) {
      ctor.super_ = superCtor;
      var TempCtor = function() {
      };
      TempCtor.prototype = superCtor.prototype;
      ctor.prototype = new TempCtor();
      ctor.prototype.constructor = ctor;
    }
  };
}
var inherits_browserExports = inherits_browser.exports;
(function(exports) {
  var getOwnPropertyDescriptors = Object.getOwnPropertyDescriptors || function getOwnPropertyDescriptors2(obj) {
    var keys = Object.keys(obj);
    var descriptors = {};
    for (var i = 0; i < keys.length; i++) {
      descriptors[keys[i]] = Object.getOwnPropertyDescriptor(obj, keys[i]);
    }
    return descriptors;
  };
  var formatRegExp = /%[sdj%]/g;
  exports.format = function(f) {
    if (!isString(f)) {
      var objects = [];
      for (var i = 0; i < arguments.length; i++) {
        objects.push(inspect(arguments[i]));
      }
      return objects.join(" ");
    }
    var i = 1;
    var args = arguments;
    var len = args.length;
    var str = String(f).replace(formatRegExp, function(x2) {
      if (x2 === "%%") return "%";
      if (i >= len) return x2;
      switch (x2) {
        case "%s":
          return String(args[i++]);
        case "%d":
          return Number(args[i++]);
        case "%j":
          try {
            return JSON.stringify(args[i++]);
          } catch (_) {
            return "[Circular]";
          }
        default:
          return x2;
      }
    });
    for (var x = args[i]; i < len; x = args[++i]) {
      if (isNull(x) || !isObject(x)) {
        str += " " + x;
      } else {
        str += " " + inspect(x);
      }
    }
    return str;
  };
  exports.deprecate = function(fn2, msg) {
    if (typeof process$1 !== "undefined" && process$1.noDeprecation === true) {
      return fn2;
    }
    if (typeof process$1 === "undefined") {
      return function() {
        return exports.deprecate(fn2, msg).apply(this, arguments);
      };
    }
    var warned = false;
    function deprecated() {
      if (!warned) {
        if (process$1.throwDeprecation) {
          throw new Error(msg);
        } else if (process$1.traceDeprecation) {
          console.trace(msg);
        } else {
          console.error(msg);
        }
        warned = true;
      }
      return fn2.apply(this, arguments);
    }
    return deprecated;
  };
  var debugs = {};
  var debugEnvRegex = /^$/;
  if (process$1.env.NODE_DEBUG) {
    var debugEnv = process$1.env.NODE_DEBUG;
    debugEnv = debugEnv.replace(/[|\\{}()[\]^$+?.]/g, "\\$&").replace(/\*/g, ".*").replace(/,/g, "$|^").toUpperCase();
    debugEnvRegex = new RegExp("^" + debugEnv + "$", "i");
  }
  exports.debuglog = function(set) {
    set = set.toUpperCase();
    if (!debugs[set]) {
      if (debugEnvRegex.test(set)) {
        var pid = process$1.pid;
        debugs[set] = function() {
          var msg = exports.format.apply(exports, arguments);
          console.error("%s %d: %s", set, pid, msg);
        };
      } else {
        debugs[set] = function() {
        };
      }
    }
    return debugs[set];
  };
  function inspect(obj, opts) {
    var ctx = {
      seen: [],
      stylize: stylizeNoColor
    };
    if (arguments.length >= 3) ctx.depth = arguments[2];
    if (arguments.length >= 4) ctx.colors = arguments[3];
    if (isBoolean(opts)) {
      ctx.showHidden = opts;
    } else if (opts) {
      exports._extend(ctx, opts);
    }
    if (isUndefined(ctx.showHidden)) ctx.showHidden = false;
    if (isUndefined(ctx.depth)) ctx.depth = 2;
    if (isUndefined(ctx.colors)) ctx.colors = false;
    if (isUndefined(ctx.customInspect)) ctx.customInspect = true;
    if (ctx.colors) ctx.stylize = stylizeWithColor;
    return formatValue(ctx, obj, ctx.depth);
  }
  exports.inspect = inspect;
  inspect.colors = {
    "bold": [1, 22],
    "italic": [3, 23],
    "underline": [4, 24],
    "inverse": [7, 27],
    "white": [37, 39],
    "grey": [90, 39],
    "black": [30, 39],
    "blue": [34, 39],
    "cyan": [36, 39],
    "green": [32, 39],
    "magenta": [35, 39],
    "red": [31, 39],
    "yellow": [33, 39]
  };
  inspect.styles = {
    "special": "cyan",
    "number": "yellow",
    "boolean": "yellow",
    "undefined": "grey",
    "null": "bold",
    "string": "green",
    "date": "magenta",
    // "name": intentionally not styling
    "regexp": "red"
  };
  function stylizeWithColor(str, styleType) {
    var style = inspect.styles[styleType];
    if (style) {
      return "\x1B[" + inspect.colors[style][0] + "m" + str + "\x1B[" + inspect.colors[style][1] + "m";
    } else {
      return str;
    }
  }
  function stylizeNoColor(str, styleType) {
    return str;
  }
  function arrayToHash(array) {
    var hash = {};
    array.forEach(function(val, idx) {
      hash[val] = true;
    });
    return hash;
  }
  function formatValue(ctx, value, recurseTimes) {
    if (ctx.customInspect && value && isFunction(value.inspect) && // Filter out the util module, it's inspect function is special
    value.inspect !== exports.inspect && // Also filter out any prototype objects using the circular check.
    !(value.constructor && value.constructor.prototype === value)) {
      var ret = value.inspect(recurseTimes, ctx);
      if (!isString(ret)) {
        ret = formatValue(ctx, ret, recurseTimes);
      }
      return ret;
    }
    var primitive = formatPrimitive(ctx, value);
    if (primitive) {
      return primitive;
    }
    var keys = Object.keys(value);
    var visibleKeys = arrayToHash(keys);
    if (ctx.showHidden) {
      keys = Object.getOwnPropertyNames(value);
    }
    if (isError(value) && (keys.indexOf("message") >= 0 || keys.indexOf("description") >= 0)) {
      return formatError(value);
    }
    if (keys.length === 0) {
      if (isFunction(value)) {
        var name = value.name ? ": " + value.name : "";
        return ctx.stylize("[Function" + name + "]", "special");
      }
      if (isRegExp(value)) {
        return ctx.stylize(RegExp.prototype.toString.call(value), "regexp");
      }
      if (isDate(value)) {
        return ctx.stylize(Date.prototype.toString.call(value), "date");
      }
      if (isError(value)) {
        return formatError(value);
      }
    }
    var base = "", array = false, braces = ["{", "}"];
    if (isArray2(value)) {
      array = true;
      braces = ["[", "]"];
    }
    if (isFunction(value)) {
      var n = value.name ? ": " + value.name : "";
      base = " [Function" + n + "]";
    }
    if (isRegExp(value)) {
      base = " " + RegExp.prototype.toString.call(value);
    }
    if (isDate(value)) {
      base = " " + Date.prototype.toUTCString.call(value);
    }
    if (isError(value)) {
      base = " " + formatError(value);
    }
    if (keys.length === 0 && (!array || value.length == 0)) {
      return braces[0] + base + braces[1];
    }
    if (recurseTimes < 0) {
      if (isRegExp(value)) {
        return ctx.stylize(RegExp.prototype.toString.call(value), "regexp");
      } else {
        return ctx.stylize("[Object]", "special");
      }
    }
    ctx.seen.push(value);
    var output;
    if (array) {
      output = formatArray(ctx, value, recurseTimes, visibleKeys, keys);
    } else {
      output = keys.map(function(key) {
        return formatProperty(ctx, value, recurseTimes, visibleKeys, key, array);
      });
    }
    ctx.seen.pop();
    return reduceToSingleString(output, base, braces);
  }
  function formatPrimitive(ctx, value) {
    if (isUndefined(value))
      return ctx.stylize("undefined", "undefined");
    if (isString(value)) {
      var simple = "'" + JSON.stringify(value).replace(/^"|"$/g, "").replace(/'/g, "\\'").replace(/\\"/g, '"') + "'";
      return ctx.stylize(simple, "string");
    }
    if (isNumber(value))
      return ctx.stylize("" + value, "number");
    if (isBoolean(value))
      return ctx.stylize("" + value, "boolean");
    if (isNull(value))
      return ctx.stylize("null", "null");
  }
  function formatError(value) {
    return "[" + Error.prototype.toString.call(value) + "]";
  }
  function formatArray(ctx, value, recurseTimes, visibleKeys, keys) {
    var output = [];
    for (var i = 0, l = value.length; i < l; ++i) {
      if (hasOwnProperty2(value, String(i))) {
        output.push(formatProperty(
          ctx,
          value,
          recurseTimes,
          visibleKeys,
          String(i),
          true
        ));
      } else {
        output.push("");
      }
    }
    keys.forEach(function(key) {
      if (!key.match(/^\d+$/)) {
        output.push(formatProperty(
          ctx,
          value,
          recurseTimes,
          visibleKeys,
          key,
          true
        ));
      }
    });
    return output;
  }
  function formatProperty(ctx, value, recurseTimes, visibleKeys, key, array) {
    var name, str, desc2;
    desc2 = Object.getOwnPropertyDescriptor(value, key) || { value: value[key] };
    if (desc2.get) {
      if (desc2.set) {
        str = ctx.stylize("[Getter/Setter]", "special");
      } else {
        str = ctx.stylize("[Getter]", "special");
      }
    } else {
      if (desc2.set) {
        str = ctx.stylize("[Setter]", "special");
      }
    }
    if (!hasOwnProperty2(visibleKeys, key)) {
      name = "[" + key + "]";
    }
    if (!str) {
      if (ctx.seen.indexOf(desc2.value) < 0) {
        if (isNull(recurseTimes)) {
          str = formatValue(ctx, desc2.value, null);
        } else {
          str = formatValue(ctx, desc2.value, recurseTimes - 1);
        }
        if (str.indexOf("\n") > -1) {
          if (array) {
            str = str.split("\n").map(function(line) {
              return "  " + line;
            }).join("\n").slice(2);
          } else {
            str = "\n" + str.split("\n").map(function(line) {
              return "   " + line;
            }).join("\n");
          }
        }
      } else {
        str = ctx.stylize("[Circular]", "special");
      }
    }
    if (isUndefined(name)) {
      if (array && key.match(/^\d+$/)) {
        return str;
      }
      name = JSON.stringify("" + key);
      if (name.match(/^"([a-zA-Z_][a-zA-Z_0-9]*)"$/)) {
        name = name.slice(1, -1);
        name = ctx.stylize(name, "name");
      } else {
        name = name.replace(/'/g, "\\'").replace(/\\"/g, '"').replace(/(^"|"$)/g, "'");
        name = ctx.stylize(name, "string");
      }
    }
    return name + ": " + str;
  }
  function reduceToSingleString(output, base, braces) {
    var length = output.reduce(function(prev, cur) {
      if (cur.indexOf("\n") >= 0) ;
      return prev + cur.replace(/\u001b\[\d\d?m/g, "").length + 1;
    }, 0);
    if (length > 60) {
      return braces[0] + (base === "" ? "" : base + "\n ") + " " + output.join(",\n  ") + " " + braces[1];
    }
    return braces[0] + base + " " + output.join(", ") + " " + braces[1];
  }
  exports.types = types;
  function isArray2(ar) {
    return Array.isArray(ar);
  }
  exports.isArray = isArray2;
  function isBoolean(arg) {
    return typeof arg === "boolean";
  }
  exports.isBoolean = isBoolean;
  function isNull(arg) {
    return arg === null;
  }
  exports.isNull = isNull;
  function isNullOrUndefined(arg) {
    return arg == null;
  }
  exports.isNullOrUndefined = isNullOrUndefined;
  function isNumber(arg) {
    return typeof arg === "number";
  }
  exports.isNumber = isNumber;
  function isString(arg) {
    return typeof arg === "string";
  }
  exports.isString = isString;
  function isSymbol(arg) {
    return typeof arg === "symbol";
  }
  exports.isSymbol = isSymbol;
  function isUndefined(arg) {
    return arg === void 0;
  }
  exports.isUndefined = isUndefined;
  function isRegExp(re) {
    return isObject(re) && objectToString(re) === "[object RegExp]";
  }
  exports.isRegExp = isRegExp;
  exports.types.isRegExp = isRegExp;
  function isObject(arg) {
    return typeof arg === "object" && arg !== null;
  }
  exports.isObject = isObject;
  function isDate(d) {
    return isObject(d) && objectToString(d) === "[object Date]";
  }
  exports.isDate = isDate;
  exports.types.isDate = isDate;
  function isError(e) {
    return isObject(e) && (objectToString(e) === "[object Error]" || e instanceof Error);
  }
  exports.isError = isError;
  exports.types.isNativeError = isError;
  function isFunction(arg) {
    return typeof arg === "function";
  }
  exports.isFunction = isFunction;
  function isPrimitive(arg) {
    return arg === null || typeof arg === "boolean" || typeof arg === "number" || typeof arg === "string" || typeof arg === "symbol" || // ES6 symbol
    typeof arg === "undefined";
  }
  exports.isPrimitive = isPrimitive;
  exports.isBuffer = isBufferBrowser;
  function objectToString(o) {
    return Object.prototype.toString.call(o);
  }
  function pad(n) {
    return n < 10 ? "0" + n.toString(10) : n.toString(10);
  }
  var months = [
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
  function timestamp() {
    var d = /* @__PURE__ */ new Date();
    var time = [
      pad(d.getHours()),
      pad(d.getMinutes()),
      pad(d.getSeconds())
    ].join(":");
    return [d.getDate(), months[d.getMonth()], time].join(" ");
  }
  exports.log = function() {
    console.log("%s - %s", timestamp(), exports.format.apply(exports, arguments));
  };
  exports.inherits = inherits_browserExports;
  exports._extend = function(origin, add) {
    if (!add || !isObject(add)) return origin;
    var keys = Object.keys(add);
    var i = keys.length;
    while (i--) {
      origin[keys[i]] = add[keys[i]];
    }
    return origin;
  };
  function hasOwnProperty2(obj, prop) {
    return Object.prototype.hasOwnProperty.call(obj, prop);
  }
  var kCustomPromisifiedSymbol = typeof Symbol !== "undefined" ? Symbol("util.promisify.custom") : void 0;
  exports.promisify = function promisify(original) {
    if (typeof original !== "function")
      throw new TypeError('The "original" argument must be of type Function');
    if (kCustomPromisifiedSymbol && original[kCustomPromisifiedSymbol]) {
      var fn2 = original[kCustomPromisifiedSymbol];
      if (typeof fn2 !== "function") {
        throw new TypeError('The "util.promisify.custom" argument must be of type Function');
      }
      Object.defineProperty(fn2, kCustomPromisifiedSymbol, {
        value: fn2,
        enumerable: false,
        writable: false,
        configurable: true
      });
      return fn2;
    }
    function fn2() {
      var promiseResolve, promiseReject;
      var promise2 = new Promise(function(resolve, reject) {
        promiseResolve = resolve;
        promiseReject = reject;
      });
      var args = [];
      for (var i = 0; i < arguments.length; i++) {
        args.push(arguments[i]);
      }
      args.push(function(err, value) {
        if (err) {
          promiseReject(err);
        } else {
          promiseResolve(value);
        }
      });
      try {
        original.apply(this, args);
      } catch (err) {
        promiseReject(err);
      }
      return promise2;
    }
    Object.setPrototypeOf(fn2, Object.getPrototypeOf(original));
    if (kCustomPromisifiedSymbol) Object.defineProperty(fn2, kCustomPromisifiedSymbol, {
      value: fn2,
      enumerable: false,
      writable: false,
      configurable: true
    });
    return Object.defineProperties(
      fn2,
      getOwnPropertyDescriptors(original)
    );
  };
  exports.promisify.custom = kCustomPromisifiedSymbol;
  function callbackifyOnRejected(reason, cb) {
    if (!reason) {
      var newReason = new Error("Promise was rejected with a falsy value");
      newReason.reason = reason;
      reason = newReason;
    }
    return cb(reason);
  }
  function callbackify(original) {
    if (typeof original !== "function") {
      throw new TypeError('The "original" argument must be of type Function');
    }
    function callbackified() {
      var args = [];
      for (var i = 0; i < arguments.length; i++) {
        args.push(arguments[i]);
      }
      var maybeCb = args.pop();
      if (typeof maybeCb !== "function") {
        throw new TypeError("The last argument must be of type Function");
      }
      var self2 = this;
      var cb = function() {
        return maybeCb.apply(self2, arguments);
      };
      original.apply(this, args).then(
        function(ret) {
          process$1.nextTick(cb.bind(null, null, ret));
        },
        function(rej) {
          process$1.nextTick(callbackifyOnRejected.bind(null, rej, cb));
        }
      );
    }
    Object.setPrototypeOf(callbackified, Object.getPrototypeOf(original));
    Object.defineProperties(
      callbackified,
      getOwnPropertyDescriptors(original)
    );
    return callbackified;
  }
  exports.callbackify = callbackify;
})(util);
var buffer_list;
var hasRequiredBuffer_list;
function requireBuffer_list() {
  if (hasRequiredBuffer_list) return buffer_list;
  hasRequiredBuffer_list = 1;
  function ownKeys(object, enumerableOnly) {
    var keys = Object.keys(object);
    if (Object.getOwnPropertySymbols) {
      var symbols = Object.getOwnPropertySymbols(object);
      enumerableOnly && (symbols = symbols.filter(function(sym) {
        return Object.getOwnPropertyDescriptor(object, sym).enumerable;
      })), keys.push.apply(keys, symbols);
    }
    return keys;
  }
  function _objectSpread(target) {
    for (var i = 1; i < arguments.length; i++) {
      var source = null != arguments[i] ? arguments[i] : {};
      i % 2 ? ownKeys(Object(source), true).forEach(function(key) {
        _defineProperty(target, key, source[key]);
      }) : Object.getOwnPropertyDescriptors ? Object.defineProperties(target, Object.getOwnPropertyDescriptors(source)) : ownKeys(Object(source)).forEach(function(key) {
        Object.defineProperty(target, key, Object.getOwnPropertyDescriptor(source, key));
      });
    }
    return target;
  }
  function _defineProperty(obj, key, value) {
    key = _toPropertyKey(key);
    if (key in obj) {
      Object.defineProperty(obj, key, { value, enumerable: true, configurable: true, writable: true });
    } else {
      obj[key] = value;
    }
    return obj;
  }
  function _classCallCheck(instance, Constructor) {
    if (!(instance instanceof Constructor)) {
      throw new TypeError("Cannot call a class as a function");
    }
  }
  function _defineProperties(target, props) {
    for (var i = 0; i < props.length; i++) {
      var descriptor = props[i];
      descriptor.enumerable = descriptor.enumerable || false;
      descriptor.configurable = true;
      if ("value" in descriptor) descriptor.writable = true;
      Object.defineProperty(target, _toPropertyKey(descriptor.key), descriptor);
    }
  }
  function _createClass(Constructor, protoProps, staticProps) {
    if (protoProps) _defineProperties(Constructor.prototype, protoProps);
    Object.defineProperty(Constructor, "prototype", { writable: false });
    return Constructor;
  }
  function _toPropertyKey(arg) {
    var key = _toPrimitive(arg, "string");
    return typeof key === "symbol" ? key : String(key);
  }
  function _toPrimitive(input, hint) {
    if (typeof input !== "object" || input === null) return input;
    var prim = input[Symbol.toPrimitive];
    if (prim !== void 0) {
      var res = prim.call(input, hint);
      if (typeof res !== "object") return res;
      throw new TypeError("@@toPrimitive must return a primitive value.");
    }
    return String(input);
  }
  var _require = dist, Buffer3 = _require.Buffer;
  var _require2 = util, inspect = _require2.inspect;
  var custom = inspect && inspect.custom || "inspect";
  function copyBuffer(src, target, offset) {
    Buffer3.prototype.copy.call(src, target, offset);
  }
  buffer_list = /* @__PURE__ */ function() {
    function BufferList() {
      _classCallCheck(this, BufferList);
      this.head = null;
      this.tail = null;
      this.length = 0;
    }
    _createClass(BufferList, [{
      key: "push",
      value: function push(v) {
        var entry = {
          data: v,
          next: null
        };
        if (this.length > 0) this.tail.next = entry;
        else this.head = entry;
        this.tail = entry;
        ++this.length;
      }
    }, {
      key: "unshift",
      value: function unshift(v) {
        var entry = {
          data: v,
          next: this.head
        };
        if (this.length === 0) this.tail = entry;
        this.head = entry;
        ++this.length;
      }
    }, {
      key: "shift",
      value: function shift() {
        if (this.length === 0) return;
        var ret = this.head.data;
        if (this.length === 1) this.head = this.tail = null;
        else this.head = this.head.next;
        --this.length;
        return ret;
      }
    }, {
      key: "clear",
      value: function clear() {
        this.head = this.tail = null;
        this.length = 0;
      }
    }, {
      key: "join",
      value: function join2(s) {
        if (this.length === 0) return "";
        var p = this.head;
        var ret = "" + p.data;
        while (p = p.next) ret += s + p.data;
        return ret;
      }
    }, {
      key: "concat",
      value: function concat(n) {
        if (this.length === 0) return Buffer3.alloc(0);
        var ret = Buffer3.allocUnsafe(n >>> 0);
        var p = this.head;
        var i = 0;
        while (p) {
          copyBuffer(p.data, ret, i);
          i += p.data.length;
          p = p.next;
        }
        return ret;
      }
      // Consumes a specified amount of bytes or characters from the buffered data.
    }, {
      key: "consume",
      value: function consume(n, hasStrings) {
        var ret;
        if (n < this.head.data.length) {
          ret = this.head.data.slice(0, n);
          this.head.data = this.head.data.slice(n);
        } else if (n === this.head.data.length) {
          ret = this.shift();
        } else {
          ret = hasStrings ? this._getString(n) : this._getBuffer(n);
        }
        return ret;
      }
    }, {
      key: "first",
      value: function first() {
        return this.head.data;
      }
      // Consumes a specified amount of characters from the buffered data.
    }, {
      key: "_getString",
      value: function _getString(n) {
        var p = this.head;
        var c = 1;
        var ret = p.data;
        n -= ret.length;
        while (p = p.next) {
          var str = p.data;
          var nb = n > str.length ? str.length : n;
          if (nb === str.length) ret += str;
          else ret += str.slice(0, n);
          n -= nb;
          if (n === 0) {
            if (nb === str.length) {
              ++c;
              if (p.next) this.head = p.next;
              else this.head = this.tail = null;
            } else {
              this.head = p;
              p.data = str.slice(nb);
            }
            break;
          }
          ++c;
        }
        this.length -= c;
        return ret;
      }
      // Consumes a specified amount of bytes from the buffered data.
    }, {
      key: "_getBuffer",
      value: function _getBuffer(n) {
        var ret = Buffer3.allocUnsafe(n);
        var p = this.head;
        var c = 1;
        p.data.copy(ret);
        n -= p.data.length;
        while (p = p.next) {
          var buf = p.data;
          var nb = n > buf.length ? buf.length : n;
          buf.copy(ret, ret.length - n, 0, nb);
          n -= nb;
          if (n === 0) {
            if (nb === buf.length) {
              ++c;
              if (p.next) this.head = p.next;
              else this.head = this.tail = null;
            } else {
              this.head = p;
              p.data = buf.slice(nb);
            }
            break;
          }
          ++c;
        }
        this.length -= c;
        return ret;
      }
      // Make sure the linked list only shows the minimal necessary information.
    }, {
      key: custom,
      value: function value(_, options) {
        return inspect(this, _objectSpread(_objectSpread({}, options), {}, {
          // Only inspect one level.
          depth: 0,
          // It should not recurse.
          customInspect: false
        }));
      }
    }]);
    return BufferList;
  }();
  return buffer_list;
}
function destroy(err, cb) {
  var _this = this;
  var readableDestroyed = this._readableState && this._readableState.destroyed;
  var writableDestroyed = this._writableState && this._writableState.destroyed;
  if (readableDestroyed || writableDestroyed) {
    if (cb) {
      cb(err);
    } else if (err) {
      if (!this._writableState) {
        process$1.nextTick(emitErrorNT, this, err);
      } else if (!this._writableState.errorEmitted) {
        this._writableState.errorEmitted = true;
        process$1.nextTick(emitErrorNT, this, err);
      }
    }
    return this;
  }
  if (this._readableState) {
    this._readableState.destroyed = true;
  }
  if (this._writableState) {
    this._writableState.destroyed = true;
  }
  this._destroy(err || null, function(err2) {
    if (!cb && err2) {
      if (!_this._writableState) {
        process$1.nextTick(emitErrorAndCloseNT, _this, err2);
      } else if (!_this._writableState.errorEmitted) {
        _this._writableState.errorEmitted = true;
        process$1.nextTick(emitErrorAndCloseNT, _this, err2);
      } else {
        process$1.nextTick(emitCloseNT, _this);
      }
    } else if (cb) {
      process$1.nextTick(emitCloseNT, _this);
      cb(err2);
    } else {
      process$1.nextTick(emitCloseNT, _this);
    }
  });
  return this;
}
function emitErrorAndCloseNT(self2, err) {
  emitErrorNT(self2, err);
  emitCloseNT(self2);
}
function emitCloseNT(self2) {
  if (self2._writableState && !self2._writableState.emitClose) return;
  if (self2._readableState && !self2._readableState.emitClose) return;
  self2.emit("close");
}
function undestroy() {
  if (this._readableState) {
    this._readableState.destroyed = false;
    this._readableState.reading = false;
    this._readableState.ended = false;
    this._readableState.endEmitted = false;
  }
  if (this._writableState) {
    this._writableState.destroyed = false;
    this._writableState.ended = false;
    this._writableState.ending = false;
    this._writableState.finalCalled = false;
    this._writableState.prefinished = false;
    this._writableState.finished = false;
    this._writableState.errorEmitted = false;
  }
}
function emitErrorNT(self2, err) {
  self2.emit("error", err);
}
function errorOrDestroy(stream2, err) {
  var rState = stream2._readableState;
  var wState = stream2._writableState;
  if (rState && rState.autoDestroy || wState && wState.autoDestroy) stream2.destroy(err);
  else stream2.emit("error", err);
}
var destroy_1 = {
  destroy,
  undestroy,
  errorOrDestroy
};
var errorsBrowser = {};
function _inheritsLoose(subClass, superClass) {
  subClass.prototype = Object.create(superClass.prototype);
  subClass.prototype.constructor = subClass;
  subClass.__proto__ = superClass;
}
var codes = {};
function createErrorType(code, message, Base) {
  if (!Base) {
    Base = Error;
  }
  function getMessage(arg1, arg2, arg3) {
    if (typeof message === "string") {
      return message;
    } else {
      return message(arg1, arg2, arg3);
    }
  }
  var NodeError = /* @__PURE__ */ function(_Base) {
    _inheritsLoose(NodeError2, _Base);
    function NodeError2(arg1, arg2, arg3) {
      return _Base.call(this, getMessage(arg1, arg2, arg3)) || this;
    }
    return NodeError2;
  }(Base);
  NodeError.prototype.name = Base.name;
  NodeError.prototype.code = code;
  codes[code] = NodeError;
}
function oneOf(expected, thing) {
  if (Array.isArray(expected)) {
    var len = expected.length;
    expected = expected.map(function(i) {
      return String(i);
    });
    if (len > 2) {
      return "one of ".concat(thing, " ").concat(expected.slice(0, len - 1).join(", "), ", or ") + expected[len - 1];
    } else if (len === 2) {
      return "one of ".concat(thing, " ").concat(expected[0], " or ").concat(expected[1]);
    } else {
      return "of ".concat(thing, " ").concat(expected[0]);
    }
  } else {
    return "of ".concat(thing, " ").concat(String(expected));
  }
}
function startsWith(str, search, pos) {
  return str.substr(0, search.length) === search;
}
function endsWith(str, search, this_len) {
  if (this_len === void 0 || this_len > str.length) {
    this_len = str.length;
  }
  return str.substring(this_len - search.length, this_len) === search;
}
function includes(str, search, start) {
  if (typeof start !== "number") {
    start = 0;
  }
  if (start + search.length > str.length) {
    return false;
  } else {
    return str.indexOf(search, start) !== -1;
  }
}
createErrorType("ERR_INVALID_OPT_VALUE", function(name, value) {
  return 'The value "' + value + '" is invalid for option "' + name + '"';
}, TypeError);
createErrorType("ERR_INVALID_ARG_TYPE", function(name, expected, actual) {
  var determiner;
  if (typeof expected === "string" && startsWith(expected, "not ")) {
    determiner = "must not be";
    expected = expected.replace(/^not /, "");
  } else {
    determiner = "must be";
  }
  var msg;
  if (endsWith(name, " argument")) {
    msg = "The ".concat(name, " ").concat(determiner, " ").concat(oneOf(expected, "type"));
  } else {
    var type2 = includes(name, ".") ? "property" : "argument";
    msg = 'The "'.concat(name, '" ').concat(type2, " ").concat(determiner, " ").concat(oneOf(expected, "type"));
  }
  msg += ". Received type ".concat(typeof actual);
  return msg;
}, TypeError);
createErrorType("ERR_STREAM_PUSH_AFTER_EOF", "stream.push() after EOF");
createErrorType("ERR_METHOD_NOT_IMPLEMENTED", function(name) {
  return "The " + name + " method is not implemented";
});
createErrorType("ERR_STREAM_PREMATURE_CLOSE", "Premature close");
createErrorType("ERR_STREAM_DESTROYED", function(name) {
  return "Cannot call " + name + " after a stream was destroyed";
});
createErrorType("ERR_MULTIPLE_CALLBACK", "Callback called multiple times");
createErrorType("ERR_STREAM_CANNOT_PIPE", "Cannot pipe, not readable");
createErrorType("ERR_STREAM_WRITE_AFTER_END", "write after end");
createErrorType("ERR_STREAM_NULL_VALUES", "May not write null values to stream", TypeError);
createErrorType("ERR_UNKNOWN_ENCODING", function(arg) {
  return "Unknown encoding: " + arg;
}, TypeError);
createErrorType("ERR_STREAM_UNSHIFT_AFTER_END_EVENT", "stream.unshift() after end event");
errorsBrowser.codes = codes;
var ERR_INVALID_OPT_VALUE = errorsBrowser.codes.ERR_INVALID_OPT_VALUE;
function highWaterMarkFrom(options, isDuplex, duplexKey) {
  return options.highWaterMark != null ? options.highWaterMark : isDuplex ? options[duplexKey] : null;
}
function getHighWaterMark(state2, options, duplexKey, isDuplex) {
  var hwm = highWaterMarkFrom(options, isDuplex, duplexKey);
  if (hwm != null) {
    if (!(isFinite(hwm) && Math.floor(hwm) === hwm) || hwm < 0) {
      var name = isDuplex ? duplexKey : "highWaterMark";
      throw new ERR_INVALID_OPT_VALUE(name, hwm);
    }
    return Math.floor(hwm);
  }
  return state2.objectMode ? 16 : 16 * 1024;
}
var state = {
  getHighWaterMark
};
var browser = deprecate;
function deprecate(fn2, msg) {
  if (config("noDeprecation")) {
    return fn2;
  }
  var warned = false;
  function deprecated() {
    if (!warned) {
      if (config("throwDeprecation")) {
        throw new Error(msg);
      } else if (config("traceDeprecation")) {
        console.trace(msg);
      } else {
        console.warn(msg);
      }
      warned = true;
    }
    return fn2.apply(this, arguments);
  }
  return deprecated;
}
function config(name) {
  try {
    if (!commonjsGlobal.localStorage) return false;
  } catch (_) {
    return false;
  }
  var val = commonjsGlobal.localStorage[name];
  if (null == val) return false;
  return String(val).toLowerCase() === "true";
}
var _stream_writable;
var hasRequired_stream_writable;
function require_stream_writable() {
  if (hasRequired_stream_writable) return _stream_writable;
  hasRequired_stream_writable = 1;
  _stream_writable = Writable;
  function CorkedRequest(state2) {
    var _this = this;
    this.next = null;
    this.entry = null;
    this.finish = function() {
      onCorkedFinish(_this, state2);
    };
  }
  var Duplex2;
  Writable.WritableState = WritableState;
  var internalUtil = {
    deprecate: browser
  };
  var Stream = streamBrowser;
  var Buffer3 = dist.Buffer;
  var OurUint8Array = (typeof commonjsGlobal !== "undefined" ? commonjsGlobal : typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : {}).Uint8Array || function() {
  };
  function _uint8ArrayToBuffer(chunk) {
    return Buffer3.from(chunk);
  }
  function _isUint8Array(obj) {
    return Buffer3.isBuffer(obj) || obj instanceof OurUint8Array;
  }
  var destroyImpl = destroy_1;
  var _require = state, getHighWaterMark2 = _require.getHighWaterMark;
  var _require$codes2 = errorsBrowser.codes, ERR_INVALID_ARG_TYPE = _require$codes2.ERR_INVALID_ARG_TYPE, ERR_METHOD_NOT_IMPLEMENTED2 = _require$codes2.ERR_METHOD_NOT_IMPLEMENTED, ERR_MULTIPLE_CALLBACK2 = _require$codes2.ERR_MULTIPLE_CALLBACK, ERR_STREAM_CANNOT_PIPE = _require$codes2.ERR_STREAM_CANNOT_PIPE, ERR_STREAM_DESTROYED2 = _require$codes2.ERR_STREAM_DESTROYED, ERR_STREAM_NULL_VALUES = _require$codes2.ERR_STREAM_NULL_VALUES, ERR_STREAM_WRITE_AFTER_END = _require$codes2.ERR_STREAM_WRITE_AFTER_END, ERR_UNKNOWN_ENCODING = _require$codes2.ERR_UNKNOWN_ENCODING;
  var errorOrDestroy2 = destroyImpl.errorOrDestroy;
  inherits_browserExports(Writable, Stream);
  function nop() {
  }
  function WritableState(options, stream2, isDuplex) {
    Duplex2 = Duplex2 || require_stream_duplex();
    options = options || {};
    if (typeof isDuplex !== "boolean") isDuplex = stream2 instanceof Duplex2;
    this.objectMode = !!options.objectMode;
    if (isDuplex) this.objectMode = this.objectMode || !!options.writableObjectMode;
    this.highWaterMark = getHighWaterMark2(this, options, "writableHighWaterMark", isDuplex);
    this.finalCalled = false;
    this.needDrain = false;
    this.ending = false;
    this.ended = false;
    this.finished = false;
    this.destroyed = false;
    var noDecode = options.decodeStrings === false;
    this.decodeStrings = !noDecode;
    this.defaultEncoding = options.defaultEncoding || "utf8";
    this.length = 0;
    this.writing = false;
    this.corked = 0;
    this.sync = true;
    this.bufferProcessing = false;
    this.onwrite = function(er) {
      onwrite(stream2, er);
    };
    this.writecb = null;
    this.writelen = 0;
    this.bufferedRequest = null;
    this.lastBufferedRequest = null;
    this.pendingcb = 0;
    this.prefinished = false;
    this.errorEmitted = false;
    this.emitClose = options.emitClose !== false;
    this.autoDestroy = !!options.autoDestroy;
    this.bufferedRequestCount = 0;
    this.corkedRequestsFree = new CorkedRequest(this);
  }
  WritableState.prototype.getBuffer = function getBuffer() {
    var current = this.bufferedRequest;
    var out = [];
    while (current) {
      out.push(current);
      current = current.next;
    }
    return out;
  };
  (function() {
    try {
      Object.defineProperty(WritableState.prototype, "buffer", {
        get: internalUtil.deprecate(function writableStateBufferGetter() {
          return this.getBuffer();
        }, "_writableState.buffer is deprecated. Use _writableState.getBuffer instead.", "DEP0003")
      });
    } catch (_) {
    }
  })();
  var realHasInstance;
  if (typeof Symbol === "function" && Symbol.hasInstance && typeof Function.prototype[Symbol.hasInstance] === "function") {
    realHasInstance = Function.prototype[Symbol.hasInstance];
    Object.defineProperty(Writable, Symbol.hasInstance, {
      value: function value(object) {
        if (realHasInstance.call(this, object)) return true;
        if (this !== Writable) return false;
        return object && object._writableState instanceof WritableState;
      }
    });
  } else {
    realHasInstance = function realHasInstance2(object) {
      return object instanceof this;
    };
  }
  function Writable(options) {
    Duplex2 = Duplex2 || require_stream_duplex();
    var isDuplex = this instanceof Duplex2;
    if (!isDuplex && !realHasInstance.call(Writable, this)) return new Writable(options);
    this._writableState = new WritableState(options, this, isDuplex);
    this.writable = true;
    if (options) {
      if (typeof options.write === "function") this._write = options.write;
      if (typeof options.writev === "function") this._writev = options.writev;
      if (typeof options.destroy === "function") this._destroy = options.destroy;
      if (typeof options.final === "function") this._final = options.final;
    }
    Stream.call(this);
  }
  Writable.prototype.pipe = function() {
    errorOrDestroy2(this, new ERR_STREAM_CANNOT_PIPE());
  };
  function writeAfterEnd(stream2, cb) {
    var er = new ERR_STREAM_WRITE_AFTER_END();
    errorOrDestroy2(stream2, er);
    process$1.nextTick(cb, er);
  }
  function validChunk(stream2, state2, chunk, cb) {
    var er;
    if (chunk === null) {
      er = new ERR_STREAM_NULL_VALUES();
    } else if (typeof chunk !== "string" && !state2.objectMode) {
      er = new ERR_INVALID_ARG_TYPE("chunk", ["string", "Buffer"], chunk);
    }
    if (er) {
      errorOrDestroy2(stream2, er);
      process$1.nextTick(cb, er);
      return false;
    }
    return true;
  }
  Writable.prototype.write = function(chunk, encoding, cb) {
    var state2 = this._writableState;
    var ret = false;
    var isBuf = !state2.objectMode && _isUint8Array(chunk);
    if (isBuf && !Buffer3.isBuffer(chunk)) {
      chunk = _uint8ArrayToBuffer(chunk);
    }
    if (typeof encoding === "function") {
      cb = encoding;
      encoding = null;
    }
    if (isBuf) encoding = "buffer";
    else if (!encoding) encoding = state2.defaultEncoding;
    if (typeof cb !== "function") cb = nop;
    if (state2.ending) writeAfterEnd(this, cb);
    else if (isBuf || validChunk(this, state2, chunk, cb)) {
      state2.pendingcb++;
      ret = writeOrBuffer(this, state2, isBuf, chunk, encoding, cb);
    }
    return ret;
  };
  Writable.prototype.cork = function() {
    this._writableState.corked++;
  };
  Writable.prototype.uncork = function() {
    var state2 = this._writableState;
    if (state2.corked) {
      state2.corked--;
      if (!state2.writing && !state2.corked && !state2.bufferProcessing && state2.bufferedRequest) clearBuffer(this, state2);
    }
  };
  Writable.prototype.setDefaultEncoding = function setDefaultEncoding(encoding) {
    if (typeof encoding === "string") encoding = encoding.toLowerCase();
    if (!(["hex", "utf8", "utf-8", "ascii", "binary", "base64", "ucs2", "ucs-2", "utf16le", "utf-16le", "raw"].indexOf((encoding + "").toLowerCase()) > -1)) throw new ERR_UNKNOWN_ENCODING(encoding);
    this._writableState.defaultEncoding = encoding;
    return this;
  };
  Object.defineProperty(Writable.prototype, "writableBuffer", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: false,
    get: function get2() {
      return this._writableState && this._writableState.getBuffer();
    }
  });
  function decodeChunk(state2, chunk, encoding) {
    if (!state2.objectMode && state2.decodeStrings !== false && typeof chunk === "string") {
      chunk = Buffer3.from(chunk, encoding);
    }
    return chunk;
  }
  Object.defineProperty(Writable.prototype, "writableHighWaterMark", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: false,
    get: function get2() {
      return this._writableState.highWaterMark;
    }
  });
  function writeOrBuffer(stream2, state2, isBuf, chunk, encoding, cb) {
    if (!isBuf) {
      var newChunk = decodeChunk(state2, chunk, encoding);
      if (chunk !== newChunk) {
        isBuf = true;
        encoding = "buffer";
        chunk = newChunk;
      }
    }
    var len = state2.objectMode ? 1 : chunk.length;
    state2.length += len;
    var ret = state2.length < state2.highWaterMark;
    if (!ret) state2.needDrain = true;
    if (state2.writing || state2.corked) {
      var last = state2.lastBufferedRequest;
      state2.lastBufferedRequest = {
        chunk,
        encoding,
        isBuf,
        callback: cb,
        next: null
      };
      if (last) {
        last.next = state2.lastBufferedRequest;
      } else {
        state2.bufferedRequest = state2.lastBufferedRequest;
      }
      state2.bufferedRequestCount += 1;
    } else {
      doWrite(stream2, state2, false, len, chunk, encoding, cb);
    }
    return ret;
  }
  function doWrite(stream2, state2, writev, len, chunk, encoding, cb) {
    state2.writelen = len;
    state2.writecb = cb;
    state2.writing = true;
    state2.sync = true;
    if (state2.destroyed) state2.onwrite(new ERR_STREAM_DESTROYED2("write"));
    else if (writev) stream2._writev(chunk, state2.onwrite);
    else stream2._write(chunk, encoding, state2.onwrite);
    state2.sync = false;
  }
  function onwriteError(stream2, state2, sync, er, cb) {
    --state2.pendingcb;
    if (sync) {
      process$1.nextTick(cb, er);
      process$1.nextTick(finishMaybe, stream2, state2);
      stream2._writableState.errorEmitted = true;
      errorOrDestroy2(stream2, er);
    } else {
      cb(er);
      stream2._writableState.errorEmitted = true;
      errorOrDestroy2(stream2, er);
      finishMaybe(stream2, state2);
    }
  }
  function onwriteStateUpdate(state2) {
    state2.writing = false;
    state2.writecb = null;
    state2.length -= state2.writelen;
    state2.writelen = 0;
  }
  function onwrite(stream2, er) {
    var state2 = stream2._writableState;
    var sync = state2.sync;
    var cb = state2.writecb;
    if (typeof cb !== "function") throw new ERR_MULTIPLE_CALLBACK2();
    onwriteStateUpdate(state2);
    if (er) onwriteError(stream2, state2, sync, er, cb);
    else {
      var finished = needFinish(state2) || stream2.destroyed;
      if (!finished && !state2.corked && !state2.bufferProcessing && state2.bufferedRequest) {
        clearBuffer(stream2, state2);
      }
      if (sync) {
        process$1.nextTick(afterWrite, stream2, state2, finished, cb);
      } else {
        afterWrite(stream2, state2, finished, cb);
      }
    }
  }
  function afterWrite(stream2, state2, finished, cb) {
    if (!finished) onwriteDrain(stream2, state2);
    state2.pendingcb--;
    cb();
    finishMaybe(stream2, state2);
  }
  function onwriteDrain(stream2, state2) {
    if (state2.length === 0 && state2.needDrain) {
      state2.needDrain = false;
      stream2.emit("drain");
    }
  }
  function clearBuffer(stream2, state2) {
    state2.bufferProcessing = true;
    var entry = state2.bufferedRequest;
    if (stream2._writev && entry && entry.next) {
      var l = state2.bufferedRequestCount;
      var buffer = new Array(l);
      var holder = state2.corkedRequestsFree;
      holder.entry = entry;
      var count = 0;
      var allBuffers = true;
      while (entry) {
        buffer[count] = entry;
        if (!entry.isBuf) allBuffers = false;
        entry = entry.next;
        count += 1;
      }
      buffer.allBuffers = allBuffers;
      doWrite(stream2, state2, true, state2.length, buffer, "", holder.finish);
      state2.pendingcb++;
      state2.lastBufferedRequest = null;
      if (holder.next) {
        state2.corkedRequestsFree = holder.next;
        holder.next = null;
      } else {
        state2.corkedRequestsFree = new CorkedRequest(state2);
      }
      state2.bufferedRequestCount = 0;
    } else {
      while (entry) {
        var chunk = entry.chunk;
        var encoding = entry.encoding;
        var cb = entry.callback;
        var len = state2.objectMode ? 1 : chunk.length;
        doWrite(stream2, state2, false, len, chunk, encoding, cb);
        entry = entry.next;
        state2.bufferedRequestCount--;
        if (state2.writing) {
          break;
        }
      }
      if (entry === null) state2.lastBufferedRequest = null;
    }
    state2.bufferedRequest = entry;
    state2.bufferProcessing = false;
  }
  Writable.prototype._write = function(chunk, encoding, cb) {
    cb(new ERR_METHOD_NOT_IMPLEMENTED2("_write()"));
  };
  Writable.prototype._writev = null;
  Writable.prototype.end = function(chunk, encoding, cb) {
    var state2 = this._writableState;
    if (typeof chunk === "function") {
      cb = chunk;
      chunk = null;
      encoding = null;
    } else if (typeof encoding === "function") {
      cb = encoding;
      encoding = null;
    }
    if (chunk !== null && chunk !== void 0) this.write(chunk, encoding);
    if (state2.corked) {
      state2.corked = 1;
      this.uncork();
    }
    if (!state2.ending) endWritable(this, state2, cb);
    return this;
  };
  Object.defineProperty(Writable.prototype, "writableLength", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: false,
    get: function get2() {
      return this._writableState.length;
    }
  });
  function needFinish(state2) {
    return state2.ending && state2.length === 0 && state2.bufferedRequest === null && !state2.finished && !state2.writing;
  }
  function callFinal(stream2, state2) {
    stream2._final(function(err) {
      state2.pendingcb--;
      if (err) {
        errorOrDestroy2(stream2, err);
      }
      state2.prefinished = true;
      stream2.emit("prefinish");
      finishMaybe(stream2, state2);
    });
  }
  function prefinish2(stream2, state2) {
    if (!state2.prefinished && !state2.finalCalled) {
      if (typeof stream2._final === "function" && !state2.destroyed) {
        state2.pendingcb++;
        state2.finalCalled = true;
        process$1.nextTick(callFinal, stream2, state2);
      } else {
        state2.prefinished = true;
        stream2.emit("prefinish");
      }
    }
  }
  function finishMaybe(stream2, state2) {
    var need = needFinish(state2);
    if (need) {
      prefinish2(stream2, state2);
      if (state2.pendingcb === 0) {
        state2.finished = true;
        stream2.emit("finish");
        if (state2.autoDestroy) {
          var rState = stream2._readableState;
          if (!rState || rState.autoDestroy && rState.endEmitted) {
            stream2.destroy();
          }
        }
      }
    }
    return need;
  }
  function endWritable(stream2, state2, cb) {
    state2.ending = true;
    finishMaybe(stream2, state2);
    if (cb) {
      if (state2.finished) process$1.nextTick(cb);
      else stream2.once("finish", cb);
    }
    state2.ended = true;
    stream2.writable = false;
  }
  function onCorkedFinish(corkReq, state2, err) {
    var entry = corkReq.entry;
    corkReq.entry = null;
    while (entry) {
      var cb = entry.callback;
      state2.pendingcb--;
      cb(err);
      entry = entry.next;
    }
    state2.corkedRequestsFree.next = corkReq;
  }
  Object.defineProperty(Writable.prototype, "destroyed", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: false,
    get: function get2() {
      if (this._writableState === void 0) {
        return false;
      }
      return this._writableState.destroyed;
    },
    set: function set(value) {
      if (!this._writableState) {
        return;
      }
      this._writableState.destroyed = value;
    }
  });
  Writable.prototype.destroy = destroyImpl.destroy;
  Writable.prototype._undestroy = destroyImpl.undestroy;
  Writable.prototype._destroy = function(err, cb) {
    cb(err);
  };
  return _stream_writable;
}
var _stream_duplex;
var hasRequired_stream_duplex;
function require_stream_duplex() {
  if (hasRequired_stream_duplex) return _stream_duplex;
  hasRequired_stream_duplex = 1;
  var objectKeys = Object.keys || function(obj) {
    var keys2 = [];
    for (var key in obj) keys2.push(key);
    return keys2;
  };
  _stream_duplex = Duplex2;
  var Readable = require_stream_readable();
  var Writable = require_stream_writable();
  inherits_browserExports(Duplex2, Readable);
  {
    var keys = objectKeys(Writable.prototype);
    for (var v = 0; v < keys.length; v++) {
      var method = keys[v];
      if (!Duplex2.prototype[method]) Duplex2.prototype[method] = Writable.prototype[method];
    }
  }
  function Duplex2(options) {
    if (!(this instanceof Duplex2)) return new Duplex2(options);
    Readable.call(this, options);
    Writable.call(this, options);
    this.allowHalfOpen = true;
    if (options) {
      if (options.readable === false) this.readable = false;
      if (options.writable === false) this.writable = false;
      if (options.allowHalfOpen === false) {
        this.allowHalfOpen = false;
        this.once("end", onend);
      }
    }
  }
  Object.defineProperty(Duplex2.prototype, "writableHighWaterMark", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: false,
    get: function get2() {
      return this._writableState.highWaterMark;
    }
  });
  Object.defineProperty(Duplex2.prototype, "writableBuffer", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: false,
    get: function get2() {
      return this._writableState && this._writableState.getBuffer();
    }
  });
  Object.defineProperty(Duplex2.prototype, "writableLength", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: false,
    get: function get2() {
      return this._writableState.length;
    }
  });
  function onend() {
    if (this._writableState.ended) return;
    process$1.nextTick(onEndNT, this);
  }
  function onEndNT(self2) {
    self2.end();
  }
  Object.defineProperty(Duplex2.prototype, "destroyed", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: false,
    get: function get2() {
      if (this._readableState === void 0 || this._writableState === void 0) {
        return false;
      }
      return this._readableState.destroyed && this._writableState.destroyed;
    },
    set: function set(value) {
      if (this._readableState === void 0 || this._writableState === void 0) {
        return;
      }
      this._readableState.destroyed = value;
      this._writableState.destroyed = value;
    }
  });
  return _stream_duplex;
}
var string_decoder = {};
var hasRequiredString_decoder;
function requireString_decoder() {
  if (hasRequiredString_decoder) return string_decoder;
  hasRequiredString_decoder = 1;
  var Buffer3 = safeBufferExports.Buffer;
  var isEncoding = Buffer3.isEncoding || function(encoding) {
    encoding = "" + encoding;
    switch (encoding && encoding.toLowerCase()) {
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
        return true;
      default:
        return false;
    }
  };
  function _normalizeEncoding(enc) {
    if (!enc) return "utf8";
    var retried;
    while (true) {
      switch (enc) {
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
          return enc;
        default:
          if (retried) return;
          enc = ("" + enc).toLowerCase();
          retried = true;
      }
    }
  }
  function normalizeEncoding(enc) {
    var nenc = _normalizeEncoding(enc);
    if (typeof nenc !== "string" && (Buffer3.isEncoding === isEncoding || !isEncoding(enc))) throw new Error("Unknown encoding: " + enc);
    return nenc || enc;
  }
  string_decoder.StringDecoder = StringDecoder;
  function StringDecoder(encoding) {
    this.encoding = normalizeEncoding(encoding);
    var nb;
    switch (this.encoding) {
      case "utf16le":
        this.text = utf16Text;
        this.end = utf16End;
        nb = 4;
        break;
      case "utf8":
        this.fillLast = utf8FillLast;
        nb = 4;
        break;
      case "base64":
        this.text = base64Text;
        this.end = base64End;
        nb = 3;
        break;
      default:
        this.write = simpleWrite;
        this.end = simpleEnd;
        return;
    }
    this.lastNeed = 0;
    this.lastTotal = 0;
    this.lastChar = Buffer3.allocUnsafe(nb);
  }
  StringDecoder.prototype.write = function(buf) {
    if (buf.length === 0) return "";
    var r;
    var i;
    if (this.lastNeed) {
      r = this.fillLast(buf);
      if (r === void 0) return "";
      i = this.lastNeed;
      this.lastNeed = 0;
    } else {
      i = 0;
    }
    if (i < buf.length) return r ? r + this.text(buf, i) : this.text(buf, i);
    return r || "";
  };
  StringDecoder.prototype.end = utf8End;
  StringDecoder.prototype.text = utf8Text;
  StringDecoder.prototype.fillLast = function(buf) {
    if (this.lastNeed <= buf.length) {
      buf.copy(this.lastChar, this.lastTotal - this.lastNeed, 0, this.lastNeed);
      return this.lastChar.toString(this.encoding, 0, this.lastTotal);
    }
    buf.copy(this.lastChar, this.lastTotal - this.lastNeed, 0, buf.length);
    this.lastNeed -= buf.length;
  };
  function utf8CheckByte(byte) {
    if (byte <= 127) return 0;
    else if (byte >> 5 === 6) return 2;
    else if (byte >> 4 === 14) return 3;
    else if (byte >> 3 === 30) return 4;
    return byte >> 6 === 2 ? -1 : -2;
  }
  function utf8CheckIncomplete(self2, buf, i) {
    var j = buf.length - 1;
    if (j < i) return 0;
    var nb = utf8CheckByte(buf[j]);
    if (nb >= 0) {
      if (nb > 0) self2.lastNeed = nb - 1;
      return nb;
    }
    if (--j < i || nb === -2) return 0;
    nb = utf8CheckByte(buf[j]);
    if (nb >= 0) {
      if (nb > 0) self2.lastNeed = nb - 2;
      return nb;
    }
    if (--j < i || nb === -2) return 0;
    nb = utf8CheckByte(buf[j]);
    if (nb >= 0) {
      if (nb > 0) {
        if (nb === 2) nb = 0;
        else self2.lastNeed = nb - 3;
      }
      return nb;
    }
    return 0;
  }
  function utf8CheckExtraBytes(self2, buf, p) {
    if ((buf[0] & 192) !== 128) {
      self2.lastNeed = 0;
      return "�";
    }
    if (self2.lastNeed > 1 && buf.length > 1) {
      if ((buf[1] & 192) !== 128) {
        self2.lastNeed = 1;
        return "�";
      }
      if (self2.lastNeed > 2 && buf.length > 2) {
        if ((buf[2] & 192) !== 128) {
          self2.lastNeed = 2;
          return "�";
        }
      }
    }
  }
  function utf8FillLast(buf) {
    var p = this.lastTotal - this.lastNeed;
    var r = utf8CheckExtraBytes(this, buf);
    if (r !== void 0) return r;
    if (this.lastNeed <= buf.length) {
      buf.copy(this.lastChar, p, 0, this.lastNeed);
      return this.lastChar.toString(this.encoding, 0, this.lastTotal);
    }
    buf.copy(this.lastChar, p, 0, buf.length);
    this.lastNeed -= buf.length;
  }
  function utf8Text(buf, i) {
    var total = utf8CheckIncomplete(this, buf, i);
    if (!this.lastNeed) return buf.toString("utf8", i);
    this.lastTotal = total;
    var end = buf.length - (total - this.lastNeed);
    buf.copy(this.lastChar, 0, end);
    return buf.toString("utf8", i, end);
  }
  function utf8End(buf) {
    var r = buf && buf.length ? this.write(buf) : "";
    if (this.lastNeed) return r + "�";
    return r;
  }
  function utf16Text(buf, i) {
    if ((buf.length - i) % 2 === 0) {
      var r = buf.toString("utf16le", i);
      if (r) {
        var c = r.charCodeAt(r.length - 1);
        if (c >= 55296 && c <= 56319) {
          this.lastNeed = 2;
          this.lastTotal = 4;
          this.lastChar[0] = buf[buf.length - 2];
          this.lastChar[1] = buf[buf.length - 1];
          return r.slice(0, -1);
        }
      }
      return r;
    }
    this.lastNeed = 1;
    this.lastTotal = 2;
    this.lastChar[0] = buf[buf.length - 1];
    return buf.toString("utf16le", i, buf.length - 1);
  }
  function utf16End(buf) {
    var r = buf && buf.length ? this.write(buf) : "";
    if (this.lastNeed) {
      var end = this.lastTotal - this.lastNeed;
      return r + this.lastChar.toString("utf16le", 0, end);
    }
    return r;
  }
  function base64Text(buf, i) {
    var n = (buf.length - i) % 3;
    if (n === 0) return buf.toString("base64", i);
    this.lastNeed = 3 - n;
    this.lastTotal = 3;
    if (n === 1) {
      this.lastChar[0] = buf[buf.length - 1];
    } else {
      this.lastChar[0] = buf[buf.length - 2];
      this.lastChar[1] = buf[buf.length - 1];
    }
    return buf.toString("base64", i, buf.length - n);
  }
  function base64End(buf) {
    var r = buf && buf.length ? this.write(buf) : "";
    if (this.lastNeed) return r + this.lastChar.toString("base64", 0, 3 - this.lastNeed);
    return r;
  }
  function simpleWrite(buf) {
    return buf.toString(this.encoding);
  }
  function simpleEnd(buf) {
    return buf && buf.length ? this.write(buf) : "";
  }
  return string_decoder;
}
var ERR_STREAM_PREMATURE_CLOSE = errorsBrowser.codes.ERR_STREAM_PREMATURE_CLOSE;
function once$2(callback) {
  var called = false;
  return function() {
    if (called) return;
    called = true;
    for (var _len = arguments.length, args = new Array(_len), _key = 0; _key < _len; _key++) {
      args[_key] = arguments[_key];
    }
    callback.apply(this, args);
  };
}
function noop$2() {
}
function isRequest$1(stream2) {
  return stream2.setHeader && typeof stream2.abort === "function";
}
function eos$1(stream2, opts, callback) {
  if (typeof opts === "function") return eos$1(stream2, null, opts);
  if (!opts) opts = {};
  callback = once$2(callback || noop$2);
  var readable = opts.readable || opts.readable !== false && stream2.readable;
  var writable = opts.writable || opts.writable !== false && stream2.writable;
  var onlegacyfinish = function onlegacyfinish2() {
    if (!stream2.writable) onfinish();
  };
  var writableEnded = stream2._writableState && stream2._writableState.finished;
  var onfinish = function onfinish2() {
    writable = false;
    writableEnded = true;
    if (!readable) callback.call(stream2);
  };
  var readableEnded = stream2._readableState && stream2._readableState.endEmitted;
  var onend = function onend2() {
    readable = false;
    readableEnded = true;
    if (!writable) callback.call(stream2);
  };
  var onerror = function onerror2(err) {
    callback.call(stream2, err);
  };
  var onclose = function onclose2() {
    var err;
    if (readable && !readableEnded) {
      if (!stream2._readableState || !stream2._readableState.ended) err = new ERR_STREAM_PREMATURE_CLOSE();
      return callback.call(stream2, err);
    }
    if (writable && !writableEnded) {
      if (!stream2._writableState || !stream2._writableState.ended) err = new ERR_STREAM_PREMATURE_CLOSE();
      return callback.call(stream2, err);
    }
  };
  var onrequest = function onrequest2() {
    stream2.req.on("finish", onfinish);
  };
  if (isRequest$1(stream2)) {
    stream2.on("complete", onfinish);
    stream2.on("abort", onclose);
    if (stream2.req) onrequest();
    else stream2.on("request", onrequest);
  } else if (writable && !stream2._writableState) {
    stream2.on("end", onlegacyfinish);
    stream2.on("close", onlegacyfinish);
  }
  stream2.on("end", onend);
  stream2.on("finish", onfinish);
  if (opts.error !== false) stream2.on("error", onerror);
  stream2.on("close", onclose);
  return function() {
    stream2.removeListener("complete", onfinish);
    stream2.removeListener("abort", onclose);
    stream2.removeListener("request", onrequest);
    if (stream2.req) stream2.req.removeListener("finish", onfinish);
    stream2.removeListener("end", onlegacyfinish);
    stream2.removeListener("close", onlegacyfinish);
    stream2.removeListener("finish", onfinish);
    stream2.removeListener("end", onend);
    stream2.removeListener("error", onerror);
    stream2.removeListener("close", onclose);
  };
}
var endOfStream = eos$1;
var async_iterator;
var hasRequiredAsync_iterator;
function requireAsync_iterator() {
  if (hasRequiredAsync_iterator) return async_iterator;
  hasRequiredAsync_iterator = 1;
  var _Object$setPrototypeO;
  function _defineProperty(obj, key, value) {
    key = _toPropertyKey(key);
    if (key in obj) {
      Object.defineProperty(obj, key, { value, enumerable: true, configurable: true, writable: true });
    } else {
      obj[key] = value;
    }
    return obj;
  }
  function _toPropertyKey(arg) {
    var key = _toPrimitive(arg, "string");
    return typeof key === "symbol" ? key : String(key);
  }
  function _toPrimitive(input, hint) {
    if (typeof input !== "object" || input === null) return input;
    var prim = input[Symbol.toPrimitive];
    if (prim !== void 0) {
      var res = prim.call(input, hint);
      if (typeof res !== "object") return res;
      throw new TypeError("@@toPrimitive must return a primitive value.");
    }
    return (hint === "string" ? String : Number)(input);
  }
  var finished = endOfStream;
  var kLastResolve = Symbol("lastResolve");
  var kLastReject = Symbol("lastReject");
  var kError = Symbol("error");
  var kEnded = Symbol("ended");
  var kLastPromise = Symbol("lastPromise");
  var kHandlePromise = Symbol("handlePromise");
  var kStream = Symbol("stream");
  function createIterResult(value, done2) {
    return {
      value,
      done: done2
    };
  }
  function readAndResolve(iter) {
    var resolve = iter[kLastResolve];
    if (resolve !== null) {
      var data = iter[kStream].read();
      if (data !== null) {
        iter[kLastPromise] = null;
        iter[kLastResolve] = null;
        iter[kLastReject] = null;
        resolve(createIterResult(data, false));
      }
    }
  }
  function onReadable(iter) {
    process$1.nextTick(readAndResolve, iter);
  }
  function wrapForNext(lastPromise, iter) {
    return function(resolve, reject) {
      lastPromise.then(function() {
        if (iter[kEnded]) {
          resolve(createIterResult(void 0, true));
          return;
        }
        iter[kHandlePromise](resolve, reject);
      }, reject);
    };
  }
  var AsyncIteratorPrototype = Object.getPrototypeOf(function() {
  });
  var ReadableStreamAsyncIteratorPrototype = Object.setPrototypeOf((_Object$setPrototypeO = {
    get stream() {
      return this[kStream];
    },
    next: function next() {
      var _this = this;
      var error = this[kError];
      if (error !== null) {
        return Promise.reject(error);
      }
      if (this[kEnded]) {
        return Promise.resolve(createIterResult(void 0, true));
      }
      if (this[kStream].destroyed) {
        return new Promise(function(resolve, reject) {
          process$1.nextTick(function() {
            if (_this[kError]) {
              reject(_this[kError]);
            } else {
              resolve(createIterResult(void 0, true));
            }
          });
        });
      }
      var lastPromise = this[kLastPromise];
      var promise2;
      if (lastPromise) {
        promise2 = new Promise(wrapForNext(lastPromise, this));
      } else {
        var data = this[kStream].read();
        if (data !== null) {
          return Promise.resolve(createIterResult(data, false));
        }
        promise2 = new Promise(this[kHandlePromise]);
      }
      this[kLastPromise] = promise2;
      return promise2;
    }
  }, _defineProperty(_Object$setPrototypeO, Symbol.asyncIterator, function() {
    return this;
  }), _defineProperty(_Object$setPrototypeO, "return", function _return() {
    var _this2 = this;
    return new Promise(function(resolve, reject) {
      _this2[kStream].destroy(null, function(err) {
        if (err) {
          reject(err);
          return;
        }
        resolve(createIterResult(void 0, true));
      });
    });
  }), _Object$setPrototypeO), AsyncIteratorPrototype);
  var createReadableStreamAsyncIterator = function createReadableStreamAsyncIterator2(stream2) {
    var _Object$create;
    var iterator = Object.create(ReadableStreamAsyncIteratorPrototype, (_Object$create = {}, _defineProperty(_Object$create, kStream, {
      value: stream2,
      writable: true
    }), _defineProperty(_Object$create, kLastResolve, {
      value: null,
      writable: true
    }), _defineProperty(_Object$create, kLastReject, {
      value: null,
      writable: true
    }), _defineProperty(_Object$create, kError, {
      value: null,
      writable: true
    }), _defineProperty(_Object$create, kEnded, {
      value: stream2._readableState.endEmitted,
      writable: true
    }), _defineProperty(_Object$create, kHandlePromise, {
      value: function value(resolve, reject) {
        var data = iterator[kStream].read();
        if (data) {
          iterator[kLastPromise] = null;
          iterator[kLastResolve] = null;
          iterator[kLastReject] = null;
          resolve(createIterResult(data, false));
        } else {
          iterator[kLastResolve] = resolve;
          iterator[kLastReject] = reject;
        }
      },
      writable: true
    }), _Object$create));
    iterator[kLastPromise] = null;
    finished(stream2, function(err) {
      if (err && err.code !== "ERR_STREAM_PREMATURE_CLOSE") {
        var reject = iterator[kLastReject];
        if (reject !== null) {
          iterator[kLastPromise] = null;
          iterator[kLastResolve] = null;
          iterator[kLastReject] = null;
          reject(err);
        }
        iterator[kError] = err;
        return;
      }
      var resolve = iterator[kLastResolve];
      if (resolve !== null) {
        iterator[kLastPromise] = null;
        iterator[kLastResolve] = null;
        iterator[kLastReject] = null;
        resolve(createIterResult(void 0, true));
      }
      iterator[kEnded] = true;
    });
    stream2.on("readable", onReadable.bind(null, iterator));
    return iterator;
  };
  async_iterator = createReadableStreamAsyncIterator;
  return async_iterator;
}
var fromBrowser;
var hasRequiredFromBrowser;
function requireFromBrowser() {
  if (hasRequiredFromBrowser) return fromBrowser;
  hasRequiredFromBrowser = 1;
  fromBrowser = function() {
    throw new Error("Readable.from is not available in the browser");
  };
  return fromBrowser;
}
var _stream_readable;
var hasRequired_stream_readable;
function require_stream_readable() {
  if (hasRequired_stream_readable) return _stream_readable;
  hasRequired_stream_readable = 1;
  _stream_readable = Readable;
  var Duplex2;
  Readable.ReadableState = ReadableState;
  eventsExports.EventEmitter;
  var EElistenerCount = function EElistenerCount2(emitter, type2) {
    return emitter.listeners(type2).length;
  };
  var Stream = streamBrowser;
  var Buffer3 = dist.Buffer;
  var OurUint8Array = (typeof commonjsGlobal !== "undefined" ? commonjsGlobal : typeof window !== "undefined" ? window : typeof self !== "undefined" ? self : {}).Uint8Array || function() {
  };
  function _uint8ArrayToBuffer(chunk) {
    return Buffer3.from(chunk);
  }
  function _isUint8Array(obj) {
    return Buffer3.isBuffer(obj) || obj instanceof OurUint8Array;
  }
  var debugUtil = util;
  var debug2;
  if (debugUtil && debugUtil.debuglog) {
    debug2 = debugUtil.debuglog("stream");
  } else {
    debug2 = function debug3() {
    };
  }
  var BufferList = requireBuffer_list();
  var destroyImpl = destroy_1;
  var _require = state, getHighWaterMark2 = _require.getHighWaterMark;
  var _require$codes2 = errorsBrowser.codes, ERR_INVALID_ARG_TYPE = _require$codes2.ERR_INVALID_ARG_TYPE, ERR_STREAM_PUSH_AFTER_EOF = _require$codes2.ERR_STREAM_PUSH_AFTER_EOF, ERR_METHOD_NOT_IMPLEMENTED2 = _require$codes2.ERR_METHOD_NOT_IMPLEMENTED, ERR_STREAM_UNSHIFT_AFTER_END_EVENT = _require$codes2.ERR_STREAM_UNSHIFT_AFTER_END_EVENT;
  var StringDecoder;
  var createReadableStreamAsyncIterator;
  var from;
  inherits_browserExports(Readable, Stream);
  var errorOrDestroy2 = destroyImpl.errorOrDestroy;
  var kProxyEvents = ["error", "close", "destroy", "pause", "resume"];
  function prependListener2(emitter, event, fn2) {
    if (typeof emitter.prependListener === "function") return emitter.prependListener(event, fn2);
    if (!emitter._events || !emitter._events[event]) emitter.on(event, fn2);
    else if (Array.isArray(emitter._events[event])) emitter._events[event].unshift(fn2);
    else emitter._events[event] = [fn2, emitter._events[event]];
  }
  function ReadableState(options, stream2, isDuplex) {
    Duplex2 = Duplex2 || require_stream_duplex();
    options = options || {};
    if (typeof isDuplex !== "boolean") isDuplex = stream2 instanceof Duplex2;
    this.objectMode = !!options.objectMode;
    if (isDuplex) this.objectMode = this.objectMode || !!options.readableObjectMode;
    this.highWaterMark = getHighWaterMark2(this, options, "readableHighWaterMark", isDuplex);
    this.buffer = new BufferList();
    this.length = 0;
    this.pipes = null;
    this.pipesCount = 0;
    this.flowing = null;
    this.ended = false;
    this.endEmitted = false;
    this.reading = false;
    this.sync = true;
    this.needReadable = false;
    this.emittedReadable = false;
    this.readableListening = false;
    this.resumeScheduled = false;
    this.paused = true;
    this.emitClose = options.emitClose !== false;
    this.autoDestroy = !!options.autoDestroy;
    this.destroyed = false;
    this.defaultEncoding = options.defaultEncoding || "utf8";
    this.awaitDrain = 0;
    this.readingMore = false;
    this.decoder = null;
    this.encoding = null;
    if (options.encoding) {
      if (!StringDecoder) StringDecoder = requireString_decoder().StringDecoder;
      this.decoder = new StringDecoder(options.encoding);
      this.encoding = options.encoding;
    }
  }
  function Readable(options) {
    Duplex2 = Duplex2 || require_stream_duplex();
    if (!(this instanceof Readable)) return new Readable(options);
    var isDuplex = this instanceof Duplex2;
    this._readableState = new ReadableState(options, this, isDuplex);
    this.readable = true;
    if (options) {
      if (typeof options.read === "function") this._read = options.read;
      if (typeof options.destroy === "function") this._destroy = options.destroy;
    }
    Stream.call(this);
  }
  Object.defineProperty(Readable.prototype, "destroyed", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: false,
    get: function get2() {
      if (this._readableState === void 0) {
        return false;
      }
      return this._readableState.destroyed;
    },
    set: function set(value) {
      if (!this._readableState) {
        return;
      }
      this._readableState.destroyed = value;
    }
  });
  Readable.prototype.destroy = destroyImpl.destroy;
  Readable.prototype._undestroy = destroyImpl.undestroy;
  Readable.prototype._destroy = function(err, cb) {
    cb(err);
  };
  Readable.prototype.push = function(chunk, encoding) {
    var state2 = this._readableState;
    var skipChunkCheck;
    if (!state2.objectMode) {
      if (typeof chunk === "string") {
        encoding = encoding || state2.defaultEncoding;
        if (encoding !== state2.encoding) {
          chunk = Buffer3.from(chunk, encoding);
          encoding = "";
        }
        skipChunkCheck = true;
      }
    } else {
      skipChunkCheck = true;
    }
    return readableAddChunk(this, chunk, encoding, false, skipChunkCheck);
  };
  Readable.prototype.unshift = function(chunk) {
    return readableAddChunk(this, chunk, null, true, false);
  };
  function readableAddChunk(stream2, chunk, encoding, addToFront, skipChunkCheck) {
    debug2("readableAddChunk", chunk);
    var state2 = stream2._readableState;
    if (chunk === null) {
      state2.reading = false;
      onEofChunk(stream2, state2);
    } else {
      var er;
      if (!skipChunkCheck) er = chunkInvalid(state2, chunk);
      if (er) {
        errorOrDestroy2(stream2, er);
      } else if (state2.objectMode || chunk && chunk.length > 0) {
        if (typeof chunk !== "string" && !state2.objectMode && Object.getPrototypeOf(chunk) !== Buffer3.prototype) {
          chunk = _uint8ArrayToBuffer(chunk);
        }
        if (addToFront) {
          if (state2.endEmitted) errorOrDestroy2(stream2, new ERR_STREAM_UNSHIFT_AFTER_END_EVENT());
          else addChunk(stream2, state2, chunk, true);
        } else if (state2.ended) {
          errorOrDestroy2(stream2, new ERR_STREAM_PUSH_AFTER_EOF());
        } else if (state2.destroyed) {
          return false;
        } else {
          state2.reading = false;
          if (state2.decoder && !encoding) {
            chunk = state2.decoder.write(chunk);
            if (state2.objectMode || chunk.length !== 0) addChunk(stream2, state2, chunk, false);
            else maybeReadMore(stream2, state2);
          } else {
            addChunk(stream2, state2, chunk, false);
          }
        }
      } else if (!addToFront) {
        state2.reading = false;
        maybeReadMore(stream2, state2);
      }
    }
    return !state2.ended && (state2.length < state2.highWaterMark || state2.length === 0);
  }
  function addChunk(stream2, state2, chunk, addToFront) {
    if (state2.flowing && state2.length === 0 && !state2.sync) {
      state2.awaitDrain = 0;
      stream2.emit("data", chunk);
    } else {
      state2.length += state2.objectMode ? 1 : chunk.length;
      if (addToFront) state2.buffer.unshift(chunk);
      else state2.buffer.push(chunk);
      if (state2.needReadable) emitReadable(stream2);
    }
    maybeReadMore(stream2, state2);
  }
  function chunkInvalid(state2, chunk) {
    var er;
    if (!_isUint8Array(chunk) && typeof chunk !== "string" && chunk !== void 0 && !state2.objectMode) {
      er = new ERR_INVALID_ARG_TYPE("chunk", ["string", "Buffer", "Uint8Array"], chunk);
    }
    return er;
  }
  Readable.prototype.isPaused = function() {
    return this._readableState.flowing === false;
  };
  Readable.prototype.setEncoding = function(enc) {
    if (!StringDecoder) StringDecoder = requireString_decoder().StringDecoder;
    var decoder = new StringDecoder(enc);
    this._readableState.decoder = decoder;
    this._readableState.encoding = this._readableState.decoder.encoding;
    var p = this._readableState.buffer.head;
    var content = "";
    while (p !== null) {
      content += decoder.write(p.data);
      p = p.next;
    }
    this._readableState.buffer.clear();
    if (content !== "") this._readableState.buffer.push(content);
    this._readableState.length = content.length;
    return this;
  };
  var MAX_HWM = 1073741824;
  function computeNewHighWaterMark(n) {
    if (n >= MAX_HWM) {
      n = MAX_HWM;
    } else {
      n--;
      n |= n >>> 1;
      n |= n >>> 2;
      n |= n >>> 4;
      n |= n >>> 8;
      n |= n >>> 16;
      n++;
    }
    return n;
  }
  function howMuchToRead(n, state2) {
    if (n <= 0 || state2.length === 0 && state2.ended) return 0;
    if (state2.objectMode) return 1;
    if (n !== n) {
      if (state2.flowing && state2.length) return state2.buffer.head.data.length;
      else return state2.length;
    }
    if (n > state2.highWaterMark) state2.highWaterMark = computeNewHighWaterMark(n);
    if (n <= state2.length) return n;
    if (!state2.ended) {
      state2.needReadable = true;
      return 0;
    }
    return state2.length;
  }
  Readable.prototype.read = function(n) {
    debug2("read", n);
    n = parseInt(n, 10);
    var state2 = this._readableState;
    var nOrig = n;
    if (n !== 0) state2.emittedReadable = false;
    if (n === 0 && state2.needReadable && ((state2.highWaterMark !== 0 ? state2.length >= state2.highWaterMark : state2.length > 0) || state2.ended)) {
      debug2("read: emitReadable", state2.length, state2.ended);
      if (state2.length === 0 && state2.ended) endReadable(this);
      else emitReadable(this);
      return null;
    }
    n = howMuchToRead(n, state2);
    if (n === 0 && state2.ended) {
      if (state2.length === 0) endReadable(this);
      return null;
    }
    var doRead = state2.needReadable;
    debug2("need readable", doRead);
    if (state2.length === 0 || state2.length - n < state2.highWaterMark) {
      doRead = true;
      debug2("length less than watermark", doRead);
    }
    if (state2.ended || state2.reading) {
      doRead = false;
      debug2("reading or ended", doRead);
    } else if (doRead) {
      debug2("do read");
      state2.reading = true;
      state2.sync = true;
      if (state2.length === 0) state2.needReadable = true;
      this._read(state2.highWaterMark);
      state2.sync = false;
      if (!state2.reading) n = howMuchToRead(nOrig, state2);
    }
    var ret;
    if (n > 0) ret = fromList(n, state2);
    else ret = null;
    if (ret === null) {
      state2.needReadable = state2.length <= state2.highWaterMark;
      n = 0;
    } else {
      state2.length -= n;
      state2.awaitDrain = 0;
    }
    if (state2.length === 0) {
      if (!state2.ended) state2.needReadable = true;
      if (nOrig !== n && state2.ended) endReadable(this);
    }
    if (ret !== null) this.emit("data", ret);
    return ret;
  };
  function onEofChunk(stream2, state2) {
    debug2("onEofChunk");
    if (state2.ended) return;
    if (state2.decoder) {
      var chunk = state2.decoder.end();
      if (chunk && chunk.length) {
        state2.buffer.push(chunk);
        state2.length += state2.objectMode ? 1 : chunk.length;
      }
    }
    state2.ended = true;
    if (state2.sync) {
      emitReadable(stream2);
    } else {
      state2.needReadable = false;
      if (!state2.emittedReadable) {
        state2.emittedReadable = true;
        emitReadable_(stream2);
      }
    }
  }
  function emitReadable(stream2) {
    var state2 = stream2._readableState;
    debug2("emitReadable", state2.needReadable, state2.emittedReadable);
    state2.needReadable = false;
    if (!state2.emittedReadable) {
      debug2("emitReadable", state2.flowing);
      state2.emittedReadable = true;
      process$1.nextTick(emitReadable_, stream2);
    }
  }
  function emitReadable_(stream2) {
    var state2 = stream2._readableState;
    debug2("emitReadable_", state2.destroyed, state2.length, state2.ended);
    if (!state2.destroyed && (state2.length || state2.ended)) {
      stream2.emit("readable");
      state2.emittedReadable = false;
    }
    state2.needReadable = !state2.flowing && !state2.ended && state2.length <= state2.highWaterMark;
    flow(stream2);
  }
  function maybeReadMore(stream2, state2) {
    if (!state2.readingMore) {
      state2.readingMore = true;
      process$1.nextTick(maybeReadMore_, stream2, state2);
    }
  }
  function maybeReadMore_(stream2, state2) {
    while (!state2.reading && !state2.ended && (state2.length < state2.highWaterMark || state2.flowing && state2.length === 0)) {
      var len = state2.length;
      debug2("maybeReadMore read 0");
      stream2.read(0);
      if (len === state2.length)
        break;
    }
    state2.readingMore = false;
  }
  Readable.prototype._read = function(n) {
    errorOrDestroy2(this, new ERR_METHOD_NOT_IMPLEMENTED2("_read()"));
  };
  Readable.prototype.pipe = function(dest, pipeOpts) {
    var src = this;
    var state2 = this._readableState;
    switch (state2.pipesCount) {
      case 0:
        state2.pipes = dest;
        break;
      case 1:
        state2.pipes = [state2.pipes, dest];
        break;
      default:
        state2.pipes.push(dest);
        break;
    }
    state2.pipesCount += 1;
    debug2("pipe count=%d opts=%j", state2.pipesCount, pipeOpts);
    var doEnd = (!pipeOpts || pipeOpts.end !== false) && dest !== process$1.stdout && dest !== process$1.stderr;
    var endFn = doEnd ? onend : unpipe;
    if (state2.endEmitted) process$1.nextTick(endFn);
    else src.once("end", endFn);
    dest.on("unpipe", onunpipe);
    function onunpipe(readable, unpipeInfo) {
      debug2("onunpipe");
      if (readable === src) {
        if (unpipeInfo && unpipeInfo.hasUnpiped === false) {
          unpipeInfo.hasUnpiped = true;
          cleanup();
        }
      }
    }
    function onend() {
      debug2("onend");
      dest.end();
    }
    var ondrain = pipeOnDrain(src);
    dest.on("drain", ondrain);
    var cleanedUp = false;
    function cleanup() {
      debug2("cleanup");
      dest.removeListener("close", onclose);
      dest.removeListener("finish", onfinish);
      dest.removeListener("drain", ondrain);
      dest.removeListener("error", onerror);
      dest.removeListener("unpipe", onunpipe);
      src.removeListener("end", onend);
      src.removeListener("end", unpipe);
      src.removeListener("data", ondata);
      cleanedUp = true;
      if (state2.awaitDrain && (!dest._writableState || dest._writableState.needDrain)) ondrain();
    }
    src.on("data", ondata);
    function ondata(chunk) {
      debug2("ondata");
      var ret = dest.write(chunk);
      debug2("dest.write", ret);
      if (ret === false) {
        if ((state2.pipesCount === 1 && state2.pipes === dest || state2.pipesCount > 1 && indexOf2(state2.pipes, dest) !== -1) && !cleanedUp) {
          debug2("false write response, pause", state2.awaitDrain);
          state2.awaitDrain++;
        }
        src.pause();
      }
    }
    function onerror(er) {
      debug2("onerror", er);
      unpipe();
      dest.removeListener("error", onerror);
      if (EElistenerCount(dest, "error") === 0) errorOrDestroy2(dest, er);
    }
    prependListener2(dest, "error", onerror);
    function onclose() {
      dest.removeListener("finish", onfinish);
      unpipe();
    }
    dest.once("close", onclose);
    function onfinish() {
      debug2("onfinish");
      dest.removeListener("close", onclose);
      unpipe();
    }
    dest.once("finish", onfinish);
    function unpipe() {
      debug2("unpipe");
      src.unpipe(dest);
    }
    dest.emit("pipe", src);
    if (!state2.flowing) {
      debug2("pipe resume");
      src.resume();
    }
    return dest;
  };
  function pipeOnDrain(src) {
    return function pipeOnDrainFunctionResult() {
      var state2 = src._readableState;
      debug2("pipeOnDrain", state2.awaitDrain);
      if (state2.awaitDrain) state2.awaitDrain--;
      if (state2.awaitDrain === 0 && EElistenerCount(src, "data")) {
        state2.flowing = true;
        flow(src);
      }
    };
  }
  Readable.prototype.unpipe = function(dest) {
    var state2 = this._readableState;
    var unpipeInfo = {
      hasUnpiped: false
    };
    if (state2.pipesCount === 0) return this;
    if (state2.pipesCount === 1) {
      if (dest && dest !== state2.pipes) return this;
      if (!dest) dest = state2.pipes;
      state2.pipes = null;
      state2.pipesCount = 0;
      state2.flowing = false;
      if (dest) dest.emit("unpipe", this, unpipeInfo);
      return this;
    }
    if (!dest) {
      var dests = state2.pipes;
      var len = state2.pipesCount;
      state2.pipes = null;
      state2.pipesCount = 0;
      state2.flowing = false;
      for (var i = 0; i < len; i++) dests[i].emit("unpipe", this, {
        hasUnpiped: false
      });
      return this;
    }
    var index = indexOf2(state2.pipes, dest);
    if (index === -1) return this;
    state2.pipes.splice(index, 1);
    state2.pipesCount -= 1;
    if (state2.pipesCount === 1) state2.pipes = state2.pipes[0];
    dest.emit("unpipe", this, unpipeInfo);
    return this;
  };
  Readable.prototype.on = function(ev, fn2) {
    var res = Stream.prototype.on.call(this, ev, fn2);
    var state2 = this._readableState;
    if (ev === "data") {
      state2.readableListening = this.listenerCount("readable") > 0;
      if (state2.flowing !== false) this.resume();
    } else if (ev === "readable") {
      if (!state2.endEmitted && !state2.readableListening) {
        state2.readableListening = state2.needReadable = true;
        state2.flowing = false;
        state2.emittedReadable = false;
        debug2("on readable", state2.length, state2.reading);
        if (state2.length) {
          emitReadable(this);
        } else if (!state2.reading) {
          process$1.nextTick(nReadingNextTick, this);
        }
      }
    }
    return res;
  };
  Readable.prototype.addListener = Readable.prototype.on;
  Readable.prototype.removeListener = function(ev, fn2) {
    var res = Stream.prototype.removeListener.call(this, ev, fn2);
    if (ev === "readable") {
      process$1.nextTick(updateReadableListening, this);
    }
    return res;
  };
  Readable.prototype.removeAllListeners = function(ev) {
    var res = Stream.prototype.removeAllListeners.apply(this, arguments);
    if (ev === "readable" || ev === void 0) {
      process$1.nextTick(updateReadableListening, this);
    }
    return res;
  };
  function updateReadableListening(self2) {
    var state2 = self2._readableState;
    state2.readableListening = self2.listenerCount("readable") > 0;
    if (state2.resumeScheduled && !state2.paused) {
      state2.flowing = true;
    } else if (self2.listenerCount("data") > 0) {
      self2.resume();
    }
  }
  function nReadingNextTick(self2) {
    debug2("readable nexttick read 0");
    self2.read(0);
  }
  Readable.prototype.resume = function() {
    var state2 = this._readableState;
    if (!state2.flowing) {
      debug2("resume");
      state2.flowing = !state2.readableListening;
      resume(this, state2);
    }
    state2.paused = false;
    return this;
  };
  function resume(stream2, state2) {
    if (!state2.resumeScheduled) {
      state2.resumeScheduled = true;
      process$1.nextTick(resume_, stream2, state2);
    }
  }
  function resume_(stream2, state2) {
    debug2("resume", state2.reading);
    if (!state2.reading) {
      stream2.read(0);
    }
    state2.resumeScheduled = false;
    stream2.emit("resume");
    flow(stream2);
    if (state2.flowing && !state2.reading) stream2.read(0);
  }
  Readable.prototype.pause = function() {
    debug2("call pause flowing=%j", this._readableState.flowing);
    if (this._readableState.flowing !== false) {
      debug2("pause");
      this._readableState.flowing = false;
      this.emit("pause");
    }
    this._readableState.paused = true;
    return this;
  };
  function flow(stream2) {
    var state2 = stream2._readableState;
    debug2("flow", state2.flowing);
    while (state2.flowing && stream2.read() !== null) ;
  }
  Readable.prototype.wrap = function(stream2) {
    var _this = this;
    var state2 = this._readableState;
    var paused = false;
    stream2.on("end", function() {
      debug2("wrapped end");
      if (state2.decoder && !state2.ended) {
        var chunk = state2.decoder.end();
        if (chunk && chunk.length) _this.push(chunk);
      }
      _this.push(null);
    });
    stream2.on("data", function(chunk) {
      debug2("wrapped data");
      if (state2.decoder) chunk = state2.decoder.write(chunk);
      if (state2.objectMode && (chunk === null || chunk === void 0)) return;
      else if (!state2.objectMode && (!chunk || !chunk.length)) return;
      var ret = _this.push(chunk);
      if (!ret) {
        paused = true;
        stream2.pause();
      }
    });
    for (var i in stream2) {
      if (this[i] === void 0 && typeof stream2[i] === "function") {
        this[i] = /* @__PURE__ */ function methodWrap(method) {
          return function methodWrapReturnFunction() {
            return stream2[method].apply(stream2, arguments);
          };
        }(i);
      }
    }
    for (var n = 0; n < kProxyEvents.length; n++) {
      stream2.on(kProxyEvents[n], this.emit.bind(this, kProxyEvents[n]));
    }
    this._read = function(n2) {
      debug2("wrapped _read", n2);
      if (paused) {
        paused = false;
        stream2.resume();
      }
    };
    return this;
  };
  if (typeof Symbol === "function") {
    Readable.prototype[Symbol.asyncIterator] = function() {
      if (createReadableStreamAsyncIterator === void 0) {
        createReadableStreamAsyncIterator = requireAsync_iterator();
      }
      return createReadableStreamAsyncIterator(this);
    };
  }
  Object.defineProperty(Readable.prototype, "readableHighWaterMark", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: false,
    get: function get2() {
      return this._readableState.highWaterMark;
    }
  });
  Object.defineProperty(Readable.prototype, "readableBuffer", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: false,
    get: function get2() {
      return this._readableState && this._readableState.buffer;
    }
  });
  Object.defineProperty(Readable.prototype, "readableFlowing", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: false,
    get: function get2() {
      return this._readableState.flowing;
    },
    set: function set(state2) {
      if (this._readableState) {
        this._readableState.flowing = state2;
      }
    }
  });
  Readable._fromList = fromList;
  Object.defineProperty(Readable.prototype, "readableLength", {
    // making it explicit this property is not enumerable
    // because otherwise some prototype manipulation in
    // userland will fail
    enumerable: false,
    get: function get2() {
      return this._readableState.length;
    }
  });
  function fromList(n, state2) {
    if (state2.length === 0) return null;
    var ret;
    if (state2.objectMode) ret = state2.buffer.shift();
    else if (!n || n >= state2.length) {
      if (state2.decoder) ret = state2.buffer.join("");
      else if (state2.buffer.length === 1) ret = state2.buffer.first();
      else ret = state2.buffer.concat(state2.length);
      state2.buffer.clear();
    } else {
      ret = state2.buffer.consume(n, state2.decoder);
    }
    return ret;
  }
  function endReadable(stream2) {
    var state2 = stream2._readableState;
    debug2("endReadable", state2.endEmitted);
    if (!state2.endEmitted) {
      state2.ended = true;
      process$1.nextTick(endReadableNT, state2, stream2);
    }
  }
  function endReadableNT(state2, stream2) {
    debug2("endReadableNT", state2.endEmitted, state2.length);
    if (!state2.endEmitted && state2.length === 0) {
      state2.endEmitted = true;
      stream2.readable = false;
      stream2.emit("end");
      if (state2.autoDestroy) {
        var wState = stream2._writableState;
        if (!wState || wState.autoDestroy && wState.finished) {
          stream2.destroy();
        }
      }
    }
  }
  if (typeof Symbol === "function") {
    Readable.from = function(iterable, opts) {
      if (from === void 0) {
        from = requireFromBrowser();
      }
      return from(Readable, iterable, opts);
    };
  }
  function indexOf2(xs, x) {
    for (var i = 0, l = xs.length; i < l; i++) {
      if (xs[i] === x) return i;
    }
    return -1;
  }
  return _stream_readable;
}
var _stream_transform = Transform$1;
var _require$codes$1 = errorsBrowser.codes, ERR_METHOD_NOT_IMPLEMENTED = _require$codes$1.ERR_METHOD_NOT_IMPLEMENTED, ERR_MULTIPLE_CALLBACK = _require$codes$1.ERR_MULTIPLE_CALLBACK, ERR_TRANSFORM_ALREADY_TRANSFORMING = _require$codes$1.ERR_TRANSFORM_ALREADY_TRANSFORMING, ERR_TRANSFORM_WITH_LENGTH_0 = _require$codes$1.ERR_TRANSFORM_WITH_LENGTH_0;
var Duplex = require_stream_duplex();
inherits_browserExports(Transform$1, Duplex);
function afterTransform(er, data) {
  var ts = this._transformState;
  ts.transforming = false;
  var cb = ts.writecb;
  if (cb === null) {
    return this.emit("error", new ERR_MULTIPLE_CALLBACK());
  }
  ts.writechunk = null;
  ts.writecb = null;
  if (data != null)
    this.push(data);
  cb(er);
  var rs = this._readableState;
  rs.reading = false;
  if (rs.needReadable || rs.length < rs.highWaterMark) {
    this._read(rs.highWaterMark);
  }
}
function Transform$1(options) {
  if (!(this instanceof Transform$1)) return new Transform$1(options);
  Duplex.call(this, options);
  this._transformState = {
    afterTransform: afterTransform.bind(this),
    needTransform: false,
    transforming: false,
    writecb: null,
    writechunk: null,
    writeencoding: null
  };
  this._readableState.needReadable = true;
  this._readableState.sync = false;
  if (options) {
    if (typeof options.transform === "function") this._transform = options.transform;
    if (typeof options.flush === "function") this._flush = options.flush;
  }
  this.on("prefinish", prefinish);
}
function prefinish() {
  var _this = this;
  if (typeof this._flush === "function" && !this._readableState.destroyed) {
    this._flush(function(er, data) {
      done(_this, er, data);
    });
  } else {
    done(this, null, null);
  }
}
Transform$1.prototype.push = function(chunk, encoding) {
  this._transformState.needTransform = false;
  return Duplex.prototype.push.call(this, chunk, encoding);
};
Transform$1.prototype._transform = function(chunk, encoding, cb) {
  cb(new ERR_METHOD_NOT_IMPLEMENTED("_transform()"));
};
Transform$1.prototype._write = function(chunk, encoding, cb) {
  var ts = this._transformState;
  ts.writecb = cb;
  ts.writechunk = chunk;
  ts.writeencoding = encoding;
  if (!ts.transforming) {
    var rs = this._readableState;
    if (ts.needTransform || rs.needReadable || rs.length < rs.highWaterMark) this._read(rs.highWaterMark);
  }
};
Transform$1.prototype._read = function(n) {
  var ts = this._transformState;
  if (ts.writechunk !== null && !ts.transforming) {
    ts.transforming = true;
    this._transform(ts.writechunk, ts.writeencoding, ts.afterTransform);
  } else {
    ts.needTransform = true;
  }
};
Transform$1.prototype._destroy = function(err, cb) {
  Duplex.prototype._destroy.call(this, err, function(err2) {
    cb(err2);
  });
};
function done(stream2, er, data) {
  if (er) return stream2.emit("error", er);
  if (data != null)
    stream2.push(data);
  if (stream2._writableState.length) throw new ERR_TRANSFORM_WITH_LENGTH_0();
  if (stream2._transformState.transforming) throw new ERR_TRANSFORM_ALREADY_TRANSFORMING();
  return stream2.push(null);
}
var _stream_passthrough = PassThrough;
var Transform = _stream_transform;
inherits_browserExports(PassThrough, Transform);
function PassThrough(options) {
  if (!(this instanceof PassThrough)) return new PassThrough(options);
  Transform.call(this, options);
}
PassThrough.prototype._transform = function(chunk, encoding, cb) {
  cb(null, chunk);
};
var eos;
function once$1(callback) {
  var called = false;
  return function() {
    if (called) return;
    called = true;
    callback.apply(void 0, arguments);
  };
}
var _require$codes = errorsBrowser.codes, ERR_MISSING_ARGS = _require$codes.ERR_MISSING_ARGS, ERR_STREAM_DESTROYED = _require$codes.ERR_STREAM_DESTROYED;
function noop$1(err) {
  if (err) throw err;
}
function isRequest(stream2) {
  return stream2.setHeader && typeof stream2.abort === "function";
}
function destroyer(stream2, reading, writing, callback) {
  callback = once$1(callback);
  var closed = false;
  stream2.on("close", function() {
    closed = true;
  });
  if (eos === void 0) eos = endOfStream;
  eos(stream2, {
    readable: reading,
    writable: writing
  }, function(err) {
    if (err) return callback(err);
    closed = true;
    callback();
  });
  var destroyed = false;
  return function(err) {
    if (closed) return;
    if (destroyed) return;
    destroyed = true;
    if (isRequest(stream2)) return stream2.abort();
    if (typeof stream2.destroy === "function") return stream2.destroy();
    callback(err || new ERR_STREAM_DESTROYED("pipe"));
  };
}
function call(fn2) {
  fn2();
}
function pipe(from, to) {
  return from.pipe(to);
}
function popCallback(streams) {
  if (!streams.length) return noop$1;
  if (typeof streams[streams.length - 1] !== "function") return noop$1;
  return streams.pop();
}
function pipeline() {
  for (var _len = arguments.length, streams = new Array(_len), _key = 0; _key < _len; _key++) {
    streams[_key] = arguments[_key];
  }
  var callback = popCallback(streams);
  if (Array.isArray(streams[0])) streams = streams[0];
  if (streams.length < 2) {
    throw new ERR_MISSING_ARGS("streams");
  }
  var error;
  var destroys = streams.map(function(stream2, i) {
    var reading = i < streams.length - 1;
    var writing = i > 0;
    return destroyer(stream2, reading, writing, function(err) {
      if (!error) error = err;
      if (err) destroys.forEach(call);
      if (reading) return;
      destroys.forEach(call);
      callback(error);
    });
  });
  return streams.reduce(pipe);
}
var pipeline_1 = pipeline;
(function(module, exports) {
  exports = module.exports = require_stream_readable();
  exports.Stream = exports;
  exports.Readable = exports;
  exports.Writable = require_stream_writable();
  exports.Duplex = require_stream_duplex();
  exports.Transform = _stream_transform;
  exports.PassThrough = _stream_passthrough;
  exports.finished = endOfStream;
  exports.pipeline = pipeline_1;
})(readableBrowser, readableBrowser.exports);
var readableBrowserExports = readableBrowser.exports;
function assign(obj, props) {
  for (const key in props) {
    Object.defineProperty(obj, key, {
      value: props[key],
      enumerable: true,
      configurable: true
    });
  }
  return obj;
}
function createError(err, code, props) {
  if (!err || typeof err === "string") {
    throw new TypeError("Please pass an Error to err-code");
  }
  if (!props) {
    props = {};
  }
  if (typeof code === "object") {
    props = code;
    code = "";
  }
  if (code) {
    props.code = code;
  }
  try {
    return assign(err, props);
  } catch (_) {
    props.message = err.message;
    props.stack = err.stack;
    const ErrClass = function() {
    };
    ErrClass.prototype = Object.create(Object.getPrototypeOf(err));
    const output = assign(new ErrClass(), props);
    return output;
  }
}
var errCode$1 = createError;
/*! simple-peer. MIT License. Feross Aboukhadijeh <https://feross.org/opensource> */
const debug$c = browserExports$1("simple-peer");
const getBrowserRTC2 = getBrowserRtc;
const randombytes$2 = browserExports;
const stream$1 = readableBrowserExports;
const queueMicrotask$3 = queueMicrotask_1;
const errCode = errCode$1;
const { Buffer: Buffer2 } = dist;
const MAX_BUFFERED_AMOUNT$1 = 64 * 1024;
const ICECOMPLETE_TIMEOUT = 5 * 1e3;
const CHANNEL_CLOSING_TIMEOUT = 5 * 1e3;
function filterTrickle(sdp) {
  return sdp.replace(/a=ice-options:trickle\s\n/g, "");
}
function warn(message) {
  console.warn(message);
}
let Peer$2 = class Peer extends stream$1.Duplex {
  constructor(opts) {
    opts = Object.assign({
      allowHalfOpen: false
    }, opts);
    super(opts);
    this._id = randombytes$2(4).toString("hex").slice(0, 7);
    this._debug("new peer %o", opts);
    this.channelName = opts.initiator ? opts.channelName || randombytes$2(20).toString("hex") : null;
    this.initiator = opts.initiator || false;
    this.channelConfig = opts.channelConfig || Peer.channelConfig;
    this.channelNegotiated = this.channelConfig.negotiated;
    this.config = Object.assign({}, Peer.config, opts.config);
    this.offerOptions = opts.offerOptions || {};
    this.answerOptions = opts.answerOptions || {};
    this.sdpTransform = opts.sdpTransform || ((sdp) => sdp);
    this.streams = opts.streams || (opts.stream ? [opts.stream] : []);
    this.trickle = opts.trickle !== void 0 ? opts.trickle : true;
    this.allowHalfTrickle = opts.allowHalfTrickle !== void 0 ? opts.allowHalfTrickle : false;
    this.iceCompleteTimeout = opts.iceCompleteTimeout || ICECOMPLETE_TIMEOUT;
    this.destroyed = false;
    this.destroying = false;
    this._connected = false;
    this.remoteAddress = void 0;
    this.remoteFamily = void 0;
    this.remotePort = void 0;
    this.localAddress = void 0;
    this.localFamily = void 0;
    this.localPort = void 0;
    this._wrtc = opts.wrtc && typeof opts.wrtc === "object" ? opts.wrtc : getBrowserRTC2();
    if (!this._wrtc) {
      if (typeof window === "undefined") {
        throw errCode(new Error("No WebRTC support: Specify `opts.wrtc` option in this environment"), "ERR_WEBRTC_SUPPORT");
      } else {
        throw errCode(new Error("No WebRTC support: Not a supported browser"), "ERR_WEBRTC_SUPPORT");
      }
    }
    this._pcReady = false;
    this._channelReady = false;
    this._iceComplete = false;
    this._iceCompleteTimer = null;
    this._channel = null;
    this._pendingCandidates = [];
    this._isNegotiating = false;
    this._firstNegotiation = true;
    this._batchedNegotiation = false;
    this._queuedNegotiation = false;
    this._sendersAwaitingStable = [];
    this._senderMap = /* @__PURE__ */ new Map();
    this._closingInterval = null;
    this._remoteTracks = [];
    this._remoteStreams = [];
    this._chunk = null;
    this._cb = null;
    this._interval = null;
    try {
      this._pc = new this._wrtc.RTCPeerConnection(this.config);
    } catch (err) {
      this.destroy(errCode(err, "ERR_PC_CONSTRUCTOR"));
      return;
    }
    this._isReactNativeWebrtc = typeof this._pc._peerConnectionId === "number";
    this._pc.oniceconnectionstatechange = () => {
      this._onIceStateChange();
    };
    this._pc.onicegatheringstatechange = () => {
      this._onIceStateChange();
    };
    this._pc.onconnectionstatechange = () => {
      this._onConnectionStateChange();
    };
    this._pc.onsignalingstatechange = () => {
      this._onSignalingStateChange();
    };
    this._pc.onicecandidate = (event) => {
      this._onIceCandidate(event);
    };
    if (typeof this._pc.peerIdentity === "object") {
      this._pc.peerIdentity.catch((err) => {
        this.destroy(errCode(err, "ERR_PC_PEER_IDENTITY"));
      });
    }
    if (this.initiator || this.channelNegotiated) {
      this._setupData({
        channel: this._pc.createDataChannel(this.channelName, this.channelConfig)
      });
    } else {
      this._pc.ondatachannel = (event) => {
        this._setupData(event);
      };
    }
    if (this.streams) {
      this.streams.forEach((stream2) => {
        this.addStream(stream2);
      });
    }
    this._pc.ontrack = (event) => {
      this._onTrack(event);
    };
    this._debug("initial negotiation");
    this._needsNegotiation();
    this._onFinishBound = () => {
      this._onFinish();
    };
    this.once("finish", this._onFinishBound);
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
  signal(data) {
    if (this.destroying) return;
    if (this.destroyed) throw errCode(new Error("cannot signal after peer is destroyed"), "ERR_DESTROYED");
    if (typeof data === "string") {
      try {
        data = JSON.parse(data);
      } catch (err) {
        data = {};
      }
    }
    this._debug("signal()");
    if (data.renegotiate && this.initiator) {
      this._debug("got request to renegotiate");
      this._needsNegotiation();
    }
    if (data.transceiverRequest && this.initiator) {
      this._debug("got request for transceiver");
      this.addTransceiver(data.transceiverRequest.kind, data.transceiverRequest.init);
    }
    if (data.candidate) {
      if (this._pc.remoteDescription && this._pc.remoteDescription.type) {
        this._addIceCandidate(data.candidate);
      } else {
        this._pendingCandidates.push(data.candidate);
      }
    }
    if (data.sdp) {
      this._pc.setRemoteDescription(new this._wrtc.RTCSessionDescription(data)).then(() => {
        if (this.destroyed) return;
        this._pendingCandidates.forEach((candidate) => {
          this._addIceCandidate(candidate);
        });
        this._pendingCandidates = [];
        if (this._pc.remoteDescription.type === "offer") this._createAnswer();
      }).catch((err) => {
        this.destroy(errCode(err, "ERR_SET_REMOTE_DESCRIPTION"));
      });
    }
    if (!data.sdp && !data.candidate && !data.renegotiate && !data.transceiverRequest) {
      this.destroy(errCode(new Error("signal() called with invalid signal data"), "ERR_SIGNALING"));
    }
  }
  _addIceCandidate(candidate) {
    const iceCandidateObj = new this._wrtc.RTCIceCandidate(candidate);
    this._pc.addIceCandidate(iceCandidateObj).catch((err) => {
      if (!iceCandidateObj.address || iceCandidateObj.address.endsWith(".local")) {
        warn("Ignoring unsupported ICE candidate.");
      } else {
        this.destroy(errCode(err, "ERR_ADD_ICE_CANDIDATE"));
      }
    });
  }
  /**
   * Send text/binary data to the remote peer.
   * @param {ArrayBufferView|ArrayBuffer|Buffer|string|Blob} chunk
   */
  send(chunk) {
    if (this.destroying) return;
    if (this.destroyed) throw errCode(new Error("cannot send after peer is destroyed"), "ERR_DESTROYED");
    this._channel.send(chunk);
  }
  /**
   * Add a Transceiver to the connection.
   * @param {String} kind
   * @param {Object} init
   */
  addTransceiver(kind, init) {
    if (this.destroying) return;
    if (this.destroyed) throw errCode(new Error("cannot addTransceiver after peer is destroyed"), "ERR_DESTROYED");
    this._debug("addTransceiver()");
    if (this.initiator) {
      try {
        this._pc.addTransceiver(kind, init);
        this._needsNegotiation();
      } catch (err) {
        this.destroy(errCode(err, "ERR_ADD_TRANSCEIVER"));
      }
    } else {
      this.emit("signal", {
        // request initiator to renegotiate
        type: "transceiverRequest",
        transceiverRequest: { kind, init }
      });
    }
  }
  /**
   * Add a MediaStream to the connection.
   * @param {MediaStream} stream
   */
  addStream(stream2) {
    if (this.destroying) return;
    if (this.destroyed) throw errCode(new Error("cannot addStream after peer is destroyed"), "ERR_DESTROYED");
    this._debug("addStream()");
    stream2.getTracks().forEach((track) => {
      this.addTrack(track, stream2);
    });
  }
  /**
   * Add a MediaStreamTrack to the connection.
   * @param {MediaStreamTrack} track
   * @param {MediaStream} stream
   */
  addTrack(track, stream2) {
    if (this.destroying) return;
    if (this.destroyed) throw errCode(new Error("cannot addTrack after peer is destroyed"), "ERR_DESTROYED");
    this._debug("addTrack()");
    const submap = this._senderMap.get(track) || /* @__PURE__ */ new Map();
    let sender = submap.get(stream2);
    if (!sender) {
      sender = this._pc.addTrack(track, stream2);
      submap.set(stream2, sender);
      this._senderMap.set(track, submap);
      this._needsNegotiation();
    } else if (sender.removed) {
      throw errCode(new Error("Track has been removed. You should enable/disable tracks that you want to re-add."), "ERR_SENDER_REMOVED");
    } else {
      throw errCode(new Error("Track has already been added to that stream."), "ERR_SENDER_ALREADY_ADDED");
    }
  }
  /**
   * Replace a MediaStreamTrack by another in the connection.
   * @param {MediaStreamTrack} oldTrack
   * @param {MediaStreamTrack} newTrack
   * @param {MediaStream} stream
   */
  replaceTrack(oldTrack, newTrack, stream2) {
    if (this.destroying) return;
    if (this.destroyed) throw errCode(new Error("cannot replaceTrack after peer is destroyed"), "ERR_DESTROYED");
    this._debug("replaceTrack()");
    const submap = this._senderMap.get(oldTrack);
    const sender = submap ? submap.get(stream2) : null;
    if (!sender) {
      throw errCode(new Error("Cannot replace track that was never added."), "ERR_TRACK_NOT_ADDED");
    }
    if (newTrack) this._senderMap.set(newTrack, submap);
    if (sender.replaceTrack != null) {
      sender.replaceTrack(newTrack);
    } else {
      this.destroy(errCode(new Error("replaceTrack is not supported in this browser"), "ERR_UNSUPPORTED_REPLACETRACK"));
    }
  }
  /**
   * Remove a MediaStreamTrack from the connection.
   * @param {MediaStreamTrack} track
   * @param {MediaStream} stream
   */
  removeTrack(track, stream2) {
    if (this.destroying) return;
    if (this.destroyed) throw errCode(new Error("cannot removeTrack after peer is destroyed"), "ERR_DESTROYED");
    this._debug("removeSender()");
    const submap = this._senderMap.get(track);
    const sender = submap ? submap.get(stream2) : null;
    if (!sender) {
      throw errCode(new Error("Cannot remove track that was never added."), "ERR_TRACK_NOT_ADDED");
    }
    try {
      sender.removed = true;
      this._pc.removeTrack(sender);
    } catch (err) {
      if (err.name === "NS_ERROR_UNEXPECTED") {
        this._sendersAwaitingStable.push(sender);
      } else {
        this.destroy(errCode(err, "ERR_REMOVE_TRACK"));
      }
    }
    this._needsNegotiation();
  }
  /**
   * Remove a MediaStream from the connection.
   * @param {MediaStream} stream
   */
  removeStream(stream2) {
    if (this.destroying) return;
    if (this.destroyed) throw errCode(new Error("cannot removeStream after peer is destroyed"), "ERR_DESTROYED");
    this._debug("removeSenders()");
    stream2.getTracks().forEach((track) => {
      this.removeTrack(track, stream2);
    });
  }
  _needsNegotiation() {
    this._debug("_needsNegotiation");
    if (this._batchedNegotiation) return;
    this._batchedNegotiation = true;
    queueMicrotask$3(() => {
      this._batchedNegotiation = false;
      if (this.initiator || !this._firstNegotiation) {
        this._debug("starting batched negotiation");
        this.negotiate();
      } else {
        this._debug("non-initiator initial negotiation request discarded");
      }
      this._firstNegotiation = false;
    });
  }
  negotiate() {
    if (this.destroying) return;
    if (this.destroyed) throw errCode(new Error("cannot negotiate after peer is destroyed"), "ERR_DESTROYED");
    if (this.initiator) {
      if (this._isNegotiating) {
        this._queuedNegotiation = true;
        this._debug("already negotiating, queueing");
      } else {
        this._debug("start negotiation");
        setTimeout(() => {
          this._createOffer();
        }, 0);
      }
    } else {
      if (this._isNegotiating) {
        this._queuedNegotiation = true;
        this._debug("already negotiating, queueing");
      } else {
        this._debug("requesting negotiation from initiator");
        this.emit("signal", {
          // request initiator to renegotiate
          type: "renegotiate",
          renegotiate: true
        });
      }
    }
    this._isNegotiating = true;
  }
  // TODO: Delete this method once readable-stream is updated to contain a default
  // implementation of destroy() that automatically calls _destroy()
  // See: https://github.com/nodejs/readable-stream/issues/283
  destroy(err) {
    this._destroy(err, () => {
    });
  }
  _destroy(err, cb) {
    if (this.destroyed || this.destroying) return;
    this.destroying = true;
    this._debug("destroying (error: %s)", err && (err.message || err));
    queueMicrotask$3(() => {
      this.destroyed = true;
      this.destroying = false;
      this._debug("destroy (error: %s)", err && (err.message || err));
      this.readable = this.writable = false;
      if (!this._readableState.ended) this.push(null);
      if (!this._writableState.finished) this.end();
      this._connected = false;
      this._pcReady = false;
      this._channelReady = false;
      this._remoteTracks = null;
      this._remoteStreams = null;
      this._senderMap = null;
      clearInterval(this._closingInterval);
      this._closingInterval = null;
      clearInterval(this._interval);
      this._interval = null;
      this._chunk = null;
      this._cb = null;
      if (this._onFinishBound) this.removeListener("finish", this._onFinishBound);
      this._onFinishBound = null;
      if (this._channel) {
        try {
          this._channel.close();
        } catch (err2) {
        }
        this._channel.onmessage = null;
        this._channel.onopen = null;
        this._channel.onclose = null;
        this._channel.onerror = null;
      }
      if (this._pc) {
        try {
          this._pc.close();
        } catch (err2) {
        }
        this._pc.oniceconnectionstatechange = null;
        this._pc.onicegatheringstatechange = null;
        this._pc.onsignalingstatechange = null;
        this._pc.onicecandidate = null;
        this._pc.ontrack = null;
        this._pc.ondatachannel = null;
      }
      this._pc = null;
      this._channel = null;
      if (err) this.emit("error", err);
      this.emit("close");
      cb();
    });
  }
  _setupData(event) {
    if (!event.channel) {
      return this.destroy(errCode(new Error("Data channel event is missing `channel` property"), "ERR_DATA_CHANNEL"));
    }
    this._channel = event.channel;
    this._channel.binaryType = "arraybuffer";
    if (typeof this._channel.bufferedAmountLowThreshold === "number") {
      this._channel.bufferedAmountLowThreshold = MAX_BUFFERED_AMOUNT$1;
    }
    this.channelName = this._channel.label;
    this._channel.onmessage = (event2) => {
      this._onChannelMessage(event2);
    };
    this._channel.onbufferedamountlow = () => {
      this._onChannelBufferedAmountLow();
    };
    this._channel.onopen = () => {
      this._onChannelOpen();
    };
    this._channel.onclose = () => {
      this._onChannelClose();
    };
    this._channel.onerror = (event2) => {
      const err = event2.error instanceof Error ? event2.error : new Error(`Datachannel error: ${event2.message} ${event2.filename}:${event2.lineno}:${event2.colno}`);
      this.destroy(errCode(err, "ERR_DATA_CHANNEL"));
    };
    let isClosing = false;
    this._closingInterval = setInterval(() => {
      if (this._channel && this._channel.readyState === "closing") {
        if (isClosing) this._onChannelClose();
        isClosing = true;
      } else {
        isClosing = false;
      }
    }, CHANNEL_CLOSING_TIMEOUT);
  }
  _read() {
  }
  _write(chunk, encoding, cb) {
    if (this.destroyed) return cb(errCode(new Error("cannot write after peer is destroyed"), "ERR_DATA_CHANNEL"));
    if (this._connected) {
      try {
        this.send(chunk);
      } catch (err) {
        return this.destroy(errCode(err, "ERR_DATA_CHANNEL"));
      }
      if (this._channel.bufferedAmount > MAX_BUFFERED_AMOUNT$1) {
        this._debug("start backpressure: bufferedAmount %d", this._channel.bufferedAmount);
        this._cb = cb;
      } else {
        cb(null);
      }
    } else {
      this._debug("write before connect");
      this._chunk = chunk;
      this._cb = cb;
    }
  }
  // When stream finishes writing, close socket. Half open connections are not
  // supported.
  _onFinish() {
    if (this.destroyed) return;
    const destroySoon = () => {
      setTimeout(() => this.destroy(), 1e3);
    };
    if (this._connected) {
      destroySoon();
    } else {
      this.once("connect", destroySoon);
    }
  }
  _startIceCompleteTimeout() {
    if (this.destroyed) return;
    if (this._iceCompleteTimer) return;
    this._debug("started iceComplete timeout");
    this._iceCompleteTimer = setTimeout(() => {
      if (!this._iceComplete) {
        this._iceComplete = true;
        this._debug("iceComplete timeout completed");
        this.emit("iceTimeout");
        this.emit("_iceComplete");
      }
    }, this.iceCompleteTimeout);
  }
  _createOffer() {
    if (this.destroyed) return;
    this._pc.createOffer(this.offerOptions).then((offer) => {
      if (this.destroyed) return;
      if (!this.trickle && !this.allowHalfTrickle) offer.sdp = filterTrickle(offer.sdp);
      offer.sdp = this.sdpTransform(offer.sdp);
      const sendOffer = () => {
        if (this.destroyed) return;
        const signal = this._pc.localDescription || offer;
        this._debug("signal");
        this.emit("signal", {
          type: signal.type,
          sdp: signal.sdp
        });
      };
      const onSuccess = () => {
        this._debug("createOffer success");
        if (this.destroyed) return;
        if (this.trickle || this._iceComplete) sendOffer();
        else this.once("_iceComplete", sendOffer);
      };
      const onError = (err) => {
        this.destroy(errCode(err, "ERR_SET_LOCAL_DESCRIPTION"));
      };
      this._pc.setLocalDescription(offer).then(onSuccess).catch(onError);
    }).catch((err) => {
      this.destroy(errCode(err, "ERR_CREATE_OFFER"));
    });
  }
  _requestMissingTransceivers() {
    if (this._pc.getTransceivers) {
      this._pc.getTransceivers().forEach((transceiver) => {
        if (!transceiver.mid && transceiver.sender.track && !transceiver.requested) {
          transceiver.requested = true;
          this.addTransceiver(transceiver.sender.track.kind);
        }
      });
    }
  }
  _createAnswer() {
    if (this.destroyed) return;
    this._pc.createAnswer(this.answerOptions).then((answer) => {
      if (this.destroyed) return;
      if (!this.trickle && !this.allowHalfTrickle) answer.sdp = filterTrickle(answer.sdp);
      answer.sdp = this.sdpTransform(answer.sdp);
      const sendAnswer = () => {
        if (this.destroyed) return;
        const signal = this._pc.localDescription || answer;
        this._debug("signal");
        this.emit("signal", {
          type: signal.type,
          sdp: signal.sdp
        });
        if (!this.initiator) this._requestMissingTransceivers();
      };
      const onSuccess = () => {
        if (this.destroyed) return;
        if (this.trickle || this._iceComplete) sendAnswer();
        else this.once("_iceComplete", sendAnswer);
      };
      const onError = (err) => {
        this.destroy(errCode(err, "ERR_SET_LOCAL_DESCRIPTION"));
      };
      this._pc.setLocalDescription(answer).then(onSuccess).catch(onError);
    }).catch((err) => {
      this.destroy(errCode(err, "ERR_CREATE_ANSWER"));
    });
  }
  _onConnectionStateChange() {
    if (this.destroyed) return;
    if (this._pc.connectionState === "failed") {
      this.destroy(errCode(new Error("Connection failed."), "ERR_CONNECTION_FAILURE"));
    }
  }
  _onIceStateChange() {
    if (this.destroyed) return;
    const iceConnectionState = this._pc.iceConnectionState;
    const iceGatheringState = this._pc.iceGatheringState;
    this._debug(
      "iceStateChange (connection: %s) (gathering: %s)",
      iceConnectionState,
      iceGatheringState
    );
    this.emit("iceStateChange", iceConnectionState, iceGatheringState);
    if (iceConnectionState === "connected" || iceConnectionState === "completed") {
      this._pcReady = true;
      this._maybeReady();
    }
    if (iceConnectionState === "failed") {
      this.destroy(errCode(new Error("Ice connection failed."), "ERR_ICE_CONNECTION_FAILURE"));
    }
    if (iceConnectionState === "closed") {
      this.destroy(errCode(new Error("Ice connection closed."), "ERR_ICE_CONNECTION_CLOSED"));
    }
  }
  getStats(cb) {
    const flattenValues = (report) => {
      if (Object.prototype.toString.call(report.values) === "[object Array]") {
        report.values.forEach((value) => {
          Object.assign(report, value);
        });
      }
      return report;
    };
    if (this._pc.getStats.length === 0 || this._isReactNativeWebrtc) {
      this._pc.getStats().then((res) => {
        const reports = [];
        res.forEach((report) => {
          reports.push(flattenValues(report));
        });
        cb(null, reports);
      }, (err) => cb(err));
    } else if (this._pc.getStats.length > 0) {
      this._pc.getStats((res) => {
        if (this.destroyed) return;
        const reports = [];
        res.result().forEach((result) => {
          const report = {};
          result.names().forEach((name) => {
            report[name] = result.stat(name);
          });
          report.id = result.id;
          report.type = result.type;
          report.timestamp = result.timestamp;
          reports.push(flattenValues(report));
        });
        cb(null, reports);
      }, (err) => cb(err));
    } else {
      cb(null, []);
    }
  }
  _maybeReady() {
    this._debug("maybeReady pc %s channel %s", this._pcReady, this._channelReady);
    if (this._connected || this._connecting || !this._pcReady || !this._channelReady) return;
    this._connecting = true;
    const findCandidatePair = () => {
      if (this.destroyed) return;
      this.getStats((err, items) => {
        if (this.destroyed) return;
        if (err) items = [];
        const remoteCandidates = {};
        const localCandidates = {};
        const candidatePairs = {};
        let foundSelectedCandidatePair = false;
        items.forEach((item) => {
          if (item.type === "remotecandidate" || item.type === "remote-candidate") {
            remoteCandidates[item.id] = item;
          }
          if (item.type === "localcandidate" || item.type === "local-candidate") {
            localCandidates[item.id] = item;
          }
          if (item.type === "candidatepair" || item.type === "candidate-pair") {
            candidatePairs[item.id] = item;
          }
        });
        const setSelectedCandidatePair = (selectedCandidatePair) => {
          foundSelectedCandidatePair = true;
          let local = localCandidates[selectedCandidatePair.localCandidateId];
          if (local && (local.ip || local.address)) {
            this.localAddress = local.ip || local.address;
            this.localPort = Number(local.port);
          } else if (local && local.ipAddress) {
            this.localAddress = local.ipAddress;
            this.localPort = Number(local.portNumber);
          } else if (typeof selectedCandidatePair.googLocalAddress === "string") {
            local = selectedCandidatePair.googLocalAddress.split(":");
            this.localAddress = local[0];
            this.localPort = Number(local[1]);
          }
          if (this.localAddress) {
            this.localFamily = this.localAddress.includes(":") ? "IPv6" : "IPv4";
          }
          let remote = remoteCandidates[selectedCandidatePair.remoteCandidateId];
          if (remote && (remote.ip || remote.address)) {
            this.remoteAddress = remote.ip || remote.address;
            this.remotePort = Number(remote.port);
          } else if (remote && remote.ipAddress) {
            this.remoteAddress = remote.ipAddress;
            this.remotePort = Number(remote.portNumber);
          } else if (typeof selectedCandidatePair.googRemoteAddress === "string") {
            remote = selectedCandidatePair.googRemoteAddress.split(":");
            this.remoteAddress = remote[0];
            this.remotePort = Number(remote[1]);
          }
          if (this.remoteAddress) {
            this.remoteFamily = this.remoteAddress.includes(":") ? "IPv6" : "IPv4";
          }
          this._debug(
            "connect local: %s:%s remote: %s:%s",
            this.localAddress,
            this.localPort,
            this.remoteAddress,
            this.remotePort
          );
        };
        items.forEach((item) => {
          if (item.type === "transport" && item.selectedCandidatePairId) {
            setSelectedCandidatePair(candidatePairs[item.selectedCandidatePairId]);
          }
          if (item.type === "googCandidatePair" && item.googActiveConnection === "true" || (item.type === "candidatepair" || item.type === "candidate-pair") && item.selected) {
            setSelectedCandidatePair(item);
          }
        });
        if (!foundSelectedCandidatePair && (!Object.keys(candidatePairs).length || Object.keys(localCandidates).length)) {
          setTimeout(findCandidatePair, 100);
          return;
        } else {
          this._connecting = false;
          this._connected = true;
        }
        if (this._chunk) {
          try {
            this.send(this._chunk);
          } catch (err2) {
            return this.destroy(errCode(err2, "ERR_DATA_CHANNEL"));
          }
          this._chunk = null;
          this._debug('sent chunk from "write before connect"');
          const cb = this._cb;
          this._cb = null;
          cb(null);
        }
        if (typeof this._channel.bufferedAmountLowThreshold !== "number") {
          this._interval = setInterval(() => this._onInterval(), 150);
          if (this._interval.unref) this._interval.unref();
        }
        this._debug("connect");
        this.emit("connect");
      });
    };
    findCandidatePair();
  }
  _onInterval() {
    if (!this._cb || !this._channel || this._channel.bufferedAmount > MAX_BUFFERED_AMOUNT$1) {
      return;
    }
    this._onChannelBufferedAmountLow();
  }
  _onSignalingStateChange() {
    if (this.destroyed) return;
    if (this._pc.signalingState === "stable") {
      this._isNegotiating = false;
      this._debug("flushing sender queue", this._sendersAwaitingStable);
      this._sendersAwaitingStable.forEach((sender) => {
        this._pc.removeTrack(sender);
        this._queuedNegotiation = true;
      });
      this._sendersAwaitingStable = [];
      if (this._queuedNegotiation) {
        this._debug("flushing negotiation queue");
        this._queuedNegotiation = false;
        this._needsNegotiation();
      } else {
        this._debug("negotiated");
        this.emit("negotiated");
      }
    }
    this._debug("signalingStateChange %s", this._pc.signalingState);
    this.emit("signalingStateChange", this._pc.signalingState);
  }
  _onIceCandidate(event) {
    if (this.destroyed) return;
    if (event.candidate && this.trickle) {
      this.emit("signal", {
        type: "candidate",
        candidate: {
          candidate: event.candidate.candidate,
          sdpMLineIndex: event.candidate.sdpMLineIndex,
          sdpMid: event.candidate.sdpMid
        }
      });
    } else if (!event.candidate && !this._iceComplete) {
      this._iceComplete = true;
      this.emit("_iceComplete");
    }
    if (event.candidate) {
      this._startIceCompleteTimeout();
    }
  }
  _onChannelMessage(event) {
    if (this.destroyed) return;
    let data = event.data;
    if (data instanceof ArrayBuffer) data = Buffer2.from(data);
    this.push(data);
  }
  _onChannelBufferedAmountLow() {
    if (this.destroyed || !this._cb) return;
    this._debug("ending backpressure: bufferedAmount %d", this._channel.bufferedAmount);
    const cb = this._cb;
    this._cb = null;
    cb(null);
  }
  _onChannelOpen() {
    if (this._connected || this.destroyed) return;
    this._debug("on channel open");
    this._channelReady = true;
    this._maybeReady();
  }
  _onChannelClose() {
    if (this.destroyed) return;
    this._debug("on channel close");
    this.destroy();
  }
  _onTrack(event) {
    if (this.destroyed) return;
    event.streams.forEach((eventStream) => {
      this._debug("on track");
      this.emit("track", event.track, eventStream);
      this._remoteTracks.push({
        track: event.track,
        stream: eventStream
      });
      if (this._remoteStreams.some((remoteStream) => {
        return remoteStream.id === eventStream.id;
      })) return;
      this._remoteStreams.push(eventStream);
      queueMicrotask$3(() => {
        this._debug("on stream");
        this.emit("stream", eventStream);
      });
    });
  }
  _debug() {
    const args = [].slice.call(arguments);
    args[0] = "[" + this._id + "] " + args[0];
    debug$c.apply(null, args);
  }
};
Peer$2.WEBRTC_SUPPORT = !!getBrowserRTC2();
Peer$2.config = {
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
Peer$2.channelConfig = {};
var simplePeer = Peer$2;
const SimplePeer = /* @__PURE__ */ getDefaultExportFromCjs$1(simplePeer);
var common$2 = {};
const __viteBrowserExternal = {};
const __viteBrowserExternal$1 = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  default: __viteBrowserExternal
}, Symbol.toStringTag, { value: "Module" }));
const require$$1 = /* @__PURE__ */ getAugmentedNamespace(__viteBrowserExternal$1);
(function(exports) {
  exports.DEFAULT_ANNOUNCE_PEERS = 50;
  exports.MAX_ANNOUNCE_PEERS = 82;
  exports.binaryToHex = (str) => {
    if (typeof str !== "string") {
      str = String(str);
    }
    return Buffer$2.from(str, "binary").toString("hex");
  };
  exports.hexToBinary = (str) => {
    if (typeof str !== "string") {
      str = String(str);
    }
    return Buffer$2.from(str, "hex").toString("binary");
  };
  exports.parseUrl = (str) => {
    const url = new URL(str.replace(/^udp:/, "http:"));
    if (str.match(/^udp:/)) {
      Object.defineProperties(url, {
        href: { value: url.href.replace(/^http/, "udp") },
        protocol: { value: url.protocol.replace(/^http/, "udp") },
        origin: { value: url.origin.replace(/^http/, "udp") }
      });
    }
    return url;
  };
  const config2 = require$$1;
  Object.assign(exports, config2);
})(common$2);
var clone$1 = { exports: {} };
(function(module) {
  var clone2 = function() {
    function _instanceof(obj, type2) {
      return type2 != null && obj instanceof type2;
    }
    var nativeMap;
    try {
      nativeMap = Map;
    } catch (_) {
      nativeMap = function() {
      };
    }
    var nativeSet;
    try {
      nativeSet = Set;
    } catch (_) {
      nativeSet = function() {
      };
    }
    var nativePromise;
    try {
      nativePromise = Promise;
    } catch (_) {
      nativePromise = function() {
      };
    }
    function clone3(parent, circular, depth, prototype, includeNonEnumerable) {
      if (typeof circular === "object") {
        depth = circular.depth;
        prototype = circular.prototype;
        includeNonEnumerable = circular.includeNonEnumerable;
        circular = circular.circular;
      }
      var allParents = [];
      var allChildren = [];
      var useBuffer = typeof Buffer$2 != "undefined";
      if (typeof circular == "undefined")
        circular = true;
      if (typeof depth == "undefined")
        depth = Infinity;
      function _clone(parent2, depth2) {
        if (parent2 === null)
          return null;
        if (depth2 === 0)
          return parent2;
        var child;
        var proto;
        if (typeof parent2 != "object") {
          return parent2;
        }
        if (_instanceof(parent2, nativeMap)) {
          child = new nativeMap();
        } else if (_instanceof(parent2, nativeSet)) {
          child = new nativeSet();
        } else if (_instanceof(parent2, nativePromise)) {
          child = new nativePromise(function(resolve, reject) {
            parent2.then(function(value) {
              resolve(_clone(value, depth2 - 1));
            }, function(err) {
              reject(_clone(err, depth2 - 1));
            });
          });
        } else if (clone3.__isArray(parent2)) {
          child = [];
        } else if (clone3.__isRegExp(parent2)) {
          child = new RegExp(parent2.source, __getRegExpFlags(parent2));
          if (parent2.lastIndex) child.lastIndex = parent2.lastIndex;
        } else if (clone3.__isDate(parent2)) {
          child = new Date(parent2.getTime());
        } else if (useBuffer && Buffer$2.isBuffer(parent2)) {
          if (Buffer$2.allocUnsafe) {
            child = Buffer$2.allocUnsafe(parent2.length);
          } else {
            child = new Buffer$2(parent2.length);
          }
          parent2.copy(child);
          return child;
        } else if (_instanceof(parent2, Error)) {
          child = Object.create(parent2);
        } else {
          if (typeof prototype == "undefined") {
            proto = Object.getPrototypeOf(parent2);
            child = Object.create(proto);
          } else {
            child = Object.create(prototype);
            proto = prototype;
          }
        }
        if (circular) {
          var index = allParents.indexOf(parent2);
          if (index != -1) {
            return allChildren[index];
          }
          allParents.push(parent2);
          allChildren.push(child);
        }
        if (_instanceof(parent2, nativeMap)) {
          parent2.forEach(function(value, key) {
            var keyChild = _clone(key, depth2 - 1);
            var valueChild = _clone(value, depth2 - 1);
            child.set(keyChild, valueChild);
          });
        }
        if (_instanceof(parent2, nativeSet)) {
          parent2.forEach(function(value) {
            var entryChild = _clone(value, depth2 - 1);
            child.add(entryChild);
          });
        }
        for (var i in parent2) {
          var attrs;
          if (proto) {
            attrs = Object.getOwnPropertyDescriptor(proto, i);
          }
          if (attrs && attrs.set == null) {
            continue;
          }
          child[i] = _clone(parent2[i], depth2 - 1);
        }
        if (Object.getOwnPropertySymbols) {
          var symbols = Object.getOwnPropertySymbols(parent2);
          for (var i = 0; i < symbols.length; i++) {
            var symbol = symbols[i];
            var descriptor = Object.getOwnPropertyDescriptor(parent2, symbol);
            if (descriptor && !descriptor.enumerable && !includeNonEnumerable) {
              continue;
            }
            child[symbol] = _clone(parent2[symbol], depth2 - 1);
            if (!descriptor.enumerable) {
              Object.defineProperty(child, symbol, {
                enumerable: false
              });
            }
          }
        }
        if (includeNonEnumerable) {
          var allPropertyNames = Object.getOwnPropertyNames(parent2);
          for (var i = 0; i < allPropertyNames.length; i++) {
            var propertyName = allPropertyNames[i];
            var descriptor = Object.getOwnPropertyDescriptor(parent2, propertyName);
            if (descriptor && descriptor.enumerable) {
              continue;
            }
            child[propertyName] = _clone(parent2[propertyName], depth2 - 1);
            Object.defineProperty(child, propertyName, {
              enumerable: false
            });
          }
        }
        return child;
      }
      return _clone(parent, depth);
    }
    clone3.clonePrototype = function clonePrototype(parent) {
      if (parent === null)
        return null;
      var c = function() {
      };
      c.prototype = parent;
      return new c();
    };
    function __objToStr(o) {
      return Object.prototype.toString.call(o);
    }
    clone3.__objToStr = __objToStr;
    function __isDate(o) {
      return typeof o === "object" && __objToStr(o) === "[object Date]";
    }
    clone3.__isDate = __isDate;
    function __isArray(o) {
      return typeof o === "object" && __objToStr(o) === "[object Array]";
    }
    clone3.__isArray = __isArray;
    function __isRegExp(o) {
      return typeof o === "object" && __objToStr(o) === "[object RegExp]";
    }
    clone3.__isRegExp = __isRegExp;
    function __getRegExpFlags(re) {
      var flags = "";
      if (re.global) flags += "g";
      if (re.ignoreCase) flags += "i";
      if (re.multiline) flags += "m";
      return flags;
    }
    clone3.__getRegExpFlags = __getRegExpFlags;
    return clone3;
  }();
  if (module.exports) {
    module.exports = clone2;
  }
})(clone$1);
var cloneExports = clone$1.exports;
const debug$b = browserExports$1("simple-websocket");
const randombytes$1 = browserExports;
const stream = readableBrowserExports;
const queueMicrotask$2 = queueMicrotask_1;
const ws = require$$1;
const _WebSocket = typeof ws !== "function" ? WebSocket : ws;
const MAX_BUFFERED_AMOUNT = 64 * 1024;
let Socket$1 = class Socket extends stream.Duplex {
  constructor(opts = {}) {
    if (typeof opts === "string") {
      opts = { url: opts };
    }
    opts = Object.assign({
      allowHalfOpen: false
    }, opts);
    super(opts);
    if (opts.url == null && opts.socket == null) {
      throw new Error("Missing required `url` or `socket` option");
    }
    if (opts.url != null && opts.socket != null) {
      throw new Error("Must specify either `url` or `socket` option, not both");
    }
    this._id = randombytes$1(4).toString("hex").slice(0, 7);
    this._debug("new websocket: %o", opts);
    this.connected = false;
    this.destroyed = false;
    this._chunk = null;
    this._cb = null;
    this._interval = null;
    if (opts.socket) {
      this.url = opts.socket.url;
      this._ws = opts.socket;
      this.connected = opts.socket.readyState === _WebSocket.OPEN;
    } else {
      this.url = opts.url;
      try {
        if (typeof ws === "function") {
          this._ws = new _WebSocket(opts.url, null, {
            ...opts,
            encoding: void 0
            // encoding option breaks ws internals
          });
        } else {
          this._ws = new _WebSocket(opts.url);
        }
      } catch (err) {
        queueMicrotask$2(() => this.destroy(err));
        return;
      }
    }
    this._ws.binaryType = "arraybuffer";
    if (opts.socket && this.connected) {
      queueMicrotask$2(() => this._handleOpen());
    } else {
      this._ws.onopen = () => this._handleOpen();
    }
    this._ws.onmessage = (event) => this._handleMessage(event);
    this._ws.onclose = () => this._handleClose();
    this._ws.onerror = (err) => this._handleError(err);
    this._handleFinishBound = () => this._handleFinish();
    this.once("finish", this._handleFinishBound);
  }
  /**
   * Send text/binary data to the WebSocket server.
   * @param {TypedArrayView|ArrayBuffer|Buffer|string|Blob|Object} chunk
   */
  send(chunk) {
    this._ws.send(chunk);
  }
  // TODO: Delete this method once readable-stream is updated to contain a default
  // implementation of destroy() that automatically calls _destroy()
  // See: https://github.com/nodejs/readable-stream/issues/283
  destroy(err) {
    this._destroy(err, () => {
    });
  }
  _destroy(err, cb) {
    if (this.destroyed) return;
    this._debug("destroy (error: %s)", err && (err.message || err));
    this.readable = this.writable = false;
    if (!this._readableState.ended) this.push(null);
    if (!this._writableState.finished) this.end();
    this.connected = false;
    this.destroyed = true;
    clearInterval(this._interval);
    this._interval = null;
    this._chunk = null;
    this._cb = null;
    if (this._handleFinishBound) {
      this.removeListener("finish", this._handleFinishBound);
    }
    this._handleFinishBound = null;
    if (this._ws) {
      const ws2 = this._ws;
      const onClose = () => {
        ws2.onclose = null;
      };
      if (ws2.readyState === _WebSocket.CLOSED) {
        onClose();
      } else {
        try {
          ws2.onclose = onClose;
          ws2.close();
        } catch (err2) {
          onClose();
        }
      }
      ws2.onopen = null;
      ws2.onmessage = null;
      ws2.onerror = () => {
      };
    }
    this._ws = null;
    if (err) this.emit("error", err);
    this.emit("close");
    cb();
  }
  _read() {
  }
  _write(chunk, encoding, cb) {
    if (this.destroyed) return cb(new Error("cannot write after socket is destroyed"));
    if (this.connected) {
      try {
        this.send(chunk);
      } catch (err) {
        return this.destroy(err);
      }
      if (typeof ws !== "function" && this._ws.bufferedAmount > MAX_BUFFERED_AMOUNT) {
        this._debug("start backpressure: bufferedAmount %d", this._ws.bufferedAmount);
        this._cb = cb;
      } else {
        cb(null);
      }
    } else {
      this._debug("write before connect");
      this._chunk = chunk;
      this._cb = cb;
    }
  }
  _handleOpen() {
    if (this.connected || this.destroyed) return;
    this.connected = true;
    if (this._chunk) {
      try {
        this.send(this._chunk);
      } catch (err) {
        return this.destroy(err);
      }
      this._chunk = null;
      this._debug('sent chunk from "write before connect"');
      const cb = this._cb;
      this._cb = null;
      cb(null);
    }
    if (typeof ws !== "function") {
      this._interval = setInterval(() => this._onInterval(), 150);
      if (this._interval.unref) this._interval.unref();
    }
    this._debug("connect");
    this.emit("connect");
  }
  _handleMessage(event) {
    if (this.destroyed) return;
    let data = event.data;
    if (data instanceof ArrayBuffer) data = Buffer$2.from(data);
    this.push(data);
  }
  _handleClose() {
    if (this.destroyed) return;
    this._debug("on close");
    this.destroy();
  }
  _handleError(_) {
    this.destroy(new Error(`Error connecting to ${this.url}`));
  }
  // When stream finishes writing, close socket. Half open connections are not
  // supported.
  _handleFinish() {
    if (this.destroyed) return;
    const destroySoon = () => {
      setTimeout(() => this.destroy(), 1e3);
    };
    if (this.connected) {
      destroySoon();
    } else {
      this.once("connect", destroySoon);
    }
  }
  _onInterval() {
    if (!this._cb || !this._ws || this._ws.bufferedAmount > MAX_BUFFERED_AMOUNT) {
      return;
    }
    this._debug("ending backpressure: bufferedAmount %d", this._ws.bufferedAmount);
    const cb = this._cb;
    this._cb = null;
    cb(null);
  }
  _debug() {
    const args = [].slice.call(arguments);
    args[0] = "[" + this._id + "] " + args[0];
    debug$b.apply(null, args);
  }
};
Socket$1.WEBSOCKET_SUPPORT = !!_WebSocket;
var simpleWebsocket = Socket$1;
const EventEmitter$1 = eventsExports;
let Tracker$1 = class Tracker extends EventEmitter$1 {
  constructor(client2, announceUrl) {
    super();
    this.client = client2;
    this.announceUrl = announceUrl;
    this.interval = null;
    this.destroyed = false;
  }
  setInterval(intervalMs) {
    if (intervalMs == null) intervalMs = this.DEFAULT_ANNOUNCE_INTERVAL;
    clearInterval(this.interval);
    if (intervalMs) {
      this.interval = setInterval(() => {
        this.announce(this.client._defaultAnnounceOpts());
      }, intervalMs);
      if (this.interval.unref) this.interval.unref();
    }
  }
};
var tracker = Tracker$1;
const clone = cloneExports;
const debug$a = browserExports$1("bittorrent-tracker:websocket-tracker");
const Peer$1 = simplePeer;
const randombytes = browserExports;
const Socket2 = simpleWebsocket;
const Socks = require$$1;
const common$1 = common$2;
const Tracker2 = tracker;
const socketPool = {};
const RECONNECT_MINIMUM = 10 * 1e3;
const RECONNECT_MAXIMUM = 60 * 60 * 1e3;
const RECONNECT_VARIANCE = 5 * 60 * 1e3;
const OFFER_TIMEOUT = 50 * 1e3;
let WebSocketTracker$1 = class WebSocketTracker extends Tracker2 {
  constructor(client2, announceUrl) {
    super(client2, announceUrl);
    debug$a("new websocket tracker %s", announceUrl);
    this.peers = {};
    this.socket = null;
    this.reconnecting = false;
    this.retries = 0;
    this.reconnectTimer = null;
    this.expectingResponse = false;
    this._openSocket();
  }
  announce(opts) {
    if (this.destroyed || this.reconnecting) return;
    if (!this.socket.connected) {
      this.socket.once("connect", () => {
        this.announce(opts);
      });
      return;
    }
    const params = Object.assign({}, opts, {
      action: "announce",
      info_hash: this.client._infoHashBinary,
      peer_id: this.client._peerIdBinary
    });
    if (this._trackerId) params.trackerid = this._trackerId;
    if (opts.event === "stopped" || opts.event === "completed") {
      this._send(params);
    } else {
      const numwant = Math.min(opts.numwant, 5);
      this._generateOffers(numwant, (offers) => {
        params.numwant = numwant;
        params.offers = offers;
        this._send(params);
      });
    }
  }
  scrape(opts) {
    if (this.destroyed || this.reconnecting) return;
    if (!this.socket.connected) {
      this.socket.once("connect", () => {
        this.scrape(opts);
      });
      return;
    }
    const infoHashes = Array.isArray(opts.infoHash) && opts.infoHash.length > 0 ? opts.infoHash.map((infoHash) => infoHash.toString("binary")) : opts.infoHash && opts.infoHash.toString("binary") || this.client._infoHashBinary;
    const params = {
      action: "scrape",
      info_hash: infoHashes
    };
    this._send(params);
  }
  destroy(cb = noop) {
    if (this.destroyed) return cb(null);
    this.destroyed = true;
    clearInterval(this.interval);
    clearTimeout(this.reconnectTimer);
    for (const peerId in this.peers) {
      const peer = this.peers[peerId];
      clearTimeout(peer.trackerTimeout);
      peer.destroy();
    }
    this.peers = null;
    if (this.socket) {
      this.socket.removeListener("connect", this._onSocketConnectBound);
      this.socket.removeListener("data", this._onSocketDataBound);
      this.socket.removeListener("close", this._onSocketCloseBound);
      this.socket.removeListener("error", this._onSocketErrorBound);
      this.socket = null;
    }
    this._onSocketConnectBound = null;
    this._onSocketErrorBound = null;
    this._onSocketDataBound = null;
    this._onSocketCloseBound = null;
    if (socketPool[this.announceUrl]) {
      socketPool[this.announceUrl].consumers -= 1;
    }
    if (socketPool[this.announceUrl].consumers > 0) return cb();
    let socket = socketPool[this.announceUrl];
    delete socketPool[this.announceUrl];
    socket.on("error", noop);
    socket.once("close", cb);
    let timeout;
    if (!this.expectingResponse) return destroyCleanup();
    timeout = setTimeout(destroyCleanup, common$1.DESTROY_TIMEOUT);
    socket.once("data", destroyCleanup);
    function destroyCleanup() {
      if (timeout) {
        clearTimeout(timeout);
        timeout = null;
      }
      socket.removeListener("data", destroyCleanup);
      socket.destroy();
      socket = null;
    }
  }
  _openSocket() {
    this.destroyed = false;
    if (!this.peers) this.peers = {};
    this._onSocketConnectBound = () => {
      this._onSocketConnect();
    };
    this._onSocketErrorBound = (err) => {
      this._onSocketError(err);
    };
    this._onSocketDataBound = (data) => {
      this._onSocketData(data);
    };
    this._onSocketCloseBound = () => {
      this._onSocketClose();
    };
    this.socket = socketPool[this.announceUrl];
    if (this.socket) {
      socketPool[this.announceUrl].consumers += 1;
      if (this.socket.connected) {
        this._onSocketConnectBound();
      }
    } else {
      const parsedUrl = new URL(this.announceUrl);
      let agent;
      if (this.client._proxyOpts) {
        agent = parsedUrl.protocol === "wss:" ? this.client._proxyOpts.httpsAgent : this.client._proxyOpts.httpAgent;
        if (!agent && this.client._proxyOpts.socksProxy) {
          agent = new Socks.Agent(clone(this.client._proxyOpts.socksProxy), parsedUrl.protocol === "wss:");
        }
      }
      this.socket = socketPool[this.announceUrl] = new Socket2({ url: this.announceUrl, agent });
      this.socket.consumers = 1;
      this.socket.once("connect", this._onSocketConnectBound);
    }
    this.socket.on("data", this._onSocketDataBound);
    this.socket.once("close", this._onSocketCloseBound);
    this.socket.once("error", this._onSocketErrorBound);
  }
  _onSocketConnect() {
    if (this.destroyed) return;
    if (this.reconnecting) {
      this.reconnecting = false;
      this.retries = 0;
      this.announce(this.client._defaultAnnounceOpts());
    }
  }
  _onSocketData(data) {
    if (this.destroyed) return;
    this.expectingResponse = false;
    try {
      data = JSON.parse(data);
    } catch (err) {
      this.client.emit("warning", new Error("Invalid tracker response"));
      return;
    }
    if (data.action === "announce") {
      this._onAnnounceResponse(data);
    } else if (data.action === "scrape") {
      this._onScrapeResponse(data);
    } else {
      this._onSocketError(new Error(`invalid action in WS response: ${data.action}`));
    }
  }
  _onAnnounceResponse(data) {
    if (data.info_hash !== this.client._infoHashBinary) {
      debug$a(
        "ignoring websocket data from %s for %s (looking for %s: reused socket)",
        this.announceUrl,
        common$1.binaryToHex(data.info_hash),
        this.client.infoHash
      );
      return;
    }
    if (data.peer_id && data.peer_id === this.client._peerIdBinary) {
      return;
    }
    debug$a(
      "received %s from %s for %s",
      JSON.stringify(data),
      this.announceUrl,
      this.client.infoHash
    );
    const failure = data["failure reason"];
    if (failure) return this.client.emit("warning", new Error(failure));
    const warning = data["warning message"];
    if (warning) this.client.emit("warning", new Error(warning));
    const interval = data.interval || data["min interval"];
    if (interval) this.setInterval(interval * 1e3);
    const trackerId = data["tracker id"];
    if (trackerId) {
      this._trackerId = trackerId;
    }
    if (data.complete != null) {
      const response = Object.assign({}, data, {
        announce: this.announceUrl,
        infoHash: common$1.binaryToHex(data.info_hash)
      });
      this.client.emit("update", response);
    }
    let peer;
    if (data.offer && data.peer_id) {
      debug$a("creating peer (from remote offer)");
      peer = this._createPeer();
      peer.id = common$1.binaryToHex(data.peer_id);
      peer.once("signal", (answer) => {
        const params = {
          action: "announce",
          info_hash: this.client._infoHashBinary,
          peer_id: this.client._peerIdBinary,
          to_peer_id: data.peer_id,
          answer,
          offer_id: data.offer_id
        };
        if (this._trackerId) params.trackerid = this._trackerId;
        this._send(params);
      });
      this.client.emit("peer", peer);
      peer.signal(data.offer);
    }
    if (data.answer && data.peer_id) {
      const offerId = common$1.binaryToHex(data.offer_id);
      peer = this.peers[offerId];
      if (peer) {
        peer.id = common$1.binaryToHex(data.peer_id);
        this.client.emit("peer", peer);
        peer.signal(data.answer);
        clearTimeout(peer.trackerTimeout);
        peer.trackerTimeout = null;
        delete this.peers[offerId];
      } else {
        debug$a(`got unexpected answer: ${JSON.stringify(data.answer)}`);
      }
    }
  }
  _onScrapeResponse(data) {
    data = data.files || {};
    const keys = Object.keys(data);
    if (keys.length === 0) {
      this.client.emit("warning", new Error("invalid scrape response"));
      return;
    }
    keys.forEach((infoHash) => {
      const response = Object.assign(data[infoHash], {
        announce: this.announceUrl,
        infoHash: common$1.binaryToHex(infoHash)
      });
      this.client.emit("scrape", response);
    });
  }
  _onSocketClose() {
    if (this.destroyed) return;
    this.destroy();
    this._startReconnectTimer();
  }
  _onSocketError(err) {
    if (this.destroyed) return;
    this.destroy();
    this.client.emit("warning", err);
    this._startReconnectTimer();
  }
  _startReconnectTimer() {
    const ms2 = Math.floor(Math.random() * RECONNECT_VARIANCE) + Math.min(Math.pow(2, this.retries) * RECONNECT_MINIMUM, RECONNECT_MAXIMUM);
    this.reconnecting = true;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.retries++;
      this._openSocket();
    }, ms2);
    if (this.reconnectTimer.unref) this.reconnectTimer.unref();
    debug$a("reconnecting socket in %s ms", ms2);
  }
  _send(params) {
    if (this.destroyed) return;
    this.expectingResponse = true;
    const message = JSON.stringify(params);
    debug$a("send %s", message);
    this.socket.send(message);
  }
  _generateOffers(numwant, cb) {
    const self2 = this;
    const offers = [];
    debug$a("generating %s offers", numwant);
    for (let i = 0; i < numwant; ++i) {
      generateOffer();
    }
    checkDone();
    function generateOffer() {
      const offerId = randombytes(20).toString("hex");
      debug$a("creating peer (from _generateOffers)");
      const peer = self2.peers[offerId] = self2._createPeer({ initiator: true });
      peer.once("signal", (offer) => {
        offers.push({
          offer,
          offer_id: common$1.hexToBinary(offerId)
        });
        checkDone();
      });
      peer.trackerTimeout = setTimeout(() => {
        debug$a("tracker timeout: destroying peer");
        peer.trackerTimeout = null;
        delete self2.peers[offerId];
        peer.destroy();
      }, OFFER_TIMEOUT);
      if (peer.trackerTimeout.unref) peer.trackerTimeout.unref();
    }
    function checkDone() {
      if (offers.length === numwant) {
        debug$a("generated %s offers", numwant);
        cb(offers);
      }
    }
  }
  _createPeer(opts) {
    const self2 = this;
    opts = Object.assign({
      trickle: false,
      config: self2.client._rtcConfig,
      wrtc: self2.client._wrtc
    }, opts);
    const peer = new Peer$1(opts);
    peer.once("error", onError);
    peer.once("connect", onConnect);
    return peer;
    function onError(err) {
      self2.client.emit("warning", new Error(`Connection error: ${err.message}`));
      peer.destroy();
    }
    function onConnect() {
      peer.removeListener("error", onError);
      peer.removeListener("connect", onConnect);
    }
  }
};
WebSocketTracker$1.prototype.DEFAULT_ANNOUNCE_INTERVAL = 30 * 1e3;
WebSocketTracker$1._socketPool = socketPool;
function noop() {
}
var websocketTracker = WebSocketTracker$1;
const debug$9 = browserExports$1("bittorrent-tracker:client");
const EventEmitter = eventsExports;
const once2 = onceExports;
const parallel = runParallel_1;
const Peer2 = simplePeer;
const queueMicrotask$1 = queueMicrotask_1;
const common = common$2;
const HTTPTracker = require$$1;
const UDPTracker = require$$1;
const WebSocketTracker2 = websocketTracker;
let Client$2 = class Client extends EventEmitter {
  constructor(opts = {}) {
    super();
    if (!opts.peerId) throw new Error("Option `peerId` is required");
    if (!opts.infoHash) throw new Error("Option `infoHash` is required");
    if (!opts.announce) throw new Error("Option `announce` is required");
    if (!process$1.browser && !opts.port) throw new Error("Option `port` is required");
    this.peerId = typeof opts.peerId === "string" ? opts.peerId : opts.peerId.toString("hex");
    this._peerIdBuffer = Buffer$2.from(this.peerId, "hex");
    this._peerIdBinary = this._peerIdBuffer.toString("binary");
    this.infoHash = typeof opts.infoHash === "string" ? opts.infoHash.toLowerCase() : opts.infoHash.toString("hex");
    this._infoHashBuffer = Buffer$2.from(this.infoHash, "hex");
    this._infoHashBinary = this._infoHashBuffer.toString("binary");
    debug$9("new client %s", this.infoHash);
    this.destroyed = false;
    this._port = opts.port;
    this._getAnnounceOpts = opts.getAnnounceOpts;
    this._rtcConfig = opts.rtcConfig;
    this._userAgent = opts.userAgent;
    this._proxyOpts = opts.proxyOpts;
    this._wrtc = typeof opts.wrtc === "function" ? opts.wrtc() : opts.wrtc;
    let announce = typeof opts.announce === "string" ? [opts.announce] : opts.announce == null ? [] : opts.announce;
    announce = announce.map((announceUrl) => {
      announceUrl = announceUrl.toString();
      if (announceUrl[announceUrl.length - 1] === "/") {
        announceUrl = announceUrl.substring(0, announceUrl.length - 1);
      }
      return announceUrl;
    });
    announce = Array.from(new Set(announce));
    const webrtcSupport = this._wrtc !== false && (!!this._wrtc || Peer2.WEBRTC_SUPPORT);
    const nextTickWarn = (err) => {
      queueMicrotask$1(() => {
        this.emit("warning", err);
      });
    };
    this._trackers = announce.map((announceUrl) => {
      let parsedUrl;
      try {
        parsedUrl = common.parseUrl(announceUrl);
      } catch (err) {
        nextTickWarn(new Error(`Invalid tracker URL: ${announceUrl}`));
        return null;
      }
      const port = parsedUrl.port;
      if (port < 0 || port > 65535) {
        nextTickWarn(new Error(`Invalid tracker port: ${announceUrl}`));
        return null;
      }
      const protocol = parsedUrl.protocol;
      if ((protocol === "http:" || protocol === "https:") && typeof HTTPTracker === "function") {
        return new HTTPTracker(this, announceUrl);
      } else if (protocol === "udp:" && typeof UDPTracker === "function") {
        return new UDPTracker(this, announceUrl);
      } else if ((protocol === "ws:" || protocol === "wss:") && webrtcSupport) {
        if (protocol === "ws:" && typeof window !== "undefined" && window.location.protocol === "https:") {
          nextTickWarn(new Error(`Unsupported tracker protocol: ${announceUrl}`));
          return null;
        }
        return new WebSocketTracker2(this, announceUrl);
      } else {
        nextTickWarn(new Error(`Unsupported tracker protocol: ${announceUrl}`));
        return null;
      }
    }).filter(Boolean);
  }
  /**
   * Send a `start` announce to the trackers.
   * @param {Object} opts
   * @param {number=} opts.uploaded
   * @param {number=} opts.downloaded
   * @param {number=} opts.left (if not set, calculated automatically)
   */
  start(opts) {
    opts = this._defaultAnnounceOpts(opts);
    opts.event = "started";
    debug$9("send `start` %o", opts);
    this._announce(opts);
    this._trackers.forEach((tracker2) => {
      tracker2.setInterval();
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
  stop(opts) {
    opts = this._defaultAnnounceOpts(opts);
    opts.event = "stopped";
    debug$9("send `stop` %o", opts);
    this._announce(opts);
  }
  /**
   * Send a `complete` announce to the trackers.
   * @param {Object} opts
   * @param {number=} opts.uploaded
   * @param {number=} opts.downloaded
   * @param {number=} opts.numwant
   * @param {number=} opts.left (if not set, calculated automatically)
   */
  complete(opts) {
    if (!opts) opts = {};
    opts = this._defaultAnnounceOpts(opts);
    opts.event = "completed";
    debug$9("send `complete` %o", opts);
    this._announce(opts);
  }
  /**
   * Send a `update` announce to the trackers.
   * @param {Object} opts
   * @param {number=} opts.uploaded
   * @param {number=} opts.downloaded
   * @param {number=} opts.numwant
   * @param {number=} opts.left (if not set, calculated automatically)
   */
  update(opts) {
    opts = this._defaultAnnounceOpts(opts);
    if (opts.event) delete opts.event;
    debug$9("send `update` %o", opts);
    this._announce(opts);
  }
  _announce(opts) {
    this._trackers.forEach((tracker2) => {
      tracker2.announce(opts);
    });
  }
  /**
   * Send a scrape request to the trackers.
   * @param {Object} opts
   */
  scrape(opts) {
    debug$9("send `scrape`");
    if (!opts) opts = {};
    this._trackers.forEach((tracker2) => {
      tracker2.scrape(opts);
    });
  }
  setInterval(intervalMs) {
    debug$9("setInterval %d", intervalMs);
    this._trackers.forEach((tracker2) => {
      tracker2.setInterval(intervalMs);
    });
  }
  destroy(cb) {
    if (this.destroyed) return;
    this.destroyed = true;
    debug$9("destroy");
    const tasks = this._trackers.map((tracker2) => (cb2) => {
      tracker2.destroy(cb2);
    });
    parallel(tasks, cb);
    this._trackers = [];
    this._getAnnounceOpts = null;
  }
  _defaultAnnounceOpts(opts = {}) {
    if (opts.numwant == null) opts.numwant = common.DEFAULT_ANNOUNCE_PEERS;
    if (opts.uploaded == null) opts.uploaded = 0;
    if (opts.downloaded == null) opts.downloaded = 0;
    if (this._getAnnounceOpts) opts = Object.assign({}, opts, this._getAnnounceOpts());
    return opts;
  }
};
Client$2.scrape = (opts, cb) => {
  cb = once2(cb);
  if (!opts.infoHash) throw new Error("Option `infoHash` is required");
  if (!opts.announce) throw new Error("Option `announce` is required");
  const clientOpts = Object.assign({}, opts, {
    infoHash: Array.isArray(opts.infoHash) ? opts.infoHash[0] : opts.infoHash,
    peerId: Buffer$2.from("01234567890123456789"),
    // dummy value
    port: 6881
    // dummy value
  });
  const client2 = new Client$2(clientOpts);
  client2.once("error", cb);
  client2.once("warning", cb);
  let len = Array.isArray(opts.infoHash) ? opts.infoHash.length : 1;
  const results = {};
  client2.on("scrape", (data) => {
    len -= 1;
    results[data.infoHash] = data;
    if (len === 0) {
      client2.destroy();
      const keys = Object.keys(results);
      if (keys.length === 1) {
        cb(null, results[keys[0]]);
      } else {
        cb(null, results);
      }
    }
  });
  opts.infoHash = Array.isArray(opts.infoHash) ? opts.infoHash.map((infoHash) => Buffer$2.from(infoHash, "hex")) : Buffer$2.from(opts.infoHash, "hex");
  client2.scrape({ infoHash: opts.infoHash });
  return client2;
};
var client = Client$2;
/*! bittorrent-tracker. MIT License. WebTorrent LLC <https://webtorrent.io/opensource> */
const Client2 = client;
const Server = require$$1;
bittorrentTracker.exports = Client2;
bittorrentTracker.exports.Client = Client2;
bittorrentTracker.exports.Server = Server;
var bittorrentTrackerExports = bittorrentTracker.exports;
const Client$1 = /* @__PURE__ */ getDefaultExportFromCjs$1(bittorrentTrackerExports);
const debug$8 = createDebug("tracker");
const trackerError = (err) => {
  if (err instanceof PeerlinkError) return err;
  const e = new PeerlinkError("TRACKER_FAILED", err && err.message ? err.message : String(err));
  e.cause = err;
  return e;
};
function createTrackerClient(core, infoHashHex, peerIdHex, swarm) {
  const client2 = new Client$1({
    infoHash: infoHashHex,
    peerId: peerIdHex,
    announce: core.opts.trackers,
    wrtc: core.opts.wrtc,
    rtcConfig: core.opts.rtcConfig,
    port: 6881,
    // Lido a cada anúncio (inclusive os do intervalo do tracker): decide
    // quantas ofertas WebRTC gerar (ver Swarm.offersWanted).
    getAnnounceOpts: () => swarm.announceOpts()
  });
  const sockets = core._trackerSockets;
  if (sockets) sockets.attach(client2, swarm);
  attachTrackerEvents(core, client2, swarm);
  const destroy2 = client2.destroy;
  client2.destroy = function(...args) {
    try {
      return destroy2.apply(this, args);
    } finally {
      if (sockets) sockets.release(client2);
    }
  };
  client2.start();
  return client2;
}
function attachTrackerEvents(core, client2, swarm = core._room) {
  client2.on("error", (err) => {
    debug$8("erro: %s", err && err.message);
    core.emit("error", trackerError(err));
  });
  client2.on("warning", (err) => {
    debug$8("aviso: %s", err && err.message);
    core.emit("trackerwarning", trackerError(err));
  });
  const connected = /* @__PURE__ */ new Set();
  const isRoom = !swarm || swarm.mode === "room";
  client2.on("update", (data) => {
    if (!data || !data.announce) return;
    debug$8("update de %s: %d seeders, %d leechers", data.announce, data.complete, data.incomplete);
    if (swarm) swarm.recordCount(data.announce, data.complete, data.incomplete);
    if (!isRoom) return;
    if (connected.has(data.announce)) return;
    connected.add(data.announce);
    core.emit("trackerconnect", data.announce);
  });
  client2.on("trackerdisconnect", (url) => {
    if (!connected.delete(url)) return;
    debug$8("desconectado de %s", url);
    core.emit("trackerdisconnect", url);
  });
  if (isRoom && typeof client2.destroy === "function") {
    const destroy2 = client2.destroy;
    client2.destroy = function(...args) {
      const urls = [...connected];
      connected.clear();
      for (const url of urls) core.emit("trackerdisconnect", url);
      return destroy2.apply(this, args);
    };
  }
  client2.on("peer", (webrtcPeer) => {
    const dialing = !!swarm && swarm.mode === "dial";
    if (dialing && !webrtcPeer.initiator) {
      debug$8("oferta de %s no endereço discado, descartando", shortId(webrtcPeer.id));
      webrtcPeer.destroy();
      return;
    }
    const existing = webrtcPeer.id && core.peers.get(webrtcPeer.id);
    if (existing && existing.isAlive() && !dialing) {
      if (swarm && existing._swarm !== swarm) swarm.noteMember(webrtcPeer.id);
      debug$8("peer %s já conectado, descartando oferta", shortId(webrtcPeer.id));
      webrtcPeer.destroy();
      return;
    }
    debug$8("novo peer %s", shortId(webrtcPeer.id));
    new core.PeerHandle(core, webrtcPeer, swarm);
  });
}
const debug$7 = createDebug("swarm");
const ANNOUNCE_MIN_DELAY = 2e3;
const ANNOUNCE_MAX_DELAY = 3e4;
const MAX_OFFERS = 5;
const REANNOUNCE_DELAY = 3e3;
const DIAL_OFFER_RETRY = 1e4;
class Swarm {
  // secret: string, null, ou uma função que o devolve (a sala lê o opts.secret
  // atual). Autentica as conexões que chegam por este swarm (HELLO/AUTH).
  constructor(core, { mode = "room", secret = null } = {}) {
    this.core = core;
    this.mode = mode;
    this._secret = secret;
    this.infoHash = null;
    this.client = null;
    this.counts = /* @__PURE__ */ new Map();
    this.announceTimer = null;
    this.announceDelay = ANNOUNCE_MIN_DELAY;
    this.reannounceTimer = null;
    this.forceOffers = false;
    this._offeredAt = -Infinity;
    this._offerTimer = null;
    this.members = /* @__PURE__ */ new Set();
  }
  noteMember(id) {
    if (this.mode === "room" && id) this.members.add(id);
  }
  get secret() {
    const s = typeof this._secret === "function" ? this._secret() : this._secret;
    return s || null;
  }
  // Peers conectados que chegaram por este swarm. Conexões sem swarm (ex.:
  // criadas à mão nos testes) contam para a sala.
  connectedCount() {
    let n = 0;
    for (const peer of this.core.peers.values()) {
      const sw = peer && peer._swarm;
      if (sw === this || !sw && this.mode === "room" || this.members.has(peer.id)) n++;
    }
    return n;
  }
  // Entra no swarm `infoHash` com um cliente de tracker novo (substituindo o
  // anterior, se houver) e começa os anúncios. Retorna o cliente.
  start(infoHash) {
    this.stop();
    this.infoHash = infoHash;
    this._offeredAt = -Infinity;
    debug$7("start (%s): infoHash %s", this.mode, infoHash.slice(0, 8));
    this.client = createTrackerClient(this.core, infoHash, this.core.id, this);
    this.kickAnnounce();
    return this.client;
  }
  // Sai do swarm: avisa o tracker, para os anúncios e esquece as contagens.
  stop() {
    clearTimeout(this.announceTimer);
    this.announceTimer = null;
    clearTimeout(this.reannounceTimer);
    this.reannounceTimer = null;
    clearTimeout(this._offerTimer);
    this._offerTimer = null;
    if (this.client) {
      try {
        if (typeof this.client.stop === "function") this.client.stop();
      } catch (e) {
      }
      try {
        this.client.destroy();
      } catch (e) {
      }
      this.client = null;
    }
    this.counts.clear();
    this.members.clear();
  }
  _active() {
    return !!this.client && !this.core.destroyed;
  }
  // (Re)inicia o backoff de anúncios. Só agenda enquanto não houver peers.
  kickAnnounce() {
    this.announceDelay = ANNOUNCE_MIN_DELAY;
    clearTimeout(this.announceTimer);
    this.announceTimer = null;
    this._scheduleAnnounce();
  }
  _scheduleAnnounce() {
    if (this.mode === "listen") return;
    if (!this._active() || this.connectedCount() > 0) return;
    const delay = this.announceDelay;
    this.announceTimer = unrefTimer(setTimeout(() => {
      this.announceTimer = null;
      if (!this._active() || this.connectedCount() > 0) return;
      debug$7("announce (sem peers), próximo em até %d ms", Math.min(delay * 2, ANNOUNCE_MAX_DELAY));
      try {
        this.client.update();
      } catch (e) {
      }
      if (delay >= ANNOUNCE_MAX_DELAY) return;
      this.announceDelay = Math.min(delay * 2, ANNOUNCE_MAX_DELAY);
      this._scheduleAnnounce();
    }, delay));
  }
  // Um peer deste swarm foi removido.
  onPeerRemoved() {
    if (!this._active() || this.mode === "listen") return;
    if (this.connectedCount() === 0) {
      clearTimeout(this.reannounceTimer);
      this.reannounceTimer = null;
      this.kickAnnounce();
      return;
    }
    if (this.reannounceTimer) return;
    this.reannounceTimer = unrefTimer(setTimeout(() => {
      this.reannounceTimer = null;
      if (!this._active()) return;
      debug$7("peer perdido, re-anunciando");
      try {
        this.client.update();
      } catch (e) {
      }
    }, REANNOUNCE_DELAY));
  }
  // Resposta de anúncio de um tracker: guarda quantos OUTROS peers há no swarm
  // (o tracker conta o próprio anunciante). Trackers sem contagem ficam desconhecidos.
  recordCount(announceUrl, complete, incomplete) {
    if (!Number.isFinite(complete) && !Number.isFinite(incomplete)) return;
    const n = (Number.isFinite(complete) ? complete : 0) + (Number.isFinite(incomplete) ? incomplete : 0);
    this.counts.set(announceUrl, Math.max(0, n - 1));
    if (this.mode === "dial") this._maybeOffer();
  }
  // dial: a resposta ao anúncio mostrou alguém no endereço (quem escuta).
  // Oferta já, sem esperar o próximo anúncio do backoff. Agendado para fora do
  // evento do tracker (que ainda está tratando a resposta).
  _maybeOffer() {
    if (this._offerTimer || !this._active() || this._dialOffersAllowed() === 0) return;
    this._offerTimer = unrefTimer(setTimeout(() => {
      this._offerTimer = null;
      if (!this._active()) return;
      try {
        this.client.update();
      } catch (e) {
      }
    }, 0));
  }
  // dial: quantas ofertas caberiam agora, sem registrar a rodada.
  //   - já conectado por aqui, ou ainda sem contagem (o primeiro anúncio é uma
  //     sondagem): nenhuma;
  //   - ninguém no endereço: nenhuma (quem escuta pode ainda não ter chegado);
  //   - senão, uma por peer no endereço (até MAX_OFFERS), no máximo uma rodada
  //     a cada DIAL_OFFER_RETRY.
  _dialOffersAllowed() {
    if (this.connectedCount() > 0 || this.counts.size === 0) return 0;
    const others = Math.max(...this.counts.values());
    if (others === 0) return 0;
    if (Date.now() - this._offeredAt < DIAL_OFFER_RETRY) return 0;
    return Math.min(MAX_OFFERS, others);
  }
  _dialOffers() {
    const n = this._dialOffersAllowed();
    if (n > 0) this._offeredAt = Date.now();
    return n;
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
    if (this.forceOffers) return MAX_OFFERS;
    const { targetPeers, offersWhenConnected } = this.core.opts;
    const connected = this.connectedCount();
    if (connected >= targetPeers) return 0;
    const cap = connected > 0 ? offersWhenConnected : MAX_OFFERS;
    if (this.counts.size === 0) return cap;
    const others = Math.max(...this.counts.values());
    return Math.max(0, Math.min(cap, others - connected));
  }
  announceOpts() {
    const numwant = this.offersWanted();
    debug$7("anúncio (%s) com %d oferta(s) por tracker (%d peers)", this.mode, numwant, this.connectedCount());
    return { numwant };
  }
  // Anuncia agora. force: com o máximo de ofertas, ignorando targetPeers e a
  // contagem (o cliente lê as opções de forma síncrona dentro de update()).
  update({ force = false } = {}) {
    if (!this.client) return;
    this.forceOffers = force;
    try {
      this.client.update();
    } finally {
      this.forceOffers = false;
    }
  }
}
const DIRECT_CONTEXT = "peerlink-direct|";
const DEFAULT_ADDRESS_PERIOD = 24 * 60 * 60 * 1e3;
const DEFAULT_ADDRESS_SKEW = 15 * 60 * 1e3;
const epochOf = (timeMs, period) => Math.floor(timeMs / period);
async function directInfoHash(cryptoAdapter2, secret, epoch) {
  return (await cryptoAdapter2.hmacSha256(secret, DIRECT_CONTEXT + epoch)).slice(0, 40);
}
function listenEpochs(timeMs, period, skew) {
  const e = epochOf(timeMs, period);
  const epochs = [e];
  if (timeMs - e * period < skew) epochs.unshift(e - 1);
  if ((e + 1) * period - timeMs <= skew) epochs.push(e + 1);
  return epochs;
}
function nextListenChange(timeMs, period, skew) {
  const e = epochOf(timeMs, period);
  const candidates = [e * period + skew, (e + 1) * period - skew, (e + 1) * period + skew];
  return Math.min(...candidates.filter((t) => t > timeMs));
}
const generateSecret = (randomBytes2 = null) => randomHex(32, randomBytes2);
const debug$6 = createDebug("dial");
const DEFAULT_DIAL_TIMEOUT = 3e4;
class DialAttempt {
  constructor(core, { secret, expectId = null, onEnd = null }) {
    this.core = core;
    this.secret = secret;
    this.expectId = expectId;
    this._onEnd = onEnd;
    this.waiters = /* @__PURE__ */ new Set();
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
    const swarm = new Swarm(this.core, { mode: "dial", secret: this.secret });
    swarm.acceptPeer = (peer) => this._accept(peer);
    swarm.onPeerConnect = (peer) => this._finish(peer);
    swarm.onDuplicate = (peer) => {
      if (this._matches(peer)) this._finish(peer);
    };
    this.swarm = swarm;
    debug$6("discando (época %d)%s", epoch, this.expectId ? " para " + shortId(this.expectId) : "");
    swarm.start(infoHash);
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
    debug$6("respondeu %s, esperado %s: descartando", shortId(peer.id), shortId(this.expectId));
    return false;
  }
  _finish(peer) {
    if (this.done) return;
    debug$6("conectado a %s", shortId(peer.id));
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
        if (this.waiters.size === 0) this._settle(() => {
        });
      };
      if (Number.isFinite(timeout)) {
        w.timer = unrefTimer(setTimeout(() => leave(new PeerlinkError("TIMEOUT", "Dial timed out")), timeout));
      }
      if (signal) {
        w.onAbort = () => leave(new PeerlinkError("ABORTED", "Dial aborted"));
        signal.addEventListener("abort", w.onAbort, { once: true });
      }
      this.waiters.add(w);
    });
  }
  _release(w) {
    clearTimeout(w.timer);
    if (w.signal && w.onAbort) w.signal.removeEventListener("abort", w.onAbort);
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
const debug$5 = createDebug("tracker");
const DEFAULT_TRACKER_RECONNECT = Object.freeze({ min: 1e3, max: 3e4, timeout: 15e3 });
function reconnectDelay(retries, min2, max2, rand = Math.random) {
  const base = Math.min(max2, min2 * 2 ** Math.min(retries, 30));
  return Math.max(1, Math.round(base * (0.5 + rand() * 0.5)));
}
const REQUIRED = [
  "_startReconnectTimer",
  "_openSocket",
  "_onSocketConnect",
  "_onSocketClose",
  "_onSocketError",
  "_onSocketData",
  "_send",
  "destroy"
];
const isWebSocketTracker = (t) => !!t && typeof t.announceUrl === "string" && /^wss?:/i.test(t.announceUrl);
const hasInternals = (t) => REQUIRED.every((k) => typeof t[k] === "function") && "reconnecting" in t;
const isOffline = () => typeof navigator !== "undefined" && !!navigator && navigator.onLine === false;
const isWaiting = (t) => t.reconnecting && t.destroyed && !t._peerlink.released;
const byUrl = /* @__PURE__ */ new Map();
function reopen(t, retries = 0) {
  clearTimeout(t.reconnectTimer);
  t.reconnectTimer = null;
  t.retries = retries;
  t._openSocket();
}
function clearProbe(state2) {
  clearTimeout(state2.probe);
  state2.probe = null;
}
function unwatch(state2) {
  if (state2.watched) {
    try {
      state2.watched.removeListener("connect", state2.onWatchedConnect);
    } catch (e) {
    }
  }
  state2.watched = null;
  state2.onWatchedConnect = null;
}
const TRACKER_ANNOUNCE_INTERVAL = 12e4;
const WAKE_MIN_INTERVAL = 6e4;
const awake = /* @__PURE__ */ new Set();
let globalListening = false;
let lastWake = -Infinity;
const onGlobalOnline = () => wakeAll("online");
const onGlobalVisibility = () => {
  if (globalThis.document && globalThis.document.visibilityState === "visible") wakeAll("visible");
};
function syncGlobalListeners() {
  const want = awake.size > 0;
  if (want === globalListening) return;
  const g2 = globalThis;
  const doc = g2.document;
  if (want) {
    if (typeof g2.addEventListener === "function") g2.addEventListener("online", onGlobalOnline);
    if (doc && typeof doc.addEventListener === "function") doc.addEventListener("visibilitychange", onGlobalVisibility);
  } else {
    if (typeof g2.removeEventListener === "function") g2.removeEventListener("online", onGlobalOnline);
    if (doc && typeof doc.removeEventListener === "function") doc.removeEventListener("visibilitychange", onGlobalVisibility);
  }
  globalListening = want;
}
function probeUrl(url, now2) {
  const set = byUrl.get(url);
  if (!set) return false;
  let lastData = 0;
  let pick = null;
  for (const t of set) {
    const state2 = t._peerlink;
    if (state2.released || t.destroyed || t.reconnecting || !t.socket || !t.socket.connected) continue;
    const owner = state2.owner;
    if (!owner || owner.core.destroyed || owner.core.paused) continue;
    lastData = Math.max(lastData, state2.lastData);
    if (!pick && !state2.probe) pick = t;
  }
  if (!pick) return false;
  const { timeout } = pick._peerlink.owner.config;
  if (!timeout || now2 - lastData <= TRACKER_ANNOUNCE_INTERVAL + timeout) return false;
  debug$5("%s calado há %d ms: anúncio de teste", url, now2 - lastData);
  try {
    pick.announce({ ...pick.client._defaultAnnounceOpts(), numwant: 0 });
  } catch (e) {
    return false;
  }
  return true;
}
function otherOnSocket(t, socket) {
  for (const o of byUrl.get(t.announceUrl) || []) {
    const st = o._peerlink;
    if (o === t || st.released || o.destroyed || o.reconnecting || o.socket !== socket) continue;
    if (!st.owner || st.owner.core.destroyed || st.owner.core.paused) continue;
    if (typeof o.announce !== "function" || !o.client || typeof o.client._defaultAnnounceOpts !== "function") continue;
    return o;
  }
  return null;
}
function wakeAll(why) {
  const now2 = Date.now();
  if (why !== "online" && now2 - lastWake < WAKE_MIN_INTERVAL) {
    debug$5("%s: último wake há %d ms, ignorado", why, now2 - lastWake);
    return;
  }
  lastWake = now2;
  let reopened = 0;
  for (const inst of [...awake]) {
    if (inst.core.destroyed || inst.core.paused) continue;
    for (const t of [...inst.trackers]) {
      if (isWaiting(t)) {
        reopen(t, t.retries);
        reopened++;
      }
    }
  }
  let probed = 0;
  for (const url of [...byUrl.keys()]) if (probeUrl(url, now2)) probed++;
  debug$5("%s: %d tracker(s) caído(s) religado(s), %d URL(s) testada(s)", why, reopened, probed);
}
class TrackerSockets {
  constructor(core) {
    this.core = core;
    this.trackers = /* @__PURE__ */ new Set();
    this._listening = false;
  }
  get config() {
    return this.core.opts.trackerReconnect || DEFAULT_TRACKER_RECONNECT;
  }
  // Liga os trackers WebSocket de um cliente recém-criado (antes de start()).
  attach(client2, swarm) {
    const list = client2 && Array.isArray(client2._trackers) ? client2._trackers : [];
    for (const t of list) {
      if (!isWebSocketTracker(t) || t._peerlink) continue;
      if (!hasInternals(t)) {
        debug$5("internos do bittorrent-tracker mudaram: %s fica com a reconexão original", t.announceUrl);
        continue;
      }
      this._patch(t, client2, swarm);
    }
    this._syncListeners();
  }
  // O cliente foi destruído: desliga os trackers dele. Também corrige o
  // destroy() do bittorrent-tracker, que não limpa o timer de reconexão de um
  // tracker caído (ele reabriria o socket de um swarm que já saiu).
  release(client2) {
    for (const t of [...this.trackers]) {
      const state2 = t._peerlink;
      if (state2.client !== client2) continue;
      state2.released = true;
      clearTimeout(t.reconnectTimer);
      t.reconnectTimer = null;
      clearProbe(state2);
      unwatch(state2);
      this.trackers.delete(t);
      const set = byUrl.get(t.announceUrl);
      if (set) {
        set.delete(t);
        if (set.size === 0) byUrl.delete(t.announceUrl);
      }
    }
    this._syncListeners();
  }
  releaseAll() {
    for (const t of [...this.trackers]) this.release(t._peerlink.client);
    this._syncListeners();
  }
  // reconnect() do app (não o wake automático, ver wakeAll): religa agora os
  // trackers caídos (zerando o backoff) e anuncia nos swarms. Os conectados
  // não são tocados; o anúncio serve de sonda para eles (sem resposta em
  // trackerReconnect.timeout, o socket é reciclado).
  reconnect() {
    const core = this.core;
    if (core.destroyed || core.paused) return;
    const swarms = /* @__PURE__ */ new Set();
    let reopened = 0;
    for (const t of [...this.trackers]) {
      const state2 = t._peerlink;
      if (state2.released) continue;
      if (state2.swarm) swarms.add(state2.swarm);
      if (isWaiting(t)) {
        reopen(t);
        reopened++;
      }
    }
    debug$5("reconnect(): %d tracker(s) caído(s) religado(s)", reopened);
    for (const swarm of swarms) {
      if (typeof swarm._active === "function" && !swarm._active()) continue;
      if (this._hasSilentTracker(swarm)) {
        try {
          swarm.client.update();
        } catch (e) {
        }
      }
      if (typeof swarm.kickAnnounce === "function") swarm.kickAnnounce();
    }
  }
  _hasSilentTracker(swarm) {
    const { timeout } = this.config;
    const now2 = Date.now();
    for (const t of this.trackers) {
      const state2 = t._peerlink;
      if (state2.swarm !== swarm || t.destroyed || t.reconnecting || !t.socket || !t.socket.connected) continue;
      if (!timeout || now2 - state2.lastData > timeout) return true;
    }
    return false;
  }
  // Participa do wake do processo (online/visibilitychange) só enquanto há
  // trackers ligados: pausada ou destruída a instância não tem nenhum e sai;
  // a última a sair remove os listeners.
  _syncListeners() {
    const want = this.trackers.size > 0 && !this.core.destroyed && !this.core.paused;
    if (want === this._listening) return;
    if (want) awake.add(this);
    else awake.delete(this);
    this._listening = want;
    syncGlobalListeners();
  }
  _patch(t, client2, swarm) {
    const self2 = this;
    const url = t.announceUrl;
    const state2 = {
      owner: this,
      client: client2,
      swarm: swarm || null,
      released: false,
      probe: null,
      // timer: anúncio enviado e ainda sem resposta
      lastData: Date.now(),
      // última mensagem recebida do tracker
      connectedSocket: null,
      // socket em que _onSocketConnect já rodou
      minInterval: 0,
      // 'min interval' do tracker (ms), se ele mandou
      lastAnnounce: 0,
      // último anúncio comum enviado...
      announcedOn: null,
      // ...e em que socket
      watched: null,
      // socket do pool reaproveitado ainda conectando
      onWatchedConnect: null
    };
    t._peerlink = state2;
    this.trackers.add(t);
    if (!byUrl.has(url)) byUrl.set(url, /* @__PURE__ */ new Set());
    byUrl.get(url).add(t);
    const orig = {
      open: t._openSocket,
      connect: t._onSocketConnect,
      close: t._onSocketClose,
      error: t._onSocketError,
      data: t._onSocketData,
      send: t._send
    };
    t._startReconnectTimer = function() {
      this.reconnecting = true;
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
      if (state2.released) return;
      const { min: min2, max: max2 } = self2.config;
      const delay = reconnectDelay(this.retries, min2, max2);
      debug$5("reconectando a %s em %d ms (tentativa %d)", url, delay, this.retries + 1);
      this.reconnectTimer = unrefTimer(setTimeout(() => {
        this.reconnectTimer = null;
        if (state2.released || !isWaiting(this)) return;
        this.retries++;
        if (isOffline()) {
          this._startReconnectTimer();
          return;
        }
        this._openSocket();
      }, delay));
    };
    t._openSocket = function() {
      unwatch(state2);
      orig.open.call(this);
      const s = this.socket;
      if (!s || s.connected || state2.released) return;
      state2.watched = s;
      state2.onWatchedConnect = () => {
        state2.watched = null;
        state2.onWatchedConnect = null;
        if (!this.destroyed && this.socket === s && state2.connectedSocket !== s) this._onSocketConnect();
      };
      s.once("connect", state2.onWatchedConnect);
    };
    if (typeof t.announce === "function" && typeof t._onAnnounceResponse === "function") {
      const origAnnounce = t.announce;
      const origResponse = t._onAnnounceResponse;
      t._onAnnounceResponse = function(data) {
        const mi = data && data["min interval"];
        if (typeof mi === "number" && mi > 0 && this.client && data.info_hash === this.client._infoHashBinary) {
          state2.minInterval = Math.min(mi * 1e3, 36e5);
        }
        return origResponse.call(this, data);
      };
      t.announce = function(opts) {
        const special = opts && (opts.event === "stopped" || opts.event === "completed") || !this.socket || !this.socket.connected;
        const now2 = Date.now();
        if (!special && state2.minInterval && state2.announcedOn === this.socket && now2 - state2.lastAnnounce < state2.minInterval) {
          debug$5("%s: anúncio adiado (min interval de %d ms)", url, state2.minInterval);
          return;
        }
        if (!special) {
          state2.lastAnnounce = now2;
          state2.announcedOn = this.socket;
        }
        return origAnnounce.call(this, opts);
      };
    }
    t._onSocketConnect = function() {
      if (this.destroyed || state2.connectedSocket === this.socket) return;
      state2.connectedSocket = this.socket;
      state2.lastData = Date.now();
      const wasDown = this.reconnecting;
      const retries = this.retries;
      orig.connect.call(this);
      if (wasDown) this.retries = retries;
      if (!wasDown || state2.released) return;
      debug$5("reconectado a %s", url);
      for (const other of [...byUrl.get(url) || []]) {
        if (other !== this && isWaiting(other)) reopen(other, Math.max(other.retries, this.retries));
      }
      if (state2.swarm && typeof state2.swarm.kickAnnounce === "function") state2.swarm.kickAnnounce();
    };
    const down = (fn2) => function(...args) {
      const wasUp = !this.destroyed && !state2.released;
      clearProbe(state2);
      unwatch(state2);
      state2.connectedSocket = null;
      const r = fn2.apply(this, args);
      if (wasUp) client2.emit("trackerdisconnect", url);
      return r;
    };
    t._onSocketClose = down(orig.close);
    t._onSocketError = down(orig.error);
    t._onSocketData = function(data) {
      clearProbe(state2);
      state2.lastData = Date.now();
      if (!this.destroyed) this.retries = 0;
      return orig.data.call(this, data);
    };
    t._send = function(params) {
      orig.send.call(this, params);
      const { timeout } = self2.config;
      if (!timeout || this.destroyed || state2.released || state2.probe || !params || params.action !== "announce" || params.answer || params.event === "stopped" || params.event === "completed") return;
      const s = this.socket;
      const gone = () => state2.released || this.destroyed || this.socket !== s || !s;
      const kill = () => {
        debug$5("%s não respondeu em %d ms: fechando o socket", url, timeout);
        client2.emit("warning", new Error(`Tracker did not respond in ${timeout} ms: ${url}`));
        try {
          s.destroy();
        } catch (e) {
        }
      };
      state2.probe = unrefTimer(setTimeout(() => {
        state2.probe = null;
        if (gone()) return;
        const other = otherOnSocket(this, s);
        if (!other) return kill();
        debug$5("%s não respondeu a este swarm em %d ms: confirmando o socket por outro swarm", url, timeout);
        state2.probe = unrefTimer(setTimeout(() => {
          state2.probe = null;
          if (!gone()) kill();
        }, timeout));
        try {
          other.announce({ ...other.client._defaultAnnounceOpts(), numwant: 0 });
        } catch (e) {
        }
      }, timeout));
    };
  }
}
const RELAY_PROTOCOL_VERSION = 1;
const FRAME = { PUB: 1, TO: 2, SIGNAL: 3 };
const FRAME_NAMES = { [FRAME.PUB]: "pub", [FRAME.TO]: "to", [FRAME.SIGNAL]: "signal" };
const ID_BYTES = 20;
const TOPIC_BYTES = 16;
const ROOM_TOPIC = "";
const TS_BYTES = 8;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const TEXT_HEADER_BYTES = ID_BYTES + TS_BYTES + TOPIC_BYTES + 1;
const FORMAT = { STRING: 0, JSON: 1, BYTES: 2 };
const FORMAT_NAMES = { [FORMAT.STRING]: "string", [FORMAT.JSON]: "json", [FORMAT.BYTES]: "bytes" };
const MAX_MESSAGE_SIZE = 15 * 1024;
const HEX_RE = /^[0-9a-f]*$/;
const isHexId = (s, bytes) => typeof s === "string" && s.length === bytes * 2 && HEX_RE.test(s);
function hexToBytes(hex) {
  if (typeof hex !== "string" || hex.length % 2 !== 0 || !HEX_RE.test(hex)) {
    throw new TypeError("Invalid hex string");
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
function bytesToHex$1(u8) {
  let s = "";
  for (let i = 0; i < u8.length; i++) s += u8[i].toString(16).padStart(2, "0");
  return s;
}
const malformed = (msg) => new PeerlinkError("PROTOCOL", `Malformed relay frame: ${msg}`);
const idBytes = (hex, what) => {
  if (!isHexId(hex, ID_BYTES)) throw new TypeError(`${what} must be ${ID_BYTES * 2} lowercase hex characters`);
  return hexToBytes(hex);
};
const topicBytes = (hex) => {
  if (hex === ROOM_TOPIC) return new Uint8Array(TOPIC_BYTES);
  if (!isHexId(hex, TOPIC_BYTES)) throw new TypeError(`topic must be '' or ${TOPIC_BYTES * 2} lowercase hex characters`);
  return hexToBytes(hex);
};
const isZero = (u8) => u8.every((b) => b === 0);
const topicHex = (u8) => isZero(u8) ? ROOM_TOPIC : bytesToHex$1(u8);
const toU8 = (data) => {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  throw new TypeError("Frame must be binary");
};
const join = (parts) => {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};
const checkType = (type2) => {
  if (!FRAME_NAMES[type2]) throw new TypeError(`Unknown relay frame type: ${type2}`);
};
function encodeClientFrame({ type: type2, topic, to, data }) {
  checkType(type2);
  const target = type2 === FRAME.PUB ? topicBytes(topic) : idBytes(to, "to");
  return join([Uint8Array.of(type2), target, toU8(data)]);
}
function encodeServerFrame({ type: type2, from, topic, data }) {
  checkType(type2);
  const parts = [Uint8Array.of(type2), idBytes(from, "from")];
  if (type2 === FRAME.PUB) parts.push(topicBytes(topic));
  parts.push(toU8(data));
  return join(parts);
}
function decodeServerFrame(buf) {
  const u8 = toU8(buf);
  if (u8.length < 1) throw malformed("empty");
  const type2 = u8[0];
  if (!FRAME_NAMES[type2]) throw malformed(`unknown type ${type2}`);
  const head = 1 + ID_BYTES + (type2 === FRAME.PUB ? TOPIC_BYTES : 0);
  if (u8.length < head) throw malformed("header too short");
  const from = bytesToHex$1(u8.subarray(1, 1 + ID_BYTES));
  const data = u8.subarray(head);
  return type2 === FRAME.PUB ? { type: type2, from, topic: topicHex(u8.subarray(1 + ID_BYTES, head)), data } : { type: type2, from, data };
}
function encodePayload(data) {
  if (typeof data === "string") return { format: FORMAT.STRING, bytes: new TextEncoder().encode(data) };
  if (data instanceof Uint8Array) return { format: FORMAT.BYTES, bytes: data };
  const json = JSON.stringify(data);
  if (json === void 0) throw new TypeError("Payload is not serializable");
  return { format: FORMAT.JSON, bytes: new TextEncoder().encode(json) };
}
function decodePayload(format, bytes) {
  switch (format) {
    case FORMAT.STRING:
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    case FORMAT.JSON:
      return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    case FORMAT.BYTES:
      return bytes.slice();
    default:
      throw malformed(`unknown payload format ${format}`);
  }
}
function encodeText({ from, ts, topic = ROOM_TOPIC, format, payload }) {
  if (!Number.isSafeInteger(ts) || ts < 0) throw new TypeError("ts must be a non-negative safe integer");
  if (!(format in FORMAT_NAMES)) throw new TypeError(`Unknown payload format: ${format}`);
  const head = new Uint8Array(TEXT_HEADER_BYTES);
  head.set(idBytes(from, "from"), 0);
  new DataView(head.buffer).setBigUint64(ID_BYTES, BigInt(ts));
  head.set(topicBytes(topic), ID_BYTES + TS_BYTES);
  head[TEXT_HEADER_BYTES - 1] = format;
  return join([head, toU8(payload)]);
}
function decodeText(buf) {
  const u8 = toU8(buf);
  if (u8.length < TEXT_HEADER_BYTES) throw malformed("text too short");
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const ts = dv.getBigUint64(ID_BYTES);
  if (ts > BigInt(Number.MAX_SAFE_INTEGER)) throw malformed("ts out of range");
  const format = u8[TEXT_HEADER_BYTES - 1];
  if (!(format in FORMAT_NAMES)) throw malformed(`unknown payload format ${format}`);
  return {
    from: bytesToHex$1(u8.subarray(0, ID_BYTES)),
    ts: Number(ts),
    topic: topicHex(u8.subarray(ID_BYTES + TS_BYTES, ID_BYTES + TS_BYTES + TOPIC_BYTES)),
    format,
    payload: u8.subarray(TEXT_HEADER_BYTES)
  };
}
function relayAad(room, type2) {
  checkType(type2);
  return join([idBytes(room, "room"), Uint8Array.of(type2)]);
}
const debug$4 = createDebug("relay");
const DEFAULT_RELAY = Object.freeze({
  fallback: "none",
  acceptConnections: true,
  presence: false,
  maxMessageSize: MAX_MESSAGE_SIZE,
  replayWindow: 6e4,
  seenTtl: 18e4,
  syncClock: true,
  reconnect: Object.freeze({ min: 1e3, max: 3e4 })
});
const RELAY_JOIN_TIMEOUT = 1e4;
const RELAY_PING_INTERVAL = 25e3;
const RELAY_PING_TIMEOUT = 1e4;
function relayReconnectDelay(failures, min2, max2, rand = Math.random) {
  if (failures <= 0) return Math.round(rand() * min2);
  const cap = Math.min(max2, min2 * 2 ** Math.min(failures, 30));
  return Math.round(min2 + rand() * (cap - min2));
}
const relayError = (message, cause) => {
  const err = new PeerlinkError("RELAY_FAILED", message);
  if (cause) err.cause = cause;
  return err;
};
class RelayClient {
  constructor(core, opts) {
    this.core = core;
    this.opts = opts;
    this.urls = opts.urls.slice();
    this.urlIndex = 0;
    this.state = "idle";
    this.ws = null;
    this.url = null;
    this.room = null;
    this.failures = 0;
    this.token = core.randomHex(32);
    this._retryTimer = null;
    this._joinTimer = null;
    this._pingTimer = null;
    this._pongTimer = null;
    this._joinedWaiters = [];
    this._joinedAt = 0;
    this.now = () => Date.now();
    this.pingInterval = RELAY_PING_INTERVAL;
    this.pingTimeout = RELAY_PING_TIMEOUT;
    this.joinTimeout = RELAY_JOIN_TIMEOUT;
    this.rand = Math.random;
    this.onFrame = null;
    this.onUp = null;
    this.onDown = null;
    this.onServerError = null;
    this.onJoined = null;
    this.onSocketClosed = null;
    this.peers = /* @__PURE__ */ new Set();
    this._newSocket = false;
    this._onOnline = () => this._wake("online");
    this._onVisibility = () => {
      if (globalThis.document && globalThis.document.visibilityState === "visible") this._wake("visible");
    };
  }
  get active() {
    return this.room !== null;
  }
  get connected() {
    return this.state === "joined";
  }
  // Entra (ou troca para) a sala `room`. Resolve quando estiver na sala; não
  // rejeita (falhas viram 'relaywarning' e a reconexão continua).
  start(room) {
    const changed = this.room !== room;
    const wasActive = this.active;
    this.room = room;
    if (!wasActive) this._watchGlobal(true);
    if (this.state === "joined" || this.state === "joining") {
      if (changed) {
        if (this.state === "joined") this._emitDisconnect();
        this._sendJoin();
      }
    } else if (this.state === "connecting") ;
    else {
      this._clearRetry();
      this._connect();
    }
    return this.whenJoined();
  }
  whenJoined() {
    if (this.state === "joined") return Promise.resolve();
    return new Promise((resolve) => this._joinedWaiters.push(resolve));
  }
  // Sai da sala e fecha o socket. Sem reconexão até o próximo start().
  stop() {
    if (!this.active && this.state === "idle") return;
    const wasJoined = this.state === "joined";
    this.room = null;
    this._watchGlobal(false);
    this._clearRetry();
    if (wasJoined) this.sendJson({ type: "leave" });
    this._closeSocket();
    this.state = "idle";
    this.failures = 0;
    if (wasJoined) this._emitDisconnect();
    this._resolveWaiters();
  }
  // Reconecta agora, zerando o backoff, se está esperando. Conectado, confere
  // o socket com um ping. Sem efeito parado.
  reconnect() {
    if (!this.active) return;
    if (this.state === "waiting") {
      this._clearRetry();
      this.failures = 0;
      this._connect();
    } else if (this.state === "joined") {
      this._probe();
    }
  }
  sendJson(obj) {
    const ws2 = this.ws;
    if (!ws2 || ws2.readyState !== 1) return false;
    try {
      ws2.send(JSON.stringify(obj));
      return true;
    } catch (e) {
      return false;
    }
  }
  // Frame binário (pub, to, signal). Só com a sala aberta.
  sendBinary(u8) {
    if (this.state !== "joined") return false;
    try {
      this.ws.send(u8);
      return true;
    } catch (e) {
      return false;
    }
  }
  get bufferedAmount() {
    return this.ws ? this.ws.bufferedAmount || 0 : 0;
  }
  // ---- internos ----
  _WebSocket() {
    const W = this.core.opts.WebSocket || globalThis.WebSocket;
    if (typeof W !== "function") throw relayError("No WebSocket implementation available");
    return W;
  }
  _connect() {
    if (!this.active) return;
    const url = this.urls[this.urlIndex % this.urls.length];
    this.url = url;
    this.state = "connecting";
    debug$4("conectando a %s", url);
    let ws2;
    try {
      ws2 = new (this._WebSocket())(url);
    } catch (e) {
      this._fail(relayError(`Relay connection failed: ${url}`, e));
      return;
    }
    ws2.binaryType = "arraybuffer";
    this.ws = ws2;
    this._newSocket = true;
    this._joinTimer = unrefTimer(setTimeout(() => {
      if (this.ws === ws2) this._fail(relayError(`Relay did not answer in ${this.joinTimeout} ms: ${url}`));
    }, this.joinTimeout));
    ws2.onopen = () => {
      if (this.ws !== ws2) return;
      this._sendJoin();
    };
    ws2.onmessage = (ev) => {
      if (this.ws !== ws2) return;
      this._onMessage(ev.data);
    };
    ws2.onerror = () => {
    };
    ws2.onclose = (ev) => {
      if (this.ws !== ws2) return;
      this._onClose(ev && ev.code);
    };
  }
  _sendJoin() {
    this.state = "joining";
    this._joinSentAt = this.now();
    this.sendJson({ type: "join", v: RELAY_PROTOCOL_VERSION, room: this.room, peerId: this.core.id, token: this.token, ...this.opts.presence && { presence: true } });
  }
  _onMessage(data) {
    this._alive();
    if (typeof data !== "string") {
      if (this.state === "joined" && this.onFrame) this.onFrame(new Uint8Array(data));
      return;
    }
    let msg;
    try {
      msg = JSON.parse(data);
    } catch (e) {
      debug$4("JSON inválido do relay");
      return;
    }
    if (!msg || typeof msg !== "object") return;
    switch (msg.type) {
      case "joined":
        if (this.state === "joining" && msg.peerId === this.core.id) this._joined(msg.limits, msg.now);
        return;
      case "presence":
        if (this.state === "joined" && this.opts.presence) this._onPresence(msg);
        return;
      case "pong":
        return;
      case "erro":
        if (msg.ref === "join") {
          this._fail(relayError(`Relay refused to join: ${msg.motivo}`), { keepUrl: msg.motivo !== "versao" });
        } else if (this.onServerError) {
          this.onServerError(msg);
        } else {
          debug$4("erro do relay: %s (%s)", msg.motivo, msg.ref);
        }
        return;
      default:
        debug$4("mensagem desconhecida do relay: %s", msg.type);
    }
  }
  _joined(limits, serverNow) {
    const at = this.now();
    const clock = Number.isFinite(serverNow) && this._joinSentAt ? { offset: Math.round(serverNow - (this._joinSentAt + at) / 2), rtt: at - this._joinSentAt } : null;
    clearTimeout(this._joinTimer);
    this._joinTimer = null;
    this.state = "joined";
    this.failures = 0;
    this._joinedAt = Date.now();
    debug$4("na sala do relay %s", this.url);
    this._schedulePing();
    const newSocket = this._newSocket;
    this._newSocket = false;
    if (this.onJoined) this.onJoined({ newSocket, limits: limits && typeof limits === "object" ? limits : null, clock });
    if (this.onUp) this.onUp();
    this.core.emit("relayconnect", this.url);
    this._resolveWaiters();
  }
  // Presença (servidor.md, 5.6): a lista inteira ({ full, peers }) ou só as
  // mudanças ({ in, out }). Repetições não geram evento.
  _onPresence(msg) {
    const ids = (list) => (Array.isArray(list) ? list : []).filter((id) => isHexId(id, ID_BYTES) && id !== this.core.id);
    let joined = ids(msg.in);
    let left = ids(msg.out);
    if (msg.full === true) {
      joined = ids(msg.peers);
      const inside = new Set(joined);
      left = [...this.peers].filter((id) => !inside.has(id));
    }
    left = left.filter((id) => this.peers.delete(id));
    joined = joined.filter((id) => !this.peers.has(id) && this.peers.add(id));
    for (const id of left) this.core.emit("relayleave", id);
    for (const id of joined) this.core.emit("relayjoin", id);
  }
  _resolveWaiters() {
    const waiters = this._joinedWaiters;
    this._joinedWaiters = [];
    for (const w of waiters) w();
  }
  // Tentativa que falhou antes ou durante o join. keepUrl: o servidor
  // respondeu mas recusou por algo passageiro (peer-em-uso, sala-cheia...),
  // então vale tentar a mesma URL; senão, passa para a próxima.
  _fail(err, { keepUrl = false } = {}) {
    debug$4("falha: %s", err.message);
    this.core.emit("relaywarning", err);
    this._closeSocket();
    this.failures++;
    if (this.onDown) this.onDown();
    if (!keepUrl) this.urlIndex = (this.urlIndex + 1) % this.urls.length;
    this._scheduleRetry();
  }
  _onClose(code) {
    const wasJoined = this.state === "joined";
    const url = this.url;
    this._closeSocket();
    if (wasJoined) {
      debug$4("relay caiu (%s): %s", code, url);
      this._emitDisconnect(url);
      this.failures = 0;
      if (this.onDown) this.onDown();
      this._scheduleRetry();
    } else if (this.active) {
      this._fail(relayError(`Relay connection closed before joining (${code}): ${url}`));
    }
  }
  _scheduleRetry() {
    if (!this.active) {
      this.state = "idle";
      return;
    }
    this.state = "waiting";
    const { min: min2, max: max2 } = this.opts.reconnect;
    const delay = relayReconnectDelay(this.failures, min2, max2, this.rand);
    debug$4("nova tentativa em %d ms", delay);
    this._retryTimer = unrefTimer(setTimeout(() => {
      this._retryTimer = null;
      this._connect();
    }, delay));
  }
  _clearRetry() {
    clearTimeout(this._retryTimer);
    this._retryTimer = null;
  }
  _emitDisconnect(url = this.url) {
    this.peers.clear();
    this.core.emit("relaydisconnect", url);
  }
  _closeSocket() {
    clearTimeout(this._joinTimer);
    clearTimeout(this._pingTimer);
    clearTimeout(this._pongTimer);
    this._joinTimer = this._pingTimer = this._pongTimer = null;
    const ws2 = this.ws;
    this.ws = null;
    if (!ws2) return;
    ws2.onopen = ws2.onmessage = ws2.onclose = null;
    ws2.onerror = () => {
    };
    try {
      ws2.close();
    } catch (e) {
    }
    if (this.onSocketClosed) this.onSocketClosed();
  }
  // ---- batimento ----
  // Qualquer coisa recebida prova que o socket vive.
  _alive() {
    clearTimeout(this._pongTimer);
    this._pongTimer = null;
    if (this.state === "joined") this._schedulePing();
  }
  _schedulePing() {
    clearTimeout(this._pingTimer);
    this._pingTimer = unrefTimer(setTimeout(() => this._probe(), this.pingInterval));
  }
  _probe() {
    if (this.state !== "joined" || this._pongTimer) return;
    const ws2 = this.ws;
    this.sendJson({ type: "ping" });
    this._pongTimer = unrefTimer(setTimeout(() => {
      if (this.ws !== ws2) return;
      debug$4("relay sem resposta ao ping: %s", this.url);
      this._onClose("ping-timeout");
    }, this.pingTimeout));
  }
  // 'online' ou volta à aba: reconecta agora se está esperando; conectado,
  // confere o socket (provavelmente morto se a rede mudou).
  _wake(why) {
    if (!this.active) return;
    debug$4("wake (%s)", why);
    this.reconnect();
  }
  _watchGlobal(on) {
    const g2 = globalThis;
    const doc = g2.document;
    const method = on ? "addEventListener" : "removeEventListener";
    if (typeof g2[method] === "function" && doc) g2[method]("online", this._onOnline);
    if (doc && typeof doc[method] === "function") doc[method]("visibilitychange", this._onVisibility);
  }
}
const RATE_SLACK = 0.9;
const BURST_SLACK = 0.8;
const DEFAULT_LIMITS = Object.freeze({ pub: [20, 50], to: [20, 20], signal: [0.5, 10] });
class RelayPacer {
  constructor(now2 = () => performance.now()) {
    this.now = now2;
    this.buckets = /* @__PURE__ */ new Map();
    this.sleepers = /* @__PURE__ */ new Set();
    this.pausedUntil = /* @__PURE__ */ new Map();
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
      b.tokens = Math.min(b.cap, b.tokens + (t - b.at) / 1e3 * b.rate);
      b.at = t;
      const missing = Math.min(cost, b.cap) - b.tokens;
      if (missing > 0) wait = Math.max(wait, missing / b.rate * 1e3);
      used.push([b, Math.min(cost, b.burst)]);
    }
    if (wait > 0) return Math.ceil(wait);
    for (const [b, cost] of used) b.tokens -= cost;
    return 0;
  }
  // O servidor recusou mesmo assim: nada deste tipo sai antes de `ms`.
  pause(name, ms2) {
    this.pausedUntil.set(name, this.now() + ms2);
  }
  sleep(ms2) {
    return new Promise((resolve) => {
      const done2 = () => {
        clearTimeout(timer);
        this.sleepers.delete(done2);
        resolve();
      };
      const timer = unrefTimer(setTimeout(done2, ms2));
      this.sleepers.add(done2);
    });
  }
  // Acorda quem espera (o relay caiu ou a sala mudou: quem esperava decide de novo).
  wake() {
    for (const done2 of [...this.sleepers]) done2();
  }
}
const ROOM_CONTEXT = "peerlink-relay|";
const TOPIC_CONTEXT = "peerlink-topic|";
const KEY_CONTEXT = "peerlink-relay-key|";
const KEY_BYTES = 32;
const utf8 = (s) => new TextEncoder().encode(s);
const requireAdapter = (a, fns) => {
  for (const fn2 of fns) {
    if (!a || typeof a[fn2] !== "function") throw new TypeError(`relay requires a cryptoAdapter with ${fn2}`);
  }
};
async function deriveRelayRoom(adapter, identifier, secret) {
  if (typeof identifier !== "string" || !identifier) throw new TypeError("identifier required");
  if (secret) {
    requireAdapter(adapter, ["hmacSha256"]);
    return (await adapter.hmacSha256(secret, ROOM_CONTEXT + identifier)).slice(0, 40);
  }
  requireAdapter(adapter, ["sha1"]);
  return adapter.sha1(ROOM_CONTEXT + identifier);
}
async function deriveTopicId(adapter, name, secret) {
  if (typeof name !== "string") throw new TypeError("topic must be a string");
  if (name === ROOM_TOPIC) return ROOM_TOPIC;
  let hex;
  if (secret) {
    requireAdapter(adapter, ["hmacSha256"]);
    hex = await adapter.hmacSha256(secret, TOPIC_CONTEXT + name);
  } else {
    requireAdapter(adapter, ["sha256"]);
    hex = await adapter.sha256(utf8(TOPIC_CONTEXT + name));
  }
  return hex.slice(0, TOPIC_BYTES * 2);
}
const randomBytes = (adapter, n) => {
  if (adapter && typeof adapter.randomBytes === "function") return adapter.randomBytes(n);
  const c = globalThis.crypto;
  if (!c || typeof c.getRandomValues !== "function") throw new Error("crypto.getRandomValues is not available");
  return c.getRandomValues(new Uint8Array(n));
};
async function createRelayCipher(adapter, { identifier, secret, room }) {
  if (!secret) {
    return {
      encrypted: false,
      seal: async (type2, text) => text,
      open: async (type2, data) => data
    };
  }
  requireAdapter(adapter, ["hkdfSha256", "aesGcmKey", "aesGcmSeal", "aesGcmOpen"]);
  const key = await adapter.aesGcmKey(await adapter.hkdfSha256(secret, KEY_CONTEXT + identifier, KEY_BYTES));
  const aads = {
    [FRAME.PUB]: relayAad(room, FRAME.PUB),
    [FRAME.TO]: relayAad(room, FRAME.TO),
    [FRAME.SIGNAL]: relayAad(room, FRAME.SIGNAL)
  };
  const aadFor = (type2) => {
    const aad = aads[type2];
    if (!aad) throw new TypeError(`Unknown relay frame type: ${type2}`);
    return aad;
  };
  return {
    encrypted: true,
    seal: async (type2, text) => {
      const nonce = randomBytes(adapter, NONCE_BYTES);
      const sealed = await adapter.aesGcmSeal(key, nonce, text, aadFor(type2));
      const out = new Uint8Array(NONCE_BYTES + sealed.length);
      out.set(nonce, 0);
      out.set(sealed, NONCE_BYTES);
      return out;
    },
    // Lança se a autenticação falhar.
    open: async (type2, data) => {
      if (data.length < NONCE_BYTES + TAG_BYTES) throw new Error("Ciphertext too short");
      return adapter.aesGcmOpen(key, data.subarray(0, NONCE_BYTES), data.subarray(NONCE_BYTES), aadFor(type2));
    }
  };
}
async function packRelayData(cipher, { type: type2, from, topic = ROOM_TOPIC, payload, ts = Date.now(), maxSize = MAX_MESSAGE_SIZE }) {
  const { format, bytes } = encodePayload(payload);
  if (bytes.length > maxSize) {
    throw new PeerlinkError("TOO_LARGE", `Relay message too large: ${bytes.length} bytes (max ${maxSize})`);
  }
  const text = encodeText({ from, ts, topic: type2 === FRAME.PUB ? topic : ROOM_TOPIC, format, payload: bytes });
  return cipher.seal(type2, text);
}
async function unpackRelayData(cipher, { type: type2, from, topic = ROOM_TOPIC, data }) {
  let text;
  try {
    text = await cipher.open(type2, data);
  } catch (e) {
    throw new PeerlinkError("PROTOCOL", "Relay message failed authentication");
  }
  const t = decodeText(text);
  if (t.from !== from) throw new PeerlinkError("PROTOCOL", "Relay message sender does not match the server");
  const expectedTopic = type2 === FRAME.PUB ? topic : ROOM_TOPIC;
  if (t.topic !== expectedTopic) throw new PeerlinkError("PROTOCOL", "Relay message topic does not match the frame");
  let payload;
  try {
    payload = decodePayload(t.format, t.payload);
  } catch (e) {
    throw new PeerlinkError("PROTOCOL", "Relay message payload is invalid");
  }
  return { from: t.from, ts: t.ts, topic: t.topic, payload };
}
const debug$3 = createDebug("relay");
const MAX_TOPICS = 64;
const MAX_QUEUED = 1e3;
const SIGNAL_RETRIES = 3;
const SIGNAL_TTL = 3e4;
const CLOCK_TOLERANCE = 1e3;
const CLOCK_WARN = 3e4;
class RelayMessaging {
  constructor(core, client2) {
    this.core = core;
    this.client = client2;
    this.topics = /* @__PURE__ */ new Map();
    this.topicNames = /* @__PURE__ */ new Map();
    this.onSignal = null;
    this.onSignalAbsent = null;
    this._topicIds = /* @__PURE__ */ new Map();
    this.seen = /* @__PURE__ */ new Map();
    this._inbound = Promise.resolve();
    this._outbound = Promise.resolve();
    this._queued = 0;
    this._outboundSignal = Promise.resolve();
    this._signals = /* @__PURE__ */ new Map();
    this.pacer = new RelayPacer();
    this.now = () => client2.now();
    this.clockOffset = null;
    this._clockApplied = 0;
    this._clockWarned = null;
    client2.onFrame = (u8) => this._enqueueInbound(u8);
    client2.onServerError = (msg) => this._onServerError(msg);
    client2.onJoined = ({ newSocket, limits, clock }) => {
      if (newSocket) this.pacer.reset(limits);
      if (clock) this._onClock(clock);
      this._resubscribe();
    };
    client2.onSocketClosed = () => {
      this._signals.clear();
      this.pacer.wake();
    };
  }
  get opts() {
    return this.core.opts.relay;
  }
  // Hora usada no horário das mensagens e na janela contra repetição.
  time() {
    return this.now() + this._clockApplied;
  }
  // Com relay.syncClock (padrão), passa a contar a hora pelo servidor quando a
  // diferença passa do ruído: um relógio local errado em mais que a janela faria
  // os outros descartarem tudo o que mandamos, e nós tudo o que eles mandam.
  // Confia no servidor: mentindo a hora, ele faria aceitar mensagens repetidas
  // mais antigas que a janela (as que ele mesmo guardou).
  _onClock({ offset }) {
    this.clockOffset = offset;
    const big = Math.abs(offset) > CLOCK_TOLERANCE;
    this._clockApplied = this.opts.syncClock !== false && big ? offset : 0;
    if (Math.abs(offset) < CLOCK_WARN) {
      this._clockWarned = null;
      return;
    }
    if (this._clockWarned !== null && Math.abs(offset - this._clockWarned) < CLOCK_WARN / 2) return;
    this._clockWarned = offset;
    const s = Math.round(offset / 1e3);
    const err = new PeerlinkError("CLOCK_SKEW", `Local clock is ${Math.abs(s)} s ${s > 0 ? "behind" : "ahead of"} the relay server${this._clockApplied ? " (corrected)" : ""}`);
    err.offset = offset;
    err.corrected = this._clockApplied !== 0;
    this.core.emit("relaywarning", err);
  }
  // ---- tópicos ----
  async _topicId(name) {
    let id = this._topicIds.get(name);
    if (id === void 0) {
      id = await deriveTopicId(this.core.opts.cryptoAdapter, name, this.core.opts.secret);
      this._topicIds.set(name, id);
    }
    return id;
  }
  subscribe(name) {
    checkTopicName(name);
    if (name === ROOM_TOPIC || this.topics.has(name)) return;
    if (this.topics.size >= MAX_TOPICS) {
      throw new RangeError(`Too many topics: at most ${MAX_TOPICS} besides the room`);
    }
    this.topics.set(name, null);
    this._topicId(name).then((id) => {
      if (!this.topics.has(name) || this.topics.get(name) !== null) return;
      this.topics.set(name, id);
      this.topicNames.set(id, name);
      this.client.sendJson({ type: "sub", topics: [id] });
    }, (err) => {
      this.topics.delete(name);
      this.core.emit("relaywarning", relayFailed(`Could not derive topic id: ${err && err.message}`, err));
    });
  }
  unsubscribe(name) {
    checkTopicName(name);
    if (!this.topics.has(name)) return;
    const id = this.topics.get(name);
    this.topics.delete(name);
    if (id) {
      this.topicNames.delete(id);
      this.client.sendJson({ type: "unsub", topics: [id] });
    }
  }
  // Cada `joined` (primeiro, depois de queda ou troca de sala) reenvia os tópicos.
  _resubscribe() {
    const ids = [...this.topics.values()].filter(Boolean);
    if (ids.length) this.client.sendJson({ type: "sub", topics: ids });
  }
  // ---- saída ----
  broadcast(data, { topic = ROOM_TOPIC } = {}) {
    checkTopicName(topic);
    return this._enqueueOutbound(async () => {
      const topicId = await this._topicId(topic);
      return this._send(FRAME.PUB, { topic: topicId }, data);
    });
  }
  sendTo(peerId, data) {
    if (typeof peerId !== "string" || !isHexId(peerId.toLowerCase(), ID_BYTES)) {
      return Promise.reject(new TypeError("peerId must be 40 hex characters"));
    }
    const to = peerId.toLowerCase();
    return this._enqueueOutbound(() => this._send(FRAME.TO, { to }, data));
  }
  // Oferta/resposta de connectTo. Limite do protocolo, e não o relay.maxMessageSize
  // do app: um SDP sem trickle tem alguns KB.
  sendSignal(to, payload) {
    const now2 = this.now();
    for (const [id, s] of this._signals) if (now2 - s.at > SIGNAL_TTL) this._signals.delete(id);
    this._signals.set(to, { payload, tries: 0, at: now2 });
    return this._enqueueSignal(to, payload);
  }
  _enqueueSignal(to, payload) {
    const run = this._outboundSignal.then(() => this._send(FRAME.SIGNAL, { to }, payload, MAX_MESSAGE_SIZE));
    this._outboundSignal = run.then(() => {
    }, () => {
    });
    return run;
  }
  _enqueueOutbound(task) {
    if (this._queued >= MAX_QUEUED) return Promise.reject(relayFailed("Relay send queue is full"));
    this._queued++;
    const run = this._outbound.then(task);
    const done2 = () => {
      this._queued--;
    };
    this._outbound = run.then(done2, done2);
    return run;
  }
  // Custo de um frame nos limites do servidor. O de `fanout` depende de quantos
  // recebem, que só se sabe com presença (num tópico, a sala inteira é o teto).
  _costs(type2, bytes) {
    const costs = { [FRAME_NAMES[type2]]: 1, bytes };
    if (type2 !== FRAME.PUB) costs.fanout = bytes;
    else if (this.opts.presence) costs.fanout = bytes * this.client.peers.size;
    return costs;
  }
  // Conexões WebRTC que recebem broadcast/sendTo no modo degradado: as da
  // sala (tracker ou connectTo), vivas e com o frame RELAY (protocolo v4+).
  _meshPeers() {
    return [...this.core.peers.values()].filter((p) => (p.source === "room" || p.source === "relay") && p.isAlive() && p.protocolVersion >= RELAY_MIN_VERSION);
  }
  _degraded() {
    const fb = this.core._relayFallback;
    return !!fb && fb.active && !this.client.connected;
  }
  async _send(type2, target, payload, maxSize = this.opts.maxMessageSize) {
    const cipher = this.core._relayCipher;
    if (!cipher) throw relayFailed("Relay is not connected");
    if (!this.client.connected) {
      if (type2 !== FRAME.SIGNAL && this._degraded()) return this._sendMesh(cipher, type2, target, payload, maxSize);
      throw relayFailed("Relay is not connected");
    }
    const build = async () => {
      const data = await packRelayData(cipher, { type: type2, from: this.core.id, topic: target.topic, payload, ts: this.time(), maxSize });
      check();
      return encodeClientFrame({ type: type2, topic: target.topic, to: target.to, data });
    };
    const check = () => {
      if (cipher !== this.core._relayCipher || !this.client.connected) throw relayFailed("Relay is not connected");
    };
    let frame = await build();
    let waited = false;
    for (let wait; (wait = this.pacer.take(this._costs(type2, frame.length))) > 0; waited = true) {
      await this.pacer.sleep(wait);
      check();
    }
    if (waited) frame = await build();
    if (!this.client.sendBinary(frame)) throw relayFailed("Relay is not connected");
  }
  // Modo degradado (servidor.md, 8): o mesmo `data` cifrado vai num frame RELAY
  // pelas conexões WebRTC, com o cabeçalho que o servidor montaria. O `from`
  // é conferido por quem recebe contra o id da conexão.
  async _sendMesh(cipher, type2, target, payload, maxSize) {
    let peers;
    if (type2 === FRAME.TO) {
      const peer = this._meshPeers().find((p) => p.id === target.to);
      if (!peer) {
        const err = new PeerlinkError("UNREACHABLE", `Peer ${shortId(target.to)} is not connected (relay down)`);
        err.peerId = target.to;
        throw err;
      }
      peers = [peer];
    } else {
      peers = this._meshPeers();
    }
    const data = await packRelayData(cipher, { type: type2, from: this.core.id, topic: target.topic, payload, ts: this.time(), maxSize });
    if (cipher !== this.core._relayCipher) throw relayFailed("Relay room changed");
    const frame = encodeServerFrame({ type: type2, from: this.core.id, topic: target.topic, data });
    for (const peer of peers) peer.sendRaw(TYPES.RELAY, 0, 0, 0, frame);
  }
  // Frame RELAY recebido por uma conexão WebRTC (modo degradado de quem enviou).
  receiveFromPeer(peer, payload) {
    if (peer.source !== "room" && peer.source !== "relay") return;
    let f;
    try {
      f = decodeServerFrame(payload);
    } catch (e) {
      return;
    }
    if (f.type === FRAME.SIGNAL || f.from !== peer.id) return;
    this._enqueueFrame(f);
  }
  // ---- entrada ----
  _enqueueInbound(u8) {
    let f;
    try {
      f = decodeServerFrame(u8);
    } catch (e) {
      debug$3("frame do relay descartado: %s", e && e.message);
      return;
    }
    this._enqueueFrame(f);
  }
  _enqueueFrame(f) {
    this._inbound = this._inbound.then(() => this._receive(f)).catch((err) => {
      debug$3("mensagem descartada: %s", err && err.message);
    });
  }
  async _receive(f) {
    const cipher = this.core._relayCipher;
    if (!cipher) return;
    let topicName = ROOM_TOPIC;
    if (f.type === FRAME.PUB && f.topic !== ROOM_TOPIC) {
      topicName = this.topicNames.get(f.topic);
      if (topicName === void 0) throw new Error("topic not subscribed");
    }
    const id = await this.core.opts.cryptoAdapter.sha256(f.data);
    const key = f.type + ":" + id;
    const now2 = this.time();
    this._pruneSeen(now2);
    if (this.seen.has(key)) throw new Error("duplicate");
    const msg = await unpackRelayData(cipher, { type: f.type, from: f.from, topic: f.topic, data: f.data });
    if (cipher !== this.core._relayCipher) throw new Error("room changed");
    if (Math.abs(now2 - msg.ts) > this.opts.replayWindow) throw new Error("outside the replay window");
    if (this.seen.has(key)) throw new Error("duplicate");
    this.seen.set(key, now2 + this.opts.seenTtl);
    if (f.type === FRAME.SIGNAL) {
      if (this.onSignal) this.onSignal(msg.from, msg.payload);
    } else if (f.type === FRAME.PUB) {
      this.core.emit("broadcast", { from: msg.from, topic: topicName, data: msg.payload, id });
    } else {
      this.core.emit("direct", { from: msg.from, data: msg.payload, id });
    }
  }
  _pruneSeen(now2) {
    for (const [key, expires] of this.seen) {
      if (expires > now2) break;
      this.seen.delete(key);
    }
  }
  // ---- erros do servidor ----
  // O servidor descartou uma sinalização: sem reenviar, connectTo só falharia no prazo.
  _retrySignal(to) {
    const s = this._signals.get(to);
    if (!s || s.tries >= SIGNAL_RETRIES || this.now() - s.at > SIGNAL_TTL) return;
    s.tries++;
    this._enqueueSignal(to, s.payload).catch(() => {
    });
  }
  _onServerError(msg) {
    const wait = Number.isFinite(msg.wait) && msg.wait > 0 ? Math.min(msg.wait, 6e4) : 1e3;
    if (msg.motivo === "limite" && (msg.ref === "pub" || msg.ref === "to" || msg.ref === "signal")) {
      this.pacer.pause(msg.ref, wait);
    }
    if (msg.motivo === "limite" && msg.ref === "signal") {
      this._retrySignal(msg.to);
      return;
    }
    if (msg.motivo === "ausente" && msg.ref === "to") {
      const err2 = new PeerlinkError("UNREACHABLE", `Peer ${shortId(msg.to)} is not in the relay room`);
      err2.peerId = typeof msg.to === "string" ? msg.to : null;
      this.core.emit("relaywarning", err2);
      return;
    }
    if (msg.ref === "signal") {
      if (msg.motivo === "ausente" && this.onSignalAbsent && typeof msg.to === "string") this.onSignalAbsent(msg.to);
      return;
    }
    const err = relayFailed(`Relay error: ${msg.motivo} (${msg.ref})`);
    err.motivo = msg.motivo;
    this.core.emit("relaywarning", err);
  }
}
function checkTopicName(name) {
  if (typeof name !== "string") throw new TypeError("topic must be a string");
}
function relayFailed(message, cause) {
  const err = new PeerlinkError("RELAY_FAILED", message);
  if (cause) err.cause = cause;
  return err;
}
const debug$2 = createDebug("relay");
const DEFAULT_CONNECT_TIMEOUT = 3e4;
const MAX_PENDING_INBOUND = 32;
const SID_RE = /^[0-9a-f]{16}$/;
class RelayConnect {
  constructor(core, messaging) {
    this.core = core;
    this.messaging = messaging;
    this.attempts = /* @__PURE__ */ new Map();
    this.pendingInbound = /* @__PURE__ */ new Set();
    this.createPeer = (opts) => new SimplePeer(opts);
    const self2 = this;
    this.swarm = {
      mode: "relay",
      get secret() {
        return core.opts.secret || null;
      },
      members: /* @__PURE__ */ new Set(),
      noteMember() {
      },
      onPeerRemoved() {
      },
      acceptPeer: (peer) => self2._acceptPeer(peer),
      onPeerConnect: (peer) => self2._onPeerConnect(peer),
      onDuplicate: (existing) => self2._settle(existing.id, (w) => w.resolve(existing))
    };
  }
  // ---- saída ----
  connectTo(peerId, { timeout = DEFAULT_CONNECT_TIMEOUT, signal = null } = {}) {
    if (typeof peerId !== "string" || !isHexId(peerId.toLowerCase(), ID_BYTES)) {
      return Promise.reject(new TypeError("peerId must be 40 hex characters"));
    }
    if (timeout !== Infinity && !(Number.isSafeInteger(timeout) && timeout > 0)) {
      return Promise.reject(new RangeError("timeout must be a positive integer (ms) or Infinity"));
    }
    const id = peerId.toLowerCase();
    if (id === this.core.id) return Promise.reject(new TypeError("Cannot connect to self"));
    if (signal && signal.aborted) return Promise.reject(new PeerlinkError("ABORTED", "connectTo aborted"));
    const existing = this.core.peers.get(id);
    if (existing && existing.isAlive()) return Promise.resolve(existing);
    if (!this.core._relay.connected) {
      return Promise.reject(new PeerlinkError("RELAY_FAILED", "Relay is not connected"));
    }
    let attempt = this.attempts.get(id);
    if (!attempt) attempt = this._startAttempt(id);
    return this._wait(attempt, { timeout, signal });
  }
  _startAttempt(id) {
    const attempt = { id, sid: this.core.randomHex(8), sp: null, handle: null, waiters: /* @__PURE__ */ new Set(), done: false };
    this.attempts.set(id, attempt);
    debug$2("connectTo %s", shortId(id));
    const sp = this._newPeer(true, id, (err) => this._fail(attempt, err));
    attempt.sp = sp;
    sp.once("signal", (offer) => {
      if (attempt.done || attempt.sp !== sp) return;
      this._sendSignal(id, { k: "offer", sid: attempt.sid, sdp: offer }).catch((err) => this._fail(attempt, err));
    });
    return attempt;
  }
  _wait(attempt, { timeout, signal }) {
    return new Promise((resolve, reject) => {
      const w = { resolve, reject, timer: null, signal, onAbort: null };
      const leave = (err) => {
        if (!attempt.waiters.delete(w)) return;
        this._release(w);
        reject(err);
        if (attempt.waiters.size === 0) this._abandon(attempt);
      };
      if (Number.isFinite(timeout)) {
        w.timer = unrefTimer(setTimeout(() => leave(new PeerlinkError("TIMEOUT", "connectTo timed out")), timeout));
      }
      if (signal) {
        w.onAbort = () => leave(new PeerlinkError("ABORTED", "connectTo aborted"));
        signal.addEventListener("abort", w.onAbort, { once: true });
      }
      attempt.waiters.add(w);
    });
  }
  _release(w) {
    clearTimeout(w.timer);
    if (w.signal && w.onAbort) w.signal.removeEventListener("abort", w.onAbort);
  }
  // Ninguém mais espera: desiste da tentativa (fecha o que ainda não conectou).
  _abandon(attempt) {
    if (attempt.done) return;
    attempt.done = true;
    if (this.attempts.get(attempt.id) === attempt) this.attempts.delete(attempt.id);
    this._dropPeer(attempt.sp);
    if (attempt.handle && !attempt.handle.ready) attempt.handle._close("local");
  }
  _settle(id, deliver) {
    const attempt = this.attempts.get(id);
    if (!attempt || attempt.done) return;
    attempt.done = true;
    this.attempts.delete(id);
    const waiters = [...attempt.waiters];
    attempt.waiters.clear();
    for (const w of waiters) {
      this._release(w);
      deliver(w);
    }
  }
  _fail(attempt, err) {
    if (attempt.done) return;
    debug$2("connectTo %s falhou: %s", shortId(attempt.id), err && err.message);
    this._dropPeer(attempt.sp);
    if (attempt.handle && !attempt.handle.ready) attempt.handle._close("connection");
    this._settle(attempt.id, (w) => w.reject(err));
  }
  // ---- entrada (sinalização vinda do relay) ----
  onSignal(from, msg) {
    if (!msg || typeof msg !== "object" || typeof msg.sid !== "string" || !SID_RE.test(msg.sid)) return;
    if (this.core.paused || this.core.destroyed) return;
    if (msg.k === "offer") this._onOffer(from, msg);
    else if (msg.k === "answer") this._onAnswer(from, msg);
    else if (msg.k === "reject") this._onReject(from, msg);
  }
  _onOffer(from, msg) {
    if (!isSdp(msg.sdp, "offer")) return;
    if (!this.core.opts.relay.acceptConnections) {
      debug$2("oferta de %s recusada (acceptConnections: false)", shortId(from));
      this._sendSignal(from, { k: "reject", sid: msg.sid }).catch(() => {
      });
      return;
    }
    const attempt = this.attempts.get(from);
    if (attempt && !attempt.handle) {
      if (this.core.id < from) {
        debug$2("connectTo simultâneo com %s: fica a nossa oferta", shortId(from));
        return;
      }
      debug$2("connectTo simultâneo com %s: fica a oferta dele", shortId(from));
      this._dropPeer(attempt.sp);
      attempt.sp = null;
    }
    if (this.pendingInbound.size >= MAX_PENDING_INBOUND) {
      debug$2("oferta de %s recusada: conexões de entrada demais no handshake", shortId(from));
      this._sendSignal(from, { k: "reject", sid: msg.sid }).catch(() => {
      });
      return;
    }
    const sp = this._newPeer(false, from, () => {
    });
    sp.once("signal", (answer) => {
      this._sendSignal(from, { k: "answer", sid: msg.sid, sdp: answer }).catch(() => sp.destroy());
    });
    const handle = this._createHandle(sp, from);
    if (attempt && !attempt.done) attempt.handle = handle;
    try {
      sp.signal(msg.sdp);
    } catch (e) {
      handle._close("protocol");
    }
  }
  _onAnswer(from, msg) {
    const attempt = this.attempts.get(from);
    if (!attempt || attempt.done || attempt.sid !== msg.sid || !attempt.sp || attempt.handle) return;
    if (!isSdp(msg.sdp, "answer")) return;
    attempt.handle = this._createHandle(attempt.sp, from);
    try {
      attempt.sp.signal(msg.sdp);
    } catch (e) {
      this._fail(attempt, new PeerlinkError("PROTOCOL", "Invalid answer from relay peer"));
    }
  }
  _onReject(from, msg) {
    const attempt = this.attempts.get(from);
    if (!attempt || attempt.done || attempt.sid !== msg.sid || attempt.handle) return;
    this._fail(attempt, new PeerlinkError("REJECTED", "Peer does not accept connections over the relay"));
  }
  // O servidor respondeu `ausente` a um signal: o alvo não está na sala.
  onAbsent(peerId) {
    const attempt = this.attempts.get(peerId);
    if (!attempt || attempt.handle) return;
    const err = new PeerlinkError("UNREACHABLE", `Peer ${shortId(peerId)} is not in the relay room`);
    err.peerId = peerId;
    this._fail(attempt, err);
  }
  // ---- PeerHandle ----
  _newPeer(initiator, id, onEarlyError) {
    const sp = this.createPeer({
      initiator,
      trickle: false,
      config: this.core.opts.rtcConfig,
      wrtc: this.core.opts.wrtc
    });
    sp.id = id;
    const onError = (err) => {
      onEarlyError(new PeerlinkError("PEER_CLOSED", `WebRTC error: ${err && err.message ? err.message : err}`));
      try {
        sp.destroy();
      } catch (e) {
      }
    };
    sp.once("error", onError);
    sp._relayEarlyError = onError;
    return sp;
  }
  _dropPeer(sp) {
    if (!sp) return;
    try {
      sp.destroy();
    } catch (e) {
    }
  }
  _createHandle(sp, expectId) {
    if (sp._relayEarlyError) {
      const off = sp.removeListener || sp.off;
      off.call(sp, "error", sp._relayEarlyError);
    }
    const handle = new this.core.PeerHandle(this.core, sp, this.swarm);
    handle._relayExpect = expectId;
    this.pendingInbound.add(handle);
    handle.once("close", () => {
      this.pendingInbound.delete(handle);
      this._onHandleClosed(handle);
    });
    return handle;
  }
  // O id declarado no HELLO tem de ser quem o relay informou.
  _acceptPeer(peer) {
    if (peer._relayExpect && peer.id !== peer._relayExpect) {
      debug$2("HELLO de %s, esperado %s: descartando", shortId(peer.id), shortId(peer._relayExpect));
      return false;
    }
    return true;
  }
  _onPeerConnect(peer) {
    this.pendingInbound.delete(peer);
    this._settle(peer.id, (w) => w.resolve(peer));
  }
  _onHandleClosed(handle) {
    const id = handle._relayExpect;
    const attempt = this.attempts.get(id);
    if (!attempt || attempt.done || attempt.handle !== handle || handle.ready) return;
    const existing = this.core.peers.get(id);
    if (existing && existing !== handle && existing.isAlive()) {
      this._settle(id, (w) => w.resolve(existing));
      return;
    }
    const reason = handle.closeReason;
    const err = reason === "auth" ? new PeerlinkError("AUTH_FAILED", "Relay peer failed authentication") : new PeerlinkError(reason === "timeout" ? "TIMEOUT" : "PEER_CLOSED", `Connection to ${shortId(id)} failed (${reason})`);
    this._settle(id, (w) => w.reject(err));
  }
  _sendSignal(to, payload) {
    return this.messaging.sendSignal(to, payload);
  }
  // pause()/destroy(): as tentativas falham e as conexões pendentes fecham.
  failAll(err) {
    for (const attempt of [...this.attempts.values()]) this._fail(attempt, err);
  }
}
function isSdp(sdp, type2) {
  return !!sdp && typeof sdp === "object" && sdp.type === type2 && typeof sdp.sdp === "string" && sdp.sdp.length > 0;
}
const debug$1 = createDebug("relay");
const FALLBACK_DELAY_MIN = 5e3;
const FALLBACK_DELAY_MAX = 15e3;
const ROOM_CLOSE_DELAY = 3e4;
class RelayFallback {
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
    return this.core.opts.relay.fallback === "room";
  }
  // O relay não está na sala (nunca entrou, caiu ou uma tentativa falhou).
  relayDown() {
    const core = this.core;
    if (!this.enabled || this.active || this._timer) return;
    if (core.paused || core.destroyed || !core._relay.active) return;
    const delay = Math.round(this.delayMin + this.rand() * (this.delayMax - this.delayMin));
    debug$1("sem relay: modo degradado em %d ms", delay);
    this._timer = unrefTimer(setTimeout(() => {
      this._timer = null;
      this._enter().catch((err) => debug$1("modo degradado falhou: %s", err && err.message));
    }, delay));
  }
  // O relay entrou na sala: sai do tracker e, depois de closeDelay, fecha as
  // conexões da sala que não estão transferindo nada.
  relayUp() {
    clearTimeout(this._timer);
    this._timer = null;
    if (!this.active) return;
    debug$1("relay de volta: saindo do tracker");
    this.active = false;
    this.core._room.stop();
    this._scheduleClose();
  }
  // Troca de sala (setIdentifier) durante o modo degradado: entra na sala nova do tracker.
  refresh() {
    if (this.active) this._enter().catch(() => {
    });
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
    debug$1("modo degradado: entrando no tracker");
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
      if (peer.source !== "room") continue;
      if (peer.isBusy()) {
        busy++;
        continue;
      }
      peer.close();
    }
    if (busy > 0) this._scheduleClose();
  }
}
const debug = createDebug("core");
const MIN_CHUNK_SIZE = 1024;
const ID_RE = /^[0-9a-f]{40}$/i;
const REQUEST_PEERS_TIMEOUT = 2e3;
function validateOptions(o) {
  const posInt = (v) => Number.isSafeInteger(v) && v > 0;
  if (!posInt(o.chunkSize) || o.chunkSize < MIN_CHUNK_SIZE || o.chunkSize > MAX_PAYLOAD) {
    throw new RangeError(`chunkSize must be an integer between ${MIN_CHUNK_SIZE} and ${MAX_PAYLOAD}`);
  }
  if (!posInt(o.maxMessageSize)) {
    throw new RangeError("maxMessageSize must be a positive integer");
  }
  const max2 = o.fileOptions.maxFileSize;
  if (max2 !== Infinity && !posInt(max2)) {
    throw new RangeError("fileOptions.maxFileSize must be a positive integer or Infinity");
  }
  const maxBlob = o.fileOptions.maxBlobSize;
  if (maxBlob !== Infinity && !posInt(maxBlob)) {
    throw new RangeError("fileOptions.maxBlobSize must be a positive integer or Infinity");
  }
  if (typeof o.fileOptions.verifyHash !== "boolean") {
    throw new TypeError("fileOptions.verifyHash must be a boolean");
  }
  if (o.heartbeatInterval !== 0 && !posInt(o.heartbeatInterval)) {
    throw new RangeError("heartbeatInterval must be a positive integer (ms) or 0 to disable");
  }
  if (o.heartbeatInterval !== 0 && (!posInt(o.heartbeatTimeout) || o.heartbeatTimeout <= o.heartbeatInterval)) {
    throw new RangeError("heartbeatTimeout must be an integer (ms) greater than heartbeatInterval");
  }
  if (!Number.isSafeInteger(o.offersWhenConnected) || o.offersWhenConnected < 0 || o.offersWhenConnected > MAX_OFFERS) {
    throw new RangeError(`offersWhenConnected must be an integer between 0 and ${MAX_OFFERS}`);
  }
  if (o.targetPeers !== Infinity && !posInt(o.targetPeers)) {
    throw new RangeError("targetPeers must be a positive integer or Infinity");
  }
  if (!posInt(o.addressPeriod)) {
    throw new RangeError("addressPeriod must be a positive integer (ms)");
  }
  if (!Number.isSafeInteger(o.addressSkew) || o.addressSkew < 0 || o.addressSkew * 2 >= o.addressPeriod) {
    throw new RangeError("addressSkew must be a non-negative integer (ms) smaller than half of addressPeriod");
  }
  if (o.id != null && (typeof o.id !== "string" || !ID_RE.test(o.id))) {
    throw new TypeError("id must be a 40-character hex string (20 bytes)");
  }
  if (o.sdpTransform != null && typeof o.sdpTransform !== "function") {
    throw new TypeError("sdpTransform must be a function (sdp, peer) => sdp");
  }
  const tr = o.trackerReconnect;
  if (!tr || typeof tr !== "object") {
    throw new TypeError("trackerReconnect must be an object { min, max, timeout }");
  }
  if (!posInt(tr.min) || !posInt(tr.max) || tr.max < tr.min) {
    throw new RangeError("trackerReconnect.min and .max must be positive integers (ms), with max >= min");
  }
  if (tr.timeout !== 0 && !posInt(tr.timeout)) {
    throw new RangeError("trackerReconnect.timeout must be a positive integer (ms) or 0 to disable");
  }
  if (o.secret !== void 0 && o.secret !== null) {
    if (typeof o.secret !== "string" || o.secret.length === 0) {
      throw new TypeError("secret must be a non-empty string");
    }
    if (!o.cryptoAdapter || typeof o.cryptoAdapter.hmacSha256 !== "function") {
      throw new TypeError("secret requires a cryptoAdapter with hmacSha256");
    }
  }
  if (o.relay) validateRelayOptions(o.relay, o);
}
function validateRelayOptions(r, o) {
  const posInt = (v) => Number.isSafeInteger(v) && v > 0;
  if (!Array.isArray(r.urls) || r.urls.length === 0 || !r.urls.every((u) => typeof u === "string" && /^wss?:\/\/./i.test(u))) {
    throw new TypeError("relay.urls must be a non-empty array of ws:// or wss:// URLs");
  }
  if (r.fallback !== "none" && r.fallback !== "room") {
    throw new TypeError("relay.fallback must be 'none' or 'room'");
  }
  if (typeof r.acceptConnections !== "boolean") {
    throw new TypeError("relay.acceptConnections must be a boolean");
  }
  if (typeof r.presence !== "boolean") throw new TypeError("relay.presence must be a boolean");
  if (typeof r.syncClock !== "boolean") throw new TypeError("relay.syncClock must be a boolean");
  if (!posInt(r.maxMessageSize) || r.maxMessageSize > MAX_MESSAGE_SIZE) {
    throw new RangeError(`relay.maxMessageSize must be an integer between 1 and ${MAX_MESSAGE_SIZE}`);
  }
  if (!posInt(r.replayWindow)) {
    throw new RangeError("relay.replayWindow must be a positive integer (ms)");
  }
  if (!posInt(r.seenTtl) || r.seenTtl < 2 * r.replayWindow) {
    throw new RangeError("relay.seenTtl must be an integer (ms) of at least 2 × relay.replayWindow");
  }
  const rc = r.reconnect;
  if (!rc || !posInt(rc.min) || !posInt(rc.max) || rc.max < rc.min) {
    throw new RangeError("relay.reconnect.min and .max must be positive integers (ms), with max >= min");
  }
  const a = o.cryptoAdapter;
  const need = o.secret ? ["hmacSha256", "hkdfSha256", "aesGcmKey", "aesGcmSeal", "aesGcmOpen"] : ["sha1"];
  for (const fn2 of need) {
    if (!a || typeof a[fn2] !== "function") throw new TypeError(`relay requires a cryptoAdapter with ${fn2}`);
  }
}
function relayOptions(r) {
  if (r == null || r === false) return null;
  if (typeof r !== "object") throw new TypeError("relay must be an object { urls, ... }");
  return {
    ...DEFAULT_RELAY,
    ...r,
    urls: Array.isArray(r.urls) ? r.urls.slice() : r.urls,
    reconnect: { ...DEFAULT_RELAY.reconnect, ...r.reconnect }
  };
}
let Peerlink$1 = class Peerlink extends Emitter {
  constructor(opts = {}) {
    super();
    this.opts = {
      trackers: ["wss://tracker.openwebtorrent.com", "wss://tracker.webtorrent.dev"],
      chunkSize: 16 * 1024,
      maxMessageSize: 16 * 1024 * 1024,
      heartbeatInterval: 5e3,
      // PING a cada 5 s (0 desliga o heartbeat)
      heartbeatTimeout: 15e3,
      // sem nenhum frame do peer por 15 s: conexão morta
      offersWhenConnected: 2,
      // ofertas por anúncio/tracker quando já há peers (0 a 5)
      targetPeers: Infinity,
      // com tantos peers, anuncia sem ofertas (ex.: 1 numa DM)
      addressPeriod: DEFAULT_ADDRESS_PERIOD,
      // modo direto: o endereço muda a cada 24 h
      addressSkew: DEFAULT_ADDRESS_SKEW,
      // ...e perto da virada vale também o vizinho (15 min)
      ...opts,
      fileOptions: {
        verifyHash: true,
        // padrão de sendFile({ hash }) e verificação no receptor
        maxFileSize: Infinity,
        // ofertas maiores são rejeitadas automaticamente
        maxBlobSize: 512 * 1024 * 1024,
        // incoming.blob() acima disso: TOO_LARGE (use saveTo)
        ...opts.fileOptions
      },
      // Reconexão do WebSocket com os trackers: espera começa em min e dobra
      // até max (ms); anúncio sem resposta em timeout = socket morto (0 desliga).
      trackerReconnect: {
        ...DEFAULT_TRACKER_RECONNECT,
        ...opts.trackerReconnect
      },
      // Servidor relay (servidor.md): com ele, a sala é a do relay e o tracker
      // não é usado para ela.
      relay: relayOptions(opts.relay)
    };
    validateOptions(this.opts);
    this.id = this.opts.id != null ? this.opts.id.toLowerCase() : this.randomHex(20);
    this.peers = /* @__PURE__ */ new Map();
    this.PeerHandle = PeerHandle;
    this._startTimer = null;
    this._startFinish = null;
    this._room = new Swarm(this, { mode: "room", secret: () => this.opts.secret });
    this._roomWanted = false;
    this._listen = null;
    this._listenSync = Promise.resolve();
    this._dials = /* @__PURE__ */ new Map();
    this._handles = /* @__PURE__ */ new Set();
    this.paused = false;
    this.destroyed = false;
    this._trackerSockets = new TrackerSockets(this);
    this._relay = this.opts.relay ? new RelayClient(this, this.opts.relay) : null;
    this._relayCipher = null;
    this._relayMsg = this._relay ? new RelayMessaging(this, this._relay) : null;
    this._relayConnect = this._relayMsg ? new RelayConnect(this, this._relayMsg) : null;
    if (this._relayConnect) {
      this._relayMsg.onSignal = (from, msg) => this._relayConnect.onSignal(from, msg);
      this._relayMsg.onSignalAbsent = (peerId) => this._relayConnect.onAbsent(peerId);
    }
    this._relayFallback = this._relay ? new RelayFallback(this) : null;
    if (this._relayFallback) {
      this._relay.onUp = () => this._relayFallback.relayUp();
      this._relay.onDown = () => this._relayFallback.relayDown();
    }
    this.onListenerError = (err, evt) => this._reportListenerError(err, evt);
  }
  // Hex aleatório criptográfico (peerId, nonces do handshake).
  randomHex(bytes) {
    const a = this.opts.cryptoAdapter;
    return randomHex(bytes, a && a.randomBytes ? a.randomBytes : null);
  }
  _reportListenerError(err, evt) {
    if (evt === "error" || this.listenerCount("error") === 0) {
      reportAsync(err);
      return;
    }
    const wrapped = new PeerlinkError("LISTENER", `Listener for "${evt}" threw: ${err && err.message ? err.message : err}`);
    wrapped.cause = err;
    wrapped.event = evt;
    this.emit("error", wrapped);
  }
  // Troca a sala. Se a instância já foi iniciada, re-anuncia na nova sala
  // (o mesmo que chamar start() de novo); as conexões existentes são mantidas.
  // Pausada, só guarda a sala nova: resume() entra nela.
  setIdentifier(str) {
    if (this.opts.identifier === str) return Promise.resolve();
    this.opts.identifier = str;
    const inRoom = this._relay ? this._relay.active : !!this.client;
    if (inRoom && !this.destroyed) return this.start();
    return Promise.resolve();
  }
  // true enquanto há um relay conectado e na sala.
  get relayConnected() {
    return !!this._relay && this._relay.connected;
  }
  // Hora do servidor relay menos a local, medida no último joined (ms; positiva: o
  // relógio local está atrasado), ou null sem relay ou com um servidor que não informa a hora.
  get relayClockOffset() {
    return this._relayMsg ? this._relayMsg.clockOffset : null;
  }
  // Ids de quem está na sala do relay (cópia), com relay.presence ligado.
  get relayPeers() {
    return new Set(this._relay ? this._relay.peers : []);
  }
  // Cliente do tracker da sala (null fora dela). Mantido como propriedade da
  // instância por compatibilidade (diagnóstico, testes).
  get client() {
    return this._room.client;
  }
  set client(c) {
    this._room.client = c;
  }
  async start() {
    if (this.destroyed) throw new PeerlinkError("PEER_CLOSED", "Instance destroyed");
    if (!this.opts.identifier) throw new Error("Identifier required");
    const wasPaused = this.paused;
    this.paused = false;
    this._roomWanted = true;
    if (wasPaused && this._listen) this._syncListen();
    if (this._relay) return this._startRelay();
    const infoHashHex = await this._roomInfoHash();
    if (this.destroyed) throw new PeerlinkError("PEER_CLOSED", "Instance destroyed");
    if (this.paused) return;
    this._finishStart();
    debug("start: infoHash %s, trackers %o", infoHashHex.slice(0, 8), this.opts.trackers);
    return new Promise((resolve) => {
      this._startFinish = resolve;
      const client2 = this._room.start(infoHashHex);
      client2.once("update", () => this._finishStart());
      this._startTimer = unrefTimer(setTimeout(() => this._finishStart(), 1500));
    });
  }
  // start() com relay: entra na sala do relay (o tracker não é usado para a
  // sala). Resolve quando estiver na sala ou após 1,5 s, como com o tracker;
  // sem servidor, a reconexão continua e 'relayconnect' avisa quando entrar.
  async _startRelay() {
    const { identifier, secret, cryptoAdapter: cryptoAdapter2 } = this.opts;
    const room = await deriveRelayRoom(cryptoAdapter2, identifier, secret);
    const cipher = await createRelayCipher(cryptoAdapter2, { identifier, secret, room });
    if (this.destroyed) throw new PeerlinkError("PEER_CLOSED", "Instance destroyed");
    if (this.paused) return;
    if (this.opts.identifier !== identifier) return;
    this._finishStart();
    this._relayCipher = cipher;
    debug("start: relay room %s, urls %o", room.slice(0, 8), this.opts.relay.urls);
    if (!this._relayPeersWarned) {
      this._relayPeersWarned = true;
      debug("aviso: com relay, `peers` lista só as conexões WebRTC abertas (connectTo, listen, dial), não a sala; use broadcast() para falar com a sala");
    }
    return new Promise((resolve) => {
      this._startFinish = resolve;
      this._relay.start(room).then(() => this._finishStart());
      if (!this._relay.connected) this._relayFallback.relayDown();
      this._relayFallback.refresh();
      this._startTimer = unrefTimer(setTimeout(() => this._finishStart(), 1500));
    });
  }
  // infoHash da sala no tracker. Com secret, é derivado também do segredo: quem
  // só conhece o identifier não encontra o swarm, e o tracker não vê o identifier.
  async _roomInfoHash() {
    const cryptoAdp = this.opts.cryptoAdapter;
    return this.opts.secret ? (await cryptoAdp.hmacSha256(this.opts.secret, "peerlink-room|" + this.opts.identifier)).slice(0, 40) : cryptoAdp.sha1(this.opts.identifier);
  }
  _finishStart() {
    clearTimeout(this._startTimer);
    this._startTimer = null;
    const resolve = this._startFinish;
    this._startFinish = null;
    if (resolve) resolve();
  }
  // Chamado pelo PeerHandle quando um peer anunciado é removido: avisa o
  // swarm por onde ele chegou.
  _onPeerRemoved(peer) {
    if (peer && peer.id) this._room.members.delete(peer.id);
    if (this.destroyed || this.paused) return;
    const swarm = peer && peer._swarm || this._room;
    swarm.onPeerRemoved();
  }
  // --- Modo direto: escuta -----------------------------------------------------
  // Segredo de contato novo (32 bytes aleatórios em hex). Quem o recebe pode
  // discar para quem escuta com ele.
  static generateSecret() {
    return generateSecret();
  }
  get listening() {
    return !!this._listen;
  }
  // Fica encontrável no endereço secreto derivado de `secret` (ver direct.js):
  // anuncia sem ofertas e só responde a quem discar. O endereço muda a cada
  // addressPeriod; perto da virada, anuncia nos dois. Com outro segredo,
  // substitui a escuta anterior. Resolve quando os anúncios começam.
  async listen({ secret } = {}) {
    if (this.destroyed) throw new PeerlinkError("PEER_CLOSED", "Instance destroyed");
    if (typeof secret !== "string" || secret.length === 0) {
      throw new TypeError("listen requires a non-empty secret");
    }
    const a = this.opts.cryptoAdapter;
    if (!a || typeof a.hmacSha256 !== "function") {
      throw new TypeError("listen requires a cryptoAdapter with hmacSha256");
    }
    if (!this._listen || this._listen.secret !== secret) {
      this.unlisten();
      this._listen = { secret, swarms: /* @__PURE__ */ new Map(), timer: null };
      debug("listen");
    }
    return this._syncListen();
  }
  // Deixa de ser encontrável: sai dos endereços (avisando o tracker). As
  // conexões já abertas continuam.
  unlisten() {
    const l = this._listen;
    if (!l) return;
    this._listen = null;
    this._stopListen(l);
    debug("unlisten");
  }
  _stopListen(l) {
    clearTimeout(l.timer);
    l.timer = null;
    for (const swarm of l.swarms.values()) swarm.stop();
    l.swarms.clear();
  }
  // Ajusta os swarms de escuta às épocas atuais e agenda a próxima mudança.
  // Serializado: uma rotação nunca corre junto com outra.
  _syncListen() {
    this._listenSync = this._listenSync.then(() => this._doSyncListen(), () => this._doSyncListen());
    return this._listenSync;
  }
  async _doSyncListen() {
    const l = this._listen;
    if (!l || this.destroyed || this.paused) return;
    clearTimeout(l.timer);
    l.timer = null;
    const { addressPeriod: period, addressSkew: skew } = this.opts;
    const wanted = listenEpochs(Date.now(), period, skew);
    for (const [epoch, swarm] of l.swarms) {
      if (!wanted.includes(epoch)) {
        swarm.stop();
        l.swarms.delete(epoch);
      }
    }
    for (const epoch of wanted) {
      if (l.swarms.has(epoch)) continue;
      const infoHash = await directInfoHash(this.opts.cryptoAdapter, l.secret, epoch);
      if (this._listen !== l || this.destroyed || this.paused) return;
      const swarm = new Swarm(this, { mode: "listen", secret: l.secret });
      l.swarms.set(epoch, swarm);
      swarm.start(infoHash);
    }
    debug("escutando nas épocas %o", wanted);
    const now2 = Date.now();
    l.timer = unrefTimer(setTimeout(() => this._syncListen(), Math.max(0, nextListenChange(now2, period, skew) - now2)));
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
  async dial({ secret, expectId = null, timeout = DEFAULT_DIAL_TIMEOUT, signal = null } = {}) {
    if (this.destroyed) throw new PeerlinkError("PEER_CLOSED", "Instance destroyed");
    if (this.paused) throw new PeerlinkError("PEER_CLOSED", "Instance paused");
    if (typeof secret !== "string" || secret.length === 0) {
      throw new TypeError("dial requires a non-empty secret");
    }
    if (expectId != null && (typeof expectId !== "string" || !ID_RE.test(expectId))) {
      throw new TypeError("expectId must be 40 hex characters");
    }
    if (timeout !== Infinity && !(Number.isSafeInteger(timeout) && timeout > 0)) {
      throw new RangeError("timeout must be a positive integer (ms) or Infinity");
    }
    const a = this.opts.cryptoAdapter;
    if (!a || typeof a.hmacSha256 !== "function") {
      throw new TypeError("dial requires a cryptoAdapter with hmacSha256");
    }
    if (signal && signal.aborted) throw new PeerlinkError("ABORTED", "Dial aborted");
    const id = expectId ? expectId.toLowerCase() : null;
    if (id) {
      const existing = this.peers.get(id);
      if (existing && existing.isAlive()) return existing;
    }
    const key = secret + "|" + (id || "");
    let attempt = this._dials.get(key);
    if (!attempt) {
      attempt = new DialAttempt(this, {
        secret,
        expectId: id,
        onEnd: (done2) => {
          if (this._dials.get(key) === done2) this._dials.delete(key);
        }
      });
      this._dials.set(key, attempt);
      attempt.start();
    }
    return attempt.wait({ timeout, signal });
  }
  // Sai da sala sem destruir a instância: fecha todas as conexões (os peers
  // recebem 'peerclose' e transferências em andamento falham com PEER_CLOSED),
  // avisa o tracker (evento 'stopped') e para os anúncios. Nada é gasto
  // enquanto pausada: sem ofertas, conexões nem heartbeat. Listeners e opções
  // são mantidos; resume() (ou start()) volta para a sala.
  // Enquanto pausada a instância também não é encontrada: quem quiser falar
  // com ela precisa esperar o resume().
  pause() {
    if (this.destroyed || this.paused) return;
    this.paused = true;
    debug("pause");
    this._leave();
  }
  // Volta para a sala depois de pause(). Resolve como start(). Sem efeito
  // (resolve na hora) se a instância não está pausada.
  resume() {
    if (this.destroyed) return Promise.reject(new PeerlinkError("PEER_CLOSED", "Instance destroyed"));
    if (!this.paused) return Promise.resolve();
    debug("resume");
    this.paused = false;
    const tasks = [];
    if (this._roomWanted) tasks.push(this.start());
    if (this._listen) tasks.push(this._syncListen());
    return Promise.all(tasks).then(() => {
    });
  }
  // Fecha conexões, timers e o cliente do tracker (comum a pause e destroy).
  _leave() {
    this._finishStart();
    const reason = this.destroyed ? "Instance destroyed" : "Instance paused";
    for (const attempt of [...this._dials.values()]) attempt.fail(new PeerlinkError("PEER_CLOSED", reason));
    this._dials.clear();
    if (this._relayConnect) this._relayConnect.failAll(new PeerlinkError("PEER_CLOSED", reason));
    const handles = /* @__PURE__ */ new Set([...this._handles, ...this.peers.values()]);
    const closeReason = this.destroyed ? "destroyed" : "paused";
    for (const peer of handles) {
      try {
        if (typeof peer._close === "function") peer._close(closeReason);
        else peer.close();
      } catch (e) {
      }
    }
    this._handles.clear();
    this.peers.clear();
    this._room.stop();
    if (this._relayFallback) this._relayFallback.stop();
    if (this._relay) this._relay.stop();
    if (this._listen) this._stopListen(this._listen);
  }
  destroy() {
    this.destroyed = true;
    this._leave();
    this._trackerSockets.releaseAll();
    this.removeAllListeners();
  }
  // Reconecta agora os trackers caídos, zerando o backoff deles, e anuncia
  // (sem peers, reinicia o backoff de anúncios). Os trackers conectados não
  // são tocados; os que estão calados há mais de trackerReconnect.timeout
  // recebem um anúncio, e sem resposta o socket é reciclado. Sem efeito
  // pausada ou destruída. No browser, 'online' e a volta à aba são tratados
  // sozinhos, uma vez por processo (ver wakeAll em trackerSockets.js).
  reconnect() {
    if (this.destroyed || this.paused) return;
    this._trackerSockets.reconnect();
    if (this._relay) this._relay.reconnect();
  }
  // Pede mais peers ao tracker agora. Resolve com o mapa de peers quando o
  // tracker responder (ou após REQUEST_PEERS_TIMEOUT). As conexões novas
  // continuam chegando depois, via 'peerconnect'.
  requestMorePeers() {
    return new Promise((resolve) => {
      const client2 = this._room.client;
      if (!client2 || this.destroyed) return resolve(this.peers);
      let timer = null;
      const done2 = () => {
        clearTimeout(timer);
        if (client2.removeListener) client2.removeListener("update", done2);
        else client2.off("update", done2);
        resolve(this.peers);
      };
      client2.on("update", done2);
      timer = unrefTimer(setTimeout(done2, REQUEST_PEERS_TIMEOUT));
      try {
        this._room.update({ force: true });
      } catch (e) {
        done2();
      }
      this._room.kickAnnounce();
    });
  }
  // --- Relay: mensagens para a sala e para um peer ----------------------------
  _requireRelay() {
    if (!this._relayMsg) throw new PeerlinkError("RELAY_FAILED", "The relay option is not set");
    if (this.destroyed) throw new PeerlinkError("PEER_CLOSED", "Instance destroyed");
  }
  // Envia para a sala (ou para quem assina `topic`). Resolve quando sai para o
  // servidor, não quando chega. Sem relay conectado: RELAY_FAILED.
  async broadcast(data, opts) {
    this._requireRelay();
    return this._relayMsg.broadcast(data, opts);
  }
  // Mensagem pequena para um peer, pelo relay. Resolve no envio; se o peer não
  // estiver na sala, o servidor avisa depois ('relaywarning' com UNREACHABLE).
  async sendTo(peerId, data) {
    this._requireRelay();
    return this._relayMsg.sendTo(peerId, data);
  }
  // Assina um tópico (por nome). Vale até unsubscribe(), inclusive depois de
  // quedas, pause/resume e troca de sala. A sala inteira ('') é sempre assinada.
  subscribe(topic) {
    this._requireRelay();
    this._relayMsg.subscribe(topic);
  }
  unsubscribe(topic) {
    this._requireRelay();
    this._relayMsg.unsubscribe(topic);
  }
  // Abre uma conexão WebRTC com um peer da sala, sinalizada pelo relay. Com uma
  // conexão viva a ele (de qualquer origem), resolve com ela. Chamadas para o
  // mesmo peer compartilham a tentativa. timeout (ms, padrão 30 s; Infinity =
  // sem limite) → TIMEOUT; signal → ABORTED; peer fora da sala → UNREACHABLE;
  // peer com acceptConnections: false → REJECTED.
  async connectTo(peerId, opts) {
    this._requireRelay();
    if (this.paused) throw new PeerlinkError("PEER_CLOSED", "Instance paused");
    return this._relayConnect.connectTo(peerId, opts);
  }
  send(peer, msg, opts) {
    return peer.msg.send(msg, opts);
  }
  sendFile(peer, source, opts) {
    return peer.files.sendFile(source, opts);
  }
  createStream(peer, meta) {
    return peer.streams.createStream(meta);
  }
  // Áudio/vídeo via renegociação WebRTC (apenas browser).
  sendMedia(peer, stream2, meta) {
    return peer.media.sendMedia(stream2, meta);
  }
};
const fromNumH = (n) => n / 2 ** 32 | 0;
const fromNumL = (n) => n >>> 0;
function setU64FromNum(view, byteOffset, n, isLE2) {
  const h = fromNumH(n);
  const l = fromNumL(n);
  view.setUint32(byteOffset, isLE2 ? l : h, isLE2);
  view.setUint32(byteOffset + 4, isLE2 ? h : l, isLE2);
}
function isBytes$1(a) {
  return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in a && a.BYTES_PER_ELEMENT === 1;
}
const atitle$1 = (title) => title ? `"${title}" ` : "";
function anumber$1(n, title = "") {
  if (typeof n !== "number")
    throw new TypeError(atitle$1(title) + "expected number, got " + typeof n);
  if (!Number.isSafeInteger(n) || n < 0)
    throw new RangeError(atitle$1(title) + "expected integer >= 0, got " + n);
  return n;
}
function abytes$1(value, length, title = "") {
  if (isBytes$1(value) && length === void 0)
    return value;
  const bytes = isBytes$1(value);
  const ofLen = "";
  const got = bytes ? `length=${value.length}` : `type=${typeof value}`;
  const message = atitle$1(title) + "expected Uint8Array" + ofLen + ", got " + got;
  if (!bytes)
    throw new TypeError(message);
  throw new RangeError(message);
}
function ahash(h) {
  if (typeof h !== "function" || typeof h.create !== "function")
    throw new TypeError("expected hash wrapped by utils.createHasher");
  anumber$1(h.outputLen);
  anumber$1(h.blockLen);
  if (h.outputLen < 1 || h.blockLen < 1)
    throw new Error("hash blockLen / outputLen must be >= 1");
}
const aobject = (value, label) => {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new TypeError((label === "object" ? "" : `"${label}" `) + "expected object, got type=" + typeof value);
};
const aopts = (value, label) => {
  aobject(value, label);
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null)
    throw new TypeError(`"${label}" expected plain object`);
  if (Object.hasOwn(value, "__proto__"))
    throw new TypeError(`"${label}.__proto__" is not allowed`);
};
function aexists(instance, checkFinished = true) {
  if (instance.destroyed)
    throw new Error("hash was destroyed");
  if (checkFinished && instance.finished)
    throw new Error("digest() was already called");
}
function aoutput(out, instance) {
  abytes$1(out, void 0, "output");
  const min2 = instance.outputLen;
  if (!(out.length >= min2)) {
    throw new RangeError('"output" expected length >= ' + min2);
  }
}
function clean$1(...arrays) {
  for (let i = 0; i < arrays.length; i++) {
    arrays[i].fill(0);
  }
}
function createView(arr) {
  return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
}
function rotr(word, shift) {
  return word << 32 - shift | word >>> shift;
}
function rotl(word, shift) {
  return word << shift | word >>> 32 - shift >>> 0;
}
const hasHexBuiltin = /* @__PURE__ */ (() => (
  // @ts-ignore
  typeof Uint8Array.from([]).toHex === "function" && typeof Uint8Array.fromHex === "function"
))();
const hexes = /* @__PURE__ */ Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));
function bytesToHex(bytes) {
  abytes$1(bytes);
  if (hasHexBuiltin)
    return bytes.toHex();
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += hexes[bytes[i]];
  }
  return hex;
}
function utf8ToBytes(str) {
  if (typeof str !== "string")
    throw new TypeError("string expected");
  const encoded = new TextEncoder().encode(str);
  try {
    return new Uint8Array(encoded);
  } finally {
    clean$1(encoded);
  }
}
function checkOpts(defaults, opts, title = "opts") {
  aopts(defaults, "defaults");
  if (opts !== void 0)
    aopts(opts, title);
  const merged = Object.assign(/* @__PURE__ */ Object.create(null), defaults, opts);
  return merged;
}
function createHasher(hashCons, info = {}) {
  if (typeof hashCons !== "function")
    throw new TypeError('"hashCons" expected function, got type=' + typeof hashCons);
  info = checkOpts({}, info, "info");
  const hashC = (msg, opts) => hashCons(opts).update(msg).digest();
  const tmp = hashCons(void 0);
  hashC.outputLen = tmp.outputLen;
  hashC.blockLen = tmp.blockLen;
  hashC.canXOF = tmp.canXOF;
  hashC.create = (opts) => hashCons(opts);
  Object.assign(hashC, info);
  return Object.freeze(hashC);
}
const oidNist = (suffix) => ({
  // Current NIST hashAlgs suffixes used here fit in one DER subidentifier octet.
  // Larger suffix values would need base-128 OID encoding and a different length byte.
  oid: Uint8Array.from([6, 9, 96, 134, 72, 1, 101, 3, 4, 2, suffix])
});
function Chi(a, b, c) {
  return a & b ^ ~a & c;
}
function Maj(a, b, c) {
  return a & b ^ a & c ^ b & c;
}
class HashMD {
  constructor(blockLen, outputLen, padOffset, isLE2) {
    __publicField(this, "blockLen");
    __publicField(this, "outputLen");
    __publicField(this, "canXOF", false);
    __publicField(this, "padOffset");
    __publicField(this, "isLE");
    // For partial updates less than block size
    __publicField(this, "buffer");
    __publicField(this, "view");
    __publicField(this, "finished", false);
    __publicField(this, "length", 0);
    __publicField(this, "pos", 0);
    __publicField(this, "destroyed", false);
    this.blockLen = blockLen;
    this.outputLen = outputLen;
    this.padOffset = padOffset;
    this.isLE = isLE2;
    this.buffer = new Uint8Array(blockLen);
    this.view = createView(this.buffer);
  }
  update(data) {
    aexists(this);
    abytes$1(data);
    const { view, buffer, blockLen } = this;
    const len = data.length;
    let processed = false;
    for (let pos = 0; pos < len; ) {
      const take = Math.min(blockLen - this.pos, len - pos);
      if (take === blockLen) {
        const dataView = createView(data);
        for (; blockLen <= len - pos; pos += blockLen)
          this.process(dataView, pos);
        processed = true;
        continue;
      }
      buffer.set(pos === 0 && take === len ? data : data.subarray(pos, pos + take), this.pos);
      this.pos += take;
      pos += take;
      if (this.pos === blockLen) {
        this.process(view, 0);
        this.pos = 0;
        processed = true;
      }
    }
    this.length += data.length;
    if (processed)
      this.roundClean();
    return this;
  }
  digestInto(out) {
    aexists(this);
    aoutput(out, this);
    this.finished = true;
    const { buffer, view, blockLen, isLE: isLE2 } = this;
    let { pos } = this;
    buffer[pos++] = 128;
    buffer.fill(0, pos);
    if (this.padOffset > blockLen - pos) {
      this.process(view, 0);
      buffer.fill(0);
    }
    setU64FromNum(view, blockLen - 8, this.length * 8, isLE2);
    this.process(view, 0);
    this.roundClean();
    const oview = out === buffer ? view : createView(out);
    const len = this.outputLen;
    const outLen = len / 4;
    const state2 = this.get();
    if (len % 4 || outLen > state2.length)
      throw new Error("invalid outputLen");
    for (let i = 0; i < outLen; i++)
      oview.setUint32(4 * i, state2[i], isLE2);
  }
  digest() {
    const { buffer, outputLen } = this;
    this.digestInto(buffer);
    const res = buffer.slice(0, outputLen);
    this.destroy();
    return res;
  }
  _cloneIntoMeta(to) {
    const { buffer, length, finished, destroyed, pos } = this;
    to.destroyed = destroyed;
    to.finished = finished;
    to.length = length;
    to.pos = pos;
    if (pos)
      to.buffer.set(buffer);
    return to;
  }
  clone() {
    return this._cloneInto();
  }
}
const SHA256_IV = /* @__PURE__ */ Uint32Array.from([
  1779033703,
  3144134277,
  1013904242,
  2773480762,
  1359893119,
  2600822924,
  528734635,
  1541459225
]);
const SHA256_K = /* @__PURE__ */ Uint32Array.from([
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
]);
const SHA256_W = /* @__PURE__ */ new Uint32Array(64);
class SHA2_32B extends HashMD {
  constructor(outputLen, IV) {
    super(64, outputLen, 8, false);
    // We cannot use array here since array allows indexing by variable
    // which means optimizer/compiler cannot use registers.
    // Numeric initializers matter: starting the fields as `undefined` changes
    // V8's field representation and makes sha256 3x slower (measured).
    __publicField(this, "A", 0);
    __publicField(this, "B", 0);
    __publicField(this, "C", 0);
    __publicField(this, "D", 0);
    __publicField(this, "E", 0);
    __publicField(this, "F", 0);
    __publicField(this, "G", 0);
    __publicField(this, "H", 0);
    this.A = IV[0] | 0;
    this.B = IV[1] | 0;
    this.C = IV[2] | 0;
    this.D = IV[3] | 0;
    this.E = IV[4] | 0;
    this.F = IV[5] | 0;
    this.G = IV[6] | 0;
    this.H = IV[7] | 0;
  }
  get() {
    const { A, B, C, D, E, F, G, H } = this;
    return [A, B, C, D, E, F, G, H];
  }
  // prettier-ignore
  set(A, B, C, D, E, F, G, H) {
    this.A = A | 0;
    this.B = B | 0;
    this.C = C | 0;
    this.D = D | 0;
    this.E = E | 0;
    this.F = F | 0;
    this.G = G | 0;
    this.H = H | 0;
  }
  _cloneInto(to) {
    (to || (to = new this.constructor())).set(...this.get());
    return this._cloneIntoMeta(to);
  }
  process(view, offset) {
    for (let i = 0; i < 16; i++, offset += 4)
      SHA256_W[i] = view.getUint32(offset, false);
    for (let i = 16; i < 64; i++) {
      const W15 = SHA256_W[i - 15];
      const W22 = SHA256_W[i - 2];
      const s0 = rotr(W15, 7) ^ rotr(W15, 18) ^ W15 >>> 3;
      const s1 = rotr(W22, 17) ^ rotr(W22, 19) ^ W22 >>> 10;
      SHA256_W[i] = s1 + SHA256_W[i - 7] + s0 + SHA256_W[i - 16] | 0;
    }
    let { A, B, C, D, E, F, G, H } = this;
    for (let i = 0; i < 64; i++) {
      const sigma1 = rotr(E, 6) ^ rotr(E, 11) ^ rotr(E, 25);
      const T1 = H + sigma1 + Chi(E, F, G) + SHA256_K[i] + SHA256_W[i] | 0;
      const sigma0 = rotr(A, 2) ^ rotr(A, 13) ^ rotr(A, 22);
      const T2 = sigma0 + Maj(A, B, C) | 0;
      H = G;
      G = F;
      F = E;
      E = D + T1 | 0;
      D = C;
      C = B;
      B = A;
      A = T1 + T2 | 0;
    }
    A = A + this.A | 0;
    B = B + this.B | 0;
    C = C + this.C | 0;
    D = D + this.D | 0;
    E = E + this.E | 0;
    F = F + this.F | 0;
    G = G + this.G | 0;
    H = H + this.H | 0;
    this.set(A, B, C, D, E, F, G, H);
  }
  roundClean() {
    clean$1(SHA256_W);
  }
  destroy() {
    this.destroyed = true;
    this.set(0, 0, 0, 0, 0, 0, 0, 0);
    clean$1(this.buffer);
  }
}
class _SHA256 extends SHA2_32B {
  constructor() {
    super(32, SHA256_IV);
  }
}
const sha256 = /* @__PURE__ */ createHasher(
  () => new _SHA256(),
  /* @__PURE__ */ oidNist(1)
);
const SHA1_IV = /* @__PURE__ */ Uint32Array.from([
  1732584193,
  4023233417,
  2562383102,
  271733878,
  3285377520
]);
const SHA1_W = /* @__PURE__ */ new Uint32Array(80);
class _SHA1 extends HashMD {
  constructor() {
    super(64, 20, 8, false);
    __publicField(this, "A", SHA1_IV[0] | 0);
    __publicField(this, "B", SHA1_IV[1] | 0);
    __publicField(this, "C", SHA1_IV[2] | 0);
    __publicField(this, "D", SHA1_IV[3] | 0);
    __publicField(this, "E", SHA1_IV[4] | 0);
  }
  get() {
    const { A, B, C, D, E } = this;
    return [A, B, C, D, E];
  }
  set(A, B, C, D, E) {
    this.A = A | 0;
    this.B = B | 0;
    this.C = C | 0;
    this.D = D | 0;
    this.E = E | 0;
  }
  _cloneInto(to) {
    (to || (to = new this.constructor())).set(...this.get());
    return this._cloneIntoMeta(to);
  }
  process(view, offset) {
    for (let i = 0; i < 16; i++, offset += 4)
      SHA1_W[i] = view.getUint32(offset, false);
    for (let i = 16; i < 80; i++)
      SHA1_W[i] = rotl(SHA1_W[i - 3] ^ SHA1_W[i - 8] ^ SHA1_W[i - 14] ^ SHA1_W[i - 16], 1);
    let { A, B, C, D, E } = this;
    for (let i = 0; i < 80; i++) {
      let F, K;
      if (i < 20) {
        F = Chi(B, C, D);
        K = 1518500249;
      } else if (i < 40) {
        F = B ^ C ^ D;
        K = 1859775393;
      } else if (i < 60) {
        F = Maj(B, C, D);
        K = 2400959708;
      } else {
        F = B ^ C ^ D;
        K = 3395469782;
      }
      const T = rotl(A, 5) + F + E + K + SHA1_W[i] | 0;
      E = D;
      D = C;
      C = rotl(B, 30);
      B = A;
      A = T;
    }
    A = A + this.A | 0;
    B = B + this.B | 0;
    C = C + this.C | 0;
    D = D + this.D | 0;
    E = E + this.E | 0;
    this.set(A, B, C, D, E);
  }
  roundClean() {
    clean$1(SHA1_W);
  }
  destroy() {
    this.destroyed = true;
    this.set(0, 0, 0, 0, 0);
    clean$1(this.buffer);
  }
}
const sha1 = /* @__PURE__ */ createHasher(() => new _SHA1());
class _HMAC {
  constructor(hash, key) {
    __publicField(this, "oHash");
    __publicField(this, "iHash");
    __publicField(this, "blockLen");
    __publicField(this, "outputLen");
    __publicField(this, "canXOF", false);
    __publicField(this, "finished", false);
    __publicField(this, "destroyed", false);
    ahash(hash);
    abytes$1(key, void 0, "key");
    this.iHash = hash.create();
    if (typeof this.iHash.update !== "function")
      throw new Error("expected Hash instance");
    this.blockLen = this.iHash.blockLen;
    this.outputLen = this.iHash.outputLen;
    const blockLen = this.blockLen;
    const pad = new Uint8Array(blockLen);
    pad.set(key.length > blockLen ? hash.create().update(key).digest() : key);
    for (let i = 0; i < pad.length; i++)
      pad[i] ^= 54;
    this.iHash.update(pad);
    this.oHash = hash.create();
    for (let i = 0; i < pad.length; i++)
      pad[i] ^= 54 ^ 92;
    this.oHash.update(pad);
    clean$1(pad);
  }
  update(buf) {
    aexists(this);
    this.iHash.update(buf);
    return this;
  }
  digestInto(out) {
    aexists(this);
    aoutput(out, this);
    this.finished = true;
    const buf = out.subarray(0, this.outputLen);
    this.iHash.digestInto(buf);
    this.oHash.update(buf);
    this.oHash.digestInto(buf);
    this.destroy();
  }
  digest() {
    const out = new Uint8Array(this.oHash.outputLen);
    this.digestInto(out);
    return out;
  }
  _cloneInto(to) {
    to || (to = Object.create(Object.getPrototypeOf(this), {}));
    const { oHash, iHash, finished, destroyed, blockLen, outputLen, canXOF } = this;
    to = to;
    to.finished = finished;
    to.destroyed = destroyed;
    to.blockLen = blockLen;
    to.outputLen = outputLen;
    to.canXOF = canXOF;
    to.oHash = oHash._cloneInto(to.oHash);
    to.iHash = iHash._cloneInto(to.iHash);
    return to;
  }
  clone() {
    return this._cloneInto();
  }
  destroy() {
    this.destroyed = true;
    this.oHash.destroy();
    this.iHash.destroy();
  }
}
const hmac = /* @__PURE__ */ (() => {
  const hmac_ = (hash, key, message) => new _HMAC(hash, key).update(message).digest();
  hmac_.create = (hash, key) => new _HMAC(hash, key);
  return hmac_;
})();
const HKDF_COUNTER = /* @__PURE__ */ Uint8Array.of(0);
const EMPTY_BUFFER = /* @__PURE__ */ Uint8Array.of();
function expand(hash, prk, info, length = 32, _recycled) {
  ahash(hash);
  anumber$1(length, "length");
  abytes$1(prk, void 0, "prk");
  const olen = hash.outputLen;
  if (prk.length < olen)
    throw new Error('"prk" must be at least HashLen octets');
  if (length > 255 * olen)
    throw new Error("Length must be <= 255*HashLen");
  const blocks = Math.ceil(length / olen);
  if (info === void 0)
    info = EMPTY_BUFFER;
  else
    abytes$1(info, void 0, "info");
  if (!blocks) {
    if (_recycled)
      clean$1(prk);
    return new Uint8Array();
  }
  const okm = _recycled && blocks === 1 ? prk : new Uint8Array(blocks * olen);
  const { iHash, oHash } = hmac.create(hash, prk);
  const T = _recycled ? prk : new Uint8Array(olen);
  const worker = blocks > 1 ? (_recycled == null ? void 0 : _recycled.iHash) || hash.create() : void 0;
  for (let counter = 0; counter < blocks - 1; counter++) {
    HKDF_COUNTER[0] = counter + 1;
    const iWork = iHash._cloneInto(worker);
    if (counter)
      iWork.update(T);
    iWork.update(info).update(HKDF_COUNTER).digestInto(T);
    oHash._cloneInto(worker).update(T).digestInto(T);
    okm.set(T, olen * counter);
  }
  HKDF_COUNTER[0] = blocks;
  if (blocks > 1)
    iHash.update(T);
  iHash.update(info).update(HKDF_COUNTER).digestInto(T);
  oHash.update(T).digestInto(T);
  okm.set(T, olen * (blocks - 1));
  iHash.destroy();
  oHash.destroy();
  worker == null ? void 0 : worker.destroy();
  if (T !== okm)
    clean$1(T);
  clean$1(HKDF_COUNTER);
  if (length === okm.length)
    return okm;
  const res = okm.slice(0, length);
  clean$1(okm);
  return res;
}
const hkdf = (hash, ikm, salt, info, length) => {
  ahash(hash);
  if (salt === void 0)
    salt = new Uint8Array(hash.outputLen);
  const HMAC = hmac.create(hash, salt).update(ikm);
  return expand(hash, HMAC.digest(), info, length, HMAC);
};
/*! noble-ciphers - MIT License (c) 2023 Paul Miller (paulmillr.com) */
function isBytes(a) {
  return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in a && a.BYTES_PER_ELEMENT === 1;
}
const atitle = (title) => title ? `"${title}" ` : "";
function anumber(n, title = "") {
  if (typeof n !== "number")
    throw new TypeError(atitle(title) + "expected number, got " + typeof n);
  if (!Number.isSafeInteger(n) || n < 0)
    throw new RangeError(atitle(title) + "expected integer >= 0, got " + n);
  return n;
}
function abytes(value, length, title = "") {
  if (isBytes(value) && (length === void 0 || value.length === length))
    return value;
  if (length !== void 0)
    anumber(length, "length");
  const bytes = isBytes(value);
  const ofLen = length !== void 0 ? ` of length ${length}` : "";
  const got = bytes ? `length=${value.length}` : `type=${typeof value}`;
  const message = atitle(title) + "expected Uint8Array" + ofLen + ", got " + got;
  if (!bytes)
    throw new TypeError(message);
  throw new RangeError(message);
}
function clean(...arrays) {
  for (let i = 0; i < arrays.length; i++) {
    arrays[i].fill(0);
  }
}
const isLE = /* @__PURE__ */ (() => new Uint8Array(new Uint32Array([287454020]).buffer)[0] === 68)();
function byteSwap(word) {
  return word << 24 & 4278190080 | word << 8 & 16711680 | word >>> 8 & 65280 | word >>> 24 & 255;
}
function equalBytes(a, b) {
  a = abytes(a);
  b = abytes(b);
  if (a.length !== b.length)
    return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++)
    diff |= a[i] ^ b[i];
  return diff === 0;
}
function _checkExtraAAD(args, withAAD, start = 0) {
  for (let i = start; i < args.length; i++) {
    if (isBytes(args[i]))
      throw new TypeError(withAAD ? "AAD expected as a single argument" : "AAD not supported");
  }
}
function _consumeEncryption(consumed) {
  if (!consumed)
    return true;
  const error = new Error("cannot encrypt() twice with same key + nonce");
  Object.defineProperty(error, "code", { value: "ERR_CIPHER_ENCRYPT_TWICE" });
  throw error;
}
const wrapCipher = /* @__NO_SIDE_EFFECTS__ */ (params, constructor) => {
  function wrappedCipher(key, ...args) {
    abytes(key, void 0, "key");
    if (params.nonceLength !== void 0) {
      const nonce = args[0];
      abytes(nonce, params.varSizeNonce ? void 0 : params.nonceLength, "nonce");
      args[0] = copyBytes(nonce);
    }
    const tagl = params.tagLength;
    const aadStart = params.nonceLength !== void 0 ? 1 : 0;
    if (!params.withAAD)
      _checkExtraAAD(args, false, aadStart);
    if (params.withAAD && args[aadStart] !== void 0)
      abytes(args[aadStart], void 0, "AAD");
    const cipher = constructor(key, ...args);
    const checkOutput = (fnLength, output) => {
      if (output !== void 0) {
        if (fnLength !== 2)
          throw new TypeError("cipher output not supported");
        abytes(output, void 0, "output");
      }
    };
    let consumed = false;
    const wrCipher = {
      encrypt(data, output) {
        consumed = _consumeEncryption(consumed);
        abytes(data, void 0, "data");
        checkOutput(cipher.encrypt.length, output);
        return cipher.encrypt(data, output);
      },
      decrypt(data, output) {
        abytes(data, void 0, "data");
        if (tagl && data.length < tagl)
          throw new Error('"ciphertext" expected length >= tagLength=' + tagl);
        checkOutput(cipher.decrypt.length, output);
        return cipher.decrypt(data, output);
      }
    };
    return wrCipher;
  }
  Object.assign(wrappedCipher, params);
  return wrappedCipher;
};
function copyBytes(bytes) {
  abytes(bytes);
  const res = new Uint8Array(bytes.length);
  res.set(bytes);
  return res;
}
const BLOCK_SIZE$1 = 16;
const BIG_THRESHOLD = 512;
const R8 = /* @__PURE__ */ (() => {
  const t = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    let r = 0;
    for (let b = 0; b < 8; b++)
      if (i & 1 << b)
        r ^= 3774873600 >>> 7 - b;
    t[i] = r;
  }
  return t;
})();
const W0 = /* @__PURE__ */ new Int32Array(1024);
const W1 = /* @__PURE__ */ new Int32Array(1024);
const W2 = /* @__PURE__ */ new Int32Array(1024);
const W3 = /* @__PURE__ */ new Int32Array(1024);
const ST = /* @__PURE__ */ new Int32Array(4);
const PAD = /* @__PURE__ */ new Uint8Array(BLOCK_SIZE$1);
const be32 = (b, i) => b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3];
const rbe32 = (b, i) => b[i + 3] << 24 | b[i + 2] << 16 | b[i + 1] << 8 | b[i];
const putBE32 = (o, off, v) => {
  o[off] = v >>> 24;
  o[off + 1] = v >>> 16;
  o[off + 2] = v >>> 8;
  o[off + 3] = v;
};
function fillTables(w0, w1, w2, w3, tables, bits, h0, h1, h2, h3) {
  const n = 1 << bits;
  for (let t = 0; t < tables; t++) {
    const off = t * n;
    w0[off] = 0;
    w1[off] = 0;
    w2[off] = 0;
    w3[off] = 0;
    for (let bit = n >>> 1; bit >= 1; bit >>>= 1) {
      const idx = off + bit;
      w0[idx] = h0;
      w1[idx] = h1;
      w2[idx] = h2;
      w3[idx] = h3;
      const m = -(h3 & 1);
      h3 = h3 >>> 1 | h2 << 31;
      h2 = h2 >>> 1 | h1 << 31;
      h1 = h1 >>> 1 | h0 << 31;
      h0 = h0 >>> 1 ^ 3774873600 & m;
    }
    for (let i = 2; i < n; i <<= 1) {
      const bi = off + i;
      const b0 = w0[bi];
      const b1 = w1[bi];
      const b2 = w2[bi];
      const b3 = w3[bi];
      for (let j = 1; j < i; j++) {
        const ji = off + j;
        const di = bi + j;
        w0[di] = b0 ^ w0[ji];
        w1[di] = b1 ^ w1[ji];
        w2[di] = b2 ^ w2[ji];
        w3[di] = b3 ^ w3[ji];
      }
    }
  }
}
function mulBlock(w0, w1, w2, w3, big, s0, s1, s2, s3) {
  let z0 = 0;
  let z1 = 0;
  let z2 = 0;
  let z3 = 0;
  for (let wi = 3; wi >= 0; wi--) {
    let w = wi === 3 ? s3 : wi === 2 ? s2 : wi === 1 ? s1 : s0;
    if (big) {
      if (wi < 3) {
        const a = z3;
        z3 = z2;
        z2 = z1;
        z1 = z0 ^ a << 31 ^ a << 30 ^ a << 25;
        z0 = a ^ a >>> 1 ^ a >>> 2 ^ a >>> 7;
      }
      const i0 = w >>> 24;
      const i1 = (w >>> 16 & 255) + 256;
      const i2 = (w >>> 8 & 255) + 512;
      const i3 = (w & 255) + 768;
      z0 ^= w0[i0] ^ w0[i1] ^ w0[i2] ^ w0[i3];
      z1 ^= w1[i0] ^ w1[i1] ^ w1[i2] ^ w1[i3];
      z2 ^= w2[i0] ^ w2[i1] ^ w2[i2] ^ w2[i3];
      z3 ^= w3[i0] ^ w3[i1] ^ w3[i2] ^ w3[i3];
    } else {
      for (let k = 0; k < 4; k++) {
        const r = R8[z3 & 255];
        z3 = z3 >>> 8 | z2 << 24;
        z2 = z2 >>> 8 | z1 << 24;
        z1 = z1 >>> 8 | z0 << 24;
        z0 = z0 >>> 8 ^ r;
        const hi = w >>> 4 & 15;
        const lo = (w & 15) + 16;
        z0 ^= w0[hi] ^ w0[lo];
        z1 ^= w1[hi] ^ w1[lo];
        z2 ^= w2[hi] ^ w2[lo];
        z3 ^= w3[hi] ^ w3[lo];
        w >>>= 8;
      }
    }
  }
  ST[0] = z0;
  ST[1] = z1;
  ST[2] = z2;
  ST[3] = z3;
}
function qm8ScratchBlocks(data, fullBytes, rev) {
  let s0 = ST[0], s1 = ST[1], s2 = ST[2], s3 = ST[3];
  {
    for (let p = 0; p < fullBytes; p += 16) {
      let i0 = s3 >>> 24 ^ data[p + 12], i1 = ((s3 >>> 16 ^ data[p + 13]) & 255) + 256;
      let i2 = ((s3 >>> 8 ^ data[p + 14]) & 255) + 512, i3 = ((s3 ^ data[p + 15]) & 255) + 768;
      let z0 = W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3], z1 = W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
      let z2 = W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3], z3 = W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
      let a = z3;
      z3 = z2;
      z2 = z1;
      z1 = z0 ^ a << 31 ^ a << 30 ^ a << 25;
      z0 = a ^ a >>> 1 ^ a >>> 2 ^ a >>> 7;
      i0 = s2 >>> 24 ^ data[p + 8];
      i1 = ((s2 >>> 16 ^ data[p + 9]) & 255) + 256;
      i2 = ((s2 >>> 8 ^ data[p + 10]) & 255) + 512;
      i3 = ((s2 ^ data[p + 11]) & 255) + 768;
      z0 ^= W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3];
      z1 ^= W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
      z2 ^= W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3];
      z3 ^= W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
      a = z3;
      z3 = z2;
      z2 = z1;
      z1 = z0 ^ a << 31 ^ a << 30 ^ a << 25;
      z0 = a ^ a >>> 1 ^ a >>> 2 ^ a >>> 7;
      i0 = s1 >>> 24 ^ data[p + 4];
      i1 = ((s1 >>> 16 ^ data[p + 5]) & 255) + 256;
      i2 = ((s1 >>> 8 ^ data[p + 6]) & 255) + 512;
      i3 = ((s1 ^ data[p + 7]) & 255) + 768;
      z0 ^= W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3];
      z1 ^= W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
      z2 ^= W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3];
      z3 ^= W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
      a = z3;
      z3 = z2;
      z2 = z1;
      z1 = z0 ^ a << 31 ^ a << 30 ^ a << 25;
      z0 = a ^ a >>> 1 ^ a >>> 2 ^ a >>> 7;
      i0 = s0 >>> 24 ^ data[p];
      i1 = ((s0 >>> 16 ^ data[p + 1]) & 255) + 256;
      i2 = ((s0 >>> 8 ^ data[p + 2]) & 255) + 512;
      i3 = ((s0 ^ data[p + 3]) & 255) + 768;
      s0 = z0 ^ W0[i0] ^ W0[i1] ^ W0[i2] ^ W0[i3];
      s1 = z1 ^ W1[i0] ^ W1[i1] ^ W1[i2] ^ W1[i3];
      s2 = z2 ^ W2[i0] ^ W2[i1] ^ W2[i2] ^ W2[i3];
      s3 = z3 ^ W3[i0] ^ W3[i1] ^ W3[i2] ^ W3[i3];
    }
  }
  ST[0] = s0;
  ST[1] = s1;
  ST[2] = s2;
  ST[3] = s3;
}
function _ghashScratchInit(h0, h1, h2, h3, totalLen) {
  ST[0] = 0;
  ST[1] = 0;
  ST[2] = 0;
  ST[3] = 0;
  const big = totalLen > BIG_THRESHOLD;
  fillTables(W0, W1, W2, W3, big ? 4 : 2, big ? 8 : 4, h0, h1, h2, h3);
  return big ? 1024 : 32;
}
function _ghashScratchReset() {
  ST[0] = 0;
  ST[1] = 0;
  ST[2] = 0;
  ST[3] = 0;
}
function _ghashScratchUpdate(wipeLen, data, rev) {
  const len = data.length;
  const full = len - len % BLOCK_SIZE$1;
  if (full > 0) {
    if (wipeLen === 1024) {
      qm8ScratchBlocks(data, full);
    } else {
      for (let p = 0; p < full; p += BLOCK_SIZE$1) {
        {
          mulBlock(W0, W1, W2, W3, false, ST[0] ^ be32(data, p), ST[1] ^ be32(data, p + 4), ST[2] ^ be32(data, p + 8), ST[3] ^ be32(data, p + 12));
        }
      }
    }
  }
  if (full < len) {
    PAD.fill(0);
    PAD.set(data.subarray(full));
    try {
      if (wipeLen === 1024)
        qm8ScratchBlocks(PAD, BLOCK_SIZE$1, rev);
      else if (!rev)
        mulBlock(W0, W1, W2, W3, false, ST[0] ^ be32(PAD, 0), ST[1] ^ be32(PAD, 4), ST[2] ^ be32(PAD, 8), ST[3] ^ be32(PAD, 12));
      else
        ;
    } finally {
      PAD.fill(0);
    }
  }
}
function _ghashScratchWord(wipeLen, w0, w1, w2, w3) {
  mulBlock(W0, W1, W2, W3, wipeLen === 1024, ST[0] ^ w0, ST[1] ^ w1, ST[2] ^ w2, ST[3] ^ w3);
}
function _ghashScratchState() {
  return ST;
}
function _ghashScratchDigest(out, off, m0, m1, m2, m3, rev) {
  putBE32(out, off, ST[0] ^ m0);
  putBE32(out, off + 4, ST[1] ^ m1);
  putBE32(out, off + 8, ST[2] ^ m2);
  putBE32(out, off + 12, ST[3] ^ m3);
}
function _ghashScratchWipe(wipeLen) {
  ST.fill(0);
  PAD.fill(0);
  W0.fill(0, 0, wipeLen);
  W1.fill(0, 0, wipeLen);
  W2.fill(0, 0, wipeLen);
  W3.fill(0, 0, wipeLen);
}
const BLOCK_SIZE = 16;
const POLY = 283;
function validateKeyLength(key) {
  if (![16, 24, 32].includes(key.length))
    throw new Error('"aes key" expected Uint8Array of length 16/24/32, got length=' + key.length);
}
function mul2(n) {
  return n << 1 ^ POLY & -(n >> 7);
}
function mul(a, b) {
  let res = 0;
  for (; b > 0; b >>= 1) {
    res ^= a & -(b & 1);
    a = mul2(a);
  }
  return res;
}
const sbox = /* @__PURE__ */ (() => {
  const t = new Uint8Array(256);
  for (let i = 0, x = 1; i < 256; i++, x ^= mul2(x))
    t[i] = x;
  const box = new Uint8Array(256);
  box[0] = 99;
  for (let i = 0; i < 255; i++) {
    let x = t[255 - i];
    x |= x << 8;
    box[t[i]] = (x ^ x >> 4 ^ x >> 5 ^ x >> 6 ^ x >> 7 ^ 99) & 255;
  }
  clean(t);
  return box;
})();
const rotr32_8 = (n) => n << 24 | n >>> 8;
const rotl32_8 = (n) => n << 8 | n >>> 24;
const genEncT = (shift) => {
  const t = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    const s = sbox[i];
    let v = mul(s, 3) << 24 | s << 16 | s << 8 | mul(s, 2);
    for (let k = 0; k < shift; k++)
      v = rotl32_8(v);
    t[i] = v;
  }
  return t;
};
const TE0 = /* @__PURE__ */ genEncT(0);
const TE1 = /* @__PURE__ */ genEncT(1);
const TE2 = /* @__PURE__ */ genEncT(2);
const TE3 = /* @__PURE__ */ genEncT(3);
const xPowers = /* @__PURE__ */ (() => {
  const p = new Uint8Array(16);
  for (let i = 0, x = 1; i < 16; i++, x = mul2(x))
    p[i] = x;
  return p;
})();
const XK = /* @__PURE__ */ new Int32Array(60);
const BLK = /* @__PURE__ */ new Int32Array(4);
const IO_CHUNK = /* @__PURE__ */ new Int32Array(1024);
const CTR_TAIL = /* @__PURE__ */ new Uint8Array(BLOCK_SIZE);
const AEAD_TAG = /* @__PURE__ */ new Uint8Array(BLOCK_SIZE);
const le32 = (b, i) => b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24;
const putLE32 = (o, i, v) => {
  o[i] = v;
  o[i + 1] = v >>> 8;
  o[i + 2] = v >>> 16;
  o[i + 3] = v >>> 24;
};
const subWord = (w) => sbox[w & 255] | sbox[w >>> 8 & 255] << 8 | sbox[w >>> 16 & 255] << 16 | sbox[w >>> 24] << 24;
function expandKeyInto(key, out) {
  abytes(key, void 0, "aes key");
  validateKeyLength(key);
  const len = key.length;
  const nk = len >>> 2;
  const totalWords = len + 28;
  for (let i = 0, p = 0; i < nk; i++, p += 4)
    out[i] = le32(key, p);
  for (let i = nk; i < totalWords; i++) {
    let t = out[i - 1];
    if (i % nk === 0)
      t = subWord(rotr32_8(t)) ^ xPowers[i / nk - 1];
    else if (nk > 6 && (i & 7) === 4)
      t = subWord(t);
    out[i] = out[i - nk] ^ t;
  }
  return totalWords;
}
function aesEncBlockXK(s0, s1, s2, s3, totalWords) {
  const rkEnd = totalWords - 4;
  s0 ^= XK[0];
  s1 ^= XK[1];
  s2 ^= XK[2];
  s3 ^= XK[3];
  let t0 = 0, t1 = 0, t2 = 0, t3 = 0;
  for (let k = 4; k < rkEnd - 4; k += 8) {
    t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ XK[k];
    t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ XK[k + 1];
    t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ XK[k + 2];
    t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ XK[k + 3];
    s0 = TE0[t0 & 255] ^ TE1[t1 >>> 8 & 255] ^ TE2[t2 >>> 16 & 255] ^ TE3[t3 >>> 24] ^ XK[k + 4];
    s1 = TE0[t1 & 255] ^ TE1[t2 >>> 8 & 255] ^ TE2[t3 >>> 16 & 255] ^ TE3[t0 >>> 24] ^ XK[k + 5];
    s2 = TE0[t2 & 255] ^ TE1[t3 >>> 8 & 255] ^ TE2[t0 >>> 16 & 255] ^ TE3[t1 >>> 24] ^ XK[k + 6];
    s3 = TE0[t3 & 255] ^ TE1[t0 >>> 8 & 255] ^ TE2[t1 >>> 16 & 255] ^ TE3[t2 >>> 24] ^ XK[k + 7];
  }
  t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ XK[rkEnd - 4];
  t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ XK[rkEnd - 3];
  t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ XK[rkEnd - 2];
  t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ XK[rkEnd - 1];
  BLK[0] = (sbox[t0 & 255] | sbox[t1 >>> 8 & 255] << 8 | sbox[t2 >>> 16 & 255] << 16 | sbox[t3 >>> 24] << 24) ^ XK[rkEnd];
  BLK[1] = (sbox[t1 & 255] | sbox[t2 >>> 8 & 255] << 8 | sbox[t3 >>> 16 & 255] << 16 | sbox[t0 >>> 24] << 24) ^ XK[rkEnd + 1];
  BLK[2] = (sbox[t2 & 255] | sbox[t3 >>> 8 & 255] << 8 | sbox[t0 >>> 16 & 255] << 16 | sbox[t1 >>> 24] << 24) ^ XK[rkEnd + 2];
  BLK[3] = (sbox[t3 & 255] | sbox[t0 >>> 8 & 255] << 8 | sbox[t1 >>> 16 & 255] << 16 | sbox[t2 >>> 24] << 24) ^ XK[rkEnd + 3];
}
function ctrChunkR12Univ(r1_t0_base, u0_base, u1_base, u2_base, u3_base, lo, kb, isCtrLE, src32, dst32, p, end, o) {
  const m0 = XK[o], m1 = XK[o + 1], m2 = XK[o + 2], m3 = XK[o + 3];
  const m4 = XK[o + 4], m5 = XK[o + 5], m6 = XK[o + 6], m7 = XK[o + 7];
  const m8 = XK[o + 8], m9 = XK[o + 9], m10 = XK[o + 10], m11 = XK[o + 11];
  const m12 = XK[o + 12], m13 = XK[o + 13], m14 = XK[o + 14], m15 = XK[o + 15];
  const m16 = XK[o + 16], m17 = XK[o + 17], m18 = XK[o + 18], m19 = XK[o + 19];
  const m20 = XK[o + 20], m21 = XK[o + 21], m22 = XK[o + 22], m23 = XK[o + 23];
  const m24 = XK[o + 24], m25 = XK[o + 25], m26 = XK[o + 26], m27 = XK[o + 27];
  const m28 = XK[o + 28], m29 = XK[o + 29], m30 = XK[o + 30], m31 = XK[o + 31];
  const k12 = XK[12], k13 = XK[13], k14 = XK[14], k15 = XK[15];
  const k16 = XK[16], k17 = XK[17], k18 = XK[18], k19 = XK[19];
  const k20 = XK[20], k21 = XK[21], k22 = XK[22], k23 = XK[23];
  const k24 = XK[24], k25 = XK[25], k26 = XK[26], k27 = XK[27];
  for (; p < end; p += 4, lo++) {
    const rt0 = r1_t0_base ^ TE3[lo ^ kb];
    let s0 = u0_base ^ TE0[rt0 & 255];
    let s1 = u1_base ^ TE3[rt0 >>> 24];
    let s2 = u2_base ^ TE2[rt0 >>> 16 & 255];
    let s3 = u3_base ^ TE1[rt0 >>> 8 & 255];
    let t0 = 0, t1 = 0, t2 = 0, t3 = 0;
    if (o > 12) {
      t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ k12;
      t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ k13;
      t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ k14;
      t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ k15;
      s0 = TE0[t0 & 255] ^ TE1[t1 >>> 8 & 255] ^ TE2[t2 >>> 16 & 255] ^ TE3[t3 >>> 24] ^ k16;
      s1 = TE0[t1 & 255] ^ TE1[t2 >>> 8 & 255] ^ TE2[t3 >>> 16 & 255] ^ TE3[t0 >>> 24] ^ k17;
      s2 = TE0[t2 & 255] ^ TE1[t3 >>> 8 & 255] ^ TE2[t0 >>> 16 & 255] ^ TE3[t1 >>> 24] ^ k18;
      s3 = TE0[t3 & 255] ^ TE1[t0 >>> 8 & 255] ^ TE2[t1 >>> 16 & 255] ^ TE3[t2 >>> 24] ^ k19;
      if (o > 20) {
        t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ k20;
        t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ k21;
        t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ k22;
        t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ k23;
        s0 = TE0[t0 & 255] ^ TE1[t1 >>> 8 & 255] ^ TE2[t2 >>> 16 & 255] ^ TE3[t3 >>> 24] ^ k24;
        s1 = TE0[t1 & 255] ^ TE1[t2 >>> 8 & 255] ^ TE2[t3 >>> 16 & 255] ^ TE3[t0 >>> 24] ^ k25;
        s2 = TE0[t2 & 255] ^ TE1[t3 >>> 8 & 255] ^ TE2[t0 >>> 16 & 255] ^ TE3[t1 >>> 24] ^ k26;
        s3 = TE0[t3 & 255] ^ TE1[t0 >>> 8 & 255] ^ TE2[t1 >>> 16 & 255] ^ TE3[t2 >>> 24] ^ k27;
      }
    }
    t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ m0;
    t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ m1;
    t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ m2;
    t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ m3;
    s0 = TE0[t0 & 255] ^ TE1[t1 >>> 8 & 255] ^ TE2[t2 >>> 16 & 255] ^ TE3[t3 >>> 24] ^ m4;
    s1 = TE0[t1 & 255] ^ TE1[t2 >>> 8 & 255] ^ TE2[t3 >>> 16 & 255] ^ TE3[t0 >>> 24] ^ m5;
    s2 = TE0[t2 & 255] ^ TE1[t3 >>> 8 & 255] ^ TE2[t0 >>> 16 & 255] ^ TE3[t1 >>> 24] ^ m6;
    s3 = TE0[t3 & 255] ^ TE1[t0 >>> 8 & 255] ^ TE2[t1 >>> 16 & 255] ^ TE3[t2 >>> 24] ^ m7;
    t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ m8;
    t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ m9;
    t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ m10;
    t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ m11;
    s0 = TE0[t0 & 255] ^ TE1[t1 >>> 8 & 255] ^ TE2[t2 >>> 16 & 255] ^ TE3[t3 >>> 24] ^ m12;
    s1 = TE0[t1 & 255] ^ TE1[t2 >>> 8 & 255] ^ TE2[t3 >>> 16 & 255] ^ TE3[t0 >>> 24] ^ m13;
    s2 = TE0[t2 & 255] ^ TE1[t3 >>> 8 & 255] ^ TE2[t0 >>> 16 & 255] ^ TE3[t1 >>> 24] ^ m14;
    s3 = TE0[t3 & 255] ^ TE1[t0 >>> 8 & 255] ^ TE2[t1 >>> 16 & 255] ^ TE3[t2 >>> 24] ^ m15;
    t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ m16;
    t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ m17;
    t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ m18;
    t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ m19;
    s0 = TE0[t0 & 255] ^ TE1[t1 >>> 8 & 255] ^ TE2[t2 >>> 16 & 255] ^ TE3[t3 >>> 24] ^ m20;
    s1 = TE0[t1 & 255] ^ TE1[t2 >>> 8 & 255] ^ TE2[t3 >>> 16 & 255] ^ TE3[t0 >>> 24] ^ m21;
    s2 = TE0[t2 & 255] ^ TE1[t3 >>> 8 & 255] ^ TE2[t0 >>> 16 & 255] ^ TE3[t1 >>> 24] ^ m22;
    s3 = TE0[t3 & 255] ^ TE1[t0 >>> 8 & 255] ^ TE2[t1 >>> 16 & 255] ^ TE3[t2 >>> 24] ^ m23;
    t0 = TE0[s0 & 255] ^ TE1[s1 >>> 8 & 255] ^ TE2[s2 >>> 16 & 255] ^ TE3[s3 >>> 24] ^ m24;
    t1 = TE0[s1 & 255] ^ TE1[s2 >>> 8 & 255] ^ TE2[s3 >>> 16 & 255] ^ TE3[s0 >>> 24] ^ m25;
    t2 = TE0[s2 & 255] ^ TE1[s3 >>> 8 & 255] ^ TE2[s0 >>> 16 & 255] ^ TE3[s1 >>> 24] ^ m26;
    t3 = TE0[s3 & 255] ^ TE1[s0 >>> 8 & 255] ^ TE2[s1 >>> 16 & 255] ^ TE3[s2 >>> 24] ^ m27;
    dst32[p] = src32[p] ^ (sbox[t0 & 255] | sbox[t1 >>> 8 & 255] << 8 | sbox[t2 >>> 16 & 255] << 16 | sbox[t3 >>> 24] << 24) ^ m28;
    dst32[p + 1] = src32[p + 1] ^ (sbox[t1 & 255] | sbox[t2 >>> 8 & 255] << 8 | sbox[t3 >>> 16 & 255] << 16 | sbox[t0 >>> 24] << 24) ^ m29;
    dst32[p + 2] = src32[p + 2] ^ (sbox[t2 & 255] | sbox[t3 >>> 8 & 255] << 8 | sbox[t0 >>> 16 & 255] << 16 | sbox[t1 >>> 24] << 24) ^ m30;
    dst32[p + 3] = src32[p + 3] ^ (sbox[t3 & 255] | sbox[t0 >>> 8 & 255] << 8 | sbox[t1 >>> 16 & 255] << 16 | sbox[t2 >>> 24] << 24) ^ m31;
  }
}
function ctrWordsXK(totalWords, isCtrLE, isCtr32, c0, c1, c2, c3, src32, dst32, n32) {
  let ctrNum = byteSwap(c3) >>> 0;
  if (n32 <= 8) {
    for (let p2 = 0; p2 < n32; p2 += 4) {
      c3 = byteSwap(ctrNum);
      aesEncBlockXK(c0, c1, c2, c3, totalWords);
      dst32[p2] = src32[p2] ^ BLK[0];
      dst32[p2 + 1] = src32[p2 + 1] ^ BLK[1];
      dst32[p2 + 2] = src32[p2 + 2] ^ BLK[2];
      dst32[p2 + 3] = src32[p2 + 3] ^ BLK[3];
      ctrNum = ctrNum + 1 >>> 0;
    }
    c3 = byteSwap(ctrNum);
    BLK[0] = c0;
    BLK[1] = c1;
    BLK[2] = c2;
    BLK[3] = c3;
    return;
  }
  const k0 = XK[0], k1 = XK[1], k2 = XK[2], k3 = XK[3];
  const k4 = XK[4], k5 = XK[5], k6 = XK[6], k7 = XK[7];
  const k8 = XK[8], k9 = XK[9], k10 = XK[10], k11 = XK[11];
  const o = totalWords - 32;
  const kb = k3 >>> 24;
  let r1_t0_base, r1_t1_part, r1_t2_part, r1_t3_part;
  {
    const s0c = c0 ^ k0, s1c = c1 ^ k1, s2c = c2 ^ k2;
    r1_t0_base = TE0[s0c & 255] ^ TE1[s1c >>> 8 & 255] ^ TE2[s2c >>> 16 & 255] ^ k4;
    r1_t1_part = TE0[s1c & 255] ^ TE1[s2c >>> 8 & 255] ^ TE3[s0c >>> 24] ^ k5;
    r1_t2_part = TE0[s2c & 255] ^ TE2[s0c >>> 16 & 255] ^ TE3[s1c >>> 24] ^ k6;
    r1_t3_part = TE1[s0c >>> 8 & 255] ^ TE2[s1c >>> 16 & 255] ^ TE3[s2c >>> 24] ^ k7;
  }
  let p = 0;
  while (p < n32) {
    const lo = ctrNum & 255;
    const remWords = 256 - lo << 2;
    const end = p + remWords < n32 ? p + remWords : n32;
    let t1i, t2i, t3i;
    {
      const s3i = byteSwap(ctrNum) ^ k3;
      t1i = r1_t1_part ^ TE2[s3i >>> 16 & 255];
      t2i = r1_t2_part ^ TE1[s3i >>> 8 & 255];
      t3i = r1_t3_part ^ TE0[s3i & 255];
    }
    const u0_base = TE1[t1i >>> 8 & 255] ^ TE2[t2i >>> 16 & 255] ^ TE3[t3i >>> 24] ^ k8;
    const u1_base = TE0[t1i & 255] ^ TE1[t2i >>> 8 & 255] ^ TE2[t3i >>> 16 & 255] ^ k9;
    const u2_base = TE0[t2i & 255] ^ TE1[t3i >>> 8 & 255] ^ TE3[t1i >>> 24] ^ k10;
    const u3_base = TE0[t3i & 255] ^ TE2[t1i >>> 16 & 255] ^ TE3[t2i >>> 24] ^ k11;
    ctrChunkR12Univ(r1_t0_base, u0_base, u1_base, u2_base, u3_base, lo, kb, isCtrLE, src32, dst32, p, end, o);
    const blocksDone = end - p >>> 2;
    const nextCtr = ctrNum + blocksDone >>> 0;
    ctrNum = nextCtr;
    p = end;
  }
  c3 = byteSwap(ctrNum);
  BLK[0] = c0;
  BLK[1] = c1;
  BLK[2] = c2;
  BLK[3] = c3;
}
const MAX_ALIGNED_CHUNK = 1073741824;
function ctrCoreXK(totalWords, isCtrLE, isCtr32, c0, c1, c2, c3, src, dst) {
  const len = src.length;
  const full = len - len % BLOCK_SIZE;
  if (full > 0) {
    if (isLE && ((src.byteOffset | dst.byteOffset) & 3) === 0) {
      let off = 0;
      while (off < full) {
        const chunk = full - off > MAX_ALIGNED_CHUNK ? MAX_ALIGNED_CHUNK : full - off;
        const n32 = chunk >>> 2;
        const s32 = new Int32Array(src.buffer, src.byteOffset + off, n32);
        const d32 = new Int32Array(dst.buffer, dst.byteOffset + off, n32);
        ctrWordsXK(totalWords, isCtrLE, isCtr32, c0, c1, c2, c3, s32, d32, n32);
        c0 = BLK[0];
        c1 = BLK[1];
        c2 = BLK[2];
        c3 = BLK[3];
        off += chunk;
      }
    } else {
      try {
        let off = 0;
        while (off < full) {
          const chunk = full - off > 4096 ? 4096 : full - off;
          const n32 = chunk >>> 2;
          for (let i = 0, p = off; i < n32; i++, p += 4)
            IO_CHUNK[i] = le32(src, p);
          ctrWordsXK(totalWords, isCtrLE, isCtr32, c0, c1, c2, c3, IO_CHUNK, IO_CHUNK, n32);
          c0 = BLK[0];
          c1 = BLK[1];
          c2 = BLK[2];
          c3 = BLK[3];
          for (let i = 0, p = off; i < n32; i++, p += 4)
            putLE32(dst, p, IO_CHUNK[i]);
          off += chunk;
        }
      } finally {
        IO_CHUNK.fill(0);
      }
    }
  }
  if (full < len) {
    aesEncBlockXK(c0, c1, c2, c3, totalWords);
    try {
      putLE32(CTR_TAIL, 0, BLK[0]);
      putLE32(CTR_TAIL, 4, BLK[1]);
      putLE32(CTR_TAIL, 8, BLK[2]);
      putLE32(CTR_TAIL, 12, BLK[3]);
      for (let i = full, pos = 0; i < len; i++, pos++)
        dst[i] = src[i] ^ CTR_TAIL[pos];
    } finally {
      CTR_TAIL.fill(0);
    }
  }
  BLK[0] = c0;
  BLK[1] = c1;
  BLK[2] = c2;
  BLK[3] = c3;
}
function feedAeadLengths(wipeLen, aadLen, dataLen, rev) {
  const aBits = aadLen * 8;
  const dBits = dataLen * 8;
  const ahi = Math.floor(aBits / 4294967296) | 0;
  const alo = aBits | 0;
  const dhi = Math.floor(dBits / 4294967296) | 0;
  const dlo = dBits | 0;
  _ghashScratchWord(wipeLen, ahi, alo, dhi, dlo);
}
const gcm = /* @__PURE__ */ wrapCipher({ blockSize: 16, nonceLength: 12, tagLength: 16, withAAD: true, varSizeNonce: true }, function aesgcm(key, nonce, AAD, ...extra) {
  _checkExtraAAD(extra, true);
  if (nonce.length < 8)
    throw new Error("aes/gcm: invalid nonce length");
  const tagLength = 16;
  const is96 = nonce.length === 12;
  function initGcm(tw, dataLen) {
    const aadLen = AAD ? AAD.length : 0;
    aesEncBlockXK(0, 0, 0, 0, tw);
    const macLen = is96 ? dataLen + aadLen : dataLen + aadLen + nonce.length;
    const wipeLen = _ghashScratchInit(byteSwap(BLK[0]), byteSwap(BLK[1]), byteSwap(BLK[2]), byteSwap(BLK[3]), macLen);
    let j0;
    let j1;
    let j2;
    let j3;
    if (is96) {
      j0 = le32(nonce, 0);
      j1 = le32(nonce, 4);
      j2 = le32(nonce, 8);
      j3 = 16777216;
    } else {
      _ghashScratchUpdate(wipeLen, nonce, false);
      const nb = nonce.length * 8;
      _ghashScratchWord(wipeLen, 0, 0, Math.floor(nb / 4294967296) | 0, nb | 0);
      const st = _ghashScratchState();
      j0 = byteSwap(st[0]);
      j1 = byteSwap(st[1]);
      j2 = byteSwap(st[2]);
      j3 = byteSwap(st[3]);
      _ghashScratchReset();
    }
    aesEncBlockXK(j0, j1, j2, j3, tw);
    const tm0 = byteSwap(BLK[0]);
    const tm1 = byteSwap(BLK[1]);
    const tm2 = byteSwap(BLK[2]);
    const tm3 = byteSwap(BLK[3]);
    const c3 = byteSwap(byteSwap(j3) + 1 >>> 0);
    return { wipeLen, aadLen, j0, j1, j2, c3, tm0, tm1, tm2, tm3 };
  }
  return {
    encrypt(plaintext) {
      const len = plaintext.length;
      let wipeLen = 0;
      try {
        const tw = expandKeyInto(key, XK);
        const out = new Uint8Array(len + tagLength);
        const g2 = initGcm(tw, len);
        wipeLen = g2.wipeLen;
        const ct = out.subarray(0, len);
        ctrCoreXK(tw, false, true, g2.j0, g2.j1, g2.j2, g2.c3, plaintext, ct);
        if (AAD && g2.aadLen)
          _ghashScratchUpdate(wipeLen, AAD, false);
        if (len)
          _ghashScratchUpdate(wipeLen, ct, false);
        feedAeadLengths(wipeLen, g2.aadLen, len, false);
        _ghashScratchDigest(out, len, g2.tm0, g2.tm1, g2.tm2, g2.tm3, false);
        return out;
      } finally {
        XK.fill(0);
        BLK.fill(0);
        if (wipeLen)
          _ghashScratchWipe(wipeLen);
      }
    },
    decrypt(ciphertext) {
      const data = ciphertext.subarray(0, -tagLength);
      const passedTag = ciphertext.subarray(-tagLength);
      const len = data.length;
      let wipeLen = 0;
      try {
        const tw = expandKeyInto(key, XK);
        const g2 = initGcm(tw, len);
        wipeLen = g2.wipeLen;
        if (AAD && g2.aadLen)
          _ghashScratchUpdate(wipeLen, AAD, false);
        if (len)
          _ghashScratchUpdate(wipeLen, data, false);
        feedAeadLengths(wipeLen, g2.aadLen, len, false);
        _ghashScratchDigest(AEAD_TAG, 0, g2.tm0, g2.tm1, g2.tm2, g2.tm3, false);
        if (!equalBytes(AEAD_TAG, passedTag))
          throw new Error("aes-gcm: invalid tag");
        const out = new Uint8Array(len);
        ctrCoreXK(tw, false, true, g2.j0, g2.j1, g2.j2, g2.c3, data, out);
        return out;
      } finally {
        XK.fill(0);
        BLK.fill(0);
        AEAD_TAG.fill(0);
        if (wipeLen)
          _ghashScratchWipe(wipeLen);
      }
    }
  };
});
const toHex = (buf) => bytesToHex(new Uint8Array(buf));
const defaultSubtle = () => globalThis.crypto && globalThis.crypto.subtle || null;
const createHash = (algo) => {
  if (algo !== "sha256") throw new Error(`Unsupported hash algorithm: ${algo}`);
  const ctx = sha256.create();
  return {
    update(u8) {
      ctx.update(u8);
      return this;
    },
    digest(encoding) {
      const out = ctx.digest();
      return encoding === "hex" ? bytesToHex(out) : out;
    }
  };
};
const EMPTY = new Uint8Array(0);
function createBrowserCryptoAdapter({ getSubtle = defaultSubtle } = {}) {
  return {
    sha1: async (str) => {
      const s = getSubtle();
      if (s) return toHex(await s.digest("SHA-1", utf8ToBytes(str)));
      return bytesToHex(sha1(utf8ToBytes(str)));
    },
    sha256: async (u8) => {
      const s = getSubtle();
      if (s) return toHex(await s.digest("SHA-256", u8));
      return bytesToHex(sha256(u8));
    },
    // HMAC-SHA256(key, message) em hex; key e message são strings.
    hmacSha256: async (key, message) => {
      const s = getSubtle();
      if (s) {
        const k = await s.importKey("raw", utf8ToBytes(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
        return toHex(await s.sign("HMAC", k, utf8ToBytes(message)));
      }
      return bytesToHex(hmac(sha256, utf8ToBytes(key), utf8ToBytes(message)));
    },
    // HKDF-SHA256 sem salt; ikm e info são strings. Devolve `length` bytes.
    hkdfSha256: async (ikm, info, length) => {
      const s = getSubtle();
      if (s) {
        const k = await s.importKey("raw", utf8ToBytes(ikm), "HKDF", false, ["deriveBits"]);
        const bits = await s.deriveBits({ name: "HKDF", hash: "SHA-256", salt: EMPTY, info: utf8ToBytes(info) }, k, length * 8);
        return new Uint8Array(bits);
      }
      return hkdf(sha256, utf8ToBytes(ikm), EMPTY, utf8ToBytes(info), length);
    },
    // Chave AES-256-GCM a partir de 32 bytes. O objeto devolvido é opaco.
    aesGcmKey: async (raw) => {
      const s = getSubtle();
      const key = s ? await s.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]) : null;
      return { key, raw: key ? null : raw.slice() };
    },
    // Cifra e devolve cifrado ‖ tag (16 bytes).
    aesGcmSeal: async (k, nonce, plaintext, aad) => {
      if (k.key) {
        const s = getSubtle();
        return new Uint8Array(await s.encrypt({ name: "AES-GCM", iv: nonce, additionalData: aad, tagLength: 128 }, k.key, plaintext));
      }
      return gcm(k.raw, nonce, aad).encrypt(plaintext);
    },
    // Decifra cifrado ‖ tag. Lança se a autenticação falhar.
    aesGcmOpen: async (k, nonce, sealed, aad) => {
      if (k.key) {
        const s = getSubtle();
        return new Uint8Array(await s.decrypt({ name: "AES-GCM", iv: nonce, additionalData: aad, tagLength: 128 }, k.key, sealed));
      }
      return gcm(k.raw, nonce, aad).decrypt(sealed);
    },
    randomBytes: (n) => {
      const c = globalThis.crypto;
      if (!c || typeof c.getRandomValues !== "function") throw new Error("crypto.getRandomValues is not available");
      return c.getRandomValues(new Uint8Array(n));
    },
    createHash
  };
}
const cryptoAdapter = createBrowserCryptoAdapter();
class Peerlink2 extends Peerlink$1 {
  constructor(opts = {}) {
    super({
      ...opts,
      env: "browser",
      wrtc: void 0,
      // uses native WebRTC
      cryptoAdapter
    });
  }
}
export {
  PeerlinkError,
  Peerlink2 as default
};
