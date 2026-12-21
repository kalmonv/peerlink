// Gerado por scripts/build-types.js a partir de index.d.ts — não edite.
// Tipos do Peerlink (browser e Node). Este arquivo não depende de @types/node;
// o que é exclusivo do Node fica em node.d.ts.

/** MediaStream quando a lib "dom" está disponível; senão, unknown. */
type MediaStreamType = typeof globalThis extends { MediaStream: { prototype: infer T } } ? T : unknown;
/** RTCPeerConnection / RTCStatsReport quando a lib "dom" está disponível; senão, unknown. */
type RTCPeerConnectionType = typeof globalThis extends { RTCPeerConnection: { prototype: infer T } } ? T : unknown;
type RTCStatsReportType = typeof globalThis extends { RTCStatsReport: { prototype: infer T } } ? T : unknown;

/** Rota em uso numa conexão (par de candidatos ICE selecionado). */
export interface ConnectionInfo {
  /** 'relay' se algum dos lados usa TURN; senão 'direct'. */
  type: 'direct' | 'relay';
  /** Tipo do candidato local: 'host', 'srflx', 'prflx' ou 'relay'. */
  local: string | null;
  /** Tipo do candidato remoto. */
  remote: string | null;
  /** Transporte do candidato local: 'udp' ou 'tcp'. */
  protocol: string | null;
  /** Com relay local: transporte até o TURN ('udp', 'tcp' ou 'tls'). */
  relayProtocol: string | null;
  /** RTT (ms) medido pelo ICE no par selecionado, se disponível. */
  rtt: number | null;
}

/** Transformação do SDP: recebe o SDP (e o peer) e devolve o SDP alterado. */
export type SdpTransform = (sdp: string, peer: PeerHandle) => string;

export type PeerlinkErrorCode =
  | 'TRACKER_FAILED'
  | 'PEER_CLOSED'
  | 'TIMEOUT'
  | 'REJECTED'
  | 'HASH_MISMATCH'
  | 'ABORTED'
  | 'PROTOCOL'
  | 'WRTC_MISSING'
  | 'TOO_LARGE'
  | 'LISTENER'
  | 'UNSUPPORTED'
  | 'AUTH_FAILED'
  | 'RELAY_FAILED'
  | 'UNREACHABLE'
  | 'CLOCK_SKEW';

/** Mensagem recebida pelo relay ('broadcast' e 'direct'). */
export interface RelayMessage<T = any> {
  /** peerId de quem enviou: informado pelo servidor e, com secret, conferido contra a mensagem cifrada. */
  from: string;
  /** Nome do tópico ('' para a sala inteira). Só em 'broadcast'. */
  topic?: string;
  data: T;
  /** SHA-256 (hex) dos bytes recebidos, calculado por quem recebe. */
  id: string;
}

/** Servidor STUN/TURN (mesmo formato do RTCIceServer do browser). */
export interface IceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

/** Repassado ao RTCPeerConnection (mesmo formato do RTCConfiguration). */
export interface RtcConfig {
  iceServers?: IceServer[];
  iceTransportPolicy?: 'all' | 'relay';
  [key: string]: unknown;
}

