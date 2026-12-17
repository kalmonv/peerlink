import { test, expect, vi, beforeEach, afterEach, describe } from 'vitest';
import Emitter from '../src/core/emitter.js';
import PeerlinkCore from '../src/core/Peerlink.js';
import { createNodeCryptoAdapter } from '../src/nodeCrypto.js';
import { TYPES } from '../src/core/protocol.js';
import { FRAME, encodeServerFrame } from '../src/core/relayFrames.js';
import { packRelayData } from '../src/core/relayCrypto.js';
import { startRelayServer } from './helpers/relay-server.js';
import { connectPair } from './helpers/fake-peer.js';

// Cliente de tracker falso: registra a sala e o fim (stop/destroy).
const clients = [];
const createTrackerClient = vi.fn((core, infoHash) => {
  const client = new Emitter();
  client.core = core;
  client.infoHash = infoHash;
  client.update = vi.fn();
  client.stop = vi.fn();
  client.destroy = vi.fn(() => { client.destroyed = true; });
  clients.push(client);
  return client;
});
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
beforeEach(() => { createTrackerClient.mockClear(); clients.length = 0; });
afterEach(async () => {
  for (const c of cores.splice(0)) c.destroy();
  for (const s of servers.splice(0)) await s.close();
});

const freePort = async () => {
  const s = await startRelayServer();
  const { port } = s;
  await s.close();
  return port;
};

const relayCore = (url, { relay = {}, ...opts } = {}) => {
  const core = new PeerlinkCore({
    identifier: 'sala-1',
    env: 'node',
    cryptoAdapter,
    heartbeatInterval: 0,
    secret: SECRET,
    relay: { urls: [url], fallback: 'room', reconnect: { min: 50, max: 100 }, ...relay },
    ...opts
  });
  core.on('error', () => {});
  core.inbox = { broadcast: [], direct: [] };
  core.on('broadcast', (m) => core.inbox.broadcast.push(m));
  core.on('direct', (m) => core.inbox.direct.push(m));
  // Esperas curtas para os testes.
  core._relayFallback.delayMin = 40;
  core._relayFallback.delayMax = 60;
  core._relayFallback.closeDelay = 100;
  cores.push(core);
  return core;
};

const roomHash = async (core) => core._roomInfoHash();

describe('fallback: none (default)', () => {
  test('a dropped relay never goes to the tracker', async () => {
    const s = await startRelayServer();
    servers.push(s);
    const core = relayCore(s.url, { relay: { fallback: 'none' } });
    await core.start();
    await s.close();
    servers.length = 0;
    await sleep(300);
    expect(createTrackerClient).not.toHaveBeenCalled();
    await expect(core.broadcast('x')).rejects.toMatchObject({ code: 'RELAY_FAILED' });
  });
});

