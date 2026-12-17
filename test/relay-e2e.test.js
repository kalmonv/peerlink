import { expect, beforeAll, afterAll } from 'vitest';
import { e2eTest, hasWrtc } from './helpers/wrtc.js';
import { startRelayServer } from './helpers/relay-server.js';
import Peerlink from '../src/node.js';

// Relay de ponta a ponta: servidor relay de teste e WebRTC real (@roamhq/wrtc)
// no connectTo. Sem tracker: a sala inteira passa pelo relay.

const rtcConfig = { iceServers: [] };

let server;
beforeAll(async () => { if (hasWrtc) server = await startRelayServer(); });
afterAll(() => server && server.close());

const make = (opts = {}) => new Peerlink({
  identifier: 'relay-e2e',
  trackers: ['ws://127.0.0.1:1'], // nunca usado com relay
  rtcConfig,
  relay: { urls: [server.url] },
  ...opts
});

e2eTest('relay: broadcast, sendTo and connectTo over real WebRTC, then sendFile', async () => {
  const secret = Peerlink.generateSecret();
  const alice = make({ secret });
  const bob = make({ secret });
  try {
    await Promise.all([alice.start(), bob.start()]);
    expect(alice.relayConnected && bob.relayConnected).toBe(true);

    const heard = new Promise((r) => bob.once('broadcast', r));
    await alice.broadcast({ texto: 'oi, sala' });
    expect(await heard).toMatchObject({ from: alice.id, topic: '', data: { texto: 'oi, sala' } });

    const direct = new Promise((r) => alice.once('direct', r));
    await bob.sendTo(alice.id, 'pedido');
    expect(await direct).toMatchObject({ from: bob.id, data: 'pedido' });

    const bobSees = new Promise((r) => bob.once('peerconnect', r));
    const peer = await alice.connectTo(bob.id, { timeout: 15000 });
    expect(peer.source).toBe('relay');
    expect((await bobSees).id).toBe(alice.id);

    const file = new Uint8Array(200_000).map((_, i) => i & 0xff);
    const received = new Promise((resolve, reject) => {
      bob.once('file', async (from, offer) => {
        try {
          const incoming = await offer.accept();
          resolve(new Uint8Array(await (await incoming.blob()).arrayBuffer()));
        } catch (e) { reject(e); }
      });
    });
    await alice.sendFile(peer, new Blob([file]), { name: 'dados.bin' }).promise;
    expect(await received).toEqual(file);
  } finally {
    alice.destroy();
    bob.destroy();
  }
}, 30000);

e2eTest('relay: simultaneous connectTo on real WebRTC ends with one connection', async () => {
  const alice = make();
  const bob = make();
  try {
    await Promise.all([alice.start(), bob.start()]);
    const [pa, pb] = await Promise.all([alice.connectTo(bob.id, { timeout: 15000 }), bob.connectTo(alice.id, { timeout: 15000 })]);
    expect(alice.peers.get(bob.id)).toBe(pa);
    expect(bob.peers.get(alice.id)).toBe(pb);
    expect(alice.peers.size).toBe(1);
    expect(bob.peers.size).toBe(1);
  } finally {
    alice.destroy();
    bob.destroy();
  }
}, 30000);
