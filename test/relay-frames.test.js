import { test, expect } from 'vitest';
import {
  FRAME, FORMAT, ROOM_TOPIC, ID_BYTES, TOPIC_BYTES, TEXT_HEADER_BYTES, MAX_MESSAGE_SIZE, SERVER_MAX_PAYLOAD,
  MAX_FRAME_OVERHEAD, encodeClientFrame, decodeClientFrame, encodeServerFrame, decodeServerFrame,
  encodeText, decodeText, encodePayload, decodePayload, relayAad, hexToBytes, bytesToHex
} from '../src/core/relayFrames.js';

const A = 'a1'.repeat(20);
const B = 'b2'.repeat(20);
const T = 'c3'.repeat(16);
const bytes = (...xs) => Uint8Array.from(xs);

test('hex helpers round-trip and reject invalid input', () => {
  expect(bytesToHex(hexToBytes(A))).toBe(A);
  expect(() => hexToBytes('abc')).toThrow(TypeError);
  expect(() => hexToBytes('zz')).toThrow(TypeError);
  expect(() => hexToBytes('AB')).toThrow(TypeError); // só minúsculas
});

test('client pub frame: type, 16-byte topic, data', () => {
  const f = encodeClientFrame({ type: FRAME.PUB, topic: T, data: bytes(9, 8, 7) });
  expect(f.length).toBe(1 + TOPIC_BYTES + 3);
  expect(f[0]).toBe(FRAME.PUB);
  expect(decodeClientFrame(f)).toEqual({ type: FRAME.PUB, topic: T, data: bytes(9, 8, 7) });
});

test('room topic travels as 16 zero bytes and decodes back to ""', () => {
  const f = encodeClientFrame({ type: FRAME.PUB, topic: ROOM_TOPIC, data: bytes() });
  expect(Array.from(f.subarray(1, 1 + TOPIC_BYTES)).every((b) => b === 0)).toBe(true);
  expect(decodeClientFrame(f).topic).toBe(ROOM_TOPIC);
});

test('client to/signal frames carry a 20-byte peerId', () => {
  for (const type of [FRAME.TO, FRAME.SIGNAL]) {
    const f = encodeClientFrame({ type, to: B, data: bytes(1) });
    expect(f.length).toBe(1 + ID_BYTES + 1);
    expect(decodeClientFrame(f)).toEqual({ type, to: B, data: bytes(1) });
  }
});

test('server frames carry from (and topic on pub)', () => {
  const pub = encodeServerFrame({ type: FRAME.PUB, from: A, topic: T, data: bytes(5) });
  expect(pub.length).toBe(1 + ID_BYTES + TOPIC_BYTES + 1);
  expect(decodeServerFrame(pub)).toEqual({ type: FRAME.PUB, from: A, topic: T, data: bytes(5) });
  const to = encodeServerFrame({ type: FRAME.SIGNAL, from: A, data: bytes(6) });
  expect(decodeServerFrame(to)).toEqual({ type: FRAME.SIGNAL, from: A, data: bytes(6) });
});

test('empty data is allowed', () => {
  const f = encodeClientFrame({ type: FRAME.TO, to: B, data: new Uint8Array(0) });
  expect(decodeClientFrame(f).data.length).toBe(0);
});

test('malformed frames are rejected with PROTOCOL', () => {
  const bad = [
    bytes(),                                  // vazio
    bytes(0x7f, 1, 2, 3),                     // tipo desconhecido
    bytes(FRAME.PUB, ...new Array(15).fill(0)), // tópico curto
    bytes(FRAME.TO, ...new Array(19).fill(0))   // peerId curto
  ];
  for (const b of bad) {
    expect(() => decodeClientFrame(b)).toThrow(expect.objectContaining({ code: 'PROTOCOL' }));
  }
  expect(() => decodeServerFrame(bytes(FRAME.PUB, ...new Array(ID_BYTES + 15).fill(0))))
    .toThrow(expect.objectContaining({ code: 'PROTOCOL' }));
});

test('encoders validate ids and topics', () => {
  expect(() => encodeClientFrame({ type: FRAME.TO, to: 'abc', data: bytes() })).toThrow(TypeError);
  expect(() => encodeClientFrame({ type: FRAME.PUB, topic: 'canal:geral', data: bytes() })).toThrow(TypeError);
  expect(() => encodeClientFrame({ type: 9, to: B, data: bytes() })).toThrow(TypeError);
  expect(() => encodeServerFrame({ type: FRAME.TO, from: A.toUpperCase(), data: bytes() })).toThrow(TypeError);
});

