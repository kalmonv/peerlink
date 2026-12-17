import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable, Writable } from 'node:stream';
import crypto from 'node:crypto';
import PeerlinkCore, { PeerlinkError } from './core/Peerlink.js';
import { createNodeCryptoAdapter } from './nodeCrypto.js';

export { PeerlinkError };

// Caminhos sendo gravados por saveTo() neste processo: duas recepções no mesmo
// destino misturariam os bytes (e o hash de uma conferiria bytes da outra).
const activePaths = new Set();

// Garante no disco a entrada do diretório (rename/criação). No Windows não há
// como abrir um diretório para fsync: o rename do NTFS já é registrado no log.
async function syncDir(dir) {
  if (process.platform === 'win32') return;
  let h = null;
  try {
    h = await fsp.open(dir, 'r');
    await h.sync();
  } catch (e) {
    // Alguns sistemas de arquivos não suportam fsync em diretório.
  } finally {
    if (h) await h.close().catch(() => {});
  }
}

// Modo que o arquivo final deve ter: o do arquivo que ele substitui, ou o padrão
// de um arquivo novo neste processo (0o666 menos a umask).
async function finalMode(p) {
  try {
    return (await fsp.stat(p)).mode & 0o7777;
  } catch (e) {
    let mask = 0o022;
    try { mask = process.umask(); } catch (err) {}
    return 0o666 & ~mask;
  }
}

// WritableStream para saveTo(caminho). Dois modos:
//
// - Download novo sem keepPartial: grava em `<pasta>/.<nome>.peerlink-tmp` e só
//   no close() (depois de tamanho e hash conferidos) faz fsync e renomeia para
//   `p` (atômico na mesma pasta). Quem ler `p` antes vê o conteúdo anterior.
//   O nome do temporário é fixo: o resto de um processo que caiu é sobrescrito
//   na próxima tentativa, em vez de se acumular.
//
// - Retomada (start > 0) ou keepPartial: grava direto em `p`, no lugar. Na
//   retomada, `p` já é um parcial: abre em r+, corta em `start` (descarta bytes
//   além do prefixo já conferido) e continua dali, sem copiar nada (copiar um
//   parcial de GBs travaria o processo por segundos ou minutos). Se o processo
//   cair no meio, o progresso fica em `p` e a próxima retomada continua do
//   tamanho dele. abort() devolve `p` ao estado de antes (corta em `start`).
function fileWriter(p, start, { keepPartial = false } = {}) {
  const key = path.resolve(p);
  if (activePaths.has(key)) throw new Error(`Another transfer is already saving to ${p}`);
  const inPlace = start > 0 || keepPartial;
  let existed = true;
  if (start > 0) {
    const size = fs.statSync(p).size;
    if (size < start) {
      throw new RangeError(`Cannot resume: ${p} has ${size} bytes, fewer than the offset ${start}`);
    }
  } else if (inPlace) {
    existed = fs.existsSync(p);
  }
  const target = inPlace ? p : path.join(path.dirname(p), `.${path.basename(p)}.peerlink-tmp`);
  activePaths.add(key);

  let fh = null;
  let pos = start;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    activePaths.delete(key);
  };
  const closeHandle = async () => {
    const h = fh;
    fh = null;
    if (h) await h.close().catch(() => {});
  };

  return new WritableStream({
    async start() {
      try {
        if (inPlace) {
          // r+: mantém o prefixo. w: cria ou esvazia.
          fh = await fsp.open(target, start > 0 ? 'r+' : 'w');
          if (start > 0) await fh.truncate(start);
        } else {
          // Temporário: apaga o resto de um processo que caiu e cria com wx
          // (O_EXCL: não segue um symlink plantado no lugar; se alguém recriar
          // o nome nesse meio tempo, falha em vez de gravar onde não devia) e
          // 0o600 (ninguém mais lê o conteúdo ainda não verificado).
          await fsp.rm(target, { force: true });
          fh = await fsp.open(target, 'wx', 0o600);
        }
      } catch (e) {
        await closeHandle();
        release();
        throw e;
      }
    },
    async write(chunk) {
      let off = 0;
      while (off < chunk.length) {
        const { bytesWritten } = await fh.write(chunk, off, chunk.length - off, pos);
        off += bytesWritten;
        pos += bytesWritten;
      }
    },
    async close() {
      try {
        // Conferido: o arquivo final fica com as permissões do destino antigo
        // (ou as padrão do processo), não com as 0o600 do temporário.
        if (!inPlace) await fh.chmod(await finalMode(p)).catch(() => {});
        await fh.sync(); // os dados estão no disco antes do ACK ao remetente
        await closeHandle();
        if (!inPlace) {
          await fsp.rename(target, p);
          await syncDir(path.dirname(p));
        }
      } catch (e) {
        await closeHandle();
        if (!inPlace) await fsp.rm(target, { force: true }).catch(() => {});
        throw e;
      } finally {
        release();
      }
    },
    async abort() {
      await closeHandle();
      try {
        if (!inPlace) await fsp.rm(target, { force: true });
        else if (start > 0) await fsp.truncate(p, start); // volta ao prefixo
        else if (!existed) await fsp.rm(p, { force: true });
        else await fsp.truncate(p, 0);
      } catch (e) {
        // Melhor esforço: o erro original da transferência é o que importa.
      } finally {
        release();
      }
    }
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
        // Ver fileWriter: download novo vai para um temporário renomeado no
        // close(); retomada e keepPartial gravam direto em `p`.
        createWriteStream: (p, start = 0, opts) => fileWriter(p, start, opts),
        // saveTo(writable): abort() do Web Stream destrói o Writable com o erro.
        fromNodeWritable: (w) => Writable.toWeb(w),
        fromNodeReadable: (s) => Readable.toWeb(s),
        // Esvazia um parcial inválido (retomada com HASH_MISMATCH, ver files.js).
        truncate: (p, n) => fsp.truncate(p, n),
        statSync: fs.statSync
      },
      cryptoAdapter: createNodeCryptoAdapter()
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

  // Relay: usa o WebSocket global (Node 22+) ou o pacote ws (Node 18 a 21).
  async _loadWebSocket() {
    if (this.opts.WebSocket || typeof globalThis.WebSocket === 'function') return;
    try {
      const wsModule = await import('ws');
      this.opts.WebSocket = wsModule.WebSocket || wsModule.default;
    } catch (e) {
      throw new PeerlinkError('RELAY_FAILED', 'PeerlinkError: RELAY_FAILED - No WebSocket available; please npm install ws');
    }
  }

  async start() {
    await this._loadWrtc();
    if (this.opts.relay) await this._loadWebSocket();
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

  async connectTo(peerId, opts) {
    await this._loadWrtc();
    return super.connectTo(peerId, opts);
  }
}