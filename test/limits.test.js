import { test, expect, describe } from 'vitest';
import crypto from 'node:crypto';
import PeerlinkCore from '../src/core/Peerlink.js';
import { createCore, connectPair } from './helpers/fake-peer.js';
import { encodeFrame, TYPES, FLAGS } from '../src/core/protocol.js';
import { encodeJSON, sanitizeFileName } from '../src/core/utils.js';

const cryptoAdapter = {
  sha1: async (s) => crypto.createHash('sha1').update(s).digest('hex'),
  sha256: async (u8) => crypto.createHash('sha256').update(u8).digest('hex'),
  createHash: (algo) => crypto.createHash(algo),
};

const setup = async (optsA = {}, optsB = {}) => {
  const a = createCore('1'.repeat(40), { cryptoAdapter, ...optsA });
  const b = createCore('f'.repeat(40), { cryptoAdapter, ...optsB });
  const errA = [], errB = [];
  a.on('error', e => errA.push(e));
  b.on('error', e => errB.push(e));
  const pair = await connectPair(a, b);
  return { a, b, errA, errB, ...pair };
};

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const readAll = async (readable) => {
  const chunks = [];
  const reader = readable.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    chunks.push(value);
  }
};
// Captura os frames de um tipo recebidos por um lado (antes do processamento).
const spyFrames = (handle, type) => {
  const frames = [];
  const orig = handle._onData.bind(handle);
  handle._onData = (buf) => { if (buf[0] === type) frames.push(buf); orig(buf); };
  return frames;
};

describe('options validation', () => {
  const make = (o) => () => new PeerlinkCore({ identifier: 'x', ...o });
  test('rejects invalid values', () => {
    expect(make({ chunkSize: 100 })).toThrow(RangeError);
    expect(make({ chunkSize: 70000 })).toThrow(RangeError);
    expect(make({ chunkSize: 2048.5 })).toThrow(RangeError);
    expect(make({ maxMessageSize: 0 })).toThrow(RangeError);
    expect(make({ fileOptions: { maxFileSize: -1 } })).toThrow(RangeError);
    expect(make({ fileOptions: { verifyHash: 'yes' } })).toThrow(TypeError);
  });
  test('applies defaults and merges fileOptions', () => {
    const p = new PeerlinkCore({ identifier: 'x', fileOptions: { maxFileSize: 10 } });
    expect(p.opts.chunkSize).toBe(16 * 1024);
    expect(p.opts.maxMessageSize).toBe(16 * 1024 * 1024);
    expect(p.opts.fileOptions).toEqual({ verifyHash: true, maxFileSize: 10, maxBlobSize: 512 * 1024 * 1024 });
  });
});

describe('sanitizeFileName', () => {
  test.each([
    ['../../etc/passwd', 'passwd'],
    ['C:\\Windows\\system32\\evil.dll', 'evil.dll'],
    ['..', 'file'],
    ['', 'file'],
    [null, 'file'],
    ['.bashrc', 'bashrc'],
    ['nome. ', 'nome'],
    ['a<b>c:d"e|f?g*h.txt', 'a_b_c_d_e_f_g_h.txt'],
    ['bad\x00name\x1f.txt', 'bad_name_.txt'],
    ['CON', '_CON'],
    ['nul.txt', '_nul.txt'],
    ['COM1.log', '_COM1.log'],
    ['console.txt', 'console.txt'],
    ['relatório final.pdf', 'relatório final.pdf'],
  ])('%j -> %j', (input, expected) => {
    expect(sanitizeFileName(input)).toBe(expected);
  });
  test('limits length to 255 keeping the extension', () => {
    const out = sanitizeFileName('a'.repeat(400) + '.tar.gz');
    expect(out.length).toBe(255);
    expect(out.endsWith('.gz')).toBe(true);
  });
});

