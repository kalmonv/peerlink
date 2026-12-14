import { test, expect, describe } from 'vitest';
import crypto from 'node:crypto';
import { createCore, connectPair } from './helpers/fake-peer.js';
import { encodeFrame, decodeFrame, TYPES, FLAGS } from '../src/core/protocol.js';
import { encodeJSON, decodeMeta } from '../src/core/utils.js';
import { MAX_INCOMPLETE_MESSAGES, _globalPendingBytes } from '../src/core/messaging.js';
import { MAX_INCOMING_STREAMS } from '../src/core/streams.js';

// Limites de memória contra um peer que manda dados sem nunca terminar:
// mensagens incompletas, streams não lidos e blob() de arquivo sem tamanho.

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

// ABORTs que A recebeu: [{ channelId, code }].
const spyAborts = (handle) => {
  const aborts = [];
  const orig = handle._onData.bind(handle);
  handle._onData = (buf) => {
    if (buf[0] === TYPES.ABORT) {
      const f = decodeFrame(buf);
      aborts.push({ channelId: f.channelId, code: decodeMeta(f.payload).code });
    }
    orig(buf);
  };
  return aborts;
};

// Primeiro frame de uma mensagem de texto: subtipo 0 + dados.
const firstMsgFrame = (channelId, bytes, fin = false) => {
  const payload = new Uint8Array(bytes);
  payload[0] = 0;
  return encodeFrame(TYPES.MSG, fin ? FLAGS.FIN : 0, channelId, 0, payload);
};

describe('message reassembly: stall deadline and process-wide budget', () => {
  // Frame seguinte de uma mensagem já aberta (sem o byte de subtipo).
  const nextMsgFrame = (channelId, seq, bytes, fin = false) =>
    encodeFrame(TYPES.MSG, fin ? FLAGS.FIN : 0, channelId, seq, new Uint8Array(bytes));

  test('an incomplete message that stops receiving data is discarded after messageTimeout (sender: ABORTED, receiver: TIMEOUT)', async () => {
    const { a, b, errB, rawA, handleA, handleB } = await setup({}, { messageTimeout: 400 });
    const aborts = spyAborts(handleA);
    rawA.send(firstMsgFrame(2, 1000));
    await sleep(50);
    expect(handleB.msg.recvBuffers.size).toBe(1);
    await sleep(700);
    expect(handleB.msg.recvBuffers.size).toBe(0);
    expect(handleB.msg.pendingBytes).toBe(0);
    expect(aborts).toEqual([{ channelId: 2, code: 'ABORTED' }]);
    expect(errB.map(e => e.code)).toEqual(['TIMEOUT']);
    // Frames atrasados da mensagem descartada são ignorados.
    rawA.send(nextMsgFrame(2, 1, 10, true));
    await sleep(20);
    expect(handleB.msg.recvBuffers.size).toBe(0);
    a.destroy(); b.destroy();
  });

  test('a message that keeps receiving data is not discarded, however long it takes', async () => {
    const { a, b, errB, rawA, handleB } = await setup({}, { messageTimeout: 400 });
    let delivered = null;
    b.on('msg', (_, msg) => { delivered = msg.data; });
    rawA.send(firstMsgFrame(2, 100));
    for (let i = 1; i <= 6; i++) {
      await sleep(150); // 900 ms no total, mais que o messageTimeout, mas sempre recebendo
      rawA.send(nextMsgFrame(2, i, 100, i === 6));
    }
    await sleep(20);
    expect(errB).toEqual([]);
    expect(delivered).not.toBe(null);
    expect(handleB.msg.recvBuffers.size).toBe(0);
    a.destroy(); b.destroy();
  });

  test('process-wide budget: credit is withheld across peers, and comes back when another peer frees memory', async () => {
    const KiB = 1024;
    const opts = { maxMessageSize: 256 * KiB }; // orçamento: 512 KiB por peer, 1 MiB no processo
    const pairs = [];
    for (let i = 0; i < 3; i++) pairs.push(await setup({}, opts));
    // Cada peer: 2 mensagens incompletas de 200 KiB (400 KiB, dentro do orçamento dele).
    const sendTwo = ({ rawA }) => {
      for (const ch of [2, 4]) {
        rawA.send(firstMsgFrame(ch, 50 * KiB));
        for (let s = 1; s < 4; s++) rawA.send(nextMsgFrame(ch, s, 50 * KiB));
      }
    };
    sendTwo(pairs[0]);
    sendTwo(pairs[1]);
    await sleep(20);
    const deferredOf = ({ handleB }) => [...handleB.msg.recvBuffers.values()].reduce((s, b) => s + b.deferred, 0);
    expect(pairs.slice(0, 2).map(deferredOf)).toEqual([0, 0]);

    sendTwo(pairs[2]);
    await sleep(20);
    expect(_globalPendingBytes()).toBe(3 * 400 * KiB);
    // O terceiro peer está dentro do orçamento dele, mas o processo não: só a
    // mensagem mais antiga dele recebe crédito; a outra fica retida.
    const third = pairs[2].handleB.msg;
    expect(third.pendingBytes).toBeLessThan(third._budget());
    const [oldest, second] = [...third.recvBuffers.values()];
    expect(oldest.deferred).toBe(0);
    expect(second.deferred).toBeGreaterThan(0);

    // Outro peer fecha: a memória dele sai da conta, e o crédito retido volta.
    pairs[0].a.destroy(); pairs[0].b.destroy();
    await sleep(20);
    expect(_globalPendingBytes()).toBe(2 * 400 * KiB);
    expect(second.deferred).toBe(0);
    for (const p of pairs.slice(1)) { p.a.destroy(); p.b.destroy(); }
    expect(_globalPendingBytes()).toBe(0);
  });
});

