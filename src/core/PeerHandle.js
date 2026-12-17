import Emitter from './emitter.js';
import FlowController from './flow.js';
import { MessagingHandler } from './messaging.js';
import { FileHandler } from './files.js';
import { StreamsHandler } from './streams.js';
import { MediaHandler } from './media.js';
import { TYPES, decodeFrame, encodeFrame, HEADER_SIZE, MAX_PAYLOAD, PROTOCOL_VERSION, MIN_PROTOCOL_VERSION, AUTH_CONTEXT } from './protocol.js';
import { encodeMeta, decodeMeta, unrefTimer, now, randomHex, safeEqual } from './utils.js';
import { PeerlinkError } from './errors.js';
import { createDebug, shortId } from './debug.js';

const debug = createDebug('peer');
const PING_PAYLOAD_SIZE = 8; // timestamp f64 de quem enviou o PING
// O lado não árbitro não faz PING periódico (o árbitro faz); só mede a própria
// latência neste intervalo, para que peer.latency também valha deste lado.
const LATENCY_REFRESH = 30000;
// Conexão que não completa o handshake (HELLO/AUTH/HELLO_ACK) neste tempo é fechada.
const HANDSHAKE_TIMEOUT = 15000;
// Frames guardados enquanto uma etapa assíncrona do handshake (HMAC) roda.
const MAX_HELD_FRAMES = 64;
const NONCE_RE = /^[0-9a-f]{32}$/;
const PROOF_RE = /^[0-9a-f]{64}$/;
const FINGERPRINT_RE = /^a=fingerprint:[ \t]*(\S+)[ \t]+(\S+)/im;

// Fingerprint do certificado DTLS anunciada numa descrição SDP ('' se indisponível).
const fingerprintOf = (desc) => {
  const m = desc && typeof desc.sdp === 'string' ? desc.sdp.match(FINGERPRINT_RE) : null;
  return m ? (m[1] + ' ' + m[2]).toLowerCase() : '';
};

// Mensagem assinada (HMAC-SHA256 com o secret) por quem prova o segredo.
// Amarra a prova aos dois peerIds, aos dois nonces (sem replay entre sessões)
// e às fingerprints DTLS dos dois lados: um intermediário (ex.: tracker
// malicioso fazendo MITM na sinalização) termina DTLS separadamente com cada
// lado, então as fingerprints que cada um vê não batem e a prova falha.
const authMessage = (from, to) => [
  AUTH_CONTEXT, // fixo em v2 (ver protocol.js): igual entre v2 e v3
  from.id, to.id, from.nonce, to.nonce, from.fingerprint, to.fingerprint
].join('|');

// Dono do channelId de cada tipo de frame, do ponto de vista de quem RECEBE:
//   REMOTE → o canal foi aberto pelo peer remoto (paridade do remoto)
//   LOCAL  → o canal foi aberto por nós (paridade local)
// Tipos ausentes (HELLO, AUTH, ABORT, PING/PONG, MEDIA_INFO, RENEGOTIATE) não são validados aqui.
const REMOTE = 'remote';
const LOCAL = 'local';
const CHANNEL_OWNER = {
  [TYPES.MSG]: REMOTE,
  [TYPES.MSG_REPLY]: REMOTE,
  [TYPES.FILE_OFFER]: REMOTE,
  [TYPES.FILE_DATA]: REMOTE,
  [TYPES.FILE_END]: REMOTE,
  [TYPES.STREAM_OPEN]: REMOTE,
  [TYPES.STREAM_DATA]: REMOTE,
  [TYPES.STREAM_END]: REMOTE,
  [TYPES.CREDIT]: LOCAL,
  [TYPES.ACK]: LOCAL,
  [TYPES.FILE_ACCEPT]: LOCAL,
  [TYPES.FILE_REJECT]: LOCAL,
};

const MAX_CHANNEL_ID = 0xFFFFFFFF;