describe('messages', () => {
  test('sending above maxMessageSize fails locally with TOO_LARGE', async () => {
    const { a, b, handleA } = await setup({ maxMessageSize: 1024 });
    await expect(a.send(handleA, 'x'.repeat(2000))).rejects.toMatchObject({ code: 'TOO_LARGE' });
    expect(handleA.msg.inFlight.size).toBe(0);
    a.destroy(); b.destroy();
  });

  test('receiver drops an oversized message, aborts the sender, and keeps working', async () => {
    const { a, b, errB, handleA } = await setup({}, { maxMessageSize: 64 * 1024 });
    const msgs = [];
    b.on('msg', (_, m) => msgs.push(m.data));

    // Acima da janela (o ABORT chega durante o envio) e abaixo dela (chega depois
    // do último frame, antes do ACK): nos dois casos o remetente recebe o motivo.
    for (const size of [2 * 1024 * 1024, 200 * 1024]) {
      await expect(a.send(handleA, 'x'.repeat(size)))
        .rejects.toMatchObject({ code: 'TOO_LARGE', message: 'Message exceeds maxMessageSize' });
    }
    expect(errB.map(e => e.code)).toEqual(['TOO_LARGE', 'TOO_LARGE']);

    await a.send(handleA, 'still works');
    await sleep(20);
    expect(msgs).toEqual(['still works']);
    expect(handleA.flow.credits.size).toBe(0);
    a.destroy(); b.destroy();
  });

  test('a message exactly at the limit is accepted', async () => {
    const { a, b, handleA } = await setup({}, { maxMessageSize: 64 * 1024 });
    const got = new Promise(r => b.on('msg', (_, m) => r(m.data)));
    const payload = new Uint8Array(64 * 1024).fill(7);
    await a.send(handleA, payload);
    expect((await got).length).toBe(64 * 1024);
    a.destroy(); b.destroy();
  });
});

