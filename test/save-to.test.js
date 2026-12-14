import { test, expect, afterAll } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Writable } from 'node:stream';
import { getGc } from './helpers/gc.js';
import NodePeerlink from '../src/node.js';
import { createCore, connectPair } from './helpers/fake-peer.js';

// Adapters reais do entry do Node (fs + crypto), sem iniciar WebRTC.
const nodeOpts = new NodePeerlink({ identifier: 'x' }).opts;
const { fsAdapter, cryptoAdapter } = nodeOpts;

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'peerlink-saveto-'));
afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

const setup = async ({ env = 'node', withFs = true, chunkSize } = {}) => {
  const extra = chunkSize ? { chunkSize } : {};
  const a = createCore('1'.repeat(40), { cryptoAdapter, fsAdapter, ...extra });
  const b = createCore('f'.repeat(40), { cryptoAdapter, env, fsAdapter: withFs ? fsAdapter : undefined, ...extra });
  const pair = await connectPair(a, b);
  return { a, b, ...pair };
};

// WritableStream que registra o que recebe (e opcionalmente é lento ou falha).
const recorder = ({ delay = 0, failAfter = null } = {}) => {
  const log = { chunks: [], written: 0, closed: 0, aborted: [] };
  const ws = new WritableStream({
    async write(chunk) {
      if (delay) await sleep(delay);
      if (failAfter !== null && log.written >= failAfter) throw new Error('disk full');
      log.chunks.push(Buffer.from(chunk));
      log.written += chunk.length;
    },
    close() { log.closed++; },
    abort(reason) { log.aborted.push(reason); }
  }, { highWaterMark: 1 });
  return { ws, log };
};

// Imita um FileSystemFileHandle: createWritable() devolve um WritableStream cujo
// close() equivale ao commit e abort() descarta (como o FileSystemWritableFileStream).
class FakeFileHandle {
  constructor(opts) { this.opts = opts; this.opened = 0; }
  async createWritable() {
    this.opened++;
    const r = recorder(this.opts);
    this.log = r.log;
    return r.ws;
  }
}

const onFile = (b, fn) => new Promise((resolve, reject) => b.on('file', (_, offer) => {
  Promise.resolve(fn(offer)).then(resolve, reject);
}));

test('saveTo(WritableStream): writes everything, closes once, never aborts', async () => {
  const { a, b, handleA } = await setup();
  const data = crypto.randomBytes(700 * 1024 + 3);
  const { ws, log } = recorder();
  const got = onFile(b, async (offer) => {
    const incoming = await offer.accept({ expectedHash: sha256(data) });
    await incoming.saveTo(ws);
    return incoming;
  });
  await a.sendFile(handleA, data, { name: 'x' }).promise;
  const incoming = await got;
  expect(Buffer.concat(log.chunks).equals(data)).toBe(true);
  expect(log.closed).toBe(1);
  expect(log.aborted).toEqual([]);
  expect(incoming.hash).toBe(sha256(data));
  a.destroy(); b.destroy();
});

test('saveTo respects backpressure: a slow destination slows the sender down', async () => {
  const { a, b, handleA } = await setup();
  const data = crypto.randomBytes(3 * 1024 * 1024);
  const { ws, log } = recorder({ delay: 2 });
  let maxGap = 0;
  const saved = onFile(b, async (offer) => (await offer.accept()).saveTo(ws));
  const tx = a.sendFile(handleA, data, { name: 'x' });
  tx.on('progress', ({ sent }) => { maxGap = Math.max(maxGap, sent - log.written); });
  await tx.promise;
  await saved;
  // Em voo + não gravado: no máximo a janela de créditos (512 KiB) mais o que o pipe segura.
  expect(maxGap).toBeLessThanOrEqual(handleA.flow.initialWindow + 4 * 16384);
  expect(log.written).toBe(data.length);
  a.destroy(); b.destroy();
}, 30000);

