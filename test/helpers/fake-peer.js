import Emitter from '../../src/core/emitter.js';
import PeerlinkCore from '../../src/core/Peerlink.js';
import PeerHandle from '../../src/core/PeerHandle.js';

// Imita a parte do simple-peer usada pelo PeerHandle (on/once/send/destroy/signal),
// entregando os frames ao outro lado de forma assíncrona e em ordem, como um
// DataChannel ordenado. Permite testar o protocolo sem WebRTC (@roamhq/wrtc).
const CLOSE_DETECTION_MS = 20;

export class FakeSimplePeer extends Emitter {
  constructor(delay = 0) {
    super();
    this.connected = true;
    this.remote = null;
    this.destroyed = false;
    this.delay = delay; // latência (ms) no sentido deste peer → remoto
  }
  send(buf) {
    if (this.destroyed) throw new Error('destroyed');
    const copy = new Uint8Array(buf); // o remetente não pode alterar o buffer depois
    const deliver = () => { if (!this.remote.destroyed) this.remote.emit('data', copy); };
    // setTimeout com o mesmo delay preserva a ordem (canal ordenado)
    if (this.delay > 0) setTimeout(deliver, this.delay);
    else setImmediate(deliver);
  }
  signal() {}
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.connected = false;
    this.emit('close');
    // Como no WebRTC real, o outro lado só percebe o fechamento um pouco depois.
    setTimeout(() => this.remote.destroy(), this.delay + CLOSE_DETECTION_MS);
  }
}

export function createCore(id, opts = {}) {
  const core = new PeerlinkCore({ identifier: 'test', env: 'node', ...opts });
  if (id) core.id = id;
  return core;
}

// Cria uma conexão (par de FakeSimplePeer + PeerHandles) entre dois cores,
// sem esperar o handshake. delayAB/delayBA simulam latência em cada sentido.
export function createLink(coreA, coreB, { delayAB = 0, delayBA = 0 } = {}) {
  const a = new FakeSimplePeer(delayAB);
  const b = new FakeSimplePeer(delayBA);
  a.remote = b;
  b.remote = a;
  const handleA = new PeerHandle(coreA, a);
  const handleB = new PeerHandle(coreB, b);
  return { handleA, handleB, rawA: a, rawB: b };
}

// Conecta dois cores e resolve quando os dois lados emitiram 'peerconnect'.
export async function connectPair(coreA, coreB) {
  const connected = Promise.all([
    new Promise(r => coreA.once('peerconnect', r)),
    new Promise(r => coreB.once('peerconnect', r)),
  ]);
  const link = createLink(coreA, coreB);
  await connected;
  return link;
}