export default class PeerHandle extends Emitter {
  // swarm: o Swarm por onde a conexão chegou (autenticação e peer.source).
  // Sem ele (ex.: testes), vale a sala da instância.
  constructor(core, simplePeer, swarm = null) {
    super();
    this.core = core;
    this._swarm = swarm || core._room || null;
    this.peer = simplePeer;
    this.onListenerError = core.onListenerError; // listeners do usuário em peer.on(...)
    this.channel = simplePeer._channel || null;
    this.closed = false;
    this._closeReason = null;   // por que fechou (ver closeReason)
    this.id = simplePeer.id || null;
    this.latency = 0;             // RTT (ms) medido pelo heartbeat
    this.lastSeen = now();        // último frame recebido (qualquer tipo)
    // Último frame enviado/recebido que não é do heartbeat (PING/PONG): o
    // árbitro pula o PING quando há tráfego de verdade nos dois sentidos.
    this._lastTrafficSent = -Infinity;
    this._lastTrafficSeen = -Infinity;
    this._lastPong = -Infinity;   // último PONG válido (latência medida)
    this._heartbeatTimer = null;
    // Espaço de channelIds dividido por paridade para que os dois lados nunca
    // gerem o mesmo id: definido no HELLO (menor peerId = pares, maior = ímpares).
    // O channelId 0 fica reservado para frames de controle (HELLO, RENEGOTIATE...).
    this.ready = false;           // anunciado (peerconnect emitido)
    this._helloReceived = false;
    this.isArbiter = false;       // true se nosso id é o menor: decide a deduplicação
    this._channelParity = null;
    this._channelCounter = 0;
    this.protocolVersion = null;  // versão negociada no HELLO
    // Autenticação opcional por secret (HMAC). Sem secret, vira true no HELLO.
    this.authenticated = false;
    this._nonce = randomHex(16, core.opts.cryptoAdapter && core.opts.cryptoAdapter.randomBytes);
    this._remoteNonce = null;
    this._heldFrames = null;      // frames recebidos durante uma etapa async do handshake
    this._handshakeTimer = unrefTimer(setTimeout(() => {
      if (this.ready || this.closed) return;
      debug('handshake não concluído em %d ms, fechando', HANDSHAKE_TIMEOUT);
      this._close('timeout');
    }, HANDSHAKE_TIMEOUT));
    
    if (core._handles) core._handles.add(this);

    this.flow = new FlowController(this);
    this.msg = new MessagingHandler(this);
    this.files = new FileHandler(this);
    this.streams = new StreamsHandler(this);
    this.media = new MediaHandler(this);

    // sdpTransform público e encadeável (addSdpTransform): substitui o do
    // simple-peer, mantendo o que já houver nele como primeira etapa. Vale para
    // as renegociações (mídia); a oferta/resposta inicial já foi feita pelo
    // cliente do tracker antes desta conexão existir.
    this._sdpTransforms = [];
    const base = typeof this.peer.sdpTransform === 'function' ? this.peer.sdpTransform : (sdp) => sdp;
    this.peer.sdpTransform = (sdp) => this._applySdpTransforms(base(sdp));
    if (typeof core.opts.sdpTransform === 'function') this.addSdpTransform(core.opts.sdpTransform);

    this.peer.on('data', d => this._onData(d));
    this.peer.on('close', () => this._close('connection'));
    this.peer.on('error', (err) => {
      this._close('connection');
    });

    this.peer.on('signal', data => {
      if (this.peer.connected && !this.closed) {
        this.sendRaw(TYPES.RENEGOTIATE, 0, 0, 0, encodeMeta(data));
      }
    });

    // Intercepta o stream nativo completo de áudio/vídeo
    this.peer.on('stream', stream => {
      this.media.handleStream(stream);
    });

    if (this.peer.connected) {
      this._onConnect();
    } else {
      // O simple-peer pode entregar dados do remoto (o HELLO dele) antes do nosso
      // 'connect'; nesse intervalo sendRaw descartaria nossas respostas (AUTH,
      // HELLO_ACK). Os frames ficam guardados até enviarmos nosso HELLO.
      this._heldFrames = [];
      this.peer.once('connect', () => this._onConnect());
    }
  }

  _onConnect() {
    if (this.closed) return;
    this.channel = this.peer._channel;
    const hello = { v: PROTOCOL_VERSION, id: this.core.id, auth: !!this._secret() };
    if (hello.auth) hello.nonce = this._nonce;
    this.sendRaw(TYPES.HELLO, 0, 0, 0, encodeMeta(hello));
    this._releaseFrames();
  }

