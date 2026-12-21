# **Servidor relay — Peerlink**

## **1. O problema**

Hoje o Peerlink só fala por conexões WebRTC, e a sala é **full mesh**: cada peer se conecta a todos os outros. Isso cria três limites:

- **Conexões.** Com `n` pessoas, cada uma mantém `n − 1` conexões WebRTC. Com 500 pessoas são 499 conexões por peer, o que nenhum navegador ou celular aguenta. Na prática, o teto fica perto de 20 a 50 pessoas.
- **Envio para a sala.** Não existe broadcast. Para falar com a sala, o app chama `send(peer, ...)` para cada peer. Quem envia gera `n − 1` cópias e espera `n − 1` confirmações.
- **Tracker.** A sala depende de trackers WebTorrent públicos, que não foram feitos para 500 peers anunciando e trocando ofertas no mesmo infohash.

Uma malha parcial (cada peer ligado a poucos vizinhos, com as mensagens passando de vizinho em vizinho) reduz as conexões para 6 a 8 por peer, mas é complexa: HyParView, PEX, sinalização pela malha e validação em cada salto. Além disso, cada mensagem leva de 3 a 4 saltos e chega por volta de D vezes.

## **2. A solução em uma frase**

Um **servidor relay** em WebSocket: cada peer mantém **uma única conexão** com o servidor, que multiplica as mensagens da sala. O WebRTC fica só para o que precisa de conexão direta: arquivos, streams, voz e vídeo.

```
Hoje (full mesh)                  Com relay
cada um fala com todos            cada um fala só com o servidor

  A───B                              A   B
  │╲ ╱│                               ╲ ╱
  │ ╳ │                             relay
  │╱ ╲│                               ╱ ╲
  C───D                              C   D
                                  (A↔C direto só para arquivo, voz e vídeo)
```

| | Full mesh (hoje) | Malha parcial | Relay |
|---|---|---|---|
| Conexões por peer, com 500 | 499 WebRTC | 6 a 8 WebRTC | **1 WebSocket** |
| Saltos até todos | 1 | 3 a 4 | 1 (passando pelo servidor) |
| Cópias que quem envia gera | 499 | 6 a 8 | **1** |
| Cópias que cada um recebe | 1 | por volta de D | **1** |
| Funciona sem servidor | Sim | Sim | Não (modo degradado opcional, item 8) |
| Complexidade | Baixa | Alta | **Baixa** |

## **3. Relay não é TURN**

Um servidor TURN repassa os pacotes de **uma** conexão WebRTC entre **dois** peers. Ele não reduz o número de conexões: com TURN, o full mesh continua com 499 conexões por peer, só que agora todas passando pelo servidor.

O relay trabalha na camada de aplicação e faz **fan-out**: recebe uma mensagem e entrega uma cópia a cada membro da sala. O TURN continua útil para as conexões WebRTC que sobram (arquivos, voz e vídeo) em redes com NAT restritivo.

## **4. O que passa por onde**

| Tráfego | Caminho | Por quê |
|---|---|---|
| Mensagens para a sala (chat, log, presença, digitação) | Relay, `broadcast` | Uma conexão só e uma cópia por envio |
| Mensagens para um canal ou grupo menor | Relay, `broadcast` com `topic` | Não chega a quem não assinou o tópico |
| Mensagem pequena para um peer específico | Relay, `sendTo` | Não exige conexão WebRTC aberta |
| Sinalização WebRTC (oferta e resposta) | Relay, interno | Substitui o tracker em `connectTo` |
| Arquivos, streams, voz e vídeo | WebRTC direto, aberto com `connectTo` | Volume alto; o servidor não deve carregar esse tráfego |

## **5. Protocolo com o servidor**

Um frame WebSocket por mensagem, em dois formatos:

- **Controle** (`join`, `leave`, `sub`, `unsub`, `ping`, `pong`, `erro`): JSON em frame de texto. São raros e pequenos.
- **Conteúdo** (`pub`, `to`, `signal`): frame binário. Assim cada cópia do fan-out não paga os 33% a mais do base64.

Os nomes são sugestões.

### **5.1 Entrar e sair**

```js
// cliente → servidor
{ type: 'join', v: 1, room: '<hash da sala, 40 hex>', peerId: '<40 hex>', token: '<segredo da sessão>', presence: true }

// servidor → cliente
{ type: 'joined', v: 1, peerId: '<40 hex>', limits: { pub: [20, 50], ... }, now: 1766289600000 }

// cliente → servidor
{ type: 'leave' }
```

- `v` é a versão do protocolo. Se o servidor não fala essa versão, responde `versao` e fecha o socket.
- `room` é um hash, nunca o `identifier`. Com `secret`, ele também depende do segredo (item 6.1).
- `token` protege o peerId (item 6.4).
- `presence` é opcional: pede a lista da sala e os avisos de entrada e saída (item 5.6). Sem ele, nada disso é enviado.
- `limits` são os limites de conteúdo do socket, `[por segundo, rajada]` (item 6.5). O cliente espaça os envios por eles.
- `now` é a hora do servidor (ms desde 1970). O cliente a compara com a dele, descontando metade da ida e volta do `join`: com o relógio local errado em mais que a janela contra repetição (`relay.replayWindow`, item 6.2), os outros descartariam tudo o que ele manda, e ele tudo o que recebe. Opcional: um servidor antigo não manda, e nada muda.

```js
// cliente → servidor, quando o socket fica calado
{ type: 'ping' }

// servidor → cliente
{ type: 'pong' }
```

