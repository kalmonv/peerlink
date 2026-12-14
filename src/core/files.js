import { TYPES, FLAGS, RESUME_MIN_VERSION } from './protocol.js';
import { encodeMeta, decodeMeta, encodeReason, decodeReason, decodeAbort, isSize, sanitizeFileName } from './utils.js';
import { PeerlinkError } from './errors.js';
import Emitter from './emitter.js';
import { createInboundStream } from './inbound.js';

// SHA-256 em hex (64 caracteres). Aceita maiúsculas; normaliza para minúsculas.
const SHA256_RE = /^[0-9a-f]{64}$/i;
const parseSha256 = (h, what) => {
  if (typeof h !== 'string' || !SHA256_RE.test(h)) {
    throw new TypeError(`${what} must be a SHA-256 hex string (64 characters)`);
  }
  return h.toLowerCase();
};

// Destinos aceitos por saveTo()/accept(destino):
//   'path'   → caminho de arquivo (Node, via fsAdapter)
//   'web'    → WritableStream (qualquer um, inclusive FileSystemWritableFileStream)
//   'handle' → FileSystemFileHandle (OPFS / File System Access): createWritable()
//   'node'   → Writable do Node (convertido com Writable.toWeb)
const destinationKind = (d) => {
  if (typeof d === 'string') return 'path';
  if (!d || (typeof d !== 'object' && typeof d !== 'function')) return null;
  if (typeof d.getWriter === 'function') return 'web';
  if (typeof d.createWritable === 'function') return 'handle';
  if (typeof d.write === 'function' && typeof d.on === 'function') return 'node';
  return null;
};

// Erros que interrompem a transferência sem invalidar o que já foi gravado:
// com saveTo(destino, { keepPartial: true }), o destino é fechado (commit) em
// vez de abortado, para uma retomada posterior.
const INTERRUPTED = new Set(['PEER_CLOSED', 'ABORTED', 'TIMEOUT']);

