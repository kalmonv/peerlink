import crypto from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import {
  RELAY_PROTOCOL_VERSION, FRAME, FRAME_NAMES, ROOM_TOPIC, SERVER_MAX_PAYLOAD, TOPIC_BYTES, ID_BYTES,
  isHexId, decodeClientFrame, encodeServerFrame
} from '../../src/core/relayFrames.js';

// Servidor relay em memória para os testes (servidor.md, itens 5 e 6.4).
// Cobre o protocolo: join com versão e posse do peerId, leave, sub/unsub,
// pub/to/signal binários e erros. Limites de frequência e backpressure ficam
// no servidor de produção (servidor/server.js).

const MAX_TOPICS = 64;
const MAX_TOKEN_LENGTH = 256;

const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');

// now: relógio do servidor (o `now` do joined); sendNow: false imita um servidor antigo, sem a hora no joined.
export function startRelayServer({ port = 0, maxPeersPerRoom = 2000, heartbeatMs = 0, now = () => Date.now(), sendNow = true } = {}) {
  // room → { peers: Map<peerId, ws>, tokens: Map<peerId, hash>, topics: Map<topic, Set<ws>> }
  const rooms = new Map();
  const wss = new WebSocketServer({ port, maxPayload: SERVER_MAX_PAYLOAD, perMessageDeflate: false });

  // Desligado só nos testes de socket zumbi (servidor que parou de responder).
  let respondPing = true;
  // Recusa os próximos joins com este motivo (testes de falha de entrada).
  let refuseJoin = null;

  const sendJson = (ws, obj) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
  };
  const erro = (ws, motivo, ref, extra = {}) => sendJson(ws, { type: 'erro', motivo, ref, ...extra });

  // Presença (5.6), sem o agrupamento do servidor de produção.
  const presence = (room, msg) => {
    for (const ws of room.peers.values()) if (ws.relay.presence) sendJson(ws, { type: 'presence', ...msg });
  };

  const leave = (ws) => {
    const { room: roomId, peerId } = ws.relay;
    if (!roomId) return;
    ws.relay.room = null;
    ws.relay.peerId = null;
    const room = rooms.get(roomId);
    if (!room) return;
    for (const t of ws.relay.topics) {
      const set = room.topics.get(t);
      if (set) {
        set.delete(ws);
        if (set.size === 0) room.topics.delete(t);
      }
    }
    ws.relay.topics.clear();
    // Só libera o peerId se ele ainda aponta para este socket (uma reconexão
    // com o mesmo token já o substituiu).
    if (room.peers.get(peerId) === ws) {
      room.peers.delete(peerId);
      room.tokens.delete(peerId);
      presence(room, { in: [], out: [peerId] });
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
    if (msg.v !== RELAY_PROTOCOL_VERSION) {
      erro(ws, 'versao', 'join');
      ws.close(4001, 'versao');
      return;
    }
    if (refuseJoin) {
      erro(ws, refuseJoin, 'join');
      return;
    }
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
      if (room.tokens.get(peerId) !== tokenHash) {
        erro(ws, 'peer-em-uso', 'join');
        return;
      }
      // Mesmo token: reconexão. O socket antigo sai e é fechado.
      leave(current);
      current.close(4002, 'substituido');
      room = rooms.get(roomId);
    }
    if (room && room.peers.size >= maxPeersPerRoom) {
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
    subscribe(ws, room, ROOM_TOPIC);
    sendJson(ws, { type: 'joined', v: RELAY_PROTOCOL_VERSION, peerId, ...(sendNow && { now: now() }) });
    ws.relay.presence = false;
    presence(room, { in: [peerId], out: [] });
    ws.relay.presence = msg.presence === true;
    if (ws.relay.presence) sendJson(ws, { type: 'presence', full: true, peers: [...room.peers.keys()].filter((p) => p !== peerId) });
  };

  const onSub = (ws, msg, add) => {
    const type = add ? 'sub' : 'unsub';
    const room = ws.relay.room && rooms.get(ws.relay.room);
    if (!room) return erro(ws, 'sem-sala', type);
    if (!Array.isArray(msg.topics) || !msg.topics.every((t) => t === ROOM_TOPIC || isHexId(t, TOPIC_BYTES))) {
      return erro(ws, 'malformado', type);
    }
    for (const t of msg.topics) {
      if (t === ROOM_TOPIC) continue; // a sala inteira é sempre assinada
      if (add) {
        if (ws.relay.topics.has(t)) continue;
        if (ws.relay.topics.size - 1 >= MAX_TOPICS) return erro(ws, 'limite', type);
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
    let f;
    try {
      f = decodeClientFrame(buf);
    } catch (e) {
      return erro(ws, 'malformado', 'binario');
    }
    const ref = FRAME_NAMES[f.type];
    const room = ws.relay.room && rooms.get(ws.relay.room);
    if (!room) return erro(ws, 'sem-sala', ref);
    const from = ws.relay.peerId;

    if (f.type === FRAME.PUB) {
      const set = room.topics.get(f.topic);
      if (!set) return;
      // Monta o frame uma vez e envia o mesmo buffer a todos.
      const out = encodeServerFrame({ type: FRAME.PUB, from, topic: f.topic, data: f.data });
      for (const sock of set) {
        if (sock !== ws && sock.readyState === WebSocket.OPEN) sock.send(out);
      }
      return;
    }
    const target = room.peers.get(f.to);
    if (!target || target.readyState !== WebSocket.OPEN) return erro(ws, 'ausente', ref, { to: f.to });
    target.send(encodeServerFrame({ type: f.type, from, data: f.data }));
  };

  wss.on('connection', (ws) => {
    ws.relay = { room: null, peerId: null, topics: new Set() };
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    ws.on('message', (data, isBinary) => {
      ws.isAlive = true;
      if (isBinary) return onBinary(ws, data);
      let msg;
      try {
        msg = JSON.parse(data.toString());
      } catch (e) {
        return erro(ws, 'malformado', 'json');
      }
      switch (msg && msg.type) {
        case 'join': return onJoin(ws, msg);
        case 'leave': return leave(ws);
        case 'ping': return respondPing ? sendJson(ws, { type: 'pong' }) : undefined;
        case 'sub': return onSub(ws, msg, true);
        case 'unsub': return onSub(ws, msg, false);
        default: return erro(ws, 'malformado', String(msg && msg.type));
      }
    });
    ws.on('close', () => leave(ws));
    ws.on('error', () => {});
  });

  let heartbeat = null;
  if (heartbeatMs > 0) {
    heartbeat = setInterval(() => {
      for (const ws of wss.clients) {
        if (!ws.isAlive) { ws.terminate(); continue; }
        ws.isAlive = false;
        ws.ping();
      }
    }, heartbeatMs);
  }

  return new Promise((resolve, reject) => {
    wss.once('error', reject);
    wss.once('listening', () => {
      const actualPort = wss.address().port;
      resolve({
        url: `ws://127.0.0.1:${actualPort}`,
        port: actualPort,
        rooms,
        wss,
        setRespondPing(v) { respondPing = v; },
        setRefuseJoin(motivo) { refuseJoin = motivo; },
        // Derruba todos os sockets sem fechar o servidor (simula queda de rede).
        dropAll() {
          for (const ws of wss.clients) ws.terminate();
        },
        close() {
          if (heartbeat) clearInterval(heartbeat);
          for (const ws of wss.clients) ws.terminate();
          return new Promise((r) => wss.close(() => r()));
        }
      });
    });
  });
}
