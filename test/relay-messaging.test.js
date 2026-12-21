import { test, expect, vi, afterEach, describe } from 'vitest';
import PeerlinkCore from '../src/core/Peerlink.js';
import { createNodeCryptoAdapter } from '../src/nodeCrypto.js';
import { createBrowserCryptoAdapter } from '../src/browserCrypto.js';
import { deriveRelayRoom, deriveTopicId, createRelayCipher, packRelayData } from '../src/core/relayCrypto.js';
import { FRAME, encodeServerFrame, MAX_MESSAGE_SIZE } from '../src/core/relayFrames.js';
import { startRelayServer } from './helpers/relay-server.js';

const createTrackerClient = vi.fn();
vi.mock('../src/core/tracker.js', () => ({ createTrackerClient: (...args) => createTrackerClient(...args) }));

const nodeCrypto = createNodeCryptoAdapter();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SECRET = 'segredo-da-sala';
const ID = 'sala-1';

const until = async (cond, ms = 3000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('condition not met in time');
    await sleep(10);
  }
};

const cores = [];
const servers = [];
afterEach(async () => {
  for (const c of cores.splice(0)) c.destroy();
  for (const s of servers.splice(0)) await s.close();
});

const server = async () => {
  const s = await startRelayServer();
  servers.push(s);
  return s;
};

const relayCore = (s, { relay = {}, ...opts } = {}) => {
  const core = new PeerlinkCore({
    identifier: ID,
    env: 'node',
    cryptoAdapter: nodeCrypto,
    relay: { urls: [s.url], reconnect: { min: 50, max: 200 }, ...relay },
    ...opts
  });
  core.on('error', () => {});
  core.inbox = { broadcast: [], direct: [], warnings: [] };
  core.on('broadcast', (m) => core.inbox.broadcast.push(m));
  core.on('direct', (m) => core.inbox.direct.push(m));
  core.on('relaywarning', (e) => core.inbox.warnings.push(e));
  cores.push(core);
  return core;
};

// n instâncias na mesma sala, já conectadas.
const room = async (n, opts) => {
  const s = await server();
  const list = Array.from({ length: n }, () => relayCore(s, opts));
  await Promise.all(list.map((c) => c.start()));
  return { s, list };
};

// Socket do servidor de um peer (para injetar frames como um servidor malicioso).
const socketOf = async (s, core, secret = null) => {
  const r = await deriveRelayRoom(nodeCrypto, ID, secret);
  return s.rooms.get(r).peers.get(core.id);
};

for (const secret of [null, SECRET]) {
  describe(`broadcast and sendTo (${secret ? 'with' : 'without'} secret)`, () => {
    test('broadcast reaches everyone else in the room, with from and id', async () => {
      const { list: [a, b, c] } = await room(3, { secret });
      await a.broadcast({ texto: 'oi, sala' });
      await until(() => b.inbox.broadcast.length === 1 && c.inbox.broadcast.length === 1);
      const m = b.inbox.broadcast[0];
      expect(m).toMatchObject({ from: a.id, topic: '', data: { texto: 'oi, sala' } });
      expect(m.id).toMatch(/^[0-9a-f]{64}$/);
      expect(c.inbox.broadcast[0].id).toBe(m.id);
      await sleep(50);
      expect(a.inbox.broadcast).toEqual([]);
    });

    test('payloads keep their type: string, JSON and bytes', async () => {
      const { list: [a, b] } = await room(2, { secret });
      await a.broadcast('texto');
      await a.broadcast([1, { x: null }]);
      await a.broadcast(Uint8Array.of(0, 1, 255));
      await until(() => b.inbox.broadcast.length === 3);
      expect(b.inbox.broadcast.map((m) => m.data)).toEqual(['texto', [1, { x: null }], Uint8Array.of(0, 1, 255)]);
    });

    test('sendTo reaches only the target', async () => {
      const { list: [a, b, c] } = await room(3, { secret });
      await a.sendTo(b.id, { pedido: 'resumo' });
      await until(() => b.inbox.direct.length === 1);
      expect(b.inbox.direct[0]).toMatchObject({ from: a.id, data: { pedido: 'resumo' } });
      expect(b.inbox.direct[0].id).toMatch(/^[0-9a-f]{64}$/);
      await sleep(50);
      expect(c.inbox.direct).toEqual([]);
      expect(b.inbox.broadcast).toEqual([]);
    });
  });
}

