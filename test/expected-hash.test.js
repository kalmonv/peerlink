import { test, expect } from 'vitest';
import crypto from 'node:crypto';
import { createCore, connectPair } from './helpers/fake-peer.js';
import { TYPES } from '../src/core/protocol.js';

const cryptoAdapter = {
  sha1: async (s) => crypto.createHash('sha1').update(s).digest('hex'),
  sha256: async (u8) => crypto.createHash('sha256').update(u8).digest('hex'),
  createHash: (algo) => crypto.createHash(algo),
};
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const setup = async ({ receiverFileOptions } = {}) => {
  const a = createCore('1'.repeat(40), { cryptoAdapter });
  const b = createCore('f'.repeat(40), { cryptoAdapter, fileOptions: receiverFileOptions });
  const pair = await connectPair(a, b);
  // Registra os tipos de frame que A envia (e permite reescrevê-los).
  const sent = [];
  let rewrite = null;
  const origSend = pair.handleA.peer.send.bind(pair.handleA.peer);
  pair.handleA.peer.send = (buf) => {
    if (rewrite) buf = rewrite(buf) || buf;
    sent.push(buf[0]);
    return origSend(buf);
  };
  // Tipos de frame que B envia (ex.: o ACK só sai depois da verificação).
  const sentByB = [];
  const origSendB = pair.handleB.peer.send.bind(pair.handleB.peer);
  pair.handleB.peer.send = (buf) => { sentByB.push(buf[0]); return origSendB(buf); };
  return { a, b, ...pair, sent, sentByB, setRewrite: (fn) => { rewrite = fn; } };
};

const readAll = async (readable) => {
  const chunks = [];
  const reader = readable.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    chunks.push(value);
  }
};

// Aceita a próxima oferta em B com `acceptArgs` e lê o stream até o fim.
const receive = (b, ...acceptArgs) => new Promise(resolve => b.on('file', async (_, offer) => {
  const events = [];
  let incoming;
  try {
    incoming = await offer.accept(...acceptArgs);
  } catch (acceptErr) {
    resolve({ offer, acceptErr, events });
    return;
  }
  incoming.on('done', () => events.push('done'));
  incoming.on('error', e => events.push('error:' + e.code));
  const bytes = await readAll(incoming.stream).catch(e => e);
  resolve({ offer, incoming, bytes, events });
}));

test('expectedHash correct: transfer completes and incoming.hash is exposed', async () => {
  const { a, b, handleA } = await setup();
  const data = crypto.randomBytes(300 * 1024 + 7);
  const result = receive(b, { expectedHash: sha256(data).toUpperCase() });
  await a.sendFile(handleA, data, { name: 'ok.bin' }).promise;
  const { bytes, incoming, events } = await result;
  expect(Buffer.isBuffer(bytes) && bytes.equals(data)).toBe(true);
  expect(incoming.hash).toBe(sha256(data));
  expect(events).toEqual(['done']);
  a.destroy(); b.destroy();
});

test('expectedHash is checked even with verifyHash: false and a sender without hash', async () => {
  const { a, b, handleA } = await setup({ receiverFileOptions: { verifyHash: false } });
  const data = crypto.randomBytes(100 * 1024);
  const result = receive(b, { expectedHash: sha256(data) });
  await a.sendFile(handleA, data, { name: 'nohash.bin', hash: false }).promise;
  const { offer, incoming, events } = await result;
  expect(offer.hash).toBe(false);
  expect(incoming.hash).toBe(sha256(data));
  expect(events).toEqual(['done']);
  a.destroy(); b.destroy();
});

