// Verificado com tsc (npm run test:types): deve compilar sem erros.
import Peerlink, { PeerlinkError, type PeerHandle, type MessageData, type PeerCloseReason } from '@kalmonv/peerlink';

const p = new Peerlink({
  identifier: 'sala',
  secret: 'segredo',
  rtcConfig: { iceServers: [{ urls: 'turn:turn.exemplo.com:3478', username: 'u', credential: 'c' }] },
  fileOptions: { maxFileSize: 1024 },
  id: 'ab'.repeat(20),
  offersWhenConnected: 1,
  targetPeers: 1,
  sdpTransform: (sdp) => sdp.replace('a=x', 'a=y'),
});

p.on('peerconnect', async (peer: PeerHandle) => {
  const latency: number = peer.latency;
  const via: 'room' | 'listen' | 'dial' | 'relay' = peer.source;
  void via;
  const [, reply, next] = await p.send<{ ok: boolean }>(peer, { q: 1 }, { awaitReply: true });
  if (reply?.ok && next) await next.reply('ok');
  await peer.respond(new Uint8Array([1, 2]));
  peer.once('close', () => console.log('fechou', latency));
  void p.sendMedia(peer, new MediaStream());
});

p.on('msg', (_peer, msg: MessageData) => { void msg.reply(msg.data); });
p.on('trackerwarning', (err) => { const code: string = err.code; void code; });
p.on('error', (err) => {
  if (err instanceof PeerlinkError && err.code === 'AUTH_FAILED') console.log(err.peerId);
});
p.on('file', async (_peer, offer) => {
  const size: number | null = offer.size;
  const incoming = await offer.accept();
  incoming.on('progress', ({ received, total }) => console.log(received, total, size));
  const blob: Blob = await incoming.blob();
  const hash: string | null = incoming.hash;
  const declared: string | null = offer.sha256;
  void blob; void hash; void declared;
});
p.on('file', async (_peer, offer) => {
  const incoming = await offer.accept({ expectedHash: 'ab'.repeat(32) });
  await incoming.stream.getReader().read();
  const root = await navigator.storage.getDirectory();
  const handle = await root.getFileHandle(offer.name + '.part', { create: true });
  await offer.accept(handle, { expectedHash: 'ab'.repeat(32) });
  await incoming.saveTo(handle);
  await incoming.saveTo(new WritableStream<Uint8Array>());
  // @ts-expect-error destino inválido
  void incoming.saveTo(42);
  // Retomada a partir do que já está no arquivo
  const have = (await handle.getFile()).size;
  if (offer.resumable && have > 0) {
    const resumed = await offer.accept(handle, {
      expectedHash: 'ab'.repeat(32), offset: have, prefix: await handle.getFile(), keepPartial: true,
    });
    const off: number = resumed.offset;
    void off;
  }
  await incoming.saveTo(handle, { keepPartial: true });
  // @ts-expect-error offset é número
  void offer.accept({ offset: '1' });
  // @ts-expect-error expectedHash é string
  void offer.accept({ expectedHash: 1 });
});
p.on('stream', async (_peer, readable, meta) => { await readable.getReader().read(); void meta; });
p.on('media', (_peer, stream) => { const s: MediaStream = stream; void s; });

const handler = () => {};
p.once('peerclose', handler);
p.off('peerclose', handler);
p.on('peerclose', (peer, reason) => {
  const r: PeerCloseReason = reason;
  const same: PeerCloseReason | null = peer.closeReason;
  void r; void same;
  // @ts-expect-error motivo desconhecido
  const bad: PeerCloseReason = 'gone';
  void bad;
});
p.on('trackerdisconnect', (url) => { const u: string = url; void u; });
p.reconnect();
const fast = new Peerlink({ trackerReconnect: { min: 500, max: 10_000, timeout: 0 } });
void fast;
// @ts-expect-error min é número
void new Peerlink({ trackerReconnect: { min: '1s' } });