test('decoders accept Buffer, ArrayBuffer and views with offset', () => {
  const f = encodeClientFrame({ type: FRAME.TO, to: B, data: bytes(1, 2) });
  const padded = new Uint8Array(f.length + 3);
  padded.set(f, 3);
  expect(decodeClientFrame(padded.subarray(3)).to).toBe(B);
  expect(decodeClientFrame(Buffer.from(f)).to).toBe(B);
  expect(decodeClientFrame(f.slice().buffer).to).toBe(B);
});

test('payload formats match send(): string, JSON and bytes', () => {
  const cases = [
    ['olá', FORMAT.STRING],
    [{ a: [1, 2], b: null }, FORMAT.JSON],
    [42, FORMAT.JSON],
    [null, FORMAT.JSON],
    [bytes(0, 255), FORMAT.BYTES]
  ];
  for (const [value, format] of cases) {
    const p = encodePayload(value);
    expect(p.format).toBe(format);
    expect(decodePayload(p.format, p.bytes)).toEqual(value);
  }
  expect(() => encodePayload(undefined)).toThrow(TypeError);
  expect(() => decodePayload(FORMAT.STRING, bytes(0xff))).toThrow(); // UTF-8 inválido
  expect(() => decodePayload(7, bytes())).toThrow(expect.objectContaining({ code: 'PROTOCOL' }));
});

test('decoded bytes payload does not alias the frame buffer', () => {
  const src = bytes(1, 2, 3);
  const out = decodePayload(FORMAT.BYTES, src);
  src[0] = 99;
  expect(out[0]).toBe(1);
});

test('text round-trips from, ts, topic, format and payload', () => {
  const ts = 1765990000123;
  const t = encodeText({ from: A, ts, topic: T, format: FORMAT.JSON, payload: bytes(7, 7) });
  expect(t.length).toBe(TEXT_HEADER_BYTES + 2);
  expect(decodeText(t)).toEqual({ from: A, ts, topic: T, format: FORMAT.JSON, payload: bytes(7, 7) });
  expect(decodeText(encodeText({ from: A, ts: 0, format: FORMAT.STRING, payload: bytes() })).topic).toBe(ROOM_TOPIC);
});

test('text rejects bad ts, unknown format and short input', () => {
  expect(() => encodeText({ from: A, ts: -1, format: FORMAT.JSON, payload: bytes() })).toThrow(TypeError);
  expect(() => encodeText({ from: A, ts: 1.5, format: FORMAT.JSON, payload: bytes() })).toThrow(TypeError);
  expect(() => encodeText({ from: A, ts: 1, format: 9, payload: bytes() })).toThrow(TypeError);
  expect(() => decodeText(new Uint8Array(TEXT_HEADER_BYTES - 1))).toThrow(expect.objectContaining({ code: 'PROTOCOL' }));
  const t = encodeText({ from: A, ts: 1, format: FORMAT.JSON, payload: bytes() });
  t[TEXT_HEADER_BYTES - 1] = 9;
  expect(() => decodeText(t)).toThrow(expect.objectContaining({ code: 'PROTOCOL' }));
  const big = encodeText({ from: A, ts: 1, format: FORMAT.JSON, payload: bytes() });
  big.fill(0xff, ID_BYTES, ID_BYTES + 8); // ts acima de MAX_SAFE_INTEGER
  expect(() => decodeText(big)).toThrow(expect.objectContaining({ code: 'PROTOCOL' }));
});

test('AAD binds room and frame type', () => {
  const room = 'd4'.repeat(20);
  const aad = relayAad(room, FRAME.TO);
  expect(aad.length).toBe(ID_BYTES + 1);
  expect(aad[ID_BYTES]).toBe(FRAME.TO);
  expect(relayAad(room, FRAME.SIGNAL)).not.toEqual(aad);
});

test('largest message fits in the server maxPayload', () => {
  expect(MAX_MESSAGE_SIZE + MAX_FRAME_OVERHEAD).toBeLessThanOrEqual(SERVER_MAX_PAYLOAD);
});
