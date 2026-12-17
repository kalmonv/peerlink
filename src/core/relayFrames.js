import { PeerlinkError } from './errors.js';

// Frames do relay (servidor.md, itens 5 e 6.2). Só codificação: sem rede e sem
// cripto. Usado pelo cliente e pelo servidor de teste.
//
// Controle (join, leave, sub, unsub, erro) vai em JSON, em frame de texto.
// Conteúdo (pub, to, signal) vai em frame binário:
//
//   cliente → servidor              servidor → cliente
//   pub     0x01 ‖ topic ‖ data     pub     0x01 ‖ from ‖ topic ‖ data
//   to      0x02 ‖ to    ‖ data     to      0x02 ‖ from ‖ data
//   signal  0x03 ‖ to    ‖ data     signal  0x03 ‖ from ‖ data
//
// peerId: 20 bytes (40 hex). Tópico: 16 bytes (32 hex); a sala inteira ('')
// são 16 bytes zero.

export const RELAY_PROTOCOL_VERSION = 1;

export const FRAME = { PUB: 0x01, TO: 0x02, SIGNAL: 0x03 };
export const FRAME_NAMES = { [FRAME.PUB]: 'pub', [FRAME.TO]: 'to', [FRAME.SIGNAL]: 'signal' };

export const ID_BYTES = 20;
export const TOPIC_BYTES = 16;
export const ROOM_TOPIC = ''; // tópico da sala inteira

// Conteúdo de data (item 6.2):
//   texto = from (20) ‖ ts (8, ms) ‖ topic (16) ‖ formato (1) ‖ payload
//   data  = nonce (12) ‖ AES-256-GCM(texto) com tag (16), ou o próprio texto sem secret
export const TS_BYTES = 8;
export const NONCE_BYTES = 12;
export const TAG_BYTES = 16;
export const TEXT_HEADER_BYTES = ID_BYTES + TS_BYTES + TOPIC_BYTES + 1;

// Formato do payload: os mesmos subtipos de send() (messaging.js).
export const FORMAT = { STRING: 0, JSON: 1, BYTES: 2 };
const FORMAT_NAMES = { [FORMAT.STRING]: 'string', [FORMAT.JSON]: 'json', [FORMAT.BYTES]: 'bytes' };

// maxPayload do servidor e o maior payload útil de broadcast/sendTo. A sobra
// cobre o maior cabeçalho de frame (1 + 20 + 16), nonce, tag e o cabeçalho de texto.
export const SERVER_MAX_PAYLOAD = 16 * 1024;
export const MAX_MESSAGE_SIZE = 15 * 1024;
export const MAX_FRAME_OVERHEAD = 1 + ID_BYTES + TOPIC_BYTES + NONCE_BYTES + TAG_BYTES + TEXT_HEADER_BYTES;

const HEX_RE = /^[0-9a-f]*$/;

export const isHexId = (s, bytes) => typeof s === 'string' && s.length === bytes * 2 && HEX_RE.test(s);

export function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !HEX_RE.test(hex)) {
    throw new TypeError('Invalid hex string');
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function bytesToHex(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i++) s += u8[i].toString(16).padStart(2, '0');
  return s;
}

const malformed = (msg) => new PeerlinkError('PROTOCOL', `Malformed relay frame: ${msg}`);

const idBytes = (hex, what) => {
  if (!isHexId(hex, ID_BYTES)) throw new TypeError(`${what} must be ${ID_BYTES * 2} lowercase hex characters`);
  return hexToBytes(hex);
};

// Tópico em hex (32) ou '' para a sala inteira.
export const topicBytes = (hex) => {
  if (hex === ROOM_TOPIC) return new Uint8Array(TOPIC_BYTES);
  if (!isHexId(hex, TOPIC_BYTES)) throw new TypeError(`topic must be '' or ${TOPIC_BYTES * 2} lowercase hex characters`);
  return hexToBytes(hex);
};

const isZero = (u8) => u8.every((b) => b === 0);
const topicHex = (u8) => (isZero(u8) ? ROOM_TOPIC : bytesToHex(u8));

const toU8 = (data) => {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  throw new TypeError('Frame must be binary');
};