describe('files', () => {
  test('hash is on by default (fileOptions.verifyHash)', async () => {
    const { a, b, handleA } = await setup();
    const offerP = new Promise(r => b.on('file', (_, offer) => { r(offer); offer.reject(); }));
    a.sendFile(handleA, new Uint8Array(10), { name: 'x' });
    expect((await offerP).hash).toBe(true);
    a.destroy(); b.destroy();
  });

  test('offers above maxFileSize are rejected without reaching the app', async () => {
    const { a, b, handleA } = await setup({}, { fileOptions: { maxFileSize: 1000 } });
    let fired = false;
    b.on('file', () => { fired = true; });
    const tx = a.sendFile(handleA, new Uint8Array(2000), { name: 'big' });
    await expect(tx.promise).rejects.toMatchObject({ code: 'REJECTED', message: 'File too large' });
    expect(fired).toBe(false);
    a.destroy(); b.destroy();
  });

  test('unknown-size stream is cut at maxFileSize with TOO_LARGE', async () => {
    const { a, b, handleA } = await setup({}, { fileOptions: { maxFileSize: 100 * 1024 } });
    const result = new Promise(r => b.on('file', async (_, offer) => {
      expect(offer.size).toBe(null);
      const incoming = await offer.accept();
      const errs = [];
      incoming.on('error', e => errs.push(e));
      const readErr = await readAll(incoming.stream).then(() => null, e => e);
      r({ readErr, errs });
    }));
    const source = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(2 * 1024 * 1024)); c.close(); } });
    const tx = a.sendFile(handleA, source, { name: 'stream.bin', hash: false });

    const { readErr, errs } = await result;
    expect(readErr.code).toBe('TOO_LARGE');
    expect(errs.map(e => e.code)).toEqual(['TOO_LARGE']);
    // o remetente recebe o código do receptor
    await expect(tx.promise).rejects.toMatchObject({ code: 'TOO_LARGE' });
    a.destroy(); b.destroy();
  });

  test('sender detects a source larger or smaller than opts.size and aborts the receiver', async () => {
    for (const [declared, actual, msg] of [[500, 1000, /larger than the declared size/], [2000, 1000, /declared size was 2000/]]) {
      const { a, b, handleA } = await setup();
      const recvErr = new Promise(r => b.on('file', async (_, offer) => {
        const incoming = await offer.accept();
        incoming.on('error', r);
        readAll(incoming.stream).catch(() => {});
      }));
      const tx = a.sendFile(handleA, new Uint8Array(actual), { name: 'x', size: declared });
      await expect(tx.promise).rejects.toMatchObject({ code: 'PROTOCOL', message: expect.stringMatching(msg) });
      const err = await recvErr;
      expect(err.code).toBe('PROTOCOL'); // código do remetente propagado no ABORT
      expect(err.message).toMatch(msg);
      a.destroy(); b.destroy();
    }
  });

  test('receiver rejects data beyond the declared size and END with wrong size', async () => {
    const { a, b, handleB, rawA } = await setup();
    const aborts = spyFrames(a.peers.get(b.id), TYPES.ABORT);
    const errs = [];
    const accepted = new Promise(r => b.on('file', async (_, offer) => {
      const incoming = await offer.accept();
      incoming.on('error', e => errs.push(e));
      incoming.stream.getReader().closed.catch(() => {});
      r();
    }));
    // canal 2: mente o tamanho (10) e manda 20 bytes
    rawA.send(encodeFrame(TYPES.FILE_OFFER, 0, 2, 0, encodeJSON({ name: 'x', size: 10, mime: 'a/b', hash: false })));
    await accepted;
    rawA.send(encodeFrame(TYPES.FILE_DATA, 0, 2, 0, new Uint8Array(20)));
    await sleep(20);
    expect(errs.map(e => [e.code, e.message])).toEqual([['PROTOCOL', 'Received more data than the declared size (10 bytes)']]);
    expect(aborts.length).toBe(1);
    expect(handleB.files.transfers.size).toBe(0);
    a.destroy(); b.destroy();
  });

  test('END before all declared bytes arrived is a PROTOCOL error', async () => {
    const { a, b, rawA } = await setup();
    const errs = [];
    const accepted = new Promise(r => b.on('file', async (_, offer) => {
      const incoming = await offer.accept();
      incoming.on('error', e => errs.push(e));
      incoming.stream.getReader().closed.catch(() => {});
      r();
    }));
    rawA.send(encodeFrame(TYPES.FILE_OFFER, 0, 2, 0, encodeJSON({ name: 'x', size: 10, hash: false })));
    await accepted;
    rawA.send(encodeFrame(TYPES.FILE_DATA, 0, 2, 0, new Uint8Array(4)));
    rawA.send(encodeFrame(TYPES.FILE_END, FLAGS.FIN, 2, 1, encodeJSON({})));
    await sleep(20);
    expect(errs.map(e => e.message)).toEqual(['File ended at 4 bytes, declared size was 10']);
    a.destroy(); b.destroy();
  });

  test('announced hash missing from END is HASH_MISMATCH; verifyHash:false skips the check', async () => {
    for (const verifyHash of [true, false]) {
      const { a, b, rawA } = await setup({}, { fileOptions: { verifyHash } });
      const outcome = new Promise(r => b.on('file', async (_, offer) => {
        const incoming = await offer.accept();
        incoming.on('error', e => r(e.code));
        incoming.on('done', () => r('done'));
        readAll(incoming.stream).catch(() => {});
      }));
      rawA.send(encodeFrame(TYPES.FILE_OFFER, 0, 2, 0, encodeJSON({ name: 'x', size: 3, hash: true })));
      await sleep(10);
      rawA.send(encodeFrame(TYPES.FILE_DATA, 0, 2, 0, new Uint8Array(3)));
      rawA.send(encodeFrame(TYPES.FILE_END, FLAGS.FIN, 2, 1, encodeJSON({})));
      expect(await outcome).toBe(verifyHash ? 'HASH_MISMATCH' : 'done');
      a.destroy(); b.destroy();
    }
  });

  test.each([
    ['negative size', { name: 'x', size: -1 }],
    ['fractional size', { name: 'x', size: 1.5 }],
    ['string size', { name: 'x', size: '10' }],
    ['missing size', { name: 'x' }],
    ['non-string name', { name: { evil: 1 }, size: 1 }],
    ['array', [1, 2]],
    ['malformed sha256', { name: 'x', size: 1, sha256: 'abc' }],
    ['non-string sha256', { name: 'x', size: 1, sha256: 42 }],
  ])('invalid offer (%s) is rejected with PROTOCOL', async (_, offer) => {
    const { a, b, errB, rawA } = await setup();
    const rejects = spyFrames(a.peers.get(b.id), TYPES.FILE_REJECT);
    let fired = false;
    b.on('file', () => { fired = true; });
    rawA.send(encodeFrame(TYPES.FILE_OFFER, 0, 2, 0, encodeJSON(offer)));
    await sleep(20);
    expect(fired).toBe(false);
    expect(errB.map(e => e.code)).toEqual(['PROTOCOL']);
    expect(rejects.length).toBe(1);
    a.destroy(); b.destroy();
  });

  test('offer exposes only validated fields with a sanitized name', async () => {
    const { a, b, rawA } = await setup();
    const offerP = new Promise(r => b.on('file', (_, o) => r(o)));
    rawA.send(encodeFrame(TYPES.FILE_OFFER, 0, 2, 0, encodeJSON({ name: '../../CON', size: 5, mime: 'text/plain', hash: false, extra: 'x' })));
    const offer = await offerP;
    expect(offer.name).toBe('_CON');
    expect(offer.extra).toBeUndefined();
    expect(Object.keys(offer).sort()).toEqual(['accept', 'hash', 'id', 'mime', 'name', 'reject', 'resumable', 'sha256', 'size']);
    expect(offer.sha256).toBe(null);
    a.destroy(); b.destroy();
  });
});

