import { test, expect, describe, vi } from 'vitest';
import { createCore, connectPair, createLink } from './helpers/fake-peer.js';
import { TYPES } from '../src/core/protocol.js';
import { encodeMeta } from '../src/core/utils.js';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const LOW = '1'.repeat(40);  // árbitro (menor id)
const HIGH = 'f'.repeat(40);

const linkAndWait = async (a, b, delays) => {
  const connected = Promise.all([
    new Promise(r => a.once('peerconnect', r)),
    new Promise(r => b.once('peerconnect', r)),
  ]);
  const link = createLink(a, b, delays);
  await connected;
  return link;
};

describe('heartbeat', () => {
  test('measures latency (RTT) with PING/PONG', async () => {
    const opts = { heartbeatInterval: 30, heartbeatTimeout: 1000 };
    const a = createCore(LOW, opts);
    const b = createCore(HIGH, opts);
    const { handleA, handleB } = await linkAndWait(a, b, { delayAB: 15, delayBA: 15 });
    expect(handleA.latency).toBe(0);
    // Espera as duas medidas em vez de um tempo fixo (a suíte cheia atrasa os timers).
    await vi.waitFor(() => {
      expect(handleA.latency).toBeGreaterThan(0);
      expect(handleB.latency).toBeGreaterThan(0);
    }, { timeout: 2000 });
    expect(handleA.latency).toBeGreaterThanOrEqual(25);
    expect(handleA.latency).toBeLessThan(200);
    expect(handleB.latency).toBeGreaterThanOrEqual(25);
    a.destroy(); b.destroy();
  });

  test('closes a peer that stops answering, even if the transport still looks connected', async () => {
    const opts = { heartbeatInterval: 20, heartbeatTimeout: 80 };
    const a = createCore(LOW, opts);
    const b = createCore(HIGH, opts);
    const { handleA, rawB } = await connectPair(a, b);
    const errors = [];
    a.on('error', e => errors.push(e));
    const closed = new Promise(r => a.once('peerclose', r));

    rawB.send = () => {}; // B → A some, mas rawA/rawB continuam "connected"
    const t0 = Date.now();
    expect(await closed).toBe(handleA);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(70);
    expect(a.peers.size).toBe(0);
    expect(handleA._heartbeatTimer).toBe(null);
    expect(errors).toEqual([]);
    a.destroy(); b.destroy();
  });

  test('keeps a busy-but-healthy peer alive (any frame counts as a sign of life)', async () => {
    // 100/300 ms: com 20/60 ms, uma trava do event loop (CPU disputada pela
    // suíte em paralelo; os dois peers estão no mesmo processo) fechava a conexão.
    const opts = { heartbeatInterval: 100, heartbeatTimeout: 300 };
    const a = createCore(LOW, opts);
    const b = createCore(HIGH, opts);
    const { handleA } = await connectPair(a, b);
    let closed = false;
    a.on('peerclose', () => { closed = true; });
    b.on('peerclose', () => { closed = true; });
    for (let i = 0; i < 10; i++) {
      await a.send(handleA, 'x'.repeat(1000));
      await sleep(75);
    }
    expect(closed).toBe(false);
    expect(handleA.isAlive()).toBe(true);
    a.destroy(); b.destroy();
  });

  test('heartbeatInterval: 0 disables the heartbeat', async () => {
    const opts = { heartbeatInterval: 0 };
    const a = createCore(LOW, opts);
    const b = createCore(HIGH, opts);
    const { handleA, rawB } = await connectPair(a, b);
    rawB.send = () => {};
    handleA.lastSeen -= 60 * 60 * 1000;
    await sleep(50);
    expect(handleA._heartbeatTimer).toBe(null);
    expect(handleA.isAlive()).toBe(true);
    a.destroy(); b.destroy();
  });

  test('the arbiter replaces a silent (dead) connection with a new one from the same peer', async () => {
    const opts = { heartbeatInterval: 10000, heartbeatTimeout: 30000 }; // o timer não interfere
    const a = createCore(LOW, opts);
    const b = createCore(HIGH, opts);
    const first = await connectPair(a, b);
    // Conexão antiga "morta" sem o ICE ter percebido: nada chega há 31 s.
    first.rawA.send = () => {};
    first.rawB.send = () => {};
    first.handleA.lastSeen -= 31000;
    first.handleB.lastSeen -= 31000;
    expect(first.handleA.isAlive()).toBe(false);

    const second = await linkAndWait(a, b);
    expect(a.peers.get(HIGH)).toBe(second.handleA);
    expect(b.peers.get(LOW)).toBe(second.handleB);
    expect(first.handleA.closed).toBe(true);
    await expect(a.send(second.handleA, 'ok')).resolves.toBeTruthy();
    a.destroy(); b.destroy();
  });
});

describe('media and renegotiation', () => {
  test('sendMedia() in Node throws UNSUPPORTED', async () => {
    const a = createCore(LOW);
    const b = createCore(HIGH);
    const { handleA } = await connectPair(a, b);
    expect(() => a.sendMedia(handleA, { id: 's', getTracks: () => [] }))
      .toThrow(expect.objectContaining({ code: 'UNSUPPORTED' }));
    a.destroy(); b.destroy();
  });

  test('an invalid RENEGOTIATE payload is reported as PROTOCOL', async () => {
    const a = createCore(LOW);
    const b = createCore(HIGH);
    const { handleB } = await connectPair(a, b);
    const errors = [];
    a.on('error', e => errors.push(e));
    handleB.sendRaw(TYPES.RENEGOTIATE, 0, 0, 0, new Uint8Array([1, 2, 3]));
    await sleep(10);
    expect(errors.map(e => e.code)).toEqual(['PROTOCOL']);
    expect(a.peers.size).toBe(1);
    a.destroy(); b.destroy();
  });

  test('a failing signal() during renegotiation is reported as PROTOCOL with the cause', async () => {
    const a = createCore(LOW);
    const b = createCore(HIGH);
    const { rawA, handleB } = await connectPair(a, b);
    const cause = new Error('bad sdp');
    rawA.signal = () => { throw cause; };
    const errors = [];
    a.on('error', e => errors.push(e));
    handleB.sendRaw(TYPES.RENEGOTIATE, 0, 0, 0, encodeMeta({ type: 'offer', sdp: 'x' }));
    await sleep(10);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ code: 'PROTOCOL' });
    expect(errors[0].cause).toBe(cause);
    a.destroy(); b.destroy();
  });
});
