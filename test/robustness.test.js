import { test, expect, vi, describe, afterEach } from 'vitest';
import crypto from 'node:crypto';
import Emitter from '../src/core/emitter.js';
import { MediaHandler } from '../src/core/media.js';
import { createCore, connectPair, createLink } from './helpers/fake-peer.js';
import { encodeJSON } from '../src/core/utils.js';

const cryptoAdapter = {
  sha1: async (s) => crypto.createHash('sha1').update(s).digest('hex'),
  sha256: async (u8) => crypto.createHash('sha256').update(u8).digest('hex'),
  createHash: (algo) => crypto.createHash(algo),
};
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

afterEach(() => vi.useRealTimers());

describe('listener exceptions', () => {
  test('a throwing "msg" listener does not close the peer; error is reported as LISTENER', async () => {
    const a = createCore('1'.repeat(40));
    const b = createCore('f'.repeat(40));
    const { handleA, handleB } = await connectPair(a, b);
    const errors = [];
    b.on('error', e => errors.push(e));
    const got = [];
    b.on('msg', () => { throw new Error('boom'); });
    b.on('msg', (_, m) => got.push(m.data)); // os demais listeners continuam rodando

    await a.send(handleA, 'one');
    await a.send(handleA, 'two');

    expect(got).toEqual(['one', 'two']);
    expect(handleB.closed).toBe(false);
    expect(b.peers.size).toBe(1);
    expect(errors.length).toBe(2);
    expect(errors[0]).toMatchObject({ code: 'LISTENER', event: 'msg', message: 'Listener for "msg" threw: boom' });
    expect(errors[0].cause).toBeInstanceOf(Error);
    a.destroy(); b.destroy();
  });

  test('a rejected async handler is reported as LISTENER (no unhandledRejection)', async () => {
    const a = createCore('1'.repeat(40));
    const b = createCore('f'.repeat(40));
    const { handleA } = await connectPair(a, b);
    const errors = [];
    b.on('error', e => errors.push(e));
    b.on('msg', async () => { await sleep(1); throw new Error('async boom'); });
    await a.send(handleA, 'x');
    await sleep(20);
    expect(errors.map(e => [e.code, e.cause.message])).toEqual([['LISTENER', 'async boom']]);
    a.destroy(); b.destroy();
  });

  test('throwing "peerconnect" listeners do not break the handshake', async () => {
    const a = createCore('1'.repeat(40));
    const b = createCore('f'.repeat(40));
    for (const c of [a, b]) {
      c.on('error', () => {});
      c.on('peerconnect', () => { throw new Error('bad handler'); });
    }
    createLink(a, b);
    await sleep(30);
    expect(a.peers.size).toBe(1);
    expect(b.peers.size).toBe(1);
    const got = new Promise(r => b.once('msg', (_, m) => r(m.data)));
    await a.send(a.peers.get(b.id), 'ok');
    expect(await got).toBe('ok');
    a.destroy(); b.destroy();
  });

  test('a throwing transfer "progress" listener does not break the file transfer', async () => {
    const a = createCore('1'.repeat(40), { cryptoAdapter });
    const b = createCore('f'.repeat(40), { cryptoAdapter });
    const { handleA } = await connectPair(a, b);
    const errors = [];
    a.on('error', e => errors.push(e));
    b.on('file', async (_, offer) => {
      const incoming = await offer.accept();
      await incoming.blob();
    });
    const tx = a.sendFile(handleA, crypto.randomBytes(100 * 1024), { name: 'f' });
    tx.on('progress', () => { throw new Error('ui bug'); });
    await tx.promise;
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.every(e => e.code === 'LISTENER' && e.event === 'progress')).toBe(true);
    a.destroy(); b.destroy();
  });

  test('without an "error" listener, the exception is rethrown asynchronously', () => {
    vi.useFakeTimers();
    const core = createCore('1'.repeat(40));
    core.on('msg', () => { throw new Error('nobody listens'); });
    expect(() => core.emit('msg')).not.toThrow(); // não quebra quem emitiu
    expect(() => vi.runAllTimers()).toThrow('nobody listens');
  });

  test('a throwing "error" listener is rethrown asynchronously, without recursion', () => {
    vi.useFakeTimers();
    const core = createCore('1'.repeat(40));
    const calls = [];
    core.on('error', (e) => { calls.push(e.code); throw new Error('error handler bug'); });
    core.on('msg', () => { throw new Error('first'); });
    core.emit('msg');
    expect(calls).toEqual(['LISTENER']);
    expect(() => vi.runAllTimers()).toThrow('error handler bug');
  });
});

describe('Emitter', () => {
  test('off() removes a listener registered with once()', () => {
    const e = new Emitter();
    const cb = vi.fn();
    e.once('x', cb);
    expect(e.listenerCount('x')).toBe(1);
    e.off('x', cb);
    expect(e.listenerCount('x')).toBe(0);
    e.emit('x');
    expect(cb).not.toHaveBeenCalled();
  });

  test('once() fires a single time', () => {
    const e = new Emitter();
    const cb = vi.fn();
    e.once('x', cb);
    e.emit('x', 1);
    e.emit('x', 2);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenCalledWith(1);
  });
});

describe('media metadata matching', () => {
  const setup = () => {
    const core = createCore('1'.repeat(40));
    const peer = { core, closed: false };
    const media = new MediaHandler(peer);
    const events = [];
    core.on('media', (_, stream, meta) => events.push([stream.id, meta]));
    const info = (id, meta) => media.handleMediaInfo({ payload: encodeJSON({ id, meta }) });
    return { core, peer, media, events, info };
  };

  test('emits once both the stream and MEDIA_INFO arrived, in either order', () => {
    const { media, events, info } = setup();
    info('s1', { label: 'cam' });
    media.handleStream({ id: 's1' });
    media.handleStream({ id: 's2' });
    expect(events).toEqual([['s1', { label: 'cam' }]]);
    info('s2', { label: 'screen' });
    expect(events).toEqual([['s1', { label: 'cam' }], ['s2', { label: 'screen' }]]);
    expect(media.waitingStreams.size).toBe(0);
  });

  test('falls back to generic metadata after the wait, with a single timer', () => {
    vi.useFakeTimers();
    const { media, events } = setup();
    media.handleStream({ id: 's1' });
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(2500);
    expect(events).toEqual([['s1', { type: 'unknown' }]]);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('destroy() cancels the wait: no "media" after the peer closed', () => {
    vi.useFakeTimers();
    const { media, events, peer } = setup();
    media.handleStream({ id: 's1' });
    peer.closed = true;
    media.destroy();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(5000);
    expect(events).toEqual([]);
  });
});