test('accept(FileSystemFileHandle, { expectedHash }): writes via createWritable and commits on success', async () => {
  const { a, b, handleA } = await setup({ env: 'browser', withFs: false });
  const data = crypto.randomBytes(200 * 1024);
  const handle = new FakeFileHandle();
  const got = onFile(b, (offer) => offer.accept(handle, { expectedHash: sha256(data) }));
  await a.sendFile(handleA, data, { name: 'x' }).promise;
  const incoming = await got; // resolve só depois de gravado e fechado
  expect(handle.opened).toBe(1);
  expect(handle.log.closed).toBe(1);
  expect(handle.log.aborted).toEqual([]);
  expect(Buffer.concat(handle.log.chunks).equals(data)).toBe(true);
  expect(incoming.hash).toBe(sha256(data));
  a.destroy(); b.destroy();
});

test('HASH_MISMATCH while saving: writable is aborted, never closed', async () => {
  const { a, b, handleA } = await setup({ env: 'browser', withFs: false });
  const data = crypto.randomBytes(200 * 1024);
  const handle = new FakeFileHandle();
  const got = onFile(b, (offer) => offer.accept(handle, { expectedHash: 'f'.repeat(64) }).then(() => null, e => e));
  const sendErr = await a.sendFile(handleA, data, { name: 'x' }).promise.catch(e => e);
  const err = await got;
  expect(err.code).toBe('HASH_MISMATCH');
  expect(sendErr.code).toBe('HASH_MISMATCH');
  expect(handle.log.closed).toBe(0);
  expect(handle.log.aborted.map(e => e.code)).toEqual(['HASH_MISMATCH']);
  a.destroy(); b.destroy();
});

test('connection drop in the middle of saveTo(WritableStream): abort() with PEER_CLOSED', async () => {
  const { a, b, handleA, rawA } = await setup();
  const data = crypto.randomBytes(4 * 1024 * 1024);
  const { ws, log } = recorder();
  const got = onFile(b, async (offer) => {
    const incoming = await offer.accept({ expectedHash: sha256(data) });
    incoming.on('progress', ({ received }) => { if (received > 512 * 1024 && !rawA.destroyed) rawA.destroy(); });
    return incoming.saveTo(ws).then(() => null, e => e);
  });
  const sendErr = await a.sendFile(handleA, data, { name: 'x' }).promise.catch(e => e);
  const err = await got;
  expect(err.code).toBe('PEER_CLOSED');
  expect(sendErr.code).toBe('PEER_CLOSED');
  expect(log.closed).toBe(0);
  expect(log.aborted.map(e => e.code)).toEqual(['PEER_CLOSED']);
  expect(log.written).toBeLessThan(data.length);
  a.destroy(); b.destroy();
});

// Arquivos temporários (.part) que saveTo(path) deixou numa pasta.
const leftovers = (dir) => fs.readdirSync(dir).filter(n => n.endsWith('.part') || n.endsWith('.peerlink-tmp'));

const dropMidway = async (dest, saveOpts) => {
  const { a, b, handleA, rawA } = await setup();
  const data = crypto.randomBytes(4 * 1024 * 1024);
  const got = onFile(b, async (offer) => {
    const incoming = await offer.accept();
    incoming.on('progress', ({ received }) => { if (received > 512 * 1024 && !rawA.destroyed) rawA.destroy(); });
    return incoming.saveTo(dest, saveOpts).then(() => null, e => e);
  });
  a.sendFile(handleA, data, { name: 'x' }).promise.catch(() => {});
  const err = await got;
  a.destroy(); b.destroy();
  return { err, data };
};

test('connection drop in the middle of saveTo(path) (Node): rejects; the existing file is untouched, no temp left', async () => {
  const dir = fs.mkdtempSync(path.join(tmpDir, 'drop-'));
  const dest = path.join(dir, 'partial.bin');
  fs.writeFileSync(dest, 'versão anterior');
  const { err } = await dropMidway(dest);
  expect(err.code).toBe('PEER_CLOSED');
  expect(fs.readFileSync(dest, 'utf8')).toBe('versão anterior');
  expect(leftovers(dir)).toEqual([]);
});