describe('topics', () => {
  test('topic broadcast reaches only subscribers, with the topic name', async () => {
    const { list: [a, b, c] } = await room(3, { secret: SECRET });
    b.subscribe('canal:geral');
    await sleep(50);
    await a.broadcast({ digitando: true }, { topic: 'canal:geral' });
    await until(() => b.inbox.broadcast.length === 1);
    expect(b.inbox.broadcast[0]).toMatchObject({ from: a.id, topic: 'canal:geral', data: { digitando: true } });
    await sleep(50);
    expect(c.inbox.broadcast).toEqual([]);
  });

  test('unsubscribe stops delivery', async () => {
    const { list: [a, b] } = await room(2);
    b.subscribe('t');
    await sleep(50);
    b.unsubscribe('t');
    await sleep(50);
    await a.broadcast(1, { topic: 't' });
    await sleep(100);
    expect(b.inbox.broadcast).toEqual([]);
  });

  test('subscribe before start() takes effect on join', async () => {
    const s = await server();
    const a = relayCore(s);
    const b = relayCore(s);
    b.subscribe('t');
    await Promise.all([a.start(), b.start()]);
    await sleep(50);
    await a.broadcast('x', { topic: 't' });
    await until(() => b.inbox.broadcast.length === 1);
  });

  test('subscriptions survive a dropped relay, pause/resume and setIdentifier', async () => {
    const { s, list: [a, b] } = await room(2);
    b.subscribe('t');
    await sleep(50);
    const deliver = async (n) => {
      await until(() => a.relayConnected && b.relayConnected);
      await sleep(50);
      await a.broadcast(n, { topic: 't' });
      await until(() => b.inbox.broadcast.length === n);
    };
    await deliver(1);
    s.dropAll();
    await until(() => !b.relayConnected);
    await deliver(2);
    b.pause();
    await b.resume();
    await deliver(3);
    await Promise.all([a.setIdentifier('sala-2'), b.setIdentifier('sala-2')]);
    await deliver(4);
  });

  test('more than 64 topics is a RangeError; "" is always subscribed', async () => {
    const { list: [a] } = await room(1);
    a.subscribe('');
    for (let i = 0; i < 64; i++) a.subscribe('t' + i);
    expect(() => a.subscribe('t64')).toThrow(RangeError);
    a.subscribe('t0'); // já assinado: sem erro
    expect(() => a.subscribe(1)).toThrow(TypeError);
  });
});

