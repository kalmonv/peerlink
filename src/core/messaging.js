import { TYPES, FLAGS } from './protocol.js';
import { concatUint8, encodeJSON, encodeReason, decodeAbort, unrefTimer } from './utils.js';
import { PeerlinkError } from './errors.js';

// Conversas encadeadas (modelo do P2PT):
//   - MSG abre uma conversa; MSG_REPLY carrega `replyTo` = channelId da mensagem respondida.
//   - Quem enviou com { awaitReply: true } recebe a resposta na Promise:
//     [peer, data, msg], onde msg.reply() continua a conversa.
//   - Respostas que ninguém aguarda viram evento 'msg' (com msg.replyTo), em vez de sumirem.
//   - peer.respond(x) responde à última mensagem recebida daquele peer.
// send/reply/respond agora só resolvem com o ACK do receptor, então podem
// rejeitar depois (ex.: PEER_CLOSED se o peer cair antes da confirmação).
// Chamadas "fire-and-forget" (msg.reply('ok') sem await) são comuns; para não
// gerarem unhandledRejection (que derruba o processo no Node), marcamos a
// Promise como tratada. Quem usa await/.catch continua recebendo o erro.
const settledSafely = (promise) => {
  promise.catch(() => {});
  return promise;
};

// Mensagens de vários frames em remontagem ao mesmo tempo, por peer.
export const MAX_INCOMPLETE_MESSAGES = 64;
// Do nosso lado, mensagens de vários frames sendo enviadas ao mesmo tempo para
// um peer: metade do limite do receptor, com folga para os FIN ainda em voo.
// As demais esperam a vez, em vez de serem recusadas lá com TOO_LARGE.
export const MAX_OUTGOING_MULTIFRAME = MAX_INCOMPLETE_MESSAGES / 2;
// Mensagens recusadas lembradas para ignorar os frames ainda em voo.
const MAX_DISCARDED = 256;

// Remontagem somada de todos os peers do processo (o orçamento por peer, sozinho,
// cresce com o número de peers e de instâncias). Acima de
// GLOBAL_BUDGET_FACTOR × maxMessageSize, o crédito de uma mensagem só é devolvido
// se ela é a mais antiga do peer dela (sem isso, um peer poderia ficar parado
// para sempre). Os handlers com bytes em remontagem ficam em `reassembling`,
// para o crédito retido voltar quando sobrar espaço em qualquer um deles.
export const GLOBAL_BUDGET_FACTOR = 4;
let globalPendingBytes = 0;
const reassembling = new Set();
export const _globalPendingBytes = () => globalPendingBytes;

export class MessagingHandler {
  constructor(peer) {
    this.peer = peer;
    this.inFlight = new Map();   // channelId enviado -> { resolve, reject, to }
    this.recvBuffers = new Map(); // channelId recebido -> { chunks, bytes, lastAt... }
    this.discarded = new Set();   // mensagens recebidas recusadas (até MAX_DISCARDED)
    this.pendingBytes = 0;        // soma dos bytes em remontagem (recvBuffers)
    this.staleTimer = null;       // varredura das mensagens paradas (ver _sweepStale)
    this.outgoing = new Map();    // channelId enviando -> { abortReason }
    this.lastReceivedId = null;  // channelId da última mensagem completa recebida
    this.multiActive = 0;         // envios de vários frames em andamento
    this.multiWaiters = [];       // envios de vários frames esperando a vez
  }

  // Vaga para enviar uma mensagem de vários frames (ver MAX_OUTGOING_MULTIFRAME).
  async _acquireMultiSlot() {
    if (this.multiActive < MAX_OUTGOING_MULTIFRAME) {
      this.multiActive++;
      return;
    }
    // true: recebeu a vaga de quem terminou; false: o peer fechou (destroy).
    const got = await new Promise((resolve) => this.multiWaiters.push(resolve));
    if (!got) throw new PeerlinkError('PEER_CLOSED', 'Peer closed');
  }

  // Passa a vaga para o próximo da fila (sem decrementar) ou a devolve.
  _releaseMultiSlot() {
    const next = this.multiWaiters.shift();
    if (next) next(true);
    else this.multiActive--;
  }

  send(data, opts = {}) {
    return settledSafely(this._send(TYPES.MSG, data, null, opts));
  }