test('expectedHash wrong: HASH_MISMATCH, stream errors, no done, sender is not ACKed', async () => {
  const { a, b, handleA, sentByB } = await setup();
  const data = crypto.randomBytes(200 * 1024);
  const result = receive(b, { expectedHash: sha256(Buffer.from('outro conteúdo')) });
  const sendErr = await a.sendFile(handleA, data, { name: 'x.bin' }).promise.catch(e => e);
  const { bytes, incoming, events } = await result;
  expect(bytes).toBeInstanceOf(Error);
  expect(bytes.code).toBe('HASH_MISMATCH');
  expect(events).toEqual(['error:HASH_MISMATCH']);
  expect(incoming.hash).toBe(null);
  expect(sendErr.code).toBe('HASH_MISMATCH');
  expect(sentByB).not.toContain(TYPES.ACK);
  expect(sentByB).toContain(TYPES.ABORT);
  a.destroy(); b.destroy();
});

test('expectedHash wrong: blob() rejects', async () => {
  const { a, b, handleA } = await setup();
  const data = crypto.randomBytes(50 * 1024);
  const got = new Promise(r => b.on('file', async (_, offer) => {
    const incoming = await offer.accept({ expectedHash: '0'.repeat(64) });
    r(await incoming.blob().then(() => null, e => e));
  }));
  a.sendFile(handleA, data, { name: 'b.bin' });
  expect((await got).code).toBe('HASH_MISMATCH');
  a.destroy(); b.destroy();
});

test('offer.sha256 different from expectedHash: refused before any data', async () => {
  const { a, b, handleA, sent } = await setup();
  const data = crypto.randomBytes(64 * 1024);
  const result = receive(b, { expectedHash: '1'.repeat(64) });
  const tx = a.sendFile(handleA, data, { name: 'h.bin', sha256: sha256(data) });
  const sendErr = await tx.promise.catch(e => e);
  const { offer, acceptErr } = await result;
  expect(offer.sha256).toBe(sha256(data));
  expect(offer.hash).toBe(true);
  expect(acceptErr.code).toBe('HASH_MISMATCH');
  expect(sendErr.code).toBe('REJECTED');
  expect(sent).not.toContain(TYPES.FILE_DATA);
  a.destroy(); b.destroy();
});

test('offer.sha256 equal to expectedHash: accepted normally', async () => {
  const { a, b, handleA } = await setup();
  const data = crypto.randomBytes(64 * 1024);
  const result = receive(b, { expectedHash: sha256(data) });
  await a.sendFile(handleA, data, { name: 'h.bin', sha256: sha256(data) }).promise;
  const { incoming, events } = await result;
  expect(incoming.hash).toBe(sha256(data));
  expect(events).toEqual(['done']);
  a.destroy(); b.destroy();
});

test('sendFile({ sha256 }) that does not match the source fails on the sender', async () => {
  const { a, b, handleA } = await setup();
  const data = crypto.randomBytes(64 * 1024);
  const result = receive(b);
  const sendErr = await a.sendFile(handleA, data, { name: 'h.bin', sha256: 'a'.repeat(64) }).promise.catch(e => e);
  const { events } = await result;
  expect(sendErr.code).toBe('HASH_MISMATCH');
  expect(events).toEqual(['error:HASH_MISMATCH']);
  expect(() => a.sendFile(handleA, data, { sha256: 'xyz' })).toThrow(TypeError);
  a.destroy(); b.destroy();
});

test('malicious sender sends other content with its own hash: only expectedHash catches it', async () => {
  const wanted = crypto.randomBytes(80 * 1024);
  const evil = crypto.randomBytes(80 * 1024);

  // Sem expectedHash, a conferência com o hash do remetente passa (limitação da 1.0).
  {
    const { a, b, handleA } = await setup();
    const result = receive(b);
    await a.sendFile(handleA, evil, { name: wanted.length + '.bin', hash: true }).promise;
    const { events, incoming } = await result;
    expect(events).toEqual(['done']);
    expect(incoming.hash).toBe(sha256(evil)); // a aplicação veria que não é o esperado
    a.destroy(); b.destroy();
  }
  // Com expectedHash, falha.
  {
    const { a, b, handleA } = await setup();
    const result = receive(b, { expectedHash: sha256(wanted) });
    const sendErr = await a.sendFile(handleA, evil, { name: 'x', hash: true }).promise.catch(e => e);
    const { events } = await result;
    expect(events).toEqual(['error:HASH_MISMATCH']);
    expect(sendErr.code).toBe('HASH_MISMATCH');
    a.destroy(); b.destroy();
  }
});

