import { test, expect } from 'vitest';
import { createCore, createLink, connectPair } from './helpers/fake-peer.js';
import { encodeFrame, TYPES } from '../src/core/protocol.js';
import { encodeMeta } from '../src/core/utils.js';

// peer.closeReason e o 2º argumento de 'peerclose'.

const LOW_ID = '1'.repeat(40);
const HIGH_ID = 'f'.repeat(40);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const closes = (core) => {
  const list = [];
  core.on('peerclose', (peer, reason) => list.push([peer.closeReason, reason]));
  return list;
};

test("close() by the app: 'local' here, 'connection' on the other side", async () => {
  const a = createCore(LOW_ID);
  const b = createCore(HIGH_ID);
  const { handleA, handleB } = await connectPair(a, b);
  const ca = closes(a);
  const cb = closes(b);
  expect(handleA.closeReason).toBe(null);
  handleA.close();
  await sleep(50);
  expect(handleA.closeReason).toBe('local');
  expect(handleB.closeReason).toBe('connection');
  expect(ca).toEqual([['local', 'local']]);
  expect(cb).toEqual([['connection', 'connection']]);
  // Fechar de novo não muda o motivo.
  handleB.close();
  expect(handleB.closeReason).toBe('connection');
  a.destroy(); b.destroy();
});

test("simple-peer error: 'connection'", async () => {
  const a = createCore(LOW_ID);
  const b = createCore(HIGH_ID);
  const { handleA, rawA } = await connectPair(a, b);
  rawA.emit('error', new Error('Ice connection failed.'));
  expect(handleA.closeReason).toBe('connection');
  a.destroy(); b.destroy();
});

test("pause() and destroy(): 'paused' and 'destroyed'", async () => {
  const a = createCore(LOW_ID);
  const b = createCore(HIGH_ID);
  const c = createCore('2'.repeat(40));
  const { handleA: ab } = await connectPair(a, b);
  const { handleA: ac } = await connectPair(a, c);
  const ca = closes(a);
  a.pause();
  expect(ab.closeReason).toBe('paused');
  expect(ac.closeReason).toBe('paused');
  expect(ca.map(([, r]) => r)).toEqual(['paused', 'paused']);

  const d = createCore(LOW_ID);
  const { handleA: db } = await connectPair(d, createCore(HIGH_ID));
  d.destroy();
  expect(db.closeReason).toBe('destroyed');
  a.destroy(); b.destroy(); c.destroy();
});

test("heartbeat without answer: 'timeout'", async () => {
  const opts = { heartbeatInterval: 20, heartbeatTimeout: 80 };
  const a = createCore(LOW_ID, opts);
  const b = createCore(HIGH_ID, opts);
  const { handleA, rawB } = await connectPair(a, b);
  rawB.send = () => {}; // B para de responder sem fechar
  await sleep(250);
  expect(handleA.closeReason).toBe('timeout');
  a.destroy(); b.destroy();
});

test("duplicate connection discarded by the arbiter: 'replaced'", async () => {
  const a = createCore(LOW_ID);
  const b = createCore(HIGH_ID);
  await connectPair(a, b);
  const dup = createLink(a, b);
  await sleep(30);
  expect(dup.handleA.closeReason).toBe('replaced');
  a.destroy(); b.destroy();
});

test("dead connection replaced by a new one: 'replaced'", async () => {
  const a = createCore(LOW_ID); // árbitro
  const b = createCore(HIGH_ID);
  const { handleA: old, rawA } = await connectPair(a, b);
  const ca = closes(a);
  rawA.connected = false;
  createLink(a, b);
  await sleep(30);
  expect(old.closeReason).toBe('replaced');
  expect(ca).toEqual([['replaced', 'replaced']]);
  a.destroy(); b.destroy();
});

test("invalid HELLO: 'protocol'", async () => {
  const a = createCore(LOW_ID);
  const b = createCore(HIGH_ID);
  a.on('error', () => {});
  const { handleA } = createLink(a, b);
  // Chega antes do HELLO verdadeiro de B (o canal falso entrega no próximo tick).
  handleA._onData(encodeFrame(TYPES.HELLO, 0, 0, 0, encodeMeta({ v: 2, id: '' })));
  expect(handleA.closeReason).toBe('protocol');
  a.destroy(); b.destroy();
});

test("secret mismatch: 'auth'", async () => {
  const hmacSha256 = async (k, m) => (k + '|' + m).padEnd(64, '0').slice(0, 64).replace(/[^0-9a-f]/g, '0');
  const a = createCore(LOW_ID, { secret: 's1', cryptoAdapter: { hmacSha256 } });
  const b = createCore(HIGH_ID);
  a.on('error', () => {});
  b.on('error', () => {});
  const { handleA } = createLink(a, b);
  await sleep(50);
  expect(handleA.closeReason).toBe('auth');
  a.destroy(); b.destroy();
});