  // Responde à última mensagem recebida deste peer (peer.respond do P2PT).
  // Sem mensagem recebida ainda, envia uma mensagem nova. Aguarda a resposta por padrão.
  respond(data, opts = {}) {
    const awaitOpts = { ...opts, awaitReply: opts.awaitReply !== false };
    if (this.lastReceivedId === null) return settledSafely(this._send(TYPES.MSG, data, null, awaitOpts));
    return settledSafely(this._send(TYPES.MSG_REPLY, data, this.lastReceivedId, awaitOpts));
  }

  async _send(type, data, replyTo, opts) {
    if (this.peer.closed) throw new PeerlinkError('PEER_CLOSED', 'Peer is closed');
    const channelId = this.peer.nextChannelId();

    // Registra a espera ANTES de enviar: a resposta pode chegar antes de
    // _sendChunks retornar. O timeout só começa a contar após o envio.
    let waiter = null;
    if (opts.awaitReply) {
      waiter = {};
      waiter.promise = new Promise((resolve, reject) => {
        waiter.resolve = resolve;
        waiter.reject = reject;
      });
      // Se o envio falhar, quem chamou recebe o erro do envio; a rejeição
      // desta Promise (ex.: PEER_CLOSED no destroy) não pode ficar sem handler.
      waiter.promise.catch(() => {});
      this.inFlight.set(channelId, waiter);
    }

    // Confirmação de entrega: resolve com o ACK do receptor (mensagem completa
    // e válida lá), rejeita com o ABORT dele, com PEER_CLOSED ou com TIMEOUT.
    const delivery = { abortReason: null, abortCode: null, to: null };
    delivery.promise = new Promise((resolve, reject) => {
      delivery.resolve = resolve;
      delivery.reject = reject;
    });
    delivery.promise.catch(() => {});
    this.outgoing.set(channelId, delivery);

    try {
      await this._sendChunks(type, channelId, data, replyTo, delivery);
    } catch (e) {
      this._settleDelivery(channelId, e);
      if (waiter) this._clearWaiter(channelId);
      throw e;
    }

    const timeout = this.peer.core.opts.messageTimeout || 30000;

    if (waiter) {
      // A resposta implica entrega; mas um ABORT (ex.: receptor recusou a
      // mensagem) precisa rejeitar a espera pela resposta também.
      delivery.promise.catch((err) => {
        const w = this._clearWaiter(channelId);
        if (w) w.reject(err);
      });
      if (this.inFlight.has(channelId)) {
        waiter.to = setTimeout(() => {
          this.inFlight.delete(channelId);
          this._settleDelivery(channelId, null, true);
          waiter.reject(new PeerlinkError('TIMEOUT', 'Message timed out waiting for reply'));
        }, timeout);
      }
      return waiter.promise;
    }

    // O ACK pode ter chegado antes deste ponto (entrada já removida).
    if (this.outgoing.has(channelId)) {
      delivery.to = setTimeout(() => {
        this._settleDelivery(channelId, new PeerlinkError('TIMEOUT', 'Message delivery not acknowledged'));
      }, timeout);
    }
    await delivery.promise;
    return [this.peer, null];
  }

  // Encerra o acompanhamento de entrega de um canal enviado.
  // silent: só limpa, sem resolver/rejeitar (ex.: timeout da resposta já reportado).
  _settleDelivery(channelId, err, silent = false) {
    const d = this.outgoing.get(channelId);
    if (!d) return;
    clearTimeout(d.to);
    this.outgoing.delete(channelId);
    if (silent) return;
    if (err) d.reject(err);
    else d.resolve();
  }

  handleAck(frame) {
    this._settleDelivery(frame.channelId, null);
  }

  _clearWaiter(channelId) {
    const w = this.inFlight.get(channelId);
    if (!w) return null;
    clearTimeout(w.to);
    this.inFlight.delete(channelId);
    return w;
  }

  _makeMsg(channelId, data, replyTo) {
    return {
      id: channelId,
      data,
      replyTo,
      reply: (payload, opts = {}) => settledSafely(this._send(TYPES.MSG_REPLY, payload, channelId, opts))
    };
  }

