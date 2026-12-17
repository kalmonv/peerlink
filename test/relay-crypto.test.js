import { test, expect, describe } from 'vitest';
import crypto from 'node:crypto';
import { createNodeCryptoAdapter } from '../src/nodeCrypto.js';
import { createBrowserCryptoAdapter } from '../src/browserCrypto.js';
import {
  deriveRelayRoom, deriveTopicId, createRelayCipher, packRelayData, unpackRelayData
} from '../src/core/relayCrypto.js';
import { FRAME, ROOM_TOPIC, MAX_MESSAGE_SIZE, NONCE_BYTES, TAG_BYTES, TEXT_HEADER_BYTES } from '../src/core/relayFrames.js';

const adapters = {
  node: createNodeCryptoAdapter(),
  webcrypto: createBrowserCryptoAdapter(),
  noble: createBrowserCryptoAdapter({ getSubtle: () => null })
};
const names = Object.keys(adapters);

const A = 'a1'.repeat(20);
const B = 'b2'.repeat(20);
const ID = 'meu-app/sala-1';
const SECRET = 'f0'.repeat(32);

describe('platform primitives agree across node, webcrypto and noble', () => {
  test('HKDF-SHA256 matches node and an RFC 5869-style reference', async () => {
    const ref = new Uint8Array(crypto.hkdfSync('sha256', Buffer.from('ikm'), Buffer.alloc(0), Buffer.from('info'), 32));
    for (const n of names) {
      expect(await adapters[n].hkdfSha256('ikm', 'info', 32), n).toEqual(ref);
    }
  });

  test('AES-256-GCM: every adapter opens what every other sealed', async () => {
    const raw = crypto.randomBytes(32);
    const nonce = new Uint8Array(crypto.randomBytes(12));
    const aad = Uint8Array.of(1, 2, 3);
    const msg = new TextEncoder().encode('olá, sala');
    for (const s of names) {
      const ks = await adapters[s].aesGcmKey(new Uint8Array(raw));
      const sealed = await adapters[s].aesGcmSeal(ks, nonce, msg, aad);
      expect(sealed.length).toBe(msg.length + TAG_BYTES);
      for (const o of names) {
        const ko = await adapters[o].aesGcmKey(new Uint8Array(raw));
        expect(await adapters[o].aesGcmOpen(ko, nonce, sealed, aad), `${s}→${o}`).toEqual(msg);
      }
    }
  });

  test('AES-256-GCM: wrong AAD or a flipped bit fails to open', async () => {
    const raw = new Uint8Array(crypto.randomBytes(32));
    const nonce = new Uint8Array(12);
    for (const n of names) {
      const a = adapters[n];
      const k = await a.aesGcmKey(raw);
      const sealed = await a.aesGcmSeal(k, nonce, Uint8Array.of(1, 2, 3), Uint8Array.of(1));
      await expect(a.aesGcmOpen(k, nonce, sealed, Uint8Array.of(2)), n).rejects.toThrow();
      const bad = sealed.slice();
      bad[0] ^= 1;
      await expect(a.aesGcmOpen(k, nonce, bad, Uint8Array.of(1)), n).rejects.toThrow();
    }
  });

  test('randomBytes returns the requested length', () => {
    for (const n of names) expect(adapters[n].randomBytes(12).length).toBe(12);
  });
});

