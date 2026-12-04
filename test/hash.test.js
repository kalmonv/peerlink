import { test, expect } from 'vitest';
import crypto from 'node:crypto';
import BrowserPeerlink from '../src/browser.js';
import { createCore, connectPair } from './helpers/fake-peer.js';
import { TYPES } from '../src/core/protocol.js';

// Adapter real do entry de browser (SHA-256 incremental via @noble/hashes)
const browserCrypto = new BrowserPeerlink({ identifier: 'x' }).opts.cryptoAdapter;

const setup = async () => {
  const a = createCore('1'.repeat(40), { env: 'browser', cryptoAdapter: browserCrypto });
  const b = createCore('f'.repeat(40), { env: 'browser', cryptoAdapter: browserCrypto });
  const pair = await connectPair(a, b);
  return { a, b, ...pair };
};

const readAll = async (readable) => {
  const chunks = [];
  const reader = readable.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    chunks.push(value);
  }
};

test('browser createHash is incremental and matches node crypto', () => {
  const data = crypto.randomBytes(1024 * 1024 + 123);
  const h = browserCrypto.createHash('sha256');
  for (let i = 0; i < data.length; i += 7777) h.update(data.subarray(i, i + 7777));
  expect(h.digest('hex')).toBe(crypto.createHash('sha256').update(data).digest('hex'));
  expect(() => browserCrypto.createHash('md5')).toThrow();
});

test('browser adapter: file transfer with hash verification', async () => {
  const { a, b, handleA } = await setup();
  const data = crypto.randomBytes(2 * 1024 * 1024 + 5);
  let sentHash = null;
  const origSend = handleA.peer.send.bind(handleA.peer);
  handleA.peer.send = (buf) => {
    if (buf[0] === TYPES.FILE_END) sentHash = JSON.parse(new TextDecoder().decode(buf.subarray(9))).sha256;
    return origSend(buf);
  };

  const result = new Promise(r => b.on('file', async (_, offer) => {
    const incoming = await offer.accept();
    const errors = [];
    incoming.on('error', e => errors.push(e));
    r({ bytes: await readAll(incoming.stream), errors });
  }));
  await a.sendFile(handleA, data, { name: 'h.bin', hash: true }).promise;
  const { bytes, errors } = await result;

  expect(bytes.equals(data)).toBe(true);
  expect(errors).toEqual([]);
  expect(sentHash).toBe(crypto.createHash('sha256').update(data).digest('hex'));
  a.destroy(); b.destroy();
}, 20000);

test('corrupted data is detected with HASH_MISMATCH', async () => {
  const { a, b, handleA } = await setup();
  const data = crypto.randomBytes(300 * 1024);
  // Corrompe 1 byte do 3º frame de dados em trânsito
  let dataFrames = 0;
  const origSend = handleA.peer.send.bind(handleA.peer);
  handleA.peer.send = (buf) => {
    if (buf[0] === TYPES.FILE_DATA && ++dataFrames === 3) {
      buf = new Uint8Array(buf);
      buf[20] ^= 0xff;
    }
    return origSend(buf);
  };

  const result = new Promise(r => b.on('file', async (_, offer) => {
    const incoming = await offer.accept();
    const errors = [];
    incoming.on('error', e => errors.push(e));
    const readErr = await readAll(incoming.stream).then(() => null, e => e);
    r({ readErr, errors });
  }));
  a.sendFile(handleA, data, { name: 'bad.bin', hash: true });
  const { readErr, errors } = await result;

  expect(readErr?.code).toBe('HASH_MISMATCH');
  expect(errors.map(e => e.code)).toEqual(['HASH_MISMATCH']);
  a.destroy(); b.destroy();
}, 20000);