  async _sendChunks(type, channelId, data, replyTo, delivery) {
    let payload, subType;
    if (typeof data === 'string') { payload = new TextEncoder().encode(data); subType = 0; }
    else if (data instanceof Uint8Array) { payload = data; subType = 2; }
    else { payload = encodeJSON(data); subType = 1; }

    const max = this.peer.core.opts.maxMessageSize;
    if (payload.length > max) {
      throw new PeerlinkError('TOO_LARGE', `Message too large: ${payload.length} bytes (maxMessageSize ${max}). Use sendFile or createStream.`);
    }

    const cs = this.peer.core.opts.chunkSize;
    // Cabe no primeiro frame (1 byte de subtipo + 4 de replyTo)? Então o
    // receptor não a remonta e ela não conta no limite dele.
    const multiFrame = payload.length > cs - 1 - (replyTo !== null ? 4 : 0);
    if (multiFrame) await this._acquireMultiSlot();
    this.peer.flow.open(channelId);
    try {
      await this._sendFrames(type, channelId, payload, subType, replyTo, cs);
    } catch (e) {
      // ABORT do receptor durante o envio (ex.: mensagem acima do limite dele):
      // o acquire() falha porque a janela foi liberada; reporta o motivo real.
      if (delivery.abortReason !== null) throw new PeerlinkError(delivery.abortCode, delivery.abortReason);
      throw e;
    } finally {
      this.peer.flow.release(channelId);
      if (multiFrame) this._releaseMultiSlot();
    }
  }

  // ABORT do receptor para uma mensagem nossa (durante ou após o envio).
  handleAbort(frame) {
    const delivery = this.outgoing.get(frame.channelId);
    if (!delivery) return;
    const { reason, code } = decodeAbort(frame.payload, 'Message aborted by remote peer');
    delivery.abortReason = reason;
    delivery.abortCode = code;
    this.peer.flow.release(frame.channelId); // acorda um envio em andamento
    this._settleDelivery(frame.channelId, new PeerlinkError(code, reason));
  }

  async _sendFrames(type, channelId, payload, subType, replyTo, cs) {
    let offset = 0, seq = 0;
    while (offset < payload.length || seq === 0) {
      if (this.peer.closed) throw new PeerlinkError('PEER_CLOSED', 'Peer closed during transmission');
      const isFirst = seq === 0;
      const hasReplyTo = isFirst && replyTo !== null;
      let chunkLen = Math.min(payload.length - offset, cs - (isFirst ? 1 : 0) - (hasReplyTo ? 4 : 0));
      if (chunkLen < 0) chunkLen = 0;

      const isFin = (offset + chunkLen) >= payload.length;
      let chunk = new Uint8Array(chunkLen + (isFirst ? 1 : 0) + (hasReplyTo ? 4 : 0));
      let ptr = 0;

      if (hasReplyTo) {
        new DataView(chunk.buffer, chunk.byteOffset).setUint32(ptr, replyTo, false);
        ptr += 4;
      }
      if (isFirst) { chunk[ptr++] = subType; }
      chunk.set(payload.subarray(offset, offset + chunkLen), ptr);

      await this.peer.flow.acquire(channelId, chunk.length);
      this.peer.sendRaw(type, isFin ? FLAGS.FIN : 0, channelId, seq++, chunk);
      offset += chunkLen;
    }
  }

  handleMsg(frame, isReply) {
    const channelId = frame.channelId;
    const isFin = (frame.flags & FLAGS.FIN) !== 0;

    // Restos de uma mensagem já descartada (frames que já estavam em voo).
    if (this.discarded.has(channelId)) {
      if (isFin) this.discarded.delete(channelId);
      return;
    }

    // Recusa a mensagem: descarta o que chegou dela, ignora o resto e avisa
    // o remetente (a entrega dele falha) e o app local.
    const refuse = (code, reason, localMessage) => {
      this._dropBuffer(channelId);
      if (!isFin) this._markDiscarded(channelId);
      this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0, encodeReason(reason, code));
      this.peer.core.emit('error', new PeerlinkError(code, localMessage));
    };

    let buf = this.recvBuffers.get(channelId);
    if (!buf) {
      // Mensagens de vários frames ficam em remontagem até o FIN: limita
      // quantas um peer pode deixar abertas ao mesmo tempo.
      if (!isFin && this.recvBuffers.size >= MAX_INCOMPLETE_MESSAGES) {
        return refuse('TOO_LARGE', 'Too many incomplete messages',
          `Peer has more than ${MAX_INCOMPLETE_MESSAGES} incomplete messages`);
      }
      // granted: crédito já devolvido (ou agrupado em flow.grant);
      // deferred: crédito retido porque a remontagem passou do orçamento;
      // lastAt: último frame recebido ou crédito devolvido (ver _sweepStale).
      buf = { chunks: [], bytes: 0, granted: 0, deferred: 0, lastAt: Date.now() };
      this.recvBuffers.set(channelId, buf);
      reassembling.add(this);
      this._ensureSweep();
    }
    const len = frame.payload.length;
    buf.chunks.push(frame.payload);
    buf.bytes += len;
    buf.lastAt = Date.now();
    this.pendingBytes += len;
    globalPendingBytes += len;

