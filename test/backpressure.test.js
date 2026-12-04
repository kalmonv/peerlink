import { test, expect } from 'vitest';
import crypto from 'node:crypto';
import { createCore, connectPair } from './helpers/fake-peer.js';
import { encodeFrame, TYPES } from '../src/core/protocol.js';
import { encodeJSON } from '../src/core/utils.js';

const WINDOW = 512 * 1024;
const LOW_ID = '1'.repeat(40);
const HIGH_ID = 'f'.repeat(40);

const cryptoAdapter = {
  sha1: async (s) => crypto.createHash('sha1').update(s).digest('hex'),
  sha256: async (u8) => crypto.createHash('sha256').update(u8).digest('hex'),
  createHash: (algo) => crypto.createHash(algo),
};

const setup = async () => {
  const a = createCore(LOW_ID, { cryptoAdapter });
  const b = createCore(HIGH_ID, { cryptoAdapter });
  const errors = [];
  a.on('error', e => errors.push(e));
  b.on('error', e => errors.push(e));
  const pair = await connectPair(a, b);
  return { a, b, errors, ...pair };
};

// Soma os bytes de payload de um tipo de frame enviados por um FakeSimplePeer.
const countSent = (raw, type) => {
  const counter = { bytes: 0 };
  const orig = raw.send.bind(raw);
  raw.send = (buf) => {
    if (buf[0] === type) counter.bytes += buf.length - 9;
    return orig(buf);
  };
  return counter;
};

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const readAllBytes = async (readable) => {
  const chunks = [];
  const reader = readable.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    chunks.push(value);
  }
};

test('stream: a slow consumer pauses the sender and bounds receiver memory', async () => {
  const { a, b, errors, handleA, handleB, rawA } = await setup();
  const sent = countSent(rawA, TYPES.STREAM_DATA);
  const total = 4 * 1024 * 1024;
  const data = crypto.randomBytes(total);

  const received = new Promise(r => b.on('stream', (_, rs) => r(rs)));
  const ws = await a.createStream(handleA, { t: 1 });
  const writer = ws.getWriter();
  let writeDone = false;
  const writing = (async () => {
    for (let i = 0; i < total; i += 64 * 1024) await writer.write(data.subarray(i, i + 64 * 1024));
    await writer.close();
    writeDone = true;
  })();

  const readable = await received;
  await sleep(150); // ninguém lê no receptor

  expect(writeDone).toBe(false);
  expect(sent.bytes).toBeLessThanOrEqual(WINDOW);
  const inbound = [...handleB.streams.streams.values()][0];
  expect(inbound.queuedBytes).toBeLessThanOrEqual(WINDOW);
  expect(inbound.queuedBytes).toBeGreaterThan(0);

  // Consumidor começa a ler: tudo flui e chega íntegro
  const got = await readAllBytes(readable);
  await writing;
  expect(got.equals(data)).toBe(true);
  expect(errors).toEqual([]);
  a.destroy(); b.destroy();
}, 20000);

test('file: transfer waits for the receiver to consume, then completes with hash check', async () => {
  const { a, b, errors, handleA, handleB } = await setup();
  const data = crypto.randomBytes(3 * 1024 * 1024);

  const incomingP = new Promise(r => b.on('file', async (_, offer) => r(await offer.accept())));
  const tx = a.sendFile(handleA, data, { name: 'x.bin', hash: true });
  let sentBytes = 0;
  tx.on('progress', ({ sent }) => { sentBytes = sent; });

  const incoming = await incomingP;
  let doneEmitted = false;
  incoming.on('done', () => { doneEmitted = true; });
  await sleep(150); // receptor aceitou mas não lê

  expect(sentBytes).toBeGreaterThan(0);
  expect(sentBytes).toBeLessThanOrEqual(WINDOW);
  expect(doneEmitted).toBe(false);

  const got = await readAllBytes(incoming.stream);
  await tx.promise;
  expect(got.equals(data)).toBe(true);
  expect(doneEmitted).toBe(true);
  expect(errors).toEqual([]);
  // sem vazamento: janela do canal liberada no remetente
  expect(handleA.flow.credits.size).toBe(0);
  a.destroy(); b.destroy();
}, 20000);

test('file: blob() called right after accept() receives a file larger than the window', async () => {
  const { a, b, handleA } = await setup();
  const data = crypto.randomBytes(2 * 1024 * 1024);
  const blobP = new Promise(r => b.on('file', async (_, offer) => {
    const incoming = await offer.accept();
    r(incoming.blob());
  }));
  const tx = a.sendFile(handleA, data, { name: 'y.bin', hash: true });
  const blob = await blobP;
  await tx.promise;
  expect(Buffer.from(await blob.arrayBuffer()).equals(data)).toBe(true);
  a.destroy(); b.destroy();
}, 20000);

