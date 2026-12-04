import { test, expect, describe, vi, afterEach } from 'vitest';
import crypto from 'node:crypto';
import { createCore, connectPair, createLink, FakeSimplePeer } from './helpers/fake-peer.js';
import PeerHandle from '../src/core/PeerHandle.js';
import PeerlinkCore from '../src/core/Peerlink.js';
import { TYPES, encodeFrame, PROTOCOL_VERSION } from '../src/core/protocol.js';
import { encodeMeta, decodeMeta } from '../src/core/utils.js';
import { decodeFrame } from '../src/core/protocol.js';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const LOW = '1'.repeat(40);  // árbitro
const HIGH = 'f'.repeat(40);

const nodeCrypto = (delay = 0) => ({
  sha1: async (s) => crypto.createHash('sha1').update(s).digest('hex'),
  randomBytes: (n) => new Uint8Array(crypto.randomBytes(n)),
  hmacSha256: async (key, msg) => {
    if (delay) await sleep(delay);
    return crypto.createHmac('sha256', key).update(msg).digest('hex');
  },
});
const withSecret = (secret, delay) => ({ secret, cryptoAdapter: nodeCrypto(delay) });

const track = (core) => {
  const ev = { errors: [], connects: 0 };
  core.on('error', e => ev.errors.push(e));
  core.on('peerconnect', () => { ev.connects++; });
  return ev;
};

// Fingerprints DTLS falsas no objeto _pc que o simple-peer expõe.
const setFingerprints = (raw, local, remote) => {
  const sdp = (fp) => `v=0\r\na=group:BUNDLE 0\r\na=fingerprint:sha-256 ${fp}\r\n`;
  raw._pc = { localDescription: { sdp: sdp(local) }, remoteDescription: { sdp: sdp(remote) } };
};

afterEach(() => vi.useRealTimers());

