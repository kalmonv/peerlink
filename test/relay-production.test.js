import http from 'node:http';
import { test, expect, vi, afterEach, describe } from 'vitest';
import { WebSocket } from 'ws';
import PeerlinkCore from '../src/core/Peerlink.js';
import { createNodeCryptoAdapter } from '../src/nodeCrypto.js';
import { FRAME, encodeClientFrame, decodeServerFrame } from '../src/core/relayFrames.js';
import { createRelayServer, CLOSE } from '../servidor/relay.js';

// O que só o servidor de produção (servidor/relay.js) tem: limites de
// frequência, backpressure, origens e saída limpa; e a lib de verdade contra ele.
// O protocolo em si é testado em relay-server.test.js, contra os dois servidores.

const createTrackerClient = vi.fn();
vi.mock('../src/core/tracker.js', () => ({ createTrackerClient: (...args) => createTrackerClient(...args) }));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ROOM = 'a1'.repeat(20);
const id = (c) => c.repeat(40);
const T1 = 'b2'.repeat(16);

const servers = [];
const sockets = [];
const cores = [];
afterEach(async () => {
  for (const c of cores.splice(0)) c.destroy();
  for (const ws of sockets.splice(0)) ws.terminate();
  for (const s of servers.splice(0)) await s.close();
});

const start = async (opts = {}) => {
  const s = await createRelayServer({ port: 0, host: '127.0.0.1', heartbeatMs: 0, ...opts });
  servers.push(s);
  return s;
};

function connect(url, wsOpts) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, wsOpts);
    sockets.push(ws);
    const inbox = [];
    const waiters = [];
    ws.on('message', (data, isBinary) => {
      const msg = isBinary ? { binary: true, ...decodeServerFrame(new Uint8Array(data)) } : JSON.parse(data.toString());
      const i = waiters.findIndex((w) => w.pred(msg));
      if (i >= 0) waiters.splice(i, 1)[0].resolve(msg);
      else inbox.push(msg);
    });
    const closed = new Promise((r) => ws.on('close', (code) => r(code)));
    ws.once('error', reject);
    ws.once('open', () => resolve({
      ws,
      inbox,
      closed,
      json: (o) => ws.send(JSON.stringify(o)),
      bin: (f) => ws.send(encodeClientFrame(f)),
      next(pred = () => true, ms = 1000) {
        const i = inbox.findIndex(pred);
        if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
        return new Promise((res, rej) => {
          const w = { pred, resolve: (m) => { clearTimeout(t); res(m); } };
          const t = setTimeout(() => { waiters.splice(waiters.indexOf(w), 1); rej(new Error('timeout')); }, ms);
          waiters.push(w);
        });
      }
    }));
  });
}

const joined = async (s, peerId, room = ROOM) => {
  const c = await connect(s.url);
  c.json({ type: 'join', v: 1, room, peerId, token: 't-' + peerId });
  await c.next((m) => m.type === 'joined');
  return c;
};

const isErro = (motivo) => (m) => m.type === 'erro' && m.motivo === motivo;
const isPub = (m) => m.binary && m.type === FRAME.PUB;