  nextChannelId() {
    if (this._channelParity === null) {
      throw new PeerlinkError('PROTOCOL', 'Peer handshake not complete');
    }
    const id = this._channelCounter;
    this._channelCounter += 2;
    if (this._channelCounter > MAX_CHANNEL_ID) this._channelCounter = this._firstChannelId();
    return id;
  }

  _firstChannelId() { return this._channelParity === 0 ? 2 : 1; }

  _isLocalChannel(channelId) { return (channelId & 1) === this._channelParity; }

  // Responde à última mensagem recebida deste peer (semântica do P2PT).
  respond(msg, opts = {}) {
    return this.msg.respond(msg, opts);
  }

  sendRaw(type, flags, channelId, seq, payload = null) {
    if (this.closed || !this.peer.connected) return;
    try {
      this.peer.send(encodeFrame(type, flags, channelId, seq, payload));
      if (type !== TYPES.PING && type !== TYPES.PONG) this._lastTrafficSent = now();
    } catch (e) {
      this._close('connection');
    }
  }

  _onData(data) {
    if (this.closed) return;
    this.lastSeen = now();
    const u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
    // Nenhum frame legítimo passa do maior chunkSize permitido.
    if (u8.length > HEADER_SIZE + MAX_PAYLOAD) {
      this.core.emit('error', new PeerlinkError('PROTOCOL', `Frame too large: ${u8.length} bytes`));
      return;
    }
    const frame = decodeFrame(u8);
    if (!frame) {
      this.core.emit('error', new PeerlinkError('PROTOCOL', 'Malformed binary frame received'));
      return;
    }
    if (frame.type !== TYPES.PING && frame.type !== TYPES.PONG) this._lastTrafficSeen = this.lastSeen;

    // Uma etapa assíncrona do handshake está rodando: preserva a ordem dos frames.
    if (this._heldFrames) {
      if (this._heldFrames.length >= MAX_HELD_FRAMES) {
        this.core.emit('error', new PeerlinkError('PROTOCOL', 'Too many frames during handshake'));
        this._close('protocol');
        return;
      }
      this._heldFrames.push(frame);
      return;
    }
    this._handleFrame(frame);
  }

  // Segura os frames recebidos até `promise` terminar e então os processa em ordem.
  _holdFrames(promise) {
    this._heldFrames = [];
    promise.then(() => this._releaseFrames(), (err) => {
      this._heldFrames = null;
      if (this.closed) return;
      const e = new PeerlinkError('AUTH_FAILED', `Handshake failed: ${err && err.message ? err.message : err}`);
      e.cause = err;
      this.core.emit('error', e);
      this._close('auth');
    });
  }

  // Processa, em ordem, os frames guardados por _holdFrames / antes do 'connect'.
  _releaseFrames() {
    const held = this._heldFrames;
    if (!held) return;
    this._heldFrames = null;
    while (held.length && !this.closed) {
      this._handleFrame(held.shift());
      if (this._heldFrames) { // o frame iniciou outra etapa assíncrona
        this._heldFrames.push(...held);
        return;
      }
    }
  }

  _handleFrame(frame) {
    if (this.closed) return;
    if (frame.type === TYPES.HELLO) {
      this._onHello(frame);
      return;
    }

    if (frame.type === TYPES.AUTH) {
      this._onAuth(frame);
      return;
    }

    if (frame.type === TYPES.HELLO_ACK) {
      this._onHelloAck();
      return;
    }

    // O remoto sempre envia HELLO (e AUTH) primeiro (canal ordenado), e o árbitro
    // só envia dados depois do HELLO_ACK; qualquer outro frame antes disso é
    // violação de protocolo — e sem HELLO não há paridade definida.
    if (!this.ready) {
      this.core.emit('error', new PeerlinkError('PROTOCOL', `Frame type ${frame.type} received before HELLO`));
      return;
    }

    const owner = CHANNEL_OWNER[frame.type];
    if (owner) {
      const isLocal = frame.channelId !== 0 && this._isLocalChannel(frame.channelId);
      const isRemote = frame.channelId !== 0 && !isLocal;
      if ((owner === LOCAL && !isLocal) || (owner === REMOTE && !isRemote)) {
        this.core.emit('error', new PeerlinkError('PROTOCOL', `Invalid channelId ${frame.channelId} for frame type ${frame.type}`));
        return;
      }
    }

    this._dispatch(frame);
  }

