import { test, expect } from 'vitest';
import { createCore, connectPair } from './helpers/fake-peer.js';
import { TYPES } from '../src/core/protocol.js';

// Heartbeat enxuto: só o árbitro faz PING periódico, pulado com tráfego nos
// dois sentidos; o outro lado só pinga como reserva ou para medir a latência.

const LOW = '1'.repeat(40);  // árbitro (menor id)
const HIGH = 'f'.repeat(40);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const countPings = (raw) => {
  const c = { n: 0 };
  const orig = raw.send.bind(raw);
  raw.send = (buf) => { if (buf[0] === TYPES.PING) c.n++; return orig(buf); };
  return c;
};

const pair = async (opts) => {
  const a = createCore(LOW, opts);
  const b = createCore(HIGH, opts);
  const link = await connectPair(a, b);
  const closed = [];
  a.on('peerclose', () => closed.push('a'));
  b.on('peerclose', () => closed.push('b'));
  return { a, b, closed, ...link };
};

test('idle: only the arbiter pings every interval; the other side measures latency once', async () => {
  const { a, b, closed, handleA, handleB, rawA, rawB } = await pair({ heartbeatInterval: 100, heartbeatTimeout: 300 });
  expect(handleA.isArbiter).toBe(true);
  const pingsA = countPings(rawA);
  const pingsB = countPings(rawB);
  await sleep(1500); // ~15 ticks
  expect(pingsA.n).toBeGreaterThanOrEqual(11);
  expect(pingsB.n).toBeLessThanOrEqual(2); // só a medição inicial da latência
  expect(handleA.latency).toBeGreaterThanOrEqual(0);
  expect(handleB._lastPong).toBeGreaterThan(-Infinity); // o lado não árbitro também mediu
  expect(closed).toEqual([]);
  a.destroy(); b.destroy();
});

test('with traffic in both directions the arbiter skips its PINGs and nobody times out', async () => {
  const { a, b, closed, handleA, rawA } = await pair({ heartbeatInterval: 100, heartbeatTimeout: 300 });
  await sleep(150); // passa a medição inicial
  const pingsA = countPings(rawA);
  const t0 = Date.now();
  let sent = 0;
  while (Date.now() - t0 < 1500) {
    await a.send(handleA, 'x'.repeat(200)); // vai a mensagem, volta o ACK
    sent++;
    await sleep(5);
  }
  expect(sent).toBeGreaterThan(50);
  expect(pingsA.n).toBeLessThanOrEqual(2); // ~15 ticks, quase todos pulados
  expect(closed).toEqual([]);
  a.destroy(); b.destroy();
});

test('one-way traffic does not count: the arbiter keeps pinging', async () => {
  const { a, b, closed, handleA, rawA, rawB } = await pair({ heartbeatInterval: 100, heartbeatTimeout: 300 });
  await sleep(150);
  const pingsA = countPings(rawA);
  // B recebe mensagens de A, mas o ACK de volta é descartado na saída de B
  // (só passam PING/PONG): A só envia, não recebe tráfego.
  const origB = rawB.send.bind(rawB);
  rawB.send = (buf) => (buf[0] === TYPES.PONG || buf[0] === TYPES.PING ? origB(buf) : undefined);
  for (let i = 0; i < 100; i++) {
    a.send(handleA, 'y').catch(() => {});
    await sleep(15);
  }
  expect(pingsA.n).toBeGreaterThanOrEqual(8);
  expect(closed).toEqual([]);
  a.destroy(); b.destroy();
});

test('the non-arbiter pings as a fallback when it hears nothing for 1.5 intervals', async () => {
  const { a, b, closed, handleA, rawB } = await pair({ heartbeatInterval: 100, heartbeatTimeout: 300 });
  await sleep(150);
  handleA._shouldPing = () => false; // árbitro que não pinga
  const pingsB = countPings(rawB);
  await sleep(1500);
  expect(pingsB.n).toBeGreaterThanOrEqual(6);
  expect(closed).toEqual([]); // os PINGs de B e os PONGs de A mantêm os dois vivos
  a.destroy(); b.destroy();
});

test('a timeout shorter than 3 intervals keeps the old behavior (both sides ping every tick)', async () => {
  const { a, b, rawA, rawB } = await pair({ heartbeatInterval: 100, heartbeatTimeout: 250 });
  const pingsA = countPings(rawA);
  const pingsB = countPings(rawB);
  await sleep(1500);
  expect(pingsA.n).toBeGreaterThanOrEqual(10);
  expect(pingsB.n).toBeGreaterThanOrEqual(10);
  a.destroy(); b.destroy();
});

test('a dead peer is still detected by both sides', async () => {
  const { a, b, closed, rawA, rawB } = await pair({ heartbeatInterval: 100, heartbeatTimeout: 300 });
  rawA.send = () => {};
  rawB.send = () => {};
  await sleep(800);
  expect(closed.sort()).toEqual(['a', 'b']);
  a.destroy(); b.destroy();
});