describe('rate limits', () => {
  test('pub over the burst is "limite"; insisting closes the socket', async () => {
    const s = await start({
      limits: { pub: { rate: 0.001, burst: 3 } },
      strikes: { rate: 0.001, burst: 2 }
    });
    const a = await joined(s, id('1'));
    const b = await joined(s, id('2'));
    for (let i = 0; i < 3; i++) a.bin({ type: FRAME.PUB, topic: '', data: Uint8Array.of(i) });
    for (let i = 0; i < 3; i++) expect((await b.next(isPub)).data).toEqual(Uint8Array.of(i));

    a.bin({ type: FRAME.PUB, topic: '', data: Uint8Array.of(9) });
    expect(await a.next(isErro('limite'))).toMatchObject({ ref: 'pub' });
    a.bin({ type: FRAME.PUB, topic: '', data: Uint8Array.of(9) });
    expect(await a.next(isErro('limite'))).toMatchObject({ ref: 'pub' });
    a.bin({ type: FRAME.PUB, topic: '', data: Uint8Array.of(9) });
    expect(await a.closed).toBe(CLOSE.LIMITE);
    // Nada do excesso chegou.
    await sleep(50);
    expect(b.inbox.filter(isPub)).toHaveLength(0);
    expect(s.stats().limited).toBe(3);
  });

  test('the bucket refills over time', async () => {
    let t = 1_000_000;
    const s = await start({ now: () => t, limits: { pub: { rate: 1, burst: 1 } } });
    const a = await joined(s, id('1'));
    const b = await joined(s, id('2'));
    a.bin({ type: FRAME.PUB, topic: '', data: Uint8Array.of(1) });
    await b.next(isPub);
    a.bin({ type: FRAME.PUB, topic: '', data: Uint8Array.of(2) });
    await a.next(isErro('limite'));
    t += 1000;
    a.bin({ type: FRAME.PUB, topic: '', data: Uint8Array.of(3) });
    expect((await b.next(isPub)).data).toEqual(Uint8Array.of(3));
  });

  test('signal has a burst of 40 by default; the error says who it was for and how long to wait', async () => {
    const s = await start();
    const a = await joined(s, id('1'));
    const b = await joined(s, id('2'));
    for (let i = 0; i < 40; i++) a.bin({ type: FRAME.SIGNAL, to: id('2'), data: Uint8Array.of(i) });
    for (let i = 0; i < 40; i++) await b.next((m) => m.binary && m.type === FRAME.SIGNAL);
    a.bin({ type: FRAME.SIGNAL, to: id('2'), data: Uint8Array.of(40) });
    const e = await a.next(isErro('limite'));
    expect(e).toMatchObject({ ref: 'signal', to: id('2') });
    expect(e.wait).toBeGreaterThan(0);
    expect(e.wait).toBeLessThanOrEqual(500);
  });

  test('join is limited per socket', async () => {
    const s = await start({ limits: { join: { rate: 0.001, burst: 2 } } });
    const a = await connect(s.url);
    for (const room of ['c1', 'c2']) {
      a.json({ type: 'join', v: 1, room: room.repeat(20), peerId: id('1'), token: 't' });
      await a.next((m) => m.type === 'joined');
    }
    a.json({ type: 'join', v: 1, room: 'c3'.repeat(20), peerId: id('1'), token: 't' });
    expect(await a.next(isErro('limite'))).toMatchObject({ ref: 'join' });
    // Continua na sala anterior.
    expect(s.rooms.has('c2'.repeat(20))).toBe(true);
  });

  test('control messages (ping, sub) are limited too', async () => {
    const s = await start({ limits: { control: { rate: 0.001, burst: 2 } } });
    const a = await connect(s.url);
    a.json({ type: 'ping' });
    a.json({ type: 'ping' });
    a.json({ type: 'ping' });
    await a.next((m) => m.type === 'pong');
    await a.next((m) => m.type === 'pong');
    expect(await a.next(isErro('limite'))).toMatchObject({ ref: 'ping' });
  });
});

describe('byte limits', () => {
  const pub = (n) => ({ type: FRAME.PUB, topic: '', data: new Uint8Array(n) });

  test('received bytes are limited, whatever the number of messages', async () => {
    const s = await start({ limits: { bytes: { rate: 0.001, burst: 2000 } } });
    const a = await joined(s, id('1'));
    const b = await joined(s, id('2'));
    a.bin(pub(1500));
    await b.next(isPub);
    a.bin(pub(1500));
    expect(await a.next(isErro('limite'))).toMatchObject({ ref: 'pub' });
    a.bin(pub(100)); // o recusado não gastou o balde
    await b.next(isPub);
  });

  test('fan-out counts bytes times receivers', async () => {
    const s = await start({ limits: { fanout: { rate: 0.001, burst: 3000 } } });
    const a = await joined(s, id('1'));
    const b = await joined(s, id('2'));
    a.bin(pub(900)); // 1 destinatário
    await b.next(isPub);
    await joined(s, id('3'));
    await joined(s, id('4'));
    a.bin(pub(900)); // 3 destinatários
    expect(await a.next(isErro('limite'))).toMatchObject({ ref: 'pub' });
  });
});

