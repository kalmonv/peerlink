import Client from 'bittorrent-tracker';
import { PeerlinkError } from './errors.js';
import { createDebug, shortId } from './debug.js';

const debug = createDebug('tracker');

// Erros do bittorrent-tracker viram PeerlinkError('TRACKER_FAILED'), com o
// erro original em `cause`.
const trackerError = (err) => {
  if (err instanceof PeerlinkError) return err;
  const e = new PeerlinkError('TRACKER_FAILED', err && err.message ? err.message : String(err));
  e.cause = err;
  return e;
};

export function createTrackerClient(core, infoHashHex, peerIdHex) {
  const client = new Client({
    infoHash: infoHashHex,
    peerId: peerIdHex,
    announce: core.opts.trackers,
    wrtc: core.opts.wrtc,
    rtcConfig: core.opts.rtcConfig,
    port: 6881
  });
  attachTrackerEvents(core, client);
  client.start();
  return client;
}

// Liga os eventos do cliente do tracker aos eventos do Peerlink.
export function attachTrackerEvents(core, client) {
  // Erro fatal do cliente: só 'error' (antes saía também como 'trackerwarning').
  client.on('error', err => {
    debug('erro: %s', err && err.message);
    core.emit('error', trackerError(err));
  });
  // Falhas recuperáveis (tracker fora do ar, reconexão...): o cliente tenta de
  // novo sozinho, com backoff.
  client.on('warning', err => {
    debug('aviso: %s', err && err.message);
    core.emit('trackerwarning', trackerError(err));
  });

  // 'update' chega a cada anúncio; 'trackerconnect' só na primeira resposta de
  // cada tracker (por start()).
  const connected = new Set();
  client.on('update', data => {
    if (!data || !data.announce) return;
    debug('update de %s: %d seeders, %d leechers', data.announce, data.complete, data.incomplete);
    if (connected.has(data.announce)) return;
    connected.add(data.announce);
    core.emit('trackerconnect', data.announce);
  });

  client.on('peer', (webrtcPeer) => {
    // Atalho: já há conexão viva com este peer, nem estabelece outra.
    // (Descartar antes do handshake é seguro; a deduplicação definitiva,
    // consistente nos dois lados, é feita pelo árbitro no HELLO.)
    const existing = webrtcPeer.id && core.peers.get(webrtcPeer.id);
    if (existing && existing.isAlive()) {
      debug('peer %s já conectado, descartando oferta', shortId(webrtcPeer.id));
      webrtcPeer.destroy();
      return;
    }
    debug('novo peer %s', shortId(webrtcPeer.id));
    new core.PeerHandle(core, webrtcPeer);
  });
}
