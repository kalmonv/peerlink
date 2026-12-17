import PeerlinkCore, { PeerlinkError } from './core/Peerlink.js';
import { createBrowserCryptoAdapter } from './browserCrypto.js';

export { PeerlinkError };

const cryptoAdapter = createBrowserCryptoAdapter();

export default class Peerlink extends PeerlinkCore {
  constructor(opts = {}) {
    super({
      ...opts,
      env: 'browser',
      wrtc: undefined, // uses native WebRTC
      cryptoAdapter
    });
  }
}
