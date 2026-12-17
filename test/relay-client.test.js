import { test, expect, vi, beforeEach, afterEach, describe } from 'vitest';
import { WebSocket as WsWebSocket } from 'ws';
import PeerlinkCore from '../src/core/Peerlink.js';
import { createNodeCryptoAdapter } from '../src/nodeCrypto.js';
import { relayReconnectDelay, DEFAULT_RELAY } from '../src/core/relay.js';
import { deriveRelayRoom } from '../src/core/relayCrypto.js';
import { startRelayServer } from './helpers/relay-server.js';

// O tracker nunca pode ser usado para a sala quando há relay: só registra as chamadas.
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

const cores = [];
const servers = [];

const server = async (opts) => {
  const s = await startRelayServer(opts);
  servers.push(s);
  return s;
};

const relayCore = (urls, { relay = {}, ...opts } = {}) => {
  const core = new PeerlinkCore({
    identifier: 'sala-1',
    env: 'node',
    cryptoAdapter,
    relay: { urls, reconnect: { min: 50, max: 200 }, ...relay },
    ...opts
  });
  core.on('error', () => {});
  cores.push(core);
  return core;
};

// Registra os eventos do relay de uma instância.
const record = (core) => {
  const events = [];
  core.on('relayconnect', (url) => events.push(['connect', url]));
  core.on('relaydisconnect', (url) => events.push(['disconnect', url]));
  core.on('relaywarning', (err) => events.push(['warning', err.code, err.message]));
  return events;
};

// Porta livre: abre e fecha um servidor.
const freePort = async () => {
  const s = await startRelayServer();
  const { port } = s;
  await s.close();
  return port;
};

beforeEach(() => createTrackerClient.mockClear());
afterEach(async () => {
  for (const c of cores.splice(0)) c.destroy();
  for (const s of servers.splice(0)) await s.close();
});

describe('relayReconnectDelay', () => {
  test('first attempt after a drop is jittered between 0 and min', () => {
    expect(relayReconnectDelay(0, 1000, 30000, () => 0)).toBe(0);
    expect(relayReconnectDelay(0, 1000, 30000, () => 0.999)).toBeLessThanOrEqual(1000);
  });

  test('later attempts are between min and a cap that doubles up to max', () => {
    expect(relayReconnectDelay(1, 1000, 30000, () => 0)).toBe(1000);
    expect(relayReconnectDelay(1, 1000, 30000, () => 1)).toBe(2000);
    expect(relayReconnectDelay(3, 1000, 30000, () => 1)).toBe(8000);
    expect(relayReconnectDelay(50, 1000, 30000, () => 1)).toBe(30000);
    for (let i = 0; i < 100; i++) {
      const d = relayReconnectDelay(4, 1000, 30000);
      expect(d).toBeGreaterThanOrEqual(1000);
      expect(d).toBeLessThanOrEqual(16000);
    }
  });
});

describe('relay options', () => {
  const make = (relay, extra = {}) => new PeerlinkCore({ identifier: 'x', env: 'node', cryptoAdapter, relay, ...extra });

  test('defaults', () => {
    const core = make({ urls: ['wss://relay.example'] });
    expect(core.opts.relay).toEqual({ ...DEFAULT_RELAY, urls: ['wss://relay.example'], reconnect: { min: 1000, max: 30000 } });
    expect(core.opts.relay.fallback).toBe('none');
    expect(core.relayConnected).toBe(false);
  });

  test('without relay, nothing changes', () => {
    const core = new PeerlinkCore({ identifier: 'x', env: 'node', cryptoAdapter });
    expect(core.opts.relay).toBe(null);
    expect(core._relay).toBe(null);
    expect(core.relayConnected).toBe(false);
  });

  test('invalid values are rejected', () => {
    const bad = [
      [{ urls: [] }, TypeError],
      [{ urls: ['https://x'] }, TypeError],
      [{ urls: 'wss://x' }, TypeError],
      [{ urls: ['wss://x'], fallback: 'mesh' }, TypeError],
      [{ urls: ['wss://x'], acceptConnections: 1 }, TypeError],
      [{ urls: ['wss://x'], maxMessageSize: 15 * 1024 + 1 }, RangeError],
      [{ urls: ['wss://x'], maxMessageSize: 0 }, RangeError],
      [{ urls: ['wss://x'], replayWindow: 0 }, RangeError],
      [{ urls: ['wss://x'], replayWindow: 60000, seenTtl: 100000 }, RangeError],
      [{ urls: ['wss://x'], reconnect: { min: 100, max: 50 } }, RangeError]
    ];
    for (const [relay, Err] of bad) expect(() => make(relay), JSON.stringify(relay)).toThrow(Err);
    expect(() => make('wss://x')).toThrow(TypeError);
  });

  test('secret with relay requires the cipher functions in the adapter', () => {
    const { sha1, hmacSha256 } = cryptoAdapter;
    expect(() => make({ urls: ['wss://x'] }, { secret: 's', cryptoAdapter: { sha1, hmacSha256 } })).toThrow(/hkdfSha256/);
    expect(() => make({ urls: ['wss://x'] }, { cryptoAdapter: { sha1 } })).not.toThrow();
  });
});