describe('room and topic derivation', () => {
  test('room: same value on every adapter, 40 hex, depends on the secret', async () => {
    for (const secret of [null, SECRET]) {
      const rooms = await Promise.all(names.map((n) => deriveRelayRoom(adapters[n], ID, secret)));
      expect(new Set(rooms).size).toBe(1);
      expect(rooms[0]).toMatch(/^[0-9a-f]{40}$/);
    }
    expect(await deriveRelayRoom(adapters.node, ID, SECRET)).not.toBe(await deriveRelayRoom(adapters.node, ID, null));
    expect(await deriveRelayRoom(adapters.node, ID, SECRET)).not.toBe(await deriveRelayRoom(adapters.node, ID, 'outro'));
  });

  test('room never equals the tracker infohash of the same room', async () => {
    const a = adapters.node;
    expect(await deriveRelayRoom(a, ID, null)).not.toBe(await a.sha1(ID));
    expect(await deriveRelayRoom(a, ID, SECRET))
      .not.toBe((await a.hmacSha256(SECRET, 'peerlink-room|' + ID)).slice(0, 40));
  });

  test('topic: 32 hex, same on every adapter; "" stays the room', async () => {
    for (const secret of [null, SECRET]) {
      const ids = await Promise.all(names.map((n) => deriveTopicId(adapters[n], 'canal:geral', secret)));
      expect(new Set(ids).size).toBe(1);
      expect(ids[0]).toMatch(/^[0-9a-f]{32}$/);
      expect(await deriveTopicId(adapters.node, ROOM_TOPIC, secret)).toBe(ROOM_TOPIC);
    }
    expect(await deriveTopicId(adapters.node, 'canal:geral', SECRET))
      .not.toBe(await deriveTopicId(adapters.node, 'canal:geral', null));
  });

  test('identifier is required', async () => {
    await expect(deriveRelayRoom(adapters.node, '', null)).rejects.toThrow(TypeError);
  });
});

const roomFor = (secret) => deriveRelayRoom(adapters.node, ID, secret);