describe("fallback: 'room'", () => {
  test('no relay at start: enters the tracker room after the jittered wait', async () => {
    const url = `ws://127.0.0.1:${await freePort()}`;
    const core = relayCore(url);
    core.start();
    await sleep(20);
    expect(createTrackerClient).not.toHaveBeenCalled(); // ainda na espera
    await until(() => core._relayFallback.active);
    expect(clients.length).toBe(1);
    expect(clients[0].infoHash).toBe(await roomHash(core));
  });

  test('a relay that comes back before the wait cancels the fallback', async () => {
    const port = await freePort();
    const core = relayCore(`ws://127.0.0.1:${port}`);
    core._relayFallback.delayMin = core._relayFallback.delayMax = 400;
    core.start();
    await sleep(20);
    servers.push(await startRelayServer({ port }));
    await until(() => core.relayConnected);
    await sleep(500);
    expect(createTrackerClient).not.toHaveBeenCalled();
  });

  test('pause() during the wait cancels it', async () => {
    const url = `ws://127.0.0.1:${await freePort()}`;
    const core = relayCore(url);
    core._relayFallback.delayMin = core._relayFallback.delayMax = 150;
    core.start();
    await sleep(20);
    core.pause();
    await sleep(300);
    expect(createTrackerClient).not.toHaveBeenCalled();
  });

  test('degraded broadcast, topics and sendTo go over the WebRTC connections', async () => {
    const url = `ws://127.0.0.1:${await freePort()}`;
    const a = relayCore(url);
    const b = relayCore(url);
    const c = relayCore(url);
    await Promise.all([a.start(), b.start(), c.start()]);
    await until(() => a._relayFallback.active && b._relayFallback.active && c._relayFallback.active);
    await connectPair(a, b);
    await connectPair(a, c);
    b.subscribe('t');
    await sleep(20);

    await a.broadcast({ texto: 'sem servidor' });
    await until(() => b.inbox.broadcast.length === 1 && c.inbox.broadcast.length === 1);
    expect(b.inbox.broadcast[0]).toMatchObject({ from: a.id, topic: '', data: { texto: 'sem servidor' } });

    await a.broadcast('digitando', { topic: 't' });
    await until(() => b.inbox.broadcast.length === 2);
    await sleep(50);
    expect(c.inbox.broadcast.length).toBe(1); // c não assina 't'

    await a.sendTo(c.id, 'só pra você');
    await until(() => c.inbox.direct.length === 1);
    expect(c.inbox.direct[0]).toMatchObject({ from: a.id, data: 'só pra você' });
    expect(b.inbox.direct).toEqual([]);

    // Sem conexão com o peer, não há como entregar.
    const unknown = 'ab'.repeat(20);
    await expect(a.sendTo(unknown, 'x')).rejects.toMatchObject({ code: 'UNREACHABLE', peerId: unknown });
    await expect(b.sendTo(c.id, 'x')).rejects.toMatchObject({ code: 'UNREACHABLE' });
    // connectTo só com o relay.
    await expect(b.connectTo(c.id)).rejects.toMatchObject({ code: 'RELAY_FAILED' });
  });

  test('before the fallback is active, broadcast still rejects with RELAY_FAILED', async () => {
    const url = `ws://127.0.0.1:${await freePort()}`;
    const core = relayCore(url);
    core._relayFallback.delayMin = core._relayFallback.delayMax = 5000;
    await core.start();
    await expect(core.broadcast('x')).rejects.toMatchObject({ code: 'RELAY_FAILED' });
  });

  test('peers on protocol v3 do not receive RELAY frames', async () => {
    const url = `ws://127.0.0.1:${await freePort()}`;
    const a = relayCore(url);
    const b = relayCore(url);
    await Promise.all([a.start(), b.start()]);
    await until(() => a._relayFallback.active);
    const { handleA } = await connectPair(a, b);
    handleA.protocolVersion = 3;
    const errors = [];
    b.on('error', (e) => errors.push(e));
    await a.broadcast('x');
    await sleep(100);
    expect(b.inbox.broadcast).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('a RELAY frame claiming another sender is dropped', async () => {
    const url = `ws://127.0.0.1:${await freePort()}`;
    const a = relayCore(url);
    const b = relayCore(url);
    const c = relayCore(url);
    await Promise.all([a.start(), b.start(), c.start()]);
    await until(() => c._relayFallback.active);
    await connectPair(c, b);
    // c manda pela conexão dele uma mensagem "de a" (cifrada corretamente).
    const data = await packRelayData(c._relayCipher, { type: FRAME.PUB, from: a.id, payload: 'falsa' });
    const handle = c.peers.get(b.id);
    handle.sendRaw(TYPES.RELAY, 0, 0, 0, encodeServerFrame({ type: FRAME.PUB, from: a.id, topic: '', data }));
    await sleep(100);
    expect(b.inbox.broadcast).toEqual([]);
    // A mesma mensagem, de c como c, passa.
    const ok = await packRelayData(c._relayCipher, { type: FRAME.PUB, from: c.id, payload: 'ok' });
    handle.sendRaw(TYPES.RELAY, 0, 0, 0, encodeServerFrame({ type: FRAME.PUB, from: c.id, topic: '', data: ok }));
    await until(() => b.inbox.broadcast.length === 1);
    expect(b.inbox.broadcast[0].data).toBe('ok');
  });

  test('when the relay comes back: leaves the tracker, then closes idle room connections', async () => {
    const port = await freePort();
    const url = `ws://127.0.0.1:${port}`;
    const a = relayCore(url);
    const b = relayCore(url);
    const c = relayCore(url);
    await Promise.all([a.start(), b.start(), c.start()]);
    await until(() => a._relayFallback.active);
    // Só A fecha conexões neste teste: B e C esperam muito mais.
    b._relayFallback.closeDelay = c._relayFallback.closeDelay = 60000;
    const { handleA: toB } = await connectPair(a, b);
    const { handleA: toC } = await connectPair(a, c);
    let busy = true;
    toC.isBusy = () => busy;

    servers.push(await startRelayServer({ port }));
    await until(() => a.relayConnected);
    expect(a._relayFallback.active).toBe(false);
    expect(clients.find((cl) => cl.core === a).destroyed).toBe(true);
    // Durante a espera, as conexões continuam.
    expect(toB.closed).toBe(false);
    await until(() => toB.closed);
    expect(toB.closeReason).toBe('local');
    // A conexão ocupada fica até terminar.
    await sleep(250);
    expect(toC.closed).toBe(false);
    busy = false;
    await until(() => toC.closed);
    // De volta ao relay, o broadcast passa pelo servidor.
    await until(() => b.relayConnected);
    await a.broadcast('pelo relay');
    await until(() => b.inbox.broadcast.length === 1);
  });

  test('a relay connection (connectTo) is not closed when the relay comes back', async () => {
    const port = await freePort();
    const url = `ws://127.0.0.1:${port}`;
    const a = relayCore(url);
    const b = relayCore(url);
    await Promise.all([a.start(), b.start()]);
    await until(() => a._relayFallback.active);
    const { handleA, handleB } = await connectPair(a, b);
    // Finge que esta conexão veio de connectTo (dos dois lados).
    handleA._swarm = a._relayConnect.swarm;
    handleB._swarm = b._relayConnect.swarm;
    servers.push(await startRelayServer({ port }));
    await until(() => a.relayConnected);
    await sleep(250);
    expect(handleA.closed).toBe(false);
  });

  test('setIdentifier during the fallback moves the tracker to the new room', async () => {
    const url = `ws://127.0.0.1:${await freePort()}`;
    const core = relayCore(url);
    await core.start();
    await until(() => core._relayFallback.active);
    await core.setIdentifier('sala-2');
    await until(() => clients.length === 2);
    expect(clients[1].infoHash).toBe(await roomHash(core));
    expect(clients[0].destroyed).toBe(true);
  });

  test('the same message by relay and by a WebRTC connection is delivered once', async () => {
    const s = await startRelayServer();
    servers.push(s);
    const a = relayCore(s.url);
    const b = relayCore(s.url);
    await Promise.all([a.start(), b.start()]);
    const { handleA } = await connectPair(a, b);
    const data = await packRelayData(a._relayCipher, { type: FRAME.PUB, from: a.id, payload: 'uma vez' });
    const frame = encodeServerFrame({ type: FRAME.PUB, from: a.id, topic: '', data });
    handleA.sendRaw(TYPES.RELAY, 0, 0, 0, frame);
    const { deriveRelayRoom } = await import('../src/core/relayCrypto.js');
    const room = await deriveRelayRoom(cryptoAdapter, 'sala-1', SECRET);
    s.rooms.get(room).peers.get(b.id).send(frame);
    await until(() => b.inbox.broadcast.length === 1);
    await sleep(100);
    expect(b.inbox.broadcast.length).toBe(1);
  });
});