describe('errors', () => {
  test('sendTo to an absent peer resolves, then warns UNREACHABLE', async () => {
    const { list: [a] } = await room(1);
    const absent = 'ab'.repeat(20);
    await expect(a.sendTo(absent, 'oi')).resolves.toBeUndefined();
    await until(() => a.inbox.warnings.length === 1);
    expect(a.inbox.warnings[0]).toMatchObject({ code: 'UNREACHABLE', peerId: absent });
  });

  test('sendTo validates the peerId and accepts uppercase', async () => {
    const { list: [a, b] } = await room(2);
    await expect(a.sendTo('xyz', 'oi')).rejects.toThrow(TypeError);
    await a.sendTo(b.id.toUpperCase(), 'oi');
    await until(() => b.inbox.direct.length === 1);
  });

  test('without a connected relay, broadcast and sendTo reject with RELAY_FAILED', async () => {
    const s = await server();
    const a = relayCore(s);
    await expect(a.broadcast('x')).rejects.toMatchObject({ code: 'RELAY_FAILED' });
    await a.start();
    a.pause();
    await expect(a.sendTo('ab'.repeat(20), 'x')).rejects.toMatchObject({ code: 'RELAY_FAILED' });
  });

  test('without the relay option, the relay methods fail clearly', async () => {
    const core = new PeerlinkCore({ identifier: ID, env: 'node', cryptoAdapter: nodeCrypto });
    cores.push(core);
    await expect(core.broadcast('x')).rejects.toMatchObject({ code: 'RELAY_FAILED' });
    await expect(core.sendTo('ab'.repeat(20), 'x')).rejects.toMatchObject({ code: 'RELAY_FAILED' });
    expect(() => core.subscribe('t')).toThrow(expect.objectContaining({ code: 'RELAY_FAILED' }));
  });

  test('payload over maxMessageSize is TOO_LARGE; the limit goes through', async () => {
    const { list: [a, b] } = await room(2, { secret: SECRET });
    await expect(a.broadcast(new Uint8Array(MAX_MESSAGE_SIZE + 1))).rejects.toMatchObject({ code: 'TOO_LARGE' });
    await a.broadcast(new Uint8Array(MAX_MESSAGE_SIZE));
    await until(() => b.inbox.broadcast.length === 1);
    expect(b.inbox.broadcast[0].data.length).toBe(MAX_MESSAGE_SIZE);
  });

  test('a smaller relay.maxMessageSize is enforced', async () => {
    const { list: [a] } = await room(1, { relay: { maxMessageSize: 100 } });
    await expect(a.broadcast('x'.repeat(101))).rejects.toMatchObject({ code: 'TOO_LARGE' });
  });

  test('a failed send does not block the next ones', async () => {
    const { list: [a, b] } = await room(2);
    await expect(a.broadcast(new Uint8Array(MAX_MESSAGE_SIZE + 1))).rejects.toThrow();
    await a.broadcast('depois');
    await until(() => b.inbox.broadcast.length === 1);
  });
});

describe('ordering', () => {
  test('messages arrive in send order, even when the crypto finishes out of order', async () => {
    const s = await server();
    // Cifra, decifra e hash com atrasos sorteados: sem as filas, a ordem embaralha.
    const base = createBrowserCryptoAdapter();
    const jitter = (fn) => async (...args) => {
      await sleep(Math.random() * 4);
      return fn(...args);
    };
    const slow = {
      ...base,
      sha256: jitter(base.sha256),
      aesGcmSeal: jitter(base.aesGcmSeal),
      aesGcmOpen: jitter(base.aesGcmOpen)
    };
    const a = relayCore(s, { secret: SECRET, cryptoAdapter: slow });
    const b = relayCore(s, { secret: SECRET, cryptoAdapter: slow });
    await Promise.all([a.start(), b.start()]);
    const sends = [];
    for (let i = 0; i < 100; i++) sends.push(i % 3 === 0 ? a.sendTo(b.id, i) : a.broadcast(i));
    await Promise.all(sends);
    await until(() => b.inbox.broadcast.length + b.inbox.direct.length === 100);
    // As duas listas, cada uma em ordem crescente.
    expect(b.inbox.broadcast.map((m) => m.data)).toEqual([...Array(100).keys()].filter((i) => i % 3 !== 0));
    expect(b.inbox.direct.map((m) => m.data)).toEqual([...Array(100).keys()].filter((i) => i % 3 === 0));
  });
});

