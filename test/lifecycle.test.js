import { test, expect, vi, beforeEach } from 'vitest';
import PeerlinkCore from '../src/core/Peerlink.js';
import Emitter from '../src/core/emitter.js';

// Cliente de tracker falso: controla quando o 'update' acontece, sem rede.
let lastClient = null;
const createTrackerClient = vi.fn(() => {
  const client = new Emitter();
  client.update = vi.fn();
  client.destroy = vi.fn();
  lastClient = client;
  return client;
});
vi.mock('../src/core/tracker.js', () => ({ createTrackerClient: (...args) => createTrackerClient(...args) }));

beforeEach(() => { createTrackerClient.mockClear(); lastClient = null; });

const make = (sha1 = async () => 'a'.repeat(40)) =>
  new PeerlinkCore({ identifier: 'x', env: 'node', cryptoAdapter: { sha1 } });

const settled = async (p) => {
  let state = 'pending';
  p.then(() => { state = 'resolved'; }, () => { state = 'rejected'; });
  await new Promise(r => setTimeout(r, 0));
  return state;
};

test('start() resolves on the first tracker update and clears its timer', async () => {
  const p = make();
  const started = p.start();
  await new Promise(r => setTimeout(r, 0));
  expect(await settled(started)).toBe('pending');
  lastClient.emit('update', {});
  expect(await settled(started)).toBe('resolved');
  expect(p._startTimer).toBe(null);
  p.destroy();
  expect(p._room.announceTimer).toBe(null);
});

test('destroy() while start() is pending resolves it and leaves no timers', async () => {
  const p = make();
  const started = p.start();
  await new Promise(r => setTimeout(r, 0));
  p.destroy();
  expect(await settled(started)).toBe('resolved');
  expect(p._startTimer).toBe(null);
  expect(p._room.announceTimer).toBe(null);
  expect(lastClient.destroy).toHaveBeenCalled();
});

test('destroy() during the identifier hash does not create a tracker client', async () => {
  let release;
  const p = make(() => new Promise(r => { release = () => r('a'.repeat(40)); }));
  const started = p.start();
  p.destroy();
  release();
  await expect(started).rejects.toMatchObject({ code: 'PEER_CLOSED' });
  expect(createTrackerClient).not.toHaveBeenCalled();
});

test('start() after destroy() is rejected', async () => {
  const p = make();
  p.destroy();
  await expect(p.start()).rejects.toMatchObject({ code: 'PEER_CLOSED' });
});

test('calling start() again settles the previous start and replaces the client', async () => {
  const p = make();
  const first = p.start();
  await new Promise(r => setTimeout(r, 0));
  const firstClient = lastClient;
  const second = p.start();
  await new Promise(r => setTimeout(r, 0));
  expect(await settled(first)).toBe('resolved');
  expect(firstClient.destroy).toHaveBeenCalled();
  expect(lastClient).not.toBe(firstClient);
  lastClient.emit('update', {});
  expect(await settled(second)).toBe('resolved');
  p.destroy();
});

test('internal timers do not keep the Node process alive (unref)', async () => {
  const p = make();
  p.start();
  await new Promise(r => setTimeout(r, 0));
  expect(p._startTimer.hasRef()).toBe(false);
  expect(p._room.announceTimer.hasRef()).toBe(false);
  p.destroy();
});

// --- Anúncios com backoff, setIdentifier, requestMorePeers -------------------

const startWithFakeTimers = async (p) => {
  const started = p.start();
  await vi.advanceTimersByTimeAsync(0); // conclui o sha1 (microtask)
  lastClient.emit('update', {});
  await started;
  return lastClient;
};

test('without peers, re-announces with exponential backoff (2, 4, 8, 16, 30 s) and then stops', async () => {
  vi.useFakeTimers();
  try {
    const p = make();
    const client = await startWithFakeTimers(p);
    const at = [];
    let elapsed = 0;
    for (const step of [2000, 4000, 8000, 16000, 30000, 30000, 60000]) {
      await vi.advanceTimersByTimeAsync(step);
      elapsed += step;
      at.push([elapsed, client.update.mock.calls.length]);
    }
    expect(at).toEqual([
      [2000, 1], [6000, 2], [14000, 3], [30000, 4], [60000, 5],
      [90000, 5], [150000, 5], // depois de 30 s, vale o intervalo do próprio tracker
    ]);
    expect(p._room.announceTimer).toBe(null);
    p.destroy();
  } finally {
    vi.useRealTimers();
  }
});

