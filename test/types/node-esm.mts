import Peerlink, { toNodeReadable, fromNodeReadable, PeerlinkError } from 'peerlink';
import { createReadStream } from 'node:fs';

const p = new Peerlink({ identifier: 'sala', trackers: ['ws://localhost:8000'] });
p.on('file', async (_peer, offer) => {
  const incoming = await offer.accept('./recebido.bin');
  toNodeReadable(incoming.stream).pipe(process.stdout);
  await incoming.saveTo('./outro.bin');
});
p.on('peerconnect', async (peer) => {
  await p.sendFile(peer, './arquivo.bin').promise;
  await p.sendFile(peer, createReadStream('./x'), { size: 10 }).promise;
  await p.sendFile(peer, fromNodeReadable(createReadStream('./x'))).promise;
});
p.on('error', (e: PeerlinkError) => console.error(e.code));
await p.start();
