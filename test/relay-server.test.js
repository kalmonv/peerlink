import { test, expect, describe, beforeAll, afterAll } from 'vitest';
import { WebSocket } from 'ws';
import { startRelayServer } from './helpers/relay-server.js';
import { createRelayServer } from '../servidor/relay.js';
import { FRAME, RELAY_PROTOCOL_VERSION, encodeClientFrame, decodeServerFrame } from '../src/core/relayFrames.js';

// Testes de protocolo do relay (servidor.md, item 5 e 6.4). Os mesmos testes
// rodam contra o servidor de teste e o de produção (servidor/relay.js).
const servers = {
  'test helper': (o) => startRelayServer(o),
  'servidor/relay.js': (o) => createRelayServer({ port: 0, host: '127.0.0.1', heartbeatMs: 0, ...o })
};

const ROOM = 'd4'.repeat(20);
const ROOM2 = 'e5'.repeat(20);
const id = (c) => c.repeat(40);
const T1 = 'c3'.repeat(16);

// Cliente de teste: JSON em texto, frames binários decodificados.
function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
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
      },
      // Garante que nada chegou (dá tempo ao servidor de entregar).
      async nothing(pred = () => true, ms = 100) {
        await new Promise((r) => setTimeout(r, ms));
        return !inbox.some(pred);
      },
      close: () => ws.close()
    }));
  });
}

const isType = (t) => (m) => m.type === t;
const isErro = (motivo) => (m) => m.type === 'erro' && m.motivo === motivo;
const isFrame = (type) => (m) => m.binary && m.type === type;