test('connection drop in saveTo(path, { keepPartial }) (Node): the partial goes to the final name, as an exact prefix', async () => {
  const dir = fs.mkdtempSync(path.join(tmpDir, 'keep-'));
  const dest = path.join(dir, 'partial.bin');
  const { err, data } = await dropMidway(dest, { keepPartial: true });
  expect(err.code).toBe('PEER_CLOSED');
  const size = fs.statSync(dest).size;
  expect(size).toBeGreaterThan(0);
  expect(size).toBeLessThan(data.length);
  // O que foi gravado é um prefixo exato dos dados (útil para retomada).
  expect(fs.readFileSync(dest).equals(data.subarray(0, size))).toBe(true);
  expect(leftovers(dir)).toEqual([]);
});

test('HASH_MISMATCH in saveTo(path) (Node): unverified bytes never reach the destination', async () => {
  const dir = fs.mkdtempSync(path.join(tmpDir, 'mismatch-'));
  const dest = path.join(dir, 'plugin.js');
  fs.writeFileSync(dest, 'conteúdo bom');
  const { a, b, handleA } = await setup();
  const data = crypto.randomBytes(256 * 1024);
  const got = onFile(b, (offer) => offer.accept(dest, { expectedHash: '0'.repeat(64) }).then(() => null, e => e));
  await a.sendFile(handleA, data, { name: 'x' }).promise.catch(() => {});
  expect((await got).code).toBe('HASH_MISMATCH');
  expect(fs.readFileSync(dest, 'utf8')).toBe('conteúdo bom');
  expect(leftovers(dir)).toEqual([]);
  a.destroy(); b.destroy();
});

test('saveTo(path) (Node): during the transfer the destination keeps its old content; replaced only at the end', async () => {
  const dir = fs.mkdtempSync(path.join(tmpDir, 'atomic-'));
  const dest = path.join(dir, 'f.bin');
  fs.writeFileSync(dest, 'antigo');
  const { a, b, handleA } = await setup();
  const data = crypto.randomBytes(2 * 1024 * 1024);
  const during = [];
  const got = onFile(b, async (offer) => {
    const incoming = await offer.accept({ expectedHash: sha256(data) });
    incoming.on('progress', () => { if (during.length < 3) during.push(fs.readFileSync(dest, 'utf8')); });
    await incoming.saveTo(dest);
  });
  await a.sendFile(handleA, data, { name: 'x' }).promise;
  await got;
  expect(during.length).toBeGreaterThan(0);
  expect(during.every(c => c === 'antigo')).toBe(true);
  expect(fs.readFileSync(dest).equals(data)).toBe(true);
  expect(leftovers(dir)).toEqual([]);
  a.destroy(); b.destroy();
});

test('saveTo(path) (Node): the sender is acknowledged only after the file is on disk', async () => {
  const dir = fs.mkdtempSync(path.join(tmpDir, 'ack-'));
  const dest = path.join(dir, 'f.bin');
  const { a, b, handleA } = await setup();
  const data = crypto.randomBytes(1024 * 1024);
  let receiverDone = false;
  const got = onFile(b, (offer) => offer.accept(dest, { expectedHash: sha256(data) }).then(() => { receiverDone = true; }));
  await a.sendFile(handleA, data, { name: 'x' }).promise;
  // Nada de "entregue" antes do rename: o arquivo completo já está no nome final.
  expect(fs.existsSync(dest) && fs.readFileSync(dest).equals(data)).toBe(true);
  await got;
  expect(receiverDone).toBe(true);
  expect(leftovers(dir)).toEqual([]);
  a.destroy(); b.destroy();
});

