# **Malha parcial com gossip — Faladaí**

## **1. Objetivo**

Permitir salas de até **500 participantes** sem que cada pessoa precise se conectar a todas as outras, sem servidor central e sem cargos especiais.

Hoje a sala é **full mesh**: cada peer se conecta a todos. Com `n` pessoas, cada uma mantém `n − 1` conexões WebRTC, e a sala inteira tem `n·(n − 1)/2` conexões. Com 500 pessoas seriam 499 conexões por peer e quase 125 mil no total, o que é inviável no navegador e ainda mais no celular.

A proposta é que cada peer se conecte a **poucos vizinhos** e que as mensagens **passem de vizinho em vizinho** até chegar a todos.

## **2. A ideia em uma frase**

É como um boato num grupo grande: ninguém conta para todo mundo, cada um conta para alguns amigos, e em poucas rodadas todos já sabem.

```
Full mesh (hoje)                 Malha parcial
cada um fala com todos           cada um fala com poucos; a mensagem "pula"

  A───B                            A───B       E───F
  │╲ ╱│                            │   │╲     ╱│
  │ ╳ │                            │   │ C───D │
  │╱ ╲│                            │   │╱     ╲│
  C───D                            G───H       I───J
```

## **3. Por que funciona**

### **3.1 Poucos saltos**

Se cada peer tem **D vizinhos** escolhidos ao acaso, o número de pessoas alcançadas cresce de forma exponencial a cada salto. Com D = 6:

| Salto | Alcançados (aprox.) |
|---|---|
| 1 | 6 |
| 2 | 30 |
| 3 | 150 |
| 4 | 750 |

Em **3 a 4 saltos** a mensagem cobre uma sala de 500. Se cada salto leva de 50 a 150 ms, a mensagem chega a todos em menos de meio segundo, o que é aceitável para chat.

### **3.2 A malha não se parte**

Um resultado clássico sobre grafos aleatórios: se cada nó tem por volta de **ln(n)** ligações aleatórias, o grafo é conectado com altíssima probabilidade. Para n = 500, ln(500) ≈ 6,2.

Daí vem a meta de **6 a 8 vizinhos** por peer. Com menos, aparecem ilhas. Com mais, cresce o custo sem ganho real.

### **3.3 O grau pode variar por dispositivo**

Ninguém precisa ter exatamente o mesmo número de vizinhos:

| Dispositivo | Vizinhos (ponto de partida) |
|---|---|
| Celular | 3 a 4 |
| Navegador / desktop | 8 a 12 |
| Nó sempre ligado (`src/no` do Faladaí) | 30 a 50+ |

Os peers mais fortes viram "hubs" naturalmente, **sem cargo e sem eleição**. Se um deles cair, a malha continua de pé.

## **4. Como a malha se forma**

### **4.1 Entrada**

O tracker WebTorrent **não devolve uma lista de peers**. Ele só repassa as ofertas WebRTC de quem anuncia para peers aleatórios do mesmo infohash. Quem entra não escolhe com quem conecta, e numa sala grande quase todos que recebem a oferta já estão com a visão ativa cheia.

Por isso, um peer cheio **não recusa** quem chega. Ele segue o `JOIN` do **HyParView**:

1. O novato anuncia no tracker com ofertas, como hoje.
2. Um peer que recebe a oferta **aceita**, mesmo com a visão ativa cheia.
3. Se estava cheio, **derruba um vizinho ao acaso**, que vai para a sua visão passiva. O vizinho derrubado procura outro na própria reserva.
4. O peer repassa um `FORWARDJOIN` aos vizinhos com um TTL curto. Quem o recebe no fim do caminho, ou com vaga, conecta ao novato pela sinalização da malha (item 9). Assim o novato completa o grau sem depender de mais ofertas do tracker.
5. Com cada vizinho, faz a prova de identidade (igual a hoje, amarrada ao DTLS daquela conexão).
6. Sincroniza o log com os vizinhos usando `resumo`/`entradas`.

