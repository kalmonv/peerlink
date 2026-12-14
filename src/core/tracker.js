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

// swarm: o Swarm dono deste cliente (política de ofertas e contagem do swarm).
export function createTrackerClient(core, infoHashHex, peerIdHex, swarm) {
  const client = new Client({
    infoHash: infoHashHex,
    peerId: peerIdHex,
    announce: core.opts.trackers,
    wrtc: core.opts.wrtc,
    rtcConfig: core.opts.rtcConfig,
    port: 6881,
    // Lido a cada anúncio (inclusive os do intervalo do tracker): decide
    // quantas ofertas WebRTC gerar (ver Swarm.offersWanted).
    getAnnounceOpts: () => swarm.announceOpts()
  });
  const sockets = core._trackerSockets;
  // Backoff de reconexão, sonda de socket zumbi e 'trackerdisconnect' (ver
  // trackerSockets.js). Antes de start(): os trackers já existem, sem anúncios.
  if (sockets) sockets.attach(client, swarm);
  attachTrackerEvents(core, client, swarm);
  // destroy() do cliente: desliga os trackers (timers de reconexão inclusive).
  const destroy = client.destroy;
  client.destroy = function (...args) {
    try {
      return destroy.apply(this, args);
    } finally {
      if (sockets) sockets.release(client);
    }
  };
  client.start();
  return client;
}

// Liga os eventos do cliente do tracker aos eventos do Peerlink.
export function attachTrackerEvents(core, client, swarm = core._room) {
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
  // cada tracker (por start()) e, de novo, na primeira depois de uma queda.
  const connected = new Set();
  const isRoom = !swarm || swarm.mode === 'room';
  client.on('update', data => {
    if (!data || !data.announce) return;
    debug('update de %s: %d seeders, %d leechers', data.announce, data.complete, data.incomplete);
    if (swarm) swarm.recordCount(data.announce, data.complete, data.incomplete);
    // trackerconnect é da sala (primeira resposta de cada tracker após start());
    // os swarms do modo direto não o emitem.
    if (!isRoom) return;
    if (connected.has(data.announce)) return;
    connected.add(data.announce);
    core.emit('trackerconnect', data.announce);
  });

  // Par do trackerconnect: o socket do tracker caiu (close/erro, ou sem
  // resposta a um anúncio). Uma vez por queda, e só depois de um trackerconnect.
  client.on('trackerdisconnect', url => {
    if (!connected.delete(url)) return;
    debug('desconectado de %s', url);
    core.emit('trackerdisconnect', url);
  });
  // Saindo da sala (pause, destroy, troca de sala): os trackers deixam de
  // valer para ela.
  if (isRoom && typeof client.destroy === 'function') {
    const destroy = client.destroy;
    client.destroy = function (...args) {
      const urls = [...connected];
      connected.clear();
      for (const url of urls) core.emit('trackerdisconnect', url);
      return destroy.apply(this, args);
    };
  }

  client.on('peer', (webrtcPeer) => {
    const dialing = !!swarm && swarm.mode === 'dial';
    // Quem disca só aceita respostas às próprias ofertas: uma oferta recebida
    // aqui vem de outro que também disca para o mesmo endereço.
    if (dialing && !webrtcPeer.initiator) {
      debug('oferta de %s no endereço discado, descartando', shortId(webrtcPeer.id));
      webrtcPeer.destroy();
      return;
    }
    // Atalho: já há conexão viva com este peer, nem estabelece outra.
    // (Descartar antes do handshake é seguro; a deduplicação definitiva,
    // consistente nos dois lados, é feita pelo árbitro no HELLO.)
    const existing = webrtcPeer.id && core.peers.get(webrtcPeer.id);
    // Discando, não: a conexão precisa provar o segredo; a duplicada é
    // descartada no HELLO e a tentativa termina com a conexão existente.
    if (existing && existing.isAlive() && !dialing) {
      // Conectado pelo modo direto, mas também está nesta sala.
      if (swarm && existing._swarm !== swarm) swarm.noteMember(webrtcPeer.id);
      debug('peer %s já conectado, descartando oferta', shortId(webrtcPeer.id));
      webrtcPeer.destroy();
      return;
    }
    debug('novo peer %s', shortId(webrtcPeer.id));
    new core.PeerHandle(core, webrtcPeer, swarm);
  });
}