  // Deduplicação: o mesmo peer pode chegar por várias conexões (um tracker
  // diferente cada). Para os dois lados manterem a MESMA conexão, só o peer de
  // menor id decide (árbitro): aceita a primeira conexão viva e fecha as demais,
  // confirmando a escolhida com HELLO_ACK. O outro lado só registra/anuncia a
  // conexão ao receber o HELLO_ACK.
  _onHello(frame) {
    // HELLO repetido seria uma tentativa de trocar o id/paridade no meio da sessão.
    if (this._helloReceived) return;

    let hello;
    try {
      hello = decodeMeta(frame.payload);
      if (!hello || typeof hello !== 'object') throw new Error('not an object');
    } catch (e) {
      this.core.emit('error', new PeerlinkError('PROTOCOL', 'Invalid HELLO payload'));
      this._close('protocol');
      return;
    }

    // Versão: HELLO sem "v" é da v1 (incompatível). Versões futuras devem
    // continuar aceitando MIN_PROTOCOL_VERSION; a sessão usa a menor das duas.
    const v = hello.v === undefined ? 1 : hello.v;
    if (!Number.isSafeInteger(v) || v < MIN_PROTOCOL_VERSION) {
      this.core.emit('error', new PeerlinkError('PROTOCOL',
        `Incompatible peer protocol version ${v} (this peer speaks ${MIN_PROTOCOL_VERSION}..${PROTOCOL_VERSION})`));
      this._close('protocol');
      return;
    }

    const remoteId = hello.id;
    if (typeof remoteId !== 'string' || remoteId.length === 0 || remoteId.length > 128) {
      this.core.emit('error', new PeerlinkError('PROTOCOL', 'Invalid HELLO peer id'));
      this._close('protocol');
      return;
    }

    // Conectou a si mesmo (o tracker devolveu a própria oferta).
    if (remoteId === this.core.id) {
      this._close('protocol');
      return;
    }

    // Os dois lados precisam concordar sobre usar secret.
    const useAuth = !!this._secret();
    if (hello.auth === true) {
      if (!useAuth) {
        this.core.emit('error', new PeerlinkError('AUTH_FAILED', 'Peer requires a secret, but none is configured'));
        this._close('auth');
        return;
      }
      if (typeof hello.nonce !== 'string' || !NONCE_RE.test(hello.nonce)) {
        this.core.emit('error', new PeerlinkError('PROTOCOL', 'Invalid HELLO nonce'));
        this._close('protocol');
        return;
      }
    } else if (useAuth) {
      this.core.emit('error', new PeerlinkError('AUTH_FAILED', 'Peer did not authenticate with the secret'));
      this._close('auth');
      return;
    }

    this._helloReceived = true;
    this.id = remoteId;
    this.protocolVersion = Math.min(v, PROTOCOL_VERSION);
    this._channelParity = this.core.id < remoteId ? 0 : 1;
    this._channelCounter = this._firstChannelId();
    this.isArbiter = this.core.id < remoteId;

    if (useAuth) {
      this._remoteNonce = hello.nonce;
      // Envia nossa prova; a do remoto chega no frame AUTH dele.
      this._holdFrames(this._sendAuth());
      return;
    }
    this._onAuthenticated();
  }

  // --- API pública da conexão WebRTC -----------------------------------------

  // RTCPeerConnection desta conexão (null se indisponível, ex.: já fechada).
  // Para ajustes avançados: getSenders()/setParameters(), eventos de sinalização...
  get connection() {
    if (this.closed) return null;
    return (this.peer && this.peer._pc) || null;
  }

  // Fingerprints DTLS das duas pontas ('algoritmo valor', minúsculas; '' se
  // indisponível). São as mesmas amarradas à prova do `secret`.
  getFingerprints() {
    return this._fingerprints();
  }