export interface PeerlinkOptions {
  /** Identificador da sala: peers com o mesmo identifier (e secret) se encontram. Exigido por start(); dispensável só com listen(). */
  identifier?: string;
  /**
   * Id fixo da instância: 40 caracteres hex (20 bytes), normalizado para minúsculas. É o
   * peerId no tracker e o id declarado no HELLO. Padrão: aleatório. Não prova identidade.
   */
  id?: string;
  /** URLs WebSocket de trackers WebTorrent. */
  trackers?: string[];
  /**
   * Segredo compartilhado opcional. Deriva a sala no tracker (infoHash) do segredo e exige
   * que cada peer prove conhecê-lo (HMAC-SHA256 amarrado às fingerprints DTLS) antes de
   * 'peerconnect'. Peers sem o segredo são recusados com erro AUTH_FAILED.
   */
  secret?: string;
  /** Configuração do RTCPeerConnection, ex.: servidores STUN/TURN. */
  rtcConfig?: RtcConfig;
  /** Apenas Node: implementação WebRTC. Padrão: @roamhq/wrtc (carregado no start()). */
  wrtc?: unknown;
  /** Bytes por frame de dados: inteiro entre 1024 e 65536. Padrão 16384. */
  chunkSize?: number;
  /** Tempo máximo (ms) esperando confirmação de entrega ou resposta. Padrão 30000. */
  messageTimeout?: number;
  /** Intervalo (ms) entre PINGs de heartbeat. Padrão 5000; 0 desliga o heartbeat. */
  heartbeatInterval?: number;
  /** Sem nenhum frame do peer por este tempo (ms), a conexão é fechada. Padrão 15000; deve ser maior que heartbeatInterval. */
  heartbeatTimeout?: number;
  /**
   * Ofertas WebRTC por anúncio e por tracker quando já há peers conectados: inteiro de 0 a 5.
   * Padrão 2. Sem peers, são até 5. Em ambos os casos, nunca mais que os peers da sala que
   * ainda não estão conectados (pela contagem do tracker).
   */
  offersWhenConnected?: number;
  /**
   * Com este número de peers conectados, os anúncios saem sem ofertas (quem chegar depois
   * é quem oferta). Não recusa conexões. Ex.: 1 numa conversa a dois. Padrão Infinity.
   */
  targetPeers?: number;
  /**
   * Transformação de SDP aplicada a toda conexão (o mesmo que addSdpTransform em cada
   * peer, antes das adicionadas depois). Vale para renegociações, ex.: mídia.
   */
  sdpTransform?: SdpTransform;
  /**
   * Modo direto: de quanto em quanto tempo (ms) o endereço secreto de listen() muda.
   * Padrão 24 h. Quem escuta e quem disca precisam usar o mesmo valor.
   */
  addressPeriod?: number;
  /**
   * Modo direto: perto da virada do endereço (até este tempo antes e depois, em ms),
   * listen() anuncia nos dois endereços, cobrindo relógios adiantados ou atrasados.
   * Padrão 15 min; menor que metade de addressPeriod.
   */
  addressSkew?: number;
  /** Maior mensagem aceita/enviada por send/reply (bytes). Padrão 16 MiB. */
  maxMessageSize?: number;
  fileOptions?: {
    /** Padrão de sendFile({ hash }) e verificação SHA-256 no receptor. Padrão true. */
    verifyHash?: boolean;
    /** Ofertas maiores são rejeitadas automaticamente. Padrão Infinity. */
    maxFileSize?: number;
    /**
     * Maior arquivo que `incoming.blob()` junta na memória; acima, `TOO_LARGE`.
     * Padrão 512 MiB (536870912). `Infinity` desliga.
     */
    maxBlobSize?: number;
  };
  /** Reconexão do WebSocket com os trackers (ver reconnect() e 'trackerdisconnect'). */
  trackerReconnect?: TrackerReconnectOptions;
  /**
   * Servidor relay. Com ele, start() entra na sala do relay e o tracker não é usado para a
   * sala. Sem esta opção, o comportamento é o de sempre (tracker e full mesh).
   */
  relay?: RelayOptions;
  /**
   * Implementação de WebSocket para o relay. Padrão: o WebSocket global; no Node 18 a 21,
   * o pacote ws (carregado no start()).
   */
  WebSocket?: unknown;
}

export interface RelayOptions {
  /** URLs WebSocket do relay (ws:// ou wss://), em ordem: usa uma por vez e passa à próxima se falhar. */
  urls: string[];
  /** O que fazer quando nenhum relay responde. 'room' só para salas pequenas. Padrão 'none'. */
  fallback?: 'none' | 'room';
  /** Responde às ofertas de connectTo vindas do relay. Padrão true. */
  acceptConnections?: boolean;
  /**
   * Pede ao servidor a lista da sala: relayPeers, 'relayjoin' e 'relayleave'. Os ids são
   * declarados, não provados. Padrão false.
   */
  presence?: boolean;
  /** Payload máximo de broadcast e sendTo (bytes), até 15360. Padrão 15360. */
  maxMessageSize?: number;
  /** Janela aceita para o horário das mensagens (ms). Padrão 60000. */
  replayWindow?: number;
  /** Validade do cache de mensagens já vistas (ms), ao menos 2 × replayWindow. Padrão 180000. */
  seenTtl?: number;
  /**
   * Conta o horário das mensagens pela hora do servidor (joined.now) quando o relógio local
   * difere mais de 1 s. Confia no servidor para a hora. false: só avisa (CLOCK_SKEW). Padrão true.
   */
  syncClock?: boolean;
  /**
   * Reconexão. A primeira tentativa depois de uma queda espera um tempo sorteado entre 0 e
   * `min`; as seguintes sorteiam entre `min` e um teto que dobra até `max`.
   * Padrão { min: 1000, max: 30000 }.
   */
  reconnect?: { min?: number; max?: number };
}

