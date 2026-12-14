import peerlink = require('@kalmonv/peerlink');

const Peerlink = peerlink.default;
const p = new Peerlink({ identifier: 'sala' });
p.on('peerconnect', (peer) => { void p.send(peer, 'oi'); });
const r: typeof peerlink.toNodeReadable = peerlink.toNodeReadable;
const e = new peerlink.PeerlinkError('TIMEOUT');
void r; void e;