describe('metadata and frames', () => {
  test('metadata above 64 KiB fails locally with TOO_LARGE', async () => {
    const { a, b, handleA } = await setup();
    await expect(a.createStream(handleA, { big: 'x'.repeat(70 * 1024) })).rejects.toMatchObject({ code: 'TOO_LARGE' });
    expect(() => a.sendFile(handleA, new Uint8Array(1), { name: 'x'.repeat(70 * 1024) })).toThrow(expect.objectContaining({ code: 'TOO_LARGE' }));
    a.destroy(); b.destroy();
  });

  test('a frame above the maximum size is dropped with PROTOCOL', async () => {
    const { a, b, errB, rawA } = await setup();
    const msgs = [];
    b.on('msg', (_, m) => msgs.push(m));
    rawA.send(encodeFrame(TYPES.MSG, FLAGS.FIN, 2, 0, new Uint8Array(64 * 1024 + 1)));
    await sleep(20);
    expect(msgs).toEqual([]);
    expect(errB.map(e => e.message)).toEqual([`Frame too large: ${9 + 64 * 1024 + 1} bytes`]);
    a.destroy(); b.destroy();
  });

  test('stream with no "stream" handler is refused and the writer fails', async () => {
    const { a, b, handleA } = await setup();
    const ws = await a.createStream(handleA, {});
    await sleep(20);
    const writer = ws.getWriter();
    await expect(writer.write(new Uint8Array(10))).rejects.toMatchObject({ code: 'ABORTED' });
    a.destroy(); b.destroy();
  });

  test('invalid stream metadata is refused with PROTOCOL', async () => {
    const { a, b, errB, rawA } = await setup();
    let fired = false;
    b.on('stream', () => { fired = true; });
    rawA.send(encodeFrame(TYPES.STREAM_OPEN, 0, 2, 0, new TextEncoder().encode('{not json')));
    await sleep(20);
    expect(fired).toBe(false);
    expect(errB.map(e => e.code)).toEqual(['PROTOCOL']);
    a.destroy(); b.destroy();
  });
});