test('sender that lies in FILE_END (data corrupted, FILE_END rewritten to match) is caught', async () => {
  const { a, b, handleA, setRewrite } = await setup();
  const data = crypto.randomBytes(100 * 1024);
  const tampered = Buffer.from(data);
  let frames = 0, offset = 0;
  setRewrite((buf) => {
    if (buf[0] === TYPES.FILE_DATA) {
      const out = new Uint8Array(buf);
      if (++frames === 2) { out[9] ^= 0xff; tampered[offset] ^= 0xff; }
      offset += out.length - 9;
      return out;
    }
    if (buf[0] === TYPES.FILE_END) {
      // Mente: anuncia o hash do conteúdo adulterado.
      const payload = new TextEncoder().encode(JSON.stringify({ sha256: sha256(tampered) }));
      const out = new Uint8Array(9 + payload.length);
      out.set(buf.subarray(0, 9));
      out.set(payload, 9);
      return out;
    }
  });
  const result = receive(b, { expectedHash: sha256(data) });
  const sendErr = await a.sendFile(handleA, data, { name: 'x', hash: true }).promise.catch(e => e);
  const { events } = await result;
  expect(events).toEqual(['error:HASH_MISMATCH']);
  expect(sendErr.code).toBe('HASH_MISMATCH');
  a.destroy(); b.destroy();
});

test('invalid expectedHash throws TypeError and does not consume the offer', async () => {
  const { a, b, handleA } = await setup();
  const data = crypto.randomBytes(10 * 1024);
  const got = new Promise(r => b.on('file', async (_, offer) => {
    const err = await offer.accept({ expectedHash: 'abc' }).catch(e => e);
    const incoming = await offer.accept({ expectedHash: sha256(data) });
    const bytes = await readAll(incoming.stream);
    r({ err, bytes });
  }));
  await a.sendFile(handleA, data, { name: 'x' }).promise;
  const { err, bytes } = await got;
  expect(err).toBeInstanceOf(TypeError);
  expect(bytes.equals(data)).toBe(true);
  a.destroy(); b.destroy();
});

test('without the new options: offer has no sha256 field and incoming.hash comes from verifyHash', async () => {
  const { a, b, handleA, setRewrite } = await setup();
  let offerJson = null;
  setRewrite((buf) => {
    if (buf[0] === TYPES.FILE_OFFER) offerJson = JSON.parse(new TextDecoder().decode(buf.subarray(9)));
  });
  const data = crypto.randomBytes(20 * 1024);
  const result = receive(b);
  await a.sendFile(handleA, data, { name: 'x.bin' }).promise;
  const { offer, incoming } = await result;
  // Entre peers v3, uma origem seekable com tamanho conhecido é oferecida como retomável.
  expect(Object.keys(offerJson).sort()).toEqual(['hash', 'mime', 'name', 'resumable', 'size']);
  expect(offer.sha256).toBe(null);
  expect(incoming.hash).toBe(sha256(data));
  await sleep(5);
  a.destroy(); b.destroy();
});

test('peer closing mid-transfer errors the stream (not a normal end)', async () => {
  const { a, b, handleA, rawA } = await setup();
  const data = crypto.randomBytes(2 * 1024 * 1024);
  const got = new Promise(r => b.on('file', async (_, offer) => {
    const incoming = await offer.accept({ expectedHash: sha256(data) });
    const reader = incoming.stream.getReader();
    await reader.read();
    rawA.destroy();
    let err = null;
    try { for (;;) { const { done } = await reader.read(); if (done) break; } } catch (e) { err = e; }
    r({ err, hash: incoming.hash });
  }));
  a.sendFile(handleA, data, { name: 'x' }).promise.catch(() => {});
  const { err, hash } = await got;
  expect(err?.code).toBe('PEER_CLOSED');
  expect(hash).toBe(null);
  a.destroy(); b.destroy();
});
