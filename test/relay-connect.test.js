import { test, expect, vi, afterEach, describe } from 'vitest';
import Emitter from '../src/core/emitter.js';
import PeerlinkCore from '../src/core/Peerlink.js';
import { createNodeCryptoAdapter } from '../src/nodeCrypto.js';
import { startRelayServer } from './helpers/relay-server.js';
import { createRelayServer } from '../servidor/relay.js';

const createTrackerClient = vi.fn();
vi.mock('../src/core/tracker.js', () => ({ createTrackerClient: (...args) => createTrackerClient(...args) }));

const cryptoAdapter = createNodeCryptoAdapter();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SECRET = 'segredo-da-sala';

const until = async (cond, ms = 3000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('condition not met in time');
    await sleep(10);
  }
};

// Imita o simple-peer sem WebRTC: o iniciador emite uma oferta falsa, quem
// recebe responde, e a resposta liga os dois lados como um canal ordenado.
const offers = new Map();
let created = [];
class FakeSignalPeer extends Emitter {
  constructor({ initiator }) {
    super();
    this.initiator = initiator;
    this.connected = false;
    this.destroyed = false;
    this.remote = null;
    this.token = Math.random().toString(16).slice(2);
    created.push(this);
    if (initiator) {
      offers.set(this.token, this);
      setImmediate(() => !this.destroyed && this.emit('signal', { type: 'offer', sdp: 'fake-offer:' + this.token }));
    }
  }
  signal(desc) {
    if (this.destroyed) return;
    if (desc.type === 'offer') {
      const token = desc.sdp.split(':')[1];
      const initiator = offers.get(token);
      if (!initiator) throw new Error('unknown offer');
      this.remote = initiator;
      setImmediate(() => !this.destroyed && this.emit('signal', { type: 'answer', sdp: 'fake-answer:' + token }));
    } else if (desc.type === 'answer') {
      const responder = created.find((p) => p.remote === this && !p.initiator);
      if (!responder) throw new Error('unknown answer');
      this.remote = responder;
      setImmediate(() => {
        if (this.destroyed || responder.destroyed) return;
        this.connected = responder.connected = true;
        this.emit('connect');
        responder.emit('connect');
      });
    }
  }
  send(buf) {
    if (!this.connected) throw new Error('not connected');
    const copy = new Uint8Array(buf);
    setImmediate(() => { if (this.remote && !this.remote.destroyed) this.remote.emit('data', copy); });
  }
  removeListener(evt, cb) { return this.off(evt, cb); }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.connected = false;
    offers.delete(this.token);
    this.emit('close');
    const r = this.remote;
    if (r) setTimeout(() => r.destroy(), 5);
  }
}

const cores = [];
const servers = [];
afterEach(async () => {
  for (const c of cores.splice(0)) c.destroy();
  for (const s of servers.splice(0)) await s.close();
  offers.clear();
  created = [];
});

const relayCore = (s, { relay = {}, ...opts } = {}) => {
  const core = new PeerlinkCore({
    identifier: 'sala-1',
    env: 'node',
    cryptoAdapter,
    heartbeatInterval: 0,
    relay: { urls: [s.url], reconnect: { min: 50, max: 200 }, ...relay },
    ...opts
  });
  core.errors = [];
  core.on('error', (e) => core.errors.push(e));
  core.connects = [];
  core.on('peerconnect', (p) => core.connects.push(p));
  core._relayConnect.createPeer = (o) => new FakeSignalPeer(o);
  cores.push(core);
  return core;
};

const pair = async (opts = {}, optsB = opts) => {
  const s = await startRelayServer();
  servers.push(s);
  const a = relayCore(s, opts);
  const b = relayCore(s, optsB);
  await Promise.all([a.start(), b.start()]);
  return { s, a, b };
};

for (const secret of [null, SECRET]) {
  test(`connectTo opens a connection with source 'relay' (${secret ? 'with' : 'without'} secret)`, async () => {
    const { a, b } = await pair({ secret });
    const peer = await a.connectTo(b.id);
    expect(peer.id).toBe(b.id);
    expect(peer.source).toBe('relay');
    expect(a.peers.get(b.id)).toBe(peer);
    await until(() => b.connects.length === 1);
    const back = b.connects[0];
    expect(back.id).toBe(a.id);
    expect(back.source).toBe('relay');
    // A conexão funciona como qualquer outra.
    const got = new Promise((r) => b.on('msg', (p, m) => r(m.data)));
    await a.send(peer, { oi: 1 });
    expect(await got).toEqual({ oi: 1 });
    expect(a.errors).toEqual([]);
    expect(b.errors).toEqual([]);
  });
}