    // Limite de memória por mensagem (+5 bytes de cabeçalho: replyTo + subtipo).
    const max = this.peer.core.opts.maxMessageSize + 5;
    if (buf.bytes > max) {
      return refuse('TOO_LARGE', 'Message exceeds maxMessageSize',
        `Incoming message exceeds maxMessageSize (${max - 5} bytes)`);
    }

    // O remetente só pode ter initialWindow bytes além do crédito devolvido.
    if (buf.bytes - buf.granted > this.peer.flow.initialWindow) {
      return refuse('PROTOCOL', 'Flow control violation',
        `Flow control violation on message channel ${channelId}`);
    }

    // Mensagens são remontadas em memória: crédito devolvido na hora
    // (agrupado), enquanto o total em remontagem neste peer e no processo cabe
    // no orçamento. Acima dele, o crédito fica retido (o remetente pausa),
    // exceto para a mensagem mais antiga do peer, que sempre avança: ela
    // termina (ou estoura o maxMessageSize), sai da remontagem e libera a vez
    // das outras.
    // No último frame, não: o remetente já terminou e liberou a janela, e o
    // ACK é a confirmação que ele espera.
    if (!isFin) {
      const oldest = this.recvBuffers.keys().next().value === channelId;
      if (oldest || this._hasRoom()) {
        this._grant(channelId, buf, buf.deferred + len);
        buf.deferred = 0;
      } else {
        buf.deferred += len;
      }
    }