O WebSocket do navegador não envia o ping do protocolo nem mostra os pings do servidor. Sem um batimento próprio, o cliente não percebe um socket zumbi (a rede caiu sem o TCP perceber). Por isso, quando nada chega do servidor por 25 s, o cliente manda `ping`; sem nada de volta em 10 s, fecha o socket e reconecta. O servidor responde `pong` mesmo antes do `join`.

### **5.2 Tópicos**

```js
{ type: 'sub',   topics: ['<id do tópico>', ...] }
{ type: 'unsub', topics: ['<id do tópico>', ...] }
```

O tópico vazio (`''`) é a sala inteira, e todo peer o assina ao entrar. Os outros são opcionais, por exemplo um por canal de texto ou de voz. Os ids são hashes, para o servidor não ver o nome dos canais (item 6.1).

### **5.3 Frames de conteúdo**

O primeiro byte é o tipo. PeerIds viajam em 20 bytes, e não em 40 caracteres hex, e tópicos em 16 bytes. O tópico da sala inteira (`''`) são 16 bytes zero.

```
cliente → servidor
  pub     0x01 ‖ topic (16) ‖ data
  to      0x02 ‖ to (20)    ‖ data
  signal  0x03 ‖ to (20)    ‖ data

servidor → cliente
  pub     0x01 ‖ from (20) ‖ topic (16) ‖ data
  to      0x02 ‖ from (20) ‖ data
  signal  0x03 ‖ from (20) ‖ data
```

- **`pub`:** vai para todos que assinam o tópico, menos quem enviou.
- **`to`:** mensagem pequena para um peer específico.
- **`signal`:** oferta ou resposta WebRTC de `connectTo`.

`data` são bytes opacos para o servidor (item 6.2).

Em todos os casos, **o `from` é preenchido pelo servidor** a partir do socket. Um cliente não consegue se passar por outro peerId no servidor.

No `pub`, o servidor monta o frame de saída **uma vez** e envia o mesmo buffer a todos os assinantes.

Um frame binário com tipo desconhecido ou curto demais para o cabeçalho é respondido com `malformado`.

### **5.4 Erros**

```js
{ type: 'erro', motivo: '<motivo>', ref: '<type da mensagem que falhou>', to: '<peerId, se houver>', wait: <ms, só em limite de frequência> }
```

| `motivo` | Quando |
|---|---|
| `peer-em-uso` | O peerId já está ativo com outro `token` |
| `ausente` | O `to` de um `to` ou de um `signal` não está na sala |
| `sem-sala` | `pub`, `sub`, `to` ou `signal` antes de `join` |
| `limite` | O socket passou de um limite (item 6.5) |
| `grande-demais` | A mensagem passou de `maxPayload` |
| `sala-cheia` | A sala atingiu o teto de peers |
| `versao` | O `v` do `join` não é suportado pelo servidor |
| `malformado` | Frame binário com tipo desconhecido ou cabeçalho incompleto |

### **5.5 Ordem e entrega**

- Entre um remetente e um destinatário, as mensagens chegam **na ordem** em que foram enviadas, porque o WebSocket é ordenado.
- **Não há confirmação.** `broadcast` e `sendTo` são "envia e esquece". Quem precisa de garantia recupera o que faltou no app, como o `resumo` do Faladaí.
- O servidor **não guarda nada**. Quem estava desconectado não recebe o que passou nesse intervalo.

### **5.6 Presença (opcional)**

Só para quem mandou `presence: true` no `join`:

```js
// logo depois do joined, e sempre que o servidor não conseguiu entregar uma mudança
{ type: 'presence', full: true, peers: ['<peerId>', ...] }

// depois, as mudanças
{ type: 'presence', in: ['<peerId>', ...], out: ['<peerId>', ...] }
```

- As mudanças são agrupadas por 250 ms. Quando o servidor reinicia e a sala inteira volta, cada um recebe poucas mensagens grandes, e não uma por peer.
- Quem cai e volta dentro desse tempo não aparece como saída.
- Uma mensagem de um peer pode chegar antes do aviso de que ele entrou.
- O peerId é declarado. Saber **quem** é a pessoa continua com o app.
- O servidor já via quem está na sala (item 6.6). Com a presença, isso também chega a todos que conhecem o `room`.

## **6. Segurança**

### **6.1 Sala e tópicos sem nomes legíveis**

Como já acontece com o infohash no tracker (`start()` em `src/core/Peerlink.js`):

```
room  = secret ? HMAC-SHA256(secret, 'peerlink-relay|' + identifier)[0..40]
               : SHA-1('peerlink-relay|' + identifier)
topic = secret ? HMAC-SHA256(secret, 'peerlink-topic|' + nome)[0..32]
               : SHA-256('peerlink-topic|' + nome)[0..32]
```

O prefixo `peerlink-relay|` impede que o servidor relay e o tracker vejam o mesmo hash da mesma sala.

### **6.2 Conteúdo cifrado com o `secret`**

Com `secret`, todo `data` (de `pub`, `to` e `signal`) vai cifrado:

```
chave   = HKDF-SHA256(secret, info: 'peerlink-relay-key|' + identifier)
data    = nonce (12) ‖ AES-256-GCM(chave, nonce, texto, AAD = room ‖ tipo)
texto   = from (20) ‖ ts (8, ms) ‖ topic (16) ‖ formato (1) ‖ payload
```

- `tipo` é o primeiro byte do frame (`pub`, `to` ou `signal`). Como ele entra no AAD, o servidor não consegue transformar um `to` num `signal` nem o contrário.
- `formato` diz como ler o `payload`: `0` texto UTF-8, `1` JSON e `2` bytes, os mesmos códigos de `send`.
- Em `to` e `signal`, o `topic` de dentro são 16 bytes zero.

