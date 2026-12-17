import { test, expect, describe, afterAll } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getGc } from './helpers/gc.js';
import NodePeerlink from '../src/node.js';
import PeerHandle from '../src/core/PeerHandle.js';
import { createCore, FakeSimplePeer } from './helpers/fake-peer.js';
import { TYPES, encodeFrame, decodeFrame, AUTH_CONTEXT, PROTOCOL_VERSION } from '../src/core/protocol.js';
import { encodeMeta, decodeMeta } from '../src/core/utils.js';


const nodeOpts = new NodePeerlink({ identifier: 'x' }).opts;
const { fsAdapter } = nodeOpts;
const cryptoAdapter = {
  ...nodeOpts.cryptoAdapter,
  hmacSha256: async (key, msg) => crypto.createHmac('sha256', key).update(msg).digest('hex'),
};

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'peerlink-resume-'));
afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

const LOW = '1'.repeat(40);
const HIGH = 'f'.repeat(40);

// Par conectado; hookA/hookB podem reescrever os frames que cada lado envia
// (ex.: anunciar v2 no HELLO para simular um peer da versão anterior).
const setup = async ({ hookA, hookB, extra = {} } = {}) => {
  const a = createCore(LOW, { cryptoAdapter, fsAdapter, ...extra });
  const b = createCore(HIGH, { cryptoAdapter, fsAdapter, ...extra });
  const connected = Promise.all([
    new Promise(r => a.once('peerconnect', r)),
    new Promise(r => b.once('peerconnect', r)),
  ]);
  const rawA = new FakeSimplePeer();
  const rawB = new FakeSimplePeer();
  rawA.remote = rawB;
  rawB.remote = rawA;
  const sentA = [];
  for (const [raw, hook, log] of [[rawA, hookA, sentA], [rawB, hookB, null]]) {
    const orig = raw.send.bind(raw);
    raw.send = (buf) => {
      const out = (hook && hook(buf)) || buf;
      if (log) log.push(out);
      return orig(out);
    };
  }
  const handleA = new PeerHandle(a, rawA);
  const handleB = new PeerHandle(b, rawB);
  await connected;
  return { a, b, handleA, handleB, rawA, rawB, sentA };
};

// Reescreve o HELLO como o de um peer v2 (1.1.x).
const helloAsV2 = (buf) => {
  if (buf[0] !== TYPES.HELLO) return null;
  const hello = decodeMeta(decodeFrame(buf).payload);
  return encodeFrame(TYPES.HELLO, 0, 0, 0, encodeMeta({ ...hello, v: 2 }));
};

const fileDataBytes = (frames) => frames
  .filter(f => f[0] === TYPES.FILE_DATA)
  .reduce((n, f) => n + f.length - 9, 0);
const frameJson = (frames, type) => {
  const f = frames.find(x => x[0] === type);
  return f ? JSON.parse(new TextDecoder().decode(f.subarray(9))) : null;
};

const recorder = () => {
  const log = { chunks: [], closed: 0, aborted: [] };
  const ws = new WritableStream({
    write(c) { log.chunks.push(Buffer.from(c)); },
    close() { log.closed++; },
    abort(r) { log.aborted.push(r); },
  });
  return { ws, log, bytes: () => Buffer.concat(log.chunks) };
};

// Imita um arquivo do OPFS: createWritable() grava numa cópia (swap) que só vira
// o conteúdo do arquivo no close(); abort() descarta. Com keepExistingData, a
// cópia começa com o conteúdo atual; truncate()/seek() como no FileSystemWritableFileStream.
class FakeOpfsHandle {
  constructor(content = Buffer.alloc(0)) { this.content = content; this.commits = 0; this.aborts = 0; }
  async getFile() { return new Blob([this.content]); }
  async createWritable({ keepExistingData = false } = {}) {
    let buf = keepExistingData ? Buffer.from(this.content) : Buffer.alloc(0);
    let pos = 0;
    const grow = (n) => { if (n > buf.length) { const nb = Buffer.alloc(n); buf.copy(nb); buf = nb; } };
    const ws = new WritableStream({
      write: (chunk) => { grow(pos + chunk.length); Buffer.from(chunk).copy(buf, pos); pos += chunk.length; },
      close: () => { this.content = buf; this.commits++; },
      abort: () => { this.aborts++; },
    });
    ws.truncate = async (size) => { if (size < buf.length) buf = buf.subarray(0, size); else grow(size); pos = Math.min(pos, size); };
    ws.seek = async (p) => { pos = p; };
    return ws;
  }
}