describe('secret (HMAC handshake)', () => {
  test('peers with the same secret connect, authenticate and exchange messages', async () => {
    const a = createCore(LOW, withSecret('s3nh4'));
    const b = createCore(HIGH, withSecret('s3nh4'));
    const { handleA, handleB } = await connectPair(a, b);
    expect(handleA.authenticated).toBe(true);
    expect(handleB.authenticated).toBe(true);
    expect(handleA.protocolVersion).toBe(PROTOCOL_VERSION);
    const got = new Promise(r => b.once('msg', (_, m) => r(m.data)));
    await a.send(handleA, 'oi');
    expect(await got).toBe('oi');
    a.destroy(); b.destroy();
  });

  test('a wrong secret is rejected on both sides with AUTH_FAILED', async () => {
    const a = createCore(LOW, withSecret('certo'));
    const b = createCore(HIGH, withSecret('errado'));
    const evA = track(a), evB = track(b);
    const { handleA, handleB } = createLink(a, b);
    await sleep(50);
    expect(evA.errors.map(e => e.code)).toEqual(['AUTH_FAILED']);
    expect(evB.errors.map(e => e.code)).toEqual(['AUTH_FAILED']);
    expect(evA.connects + evB.connects).toBe(0);
    expect(handleA.closed && handleB.closed).toBe(true);
    expect(a.peers.size + b.peers.size).toBe(0);
    a.destroy(); b.destroy();
  });

  test('a peer without the secret is rejected (both directions)', async () => {
    const a = createCore(LOW, withSecret('s'));
    const b = createCore(HIGH);
    const evA = track(a), evB = track(b);
    createLink(a, b);
    await sleep(50);
    expect(evA.errors.map(e => e.code)).toEqual(['AUTH_FAILED']);
    expect(evB.errors.map(e => e.code)).toEqual(['AUTH_FAILED']);
    expect(evA.connects + evB.connects).toBe(0);
    a.destroy(); b.destroy();
  });

  test('the proof is bound to the DTLS fingerprints: matching ones connect', async () => {
    const a = createCore(LOW, withSecret('s'));
    const b = createCore(HIGH, withSecret('s'));
    const connected = Promise.all([new Promise(r => a.once('peerconnect', r)), new Promise(r => b.once('peerconnect', r))]);
    const rawA = new FakeSimplePeer(), rawB = new FakeSimplePeer();
    rawA.remote = rawB; rawB.remote = rawA;
    setFingerprints(rawA, 'AA:AA', 'BB:BB');
    setFingerprints(rawB, 'BB:BB', 'AA:AA');
    new PeerHandle(a, rawA);
    new PeerHandle(b, rawB);
    await connected;
    a.destroy(); b.destroy();
  });

  test('a man-in-the-middle relaying frames (different DTLS sessions) fails authentication', async () => {
    const a = createCore(LOW, withSecret('s'));
    const b = createCore(HIGH, withSecret('s'));
    const evA = track(a), evB = track(b);
    const rawA = new FakeSimplePeer(), rawB = new FakeSimplePeer();
    rawA.remote = rawB; rawB.remote = rawA;
    // Cada lado fechou DTLS com o intermediário, que repassa os frames intactos.
    setFingerprints(rawA, 'AA:AA', 'M1:M1');
    setFingerprints(rawB, 'BB:BB', 'M2:M2');
    new PeerHandle(a, rawA);
    new PeerHandle(b, rawB);
    await sleep(50);
    expect(evA.errors.map(e => e.code)).toEqual(['AUTH_FAILED']);
    expect(evB.errors.map(e => e.code)).toEqual(['AUTH_FAILED']);
    expect(evA.connects + evB.connects).toBe(0);
    a.destroy(); b.destroy();
  });

  test('frames that arrive during a slow HMAC are processed in order, none lost', async () => {
    const a = createCore(LOW, withSecret('s'));
    const b = createCore(HIGH, withSecret('s', 30)); // HMAC lento no não árbitro
    const evB = track(b);
    const received = [];
    b.on('msg', (_, m) => received.push(m.data));
    // O árbitro manda mensagens assim que anuncia o peer.
    a.on('peerconnect', (peer) => { for (let i = 0; i < 5; i++) a.send(peer, 'm' + i).catch(() => {}); });
    createLink(a, b);
    await sleep(200);
    expect(evB.errors).toEqual([]);
    expect(received).toEqual(['m0', 'm1', 'm2', 'm3', 'm4']);
    a.destroy(); b.destroy();
  });

  test('a forged AUTH before HELLO is a protocol error', async () => {
    const a = createCore(LOW, withSecret('s'));
    const evA = track(a);
    const rawA = new FakeSimplePeer(), rawX = new FakeSimplePeer();
    rawA.remote = rawX; rawX.remote = rawA;
    const handle = new PeerHandle(a, rawA);
    rawX.send(encodeFrame(TYPES.AUTH, 0, 0, 0, encodeMeta({ proof: '0'.repeat(64) })));
    await sleep(10);
    expect(evA.errors.map(e => e.code)).toEqual(['PROTOCOL']);
    expect(handle.closed).toBe(true);
    a.destroy();
  });

  test('secret options are validated', () => {
    expect(() => new PeerlinkCore({ identifier: 'x', secret: '', cryptoAdapter: nodeCrypto() })).toThrow(TypeError);
    expect(() => new PeerlinkCore({ identifier: 'x', secret: 123, cryptoAdapter: nodeCrypto() })).toThrow(TypeError);
    expect(() => new PeerlinkCore({ identifier: 'x', secret: 's', cryptoAdapter: { sha1: async () => '' } })).toThrow(TypeError);
  });
});