describe('relay lifecycle', () => {
  test('start() joins the relay room, never the tracker', async () => {
    const s = await server();
    const core = relayCore([s.url]);
    const events = record(core);
    await core.start();
    expect(core.relayConnected).toBe(true);
    expect(events).toEqual([['connect', s.url]]);
    expect(createTrackerClient).not.toHaveBeenCalled();
    expect(core.client).toBe(null);
    const room = await deriveRelayRoom(cryptoAdapter, 'sala-1', null);
    expect(s.rooms.get(room).peers.has(core.id)).toBe(true);
  });

  test('the room depends on identifier and secret', async () => {
    const s = await server();
    const a = relayCore([s.url]);
    const b = relayCore([s.url], { secret: SECRET });
    const c = relayCore([s.url], { secret: SECRET });
    await Promise.all([a.start(), b.start(), c.start()]);
    const open = await deriveRelayRoom(cryptoAdapter, 'sala-1', null);
    const sealed = await deriveRelayRoom(cryptoAdapter, 'sala-1', SECRET);
    expect(s.rooms.get(open).peers.size).toBe(1);
    expect([...s.rooms.get(sealed).peers.keys()].sort()).toEqual([b.id, c.id].sort());
  });

  test('requestMorePeers() resolves right away with the relay', async () => {
    const s = await server();
    const core = relayCore([s.url]);
    await core.start();
    const t = Date.now();
    expect(await core.requestMorePeers()).toBe(core.peers);
    expect(Date.now() - t).toBeLessThan(500);
  });

  test('pause() leaves the relay room; resume() comes back', async () => {
    const s = await server();
    const core = relayCore([s.url]);
    const events = record(core);
    await core.start();
    const room = await deriveRelayRoom(cryptoAdapter, 'sala-1', null);
    core.pause();
    expect(core.relayConnected).toBe(false);
    expect(events).toEqual([['connect', s.url], ['disconnect', s.url]]);
    await until(() => !s.rooms.has(room));
    await sleep(300); // sem reconexão enquanto pausada
    expect(s.rooms.has(room)).toBe(false);
    await core.resume();
    expect(core.relayConnected).toBe(true);
    expect(s.rooms.get(room).peers.has(core.id)).toBe(true);
  });

  test('destroy() closes the relay and does not reconnect', async () => {
    const s = await server();
    const core = relayCore([s.url]);
    await core.start();
    core.destroy();
    await until(() => s.wss.clients.size === 0);
    await sleep(300);
    expect(s.wss.clients.size).toBe(0);
  });

  test('setIdentifier() moves to the new room on the same socket', async () => {
    const s = await server();
    const core = relayCore([s.url]);
    const events = record(core);
    await core.start();
    const socket = [...s.wss.clients][0];
    await core.setIdentifier('sala-2');
    const r1 = await deriveRelayRoom(cryptoAdapter, 'sala-1', null);
    const r2 = await deriveRelayRoom(cryptoAdapter, 'sala-2', null);
    expect(s.rooms.has(r1)).toBe(false);
    expect(s.rooms.get(r2).peers.get(core.id)).toBe(socket);
    expect(events).toEqual([['connect', s.url], ['disconnect', s.url], ['connect', s.url]]);
  });

  test('setIdentifier() before start() only stores the identifier', async () => {
    const s = await server();
    const core = relayCore([s.url]);
    await core.setIdentifier('sala-3');
    await sleep(100);
    expect(s.wss.clients.size).toBe(0);
  });
});