async function sendAll(peer: PeerHandle) {
  const tx = p.sendFile(peer, new File(['x'], 'a.txt'), { hash: true, sha256: 'ab'.repeat(32), signal: AbortSignal.timeout(1000) });
  tx.on('progress', ({ sent, speed }) => console.log(sent, speed)).on('done', () => {});
  await tx.promise;
  const startedAt: number = tx.offset;
  void startedAt;
  const ws = await p.createStream(peer, { label: 'log' });
  await ws.getWriter().close();
  await p.setIdentifier('outra');
  const peers: Map<string, PeerHandle> = await p.requestMorePeers();
  p.pause();
  const paused: boolean = p.paused;
  await p.resume();
  const pc: RTCPeerConnection | null = peer.connection;
  const fp: string = peer.getFingerprints().local;
  const stats: RTCStatsReport | null = await peer.getStats();
  const info = await peer.getConnectionInfo();
  const route: 'direct' | 'relay' | undefined = info?.type;
  const remove: () => void = peer.addSdpTransform((sdp, who) => sdp + who.id);
  remove();
  // @ts-expect-error a transformação precisa devolver string
  peer.addSdpTransform(() => 1);
  void peers; void paused; void pc; void fp; void stats; void route;
}
void sendAll;
await p.start();

// @ts-expect-error evento inexistente
p.on('nao-existe', () => {});
// @ts-expect-error helpers de stream do Node não existem no entry do browser
import('@kalmonv/peerlink').then(m => m.toNodeReadable);

// Modo direto: escuta
const contactSecret: string = Peerlink.generateSecret();
const direct = new Peerlink({ addressPeriod: 3_600_000, addressSkew: 300_000 });
await direct.listen({ secret: contactSecret });
const isListening: boolean = direct.listening;
direct.unlisten();
// @ts-expect-error listen exige o segredo
direct.listen({});
void isListening;

// Modo direto: discagem
const dialAbort = new AbortController();
const dialed: PeerHandle = await direct.dial({ secret: contactSecret, expectId: 'a'.repeat(40), timeout: 10_000, signal: dialAbort.signal });
const dialSource: 'room' | 'listen' | 'dial' | 'relay' = dialed.source;
// @ts-expect-error dial exige o segredo
direct.dial({ expectId: 'a'.repeat(40) });
void dialSource;

// Relay
const relayed = new Peerlink({
  identifier: 'sala',
  relay: { urls: ['wss://relay.example'], fallback: 'none', reconnect: { min: 500 } }
});
relayed.on('relayconnect', (url: string) => void url);
relayed.on('relaydisconnect', (url: string) => void url);
relayed.on('relaywarning', (err) => { const code: 'RELAY_FAILED' | string = err.code; void code; });
const isRelayed: boolean = relayed.relayConnected;
void isRelayed;
// @ts-expect-error relay exige urls
new Peerlink({ relay: { fallback: 'none' } });
// @ts-expect-error fallback só aceita 'none' ou 'room'
new Peerlink({ relay: { urls: [], fallback: 'mesh' } });
relayed.on('broadcast', (m) => { const t: string = m.topic; const f: string = m.from; const i: string = m.id; void t; void f; void i; });
relayed.on('direct', (m) => { const f: string = m.from; void f; });
relayed.on('relaywarning', (err) => { const p: string | null | undefined = err.peerId; void p; });
await relayed.broadcast({ texto: 'oi' });
await relayed.broadcast('digitando', { topic: 'canal:geral' });
await relayed.sendTo('a'.repeat(40), new Uint8Array(1));
relayed.subscribe('canal:geral');
relayed.unsubscribe('canal:geral');
// @ts-expect-error topic é string
relayed.subscribe(1);
const viaRelay: PeerHandle = await relayed.connectTo('a'.repeat(40), { timeout: 10_000, signal: new AbortController().signal });
void viaRelay;
// @ts-expect-error connectTo exige o peerId
relayed.connectTo();