export interface TrackerReconnectOptions {
  /**
   * Espera (ms) antes da primeira tentativa depois de uma queda; dobra a cada falha
   * até `max`. A espera sorteada fica entre metade e o valor inteiro. Padrão 1000.
   */
  min?: number;
  /** Teto da espera entre tentativas (ms), mesmo numa queda longa. Padrão 30000. */
  max?: number;
  /**
   * Anúncio sem resposta do tracker por este tempo (ms): o socket é dado como morto
   * (a rede caiu sem o TCP perceber), fechado e reconectado. Se outra sala usa o mesmo
   * tracker, um anúncio de confirmação dela (sem ofertas) decide antes: com resposta, o
   * socket fica. Padrão 15000; 0 desliga.
   */
  timeout?: number;
}

/** Por que uma conexão fechou (peer.closeReason e 2º argumento de 'peerclose'). */
export type PeerCloseReason =
  /** close() chamado pelo app. */
  | 'local'
  /** Handshake não concluído ou heartbeat sem resposta. */
  | 'timeout'
  /** O WebRTC caiu: close/erro do simple-peer, ICE falhou, envio falhou. */
  | 'connection'
  /** Frame ou handshake inválido, versão incompatível. */
  | 'protocol'
  /** secret ausente ou errado, ou id diferente do expectId no dial. */
  | 'auth'
  /** Deduplicação: outra conexão com o mesmo peer ficou no lugar. */
  | 'replaced'
  /** pause(). */
  | 'paused'
  /** destroy(). */
  | 'destroyed';

export declare class PeerlinkError extends Error {
  name: 'PeerlinkError';
  code: PeerlinkErrorCode;
  /** Com code 'LISTENER', 'TRACKER_FAILED' ou 'PROTOCOL' (renegociação): o erro original. */
  cause?: unknown;
  /** Com code 'AUTH_FAILED': id declarado pelo peer recusado. */
  peerId?: string;
  /** Com code 'LISTENER': o evento cujo listener falhou. */
  event?: string;
  /**
   * Com code 'HASH_MISMATCH' numa retomada com keepPartial (caminho no Node ou
   * FileSystemFileHandle): o parcial foi esvaziado, a próxima tentativa começa do zero.
   */
  partialDiscarded?: boolean;
  constructor(code: PeerlinkErrorCode, message?: string);
}

/** Emissor de eventos tipado (on/once/off), usado pelo Peerlink, peers e transferências. */
export interface TypedEmitter<Events extends { [K in keyof Events]: unknown[] }> {
  on<E extends keyof Events>(event: E, listener: (...args: Events[E]) => unknown): this;
  once<E extends keyof Events>(event: E, listener: (...args: Events[E]) => unknown): this;
  /** Aceita o mesmo listener passado a on() ou once(). */
  off<E extends keyof Events>(event: E, listener: (...args: Events[E]) => unknown): this;
}

/** Dados aceitos por send/reply: string, bytes ou qualquer valor serializável em JSON. */
export type MessagePayload = string | Uint8Array | number | boolean | null | object;

export interface SendOptions {
  /** Espera a resposta do peer (msg.reply) em vez de só a confirmação de entrega. */
  awaitReply?: boolean;
}

/**
 * Resultado de send/reply/respond.
 * Com `awaitReply: true`: `[peer, dadosDaResposta, msgDaResposta]` — use `msgDaResposta.reply()`
 * para continuar a conversa. Sem `awaitReply`: `[peer, null]` quando o receptor confirma
 * a entrega (ACK). Rejeita com o código do receptor se ele recusar (ex.: `TOO_LARGE`),
 * `TIMEOUT` sem confirmação em `messageTimeout`, ou `PEER_CLOSED`.
 */
export type ReplyResult<R = any> = [peer: PeerHandle, data: R | null, msg?: MessageData<R>];

export interface MessageData<T = any> {
  /** channelId desta mensagem. */
  id: number;
  /** string, Uint8Array ou o valor JSON enviado. */
  data: T;
  /** channelId da mensagem que esta responde, ou null se não é uma resposta. */
  replyTo: number | null;
  reply<R = any>(payload: MessagePayload, opts?: SendOptions): Promise<ReplyResult<R>>;
}

export interface PeerHandleEvents {
  close: [];
}

