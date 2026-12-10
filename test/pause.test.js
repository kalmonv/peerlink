import { test, expect, vi, beforeEach } from 'vitest';
import Emitter from '../src/core/emitter.js';
import { createCore, createLink, connectPair } from './helpers/fake-peer.js';

// Cliente de tracker falso: sem rede, registra update()/destroy().
const clients = [];
const createTrackerClient = vi.fn((core, infoHash) => {
  const client = new Emitter();
  client.infoHash = infoHash;
  client.calls = [];
  client.update = vi.fn();
  client.stop = vi.fn(() => client.calls.push('stop'));
  client.destroy = vi.fn(() => client.calls.push('destroy'));
  clients.push(client);
  return client;
});
vi.mock('../src/core/tracker.js', () => ({ createTrackerClient: (...args) => createTrackerClient(...args) }));

beforeEach(() => { createTrackerClient.mockClear(); clients.length = 0; });

const sha1 = async (s) => (s === 'test' ? 'a' : 'b').repeat(40);
const LOW_ID = '1'.repeat(40);
const HIGH_ID = 'f'.repeat(40);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const started = async (core) => {
  const s = core.start();
  await sleep(0);
  clients[clients.length - 1].emit('update', {});
  await s;
  return clients[clients.length - 1];
};

test('pause() closes the connections on both sides and leaves the tracker', async () => {
  const a = createCore(LOW_ID, { cryptoAdapter: { sha1 } });
  const b = createCore(HIGH_ID, { cryptoAdapter: { sha1 } });
  const client = await started(a);
  await connectPair(a, b);
  const closed = [];
  a.on('peerclose', (peer) => closed.push(peer.id));

  a.pause();
  expect(a.paused).toBe(true);
  expect(closed).toEqual([HIGH_ID]);
  expect(a.peers.size).toBe(0);
  expect(a._handles.size).toBe(0);
  expect(client.destroy).toHaveBeenCalled();
  expect(a.client).toBe(null);
  await sleep(50);
  expect(b.peers.size).toBe(0); // o outro lado percebe o fechamento
  a.destroy(); b.destroy();
});

test('while paused nothing is announced (no backoff, no re-announce)', async () => {
  vi.useFakeTimers();
  try {
    const a = createCore(LOW_ID, { cryptoAdapter: { sha1 } });
    const s = a.start();
    await vi.advanceTimersByTimeAsync(0);
    const client = clients[0];
    client.emit('update', {});
    await s;
    a.pause();
    await vi.advanceTimersByTimeAsync(120000);
    expect(client.update).not.toHaveBeenCalled();
    expect(a._room.announceTimer).toBe(null);
    expect(createTrackerClient).toHaveBeenCalledTimes(1);
    a.destroy();
  } finally {
    vi.useRealTimers();
  }
});

test('resume() rejoins the room with a new tracker client and keeps the listeners', async () => {
  const a = createCore(LOW_ID, { cryptoAdapter: { sha1 } });
  const b = createCore(HIGH_ID, { cryptoAdapter: { sha1 } });
  await started(a);
  let connects = 0;
  a.on('peerconnect', () => connects++);
  a.pause();

  const r = a.resume();
  await sleep(0);
  expect(a.paused).toBe(false);
  expect(createTrackerClient).toHaveBeenCalledTimes(2);
  clients[1].emit('update', {});
  await r;

  await connectPair(a, b); // listeners de antes da pausa continuam valendo
  expect(connects).toBe(1);
  expect(a.peers.size).toBe(1);
  a.destroy(); b.destroy();
});

test('a connection still in the handshake is closed by pause() and never announced', async () => {
  const a = createCore(LOW_ID, { cryptoAdapter: { sha1 } });
  const b = createCore(HIGH_ID, { cryptoAdapter: { sha1 } });
  await started(a);
  let connects = 0;
  a.on('peerconnect', () => connects++);
  const { handleA } = createLink(a, b, { delayAB: 30, delayBA: 30 });
  expect(a._handles.has(handleA)).toBe(true);
  a.pause();
  expect(handleA.closed).toBe(true);
  await sleep(150);
  expect(connects).toBe(0);
  expect(a.peers.size).toBe(0);
  expect(b.peers.size).toBe(0);
  a.destroy(); b.destroy();
});

