import { test, expect, afterEach } from 'vitest';
import crypto from 'node:crypto';
import { Server } from 'bittorrent-tracker';
import PeerlinkCore from '../src/core/Peerlink.js';
import { reconnectDelay, DEFAULT_TRACKER_RECONNECT, TRACKER_ANNOUNCE_INTERVAL, _resetWakeForTests } from '../src/core/trackerSockets.js';
import { getGc } from './helpers/gc.js';

// Reconexão do WebSocket com o tracker (trackerSockets.js), contra um tracker
// local de verdade. Sem WebRTC: os anúncios vão sem ofertas.

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function waitFor(fn, timeout = 5000, what = 'condition') {
  const start = Date.now();
  while (!fn()) {
    if (Date.now() - start > timeout) throw new Error(`timeout waiting for ${what}`);
    await sleep(10);
  }
}

async function startTracker(port = 0) {
  const server = new Server({ http: false, udp: false, ws: { clientTracking: true }, stats: false });
  server.on('warning', () => {});
  server.on('error', () => {});
  await new Promise(r => server.listen(port, r));
  return server;
}

const portOf = (server) => server.http.address().port;
const urlOf = (server) => `ws://127.0.0.1:${portOf(server)}`;

// Derruba o tracker: o close() do ws não fecha as conexões abertas.
async function stopTracker(server) {
  for (const c of server.ws.clients) c.terminate();
  await new Promise(r => server.close(r));
}

const servers = [];
const instances = [];

afterEach(async () => {
  for (const p of instances.splice(0)) p.destroy();
  for (const s of servers.splice(0)) await stopTracker(s).catch(() => {});
});

async function tracker(port) {
  const s = await startTracker(port);
  servers.push(s);
  return s;
}

const sha1 = async (s) => crypto.createHash('sha1').update(s).digest('hex');

function make(trackers, opts = {}) {
  const p = new PeerlinkCore({
    identifier: 'room-' + Math.random(),
    env: 'node',
    wrtc: {}, // o cliente do tracker só cria trackers WebSocket com "suporte" a WebRTC
    trackers,
    cryptoAdapter: { sha1 },
    trackerReconnect: { min: 100, max: 400, timeout: 2000 },
    ...opts
  });
  p._room.offersWanted = () => 0;
  const events = [];
  p.on('trackerconnect', url => events.push(['connect', url]));
  p.on('trackerdisconnect', url => events.push(['disconnect', url]));
  p.on('trackerwarning', () => {});
  p.on('error', () => {});
  p.log = events;
  instances.push(p);
  return p;
}

const count = (p, kind) => p.log.filter(([k]) => k === kind).length;
const roomTracker = (p, i = 0) => p.client._trackers[i];

// --- 1 e 2: backoff ------------------------------------------------------------

test('reconnectDelay: starts at min, doubles, never passes max, jitter between half and full', () => {
  const { min, max } = DEFAULT_TRACKER_RECONNECT;
  expect([min, max]).toEqual([1000, 30000]);
  expect(reconnectDelay(0, min, max, () => 1)).toBe(1000);
  expect(reconnectDelay(0, min, max, () => 0)).toBe(500);
  expect(reconnectDelay(3, min, max, () => 1)).toBe(8000);
  expect(reconnectDelay(5, min, max, () => 1)).toBe(30000);
  for (const retries of [10, 100, 10000]) {
    for (const r of [0, 0.5, 0.999]) {
      const d = reconnectDelay(retries, min, max, () => r);
      expect(d).toBeLessThanOrEqual(max);
      expect(d).toBeGreaterThanOrEqual(max / 2);
    }
  }
});