// accept() recebe opções puras ({ expectedHash }) ou um destino seguido das opções.
const isOptionsObject = (v) => {
  if (!v || typeof v !== 'object' || destinationKind(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

// Valida a oferta recebida. Retorna só os campos conhecidos, normalizados,
// ou null se a oferta for inválida.
function parseOffer(payload) {
  let o;
  try { o = decodeMeta(payload); } catch (e) { return null; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  if (o.size !== null && !isSize(o.size)) return null;
  if (o.name != null && typeof o.name !== 'string') return null;
  if (o.mime != null && (typeof o.mime !== 'string' || o.mime.length > 255)) return null;
  // sha256 (opcional, 1.1+): hash do arquivo inteiro declarado pelo remetente.
  if (o.sha256 != null && (typeof o.sha256 !== 'string' || !SHA256_RE.test(o.sha256))) return null;
  return {
    name: o.name || 'file',
    size: o.size,
    mime: o.mime || 'application/octet-stream',
    hash: o.hash === true || o.sha256 != null,
    sha256: o.sha256 != null ? o.sha256.toLowerCase() : null,
    // resumable (v3): o remetente aceita começar de um offset. Só vale com tamanho conhecido.
    resumable: o.resumable === true && o.size !== null && o.size > 0
  };
}

export class FileHandler {
  constructor(peer) {
    this.peer = peer;
    this.transfers = new Map(); // channelId -> transfer info
  }

  sendFile(source, opts = {}) {
    if (this.peer.closed) throw new PeerlinkError('PEER_CLOSED', 'Peer closed');
    if (opts.size != null && !isSize(opts.size)) {
      throw new RangeError('opts.size must be a non-negative integer');
    }
    let name = opts.name || 'file';
    // null = tamanho desconhecido (ex.: stream sem opts.size)
    let size = opts.size ?? null;
    // streamFactory(offset): lê a origem a partir de offset. Só as origens em que
    // dá para pular direto ao offset (seekable) são oferecidas como retomáveis.
    let streamFactory = null;
    let seekable = false;

    if (typeof Blob !== 'undefined' && source instanceof Blob) {
      size = size ?? source.size;
      name = opts.name || source.name || 'file';
      seekable = true;
      streamFactory = (off) => (off > 0 ? source.slice(off) : source).stream();
    } else if (typeof source === 'string') {
      const fs = this.peer.core.opts.fsAdapter;
      if (!fs) throw new Error('fsAdapter not available for string path');
      size = size ?? fs.statSync(source).size;
      const baseName = source.replace(/\\/g, '/').split('/').pop() || 'file';
      name = opts.name || baseName;
      seekable = true;
      streamFactory = (off) => fs.createReadStream(source, off);
    } else if (source && typeof source === 'object' && typeof source.pipe === 'function') {
      // Node Readable stream
      const fs = this.peer.core.opts.fsAdapter;
      if (fs && fs.fromNodeReadable) {
        streamFactory = () => fs.fromNodeReadable(source);
      } else {
        throw new Error('Node stream source requires fromNodeReadable in fsAdapter');
      }
    } else if (source && typeof source.getReader === 'function') {
      // ReadableStream
      streamFactory = () => source;
    } else if (source instanceof Uint8Array) {
      const u8 = new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
      size = size ?? u8.length;
      seekable = true;
      streamFactory = (off) => new ReadableStream({
        start(c) { c.enqueue(off > 0 ? u8.subarray(off) : u8); c.close(); }
      });
    } else {
      throw new Error('Unsupported file source');
    }

    // Hash declarado na oferta: o receptor pode recusar antes de receber qualquer
    // byte, e o próprio envio confere a origem contra ele.
    const declaredHash = opts.sha256 != null ? parseSha256(opts.sha256, 'opts.sha256') : null;
    const useHash = declaredHash !== null || (opts.hash ?? this.peer.core.opts.fileOptions.verifyHash);
    const offerMeta = {
      name: String(name),
      size,
      mime: String(opts.mime || 'application/octet-stream'),
      hash: !!useHash
    };
    // Só incluído quando usado: sem a opção, a oferta é idêntica à da 1.0.
    if (declaredHash !== null) offerMeta.sha256 = declaredHash;
    // Retomável: origem seekable, tamanho conhecido e peer v3+ (um peer v2 nunca
    // recebe o campo, então nunca pede offset).
    const resumable = seekable && size !== null && size > 0 &&
      (this.peer.protocolVersion ?? 0) >= RESUME_MIN_VERSION;
    if (resumable) offerMeta.resumable = true;
    // Codifica antes de qualquer efeito: metadados grandes demais falham aqui (TOO_LARGE).
    const offerPayload = encodeMeta(offerMeta);
    const channelId = this.peer.nextChannelId();

    const tx = new Emitter();
    tx.onListenerError = this.peer.core.onListenerError;
    tx.id = channelId;
    // Byte inicial pedido pelo receptor (retomada); 0 numa transferência normal.
    tx.offset = 0;
    let canceled = false;
    let stopError = null;   // motivo do término antecipado (cancel, ABORT remoto, peer fechado)
    let sending = false;    // loop de envio em andamento (após FILE_ACCEPT)
    let settled = false;
    let awaitingAck = false; // FILE_END enviado; aguardando o veredito do receptor
    let ackTimer = null;
    let currentReader = null;
    let settle = null;      // definido dentro da Promise

    // Interrompe a transferência. Se o loop de envio está rodando, ele é acordado
    // (release da janela) e encerra sozinho; senão a Promise é rejeitada aqui.
    const stop = (err) => {
      if (settled || canceled) return;
      canceled = true;
      stopError = err;
      if (currentReader) {
        try { currentReader.cancel(err.message); } catch (e) {}
      }
      if (sending && !awaitingAck) this.peer.flow.release(channelId);
      else settle(err);
    };

    tx.cancel = (reason = 'canceled') => {
      if (settled || canceled) return;
      this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0, encodeReason(reason));
      stop(new PeerlinkError('ABORTED', String(reason)));
    };

    tx.promise = new Promise((resolve, reject) => {
      settle = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(ackTimer);
        this.transfers.delete(channelId);
        if (err) {
          reject(err);
          tx.emit('error', err);
        } else {
          resolve();
          tx.emit('done');
        }
      };

      this.transfers.set(channelId, {
        accept: async (acceptPayload) => {
          if (settled || canceled || sending) return;
          // FILE_ACCEPT com payload { offset } (v3): o receptor já tem [0, offset).
          let startAt = 0;
          if (acceptPayload && acceptPayload.length > 0) {
            let req = null;
            try { req = decodeMeta(acceptPayload); } catch (e) {}
            const off = req && typeof req === 'object' ? req.offset : undefined;
            if (off !== undefined) {
              if (!resumable || !Number.isSafeInteger(off) || off <= 0 || off >= size) {
                // Nunca envia a partir de um ponto inválido: o arquivo ficaria errado.
                const err = new PeerlinkError('PROTOCOL', `Invalid resume offset ${off}`);
                this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0, encodeReason(err.message, err.code));
                settle(err);
                return;
              }
              startAt = off;
            }
          }
          sending = true;
          tx.offset = startAt;
          tx.emit('accepted');
          // SHA-256 incremental: memória constante, qualquer tamanho de arquivo.
          // Numa retomada o remetente não lê o início, então não calcula o hash
          // do arquivo inteiro (o receptor confere com o expectedHash dele).
          const hashCtx = useHash && startAt === 0 ? this.peer.core.opts.cryptoAdapter.createHash('sha256') : null;

          this.peer.flow.open(channelId);
          try {
            const readable = streamFactory(startAt);
            const reader = readable.getReader();
            currentReader = reader;
            let seq = 0, sent = startAt;
            const cs = this.peer.core.opts.chunkSize;
            const startTime = Date.now();

            while (true) {
              if (canceled) throw stopError;
              if (this.peer.closed) throw new PeerlinkError('PEER_CLOSED', 'Peer closed');

              const { done, value } = await reader.read();
              if (canceled) throw stopError;
              if (done) break;

              let offset = 0;
              while (offset < value.length) {
                if (canceled) throw stopError;
                if (this.peer.closed) throw new PeerlinkError('PEER_CLOSED', 'Peer closed');

                const chunk = value.subarray(offset, offset + cs);
                if (size !== null && sent + chunk.length > size) {
                  throw new PeerlinkError('PROTOCOL', `Source is larger than the declared size (${size} bytes)`);
                }
                await this.peer.flow.acquire(channelId, chunk.length);
                this.peer.sendRaw(TYPES.FILE_DATA, 0, channelId, seq++, chunk);
                offset += chunk.length;
                sent += chunk.length;

                const elapsed = (Date.now() - startTime) / 1000;
                const speed = elapsed > 0 ? Math.round((sent - startAt) / elapsed) : 0;
                tx.emit('progress', { sent, total: size, speed });
              }

              if (hashCtx) hashCtx.update(value);
            }

            if (size !== null && sent !== size) {
              throw new PeerlinkError('PROTOCOL', `Source ended at ${sent} bytes, declared size was ${size}`);
            }
            const computedHash = hashCtx ? hashCtx.digest('hex') : null;
            if (declaredHash !== null && computedHash !== null && computedHash !== declaredHash) {
              throw new PeerlinkError('HASH_MISMATCH', `Source hash ${computedHash} does not match opts.sha256 ${declaredHash}`);
            }

            if (canceled) throw stopError;
            this.peer.sendRaw(TYPES.FILE_END, FLAGS.FIN, channelId, seq, encodeMeta({ sha256: computedHash ?? declaredHash }));
            // 'done' só quando o receptor confirmar (tamanho e hash conferidos):
            // ACK resolve, ABORT rejeita com o código dele (ex.: HASH_MISMATCH).
            awaitingAck = true;
            ackTimer = setTimeout(() => {
              settle(new PeerlinkError('TIMEOUT', 'File delivery not acknowledged'));
            }, this.peer.core.opts.messageTimeout || 30000);
          } catch (e) {
            if (canceled) {
              // Interrompido (cancel, ABORT remoto, peer fechado): o erro do
              // acquire()/read() é consequência; usa o motivo real.
              settle(stopError);
            } else {
              // Falha local (leitura da origem, tamanho divergente...): avisa o receptor.
              this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0, encodeReason(e.message, e.code));
              settle(e);
            }
          } finally {
            this.peer.flow.release(channelId);
          }
        },
        reject: (reason) => {
          if (settled || sending) return;
          settled = true;
          this.transfers.delete(channelId);
          reject(new PeerlinkError('REJECTED', reason || 'Transfer rejected by remote peer'));
          tx.emit('rejected');
        },
        ack: () => {
          if (awaitingAck) settle(null);
        },
        abort: (reason, code = 'ABORTED') => {
          stop(new PeerlinkError(code, reason || 'Transfer aborted'));
        }
      });

      this.peer.sendRaw(TYPES.FILE_OFFER, 0, channelId, 0, offerPayload);
    });

    // Quem usa só os eventos (tx.on('error')) não deve receber unhandledRejection;
    // quem usa tx.promise continua recebendo a rejeição normalmente.
    tx.promise.catch(() => {});

    if (opts.signal) {
      if (opts.signal.aborted) {
        tx.cancel('AbortSignal triggered');
      } else {
        opts.signal.addEventListener('abort', () => tx.cancel('AbortSignal triggered'), { once: true });
      }
    }

    return tx;
  }

  handleOffer(frame) {
    const channelId = frame.channelId;
    const fileOpts = this.peer.core.opts.fileOptions;

    const offer = parseOffer(frame.payload);
    if (!offer) {
      this.peer.core.emit('error', new PeerlinkError('PROTOCOL', 'Invalid file offer'));
      this.peer.sendRaw(TYPES.FILE_REJECT, 0, channelId, 0, encodeReason('Invalid offer'));
      return;
    }
    if (offer.size !== null && offer.size > fileOpts.maxFileSize) {
      this.peer.sendRaw(TYPES.FILE_REJECT, 0, channelId, 0, encodeReason('File too large'));
      return;
    }
    // Sem tamanho declarado, o limite é o maxFileSize (verificado durante a recepção).
    const limit = offer.size ?? fileOpts.maxFileSize;

    const recvTx = new Emitter();
    recvTx.onListenerError = this.peer.core.onListenerError;
    const env = this.peer.core.opts.env;
    let received = 0;
    let hashCtx = null;
    let finished = false;
    // Tamanho e hash conferidos (FILE_END válido).
    let verified = false;
    // saveTo() num caminho ou FileSystemFileHandle: o ACK (e o 'done') só saem
    // depois que o destino confirmar a gravação (close() resolvido). Senão o
    // remetente daria a entrega por concluída mesmo se o rename, o flush ou o
    // disco falhassem depois, e poderia apagar a única cópia.
    let commitGated = false;
    let acked = false;

    const sendAbort = (reason, code) => {
      this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0, encodeReason(reason || 'canceled', code));
    };
    const confirm = () => {
      if (acked) return;
      acked = true;
      this.peer.sendRaw(TYPES.ACK, 0, channelId, 0); // confirma ao remetente
      recvTx.emit('done');
    };

    // Encerra a recepção com erro: avisa o remetente (se preciso), falha o
    // stream e emite 'error' uma única vez.
    const fail = (err, { notifySender = true } = {}) => {
      if (finished) return;
      finished = true;
      this.transfers.delete(channelId);
      if (notifySender) sendAbort(err.message, err.code);
      inbound.error(err);
      recvTx.emit('error', err);
    };

    // Os dados só fluem enquanto alguém consome `incoming.stream`
    // (direto, via blob() ou via saveTo()).
    const inbound = createInboundStream(this.peer, channelId, {
      onCancel: (reason) => {
        finished = true;
        this.transfers.delete(channelId);
        sendAbort(reason);
      },
      onOverflow: (err) => {
        this.peer.core.emit('error', err);
        fail(err);
      }
    });

    const incoming = {
      stream: inbound.readable,
      // SHA-256 calculado na recepção (hex). Preenchido no fim, antes de 'done';
      // null se nada foi calculado (sem expectedHash e sem verificação de hash).
      hash: null,
      // Retomada: o stream entrega só os bytes a partir deste offset.
      offset: 0,
      // Junta tudo na memória, até fileOptions.maxBlobSize. Tamanho declarado
      // acima do limite: lança antes de ler (a recepção continua utilizável, ex.
      // com saveTo). Sem tamanho declarado: cancela a recepção ao passar do limite.
      blob: async () => {
        const maxBlob = fileOpts.maxBlobSize;
        if (offer.size !== null && offer.size - incoming.offset > maxBlob) {
          throw new PeerlinkError('TOO_LARGE', `File exceeds maxBlobSize (${maxBlob} bytes): use saveTo() or read incoming.stream`);
        }
        const chunks = [];
        let bytes = 0;
        const reader = incoming.stream.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.length;
          if (bytes > maxBlob) {
            const err = new PeerlinkError('TOO_LARGE', `File exceeds maxBlobSize (${maxBlob} bytes): use saveTo() or read incoming.stream`);
            reader.releaseLock();
            fail(err);
            throw err;
          }
          chunks.push(value);
        }
        return new Blob(chunks, { type: offer.mime });
      },
      // Grava em partes, com backpressure (pipeTo só lê quando o destino aceita
      // mais dados; o remetente só envia o que foi lido). O destino só é
      // fechado (close: commit, no caso do FileSystemWritableFileStream e do
      // caminho no Node) depois de tamanho e hash conferidos; em qualquer falha
      // recebe abort(). WritableStream e Writable genéricos recebem os bytes
      // antes da verificação. Caminho e FileSystemFileHandle: o ACK ao
      // remetente espera o commit (falhou? o remetente recebe ABORT).
      saveTo: async (dest, { keepPartial = false } = {}) => {
        const fs = this.peer.core.opts.fsAdapter;
        const kind = destinationKind(dest);
        // Erros de uso: lançados antes de qualquer efeito (a recepção continua utilizável).
        if (!kind) {
          throw new TypeError('saveTo destination must be a path (Node), a WritableStream, a FileSystemFileHandle or a Node Writable');
        }
        if (kind === 'path' && !(fs && fs.createWriteStream)) {
          throw new PeerlinkError('UNSUPPORTED', 'saveTo(path) is only supported in Node');
        }
        if (kind === 'node' && !(fs && fs.fromNodeWritable)) {
          throw new PeerlinkError('UNSUPPORTED', 'Node Writable destinations require the Node entry');
        }
        if (incoming.stream.locked) throw new TypeError('incoming.stream is already being read');

        // Antes de qualquer await: o FILE_END pode chegar enquanto o destino abre.
        // (Se ele já chegou e o ACK já saiu, ex. saveTo() chamado tarde para um
        // arquivo pequeno que coube na janela, não há o que adiar.)
        const gated = (kind === 'path' || kind === 'handle') && !acked;
        if (gated) commitGated = true;

        // Numa retomada, caminho e FileSystemFileHandle continuam do offset
        // (mantendo o início); WritableStream e Writable ficam a cargo da aplicação.
        const at = incoming.offset;
        let writable;
        try {
          if (kind === 'path') writable = fs.createWriteStream(dest, at, { keepPartial });
          else if (kind === 'node') writable = fs.fromNodeWritable(dest);
          else if (kind === 'handle') {
            if (at > 0) {
              writable = await dest.createWritable({ keepExistingData: true });
              await writable.truncate(at);
              await writable.seek(at);
            } else {
              writable = await dest.createWritable();
            }
          } else writable = dest;
        } catch (e) {
          // Sem destino, os dados nunca fluiriam: encerra a transferência.
          if (writable && typeof writable.abort === 'function') writable.abort(e).catch(() => {});
          incoming.cancel('Could not open the destination');
          throw e;
        }
        try {
          await incoming.stream.pipeTo(writable, { preventAbort: true });
        } catch (err) {
          // Dados conferidos, mas o destino falhou ao gravar ou ao fechar (disco
          // cheio, rename recusado...): o remetente ainda espera o ACK; recebe
          // ABORT, e a transferência termina com erro dos dois lados.
          if (gated && verified && !acked) {
            acked = true;
            sendAbort(`Receiver could not save the file: ${err && err.message}`, 'ABORTED');
            recvTx.emit('error', err);
          }
          // Interrupção com keepPartial: close() guarda o que foi gravado (no
          // OPFS, abort() descartaria a sessão inteira). Conteúdo inválido
          // (HASH_MISMATCH, PROTOCOL...) ou sem keepPartial: abort().
          const keep = keepPartial && err && INTERRUPTED.has(err.code);
          try {
            if (keep) await writable.close();
            else await writable.abort(err);
          } catch (e) {}
          // Retomada que terminou com o hash errado: o parcial guardado (ou o
          // resto recebido) não é do arquivo esperado. Mantido, cada nova
          // retomada baixaria o resto e falharia de novo (ex.: um peer mandou
          // lixo e interrompeu). Com keepPartial, o parcial é esvaziado: a
          // próxima tentativa recomeça do zero (err.partialDiscarded = true).
          if (keepPartial && at > 0 && err && err.code === 'HASH_MISMATCH' &&
              (kind === 'path' || kind === 'handle')) {
            try {
              if (kind === 'path') await fs.truncate(dest, 0);
              else await (await dest.createWritable()).close();
              err.partialDiscarded = true;
            } catch (e) {}
          }
          throw err;
        }
        if (gated) confirm(); // gravado (close() resolveu): agora sim, ACK e 'done'
      },
      cancel: (reason = 'canceled') => {
        fail(new PeerlinkError('ABORTED', String(reason)));
      },
      on: recvTx.on.bind(recvTx)
    };

    let answered = false;
    const offerObj = {
      id: channelId,
      name: sanitizeFileName(offer.name),
      size: offer.size,
      mime: offer.mime,
      hash: offer.hash,
      sha256: offer.sha256,
      resumable: offer.resumable,
      // accept(), accept(opções), accept(destino) ou accept(destino, opções).
      accept: async (destOrOpts, maybeOpts) => {
        if (answered) throw new Error('Offer already answered');
        let dest = destOrOpts;
        let acceptOpts = maybeOpts || {};
        if (isOptionsObject(destOrOpts)) {
          dest = undefined;
          acceptOpts = destOrOpts;
        }
        // Valida antes de responder: opção inválida não consome a oferta.
        const expectedHash = acceptOpts.expectedHash != null
          ? parseSha256(acceptOpts.expectedHash, 'expectedHash')
          : null;
        if (destinationKind(dest) === 'node' && !this.peer.core.opts.fsAdapter?.fromNodeWritable) {
          throw new PeerlinkError('UNSUPPORTED', 'Node Writable destinations require the Node entry');
        }
        const offset = acceptOpts.offset ?? 0;
        if (!Number.isSafeInteger(offset) || offset < 0) {
          throw new RangeError('offset must be a non-negative integer');
        }
        if (offset > 0) {
          if (!offer.resumable) {
            throw new PeerlinkError('UNSUPPORTED', 'The sender does not support resuming this file');
          }
          if (offset >= offer.size) {
            throw new RangeError(`offset must be between 1 and ${offer.size - 1} (file size ${offer.size})`);
          }
          if (expectedHash === null) throw new TypeError('Resuming requires expectedHash');
          if (acceptOpts.prefix == null) {
            throw new TypeError('Resuming requires prefix: the first offset bytes already received');
          }
        }
        answered = true;

        if (expectedHash !== null && offer.sha256 !== null && offer.sha256 !== expectedHash) {
          // O remetente declarou outro conteúdo: recusa antes de qualquer byte.
          this.peer.sendRaw(TYPES.FILE_REJECT, 0, channelId, 0, encodeReason('Hash mismatch'));
          throw new PeerlinkError('HASH_MISMATCH', `Offered hash ${offer.sha256} does not match expected ${expectedHash}`);
        }

        // Com expectedHash, o hash é sempre calculado e comparado com ele (o hash
        // do remetente é ignorado). Sem ele, verifyHash: false no receptor
        // dispensa a verificação (economiza CPU).
        if (expectedHash !== null || (offer.hash && fileOpts.verifyHash)) {
          hashCtx = this.peer.core.opts.cryptoAdapter.createHash('sha256');
        }

        if (offset > 0) {
          // O hash final é do arquivo inteiro: recalcula o do trecho que já
          // temos (lido em partes) antes de pedir o resto. Falhou (prefixo com
          // tamanho errado, erro de leitura)? A oferta continua sem resposta.
          try {
            await this._hashPrefix(acceptOpts.prefix, offset, hashCtx);
          } catch (e) {
            answered = false;
            hashCtx = null;
            throw e;
          }
          if (this.peer.closed) throw new PeerlinkError('PEER_CLOSED', 'Peer closed');
          received = offset;
          incoming.offset = offset;
        }

        this.transfers.set(channelId, {
          data: (payload) => {
            if (received + payload.length > limit) {
              const err = offer.size !== null
                ? new PeerlinkError('PROTOCOL', `Received more data than the declared size (${offer.size} bytes)`)
                : new PeerlinkError('TOO_LARGE', `File exceeds maxFileSize (${fileOpts.maxFileSize} bytes)`);
              fail(err);
              return;
            }
            // O crédito volta ao remetente quando o consumidor ler (ver inbound.js).
            inbound.push(payload);
            received += payload.length;
            recvTx.emit('progress', { received, total: offer.size });

            if (hashCtx) hashCtx.update(payload);
          },
          end: (payload) => {
            if (offer.size !== null && received !== offer.size) {
              fail(new PeerlinkError('PROTOCOL', `File ended at ${received} bytes, declared size was ${offer.size}`));
              return;
            }

            if (hashCtx) {
              // Referência: o hash de quem recebe (expectedHash) ou, sem ele, o
              // declarado pelo remetente (na oferta ou no FILE_END).
              let expected = expectedHash ?? offer.sha256;
              if (expected === null) {
                try { expected = decodeMeta(payload).sha256; } catch (e) {}
                if (typeof expected !== 'string') {
                  fail(new PeerlinkError('HASH_MISMATCH', 'Sender announced a hash but did not send it'));
                  return;
                }
              }
              const computed = hashCtx.digest('hex');
              if (computed !== expected) {
                fail(new PeerlinkError('HASH_MISMATCH', `Hash mismatch: expected ${expected}, got ${computed}`));
                return;
              }
              incoming.hash = computed;
            }

            // Só chega aqui com tamanho e hash conferidos: fim do stream, ACK e
            // 'done' (com saveTo num caminho ou handle, só depois do commit).
            finished = true;
            verified = true;
            this.transfers.delete(channelId);
            // Fecha o stream assim que o consumidor terminar de ler a fila.
            inbound.end();
            if (!commitGated) confirm();
          },
          abort: (reason, code = 'ABORTED') => {
            fail(new PeerlinkError(code, reason || 'Transfer aborted'), { notifySender: false });
          }
        });

        // Sem retomada, FILE_ACCEPT sem payload (como na 1.0).
        this.peer.sendRaw(TYPES.FILE_ACCEPT, 0, channelId, 0, offset > 0 ? encodeMeta({ offset }) : undefined);

        // Caminho só no Node (no browser é ignorado, como na 1.0); os demais
        // destinos (WritableStream, FileSystemFileHandle, Writable) em qualquer ambiente.
        const kind = destinationKind(dest);
        if ((kind === 'path' && env === 'node') || (kind && kind !== 'path')) {
          await incoming.saveTo(dest, { keepPartial: !!acceptOpts.keepPartial });
        }

        return incoming;
      },
      reject: (reason = 'REJECTED') => {
        if (answered) return;
        answered = true;
        this.peer.sendRaw(TYPES.FILE_REJECT, 0, channelId, 0, encodeReason(reason));
      }
    };

    if (this.peer.core.listenerCount('file') > 0) {
      this.peer.core.emit('file', this.peer, offerObj);
    } else {
      offerObj.reject('No handler registered for file offers');
    }
  }

  // Lê o prefixo (os primeiros `offset` bytes, já recebidos) em partes e o
  // passa pelo hash. Precisa ter exatamente `offset` bytes.
  async _hashPrefix(prefix, offset, hashCtx) {
    const fs = this.peer.core.opts.fsAdapter;
    let knownSize = null;
    let open = null;
    if (prefix instanceof Uint8Array) {
      knownSize = prefix.length;
      open = () => new ReadableStream({ start(c) { c.enqueue(prefix); c.close(); } });
    } else if (typeof Blob !== 'undefined' && prefix instanceof Blob) {
      knownSize = prefix.size;
      open = () => prefix.stream();
    } else if (typeof prefix === 'string') {
      if (!fs || !fs.createReadStream) throw new PeerlinkError('UNSUPPORTED', 'A path prefix is only supported in Node');
      knownSize = fs.statSync(prefix).size;
      open = () => fs.createReadStream(prefix);
    } else if (prefix && typeof prefix.getReader === 'function') {
      open = () => prefix;
    } else if (prefix && typeof prefix.pipe === 'function' && fs && fs.fromNodeReadable) {
      open = () => fs.fromNodeReadable(prefix);
    } else {
      throw new TypeError('prefix must be a Blob, Uint8Array, ReadableStream or (Node) a path / Readable');
    }
    if (knownSize !== null && knownSize !== offset) {
      throw new RangeError(`prefix has ${knownSize} bytes, expected exactly ${offset}`);
    }
    const reader = open().getReader();
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > offset) {
        reader.cancel().catch(() => {});
        throw new RangeError(`prefix has more than ${offset} bytes`);
      }
      hashCtx.update(value);
    }
    if (total !== offset) throw new RangeError(`prefix has ${total} bytes, expected exactly ${offset}`);
  }

  handleControl(type, frame) {
    const tx = this.transfers.get(frame.channelId);
    if (!tx) return;
    if (type === TYPES.FILE_ACCEPT && tx.accept) tx.accept(frame.payload);
    else if (type === TYPES.FILE_REJECT && tx.reject) tx.reject(decodeReason(frame.payload, 'REJECTED'));
    else if (type === TYPES.FILE_DATA && tx.data) tx.data(frame.payload);
    else if (type === TYPES.FILE_END && tx.end) tx.end(frame.payload);
    else if (type === TYPES.ACK && tx.ack) tx.ack();
    else if (type === TYPES.ABORT && tx.abort) {
      const { reason, code } = decodeAbort(frame.payload, 'ABORTED');
      tx.abort(reason, code);
    }
  }

  destroy() {
    for (const [channelId, tx] of this.transfers.entries()) {
      if (tx.abort) tx.abort('Peer closed', 'PEER_CLOSED');
    }
    this.transfers.clear();
  }
}