describe('a malicious server', () => {
  // Monta o que o servidor entregaria: frame com `data` cifrado pela sala.
  const forge = async ({ secret = SECRET, type = FRAME.PUB, from, innerFrom = from, topic = '', payload = 'x', ts = Date.now() }) => {
    const r = await deriveRelayRoom(nodeCrypto, ID, secret);
    const cipher = await createRelayCipher(nodeCrypto, { identifier: ID, secret, room: r });
    const data = await packRelayData(cipher, { type, from: innerFrom, topic, payload, ts });
    return encodeServerFrame({ type, from, topic, data });
  };

  test('replaying the same message is delivered once', async () => {
    const { s, list: [a, b] } = await room(2, { secret: SECRET });
    const frame = await forge({ from: a.id, payload: 'uma vez' });
    const sock = await socketOf(s, b, SECRET);
    sock.send(frame);
    sock.send(frame);
    await sleep(100);
    sock.send(frame);
    await until(() => b.inbox.broadcast.length === 1);
    await sleep(100);
    expect(b.inbox.broadcast.length).toBe(1);
  });

  test('messages outside the replay window are dropped; inside are delivered', async () => {
    const { s, list: [a, b] } = await room(2, { secret: SECRET });
    const sock = await socketOf(s, b, SECRET);
    sock.send(await forge({ from: a.id, payload: 'velha', ts: Date.now() - 61000 }));
    sock.send(await forge({ from: a.id, payload: 'futura', ts: Date.now() + 61000 }));
    sock.send(await forge({ from: a.id, payload: 'ok', ts: Date.now() - 50000 }));
    await until(() => b.inbox.broadcast.length === 1);
    await sleep(100);
    expect(b.inbox.broadcast.map((m) => m.data)).toEqual(['ok']);
  });

  test('a swapped sender is dropped', async () => {
    const { s, list: [a, b, c] } = await room(3, { secret: SECRET });
    const sock = await socketOf(s, b, SECRET);
    sock.send(await forge({ from: c.id, innerFrom: a.id }));
    await sleep(150);
    expect(b.inbox.broadcast).toEqual([]);
  });

  test('a "to" turned into a pub (or the reverse) is dropped', async () => {
    const { s, list: [a, b] } = await room(2, { secret: SECRET });
    const r = await deriveRelayRoom(nodeCrypto, ID, SECRET);
    const cipher = await createRelayCipher(nodeCrypto, { identifier: ID, secret: SECRET, room: r });
    const data = await packRelayData(cipher, { type: FRAME.TO, from: a.id, payload: 'x' });
    const sock = await socketOf(s, b, SECRET);
    sock.send(encodeServerFrame({ type: FRAME.PUB, from: a.id, topic: '', data }));
    await sleep(150);
    expect(b.inbox.broadcast).toEqual([]);
    expect(b.inbox.direct).toEqual([]);
  });

  test('another topic, a topic not subscribed, or garbage are dropped', async () => {
    const { s, list: [a, b] } = await room(2, { secret: SECRET });
    b.subscribe('t1');
    await sleep(50);
    const t1 = await deriveTopicId(nodeCrypto, 't1', SECRET);
    const t2 = await deriveTopicId(nodeCrypto, 't2', SECRET);
    const sock = await socketOf(s, b, SECRET);
    // Mensagem do tópico t2 entregue como se fosse do t1.
    const r = await deriveRelayRoom(nodeCrypto, ID, SECRET);
    const cipher = await createRelayCipher(nodeCrypto, { identifier: ID, secret: SECRET, room: r });
    const data = await packRelayData(cipher, { type: FRAME.PUB, from: a.id, topic: t2, payload: 'x' });
    sock.send(encodeServerFrame({ type: FRAME.PUB, from: a.id, topic: t1, data }));
    sock.send(await forge({ from: a.id, topic: t2 }));
    sock.send(Uint8Array.of(0x7f, 1, 2));
    sock.send(encodeServerFrame({ type: FRAME.PUB, from: a.id, topic: '', data: Uint8Array.of(1, 2, 3) }));
    // Uma legítima depois do lixo ainda chega.
    sock.send(await forge({ from: a.id, topic: t1, payload: 'ok' }));
    await until(() => b.inbox.broadcast.length === 1);
    await sleep(100);
    expect(b.inbox.broadcast.map((m) => [m.topic, m.data])).toEqual([['t1', 'ok']]);
  });

  test('a message sealed with another secret is dropped', async () => {
    const { s, list: [a, b] } = await room(2, { secret: SECRET });
    const r = await deriveRelayRoom(nodeCrypto, ID, SECRET);
    const wrong = await createRelayCipher(nodeCrypto, { identifier: ID, secret: 'outro', room: r });
    const data = await packRelayData(wrong, { type: FRAME.PUB, from: a.id, payload: 'x' });
    (await socketOf(s, b, SECRET)).send(encodeServerFrame({ type: FRAME.PUB, from: a.id, topic: '', data }));
    await sleep(150);
    expect(b.inbox.broadcast).toEqual([]);
  });

  test('the dedup cache expires after seenTtl', async () => {
    const { s, list: [a, b] } = await room(2, { secret: SECRET });
    const msg = b._relayMsg;
    let now = Date.now();
    msg.now = () => now;
    const frame = await forge({ from: a.id, ts: now });
    const sock = await socketOf(s, b, SECRET);
    sock.send(frame);
    await until(() => b.inbox.broadcast.length === 1);
    // Ainda na janela mas o cache expirou: o hash sai, e o ts segura (fora da janela).
    now += b.opts.relay.seenTtl + 1;
    sock.send(frame);
    await sleep(100);
    expect(b.inbox.broadcast.length).toBe(1);
    expect(msg.seen.size).toBe(0);
  });
});

