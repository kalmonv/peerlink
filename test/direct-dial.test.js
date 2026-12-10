import { test, expect, vi, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import Emitter from '../src/core/emitter.js';
import PeerHandle from '../src/core/PeerHandle.js';
import { FakeSimplePeer, createCore, connectPair } from './helpers/fake-peer.js';
import { DIAL_OFFER_RETRY, MAX_OFFERS } from '../src/core/swarm.js';
import { epochOf } from '../src/core/direct.js';

// Cliente de tracker falso: como o real, lê as opções do swarm a cada anúncio
// (o 'started' na criação e cada update()) e registra quantas ofertas pediu.
const clients = [];
const createTrackerClient = vi.fn((core, infoHash, peerId, swarm) => {
  const client = new Emitter();
  client.infoHash = infoHash;
  client.swarm = swarm;
  client.offers = [swarm.announceOpts().numwant];
  client.update = vi.fn(() => client.offers.push(swarm.announceOpts().numwant));
  client.stop = vi.fn(() => { client.stopped = true; });
  client.destroy = vi.fn(() => { client.destroyed = true; });
  clients.push(client);
  return client;
});
vi.mock('../src/core/tracker.js', () => ({ createTrackerClient: (...args) => createTrackerClient(...args) }));

beforeEach(() => { createTrackerClient.mockClear(); clients.length = 0; });

const LOW = '1'.repeat(40);
const HIGH = 'f'.repeat(40);
const OTHER = '5'.repeat(40);
const SECRET = 'ab'.repeat(32);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cryptoAdapter = {
  sha1: async (s) => crypto.createHash('sha1').update(s).digest('hex'),
  randomBytes: (n) => new Uint8Array(crypto.randomBytes(n)),
  hmacSha256: async (k, m) => crypto.createHmac('sha256', k).update(m).digest('hex')
};
const core = (id, opts = {}) => createCore(id, { cryptoAdapter, ...opts });
const hashOf = (epoch, period = 24 * 3600 * 1000) =>
  crypto.createHmac('sha256', SECRET).update('peerlink-direct|' + epoch).digest('hex').slice(0, 40);

// Espera o cliente do swarm de discagem (criado depois do HMAC assíncrono).
const dialClient = async (n = 1) => {
  await vi.waitFor(() => expect(clients.filter((c) => c.swarm.mode === 'dial').length).toBeGreaterThanOrEqual(n));
  return clients.filter((c) => c.swarm.mode === 'dial')[n - 1];
};

// Quem escuta: um core com listen() (o swarm de escuta vem do cliente falso).
const listener = async (id) => {
  const l = core(id);
  await l.listen({ secret: SECRET });
  const client = clients.find((c) => c.swarm.mode === 'listen' && c.swarm.core === l);
  return { core: l, swarm: client.swarm };
};

// A oferta de quem disca chegou a quem escuta: conexão entre os dois swarms.
const linkSwarms = (dialer, dialSwarm, listenerCore, listenSwarm) => {
  const a = new FakeSimplePeer();
  const b = new FakeSimplePeer();
  a.remote = b;
  b.remote = a;
  return { dialHandle: new PeerHandle(dialer, a, dialSwarm), listenHandle: new PeerHandle(listenerCore, b, listenSwarm) };
};

test('first announce is a probe without offers; offers only once someone is at the address', async () => {
  const d = core(LOW);
  const pending = d.dial({ secret: SECRET, timeout: 5000 });
  const client = await dialClient();
  expect(client.infoHash).toBe(hashOf(epochOf(Date.now(), 24 * 3600 * 1000)));
  expect(client.offers).toEqual([0]); // sondagem
  client.swarm.recordCount('wss://a', 0, 1); // só nós
  await sleep(5);
  expect(client.update).not.toHaveBeenCalled();
  client.swarm.recordCount('wss://a', 0, 2); // quem escuta chegou
  await sleep(5);
  expect(client.offers).toEqual([0, 1]); // oferta na hora, uma por peer no endereço
  client.swarm.recordCount('wss://b', 1, 1);
  await sleep(5);
  expect(client.update).toHaveBeenCalledTimes(1); // não repete a rodada logo em seguida
  d.destroy();
  await expect(pending).rejects.toMatchObject({ code: 'PEER_CLOSED' });
});

test('dial policy: one offer round per DIAL_OFFER_RETRY, at most MAX_OFFERS, none when connected', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    const d = core(LOW);
    const pending = d.dial({ secret: SECRET, timeout: 5000 });
    const { swarm } = await dialClient();
    expect(swarm.offersWanted()).toBe(0); // sem contagem
    swarm.recordCount('wss://a', 0, 9);
    expect(swarm.offersWanted()).toBe(MAX_OFFERS);
    expect(swarm.offersWanted()).toBe(0);
    vi.advanceTimersByTime(DIAL_OFFER_RETRY);
    expect(swarm.offersWanted()).toBe(MAX_OFFERS);
    vi.advanceTimersByTime(DIAL_OFFER_RETRY);
    d.peers.set('x', { _swarm: swarm });
    expect(swarm.offersWanted()).toBe(0);
    d.peers.clear();
    d.destroy();
    await expect(pending).rejects.toMatchObject({ code: 'PEER_CLOSED' });
  } finally {
    vi.useRealTimers();
  }
});