Um peer que já atingiu a meta **para de ofertar** no tracker (como o `targetPeers` faz hoje), mas continua respondendo às ofertas de quem chega. O limite rígido de conexões só é aplicado depois da troca: o peer aceita o novato e derruba um vizinho, e o total de conexões volta à meta.

### **4.2 Duas listas de peers**

Inspirado no **HyParView**, cada peer guarda duas listas:

- **Visão ativa:** os vizinhos com conexão aberta, de 6 a 8 no total. São eles que recebem e repassam mensagens.
- **Visão passiva:** uma reserva de 20 a 30 peers conhecidos, **sem conexão aberta**. Serve para substituir rapidamente um vizinho que cai.

Como o tracker não entrega peerIds, a visão passiva é alimentada **só pela troca de peers entre vizinhos** (PEX) e pelos vizinhos derrubados na troca do item 4.1. De tempos em tempos, um vizinho manda uma amostra dos peers que conhece.

Para conectar a alguém da reserva é preciso **sinalização pela malha**: a oferta WebRTC chega ao peer escolhido pelos vizinhos, e não pelo tracker. O caminho preferido é o **vizinho que indicou aquele peer** no PEX, porque provavelmente ainda está conectado a ele. Inundar a sala inteira para alcançar uma única pessoa sai caro demais quando isso acontece a cada troca de vizinho.

```
       visão ativa (conectados)      visão passiva (reserva)
  P ── [ A, B, C, D, E, F ]          { G←B, H←D, K←A, ... }   (← quem indicou)
                │
        C caiu ─┘ → escolhe H, manda a oferta por D, conecta
```

### **4.3 Quem conta como vizinho**

- **Membro aceito:** conta para o grau e repassa tudo.
- **Pendente:** conecta a 1 ou 2 membros aceitos, só recebe o que o `acesso.js` do Faladaí permite e **não repassa nada**. Não conta para o grau de ninguém.
- **Banido:** todos derrubam a conexão, como hoje.

Isso impede que pendentes "ocupem" a malha ou sirvam de ponte para conteúdo de membros.

Pendentes não contam para o grau, mas ocupam conexões WebRTC. Cada membro tem um **teto próprio de folhas**, por exemplo 2, separado da visão ativa. Um pendente **não desaloja** membros pela troca do item 4.1: se o membro que recebeu a oferta não tem vaga de folha, ele indica pela malha outro membro com vaga.

## **5. Como uma mensagem se espalha**

### **5.1 Inundação simples (flood)**

A forma mais simples:

1. Quem recebe uma mensagem calcula o id (hash do conteúdo) e confere se já a viu.
2. Se for nova: **valida**, entrega para o app e repassa para todos os vizinhos, exceto quem mandou.
3. Se já viu: descarta.

É simples e muito robusta, porque a mensagem chega por vários caminhos ao mesmo tempo. O custo é que **cada peer recebe a mesma mensagem por volta de D vezes**. Com D = 6 e 500 pessoas, são cerca de 2.500 a 3.000 envios para entregar 500.

Para texto (menos de 1 KB) isso é aceitável: 6 cópias de 1 KB por mensagem, por peer. **A primeira versão usa flood.** O Plumtree só entra se o simulador mostrar que presença e digitação pesam demais, principalmente no celular com dados móveis.

### **5.2 Plumtree: uma árvore dentro da malha (otimização posterior)**

O **Plumtree** reduz as duplicatas para perto de **1 cópia por peer** sem perder a robustez. Cada ligação com um vizinho fica num de dois modos:

- **Eager (completo):** manda a mensagem inteira.
- **Lazy (só aviso):** manda apenas "tenho a mensagem X" (`IHAVE`), em lotes.

Como funciona:

1. No começo, todas as ligações são *eager*, e o comportamento é igual ao flood.
2. Quando um peer recebe uma **duplicata** por uma ligação, responde `PRUNE`: "por aqui, só aviso". A ligação vira *lazy*.
3. Com o tempo, sobra uma **árvore** de ligações *eager* que cobre todos sem repetição. As outras ligações ficam *lazy*, como reserva.
4. Se chega um `IHAVE(X)` e a mensagem X não aparece por outro caminho dentro de um tempo, o peer manda `GRAFT`: "me mande X, e por aqui volte a ser completo". **A árvore se conserta sozinha.**

```
   malha completa               ligações eager (árvore)
   A───B───C                    A───B───C
   │ ╲ │ ╱ │                    │       │
   D───E───F                    D   E───F
                                    (as outras: só IHAVE)
```

O protocolo original mantém uma árvore por remetente, que é a ideal. Uma árvore única para a sala também funciona, com caminhos um pouco mais longos. Essa escolha só precisa ser feita se o Plumtree entrar, e o simulador ajuda a decidir.

## **6. O que trafega e como**

| Tipo | Como se espalha | Observação |
|---|---|---|
| Entradas do log (mensagens, cargos, canais, moderação) | Push imediato pela malha + `resumo` periódico | Já assinadas e com id por hash. **Não passam pela janela de tempo**: podem ser antigas (vindas de uma sincronização) e são deduplicadas pelo próprio log. O `resumo` recupera o que se perdeu. |
| Status (online, ausente, ocupado) | Gossip | Raro. Barato mesmo com 500. |
| Presença (quem está online) | Heartbeat assinado | Cada peer manda "online" a cada ~60 s, válido por ~2 min. Com 500 pessoas, ~8 eventos/s na malha. Ninguém precisa agregar. |
| Digitando | Gossip com validade curta (~6 s) e limite de frequência | 20 pessoas digitando ao mesmo tempo dá poucos eventos por segundo. |
| Estado de voz (entrou, saiu, câmera, mudo) | Gossip | Necessário para mostrar quem está em cada canal. |
| `voz-expulsar`, `som` | Gossip, só para quem está no canal | Assinados. A permissão é conferida em cada salto. |
| Anexos | Pedido direto a quem tem o arquivo | Não passam pela malha (ver item 9). |

O log já é quase todo compatível. Hoje, uma entrada nova chega aos outros pela troca de `resumo` a cada 30 s (`INTERVALO_RESSINC_MS` no `src/net/sala.js` do Faladaí) ou quando é enviada a quem está conectado. Na malha, quem recebe uma entrada nova e válida **repassa de imediato** aos vizinhos. O `resumo` continua como rede de segurança.

## **7. Segurança**

### **7.1 O problema**

Hoje, um evento como `{ t: 'digitando' }` é confiável porque chega **direto do autor**, numa conexão cuja identidade foi provada. Na malha, ele chega **por terceiros**. Sem proteção, um vizinho poderia:

- inventar presença, status ou digitação em nome de outra pessoa;
- forjar um `voz-expulsar` em nome de um admin;
- reenviar um evento antigo (*replay*).

### **7.2 Envelope assinado**

Todo evento efêmero repassado vai num envelope assinado pelo **autor original**:

```js
{
  t: 'ev',
  autor: '<chave pública Ed25519>',
  grupo: '<id do grupo>',
  ts: 1765990000000,                // quando foi criado
  corpo: { t: 'digitando', canal: 'geral' },
  sig: '<assinatura do autor sobre grupo|autor|ts|corpo>'
}
```

O envelope **não tem campo `id`**. O id de deduplicação é o hash do envelope, calculado por quem recebe (ver item 11.3). O TTL viaja fora do envelope, no cabeçalho do Peerlink.

Regras em **cada salto**, antes de repassar:

1. **Já vi este hash?** Descarta. Isso também evita ciclos.
2. **Assinatura confere?** Se não, descarta e penaliza o vizinho.
3. **O autor é membro aceito e tem permissão?** Um `voz-expulsar` só passa se `podeModerar(autor, alvo)` for verdadeiro.
4. **`ts` dentro da janela?** Se for muito antigo ou estiver no futuro, descarta. Isso protege contra replay. Vale só para eventos efêmeros, não para entradas do log.
5. **Dentro do limite de frequência do autor?** Se não, descarta.
6. Decrementa o `ttl` e, se ainda for maior que 0, repassa.