Quem recebe:

1. decifra; se a autenticação do GCM falhar, descarta;
2. confere que o `from` de dentro é igual ao `from` que o servidor informou e, no `pub`, que o `topic` de dentro é igual ao do cabeçalho;
3. confere que o `ts` está dentro da janela (±60 s);
4. calcula `sha256(data)` e descarta se já viu esse hash (cache de 180 s).

O resultado:

- **O servidor não lê** o conteúdo nem o nome dos tópicos.
- **O servidor não forja** mensagens, porque não tem a chave.
- **O servidor não repete** mensagens antigas: o passo 4 pega o replay dentro da janela, e o passo 3 pega o que está fora dela.
- **O servidor não troca** o remetente, o tópico nem o tipo da mensagem, por causa do passo 2 e do AAD.

Sem `secret`, o `data` é o próprio `texto`, sem cifra, como uma sala aberta no tracker hoje. Isso serve para testes e apps públicos.

**O limite dessa proteção:** o `secret` prova que o remetente **conhece o segredo**, não **quem ele é**. O peerId continua sendo declarado. A identidade do autor é assunto do app, como o envelope Ed25519 do Faladaí.

### **6.3 Sinalização**

O `signal` vai cifrado como no item 6.2. Mesmo sem `secret`, o servidor não consegue se colocar no meio de uma conexão: com `secret`, o HMAC do handshake amarra a conexão às fingerprints DTLS, e uma oferta adulterada falha com `AUTH_FAILED`. O pior que um servidor malicioso consegue é **descartar** sinalização.

### **6.4 Posse do peerId**

Sem proteção, quem entra com o peerId de outra pessoa passa a receber as mensagens e a sinalização endereçadas a ela.

1. No primeiro `join`, o servidor guarda `sha256(token)` junto do peerId.
2. Um `join` com o mesmo peerId e o **mesmo** token substitui o socket antigo. Isso é a reconexão, que não precisa esperar o heartbeat derrubar o socket anterior.
3. Um `join` com o mesmo peerId e **outro** token, com o socket antigo aberto, é recusado com `peer-em-uso`.
4. Quando o socket fecha, o peerId fica livre.

O `token` são 32 bytes aleatórios gerados pelo Peerlink ao criar a instância. Não é uma credencial do usuário.

### **6.5 Limites por socket**

| Limite | Valor inicial |
|---|---|
| `maxPayload` | 16 KB |
| Salas por socket | 1 |
| Tópicos por socket | 64 |
| `join` | 5 por minuto |
| `pub` | 20 por segundo, com rajada de 50 |
| `to` | 20 por segundo |
| `signal` | 2 por segundo, com rajada de 40 (quem entra numa voz manda uma oferta por participante) |
| Bytes recebidos (`pub`, `to`, `signal`) | 64 KiB por segundo, com rajada de 256 KiB |
| Fan-out (bytes × destinatários) | 1 MiB por segundo, com rajada de 8 MiB |
| Tempo sem sala | 30 s (fecha com `4010`) |
| `sub`, `unsub`, `leave` e `ping` | 10 por segundo, com rajada de 20 |
| Peers por sala | 2.000 |

Quem passa do limite recebe `limite`, e a mensagem é descartada. Se insistir, o socket é fechado com o código `4008`: são tolerados 20 excessos seguidos, e a tolerância se recupera em 2 por segundo. Quem só passa um pouco do ritmo de vez em quando perde mensagens, mas não é desconectado.

O erro leva `wait`, o tempo até caber. O cliente conhece os limites pelo `joined` e espaça os envios com folga (80% da rajada e 90% do ritmo), então só esbarra neles quando a rede atrasa e junta mensagens. Uma sinalização recusada é reenviada até 3 vezes.

Reconectar zeraria os limites por socket, por isso há também os limites por conexão:

| Limite | Valor inicial |
|---|---|
| Conexões abertas no total (também é o teto de salas) | 5.000 (HTTP 503) |
| Conexões abertas por IP | 200 (HTTP 429) |
| Conexões novas por IP | 2 por segundo, com rajada de 200 (HTTP 429) |

O IPv6 é contado por `/64`. Atrás de um proxy, todos chegam com o IP dele: liste-o em `trustedProxies`, e o IP do cliente vem do cabeçalho `ipHeader`. O cabeçalho só vale vindo desses endereços, porque qualquer um pode inventá-lo.

### **6.6 O que o servidor ainda vê e ainda pode fazer**

| O servidor... | Consequência | Defesa |
|---|---|---|
| vê quem está na sala, quando entra e sai | Metadados de presença | Hash da sala; nenhum nome legível |
| vê tamanho, horário e tópico de cada mensagem | Metadados de tráfego | Tópicos em hash; preenchimento (opcional, depois) |
| vê quem sinaliza para quem | Sabe quem abre conexão direta com quem | Nenhuma, além de não usar `connectTo` |
| pode descartar mensagens de alguém | Censura seletiva | Recuperação no app (`resumo`) por um caminho direto (item 9) |
| pode cair | A sala perde o broadcast | Modo degradado (item 8) |

## **7. Mudanças na API do Peerlink**

Tudo é **opcional e aditivo**. Sem a opção `relay`, o Peerlink se comporta exatamente como hoje.

### **7.1 Nova opção**

