import { TYPES, FLAGS } from './protocol.js';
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

// accept() recebe opções puras ({ expectedHash }) ou um destino (caminho,
// WritableStream, FileSystemFileHandle...) seguido das opções.
const isPlainObject = (v) => {
  if (!v || typeof v !== 'object') return false;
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
    sha256: o.sha256 != null ? o.sha256.toLowerCase() : null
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
    let streamFactory = null;

    if (typeof Blob !== 'undefined' && source instanceof Blob) {
      size = size ?? source.size;
      name = opts.name || source.name || 'file';
      streamFactory = () => source.stream();
    } else if (typeof source === 'string') {
      const fs = this.peer.core.opts.fsAdapter;
      if (!fs) throw new Error('fsAdapter not available for string path');
      size = size ?? fs.statSync(source).size;
      const baseName = source.replace(/\\/g, '/').split('/').pop() || 'file';
      name = opts.name || baseName;
      streamFactory = () => fs.createReadStream(source);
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
      streamFactory = () => new ReadableStream({
        start(c) { c.enqueue(u8); c.close(); }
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
    // Codifica antes de qualquer efeito: metadados grandes demais falham aqui (TOO_LARGE).
    const offerPayload = encodeMeta(offerMeta);
    const channelId = this.peer.nextChannelId();

    const tx = new Emitter();
    tx.onListenerError = this.peer.core.onListenerError;
    tx.id = channelId;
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
        accept: async () => {
          if (settled || canceled || sending) return;
          sending = true;
          tx.emit('accepted');
          // SHA-256 incremental: memória constante, qualquer tamanho de arquivo.
          const hashCtx = useHash ? this.peer.core.opts.cryptoAdapter.createHash('sha256') : null;

          this.peer.flow.open(channelId);
          try {
            const readable = streamFactory();
            const reader = readable.getReader();
            currentReader = reader;
            let seq = 0, sent = 0;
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
                const speed = elapsed > 0 ? Math.round(sent / elapsed) : 0;
                tx.emit('progress', { sent, total: size, speed });
              }

              if (hashCtx) hashCtx.update(value);
            }

            if (size !== null && sent !== size) {
              throw new PeerlinkError('PROTOCOL', `Source ended at ${sent} bytes, declared size was ${size}`);
            }
            const computedHash = hashCtx ? hashCtx.digest('hex') : null;
            if (declaredHash !== null && computedHash !== declaredHash) {
              throw new PeerlinkError('HASH_MISMATCH', `Source hash ${computedHash} does not match opts.sha256 ${declaredHash}`);
            }

            if (canceled) throw stopError;
            this.peer.sendRaw(TYPES.FILE_END, FLAGS.FIN, channelId, seq, encodeMeta({ sha256: computedHash }));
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

    const sendAbort = (reason, code) => {
      this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0, encodeReason(reason || 'canceled', code));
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
      blob: async () => {
        const chunks = [];
        const reader = incoming.stream.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
        }
        return new Blob(chunks, { type: offer.mime });
      },
      saveTo: async (destPath) => {
        const fs = this.peer.core.opts.fsAdapter;
        if (!fs || !fs.createWriteStream) throw new Error('saveTo only supported in Node');
        const writable = fs.createWriteStream(destPath);
        await incoming.stream.pipeTo(writable);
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
      // accept(), accept(opções), accept(destino) ou accept(destino, opções).
      accept: async (destOrOpts, maybeOpts) => {
        if (answered) throw new Error('Offer already answered');
        let dest = destOrOpts;
        let acceptOpts = maybeOpts || {};
        if (isPlainObject(destOrOpts)) {
          dest = undefined;
          acceptOpts = destOrOpts;
        }
        // Valida antes de responder: opção inválida não consome a oferta.
        const expectedHash = acceptOpts.expectedHash != null
          ? parseSha256(acceptOpts.expectedHash, 'expectedHash')
          : null;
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

            // Só chega aqui com tamanho e hash conferidos: ACK, fim do stream e 'done'.
            finished = true;
            this.transfers.delete(channelId);
            this.peer.sendRaw(TYPES.ACK, 0, channelId, 0); // confirma ao remetente
            // Fecha o stream assim que o consumidor terminar de ler a fila.
            inbound.end();
            recvTx.emit('done');
          },
          abort: (reason, code = 'ABORTED') => {
            fail(new PeerlinkError(code, reason || 'Transfer aborted'), { notifySender: false });
          }
        });

        this.peer.sendRaw(TYPES.FILE_ACCEPT, 0, channelId, 0);

        if (dest && typeof dest === 'string' && env === 'node') {
          await incoming.saveTo(dest);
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

  handleControl(type, frame) {
    const tx = this.transfers.get(frame.channelId);
    if (!tx) return;
    if (type === TYPES.FILE_ACCEPT && tx.accept) tx.accept();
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
