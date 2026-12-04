import { test } from 'vitest';

// Os testes e2e usam WebRTC real no Node via @roamhq/wrtc, que só tem binários
// para algumas plataformas (ex.: não há para Windows ARM64). Sem ele, os e2e são
// pulados com o motivo; PEERLINK_REQUIRE_WRTC=1 (ex.: no CI) faz falhar em vez de pular.
let reason = null;
try {
  const mod = await import('@roamhq/wrtc');
  const wrtc = mod.default || mod;
  if (typeof wrtc.RTCPeerConnection !== 'function') reason = '@roamhq/wrtc has no RTCPeerConnection';
} catch (e) {
  reason = `@roamhq/wrtc unavailable on ${process.platform}-${process.arch}: ${String(e && e.message).split(/[\n:]/)[0]}`;
}

export const hasWrtc = reason === null;
const required = process.env.PEERLINK_REQUIRE_WRTC === '1';

if (!hasWrtc && !required) {
  console.warn(`[peerlink] skipping WebRTC e2e tests: ${reason}`);
}

export const e2eTest = hasWrtc || required ? test : test.skip;