  // Por que a conexão fechou (null enquanto aberta):
  //   local      close() chamado pelo app
  //   timeout    handshake não concluído ou heartbeat sem resposta
  //   connection o WebRTC caiu (close/erro do simple-peer, ICE falhou, envio falhou)
  //   protocol   frame ou handshake inválido, versão incompatível
  //   auth       secret ausente/errado, ou id diferente do esperado no dial
  //   replaced   deduplicação: outra conexão com o mesmo peer ficou no lugar
  //   paused     pause()
  //   destroyed  destroy()
  get closeReason() {
    return this._closeReason;
  }

  // Por onde a conexão chegou: 'room' (sala de start()), 'listen' (alguém
  // discou para nós) ou 'dial' (nós discamos).
  get source() {
    return this._swarm ? this._swarm.mode : 'room';
  }

  // Segredo que autentica esta conexão: o do swarm por onde ela chegou.
  _secret() {
    return this._swarm ? this._swarm.secret : (this.core.opts.secret || null);
  }

  // Estatísticas do RTCPeerConnection (RTCStatsReport), ou null.
  async getStats() {
    const pc = this.connection;
    if (!pc || typeof pc.getStats !== 'function') return null;
    try {
      return await pc.getStats();
    } catch (e) {
      return null;
    }
  }

  // Rota em uso: { type: 'direct' | 'relay', local, remote, protocol,
  // relayProtocol, rtt } a partir do par de candidatos selecionado, ou null
  // enquanto não há par selecionado (ou sem getStats).
  async getConnectionInfo() {
    const stats = await this.getStats();
    if (!stats || typeof stats.forEach !== 'function' || typeof stats.get !== 'function') return null;
    let pair = null;
    stats.forEach((s) => {
      if (!pair && s.type === 'transport' && s.selectedCandidatePairId) pair = stats.get(s.selectedCandidatePairId) || null;
    });
    if (!pair) {
      stats.forEach((s) => {
        if (!pair && s.type === 'candidate-pair' && (s.selected || s.nominated) && s.state === 'succeeded') pair = s;
      });
    }
    if (!pair) return null;
    const local = stats.get(pair.localCandidateId) || {};
    const remote = stats.get(pair.remoteCandidateId) || {};
    const relay = local.candidateType === 'relay' || remote.candidateType === 'relay';
    return {
      type: relay ? 'relay' : 'direct',
      local: local.candidateType || null,     // host | srflx | prflx | relay
      remote: remote.candidateType || null,
      protocol: local.protocol || null,        // udp | tcp
      relayProtocol: local.relayProtocol || null, // udp | tcp | tls (só com relay local)
      rtt: Number.isFinite(pair.currentRoundTripTime) ? Math.round(pair.currentRoundTripTime * 1000) : null
    };
  }

  // Acrescenta uma transformação ao SDP das próximas ofertas/respostas desta
  // conexão (renegociações, ex.: ao adicionar mídia). As transformações rodam
  // na ordem em que foram adicionadas. Retorna uma função que a remove.
  addSdpTransform(fn) {
    if (typeof fn !== 'function') throw new TypeError('addSdpTransform expects a function (sdp) => sdp');
    this._sdpTransforms.push(fn);
    return () => {
      const i = this._sdpTransforms.indexOf(fn);
      if (i !== -1) this._sdpTransforms.splice(i, 1);
    };
  }

  // Uma transformação que lança ou não devolve string é ignorada (o SDP segue
  // sem ela) e reportada como 'error' LISTENER: nunca derruba a negociação.
  _applySdpTransforms(sdp) {
    let out = sdp;
    for (const fn of this._sdpTransforms.slice()) {
      try {
        const r = fn(out, this);
        if (typeof r === 'string') out = r;
        else throw new TypeError('sdpTransform must return a string');
      } catch (err) {
        this.core.onListenerError(err, 'sdpTransform');
      }
    }
    return out;
  }

  _fingerprints() {
    const pc = this.peer && this.peer._pc;
    try {
      return { local: fingerprintOf(pc && pc.localDescription), remote: fingerprintOf(pc && pc.remoteDescription) };
    } catch (e) {
      return { local: '', remote: '' };
    }
  }