test('tracker drops and comes back: reconnects within the new backoff (default options) and re-announces', async () => {
  const server = await tracker();
  const port = portOf(server);
  const p = make([urlOf(server)], { trackerReconnect: undefined });
  await p.start();
  await waitFor(() => count(p, 'connect') === 1, 5000, 'first trackerconnect');

  await stopTracker(server);
  servers.splice(servers.indexOf(server), 1);
  await waitFor(() => count(p, 'disconnect') === 1, 5000, 'trackerdisconnect');
  const back = await tracker(port);
  const t0 = Date.now();
  await waitFor(() => count(p, 'connect') === 2, 10000, 'trackerconnect after the drop');
  // Primeira tentativa em 0,5–1 s (o original: 10 s a ~5 min).
  expect(Date.now() - t0).toBeLessThan(3000);
  // trackerconnect vem da resposta ao anúncio: o tracker novo nos conhece.
  const swarm = back.torrents[p._room.infoHash];
  expect(swarm && swarm.peers.length).toBe(1);
});

test('long drop: the wait between attempts stops at the configured max', async () => {
  const server = await tracker();
  const port = portOf(server);
  const p = make([urlOf(server)], { trackerReconnect: { min: 20, max: 160, timeout: 2000 } });
  await p.start();
  await waitFor(() => count(p, 'connect') === 1);
  const t = roomTracker(p);
  const attempts = [];
  const open = t._openSocket;
  t._openSocket = function () { attempts.push(Date.now()); return open.call(this); };

  await stopTracker(server);
  servers.splice(servers.indexOf(server), 1);
  await sleep(1500);
  const gaps = attempts.slice(1).map((v, i) => v - attempts[i]);
  expect(gaps.length).toBeGreaterThan(5);
  // Folga para a recusa da conexão e o agendamento dos timers.
  for (const g of gaps) expect(g).toBeLessThan(160 + 120);
  // Já no teto: entre metade e o teto inteiro.
  for (const g of gaps.slice(-3)) expect(g).toBeGreaterThanOrEqual(80 - 5);

  await tracker(port);
  await waitFor(() => count(p, 'connect') === 2, 3000, 'reconnect after the long drop');
  expect(t.retries).toBe(0);
});

// --- 3 e 4: reconnect() / 'online' --------------------------------------------

test('reconnect() reconnects a dropped tracker at once and resets its backoff', async () => {
  const server = await tracker();
  const port = portOf(server);
  const p = make([urlOf(server)], { trackerReconnect: { min: 20000, max: 20000, timeout: 2000 } });
  await p.start();
  await waitFor(() => count(p, 'connect') === 1);

  await stopTracker(server);
  servers.splice(servers.indexOf(server), 1);
  await waitFor(() => count(p, 'disconnect') === 1);
  const t = roomTracker(p);
  expect(t.reconnecting).toBe(true);
  t.retries = 7;
  await tracker(port);

  const t0 = Date.now();
  p.reconnect();
  await waitFor(() => count(p, 'connect') === 2, 3000, 'trackerconnect after reconnect()');
  expect(Date.now() - t0).toBeLessThan(1500); // o timer era de 10 a 20 s
  expect(t.retries).toBe(0);
  expect(t.reconnectTimer).toBe(null);
});

test("the 'online' event reconnects dropped trackers; listeners are removed on destroy()", async () => {
  const target = new EventTarget();
  const added = [];
  globalThis.addEventListener = (type, fn) => { added.push(type); target.addEventListener(type, fn); };
  globalThis.removeEventListener = (type, fn) => { added.splice(added.indexOf(type), 1); target.removeEventListener(type, fn); };
  try {
    const server = await tracker();
    const port = portOf(server);
    const p = make([urlOf(server)], { trackerReconnect: { min: 20000, max: 20000, timeout: 2000 } });
    await p.start();
    await waitFor(() => count(p, 'connect') === 1);
    expect(added).toEqual(['online']);

    await stopTracker(server);
    servers.splice(servers.indexOf(server), 1);
    await waitFor(() => count(p, 'disconnect') === 1);
    await tracker(port);
    target.dispatchEvent(new Event('online'));
    await waitFor(() => count(p, 'connect') === 2, 3000, 'trackerconnect after online');

    p.pause();
    expect(added).toEqual([]); // pausada: nenhum listener
    await p.resume();
    expect(added).toEqual(['online']);
    p.destroy();
    expect(added).toEqual([]);
  } finally {
    delete globalThis.addEventListener;
    delete globalThis.removeEventListener;
  }
});