export interface PeerHandle extends TypedEmitter<PeerHandleEvents> {
  /**
   * Por onde a conexão chegou: sala (start()), alguém discou para nós (listen), nós discamos
   * (dial), ou connectTo pelo relay, de qualquer um dos lados (relay).
   */
  readonly source: 'room' | 'listen' | 'dial' | 'relay';
  /** peerId declarado pelo peer (autenticado só com `secret`). */
  readonly id: string;
  readonly closed: boolean;
  /** Por que a conexão fechou; null enquanto aberta. */
  readonly closeReason: PeerCloseReason | null;
  /** Versão do protocolo negociada no HELLO. */
  readonly protocolVersion: number;
  /** true quando o handshake terminou (com secret: o peer provou o segredo). */
  readonly authenticated: boolean;
  /**
   * RTT (ms) medido pelo heartbeat; 0 até o primeiro PONG. No lado de maior id é
   * atualizado a cada ~30 s; no outro, a cada PING (pulado enquanto há tráfego).
   */
  readonly latency: number;
  /** performance.now() do último frame recebido deste peer. */
  readonly lastSeen: number;
  /**
   * RTCPeerConnection desta conexão, para ajustes avançados (getSenders/setParameters,
   * eventos de sinalização...). null depois de fechada ou se indisponível.
   */
  readonly connection: RTCPeerConnectionType | null;
  /** Fingerprints DTLS das duas pontas ('algoritmo valor', minúsculas; '' se indisponível). */
  getFingerprints(): { local: string; remote: string };
  /** Estatísticas do RTCPeerConnection, ou null (fechada ou sem suporte). */
  getStats(): Promise<RTCStatsReportType | null>;
  /** Rota em uso (direta ou TURN), ou null enquanto não há par de candidatos selecionado. */
  getConnectionInfo(): Promise<ConnectionInfo | null>;
  /**
   * Acrescenta uma transformação ao SDP das próximas ofertas/respostas desta conexão
   * (renegociações, ex.: ao adicionar mídia), depois das já existentes. Uma transformação
   * que lança ou não devolve string é ignorada e reportada como 'error' LISTENER.
   * Retorna uma função que a remove.
   */
  addSdpTransform(fn: SdpTransform): () => void;
  /** Conexão aberta e com sinal de vida recente (heartbeat). */
  isAlive(): boolean;
  close(): void;
  /** Responde à última mensagem recebida deste peer (semântica do P2PT). Aguarda a resposta por padrão. */
  respond<R = any>(msg: MessagePayload, opts?: SendOptions): Promise<ReplyResult<R>>;
}

export interface IncomingFileEvents {
  progress: [p: { received: number; total: number | null }];
  done: [];
  error: [err: PeerlinkError];
}

export interface IncomingFile extends TypedEmitter<IncomingFileEvents> {
  /** Os dados só fluem enquanto este stream é lido (backpressure): consuma logo após aceitar. */
  stream: ReadableStream<Uint8Array>;
  /**
   * SHA-256 (hex, minúsculas) calculado na recepção. Preenchido no fim, antes de 'done' e
   * do fim do `stream`; `null` antes disso, em caso de erro, ou se nenhum hash foi
   * calculado (sem `expectedHash` e sem verificação do hash do remetente).
   */
  hash: string | null;
  /**
   * Byte inicial desta recepção: 0, ou o `offset` de uma retomada. Numa retomada, o
   * `stream` (e `blob()`) entrega só os bytes a partir daqui.
   */
  offset: number;
  /**
   * Junta o arquivo inteiro num Blob: **carrega tudo na memória**. Para arquivos grandes,
   * use `saveTo()` ou leia o `stream` em partes.
   *
   * Limitado a `fileOptions.maxBlobSize`: com tamanho declarado acima dele, rejeita com
   * `TOO_LARGE` antes de ler (a recepção continua utilizável); com tamanho desconhecido,
   * cancela a recepção ao passar do limite.
   */
  blob(): Promise<Blob>;
  /**
   * Grava em partes, com backpressure, sem juntar o arquivo na memória. Resolve depois de
   * gravado e fechado. O destino só é fechado (`close()`, o commit no
   * `FileSystemWritableFileStream` e o fsync + rename no caminho do Node) com tamanho e hash
   * conferidos; em qualquer falha (queda, cancelamento, `HASH_MISMATCH`) recebe `abort()`
   * e a Promise rejeita. Com caminho ou `FileSystemFileHandle`, o remetente só recebe a
   * confirmação (e 'done' só é emitido) depois do commit; se ele falhar, o remetente
   * recebe `ABORTED`.
   * - caminho (só Node): um download novo grava em `.<nome>.peerlink-tmp` na mesma pasta e
   *   renomeia no fim; em falha, o temporário é apagado e o destino fica como estava.
   *   Retomada (`offset` > 0) e `keepPartial` gravam direto no destino;
   * - `WritableStream`: qualquer um; recebe os bytes antes da verificação;
   * - `FileSystemFileHandle` (OPFS): via `createWritable()`; em falha, nada é gravado;
   * - `Writable` do Node: destruído em caso de falha; recebe os bytes antes da verificação.
   *
   * Numa retomada, caminho e `FileSystemFileHandle` continuam a partir de `offset` (o
   * arquivo é cortado em `offset` e o início é mantido; no Node, o caminho precisa ter
   * pelo menos `offset` bytes, senão `RangeError`); num `WritableStream` ou
   * `Writable`, posicionar o destino é responsabilidade da aplicação.
   */
  saveTo(dest: SaveDestination, options?: SaveOptions): Promise<void>;
  cancel(reason?: string): void;
}

