import { test, expect, vi, beforeEach, afterEach } from 'vitest';
import crypto from 'node:crypto';
import Emitter from '../src/core/emitter.js';
import PeerlinkCore from '../src/core/Peerlink.js';
import {
  directInfoHash, listenEpochs, nextListenChange, epochOf, generateSecret,
  DEFAULT_ADDRESS_PERIOD, DEFAULT_ADDRESS_SKEW
} from '../src/core/direct.js';

// Cliente de tracker falso: sem rede, registra quem foi criado e parado.
const clients = [];
const createTrackerClient = vi.fn((core, infoHash, peerId, swarm) => {
  const client = new Emitter();
  client.infoHash = infoHash;
  client.swarm = swarm;
  client.update = vi.fn();
  client.stop = vi.fn(() => { client.stopped = true; });
  client.destroy = vi.fn(() => { client.destroyed = true; });
  clients.push(client);
  return client;
});
vi.mock('../src/core/tracker.js', () => ({ createTrackerClient: (...args) => createTrackerClient(...args) }));

const H = 60 * 60 * 1000;
const DAY = 24 * H;
const MIN = 60 * 1000;
const SECRET = 'ab'.repeat(32);

const cryptoAdapter = {
  sha1: async (s) => crypto.createHash('sha1').update(s).digest('hex'),
  hmacSha256: async (k, m) => crypto.createHmac('sha256', k).update(m).digest('hex')
};
const make = (opts = {}) => new PeerlinkCore({ env: 'node', cryptoAdapter, ...opts });
const hashOf = (epoch, secret = SECRET) =>
  crypto.createHmac('sha256', secret).update('peerlink-direct|' + epoch).digest('hex').slice(0, 40);
const live = () => clients.filter((c) => !c.destroyed);
const liveHashes = () => live().map((c) => c.infoHash).sort();