```js
const pl = new Peerlink({
  identifier, secret, trackers,
  relay: {
    urls: ['wss://relay.exemplo.com'], // em ordem; usa uma por vez e passa à próxima se falhar
    fallback: 'none',                  // 'none' (padrão) ou 'room', só para salas pequenas (item 8)
    acceptConnections: true,           // aceita connectTo de outros peers
    maxMessageSize: 15 * 1024,         // maior payload de broadcast/sendTo
    replayWindow: 60_000,              // janela do ts (item 6.2)
    seenTtl: 180_000,                  // cache de hashes vistos
    reconnect: { min: 1000, max: 30000 },
  },
});
```

| Opção | Padrão | Descrição |
|---|---|---|
| `relay.urls` | — | URLs WebSocket do relay. Sem elas, o relay fica desligado. Uma tentativa que falha (sem conexão, sem `joined` em 10 s ou `versao`) passa para a próxima URL. Uma recusa passageira (`peer-em-uso`, `sala-cheia`) e a queda de uma sessão que funcionava tentam de novo a mesma URL. |
| `relay.fallback` | `'none'` | O que fazer quando nenhum relay responde (item 8). `'room'` só para apps de salas pequenas. |
| `relay.acceptConnections` | `true` | Responde às ofertas de `connectTo` vindas do relay. |
| `relay.presence` | `false` | Pede a lista da sala (item 5.6): `relayPeers`, `relayjoin` e `relayleave`. |
| `relay.maxMessageSize` | 15 KiB | Payload máximo de `broadcast` e `sendTo`. O resto dos 16 KB do servidor fica para o cabeçalho do frame, o nonce, a tag do GCM e os campos de `texto` (item 6.2). Acima: `TOO_LARGE`. |
| `relay.replayWindow` | `60000` | Janela aceita para o `ts` das mensagens. |
| `relay.seenTtl` | `180000` | Validade do cache de hashes; deve ser maior que 2 × `replayWindow`. |
| `relay.reconnect` | `{ min: 1000, max: 30000 }` | Backoff de reconexão, **com sorteio desde a primeira tentativa**: a primeira espera um tempo sorteado entre 0 e `min`, e as seguintes sorteiam entre `min` e um teto que dobra até `max`. Sem o sorteio na primeira tentativa, um servidor que reinicia recebe todos os `join` da sala no mesmo instante. |

No Node 18 a 21, que não têm `WebSocket` global, o Peerlink carrega o pacote `ws` no `start()`. A opção `WebSocket` permite passar outra implementação.

### **7.2 Novos métodos**

| Método | Retorno | Descrição |
|---|---|---|
| `broadcast(data, { topic? })` | `Promise<void>` | Envia para a sala ou para um tópico. Resolve quando sai para o servidor, não quando chega. Sem relay, usa o modo degradado se `fallback` for `'room'`; senão, rejeita com `RELAY_FAILED` (item 8). |
| `sendTo(peerId, data)` | `Promise<void>` | Mensagem pequena para um peer, pelo relay. **Resolve no envio**, sem confirmação, como o `broadcast`. Se o peer não está na sala, o servidor responde `ausente` e o Peerlink avisa depois por `relaywarning` com código `UNREACHABLE` e `err.peerId`. |
| `subscribe(topic)` / `unsubscribe(topic)` | `void` | Assina ou deixa um tópico, pelo nome (até 64). Pode ser chamado antes do `start()`. Persiste entre quedas, `pause`/`resume` e troca de sala: o Peerlink reenvia os tópicos a cada `joined`. |
| `connectTo(peerId, { timeout?, signal? })` | `Promise<PeerHandle>` | Abre uma conexão WebRTC com um peer específico, sinalizada pelo relay. Se já houver conexão viva com ele, de qualquer origem, resolve com ela. Chamadas para o mesmo peer compartilham a tentativa. O handle chega também por `peerconnect`, dos dois lados, com `source: 'relay'`. Rejeita com `TIMEOUT` (padrão 30 s), `ABORTED`, `UNREACHABLE` (peer fora da sala), `REJECTED` (o peer não aceita conexões), `AUTH_FAILED`, `PEER_CLOSED` ou `RELAY_FAILED`. |
| `relayConnected` | `boolean` | `true` enquanto há um relay conectado e na sala. |

`data` aceita o mesmo que `send`: string, `Uint8Array` ou JSON.

**Ordem.** Cifrar, decifrar e calcular o hash são assíncronos. Para que duas mensagens seguidas não saiam nem cheguem fora de ordem, o envio e a recepção passam cada um por uma fila serial. A ordem vale entre um remetente e um destinatário, somando `broadcast` e `sendTo` (item 5.5).

**`connectTo` simultâneo.** Se A e B chamam `connectTo` um para o outro ao mesmo tempo, cada um recebe a oferta do outro enquanto a sua ainda está pendente. Sem uma regra, nascem duas conexões. Fica a oferta de quem tem o **menor peerId**: o outro descarta a própria oferta e responde à que recebeu, e as duas promessas resolvem com o mesmo `PeerHandle`.

**Sinalização do `connectTo`.** A oferta e a resposta vão em frames `signal`, cifradas e conferidas como as mensagens (remetente, janela de tempo e duplicata), sem trickle, como no tracker: uma oferta e uma resposta, com os candidatos ICE dentro. O payload é JSON:

```js
{ k: 'offer',  sid, sdp }   // quem chama connectTo → alvo
{ k: 'answer', sid, sdp }   // alvo → quem chamou
{ k: 'reject', sid }        // alvo com acceptConnections: false, ou sem vaga
```

`sid` identifica a tentativa (8 bytes em hex): a resposta só vale para a oferta atual. Depois de conectar, o handshake é o de sempre (HELLO e, com `secret`, a prova HMAC amarrada às fingerprints DTLS), com uma regra a mais: **o id declarado no HELLO tem de ser o peer que o servidor informou**. Se não for, a conexão fecha com `auth`.