describe('message reassembly limits', () => {
  test(`at most ${MAX_INCOMPLETE_MESSAGES} incomplete messages per peer; the next is refused with TOO_LARGE`, async () => {
    const { a, b, errB, rawA, handleA, handleB } = await setup();
    const aborts = spyAborts(handleA);
    const msgs = [];
    b.on('msg', (_, m) => msgs.push(m.data));
    for (let i = 0; i <= MAX_INCOMPLETE_MESSAGES; i++) rawA.send(firstMsgFrame(2 + 2 * i, 1000));
    await sleep(30);
    const refused = 2 + 2 * MAX_INCOMPLETE_MESSAGES;
    expect(handleB.msg.recvBuffers.size).toBe(MAX_INCOMPLETE_MESSAGES);
    expect(aborts).toEqual([{ channelId: refused, code: 'TOO_LARGE' }]);
    expect(errB.map(e => e.code)).toEqual(['TOO_LARGE']);

    // Terminar uma libera a vaga.
    rawA.send(encodeFrame(TYPES.MSG, FLAGS.FIN, 2, 1, new TextEncoder().encode('fim')));
    await sleep(20);
    expect(msgs).toHaveLength(1);
    expect(handleB.msg.recvBuffers.size).toBe(MAX_INCOMPLETE_MESSAGES - 1);
    rawA.send(firstMsgFrame(refused + 2, 1000));
    await sleep(20);
    expect(handleB.msg.recvBuffers.size).toBe(MAX_INCOMPLETE_MESSAGES);
    a.destroy(); b.destroy();
  });

  test(`more than ${MAX_INCOMPLETE_MESSAGES} concurrent multi-frame sends: the sender queues them, all are delivered`, async () => {
    const { a, b, errA, errB, handleA, handleB } = await setup();
    let delivered = 0;
    b.on('msg', () => { delivered++; });
    const N = 2 * MAX_INCOMPLETE_MESSAGES + 10;
    const results = await Promise.allSettled(
      Array.from({ length: N }, () => a.send(handleA, new Uint8Array(40 * 1024))));
    expect(results.filter(r => r.status === 'rejected').map(r => r.reason.code)).toEqual([]);
    expect(delivered).toBe(N);
    expect(handleA.msg.multiActive).toBe(0);
    expect(errA).toEqual([]);
    expect(errB).toEqual([]);
    expect(handleB.msg.recvBuffers.size).toBe(0);
    a.destroy(); b.destroy();
  }, 30000);

  test('sends waiting for a multi-frame slot fail with PEER_CLOSED when the peer closes', async () => {
    const { a, b, handleA } = await setup();
    const sends = Array.from({ length: MAX_INCOMPLETE_MESSAGES }, () =>
      a.send(handleA, new Uint8Array(40 * 1024)).then(() => null, e => e.code));
    expect(handleA.msg.multiWaiters.length).toBeGreaterThan(0);
    handleA.close();
    const codes = await Promise.all(sends);
    expect(codes.filter(c => c !== null).every(c => c === 'PEER_CLOSED')).toBe(true);
    expect(codes.filter(c => c === 'PEER_CLOSED').length).toBeGreaterThan(0);
    a.destroy(); b.destroy();
  });

  test('over the budget, a sender that ignores the withheld credit is refused with PROTOCOL', async () => {
    const MiB = 1024 * 1024;
    const { a, b, errB, rawA, handleA, handleB } = await setup({}, { maxMessageSize: MiB });
    const aborts = spyAborts(handleA);
    const frame = 16 * 1024;
    const sendRaw = (ch, total) => {
      for (let sent = 0, seq = 0; sent < total; sent += frame, seq++) {
        const p = new Uint8Array(frame);
        rawA.send(encodeFrame(TYPES.MSG, 0, ch, seq, p));
      }
    };
    // 2 e 4 ocupam quase todo o orçamento (2 × maxMessageSize); 6 passa dele,
    // tem o crédito retido e mesmo assim continua mandando.
    sendRaw(2, 900 * 1024);
    sendRaw(4, 900 * 1024);
    sendRaw(6, 900 * 1024);
    await sleep(50);
    expect(aborts).toEqual([{ channelId: 6, code: 'PROTOCOL' }]);
    expect(errB.map(e => e.code)).toEqual(['PROTOCOL']);
    expect(handleB.msg.recvBuffers.has(6)).toBe(false);
    // Os canais 2 e 4 continuam (57 frames de 16 KiB cada); o 6 saiu da conta.
    expect(handleB.msg.pendingBytes).toBe(2 * Math.ceil(900 / 16) * frame);
    a.destroy(); b.destroy();
  });

  test('concurrent large messages above the budget all arrive (no deadlock) and memory stays bounded', async () => {
    const MiB = 1024 * 1024;
    const opts = { maxMessageSize: 4 * MiB };
    const { a, b, errA, errB, handleA, handleB } = await setup(opts, opts);
    const datas = Array.from({ length: 6 }, () => new Uint8Array(crypto.randomBytes(3 * MiB)));
    const got = [];
    b.on('msg', (_, m) => got.push(m.data));
    let peak = 0;
    const orig = handleB.msg.handleMsg.bind(handleB.msg);
    handleB.msg.handleMsg = (...args) => {
      orig(...args);
      peak = Math.max(peak, handleB.msg.pendingBytes);
    };
    await Promise.all(datas.map(d => a.send(handleA, d)));
    expect(got).toHaveLength(6);
    for (const d of datas) expect(got.some(g => Buffer.from(g).equals(d))).toBe(true);
    expect(handleB.msg.pendingBytes).toBe(0);
    // Sem o orçamento, os 18 MiB ficariam todos em remontagem ao mesmo tempo.
    expect(peak).toBeLessThan(18 * MiB);
    expect(peak).toBeLessThanOrEqual(handleB.msg._budget() + 4 * MiB + 6 * handleB.flow.initialWindow);
    expect(errA).toEqual([]);
    expect(errB).toEqual([]);
    a.destroy(); b.destroy();
  }, 30000);

  test('refused messages that never send FIN do not grow the discarded set without limit', async () => {
    const { a, b, rawA, handleB } = await setup({}, { maxMessageSize: 1000 });
    for (let i = 0; i < 400; i++) rawA.send(firstMsgFrame(2 + 2 * i, 2000));
    await sleep(50);
    expect(handleB.msg.recvBuffers.size).toBe(0);
    expect(handleB.msg.discarded.size).toBeLessThanOrEqual(256);
    expect(handleB.msg.pendingBytes).toBe(0);
    a.destroy(); b.destroy();
  });
});

