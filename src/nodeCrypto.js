import crypto from 'node:crypto';

const TAG_BYTES = 16;

export function createNodeCryptoAdapter() {
  return {
    sha1: async (str) => crypto.createHash('sha1').update(str).digest('hex'),
    sha256: async (u8) => crypto.createHash('sha256').update(u8).digest('hex'),
    randomBytes: (n) => new Uint8Array(crypto.randomBytes(n)),
    hmacSha256: async (key, message) => crypto.createHmac('sha256', key).update(message).digest('hex'),
    createHash: (algo) => crypto.createHash(algo),
    // HKDF-SHA256 sem salt; ikm e info são strings. Devolve `length` bytes.
    hkdfSha256: (ikm, info, length) => new Promise((resolve, reject) => {
      crypto.hkdf('sha256', Buffer.from(ikm, 'utf8'), Buffer.alloc(0), Buffer.from(info, 'utf8'), length, (err, out) => {
        if (err) reject(err);
        else resolve(new Uint8Array(out));
      });
    }),
    // Chave AES-256-GCM a partir de 32 bytes. O objeto devolvido é opaco.
    aesGcmKey: async (raw) => ({ raw: Buffer.from(raw) }),
    // Cifra e devolve cifrado ‖ tag (16 bytes).
    aesGcmSeal: async (k, nonce, plaintext, aad) => {
      const c = crypto.createCipheriv('aes-256-gcm', k.raw, nonce, { authTagLength: TAG_BYTES });
      c.setAAD(aad);
      const out = Buffer.concat([c.update(plaintext), c.final(), c.getAuthTag()]);
      return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
    },
    // Decifra cifrado ‖ tag. Lança se a autenticação falhar.
    aesGcmOpen: async (k, nonce, sealed, aad) => {
      if (sealed.length < TAG_BYTES) throw new Error('Ciphertext too short');
      const d = crypto.createDecipheriv('aes-256-gcm', k.raw, nonce, { authTagLength: TAG_BYTES });
      d.setAuthTag(sealed.subarray(sealed.length - TAG_BYTES));
      d.setAAD(aad);
      const out = Buffer.concat([d.update(sealed.subarray(0, sealed.length - TAG_BYTES)), d.final()]);
      return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
    }
  };
}
