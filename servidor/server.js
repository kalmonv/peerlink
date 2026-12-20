import { createRelayServer } from './relay.js';

// Ponto de entrada do servidor relay do Peerlink.
//
// Variáveis de ambiente:
//   PORT                 porta (padrão 9001)
//   HOST                 interface (padrão: todas)
//   MAX_PEERS_PER_ROOM   teto de peers por sala (padrão 2000)
//   ALLOWED_ORIGINS      origens de navegador aceitas, separadas por vírgula
//                        (padrão: todas). Ex.: https://app.exemplo.com
//   MAX_CONNECTIONS_PER_IP  conexões abertas por IP (padrão 200; 0 desliga)
//   TRUSTED_PROXIES      IPs ou CIDRs dos proxies na frente, separados por vírgula
//   IP_HEADER            cabeçalho com o IP do cliente, aceito só desses proxies
//                        (padrão x-forwarded-for)
//   STATS_INTERVAL       segundos entre linhas de estatística no log (0 desliga; padrão 60)
//
// Em produção, rode atrás de um proxy com TLS (wss://): nginx, Caddy etc.

const env = process.env;
const int = (v, d) => (v === undefined || v === '' ? d : Number.parseInt(v, 10));

const config = {
  port: int(env.PORT, 9001),
  host: env.HOST || undefined,
  maxPeersPerRoom: int(env.MAX_PEERS_PER_ROOM, 2000),
  origins: (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  maxConnectionsPerIp: int(env.MAX_CONNECTIONS_PER_IP, 200),
  trustedProxies: (env.TRUSTED_PROXIES || '').split(',').map((s) => s.trim()).filter(Boolean),
  ipHeader: env.IP_HEADER || 'x-forwarded-for',
  log: (fmt, ...args) => console.log(`[relay] ${fmt}`, ...args),
};

let server;
try {
  server = await createRelayServer(config);
} catch (err) {
  console.error(`Falha ao iniciar na porta ${config.port}:`, err.message);
  process.exit(1);
}

console.log(`Relay do Peerlink (protocolo v1) na porta ${server.port}` +
  (config.origins.length ? `, origens: ${config.origins.join(', ')}` : ''));

const statsEvery = int(env.STATS_INTERVAL, 60);
if (statsEvery > 0) {
  setInterval(() => {
    const s = server.stats();
    const mem = Math.round(process.memoryUsage().rss / 1048576);
    console.log(`[relay] salas ${s.rooms}, peers ${s.peers}, conexões ${s.connections}, ` +
      `entrada ${s.messagesIn}, saída ${s.messagesOut}, descartadas ${s.dropped}, ` +
      `lentos fechados ${s.closedSlow}, limitadas ${s.limited}, memória ${mem} MB`);
  }, statsEvery * 1000).unref();
}

// Saída limpa: os clientes recebem 1001 e reconectam (com espera sorteada).
let stopping = false;
const stop = async (signal) => {
  if (stopping) return;
  stopping = true;
  console.log(`${signal}: fechando`);
  await server.close(1001);
  process.exit(0);
};
process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));
