import { sha256 } from '@noble/hashes/sha2.js';
import { sha1 } from '@noble/hashes/legacy.js';
import { hmac } from '@noble/hashes/hmac.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { gcm } from '@noble/ciphers/aes.js';

const toHex = (buf) => bytesToHex(new Uint8Array(buf));

// crypto.subtle só existe em contexto seguro (https:// ou localhost). Numa
// página http:// pela rede local, usa as implementações em JS do @noble.
const defaultSubtle = () => (globalThis.crypto && globalThis.crypto.subtle) || null;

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

const EMPTY = new Uint8Array(0);

// getSubtle: só para os testes forçarem o caminho sem crypto.subtle.
export function createBrowserCryptoAdapter({ getSubtle = defaultSubtle } = {}) {
  return {
    sha1: async (str) => {
      const s = getSubtle();
      if (s) return toHex(await s.digest('SHA-1', utf8ToBytes(str)));
      return bytesToHex(sha1(utf8ToBytes(str)));
    },
    sha256: async (u8) => {
      const s = getSubtle();
      if (s) return toHex(await s.digest('SHA-256', u8));
      return bytesToHex(sha256(u8));
    },
    // HMAC-SHA256(key, message) em hex; key e message são strings.
    hmacSha256: async (key, message) => {
      const s = getSubtle();
      if (s) {
        const k = await s.importKey('raw', utf8ToBytes(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
        return toHex(await s.sign('HMAC', k, utf8ToBytes(message)));
      }
      return bytesToHex(hmac(sha256, utf8ToBytes(key), utf8ToBytes(message)));
    },
    // HKDF-SHA256 sem salt; ikm e info são strings. Devolve `length` bytes.
    hkdfSha256: async (ikm, info, length) => {
      const s = getSubtle();
      if (s) {
        const k = await s.importKey('raw', utf8ToBytes(ikm), 'HKDF', false, ['deriveBits']);
        const bits = await s.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: EMPTY, info: utf8ToBytes(info) }, k, length * 8);
        return new Uint8Array(bits);
      }
      return hkdf(sha256, utf8ToBytes(ikm), EMPTY, utf8ToBytes(info), length);
    },
    // Chave AES-256-GCM a partir de 32 bytes. O objeto devolvido é opaco.
    aesGcmKey: async (raw) => {
      const s = getSubtle();
      const key = s ? await s.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']) : null;
      return { key, raw: key ? null : raw.slice() };
    },
    // Cifra e devolve cifrado ‖ tag (16 bytes).
    aesGcmSeal: async (k, nonce, plaintext, aad) => {
      if (k.key) {
        const s = getSubtle();
        return new Uint8Array(await s.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad, tagLength: 128 }, k.key, plaintext));
      }
      return gcm(k.raw, nonce, aad).encrypt(plaintext);
    },
    // Decifra cifrado ‖ tag. Lança se a autenticação falhar.
    aesGcmOpen: async (k, nonce, sealed, aad) => {
      if (k.key) {
        const s = getSubtle();
        return new Uint8Array(await s.decrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad, tagLength: 128 }, k.key, sealed));
      }
      return gcm(k.raw, nonce, aad).decrypt(sealed);
    },
    randomBytes: (n) => {
      const c = globalThis.crypto;
      if (!c || typeof c.getRandomValues !== 'function') throw new Error('crypto.getRandomValues is not available');
      return c.getRandomValues(new Uint8Array(n));
    },
    createHash
  };
}