**Limite de entrada.** Cada oferta recebida abre um `RTCPeerConnection`. Para que alguém da sala não faça um peer abrir conexões sem fim, há no máximo 32 conexões do relay no handshake ao mesmo tempo; acima disso, as ofertas novas recebem `reject`. O limite de `signal` por socket no servidor (item 6.5) completa a defesa.

### **7.3 Novos eventos**

| Evento | Argumentos | Quando |
|---|---|---|
| `broadcast` | `msg` | Mensagem da sala ou de um tópico assinado. `msg = { from, topic, data, id }`, em que `id` é o hash calculado por quem recebe. |
| `direct` | `msg` | Mensagem de `sendTo` endereçada a nós. `msg = { from, data, id }`. |
| `relayconnect` | `url` | Entrou na sala do relay, inclusive depois de uma queda. |
| `relaydisconnect` | `url` | O relay caiu ou a instância saiu da sala. A reconexão é automática. |
| `relaywarning` | `err` | Falha recuperável do relay (`RELAY_FAILED`), ou `UNREACHABLE` quando um `sendTo` era para um peer fora da sala (`err.peerId`). |
| `relayjoin`, `relayleave` | `peerId` | Com `relay.presence`: um peer entrou ou saiu. Numa queda nossa, só vem `relaydisconnect`. |

As mensagens que falham na decifração, no `from`, no tópico, na janela ou na deduplicação são descartadas sem evento. A deduplicação usa o tipo do frame junto do hash. O cache não é limpo em `pause` nem na troca de sala, para que um replay não passe logo depois de voltar. No modo de depuração, elas aparecem no log.

### **7.4 Mudanças no que já existe**

| Item | Hoje | Com relay |
|---|---|---|
| `start()` | Entra na sala do tracker e conecta a todos | Entra na sala do relay. O tracker **não é usado** enquanto o relay está de pé, e ninguém conecta a todos. |
| `pause()` / `resume()` | Sai e volta à sala do tracker | Também sai e volta à sala do relay |
| `setIdentifier(id)` | Troca a sala no tracker | Também troca a sala no relay (e a chave do item 6.2) |
| `reconnect()` | Reconecta trackers caídos | Também reconecta o relay, zerando o backoff |
| `requestMorePeers()` | Anuncia com ofertas | Sem efeito com o relay de pé ou com `fallback: 'none'`; no modo degradado, igual a hoje |
| `destroy()` | Fecha peers e tracker | Também fecha o relay |
| `peers` | Todos os peers da sala | Só as conexões WebRTC abertas (`connectTo`, `listen`, `dial`, modo degradado). **Não é a lista da sala.** |
| `PeerHandle.source` | `'room' \| 'listen' \| 'dial'` | Ganha `'relay'` |
| `PeerlinkErrorCode` | — | Ganha `RELAY_FAILED` e `UNREACHABLE` (este só em `relaywarning`) |
| `send`, `sendFile`, `createStream`, `sendMedia` | Por `PeerHandle` | Iguais. Funcionam sobre o handle de `connectTo`. |
| `listen()` / `dial()` | Pelo tracker | Iguais, sem mudança |

**Atenção ao `peers`.** É a única mudança de comportamento que **não dá erro**. Um app que hoje percorre `peers` para falar com a sala, ao ligar o `relay`, passa a falar só com as conexões WebRTC abertas, sem nenhum aviso. Por isso:

- a mudança vai em destaque no changelog e no JSDoc de `peers` em `types/`;
- no modo de depuração (`peerlink:core`), a primeira entrada na sala do relay registra um aviso que aponta para `broadcast` (detectar o acesso a `peers` não é possível: o próprio Peerlink lê o mapa o tempo todo);
- a lista da sala, com `relay.presence`, está em `relayPeers` (item 5.6).

### **7.5 Tipos**

```ts
export interface RelayOptions {
  urls: string[];
  fallback?: 'room' | 'none';
  acceptConnections?: boolean;
  maxMessageSize?: number;
  replayWindow?: number;
  seenTtl?: number;
  reconnect?: { min?: number; max?: number };
}

export interface RelayMessage<T = any> {
  /** peerId de quem enviou (declarado; com secret, conferido contra o servidor). */
  from: string;
  /** Nome do tópico ('' para a sala inteira). Ausente em 'direct'. */
  topic?: string;
  data: T;
  /** sha256 do conteúdo recebido, em hex. */
  id: string;
}

// PeerlinkOptions
relay?: RelayOptions;

// PeerlinkEvents
broadcast: [msg: RelayMessage];
direct: [msg: RelayMessage];
relayconnect: [url: string];
relaydisconnect: [url: string];
relaywarning: [err: PeerlinkError];

// Peerlink
readonly relayConnected: boolean;
broadcast(data: MessagePayload, opts?: { topic?: string }): Promise<void>;
sendTo(peerId: string, data: MessagePayload): Promise<void>;
subscribe(topic: string): void;
unsubscribe(topic: string): void;
connectTo(peerId: string, opts?: { timeout?: number; signal?: AbortSignal }): Promise<PeerHandle>;
```

### **7.6 Exemplo**

```js
const pl = new Peerlink({
  identifier: 'meu-app/sala-1',
  secret,
  relay: { urls: ['wss://relay.exemplo.com'] },
});

pl.on('broadcast', ({ from, topic, data }) => mostrar(from, data));
pl.on('direct', ({ from, data }) => tratarPedido(from, data));
pl.on('file', (peer, offer) => offer.accept());

await pl.start();
pl.subscribe('canal:geral');

await pl.broadcast({ texto: 'oi, sala' });
await pl.broadcast({ digitando: true }, { topic: 'canal:geral' });

const peer = await pl.connectTo(outroPeerId);   // WebRTC direto, sinalizado pelo relay
pl.sendFile(peer, arquivo);
```

