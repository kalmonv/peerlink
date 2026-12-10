import { test, expect } from 'vitest';
import crypto from 'node:crypto';
import { createCore, connectPair } from './helpers/fake-peer.js';
import FlowController from '../src/core/flow.js';
import { TYPES, MAX_PAYLOAD } from '../src/core/protocol.js';

// CREDIT agrupado (a cada 64 KiB consumidos) e nunca depois do fim do canal.

const LOW_ID = '1'.repeat(40);
const HIGH_ID = 'f'.repeat(40);
const cryptoAdapter = {
  sha1: async (s) => crypto.createHash('sha1').update(s).digest('hex'),
  sha256: async (u8) => crypto.createHash('sha256').update(u8).digest('hex'),
  createHash: (algo) => crypto.createHash(algo),
};

const setup = async (opts = {}) => {
  const a = createCore(LOW_ID, { cryptoAdapter, ...opts });
  const b = createCore(HIGH_ID, { cryptoAdapter, ...opts });
  const errors = [];
  a.on('error', e => errors.push(e));
  b.on('error', e => errors.push(e));
  const pair = await connectPair(a, b);
  return { a, b, errors, ...pair };
};

// Frames de um tipo enviados por um FakeSimplePeer: [{ channelId, amount }].
const spySent = (raw, type) => {
  const sent = [];
  const orig = raw.send.bind(raw);
  raw.send = (buf) => {
    if (buf[0] === type) {
      const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
      sent.push({ channelId: view.getUint32(2, false), amount: buf.length >= 13 ? view.getUint32(9, false) : null });
    }
    return orig(buf);
  };
  return sent;
};

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

test('FlowController.grant() sends one CREDIT per 64 KiB; forget() drops the rest', () => {
  const sent = [];
  const flow = new FlowController({ sendRaw: (type, f, ch, s, payload) => sent.push([ch, new DataView(payload.buffer).getUint32(0, false)]) });
  expect(flow.creditBatch).toBe(64 * 1024);
  for (let i = 0; i < 3; i++) flow.grant(1, 16384);
  expect(sent).toEqual([]);
  flow.grant(1, 16384);
  expect(sent).toEqual([[1, 65536]]);
  flow.grant(1, 1000);
  flow.grant(3, 70000); // passa do lote de uma vez
  expect(sent).toEqual([[1, 65536], [3, 70000]]);
  flow.forget(1);
  expect(flow.pendingCredits.size).toBe(0);
  flow.grant(1, 0);
  expect(flow.pendingCredits.size).toBe(0);
});

test('withheld credit never blocks a full-size chunk (no deadlock)', () => {
  const flow = new FlowController({ sendRaw() {} });
  expect(flow.creditBatch + MAX_PAYLOAD).toBeLessThanOrEqual(flow.initialWindow);
});

test('a small message gets an ACK and no CREDIT', async () => {
  const { a, b, handleA, rawB, errors } = await setup();
  const credits = spySent(rawB, TYPES.CREDIT);
  const acks = spySent(rawB, TYPES.ACK);
  const got = new Promise(r => b.once('msg', (_, m) => r(m.data)));
  await a.send(handleA, { oi: 'tudo bem?' });
  expect(await got).toEqual({ oi: 'tudo bem?' });
  expect(credits).toEqual([]);
  expect(acks).toHaveLength(1);
  expect(errors).toEqual([]);
  a.destroy(); b.destroy();
});

test('a 1 MiB message: CREDITs grouped in 64 KiB, none for the last frame', async () => {
  const { a, b, handleA, rawB, errors } = await setup();
  const credits = spySent(rawB, TYPES.CREDIT);
  const data = new Uint8Array(1024 * 1024).map((_, i) => i & 0xff);
  const got = new Promise(r => b.once('msg', (_, m) => r(m.data)));
  await a.send(handleA, data);
  expect(await got).toEqual(data);
  // 65 frames de 16 KiB (o 1º tem 1 byte de subtipo): antes, 65 CREDITs.
  expect(credits.length).toBe(16);
  expect(credits.every(c => c.amount >= 64 * 1024)).toBe(true);
  expect(b.peers.get(a.id).flow.pendingCredits.size).toBe(0);
  expect(errors).toEqual([]);
  a.destroy(); b.destroy();
});

test('a 2 MiB file read slowly: grouped CREDITs, none after FILE_END, nothing left pending', async () => {
  const { a, b, handleA, rawB, errors } = await setup();
  const credits = spySent(rawB, TYPES.CREDIT);
  const data = crypto.randomBytes(2 * 1024 * 1024);
  let creditsAtEnd = null;
  const received = new Promise((resolve) => {
    b.once('file', async (_, offer) => {
      const incoming = await offer.accept();
      incoming.on('done', () => { creditsAtEnd = credits.length; });
      const reader = incoming.stream.getReader();
      const chunks = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        await sleep(0); // consumidor um pouco lento
      }
      resolve(Buffer.concat(chunks));
    });
  });
  const tx = a.sendFile(handleA, data, { name: 'x.bin' });
  await tx.promise;
  expect((await received).equals(data)).toBe(true);
  expect(credits.length).toBeLessThanOrEqual(2 * 1024 * 1024 / (64 * 1024)); // antes: 128
  expect(credits.length).toBe(creditsAtEnd); // nenhum depois do FILE_END
  expect(b.peers.get(a.id).flow.pendingCredits.size).toBe(0);
  expect(errors).toEqual([]);
  a.destroy(); b.destroy();
});

test('with 64 KiB chunks a 3 MiB file still flows (withheld credit < one chunk of window)', async () => {
  const { a, b, handleA, errors } = await setup({ chunkSize: 65536 });
  const data = crypto.randomBytes(3 * 1024 * 1024);
  const received = new Promise((resolve) => {
    b.once('file', async (_, offer) => {
      const incoming = await offer.accept();
      resolve(Buffer.from(await (await incoming.blob()).arrayBuffer()));
    });
  });
  await a.sendFile(handleA, data, { name: 'y.bin' }).promise;
  expect((await received).equals(data)).toBe(true);
  expect(errors).toEqual([]);
  a.destroy(); b.destroy();
});

test('a stream: grouped CREDITs and none after STREAM_END', async () => {
  const { a, b, handleA, rawB, errors } = await setup();
  const credits = spySent(rawB, TYPES.CREDIT);
  const ended = spySent(rawB, TYPES.ACK);
  const got = new Promise((resolve) => {
    b.once('stream', async (_, readable) => {
      let total = 0;
      for await (const chunk of readable) total += chunk.length;
      resolve(total);
    });
  });
  const writable = await a.createStream(handleA, { t: 1 });
  const writer = writable.getWriter();
  for (let i = 0; i < 64; i++) await writer.write(new Uint8Array(16384));
  await writer.close();
  expect(await got).toBe(64 * 16384);
  expect(credits.length).toBeLessThanOrEqual(16);
  expect(ended).toHaveLength(1);
  expect(errors).toEqual([]);
  a.destroy(); b.destroy();
});