describe('limits per IP', () => {
  const via = (ip) => ({ headers: { 'x-forwarded-for': ip } });

  test('open connections; closing one frees its place', async () => {
    const s = await start({ maxConnectionsPerIp: 2 });
    const a = await connect(s.url);
    await connect(s.url);
    await expect(connect(s.url)).rejects.toThrow(/429/);
    expect(s.stats().refused).toBe(1);
    a.ws.close();
    await a.closed;
    await sleep(20);
    await connect(s.url);
  });

  test('rate of new connections, even if each one closes', async () => {
    const s = await start({ connectRate: { rate: 0.001, burst: 2 } });
    for (let i = 0; i < 2; i++) (await connect(s.url)).ws.close();
    await sleep(20);
    await expect(connect(s.url)).rejects.toThrow(/429/);
  });

  test('the forwarded address only counts coming from a trusted proxy', async () => {
    const trusted = await start({ maxConnectionsPerIp: 1, trustedProxies: ['127.0.0.0/8'] });
    await connect(trusted.url, via('203.0.113.1'));
    await connect(trusted.url, via('203.0.113.2'));
    // O cliente pode inventar o começo da lista, não o último valor.
    await expect(connect(trusted.url, via('9.9.9.9, 203.0.113.1'))).rejects.toThrow(/429/);

    const direct = await start({ maxConnectionsPerIp: 1 });
    await connect(direct.url, via('203.0.113.1'));
    await expect(connect(direct.url, via('203.0.113.2'))).rejects.toThrow(/429/);
  });

  test('IPv6 counts by /64', async () => {
    const s = await start({ maxConnectionsPerIp: 1, trustedProxies: ['127.0.0.1'] });
    await connect(s.url, via('2001:db8:0:1::1'));
    await expect(connect(s.url, via('2001:0db8::1:ffff:0:0:2'))).rejects.toThrow(/429/);
    await connect(s.url, via('2001:db8:0:2::1'));
  });

  test('total connections', async () => {
    const s = await start({ maxConnections: 1 });
    await connect(s.url);
    await expect(connect(s.url)).rejects.toThrow(/503/);
  });

  test('a socket that never joins is closed', async () => {
    const s = await start({ heartbeatMs: 20, roomlessMs: 60 });
    const idle = await connect(s.url);
    const member = await joined(s, id('1'));
    expect(await idle.closed).toBe(CLOSE.SEM_SALA);
    expect(member.ws.readyState).toBe(WebSocket.OPEN);
  });
});

describe('presence', () => {
  test('changes are grouped, and a quick reconnect is not announced as a leave', async () => {
    const s = await start({ presenceDelayMs: 100 });
    const w = await connect(s.url);
    w.json({ type: 'join', v: 1, room: ROOM, peerId: id('f'), token: 't', presence: true });
    await w.next((m) => m.type === 'presence' && m.full);
    const a = await joined(s, id('1'));
    await joined(s, id('2'));
    const m = await w.next((x) => x.type === 'presence' && x.in.includes(id('1')));
    expect(m.in).toContain(id('2'));
    a.ws.close();
    await a.closed;
    await joined(s, id('1'));
    await sleep(200);
    expect(w.inbox.filter((x) => x.type === 'presence' && x.out.length)).toEqual([]);
  });

  test('who lost an update because of a full queue gets the whole list later', async () => {
    const s = await start({ presenceDelayMs: 10 });
    const w = await connect(s.url);
    w.json({ type: 'join', v: 1, room: ROOM, peerId: id('f'), token: 't', presence: true });
    await w.next((m) => m.type === 'presence' && m.full);
    const sock = s.rooms.get(ROOM).peers.get(id('f'));
    Object.defineProperty(sock, 'bufferedAmount', { configurable: true, get: () => 300 * 1024 });
    await joined(s, id('1'));
    await sleep(100);
    expect(w.inbox.filter((m) => m.type === 'presence')).toEqual([]);
    delete sock.bufferedAmount;
    expect(await w.next((m) => m.type === 'presence', 3000)).toEqual({ type: 'presence', full: true, peers: [id('1')] });
  });
});

describe('backpressure', () => {
  test('a slow reader gets messages dropped, then closed if its queue does not drain; the room goes on', async () => {
    const s = await start({
      limits: { pub: { rate: 1e6, burst: 1e6 }, bytes: { rate: 1e12, burst: 1e12 }, fanout: { rate: 1e12, burst: 1e12 } },
      backpressure: { drop: 64 * 1024, close: 64 * 1024 * 1024, closeAfterMs: 300 }
    });
    const a = await joined(s, id('1'));
    const slow = await joined(s, id('2'));
    const fast = await joined(s, id('3'));
    // O leitor lento para de ler o TCP: a fila dele cresce no servidor.
    slow.ws._socket.pause();
    let fastGot = 0;
    fast.ws.on('message', (d, bin) => { if (bin) fastGot++; });

    const chunk = new Uint8Array(15 * 1024);
    let closeCode = null;
    slow.closed.then((c) => { closeCode = c; });
    let sent = 0;
    const end = Date.now() + 15000;
    while (s.stats().closedSlow === 0 && Date.now() < end) {
      for (let i = 0; i < 20; i++, sent++) a.bin({ type: FRAME.PUB, topic: '', data: chunk });
      await sleep(5);
    }
    expect(s.stats().dropped).toBeGreaterThan(0);
    expect(s.stats().closedSlow).toBe(1);
    // O servidor fechou o lento com 4009 (ou o derrubou); quem lê continua recebendo.
    slow.ws._socket.resume();
    await slow.closed;
    expect([CLOSE.BACKPRESSURE, 1006]).toContain(closeCode);
    await sleep(100);
    expect(fastGot).toBeGreaterThan(0);
    const before = fastGot;
    a.bin({ type: FRAME.PUB, topic: '', data: Uint8Array.of(1) });
    await sleep(100);
    expect(fastGot).toBe(before + 1);
  }, 30000);
});