Para a regra 4 funcionar, o cache de hashes já vistos guarda cada um por **pelo menos o tamanho total da janela** (±60 s → 120 s, com folga). Se o hash sair do cache antes de o `ts` sair da janela, um replay passa.

Como **cada peer valida antes de repassar**, um evento falso morre no primeiro salto e não contamina a malha.

O custo é baixo: uma verificação Ed25519 leva microssegundos, e mesmo centenas de eventos por segundo são irrelevantes.

### **7.3 O que os vizinhos ainda veem**

Cada peer vê o conteúdo que repassa, mas isso já acontece hoje, porque todo membro aceito recebe tudo. O que muda é o **metadado**: os vizinhos sabem quais eventos passaram por eles e quando.

## **8. Falhas e churn**

| Situação | O que acontece |
|---|---|
| Um vizinho cai | Sai da visão ativa e outro peer da visão passiva é conectado pela sinalização da malha. |
| Mensagem perdida durante a troca | O próximo `resumo` com o novo vizinho recupera. No Plumtree, o `GRAFT` também recupera. |
| Celular vai para segundo plano | Os vizinhos o perdem e se reorganizam. Ao voltar, ele reconecta e sincroniza. |
| Muitos saem juntos | A visão passiva esvazia. O peer volta a anunciar no tracker **com ofertas** e entra de novo pelo item 4.1. |
| A malha se parte em ilhas | Os anúncios periódicos com ofertas no tracker ligam peers de ilhas diferentes e religam as partes. |

## **9. Sinalização pela malha, voz, vídeo e arquivos**

A malha serve para **eventos pequenos**. Mídia e arquivos continuam em **conexões diretas sob demanda**. Todas elas usam o mesmo recurso: abrir uma conexão com um peer **específico**, com a oferta e a resposta WebRTC trafegando pela malha, e não pelo tracker.

Esse `connectTo(peerId)` **faz parte do núcleo da malha**, não é um extra. Sem ele, a visão passiva não serve para nada e a malha não se conserta (itens 4.1 e 4.2). Roteamento da oferta, em ordem de preferência:

1. Pelo vizinho que indicou o peer no PEX.
2. Por qualquer vizinho que declare estar conectado a ele.
3. Em último caso, inundação com TTL curto.

Usos:

- **Reposição de vizinhos:** conectar a um peer da visão passiva.
- **Voz e vídeo:** os peers de um mesmo canal de voz abrem conexões diretas entre si, em mesh pequena, como hoje. Não é preciso estar no mesmo "pedaço" do tracker. Essa mesh só aguenta uns **6 a 8 participantes por canal**. Canais de voz maiores ficam fora do escopo deste documento.
- **Anexos:** quem quer um arquivo pergunta pela malha quem o tem e abre uma conexão direta temporária com essa pessoa.

## **10. Salas pequenas**

Salas pequenas não ganham nada com uma malha parcial. Pelo contrário, ganham saltos e complexidade.

Não existe um modo separado. **A malha é usada sempre**, e o tamanho da sala decide a forma: com `degree ≥ n − 1`, cada peer conecta a todos, e a malha **é** o full mesh de hoje. Conforme a sala cresce além do grau, ela vira parcial sozinha, sem uma migração de conexões num limite fixo.

O grau padrão em salas pequenas pode ser maior (por exemplo, 30 no desktop) e o simulador ajusta. O flood numa malha completa custa o mesmo que o envio a todos de hoje.

## **11. Divisão de responsabilidades**

A malha é implementada no **Peerlink**. A segurança e as regras ficam no **Faladaí**.