## **8. Sem servidor: modo degradado**

Quando nenhuma URL do relay responde, o comportamento depende de `relay.fallback`.

O padrão é `'none'`, por causa do efeito em massa. Quando o relay cai, ele cai para a sala inteira de uma vez. Se todos fossem para o tracker, cada peer anunciaria com até 5 ofertas, e cada oferta é um `RTCPeerConnection` com coleta ICE completa, que vive até 50 s (`MAX_OFFERS` em `src/core/swarm.js`). Numa sala de 500 seriam até 2.500 ofertas ao mesmo tempo contra trackers públicos, para no fim cada peer alcançar só os poucos com quem conseguiu conectar.

**`'none'` (padrão):** o Peerlink só tenta reconectar ao relay. `broadcast` rejeita com `RELAY_FAILED`.

**`'room'`:** só para apps cujas salas são pequenas o bastante para o full mesh (por exemplo, até 20 a 30 pessoas). O Peerlink não sabe o tamanho da sala com o relay, então a escolha é do app.

1. Depois de uma queda, ou quando o relay não responde já no `start()`, o Peerlink espera um tempo **sorteado entre 5 e 15 s**. O mínimo evita oscilar por uma piscada de rede, e o sorteio espalha a entrada da sala no tracker. Se o relay voltar durante a espera, nada muda. `pause()` cancela a espera.
2. Entra na sala do tracker, como hoje, respeitando `targetPeers`.
3. `broadcast` passa a enviar a mensagem a cada peer WebRTC conectado da sala (conexões do tracker e de `connectTo`), no mesmo formato cifrado. Quem recebe passa pela mesma conferência do relay, inclusive a deduplicação: a mesma mensagem que chega pelo relay e por uma conexão é entregue uma vez.
4. `sendTo` usa a conexão WebRTC com aquele peer, se houver. Se não houver, rejeita com `UNREACHABLE`.
5. `connectTo` só resolve se já existe conexão com o peer; senão, rejeita com `RELAY_FAILED`.
6. Quando o relay volta, o Peerlink sai do tracker e o `broadcast` volta a passar pelo servidor. Depois de 30 s, as conexões **do tracker** sem transferência ativa são fechadas (motivo `local`). As que ainda transferem algo (mensagem de vários frames, arquivo, stream ou mídia) ficam até terminar. As conexões de `connectTo` não são tocadas.
7. `setIdentifier()` durante o modo degradado leva o tracker para a sala nova.

Antes de o modo degradado entrar, durante a espera, `broadcast` e `sendTo` rejeitam com `RELAY_FAILED`, como com `'none'`.

**Frame `RELAY`.** Pela conexão WebRTC, a mensagem vai num frame novo do protocolo do Peerlink (`RELAY`, tipo `0x60`), que leva exatamente o frame que o servidor entregaria: `tipo ‖ from ‖ topic ‖ data`. Quem recebe confere que o `from` é o id da própria conexão, já provado no HELLO; `signal` nunca passa por aí. O frame entrou na **versão 4 do protocolo de frames**: só é enviado a peers que negociaram a v4, e um peer da v3 continua conversando normalmente, só não recebe o `broadcast` degradado.

Numa sala de 500, o modo degradado só alcançaria os peers diretamente conectados, e por isso não é o padrão. Para cobrir uma sala grande sem servidor, seria preciso uma malha parcial, que foi avaliada e deixada de lado por enquanto. Ela poderia entrar depois como uma terceira opção de `fallback`, sem mudar a API pública.

## **9. Como o Faladaí usaria**

| Necessidade do Faladaí | Como fica |
|---|---|
| Entradas do log (mensagens, cargos, canais, moderação) | `broadcast` na sala. Continuam assinadas em Ed25519 e deduplicadas pelo log. |
| `resumo` / `entradas` | `sendTo` com um membro sorteado entre os que estão online. Lotes grandes vão por `connectTo` + `send`. |
| Presença | `broadcast` com heartbeat assinado a cada ~60 s. Com 500 pessoas, ~8 eventos/s no servidor. |
| Digitando | `broadcast` no tópico do canal |
| Estado de voz, `voz-expulsar`, `som` | `broadcast` no tópico do canal de voz |
| Voz e vídeo | `connectTo` entre quem está no canal + `sendMedia`, em mesh pequena (6 a 8 pessoas) |
| Anexos | Pergunta por `broadcast`, quem tem responde por `sendTo`, e a transferência vai por `connectTo` + `sendFile` |
| Prova de identidade | Cada evento já vem assinado pelo autor. A prova amarrada ao DTLS continua nas conexões de `connectTo`. |

**Pendentes e banidos.** O `secret` da sala é conhecido de todos que entram, inclusive pendentes, e quem foi banido continua sabendo o segredo. O relay entrega a todos que conhecem o `room`, e o Peerlink não sabe quem é membro. Por isso:

- o conteúdo restrito a membros deve ir **cifrado pelo Faladaí** com uma **chave de membros**, distribuída pelo log e que pendentes não recebem;
- essa chave deve ser **trocada a cada banimento**;
- os tópicos que só membros devem assinar usam nomes derivados da chave de membros.

A alternativa é o servidor verificar quem é membro antes do `join`, o que faz o servidor conhecer as regras do app (item 14).