  _authParties() {
    const fp = this._fingerprints();
    return {
      local: { id: this.core.id, nonce: this._nonce, fingerprint: fp.local },
      remote: { id: this.id, nonce: this._remoteNonce, fingerprint: fp.remote }
    };
  }

  async _sendAuth() {
    const { local, remote } = this._authParties();
    const proof = await this.core.opts.cryptoAdapter.hmacSha256(this._secret(), authMessage(local, remote));
    this.sendRaw(TYPES.AUTH, 0, 0, 0, encodeMeta({ proof }));
  }

  _onAuth(frame) {
    if (!this._secret() || !this._helloReceived || this.authenticated) {
      this.core.emit('error', new PeerlinkError('PROTOCOL', 'Unexpected AUTH'));
      this._close('protocol');
      return;
    }
    let proof;
    try {
      proof = decodeMeta(frame.payload).proof;
    } catch (e) {}
    if (typeof proof !== 'string' || !PROOF_RE.test(proof)) {
      this.core.emit('error', new PeerlinkError('PROTOCOL', 'Invalid AUTH payload'));
      this._close('protocol');
      return;
    }
    this._holdFrames(this._verifyAuth(proof));
  }

  async _verifyAuth(proof) {
    const { local, remote } = this._authParties();
    const expected = await this.core.opts.cryptoAdapter.hmacSha256(this._secret(), authMessage(remote, local));
    if (this.closed) return;
    if (!safeEqual(proof, expected)) {
      debug('peer %s falhou na autenticação', shortId(this.id));
      const err = new PeerlinkError('AUTH_FAILED', 'Peer failed to prove the shared secret');
      err.peerId = this.id;
      this.core.emit('error', err);
      this._close('auth');
      return;
    }
    this._onAuthenticated();
  }

  // HELLO (e, com secret, AUTH) conferidos: o árbitro decide a deduplicação.
  _onAuthenticated() {
    this.authenticated = true;
    if (!this.isArbiter) return; // aguarda o HELLO_ACK do árbitro

    const remoteId = this.id;
    const existing = this.core.peers.get(remoteId);
    if (existing && existing !== this) {
      if (existing.isAlive()) {
        // Já temos uma conexão viva com este peer: descarta a nova.
        this._close('replaced');
        return;
      }
      // Conexão antiga morta mas ainda não detectada: a nova a substitui.
      existing._close('replaced');
    }

    this.sendRaw(TYPES.HELLO_ACK, 0, 0, 0);
    this._announce();
  }

  _onHelloAck() {
    if (!this._helloReceived || !this.authenticated || this.isArbiter || this.ready) {
      this.core.emit('error', new PeerlinkError('PROTOCOL', 'Unexpected HELLO_ACK'));
      return;
    }
    // O árbitro escolheu esta conexão. Uma antiga ainda registrada aqui está
    // obsoleta (o árbitro já a descartou): substitui.
    const existing = this.core.peers.get(this.id);
    if (existing && existing !== this) existing._close('replaced');
    this._announce();
  }

  _announce() {
    // Handshake terminou depois de pause()/destroy(): a conexão não tem mais sala.
    if (this.core.paused || this.core.destroyed) {
      this._close(this.core.destroyed ? 'destroyed' : 'paused');
      return;
    }
    // O swarm pode recusar a conexão (dial com expectId diferente do id remoto).
    const swarm = this._swarm;
    if (swarm && typeof swarm.acceptPeer === 'function' && !swarm.acceptPeer(this)) {
      this._close('auth');
      return;
    }
    clearTimeout(this._handshakeTimer);
    this._handshakeTimer = null;
    this.ready = true;
    this.core.peers.set(this.id, this);
    debug('peer %s conectado (%s)', shortId(this.id), this.isArbiter ? 'árbitro' : 'não árbitro');
    this._startHeartbeat();
    this.core.emit('peerconnect', this);
    if (swarm && typeof swarm.onPeerConnect === 'function') swarm.onPeerConnect(this);
  }