describe('incoming stream limits', () => {
  const openFrame = (ch) => encodeFrame(TYPES.STREAM_OPEN, 0, ch, 0, encodeJSON({}));

  test('a stream refused by the limit fails write() and close() with the real reason, not a generic error or a TIMEOUT', async () => {
    const { a, b, errB, handleA } = await setup({ messageTimeout: 60000 });
    b.on('stream', () => {}); // guarda nada e não lê
    for (let i = 0; i < MAX_INCOMING_STREAMS; i++) {
      const w = (await a.createStream(handleA, { i })).getWriter();
      await w.write(new Uint8Array(10));
      await w.close();
    }
    // Escrita maior que a janela de crédito: espera crédito que nunca vem.
    const big = (await a.createStream(handleA, {})).getWriter();
    const errBig = await big.write(new Uint8Array(1024 * 1024)).then(() => null, e => e);
    expect(errBig.code).toBe('TOO_LARGE');
    expect(errBig.message).toMatch(/unread streams/);

    // Escrita pequena seguida de close(): o close() falha logo, sem esperar o TIMEOUT.
    const small = (await a.createStream(handleA, {})).getWriter();
    await small.write(new Uint8Array(10)).catch(() => {});
    await sleep(20);
    const t0 = Date.now();
    const errClose = await small.close().then(() => null, e => e);
    expect(errClose.code).toBe('TOO_LARGE');
    expect(Date.now() - t0).toBeLessThan(1000);

    expect(errB.every(e => e.code === 'TOO_LARGE' && /still unread/.test(e.message))).toBe(true);
    a.destroy(); b.destroy();
  });

  test(`at most ${MAX_INCOMING_STREAMS} unread streams; streams that already ended still count until read or canceled`, async () => {
    const { a, b, errB, rawA, handleA, handleB } = await setup();
    const aborts = spyAborts(handleA);
    const readables = [];
    b.on('stream', (_, readable) => readables.push(readable));
    for (let i = 0; i <= MAX_INCOMING_STREAMS; i++) rawA.send(openFrame(2 + 2 * i));
    await sleep(30);
    expect(readables).toHaveLength(MAX_INCOMING_STREAMS);
    const over = 2 + 2 * MAX_INCOMING_STREAMS;
    expect(aborts).toEqual([{ channelId: over, code: 'TOO_LARGE' }]);
    expect(errB.map(e => e.code)).toEqual(['TOO_LARGE']);

    // END sem ninguém ler: a fila continua retida, a vaga não volta.
    rawA.send(encodeFrame(TYPES.STREAM_DATA, 0, 2, 0, new Uint8Array(1000)));
    rawA.send(encodeFrame(TYPES.STREAM_END, FLAGS.FIN, 2, 1));
    await sleep(20);
    rawA.send(openFrame(over + 2));
    await sleep(20);
    expect(readables).toHaveLength(MAX_INCOMING_STREAMS);
    expect(aborts.at(-1)).toEqual({ channelId: over + 2, code: 'TOO_LARGE' });

    // Lido até o fim: libera a vaga.
    const reader = readables[0].getReader();
    while (!(await reader.read()).done);
    expect(handleB.streams.live.size).toBe(MAX_INCOMING_STREAMS - 1);
    // Cancelado: libera outra.
    await readables[1].cancel('não quero');
    expect(handleB.streams.live.size).toBe(MAX_INCOMING_STREAMS - 2);
    rawA.send(openFrame(over + 4));
    await sleep(20);
    expect(readables).toHaveLength(MAX_INCOMING_STREAMS + 1);
    a.destroy(); b.destroy();
  });

  test('an ended stream frees its slot once its data is delivered, without the final read (done)', async () => {
    const { a, b, rawA, handleB } = await setup();
    const readables = [];
    b.on('stream', (_, readable) => readables.push(readable));
    rawA.send(openFrame(2));
    rawA.send(openFrame(4));
    await sleep(20);
    expect(handleB.streams.live.size).toBe(2);

    // Lê exatamente os bytes esperados e solta o reader, sem a leitura que devolve done.
    rawA.send(encodeFrame(TYPES.STREAM_DATA, 0, 2, 0, new Uint8Array(1000)));
    rawA.send(encodeFrame(TYPES.STREAM_END, FLAGS.FIN, 2, 1));
    await sleep(20);
    const reader = readables[0].getReader();
    const { value } = await reader.read();
    expect(value.length).toBe(1000);
    reader.releaseLock();
    expect(handleB.streams.live.size).toBe(1);

    // Stream vazio: o END já libera a vaga, mesmo sem nenhuma leitura.
    rawA.send(encodeFrame(TYPES.STREAM_END, FLAGS.FIN, 4, 0));
    await sleep(20);
    expect(handleB.streams.live.size).toBe(0);
    a.destroy(); b.destroy();
  });

  test('duplicate STREAM_OPEN on a channel in use is a PROTOCOL error and does not replace the stream', async () => {
    const { a, b, errB, rawA, handleB } = await setup();
    const readables = [];
    b.on('stream', (_, readable) => readables.push(readable));
    rawA.send(openFrame(2));
    rawA.send(openFrame(2));
    await sleep(20);
    expect(readables).toHaveLength(1);
    expect(handleB.streams.live.size).toBe(1);
    expect(errB.map(e => e.code)).toEqual(['PROTOCOL']);
    a.destroy(); b.destroy();
  });
});

