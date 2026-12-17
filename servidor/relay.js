import crypto from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';

// Servidor relay do Peerlink (protocolo v1, descrito em servidor.md).
//
// - Controle (join, leave, sub, unsub, ping) em JSON; conteúdo (pub, to,
//   signal) em frames binários. O servidor não abre o conteúdo: só lê o
//   cabeçalho (tipo, tópico ou destinatário) e preenche o `from`.
// - Posse do peerId por token (item 6.4), limites por socket (6.5) e
//   backpressure por bufferedAmount (11.2).
//
// Autocontido de propósito (só depende de `ws`): pode ser implantado sem a lib.

export const PROTOCOL_VERSION = 1;

const FRAME = { PUB: 0x01, TO: 0x02, SIGNAL: 0x03 };
const FRAME_NAMES = { [FRAME.PUB]: 'pub', [FRAME.TO]: 'to', [FRAME.SIGNAL]: 'signal' };
const ID_BYTES = 20;
const TOPIC_BYTES = 16;
const ROOM_TOPIC = ''; // tópico da sala inteira: 16 bytes zero no fio
const ZERO_TOPIC = Buffer.alloc(TOPIC_BYTES);
const HEX_RE = /^[0-9a-f]*$/;
const MAX_TOKEN_LENGTH = 256;

// Códigos de fechamento (4000–4999 são da aplicação).
export const CLOSE = { VERSAO: 4001, SUBSTITUIDO: 4002, LIMITE: 4008, BACKPRESSURE: 4009, ORIGEM: 4003 };

export const DEFAULTS = {
  port: 9001,
  host: undefined,
  maxPayload: 16 * 1024,
  maxPeersPerRoom: 2000,
  maxTopics: 64,
  heartbeatMs: 30_000,
  // Origens aceitas (cabeçalho Origin dos navegadores). Vazio: todas.
  // Clientes sem Origin (Node) passam sempre: não há como barrá-los por aqui.
  origins: [],
  // Token bucket por socket: `rate` fichas por segundo, até `burst`.
  limits: {
    join: { rate: 5 / 60, burst: 5 },
    pub: { rate: 20, burst: 50 },
    to: { rate: 20, burst: 20 },
    signal: { rate: 30 / 60, burst: 10 },
    control: { rate: 10, burst: 20 }, // sub, unsub, leave, ping
  },
  // Excessos tolerados antes de fechar o socket: `burst` seguidos, recuperando `rate` por segundo.
  strikes: { rate: 2, burst: 20 },
  // Fila de saída de um socket: acima de `drop`, descarta. Se a fila não baixa
  // de `drop` em `closeAfterMs`, ou passa de `close`, fecha o socket.
  backpressure: { drop: 256 * 1024, close: 1024 * 1024, closeAfterMs: 10_000 },
};

const isHexId = (s, bytes) => typeof s === 'string' && s.length === bytes * 2 && HEX_RE.test(s);
const hashToken = (t) => crypto.createHash('sha256').update(t).digest();

class Bucket {
  constructor({ rate, burst }, now) {
    this.rate = rate;
    this.burst = burst;
    this.tokens = burst;
    this.at = now;
  }