  // Heartbeat: PING no canal 0; o remoto devolve PONG com o mesmo timestamp, o
  // que dá a latência (RTT). Qualquer frame recebido conta como sinal de vida;
  // sem nenhum por heartbeatTimeout, a conexão é dada como morta e fechada (o
  // ICE pode levar bem mais tempo para perceber).
  _startHeartbeat() {
    const { heartbeatInterval: interval, heartbeatTimeout: timeout } = this.core.opts;
    if (!interval) return;
    this.lastSeen = now();
    this._heartbeatTimer = unrefTimer(setInterval(() => {
      if (this.closed) return;
      const silent = now() - this.lastSeen;
      if (silent > timeout) {
        debug('peer %s sem resposta há %d ms, fechando', shortId(this.id), Math.round(silent));
        this._close('timeout');
        return;
      }
      if (this._shouldPing(interval, timeout)) this._sendPing();
    }, interval));
  }

  // Antes, os dois lados faziam PING a cada intervalo (PING + PONG de cada
  // lado). Agora, quando o timeout dá folga (≥ 3 intervalos, como no padrão):
  //   - só o árbitro faz o PING periódico, e o pula se houve tráfego nos dois
  //     sentidos no último intervalo (os dois lados já têm sinal de vida);
  //   - o outro lado só faz PING se ficou mais de 1,5 intervalo sem ouvir nada
  //     (reserva) ou para atualizar a própria latência a cada LATENCY_REFRESH.
  // No pior caso cada lado fica ~2 intervalos + RTT sem ouvir o outro, dentro
  // do timeout. Compatível com versões antigas: todo peer responde a PING, e
  // as antigas continuam fazendo PING sempre.
  _shouldPing(interval, timeout) {
    if (timeout < 3 * interval) return true; // sem folga: comportamento antigo
    const t = now();
    const silent = t - this.lastSeen;
    if (this.isArbiter) {
      const busy = t - this._lastTrafficSeen < interval && t - this._lastTrafficSent < interval;
      return !busy;
    }
    return silent > 1.5 * interval || t - this._lastPong > LATENCY_REFRESH;
  }

  _sendPing() {
    const payload = new Uint8Array(PING_PAYLOAD_SIZE);
    new DataView(payload.buffer).setFloat64(0, now(), false);
    this.sendRaw(TYPES.PING, 0, 0, 0, payload);
  }

  _onPong(payload) {
    if (!payload || payload.byteLength !== PING_PAYLOAD_SIZE) return;
    const sentAt = new DataView(payload.buffer, payload.byteOffset, PING_PAYLOAD_SIZE).getFloat64(0, false);
    const rtt = now() - sentAt;
    // Ignora PONG forjado/antigo (timestamp no futuro ou absurdo).
    if (!Number.isFinite(rtt) || rtt < 0 || rtt > 10 * 60 * 1000) return;
    this.latency = Math.round(rtt);
    this._lastPong = now();
  }

  // Há transferência em andamento (mensagem de vários frames, arquivo, stream
  // ou mídia)? Usado para não fechar uma conexão no meio de uma transferência.
  isBusy() {
    if (this.closed) return false;
    const m = this.msg, s = this.streams;
    const localStreams = this.peer && Array.isArray(this.peer.streams) ? this.peer.streams.length : 0;
    return m.inFlight.size > 0 || m.recvBuffers.size > 0 || this.files.transfers.size > 0 ||
      s.streams.size > 0 || s.writers.size > 0 || s.closing.size > 0 ||
      this.media.activeStreams.size > 0 || localStreams > 0;
  }

  isAlive() {
    if (this.closed || !this.peer.connected) return false;
    const { heartbeatInterval, heartbeatTimeout } = this.core.opts;
    return !heartbeatInterval || now() - this.lastSeen <= heartbeatTimeout;
  }

