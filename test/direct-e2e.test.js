import { expect, beforeAll, afterAll } from 'vitest';
import { e2eTest, hasWrtc } from './helpers/wrtc.js';
import { startLocalTracker } from './helpers/local-tracker.js';
import Peerlink from '../src/node.js';

// Modo direto de ponta a ponta: WebRTC real (@roamhq/wrtc) e tracker local.
// Cada instância usa uma URL diferente para o mesmo tracker: no mesmo processo,
// a mesma URL compartilharia o websocket (e as mensagens do mesmo infoHash).

const PORT = 8015;
const TRACKER_A = `ws://localhost:${PORT}`;
const TRACKER_B = `ws://127.0.0.1:${PORT}`;
const rtcConfig = { iceServers: [] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let tracker;
beforeAll(async () => { if (hasWrtc) tracker = await startLocalTracker(PORT); });
afterAll(() => tracker && new Promise((resolve) => tracker.close(resolve)));

const peersAt = (infoHash) => {
  const sw = tracker.torrents[infoHash];
  return sw ? sw.complete + sw.incomplete : 0;
};

e2eTest('listen + dial: connect with the contact secret, exchange messages, leave the address', async () => {
  const secret = Peerlink.generateSecret();
  const alice = new Peerlink({ trackers: [TRACKER_A], rtcConfig });
  const bob = new Peerlink({ trackers: [TRACKER_B], rtcConfig });
  const aliceSees = new Promise((r) => alice.once('peerconnect', r));
  await alice.listen({ secret });
  await sleep(300);

  const peer = await bob.dial({ secret, expectId: alice.id, timeout: 15000 });
  expect(peer.id).toBe(alice.id);
  expect(peer.source).toBe('dial');
  const incoming = await aliceSees;
  expect(incoming.id).toBe(bob.id);
  expect(incoming.source).toBe('listen');

  const got = new Promise((r) => alice.once('msg', (from, msg) => r([from.id, msg.data])));
  await bob.send(peer, 'oi');
  expect(await got).toEqual([bob.id, 'oi']);

  // Quem discou saiu do endereço; quem escuta continua lá.
  await sleep(300);
  const address = [...alice._listen.swarms.values()][0].infoHash;
  expect(peersAt(address)).toBe(1);
  expect(bob._dials.size).toBe(0);

  alice.destroy();
  bob.destroy();
}, 30000);

e2eTest('dial with nobody listening: no offers, TIMEOUT', async () => {
  const bob = new Peerlink({ trackers: [TRACKER_B], rtcConfig });
  let offered = 0;
  const pending = bob.dial({ secret: Peerlink.generateSecret(), timeout: 2500 });
  // As ofertas pedidas ao tracker, em cada anúncio do swarm de discagem.
  await sleep(500);
  const [attempt] = bob._dials.values();
  const swarm = attempt.swarm;
  const original = swarm.announceOpts.bind(swarm);
  swarm.announceOpts = () => { const o = original(); offered += o.numwant; return o; };
  swarm.update();
  await expect(pending).rejects.toMatchObject({ code: 'TIMEOUT' });
  expect(offered).toBe(0);
  bob.destroy();
}, 15000);

e2eTest('dial with the wrong secret: nobody at that address, TIMEOUT; the listener is untouched', async () => {
  const alice = new Peerlink({ trackers: [TRACKER_A], rtcConfig });
  const bob = new Peerlink({ trackers: [TRACKER_B], rtcConfig });
  let connects = 0;
  alice.on('peerconnect', () => connects++);
  await alice.listen({ secret: Peerlink.generateSecret() });
  await expect(bob.dial({ secret: Peerlink.generateSecret(), timeout: 2500 })).rejects.toMatchObject({ code: 'TIMEOUT' });
  expect(connects).toBe(0);
  alice.destroy();
  bob.destroy();
}, 15000);
