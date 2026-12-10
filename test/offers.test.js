import { test, expect, vi, afterAll, beforeAll } from 'vitest';
import PeerlinkCore from '../src/core/Peerlink.js';
import Emitter from '../src/core/emitter.js';
import { attachTrackerEvents } from '../src/core/tracker.js';
import { e2eTest } from './helpers/wrtc.js';
import { startLocalTracker } from './helpers/local-tracker.js';
import Peerlink from '../src/node.js';

// Quantas ofertas WebRTC cada anúncio gera (Swarm.offersWanted).

const make = (opts = {}) =>
  new PeerlinkCore({ identifier: 'x', env: 'node', cryptoAdapter: { sha1: async () => 'a'.repeat(40) }, ...opts });

const withPeers = (p, n) => {
  p.peers.clear();
  for (let i = 0; i < n; i++) p.peers.set('peer' + i, {});
  return p;
};

test('unknown swarm: up to 5 offers with no peers, offersWhenConnected (2) with peers', () => {
  const p = make();
  expect(p._room.offersWanted()).toBe(5);
  expect(withPeers(p, 1)._room.offersWanted()).toBe(2);
  expect(withPeers(make({ offersWhenConnected: 0 }), 1)._room.offersWanted()).toBe(0);
  expect(withPeers(make({ offersWhenConnected: 5 }), 3)._room.offersWanted()).toBe(5);
});

test('empty room: announces carry no offers (whoever arrives later makes the offer)', () => {
  const p = make();
  p._room.recordCount('wss://a', 0, 1); // só nós na sala
  expect(p._room.offersWanted()).toBe(0);
});

test('never offers more than the peers in the room that are not connected yet', () => {
  const p = make();
  p._room.recordCount('wss://a', 0, 2); // nós + 1
  expect(p._room.offersWanted()).toBe(1);
  expect(withPeers(p, 1)._room.offersWanted()).toBe(0); // malha completa
  p._room.recordCount('wss://a', 1, 9); // nós + 9
  expect(withPeers(p, 3)._room.offersWanted()).toBe(2); // faltam 6, limite 2
  expect(withPeers(p, 8)._room.offersWanted()).toBe(1); // falta 1
  expect(withPeers(p, 9)._room.offersWanted()).toBe(0);
});

test('uses the largest count among trackers (overestimating only costs offers)', () => {
  const p = withPeers(make(), 1);
  p._room.recordCount('wss://a', 0, 2); // por este, só o peer que já temos
  p._room.recordCount('wss://b', 0, 4); // por este, mais 2
  expect(p._room.offersWanted()).toBe(2);
});

test('trackers without counts are ignored; with no count at all the swarm stays unknown', () => {
  const p = make();
  p._room.recordCount('wss://a', undefined, undefined);
  expect(p._room.counts.size).toBe(0);
  expect(p._room.offersWanted()).toBe(5);
  p._room.recordCount('wss://a', 2, undefined); // só complete: nós + 1
  expect(p._room.offersWanted()).toBe(1);
});

test('targetPeers reached: no offers, even if the tracker says there are more peers', () => {
  const p = make({ targetPeers: 1 });
  p._room.recordCount('wss://a', 0, 5);
  expect(p._room.offersWanted()).toBe(4);
  expect(withPeers(p, 1)._room.offersWanted()).toBe(0);
});

test('validates offersWhenConnected and targetPeers', () => {
  for (const v of [-1, 6, 1.5, '2', null]) {
    expect(() => make({ offersWhenConnected: v })).toThrow(RangeError);
  }
  for (const v of [0, -1, 1.5, '1', null]) {
    expect(() => make({ targetPeers: v })).toThrow(RangeError);
  }
  expect(() => make({ offersWhenConnected: 0, targetPeers: Infinity })).not.toThrow();
  expect(() => make({ targetPeers: 3 })).not.toThrow();
});

test('the tracker update records the swarm size (minus ourselves) per tracker', () => {
  const core = make();
  const client = new Emitter();
  attachTrackerEvents(core, client);
  client.emit('update', { announce: 'wss://a', complete: 1, incomplete: 2 });
  client.emit('update', { announce: 'wss://b', complete: 0, incomplete: 1 });
  expect([...core._room.counts]).toEqual([['wss://a', 2], ['wss://b', 0]]);
  client.emit('update', { announce: 'wss://a', complete: 0, incomplete: 1 }); // os outros saíram
  expect(core._room.counts.get('wss://a')).toBe(0);
});