test('a sender that ignores credits gets PROTOCOL error and the stream is aborted', async () => {
  const { a, b, errors, rawA, handleB } = await setup();
  const aborts = [];
  const origOnData = a.peers.get(HIGH_ID)._onData.bind(a.peers.get(HIGH_ID));
  a.peers.get(HIGH_ID)._onData = (buf) => { if (buf[0] === TYPES.ABORT) aborts.push(buf); origOnData(buf); };

  // Ninguém lê: a fila do receptor só cresce se o remetente ignorar os créditos.
  const streamErr = new Promise(r => b.on('stream', (_, rs) => {
    rs.getReader().closed.catch(r);
  }));

  const id = 2; // canal par = de A
  rawA.send(encodeFrame(TYPES.STREAM_OPEN, 0, id, 0, encodeJSON({})));
  // 600 KiB sem esperar CREDIT (> janela de 512 KiB)
  for (let i = 0; i < 600; i++) rawA.send(encodeFrame(TYPES.STREAM_DATA, 0, id, i, new Uint8Array(1024)));

  const err = await streamErr;
  await sleep(20);
  expect(err.code).toBe('PROTOCOL');
  expect(errors.some(e => e.code === 'PROTOCOL')).toBe(true);
  expect(aborts.length).toBe(1);
  expect(handleB.streams.streams.size).toBe(0);
  a.destroy(); b.destroy();
}, 20000);

test('file: cancel() before the offer is answered rejects instead of hanging', async () => {
  const { a, b, handleA } = await setup();
  b.on('file', () => {}); // nunca responde
  const tx = a.sendFile(handleA, new Uint8Array(10), { name: 'z' });
  const errs = [];
  tx.on('error', e => errs.push(e));
  tx.cancel('changed my mind');
  await expect(tx.promise).rejects.toMatchObject({ code: 'ABORTED', message: 'changed my mind' });
  expect(errs.length).toBe(1);
  expect(handleA.files.transfers.size).toBe(0);
  a.destroy(); b.destroy();
});

test('file: receiver cancelling mid-transfer stops the sender with a single error', async () => {
  const { a, b, handleA, rawA } = await setup();
  const sent = countSent(rawA, TYPES.FILE_DATA);
  const data = crypto.randomBytes(4 * 1024 * 1024);
  b.on('file', async (_, offer) => {
    const incoming = await offer.accept();
    const reader = incoming.stream.getReader();
    await reader.read();
    await reader.cancel('no more');
  });
  const tx = a.sendFile(handleA, data, { name: 'w' });
  const errs = [];
  tx.on('error', e => errs.push(e));

  await expect(tx.promise).rejects.toMatchObject({ code: 'ABORTED' });
  const sentAtAbort = sent.bytes;
  await sleep(100);
  expect(sent.bytes).toBe(sentAtAbort); // parou de enviar
  expect(sent.bytes).toBeLessThan(data.length);
  expect(errs.length).toBe(1);
  expect(handleA.flow.credits.size).toBe(0);
  a.destroy(); b.destroy();
}, 20000);

test('file: destroy() mid-transfer rejects the sender with PEER_CLOSED', async () => {
  const { a, b, handleA } = await setup();
  b.on('file', async (_, offer) => { await offer.accept(); /* não lê: remetente fica bloqueado */ });
  const tx = a.sendFile(handleA, crypto.randomBytes(2 * 1024 * 1024), { name: 'v' });
  await new Promise(r => tx.on('accepted', r));
  await sleep(50);
  a.destroy();
  await expect(tx.promise).rejects.toMatchObject({ code: 'PEER_CLOSED' });
  b.destroy();
}, 20000);

test('waiting for credits does not leak close listeners on the peer', async () => {
  const { a, b, handleA } = await setup();
  const data = crypto.randomBytes(3 * 1024 * 1024);
  const readDone = new Promise(resolve => b.on('file', async (_, offer) => {
    const incoming = await offer.accept();
    // consumidor lento: força muitas esperas por CREDIT no remetente
    const reader = incoming.stream.getReader();
    for (;;) {
      const { done } = await reader.read();
      if (done) break;
      await new Promise(r => setImmediate(r));
    }
    resolve();
  }));
  const before = handleA.events.get('close')?.length ?? 0;
  await a.sendFile(handleA, data, { name: 'u' }).promise;
  await readDone;
  const after = handleA.events.get('close')?.length ?? 0;
  expect(after).toBe(before);
  a.destroy(); b.destroy();
}, 20000);