test('a handshake that completes after pause() is dropped', async () => {
  const a = createCore(LOW_ID, { cryptoAdapter: { sha1 } });
  const b = createCore(HIGH_ID, { cryptoAdapter: { sha1 } });
  await started(a);
  const { handleA } = createLink(a, b, { delayAB: 20, delayBA: 20 });
  a.paused = true; // simula o handshake terminando depois da pausa, sem fechar antes
  let connects = 0;
  a.on('peerconnect', () => connects++);
  await sleep(150);
  expect(connects).toBe(0);
  expect(handleA.closed).toBe(true);
  expect(a.peers.size).toBe(0);
  a.paused = false;
  a.destroy(); b.destroy();
});

test('transfers in progress fail with PEER_CLOSED', async () => {
  const a = createCore(LOW_ID, { cryptoAdapter: { sha1 } });
  const b = createCore(HIGH_ID, { cryptoAdapter: { sha1 } });
  await started(a);
  const { handleA } = await connectPair(a, b);
  const sending = a.send(handleA, 'oi', { awaitReply: true });
  a.pause();
  await expect(sending).rejects.toMatchObject({ code: 'PEER_CLOSED' });
  a.destroy(); b.destroy();
});

test('pause() during the identifier hash keeps the instance out of the room', async () => {
  let release;
  const a = createCore(LOW_ID, { cryptoAdapter: { sha1: () => new Promise(r => { release = () => r('a'.repeat(40)); }) } });
  const s = a.start();
  a.pause();
  release();
  await s;
  expect(a.paused).toBe(true);
  expect(createTrackerClient).not.toHaveBeenCalled();
  a.destroy();
});

test('setIdentifier() while paused only stores the room; resume() joins it', async () => {
  const a = createCore(LOW_ID, { cryptoAdapter: { sha1 } });
  await started(a);
  a.pause();
  await a.setIdentifier('outra');
  expect(createTrackerClient).toHaveBeenCalledTimes(1);
  const r = a.resume();
  await sleep(0);
  clients[1].emit('update', {});
  await r;
  expect(clients[1].infoHash).toBe('b'.repeat(40));
  a.destroy();
});

test('pause()/resume() edge cases: idempotent, no-op when not paused, after destroy()', async () => {
  const a = createCore(LOW_ID, { cryptoAdapter: { sha1 } });
  await started(a);
  await a.resume(); // não pausada: nada a fazer
  expect(createTrackerClient).toHaveBeenCalledTimes(1);
  a.pause();
  a.pause();
  expect(a.paused).toBe(true);
  a.destroy();
  a.pause();
  await expect(a.resume()).rejects.toMatchObject({ code: 'PEER_CLOSED' });
});

test('pause() before start() just marks it paused; start() resumes', async () => {
  const a = createCore(LOW_ID, { cryptoAdapter: { sha1 } });
  a.pause();
  expect(a.paused).toBe(true);
  await started(a);
  expect(a.paused).toBe(false);
  expect(createTrackerClient).toHaveBeenCalledTimes(1);
  a.destroy();
});

test('leaving the room tells the tracker (stopped) before destroying the client', async () => {
  const a = createCore(LOW_ID, { cryptoAdapter: { sha1 } });
  // pause(): sem o 'stopped', o tracker seguiria contando este peer enquanto o
  // websocket compartilhado com outras salas do app continuasse aberto.
  const first = await started(a);
  a.pause();
  expect(first.calls).toEqual(['stop', 'destroy']);
  // trocar de sala e destroy() também avisam
  const second = await started(a);
  await a.setIdentifier('outra');
  expect(second.calls).toEqual(['stop', 'destroy']);
  const third = clients[clients.length - 1];
  a.destroy();
  expect(third.calls).toEqual(['stop', 'destroy']);
});