test('connects to the listener: resolves with the handle (source dial / listen), leaves the address', async () => {
  const { core: l, swarm: listenSwarm } = await listener(HIGH);
  const d = core(LOW);
  const events = [];
  d.on('peerconnect', (p) => events.push(p.source));
  const pending = d.dial({ secret: SECRET });
  const client = await dialClient();
  const { dialHandle, listenHandle } = linkSwarms(d, client.swarm, l, listenSwarm);
  const peer = await pending;
  expect(peer).toBe(dialHandle);
  expect(peer.id).toBe(HIGH);
  expect(peer.source).toBe('dial');
  expect(events).toEqual(['dial']);
  await vi.waitFor(() => expect(listenHandle.ready).toBe(true));
  expect(listenHandle.source).toBe('listen');
  expect(client.stop).toHaveBeenCalled();
  expect(client.destroyed).toBe(true);
  expect(d._dials.size).toBe(0);
  expect(peer.isAlive()).toBe(true); // a conexão continua depois de sair do endereço
  d.destroy(); l.destroy();
});

test('expectId: someone else answering is disconnected and the dial goes on', async () => {
  const { core: l, swarm: listenSwarm } = await listener(OTHER);
  const d = core(LOW);
  const events = [];
  d.on('peerconnect', (p) => events.push(p.id));
  const pending = d.dial({ secret: SECRET, expectId: HIGH.toUpperCase(), timeout: 300 });
  const client = await dialClient();
  const { dialHandle } = linkSwarms(d, client.swarm, l, listenSwarm);
  await vi.waitFor(() => expect(dialHandle.closed).toBe(true));
  expect(events).toEqual([]); // nunca anunciada
  expect(client.destroyed).toBeFalsy(); // continua discando
  await expect(pending).rejects.toMatchObject({ code: 'TIMEOUT' });
  expect(client.destroyed).toBe(true);
  d.destroy(); l.destroy();
});

test('expectId already connected and alive: resolves at once, without the tracker', async () => {
  const a = core(LOW);
  const b = core(HIGH);
  const { handleA } = await connectPair(a, b);
  await expect(a.dial({ secret: SECRET, expectId: HIGH })).resolves.toBe(handleA);
  expect(createTrackerClient).not.toHaveBeenCalled();
  a.destroy(); b.destroy();
});

test('already connected through a room (no expectId): the duplicate is dropped and dial resolves with the existing one', async () => {
  for (const [dialerId, listenerId] of [[LOW, HIGH], [HIGH, LOW]]) { // quem disca é árbitro, e não é
    clients.length = 0;
    const { core: l, swarm: listenSwarm } = await listener(listenerId);
    const d = core(dialerId);
    const { handleA: existing } = await connectPair(d, l);
    const pending = d.dial({ secret: SECRET, timeout: 2000 });
    const client = await dialClient();
    const { dialHandle } = linkSwarms(d, client.swarm, l, listenSwarm);
    await expect(pending).resolves.toBe(existing);
    expect(dialHandle.ready).toBe(false);
    expect(client.destroyed).toBe(true);
    d.destroy(); l.destroy();
  }
});

test('the wrong secret never resolves (AUTH_FAILED), the dial times out', async () => {
  const { core: l, swarm: listenSwarm } = await listener(HIGH);
  const d = core(LOW);
  const errors = [];
  d.on('error', (e) => errors.push(e.code));
  const pending = d.dial({ secret: 'cd'.repeat(32), timeout: 400 });
  const client = await dialClient();
  linkSwarms(d, client.swarm, l, listenSwarm);
  await expect(pending).rejects.toMatchObject({ code: 'TIMEOUT' });
  expect(errors).toContain('AUTH_FAILED');
  d.destroy(); l.destroy();
});

