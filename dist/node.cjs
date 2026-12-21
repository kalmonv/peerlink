"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
Object.defineProperties(exports, { __esModule: { value: true }, [Symbol.toStringTag]: { value: "Module" } });
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const node_stream = require("node:stream");
const crypto = require("node:crypto");
const Client = require("bittorrent-tracker");
const SimplePeer = require("simple-peer");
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
    const fn = (...args) => {
      this.off(evt, fn);
      return cb(...args);
    };
    fn.listener = cb;
    return this.on(evt, fn);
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
function encodeFrame(type, flags, channelId, seq, payload) {
  const buf = new Uint8Array(HEADER_SIZE + (payload ? payload.length : 0));
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  view.setUint8(0, type);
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
  const type = view.getUint8(0);
  const flags = view.getUint8(1);
  const channelId = view.getUint32(2, false);
  const seq = view.getUint8(6) << 16 | view.getUint8(7) << 8 | view.getUint8(8);
  const payload = buf.subarray(HEADER_SIZE);
  return { type, flags, channelId, seq, payload };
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
    const channel = this.peer.channel || this.peer.peer?._channel;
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
const settledSafely = (promise) => {
  promise.catch(() => {
  });
  return promise;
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
  async _send(type, data, replyTo, opts) {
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
      await this._sendChunks(type, channelId, data, replyTo, delivery);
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
  async _sendChunks(type, channelId, data, replyTo, delivery) {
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
    const max = this.peer.core.opts.maxMessageSize;
    if (payload.length > max) {
      throw new PeerlinkError("TOO_LARGE", `Message too large: ${payload.length} bytes (maxMessageSize ${max}). Use sendFile or createStream.`);
    }
    const cs = this.peer.core.opts.chunkSize;
    const multiFrame = payload.length > cs - 1 - (replyTo !== null ? 4 : 0);
    if (multiFrame) await this._acquireMultiSlot();
    this.peer.flow.open(channelId);
    try {
      await this._sendFrames(type, channelId, payload, subType, replyTo, cs);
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
  async _sendFrames(type, channelId, payload, subType, replyTo, cs) {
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
      this.peer.sendRaw(type, isFin ? FLAGS.FIN : 0, channelId, seq++, chunk);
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
    const max = this.peer.core.opts.maxMessageSize + 5;
    if (buf.bytes > max) {
      return refuse(
        "TOO_LARGE",
        "Message exceeds maxMessageSize",
        `Incoming message exceeds maxMessageSize (${max - 5} bytes)`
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
  const queue = [];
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
    const chunk = queue.shift();
    queuedBytes -= chunk.length;
    controller.enqueue(chunk);
    if (!ended) peer.flow.grant(channelId, chunk.length);
    else if (queue.length === 0) release();
  };
  const fail = (err) => {
    if (finished) return;
    finish();
    peer.flow.forget(channelId);
    queue.length = 0;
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
      if (queue.length > 0) return deliver();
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
      queue.length = 0;
      queuedBytes = 0;
      wake();
      if (onCancel) onCancel(reason);
    }
  }, { highWaterMark: 0 });
  return {
    readable,
    push(chunk) {
      if (finished || ended) return;
      queue.push(chunk);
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
      if (queue.length === 0) release();
      if (waiting && queue.length === 0) {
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
      const fs2 = this.peer.core.opts.fsAdapter;
      if (!fs2) throw new Error("fsAdapter not available for string path");
      size = size ?? fs2.statSync(source).size;
      const baseName = source.replace(/\\/g, "/").split("/").pop() || "file";
      name = opts.name || baseName;
      seekable = true;
      streamFactory = (off) => fs2.createReadStream(source, off);
    } else if (source && typeof source === "object" && typeof source.pipe === "function") {
      const fs2 = this.peer.core.opts.fsAdapter;
      if (fs2 && fs2.fromNodeReadable) {
        streamFactory = () => fs2.fromNodeReadable(source);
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
              const { done, value } = await reader.read();
              if (canceled) throw stopError;
              if (done) break;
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
          const { done, value } = await reader.read();
          if (done) break;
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
        const fs2 = this.peer.core.opts.fsAdapter;
        const kind = destinationKind(dest);
        if (!kind) {
          throw new TypeError("saveTo destination must be a path (Node), a WritableStream, a FileSystemFileHandle or a Node Writable");
        }
        if (kind === "path" && !(fs2 && fs2.createWriteStream)) {
          throw new PeerlinkError("UNSUPPORTED", "saveTo(path) is only supported in Node");
        }
        if (kind === "node" && !(fs2 && fs2.fromNodeWritable)) {
          throw new PeerlinkError("UNSUPPORTED", "Node Writable destinations require the Node entry");
        }
        if (incoming.stream.locked) throw new TypeError("incoming.stream is already being read");
        const gated = (kind === "path" || kind === "handle") && !acked;
        if (gated) commitGated = true;
        const at = incoming.offset;
        let writable;
        try {
          if (kind === "path") writable = fs2.createWriteStream(dest, at, { keepPartial });
          else if (kind === "node") writable = fs2.fromNodeWritable(dest);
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
              if (kind === "path") await fs2.truncate(dest, 0);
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
        if (answered) throw new Error("Offer already answered");
        let dest = destOrOpts;
        let acceptOpts = maybeOpts || {};
        if (isOptionsObject(destOrOpts)) {
          dest = void 0;
          acceptOpts = destOrOpts;
        }
        const expectedHash = acceptOpts.expectedHash != null ? parseSha256(acceptOpts.expectedHash, "expectedHash") : null;
        if (destinationKind(dest) === "node" && !this.peer.core.opts.fsAdapter?.fromNodeWritable) {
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
    const fs2 = this.peer.core.opts.fsAdapter;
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
      if (!fs2 || !fs2.createReadStream) throw new PeerlinkError("UNSUPPORTED", "A path prefix is only supported in Node");
      knownSize = fs2.statSync(prefix).size;
      open = () => fs2.createReadStream(prefix);
    } else if (prefix && typeof prefix.getReader === "function") {
      open = () => prefix;
    } else if (prefix && typeof prefix.pipe === "function" && fs2 && fs2.fromNodeReadable) {
      open = () => fs2.fromNodeReadable(prefix);
    } else {
      throw new TypeError("prefix must be a Blob, Uint8Array, ReadableStream or (Node) a path / Readable");
    }
    if (knownSize !== null && knownSize !== offset) {
      throw new RangeError(`prefix has ${knownSize} bytes, expected exactly ${offset}`);
    }
    const reader = open().getReader();
    let total = 0;
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) break;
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
  handleControl(type, frame) {
    const tx = this.transfers.get(frame.channelId);
    if (!tx) return;
    if (type === TYPES.FILE_ACCEPT && tx.accept) tx.accept(frame.payload);
    else if (type === TYPES.FILE_REJECT && tx.reject) tx.reject(decodeReason(frame.payload, "REJECTED"));
    else if (type === TYPES.FILE_DATA && tx.data) tx.data(frame.payload);
    else if (type === TYPES.FILE_END && tx.end) tx.end(frame.payload);
    else if (type === TYPES.ACK && tx.ack) tx.ack();
    else if (type === TYPES.ABORT && tx.abort) {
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
    const state = { remoteAbort: null };
    const writable = new WritableStream({
      write: async (chunk) => {
        if (state.remoteAbort) throw state.remoteAbort;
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
            throw state.remoteAbort || e;
          }
          this.peer.sendRaw(TYPES.STREAM_DATA, 0, channelId, seq++, slice);
          offset += slice.length;
        }
      },
      // close() resolve quando o receptor confirmar o END (ACK).
      close: () => {
        this.writers.delete(channelId);
        this.peer.flow.release(channelId);
        if (state.remoteAbort) throw state.remoteAbort;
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
    this.writers.set(channelId, state);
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
  sendMedia(stream, meta = {}) {
    if (this.peer.core.opts.env === "node") {
      throw new PeerlinkError("UNSUPPORTED", "sendMedia is only available in browsers");
    }
    if (!stream || typeof stream.getTracks !== "function" || typeof stream.id !== "string") {
      throw new TypeError("sendMedia expects a MediaStream");
    }
    if (this.peer.closed) throw new PeerlinkError("PEER_CLOSED", "Peer closed");
    const streamId = stream.id;
    this.peer.sendRaw(TYPES.MEDIA_INFO, 0, 0, 0, encodeMeta({
      id: streamId,
      meta
    }));
    this.peer.peer.addStream(stream);
    return {
      stream,
      stop: () => {
        stream.getTracks().forEach((track) => track.stop());
        try {
          this.peer.peer.removeStream(stream);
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
  handleStream(stream) {
    if (this.peer.closed || this.activeStreams.has(stream.id)) return;
    this.activeStreams.add(stream.id);
    if (this.pendingMeta.has(stream.id)) {
      const meta = this.pendingMeta.get(stream.id);
      this.pendingMeta.delete(stream.id);
      this.peer.core.emit("media", this.peer, stream, meta);
      return;
    }
    const timer = setTimeout(() => this._emit(stream.id, { type: "unknown" }), META_WAIT_MS);
    this.waitingStreams.set(stream.id, { stream, timer });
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
const debug$9 = createDebug("peer");
const PING_PAYLOAD_SIZE = 8;
const LATENCY_REFRESH = 3e4;
const HANDSHAKE_TIMEOUT = 15e3;
const MAX_HELD_FRAMES = 64;
const NONCE_RE = /^[0-9a-f]{32}$/;
const PROOF_RE = /^[0-9a-f]{64}$/;
const FINGERPRINT_RE = /^a=fingerprint:[ \t]*(\S+)[ \t]+(\S+)/im;
const fingerprintOf = (desc) => {
  const m = desc && typeof desc.sdp === "string" ? desc.sdp.match(FINGERPRINT_RE) : null;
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
  constructor(core, simplePeer, swarm = null) {
    super();
    this.core = core;
    this._swarm = swarm || core._room || null;
    this.peer = simplePeer;
    this.onListenerError = core.onListenerError;
    this.channel = simplePeer._channel || null;
    this.closed = false;
    this._closeReason = null;
    this.id = simplePeer.id || null;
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
      debug$9("handshake não concluído em %d ms, fechando", HANDSHAKE_TIMEOUT);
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
    this.peer.on("stream", (stream) => {
      this.media.handleStream(stream);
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
  sendRaw(type, flags, channelId, seq, payload = null) {
    if (this.closed || !this.peer.connected) return;
    try {
      this.peer.send(encodeFrame(type, flags, channelId, seq, payload));
      if (type !== TYPES.PING && type !== TYPES.PONG) this._lastTrafficSent = now();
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
  _holdFrames(promise) {
    this._heldFrames = [];
    promise.then(() => this._releaseFrames(), (err) => {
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
  addSdpTransform(fn) {
    if (typeof fn !== "function") throw new TypeError("addSdpTransform expects a function (sdp) => sdp");
    this._sdpTransforms.push(fn);
    return () => {
      const i = this._sdpTransforms.indexOf(fn);
      if (i !== -1) this._sdpTransforms.splice(i, 1);
    };
  }
  // Uma transformação que lança ou não devolve string é ignorada (o SDP segue
  // sem ela) e reportada como 'error' LISTENER: nunca derruba a negociação.
  _applySdpTransforms(sdp) {
    let out = sdp;
    for (const fn of this._sdpTransforms.slice()) {
      try {
        const r = fn(out, this);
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
      debug$9("peer %s falhou na autenticação", shortId(this.id));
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
    debug$9("peer %s conectado (%s)", shortId(this.id), this.isArbiter ? "árbitro" : "não árbitro");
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
        debug$9("peer %s sem resposta há %d ms, fechando", shortId(this.id), Math.round(silent));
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
    if (this.ready) debug$9("peer %s fechado", shortId(this.id));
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
const debug$8 = createDebug("tracker");
const trackerError = (err) => {
  if (err instanceof PeerlinkError) return err;
  const e = new PeerlinkError("TRACKER_FAILED", err && err.message ? err.message : String(err));
  e.cause = err;
  return e;
};
function createTrackerClient(core, infoHashHex, peerIdHex, swarm) {
  const client = new Client({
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
  if (sockets) sockets.attach(client, swarm);
  attachTrackerEvents(core, client, swarm);
  const destroy = client.destroy;
  client.destroy = function(...args) {
    try {
      return destroy.apply(this, args);
    } finally {
      if (sockets) sockets.release(client);
    }
  };
  client.start();
  return client;
}
function attachTrackerEvents(core, client, swarm = core._room) {
  client.on("error", (err) => {
    debug$8("erro: %s", err && err.message);
    core.emit("error", trackerError(err));
  });
  client.on("warning", (err) => {
    debug$8("aviso: %s", err && err.message);
    core.emit("trackerwarning", trackerError(err));
  });
  const connected = /* @__PURE__ */ new Set();
  const isRoom = !swarm || swarm.mode === "room";
  client.on("update", (data) => {
    if (!data || !data.announce) return;
    debug$8("update de %s: %d seeders, %d leechers", data.announce, data.complete, data.incomplete);
    if (swarm) swarm.recordCount(data.announce, data.complete, data.incomplete);
    if (!isRoom) return;
    if (connected.has(data.announce)) return;
    connected.add(data.announce);
    core.emit("trackerconnect", data.announce);
  });
  client.on("trackerdisconnect", (url) => {
    if (!connected.delete(url)) return;
    debug$8("desconectado de %s", url);
    core.emit("trackerdisconnect", url);
  });
  if (isRoom && typeof client.destroy === "function") {
    const destroy = client.destroy;
    client.destroy = function(...args) {
      const urls = [...connected];
      connected.clear();
      for (const url of urls) core.emit("trackerdisconnect", url);
      return destroy.apply(this, args);
    };
  }
  client.on("peer", (webrtcPeer) => {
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
async function directInfoHash(cryptoAdapter, secret, epoch) {
  return (await cryptoAdapter.hmacSha256(secret, DIRECT_CONTEXT + epoch)).slice(0, 40);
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
function reconnectDelay(retries, min, max, rand = Math.random) {
  const base = Math.min(max, min * 2 ** Math.min(retries, 30));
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
function clearProbe(state) {
  clearTimeout(state.probe);
  state.probe = null;
}
function unwatch(state) {
  if (state.watched) {
    try {
      state.watched.removeListener("connect", state.onWatchedConnect);
    } catch (e) {
    }
  }
  state.watched = null;
  state.onWatchedConnect = null;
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
  const g = globalThis;
  const doc = g.document;
  if (want) {
    if (typeof g.addEventListener === "function") g.addEventListener("online", onGlobalOnline);
    if (doc && typeof doc.addEventListener === "function") doc.addEventListener("visibilitychange", onGlobalVisibility);
  } else {
    if (typeof g.removeEventListener === "function") g.removeEventListener("online", onGlobalOnline);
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
    const state = t._peerlink;
    if (state.released || t.destroyed || t.reconnecting || !t.socket || !t.socket.connected) continue;
    const owner = state.owner;
    if (!owner || owner.core.destroyed || owner.core.paused) continue;
    lastData = Math.max(lastData, state.lastData);
    if (!pick && !state.probe) pick = t;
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
  attach(client, swarm) {
    const list = client && Array.isArray(client._trackers) ? client._trackers : [];
    for (const t of list) {
      if (!isWebSocketTracker(t) || t._peerlink) continue;
      if (!hasInternals(t)) {
        debug$5("internos do bittorrent-tracker mudaram: %s fica com a reconexão original", t.announceUrl);
        continue;
      }
      this._patch(t, client, swarm);
    }
    this._syncListeners();
  }
  // O cliente foi destruído: desliga os trackers dele. Também corrige o
  // destroy() do bittorrent-tracker, que não limpa o timer de reconexão de um
  // tracker caído (ele reabriria o socket de um swarm que já saiu).
  release(client) {
    for (const t of [...this.trackers]) {
      const state = t._peerlink;
      if (state.client !== client) continue;
      state.released = true;
      clearTimeout(t.reconnectTimer);
      t.reconnectTimer = null;
      clearProbe(state);
      unwatch(state);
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
      const state = t._peerlink;
      if (state.released) continue;
      if (state.swarm) swarms.add(state.swarm);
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
      const state = t._peerlink;
      if (state.swarm !== swarm || t.destroyed || t.reconnecting || !t.socket || !t.socket.connected) continue;
      if (!timeout || now2 - state.lastData > timeout) return true;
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
  _patch(t, client, swarm) {
    const self = this;
    const url = t.announceUrl;
    const state = {
      owner: this,
      client,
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
    t._peerlink = state;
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
      if (state.released) return;
      const { min, max } = self.config;
      const delay = reconnectDelay(this.retries, min, max);
      debug$5("reconectando a %s em %d ms (tentativa %d)", url, delay, this.retries + 1);
      this.reconnectTimer = unrefTimer(setTimeout(() => {
        this.reconnectTimer = null;
        if (state.released || !isWaiting(this)) return;
        this.retries++;
        if (isOffline()) {
          this._startReconnectTimer();
          return;
        }
        this._openSocket();
      }, delay));
    };
    t._openSocket = function() {
      unwatch(state);
      orig.open.call(this);
      const s = this.socket;
      if (!s || s.connected || state.released) return;
      state.watched = s;
      state.onWatchedConnect = () => {
        state.watched = null;
        state.onWatchedConnect = null;
        if (!this.destroyed && this.socket === s && state.connectedSocket !== s) this._onSocketConnect();
      };
      s.once("connect", state.onWatchedConnect);
    };
    if (typeof t.announce === "function" && typeof t._onAnnounceResponse === "function") {
      const origAnnounce = t.announce;
      const origResponse = t._onAnnounceResponse;
      t._onAnnounceResponse = function(data) {
        const mi = data && data["min interval"];
        if (typeof mi === "number" && mi > 0 && this.client && data.info_hash === this.client._infoHashBinary) {
          state.minInterval = Math.min(mi * 1e3, 36e5);
        }
        return origResponse.call(this, data);
      };
      t.announce = function(opts) {
        const special = opts && (opts.event === "stopped" || opts.event === "completed") || !this.socket || !this.socket.connected;
        const now2 = Date.now();
        if (!special && state.minInterval && state.announcedOn === this.socket && now2 - state.lastAnnounce < state.minInterval) {
          debug$5("%s: anúncio adiado (min interval de %d ms)", url, state.minInterval);
          return;
        }
        if (!special) {
          state.lastAnnounce = now2;
          state.announcedOn = this.socket;
        }
        return origAnnounce.call(this, opts);
      };
    }
    t._onSocketConnect = function() {
      if (this.destroyed || state.connectedSocket === this.socket) return;
      state.connectedSocket = this.socket;
      state.lastData = Date.now();
      const wasDown = this.reconnecting;
      const retries = this.retries;
      orig.connect.call(this);
      if (wasDown) this.retries = retries;
      if (!wasDown || state.released) return;
      debug$5("reconectado a %s", url);
      for (const other of [...byUrl.get(url) || []]) {
        if (other !== this && isWaiting(other)) reopen(other, Math.max(other.retries, this.retries));
      }
      if (state.swarm && typeof state.swarm.kickAnnounce === "function") state.swarm.kickAnnounce();
    };
    const down = (fn) => function(...args) {
      const wasUp = !this.destroyed && !state.released;
      clearProbe(state);
      unwatch(state);
      state.connectedSocket = null;
      const r = fn.apply(this, args);
      if (wasUp) client.emit("trackerdisconnect", url);
      return r;
    };
    t._onSocketClose = down(orig.close);
    t._onSocketError = down(orig.error);
    t._onSocketData = function(data) {
      clearProbe(state);
      state.lastData = Date.now();
      if (!this.destroyed) this.retries = 0;
      return orig.data.call(this, data);
    };
    t._send = function(params) {
      orig.send.call(this, params);
      const { timeout } = self.config;
      if (!timeout || this.destroyed || state.released || state.probe || !params || params.action !== "announce" || params.answer || params.event === "stopped" || params.event === "completed") return;
      const s = this.socket;
      const gone = () => state.released || this.destroyed || this.socket !== s || !s;
      const kill = () => {
        debug$5("%s não respondeu em %d ms: fechando o socket", url, timeout);
        client.emit("warning", new Error(`Tracker did not respond in ${timeout} ms: ${url}`));
        try {
          s.destroy();
        } catch (e) {
        }
      };
      state.probe = unrefTimer(setTimeout(() => {
        state.probe = null;
        if (gone()) return;
        const other = otherOnSocket(this, s);
        if (!other) return kill();
        debug$5("%s não respondeu a este swarm em %d ms: confirmando o socket por outro swarm", url, timeout);
        state.probe = unrefTimer(setTimeout(() => {
          state.probe = null;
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
const TAG_BYTES$1 = 16;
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
function bytesToHex(u8) {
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
const topicHex = (u8) => isZero(u8) ? ROOM_TOPIC : bytesToHex(u8);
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
const checkType = (type) => {
  if (!FRAME_NAMES[type]) throw new TypeError(`Unknown relay frame type: ${type}`);
};
function encodeClientFrame({ type, topic, to, data }) {
  checkType(type);
  const target = type === FRAME.PUB ? topicBytes(topic) : idBytes(to, "to");
  return join([Uint8Array.of(type), target, toU8(data)]);
}
function encodeServerFrame({ type, from, topic, data }) {
  checkType(type);
  const parts = [Uint8Array.of(type), idBytes(from, "from")];
  if (type === FRAME.PUB) parts.push(topicBytes(topic));
  parts.push(toU8(data));
  return join(parts);
}
function decodeServerFrame(buf) {
  const u8 = toU8(buf);
  if (u8.length < 1) throw malformed("empty");
  const type = u8[0];
  if (!FRAME_NAMES[type]) throw malformed(`unknown type ${type}`);
  const head = 1 + ID_BYTES + (type === FRAME.PUB ? TOPIC_BYTES : 0);
  if (u8.length < head) throw malformed("header too short");
  const from = bytesToHex(u8.subarray(1, 1 + ID_BYTES));
  const data = u8.subarray(head);
  return type === FRAME.PUB ? { type, from, topic: topicHex(u8.subarray(1 + ID_BYTES, head)), data } : { type, from, data };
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
    from: bytesToHex(u8.subarray(0, ID_BYTES)),
    ts: Number(ts),
    topic: topicHex(u8.subarray(ID_BYTES + TS_BYTES, ID_BYTES + TS_BYTES + TOPIC_BYTES)),
    format,
    payload: u8.subarray(TEXT_HEADER_BYTES)
  };
}
function relayAad(room, type) {
  checkType(type);
  return join([idBytes(room, "room"), Uint8Array.of(type)]);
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
function relayReconnectDelay(failures, min, max, rand = Math.random) {
  if (failures <= 0) return Math.round(rand() * min);
  const cap = Math.min(max, min * 2 ** Math.min(failures, 30));
  return Math.round(min + rand() * (cap - min));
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
    const ws = this.ws;
    if (!ws || ws.readyState !== 1) return false;
    try {
      ws.send(JSON.stringify(obj));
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
    let ws;
    try {
      ws = new (this._WebSocket())(url);
    } catch (e) {
      this._fail(relayError(`Relay connection failed: ${url}`, e));
      return;
    }
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    this._newSocket = true;
    this._joinTimer = unrefTimer(setTimeout(() => {
      if (this.ws === ws) this._fail(relayError(`Relay did not answer in ${this.joinTimeout} ms: ${url}`));
    }, this.joinTimeout));
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this._sendJoin();
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      this._onMessage(ev.data);
    };
    ws.onerror = () => {
    };
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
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
    const { min, max } = this.opts.reconnect;
    const delay = relayReconnectDelay(this.failures, min, max, this.rand);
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
    const ws = this.ws;
    this.ws = null;
    if (!ws) return;
    ws.onopen = ws.onmessage = ws.onclose = null;
    ws.onerror = () => {
    };
    try {
      ws.close();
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
    const ws = this.ws;
    this.sendJson({ type: "ping" });
    this._pongTimer = unrefTimer(setTimeout(() => {
      if (this.ws !== ws) return;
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
    const g = globalThis;
    const doc = g.document;
    const method = on ? "addEventListener" : "removeEventListener";
    if (typeof g[method] === "function" && doc) g[method]("online", this._onOnline);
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
const ROOM_CONTEXT = "peerlink-relay|";
const TOPIC_CONTEXT = "peerlink-topic|";
const KEY_CONTEXT = "peerlink-relay-key|";
const KEY_BYTES = 32;
const utf8 = (s) => new TextEncoder().encode(s);
const requireAdapter = (a, fns) => {
  for (const fn of fns) {
    if (!a || typeof a[fn] !== "function") throw new TypeError(`relay requires a cryptoAdapter with ${fn}`);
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
      seal: async (type, text) => text,
      open: async (type, data) => data
    };
  }
  requireAdapter(adapter, ["hkdfSha256", "aesGcmKey", "aesGcmSeal", "aesGcmOpen"]);
  const key = await adapter.aesGcmKey(await adapter.hkdfSha256(secret, KEY_CONTEXT + identifier, KEY_BYTES));
  const aads = {
    [FRAME.PUB]: relayAad(room, FRAME.PUB),
    [FRAME.TO]: relayAad(room, FRAME.TO),
    [FRAME.SIGNAL]: relayAad(room, FRAME.SIGNAL)
  };
  const aadFor = (type) => {
    const aad = aads[type];
    if (!aad) throw new TypeError(`Unknown relay frame type: ${type}`);
    return aad;
  };
  return {
    encrypted: true,
    seal: async (type, text) => {
      const nonce = randomBytes(adapter, NONCE_BYTES);
      const sealed = await adapter.aesGcmSeal(key, nonce, text, aadFor(type));
      const out = new Uint8Array(NONCE_BYTES + sealed.length);
      out.set(nonce, 0);
      out.set(sealed, NONCE_BYTES);
      return out;
    },
    // Lança se a autenticação falhar.
    open: async (type, data) => {
      if (data.length < NONCE_BYTES + TAG_BYTES$1) throw new Error("Ciphertext too short");
      return adapter.aesGcmOpen(key, data.subarray(0, NONCE_BYTES), data.subarray(NONCE_BYTES), aadFor(type));
    }
  };
}
async function packRelayData(cipher, { type, from, topic = ROOM_TOPIC, payload, ts = Date.now(), maxSize = MAX_MESSAGE_SIZE }) {
  const { format, bytes } = encodePayload(payload);
  if (bytes.length > maxSize) {
    throw new PeerlinkError("TOO_LARGE", `Relay message too large: ${bytes.length} bytes (max ${maxSize})`);
  }
  const text = encodeText({ from, ts, topic: type === FRAME.PUB ? topic : ROOM_TOPIC, format, payload: bytes });
  return cipher.seal(type, text);
}
async function unpackRelayData(cipher, { type, from, topic = ROOM_TOPIC, data }) {
  let text;
  try {
    text = await cipher.open(type, data);
  } catch (e) {
    throw new PeerlinkError("PROTOCOL", "Relay message failed authentication");
  }
  const t = decodeText(text);
  if (t.from !== from) throw new PeerlinkError("PROTOCOL", "Relay message sender does not match the server");
  const expectedTopic = type === FRAME.PUB ? topic : ROOM_TOPIC;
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
  constructor(core, client) {
    this.core = core;
    this.client = client;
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
    this.now = () => client.now();
    this.clockOffset = null;
    this._clockApplied = 0;
    this._clockWarned = null;
    client.onFrame = (u8) => this._enqueueInbound(u8);
    client.onServerError = (msg) => this._onServerError(msg);
    client.onJoined = ({ newSocket, limits, clock }) => {
      if (newSocket) this.pacer.reset(limits);
      if (clock) this._onClock(clock);
      this._resubscribe();
    };
    client.onSocketClosed = () => {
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
    const done = () => {
      this._queued--;
    };
    this._outbound = run.then(done, done);
    return run;
  }
  // Custo de um frame nos limites do servidor. O de `fanout` depende de quantos
  // recebem, que só se sabe com presença (num tópico, a sala inteira é o teto).
  _costs(type, bytes) {
    const costs = { [FRAME_NAMES[type]]: 1, bytes };
    if (type !== FRAME.PUB) costs.fanout = bytes;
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
  async _send(type, target, payload, maxSize = this.opts.maxMessageSize) {
    const cipher = this.core._relayCipher;
    if (!cipher) throw relayFailed("Relay is not connected");
    if (!this.client.connected) {
      if (type !== FRAME.SIGNAL && this._degraded()) return this._sendMesh(cipher, type, target, payload, maxSize);
      throw relayFailed("Relay is not connected");
    }
    const build = async () => {
      const data = await packRelayData(cipher, { type, from: this.core.id, topic: target.topic, payload, ts: this.time(), maxSize });
      check();
      return encodeClientFrame({ type, topic: target.topic, to: target.to, data });
    };
    const check = () => {
      if (cipher !== this.core._relayCipher || !this.client.connected) throw relayFailed("Relay is not connected");
    };
    let frame = await build();
    let waited = false;
    for (let wait; (wait = this.pacer.take(this._costs(type, frame.length))) > 0; waited = true) {
      await this.pacer.sleep(wait);
      check();
    }
    if (waited) frame = await build();
    if (!this.client.sendBinary(frame)) throw relayFailed("Relay is not connected");
  }
  // Modo degradado (servidor.md, 8): o mesmo `data` cifrado vai num frame RELAY
  // pelas conexões WebRTC, com o cabeçalho que o servidor montaria. O `from`
  // é conferido por quem recebe contra o id da conexão.
  async _sendMesh(cipher, type, target, payload, maxSize) {
    let peers;
    if (type === FRAME.TO) {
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
    const data = await packRelayData(cipher, { type, from: this.core.id, topic: target.topic, payload, ts: this.time(), maxSize });
    if (cipher !== this.core._relayCipher) throw relayFailed("Relay room changed");
    const frame = encodeServerFrame({ type, from: this.core.id, topic: target.topic, data });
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
    const self = this;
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
      acceptPeer: (peer) => self._acceptPeer(peer),
      onPeerConnect: (peer) => self._onPeerConnect(peer),
      onDuplicate: (existing) => self._settle(existing.id, (w) => w.resolve(existing))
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
function isSdp(sdp, type) {
  return !!sdp && typeof sdp === "object" && sdp.type === type && typeof sdp.sdp === "string" && sdp.sdp.length > 0;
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
  const max = o.fileOptions.maxFileSize;
  if (max !== Infinity && !posInt(max)) {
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
  for (const fn of need) {
    if (!a || typeof a[fn] !== "function") throw new TypeError(`relay requires a cryptoAdapter with ${fn}`);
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
      const client = this._room.start(infoHashHex);
      client.once("update", () => this._finishStart());
      this._startTimer = unrefTimer(setTimeout(() => this._finishStart(), 1500));
    });
  }
  // start() com relay: entra na sala do relay (o tracker não é usado para a
  // sala). Resolve quando estiver na sala ou após 1,5 s, como com o tracker;
  // sem servidor, a reconexão continua e 'relayconnect' avisa quando entrar.
  async _startRelay() {
    const { identifier, secret, cryptoAdapter } = this.opts;
    const room = await deriveRelayRoom(cryptoAdapter, identifier, secret);
    const cipher = await createRelayCipher(cryptoAdapter, { identifier, secret, room });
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
        onEnd: (done) => {
          if (this._dials.get(key) === done) this._dials.delete(key);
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
      const client = this._room.client;
      if (!client || this.destroyed) return resolve(this.peers);
      let timer = null;
      const done = () => {
        clearTimeout(timer);
        if (client.removeListener) client.removeListener("update", done);
        else client.off("update", done);
        resolve(this.peers);
      };
      client.on("update", done);
      timer = unrefTimer(setTimeout(done, REQUEST_PEERS_TIMEOUT));
      try {
        this._room.update({ force: true });
      } catch (e) {
        done();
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
  sendMedia(peer, stream, meta) {
    return peer.media.sendMedia(stream, meta);
  }
};
const TAG_BYTES = 16;
function createNodeCryptoAdapter() {
  return {
    sha1: async (str) => crypto.createHash("sha1").update(str).digest("hex"),
    sha256: async (u8) => crypto.createHash("sha256").update(u8).digest("hex"),
    randomBytes: (n) => new Uint8Array(crypto.randomBytes(n)),
    hmacSha256: async (key, message) => crypto.createHmac("sha256", key).update(message).digest("hex"),
    createHash: (algo) => crypto.createHash(algo),
    // HKDF-SHA256 sem salt; ikm e info são strings. Devolve `length` bytes.
    hkdfSha256: (ikm, info, length) => new Promise((resolve, reject) => {
      crypto.hkdf("sha256", Buffer.from(ikm, "utf8"), Buffer.alloc(0), Buffer.from(info, "utf8"), length, (err, out) => {
        if (err) reject(err);
        else resolve(new Uint8Array(out));
      });
    }),
    // Chave AES-256-GCM a partir de 32 bytes. O objeto devolvido é opaco.
    aesGcmKey: async (raw) => ({ raw: Buffer.from(raw) }),
    // Cifra e devolve cifrado ‖ tag (16 bytes).
    aesGcmSeal: async (k, nonce, plaintext, aad) => {
      const c = crypto.createCipheriv("aes-256-gcm", k.raw, nonce, { authTagLength: TAG_BYTES });
      c.setAAD(aad);
      const out = Buffer.concat([c.update(plaintext), c.final(), c.getAuthTag()]);
      return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
    },
    // Decifra cifrado ‖ tag. Lança se a autenticação falhar.
    aesGcmOpen: async (k, nonce, sealed, aad) => {
      if (sealed.length < TAG_BYTES) throw new Error("Ciphertext too short");
      const d = crypto.createDecipheriv("aes-256-gcm", k.raw, nonce, { authTagLength: TAG_BYTES });
      d.setAuthTag(sealed.subarray(sealed.length - TAG_BYTES));
      d.setAAD(aad);
      const out = Buffer.concat([d.update(sealed.subarray(0, sealed.length - TAG_BYTES)), d.final()]);
      return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
    }
  };
}
const activePaths = /* @__PURE__ */ new Set();
async function syncDir(dir) {
  if (process.platform === "win32") return;
  let h = null;
  try {
    h = await fsp.open(dir, "r");
    await h.sync();
  } catch (e) {
  } finally {
    if (h) await h.close().catch(() => {
    });
  }
}
async function finalMode(p) {
  try {
    return (await fsp.stat(p)).mode & 4095;
  } catch (e) {
    let mask = 18;
    try {
      mask = process.umask();
    } catch (err) {
    }
    return 438 & ~mask;
  }
}
function fileWriter(p, start, { keepPartial = false } = {}) {
  const key = path.resolve(p);
  if (activePaths.has(key)) throw new Error(`Another transfer is already saving to ${p}`);
  const inPlace = start > 0 || keepPartial;
  let existed = true;
  if (start > 0) {
    const size = fs.statSync(p).size;
    if (size < start) {
      throw new RangeError(`Cannot resume: ${p} has ${size} bytes, fewer than the offset ${start}`);
    }
  } else if (inPlace) {
    existed = fs.existsSync(p);
  }
  const target = inPlace ? p : path.join(path.dirname(p), `.${path.basename(p)}.peerlink-tmp`);
  activePaths.add(key);
  let fh = null;
  let pos = start;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    activePaths.delete(key);
  };
  const closeHandle = async () => {
    const h = fh;
    fh = null;
    if (h) await h.close().catch(() => {
    });
  };
  return new WritableStream({
    async start() {
      try {
        if (inPlace) {
          fh = await fsp.open(target, start > 0 ? "r+" : "w");
          if (start > 0) await fh.truncate(start);
        } else {
          await fsp.rm(target, { force: true });
          fh = await fsp.open(target, "wx", 384);
        }
      } catch (e) {
        await closeHandle();
        release();
        throw e;
      }
    },
    async write(chunk) {
      let off = 0;
      while (off < chunk.length) {
        const { bytesWritten } = await fh.write(chunk, off, chunk.length - off, pos);
        off += bytesWritten;
        pos += bytesWritten;
      }
    },
    async close() {
      try {
        if (!inPlace) await fh.chmod(await finalMode(p)).catch(() => {
        });
        await fh.sync();
        await closeHandle();
        if (!inPlace) {
          await fsp.rename(target, p);
          await syncDir(path.dirname(p));
        }
      } catch (e) {
        await closeHandle();
        if (!inPlace) await fsp.rm(target, { force: true }).catch(() => {
        });
        throw e;
      } finally {
        release();
      }
    },
    async abort() {
      await closeHandle();
      try {
        if (!inPlace) await fsp.rm(target, { force: true });
        else if (start > 0) await fsp.truncate(p, start);
        else if (!existed) await fsp.rm(p, { force: true });
        else await fsp.truncate(p, 0);
      } catch (e) {
      } finally {
        release();
      }
    }
  });
}
const toNodeReadable = (webStream) => node_stream.Readable.fromWeb(webStream);
const fromNodeReadable = (nodeStream) => node_stream.Readable.toWeb(nodeStream);
class Peerlink2 extends Peerlink$1 {
  constructor(opts = {}) {
    super({
      ...opts,
      env: "node",
      fsAdapter: {
        // start: retomada (o remetente lê a partir do offset pedido pelo receptor).
        createReadStream: (p, start = 0) => node_stream.Readable.toWeb(fs.createReadStream(p, start > 0 ? { start } : void 0)),
        // Ver fileWriter: download novo vai para um temporário renomeado no
        // close(); retomada e keepPartial gravam direto em `p`.
        createWriteStream: (p, start = 0, opts2) => fileWriter(p, start, opts2),
        // saveTo(writable): abort() do Web Stream destrói o Writable com o erro.
        fromNodeWritable: (w) => node_stream.Writable.toWeb(w),
        fromNodeReadable: (s) => node_stream.Readable.toWeb(s),
        // Esvazia um parcial inválido (retomada com HASH_MISMATCH, ver files.js).
        truncate: (p, n) => fsp.truncate(p, n),
        statSync: fs.statSync
      },
      cryptoAdapter: createNodeCryptoAdapter()
    });
  }
  static generateSecret() {
    return crypto.randomBytes(32).toString("hex");
  }
  async _loadWrtc() {
    if (this.opts.wrtc) return;
    try {
      const wrtcModule = await import("@roamhq/wrtc");
      this.opts.wrtc = wrtcModule.default || wrtcModule;
    } catch (e) {
      throw new PeerlinkError("WRTC_MISSING", "PeerlinkError: WRTC_MISSING - Please npm install @roamhq/wrtc");
    }
  }
  // Relay: usa o WebSocket global (Node 22+) ou o pacote ws (Node 18 a 21).
  async _loadWebSocket() {
    if (this.opts.WebSocket || typeof globalThis.WebSocket === "function") return;
    try {
      const wsModule = await import("ws");
      this.opts.WebSocket = wsModule.WebSocket || wsModule.default;
    } catch (e) {
      throw new PeerlinkError("RELAY_FAILED", "PeerlinkError: RELAY_FAILED - No WebSocket available; please npm install ws");
    }
  }
  async start() {
    await this._loadWrtc();
    if (this.opts.relay) await this._loadWebSocket();
    await super.start();
  }
  // Quem escuta também recebe conexões: precisa do wrtc.
  async listen(opts) {
    await this._loadWrtc();
    return super.listen(opts);
  }
  async dial(opts) {
    await this._loadWrtc();
    return super.dial(opts);
  }
  async connectTo(peerId, opts) {
    await this._loadWrtc();
    return super.connectTo(peerId, opts);
  }
}
exports.PeerlinkError = PeerlinkError;
exports.default = Peerlink2;
exports.fromNodeReadable = fromNodeReadable;
exports.toNodeReadable = toNodeReadable;
