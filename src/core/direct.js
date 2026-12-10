import { randomHex } from './utils.js';

// Modo direto: cada instância pode ser encontrada num endereço secreto e
// rotativo, derivado de um segredo de contato que ela distribui a quem quiser.
//
//   época    = floor(agora / addressPeriod)
//   infoHash = HMAC-SHA256(secret, "peerlink-direct|" + época)[0..40]
//
// Sem o segredo, o tracker não sabe de quem é o endereço nem liga uma época à
// outra. O prefixo é diferente do das salas ('peerlink-room|'): um endereço
// nunca coincide com uma sala.

export const DIRECT_CONTEXT = 'peerlink-direct|';
export const DEFAULT_ADDRESS_PERIOD = 24 * 60 * 60 * 1000; // 24 h
export const DEFAULT_ADDRESS_SKEW = 15 * 60 * 1000;        // 15 min

export const epochOf = (timeMs, period) => Math.floor(timeMs / period);

export async function directInfoHash(cryptoAdapter, secret, epoch) {
  return (await cryptoAdapter.hmacSha256(secret, DIRECT_CONTEXT + epoch)).slice(0, 40);
}

// Épocas em que quem ouve deve estar: a atual e, a menos de `skew` da virada,
// também a vizinha (relógios um pouco diferentes ainda se encontram).
export function listenEpochs(timeMs, period, skew) {
  const e = epochOf(timeMs, period);
  const epochs = [e];
  if (timeMs - e * period < skew) epochs.unshift(e - 1);
  if ((e + 1) * period - timeMs <= skew) epochs.push(e + 1);
  return epochs;
}

// Próximo instante em que listenEpochs() muda: o fim da janela após a virada
// (sai a época anterior) ou o começo da janela antes da próxima (entra a seguinte).
export function nextListenChange(timeMs, period, skew) {
  const e = epochOf(timeMs, period);
  const candidates = [e * period + skew, (e + 1) * period - skew, (e + 1) * period + skew];
  return Math.min(...candidates.filter((t) => t > timeMs));
}

// Segredo de contato: 32 bytes aleatórios em hex (64 caracteres).
export const generateSecret = (randomBytes = null) => randomHex(32, randomBytes);
