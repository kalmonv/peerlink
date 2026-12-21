import crypto from 'node:crypto';
import { BlockList, isIP } from 'node:net';
import { Server as TlsServer } from 'node:tls';
import { WebSocketServer, WebSocket } from 'ws';

// Servidor relay do Peerlink (protocolo v1, descrito em servidor.md).
//
// - Controle (join, leave, sub, unsub, ping) em JSON; conteúdo (pub, to,
//   signal) em frames binários. O servidor não abre o conteúdo: só lê o
//   cabeçalho (tipo, tópico ou destinatário) e preenche o `from`.
// - Posse do peerId por token (item 6.4), limites por socket e por IP (6.5) e
//   backpressure por bufferedAmount (11.2).
// - Presença opcional (5.6): quem pede no join recebe a lista da sala e avisos
//   de entrada e saída, agrupados.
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
export const CLOSE = { VERSAO: 4001, SUBSTITUIDO: 4002, LIMITE: 4008, BACKPRESSURE: 4009, SEM_SALA: 4010, ORIGEM: 4003 };

export const DEFAULTS = {
  port: 9001,
  host: undefined,
  // Servidor HTTP(S) já criado e ainda sem listen(), no lugar de port/host: é como
  // se faz TLS aqui mesmo. Quem o cria chama listen() depois de createRelayServer(),
  // sem esperar por ela (a promessa resolve quando ele está ouvindo),
  // e o fecha depois de close().
  server: undefined,
  maxPayload: 16 * 1024,
  maxPeersPerRoom: 2000,
  maxTopics: 64,
  heartbeatMs: 30_000,
  // Origens aceitas (cabeçalho Origin dos navegadores). Vazio: todas.
  // Clientes sem Origin (Node) passam sempre: não há como barrá-los por aqui.
  origins: [],
  // Conexões abertas no total. Como cada socket fica numa sala só, também é o teto de salas.
  maxConnections: 5000,
  // Por IP (IPv6: por /64): conexões abertas e ritmo de conexões novas. Sem o
  // ritmo, bastaria reconectar para zerar os limites por socket. Folgado, porque
  // um IP pode ser uma empresa ou o CGNAT de uma operadora. 0 ou null desliga.
  maxConnectionsPerIp: 200,
  connectRate: { rate: 2, burst: 200 },
  // Proxies na frente do servidor (IPs ou CIDRs). Só deles o cabeçalho `ipHeader`
  // é aceito como IP do cliente: de qualquer outro, ele seria falsificável.
  trustedProxies: [],
  ipHeader: 'x-forwarded-for',
  // Socket sem sala por este tempo é fechado (conferido a cada heartbeat).
  roomlessMs: 30_000,
  // Avisos de presença são agrupados por este tempo: quando a sala inteira
  // reconecta, vão poucas mensagens grandes, e não uma por par de peers.
  presenceDelayMs: 250,
  // Token bucket por socket: `rate` fichas por segundo, até `burst`. O cliente
  // recebe os de conteúdo no `joined` e espaça os envios por eles.
  limits: {
    join: { rate: 5 / 60, burst: 5 },
    pub: { rate: 20, burst: 50 },
    to: { rate: 20, burst: 20 },
    signal: { rate: 2, burst: 40 }, // quem entra numa voz manda uma oferta por participante
    bytes: { rate: 64 * 1024, burst: 256 * 1024 }, // recebidos (pub, to e signal)
    fanout: { rate: 1024 * 1024, burst: 8 * 1024 * 1024 }, // bytes × destinatários: o custo real de um pub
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

  // Quanto falta (ms) para caber `cost`; 0 = cabe agora. Um custo acima de
  // `burst` nunca caberia: ele exige (e gasta) o balde cheio.
  wait(now, cost = 1) {
    this.tokens = Math.min(this.burst, this.tokens + (Math.max(0, now - this.at) / 1000) * this.rate);
    this.at = now;
    const missing = Math.min(cost, this.burst) - this.tokens;
    return missing <= 0 ? 0 : Math.ceil((missing / this.rate) * 1000);
  }

  take(now, cost = 1) {
    if (this.wait(now, cost) > 0) return false;
    this.tokens -= Math.min(cost, this.burst);
    return true;
  }
}

const CONTENT_LIMITS = ['pub', 'to', 'signal', 'bytes', 'fanout'];

const plainIp = (ip) => String(ip || '').trim().replace(/^::ffff:(?=\d+\.)/i, '');

// Chave de contagem: o IPv4 inteiro ou o /64 do IPv6 (um cliente tem o /64 todo).
function ipKey(ip) {
  if (isIP(ip) !== 6) return ip;
  const [head, tail] = ip.split('%')[0].toLowerCase().split('::');
  const a = head ? head.split(':') : [];
  const b = tail ? tail.split(':') : [];
  const groups = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

function blockList(entries) {
  const list = new BlockList();
  for (const e of entries) {
    const [ip, prefix] = String(e).trim().split('/');
    const v = isIP(ip);
    if (!v) throw new TypeError(`Invalid trusted proxy: ${e}`);
    list.addSubnet(ip, prefix === undefined ? (v === 6 ? 128 : 32) : Number(prefix), v === 6 ? 'ipv6' : 'ipv4');
  }
  return list;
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

  const proxies = blockList(cfg.trustedProxies);
  const contentLimits = Object.fromEntries(CONTENT_LIMITS.map((k) => [k, [cfg.limits[k].rate, cfg.limits[k].burst]]));

  // Chave do IP → { open, bucket }
  const ips = new Map();

  const clientIp = (req) => {
    const direct = plainIp(req.socket.remoteAddress);
    const v = isIP(direct);
    if (!v || !proxies.check(direct, v === 6 ? 'ipv6' : 'ipv4')) return direct;
    // Com vários valores, o último é o que o nosso proxy acrescentou.
    const given = plainIp(String(req.headers[cfg.ipHeader.toLowerCase()] || '').split(',').pop());
    return isIP(given) ? given : direct;
  };

  // Motivo HTTP para recusar a conexão, ou 0 para aceitar.
  const refuse = (origin, req) => {
    if (origins.size && origin && !origins.has(origin)) return 401;
    if (wss.clients.size >= cfg.maxConnections) return 503;
    const key = ipKey(clientIp(req));
    const t = now();
    let entry = ips.get(key);
    if (!entry) ips.set(key, (entry = { open: 0, bucket: cfg.connectRate ? new Bucket(cfg.connectRate, t) : null }));
    if ((cfg.maxConnectionsPerIp && entry.open >= cfg.maxConnectionsPerIp) || (entry.bucket && !entry.bucket.take(t))) {
      log('conexão recusada por limite de IP (%s, %d abertas)', key, entry.open);
      return 429;
    }
    return 0;
  };

  // Esquece IPs sem conexão e com o balde já cheio de novo.
  const sweepIps = () => {
    const t = now();
    for (const [key, e] of ips) {
      if (e.open === 0 && (!e.bucket || e.bucket.wait(t, e.bucket.burst) === 0)) ips.delete(key);
    }
  };

  // room → { peers: Map<peerId, ws>, tokens: Map<peerId, Buffer>, topics: Map<topic, Set<ws>>,
  //          watchers: Set<ws> (pediram presença), changes: Map<peerId, entrou?>, timer }
  const rooms = new Map();
  const stats = { connections: 0, messagesIn: 0, messagesOut: 0, bytesOut: 0, dropped: 0, closedSlow: 0, limited: 0, refused: 0 };

  const wss = new WebSocketServer({
    ...(cfg.server ? { server: cfg.server } : { port: cfg.port, host: cfg.host }),
    maxPayload: cfg.maxPayload,
    // Desligado: com 500 assinantes, seriam 500 compressões por mensagem, e o
    // conteúdo cifrado não comprime (item 11.2).
    perMessageDeflate: false,
    verifyClient: ({ origin, req }, done) => {
      const status = refuse(origin, req);
      if (status) stats.refused++;
      done(!status, status || undefined);
    },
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

  // Limites do socket: `costs` é { balde: custo }, e ou todos cabem ou nenhum é
  // gasto. O erro leva `wait` (ms até caber). Quem insiste é desconectado.
  const allow = (ws, costs, ref, extra) => {
    const t = now();
    const { buckets } = ws.relay;
    const entries = Object.entries(costs);
    const wait = Math.max(...entries.map(([k, cost]) => buckets[k].wait(t, cost)));
    if (wait === 0) {
      for (const [k, cost] of entries) buckets[k].take(t, cost);
      return true;
    }
    stats.limited++;
    if (!ws.relay.strikes.take(t)) {
      log('socket fechado por insistir no limite (%s)', ref);
      ws.close(CLOSE.LIMITE, 'limite');
      return false;
    }
    erro(ws, 'limite', ref, { wait, ...extra });
    return false;
  };

  // ---- presença (item 5.6) ----

  const sendPresence = (ws, room) => {
    const peers = [...room.peers.keys()].filter((id) => id !== ws.relay.peerId);
    ws.relay.presenceStale = !sendJson(ws, { type: 'presence', full: true, peers });
    return !ws.relay.presenceStale;
  };

  const schedulePresence = (room, ms = cfg.presenceDelayMs) => {
    if (room.timer || room.watchers.size === 0) return;
    room.timer = setTimeout(() => {
      room.timer = null;
      flushPresence(room);
    }, ms);
    room.timer.unref();
  };

  const flushPresence = (room) => {
    const changes = { type: 'presence', in: [], out: [] };
    for (const [id, inside] of room.changes) changes[inside ? 'in' : 'out'].push(id);
    const any = room.changes.size > 0;
    room.changes.clear();
    const data = JSON.stringify(changes);
    let retry = false;
    for (const ws of room.watchers) {
      // Quem perdeu um aviso (fila cheia) recebe a lista inteira, até conseguir.
      if (ws.relay.presenceStale) {
        if (!sendPresence(ws, room)) retry = true;
      } else if (any && !send(ws, data)) {
        ws.relay.presenceStale = true;
        retry = true;
      }
    }
    if (retry) schedulePresence(room, 1000);
  };

  const presenceChanged = (room, peerId, inside) => {
    if (room.watchers.size === 0) return;
    room.changes.set(peerId, inside);
    schedulePresence(room);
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
    ws.relay.roomlessSince = now();
    const room = rooms.get(roomId);
    if (!room) return;
    unsubscribeAll(ws, room);
    room.watchers.delete(ws);
    ws.relay.presenceStale = false;
    // Só libera o peerId se ele ainda aponta para este socket (uma reconexão
    // com o mesmo token já pode tê-lo substituído).
    if (room.peers.get(peerId) === ws) {
      room.peers.delete(peerId);
      room.tokens.delete(peerId);
      presenceChanged(room, peerId, false);
    }
    if (room.peers.size === 0) {
      clearTimeout(room.timer);
      rooms.delete(roomId);
    }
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
    if (!allow(ws, { join: 1 }, 'join')) return;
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
      room = { peers: new Map(), tokens: new Map(), topics: new Map(), watchers: new Set(), changes: new Map(), timer: null };
      rooms.set(roomId, room);
    }
    room.peers.set(peerId, ws);
    room.tokens.set(peerId, tokenHash);
    ws.relay.room = roomId;
    ws.relay.peerId = peerId;
    ws.relay.from = Buffer.from(peerId, 'hex');
    subscribe(ws, room, ROOM_TOPIC);
    // now: a hora do servidor, para o cliente corrigir um relógio errado (fora da janela contra repetição, nada
    // dele seria aceito pelos outros).
    sendJson(ws, { type: 'joined', v: PROTOCOL_VERSION, peerId, limits: contentLimits, now: now() });
    presenceChanged(room, peerId, true);
    if (msg.presence === true) {
      room.watchers.add(ws);
      if (!sendPresence(ws, room)) schedulePresence(room, 1000);
    }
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
    if (type === FRAME.PUB) {
      const topicBuf = buf.subarray(1, 1 + TOPIC_BYTES);
      const topic = topicBuf.equals(ZERO_TOPIC) ? ROOM_TOPIC : topicBuf.toString('hex');
      const set = room.topics.get(topic);
      const receivers = set ? set.size - (set.has(ws) ? 1 : 0) : 0;
      if (!allow(ws, { pub: 1, bytes: buf.length, fanout: buf.length * receivers }, ref)) return;
      if (!set) return;
      // Monta o frame uma vez (tipo ‖ from ‖ tópico ‖ data) e envia o mesmo buffer a todos.
      const out = Buffer.concat([buf.subarray(0, 1), ws.relay.from, buf.subarray(1)]);
      for (const sock of set) {
        if (sock !== ws) send(sock, out);
      }
      return;
    }
    const to = buf.toString('hex', 1, 1 + ID_BYTES);
    // Com o `to`, o cliente sabe o que reenviar.
    if (!allow(ws, { [ref]: 1, bytes: buf.length, fanout: buf.length }, ref, { to })) return;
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
    if (!allow(ws, { control: 1 }, type)) return;
    if (type === 'leave') return leave(ws);
    if (type === 'ping') return sendJson(ws, { type: 'pong' });
    return onSub(ws, msg, type === 'sub');
  };

  wss.on('connection', (ws, req) => {
    stats.connections++;
    const t = now();
    const ip = ips.get(ipKey(clientIp(req)));
    ip.open++;
    const buckets = {};
    for (const [k, v] of Object.entries(cfg.limits)) buckets[k] = new Bucket(v, t);
    ws.relay = { room: null, peerId: null, from: null, topics: new Set(), slowSince: null, roomlessSince: t, presenceStale: false, buckets, strikes: new Bucket(cfg.strikes, t) };
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('message', (data, isBinary) => {
      if (ws.readyState !== WebSocket.OPEN) return; // fechando: o que ainda chega é ignorado
      ws.isAlive = true;
      stats.messagesIn++;
      if (Array.isArray(data)) data = Buffer.concat(data);
      else if (!Buffer.isBuffer(data)) data = Buffer.from(data);
      if (isBinary) onBinary(ws, data);
      else onText(ws, data);
    });
    ws.on('close', () => {
      stats.connections--;
      ip.open--;
      leave(ws);
    });
    ws.on('error', () => {}); // o 'close' vem em seguida
  });

  const sweeper = setInterval(sweepIps, 60_000);
  sweeper.unref();

  // Derruba conexões que não respondem ao ping do protocolo (~2 × heartbeatMs).
  let heartbeat = null;
  if (cfg.heartbeatMs > 0) {
    heartbeat = setInterval(() => {
      for (const ws of wss.clients) {
        if (!ws.isAlive) { ws.terminate(); continue; }
        if (!ws.relay.room && now() - ws.relay.roomlessSince >= cfg.roomlessMs) { ws.close(CLOSE.SEM_SALA, 'sem sala'); continue; }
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
        url: `${cfg.server instanceof TlsServer ? 'wss' : 'ws'}://${cfg.host && cfg.host !== '0.0.0.0' ? cfg.host : '127.0.0.1'}:${port}`,
        port,
        rooms,
        wss,
        stats: snapshot,
        // Fecha o servidor. Com `code`, avisa os clientes (eles reconectam).
        close(code = 1001) {
          if (heartbeat) clearInterval(heartbeat);
          clearInterval(sweeper);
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