- O Peerlink cuida de **como** os peers se ligam e as mensagens andam. Ele não sabe o que é identidade Ed25519, cargo, membro ou log.
- O Faladaí decide **o que é válido** e **quem pode o quê**.

O Faladaí não pode só validar depois que a mensagem chega. O Peerlink precisa **perguntar ao app antes de repassar e antes de promover um peer**. Senão, a malha espalha conteúdo inválido antes de o app ter chance de barrar. Os pontos de contato abaixo existem para isso.

Os nomes da API são sugestões.

### **11.1 Validar antes de repassar**

O Peerlink só entrega e repassa um broadcast depois que o app aprova:

```js
pl.mesh.validate = async (msg, de) => {
  // Faladaí: assinatura Ed25519, autor aceito, permissão, janela de tempo, limite de frequência
  return true; // false → descarta: não entrega e não repassa
};
```

- A função é **assíncrona**, porque a verificação de assinatura é assíncrona.
- Enquanto a validação está pendente, o id já fica marcado como "em análise", para não validar a mesma mensagem duas vezes quando ela chega por vários vizinhos.
- Sem `validate` definido, o comportamento padrão é aceitar tudo. Isso serve para apps simples e para testes.

### **11.2 O peer só entra na malha depois de admitido**

No Faladaí, a prova de identidade acontece **depois** do `peerconnect`, numa troca de mensagens do próprio app. Para o Peerlink, porém, a conexão já conta assim que abre. Ele precisa de um estado **"conectado, mas não admitido"**:

```js
pl.on('peerconnect', async (peer) => {
  // Faladaí faz a prova de identidade e consulta o estado do grupo
  peer.admit({ relay: true });  // membro aceito: conta para o grau e repassa
  peer.admit({ relay: false }); // pendente: folha, recebe só o que o app mandar direto e não repassa
  peer.close();                 // banido ou prova falhou
});
```

Antes de `admit`:
- o peer **não recebe nem envia** broadcast;
- **não conta** para o grau;
- **não entra** na troca de peers (PEX);
- mensagens diretas (`send`/`reply`) funcionam normalmente, porque a prova de identidade passa por elas.

Um peer não admitido dentro de um prazo configurável é desconectado, para não ocupar vaga.

Peers com `relay: false` ocupam as vagas de folha (item 4.3), com teto próprio (`leaves`).

O app pode **rebaixar ou promover** um peer depois, por exemplo quando um pendente é aceito ou um membro é banido: `peer.admit({ relay: false })` ou `peer.close()`.

### **11.3 O id da mensagem vem do conteúdo**

O id de deduplicação deve ser **o hash do conteúdo, calculado por quem recebe**, nunca um campo que vem na mensagem:

```
id = sha256(payload)
```

Se o id viesse na mensagem, um atacante mandaria primeiro um lixo com o mesmo id de uma mensagem legítima. Todos marcariam o id como "já visto", e a mensagem verdadeira seria descartada em toda a malha.

O TTL viaja **fora** do payload, já que cada salto o altera. Ele não entra no hash e não carrega significado de segurança: só limita o alcance.

O cache de ids vistos tem validade configurável (`seenTtl`), que o app deve deixar maior que a sua janela de replay (item 7.2).

### **11.4 Troca de peers (PEX) filtrável**

Os peerIds do Peerlink não provam identidade. Um peer malicioso pode encher a visão passiva dos outros com peers falsos ou só seus (o ataque *eclipse*). O app recebe um filtro:

```js
pl.mesh.acceptCandidate = (candidato, de) => true; // o app pode recusar ou limitar por quem indicou
```

No Faladaí, o PEX circula **registros assinados**: cada membro assina `{ peerId, chave, ts }` com a sua chave Ed25519 e renova o registro de tempos em tempos. O `acceptCandidate` só aceita registros válidos, recentes e de membros aceitos. Assim, "só aceitar na visão passiva quem prova ser membro" é verificável sem conectar ao candidato. O Peerlink transporta o registro como um dado opaco junto do peerId.

