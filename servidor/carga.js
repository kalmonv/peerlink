import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { WebSocket } from 'ws';
import { createRelayServer } from './relay.js';

// Teste de carga do relay: N clientes numa sala, publicando num ritmo total
// fixo, com payload do tamanho de uma mensagem cifrada pequena.
//
//   node carga.js [clientes=500] [segundos=10] [ritmos=10,50,100] [bytes=200]
//
// O servidor roda num processo filho, para a CPU dele ser medida à parte.
// Os clientes ficam todos neste processo: com muito fan-out, o gargalo pode
// ser o próprio cliente; por isso a CPU deste processo também é mostrada.

const FRAME_PUB = 0x01;
const ROOM = crypto.randomBytes(20).toString('hex');

if (process.argv[2] === '--server') {
  // Processo filho: sobe o servidor sem limites de frequência (a carga é de
  // propósito) e responde a pedidos de medição.
  const s = await createRelayServer({
    port: 0,
    host: '127.0.0.1',
    heartbeatMs: 0,
    limits: { join: { rate: 1e6, burst: 1e6 }, pub: { rate: 1e6, burst: 1e6 }, bytes: { rate: 1e12, burst: 1e12 }, fanout: { rate: 1e12, burst: 1e12 } },
    maxConnectionsPerIp: 0,
    connectRate: null,
  });
  process.send({ type: 'ready', url: s.url });
  let cpu = process.cpuUsage();
  let at = process.hrtime.bigint();
  process.on('message', (m) => {
    if (m.type === 'mark') {
      cpu = process.cpuUsage();
      at = process.hrtime.bigint();
      process.send({ type: 'marked' });
    } else if (m.type === 'measure') {
      const used = process.cpuUsage(cpu);
      const ms = Number(process.hrtime.bigint() - at) / 1e6;
      process.send({
        type: 'measure',
        cpu: (used.user + used.system) / 1000 / ms,
        rss: process.memoryUsage().rss,
        heap: process.memoryUsage().heapUsed,
        stats: s.stats(),
      });
    } else if (m.type === 'exit') {
      s.close().then(() => process.exit(0));
    }
  });
} else {
  const [n = 500, seconds = 10] = process.argv.slice(2, 4).map(Number);
  const rates = (process.argv[4] || '10,50,100').split(',').map(Number);
  const bytes = Number(process.argv[5] || 200);
  await main(n, seconds, rates, bytes);
}

async function main(n, seconds, rates, bytes) {
  const child = fork(fileURLToPath(import.meta.url), ['--server']);
  const ask = (type) => new Promise((resolve) => {
    const on = (m) => {
      if (m.type === type || (type === 'mark' && m.type === 'marked')) { child.off('message', on); resolve(m); }
    };
    child.on('message', on);
    if (type !== 'ready') child.send({ type });
  });
  const { url } = await ask('ready');
  console.log(`relay em ${url}; ${n} clientes, ${seconds} s por ritmo, payload ${bytes} B`);

  // Latência: o envio guarda o instante pelo número da mensagem (todos no mesmo processo).
  const sentAt = new Map();
  let latencies = [];
  let received = 0;

  const clients = [];
  const t0 = performance.now();
  for (let i = 0; i < n; i += 50) {
    const batch = [];
    for (let j = i; j < Math.min(n, i + 50); j++) batch.push(join(url, j));
    clients.push(...(await Promise.all(batch)));
  }
  console.log(`${n} clientes na sala em ${Math.round(performance.now() - t0)} ms\n`);
  for (const ws of clients) {
    ws.on('message', (data, isBinary) => {
      if (!isBinary) return;
      // tipo(1) ‖ from(20) ‖ tópico(16) ‖ número da mensagem(4) ‖ resto
      const seq = data.readUInt32BE(37);
      const t = sentAt.get(seq);
      if (t !== undefined) latencies.push(performance.now() - t);
      received++;
    });
  }

  console.log('ritmo (pub/s) | entregas/s | entregues | p50 ms | p95 ms | p99 ms | CPU servidor | CPU clientes | RSS servidor');
  console.log('---|---|---|---|---|---|---|---|---');
  let seq = 0;
  for (const rate of rates) {
    latencies = [];
    received = 0;
    sentAt.clear();
    await ask('mark');
    const myCpu = process.cpuUsage();
    const start = performance.now();
    const total = rate * seconds;
    const frame = Buffer.alloc(1 + 16 + bytes);
    frame[0] = FRAME_PUB;
    // Envio espaçado no tempo, por remetentes sorteados.
    for (let k = 0; k < total; k++) {
      const due = start + (k * 1000) / rate;
      const wait = due - performance.now();
      if (wait > 1) await new Promise((r) => setTimeout(r, wait));
      const out = Buffer.from(frame);
      out.writeUInt32BE(++seq, 17);
      sentAt.set(seq, performance.now());
      clients[(Math.random() * n) | 0].send(out);
    }
    // Espera as últimas entregas (ou até 5 s).
    const expected = total * (n - 1);
    const end = performance.now() + 5000;
    while (received < expected && performance.now() < end) await new Promise((r) => setTimeout(r, 20));
    const elapsed = (performance.now() - start) / 1000;
    const m = await ask('measure');
    const mine = process.cpuUsage(myCpu);
    latencies.sort((a, b) => a - b);
    const pct = (p) => (latencies.length ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * p))].toFixed(1) : '-');
    console.log([
      rate,
      Math.round(received / elapsed),
      `${((received / expected) * 100).toFixed(1)}%`,
      pct(0.5), pct(0.95), pct(0.99),
      `${(m.cpu * 100).toFixed(0)}%`,
      `${(((mine.user + mine.system) / 1000 / (elapsed * 1000)) * 100).toFixed(0)}%`,
      `${Math.round(m.rss / 1048576)} MB`,
    ].join(' | '));
  }
  const final = await ask('measure');
  console.log(`\ndescartadas por backpressure: ${final.stats.dropped}, sockets lentos fechados: ${final.stats.closedSlow}`);
  for (const ws of clients) ws.terminate();
  child.send({ type: 'exit' });
}

function join(url, i) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const peerId = crypto.randomBytes(20).toString('hex');
    ws.once('error', reject);
    ws.once('open', () => ws.send(JSON.stringify({ type: 'join', v: 1, room: ROOM, peerId, token: 'carga-' + i })));
    ws.once('message', (d) => {
      const m = JSON.parse(d.toString());
      if (m.type === 'joined') resolve(ws);
      else reject(new Error(`join ${i}: ${d}`));
    });
  });
}