describe('connectTo', () => {
  test('with a live connection, resolves with it without signaling', async () => {
    const { a, b } = await pair();
    const first = await a.connectTo(b.id);
    const before = created.length;
    expect(await a.connectTo(b.id.toUpperCase())).toBe(first);
    expect(created.length).toBe(before);
  });

  test('concurrent calls share one attempt', async () => {
    const { a, b } = await pair();
    const [p1, p2] = await Promise.all([a.connectTo(b.id), a.connectTo(b.id)]);
    expect(p1).toBe(p2);
    expect(created.filter((p) => p.initiator).length).toBe(1);
  });

  test('simultaneous connectTo on both sides ends with a single connection', async () => {
    const { a, b } = await pair({ secret: SECRET });
    const [pa, pb] = await Promise.all([a.connectTo(b.id), b.connectTo(a.id)]);
    expect(pa.id).toBe(b.id);
    expect(pb.id).toBe(a.id);
    expect(a.peers.get(b.id)).toBe(pa);
    expect(b.peers.get(a.id)).toBe(pb);
    expect(a.connects.length).toBe(1);
    expect(b.connects.length).toBe(1);
    // Só uma oferta sobreviveu: a do menor peerId.
    const winner = a.id < b.id ? a : b;
    const connected = created.filter((p) => p.connected);
    expect(connected.length).toBe(2);
    expect(connected.filter((p) => p.initiator).length).toBe(1);
    const got = new Promise((r) => b.on('msg', (p, m) => r(m.data)));
    await a.send(pa, 'ok');
    expect(await got).toBe('ok');
    void winner;
  });

  test('a peer with acceptConnections: false rejects with REJECTED', async () => {
    const { a, b } = await pair({}, { relay: { acceptConnections: false } });
    await expect(a.connectTo(b.id)).rejects.toMatchObject({ code: 'REJECTED' });
    expect(b.connects).toEqual([]);
    await until(() => created.filter((p) => p.initiator).every((p) => p.destroyed));
  });

  test('a peer that is not in the room rejects with UNREACHABLE', async () => {
    const { a } = await pair();
    const absent = 'ab'.repeat(20);
    await expect(a.connectTo(absent)).rejects.toMatchObject({ code: 'UNREACHABLE', peerId: absent });
  });

  test('no answer: TIMEOUT, and the pending connection is dropped', async () => {
    const { a, b } = await pair();
    b._relayMsg.onSignal = () => {};
    await expect(a.connectTo(b.id, { timeout: 150 })).rejects.toMatchObject({ code: 'TIMEOUT' });
    expect(created.filter((p) => p.initiator).every((p) => p.destroyed)).toBe(true);
    expect(a._relayConnect.attempts.size).toBe(0);
  });

  test('abort signal rejects with ABORTED; one waiter leaving keeps the others', async () => {
    const { a, b } = await pair();
    b._relayMsg.onSignal = () => {};
    const ac = new AbortController();
    const aborted = a.connectTo(b.id, { signal: ac.signal, timeout: Infinity });
    const other = a.connectTo(b.id, { timeout: 300 });
    ac.abort();
    await expect(aborted).rejects.toMatchObject({ code: 'ABORTED' });
    expect(a._relayConnect.attempts.size).toBe(1);
    await expect(other).rejects.toMatchObject({ code: 'TIMEOUT' });
    const pre = new AbortController();
    pre.abort();
    await expect(a.connectTo(b.id, { signal: pre.signal })).rejects.toMatchObject({ code: 'ABORTED' });
  });

  test('pause() fails the pending attempts with PEER_CLOSED', async () => {
    const { a, b } = await pair();
    b._relayMsg.onSignal = () => {};
    const p = a.connectTo(b.id, { timeout: Infinity });
    await sleep(20);
    a.pause();
    await expect(p).rejects.toMatchObject({ code: 'PEER_CLOSED' });
    await expect(a.connectTo(b.id)).rejects.toMatchObject({ code: 'PEER_CLOSED' });
  });

  test('argument and state errors', async () => {
    const { s, a } = await pair();
    await expect(a.connectTo('xyz')).rejects.toThrow(TypeError);
    await expect(a.connectTo(a.id)).rejects.toThrow(TypeError);
    await expect(a.connectTo('ab'.repeat(20), { timeout: 0 })).rejects.toThrow(RangeError);
    const offline = relayCore(s);
    await expect(offline.connectTo('ab'.repeat(20))).rejects.toMatchObject({ code: 'RELAY_FAILED' });
    const noRelay = new PeerlinkCore({ identifier: 'x', env: 'node', cryptoAdapter });
    cores.push(noRelay);
    await expect(noRelay.connectTo('ab'.repeat(20))).rejects.toMatchObject({ code: 'RELAY_FAILED' });
  });

  test('a HELLO that declares another id than the relay reported is refused', async () => {
    const { a, b } = await pair();
    const realId = b.id;
    // B responde pelo relay como realId, mas declara outro id no HELLO.
    const sendSignal = b._relayMsg.sendSignal.bind(b._relayMsg);
    b._relayMsg.sendSignal = async (to, payload) => {
      await sendSignal(to, payload);
      if (payload.k === 'answer') b.id = 'cd'.repeat(20);
    };
    await expect(a.connectTo(realId, { timeout: 3000 })).rejects.toMatchObject({ code: 'AUTH_FAILED' });
    expect(a.peers.size).toBe(0);
  });

  test('a wrong secret fails the handshake', async () => {
    const s = await startRelayServer();
    servers.push(s);
    const a = relayCore(s, { secret: SECRET });
    const b = relayCore(s, { secret: SECRET });
    await Promise.all([a.start(), b.start()]);
    // Mesmo relay e mesma sala, mas a prova HMAC de B usa outro segredo.
    b.opts.secret = 'outro';
    await expect(a.connectTo(b.id)).rejects.toMatchObject({ code: expect.stringMatching(/AUTH_FAILED|PEER_CLOSED/) });
    expect(a.peers.size).toBe(0);
  });

  test('closing the connection works as usual and connectTo can reconnect', async () => {
    const { a, b } = await pair();
    const peer = await a.connectTo(b.id);
    const closed = new Promise((r) => a.on('peerclose', (p, reason) => r(reason)));
    peer.close();
    expect(await closed).toBe('local');
    await until(() => b.peers.size === 0);
    const again = await a.connectTo(b.id);
    expect(again).not.toBe(peer);
    expect(again.source).toBe('relay');
  });

  test('too many inbound connections in handshake: new offers are rejected', async () => {
    const { a, b } = await pair();
    // Faz B segurar as conexões no handshake: as respostas nunca conectam.
    const { MAX_PENDING_INBOUND } = await import('../src/core/relayConnect.js');
    for (let i = 0; i < MAX_PENDING_INBOUND; i++) b._relayConnect.pendingInbound.add({});
    await expect(a.connectTo(b.id)).rejects.toMatchObject({ code: 'REJECTED' });
  });
});