const join = (parts) => {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

const checkType = (type) => {
  if (!FRAME_NAMES[type]) throw new TypeError(`Unknown relay frame type: ${type}`);
};

// ---- cliente → servidor ----

// { type, topic } para pub; { type, to } para to/signal.
export function encodeClientFrame({ type, topic, to, data }) {
  checkType(type);
  const target = type === FRAME.PUB ? topicBytes(topic) : idBytes(to, 'to');
  return join([Uint8Array.of(type), target, toU8(data)]);
}

export function decodeClientFrame(buf) {
  const u8 = toU8(buf);
  if (u8.length < 1) throw malformed('empty');
  const type = u8[0];
  if (!FRAME_NAMES[type]) throw malformed(`unknown type ${type}`);
  const len = type === FRAME.PUB ? TOPIC_BYTES : ID_BYTES;
  if (u8.length < 1 + len) throw malformed('header too short');
  const target = u8.subarray(1, 1 + len);
  const data = u8.subarray(1 + len);
  return type === FRAME.PUB
    ? { type, topic: topicHex(target), data }
    : { type, to: bytesToHex(target), data };
}

// ---- servidor → cliente ----

export function encodeServerFrame({ type, from, topic, data }) {
  checkType(type);
  const parts = [Uint8Array.of(type), idBytes(from, 'from')];
  if (type === FRAME.PUB) parts.push(topicBytes(topic));
  parts.push(toU8(data));
  return join(parts);
}

export function decodeServerFrame(buf) {
  const u8 = toU8(buf);
  if (u8.length < 1) throw malformed('empty');
  const type = u8[0];
  if (!FRAME_NAMES[type]) throw malformed(`unknown type ${type}`);
  const head = 1 + ID_BYTES + (type === FRAME.PUB ? TOPIC_BYTES : 0);
  if (u8.length < head) throw malformed('header too short');
  const from = bytesToHex(u8.subarray(1, 1 + ID_BYTES));
  const data = u8.subarray(head);
  return type === FRAME.PUB
    ? { type, from, topic: topicHex(u8.subarray(1 + ID_BYTES, head)), data }
    : { type, from, data };
}

// ---- payload ----

// O mesmo que send() aceita: string, Uint8Array ou qualquer valor JSON.
export function encodePayload(data) {
  if (typeof data === 'string') return { format: FORMAT.STRING, bytes: new TextEncoder().encode(data) };
  if (data instanceof Uint8Array) return { format: FORMAT.BYTES, bytes: data };
  const json = JSON.stringify(data);
  if (json === undefined) throw new TypeError('Payload is not serializable');
  return { format: FORMAT.JSON, bytes: new TextEncoder().encode(json) };
}

export function decodePayload(format, bytes) {
  switch (format) {
    case FORMAT.STRING: return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    case FORMAT.JSON: return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    case FORMAT.BYTES: return bytes.slice();
    default: throw malformed(`unknown payload format ${format}`);
  }
}

// ---- texto (o que vai cifrado) ----

export function encodeText({ from, ts, topic = ROOM_TOPIC, format, payload }) {
  if (!Number.isSafeInteger(ts) || ts < 0) throw new TypeError('ts must be a non-negative safe integer');
  if (!(format in FORMAT_NAMES)) throw new TypeError(`Unknown payload format: ${format}`);
  const head = new Uint8Array(TEXT_HEADER_BYTES);
  head.set(idBytes(from, 'from'), 0);
  new DataView(head.buffer).setBigUint64(ID_BYTES, BigInt(ts));
  head.set(topicBytes(topic), ID_BYTES + TS_BYTES);
  head[TEXT_HEADER_BYTES - 1] = format;
  return join([head, toU8(payload)]);
}

export function decodeText(buf) {
  const u8 = toU8(buf);
  if (u8.length < TEXT_HEADER_BYTES) throw malformed('text too short');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const ts = dv.getBigUint64(ID_BYTES);
  if (ts > BigInt(Number.MAX_SAFE_INTEGER)) throw malformed('ts out of range');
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

// AAD da cifra: room (20 bytes) ‖ tipo do frame. Amarrar o tipo impede o
// servidor de transformar um `to` num `signal` (ou o contrário).
export function relayAad(room, type) {
  checkType(type);
  return join([idBytes(room, 'room'), Uint8Array.of(type)]);
}