**Recuperação.** O `resumo` por `sendTo` passa pelo servidor. Se o servidor censurar alguém de forma seletiva, o `resumo` também é censurado. Para fechar essa porta, o Faladaí pode fazer de vez em quando um `resumo` por `connectTo`, por um caminho que o servidor só sinaliza e não controla depois de aberto.

## **10. Mudanças em `servidor/server.js`**

| Hoje | Passa a ser |
|---|---|
| `join { groupId, peerId }` | `join { room, peerId, token }`, com posse do peerId (item 6.4) |
| Responde `room_state` com todos os peerIds | Responde `joined`, sem lista |
| `peer_join` / `peer_leave` para todo o grupo | Removidos |
| `msg` para todo o grupo | `pub` com `topic`, só para quem assina |
| Tudo em JSON | Controle em JSON; `pub`, `to` e `signal` em frames binários (item 5.3) |
| — | Versão do protocolo no `join` |
| — | Responde `ping` com `pong` |
| — | `sub` / `unsub` com `Map<room, Map<topic, Set<ws>>>` |
| — | `to` e `signal` direcionados |
| `from` vem do socket | Igual (já está certo) |
| Sem limite de frequência | Limites por socket (item 6.5) |
| `perMessageDeflate` com `threshold: 1024` | Desligado (item 11) |
| Envia sem olhar a fila | Backpressure por `bufferedAmount` (item 11) |
| Falhas silenciosas | `erro { motivo }` |

O heartbeat por `ping`, o `maxPayload` de 16 KB e a limpeza de salas vazias continuam como estão.

**Como ficou.** A lógica está em `servidor/relay.js` (`createRelayServer`, só depende de `ws`, sem importar a lib), e `servidor/server.js` é o ponto de entrada:

```sh
cd servidor && npm install && npm start
```

| Variável | Padrão | Descrição |
|---|---|---|
| `PORT` | `9001` | Porta |
| `HOST` | todas | Interface |
| `MAX_PEERS_PER_ROOM` | `2000` | Teto de peers por sala |
| `MAX_CONNECTIONS_PER_IP` | `200` | Conexões abertas por IP (`0` desliga) |
| `TRUSTED_PROXIES` | nenhum | IPs ou CIDRs dos proxies na frente, separados por vírgula |
| `IP_HEADER` | `x-forwarded-for` | Cabeçalho com o IP do cliente, aceito só desses proxies |
| `ALLOWED_ORIGINS` | todas | Origens de navegador aceitas, separadas por vírgula. Clientes sem `Origin` (Node) passam sempre |
| `STATS_INTERVAL` | `60` | Segundos entre linhas de estatística no log (`0` desliga) |

- O TLS (`wss://`) fica no proxy ou, em código, num `https.Server` passado em `server`.
- No `SIGTERM`, o servidor fecha os sockets com `1001`, e os clientes reconectam com a espera sorteada.
- Códigos de fechamento: `4001` versão, `4002` substituído por uma reconexão com o mesmo token, `4008` insistiu no limite, `4009` lento demais, `4010` sem sala por 30 s, `1009` frame acima de 16 KB.

## **11. Implementação e carga**

### **11.1 Biblioteca**

O servidor usa `ws`. O uWebSockets.js não tem binário para Windows arm64, a máquina de desenvolvimento atual. Para salas de 500, o `ws` sobra:

- 500 sockets abertos são pouco para um processo Node;
- uma sala cheia gera por volta de 5 mil envios por segundo depois do fan-out (presença, chat e digitação), e o `ws` faz dezenas de milhares por núcleo;
- a banda de saída fica entre 1 e 2 MB/s por sala cheia.

O gargalo em escala é a **banda**, porque cada evento vira `n` cópias, e não a biblioteca. Se um dia for preciso o uWS (milhares de salas num processo), basta isolar `send`, `publish` e `subscribe` numa camada fina e trocar a implementação em produção, no Linux, onde há binários.

### **11.2 Regras do fan-out**

1. **Montar o frame uma vez** por mensagem, e não uma vez por destinatário, e enviar o mesmo buffer a todos. O `broadcastGrupo` atual já faz isso com o JSON.
2. **Desligar o `perMessageDeflate`.** O `ws` comprime cada envio separadamente para cada socket, ou seja, uma mensagem para 500 pessoas significa 500 compressões. Com o payload cifrado, a compressão também não ganha nada.
3. **Backpressure.** Antes de enviar, olhar `ws.bufferedAmount`:
   - acima de 256 KB, descartar mensagens para esse socket (o app recupera pelo `resumo`);
   - se a fila não baixar de 256 KB em 10 s, ou passar de 1 MB, fechar o socket (código `4009`).
   Sem isso, um celular lento acumula fila e consome a memória do servidor. O critério de fechamento é o tempo: como o servidor para de enviar acima de 256 KB, a fila quase nunca chega a 1 MB, e um socket travado ficaria pendurado para sempre só recebendo descartes. Um leitor que fica lento por um momento e esvazia a fila continua conectado.
4. **Escopo.** Digitação e eventos de voz vão para tópicos, e não para a sala inteira.

## **12. Valores iniciais (a validar)**

