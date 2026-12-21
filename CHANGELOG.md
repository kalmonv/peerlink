# Changelog

## Não lançado

### Relay

- **Presença opcional:** `relay.presence: true` dá a lista da sala em `relayPeers` e os eventos `relayjoin` e `relayleave`. Precisa do servidor novo.
- **Envios espaçados:** o cliente respeita os limites do servidor em vez de perder mensagens numa rajada. A sinalização tem fila própria e é reenviada se o servidor a recusar.
- **Servidor:** limites de bytes recebidos e de fan-out, de conexões por IP (com proxies confiáveis) e no total; sinalização com rajada de 40 (era 10); fecha sockets sem sala; opção `server` para usar um `https.Server`.
- Até 32 conexões do relay no handshake ao mesmo tempo (eram 16).
- **Relógio errado:** o servidor manda a hora dele no `joined` (`now`). Com o relógio local a mais de 1 s dele, o cliente passa a contar o horário das mensagens pela hora do servidor (`relay.syncClock`, padrão `true`): antes, um aparelho com o relógio errado em mais que `replayWindow` (60 s) ficava mudo na sala, sem erro. A partir de 30 s, `relaywarning` avisa com `CLOCK_SKEW` (`err.offset`, `err.corrected`), e `relayClockOffset` dá a diferença. Com um servidor antigo, nada muda.

O protocolo continua na versão 1: clientes e servidores antigos e novos conversam entre si.

## 2.0.0

### ⚠️ Antes de atualizar

- **O pacote mudou de nome: agora é `@kalmonv/peerlink`.** O nome `peerlink` no npm pertence a outra pessoa. Troque a dependência e os imports para `@kalmonv/peerlink` (o Node recebe a sua versão pelo mesmo nome).
- **Novas dependências:** `ws` (WebSocket do relay no Node 18 a 21), `simple-peer` (antes vinha só através do `bittorrent-tracker`) e `@noble/ciphers` (AES-GCM no navegador sem `crypto.subtle`).
- **Protocolo de frames v4.** Conversa com peers v2 (1.0 e 1.1) e v3 (1.2). A única novidade da v4 é o `broadcast` do modo degradado do relay, que só chega a peers v4.

Quem não liga a opção `relay` não precisa mudar nada além do nome do pacote.

### Novo: servidor relay (salas grandes)

Opção `relay: { urls }`. Cada peer mantém uma única conexão WebSocket com um servidor que repassa as mensagens da sala, em vez da malha completa por WebRTC. Veja a seção "Servidor relay" do README e o protocolo em `servidor.md`.

- `broadcast(data, { topic })`, `sendTo(peerId, data)`, `subscribe(topic)` e `unsubscribe(topic)`; eventos `broadcast` e `direct`.
- `connectTo(peerId)`: conexão WebRTC com um peer da sala, sinalizada pelo relay (`peer.source === 'relay'`), para arquivos, streams e mídia.
- Com `secret`, o servidor não lê nem forja nada: conteúdo e tópicos cifrados com AES-256-GCM, conferência do remetente, do tópico e do tipo, janela de ±60 s e descarte de repetições.
- Reconexão com espera sorteada já na primeira tentativa, várias URLs e detecção de socket zumbi (`ping`/`pong`).
- `fallback: 'none'` (padrão) ou `'room'` (volta ao tracker depois de 5 a 15 s sem relay; só para salas pequenas).
- Eventos `relayconnect`, `relaydisconnect` e `relaywarning`; propriedade `relayConnected`; erros `RELAY_FAILED` e `UNREACHABLE`; opção `WebSocket`.
- `PeerHandle.isBusy()`.

> **⚠️ Ligar o relay é uma migração do app inteiro.** Com o relay de pé, a instância não entra no tracker e a sala tem outro hash: clientes com e sem relay na mesma sala **não se veem**, sem nenhum erro. E `peers` passa a listar só as conexões WebRTC abertas, não a sala; para falar com a sala, use `broadcast`. Para migrar aos poucos, use `fallback: 'room'` durante a transição ou só ligue o relay quando todos os clientes tiverem atualizado.

### Correções e melhorias desde a 1.2.0

- **Tracker:**
  - O backoff só volta a zero quando o tracker responde, e não ao conectar, o que acaba com reconexões a cada ~1 s contra um tracker que aceita o socket e não responde.
  - Um anúncio sem resposta não derruba mais o socket compartilhado por várias salas: antes, outra sala confirma.
  - `online` e a volta à aba são tratados uma vez por processo (com 10 instâncias, 1 anúncio por troca de aba em vez de 10 a 240).
  - O `min interval` do tracker é respeitado nos anúncios extras.
- **Mensagens:**
  - O remetente envia no máximo 32 mensagens de vários frames por peer ao mesmo tempo, e as demais esperam a vez em vez de serem recusadas.
  - Uma mensagem parada por `messageTimeout` é descartada (`TIMEOUT` no receptor, `ABORTED` no remetente).
  - A remontagem somada de todos os peers tem teto de 4 × `maxMessageSize`.
- **Streams:**
  - Um stream recusado pelo receptor faz `write()` e `close()` falharem com o motivo real (por exemplo, `TOO_LARGE`), e não com "Channel N is closed" ou um `TIMEOUT` de 30 s.
  - Um stream encerrado libera a vaga do limite de 64 assim que os dados foram entregues.
- **Arquivos (Node):**
  - A retomada grava direto no destino, sem copiar o parcial: com 1 GB, o event loop ficava parado de 6 a 64 s, e agora fica até 16 ms.
  - O ACK e o `done` só saem depois que o destino confirmou a gravação.
  - O temporário é criado com `wx` e `0600`.
  - Uma retomada que termina em `HASH_MISMATCH` esvazia o parcial (`err.partialDiscarded`).
- **Build:** o ESM do navegador sai sem minificar, e o script `build` limpa `dist/` antes.
