import { sha256 } from '@noble/hashes/sha2.js';
import { sha1 } from '@noble/hashes/legacy.js';
import { hmac } from '@noble/hashes/hmac.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import PeerlinkCore, { PeerlinkError } from './core/Peerlink.js';

export { PeerlinkError };

const toHex = (buf) => bytesToHex(new Uint8Array(buf));

// crypto.subtle só existe em contexto seguro (https:// ou localhost). Numa
// página http:// pela rede local, usa as implementações em JS do @noble/hashes.
const subtle = () => (globalThis.crypto && globalThis.crypto.subtle) || null;

// Hash incremental com a mesma interface do crypto.createHash do Node
// (update(u8) / digest('hex')). crypto.subtle não tem API incremental, e
// usá-lo exigiria juntar o arquivo inteiro em memória.
const createHash = (algo) => {
  if (algo !== 'sha256') throw new Error(`Unsupported hash algorithm: ${algo}`);
  const ctx = sha256.create();
  return {
    update(u8) { ctx.update(u8); return this; },
    digest(encoding) {
      const out = ctx.digest();
      return encoding === 'hex' ? bytesToHex(out) : out;
    }
  };
};

const cryptoAdapter = {
  sha1: async (str) => {
    const s = subtle();
    if (s) return toHex(await s.digest('SHA-1', utf8ToBytes(str)));
    return bytesToHex(sha1(utf8ToBytes(str)));
  },
  sha256: async (u8) => {
    const s = subtle();
    if (s) return toHex(await s.digest('SHA-256', u8));
    return bytesToHex(sha256(u8));
  },
  // HMAC-SHA256(key, message) em hex; key e message são strings.
  hmacSha256: async (key, message) => {
    const s = subtle();
    if (s) {
      const k = await s.importKey('raw', utf8ToBytes(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      return toHex(await s.sign('HMAC', k, utf8ToBytes(message)));
    }
    return bytesToHex(hmac(sha256, utf8ToBytes(key), utf8ToBytes(message)));
  },
  createHash
};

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