| Parâmetro | Valor inicial |
|---|---|
| Payload do servidor (`maxPayload`) | 16 KB |
| Payload útil de `broadcast` / `sendTo` | 15 KiB |
| Janela do `ts` | ±60 s |
| Cache de hashes vistos | 180 s |
| Heartbeat do servidor | ping a cada 30 s, queda em ~60 s |
| Batimento do cliente | `ping` depois de 25 s calado; sem resposta em 10 s, reconecta |
| Prazo para o `joined` | 10 s por tentativa |
| Modo degradado | Desligado (`fallback: 'none'`) |
| Espera antes do modo degradado, com `'room'` | 5 a 15 s, sorteado |
| Fechamento das conexões da sala depois que o relay volta | 30 s |
| Backpressure: descartar / fechar | 256 KB / 1 MB |
| Reconexão | Primeira em 0 a 1 s, sorteada; depois de 1 s a 30 s, com sorteio |

## **13. Testes**

- **Servidor em memória** no mesmo processo dos testes, como já se faz com o tracker. Ele cobre `join` (com versão errada), posse do peerId, tópicos, `to`, `signal`, frames binários malformados, limites e backpressure.
- **Cifra:** mensagem adulterada, `from` trocado, tópico trocado, `to` transformado em `signal`, replay dentro e fora da janela, sala ou chave errada.
- **API:** `broadcast` com e sem tópico, `sendTo` para peer ausente, `connectTo` com e sem `acceptConnections`, `connectTo` simultâneo dos dois lados (uma conexão só), `pause`/`resume`, `setIdentifier`.
- **Modo degradado:** com `'none'`, o relay cai e o tracker não é usado. Com `'room'`, o relay cai no meio da sessão, a sala passa para o tracker depois da espera sorteada, o relay volta e as conexões da sala são fechadas.
- **Reconexão em massa:** o servidor reinicia com a sala cheia, e os `join` chegam espalhados no tempo, e não todos no mesmo instante.
- **Carga:** 500 clientes simulados numa sala, medindo CPU, memória e latência p95 do fan-out (`cd servidor && npm run carga`).

Os testes de protocolo (`test/relay-server.test.js`) rodam contra o servidor de teste e contra `servidor/relay.js`. Os limites, o backpressure, as origens e a lib de verdade contra o servidor de produção ficam em `test/relay-production.test.js`.

**Resultado da carga** (500 clientes numa sala, servidor e clientes na mesma máquina de 8 núcleos arm64 com Windows, servidor num processo à parte):

| Publicações por segundo na sala | Entregas por segundo | Entregues | p95 | CPU do servidor | Memória do servidor |
|---|---|---|---|---|---|
| 10 (200 B) | 5 mil | 100% | 28 ms | 26% de um núcleo | 66 MB |
| 50 (200 B) | 25 mil | 100% | 25 ms | 91% | 67 MB |
| 100 (200 B) | 33 mil (saturado) | 100% | 8,6 s | 99% | 70 MB |
| 10 (4 KB) | 5 mil | 100% | 33 ms | 34% | 67 MB |
| 30 (4 KB) | 15 mil | 100% | 21 ms | 65% | 67 MB |

- Uma sala cheia no ritmo esperado (item 11.1, cerca de 5 mil entregas por segundo) usa um quarto de um núcleo.
- O teto de um processo fica entre 25 e 33 mil entregas por segundo nesta máquina. O custo é o número de envios, e quase não depende do tamanho da mensagem.
- Na saturação, nada é perdido, mas a latência dispara, porque a fila fica na entrada do servidor, onde o backpressure de saída não age. Para mais salas cheias, rode um processo por núcleo e distribua as salas entre eles pelo hash da sala (a mesma sala precisa cair sempre no mesmo processo).
- Os clientes dividiram a CPU com o servidor (até 77% de um núcleo), então num servidor dedicado os números tendem a ser melhores.

## **14. Perguntas em aberto**

- **Quem opera o servidor?** Um por grupo (o `servidor/` do Faladaí) ou um público compartilhado? O protocolo é o mesmo, muda quem vê os metadados.
- **O servidor deve verificar membros?** Um gancho opcional `autorizar(join)` permitiria ao Faladaí recusar quem não é membro antes de entrar. Reduz a exposição a banidos, mas o servidor passa a conhecer regras do app.
- **Vários relays ao mesmo tempo?** Hoje a proposta usa um por vez, para manter a ordem e evitar duplicatas. Dois em paralelo dariam disponibilidade, mas o mesmo `broadcast` chegaria duas vezes (a deduplicação resolve) e cada servidor só veria parte da sala.
- **Convivência de versões.** Um peer antigo, sem relay, numa sala em que os outros usam relay, só fala com quem estiver no modo degradado. É preciso decidir se ele é tolerado ou se o app exige uma versão mínima.

## **15. Resumo**

- O relay **quebra o limite de conexões**: cada peer mantém **uma** conexão com o servidor, e não `n − 1`.
- Quem envia gera **uma** cópia, e cada um recebe **uma** cópia, em **um** salto.
- O WebRTC fica para **arquivos, streams, voz e vídeo**, aberto sob demanda com `connectTo`, sinalizado pelo relay.
- Com `secret`, o conteúdo e o nome dos tópicos vão **cifrados**: o servidor não lê, não forja e não repete mensagens, e só vê metadados.
- A API muda **só por adição**: a opção `relay`, os métodos `broadcast`, `sendTo`, `subscribe` e `connectTo`, e os eventos `broadcast`, `direct` e `relay*`. Sem `relay`, nada muda.
- Sem o servidor, o padrão é só tentar reconectar. O **modo degradado** no tracker é opcional (`fallback: 'room'`) e serve só para salas pequenas, para não levar a sala inteira ao tracker de uma vez. Uma malha parcial poderia cobrir salas grandes sem servidor no futuro.
- O conteúdo viaja em **frames binários**, sem base64, e o `join` leva a versão do protocolo.
- O servidor continua em `ws`, com cada frame montado uma vez, sem compressão e com backpressure.