beforeEach(() => {
  createTrackerClient.mockClear();
  clients.length = 0;
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

// --- direct.js -----------------------------------------------------------------

test('directInfoHash: HMAC(secret, "peerlink-direct|" + epoch), 40 hex chars', async () => {
  const h = await directInfoHash(cryptoAdapter, SECRET, 20000);
  expect(h).toBe(hashOf(20000));
  expect(h).toMatch(/^[0-9a-f]{40}$/);
  expect(await directInfoHash(cryptoAdapter, SECRET, 20001)).not.toBe(h);
  expect(await directInfoHash(cryptoAdapter, 'cd'.repeat(32), 20000)).not.toBe(h);
});

test('listenEpochs: one epoch in the middle, both near the boundary', () => {
  const P = DAY, S = 15 * MIN, e = 100;
  expect(epochOf(e * P + 5, P)).toBe(e);
  expect(listenEpochs(e * P + 12 * H, P, S)).toEqual([e]);
  expect(listenEpochs(e * P + 5 * MIN, P, S)).toEqual([e - 1, e]);
  expect(listenEpochs((e + 1) * P - 5 * MIN, P, S)).toEqual([e, e + 1]);
  expect(listenEpochs(e * P + S, P, S)).toEqual([e]);       // fim da janela
  expect(listenEpochs((e + 1) * P - S, P, S)).toEqual([e, e + 1]); // início da janela
});

test('nextListenChange: the next instant the epoch set changes', () => {
  const P = DAY, S = 15 * MIN, e = 100;
  expect(nextListenChange(e * P + 12 * H, P, S)).toBe((e + 1) * P - S);
  expect(nextListenChange(e * P + 5 * MIN, P, S)).toBe(e * P + S);
  expect(nextListenChange((e + 1) * P - 5 * MIN, P, S)).toBe((e + 1) * P + S);
  expect(nextListenChange(e * P, P, S)).toBe(e * P + S);
});

test('generateSecret: 32 random bytes in hex (core and Node)', async () => {
  const a = generateSecret();
  expect(a).toMatch(/^[0-9a-f]{64}$/);
  expect(generateSecret()).not.toBe(a);
  expect(PeerlinkCore.generateSecret()).toMatch(/^[0-9a-f]{64}$/);
  const { default: Peerlink } = await import('../src/node.js');
  expect(Peerlink.generateSecret()).toMatch(/^[0-9a-f]{64}$/);
});

// --- listen() --------------------------------------------------------------------

test('listen() announces on the current address, with no offers and no identifier', async () => {
  vi.setSystemTime(20000 * DAY + 12 * H);
  const p = make();
  await p.listen({ secret: SECRET });
  expect(p.listening).toBe(true);
  expect(liveHashes()).toEqual([hashOf(20000)]);
  const swarm = clients[0].swarm;
  expect(swarm.mode).toBe('listen');
  expect(swarm.secret).toBe(SECRET);
  expect(swarm.offersWanted()).toBe(0);
  swarm.recordCount('wss://a', 0, 3);
  expect(swarm.offersWanted()).toBe(0);
  expect(swarm.announceOpts()).not.toHaveProperty('numwant', 5);
  expect(p._room.client).toBe(null);
  p.destroy();
});

test('near the boundary it listens on both addresses, and rotates on its own', async () => {
  vi.setSystemTime(20001 * DAY - 30 * MIN);
  const p = make();
  await p.listen({ secret: SECRET });
  expect(liveHashes()).toEqual([hashOf(20000)]);

  await vi.advanceTimersByTimeAsync(15 * MIN); // entra na janela: os dois
  expect(liveHashes()).toEqual([hashOf(20000), hashOf(20001)].sort());

  await vi.advanceTimersByTimeAsync(30 * MIN); // sai da janela: só o novo
  expect(liveHashes()).toEqual([hashOf(20001)]);
  const old = clients.find((c) => c.infoHash === hashOf(20000));
  expect(old.stop).toHaveBeenCalled(); // avisa o tracker antes de sair

  await vi.advanceTimersByTimeAsync(DAY - 10 * MIN); // perto da virada seguinte
  expect(liveHashes()).toEqual([hashOf(20001), hashOf(20002)].sort());
  p.destroy();
});

test('listen() with the same secret keeps the swarms; with another one, replaces them', async () => {
  vi.setSystemTime(20000 * DAY + 12 * H);
  const p = make();
  await p.listen({ secret: SECRET });
  await p.listen({ secret: SECRET });
  expect(clients).toHaveLength(1);
  const other = 'cd'.repeat(32);
  await p.listen({ secret: other });
  expect(clients[0].destroyed).toBe(true);
  expect(liveHashes()).toEqual([hashOf(20000, other)]);
  p.destroy();
});

test('unlisten() leaves the address and stops the rotation; open connections stay', async () => {
  vi.setSystemTime(20000 * DAY + 12 * H);
  const p = make();
  await p.listen({ secret: SECRET });
  const peer = { close: vi.fn() };
  p.peers.set('x', peer);
  p.unlisten();
  expect(p.listening).toBe(false);
  expect(clients[0].stop).toHaveBeenCalled();
  expect(live()).toHaveLength(0);
  expect(peer.close).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(2 * DAY);
  expect(clients).toHaveLength(1);
  p.unlisten(); // sem efeito
  p.peers.clear();
  p.destroy();
});

test('pause() stops listening, resume() listens again (no room needed)', async () => {
  vi.setSystemTime(20000 * DAY + 12 * H);
  const p = make();
  await p.listen({ secret: SECRET });
  p.pause();
  expect(live()).toHaveLength(0);
  expect(p.listening).toBe(true); // a configuração fica
  await vi.advanceTimersByTimeAsync(DAY); // sem rotação enquanto pausada
  expect(clients).toHaveLength(1);
  await p.resume();
  expect(liveHashes()).toEqual([hashOf(20001)]);
  expect(p._room.client).toBe(null); // não entrou em sala nenhuma
  p.destroy();
});

test('listen() while paused only starts after resume()', async () => {
  vi.setSystemTime(20000 * DAY + 12 * H);
  const p = make();
  p.pause();
  await p.listen({ secret: SECRET });
  expect(clients).toHaveLength(0);
  await p.resume();
  expect(liveHashes()).toEqual([hashOf(20000)]);
  p.destroy();
});

test('start() on a paused instance also listens again', async () => {
  vi.setSystemTime(20000 * DAY + 12 * H);
  const p = make({ identifier: 'room' });
  await p.listen({ secret: SECRET });
  p.pause();
  const s = p.start();
  await vi.advanceTimersByTimeAsync(1500);
  await s;
  expect(liveHashes()).toContain(hashOf(20000));
  expect(p._room.client).not.toBe(null);
  p.destroy();
});

test('destroy() leaves every address and rejects listen()', async () => {
  vi.setSystemTime(20001 * DAY - 5 * MIN);
  const p = make();
  await p.listen({ secret: SECRET });
  expect(live()).toHaveLength(2);
  p.destroy();
  expect(live()).toHaveLength(0);
  expect(clients.every((c) => c.stop.mock.calls.length === 1)).toBe(true);
  await expect(p.listen({ secret: SECRET })).rejects.toMatchObject({ code: 'PEER_CLOSED' });
  await vi.advanceTimersByTimeAsync(2 * DAY);
  expect(clients).toHaveLength(2);
});

test('destroy() during the first hash does not leave a swarm behind', async () => {
  vi.setSystemTime(20000 * DAY + 12 * H);
  const p = make();
  const pending = p.listen({ secret: SECRET });
  p.destroy();
  await pending;
  expect(clients).toHaveLength(0);
});

test('listen() validates the secret and the crypto adapter', async () => {
  const p = make();
  for (const secret of [undefined, '', 42]) {
    await expect(p.listen({ secret })).rejects.toThrow(TypeError);
  }
  await expect(p.listen()).rejects.toThrow(TypeError);
  const q = make({ cryptoAdapter: { sha1: cryptoAdapter.sha1 } });
  await expect(q.listen({ secret: SECRET })).rejects.toThrow(/hmacSha256/);
  expect(p.listening).toBe(false);
});

test('validates addressPeriod and addressSkew', () => {
  for (const v of [0, -1, 1.5, '1', null]) expect(() => make({ addressPeriod: v })).toThrow(RangeError);
  for (const v of [-1, 1.5, null, DAY / 2]) expect(() => make({ addressSkew: v })).toThrow(RangeError);
  expect(() => make({ addressPeriod: H, addressSkew: 0 })).not.toThrow();
  const p = make();
  expect(p.opts.addressPeriod).toBe(DEFAULT_ADDRESS_PERIOD);
  expect(p.opts.addressSkew).toBe(DEFAULT_ADDRESS_SKEW);
});

test('custom addressPeriod/addressSkew drive the rotation', async () => {
  vi.setSystemTime(1000 * H + 30 * MIN);
  const p = make({ addressPeriod: H, addressSkew: 5 * MIN });
  await p.listen({ secret: SECRET });
  expect(liveHashes()).toEqual([hashOf(1000)]);
  await vi.advanceTimersByTimeAsync(26 * MIN);
  expect(liveHashes()).toEqual([hashOf(1000), hashOf(1001)].sort());
  await vi.advanceTimersByTimeAsync(10 * MIN);
  expect(liveHashes()).toEqual([hashOf(1001)]);
  p.destroy();
});

test('a peer that came through the listen address is reported to its own swarm, which does not re-announce', async () => {
  vi.setSystemTime(20000 * DAY + 12 * H);
  const p = make();
  await p.listen({ secret: SECRET });
  const swarm = clients[0].swarm;
  const spy = vi.spyOn(swarm, 'onPeerRemoved');
  const roomSpy = vi.spyOn(p._room, 'onPeerRemoved');
  p._onPeerRemoved({ _swarm: swarm });
  expect(spy).toHaveBeenCalled();
  expect(roomSpy).not.toHaveBeenCalled();
  expect(clients[0].update).not.toHaveBeenCalled();
  p._onPeerRemoved(null); // sem swarm: a sala
  expect(roomSpy).toHaveBeenCalled();
  p.destroy();
});
