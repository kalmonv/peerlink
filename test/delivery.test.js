import { test, expect } from 'vitest';
import crypto from 'node:crypto';
import { createCore, connectPair } from './helpers/fake-peer.js';
import { TYPES } from '../src/core/protocol.js';

const cryptoAdapter = {
  sha1: async (s) => crypto.createHash('sha1').update(s).digest('hex'),
  sha256: async (u8) => crypto.createHash('sha256').update(u8).digest('hex'),
  createHash: (algo) => crypto.createHash(algo),
};

const setup = async (optsA = {}, optsB = {}) => {
  const a = createCore('1'.repeat(40), { cryptoAdapter, ...optsA });
  const b = createCore('f'.repeat(40), { cryptoAdapter, ...optsB });
  const pair = await connectPair(a, b);
  return { a, b, ...pair };
};

// Descarta os frames de um tipo antes de chegarem ao handle (ex.: ACK perdido).
const dropFrames = (handle, type) => {
  const orig = handle._onData.bind(handle);
  handle._onData = (buf) => { if (buf[0] !== type) orig(buf); };
};

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const readAll = async (readable) => {
  const reader = readable.getReader();
  for (;;) { if ((await reader.read()).done) return; }
};

test('send() resolves only after the receiver acknowledges', async () => {
  const { a, b, handleA } = await setup();
  let handled = false;
  b.on('msg', () => { handled = true; });
  const [peer, reply] = await a.send(handleA, 'hi');
  // o ACK é enviado antes do evento 'msg', no mesmo ciclo: ao resolver, já foi entregue
  expect(handled).toBe(true);
  expect([peer, reply]).toEqual([handleA, null]);
  expect(handleA.msg.outgoing.size).toBe(0);
  a.destroy(); b.destroy();
});

test('send() rejects with TIMEOUT when no ACK arrives', async () => {
  const { a, b, handleA } = await setup({ messageTimeout: 50 });
  b.on('msg', () => {});
  dropFrames(handleA, TYPES.ACK);
  await expect(a.send(handleA, 'hi')).rejects.toMatchObject({ code: 'TIMEOUT', message: 'Message delivery not acknowledged' });
  expect(handleA.msg.outgoing.size).toBe(0);
  a.destroy(); b.destroy();
});

test('send() rejects with PEER_CLOSED if the peer closes before the ACK', async () => {
  const { a, b, handleA } = await setup();
  dropFrames(handleA, TYPES.ACK);
  const p = a.send(handleA, 'hi');
  await sleep(10);
  a.destroy();
  await expect(p).rejects.toMatchObject({ code: 'PEER_CLOSED' });
  b.destroy();
});

test('awaitReply fails fast with the receiver code when the message is refused', async () => {
  const { a, b, handleA } = await setup({ messageTimeout: 5000 }, { maxMessageSize: 1024 });
  const start = Date.now();
  await expect(a.send(handleA, 'x'.repeat(4096), { awaitReply: true })).rejects.toMatchObject({ code: 'TOO_LARGE' });
  expect(Date.now() - start).toBeLessThan(1000); // não esperou o timeout da resposta
  expect(handleA.msg.inFlight.size).toBe(0);
  expect(handleA.msg.outgoing.size).toBe(0);
  a.destroy(); b.destroy();
});

test('fire-and-forget reply does not cause unhandledRejection when the peer closes', async () => {
  const { a, b, handleA } = await setup();
  const unhandled = [];
  const onUnhandled = (e) => unhandled.push(e);
  process.on('unhandledRejection', onUnhandled);
  b.on('msg', (_, m) => {
    m.reply('ok');   // sem await
    b.destroy();     // peer cai antes do ACK da resposta
  });
  a.send(handleA, 'hi').catch(() => {});
  await sleep(80);
  process.off('unhandledRejection', onUnhandled);
  expect(unhandled).toEqual([]);
  a.destroy();
});

test('file: done waits for the receiver to verify; lost ACK is a TIMEOUT', async () => {
  const { a, b, handleA } = await setup({ messageTimeout: 100 });
  b.on('file', async (_, offer) => readAll((await offer.accept()).stream));
  dropFrames(handleA, TYPES.ACK);
  let done = false;
  const tx = a.sendFile(handleA, crypto.randomBytes(100 * 1024), { name: 'f' });
  tx.on('done', () => { done = true; });
  await expect(tx.promise).rejects.toMatchObject({ code: 'TIMEOUT', message: 'File delivery not acknowledged' });
  expect(done).toBe(false);
  a.destroy(); b.destroy();
});

test('file: corrupted data makes the SENDER fail with HASH_MISMATCH', async () => {
  const { a, b, handleA } = await setup();
  b.on('file', async (_, offer) => {
    const incoming = await offer.accept();
    readAll(incoming.stream).catch(() => {});
  });
  let dataFrames = 0;
  const origSend = handleA.peer.send.bind(handleA.peer);
  handleA.peer.send = (buf) => {
    if (buf[0] === TYPES.FILE_DATA && ++dataFrames === 2) { buf = new Uint8Array(buf); buf[30] ^= 1; }
    return origSend(buf);
  };
  const tx = a.sendFile(handleA, crypto.randomBytes(100 * 1024), { name: 'f', hash: true });
  await expect(tx.promise).rejects.toMatchObject({ code: 'HASH_MISMATCH' });
  a.destroy(); b.destroy();
});

test('stream: close() resolves after the receiver acknowledges END', async () => {
  const { a, b, handleA } = await setup({ messageTimeout: 100 });
  b.on('stream', (_, rs) => readAll(rs));

  const ws = await a.createStream(handleA, {});
  const w = ws.getWriter();
  await w.write(new Uint8Array(10));
  await w.close();
  expect(handleA.streams.closing.size).toBe(0);

  dropFrames(handleA, TYPES.ACK);
  const ws2 = await a.createStream(handleA, {});
  await expect(ws2.getWriter().close()).rejects.toMatchObject({ code: 'TIMEOUT' });
  expect(handleA.streams.closing.size).toBe(0);
  a.destroy(); b.destroy();
});