describe('relay reconnection', () => {
  test('a dropped relay reconnects on its own, quickly', async () => {
    const s = await server();
    const core = relayCore([s.url]);
    const events = record(core);
    await core.start();
    s.dropAll();
    await until(() => events.filter((e) => e[0] === 'connect').length === 2);
    expect(events).toEqual([['connect', s.url], ['disconnect', s.url], ['connect', s.url]]);
    expect(core.relayConnected).toBe(true);
  });

  test('no server at start: start() still resolves, warns, and joins when the server comes up', async () => {
    const port = await freePort();
    const url = `ws://127.0.0.1:${port}`;
    const core = relayCore([url]);
    const events = record(core);
    const t = Date.now();
    await core.start();
    expect(Date.now() - t).toBeLessThan(2500);
    expect(core.relayConnected).toBe(false);
    await until(() => events.some((e) => e[0] === 'warning'));
    expect(events.find((e) => e[0] === 'warning')[1]).toBe('RELAY_FAILED');
    await server({ port });
    await until(() => core.relayConnected);
    expect(events.at(-1)).toEqual(['connect', url]);
  });

  test('a failing URL moves on to the next one', async () => {
    const dead = `ws://127.0.0.1:${await freePort()}`;
    const s = await server();
    const core = relayCore([dead, s.url]);
    const events = record(core);
    core.start();
    await until(() => core.relayConnected);
    expect(events.at(-1)).toEqual(['connect', s.url]);
    expect(events.some((e) => e[0] === 'warning')).toBe(true);
  });

  test('a server that does not speak our version is skipped', async () => {
    const old = await server();
    // Servidor que responde 'versao' a qualquer join.
    old.wss.removeAllListeners('connection');
    old.wss.on('connection', (ws) => ws.on('message', () => {
      ws.send(JSON.stringify({ type: 'erro', motivo: 'versao', ref: 'join' }));
      ws.close(4001);
    }));
    const s = await server();
    const core = relayCore([old.url, s.url]);
    const events = record(core);
    core.start();
    await until(() => core.relayConnected);
    expect(events.at(-1)).toEqual(['connect', s.url]);
    expect(events.find((e) => e[0] === 'warning')[2]).toMatch(/versao/);
  });

  test('a passing refusal (peer-em-uso) retries the same URL', async () => {
    const s = await server();
    const other = await server();
    s.setRefuseJoin('peer-em-uso');
    const core = relayCore([s.url, other.url]);
    const events = record(core);
    core.start();
    await until(() => events.filter((e) => e[0] === 'warning').length >= 2);
    s.setRefuseJoin(null);
    await until(() => core.relayConnected);
    expect(events.at(-1)).toEqual(['connect', s.url]);
    expect(other.wss.clients.size).toBe(0);
  });

  test('the same fixed id with another instance is refused (peer-em-uso) while the first is open', async () => {
    const s = await server();
    const id = 'ab'.repeat(20);
    const first = relayCore([s.url], { id });
    await first.start();
    const second = relayCore([s.url], { id });
    const events = record(second);
    second.start();
    await until(() => events.some((e) => e[0] === 'warning'));
    expect(events[0][2]).toMatch(/peer-em-uso/);
    expect(second.relayConnected).toBe(false);
    first.destroy();
    await until(() => second.relayConnected);
  });

  test('a silent socket (no pong) is detected and replaced', async () => {
    const s = await server();
    const core = relayCore([s.url]);
    const events = record(core);
    core._relay.pingInterval = 50;
    core._relay.pingTimeout = 50;
    await core.start();
    s.setRespondPing(false);
    await until(() => events.some((e) => e[0] === 'disconnect'));
    s.setRespondPing(true);
    await until(() => events.filter((e) => e[0] === 'connect').length === 2);
    expect(core.relayConnected).toBe(true);
  });

  test('a socket that answers pings stays up', async () => {
    const s = await server();
    const core = relayCore([s.url]);
    const events = record(core);
    core._relay.pingInterval = 30;
    core._relay.pingTimeout = 100;
    await core.start();
    await sleep(400);
    expect(events).toEqual([['connect', s.url]]);
  });

  test('reconnect() skips the backoff while waiting', async () => {
    const port = await freePort();
    const url = `ws://127.0.0.1:${port}`;
    const core = relayCore([url], { relay: { reconnect: { min: 60000, max: 60000 } } });
    const events = record(core);
    core.start();
    await until(() => events.some((e) => e[0] === 'warning'));
    await server({ port });
    await sleep(200);
    expect(core.relayConnected).toBe(false); // ainda esperando o backoff de 60 s
    core.reconnect();
    await until(() => core.relayConnected);
  });

  test('works with the ws package as the WebSocket implementation', async () => {
    const s = await server();
    const core = relayCore([s.url], { WebSocket: WsWebSocket });
    await core.start();
    expect(core.relayConnected).toBe(true);
    s.dropAll();
    await until(() => !core.relayConnected);
    await until(() => core.relayConnected);
  });
});

test('the Node entry falls back to the ws package without a global WebSocket', async () => {
  const { default: NodePeerlink } = await import('../src/node.js');
  const s = await server();
  const saved = globalThis.WebSocket;
  delete globalThis.WebSocket;
  try {
    // wrtc falso: aqui só interessa o carregamento do WebSocket.
    const core = new NodePeerlink({ identifier: 'sala-1', wrtc: {}, relay: { urls: [s.url] } });
    cores.push(core);
    await core.start();
    expect(core.opts.WebSocket).toBe(WsWebSocket);
    expect(core.relayConnected).toBe(true);
  } finally {
    globalThis.WebSocket = saved;
  }
});