test('trackerconnect is only emitted for the room, not for listen/dial swarms', async () => {
  const { default: Swarm } = await import('../src/core/swarm.js');
  const core = make();
  const seen = [];
  core.on('trackerconnect', () => seen.push('room'));
  const listenClient = new Emitter();
  const listenSwarm = new Swarm(core, { mode: 'listen', secret: 's' });
  attachTrackerEvents(core, listenClient, listenSwarm);
  listenClient.emit('update', { announce: 'wss://a', complete: 0, incomplete: 1 });
  expect(seen).toEqual([]);
  expect(listenSwarm.counts.get('wss://a')).toBe(0);
  const roomClient = new Emitter();
  attachTrackerEvents(core, roomClient);
  roomClient.emit('update', { announce: 'wss://a', complete: 0, incomplete: 1 });
  expect(seen).toEqual(['room']);
});

// --- Com o cliente de tracker falso (sem rede) --------------------------------

test('start() clears the counts of the previous room', async () => {
  vi.resetModules();
  const fake = [];
  vi.doMock('../src/core/tracker.js', () => ({
    createTrackerClient: () => {
      const c = new Emitter();
      c.update = vi.fn();
      c.destroy = vi.fn();
      fake.push(c);
      return c;
    }
  }));
  try {
    const { default: Core } = await import('../src/core/Peerlink.js');
    const p = new Core({ identifier: 'x', env: 'node', cryptoAdapter: { sha1: async () => 'a'.repeat(40) } });
    const s1 = p.start();
    await new Promise(r => setTimeout(r, 0));
    p._room.recordCount('wss://a', 0, 1);
    fake[0].emit('update', {});
    await s1;
    expect(p._room.offersWanted()).toBe(0);
    const s2 = p.setIdentifier('outra');
    await new Promise(r => setTimeout(r, 0));
    fake[1].emit('update', {});
    await s2;
    expect(p._room.counts.size).toBe(0);
    expect(p._room.offersWanted()).toBe(5);
    p.destroy();
  } finally {
    vi.doUnmock('../src/core/tracker.js');
    vi.resetModules();
  }
});

test('requestMorePeers() forces the maximum offers only for its own announce', async () => {
  const p = withPeers(make({ targetPeers: 1 }), 1);
  const seen = [];
  p.client = new Emitter();
  p.client.update = () => seen.push(p._room.offersWanted());
  p.client.destroy = () => {};
  const req = p.requestMorePeers();
  p.client.emit('update', {});
  await req;
  expect(seen).toEqual([5]);
  expect(p._room.offersWanted()).toBe(0);
  p.destroy();
});

test('losing one of several peers re-announces once after 3 s (debounced)', async () => {
  vi.useFakeTimers();
  try {
    const p = withPeers(make(), 3);
    p.client = new Emitter();
    p.client.update = vi.fn();
    p.client.destroy = () => {};
    p.peers.delete('peer0');
    p._onPeerRemoved();
    p.peers.delete('peer1');
    p._onPeerRemoved();
    await vi.advanceTimersByTimeAsync(2999);
    expect(p.client.update).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(p.client.update).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60000);
    expect(p.client.update).toHaveBeenCalledTimes(1); // ainda há peer: sem backoff
    p.destroy();
  } finally {
    vi.useRealTimers();
  }
});

test('destroy() cancels a pending re-announce', async () => {
  vi.useFakeTimers();
  try {
    const p = withPeers(make(), 2);
    const client = new Emitter();
    client.update = vi.fn();
    client.destroy = () => {};
    p.client = client;
    p.peers.delete('peer0');
    p._onPeerRemoved();
    p.destroy();
    await vi.advanceTimersByTimeAsync(10000);
    expect(client.update).not.toHaveBeenCalled();
    expect(p._room.reannounceTimer).toBe(null);
  } finally {
    vi.useRealTimers();
  }
});

