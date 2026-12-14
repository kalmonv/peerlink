import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable, Writable } from 'node:stream';
import crypto from 'node:crypto';
import PeerlinkCore, { PeerlinkError } from './core/Peerlink.js';

export { PeerlinkError };

// Espera o descritor do fs.WriteStream fechar (no Windows, renomear ou apagar
// um arquivo ainda aberto pode falhar).
const waitClosed = (ws) => (ws.closed ? Promise.resolve() : new Promise((resolve) => ws.once('close', resolve)));

// WritableStream que grava em `<pasta>/.<nome>.<aleatório>.part` e só no close()
// renomeia para `p` (rename na mesma pasta: atômico, e substitui um arquivo
// existente). abort() apaga o temporário.
function atomicFileWriter(p, start) {
  const tmp = path.join(path.dirname(p), `.${path.basename(p)}.${crypto.randomBytes(6).toString('hex')}.part`);
  if (start > 0) {
    const size = fs.statSync(p).size;
    if (size < start) {
      throw new RangeError(`Cannot resume: ${p} has ${size} bytes, fewer than the offset ${start}`);
    }
    fs.copyFileSync(p, tmp);
    fs.truncateSync(tmp, start);
  }
  const ws = fs.createWriteStream(tmp, start > 0 ? { flags: 'r+', start } : { flags: 'wx' });
  let failure = null;
  ws.on('error', (e) => { failure = failure || e; });
  const discard = async () => {
    ws.destroy();
    await waitClosed(ws);
    await fsp.rm(tmp, { force: true }).catch(() => {});
  };
  return new WritableStream({
    write: (chunk) => new Promise((resolve, reject) => {
      if (failure) return reject(failure);
      ws.write(chunk, (err) => (err ? reject(err) : resolve()));
    }),
    close: async () => {
      try {
        await new Promise((resolve, reject) => {
          if (failure) return reject(failure);
          ws.end((err) => (err ? reject(err) : resolve()));
        });
        await waitClosed(ws);
        await fsp.rename(tmp, p);
      } catch (e) {
        await discard();
        throw e;
      }
    },
    abort: discard
  });
}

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
        // Gravação atômica: os dados vão para um temporário na mesma pasta, e só
        // o close() (chamado depois de tamanho e hash conferidos) o renomeia para
        // `p`. Em abort() o temporário é apagado e `p` fica como estava.
        // start > 0: retomada. O temporário começa como cópia de `p` cortada em
        // `start` (descarta bytes além do prefixo já conferido).
        createWriteStream: (p, start = 0) => atomicFileWriter(p, start),
        // saveTo(writable): abort() do Web Stream destrói o Writable com o erro.
        fromNodeWritable: (w) => Writable.toWeb(w),
        fromNodeReadable: (s) => Readable.toWeb(s),
        // Esvazia um parcial inválido (retomada com HASH_MISMATCH, ver files.js).
        truncate: (p, n) => fsp.truncate(p, n),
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