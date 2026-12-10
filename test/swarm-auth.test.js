import { test, expect, vi } from 'vitest';
import crypto from 'node:crypto';
import { createCore, FakeSimplePeer } from './helpers/fake-peer.js';
import PeerHandle from '../src/core/PeerHandle.js';
import PeerlinkCore from '../src/core/Peerlink.js';

// Fase 2 do modo direto: a conexão se autentica com o segredo do swarm por
// onde chegou; opção `id`; peer.source.

const LOW = '1'.repeat(40);
const HIGH = 'f'.repeat(40);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const cryptoAdapter = {
  sha1: async (s) => crypto.createHash('sha1').update(s).digest('hex'),
  randomBytes: (n) => new Uint8Array(crypto.randomBytes(n)),
  hmacSha256: async (k, m) => crypto.createHmac('sha256', k).update(m).digest('hex'),
};

// Swarm mínimo: o PeerHandle só lê mode e secret.
const swarm = (mode, secret) => ({ mode, secret });

// Link entre dois cores com o swarm de cada ponta.
const link = (coreA, swarmA, coreB, swarmB) => {
  const a = new FakeSimplePeer();
  const b = new FakeSimplePeer();
  a.remote = b;
  b.remote = a;
  return { handleA: new PeerHandle(coreA, a, swarmA), handleB: new PeerHandle(coreB, b, swarmB) };
};

const track = (core) => {
  const ev = { connects: 0, errors: [] };
  core.on('peerconnect', () => ev.connects++);
  core.on('error', (e) => ev.errors.push(e.code));
  return ev;
};

test('a connection authenticates with the secret of the swarm it came through', async () => {
  // Nenhum dos cores tem opts.secret: o segredo vem só do swarm.
  const a = createCore(LOW, { cryptoAdapter });
  const b = createCore(HIGH, { cryptoAdapter });
  const evA = track(a);
  const evB = track(b);
  const { handleA, handleB } = link(a, swarm('dial', 'contato-x'), b, swarm('listen', 'contato-x'));
  await sleep(50);
  expect([evA.connects, evB.connects]).toEqual([1, 1]);
  expect(handleA.authenticated && handleB.authenticated).toBe(true);
  expect([handleA.source, handleB.source]).toEqual(['dial', 'listen']);
  expect([...evA.errors, ...evB.errors]).toEqual([]);
  a.destroy(); b.destroy();
});

test('different swarm secrets: AUTH_FAILED, never connected', async () => {
  const a = createCore(LOW, { cryptoAdapter });
  const b = createCore(HIGH, { cryptoAdapter });
  const evA = track(a);
  const evB = track(b);
  link(a, swarm('dial', 'segredo-1'), b, swarm('listen', 'segredo-2'));
  // Espera pela falha em vez de um tempo fixo (a suíte cheia pode atrasar o handshake).
  await vi.waitFor(() => expect([...evA.errors, ...evB.errors]).toContain('AUTH_FAILED'), { timeout: 2000 });
  expect([evA.connects, evB.connects]).toEqual([0, 0]);
  a.destroy(); b.destroy();
});

test('a swarm secret on one side only: AUTH_FAILED on both', async () => {
  const a = createCore(LOW, { cryptoAdapter });
  const b = createCore(HIGH, { cryptoAdapter });
  const evA = track(a);
  const evB = track(b);
  link(a, swarm('dial', 'segredo'), b, swarm('listen', null));
  await sleep(50);
  expect([evA.connects, evB.connects]).toEqual([0, 0]);
  expect(evA.errors).toContain('AUTH_FAILED');
  expect(evB.errors).toContain('AUTH_FAILED');
  a.destroy(); b.destroy();
});

test('the swarm secret wins over opts.secret (a direct connection does not use the room secret)', async () => {
  const a = createCore(LOW, { cryptoAdapter, secret: 'sala-a' });
  const b = createCore(HIGH, { cryptoAdapter, secret: 'sala-b' });
  const evA = track(a);
  const evB = track(b);
  link(a, swarm('dial', 'contato'), b, swarm('listen', 'contato'));
  await sleep(50);
  expect([evA.connects, evB.connects]).toEqual([1, 1]);
  a.destroy(); b.destroy();
});

test('without a swarm (room), the room secret is read from opts.secret at handshake time', async () => {
  const a = createCore(LOW, { cryptoAdapter, secret: 'x' });
  const b = createCore(HIGH, { cryptoAdapter, secret: 'x' });
  const { handleA, handleB } = link(a, null, b, null);
  expect(handleA._swarm).toBe(a._room);
  expect([handleA.source, handleB.source]).toEqual(['room', 'room']);
  await sleep(50);
  expect(handleA.authenticated && handleB.authenticated).toBe(true);
  a.destroy(); b.destroy();
});

test('the room swarm secret follows opts.secret', () => {
  const a = createCore(LOW, { cryptoAdapter, secret: 'um' });
  expect(a._room.secret).toBe('um');
  a.opts.secret = 'dois';
  expect(a._room.secret).toBe('dois');
  a.opts.secret = undefined;
  expect(a._room.secret).toBe(null);
  a.destroy();
});

test('id option: fixed instance id (lowercased), validated; random by default', () => {
  const fixed = 'AB'.repeat(20);
  const p = new PeerlinkCore({ identifier: 'x', env: 'node', cryptoAdapter, id: fixed });
  expect(p.id).toBe('ab'.repeat(20));
  const r1 = new PeerlinkCore({ identifier: 'x', env: 'node', cryptoAdapter });
  const r2 = new PeerlinkCore({ identifier: 'x', env: 'node', cryptoAdapter });
  expect(r1.id).toMatch(/^[0-9a-f]{40}$/);
  expect(r1.id).not.toBe(r2.id);
  for (const bad of ['', 'ab', 'g'.repeat(40), 'a'.repeat(41), 123]) {
    expect(() => new PeerlinkCore({ identifier: 'x', env: 'node', cryptoAdapter, id: bad })).toThrow(TypeError);
  }
  [p, r1, r2].forEach((x) => x.destroy());
});

test('the fixed id is the tracker peerId and the HELLO id', async () => {
  vi.resetModules();
  const calls = [];
  vi.doMock('../src/core/tracker.js', () => ({
    createTrackerClient: (core, infoHash, peerId, sw) => {
      calls.push({ peerId, mode: sw.mode });
      const c = { once() {}, on() {}, update() {}, stop() {}, destroy() {} };
      return c;
    }
  }));
  try {
    const { default: Core } = await import('../src/core/Peerlink.js');
    const id = 'c'.repeat(40);
    const p = new Core({ identifier: 'x', env: 'node', cryptoAdapter, id });
    await p.start();
    expect(calls).toEqual([{ peerId: id, mode: 'room' }]);
    p.destroy();
  } finally {
    vi.doUnmock('../src/core/tracker.js');
    vi.resetModules();
  }
});