test('reconnect() does not touch trackers that are connected', async () => {
  const a = await tracker();
  const b = await tracker();
  const portA = portOf(a);
  const p = make([urlOf(a), urlOf(b)], { trackerReconnect: { min: 20000, max: 20000, timeout: 2000 } });
  await p.start();
  await waitFor(() => count(p, 'connect') === 2);
  const tb = p.client._trackers.find(t => t.announceUrl === urlOf(b));
  const socketB = tb.socket;
  const consumersB = socketB.consumers;

  await stopTracker(a);
  servers.splice(servers.indexOf(a), 1);
  await waitFor(() => count(p, 'disconnect') === 1);
  await tracker(portA);
  p.reconnect();
  await waitFor(() => count(p, 'connect') === 3, 3000, 'tracker A back');

  expect(tb.socket).toBe(socketB);
  expect(socketB.connected).toBe(true);
  expect(socketB.consumers).toBe(consumersB);
  expect(b.ws.clients.size).toBe(1);
  expect(p.log.filter(([, url]) => url === urlOf(b))).toEqual([['connect', urlOf(b)]]);
});

// --- 5: trackerdisconnect --------------------------------------------------------

test('trackerdisconnect once per drop, trackerconnect again when it comes back', async () => {
  const server = await tracker();
  const port = portOf(server);
  const url = urlOf(server);
  const p = make([url]);
  await p.start();
  await waitFor(() => count(p, 'connect') === 1);

  for (let round = 0; round < 2; round++) {
    const current = servers[servers.length - 1];
    await stopTracker(current);
    servers.splice(servers.indexOf(current), 1);
    await sleep(600); // várias tentativas de reconexão falham enquanto isso
    await tracker(port);
    await waitFor(() => count(p, 'connect') === round + 2, 3000, 'trackerconnect again');
  }
  expect(p.log).toEqual([
    ['connect', url], ['disconnect', url], ['connect', url], ['disconnect', url], ['connect', url]
  ]);
});

test('a tracker that stops answering (zombie socket) is closed and reconnected', async () => {
  const server = await tracker();
  const url = urlOf(server);
  const p = make([url], { trackerReconnect: { min: 50, max: 200, timeout: 300 } });
  const warnings = [];
  p.on('trackerwarning', e => warnings.push(e.message));
  await p.start();
  await waitFor(() => count(p, 'connect') === 1);

  // O TCP continua aberto, mas nada volta: como uma rede que caiu sem aviso.
  const handle = server._onWebSocketRequest;
  server._onWebSocketRequest = () => {};
  p._room.update();
  await waitFor(() => count(p, 'disconnect') === 1, 3000, 'disconnect of the silent tracker');
  expect(warnings.some(m => m.includes('did not respond'))).toBe(true);

  delete server._onWebSocketRequest;
  expect(server._onWebSocketRequest).toBe(handle);
  await waitFor(() => count(p, 'connect') === 2, 3000, 'trackerconnect after recycling the socket');
});

test('leaving the room (pause) reports trackerdisconnect for the connected trackers', async () => {
  const server = await tracker();
  const url = urlOf(server);
  const p = make([url]);
  await p.start();
  await waitFor(() => count(p, 'connect') === 1);
  p.pause();
  expect(p.log).toEqual([['connect', url], ['disconnect', url]]);
  await p.resume();
  await waitFor(() => count(p, 'connect') === 2);
});

// --- 6: pause / resume / destroy ------------------------------------------------