    if (isFin) {
      this._dropBuffer(channelId);
      const full = concatUint8(buf.chunks);
      let ptr = 0, replyTo = null;

      // Mensagem inválida: avisa o remetente (a entrega dele falha) e o app local.
      const reject = (reason) => {
        this.peer.sendRaw(TYPES.ABORT, 0, channelId, 0, encodeReason(reason, 'PROTOCOL'));
        this.peer.core.emit('error', new PeerlinkError('PROTOCOL', reason));
      };

      // Cabeçalho mínimo: [replyTo u32 se resposta] + subtipo u8
      if (full.length < (isReply ? 5 : 1)) return reject('Truncated message');

      if (isReply) {
        replyTo = new DataView(full.buffer, full.byteOffset).getUint32(ptr, false);
        ptr += 4;
      }
      const subType = full[ptr++];
      const dataBytes = full.subarray(ptr);
      
      let data = dataBytes;
      if (subType === 0) data = new TextDecoder().decode(dataBytes);
      else if (subType === 1) {
        try {
          data = JSON.parse(new TextDecoder().decode(dataBytes));
        } catch (e) {
          return reject('Invalid JSON payload');
        }
      } else if (subType !== 2) {
        return reject(`Unknown message subtype ${subType}`);
      }

      // Entregue e válida: confirma ao remetente antes de repassar ao app
      // (o ACK chega antes de qualquer resposta, pois o canal é ordenado).
      this.peer.sendRaw(TYPES.ACK, 0, channelId, 0);

      const msg = this._makeMsg(channelId, data, replyTo);
      this.lastReceivedId = channelId;

      // replyTo é um channelId nosso; só resolvemos esperas que nós mesmos registramos.
      const isOurs = replyTo !== null && this.peer._isLocalChannel(replyTo);
      const waiter = isOurs ? this._clearWaiter(replyTo) : null;
      if (isOurs) this._settleDelivery(replyTo, null); // a resposta implica entrega
      if (waiter) {
        waiter.resolve([this.peer, data, msg]);
      } else {
        this.peer.core.emit('msg', this.peer, msg);
      }
    }
  }

  // Orçamento de bytes em remontagem por peer (todas as mensagens incompletas).
  _budget() {
    return 2 * (this.peer.core.opts.maxMessageSize + 5);
  }

  // Orçamento somado de todos os peers do processo (ver GLOBAL_BUDGET_FACTOR).
  _globalBudget() {
    return GLOBAL_BUDGET_FACTOR * (this.peer.core.opts.maxMessageSize + 5);
  }

  _hasRoom() {
    return this.pendingBytes <= this._budget() && globalPendingBytes <= this._globalBudget();
  }

  _grant(channelId, buf, amount) {
    if (amount <= 0) return;
    buf.granted += amount;
    buf.lastAt = Date.now(); // o prazo de inatividade conta a partir do crédito
    this.peer.flow.grant(channelId, amount);
  }

  // Devolve o crédito retido: a mensagem mais antiga sempre, as demais
  // enquanto o total (do peer e do processo) couber no orçamento.
  _regrant() {
    let first = true;
    for (const [id, b] of this.recvBuffers) {
      if (b.deferred > 0 && (first || this._hasRoom())) {
        this._grant(id, b, b.deferred);
        b.deferred = 0;
      }
      first = false;
    }
  }

  // Tira uma mensagem da remontagem (completa ou recusada) e, com o espaço
  // liberado, devolve o crédito retido das outras, deste peer e dos demais.
  _dropBuffer(channelId) {
    const buf = this.recvBuffers.get(channelId);
    if (!buf) return;
    this.recvBuffers.delete(channelId);
    this.pendingBytes -= buf.bytes;
    globalPendingBytes -= buf.bytes;
    this.peer.flow.forget(channelId);
    if (this.recvBuffers.size === 0) this._stopReassembling();
    this._regrant();
    this._regrantOthers();
  }

  _regrantOthers() {
    for (const h of [...reassembling]) if (h !== this) h._regrant();
  }

  _stopReassembling() {
    reassembling.delete(this);
    clearInterval(this.staleTimer);
    this.staleTimer = null;
  }

  // Prazo de inatividade das mensagens incompletas: uma que fica
  // messageTimeout sem receber frame (tendo crédito para enviar) é descartada
  // com TIMEOUT. Sem isso, um peer seguraria a memória de remontagem (e a vaga
  // de "mais antiga") para sempre, mantendo a conexão viva só com heartbeats.
  // As que esperam crédito retido por nós não contam: o relógio delas começa
  // quando o crédito volta.
  _ensureSweep() {
    if (this.staleTimer) return;
    const timeout = this.peer.core.opts.messageTimeout || 30000;
    this.staleTimer = unrefTimer(setInterval(() => this._sweepStale(), Math.max(250, timeout / 4)));
  }

  _sweepStale() {
    const timeout = this.peer.core.opts.messageTimeout || 30000;
    const now = Date.now();
    for (const [id, b] of [...this.recvBuffers]) {
      if (b.deferred > 0 || now - b.lastAt <= timeout) continue;
      this._dropBuffer(id);
      this._markDiscarded(id);
      // No fio vai ABORTED (TIMEOUT não está entre os códigos aceitos de um peer).
      this.peer.sendRaw(TYPES.ABORT, 0, id, 0, encodeReason('Message stalled: no data received in time', 'ABORTED'));
      this.peer.core.emit('error', new PeerlinkError('TIMEOUT',
        `Incoming message stalled: no data for ${timeout} ms (discarded)`));
    }
  }

  // Lembra uma mensagem recusada para ignorar os frames dela ainda em voo.
  // Limitado: um peer que nunca manda o FIN não faz o Set crescer sem fim
  // (a entrada mais antiga sai; frames dela que ainda cheguem contam como
  // mensagem nova, sujeita aos mesmos limites).
  _markDiscarded(channelId) {
    if (this.discarded.size >= MAX_DISCARDED) {
      this.discarded.delete(this.discarded.values().next().value);
    }
    this.discarded.add(channelId);
  }

  destroy() {
    for (const d of this.outgoing.values()) {
      clearTimeout(d.to);
      d.reject(new PeerlinkError('PEER_CLOSED', 'Peer closed'));
    }
    for (const req of this.inFlight.values()) {
      clearTimeout(req.to);
      req.reject(new PeerlinkError('PEER_CLOSED', 'Peer closed'));
    }
    this.inFlight.clear();
    // Envios esperando vaga: acordam e falham com PEER_CLOSED (ver _acquireMultiSlot).
    for (const wake of this.multiWaiters.splice(0)) wake(false);
    this.recvBuffers.clear();
    globalPendingBytes -= this.pendingBytes;
    this.pendingBytes = 0;
    this._stopReassembling();
    this._regrantOthers(); // o espaço liberado volta para os outros peers
    this.discarded.clear();
    this.outgoing.clear();
  }
}