describe('against servidor/relay.js', () => {
  const production = async (opts) => {
    const s = await createRelayServer({ port: 0, host: '127.0.0.1', heartbeatMs: 0, ...opts });
    servers.push(s);
    return s;
  };

  test('20 people joining a voice channel at once all connect to each other', async () => {
    const s = await production();
    const all = Array.from({ length: 20 }, () => relayCore(s, { secret: SECRET }));
    await Promise.all(all.map((c) => c.start()));
    await Promise.all(all.flatMap((a) => all.filter((b) => b !== a).map((b) => a.connectTo(b.id))));
    await until(() => all.every((c) => c.peers.size === 19));
    expect(s.stats().limited).toBe(0);
  }, 40000);

  test('a signal refused by the limit is sent again', async () => {
    const s = await production({ limits: { signal: { rate: 10, burst: 1 } } });
    const a = relayCore(s);
    const others = [relayCore(s), relayCore(s), relayCore(s)];
    await Promise.all([a, ...others].map((c) => c.start()));
    a._relayMsg.pacer.reset({ signal: [1000, 1000] }); // sem ritmo no cliente: o servidor recusa
    await Promise.all(others.map((o) => a.connectTo(o.id, { timeout: 5000 })));
    expect(s.stats().limited).toBeGreaterThan(0);
    expect(a.peers.size).toBe(3);
  }, 15000);
});
