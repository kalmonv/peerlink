import { PeerlinkError } from './errors.js';

// Bytes aleatórios criptográficos (peerId, nonces do handshake). Sem fonte
// segura, falha: nunca cai para valores previsíveis.
// randomBytes(n) opcional (adapter do Node: crypto.randomBytes; no Node 18 não há
// globalThis.crypto por padrão).
export const randomHex = (bytes = 20, randomBytes = null) => {
  let arr;
  if (randomBytes) {
    arr = randomBytes(bytes);
  } else {
    const c = globalThis.crypto;
    if (!c || typeof c.getRandomValues !== 'function') {
      throw new Error('crypto.getRandomValues is not available');
    }
    arr = c.getRandomValues(new Uint8Array(bytes));
  }
  return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
};

export const concatUint8 = (arrays) => {
  const total = arrays.reduce((acc, a) => acc + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) { out.set(arr, offset); offset += arr.length; }
  return out;
};

export const encodeJSON = (obj) => new TextEncoder().encode(JSON.stringify(obj));
export const decodeJSON = (buf) => JSON.parse(new TextDecoder().decode(buf));

// Metadados JSON de frames de controle (HELLO, ofertas, meta de stream, ABORT...).
// Limitados para que um peer não force a alocação/parse de payloads enormes.
export const MAX_META_BYTES = 64 * 1024;

export const encodeMeta = (obj) => {
  const u8 = encodeJSON(obj);
  if (u8.length > MAX_META_BYTES) {
    throw new PeerlinkError('TOO_LARGE', `Metadata too large: ${u8.length} bytes (max ${MAX_META_BYTES})`);
  }
  return u8;
};

export const decodeMeta = (buf) => {
  if (!buf || buf.length > MAX_META_BYTES) {
    throw new PeerlinkError('PROTOCOL', 'Metadata payload missing or too large');
  }
  return decodeJSON(buf);
};

// Payload { reason } de ABORT / FILE_REJECT: motivo truncado, nunca estoura o limite.
const MAX_REASON_LENGTH = 1024;
// Códigos que o peer remoto pode informar num ABORT (ex.: o receptor recusou
// o arquivo por HASH_MISMATCH). Qualquer outro vira ABORTED.
const REMOTE_ABORT_CODES = new Set(['ABORTED', 'PROTOCOL', 'TOO_LARGE', 'HASH_MISMATCH']);

export const encodeReason = (reason, code) => {
  const payload = { reason: String(reason ?? '').slice(0, MAX_REASON_LENGTH) };
  if (code && REMOTE_ABORT_CODES.has(code)) payload.code = code;
  return encodeMeta(payload);
};

// { reason, code } de um ABORT/FILE_REJECT; tolerante a payload ausente ou inválido.
export const decodeAbort = (buf, fallbackReason) => {
  let o = null;
  try { o = decodeMeta(buf); } catch (e) {}
  const r = o && o.reason;
  return {
    reason: typeof r === 'string' && r ? r.slice(0, MAX_REASON_LENGTH) : fallbackReason,
    code: o && REMOTE_ABORT_CODES.has(o.code) ? o.code : 'ABORTED'
  };
};

export const decodeReason = (buf, fallback) => decodeAbort(buf, fallback).reason;

// Timers internos não devem manter o processo Node vivo (no browser, unref não existe).
export const unrefTimer = (t) => {
  if (t && typeof t.unref === 'function') t.unref();
  return t;
};

// Relógio monotônico para heartbeat/latência (imune a ajustes do relógio do sistema).
export const now = () => (globalThis.performance && typeof performance.now === 'function' ? performance.now() : Date.now());

// Comparação de strings em tempo constante (para provas HMAC).
export const safeEqual = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

export const isSize =(n) => Number.isSafeInteger(n) && n >= 0;

const RESERVED_WIN_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
const MAX_NAME_LENGTH = 255;

// Nome de arquivo vindo do peer remoto, seguro para usar em disco:
// só o basename, sem caracteres de controle/proibidos no Windows, sem pontos
// ou espaços nas pontas (".." , ".oculto", "nome. "), sem nomes reservados
// (CON, NUL, COM1...) e com no máximo 255 caracteres (preservando a extensão).
export const sanitizeFileName = (name) => {
  let n = String(name ?? '').replace(/^.*[\\/]/, '');
  n = n.replace(/[\x00-\x1f\x7f<>:"|?*]/g, '_');
  n = n.replace(/^[.\s]+|[.\s]+$/g, '');
  if (RESERVED_WIN_NAMES.test(n)) n = '_' + n;
  if (n.length > MAX_NAME_LENGTH) {
    const ext = (n.match(/\.[^.]{1,16}$/) || [''])[0];
    n = n.slice(0, MAX_NAME_LENGTH - ext.length) + ext;
  }
  return n || 'file';
};