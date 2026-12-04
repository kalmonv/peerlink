import { test, expect } from 'vitest';
import { createCore, connectPair } from './helpers/fake-peer.js';
import { encodeFrame, TYPES, PROTOCOL_VERSION } from '../src/core/protocol.js';
import { encodeJSON } from '../src/core/utils.js';
import PeerHandle from '../src/core/PeerHandle.js';

const LOW_ID = '1'.repeat(40);
const HIGH_ID = 'f'.repeat(40);

const collectErrors = (core) => {
  const errors = [];
  core.on('error', e => errors.push(e));
  return errors;
};
const tick = () => new Promise(r => setImmediate(r));

test('channelIds are split by parity: lower peerId even, higher odd, never 0', async () => {
  const a = createCore(LOW_ID);
  const b = createCore(HIGH_ID);
  const { handleA, handleB } = await connectPair(a, b);

  const idsA = Array.from({ length: 50 }, () => handleA.nextChannelId());
  const idsB = Array.from({ length: 50 }, () => handleB.nextChannelId());

  expect(idsA.every(id => id > 0 && id % 2 === 0)).toBe(true);
  expect(idsB.every(id => id > 0 && id % 2 === 1)).toBe(true);
  expect(new Set([...idsA, ...idsB]).size).toBe(100);
  a.destroy(); b.destroy();
});

test('channelId wraps around within its own parity', async () => {
  const a = createCore(LOW_ID);
  const b = createCore(HIGH_ID);
  const { handleA, handleB } = await connectPair(a, b);

  handleA._channelCounter = 0xFFFFFFFE;
  expect(handleA.nextChannelId()).toBe(0xFFFFFFFE);
  expect(handleA.nextChannelId()).toBe(2);

  handleB._channelCounter = 0xFFFFFFFF;
  expect(handleB.nextChannelId()).toBe(0xFFFFFFFF);
  expect(handleB.nextChannelId()).toBe(1);
  a.destroy(); b.destroy();
});

test('nextChannelId before HELLO throws PROTOCOL', () => {
  const core = createCore(LOW_ID);
  const fake = { connected: false, on() {}, once() {}, destroy() {} };
  const handle = new PeerHandle(core, fake);
  expect(() => handle.nextChannelId()).toThrow(expect.objectContaining({ code: 'PROTOCOL' }));
});

test('concurrent bidirectional messages and streams do not cross channels', async () => {
  const a = createCore(LOW_ID);
  const b = createCore(HIGH_ID);
  const errors = [...collectErrors(a), ...collectErrors(b)];
  const { handleA, handleB } = await connectPair(a, b);

  // > 512 KiB para esgotar a janela inicial e depender dos CREDITs nos dois sentidos
  const bigFromA = 'A'.repeat(1024 * 1024);
  const bigFromB = 'B'.repeat(1024 * 1024);
  const gotOnB = new Promise(r => b.on('msg', (_, m) => r(m.data)));
  const gotOnA = new Promise(r => a.on('msg', (_, m) => r(m.data)));

  const readAll = async (readable) => {
    const reader = readable.getReader();
    let total = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return total;
      total += new TextDecoder().decode(value);
    }
  };
  const streamOnB = new Promise(r => b.on('stream', (_, rs, meta) => r(readAll(rs).then(t => [meta, t]))));
  const streamOnA = new Promise(r => a.on('stream', (_, rs, meta) => r(readAll(rs).then(t => [meta, t]))));

  const writeStream = async (core, handle, label, char) => {
    const ws = await core.createStream(handle, { label });
    const w = ws.getWriter();
    for (let i = 0; i < 40; i++) await w.write(new TextEncoder().encode(char.repeat(16 * 1024)));
    await w.close();
  };

  await Promise.all([
    a.send(handleA, bigFromA),
    b.send(handleB, bigFromB),
    writeStream(a, handleA, 'from-a', 'x'),
    writeStream(b, handleB, 'from-b', 'y'),
  ]);

  expect(await gotOnB).toBe(bigFromA);
  expect(await gotOnA).toBe(bigFromB);
  expect(await streamOnB).toEqual([{ label: 'from-a' }, 'x'.repeat(40 * 16 * 1024)]);
  expect(await streamOnA).toEqual([{ label: 'from-b' }, 'y'.repeat(40 * 16 * 1024)]);
  expect(errors).toEqual([]);
  a.destroy(); b.destroy();
}, 20000);

test('frames with a channelId of the wrong owner are rejected with PROTOCOL', async () => {
  const a = createCore(LOW_ID);
  const b = createCore(HIGH_ID);
  const errorsB = collectErrors(b);
  const msgs = [];
  b.on('msg', (_, m) => msgs.push(m));
  const { rawA, handleB } = await connectPair(a, b);

  // A (par) abre MSG com id ímpar = id que pertence a B
  rawA.send(encodeFrame(TYPES.MSG, 1, 3, 0, new Uint8Array([0, 104, 105])));
  // A manda CREDIT para um id par = canal de A, não de B
  rawA.send(encodeFrame(TYPES.CREDIT, 0, 4, 0, new Uint8Array([0, 0, 1, 0])));
  // channelId 0 é reservado
  rawA.send(encodeFrame(TYPES.MSG, 1, 0, 0, new Uint8Array([0, 104, 105])));
  await tick(); await tick();

  expect(msgs).toEqual([]);
  expect(errorsB.map(e => e.code)).toEqual(['PROTOCOL', 'PROTOCOL', 'PROTOCOL']);
  expect(handleB.flow.credits.has(4)).toBe(false);
  a.destroy(); b.destroy();
});

test('frames before HELLO are dropped and a second HELLO is ignored', async () => {
  const a = createCore(LOW_ID);
  const b = createCore(HIGH_ID);
  const errorsB = collectErrors(b);
  const { rawA, handleB } = await connectPair(a, b);

  // Segundo HELLO tentando trocar a identidade
  rawA.send(encodeFrame(TYPES.HELLO, 0, 0, 0, encodeJSON({ v: PROTOCOL_VERSION, id: '0'.repeat(40) })));
  await tick(); await tick();
  expect(handleB.id).toBe(LOW_ID);
  expect(handleB._channelParity).toBe(1);
  expect(b.peers.has('0'.repeat(40))).toBe(false);

  // Handle novo, ainda sem HELLO: qualquer frame é descartado
  const bare = new PeerHandle(b, { connected: true, on() {}, once() {}, send() {}, destroy() {} });
  const msgs = [];
  b.on('msg', (_, m) => msgs.push(m));
  bare._onData(encodeFrame(TYPES.MSG, 1, 1, 0, new Uint8Array([0, 104, 105])));
  expect(msgs).toEqual([]);
  expect(errorsB.map(e => e.code)).toEqual(['PROTOCOL']);
  a.destroy(); b.destroy();
});

test('HELLO with an invalid id closes the peer', async () => {
  const b = createCore(HIGH_ID);
  const errors = collectErrors(b);
  let destroyed = false;
  const fake = { connected: true, on() {}, once() {}, send() {}, destroy() { destroyed = true; } };
  const handle = new PeerHandle(b, fake);
  handle._onData(encodeFrame(TYPES.HELLO, 0, 0, 0, encodeJSON({ v: PROTOCOL_VERSION, id: 42 })));
  expect(errors.map(e => e.code)).toEqual(['PROTOCOL']);
  expect(handle.closed).toBe(true);
  expect(destroyed).toBe(true);
});