export interface SaveOptions {
  /**
   * Em interrupções (`PEER_CLOSED`, `ABORTED`, `TIMEOUT`), fecha o destino em vez de
   * abortá-lo, guardando o que foi gravado para uma retomada. No OPFS isso é necessário,
   * porque `abort()` descarta tudo o que foi gravado na sessão. Conteúdo inválido
   * (`HASH_MISMATCH`, `PROTOCOL`) continua resultando em `abort()`. Grave num nome
   * temporário (ex.: `.part`): o parcial guardado não foi verificado. Num caminho do
   * Node, os bytes vão direto para o destino durante toda a transferência: se o processo
   * cair, o que já foi gravado fica lá para a retomada.
   */
  keepPartial?: boolean;
}

/** Trecho inicial já recebido, usado para recalcular o hash numa retomada. */
export type ResumePrefix = Blob | Uint8Array | ReadableStream<Uint8Array> | string | NodeReadableLike;

/** FileSystemFileHandle (OPFS / File System Access API), sem depender da lib "dom". */
export interface FileHandleLike {
  createWritable(options?: { keepExistingData?: boolean }): Promise<WritableStream<any>>;
}

/** Stream gravável do Node (fs.createWriteStream etc.), sem depender de @types/node. */
export interface NodeWritableLike {
  write(...args: any[]): unknown;
  on(...args: any[]): unknown;
}

/** Destino de saveTo()/accept(): caminho (Node), WritableStream, FileSystemFileHandle ou Writable do Node. */
export type SaveDestination = string | WritableStream<Uint8Array> | FileHandleLike | NodeWritableLike;

export interface AcceptOptions {
  /**
   * SHA-256 (hex, 64 caracteres) que o arquivo deve ter, conhecido por quem recebe.
   * O hash é calculado em partes (mesmo com `verifyHash: false`) e comparado com este
   * valor, nunca com o hash do remetente. Se não bater: `HASH_MISMATCH`, sem ACK, sem
   * 'done', e o `stream` termina com erro. Se `offer.sha256` for diferente, `accept()`
   * rejeita com `HASH_MISMATCH` e recusa a oferta antes de receber qualquer byte.
   */
  expectedHash?: string;
  /**
   * Retomada: quem recebe já tem os bytes `[0, offset)`. Exige `offer.resumable`
   * (senão `UNSUPPORTED`), `0 < offset < size` (senão `RangeError`), `expectedHash`
   * e `prefix`. O remetente envia só o restante.
   */
  offset?: number;
  /**
   * Os primeiros `offset` bytes (exatamente), lidos em partes para recalcular o hash do
   * arquivo inteiro antes de pedir o restante: Blob/File (ex.: `await handle.getFile()`
   * cortado em `offset`), Uint8Array, ReadableStream ou, no Node, caminho ou Readable.
   * Tamanho errado: `RangeError`, e a oferta continua sem resposta.
   */
  prefix?: ResumePrefix;
  /** Repassado a `saveTo()` quando `accept()` recebe um destino. */
  keepPartial?: boolean;
}