test('a reader that was slow for a moment and drained stays connected', async () => {
  const s = await start({
    limits: { pub: { rate: 1e6, burst: 1e6 }, bytes: { rate: 1e12, burst: 1e12 }, fanout: { rate: 1e12, burst: 1e12 } },
    backpressure: { drop: 64 * 1024, close: 64 * 1024 * 1024, closeAfterMs: 3000 }
  });
  const a = await joined(s, id('1'));
  const slow = await joined(s, id('2'));
  slow.ws._socket.pause();
  const chunk = new Uint8Array(15 * 1024);
  const end = Date.now() + 10000;
  while (s.stats().dropped === 0 && Date.now() < end) {
    for (let i = 0; i < 20; i++) a.bin({ type: FRAME.PUB, topic: '', data: chunk });
    await sleep(5);
  }
  expect(s.stats().dropped).toBeGreaterThan(0);
  slow.ws._socket.resume();
  await sleep(500);
  slow.inbox.length = 0;
  a.bin({ type: FRAME.PUB, topic: '', data: Uint8Array.of(42) });
  expect((await slow.next(isPub)).data).toEqual(Uint8Array.of(42));
  await sleep(3200);
  a.bin({ type: FRAME.PUB, topic: '', data: Uint8Array.of(43) });
  expect((await slow.next(isPub)).data).toEqual(Uint8Array.of(43));
  expect(s.stats().closedSlow).toBe(0);
}, 30000);

describe('origins', () => {
  test('only listed browser origins connect; clients without Origin pass', async () => {
    const s = await start({ origins: ['https://app.example'] });
    await expect(connect(s.url, { origin: 'https://evil.example' })).rejects.toThrow(/401/);
    const ok = await connect(s.url, { origin: 'https://app.example' });
    const node = await connect(s.url);
    ok.json({ type: 'ping' });
    node.json({ type: 'ping' });
    await ok.next((m) => m.type === 'pong');
    await node.next((m) => m.type === 'pong');
  });
});

test('close() tells clients with 1001 (they reconnect)', async () => {
  const s = await createRelayServer({ port: 0, host: '127.0.0.1', heartbeatMs: 0 });
  const a = await joined(s, id('1'));
  await s.close();
  expect(await a.closed).toBe(1001);
});

test('runs on an existing HTTP server, which keeps serving requests', async () => {
  const server = http.createServer((req, res) => res.end('ok'));
  const starting = createRelayServer({ server, heartbeatMs: 0 });
  server.listen(0, '127.0.0.1');
  const s = await starting;
  expect(s.port).toBe(server.address().port);
  const a = await joined(s, id('1'));
  const b = await joined(s, id('2'));
  a.bin({ type: FRAME.PUB, topic: '', data: Uint8Array.of(7) });
  await b.next(isPub);
  expect(await (await fetch(s.url.replace('ws:', 'http:'))).text()).toBe('ok');
  await s.close();
  expect(await a.closed).toBe(1001);
  await new Promise((r) => server.close(r));
});

test('stats count rooms, peers and traffic', async () => {
  const s = await start();
  const a = await joined(s, id('1'));
  const b = await joined(s, id('2'));
  await joined(s, id('3'), 'd4'.repeat(20));
  a.bin({ type: FRAME.PUB, topic: '', data: Uint8Array.of(1) });
  await b.next(isPub);
  expect(s.stats()).toMatchObject({ rooms: 2, peers: 3, connections: 3 });
  expect(s.stats().messagesOut).toBeGreaterThanOrEqual(4); // 3 joined + 1 pub
});

test('pub to a topic the sender does not subscribe reaches the subscribers', async () => {
  const s = await start();
  const a = await joined(s, id('1'));
  const b = await joined(s, id('2'));
  b.json({ type: 'sub', topics: [T1] });
  await sleep(30);
  a.bin({ type: FRAME.PUB, topic: T1, data: Uint8Array.of(7) });
  expect(await b.next(isPub)).toMatchObject({ topic: T1, from: id('1') });
});