  _dispatch(frame) {
    if (frame.type === TYPES.CREDIT) {
      if (frame.payload && frame.payload.byteLength >= 4) {
        const amount = new DataView(frame.payload.buffer, frame.payload.byteOffset).getUint32(0, false);
        this.flow.addCredits(frame.channelId, amount);
      }
      return;
    }

    if (frame.type === TYPES.MSG) {
      this.msg.handleMsg(frame, false);
    } else if (frame.type === TYPES.MSG_REPLY) {
      this.msg.handleMsg(frame, true);
    } else if (frame.type === TYPES.FILE_OFFER) {
      this.files.handleOffer(frame);
    } else if (frame.type >= 0x11 && frame.type <= 0x14) {
      this.files.handleControl(frame.type, frame);
    } else if (frame.type === TYPES.STREAM_OPEN) {
      this.streams.handleOpen(frame);
    } else if (frame.type === TYPES.STREAM_DATA) {
      this.streams.handleData(frame);
    } else if (frame.type === TYPES.STREAM_END) {
      this.streams.handleEnd(frame);
    } else if (frame.type === TYPES.ACK) {
      // channelIds são únicos: no máximo um dos handlers conhece o canal
      this.msg.handleAck(frame);
      this.files.handleControl(frame.type, frame);
      this.streams.handleAck(frame);
    } else if (frame.type === TYPES.ABORT) {
      this.msg.handleAbort(frame);
      this.files.handleControl(frame.type, frame);
      this.streams.handleAbort(frame);
    } else if (frame.type === TYPES.MEDIA_INFO) {
      this.media.handleMediaInfo(frame);
    } else if (frame.type === TYPES.PING) {
      // Devolve o mesmo payload (só no tamanho esperado).
      if (frame.payload && frame.payload.byteLength === PING_PAYLOAD_SIZE) {
        this.sendRaw(TYPES.PONG, 0, 0, 0, frame.payload);
      }
    } else if (frame.type === TYPES.PONG) {
      this._onPong(frame.payload);
    } else if (frame.type === TYPES.RELAY) {
      if (this.core._relayMsg) this.core._relayMsg.receiveFromPeer(this, frame.payload);
    } else if (frame.type === TYPES.RENEGOTIATE) {
      let signalData;
      try {
        signalData = decodeMeta(frame.payload);
      } catch (e) {
        this.core.emit('error', new PeerlinkError('PROTOCOL', 'Invalid RENEGOTIATE payload'));
        return;
      }
      try {
        this.peer.signal(signalData);
      } catch (e) {
        const err = new PeerlinkError('PROTOCOL', `Renegotiation failed: ${e && e.message ? e.message : e}`);
        err.cause = e;
        this.core.emit('error', err);
      }
    } else {
      this.core.emit('error', new PeerlinkError('PROTOCOL', `Unknown frame type: ${frame.type}`));
    }
  }

  // Fecha a conexão a pedido do app.
  close() {
    this._close('local');
  }

  _close(reason) {
    if (this.closed) return;
    this.closed = true;
    this._closeReason = reason;
    clearInterval(this._heartbeatTimer);
    this._heartbeatTimer = null;
    clearTimeout(this._handshakeTimer);
    this._handshakeTimer = null;
    this._heldFrames = null;
    if (this.core._handles) this.core._handles.delete(this);
    let removed = false;
    if (this.id && this.core.peers.get(this.id) === this) {
      this.core.peers.delete(this.id);
      removed = true;
    }
    if (this.ready) debug('peer %s fechado', shortId(this.id));
    this.flow.destroy();
    this.msg.destroy();
    this.files.destroy();
    this.streams.destroy();
    this.media.destroy();

    try {
      this.peer.destroy();
    } catch (e) {}

    this.emit('close');
    // Só emite peerclose para quem recebeu peerconnect (conexões duplicadas
    // descartadas ou que falharam no handshake nunca foram anunciadas).
    if (this.ready) this.core.emit('peerclose', this, reason);
    // Ficou sem peers: volta a procurar com mais frequência.
    if (removed && typeof this.core._onPeerRemoved === 'function') this.core._onPeerRemoved(this);
    // Autenticada mas descartada pela deduplicação: já havia conexão viva com
    // este peer. Avisa o swarm (dial termina com a conexão existente).
    if (!this.ready && this.authenticated && this._swarm && typeof this._swarm.onDuplicate === 'function') {
      const existing = this.id && this.core.peers.get(this.id);
      if (existing && existing !== this && existing.isAlive()) this._swarm.onDuplicate(existing);
    }
  }
}