export interface FileOffer {
  id: number;
  /** Nome sanitizado (sem caminho, caracteres proibidos ou nomes reservados do Windows). */
  name: string;
  /** Tamanho declarado, ou null se o remetente não o conhece (stream). */
  size: number | null;
  mime: string;
  /** O remetente vai enviar SHA-256 no fim (verificado se fileOptions.verifyHash). */
  hash: boolean;
  /**
   * SHA-256 declarado pelo remetente na oferta (`sendFile({ sha256 })`), ou null. É uma
   * declaração do remetente: para confiar no conteúdo, use `accept({ expectedHash })`.
   */
  sha256: string | null;
  /**
   * O remetente aceita retomar a partir de um offset (`accept({ offset, prefix })`):
   * peer 1.2+ (protocolo v3), tamanho conhecido e origem Blob/File, bytes ou caminho.
   */
  resumable: boolean;
  /**
   * Aceita. Com `dest`, grava direto (como `saveTo(dest)`) e resolve depois de salvo.
   * Um caminho só é usado no Node (no browser é ignorado).
   */
  accept(options?: AcceptOptions): Promise<IncomingFile>;
  accept(dest: SaveDestination, options?: AcceptOptions): Promise<IncomingFile>;
  reject(reason?: string): void;
}

export interface FileTransferEvents {
  progress: [p: { sent: number; total: number | null; speed: number }];
  accepted: [];
  rejected: [];
  done: [];
  error: [err: PeerlinkError];
}

export interface FileTransfer extends TypedEmitter<FileTransferEvents> {
  id: number;
  /** Byte a partir do qual o arquivo foi enviado: 0, ou o offset pedido numa retomada. */
  offset: number;
  /**
   * Resolve (e emite 'done') no ACK do receptor, que confirma tamanho e hash conferidos.
   * Não garante que o arquivo já foi gravado em disco do outro lado: quem precisa saber
   * isso deve esperar o `saveTo()` de quem recebe. Rejeita com o código do receptor
   * (ex.: `HASH_MISMATCH`), `REJECTED`, `ABORTED`, `TIMEOUT` ou `PEER_CLOSED`.
   */
  promise: Promise<void>;
  cancel(reason?: string): void;
}

/** Stream legível do Node (fs.createReadStream etc.), sem depender de @types/node. */
export interface NodeReadableLike {
  pipe(...args: any[]): unknown;
}

/** Blob/File, bytes, Web ReadableStream ou, no Node, caminho de arquivo / Readable. */
export type FileSource = Blob | Uint8Array | ReadableStream<Uint8Array> | string | NodeReadableLike;

export interface SendFileOptions {
  name?: string;
  mime?: string;
  /** Obrigatório para conferir o tamanho quando a origem é um stream; senão, enviado como desconhecido (null). */
  size?: number;
  /** Calcula e envia SHA-256. Padrão: fileOptions.verifyHash (true). */
  hash?: boolean;
  /**
   * SHA-256 (hex) da origem, se já conhecido. Vai na oferta (`offer.sha256`), para o
   * receptor recusar antes dos dados se esperar outro arquivo; implica `hash: true`. A
   * origem é conferida durante o envio: se não bater, `HASH_MISMATCH`.
   */
  sha256?: string;
  signal?: AbortSignal;
}

export interface MediaSession {
  stream: MediaStreamType;
  /** Para as tracks e remove o stream da conexão. */
  stop(): void;
}