Independentemente do filtro, o Peerlink deve:
- limitar quantos candidatos aceita de um mesmo vizinho;
- misturar candidatos de várias fontes (vizinhos diferentes e peers derrubados) na visão passiva;
- descartar candidatos que falharam ao conectar.

### **11.5 Penalizar quem se comporta mal**

O app avisa e o Peerlink age, com pontuação, fim do repasse ou desconexão:

```js
peer.penalize('assinatura-invalida');
```

O Peerlink também penaliza sozinho o que é genérico: mensagens acima do tamanho, excesso de frequência, TTL inválido e mensagens de controle malformadas.

O limite de frequência genérico é **por conexão** e precisa **crescer com o grau**: um vizinho que é hub repassa muito tráfego legítimo e não pode ser punido por isso. O limite que realmente importa, por **autor**, fica no Faladaí (item 7.2, regra 5).

### **11.6 O que já é seguro no Peerlink, sem o app**

- **Sinalização repassada pela malha:** um vizinho malicioso pode atrasar ou descartar ofertas e respostas WebRTC, mas **não consegue se colocar no meio**. O `secret` amarra o HMAC às fingerprints DTLS, então uma oferta adulterada falha com `AUTH_FAILED`. O pior que ele faz é negar o serviço, e a rota alternativa do item 9 contorna isso.
- **Mensagens de controle do HyParView (`JOIN`, `FORWARDJOIN`, PEX):** têm limite de frequência por vizinho e TTL máximo, para que ninguém use a troca do item 4.1 para derrubar vizinhos em massa.
- **Mensagens de controle do Plumtree (`PRUNE`, `GRAFT`, `IHAVE`), se o Plumtree entrar:** não são assinadas. Um vizinho pode mandar `PRUNE` para virar o único caminho e depois descartar tudo. O próprio Plumtree se defende: os `IHAVE` de outros vizinhos disparam um `GRAFT` e reabrem o caminho. No Faladaí, a troca de `resumo` também recupera o que faltou. Um vizinho também pode mandar `IHAVE` de ids que não existem, só para provocar `GRAFT` inútil. Por isso há um limite de `IHAVE` e de `GRAFT` por vizinho.
- **Limites por conexão:** tamanho, taxa e TTL máximo são regras genéricas, sem precisar saber quem é quem.

### **11.7 Resumo da divisão**

| Peerlink | Faladaí |
|---|---|
| Visão ativa e passiva, `JOIN` com troca de vizinho, PEX, limite de conexões | `validate`: assinatura, autor aceito, permissão, horário, limite de frequência por autor |
| Broadcast por flood (Plumtree depois, se preciso), TTL, id = hash do conteúdo, cache de ids | `admit`: membro aceito repassa, pendente é folha, banido é fechado |
| Só repassa depois de `validate` e só por peers admitidos | `acceptCandidate`: só registros de membros assinados |
| Sinalização pela malha e `connectTo(peerId)`, no núcleo | Envelope assinado dos eventos, escopo de presença e digitação |
| Pontuação e `penalize` por peer; limites genéricos proporcionais ao grau | Recuperação do log por `resumo` |
| Transporte em memória para o simulador e os testes | Testes das próprias regras, com a malha simulada |

### **11.8 Esboço da API**

```js
const pl = new Peerlink({
  identifier, secret, trackers,
  mesh: {
    degree: 8,            // vizinhos ativos (meta; ≥ n − 1 equivale ao full mesh)
    leaves: 2,            // vagas para peers com relay: false
    passive: 30,          // tamanho da visão passiva
    broadcast: 'flood',   // ou 'plumtree'
    ttl: 6,
    seenTtl: 180_000,     // validade do cache de ids (maior que a janela de replay do app)
    admitTimeout: 15_000, // prazo para o app admitir o peer
  },
});

pl.mesh.validate = async (msg, de) => true;
pl.mesh.acceptCandidate = (candidato, de) => true;

pl.on('peerconnect', (peer) => { /* prova do app → peer.admit(...) */ });
pl.on('broadcast', (msg, de) => { /* já validado */ });

await pl.broadcast(dados);              // para a sala inteira, via malha
const peer = await pl.connectTo(peerId); // conexão direta, sinalizada pela malha
```