const onFile = (b, fn) => new Promise((resolve, reject) => b.on('file', (_, offer) => {
  Promise.resolve().then(() => fn(offer)).then(resolve, reject);
}));

const DATA = crypto.randomBytes(1024 * 1024 + 3);
const HASH = sha256(DATA);
const OFF = 300001; // fora do alinhamento dos chunks

describe('resume', () => {
  test('Uint8Array source + Blob prefix: only the tail travels, hash covers the whole file', async () => {
    const { a, b, handleA, sentA } = await setup();
    const { ws, bytes } = recorder();
    const progress = [];
    const got = onFile(b, async (offer) => {
      expect(offer.resumable).toBe(true);
      const incoming = await offer.accept({ expectedHash: HASH, offset: OFF, prefix: new Blob([DATA.subarray(0, OFF)]) });
      incoming.on('progress', p => progress.push(p.received));
      await incoming.saveTo(ws);
      return incoming;
    });
    const tx = a.sendFile(handleA, DATA, { name: 'f.bin' });
    const sent = [];
    tx.on('progress', p => sent.push(p.sent));
    await tx.promise;
    const incoming = await got;
    expect(tx.offset).toBe(OFF);
    expect(incoming.offset).toBe(OFF);
    expect(incoming.hash).toBe(HASH);
    expect(bytes().equals(DATA.subarray(OFF))).toBe(true);
    expect(fileDataBytes(sentA)).toBe(DATA.length - OFF);
    expect(frameJson(sentA, TYPES.FILE_END)).toEqual({ sha256: null }); // o remetente não leu o início
    // progress em valores absolutos
    expect(sent[0]).toBeGreaterThan(OFF);
    expect(sent.at(-1)).toBe(DATA.length);
    expect(progress[0]).toBeGreaterThan(OFF);
    expect(progress.at(-1)).toBe(DATA.length);
    a.destroy(); b.destroy();
  });

  test('Blob source + Node path destination (Readable prefix): continues from offset, drops extra bytes', async () => {
    const { a, b, handleA } = await setup();
    const dest = path.join(tmpDir, 'resume-path.bin');
    // Parcial com lixo depois do offset (ex.: escrita interrompida no meio de um chunk)
    fs.writeFileSync(dest, Buffer.concat([DATA.subarray(0, OFF), Buffer.from('lixo-lixo')]));
    const got = onFile(b, (offer) => offer.accept(dest, {
      expectedHash: HASH, offset: OFF, prefix: fs.createReadStream(dest, { end: OFF - 1 }),
    }));
    await a.sendFile(handleA, new Blob([DATA]), { name: 'f.bin' }).promise;
    const incoming = await got;
    expect(incoming.hash).toBe(HASH);
    expect(fs.readFileSync(dest).equals(DATA)).toBe(true);
    a.destroy(); b.destroy();
  });

  test('Node path destination shorter than offset: rejects without touching it (no zero padding)', async () => {
    const { a, b, handleA } = await setup();
    const dir = fs.mkdtempSync(path.join(tmpDir, 'short-'));
    const dest = path.join(dir, 'f.bin');
    fs.writeFileSync(dest, DATA.subarray(0, 10)); // muito menor que OFF
    const got = onFile(b, (offer) => offer.accept(dest, {
      expectedHash: HASH, offset: OFF, prefix: new Blob([DATA.subarray(0, OFF)]),
    }).then(() => null, e => e));
    a.sendFile(handleA, new Blob([DATA]), { name: 'f.bin' }).promise.catch(() => {});
    const err = await got;
    expect(err).toBeInstanceOf(RangeError);
    expect(fs.readFileSync(dest).equals(DATA.subarray(0, 10))).toBe(true);
    expect(fs.readdirSync(dir)).toEqual(['f.bin']);
    a.destroy(); b.destroy();
  });

  test('full flow with OPFS: drop + keepPartial commits the prefix; resume from a path source finishes it', async () => {
    const src = path.join(tmpDir, 'src.bin');
    fs.writeFileSync(src, DATA);
    const handle = new FakeOpfsHandle();

    // 1ª tentativa: cai no meio; keepPartial guarda o que foi gravado.
    {
      const { a, b, handleA, rawA } = await setup();
      const got = onFile(b, async (offer) => {
        const incoming = await offer.accept({ expectedHash: HASH });
        incoming.on('progress', ({ received }) => { if (received > 400 * 1024 && !rawA.destroyed) rawA.destroy(); });
        return incoming.saveTo(handle, { keepPartial: true }).then(() => null, e => e);
      });
      a.sendFile(handleA, src, { name: 'f.bin' }).promise.catch(() => {});
      expect((await got).code).toBe('PEER_CLOSED');
      expect(handle.commits).toBe(1);
      expect(handle.aborts).toBe(0);
      expect(handle.content.length).toBeGreaterThan(0);
      expect(handle.content.length).toBeLessThan(DATA.length);
      expect(handle.content.equals(DATA.subarray(0, handle.content.length))).toBe(true);
      a.destroy(); b.destroy();
    }
    // 2ª tentativa (outra conexão): retoma do que está no arquivo.
    {
      const { a, b, handleA, sentA } = await setup();
      const have = handle.content.length;
      const got = onFile(b, async (offer) => offer.accept(handle, {
        expectedHash: HASH, offset: have, prefix: await handle.getFile(), keepPartial: true,
      }));
      await a.sendFile(handleA, src, { name: 'f.bin' }).promise;
      const incoming = await got;
      expect(incoming.hash).toBe(HASH);
      expect(handle.content.equals(DATA)).toBe(true);
      expect(handle.commits).toBe(2);
      expect(fileDataBytes(sentA)).toBe(DATA.length - have);
      a.destroy(); b.destroy();
    }
  });

  test('corrupted prefix: HASH_MISMATCH at the end, session aborted and the partial emptied with keepPartial', async () => {
    const { a, b, handleA } = await setup();
    const bad = Buffer.from(DATA.subarray(0, OFF));
    bad[1234] ^= 0xff;
    const handle = new FakeOpfsHandle(bad);
    const got = onFile(b, async (offer) => offer.accept(handle, {
      expectedHash: HASH, offset: OFF, prefix: await handle.getFile(), keepPartial: true,
    }).then(() => null, e => e));
    const sendErr = await a.sendFile(handleA, DATA, { name: 'f.bin' }).promise.catch(e => e);
    const err = await got;
    expect(err.code).toBe('HASH_MISMATCH');
    expect(sendErr.code).toBe('HASH_MISMATCH');
    expect(handle.aborts).toBe(1);
    // A sessão da retomada é abortada; uma sessão nova e vazia esvazia o parcial
    // (senão cada retomada baixaria o resto e falharia de novo).
    expect(handle.commits).toBe(1);
    expect(handle.content.length).toBe(0);
    expect(err.partialDiscarded).toBe(true);
    a.destroy(); b.destroy();
  });

  test('corrupted prefix into a Node path with keepPartial: the partial is emptied, no temp file left', async () => {
    const { a, b, handleA } = await setup();
    const dir = fs.mkdtempSync(path.join(tmpDir, 'poison-'));
    const dest = path.join(dir, 'f.bin');
    const bad = Buffer.from(DATA.subarray(0, OFF));
    bad[1234] ^= 0xff;
    fs.writeFileSync(dest, bad);
    const got = onFile(b, (offer) => offer.accept(dest, {
      expectedHash: HASH, offset: OFF, prefix: new Blob([bad]), keepPartial: true,
    }).then(() => null, e => e));
    await a.sendFile(handleA, new Blob([DATA]), { name: 'f.bin' }).promise.catch(() => {});
    const err = await got;
    expect(err.code).toBe('HASH_MISMATCH');
    expect(err.partialDiscarded).toBe(true);
    expect(fs.statSync(dest).size).toBe(0);
    expect(fs.readdirSync(dir)).toEqual(['f.bin']);
    a.destroy(); b.destroy();
  });

  test('corrupted prefix without keepPartial: the partial is left alone', async () => {
    const { a, b, handleA } = await setup();
    const bad = Buffer.from(DATA.subarray(0, OFF));
    bad[1234] ^= 0xff;
    const handle = new FakeOpfsHandle(bad);
    const got = onFile(b, async (offer) => offer.accept(handle, {
      expectedHash: HASH, offset: OFF, prefix: await handle.getFile(),
    }).then(() => null, e => e));
    await a.sendFile(handleA, DATA, { name: 'f.bin' }).promise.catch(() => {});
    const err = await got;
    expect(err.code).toBe('HASH_MISMATCH');
    expect(err.partialDiscarded).toBeUndefined();
    expect(handle.commits).toBe(0);
    expect(handle.content.equals(bad)).toBe(true);
    a.destroy(); b.destroy();
  });

  test('accept() validation: offset range, expectedHash, prefix length; failures do not consume the offer', async () => {
    const { a, b, handleA } = await setup();
    const got = onFile(b, async (offer) => {
      const errs = {};
      const tryAccept = async (key, opts) => { errs[key] = await offer.accept(opts).then(() => null, e => e); };
      await tryAccept('offsetTooBig', { expectedHash: HASH, offset: DATA.length, prefix: new Blob([DATA]) });
      await tryAccept('negative', { expectedHash: HASH, offset: -1 });
      await tryAccept('fraction', { expectedHash: HASH, offset: 1.5 });
      await tryAccept('noHash', { offset: OFF, prefix: new Blob([DATA.subarray(0, OFF)]) });
      await tryAccept('noPrefix', { expectedHash: HASH, offset: OFF });
      await tryAccept('shortBlob', { expectedHash: HASH, offset: OFF, prefix: new Blob([DATA.subarray(0, OFF - 1)]) });
      await tryAccept('longStream', { expectedHash: HASH, offset: OFF, prefix: new Blob([DATA]).stream() });
      await tryAccept('shortStream', { expectedHash: HASH, offset: OFF, prefix: new Blob([DATA.subarray(0, 10)]).stream() });
      await tryAccept('badType', { expectedHash: HASH, offset: OFF, prefix: 42 });
      // Depois de tudo isso a oferta continua aceitável (aqui, do zero).
      const incoming = await offer.accept({ expectedHash: HASH });
      const { ws, bytes } = recorder();
      await incoming.saveTo(ws);
      return { errs, bytes: bytes() };
    });
    await a.sendFile(handleA, DATA, { name: 'f.bin' }).promise;
    const { errs, bytes } = await got;
    expect(errs.offsetTooBig).toBeInstanceOf(RangeError);
    expect(errs.negative).toBeInstanceOf(RangeError);
    expect(errs.fraction).toBeInstanceOf(RangeError);
    expect(errs.noHash).toBeInstanceOf(TypeError);
    expect(errs.noPrefix).toBeInstanceOf(TypeError);
    expect(errs.shortBlob).toBeInstanceOf(RangeError);
    expect(errs.longStream).toBeInstanceOf(RangeError);
    expect(errs.shortStream).toBeInstanceOf(RangeError);
    expect(errs.badType).toBeInstanceOf(TypeError);
    expect(bytes.equals(DATA)).toBe(true);
    a.destroy(); b.destroy();
  });

  test('resumable only for seekable sources with a known size', async () => {
    const { a, b, handleA } = await setup();
    const offers = [];
    b.on('file', (_, offer) => { offers.push(offer); offer.reject('x'); });
    const stream = () => new Blob([DATA]).stream();
    await Promise.allSettled([
      a.sendFile(handleA, stream(), { name: 'stream-no-size' }).promise,
      a.sendFile(handleA, stream(), { name: 'stream-with-size', size: DATA.length }).promise,
      a.sendFile(handleA, DATA, { name: 'bytes' }).promise,
      a.sendFile(handleA, new Blob([]), { name: 'empty' }).promise,
    ]);
    expect(Object.fromEntries(offers.map(o => [o.name, o.resumable]))).toEqual({
      'stream-no-size': false, 'stream-with-size': false, bytes: true, empty: false,
    });
    a.destroy(); b.destroy();
  });

  test('a forged offer with resumable but no size is not resumable', async () => {
    const { a, b, rawA } = await setup();
    const offerP = new Promise(r => b.on('file', (_, o) => r(o)));
    rawA.send(encodeFrame(TYPES.FILE_OFFER, 0, 2, 0, encodeMeta({ name: 'x', size: null, resumable: true })));
    const offer = await offerP;
    expect(offer.resumable).toBe(false);
    expect((await offer.accept({ expectedHash: HASH, offset: 5, prefix: new Uint8Array(5) }).catch(e => e)).code).toBe('UNSUPPORTED');
    a.destroy(); b.destroy();
  });

  test('sender refuses an invalid offset in FILE_ACCEPT (PROTOCOL, no data sent)', async () => {
    for (const [source, offset] of [[DATA, DATA.length], [DATA, 0], [DATA, 'x'], [new Blob([DATA]).stream(), 10]]) {
      const { a, b, handleA, rawB, sentA } = await setup();
      b.on('file', (_, offer) => {
        rawB.send(encodeFrame(TYPES.FILE_ACCEPT, 0, offer.id, 0, encodeMeta({ offset })));
      });
      const err = await a.sendFile(handleA, source, { name: 'x', size: DATA.length }).promise.catch(e => e);
      expect(err.code).toBe('PROTOCOL');
      expect(fileDataBytes(sentA)).toBe(0);
      a.destroy(); b.destroy();
    }
  });

  test('memory stays flat while hashing a large prefix (120 MB from disk)', async () => {
    const CHUNK = 64 * 1024;
    const TOTAL = 128 * 1024 * 1024;
    const OFFSET = 120 * 1024 * 1024;
    const src = path.join(tmpDir, 'big-src.bin');
    const base = crypto.randomBytes(CHUNK);
    const h = crypto.createHash('sha256');
    const fd = fs.openSync(src, 'w');
    for (let i = 0; i < TOTAL / CHUNK; i++) {
      base.writeUInt32BE(i, 0);
      fs.writeSync(fd, base);
      h.update(base);
    }
    fs.closeSync(fd);
    const expectedHash = h.digest('hex');

    const { a, b, handleA } = await setup({ extra: { chunkSize: CHUNK } });
    let tail = 0;
    const sink = new WritableStream({ write(c) { tail += c.length; } });
    const gc = getGc();
    const mem = () => { gc(); const m = process.memoryUsage(); return m.heapUsed + m.arrayBuffers; };
    const baseline = mem();
    let peak = baseline;
    const sampler = setInterval(() => { peak = Math.max(peak, mem()); }, 100);
    const got = onFile(b, (offer) => offer.accept(sink, {
      expectedHash, offset: OFFSET, prefix: fs.createReadStream(src, { end: OFFSET - 1 }),
    }));
    await a.sendFile(handleA, src, { name: 'big' }).promise;
    const incoming = await got;
    clearInterval(sampler);
    console.log(`[prefixo 120 MB] pico de memória acima da base: ${((peak - baseline) / 1048576).toFixed(1)} MiB`);
    expect(incoming.hash).toBe(expectedHash);
    expect(tail).toBe(TOTAL - OFFSET);
    expect(peak - baseline).toBeLessThan(64 * 1024 * 1024);
    a.destroy(); b.destroy();
  }, 180000);
});