export interface PeerlinkEvents {
  /** Primeira resposta de cada tracker após start(), e de novo na primeira depois de uma queda. */
  trackerconnect: [trackerUrl: string];
  /**
   * Par do trackerconnect: o socket do tracker fechou, deu erro ou parou de responder
   * (uma vez por queda), ou a instância saiu da sala (pause, destroy, troca de sala).
   */
  trackerdisconnect: [trackerUrl: string];
  /** Falha recuperável de tracker (o cliente tenta de novo sozinho). code 'TRACKER_FAILED', erro original em cause. */
  trackerwarning: [err: PeerlinkError];
  /** Entrou na sala do relay, inclusive depois de uma queda ou de uma troca de sala. */
  relayconnect: [url: string];
  /** Par do relayconnect: o relay caiu ou a instância saiu da sala (pause, destroy, troca de sala). */
  relaydisconnect: [url: string];
  /**
   * Falha recuperável do relay (a reconexão continua sozinha), code 'RELAY_FAILED';
   * 'UNREACHABLE' quando um sendTo era para um peer fora da sala (err.peerId); ou
   * 'CLOCK_SKEW' quando o relógio local difere 30 s ou mais do servidor (err.offset em ms;
   * err.corrected, se relay.syncClock corrigiu).
   */
  relaywarning: [err: PeerlinkError & { peerId?: string | null; offset?: number; corrected?: boolean }];
  /** Com relay.presence: um peer entrou na sala (inclui quem já estava, ao entrarmos). */
  relayjoin: [peerId: string];
  /** Com relay.presence: um peer saiu. Não é emitido quando nós caímos (veja relaydisconnect). */
  relayleave: [peerId: string];
  /** Mensagem da sala ou de um tópico assinado, recebida pelo relay. */
  broadcast: [msg: RelayMessage & { topic: string }];
  /** Mensagem de sendTo endereçada a nós. */
  direct: [msg: RelayMessage];
  peerconnect: [peer: PeerHandle];
  peerclose: [peer: PeerHandle, reason: PeerCloseReason];
  msg: [peer: PeerHandle, msg: MessageData];
  file: [peer: PeerHandle, offer: FileOffer];
  /** Stream unidirecional aberto pelo peer com createStream(). */
  stream: [peer: PeerHandle, stream: ReadableStream<Uint8Array>, meta: any];
  /** Apenas browser. */
  media: [peer: PeerHandle, stream: MediaStreamType, meta: any];
  error: [err: PeerlinkError];
}

export interface DialOptions {
  /** Segredo de contato (o mesmo do listen() de quem se quer alcançar). */
  secret: string;
  /**
   * Id esperado (40 hex). Quem responder com outro id é desconectado e a tentativa
   * continua; com uma conexão viva a este id, resolve com ela na hora. O id é
   * declarado, não provado: confirme a identidade no app.
   */
  expectId?: string;
  /** Desiste após este tempo (ms), com TIMEOUT. Padrão 30000; Infinity = sem limite. */
  timeout?: number;
  /** Abortar desiste desta espera, com ABORTED. */
  signal?: AbortSignal;
}