describe('incoming.blob() limit (fileOptions.maxBlobSize)', () => {
  test('declared size above maxBlobSize: blob() throws TOO_LARGE before reading; the transfer can still be read', async () => {
    const { a, b, handleA } = await setup({}, { fileOptions: { maxBlobSize: 1000 } });
    const data = crypto.randomBytes(5000);
    const got = new Promise((resolve, reject) => b.on('file', async (_, offer) => {
      try {
        const incoming = await offer.accept();
        const err = await incoming.blob().then(() => null, e => e);
        const chunks = [];
        const reader = incoming.stream.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
        }
        resolve({ err, bytes: Buffer.concat(chunks) });
      } catch (e) { reject(e); }
    }));
    await a.sendFile(handleA, data, { name: 'x' }).promise;
    const { err, bytes } = await got;
    expect(err.code).toBe('TOO_LARGE');
    expect(bytes.equals(data)).toBe(true);
    a.destroy(); b.destroy();
  });

  test('unknown size: blob() cancels the transfer once it passes maxBlobSize; the sender gets TOO_LARGE', async () => {
    const { a, b, handleA } = await setup({}, { fileOptions: { maxBlobSize: 64 * 1024 } });
    let pulls = 0;
    const endless = new ReadableStream({
      pull(c) { pulls++; c.enqueue(new Uint8Array(16 * 1024)); }
    });
    const got = new Promise((resolve) => b.on('file', async (_, offer) => {
      const incoming = await offer.accept();
      resolve(await incoming.blob().then(() => null, e => e));
    }));
    const sendErr = await a.sendFile(handleA, endless, { name: 'x' }).promise.catch(e => e);
    expect((await got).code).toBe('TOO_LARGE');
    expect(sendErr.code).toBe('TOO_LARGE');
    // O remetente parou pouco depois do limite (janela de crédito), não "para sempre".
    expect(pulls * 16 * 1024).toBeLessThan(64 * 1024 + 2 * 1024 * 1024);
    a.destroy(); b.destroy();
  });

  test('maxBlobSize is validated', async () => {
    const { default: PeerlinkCore } = await import('../src/core/Peerlink.js');
    expect(() => new PeerlinkCore({ identifier: 'x', fileOptions: { maxBlobSize: 0 } })).toThrow(RangeError);
    expect(() => new PeerlinkCore({ identifier: 'x', fileOptions: { maxBlobSize: Infinity } })).not.toThrow();
  });
});