test('paused, it does not reconnect; resume() reconnects; destroy() leaves nothing behind', async () => {
  const server = await tracker();
  const port = portOf(server);
  const p = make([urlOf(server)]);
  await p.start();
  await waitFor(() => count(p, 'connect') === 1);

  await stopTracker(server);
  servers.splice(servers.indexOf(server), 1);
  await waitFor(() => count(p, 'disconnect') === 1);
  const t = roomTracker(p);
  expect(t.reconnectTimer).not.toBe(null);

  p.pause();
  // O destroy() do bittorrent-tracker não limpa o timer de um tracker caído.
  expect(t.reconnectTimer).toBe(null);
  expect(p._trackerSockets.trackers.size).toBe(0);
  const back = await tracker(port);
  p.reconnect(); // pausada: sem efeito
  await sleep(800);
  expect(back.ws.clients.size).toBe(0);

  await p.resume();
  await waitFor(() => count(p, 'connect') === 2, 3000, 'trackerconnect after resume');
  expect(back.ws.clients.size).toBe(1);

  p.destroy();
  expect(p._trackerSockets.trackers.size).toBe(0);
  expect(p._trackerSockets._listening).toBe(false);
});

test('a destroyed instance with a dropped tracker can be garbage collected', async () => {
  const gc = getGc();
  const server = await tracker();
  let p = make([urlOf(server)], { trackerReconnect: { min: 60000, max: 60000, timeout: 60000 } });
  await p.start();
  await waitFor(() => count(p, 'connect') === 1);
  await stopTracker(server);
  servers.splice(servers.indexOf(server), 1);
  await waitFor(() => count(p, 'disconnect') === 1);
  // Caído, com o timer de reconexão (60 s) pendente.
  p.destroy();
  instances.splice(instances.indexOf(p), 1);
  const ref = new WeakRef(p);
  p = null;
  for (let i = 0; i < 30 && ref.deref(); i++) {
    await sleep(100);
    gc();
  }
  expect(ref.deref()).toBe(undefined);
});

// --- 7: socket compartilhado ------------------------------------------------------

test('two Peerlinks on the same tracker share one socket, before and after reconnecting', async () => {
  const server = await tracker();
  const port = portOf(server);
  const url = urlOf(server);
  const p1 = make([url], { trackerReconnect: { min: 20000, max: 20000, timeout: 2000 } });
  const p2 = make([url], { trackerReconnect: { min: 20000, max: 20000, timeout: 2000 } });
  await Promise.all([p1.start(), p2.start()]);
  await waitFor(() => count(p1, 'connect') === 1 && count(p2, 'connect') === 1);
  expect(server.ws.clients.size).toBe(1);

  await stopTracker(server);
  servers.splice(servers.indexOf(server), 1);
  await waitFor(() => count(p1, 'disconnect') === 1 && count(p2, 'disconnect') === 1);
  const back = await tracker(port);

  // Os dois ao mesmo tempo: o segundo pega o socket do primeiro ainda conectando.
  p1.reconnect();
  p2.reconnect();
  await waitFor(() => count(p1, 'connect') === 2 && count(p2, 'connect') === 2, 3000, 'both back');
  expect(back.ws.clients.size).toBe(1);
  expect(roomTracker(p1).socket).toBe(roomTracker(p2).socket);
  expect(roomTracker(p1).socket.consumers).toBe(2);
  expect(back.torrents[p1._room.infoHash].peers.length).toBe(1);
  expect(back.torrents[p2._room.infoHash].peers.length).toBe(1);
});

test('when one Peerlink reconnects, the others on the same tracker come back with it', async () => {
  const server = await tracker();
  const port = portOf(server);
  const url = urlOf(server);
  const p1 = make([url], { trackerReconnect: { min: 20000, max: 20000, timeout: 2000 } });
  const p2 = make([url], { trackerReconnect: { min: 20000, max: 20000, timeout: 2000 } });
  await Promise.all([p1.start(), p2.start()]);
  await waitFor(() => count(p1, 'connect') === 1 && count(p2, 'connect') === 1);

  await stopTracker(server);
  servers.splice(servers.indexOf(server), 1);
  await waitFor(() => count(p1, 'disconnect') === 1 && count(p2, 'disconnect') === 1);
  const back = await tracker(port);

  p1.reconnect(); // só um; o outro esperaria 10 a 20 s pelo próprio timer
  await waitFor(() => count(p1, 'connect') === 2 && count(p2, 'connect') === 2, 3000, 'both back');
  expect(back.ws.clients.size).toBe(1);
});