declare class Peerlink {
  constructor(options: PeerlinkOptions);
  /** Nosso peerId (40 caracteres hex, aleatório a cada instância). */
  readonly id: string;
  /** Peers conectados, por id. */
  readonly peers: Map<string, PeerHandle>;
  /**
   * Conecta aos trackers e resolve na primeira resposta de um tracker (ou após ~1,5 s).
   * Com a opção relay, entra na sala do relay em vez do tracker e resolve ao entrar (ou
   * após ~1,5 s; a reconexão continua e 'relayconnect' avisa).
   */
  start(): Promise<void>;
  /** true enquanto há um relay conectado e na sala. */
  readonly relayConnected: boolean;
  /** Ids de quem está na sala do relay, sem nós (cópia). Vazio sem relay.presence ou fora da sala. */
  readonly relayPeers: Set<string>;
  /**
   * Hora do servidor relay menos a local, medida no último joined (ms; positiva: o relógio
   * local está atrasado). null sem relay ou com um servidor que não manda a hora.
   */
  readonly relayClockOffset: number | null;
  /**
   * Relay: envia para a sala, ou só para quem assina `topic`. Resolve quando sai para o
   * servidor, não quando chega. Rejeita com RELAY_FAILED sem relay conectado e TOO_LARGE
   * acima de relay.maxMessageSize. Acima do ritmo do servidor, espera a vez.
   */
  broadcast(data: MessagePayload, opts?: { topic?: string }): Promise<void>;
  /**
   * Relay: mensagem pequena para um peer. Resolve no envio, sem confirmação; se o peer não
   * está na sala, o servidor avisa depois por 'relaywarning' (UNREACHABLE).
   */
  sendTo(peerId: string, data: MessagePayload): Promise<void>;
  /**
   * Relay: abre uma conexão WebRTC com um peer da sala, sinalizada pelo relay (peer.source
   * === 'relay'; 'peerconnect' também é emitido dos dois lados). Com uma conexão viva a
   * ele, de qualquer origem, resolve com ela. Chamadas para o mesmo peer compartilham a
   * tentativa; se os dois lados chamam ao mesmo tempo, fica uma conexão só. Rejeita com
   * TIMEOUT (padrão 30 s), ABORTED (signal), UNREACHABLE (fora da sala), REJECTED
   * (acceptConnections: false), AUTH_FAILED, PEER_CLOSED ou RELAY_FAILED.
   */
  connectTo(peerId: string, opts?: { timeout?: number; signal?: AbortSignal }): Promise<PeerHandle>;
  /** Relay: assina um tópico (até 64). Persiste entre quedas, pause/resume e troca de sala. */
  subscribe(topic: string): void;
  unsubscribe(topic: string): void;
  /** true entre pause() e resume()/start(). */
  readonly paused: boolean;
  /**
   * Sai da sala sem destruir a instância: fecha as conexões ('peerclose'; transferências
   * falham com PEER_CLOSED), avisa o tracker e para os anúncios. Listeners e opções são
   * mantidos. Pausada, não gasta rede e não é encontrada por outros peers.
   */
  pause(): void;
  /**
   * Volta após pause(): à sala (se start() foi chamado) e à escuta (se listen() está ativo).
   * Sem efeito se não está pausada.
   */
  resume(): Promise<void>;
  /** Segredo de contato novo: 32 bytes aleatórios em hex (64 caracteres). */
  static generateSecret(): string;
  /** true depois de listen() e até unlisten() (continua true enquanto pausada). */
  readonly listening: boolean;
  /**
   * Modo direto: fica encontrável no endereço secreto derivado de `secret`, que muda a
   * cada addressPeriod. Anuncia sem ofertas e só responde a quem discar com o mesmo
   * segredo; essas conexões chegam por 'peerconnect' com peer.source === 'listen'.
   * Não precisa de identifier nem de start(). Chamado de novo com outro segredo,
   * substitui a escuta anterior. Resolve quando os anúncios começam.
   */
  listen(options: { secret: string }): Promise<void>;
  /** Deixa de ser encontrável no endereço secreto. As conexões já abertas continuam. */
  unlisten(): void;
  /**
   * Modo direto: conecta a quem escuta (listen()) com `secret`. Resolve com o peer
   * (peer.source === 'dial'; 'peerconnect' também é emitido). Só oferta se houver
   * alguém no endereço. Chamadas com o mesmo secret e expectId compartilham a tentativa.
   * Rejeita com TIMEOUT, ABORTED (signal) ou PEER_CLOSED (pause/destroy).
   */
  dial(options: DialOptions): Promise<PeerHandle>;
  /** Fecha todos os peers e o cliente do tracker; a instância não pode ser reiniciada. */
  destroy(): void;
  /** Troca a sala; se já iniciado, re-anuncia na nova (conexões existentes são mantidas). */
  setIdentifier(id: string): Promise<void>;
  /** Re-anuncia agora; resolve quando o tracker responde (ou após ~2 s). Novos peers chegam via 'peerconnect'. */
  requestMorePeers(): Promise<Map<string, PeerHandle>>;
  /**
   * Reconecta agora os trackers caídos, zerando o backoff, e anuncia. Trackers
   * conectados não são tocados (os calados há mais de trackerReconnect.timeout recebem
   * um anúncio; sem resposta, o socket é reciclado). Sem efeito pausada ou destruída.
   * No browser, os eventos 'online' e 'visibilitychange' já são tratados sozinhos, uma
   * vez por processo para todas as instâncias: religam os trackers caídos e mandam no
   * máximo um anúncio de teste (sem ofertas) por tracker calado há mais de ~2 min; a
   * volta à aba age no máximo uma vez por minuto.
   */
  reconnect(): void;

  send<R = any>(peer: PeerHandle, msg: MessagePayload, opts?: SendOptions): Promise<ReplyResult<R>>;
  sendFile(peer: PeerHandle, source: FileSource, opts?: SendFileOptions): FileTransfer;
  /**
   * Abre um stream unidirecional (nós → peer); o peer o recebe no evento 'stream'.
   * O `close()` do writer resolve quando o receptor confirma o fim do stream.
   */
  createStream(peer: PeerHandle, meta?: any): Promise<WritableStream<Uint8Array>>;
  /** Apenas browser (no Node lança PeerlinkError 'UNSUPPORTED'). */
  sendMedia(peer: PeerHandle, stream: MediaStreamType, meta?: any): MediaSession;

  on<E extends keyof PeerlinkEvents>(event: E, listener: (...args: PeerlinkEvents[E]) => unknown): this;
  once<E extends keyof PeerlinkEvents>(event: E, listener: (...args: PeerlinkEvents[E]) => unknown): this;
  /** Aceita o mesmo listener passado a on() ou once(). */
  off<E extends keyof PeerlinkEvents>(event: E, listener: (...args: PeerlinkEvents[E]) => unknown): this;
}

export default Peerlink;