test('saveTo(path) (Node): if the final rename fails, the sender gets ABORTED instead of done', async () => {
  const dir = fs.mkdtempSync(path.join(tmpDir, 'commitfail-'));
  // Um diretório (não vazio) no nome final: o rename do temporário falha.
  const dest = path.join(dir, 'f.bin');
  fs.mkdirSync(dest);
  fs.writeFileSync(path.join(dest, 'dentro.txt'), 'x');
  const { a, b, handleA } = await setup();
  const data = crypto.randomBytes(256 * 1024);
  const recvErrors = [];
  const got = onFile(b, (offer) => offer.accept(dest, { expectedHash: sha256(data) }).then(() => null, e => e));
  const tx = a.sendFile(handleA, data, { name: 'x' });
  const sendErr = await tx.promise.then(() => null, e => e);
  const recvErr = await got;
  expect(recvErr).toBeInstanceOf(Error);
  expect(sendErr && sendErr.code).toBe('ABORTED');
  expect(sendErr.message).toMatch(/could not save/i);
  expect(fs.statSync(dest).isDirectory()).toBe(true);
  expect(leftovers(dir)).toEqual([]);
  a.destroy(); b.destroy();
});

test('saveTo(FileSystemFileHandle): close() failing after verification aborts the sender; no done event', async () => {
  const { a, b, handleA } = await setup({ env: 'browser', withFs: false });
  const data = crypto.randomBytes(200 * 1024);
  const handle = {
    async createWritable() {
      return new WritableStream({
        write() {},
        close() { throw new Error('quota exceeded'); }
      });
    }
  };
  const events = [];
  const got = onFile(b, async (offer) => {
    const incoming = await offer.accept({ expectedHash: sha256(data) });
    incoming.on('done', () => events.push('done'));
    incoming.on('error', (e) => events.push('error'));
    return incoming.saveTo(handle).then(() => null, e => e);
  });
  const sendErr = await a.sendFile(handleA, data, { name: 'x' }).promise.then(() => null, e => e);
  const recvErr = await got;
  expect(recvErr.message).toBe('quota exceeded');
  expect(sendErr.code).toBe('ABORTED');
  expect(events).toEqual(['error']);
  a.destroy(); b.destroy();
});

test('saveTo(path) resuming in place: nothing is copied, no temp file; a crash keeps the progress in the file', async () => {
  const dir = fs.mkdtempSync(path.join(tmpDir, 'inplace-'));
  const dest = path.join(dir, 'f.bin');
  const data = crypto.randomBytes(2 * 1024 * 1024);
  const OFF = 512 * 1024;
  fs.writeFileSync(dest, data.subarray(0, OFF));
  const { a, b, handleA } = await setup();
  const seen = [];
  const got = onFile(b, async (offer) => {
    const incoming = await offer.accept({ expectedHash: sha256(data), offset: OFF, prefix: dest });
    // Durante a retomada o progresso já está em `dest` (sobrevive a uma queda).
    incoming.on('progress', ({ received }) => {
      if (received > OFF + 256 * 1024 && seen.length === 0) seen.push(fs.readdirSync(dir));
    });
    await incoming.saveTo(dest);
  });
  await a.sendFile(handleA, data, { name: 'x' }).promise;
  await got;
  expect(seen).toEqual([['f.bin']]);
  expect(fs.readFileSync(dest).equals(data)).toBe(true);
  a.destroy(); b.destroy();
});

test('a temp file left by a crashed process is replaced, not appended to, and does not survive', async () => {
  const dir = fs.mkdtempSync(path.join(tmpDir, 'stale-'));
  const dest = path.join(dir, 'f.bin');
  fs.writeFileSync(path.join(dir, '.f.bin.peerlink-tmp'), 'resto de uma queda anterior');
  const { a, b, handleA } = await setup();
  const data = crypto.randomBytes(300 * 1024);
  const got = onFile(b, (offer) => offer.accept(dest, { expectedHash: sha256(data) }));
  await a.sendFile(handleA, data, { name: 'x' }).promise;
  await got;
  expect(fs.readFileSync(dest).equals(data)).toBe(true);
  expect(fs.readdirSync(dir)).toEqual(['f.bin']);
  a.destroy(); b.destroy();
});