for (const [name, start] of Object.entries(servers)) {
  describe(`relay protocol (${name})`, () => {
    let server;
    const open = [];
    beforeAll(async () => { server = await start(); });
    afterAll(async () => {
      for (const c of open) c.close();
      await server.close();
    });

    const client = async () => {
      const c = await connect(server.url);
      open.push(c);
      return c;
    };
    const joined = async (peerId, { room = ROOM, token = 'tok-' + peerId } = {}) => {
      const c = await client();
      c.json({ type: 'join', v: RELAY_PROTOCOL_VERSION, room, peerId, token });
      expect(await c.next(isType('joined'))).toMatchObject({ type: 'joined', v: RELAY_PROTOCOL_VERSION, peerId });
      return c;
    };

    test('join without a supported version gets "versao" and is closed', async () => {
      const c = await client();
      c.json({ type: 'join', v: 99, room: ROOM, peerId: id('1'), token: 't' });
      expect(await c.next(isErro('versao'))).toMatchObject({ ref: 'join' });
      expect(await c.closed).toBe(4001);
    });

    test('join with invalid fields is "malformado"', async () => {
      const c = await client();
      c.json({ type: 'join', v: 1, room: 'sala', peerId: id('1'), token: 't' });
      expect(await c.next(isErro('malformado'))).toMatchObject({ ref: 'join' });
      c.json({ type: 'join', v: 1, room: ROOM, peerId: id('1'), token: '' });
      await c.next(isErro('malformado'));
    });

    test('content before join is "sem-sala"', async () => {
      const c = await client();
      c.bin({ type: FRAME.PUB, topic: '', data: Uint8Array.of(1) });
      expect(await c.next(isErro('sem-sala'))).toMatchObject({ ref: 'pub' });
      c.json({ type: 'sub', topics: [T1] });
      expect(await c.next(isErro('sem-sala'))).toMatchObject({ ref: 'sub' });
    });

    test('joined carries the server time (now), for clients with a wrong clock', async () => {
      const c = await client();
      const antes = Date.now();
      c.json({ type: 'join', v: RELAY_PROTOCOL_VERSION, room: 'a1'.repeat(20), peerId: id('7'), token: 'tok-7' });
      const m = await c.next(isType('joined'));
      expect(m.now).toBeGreaterThanOrEqual(antes);
      expect(m.now).toBeLessThanOrEqual(Date.now());
    });

    test('pub reaches everyone in the room except the sender, with from set by the server', async () => {
      const a = await joined(id('a'));
      const b = await joined(id('b'));
      const c = await joined(id('c'));
      const other = await joined(id('d'), { room: ROOM2 });
      a.bin({ type: FRAME.PUB, topic: '', data: Uint8Array.of(1, 2, 3) });
      for (const x of [b, c]) {
        expect(await x.next(isFrame(FRAME.PUB))).toEqual({ binary: true, type: FRAME.PUB, from: id('a'), topic: '', data: Uint8Array.of(1, 2, 3) });
      }
      expect(await a.nothing(isFrame(FRAME.PUB))).toBe(true);
      expect(await other.nothing(isFrame(FRAME.PUB))).toBe(true);
    });

    test('topic pub only reaches subscribers; unsub stops it', async () => {
      const a = await joined(id('e'));
      const b = await joined(id('f'));
      const c = await joined(id('0'));
      b.json({ type: 'sub', topics: [T1] });
      await new Promise((r) => setTimeout(r, 50));
      a.bin({ type: FRAME.PUB, topic: T1, data: Uint8Array.of(7) });
      expect(await b.next(isFrame(FRAME.PUB))).toMatchObject({ topic: T1, from: id('e') });
      expect(await c.nothing(isFrame(FRAME.PUB))).toBe(true);
      b.json({ type: 'unsub', topics: [T1] });
      await new Promise((r) => setTimeout(r, 50));
      a.bin({ type: FRAME.PUB, topic: T1, data: Uint8Array.of(8) });
      expect(await b.nothing(isFrame(FRAME.PUB))).toBe(true);
    });

    test('sub with invalid topic ids is "malformado"', async () => {
      const a = await joined(id('2'));
      a.json({ type: 'sub', topics: ['canal:geral'] });
      expect(await a.next(isErro('malformado'))).toMatchObject({ ref: 'sub' });
    });

    test('more than 64 topics is "limite"', async () => {
      const a = await joined(id('3'));
      const topics = Array.from({ length: 65 }, (_, i) => i.toString(16).padStart(32, '0'));
      a.json({ type: 'sub', topics });
      expect(await a.next(isErro('limite'))).toMatchObject({ ref: 'sub' });
    });

    test('to and signal reach only the target, with from set by the server', async () => {
      const a = await joined(id('4'));
      const b = await joined(id('5'));
      const c = await joined(id('6'));
      a.bin({ type: FRAME.TO, to: id('5'), data: Uint8Array.of(9) });
      expect(await b.next(isFrame(FRAME.TO))).toEqual({ binary: true, type: FRAME.TO, from: id('4'), data: Uint8Array.of(9) });
      a.bin({ type: FRAME.SIGNAL, to: id('5'), data: Uint8Array.of(10) });
      expect(await b.next(isFrame(FRAME.SIGNAL))).toMatchObject({ from: id('4'), data: Uint8Array.of(10) });
      expect(await c.nothing((m) => m.binary)).toBe(true);
    });

    test('to/signal for an absent peer is "ausente" with the target', async () => {
      const a = await joined(id('7'));
      a.bin({ type: FRAME.TO, to: id('9'), data: Uint8Array.of(1) });
      expect(await a.next(isErro('ausente'))).toEqual({ type: 'erro', motivo: 'ausente', ref: 'to', to: id('9') });
      a.bin({ type: FRAME.SIGNAL, to: id('9'), data: Uint8Array.of(1) });
      expect(await a.next(isErro('ausente'))).toMatchObject({ ref: 'signal' });
    });

    test('to does not cross rooms', async () => {
      const a = await joined(id('8'), { room: ROOM2 });
      await joined(id('1'));
      a.bin({ type: FRAME.TO, to: id('1'), data: Uint8Array.of(1) });
      await a.next(isErro('ausente'));
    });

    test('malformed binary frame is "malformado"', async () => {
      const a = await joined(id('b').slice(0, 38) + '01');
      a.ws.send(Uint8Array.of(0x7f, 1, 2));
      await a.next(isErro('malformado'));
      a.ws.send(Uint8Array.of(FRAME.TO, 1, 2));
      await a.next(isErro('malformado'));
    });

    test('ping is answered with pong, even before join', async () => {
      const a = await client();
      a.json({ type: 'ping' });
      expect(await a.next(isType('pong'))).toEqual({ type: 'pong' });
    });

    test('invalid JSON or unknown type is "malformado"', async () => {
      const a = await client();
      a.ws.send('{nope');
      await a.next(isErro('malformado'));
      a.json({ type: 'xyz' });
      await a.next(isErro('malformado'));
    });

    test('same peerId with another token is refused while the first is open', async () => {
      const p = id('c').slice(0, 38) + '02';
      const first = await joined(p, { token: 'um' });
      const intruder = await client();
      intruder.json({ type: 'join', v: 1, room: ROOM, peerId: p, token: 'outro' });
      expect(await intruder.next(isErro('peer-em-uso'))).toMatchObject({ ref: 'join' });
      // O dono continua recebendo o que é dele.
      const sender = await joined(id('d').slice(0, 38) + '03');
      sender.bin({ type: FRAME.TO, to: p, data: Uint8Array.of(1) });
      await first.next(isFrame(FRAME.TO));
      expect(await intruder.nothing((m) => m.binary)).toBe(true);
    });

    test('same peerId with the same token replaces the old socket (reconnect)', async () => {
      const p = id('c').slice(0, 38) + '04';
      const old = await joined(p, { token: 'mesmo' });
      const fresh = await joined(p, { token: 'mesmo' });
      expect(await old.closed).toBe(4002);
      const sender = await joined(id('d').slice(0, 38) + '05');
      sender.bin({ type: FRAME.TO, to: p, data: Uint8Array.of(1) });
      await fresh.next(isFrame(FRAME.TO));
    });

    test('peerId is free again after its socket closes', async () => {
      const p = id('c').slice(0, 38) + '06';
      const first = await joined(p, { token: 'um' });
      first.close();
      await first.closed;
      await new Promise((r) => setTimeout(r, 20));
      await joined(p, { token: 'outro' });
    });

    test('leave stops delivery; a new join moves to another room', async () => {
      const p = id('c').slice(0, 38) + '07';
      const a = await joined(p);
      const sender = await joined(id('d').slice(0, 38) + '08');
      a.json({ type: 'leave' });
      await new Promise((r) => setTimeout(r, 50));
      sender.bin({ type: FRAME.TO, to: p, data: Uint8Array.of(1) });
      await sender.next(isErro('ausente'));
      a.json({ type: 'join', v: 1, room: ROOM2, peerId: p, token: 'x' });
      await a.next(isType('joined'));
      sender.bin({ type: FRAME.PUB, topic: '', data: Uint8Array.of(1) });
      expect(await a.nothing(isFrame(FRAME.PUB))).toBe(true);
    });

    test('frames over 16 KB close the socket', async () => {
      const a = await joined(id('c').slice(0, 38) + '09');
      a.ws.send(new Uint8Array(16 * 1024 + 1));
      expect(await a.closed).toBe(1009);
    });

    test('presence: who asks gets the list on join, then who comes and goes', async () => {
      const room = 'a7'.repeat(20);
      const a = await joined(id('1'), { room });
      const b = await client();
      b.json({ type: 'join', v: 1, room, peerId: id('2'), token: 't', presence: true });
      expect(await b.next(isType('presence'))).toEqual({ type: 'presence', full: true, peers: [id('1')] });
      const c = await joined(id('3'), { room });
      await b.next((m) => m.type === 'presence' && m.in.includes(id('3')));
      c.close();
      await b.next((m) => m.type === 'presence' && m.out.includes(id('3')));
      a.json({ type: 'leave' });
      await b.next((m) => m.type === 'presence' && m.out.includes(id('1')));
      // Quem não pediu não recebe nada.
      expect(await a.nothing(isType('presence'))).toBe(true);
    });

    test('empty rooms are cleaned up', async () => {
      const room = 'f6'.repeat(20);
      const a = await joined(id('c').slice(0, 38) + '0a', { room });
      expect(server.rooms.has(room)).toBe(true);
      a.close();
      await a.closed;
      await new Promise((r) => setTimeout(r, 20));
      expect(server.rooms.has(room)).toBe(false);
    });
  });
}

for (const [name, start] of Object.entries(servers)) test(`room full is "sala-cheia" (${name})`, async () => {
  const server = await start({ maxPeersPerRoom: 1 });
  try {
    const a = await connect(server.url);
    a.json({ type: 'join', v: 1, room: ROOM, peerId: id('1'), token: 't' });
    await a.next(isType('joined'));
    const b = await connect(server.url);
    b.json({ type: 'join', v: 1, room: ROOM, peerId: id('2'), token: 't' });
    expect(await b.next(isErro('sala-cheia'))).toMatchObject({ ref: 'join' });
    a.close();
    b.close();
  } finally {
    await server.close();
  }
});