test('does not announce while there are peers, and restarts the backoff when the last one leaves', async () => {
  vi.useFakeTimers();
  try {
    const p = make();
    const client = await startWithFakeTimers(p);
    p.peers.set('x', {}); // um peer conectado
    await vi.advanceTimersByTimeAsync(60000);
    expect(client.update).not.toHaveBeenCalled();

    p.peers.delete('x');
    p._onPeerRemoved(); // chamado pelo PeerHandle.close()
    await vi.advanceTimersByTimeAsync(2000);
    expect(client.update).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(4000);
    expect(client.update).toHaveBeenCalledTimes(2);
    p.destroy();
    await vi.advanceTimersByTimeAsync(120000);
    expect(client.update).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

test('requestMorePeers() announces now and resolves on the next tracker update', async () => {
  const p = make();
  const started = p.start();
  await new Promise(r => setTimeout(r, 0));
  lastClient.emit('update', {});
  await started;
  const req = p.requestMorePeers();
  expect(lastClient.update).toHaveBeenCalledTimes(1);
  expect(await settled(req)).toBe('pending');
  lastClient.emit('update', {});
  expect(await settled(req)).toBe('resolved');
  expect(await req).toBe(p.peers);
  expect(lastClient.listenerCount('update')).toBe(0); // não deixa listener para trás
  p.destroy();
});

test('requestMorePeers() resolves after a timeout if the tracker does not answer', async () => {
  vi.useFakeTimers();
  try {
    const p = make();
    await startWithFakeTimers(p);
    const req = p.requestMorePeers();
    await vi.advanceTimersByTimeAsync(1999);
    expect(await Promise.race([req.then(() => 'resolved'), Promise.resolve('pending')])).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    await expect(req).resolves.toBe(p.peers);
    p.destroy();
  } finally {
    vi.useRealTimers();
  }
});

test('setIdentifier() re-announces in the new room when already started', async () => {
  const hashes = [];
  const p = make(async (s) => { hashes.push(s); return (s === 'x' ? 'a' : 'b').repeat(40); });
  const started = p.start();
  await new Promise(r => setTimeout(r, 0));
  const firstClient = lastClient;
  firstClient.emit('update', {});
  await started;

  const changed = p.setIdentifier('outra-sala');
  await new Promise(r => setTimeout(r, 0));
  expect(firstClient.destroy).toHaveBeenCalled();
  expect(createTrackerClient).toHaveBeenCalledTimes(2);
  expect(createTrackerClient.mock.calls[1][1]).toBe('b'.repeat(40));
  lastClient.emit('update', {});
  await changed;
  expect(hashes).toEqual(['x', 'outra-sala']);

  await p.setIdentifier('outra-sala'); // mesma sala: nada a fazer
  expect(createTrackerClient).toHaveBeenCalledTimes(2);
  p.destroy();
});

test('setIdentifier() before start() only stores the identifier', async () => {
  const p = make();
  await p.setIdentifier('y');
  expect(p.opts.identifier).toBe('y');
  expect(createTrackerClient).not.toHaveBeenCalled();
  p.destroy();
});

test('heartbeat options are validated', () => {
  const base = { identifier: 'x', cryptoAdapter: {} };
  expect(() => new PeerlinkCore({ ...base, heartbeatInterval: -1 })).toThrow(RangeError);
  expect(() => new PeerlinkCore({ ...base, heartbeatInterval: 5000, heartbeatTimeout: 5000 })).toThrow(RangeError);
  expect(() => new PeerlinkCore({ ...base, heartbeatInterval: 0 })).not.toThrow();
});

test('with a secret, the tracker room (infoHash) is derived from the secret, not just the identifier', async () => {
  const crypto = await import('node:crypto');
  const hmacSha256 = async (k, m) => crypto.createHmac('sha256', k).update(m).digest('hex');
  const sha1 = vi.fn(async () => 'a'.repeat(40));
  const p = new PeerlinkCore({ identifier: 'sala', secret: 'segredo', cryptoAdapter: { sha1, hmacSha256 } });
  const started = p.start();
  await new Promise(r => setTimeout(r, 0));
  const expected = (await hmacSha256('segredo', 'peerlink-room|sala')).slice(0, 40);
  expect(createTrackerClient.mock.calls[0][1]).toBe(expected);
  expect(sha1).not.toHaveBeenCalled();
  lastClient.emit('update', {});
  await started;
  p.destroy();
});