  take(now) {
    this.tokens = Math.min(this.burst, this.tokens + ((now - this.at) / 1000) * this.rate);
    this.at = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

export function createRelayServer(options = {}) {
  const cfg = {
    ...DEFAULTS,
    ...options,
    limits: { ...DEFAULTS.limits, ...(options.limits || {}) },
    strikes: { ...DEFAULTS.strikes, ...(options.strikes || {}) },
    backpressure: { ...DEFAULTS.backpressure, ...(options.backpressure || {}) },
  };
  const now = options.now || (() => Date.now());
  const log = options.log || (() => {});
  const origins = new Set(cfg.origins);

  // room → { peers: Map<peerId, ws>, tokens: Map<peerId, Buffer>, topics: Map<topic, Set<ws>> }
  const rooms = new Map();
  const stats = { connections: 0, messagesIn: 0, messagesOut: 0, bytesOut: 0, dropped: 0, closedSlow: 0, limited: 0 };

  const wss = new WebSocketServer({
    port: cfg.port,
    host: cfg.host,
    maxPayload: cfg.maxPayload,
    // Desligado: com 500 assinantes, seriam 500 compressões por mensagem, e o
    // conteúdo cifrado não comprime (item 11.2).
    perMessageDeflate: false,
    verifyClient: origins.size
      ? ({ origin }) => !origin || origins.has(origin)
      : undefined,
  });

  // Envio com backpressure: um socket lento não acumula fila no servidor.
  const send = (ws, data) => {
    if (ws.readyState !== WebSocket.OPEN) return false;
    const queued = ws.bufferedAmount;
    const bp = cfg.backpressure;
    if (queued > bp.drop) {
      // Como o servidor para de enviar acima de `drop`, a fila quase nunca
      // chega a `close`: o que derruba o socket lento é o tempo sem baixar.
      const t = now();
      if (ws.relay.slowSince === null) ws.relay.slowSince = t;
      if (queued > bp.close || t - ws.relay.slowSince >= bp.closeAfterMs) {
        stats.closedSlow++;
        log('socket lento fechado (%d bytes na fila há %d ms)', queued, t - ws.relay.slowSince);
        ws.close(CLOSE.BACKPRESSURE, 'lento');
        // O close entra no fim da fila: se ela não andar, derruba.
        setTimeout(() => { if (ws.readyState !== WebSocket.CLOSED) ws.terminate(); }, 5000).unref();
        return false;
      }
      stats.dropped++;
      return false;
    }
    ws.relay.slowSince = null;
    ws.send(data);
    stats.messagesOut++;
    stats.bytesOut += data.length;
    return true;
  };

  const sendJson = (ws, obj) => send(ws, JSON.stringify(obj));
  const erro = (ws, motivo, ref, extra) => sendJson(ws, { type: 'erro', motivo, ref, ...extra });

  // Limite de frequência. Quem insiste depois de `limite` é desconectado.
  const allow = (ws, kind, ref) => {
    const t = now();
    if (ws.relay.buckets[kind].take(t)) return true;
    stats.limited++;
    if (!ws.relay.strikes.take(t)) {
      log('socket fechado por insistir no limite (%s)', ref);
      ws.close(CLOSE.LIMITE, 'limite');
      return false;
    }
    erro(ws, 'limite', ref);
    return false;
  };

  const unsubscribeAll = (ws, room) => {
    for (const t of ws.relay.topics) {
      const set = room.topics.get(t);
      if (set) {
        set.delete(ws);
        if (set.size === 0) room.topics.delete(t);
      }
    }
    ws.relay.topics.clear();
  };

  const leave = (ws) => {
    const { room: roomId, peerId } = ws.relay;
    if (!roomId) return;
    ws.relay.room = null;
    ws.relay.peerId = null;
    ws.relay.from = null;
    const room = rooms.get(roomId);
    if (!room) return;
    unsubscribeAll(ws, room);
    // Só libera o peerId se ele ainda aponta para este socket (uma reconexão
    // com o mesmo token já pode tê-lo substituído).
    if (room.peers.get(peerId) === ws) {
      room.peers.delete(peerId);
      room.tokens.delete(peerId);
    }
    if (room.peers.size === 0) rooms.delete(roomId);
  };

  const subscribe = (ws, room, topic) => {
    let set = room.topics.get(topic);
    if (!set) room.topics.set(topic, (set = new Set()));
    set.add(ws);
    ws.relay.topics.add(topic);
  };

  const onJoin = (ws, msg) => {
    if (msg.v !== PROTOCOL_VERSION) {
      erro(ws, 'versao', 'join');
      ws.close(CLOSE.VERSAO, 'versao');
      return;
    }
    if (!allow(ws, 'join', 'join')) return;
    const { room: roomId, peerId, token } = msg;
    if (!isHexId(roomId, ID_BYTES) || !isHexId(peerId, ID_BYTES) ||
        typeof token !== 'string' || !token || token.length > MAX_TOKEN_LENGTH) {
      erro(ws, 'malformado', 'join');
      return;
    }
    // Uma sala por socket: um novo join sai da anterior.
    if (ws.relay.room) leave(ws);

    let room = rooms.get(roomId);
    const tokenHash = hashToken(token);
    const current = room && room.peers.get(peerId);
    if (current && current !== ws) {
      if (!crypto.timingSafeEqual(room.tokens.get(peerId), tokenHash)) {
        erro(ws, 'peer-em-uso', 'join');
        return;
      }
      // Mesmo token: é a reconexão. O socket antigo sai e é fechado.
      leave(current);
      current.close(CLOSE.SUBSTITUIDO, 'substituido');
      room = rooms.get(roomId);
    }
    if (room && room.peers.size >= cfg.maxPeersPerRoom) {
      erro(ws, 'sala-cheia', 'join');
      return;
    }
    if (!room) {
      room = { peers: new Map(), tokens: new Map(), topics: new Map() };
      rooms.set(roomId, room);
    }
    room.peers.set(peerId, ws);
    room.tokens.set(peerId, tokenHash);
    ws.relay.room = roomId;
    ws.relay.peerId = peerId;
    ws.relay.from = Buffer.from(peerId, 'hex');
    subscribe(ws, room, ROOM_TOPIC);
    sendJson(ws, { type: 'joined', v: PROTOCOL_VERSION, peerId });
  };

  const onSub = (ws, msg, add) => {
    const type = add ? 'sub' : 'unsub';
    const room = ws.relay.room && rooms.get(ws.relay.room);
    if (!room) return erro(ws, 'sem-sala', type);
    if (!Array.isArray(msg.topics) || !msg.topics.every((t) => t === ROOM_TOPIC || isHexId(t, TOPIC_BYTES))) {
      return erro(ws, 'malformado', type);
    }
    // Mais tópicos do que cabem num socket: nem processa a lista inteira.
    if (msg.topics.length > cfg.maxTopics + 1) return erro(ws, 'limite', type);
    for (const t of msg.topics) {
      if (t === ROOM_TOPIC) continue; // a sala inteira é sempre assinada
      if (add) {
        if (ws.relay.topics.has(t)) continue;
        // ws.relay.topics inclui a sala inteira.
        if (ws.relay.topics.size - 1 >= cfg.maxTopics) return erro(ws, 'limite', type);
        subscribe(ws, room, t);
      } else if (ws.relay.topics.delete(t)) {
        const set = room.topics.get(t);
        if (set) {
          set.delete(ws);
          if (set.size === 0) room.topics.delete(t);
        }
      }
    }
  };

  const onBinary = (ws, buf) => {
    const type = buf.length ? buf[0] : 0;
    const ref = FRAME_NAMES[type];
    const headerLen = type === FRAME.PUB ? TOPIC_BYTES : ID_BYTES;
    if (!ref || buf.length < 1 + headerLen) return erro(ws, 'malformado', 'binario');
    const room = ws.relay.room && rooms.get(ws.relay.room);
    if (!room) return erro(ws, 'sem-sala', ref);
    if (!allow(ws, ref, ref)) return;

    if (type === FRAME.PUB) {
      const topicBuf = buf.subarray(1, 1 + TOPIC_BYTES);
      const topic = topicBuf.equals(ZERO_TOPIC) ? ROOM_TOPIC : topicBuf.toString('hex');
      const set = room.topics.get(topic);
      if (!set) return;
      // Monta o frame uma vez (tipo ‖ from ‖ tópico ‖ data) e envia o mesmo buffer a todos.
      const out = Buffer.concat([buf.subarray(0, 1), ws.relay.from, buf.subarray(1)]);
      for (const sock of set) {
        if (sock !== ws) send(sock, out);
      }
      return;
    }
    const to = buf.toString('hex', 1, 1 + ID_BYTES);
    const target = room.peers.get(to);
    if (!target || target.readyState !== WebSocket.OPEN) return erro(ws, 'ausente', ref, { to });
    send(target, Buffer.concat([buf.subarray(0, 1), ws.relay.from, buf.subarray(1 + ID_BYTES)]));
  };

  const onText = (ws, data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch (e) {
      return erro(ws, 'malformado', 'json');
    }
    const type = msg && msg.type;
    if (type === 'join') return onJoin(ws, msg);
    if (type !== 'leave' && type !== 'ping' && type !== 'sub' && type !== 'unsub') {
      return erro(ws, 'malformado', String(type));
    }
    if (!allow(ws, 'control', type)) return;
    if (type === 'leave') return leave(ws);
    if (type === 'ping') return sendJson(ws, { type: 'pong' });
    return onSub(ws, msg, type === 'sub');
  };

  wss.on('connection', (ws) => {
    stats.connections++;
    const t = now();
    const buckets = {};
    for (const [k, v] of Object.entries(cfg.limits)) buckets[k] = new Bucket(v, t);
    ws.relay = { room: null, peerId: null, from: null, topics: new Set(), slowSince: null, buckets, strikes: new Bucket(cfg.strikes, t) };
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('message', (data, isBinary) => {
      ws.isAlive = true;
      stats.messagesIn++;
      if (Array.isArray(data)) data = Buffer.concat(data);
      else if (!Buffer.isBuffer(data)) data = Buffer.from(data);
      if (isBinary) onBinary(ws, data);
      else onText(ws, data);
    });
    ws.on('close', () => {
      stats.connections--;
      leave(ws);
    });
    ws.on('error', () => {}); // o 'close' vem em seguida
  });

  // Derruba conexões que não respondem ao ping do protocolo (~2 × heartbeatMs).
  let heartbeat = null;
  if (cfg.heartbeatMs > 0) {
    heartbeat = setInterval(() => {
      for (const ws of wss.clients) {
        if (!ws.isAlive) { ws.terminate(); continue; }
        ws.isAlive = false;
        ws.ping();
      }
    }, cfg.heartbeatMs);
    heartbeat.unref();
  }

  const snapshot = () => {
    let peers = 0;
    for (const room of rooms.values()) peers += room.peers.size;
    return { ...stats, rooms: rooms.size, peers };
  };

  return new Promise((resolve, reject) => {
    wss.once('error', reject);
    wss.once('listening', () => {
      wss.off('error', reject);
      const { port } = wss.address();
      resolve({
        url: `ws://${cfg.host && cfg.host !== '0.0.0.0' ? cfg.host : '127.0.0.1'}:${port}`,
        port,
        rooms,
        wss,
        stats: snapshot,
        // Fecha o servidor. Com `code`, avisa os clientes (eles reconectam).
        close(code = 1001) {
          if (heartbeat) clearInterval(heartbeat);
          for (const ws of wss.clients) ws.close(code, 'servidor saindo');
          return new Promise((r) => {
            const t = setTimeout(() => { for (const ws of wss.clients) ws.terminate(); }, 2000);
            wss.close(() => { clearTimeout(t); r(); });
          });
        },
      });
    });
  });
}