describe('Peerlink against the production server', () => {
  const nodeCrypto = createNodeCryptoAdapter();
  const until = async (cond, ms = 3000) => {
    const end = Date.now() + ms;
    while (!cond()) {
      if (Date.now() > end) throw new Error('condition not met in time');
      await sleep(10);
    }
  };
  const core = (s, secret, relay) => {
    const c = new PeerlinkCore({
      identifier: 'sala-prod',
      secret,
      env: 'node',
      cryptoAdapter: nodeCrypto,
      relay: { urls: [s.url], reconnect: { min: 50, max: 200 }, ...relay }
    });
    c.on('error', () => {});
    c.got = { broadcast: [], direct: [], warnings: [] };
    c.on('broadcast', (m) => c.got.broadcast.push(m));
    c.on('direct', (m) => c.got.direct.push(m));
    c.on('relaywarning', (e) => c.got.warnings.push(e));
    cores.push(c);
    return c;
  };

  for (const secret of [undefined, 'segredo']) {
    test(`broadcast, topics, sendTo and UNREACHABLE (${secret ? 'with' : 'without'} secret)`, async () => {
      const s = await start();
      const [a, b, c] = [core(s, secret), core(s, secret), core(s, secret)];
      await Promise.all([a.start(), b.start(), c.start()]);
      expect(a.relayConnected && b.relayConnected && c.relayConnected).toBe(true);

      await a.broadcast({ oi: 'sala' });
      await until(() => b.got.broadcast.length === 1 && c.got.broadcast.length === 1);
      expect(b.got.broadcast[0]).toMatchObject({ from: a.id, topic: '', data: { oi: 'sala' } });

      b.subscribe('canal');
      await sleep(50);
      await a.broadcast('só canal', { topic: 'canal' });
      await until(() => b.got.broadcast.length === 2);
      expect(b.got.broadcast[1]).toMatchObject({ topic: 'canal', data: 'só canal' });
      await sleep(50);
      expect(c.got.broadcast).toHaveLength(1);

      await a.sendTo(c.id, new Uint8Array([1, 2, 3]));
      await until(() => c.got.direct.length === 1);
      expect(c.got.direct[0]).toMatchObject({ from: a.id, data: new Uint8Array([1, 2, 3]) });

      await a.sendTo('f'.repeat(40), 'ninguém');
      await until(() => a.got.warnings.some((e) => e.code === 'UNREACHABLE'));
    });
  }

  test('a burst over the limit is spaced by the client: nothing is lost', async () => {
    const s = await start({ limits: { pub: { rate: 100, burst: 20 } } });
    const a = core(s);
    const b = core(s);
    await Promise.all([a.start(), b.start()]);
    await Promise.all(Array.from({ length: 100 }, (_, i) => a.broadcast(i)));
    await until(() => b.got.broadcast.length === 100);
    expect(b.got.broadcast.map((m) => m.data)).toEqual(Array.from({ length: 100 }, (_, i) => i));
    expect(s.stats().limited).toBe(0);
  }, 15000);

  test('relay.presence: relayPeers, relayjoin and relayleave', async () => {
    const s = await start({ presenceDelayMs: 10 });
    const a = core(s, undefined, { presence: true });
    const log = [];
    a.on('relayjoin', (p) => log.push(['in', p]));
    a.on('relayleave', (p) => log.push(['out', p]));
    const b = core(s);
    await b.start();
    await a.start();
    await until(() => a.relayPeers.has(b.id));
    const c = core(s);
    await c.start();
    await until(() => a.relayPeers.size === 2);
    c.pause();
    await until(() => a.relayPeers.size === 1);
    expect(log).toEqual([['in', b.id], ['in', c.id], ['out', c.id]]);
    expect(b.relayPeers.size).toBe(0);
    a.pause();
    expect(a.relayPeers.size).toBe(0);
  });

  test('reconnects after the server restarts on the same port, and topics come back', async () => {
    const s1 = await createRelayServer({ port: 0, host: '127.0.0.1', heartbeatMs: 0 });
    const port = s1.port;
    const a = core(s1);
    const b = core(s1);
    await Promise.all([a.start(), b.start()]);
    b.subscribe('canal');
    await sleep(50);
    await s1.close(1001);
    await until(() => !a.relayConnected && !b.relayConnected);

    const s2 = await start({ port });
    await until(() => a.relayConnected && b.relayConnected, 5000);
    await sleep(50);
    await a.broadcast('de volta', { topic: 'canal' });
    await until(() => b.got.broadcast.some((m) => m.data === 'de volta'));
    expect(s2.stats().peers).toBe(2);
  });
});