// --- e2e: o bittorrent-tracker respeita o numwant -----------------------------

let tracker;
beforeAll(async () => { tracker = await startLocalTracker(8014); });
afterAll(() => new Promise(resolve => tracker.close(resolve)));

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
// Ofertas pendentes (sem resposta) no cliente WebSocket do tracker.
const pendingOffers = (p) => Object.keys(p.client._trackers[0].peers || {}).length;

e2eTest('connected pair: periodic announces generate no offers; requestMorePeers() does', async () => {
  const opts = { identifier: 'test-offers', trackers: ['ws://localhost:8014'], rtcConfig: { iceServers: [] } };
  const p1 = new Peerlink(opts);
  const p2 = new Peerlink(opts);
  const connected = Promise.all([
    new Promise(r => p1.once('peerconnect', r)),
    new Promise(r => p2.once('peerconnect', r))
  ]);
  await p1.start();
  await sleep(200); // p1 anuncia primeiro, numa sala vazia
  await p2.start();
  await connected;
  await sleep(1000);

  for (const p of [p1, p2]) {
    expect(p._room.counts.get('ws://localhost:8014')).toBeLessThanOrEqual(1);
    const before = pendingOffers(p);
    p.client.update(); // como o intervalo do tracker faz
    await sleep(500);
    expect(pendingOffers(p)).toBe(before);
  }

  const before = pendingOffers(p1);
  await p1.requestMorePeers();
  await sleep(500);
  expect(pendingOffers(p1)).toBe(before + 5);

  p1.destroy();
  p2.destroy();
}, 20000);

test('dial swarm: offers from others are dropped and the "already connected" shortcut is skipped', async () => {
  const { default: Swarm } = await import('../src/core/swarm.js');
  const core = make();
  const created = [];
  core.PeerHandle = function (c, webrtcPeer, swarm) { created.push([webrtcPeer.id, swarm.mode]); };
  const dialSwarm = new Swarm(core, { mode: 'dial', secret: 's' });
  const client = new Emitter();
  attachTrackerEvents(core, client, dialSwarm);
  const wp = (id, initiator) => ({ id, initiator, destroy: vi.fn() });

  const offer = wp('a'.repeat(40), false); // oferta de outro que disca
  client.emit('peer', offer);
  expect(offer.destroy).toHaveBeenCalled();

  core.peers.set('b'.repeat(40), { isAlive: () => true });
  const answer = wp('b'.repeat(40), true); // resposta à nossa oferta, de quem já está conectado
  client.emit('peer', answer);
  expect(answer.destroy).not.toHaveBeenCalled(); // precisa provar o segredo no HELLO
  expect(created).toEqual([['b'.repeat(40), 'dial']]);

  const roomClient = new Emitter();
  attachTrackerEvents(core, roomClient);
  const roomAnswer = wp('b'.repeat(40), true);
  roomClient.emit('peer', roomAnswer);
  expect(roomAnswer.destroy).toHaveBeenCalled(); // na sala, o atalho continua
  core.peers.clear();
});

test('room: a peer connected directly that offers through the room counts as connected there', async () => {
  const { default: Swarm } = await import('../src/core/swarm.js');
  const core = make();
  core.PeerHandle = function () { throw new Error('should not connect again'); };
  const X = 'c'.repeat(40);
  const listenSwarm = new Swarm(core, { mode: 'listen', secret: 's' });
  core.peers.set(X, { id: X, _swarm: listenSwarm, isAlive: () => true });
  core._room.recordCount('wss://a', 0, 2); // nós + X
  expect(core._room.offersWanted()).toBe(1); // X parece faltar na sala
  const client = new Emitter();
  attachTrackerEvents(core, client);
  const offer = { id: X, initiator: false, destroy: vi.fn() };
  client.emit('peer', offer);
  expect(offer.destroy).toHaveBeenCalled();
  expect(core._room.connectedCount()).toBe(1);
  expect(core._room.offersWanted()).toBe(0); // malha completa
  expect(listenSwarm.connectedCount()).toBe(1);
  core._onPeerRemoved({ id: X, _swarm: listenSwarm }); // a conexão direta caiu
  core.peers.clear();
  expect(core._room.members.has(X)).toBe(false);
});