test.skipIf(process.platform === 'win32')('POSIX: the temp file is private (0600) while receiving; the final file keeps the old mode', async () => {
  const dir = fs.mkdtempSync(path.join(tmpDir, 'mode-'));
  const dest = path.join(dir, 'f.bin');
  fs.writeFileSync(dest, 'antigo');
  fs.chmodSync(dest, 0o640);
  const { a, b, handleA } = await setup();
  const data = crypto.randomBytes(2 * 1024 * 1024);
  const modes = [];
  const got = onFile(b, async (offer) => {
    const incoming = await offer.accept({ expectedHash: sha256(data) });
    incoming.on('progress', () => {
      const tmp = path.join(dir, '.f.bin.peerlink-tmp');
      if (modes.length === 0 && fs.existsSync(tmp)) modes.push(fs.statSync(tmp).mode & 0o777);
    });
    await incoming.saveTo(dest);
  });
  await a.sendFile(handleA, data, { name: 'x' }).promise;
  await got;
  expect(modes).toEqual([0o600]);
  expect(fs.statSync(dest).mode & 0o777).toBe(0o640);
  a.destroy(); b.destroy();
});

test.skipIf(process.platform === 'win32')('POSIX: a symlink planted at the temp name is not followed', async () => {
  const dir = fs.mkdtempSync(path.join(tmpDir, 'symlink-'));
  const victim = path.join(tmpDir, `victim-${Date.now()}.txt`);
  fs.writeFileSync(victim, 'não mexa');
  fs.symlinkSync(victim, path.join(dir, '.f.bin.peerlink-tmp'));
  const { a, b, handleA } = await setup();
  const data = crypto.randomBytes(100 * 1024);
  const got = onFile(b, (offer) => offer.accept(path.join(dir, 'f.bin'), { expectedHash: sha256(data) }));
  await a.sendFile(handleA, data, { name: 'x' }).promise;
  await got;
  expect(fs.readFileSync(victim, 'utf8')).toBe('não mexa');
  expect(fs.readFileSync(path.join(dir, 'f.bin')).equals(data)).toBe(true);
  a.destroy(); b.destroy();
});

test('two saveTo() on the same path at once: the second is refused before touching the file', async () => {
  const dir = fs.mkdtempSync(path.join(tmpDir, 'busy-'));
  const dest = path.join(dir, 'f.bin');
  const w1 = fsAdapter.createWriteStream(dest, 0);
  expect(() => fsAdapter.createWriteStream(dest, 0)).toThrow(/already saving/);
  await w1.abort();
  // Liberado depois do abort(): pode abrir de novo.
  const w2 = fsAdapter.createWriteStream(dest, 0);
  await w2.abort();
  expect(fs.readdirSync(dir)).toEqual([]);
});

test('saveTo(Node Writable): writes in order; on failure the Writable is destroyed', async () => {
  const data = crypto.randomBytes(300 * 1024);
  {
    const { a, b, handleA } = await setup();
    const chunks = [];
    const w = new Writable({ write(c, _e, cb) { chunks.push(Buffer.from(c)); cb(); } });
    const got = onFile(b, (offer) => offer.accept(w, { expectedHash: sha256(data) }));
    await a.sendFile(handleA, data, { name: 'x' }).promise;
    await got;
    expect(Buffer.concat(chunks).equals(data)).toBe(true);
    expect(w.writableFinished).toBe(true);
    a.destroy(); b.destroy();
  }
  {
    const { a, b, handleA } = await setup();
    const w = new Writable({ write(_c, _e, cb) { cb(); } });
    w.on('error', () => {});
    const got = onFile(b, (offer) => offer.accept(w, { expectedHash: '0'.repeat(64) }).then(() => null, e => e));
    await a.sendFile(handleA, data, { name: 'x' }).promise.catch(() => {});
    expect((await got).code).toBe('HASH_MISMATCH');
    expect(w.destroyed).toBe(true);
    expect(w.writableFinished).toBe(false);
    a.destroy(); b.destroy();
  }
});

test('destination write error cancels the transfer (sender gets ABORTED)', async () => {
  const { a, b, handleA } = await setup();
  const data = crypto.randomBytes(1024 * 1024);
  const { ws } = recorder({ failAfter: 100 * 1024 });
  const got = onFile(b, async (offer) => (await offer.accept()).saveTo(ws).then(() => null, e => e));
  const sendErr = await a.sendFile(handleA, data, { name: 'x' }).promise.catch(e => e);
  expect((await got).message).toBe('disk full');
  expect(sendErr.code).toBe('ABORTED');
  a.destroy(); b.destroy();
});