describe('protocol version (HELLO v)', () => {
  const rawPeerTalkingTo = (core) => {
    const rawA = new FakeSimplePeer(), rawX = new FakeSimplePeer();
    rawA.remote = rawX; rawX.remote = rawA;
    const sent = [];
    rawX.on('data', (d) => sent.push(decodeFrame(d)));
    const handle = new PeerHandle(core, rawA);
    return { handle, rawX, sent };
  };

  test('HELLO carries the protocol version', async () => {
    const a = createCore(LOW);
    const { sent, handle } = rawPeerTalkingTo(a);
    await sleep(10);
    expect(sent[0].type).toBe(TYPES.HELLO);
    expect(decodeMeta(sent[0].payload)).toMatchObject({ v: PROTOCOL_VERSION, id: LOW, auth: false });
    handle.close();
    a.destroy();
  });

  test('a v1 peer (HELLO without version) is rejected with a clear PROTOCOL error', async () => {
    const a = createCore(LOW);
    const evA = track(a);
    const { handle, rawX } = rawPeerTalkingTo(a);
    rawX.send(encodeFrame(TYPES.HELLO, 0, 0, 0, encodeMeta({ id: HIGH })));
    await sleep(10);
    expect(evA.errors).toHaveLength(1);
    expect(evA.errors[0].code).toBe('PROTOCOL');
    expect(evA.errors[0].message).toMatch(/Incompatible peer protocol version 1/);
    expect(handle.closed).toBe(true);
    a.destroy();
  });

  test('a newer peer is accepted and the session uses the lower version', async () => {
    const a = createCore(HIGH); // não árbitro: aguarda HELLO_ACK
    const evA = track(a);
    const { handle, rawX } = rawPeerTalkingTo(a);
    rawX.send(encodeFrame(TYPES.HELLO, 0, 0, 0, encodeMeta({ v: PROTOCOL_VERSION + 5, id: LOW, auth: false, extra: 1 })));
    rawX.send(encodeFrame(TYPES.HELLO_ACK, 0, 0, 0));
    await sleep(10);
    expect(evA.errors).toEqual([]);
    expect(evA.connects).toBe(1);
    expect(handle.protocolVersion).toBe(PROTOCOL_VERSION);
    a.destroy();
  });

  test('a connection that never completes the handshake is closed after 15 s', async () => {
    vi.useFakeTimers();
    const a = createCore(LOW);
    const { handle } = rawPeerTalkingTo(a); // o outro lado nunca manda HELLO
    await vi.advanceTimersByTimeAsync(14999);
    expect(handle.closed).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(handle.closed).toBe(true);
    a.destroy();
  });
});

describe('handshake before the local "connect" event', () => {
  // No simple-peer, o HELLO do remoto pode chegar antes do nosso 'connect'
  // (enquanto peer.connected ainda é false e sendRaw descartaria as respostas).
  const lateConnect = async (optsA = {}, optsB = {}) => {
    const a = createCore(LOW, optsA);  // árbitro: responde HELLO_ACK
    const b = createCore(HIGH, optsB);
    const evA = track(a), evB = track(b);
    const rawA = new FakeSimplePeer(), rawB = new FakeSimplePeer();
    rawA.remote = rawB; rawB.remote = rawA;
    rawA.connected = false;
    new PeerHandle(a, rawA);
    new PeerHandle(b, rawB);   // já conectado: envia HELLO na hora
    await sleep(20);           // HELLO de B chega a A antes do 'connect' de A
    rawA.connected = true;
    rawA.emit('connect');
    await sleep(80);
    return { a, b, evA, evB };
  };

  test('without secret', async () => {
    const { a, b, evA, evB } = await lateConnect();
    expect([evA.errors, evB.errors]).toEqual([[], []]);
    expect([evA.connects, evB.connects]).toEqual([1, 1]);
    a.destroy(); b.destroy();
  });

  test('with secret', async () => {
    const { a, b, evA, evB } = await lateConnect(withSecret('s'), withSecret('s'));
    expect([evA.errors, evB.errors]).toEqual([[], []]);
    expect([evA.connects, evB.connects]).toEqual([1, 1]);
    a.destroy(); b.destroy();
  });
});
