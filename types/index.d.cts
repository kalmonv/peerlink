// Gerado por scripts/build-types.js a partir de index.d.ts — não edite.
// Tipos do Peerlink (browser e Node). Este arquivo não depende de @types/node;
// o que é exclusivo do Node fica em node.d.ts.

/** MediaStream quando a lib "dom" está disponível; senão, unknown. */
type MediaStreamType = typeof globalThis extends { MediaStream: { prototype: infer T } } ? T : unknown;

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
  | 'AUTH_FAILED';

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
  /** Identificador da sala: peers com o mesmo identifier (e secret) se encontram. */
  identifier: string;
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
  /** Maior mensagem aceita/enviada por send/reply (bytes). Padrão 16 MiB. */
  maxMessageSize?: number;
  fileOptions?: {
    /** Padrão de sendFile({ hash }) e verificação SHA-256 no receptor. Padrão true. */
    verifyHash?: boolean;
    /** Ofertas maiores são rejeitadas automaticamente. Padrão Infinity. */
    maxFileSize?: number;
  };
}

export declare class PeerlinkError extends Error {
  name: 'PeerlinkError';
  code: PeerlinkErrorCode;
  /** Com code 'LISTENER', 'TRACKER_FAILED' ou 'PROTOCOL' (renegociação): o erro original. */
  cause?: unknown;
  /** Com code 'AUTH_FAILED': id declarado pelo peer recusado. */
  peerId?: string;
  /** Com code 'LISTENER': o evento cujo listener falhou. */
  event?: string;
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
  /** peerId declarado pelo peer (autenticado só com `secret`). */
  readonly id: string;
  readonly closed: boolean;
  /** Versão do protocolo negociada no HELLO. */
  readonly protocolVersion: number;
  /** true quando o handshake terminou (com secret: o peer provou o segredo). */
  readonly authenticated: boolean;
  /** RTT (ms) medido pelo heartbeat; 0 até o primeiro PONG. */
  readonly latency: number;
  /** performance.now() do último frame recebido deste peer. */
  readonly lastSeen: number;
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
   */
  blob(): Promise<Blob>;
  /**
   * Grava em partes, com backpressure, sem juntar o arquivo na memória. Resolve depois de
   * gravado e fechado. O destino só é fechado (`close()`, o commit no
   * `FileSystemWritableFileStream`) com tamanho e hash conferidos; em qualquer falha
   * (queda, cancelamento, `HASH_MISMATCH`) recebe `abort()` e a Promise rejeita.
   * - caminho (só Node): o arquivo parcial fica no disco em caso de falha;
   * - `WritableStream`: qualquer um;
   * - `FileSystemFileHandle` (OPFS): via `createWritable()`; em falha, nada é gravado;
   * - `Writable` do Node: destruído em caso de falha.
   *
   * Numa retomada, caminho e `FileSystemFileHandle` continuam a partir de `offset` (o
   * arquivo é cortado em `offset` e o início é mantido); num `WritableStream` ou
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
   * temporário (ex.: `.part`): o parcial guardado não foi verificado.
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
  /** Primeira resposta de cada tracker após start(). */
  trackerconnect: [trackerUrl: string];
  /** Falha recuperável de tracker (o cliente tenta de novo sozinho). code 'TRACKER_FAILED', erro original em cause. */
  trackerwarning: [err: PeerlinkError];
  peerconnect: [peer: PeerHandle];
  peerclose: [peer: PeerHandle];
  msg: [peer: PeerHandle, msg: MessageData];
  file: [peer: PeerHandle, offer: FileOffer];
  /** Stream unidirecional aberto pelo peer com createStream(). */
  stream: [peer: PeerHandle, stream: ReadableStream<Uint8Array>, meta: any];
  /** Apenas browser. */
  media: [peer: PeerHandle, stream: MediaStreamType, meta: any];
  error: [err: PeerlinkError];
}

declare class Peerlink {
  constructor(options: PeerlinkOptions);
  /** Nosso peerId (40 caracteres hex, aleatório a cada instância). */
  readonly id: string;
  /** Peers conectados, por id. */
  readonly peers: Map<string, PeerHandle>;
  /** Conecta aos trackers. Resolve na primeira resposta de um tracker (ou após ~1,5 s). */
  start(): Promise<void>;
  /** Fecha todos os peers e o cliente do tracker; a instância não pode ser reiniciada. */
  destroy(): void;
  /** Troca a sala; se já iniciado, re-anuncia na nova (conexões existentes são mantidas). */
  setIdentifier(id: string): Promise<void>;
  /** Re-anuncia agora; resolve quando o tracker responde (ou após ~2 s). Novos peers chegam via 'peerconnect'. */
  requestMorePeers(): Promise<Map<string, PeerHandle>>;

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