test('dials with the same secret share one attempt; each caller has its own timeout and signal', async () => {
  const d = core(LOW);
  const ac = new AbortController();
  const first = d.dial({ secret: SECRET, signal: ac.signal });
  const second = d.dial({ secret: SECRET, timeout: 5000 });
  const client = await dialClient();
  expect(d._dials.size).toBe(1);
  ac.abort();
  await expect(first).rejects.toMatchObject({ code: 'ABORTED' });
  expect(client.destroyed).toBeFalsy(); // o segundo ainda espera
  const { core: l, swarm: listenSwarm } = await listener(HIGH);
  const { dialHandle } = linkSwarms(d, client.swarm, l, listenSwarm);
  await expect(second).resolves.toBe(dialHandle);
  d.destroy(); l.destroy();
});

test('when every caller gives up, the attempt leaves the address', async () => {
  const d = core(LOW);
  const ac = new AbortController();
  const pending = d.dial({ secret: SECRET, signal: ac.signal });
  const client = await dialClient();
  ac.abort();
  await expect(pending).rejects.toMatchObject({ code: 'ABORTED' });
  expect(client.stop).toHaveBeenCalled();
  expect(d._dials.size).toBe(0);
  // um dial novo começa outra tentativa
  const again = d.dial({ secret: SECRET, timeout: 300 });
  again.catch(() => {}); // rejeita enquanto dialClient ainda espera
  await dialClient(2);
  await expect(again).rejects.toMatchObject({ code: 'TIMEOUT' });
  d.destroy();
});

test('pause() and destroy() fail the dials in progress; a paused instance does not dial', async () => {
  const d = core(LOW);
  const pending = d.dial({ secret: SECRET });
  const client = await dialClient();
  d.pause();
  await expect(pending).rejects.toMatchObject({ code: 'PEER_CLOSED', message: 'Instance paused' });
  expect(client.stop).toHaveBeenCalled();
  await expect(d.dial({ secret: SECRET })).rejects.toMatchObject({ code: 'PEER_CLOSED' });
  await d.resume();
  const again = d.dial({ secret: SECRET });
  await dialClient(2);
  d.destroy();
  await expect(again).rejects.toMatchObject({ code: 'PEER_CLOSED', message: 'Instance destroyed' });
  await expect(d.dial({ secret: SECRET })).rejects.toMatchObject({ code: 'PEER_CLOSED' });
});

test('destroy() while hashing: no swarm is created', async () => {
  const d = core(LOW);
  const pending = d.dial({ secret: SECRET });
  d.destroy();
  await expect(pending).rejects.toMatchObject({ code: 'PEER_CLOSED' });
  await sleep(10);
  expect(clients).toHaveLength(0);
});

test('a long dial follows the address across the epoch boundary', async () => {
  const period = 300;
  const d = core(LOW, { addressPeriod: period, addressSkew: 0 });
  const pending = d.dial({ secret: SECRET, timeout: Infinity });
  const first = await dialClient();
  const second = await dialClient(2);
  expect(first.destroyed).toBe(true);
  expect(Number.isInteger(epochOf(Date.now(), period))).toBe(true);
  const e1 = [...Array(5)].map((_, i) => epochOf(Date.now(), period) - 2 + i).find((e) => hashOf(e) === first.infoHash);
  expect(second.infoHash).toBe(hashOf(e1 + 1));
  d.destroy();
  await expect(pending).rejects.toMatchObject({ code: 'PEER_CLOSED' });
});

test('dial() validates its options', async () => {
  const d = core(LOW);
  for (const secret of [undefined, '', 7]) await expect(d.dial({ secret })).rejects.toThrow(TypeError);
  await expect(d.dial()).rejects.toThrow(TypeError);
  for (const expectId of ['abc', 5, 'g'.repeat(40)]) {
    await expect(d.dial({ secret: SECRET, expectId })).rejects.toThrow(TypeError);
  }
  for (const timeout of [0, -1, 1.5, '10', null]) {
    await expect(d.dial({ secret: SECRET, timeout })).rejects.toThrow(RangeError);
  }
  const ac = new AbortController();
  ac.abort();
  await expect(d.dial({ secret: SECRET, signal: ac.signal })).rejects.toMatchObject({ code: 'ABORTED' });
  const noHmac = core(LOW, { cryptoAdapter: { sha1: cryptoAdapter.sha1 } });
  await expect(noHmac.dial({ secret: SECRET })).rejects.toThrow(/hmacSha256/);
  expect(clients).toHaveLength(0);
  d.destroy();
});
