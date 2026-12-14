import Peerlink, { toNodeReadable, fromNodeReadable, PeerlinkError } from '@kalmonv/peerlink';
import { createReadStream, createWriteStream } from 'node:fs';

const p = new Peerlink({ identifier: 'sala', trackers: ['ws://localhost:8000'] });
p.reconnect(); // no Node não há evento online: o app chama quando a rede volta
p.on('file', async (_peer, offer) => {
  const incoming = await offer.accept('./recebido.bin');
  toNodeReadable(incoming.stream).pipe(process.stdout);
  await incoming.saveTo('./outro.bin');
  await incoming.saveTo(createWriteStream('./terceiro.bin'));
  await offer.accept(createWriteStream('./x.bin'), { expectedHash: 'ab'.repeat(32) });
  await offer.accept('./parcial.bin', {
    expectedHash: 'ab'.repeat(32), offset: 100, prefix: createReadStream('./parcial.bin', { end: 99 }),
  });
  await offer.accept({ expectedHash: 'ab'.repeat(32), offset: 100, prefix: './parcial.bin' });
});
p.on('peerconnect', async (peer) => {
  await p.sendFile(peer, './arquivo.bin').promise;
  await p.sendFile(peer, createReadStream('./x'), { size: 10 }).promise;
  await p.sendFile(peer, fromNodeReadable(createReadStream('./x'))).promise;
});
p.on('error', (e: PeerlinkError) => console.error(e.code));
await p.start();