// --- 7: wake por processo ('online' / aba visível) -------------------------------

// Conta os anúncios (com o numwant pedido) e pode deixar de responder.
function watchAnnounces(server) {
  const seen = [];
  const handle = server._onWebSocketRequest.bind(server);
  server.silent = false;
  server._onWebSocketRequest = (socket, opts, raw) => {
    let params = null;
    try { params = JSON.parse(typeof raw === 'string' ? raw : Buffer.from(raw).toString()); } catch (e) {}
    if (params && params.action === 'announce' && !params.answer && params.event !== 'stopped') {
      seen.push({ numwant: params.numwant, offers: (params.offers || []).length });
    }
    if (!server.silent && !(server.ignore && server.ignore(params))) handle(socket, opts, raw);
  };
  return seen;
}

// document falso com a aba visível; devolve como simular a volta à aba.
async function withFakeDocument(fn) {
  const had = 'document' in globalThis;
  const saved = globalThis.document;
  const doc = new EventTarget();
  doc.visibilityState = 'visible';
  const added = [];
  const add = doc.addEventListener.bind(doc);
  doc.addEventListener = (type, cb) => { added.push(type); add(type, cb); };
  globalThis.document = doc;
  _resetWakeForTests();
  try {
    await fn({ doc, added, backToTab: () => doc.dispatchEvent(new Event('visibilitychange')) });
  } finally {
    for (const p of instances.splice(0)) p.destroy();
    if (had) globalThis.document = saved;
    else delete globalThis.document;
    _resetWakeForTests();
  }
}

const silenceAll = (list, ms) => {
  for (const p of list) for (const t of p.client._trackers) if (t._peerlink) t._peerlink.lastData = Date.now() - ms;
};

async function connectedInstances(server, n, opts = {}) {
  const list = Array.from({ length: n }, () => {
    const p = make([urlOf(server)], opts);
    p._room.connectedCount = () => 1; // com peers: sem o backoff de anúncios do swarm
    return p;
  });
  await Promise.all(list.map(p => p.start()));
  await waitFor(() => list.every(p => count(p, 'connect') === 1), 5000, 'all trackerconnect');
  await sleep(100);
  return list;
}

test('tab back with 10 instances and a silent socket: one probe announce per URL, without offers, at most once a minute', async () => {
  await withFakeDocument(async ({ added, backToTab }) => {
    const server = await tracker();
    const seen = watchAnnounces(server);
    const list = await connectedInstances(server, 10);
    expect(added).toEqual(['visibilitychange']); // um listener para o processo, não um por instância

    seen.length = 0;
    silenceAll(list, TRACKER_ANNOUNCE_INTERVAL + 5000);
    backToTab();
    await sleep(300);
    expect(seen).toEqual([{ numwant: 0, offers: 0 }]);

    // Outra volta logo depois: nada (intervalo mínimo por processo).
    silenceAll(list, TRACKER_ANNOUNCE_INTERVAL + 5000);
    backToTab();
    await sleep(300);
    expect(seen).toHaveLength(1);
    expect(list.every(p => count(p, 'disconnect') === 0)).toBe(true);
  });
});

test('tab back with a socket that heard the tracker recently: no announce at all', async () => {
  await withFakeDocument(async ({ backToTab }) => {
    const server = await tracker();
    const seen = watchAnnounces(server);
    const list = await connectedInstances(server, 5);
    seen.length = 0;
    silenceAll(list, 60000); // calado há 1 min: normal (o tracker pede anúncios a cada 2 min)
    backToTab();
    await sleep(300);
    expect(seen).toEqual([]);
  });
});

