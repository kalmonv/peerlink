import Peerlink from '../src/node.js';

const p = new Peerlink({
  identifier: 'demo-local',
  trackers: ['ws://localhost:8000'],
  rtcConfig: { iceServers: [] }
});

p.start().then(() => console.log('Aguardando peer...')).catch(console.error);

p.on('file', async (peer, offer) => {
  console.log(`Recebendo ${offer.name} (${offer.size} bytes)`);
  const incoming = await offer.accept();
  
  incoming.on('progress', ({ received, total }) => {
    process.stdout.write(`\rProgresso: ${Math.round((received / total) * 100)}%`);
  });
  incoming.on('error', (err) => {
    console.error('\nErro na recepção do arquivo:', err);
    p.destroy();
    process.exit(1);
  });

  // Só encerra depois que o saveTo terminar de gravar tudo no disco
  // ('done' dispara antes da escrita acabar).
  await incoming.saveTo('./received.bin');
  console.log('\nFinalizado com Hash Válido!');
  p.destroy();
  process.exit(0);
});
