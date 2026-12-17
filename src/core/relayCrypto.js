import { PeerlinkError } from './errors.js';
import {
  FRAME, ROOM_TOPIC, NONCE_BYTES, TAG_BYTES, TOPIC_BYTES, MAX_MESSAGE_SIZE,
  encodeText, decodeText, encodePayload, decodePayload, relayAad
} from './relayFrames.js';

// Nomes e cifra do relay (servidor.md, itens 6.1 e 6.2). Os prefixos são
// diferentes dos do tracker ('peerlink-room|'): o relay e o tracker nunca veem
// o mesmo hash da mesma sala.
const ROOM_CONTEXT = 'peerlink-relay|';
const TOPIC_CONTEXT = 'peerlink-topic|';
const KEY_CONTEXT = 'peerlink-relay-key|';
const KEY_BYTES = 32;

const utf8 = (s) => new TextEncoder().encode(s);

const requireAdapter = (a, fns) => {
  for (const fn of fns) {
    if (!a || typeof a[fn] !== 'function') throw new TypeError(`relay requires a cryptoAdapter with ${fn}`);
  }
};

// room = secret ? HMAC-SHA256(secret, 'peerlink-relay|' + identifier)[0..40]
//               : SHA-1('peerlink-relay|' + identifier)
export async function deriveRelayRoom(adapter, identifier, secret) {
  if (typeof identifier !== 'string' || !identifier) throw new TypeError('identifier required');
  if (secret) {
    requireAdapter(adapter, ['hmacSha256']);
    return (await adapter.hmacSha256(secret, ROOM_CONTEXT + identifier)).slice(0, 40);
  }
  requireAdapter(adapter, ['sha1']);
  return adapter.sha1(ROOM_CONTEXT + identifier);
}

// topic = secret ? HMAC-SHA256(secret, 'peerlink-topic|' + nome)[0..32]
//                : SHA-256('peerlink-topic|' + nome)[0..32]
// O tópico da sala inteira ('') não é derivado: são 16 bytes zero no frame.
export async function deriveTopicId(adapter, name, secret) {
  if (typeof name !== 'string') throw new TypeError('topic must be a string');
  if (name === ROOM_TOPIC) return ROOM_TOPIC;
  let hex;
  if (secret) {
    requireAdapter(adapter, ['hmacSha256']);
    hex = await adapter.hmacSha256(secret, TOPIC_CONTEXT + name);
  } else {
    requireAdapter(adapter, ['sha256']);
    hex = await adapter.sha256(utf8(TOPIC_CONTEXT + name));
  }
  return hex.slice(0, TOPIC_BYTES * 2);
}

const randomBytes = (adapter, n) => {
  if (adapter && typeof adapter.randomBytes === 'function') return adapter.randomBytes(n);
  const c = globalThis.crypto;
  if (!c || typeof c.getRandomValues !== 'function') throw new Error('crypto.getRandomValues is not available');
  return c.getRandomValues(new Uint8Array(n));
};

// Cifra de uma sala: { seal(type, texto), open(type, data) }.
// Com secret: data = nonce (12) ‖ AES-256-GCM(chave, nonce, texto, AAD = room ‖ tipo),
// chave = HKDF-SHA256(secret, info: 'peerlink-relay-key|' + identifier).
// Sem secret: data = texto.
export async function createRelayCipher(adapter, { identifier, secret, room }) {
  if (!secret) {
    return {
      encrypted: false,
      seal: async (type, text) => text,
      open: async (type, data) => data
    };
  }
  requireAdapter(adapter, ['hkdfSha256', 'aesGcmKey', 'aesGcmSeal', 'aesGcmOpen']);
  const key = await adapter.aesGcmKey(await adapter.hkdfSha256(secret, KEY_CONTEXT + identifier, KEY_BYTES));
  const aads = {
    [FRAME.PUB]: relayAad(room, FRAME.PUB),
    [FRAME.TO]: relayAad(room, FRAME.TO),
    [FRAME.SIGNAL]: relayAad(room, FRAME.SIGNAL)
  };
  const aadFor = (type) => {
    const aad = aads[type];
    if (!aad) throw new TypeError(`Unknown relay frame type: ${type}`);
    return aad;
  };
  return {
    encrypted: true,
    seal: async (type, text) => {
      const nonce = randomBytes(adapter, NONCE_BYTES);
      const sealed = await adapter.aesGcmSeal(key, nonce, text, aadFor(type));
      const out = new Uint8Array(NONCE_BYTES + sealed.length);
      out.set(nonce, 0);
      out.set(sealed, NONCE_BYTES);
      return out;
    },
    // Lança se a autenticação falhar.
    open: async (type, data) => {
      if (data.length < NONCE_BYTES + TAG_BYTES) throw new Error('Ciphertext too short');
      return adapter.aesGcmOpen(key, data.subarray(0, NONCE_BYTES), data.subarray(NONCE_BYTES), aadFor(type));
    }
  };
}

// Monta o `data` de um frame: texto (from, ts, topic, formato, payload),
// cifrado se a sala tem secret. topic só vale para pub; to/signal levam ''.
export async function packRelayData(cipher, { type, from, topic = ROOM_TOPIC, payload, ts = Date.now(), maxSize = MAX_MESSAGE_SIZE }) {
  const { format, bytes } = encodePayload(payload);
  if (bytes.length > maxSize) {
    throw new PeerlinkError('TOO_LARGE', `Relay message too large: ${bytes.length} bytes (max ${maxSize})`);
  }
  const text = encodeText({ from, ts, topic: type === FRAME.PUB ? topic : ROOM_TOPIC, format, payload: bytes });
  return cipher.seal(type, text);
}

// Abre o `data` de um frame recebido e confere o que o servidor informou:
// o `from` de dentro igual ao do cabeçalho e, no pub, o tópico também (item 6.2,
// passo 2). Em to/signal o tópico de dentro tem de ser o vazio. Lança
// PeerlinkError PROTOCOL em qualquer falha; a janela de tempo e a
// deduplicação ficam com quem chama.
export async function unpackRelayData(cipher, { type, from, topic = ROOM_TOPIC, data }) {
  let text;
  try {
    text = await cipher.open(type, data);
  } catch (e) {
    throw new PeerlinkError('PROTOCOL', 'Relay message failed authentication');
  }
  const t = decodeText(text);
  if (t.from !== from) throw new PeerlinkError('PROTOCOL', 'Relay message sender does not match the server');
  const expectedTopic = type === FRAME.PUB ? topic : ROOM_TOPIC;
  if (t.topic !== expectedTopic) throw new PeerlinkError('PROTOCOL', 'Relay message topic does not match the frame');
  let payload;
  try {
    payload = decodePayload(t.format, t.payload);
  } catch (e) {
    throw new PeerlinkError('PROTOCOL', 'Relay message payload is invalid');
  }
  return { from: t.from, ts: t.ts, topic: t.topic, payload };
}
