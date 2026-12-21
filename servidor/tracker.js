// Tracker WebSocket (WebTorrent) do grupo, em Node.
//
// Apresenta os peers uns aos outros (é o mesmo protocolo dos trackers públicos que o app usa).
// O app roda em HTTPS, então o navegador só aceita wss://. Duas formas:
//   - TLS aqui mesmo: TLS_CERT e TLS_KEY apontando para os arquivos do certificado;
//   - ou atrás de um proxy com TLS (Caddy, nginx, Cloudflare Tunnel): sem TLS aqui e TRUST_PROXY=1.
//
// Configuração por variáveis de ambiente:
//   HOST               interface (padrão 0.0.0.0)
//   TRACKER_PORT       porta (padrão 8000)
//   TLS_CERT, TLS_KEY  certificado e chave, juntos (opcional)
//   TRUST_PROXY        1 para usar o IP do cabeçalho do proxy
//   TRACKER_INTERVAL   segundos entre anúncios de cada cliente (padrão 120)
//
// No app: Configurações → Conexão → adicionar o tracker (wss://…).

import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { Server as Tracker } from 'bittorrent-tracker';

// ---------- configuração ----------

const env = process.env;
const int = (nome, padrao) => {
  const v = env[nome];
  if (v == null || v === '') return padrao;
  const n = Number.parseInt(v, 10);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${nome} inválido: ${v}`);
  return n;
};
const sim = (nome, padrao = false) => (env[nome] == null || env[nome] === '' ? padrao : /^(1|true|sim|yes|on)$/i.test(env[nome]));

const log = (...a) => console.log(new Date().toISOString(), ...a);
const aviso = (...a) => console.warn(new Date().toISOString(), ...a);

let cfg;
try {
  cfg = {
    host: env.HOST || '0.0.0.0',
    porta: int('TRACKER_PORT', 8000),
    cert: env.TLS_CERT,
    key: env.TLS_KEY,
    trustProxy: sim('TRUST_PROXY'),
    // De quanto em quanto tempo (s) o cliente anuncia de novo. A biblioteca manda aos clientes WebSocket
    // 1/5 do `interval` que recebe, por isso o ×5.
    intervalo: int('TRACKER_INTERVAL', 120) * 5 * 1000,
  };
  if (!!cfg.cert !== !!cfg.key) throw new Error('Defina TLS_CERT e TLS_KEY juntos (ou nenhum dos dois).');
} catch (err) {
  console.error('Erro de configuração:', err.message);
  process.exit(1);
}

// ---------- tracker ----------

const comTls = !!cfg.cert;

// O servidor HTTP(S) é nosso; o tracker só cuida do WebSocket (noServer), assim o TLS funciona direto.
const tracker = new Tracker({ http: false, udp: false, stats: false, ws: { noServer: true }, trustProxy: cfg.trustProxy, interval: cfg.intervalo });
tracker.on('error', (err) => aviso('[tracker] erro:', err.message));
tracker.on('warning', (err) => aviso('[tracker] aviso:', err.message));

function contarPeers() {
  let n = 0;
  for (const sala of Object.values(tracker.torrents)) n += sala.peers?.length ?? 0;
  return n;
}

// A biblioteca não apaga salas vazias: conta só as que têm alguém.
const contarSalas = () => Object.values(tracker.torrents).filter((sala) => sala.peers?.length > 0).length;
let conexoes = 0; // a biblioteca desliga o `clients` do ws
const resumo = () => `${conexoes} conexão(ões), ${contarPeers()} peer(s) em ${contarSalas()} sala(s)`;

// Só o começo dos identificadores: basta para acompanhar e não expõe a sala inteira no log.
const curto = (id) => String(id ?? '?').slice(0, 8);
const naSala = (hash) => tracker.torrents[hash]?.peers?.length ?? 0;
tracker.on('start', (peer, p) => log(`[tracker] + peer ${curto(peer)} entrou na sala ${curto(p.info_hash)} (${naSala(p.info_hash)} na sala) | ${resumo()}`));
tracker.on('stop', (peer, p) => log(`[tracker] - peer ${curto(peer)} saiu da sala ${curto(p.info_hash)} (${naSala(p.info_hash)} na sala) | ${resumo()}`));

const responder = (req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(`tracker ativo (${contarPeers()} peer(s) em ${contarSalas()} sala(s))\n`);
};
const servidor = comTls
  ? https.createServer({ cert: fs.readFileSync(cfg.cert), key: fs.readFileSync(cfg.key) }, responder)
  : http.createServer(responder);

servidor.on('upgrade', (req, socket, head) => {
  tracker.ws.handleUpgrade(req, socket, head, (ws) => {
    tracker.ws.emit('connection', ws, req);
    conexoes++;
    log(`[tracker] conexão aberta | ${resumo()}`);
    // Depois do ouvinte da biblioteca, que já tirou o peer das salas.
    ws.on('close', () => {
      conexoes--;
      log(`[tracker] conexão fechada | ${resumo()}`);
    });
  });
});
servidor.on('error', (err) => {
  console.error('[tracker] falha no servidor:', err.message);
  process.exit(1);
});
servidor.listen(cfg.porta, cfg.host, () => {
  log(`[tracker] ouvindo em ${comTls ? 'wss' : 'ws'}://${cfg.host}:${cfg.porta}${comTls || cfg.trustProxy ? '' : '  (sem TLS: use um proxy com TLS para o app aceitar)'}`);
});

const INTERVALO_RESUMO_MS = 10 * 60 * 1000;
setInterval(() => log(`[tracker] resumo: ${resumo()}`), INTERVALO_RESUMO_MS).unref();

// ---------- encerramento ----------

let encerrando = false;
function encerrar(sinal) {
  if (encerrando) return;
  encerrando = true;
  log(`${sinal}: encerrando…`);
  setTimeout(() => process.exit(0), 3000).unref(); // não fica preso a conexões abertas
  tracker.close();
  servidor.close(() => process.exit(0));
}
process.on('SIGINT', () => encerrar('SIGINT'));
process.on('SIGTERM', () => encerrar('SIGTERM'));
