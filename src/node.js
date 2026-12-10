import fs from 'node:fs';
import { Readable, Writable } from 'node:stream';
import crypto from 'node:crypto';
import PeerlinkCore, { PeerlinkError } from './core/Peerlink.js';

export { PeerlinkError };

export const toNodeReadable = (webStream) => Readable.fromWeb(webStream);
export const fromNodeReadable = (nodeStream) => Readable.toWeb(nodeStream);

export default class Peerlink extends PeerlinkCore {
  constructor(opts = {}) {
    super({
      ...opts,
      env: 'node',
      fsAdapter: {
        // start: retomada (o remetente lê a partir do offset pedido pelo receptor).
        createReadStream: (p, start = 0) =>
          Readable.toWeb(fs.createReadStream(p, start > 0 ? { start } : undefined)),
        // start > 0: retomada. O arquivo é cortado em `start` (descarta bytes além
        // do prefixo já conferido) e a gravação continua dali, sem truncar o início.
        createWriteStream: (p, start = 0) => {
          if (start > 0) {
            fs.truncateSync(p, start);
            return Writable.toWeb(fs.createWriteStream(p, { flags: 'r+', start }));
          }
          return Writable.toWeb(fs.createWriteStream(p));
        },
        // saveTo(writable): abort() do Web Stream destrói o Writable com o erro.
        fromNodeWritable: (w) => Writable.toWeb(w),
        fromNodeReadable: (s) => Readable.toWeb(s),
        statSync: fs.statSync
      },
      cryptoAdapter: {
        sha1: async (str) => crypto.createHash('sha1').update(str).digest('hex'),
        sha256: async (u8) => crypto.createHash('sha256').update(u8).digest('hex'),
        randomBytes: (n) => new Uint8Array(crypto.randomBytes(n)),
        hmacSha256: async (key, message) => crypto.createHmac('sha256', key).update(message).digest('hex'),
        createHash: (algo) => crypto.createHash(algo)
      }
    });
  }

  static generateSecret() {
    return crypto.randomBytes(32).toString('hex');
  }

  async _loadWrtc() {
    if (this.opts.wrtc) return;
    try {
      const wrtcModule = await import('@roamhq/wrtc');
      this.opts.wrtc = wrtcModule.default || wrtcModule;
    } catch (e) {
      throw new PeerlinkError('WRTC_MISSING', 'PeerlinkError: WRTC_MISSING - Please npm install @roamhq/wrtc');
    }
  }

  async start() {
    await this._loadWrtc();
    await super.start();
  }

  // Quem escuta também recebe conexões: precisa do wrtc.
  async listen(opts) {
    await this._loadWrtc();
    return super.listen(opts);
  }

  async dial(opts) {
    await this._loadWrtc();
    return super.dial(opts);
  }
}