describe('pack / unpack', () => {
  test('without secret, data is the plain text', async () => {
    const room = await roomFor(null);
    const c = await createRelayCipher(adapters.node, { identifier: ID, secret: null, room });
    expect(c.encrypted).toBe(false);
    const data = await packRelayData(c, { type: FRAME.TO, from: A, payload: 'oi', ts: 5 });
    expect(data.length).toBe(TEXT_HEADER_BYTES + 2);
    expect(await unpackRelayData(c, { type: FRAME.TO, from: A, data }))
      .toEqual({ from: A, ts: 5, topic: ROOM_TOPIC, payload: 'oi' });
  });

  test('with secret, any adapter opens what any other packed', async () => {
    const room = await roomFor(SECRET);
    const topic = await deriveTopicId(adapters.node, 'canal:geral', SECRET);
    const ciphers = {};
    for (const n of names) ciphers[n] = await createRelayCipher(adapters[n], { identifier: ID, secret: SECRET, room });
    for (const s of names) {
      const data = await packRelayData(ciphers[s], { type: FRAME.PUB, from: A, topic, payload: { texto: 'oi' }, ts: 7 });
      expect(data.length).toBe(NONCE_BYTES + TEXT_HEADER_BYTES + '{"texto":"oi"}'.length + TAG_BYTES);
      for (const o of names) {
        expect(await unpackRelayData(ciphers[o], { type: FRAME.PUB, from: A, topic, data }), `${s}→${o}`)
          .toEqual({ from: A, ts: 7, topic, payload: { texto: 'oi' } });
      }
    }
  });

  test('two packs of the same message differ (random nonce)', async () => {
    const room = await roomFor(SECRET);
    const c = await createRelayCipher(adapters.node, { identifier: ID, secret: SECRET, room });
    const m = { type: FRAME.TO, from: A, payload: 'x', ts: 1 };
    expect(await packRelayData(c, m)).not.toEqual(await packRelayData(c, m));
  });

  const sealedSetup = async () => {
    const room = await roomFor(SECRET);
    const c = await createRelayCipher(adapters.node, { identifier: ID, secret: SECRET, room });
    return { room, c };
  };
  const rejectsProtocol = (p) => expect(p).rejects.toMatchObject({ code: 'PROTOCOL' });

  test('tampered data fails authentication', async () => {
    const { c } = await sealedSetup();
    const data = await packRelayData(c, { type: FRAME.TO, from: A, payload: 'oi' });
    for (const i of [0, NONCE_BYTES + 3, data.length - 1]) {
      const bad = data.slice();
      bad[i] ^= 1;
      await rejectsProtocol(unpackRelayData(c, { type: FRAME.TO, from: A, data: bad }));
    }
    await rejectsProtocol(unpackRelayData(c, { type: FRAME.TO, from: A, data: data.subarray(0, 10) }));
  });

  test('server swapping the sender is detected', async () => {
    const { c } = await sealedSetup();
    const data = await packRelayData(c, { type: FRAME.TO, from: A, payload: 'oi' });
    await rejectsProtocol(unpackRelayData(c, { type: FRAME.TO, from: B, data }));
  });

  test('server swapping the topic is detected', async () => {
    const { c } = await sealedSetup();
    const t1 = await deriveTopicId(adapters.node, 'canal:a', SECRET);
    const t2 = await deriveTopicId(adapters.node, 'canal:b', SECRET);
    const data = await packRelayData(c, { type: FRAME.PUB, from: A, topic: t1, payload: 'oi' });
    await rejectsProtocol(unpackRelayData(c, { type: FRAME.PUB, from: A, topic: t2, data }));
    await rejectsProtocol(unpackRelayData(c, { type: FRAME.PUB, from: A, topic: ROOM_TOPIC, data }));
  });

  test('server turning a "to" into a "signal" (or a pub) is detected', async () => {
    const { c } = await sealedSetup();
    const data = await packRelayData(c, { type: FRAME.TO, from: A, payload: 'oi' });
    await rejectsProtocol(unpackRelayData(c, { type: FRAME.SIGNAL, from: A, data }));
    await rejectsProtocol(unpackRelayData(c, { type: FRAME.PUB, from: A, data }));
  });

  test('without secret, a pub replayed as "to" is still caught by the topic check', async () => {
    const room = await roomFor(null);
    const c = await createRelayCipher(adapters.node, { identifier: ID, secret: null, room });
    const topic = await deriveTopicId(adapters.node, 'canal:a', null);
    const data = await packRelayData(c, { type: FRAME.PUB, from: A, topic, payload: 'oi' });
    await rejectsProtocol(unpackRelayData(c, { type: FRAME.TO, from: A, data }));
  });

  test('another room, identifier or secret cannot open', async () => {
    const { c } = await sealedSetup();
    const data = await packRelayData(c, { type: FRAME.TO, from: A, payload: 'oi' });
    const variants = [
      { identifier: ID, secret: 'outro', room: await roomFor(SECRET) },
      { identifier: 'outra-sala', secret: SECRET, room: await roomFor(SECRET) },
      { identifier: ID, secret: SECRET, room: 'e5'.repeat(20) }
    ];
    for (const v of variants) {
      const other = await createRelayCipher(adapters.node, v);
      await rejectsProtocol(unpackRelayData(other, { type: FRAME.TO, from: A, data }));
    }
  });

  test('payload over maxMessageSize is TOO_LARGE; the limit itself fits', async () => {
    const { c } = await sealedSetup();
    await expect(packRelayData(c, { type: FRAME.TO, from: A, payload: new Uint8Array(MAX_MESSAGE_SIZE + 1) }))
      .rejects.toMatchObject({ code: 'TOO_LARGE' });
    const ok = await packRelayData(c, { type: FRAME.TO, from: A, payload: new Uint8Array(MAX_MESSAGE_SIZE) });
    expect(ok.length).toBe(NONCE_BYTES + TEXT_HEADER_BYTES + MAX_MESSAGE_SIZE + TAG_BYTES);
  });

  test('cipher requires the new adapter functions', async () => {
    const old = { sha1: adapters.node.sha1, hmacSha256: adapters.node.hmacSha256 };
    await expect(createRelayCipher(old, { identifier: ID, secret: SECRET, room: A })).rejects.toThrow(/hkdfSha256/);
  });
});
