import { test, expect } from 'vitest';
import { createCore, createLink, connectPair } from './helpers/fake-peer.js';
import { encodeFrame, TYPES } from '../src/core/protocol.js';

const LOW_ID = '1'.repeat(40);
const HIGH_ID = 'f'.repeat(40);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const track = (core) => {
  const ev = { connect: 0, close: 0, errors: [] };
  core.on('peerconnect', () => ev.connect++);
  core.on('peerclose', () => ev.close++);
  core.on('error', e => ev.errors.push(e));
  return ev;
};

// Verifica que os dois lados registraram as duas pontas do MESMO link.
const sameLink = (a, b) => {
  const ha = a.peers.get(b.id);
  const hb = b.peers.get(a.id);
  return !!ha && !!hb && ha.peer.remote === hb.peer && ha.isAlive() && hb.isAlive();
};

for (const arbiterIsA of [true, false]) {
  test(`two simultaneous connections seen in opposite order keep the same one on both sides (arbiter ${arbiterIsA ? 'A' : 'B'})`, async () => {
    const a = createCore(arbiterIsA ? LOW_ID : HIGH_ID);
    const b = createCore(arbiterIsA ? HIGH_ID : LOW_ID);
    const evA = track(a);
    const evB = track(b);

    // link1: A→B rápido, B→A lento; link2: o contrário.
    // A recebe primeiro o HELLO do link2; B recebe primeiro o do link1.
    createLink(a, b, { delayAB: 0, delayBA: 40 });
    createLink(a, b, { delayAB: 40, delayBA: 0 });
    await sleep(150);

    expect(a.peers.size).toBe(1);
    expect(b.peers.size).toBe(1);
    expect(sameLink(a, b)).toBe(true);
    expect([evA.connect, evB.connect]).toEqual([1, 1]);
    expect([evA.close, evB.close]).toEqual([0, 0]); // o link descartado nunca foi anunciado
    expect([...evA.errors, ...evB.errors]).toEqual([]);

    // A conexão mantida funciona nos dois sentidos
    const gotB = new Promise(r => b.once('msg', (_, m) => r(m.data)));
    await a.send(a.peers.get(b.id), 'a->b');
    expect(await gotB).toBe('a->b');
    const gotA = new Promise(r => a.once('msg', (_, m) => r(m.data)));
    await b.send(b.peers.get(a.id), 'b->a');
    expect(await gotA).toBe('b->a');
    a.destroy(); b.destroy();
  });
}

test('a later duplicate connection is discarded while the first one is alive', async () => {
  const a = createCore(LOW_ID);
  const b = createCore(HIGH_ID);
  const { handleA: first } = await connectPair(a, b);
  const evA = track(a);
  const evB = track(b);

  const dup = createLink(a, b);
  await sleep(30);

  expect(a.peers.get(b.id)).toBe(first);
  expect(dup.handleA.closed).toBe(true);
  expect(dup.handleB.closed).toBe(true);
  expect(sameLink(a, b)).toBe(true);
  expect([evA.connect, evB.connect, evA.close, evB.close]).toEqual([0, 0, 0, 0]);
  a.destroy(); b.destroy();
});

test('arbiter replaces its registered connection if it is already dead', async () => {
  const a = createCore(LOW_ID); // árbitro
  const b = createCore(HIGH_ID);
  const { handleA: old, rawA } = await connectPair(a, b);
  const evA = track(a);
  const evB = track(b);

  rawA.connected = false; // morreu, mas o 'close' ainda não chegou
  const fresh = createLink(a, b);
  await sleep(30);

  expect(old.closed).toBe(true);
  expect(a.peers.get(b.id)).toBe(fresh.handleA);
  expect(b.peers.get(a.id)).toBe(fresh.handleB);
  expect([evA.close, evB.close]).toEqual([1, 1]);
  expect([evA.connect, evB.connect]).toEqual([1, 1]);
  a.destroy(); b.destroy();
});

test('non-arbiter follows HELLO_ACK and drops a stale connection the arbiter already lost', async () => {
  const a = createCore(LOW_ID); // árbitro
  const b = createCore(HIGH_ID);
  const { handleA: oldA, handleB: oldB, rawA } = await connectPair(a, b);
  const evB = track(b);

  // A perde o link sem que B perceba (o close não se propaga)
  rawA.destroy = function () { this.destroyed = true; this.connected = false; this.emit('close'); };
  oldA.close();
  expect(b.peers.get(a.id)).toBe(oldB);

  const fresh = createLink(a, b);
  await sleep(30);

  expect(oldB.closed).toBe(true);
  expect(b.peers.get(a.id)).toBe(fresh.handleB);
  expect(sameLink(a, b)).toBe(true);
  expect([evB.close, evB.connect]).toEqual([1, 1]);
  a.destroy(); b.destroy();
});

test('HELLO_ACK sent to the arbiter is a protocol error', async () => {
  const a = createCore(LOW_ID);
  const b = createCore(HIGH_ID);
  const evA = track(a);
  const { rawB } = await connectPair(a, b);
  rawB.send(encodeFrame(TYPES.HELLO_ACK, 0, 0, 0));
  await sleep(10);
  expect(evA.errors.map(e => e.code)).toEqual(['PROTOCOL']);
  expect(a.peers.size).toBe(1);
  a.destroy(); b.destroy();
});
