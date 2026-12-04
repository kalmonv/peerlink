export const TYPES = {
  MSG: 0x01, MSG_REPLY: 0x02,
  FILE_OFFER: 0x10, FILE_ACCEPT: 0x11, FILE_REJECT: 0x12, FILE_DATA: 0x13, FILE_END: 0x14,
  STREAM_OPEN: 0x20, STREAM_DATA: 0x21, STREAM_END: 0x22,
  // ACK: o receptor confirma que processou o canal (mensagem completa,
  // arquivo verificado, fim de stream). Payload vazio.
  CREDIT: 0x30, ACK: 0x31, ABORT: 0x3F,
  // Heartbeat (canal 0): PING leva um timestamp f64; PONG o devolve igual.
  PING: 0x32, PONG: 0x33, MEDIA_INFO: 0x40, RENEGOTIATE: 0x50,
  // Handshake: os dois lados enviam HELLO; com `secret`, cada um prova o segredo
  // com AUTH (HMAC sobre os nonces e as fingerprints DTLS). O peer de menor id
  // (árbitro) responde HELLO_ACK quando aceita a conexão (deduplicação determinística).
  HELLO: 0x99, HELLO_ACK: 0x9A, AUTH: 0x9B
};

// Versão do protocolo de frames, enviada no HELLO (campo v). A v1 (HELLO sem
// versão) não é compatível: canais por paridade, HELLO_ACK, ACK, PING/PONG.
export const PROTOCOL_VERSION = 2;
export const MIN_PROTOCOL_VERSION = 2;

export const FLAGS = { NONE: 0, FIN: 1 };
export const HEADER_SIZE = 9;
// Maior payload aceito em um frame (= maior chunkSize permitido).
export const MAX_PAYLOAD = 64 * 1024;

export function encodeFrame(type, flags, channelId, seq, payload) {
  const buf = new Uint8Array(HEADER_SIZE + (payload ? payload.length : 0));
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  view.setUint8(0, type);
  view.setUint8(1, flags);
  view.setUint32(2, channelId, false);
  view.setUint8(6, (seq >> 16) & 0xff);
  view.setUint8(7, (seq >> 8) & 0xff);
  view.setUint8(8, seq & 0xff);
  if (payload) buf.set(payload, HEADER_SIZE);
  return buf;
}

export function decodeFrame(buf) {
  if (buf.length < HEADER_SIZE) return null;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const type = view.getUint8(0);
  const flags = view.getUint8(1);
  const channelId = view.getUint32(2, false);
  const seq = (view.getUint8(6) << 16) | (view.getUint8(7) << 8) | view.getUint8(8);
  const payload = buf.subarray(HEADER_SIZE);
  return { type, flags, channelId, seq, payload };
}