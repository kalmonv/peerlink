# Peerlink 🌐

🇧🇷 Português · [🇺🇸 English](README.en.md)

Biblioteca P2P para **browser e Node.js**: peers que usam o mesmo identificador de sala se encontram por trackers WebTorrent e conversam direto por **WebRTC**. Ela cuida de:

- mensagens com confirmação de entrega e respostas encadeadas;
- arquivos de qualquer tamanho, com verificação SHA-256;
- streams de dados com backpressure;
- áudio e vídeo (no browser).

Não há servidor próprio: o tracker só apresenta os peers, e os dados vão de um peer ao outro, cifrados (DTLS). Para salas grandes, um [servidor relay](#-servidor-relay-salas-grandes) opcional leva as mensagens da sala por uma única conexão WebSocket, e o WebRTC fica para arquivos, streams e mídia.

---

## 📋 Conteúdo

- [Como funciona](#-como-funciona)
- [Instalação](#-instalação)
- [Início rápido](#-início-rápido)
- [Servidor relay (salas grandes)](#-servidor-relay-salas-grandes)
- [Referência da API](#-referência-da-api)
- [STUN e TURN](#-stun-e-turn)
- [Limitações](#-limitações)
- [Segurança](#-segurança)
- [Testes e depuração](#-testes-e-depuração)

---

## ⚙️ Como funciona

1. **Descoberta:** o `identifier` vira um *info hash* (SHA-1, ou HMAC com `secret`), anunciado a trackers WebTorrent por WebSocket. O tracker repassa as ofertas WebRTC (SDP) entre os peers da mesma sala. Cada oferta custa caro (uma `RTCPeerConnection` com coleta STUN/TURN), por isso só são geradas quando servem: numa sala vazia, ou quando todos os peers da sala já estão conectados, os anúncios saem sem ofertas, e quem chega depois é quem oferta ([`offersWhenConnected` e `targetPeers`](#new-peerlinkoptions)). Na [conexão direta](#conexão-direta-contatos), o endereço vem de um segredo de contato, e só quem disca oferta.
2. **Conexão:** cada par de peers abre um DataChannel WebRTC. Um handshake (HELLO) troca ids e a versão do protocolo e, com `secret`, a prova do segredo. Conexões duplicadas com o mesmo peer são descartadas de forma determinística.
3. **Protocolo:** sobre o DataChannel trafegam frames binários com cabeçalho de 9 bytes (tipo, flags, canal, sequência). Cada mensagem, arquivo ou stream usa seu próprio canal, então vários correm ao mesmo tempo sem se misturar.
4. **Controle de fluxo:** cada canal tem uma janela de créditos de 512 KiB. O receptor só devolve crédito quando o consumidor lê os dados, então um consumidor lento freia o remetente em vez de estourar a memória. O crédito volta em lotes de 64 KiB, e nunca depois do fim do canal (uma mensagem pequena gera só o ACK).
5. **Confiabilidade:**
   - O receptor confirma (ACK) mensagens, arquivos (depois de conferir tamanho e hash) e o fim de streams.
   - Um heartbeat mede a latência e detecta peers mortos. Só um lado de cada conexão (o de menor id) faz o PING periódico, e ele é pulado enquanto há tráfego nos dois sentidos. O outro lado só faz PING como reserva ou para medir a própria latência (a cada 30 s).

---

## 📦 Instalação

```bash
npm install @kalmonv/peerlink
```

**Browser:** use com qualquer bundler (Vite, webpack...), que escolhe `dist/browser.js` automaticamente. Sem bundler:

```html
<!-- ESM -->
<script type="module">
  import Peerlink from 'https://esm.sh/gh/kalmonv/peerlink/dist/browser.js';
</script>

<!-- ou script clássico: window.Peerlink -->
<script src="https://unpkg.com/@kalmonv/peerlink/dist/peerlink.iife.js"></script>
```

**Node.js (18+):** o Node não tem WebRTC nativo. Instale também o [`@roamhq/wrtc`](https://www.npmjs.com/package/@roamhq/wrtc):

```bash
npm install @kalmonv/peerlink @roamhq/wrtc
```

O `@roamhq/wrtc` tem binários para Linux, macOS e Windows x64, mas não para Windows ARM64. Sem ele, `start()` falha com `WRTC_MISSING`. Outra implementação pode ser passada em `options.wrtc`.

| Recurso | Browser | Node.js | Observações |
| --- | :---: | :---: | --- |
| Descoberta por tracker | ✅ | ✅ | Trackers WebTorrent via WebSocket (`wss://`). |
| Mensagens (`send`) | ✅ | ✅ | Texto, JSON ou bytes. |
| Arquivos (`sendFile`) | ✅ | ✅ | Browser: `File`/`Blob`. Node: caminho, `Readable` ou bytes. |
| Streams (`createStream`) | ✅ | ✅ | Web Streams; `toNodeReadable`/`fromNodeReadable` no Node. |
| Mídia (`sendMedia`) | ✅ | ❌ | Exige `getUserMedia`/`getDisplayMedia` (lança `UNSUPPORTED` no Node). |

---

## 🚀 Início rápido

### Conectar e trocar mensagens

```javascript
import Peerlink from '@kalmonv/peerlink';

const p = new Peerlink({ identifier: 'minha-sala' });

p.on('peerconnect', async (peer) => {
  console.log('Conectado a', peer.id);
  await p.send(peer, 'Olá!');                  // resolve quando o peer confirma o recebimento
  const [, resposta] = await p.send(peer, { pergunta: 'tudo bem?' }, { awaitReply: true });
  console.log('Resposta:', resposta);
});

p.on('msg', (peer, msg) => {
  console.log(`${peer.id}:`, msg.data);        // string, objeto JSON ou Uint8Array
  if (msg.data?.pergunta) msg.reply('tudo ótimo');
});

await p.start();
```

Conversa encadeada: a resposta também pode ser respondida.

```javascript
const [, nome, m1] = await p.send(peer, 'Qual seu nome?', { awaitReply: true });
const [, idade] = await m1.reply('E sua idade?', { awaitReply: true });

// do outro lado
p.on('msg', async (peer, msg) => {
  if (msg.data === 'Qual seu nome?') {
    const [, , m2] = await msg.reply('Ana', { awaitReply: true });
    await m2.reply(30);
  }
});

// Atalho no estilo P2PT: responde à última mensagem recebida daquele peer.
await peer.respond('Obrigado!');
```

### Arquivos

```javascript
// Enviar (browser: File/Blob; Node: caminho, Readable ou Uint8Array)
const tx = p.sendFile(peer, input.files[0]);
tx.on('progress', ({ sent, total, speed }) => console.log(`${Math.round(sent / total * 100)}%`));
await tx.promise;   // resolve no ACK: o receptor conferiu tamanho e SHA-256 (não quer dizer que já gravou em disco)

// Receber
p.on('file', async (peer, offer) => {
  if (offer.size > 100e6) return offer.reject('grande demais');
  const incoming = await offer.accept();
  // Consuma logo após aceitar: os dados só fluem enquanto são lidos.
  const blob = await incoming.blob();          // carrega o arquivo inteiro na memória
  // await incoming.saveTo('./recebido.bin');  // Node: grava em disco, em partes
  // await offer.accept('./recebido.bin');     // Node: aceita e grava direto
  // await incoming.saveTo(fileHandle);        // browser: OPFS (veja abaixo)
});
```

#### Conferir o conteúdo com um hash conhecido

`fileOptions.verifyHash` compara o SHA-256 calculado com o hash que o **próprio remetente** manda no fim. Isso detecta corrupção, mas não protege contra um remetente malicioso: ele pode mandar outro conteúdo junto com o hash desse conteúdo. Quando quem recebe já sabe qual hash o arquivo deve ter (por exemplo, porque ele veio numa mensagem assinada), passe-o em `expectedHash`:

```javascript
p.on('file', async (peer, offer) => {
  const incoming = await offer.accept({ expectedHash: hashEsperado }); // hex, 64 caracteres
  const blob = await incoming.blob();  // rejeita com HASH_MISMATCH se o conteúdo for outro
  console.log(incoming.hash);          // SHA-256 calculado (hex), preenchido no fim
});

// Quem envia pode declarar o hash na oferta; quem recebe recusa antes de qualquer byte
// se for diferente do esperado (offer.sha256).
p.sendFile(peer, blob, { sha256: hashDoArquivo });
```

- O hash é calculado em partes (memória constante), mesmo com `verifyHash: false`, e comparado com `expectedHash`, nunca com o hash do remetente.
- O `tx.promise` do remetente resolve no ACK, que confirma tamanho e hash, **não** que o arquivo já foi gravado em disco do outro lado: o ACK sai assim que o último byte é conferido, e o destino ainda pode estar gravando. Quem precisa saber quando o arquivo foi gravado deve esperar o `saveTo()` (ou `accept(destino)`) de quem recebe.
- Se não bater, a recepção falha com `HASH_MISMATCH`: o remetente não recebe ACK (o `tx.promise` dele rejeita com `HASH_MISMATCH`), `done` não é emitido e `stream`/`blob()`/`saveTo()` terminam com erro, nunca com um fim normal.
- Se a oferta trouxer `offer.sha256` diferente de `expectedHash`, `accept()` rejeita com `HASH_MISMATCH` e recusa a oferta (o remetente recebe `REJECTED`).
- `incoming.hash` fica disponível antes do fim do `stream` e do evento `done`. Sem `expectedHash`, ele é preenchido quando o hash do remetente é verificado (`verifyHash`), e fica `null` quando nada é calculado.
- O `stream` entrega os dados conforme chegam, antes da verificação final: um consumidor que grava em disco precisa tratar o erro no fim e descartar o que gravou.

#### Gravar direto no destino (arquivos grandes)

`blob()` junta o arquivo inteiro na memória, até `fileOptions.maxBlobSize` (512 MiB por padrão). Acima disso, ele rejeita com `TOO_LARGE`: se o tamanho foi declarado, antes de ler qualquer byte, e a recepção continua utilizável com `saveTo()` ou `stream`; se o tamanho é desconhecido, a recepção é cancelada ao passar do limite. Para arquivos grandes, use `saveTo(destino)` (ou `accept(destino, opções)`), que grava em partes, respeitando backpressure: o remetente só envia o que o destino já aceitou, então a memória fica limitada à janela de controle de fluxo (512 KiB) mais os buffers do destino. Num teste com 200 MB gravados em disco no Node, a memória retida ficou entre 5 e 25 MiB.

| Destino | Onde | Em caso de falha |
| --- | --- | --- |
| caminho (`string`) | Node | Os dados vão para um temporário oculto na mesma pasta (`.nome.peerlink-tmp`), que recebe fsync e é renomeado para o nome final só depois de tamanho e hash conferidos. Em falha, o temporário é apagado e **o arquivo de destino fica como estava** (ou continua não existindo). Retomada e `keepPartial` gravam direto no destino (veja Retomada). |
| `Writable` do Node | Node | O `Writable` é destruído com o erro. Ele recebe os bytes antes da verificação do hash. |
| `WritableStream` | Node e browser | `abort(erro)` é chamado; `close()` nunca. Ele recebe os bytes antes da verificação do hash. |
| `FileSystemFileHandle` (OPFS) | browser | Gravado via `createWritable()`; em falha, `abort()` descarta tudo o que foi escrito e o arquivo fica como estava antes. |

```javascript
// Browser: OPFS
const root = await navigator.storage.getDirectory();
p.on('file', async (peer, offer) => {
  const handle = await root.getFileHandle(`${hashEsperado}.bin`, { create: true });
  try {
    await offer.accept(handle, { expectedHash: hashEsperado }); // resolve depois de gravado
  } catch (err) {
    // queda, cancelamento ou HASH_MISMATCH: nada foi confirmado no arquivo
  }
});
```

- O destino só é fechado (`close()`, que é o commit no `FileSystemWritableFileStream` e o rename no caminho do Node) depois de tamanho e hash conferidos. Em qualquer falha (queda, cancelamento, `HASH_MISMATCH`, erro de escrita) ele recebe `abort()` e `saveTo()` rejeita.
- Se o destino falhar ao gravar (disco cheio, permissão), a transferência é cancelada e o remetente recebe `ABORTED`.
- Com caminho ou `FileSystemFileHandle`, o remetente só recebe a confirmação de entrega (e o `'done'` só é emitido) depois que o destino confirmou a gravação. Se o commit falhar (ex.: rename recusado, disco cheio no flush), o remetente recebe `ABORTED` em vez de `done`, e pode manter a cópia dele.
- No Node, um download novo para um caminho nunca deixa conteúdo não verificado no destino: enquanto a transferência corre, quem ler o destino vê o conteúdo anterior. As exceções são `keepPartial` e a retomada, em que o destino já é um parcial (veja Retomada).
- Duas recepções ao mesmo tempo para o mesmo caminho, no mesmo processo: a segunda é recusada antes de tocar no arquivo.
- `WritableStream` e `Writable` genéricos recebem os dados conforme chegam, antes da verificação: se o destino for usado por outra parte do app, grave num lugar temporário e só o use depois que `saveTo()` resolver.
- No browser, um caminho (`string`) passado a `accept()` é ignorado, como antes; `saveTo(caminho)` lança `UNSUPPORTED`.

**Suporte a `createWritable()`:** Chrome/Edge 86+, Firefox 111+ e Safari 26+ (macOS e iOS). No Safari/iOS anterior ao 26, o OPFS só grava com `createSyncAccessHandle()`, que existe apenas dentro de um Worker. A alternativa é criar no Worker um `WritableStream` próprio que grava com o handle síncrono e passá-lo a `saveTo()` (um `WritableStream` pode ser transferido para a página com `postMessage`, ou a recepção inteira pode rodar no Worker):

```javascript
// worker.js
const root = await navigator.storage.getDirectory();
const handle = await root.getFileHandle('arquivo.part', { create: true });
const access = await handle.createSyncAccessHandle();
let pos = 0;
const destino = new WritableStream({
  write(chunk) { pos += access.write(chunk, { at: pos }); },
  close() { access.flush(); access.close(); },
  abort() { access.close(); }   // os bytes já gravados ficam no arquivo
});
```

#### Retomar uma transferência interrompida

Se a conexão cair, quem recebe pode pedir só o que falta. É quem recebe que escolhe o ponto (`offset`), dentro do próprio `accept()`: não há mensagem extra entre as aplicações, e qualquer peer que sirva o mesmo arquivo pode completar a transferência.

```javascript
// Browser (OPFS)
p.on('file', async (peer, offer) => {
  const handle = await root.getFileHandle(`${hashEsperado}.part`, { create: true });
  const parcial = await handle.getFile();
  const offset = offer.resumable && parcial.size < offer.size ? parcial.size : 0;
  try {
    await offer.accept(handle, {
      expectedHash: hashEsperado,
      offset,                                   // 0 = do começo
      prefix: offset > 0 ? parcial : undefined, // os bytes [0, offset) que já temos
      keepPartial: true                         // numa queda, guarda o que chegou
    });
    // pronto e verificado: renomeie/mova o .part
  } catch (err) {
    if (err.code === 'HASH_MISMATCH') await root.removeEntry(`${hashEsperado}.part`);
  }
});

// Node
const parcial = `./recebidos/${hashEsperado}.part`;
const tenho = fs.existsSync(parcial) ? fs.statSync(parcial).size : 0;
await offer.accept(parcial, tenho > 0 && offer.resumable && tenho < offer.size
  ? { expectedHash: hashEsperado, offset: tenho, prefix: parcial }
  : { expectedHash: hashEsperado });
```

- **Quem envia não muda nada:** `sendFile` marca a oferta como `offer.resumable` quando o tamanho é conhecido e a origem permite começar do meio (`File`/`Blob`, `Uint8Array`, ou caminho no Node). Streams não são retomáveis. O remetente lê só a partir do `offset`, e `tx.offset` informa de onde começou.
- **Regras do `accept({ offset })`:** exige `offer.resumable` (senão `UNSUPPORTED`), `0 < offset < size` (senão `RangeError`), `expectedHash` e `prefix`. Essas falhas não consomem a oferta: dá para chamar `accept()` de novo, por exemplo do zero.
- **`prefix`:** são os primeiros `offset` bytes, exatamente. Pode ser um `Blob`/`File` (no OPFS, `await handle.getFile()`), um `Uint8Array`, um `ReadableStream` ou, no Node, um caminho ou `Readable`. Ele é lido em partes (memória constante) para recalcular o hash do arquivo inteiro antes de pedir o resto. O estado do SHA-256 não é salvo entre sessões, porque nem o `@noble/hashes` nem o `crypto` do Node têm um formato estável para isso; o custo é reler o trecho localmente, uns 3 a 10 s por GB no browser.
- **Destino:** com caminho ou `FileSystemFileHandle`, o arquivo é cortado em `offset` e a gravação continua dali, mantendo o início. No Node, o caminho precisa ter pelo menos `offset` bytes (senão `RangeError`, sem tocar nele), e a continuação é gravada direto nele, sem copiar o parcial (o que travaria o processo com parciais de GBs). Em falha, o destino volta a ter só os `offset` bytes iniciais; se o processo cair no meio, o que chegou fica no destino e a próxima retomada continua do tamanho dele. Com `WritableStream` ou `Writable`, posicionar o destino é responsabilidade da aplicação. O `stream` (e o `blob()`) entrega só os bytes a partir do `offset`.
- **`keepPartial: true`:** numa interrupção (`PEER_CLOSED`, `ABORTED`, `TIMEOUT`), o destino é fechado em vez de abortado, e o que chegou fica gravado. No OPFS isso é necessário, porque `abort()` descarta a sessão inteira. Com conteúdo inválido (`HASH_MISMATCH`) o destino continua sendo abortado. Num caminho do Node, os bytes vão direto para o nome final durante toda a transferência, então nem uma queda do processo perde o que já chegou. Use um nome temporário (`.part`): o parcial não foi verificado.
- `progress` (dos dois lados) mostra valores absolutos: `received`/`sent` já incluem o `offset`.
- **Um trecho inicial corrompido só é detectado no fim**, com `HASH_MISMATCH`, depois de baixar o resto. Com `keepPartial`, numa retomada por um caminho do Node ou por um `FileSystemFileHandle`, o destino é esvaziado (0 bytes) e o erro vem com `partialDiscarded: true`: a próxima tentativa recomeça do zero, em vez de baixar o resto e falhar de novo. Nos outros casos, descarte o parcial você mesmo.
- **Numa retomada, um `HASH_MISMATCH` não identifica qual peer mandou o conteúdo ruim.** O trecho inicial pode ter vindo de outro peer, numa tentativa anterior. Descarte o parcial e decida, na aplicação, se vale evitar algum dos peers envolvidos. Detectar o bloco ruim (e o peer) exigiria hashes por bloco, o que está fora do escopo.
- **Compatibilidade:** a retomada usa a versão 3 do protocolo (peerlink 1.2+). Com um peer 1.1 (protocolo v2) a conexão funciona normalmente, mas sem retomada: um remetente 1.1 nunca marca `resumable`, e um peer 1.2 nunca marca `resumable` para um receptor 1.1.

### Streams

```javascript
// Quem envia: um WritableStream unidirecional (nós → peer)
const writable = await p.createStream(peer, { nome: 'log' });
const writer = writable.getWriter();
await writer.write(new TextEncoder().encode('linha 1\n'));
await writer.close();   // resolve quando o receptor confirma o fim

// Quem recebe
p.on('stream', async (peer, readable, meta) => {
  const reader = readable.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    console.log(meta.nome, new TextDecoder().decode(value));
  }
});
```

### Áudio e vídeo (browser)

```javascript
const media = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
const session = p.sendMedia(peer, media, { tipo: 'câmera' });
// session.stop() encerra

p.on('media', (peer, stream, meta) => {
  const video = Object.assign(document.createElement('video'), { srcObject: stream, autoplay: true });
  document.body.append(video);
});
```

### Node.js

```javascript
import Peerlink, { toNodeReadable } from '@kalmonv/peerlink';   // CommonJS: require('@kalmonv/peerlink').default

const p = new Peerlink({ identifier: 'minha-sala' });
p.on('peerconnect', (peer) => p.sendFile(peer, './relatorio.pdf'));
p.on('file', (peer, offer) => offer.accept(`./recebidos/${offer.name}`));
await p.start();
```

Veja também [`examples/`](examples): envio e recebimento de arquivo entre dois processos Node, e um chat no browser.

### Conexão direta (contatos)

Para falar com uma pessoa específica, sem sala em comum: quem quer ser encontrado escuta num endereço secreto, e quem tem o segredo disca.

```javascript
// Uma vez: Alice cria o seu segredo de contato e o entrega a quem pode chamá-la,
// por um canal seguro (QR code, convite...), junto com o seu id.
const secret = Peerlink.generateSecret();

// Alice: fica encontrável (não precisa de identifier nem de start())
const alice = new Peerlink({ id: idFixoDaAlice });
alice.on('peerconnect', (peer) => {
  if (peer.source === 'listen') console.log('chamada de', peer.id);
});
await alice.listen({ secret });

// Bob: chama a Alice
const bob = new Peerlink();
const peer = await bob.dial({ secret, expectId: idFixoDaAlice });   // TIMEOUT após 30 s
await bob.send(peer, 'oi!');
```

- **O endereço muda todo dia.** No tracker, ele é `HMAC-SHA256(secret, "peerlink-direct|" + época)`, com época de 24 h (`addressPeriod`). Nos 15 min antes e depois da virada (`addressSkew`), quem escuta fica nos dois endereços. O tracker não vê o segredo, e os endereços de dias diferentes não têm relação visível entre si.
- **Quase sem custo:** quem escuta nunca gera ofertas. Quem disca primeiro só consulta o endereço e oferta apenas se houver alguém lá. Chamar quem está offline não cria nenhuma `RTCPeerConnection`.
- **Ao conectar, quem discou sai do endereço;** a conexão continua.
- **Um segredo por instância.** É o "cartão de contato" de quem escuta: todos os seus contatos discam com ele. Para revogar o acesso de alguém, gere um segredo novo e redistribua. `listen()` com outro segredo substitui o anterior.
- **Convive com a sala.** A mesma instância pode estar numa sala (`start()`) e escutar; `pause()` e `resume()` valem para as duas. Um contato que também está na sala não ganha conexão duplicada.
- **A identidade é do app.** O peerlink prova que o outro lado conhece o segredo, mas não quem ele é ([Segurança](#-segurança)).

---

## 📡 Servidor relay (salas grandes)

Sem relay, a sala é uma malha completa: cada peer conecta a todos os outros, o que limita a sala a umas dezenas de pessoas. Com a opção `relay`, cada peer mantém **uma única conexão WebSocket** com um servidor que repassa as mensagens da sala, e o WebRTC fica só para o que precisa de conexão direta (arquivos, streams, voz e vídeo), aberto sob demanda com `connectTo`.

```javascript
const p = new Peerlink({
  identifier: 'meu-app/sala-1',
  secret,                                         // recomendado: cifra tudo o que passa pelo servidor
  relay: { urls: ['wss://relay.exemplo.com'] },
});

p.on('broadcast', ({ from, topic, data }) => mostrar(from, data));
p.on('direct', ({ from, data }) => tratarPedido(from, data));

await p.start();                                  // entra na sala do relay (o tracker não é usado)
p.subscribe('canal:geral');                       // tópicos: só quem assina recebe

await p.broadcast({ texto: 'oi, sala' });         // para a sala inteira
await p.broadcast({ digitando: true }, { topic: 'canal:geral' });
await p.sendTo(outroPeerId, { pedido: 'resumo' }); // para um peer, sem conexão WebRTC

const peer = await p.connectTo(outroPeerId);      // WebRTC direto, sinalizado pelo relay
p.sendFile(peer, arquivo);
```

- **Uma cópia por envio.** Quem envia gera uma cópia e cada peer recebe uma, em um salto. O servidor faz o fan-out.
- **Com `secret`, o servidor não lê nem forja nada.** O conteúdo e os nomes dos tópicos vão cifrados (AES-256-GCM, chave derivada do segredo). Quem recebe confere o remetente, o tópico, o tipo, o horário (±60 s) e descarta repetições. O servidor ainda vê metadados: quem está na sala, quando, o tamanho das mensagens e quem abre conexão direta com quem.
- **"Envia e esquece".** `broadcast` e `sendTo` resolvem quando a mensagem sai para o servidor, sem confirmação de entrega, e o servidor não guarda nada. Quem precisa de garantia recupera o que faltou no app. Um `sendTo` para quem não está na sala gera um `relaywarning` com `UNREACHABLE`.
- **Ritmo.** O servidor limita a frequência e os bytes de cada socket. O Peerlink conhece esses limites e espaça os envios: numa rajada, as promessas demoram mais a resolver, e nada se perde. Com mais de 1000 envios na fila, os novos rejeitam com `RELAY_FAILED`.
- **Presença (opcional).** Com `relay.presence: true`, `relayPeers` lista quem está na sala, e `relayjoin`/`relayleave` avisam as mudanças. Os ids são declarados: a identidade continua sendo assunto do app.
- **Ordem.** Entre um remetente e um destinatário, as mensagens chegam na ordem do envio.
- **Reconexão automática**, com espera sorteada (a sala inteira não volta no mesmo instante quando o servidor reinicia) e detecção de socket zumbi. Os tópicos assinados continuam valendo depois de quedas, `pause`/`resume` e troca de sala.
- **`connectTo`** abre uma conexão WebRTC com um peer específico (`peer.source === 'relay'`), com o mesmo handshake e a mesma prova do `secret` de sempre. Se os dois lados chamam ao mesmo tempo, fica uma conexão só. Com `acceptConnections: false`, o peer recusa (`REJECTED`).
- **Sem servidor:** por padrão (`fallback: 'none'`), o Peerlink só tenta reconectar, e `broadcast` rejeita com `RELAY_FAILED`. Com `fallback: 'room'`, depois de 5 a 15 s sem relay a sala volta ao tracker (malha completa) e `broadcast`/`sendTo` passam pelas conexões WebRTC. Use `'room'` só se as salas do app forem pequenas: numa sala grande, todos iriam ao tracker de uma vez.

> **⚠️ Ligar o relay é uma migração do app inteiro.** Com o relay de pé, a instância não entra no tracker, e a sala do relay tem outro hash. Clientes com relay e clientes sem relay na mesma sala **não se veem**, sem nenhum erro. E `peers` passa a listar só as conexões WebRTC abertas (`connectTo`, `listen`, `dial` e modo degradado), não a sala: para falar com a sala, use `broadcast`. Para a lista da sala, ligue `relay.presence`.

O protocolo do servidor (frames, limites, segurança) está descrito em [`servidor.md`](servidor.md), e o servidor de referência fica em [`servidor/`](servidor).

---

## 📖 Referência da API

Os tipos completos estão em [`types/index.d.ts`](types/index.d.ts). Os eventos são tipados em `on`/`once`/`off`.

### `new Peerlink(options)`

| Opção | Padrão | Descrição |
| --- | --- | --- |
| `identifier` | — (obrigatório) | Sala: peers com o mesmo identificador se encontram. |
| `id` | aleatório | Id fixo da instância (40 hex): o peerId no tracker e o id no HELLO. É declarado, não provado. |
| `trackers` | `openwebtorrent`, `webtorrent.dev` | URLs WebSocket de trackers WebTorrent. |
| `secret` | — | Segredo compartilhado: sala derivada do segredo e autenticação dos peers ([Segurança](#-segurança)). |
| `rtcConfig` | STUN públicos | Configuração do `RTCPeerConnection` ([STUN e TURN](#-stun-e-turn)). |
| `wrtc` | `@roamhq/wrtc` | Só no Node: implementação WebRTC. |
| `chunkSize` | `16384` | Bytes por frame, de 1024 a 65536. |
| `messageTimeout` | `30000` | Tempo máximo (ms) esperando confirmação ou resposta. |
| `maxMessageSize` | 16 MiB | Maior mensagem em `send`/`reply` (acima: `TOO_LARGE`). Para mais, use arquivos ou streams. |
| `heartbeatInterval` | `5000` | Intervalo (ms) do PING; `0` desliga o heartbeat. |
| `heartbeatTimeout` | `15000` | Sem nenhum frame do peer por esse tempo, a conexão é fechada. Com menos de 3× o `heartbeatInterval`, os dois lados fazem PING a cada intervalo (sem a economia acima). |
| `offersWhenConnected` | `2` | Ofertas WebRTC por anúncio e por tracker quando já há peers (0 a 5; sem peers, até 5). Nunca passa do número de peers da sala ainda não conectados, segundo a contagem do tracker. |
| `sdpTransform` | — | `(sdp, peer) => sdp` aplicada a toda conexão nas renegociações (ex.: mídia), antes das de `peer.addSdpTransform()`. |
| `targetPeers` | `Infinity` | Com esse número de peers, os anúncios saem sem ofertas (não recusa conexões). Numa conversa a dois, use `1`. |
| `addressPeriod` | `86400000` (24 h) | Modo direto: de quanto em quanto tempo o endereço secreto de `listen()` muda. Deve ser igual dos dois lados. |
| `addressSkew` | `900000` (15 min) | Modo direto: perto da virada, `listen()` anuncia nos dois endereços (tolerância de relógio). Menor que metade de `addressPeriod`. |
| `fileOptions.verifyHash` | `true` | Envia e confere SHA-256 dos arquivos. |
| `fileOptions.maxFileSize` | `Infinity` | Ofertas maiores são recusadas automaticamente. |
| `fileOptions.maxBlobSize` | `536870912` (512 MiB) | Maior arquivo que `incoming.blob()` junta na memória (acima: `TOO_LARGE`). `Infinity` desliga. |
| `trackerReconnect.min` | `1000` | Espera (ms) antes de reconectar a um tracker que caiu. Dobra a cada falha; a espera sorteada fica entre metade e o valor inteiro. |
| `trackerReconnect.max` | `30000` | Teto da espera entre tentativas, mesmo numa queda longa. |
| `relay.urls` | — | URLs WebSocket do [servidor relay](#-servidor-relay-salas-grandes), em ordem: usa uma por vez e passa à próxima se falhar. Sem a opção `relay`, nada muda. |
| `relay.fallback` | `'none'` | Sem relay: `'none'` só tenta reconectar; `'room'` volta ao tracker depois de 5 a 15 s (só para salas pequenas). |
| `relay.acceptConnections` | `true` | Aceita `connectTo` de outros peers (`false` → `REJECTED`). |
| `relay.presence` | `false` | Pede ao servidor a lista da sala (`relayPeers`, `relayjoin`, `relayleave`). |
| `relay.maxMessageSize` | `15360` | Maior payload de `broadcast`/`sendTo`, em bytes (acima: `TOO_LARGE`). |
| `relay.replayWindow` | `60000` | Janela (ms) aceita para o horário das mensagens. |
| `relay.seenTtl` | `180000` | Validade (ms) do cache de mensagens já vistas; ao menos 2 × `replayWindow`. |
| `relay.syncClock` | `true` | Conta o horário das mensagens pela hora do servidor quando o relógio local difere mais de 1 s (o servidor manda a dele no `joined`). Sem isso, um aparelho com o relógio errado em mais que `replayWindow` fica mudo na sala, sem erro. Confia no servidor: mentindo a hora, ele faria aceitar mensagens repetidas mais antigas que a janela. `false`: só avisa (`CLOCK_SKEW`). |
| `relay.reconnect` | `{ min: 1000, max: 30000 }` | A primeira tentativa depois de uma queda espera um tempo sorteado entre 0 e `min`; as seguintes, entre `min` e um teto que dobra até `max`. |
| `WebSocket` | global, ou `ws` | Implementação de WebSocket do relay. No Node 18 a 21, sem WebSocket global, o pacote `ws` é carregado no `start()`. |
| `trackerReconnect.timeout` | `15000` | Anúncio sem resposta por esse tempo: o socket é dado como morto (a rede caiu sem o TCP perceber), fechado e reconectado. Se outra sala (desta ou de outra instância) usa o mesmo tracker, ela manda antes um anúncio de confirmação, sem ofertas: se ele tiver resposta, o socket fica (o tracker só ignorou aquela sala). `0` desliga. |

Metadados (de streams, ofertas e mídia) são limitados a 64 KiB.

### Métodos

| Método | Retorno | Descrição |
| --- | --- | --- |
| `start()` | `Promise<void>` | Conecta aos trackers. Sem peers, re-anuncia com backoff (2 a 30 s). |
| `pause()` | `void` | Sai da sala sem destruir a instância: fecha as conexões (`peerclose`), avisa o tracker e para os anúncios. Pausada, não gasta rede, mas também não é encontrada. Listeners e opções são mantidos. |
| `resume()` | `Promise<void>` | Volta após `pause()`: à sala (se `start()` foi chamado) e à escuta (se `listen()` está ativo). `paused` indica o estado. |
| `listen({ secret })` | `Promise<void>` | Modo direto: fica encontrável no endereço secreto derivado de `secret` (muda a cada `addressPeriod`). Anuncia sem ofertas; só quem conhece o segredo conecta (`peer.source === 'listen'`). Não precisa de `identifier` nem de `start()`. |
| `unlisten()` | `void` | Deixa de ser encontrável no endereço secreto. As conexões abertas continuam. `listening` indica o estado. |
| `dial({ secret, expectId?, timeout?, signal? })` | `Promise<PeerHandle>` | Modo direto: conecta a quem escuta com `secret`. Só oferta se houver alguém no endereço. `expectId` desconecta quem responder com outro id (e resolve na hora se já houver conexão viva com ele). `timeout` padrão 30 s (`TIMEOUT`); `signal` → `ABORTED`; `pause()`/`destroy()` → `PEER_CLOSED`. Chamadas com o mesmo segredo e `expectId` compartilham a tentativa. |
| `Peerlink.generateSecret()` | `string` | Segredo de contato novo (32 bytes aleatórios, em hex). |
| `destroy()` | `void` | Fecha peers e tracker; a instância não pode ser reiniciada. |
| `setIdentifier(id)` | `Promise<void>` | Troca de sala; se iniciado, re-anuncia na nova. As conexões existentes são mantidas. |
| `requestMorePeers()` | `Promise<Map>` | Anuncia agora com o máximo de ofertas (ignora `targetPeers` e a contagem do tracker); resolve na resposta do tracker (ou ~2 s). |
| `reconnect()` | `void` | Reconecta agora os trackers caídos, zerando o backoff, e anuncia. Os conectados não são tocados (os calados há mais de `trackerReconnect.timeout` recebem um anúncio; sem resposta, o socket é reciclado). Sem efeito pausada. No Node, chame quando a rede voltar. No browser, `online` e a volta à aba já são tratados sozinhos, uma vez por processo para todas as instâncias: os trackers caídos são religados, e cada tracker calado há mais de ~2 min recebe um único anúncio de teste, sem ofertas. A volta à aba age no máximo uma vez por minuto. |
| `broadcast(data, { topic? })` | `Promise<void>` | Relay: envia para a sala, ou só para quem assina `topic`. Resolve quando sai para o servidor. Sem relay: `RELAY_FAILED` (ou, no modo degradado, pelas conexões WebRTC). |
| `sendTo(peerId, data)` | `Promise<void>` | Relay: mensagem pequena para um peer. Resolve no envio; se o peer não está na sala, chega um `relaywarning` com `UNREACHABLE`. |
| `subscribe(topic)` / `unsubscribe(topic)` | `void` | Relay: assina ou deixa um tópico (até 64). Pode ser chamado antes do `start()`. |
| `connectTo(peerId, { timeout?, signal? })` | `Promise<PeerHandle>` | Relay: conexão WebRTC com um peer da sala (`peer.source === 'relay'`). Com conexão viva, resolve com ela. Rejeita com `TIMEOUT` (30 s), `ABORTED`, `UNREACHABLE`, `REJECTED`, `AUTH_FAILED`, `PEER_CLOSED` ou `RELAY_FAILED`. |
| `relayConnected` | `boolean` | `true` enquanto há um relay conectado e na sala. |
| `relayPeers` | `Set<string>` | Com `relay.presence`: ids de quem está na sala do relay, sem nós. |
| `relayClockOffset` | `number \| null` | Hora do servidor relay menos a local, medida no último `joined` (ms; positiva: o relógio local está atrasado). `null` sem relay ou com um servidor que não manda a hora. |
| `send(peer, data, { awaitReply })` | `Promise<[peer, resposta, msg]>` | Mensagem (string, JSON ou `Uint8Array`). |
| `sendFile(peer, origem, opts)` | `FileTransfer` | Opções `name`, `mime`, `size`, `hash`, `sha256` (hash declarado na oferta) e `signal` (`AbortSignal`). |
| `createStream(peer, meta)` | `Promise<WritableStream>` | Stream unidirecional para o peer. |
| `sendMedia(peer, mediaStream, meta)` | `{ stream, stop() }` | Só no browser. |
| `peers` | `Map<id, PeerHandle>` | Peers conectados. Com relay, só as conexões WebRTC abertas, não a sala inteira. |
| `id` | `string` | Nosso peerId (aleatório a cada instância). |

**PeerHandle:**
- Propriedades: `id`, `source` (`room`, `listen`, `dial` ou `relay`: por onde a conexão chegou), `closeReason` (por que fechou; `null` enquanto aberta), `latency` (RTT em ms), `lastSeen`, `protocolVersion`, `authenticated`, `connection` (o `RTCPeerConnection`, para ajustes avançados; `null` depois de fechada).
- Métodos: `isAlive()`, `isBusy()` (há mensagem, arquivo, stream ou mídia em andamento), `close()`, `respond(data, opts)`, `getFingerprints()` (DTLS das duas pontas), `getStats()`, `getConnectionInfo()` (rota em uso: `{ type: 'direct' | 'relay', local, remote, protocol, relayProtocol, rtt }`), `addSdpTransform(fn)` (altera o SDP das próximas renegociações, ex.: parâmetros do Opus; retorna a função que a remove).
- Evento: `close`.

**FileTransfer:**
- Propriedades e métodos: `promise` (resolve no ACK: tamanho e hash conferidos, não necessariamente gravado em disco), `offset` (onde o envio começou), `cancel(motivo)`.
- Eventos: `progress {sent, total, speed}`, `accepted`, `rejected`, `done`, `error`.

**FileOffer:**
- Propriedades: `name` (sanitizado), `size` (ou `null`), `mime`, `hash` (o remetente manda SHA-256 no fim), `sha256` (hash declarado na oferta, ou `null`), `resumable` (aceita retomada).
- Métodos: `accept(destino?, opções)` (ou `accept(opções)`), com as opções `expectedHash`, `offset`, `prefix` e `keepPartial`; e `reject(motivo)`.

**IncomingFile:**
- Propriedades e métodos: `stream`, `hash` (SHA-256 calculado, preenchido no fim), `offset` (0, ou o ponto de retomada), `blob()` (carrega tudo na memória, até `maxBlobSize`), `saveTo(destino, { keepPartial })` (caminho no Node, `WritableStream`, `FileSystemFileHandle` ou `Writable` do Node), `cancel()`.
- Eventos: `progress {received, total}`, `done`, `error`.

### Eventos

| Evento | Argumentos | Quando |
| --- | --- | --- |
| `peerconnect` | `peer` | Handshake concluído com um peer (`peer.source` diz se veio da sala, de `listen()` ou de `dial()`). |
| `peerclose` | `peer, reason` | Peer desconectado, sem resposta no heartbeat ou fechado. `reason` (o mesmo que `peer.closeReason`): `'local'` (`close()`), `'timeout'` (handshake ou heartbeat), `'connection'` (o WebRTC caiu), `'protocol'`, `'auth'`, `'replaced'` (deduplicação), `'paused'` ou `'destroyed'`. |
| `msg` | `peer, msg` | Mensagem recebida: `msg.data`, `msg.reply()`, `msg.replyTo`. |
| `file` | `peer, offer` | Oferta de arquivo (sem listener, é recusada automaticamente). |
| `stream` | `peer, readable, meta` | Stream aberto pelo peer (sem listener, é recusado). |
| `media` | `peer, mediaStream, meta` | Áudio/vídeo recebido (browser). |
| `trackerconnect` | `url` | Primeira resposta de cada tracker após `start()`, e de novo na primeira depois de uma queda. |
| `trackerdisconnect` | `url` | Par do `trackerconnect`: o socket do tracker fechou, deu erro ou parou de responder (uma vez por queda; a reconexão é automática), ou a instância saiu da sala (`pause()`, `destroy()`, troca de sala). |
| `trackerwarning` | `err` | Falha recuperável de tracker (`TRACKER_FAILED`); o cliente tenta de novo. |
| `broadcast` | `msg` | Relay: mensagem da sala ou de um tópico assinado. `msg = { from, topic, data, id }`, com `id` = SHA-256 calculado por quem recebe. |
| `direct` | `msg` | Relay: mensagem de `sendTo` para nós. `msg = { from, data, id }`. |
| `relayconnect` | `url` | Entrou na sala do relay, inclusive depois de uma queda ou troca de sala. |
| `relaydisconnect` | `url` | O relay caiu ou a instância saiu da sala (`pause()`, `destroy()`, troca de sala). A reconexão é automática. |
| `relaywarning` | `err` | Falha recuperável do relay (`RELAY_FAILED`); `UNREACHABLE` quando um `sendTo` era para um peer fora da sala (`err.peerId`); ou `CLOCK_SKEW` quando o relógio local difere 30 s ou mais do servidor (`err.offset`, ms; `err.corrected`, se `relay.syncClock` corrigiu). |
| `relayjoin` / `relayleave` | `peerId` | Com `relay.presence`: um peer entrou ou saiu da sala. Numa queda nossa, só vem `relaydisconnect`. |
| `error` | `err` | `PeerlinkError` com `err.code` (veja abaixo). |

### Erros (`PeerlinkError.code`)

| Código | Significado |
| --- | --- |
| `PEER_CLOSED` | O peer fechou durante a operação. |
| `TIMEOUT` | Sem confirmação ou resposta em `messageTimeout`. |
| `REJECTED` | O receptor recusou o arquivo. |
| `ABORTED` | Transferência ou stream cancelado. |
| `HASH_MISMATCH` | O arquivo chegou com hash diferente (do `expectedHash` ou do declarado pelo remetente). |
| `TOO_LARGE` | Mensagem, arquivo ou metadados acima do limite. |
| `PROTOCOL` | Frame inválido ou versão incompatível do peer. |
| `AUTH_FAILED` | O peer não provou o `secret`. |
| `TRACKER_FAILED` | Falha de tracker (erro original em `err.cause`). |
| `RELAY_FAILED` | Relay indisponível ou sem a opção `relay`. |
| `UNREACHABLE` | O peer não está na sala do relay (ou, no modo degradado, não há conexão com ele). `err.peerId` diz qual. |
| `CLOCK_SKEW` | Só em `relaywarning`: o relógio local difere 30 s ou mais do servidor relay. `err.offset` (ms) é a diferença; `err.corrected`, se `relay.syncClock` passou a contar pela hora do servidor. Um aviso por diferença: reconectar com o mesmo relógio não repete. |
| `LISTENER` | Um listener seu lançou exceção (original em `err.cause`, evento em `err.event`). |
| `WRTC_MISSING` | Node sem `@roamhq/wrtc`. |
| `UNSUPPORTED` | Recurso indisponível no ambiente (ex.: `sendMedia` no Node). |

---

## 🧭 STUN e TURN

Sem `rtcConfig`, são usados servidores STUN públicos (Google e Twilio), o que basta na maioria das redes domésticas. Quando os dois peers estão atrás de NATs restritivos (NAT simétrico, redes corporativas, 4G/5G), a conexão direta falha e é preciso um servidor **TURN**, que repassa o tráfego (ainda cifrado de ponta a ponta pelo DTLS):

```javascript
const p = new Peerlink({
  identifier: 'minha-sala',
  rtcConfig: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: ['turn:turn.exemplo.com:3478', 'turns:turn.exemplo.com:5349'], username: 'usuario', credential: 'senha' }
    ],
    // iceTransportPolicy: 'relay'   // força o uso do TURN (útil para testar)
  }
});
```

Você pode hospedar o seu próprio TURN com o [coturn](https://github.com/coturn/coturn) ou usar um serviço gerenciado. Passar `iceServers` substitui a lista padrão, então inclua também um STUN.

---

## ⚠️ Limitações

- **NAT simétrico exige TURN.** Sem ele, alguns pares de peers simplesmente não conectam.
- **Trackers públicos podem cair ou limitar anúncios.** Para produção, configure mais de um ou rode o seu (`npm run tracker` sobe um local com o `bittorrent-tracker`). Quando um tracker cai, a reconexão é automática, com espera de 1 s a 30 s (`trackerReconnect`).
- **Sem autenticação de peers por padrão.** Quem conhece o `identifier` entra na sala, e o `peer.id` é declarado pelo próprio peer. Use `secret` para restringir a sala ([Segurança](#-segurança)).
- **Malha completa (sem relay):**
  - Cada peer conecta a todos os outros da sala, então salas muito grandes consomem muitas conexões. Para salas grandes, use o [servidor relay](#-servidor-relay-salas-grandes).
  - Não há transferência "estilo torrent" entre vários peers.
- **Retomada só com peers 1.2+ e origens com tamanho conhecido** (`File`/`Blob`, bytes ou caminho). Um trecho inicial corrompido só é detectado no fim da transferência, e sem identificar o peer responsável ([Retomar uma transferência interrompida](#retomar-uma-transferência-interrompida)).
- **Mídia só no browser.**
- **Conexão direta:**
  - Um segredo de escuta por instância.
  - Os relógios dos dois lados precisam concordar dentro de `addressSkew` (15 min).
  - Quem escuta precisa estar online: não há entrega de mensagens depois.
- **Relay:**
  - Depende de um servidor: sem ele, a sala para (padrão) ou volta à malha completa (`fallback: 'room'`), que só serve para salas pequenas.
  - Não há confirmação de entrega nem histórico no servidor.
  - Mensagens de até 15 KiB; para mais, use `connectTo` e arquivos ou streams.
  - Os relógios precisam concordar dentro de `replayWindow` (60 s).
  - Clientes com e sem relay na mesma sala não se veem.
- **Incompatível com a versão 1 do protocolo** (HELLO sem versão): esses peers são recusados com `PROTOCOL`. As versões 2 (peerlink 1.0 e 1.1), 3 (1.2) e 4 (2.0) conversam entre si. O `broadcast` do modo degradado do relay só chega a peers da versão 4.

---

## 🔒 Segurança

- **O canal é cifrado.** O WebRTC usa DTLS, então ninguém no caminho lê os dados.
- **Sem `secret`, a identidade do peer não é autenticada.**
  - Quem conhece o `identifier` pode entrar na sala.
  - O `peer.id` é declarado pelo próprio peer.
  - Um tracker malicioso pode tentar um MITM na sinalização (trocar as ofertas SDP).
- **Com `secret`:**
  - A sala no tracker passa a ser `HMAC-SHA256(secret, identifier)`. Quem só conhece o `identifier` não encontra os peers, e o tracker não vê o `identifier`.
  - No handshake, cada lado prova que conhece o segredo com um HMAC sobre os dois peerIds, nonces aleatórios dos dois lados (impede replay) e as fingerprints DTLS das duas pontas.
  - Um intermediário que termine DTLS separadamente com cada lado vê fingerprints diferentes, e a prova falha.
  - Peers que falham emitem `error` com `AUTH_FAILED` e nunca chegam a `peerconnect`.

  ```javascript
  const p = new Peerlink({ identifier: 'minha-sala', secret: 'um segredo longo e aleatório' });
  ```

- **Limites do `secret`:**
  - Todos que conhecem o segredo são igualmente confiáveis: um deles pode declarar qualquer `peer.id`. Não há identidade individual por peer.
  - A proteção é tão forte quanto o segredo: use um valor longo e aleatório, não uma senha curta.
- **Conexão direta (`listen`/`dial`):**
  - Só quem conhece o segredo de contato encontra o endereço. A conexão prova o segredo com o mesmo HMAC ligado às fingerprints DTLS, então o tracker não consegue se colocar no meio.
  - **O que o peerlink garante:** o outro lado conhece o segredo, e o canal não foi interceptado.
  - **O que não garante:** quem é o outro lado. Todos os contatos que têm o mesmo segredo são indistinguíveis, e o `peer.id` (inclusive o conferido por `expectId`) é declarado pelo próprio peer.
  - **A identidade fica com o app.** Por exemplo, uma prova de desafio assinada com a chave do contato e ligada às fingerprints da conexão (`peer.getFingerprints()`). O app também precisa conferir que o autor provado é o contato que foi discado.
  - Um contato com o segredo pode declarar o id de outro e atrapalhar (ex.: ser descartado como duplicado no lugar dele), mas não se passar por ele se o app confere a identidade.
  - O tracker vê os IPs de quem escuta e de quem disca no mesmo endereço, ou seja, quem procurou quem naquele dia (não o conteúdo).
- **Servidor relay:**
  - Com `secret`, o servidor não lê o conteúdo nem os nomes dos tópicos, não forja mensagens, não troca o remetente, o tópico ou o tipo, e não repete mensagens antigas (janela de ±60 s e cache de 180 s). Sem `secret`, o conteúdo passa em texto pelo servidor.
  - O servidor ainda vê metadados: quem está na sala, quando entra e sai, o tamanho e o horário das mensagens, os tópicos (em hash) e quem abre conexão direta com quem. Ele pode descartar mensagens de alguém (censura seletiva) ou cair.
  - O `secret` prova que o remetente conhece o segredo, não quem ele é: a identidade do autor é do app.
  - Na sinalização do `connectTo`, o servidor não consegue se colocar no meio (a prova do `secret` amarra as fingerprints DTLS), e o id declarado no HELLO tem de ser o peer que o servidor informou. No máximo 32 conexões do relay ficam no handshake ao mesmo tempo, para que ninguém faça um peer abrir conexões sem fim.
  - Quem foi expulso de um grupo continua sabendo o `secret`. Para restringir conteúdo a membros, o app deve cifrar com uma chave própria e trocá-la a cada expulsão.
- **Dados recebidos:**
  - O tamanho declarado dos arquivos e o `maxFileSize` são validados, e `offer.name` chega sanitizado (sem caminho, caracteres proibidos ou nomes reservados do Windows).
  - Mensagens e metadados têm limite de tamanho.
  - A memória que um peer consegue ocupar é limitada: no máximo 64 mensagens incompletas e 64 streams recebidos não lidos por peer. Acima de 2 × `maxMessageSize` em remontagem, o crédito das outras mensagens fica retido até a mais antiga terminar, e um remetente que não respeita o controle de fluxo tem a mensagem recusada com `PROTOCOL`. O uso legítimo não esbarra nesses limites: quem envia mantém no máximo 32 mensagens grandes em andamento por peer (as demais esperam a vez), e um stream recebido libera a vaga assim que todos os dados dele foram lidos ou ele foi cancelado. Um app que guarda streams para ler depois pode chegar ao limite: o 65º é recusado com `TOO_LARGE`, e as mensagens de erro dos dois lados dizem que há streams não lidos.
  - Uma mensagem incompleta que fica `messageTimeout` (30 s) sem receber dados, tendo crédito para enviar, é descartada: o receptor emite `TIMEOUT` e o remetente recebe `ABORTED` ("Message stalled"). Além do orçamento por peer, a remontagem somada de todos os peers do processo tem um teto de 4 × `maxMessageSize`: acima dele, só a mensagem mais antiga de cada peer recebe crédito.
  - No Node, o temporário de `saveTo(caminho)` é criado com permissão `0600` e sem seguir symlinks; o arquivo final fica com as permissões do arquivo que ele substitui (ou as padrão do processo).
  - Se o tracker informar `min interval`, os anúncios extras do Peerlink (backoff sem peers, sonda, `requestMorePeers`) respeitam esse mínimo. O primeiro anúncio de cada conexão nova não espera.

---

## 🧪 Testes e depuração

```bash
npm test         # vitest + verificação dos tipos (tsc), sem rede externa
npm run testweb  # Vite + tracker local (ws://localhost:8000) e abre test/browser.html
```

- **E2E no Node:** os testes com WebRTC real no Node rodam quando o `@roamhq/wrtc` funciona na plataforma. Sem ele, são pulados com o motivo; `PEERLINK_REQUIRE_WRTC=1` faz falhar em vez de pular (útil no CI).
- **Browser:**
  - O `test/browser.html` conecta duas instâncias na mesma página por WebRTC nativo e roda os cenários principais, inclusive sala com `secret`.
  - O resultado aparece como PASS/FAIL e em `window.__PEERLINK_RESULTS__`.
  - Outro tracker: `?tracker=wss://...`. Outra porta para o tracker local: `PEERLINK_TRACKER_PORT`.

**Logs de depuração** (desligados por padrão; nunca registram o conteúdo de mensagens ou arquivos):

```bash
DEBUG=peerlink:* node app.js                 # Node
```

```javascript
localStorage.debug = 'peerlink:*';           // Browser (recarregue a página)
```

Namespaces:
- `peerlink:core`: início, pausa e retomada;
- `peerlink:swarm`: anúncios e ofertas por swarm;
- `peerlink:tracker`;
- `peerlink:dial`: tentativas de `dial()`;
- `peerlink:relay`: conexão com o relay, mensagens descartadas, `connectTo` e modo degradado;
- `peerlink:peer`: conexões, handshake e heartbeat.

Separe por vírgula e use `-` para excluir, ex.: `peerlink:*,-peerlink:tracker`.

---

## 📄 Licença

[MIT](LICENSE)