describe('compatibility with v2 peers', () => {
  test('v3 sender → v2 receiver: offer is exactly the 1.1 offer, transfer works', async () => {
    const { a, b, handleA, sentA } = await setup({ hookB: helloAsV2 });
    expect(handleA.protocolVersion).toBe(2);
    const got = onFile(b, async (offer) => {
      const { ws, bytes } = recorder();
      await (await offer.accept()).saveTo(ws);
      return bytes();
    });
    await a.sendFile(handleA, DATA, { name: 'f.bin' }).promise;
    expect((await got).equals(DATA)).toBe(true);
    expect(Object.keys(frameJson(sentA, TYPES.FILE_OFFER)).sort()).toEqual(['hash', 'mime', 'name', 'size']);
    a.destroy(); b.destroy();
  });

  test('v2 sender → v3 receiver: no resume offered; accept({ offset }) is UNSUPPORTED and does not consume the offer', async () => {
    // B anuncia v2 para A: A negocia v2 e se comporta como um remetente v2.
    const { a, b, handleA } = await setup({ hookB: helloAsV2 });
    const got = onFile(b, async (offer) => {
      const err = await offer.accept({ expectedHash: HASH, offset: OFF, prefix: new Blob([DATA.subarray(0, OFF)]) }).catch(e => e);
      const incoming = await offer.accept({ expectedHash: HASH });
      const { ws, bytes } = recorder();
      await incoming.saveTo(ws);
      return { offer, err, bytes: bytes() };
    });
    await a.sendFile(handleA, DATA, { name: 'f.bin' }).promise;
    const { offer, err, bytes } = await got;
    expect(offer.resumable).toBe(false);
    expect(err.code).toBe('UNSUPPORTED');
    expect(bytes.equals(DATA)).toBe(true);
    a.destroy(); b.destroy();
  });

  test('protocol-derived strings stay fixed: auth context is v2 and the room does not depend on the version', async () => {
    expect(PROTOCOL_VERSION).toBe(4);
    expect(AUTH_CONTEXT).toBe('peerlink-auth-v2');
    const src = fs.readFileSync(new URL('../src/core/PeerHandle.js', import.meta.url), 'utf8')
      + fs.readFileSync(new URL('../src/core/Peerlink.js', import.meta.url), 'utf8')
      + fs.readFileSync(new URL('../src/core/tracker.js', import.meta.url), 'utf8');
    // Nenhuma string derivada da versão atual (ex.: 'peerlink-auth-v' + PROTOCOL_VERSION).
    expect(src).not.toMatch(/['"`][^'"`]*['"`]\s*\+\s*PROTOCOL_VERSION/);
    // Em template strings, só na mensagem de erro de versão incompatível.
    const templated = src.split('\n').filter(l => /\$\{\s*PROTOCOL_VERSION\s*\}/.test(l));
    expect(templated.length).toBe(1);
    expect(templated[0]).toContain('this peer speaks');
  });

  test('with a secret, a v3 peer authenticates with a v2 peer (proof computed with the v2 context)', async () => {
    const hellos = {};
    let proofA = null;
    const capture = (who) => (buf) => {
      if (buf[0] === TYPES.HELLO) hellos[who] = decodeMeta(decodeFrame(buf).payload);
      if (buf[0] === TYPES.AUTH && who === 'A') proofA = decodeMeta(decodeFrame(buf).payload).proof;
      if (who === 'B') return helloAsV2(buf);
      return null;
    };
    const { a, b, handleA, handleB } = await setup({ hookA: capture('A'), hookB: capture('B'), extra: { secret: 'segredo' } });
    expect(handleA.authenticated && handleB.authenticated).toBe(true);
    expect(handleA.protocolVersion).toBe(2);
    expect(handleB.protocolVersion).toBe(PROTOCOL_VERSION);
    // A prova de A é exatamente a que um peer 1.1 (v2) calcularia e conferiria.
    const msg = ['peerlink-auth-v2', LOW, HIGH, hellos.A.nonce, hellos.B.nonce, '', ''].join('|');
    expect(proofA).toBe(crypto.createHmac('sha256', 'segredo').update(msg).digest('hex'));
    const got = new Promise(r => b.once('msg', (_, m) => r(m.data)));
    await a.send(handleA, 'oi');
    expect(await got).toBe('oi');
    await sleep(5);
    a.destroy(); b.destroy();
  });
});