Sem a opção `mesh`, o Peerlink continua em full mesh, como hoje.

## **12. Valores iniciais (a validar)**

| Parâmetro | Valor inicial |
|---|---|
| Vizinhos ativos | 6 a 8 (celular 3 a 4, Nó 30+) |
| Vagas de folha (pendentes) por membro | 2 |
| Visão passiva | 20 a 30 peers |
| Troca de peers (PEX) | a cada 30 a 60 s |
| TTL dos eventos | 6 saltos |
| TTL do `FORWARDJOIN` | 3 a 4 saltos |
| Janela de tempo dos eventos efêmeros | ±60 s |
| Validade do cache de ids | 180 s (≥ 2 × janela, com folga) |
| Heartbeat de presença | a cada ~60 s, válido por ~2 min |
| Lote de `IHAVE` (Plumtree) | a cada 200 a 500 ms |
| Espera antes do `GRAFT` | 1 a 2 s |

## **13. O que o simulador deve medir**

Antes de mexer no Peerlink, um simulador em Node com 500 peers em memória, sem WebRTC e com latência sorteada por ligação, responderia, começando com flood:

- **Entrada:** se a troca de vizinho do item 4.1 deixa todo novato com o grau completo, e em quanto tempo, numa sala já cheia.
- **Cobertura:** que fração dos peers recebe cada mensagem.
- **Saltos e latência:** média, p95 e máximo até a entrega.
- **Duplicatas:** cópias recebidas por peer, e o tráfego de presença e digitação com flood. Isso decide se o Plumtree vale a complexidade.
- **Conectividade:** quantas vezes a malha se parte e quanto tempo leva para religar.
- **Churn:** o comportamento quando 10%, 30% ou 50% saem e entram ao mesmo tempo.
- **Sinalização pela malha:** quantas ofertas chegam ao alvo pelo vizinho que o indicou, e quantas precisam de inundação.
- **Heterogeneidade:** o efeito de muitos celulares com grau baixo.
- **Ataque:** quantos vizinhos maliciosos (que descartam mensagens em vez de repassar) são necessários para isolar alguém.

## **14. Perguntas em aberto**

- Os trackers públicos aguentam 500 peers anunciando no mesmo infohash? Ou o tracker do grupo (`servidor/` do Faladaí) passa a ser obrigatório em salas grandes?
- Como fica a bateria do celular mantendo de 3 a 4 conexões com heartbeat?
- O que acontece numa sala com versões misturadas: peers antigos, que só fazem full mesh, ao lado de peers que já usam a malha? É preciso uma versão de protocolo no handshake e uma regra para quem não fala malha.
- Árvore única ou uma por remetente no Plumtree? Só importa se o Plumtree entrar.

## **15. Resumo**

- Cada peer conecta a **poucos vizinhos aleatórios**, de 6 a 8.
- Quem está cheio **aceita o novato e derruba um vizinho**, que vai para a reserva. Assim ninguém fica de fora numa sala grande.
- A **sinalização pela malha** (`connectTo`) faz parte do núcleo: é ela que permite usar a visão passiva.
- As mensagens se espalham **de vizinho em vizinho** por flood e chegam a 500 pessoas em 3 a 4 saltos. O **Plumtree** fica para depois, se o simulador mostrar que é preciso.
- Todo evento efêmero repassado é **assinado pelo autor** e **validado em cada salto**, com id calculado por quem recebe.
- O log já está pronto para isso: assinado, com id por hash e recuperável por `resumo`.
- Voz, vídeo e arquivos continuam em **conexões diretas sob demanda**.
- Salas pequenas viram **full mesh sozinhas**, porque o grau cobre todos.
