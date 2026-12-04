import { test, expect } from 'vitest';
import { createCore, connectPair } from './helpers/fake-peer.js';
import { encodeFrame, TYPES, FLAGS } from '../src/core/protocol.js';

const setup = async (opts = {}) => {
  const a = createCore('1'.repeat(40), opts);
  const b = createCore('f'.repeat(40), opts);
  const errors = [];
  a.on('error', e => errors.push(e));
  b.on('error', e => errors.push(e));
  const pair = await connectPair(a, b);
  return { a, b, errors, ...pair };
};

test('multi-turn conversation via msg.reply on both sides', async () => {
  const { a, b, errors, handleA } = await setup();

  // B: responde 'q1' e espera a próxima pergunta na mesma conversa
  const bSide = new Promise(resolve => b.once('msg', async (_, m1) => {
    expect(m1.data).toBe('q1');
    expect(m1.replyTo).toBe(null);
    const [, q2, m2] = await m1.reply('r1', { awaitReply: true });
    expect(q2).toBe('q2');
    await m2.reply({ answer: 'r2' });
    resolve();
  }));

  const [peer, r1, m1] = await a.send(handleA, 'q1', { awaitReply: true });
  expect(peer).toBe(handleA);
  expect(r1).toBe('r1');
  expect(m1.replyTo).not.toBe(null);
  const [, r2] = await m1.reply('q2', { awaitReply: true });
  expect(r2).toEqual({ answer: 'r2' });
  await bSide;

  expect(errors).toEqual([]);
  expect(handleA.msg.inFlight.size).toBe(0);
  a.destroy(); b.destroy();
});

test('peer.respond replies to the last received message (P2PT semantics)', async () => {
  const { a, b, handleA, handleB } = await setup();

  const gotHello = new Promise(r => a.once('msg', (_, m) => r(m)));
  await b.send(handleB, 'hello'); // B não aguarda resposta
  const hello = await gotHello;

  // A resposta não é aguardada por B, então chega como 'msg' ligada à original
  b.once('msg', (_, m) => {
    expect(m.data).toBe('hi back');
    expect(m.replyTo).toBe(hello.id);
    m.reply('ack');
  });
  const [, ack] = await handleA.respond('hi back');
  expect(ack).toBe('ack');
  a.destroy(); b.destroy();
});

test('peer.respond with no received message sends a new message and awaits', async () => {
  const { a, b, handleA } = await setup();
  b.once('msg', (_, m) => { expect(m.replyTo).toBe(null); m.reply('pong'); });
  const [, reply] = await handleA.respond('ping');
  expect(reply).toBe('pong');
  a.destroy(); b.destroy();
});

test('concurrent conversations resolve with their own replies', async () => {
  const { a, b, handleA } = await setup();
  const pending = [];
  b.on('msg', (_, m) => {
    pending.push(m);
    if (pending.length === 5) pending.reverse().forEach(x => x.reply(`re:${x.data}`));
  });
  const results = await Promise.all(
    [0, 1, 2, 3, 4].map(i => a.send(handleA, `m${i}`, { awaitReply: true }))
  );
  expect(results.map(r => r[1])).toEqual(['re:m0', 're:m1', 're:m2', 're:m3', 're:m4']);
  a.destroy(); b.destroy();
});

test('awaitReply times out with TIMEOUT and cleans up', async () => {
  const { a, b, handleA } = await setup({ messageTimeout: 50 });
  b.on('msg', () => {}); // nunca responde
  await expect(a.send(handleA, 'x', { awaitReply: true })).rejects.toMatchObject({ code: 'TIMEOUT' });
  expect(handleA.msg.inFlight.size).toBe(0);
  a.destroy(); b.destroy();
});

test('destroy while awaiting a reply rejects with PEER_CLOSED', async () => {
  const { a, b, handleA } = await setup();
  const received = new Promise(r => b.on('msg', r));
  const p = a.send(handleA, 'x', { awaitReply: true });
  await received;
  a.destroy();
  await expect(p).rejects.toMatchObject({ code: 'PEER_CLOSED' });
  b.destroy();
});

test('a reply pointing to a channel we do not own resolves nothing; truncated reply is PROTOCOL', async () => {
  const { a, b, errors, handleA, rawB } = await setup();
  const p = a.send(handleA, 'x', { awaitReply: true });
  const msgs = [];
  a.on('msg', (_, m) => msgs.push(m));
  await new Promise(r => b.once('msg', r));

  // B forja uma resposta para o channelId 3 (ímpar = canal do próprio B)
  const forged = new Uint8Array([0, 0, 0, 3, 0, 104, 105]);
  rawB.send(encodeFrame(TYPES.MSG_REPLY, FLAGS.FIN, 1001, 0, forged));
  // Resposta truncada (sem replyTo completo)
  rawB.send(encodeFrame(TYPES.MSG_REPLY, FLAGS.FIN, 1003, 0, new Uint8Array([0, 0])));
  await new Promise(r => setTimeout(r, 20));

  expect(msgs.map(m => [m.data, m.replyTo])).toEqual([['hi', 3]]);
  expect(errors.map(e => e.code)).toEqual(['PROTOCOL']);
  expect(handleA.msg.inFlight.size).toBe(1); // a espera legítima continua lá
  a.destroy(); b.destroy();
  await expect(p).rejects.toMatchObject({ code: 'PEER_CLOSED' });
});