test('createWritable() failure cancels the transfer and rejects saveTo', async () => {
  const { a, b, handleA } = await setup({ env: 'browser', withFs: false });
  const handle = { createWritable: async () => { throw new Error('NotAllowedError'); } };
  const got = onFile(b, async (offer) => (await offer.accept()).saveTo(handle).then(() => null, e => e));
  const sendErr = await a.sendFile(handleA, crypto.randomBytes(100 * 1024), { name: 'x' }).promise.catch(e => e);
  expect((await got).message).toBe('NotAllowedError');
  expect(sendErr.code).toBe('ABORTED');
  a.destroy(); b.destroy();
});

test('usage errors do not consume the transfer: invalid destination, path in the browser', async () => {
  const { a, b, handleA } = await setup({ env: 'browser', withFs: false });
  const data = crypto.randomBytes(64 * 1024);
  const { ws, log } = recorder();
  const got = onFile(b, async (offer) => {
    const incoming = await offer.accept();
    const errs = [
      await incoming.saveTo(42).catch(e => e),
      await incoming.saveTo('./x.bin').catch(e => e),
      await incoming.saveTo(new Writable()).catch(e => e),
    ];
    await incoming.saveTo(ws);
    return errs;
  });
  await a.sendFile(handleA, data, { name: 'x' }).promise;
  const [badType, pathInBrowser, nodeWritableInBrowser] = await got;
  expect(badType).toBeInstanceOf(TypeError);
  expect(pathInBrowser.code).toBe('UNSUPPORTED');
  expect(nodeWritableInBrowser.code).toBe('UNSUPPORTED');
  expect(Buffer.concat(log.chunks).equals(data)).toBe(true);
  a.destroy(); b.destroy();
});

test('200 MB saved to disk with expectedHash: memory stays flat', async () => {
  const CHUNK = 64 * 1024;
  const TOTAL = 200 * 1024 * 1024;
  const N = TOTAL / CHUNK;
  // Dados gerados sob demanda (nunca o arquivo inteiro em memória): bloco base + índice.
  const base = crypto.randomBytes(CHUNK);
  const chunkAt = (i) => {
    const c = new Uint8Array(base);
    new DataView(c.buffer).setUint32(0, i);
    return c;
  };
  const h = crypto.createHash('sha256');
  for (let i = 0; i < N; i++) h.update(chunkAt(i));
  const expectedHash = h.digest('hex');

  const { a, b, handleA } = await setup({ chunkSize: CHUNK });
  const dest = path.join(tmpDir, 'big.bin');
  let i = 0;
  const source = new ReadableStream({
    pull(c) { if (i >= N) c.close(); else c.enqueue(chunkAt(i++)); }
  }, { highWaterMark: 0 });

  // Memória retida (após GC): sem coletar, lixo de outros testes distorce a medida.
  const gc = getGc();
  const mem = () => { gc(); const m = process.memoryUsage(); return m.heapUsed + m.arrayBuffers; };
  const baseline = mem();
  let peak = baseline;
  const sampler = setInterval(() => { peak = Math.max(peak, mem()); }, 100);

  const got = onFile(b, (offer) => offer.accept(dest, { expectedHash }));
  await a.sendFile(handleA, source, { name: 'big.bin', size: TOTAL }).promise;
  const incoming = await got;
  clearInterval(sampler);

  const growth = peak - baseline;
  console.log(`[200 MB] pico de memória acima da base: ${(growth / 1048576).toFixed(1)} MiB`);
  expect(incoming.hash).toBe(expectedHash);
  expect(fs.statSync(dest).size).toBe(TOTAL);
  expect(growth).toBeLessThan(64 * 1024 * 1024);
  fs.rmSync(dest);
  a.destroy(); b.destroy();
}, 180000);