describe('relógio errado (joined.now)', () => {
  const MIN2 = 120000;
  // a com a hora certa; b com o relógio deslocado em `desvio` ms (negativo: atrasado).
  const dupla = async ({ desvio, relayB = {}, servidor = {} }) => {
    const s = await startRelayServer(servidor);
    servers.push(s);
    const a = relayCore(s, { secret: SECRET });
    const b = relayCore(s, { secret: SECRET, relay: relayB });
    b._relay.now = () => Date.now() + desvio;
    await Promise.all([a.start(), b.start()]);
    return { s, a, b };
  };
  const avisos = (c) => c.inbox.warnings.filter((e) => e.code === 'CLOCK_SKEW');
  const trocam = async (a, b) => {
    await a.broadcast('de a');
    await b.broadcast('de b');
    await until(() => b.inbox.broadcast.length === 1 && a.inbox.broadcast.length === 1, 2000);
  };

  test('2 min atrasado: conta a hora pelo servidor, os dois se ouvem, e avisa', async () => {
    const { a, b } = await dupla({ desvio: -MIN2 });
    expect(Math.abs(b.relayClockOffset - MIN2)).toBeLessThan(500);
    expect(Math.abs(a.relayClockOffset)).toBeLessThan(500);
    await trocam(a, b);
    expect(a.inbox.broadcast[0].data).toBe('de b');
    expect(avisos(b)).toHaveLength(1);
    expect(avisos(b)[0]).toMatchObject({ corrected: true });
    expect(Math.abs(avisos(b)[0].offset - MIN2)).toBeLessThan(500);
    expect(avisos(a)).toHaveLength(0);
  });

  test('adiantado também', async () => {
    const { a, b } = await dupla({ desvio: 10 * MIN2 });
    await trocam(a, b);
    expect(avisos(b)[0].offset).toBeLessThan(-10 * MIN2 + 500);
  });

  test('com syncClock: false, só avisa: os outros seguem descartando', async () => {
    const { a, b } = await dupla({ desvio: -MIN2, relayB: { syncClock: false } });
    expect(avisos(b)).toHaveLength(1);
    expect(avisos(b)[0]).toMatchObject({ corrected: false });
    await a.broadcast('de a');
    await b.broadcast('de b');
    await sleep(200);
    expect(b.inbox.broadcast).toEqual([]);
    expect(a.inbox.broadcast).toEqual([]);
  });

  test('diferença pequena (ruído da ida e volta): não corrige nem avisa', async () => {
    const { a, b } = await dupla({ desvio: -400 });
    expect(b._relayMsg._clockApplied).toBe(0);
    await trocam(a, b);
    expect(avisos(b)).toHaveLength(0);
  });

  test('abaixo do aviso: corrige em silêncio', async () => {
    const { a, b } = await dupla({ desvio: -10000 });
    expect(Math.abs(b._relayMsg._clockApplied - 10000)).toBeLessThan(500);
    await trocam(a, b);
    expect(avisos(b)).toHaveLength(0);
  });

  test('servidor antigo, sem a hora: nada muda', async () => {
    const { b } = await dupla({ desvio: -MIN2, servidor: { sendNow: false } });
    expect(b.relayClockOffset).toBe(null);
    expect(b._relayMsg._clockApplied).toBe(0);
    expect(avisos(b)).toHaveLength(0);
  });

  test('reconectar com o mesmo relógio errado não repete o aviso', async () => {
    const { s, a, b } = await dupla({ desvio: -MIN2 });
    s.dropAll();
    await until(() => !b.relayConnected);
    await until(() => a.relayConnected && b.relayConnected, 3000);
    await trocam(a, b);
    expect(avisos(b)).toHaveLength(1);
  });
});