test('tab back with a zombie socket: the probe gets no answer, the socket is recycled for every instance', async () => {
  await withFakeDocument(async ({ backToTab }) => {
    const server = await tracker();
    const seen = watchAnnounces(server);
    const list = await connectedInstances(server, 3, { trackerReconnect: { min: 100, max: 400, timeout: 300 } });
    server.silent = true;
    silenceAll(list, TRACKER_ANNOUNCE_INTERVAL + 5000);
    backToTab();
    // Sonda sem resposta + confirmação por outro swarm sem resposta: ~2 × timeout.
    await waitFor(() => list.every(p => count(p, 'disconnect') === 1), 3000, 'zombie socket closed');
    server.silent = false;
    await waitFor(() => list.every(p => count(p, 'connect') === 2), 3000, 'back after the zombie');
    expect(seen.length).toBeGreaterThan(1);
  });
});

test('the tracker ignores one swarm only: the shared socket stays up for the others (confirmed by a probe from another swarm)', async () => {
  const server = await tracker();
  const seen = watchAnnounces(server);
  const opts = { trackerReconnect: { min: 100, max: 400, timeout: 300 } };
  const list = [make([urlOf(server)], opts), make([urlOf(server)], opts), make([urlOf(server)], opts)];
  for (const p of list) p._room.connectedCount = () => 1;
  await Promise.all(list.map(p => p.start()));
  await waitFor(() => list.every(p => count(p, 'connect') === 1), 5000, 'all connected');
  expect(server.ws.clients.size).toBe(1);

  const ignored = Buffer.from(list[0]._room.infoHash, 'hex').toString('binary');
  server.ignore = (params) => !!params && params.info_hash === ignored;
  seen.length = 0;
  list[0]._room.update();
  await sleep(300 * 2 + 300);
  expect(list.map(p => count(p, 'disconnect'))).toEqual([0, 0, 0]);
  // O anúncio sem resposta e um só de confirmação, de outro swarm.
  expect(seen).toHaveLength(2);

  // Com o socket realmente morto, a confirmação também não volta: fecha.
  server.silent = true;
  list[0]._room.update();
  await waitFor(() => list.every(p => count(p, 'disconnect') === 1), 3000, 'dead socket closed');
});

test("'min interval' from the tracker: extra announces wait for it; a new socket announces at once", async () => {
  const server = await tracker();
  const seen = watchAnnounces(server);
  // O tracker passa a pedir no mínimo 60 s entre anúncios.
  const origAnnounce = server._onAnnounce.bind(server);
  server._onAnnounce = (params, cb) => origAnnounce(params, (err, res) => {
    if (res) res['min interval'] = 60;
    cb(err, res);
  });
  const p = make([urlOf(server)]);
  await p.start();
  await waitFor(() => count(p, 'connect') === 1);
  await waitFor(() => roomTracker(p)._peerlink.minInterval === 60000, 3000, 'min interval stored');

  seen.length = 0;
  p._room.update();
  p._room.update();
  await sleep(200);
  expect(seen).toEqual([]); // dentro do min interval: nada sai

  // Socket novo (o tracker caiu e voltou): anuncia na hora.
  const port = portOf(server);
  await stopTracker(server);
  servers.splice(servers.indexOf(server), 1);
  await waitFor(() => count(p, 'disconnect') === 1);
  const back = await tracker(port);
  const seenBack = watchAnnounces(back);
  await waitFor(() => count(p, 'connect') === 2, 3000, 'reconnected');
  expect(seenBack.length).toBeGreaterThanOrEqual(1);
});

test('invalid trackerReconnect options are rejected', () => {
  const opts = (trackerReconnect) => ({ identifier: 'x', env: 'node', cryptoAdapter: { sha1 }, trackerReconnect });
  expect(() => new PeerlinkCore(opts({ min: 0 }))).toThrow(RangeError);
  expect(() => new PeerlinkCore(opts({ min: 5000, max: 1000 }))).toThrow(RangeError);
  expect(() => new PeerlinkCore(opts({ timeout: -1 }))).toThrow(RangeError);
  expect(new PeerlinkCore(opts({ timeout: 0 })).opts.trackerReconnect).toEqual({ min: 1000, max: 30000, timeout: 0 });
  expect(new PeerlinkCore(opts({ max: 60000 })).opts.trackerReconnect).toEqual({ min: 1000, max: 60000, timeout: 15000 });
});
