import { PeerlinkError } from './errors.js';

// ReadableStream de um canal recebido (arquivo ou stream) com controle de
// fluxo fim a fim:
//   - os chunks recebidos ficam numa fila interna e só são entregues ao
//     consumidor quando ele lê (highWaterMark 0 → pull só com leitura pendente);
//   - o CREDIT devolvido ao remetente é exatamente o que foi consumido
//     (agrupado em flow.grant; depois do fim dos dados, nada é devolvido:
//     o remetente já terminou de enviar).
// Assim um consumidor lento faz o remetente pausar e a memória do receptor
// fica limitada à janela de créditos (flow.initialWindow).
// onFinish: chamado uma vez quando a fila deixa de reter memória: todos os
// dados chegaram (END) e já foram entregues ao consumidor, ou o stream terminou
// com erro ou cancelamento. Não espera a leitura final (a que devolve done):
// quem lê exatamente o tamanho esperado e solta o reader também libera.
export function createInboundStream(peer, channelId, { onCancel, onOverflow, onFinish } = {}) {
  const queue = [];
  let queuedBytes = 0;
  let controller = null;
  let waiting = null; // resolve do pull() aguardando dados
  let ended = false;
  let finished = false; // encerrado de vez (erro, cancelamento ou fechado)
  let released = false; // onFinish já chamado
  const release = () => {
    if (released) return;
    released = true;
    if (onFinish) onFinish();
  };
  const finish = () => {
    finished = true;
    release();
  };

  const wake = () => {
    if (!waiting) return;
    const resolve = waiting;
    waiting = null;
    resolve();
  };

  const deliver = () => {
    const chunk = queue.shift();
    queuedBytes -= chunk.length;
    controller.enqueue(chunk);
    if (!ended) peer.flow.grant(channelId, chunk.length);
    else if (queue.length === 0) release(); // último chunk entregue depois do END
  };

  const fail = (err) => {
    if (finished) return;
    finish();
    peer.flow.forget(channelId);
    queue.length = 0;
    queuedBytes = 0;
    try { controller.error(err); } catch (e) {}
    wake();
  };

  const readable = new ReadableStream({
    start(c) { controller = c; },
    pull() {
      if (queue.length > 0) return deliver();
      if (ended) {
        finish();
        controller.close();
        return;
      }
      return new Promise(resolve => { waiting = resolve; });
    },
    cancel(reason) {
      if (finished) return;
      finish();
      peer.flow.forget(channelId);
      queue.length = 0;
      queuedBytes = 0;
      wake();
      if (onCancel) onCancel(reason);
    }
  }, { highWaterMark: 0 });

  return {
    readable,

    push(chunk) {
      if (finished || ended) return;
      queue.push(chunk);
      queuedBytes += chunk.length;
      // O remetente só pode ter `initialWindow` bytes em voo + não consumidos.
      if (queuedBytes > peer.flow.initialWindow) {
        const err = new PeerlinkError('PROTOCOL', `Flow control violation on channel ${channelId}`);
        fail(err);
        if (onOverflow) onOverflow(err);
        return;
      }
      if (waiting) {
        deliver();
        wake();
      }
    },

    // Fim dos dados: fecha o stream depois que a fila for consumida.
    end() {
      if (finished || ended) return;
      ended = true;
      peer.flow.forget(channelId);
      if (queue.length === 0) release(); // nada retido: deixa de contar como aberto
      if (waiting && queue.length === 0) {
        finish();
        controller.close();
        wake();
      }
    },

    error: fail,

    get queuedBytes() { return queuedBytes; }
  };
}
