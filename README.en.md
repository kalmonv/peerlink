# Peerlink 🌐

[🇧🇷 Português](README.md) · 🇺🇸 English

Peerlink is a P2P library for **browsers and Node.js**. Peers using the same room identifier find each other through WebTorrent trackers and then talk directly over **WebRTC**. It handles:

- messages with delivery confirmation and chained replies;
- files of any size, with SHA-256 verification;
- data streams with backpressure;
- audio and video (in the browser).

You run no server of your own: the tracker only introduces peers, and data goes straight from peer to peer, encrypted with DTLS. For large rooms, an optional [relay server](#-relay-server-large-rooms) carries room messages over a single WebSocket connection, and WebRTC is left for files, streams and media.

---

## 📋 Contents

- [How it works](#-how-it-works)
- [Installation](#-installation)
- [Quick start](#-quick-start)
- [Relay server (large rooms)](#-relay-server-large-rooms)
- [API reference](#-api-reference)
- [STUN and TURN](#-stun-and-turn)
- [Limitations](#-limitations)
- [Security](#-security)
- [Tests and debugging](#-tests-and-debugging)

---

## ⚙️ How it works

1. **Discovery:** the `identifier` becomes an *info hash* (SHA-1, or an HMAC with `secret`), which is announced to WebTorrent trackers over WebSocket. The tracker relays WebRTC offers (SDP) between peers in the same room. Each offer is expensive (an `RTCPeerConnection` that gathers STUN/TURN candidates), so offers are only generated when they are useful: in an empty room, or when every peer in the room is already connected, announces carry no offers, and whoever arrives later makes the offer ([`offersWhenConnected` and `targetPeers`](#new-peerlinkoptions)). With a [direct connection](#direct-connection-contacts), the address comes from a contact secret, and only the caller makes offers.
2. **Connection:** each pair of peers opens a WebRTC DataChannel. A handshake (HELLO) exchanges ids and the protocol version, plus the secret proof when `secret` is set. Duplicate connections to the same peer are dropped deterministically.
3. **Protocol:** binary frames with a 9-byte header (type, flags, channel, sequence) run over the DataChannel. Every message, file and stream gets its own channel, so many can run at once without mixing.
4. **Flow control:** each channel has a 512 KiB credit window. The receiver only returns credit when its consumer reads the data, so a slow consumer slows the sender down instead of exhausting memory. Credit is returned in 64 KiB batches, and never after the channel ends (a small message only gets the ACK).
5. **Reliability:**
   - The receiver acknowledges (ACK) messages, files (after checking size and hash) and the end of streams.
   - A heartbeat measures latency and detects dead peers. Only one side of each connection (the one with the lower id) sends the periodic PING, and it is skipped while there is traffic in both directions. The other side only pings as a fallback or to measure its own latency (every 30 s).

---

## 📦 Installation

```bash
npm install @kalmonv/peerlink
```

**Browser:** works with any bundler (Vite, webpack, …), which picks `dist/browser.js` automatically. Without a bundler:

```html
<!-- ESM -->
<script type="module">
  import Peerlink from 'https://esm.sh/gh/kalmonv/peerlink/dist/browser.js';
</script>

<!-- or a classic script: window.Peerlink -->
<script src="https://unpkg.com/@kalmonv/peerlink/dist/peerlink.iife.js"></script>
```

**Node.js (18+):** Node has no built-in WebRTC, so also install [`@roamhq/wrtc`](https://www.npmjs.com/package/@roamhq/wrtc):

```bash
npm install @kalmonv/peerlink @roamhq/wrtc
```

`@roamhq/wrtc` ships binaries for Linux, macOS and Windows x64, but not for Windows ARM64. Without it, `start()` fails with `WRTC_MISSING`. You can pass another implementation in `options.wrtc`.

| Feature | Browser | Node.js | Notes |
| --- | :---: | :---: | --- |
| Tracker discovery | ✅ | ✅ | WebTorrent trackers over WebSocket (`wss://`). |
| Messages (`send`) | ✅ | ✅ | Text, JSON or bytes. |
| Files (`sendFile`) | ✅ | ✅ | Browser: `File`/`Blob`. Node: path, `Readable` or bytes. |
| Streams (`createStream`) | ✅ | ✅ | Web Streams; `toNodeReadable`/`fromNodeReadable` in Node. |
| Media (`sendMedia`) | ✅ | ❌ | Requires `getUserMedia`/`getDisplayMedia` (throws `UNSUPPORTED` in Node). |

---

## 🚀 Quick start

### Connect and exchange messages

```javascript
import Peerlink from '@kalmonv/peerlink';

const p = new Peerlink({ identifier: 'my-room' });

p.on('peerconnect', async (peer) => {
  console.log('Connected to', peer.id);
  await p.send(peer, 'Hello!');                // resolves once the peer acknowledges it
  const [, answer] = await p.send(peer, { question: 'how are you?' }, { awaitReply: true });
  console.log('Answer:', answer);
});

p.on('msg', (peer, msg) => {
  console.log(`${peer.id}:`, msg.data);        // string, JSON value or Uint8Array
  if (msg.data?.question) msg.reply('great');
});

await p.start();
```

Replies can be answered too, so a conversation can go back and forth:

```javascript
const [, name, m1] = await p.send(peer, 'What is your name?', { awaitReply: true });
const [, age] = await m1.reply('And your age?', { awaitReply: true });

// on the other side
p.on('msg', async (peer, msg) => {
  if (msg.data === 'What is your name?') {
    const [, , m2] = await msg.reply('Ana', { awaitReply: true });
    await m2.reply(30);
  }
});

// P2PT-style shortcut: replies to the last message received from that peer.
await peer.respond('Thanks!');
```

### Files

```javascript
// Send (browser: File/Blob; Node: path, Readable or Uint8Array)
const tx = p.sendFile(peer, input.files[0]);
tx.on('progress', ({ sent, total, speed }) => console.log(`${Math.round(sent / total * 100)}%`));
await tx.promise;   // resolves on the ACK: the receiver checked size and SHA-256 (not that it is on disk yet)

// Receive
p.on('file', async (peer, offer) => {
  if (offer.size > 100e6) return offer.reject('too big');
  const incoming = await offer.accept();
  // Read right after accepting: data only flows while it is being read.
  const blob = await incoming.blob();          // loads the whole file into memory
  // await incoming.saveTo('./received.bin');  // Node: write to disk in chunks
  // await offer.accept('./received.bin');     // Node: accept and write straight to disk
  // await incoming.saveTo(fileHandle);        // browser: OPFS (see below)
});
```

#### Checking the content against a known hash

`fileOptions.verifyHash` compares the computed SHA-256 with the hash sent by the **sender itself** at the end. That catches corruption, but not a malicious sender: it can send different content together with that content's hash. When the receiver already knows which hash the file must have (for example, because it came in a signed message), pass it as `expectedHash`:

```javascript
p.on('file', async (peer, offer) => {
  const incoming = await offer.accept({ expectedHash }); // hex, 64 characters
  const blob = await incoming.blob();  // rejects with HASH_MISMATCH if the content differs
  console.log(incoming.hash);          // computed SHA-256 (hex), set at the end
});

// The sender may declare the hash in the offer; the receiver then refuses before any
// byte is sent if it differs from the expected one (offer.sha256).
p.sendFile(peer, blob, { sha256: fileHash });
```

- The hash is computed in chunks (constant memory), even with `verifyHash: false`, and compared with `expectedHash`, never with the sender's hash.
- The sender's `tx.promise` resolves on the ACK, which confirms size and hash, **not** that the file is already on the receiver's disk: the ACK goes out as soon as the last byte is checked, while the destination may still be writing. Whoever needs to know when the file was written must wait for the receiver's `saveTo()` (or `accept(dest)`).
- On a mismatch the transfer fails with `HASH_MISMATCH`: the sender gets no ACK (its `tx.promise` rejects with `HASH_MISMATCH`), `done` is not emitted, and `stream`/`blob()`/`saveTo()` end with an error, never with a normal end.
- If the offer carries an `offer.sha256` that differs from `expectedHash`, `accept()` rejects with `HASH_MISMATCH` and refuses the offer (the sender gets `REJECTED`).
- `incoming.hash` is set before the `stream` ends and before `done`. Without `expectedHash` it is set when the sender's hash is verified (`verifyHash`), and stays `null` when nothing is computed.
- The `stream` delivers data as it arrives, before the final check: a consumer that writes to disk must handle the error at the end and discard what it wrote.

#### Writing straight to a destination (large files)

`blob()` gathers the whole file in memory, up to `fileOptions.maxBlobSize` (512 MiB by default). Above that it rejects with `TOO_LARGE`: if the size was declared, before reading any byte, and the transfer is still usable with `saveTo()` or `stream`; if the size is unknown, the transfer is canceled once it passes the limit. For large files use `saveTo(dest)` (or `accept(dest, options)`), which writes in chunks with backpressure: the sender only sends what the destination has already taken, so memory is bounded by the flow-control window (512 KiB) plus the destination's own buffers. In a test writing 200 MB to disk in Node, retained memory stayed between 5 and 25 MiB.

| Destination | Where | On failure |
| --- | --- | --- |
| path (`string`) | Node | Data goes to a hidden temporary file in the same folder (`.name.peerlink-tmp`), which is fsynced and renamed to the final name only after size and hash have been checked. On failure the temporary file is deleted and **the destination file stays as it was** (or still does not exist). Resuming and `keepPartial` write straight to the destination (see Resuming). |
| Node `Writable` | Node | The `Writable` is destroyed with the error. It receives the bytes before the hash is checked. |
| `WritableStream` | Node and browser | `abort(error)` is called; `close()` never is. It receives the bytes before the hash is checked. |
| `FileSystemFileHandle` (OPFS) | browser | Written through `createWritable()`; on failure, `abort()` discards everything written and the file stays as it was. |

```javascript
// Browser: OPFS
const root = await navigator.storage.getDirectory();
p.on('file', async (peer, offer) => {
  const handle = await root.getFileHandle(`${expectedHash}.bin`, { create: true });
  try {
    await offer.accept(handle, { expectedHash }); // resolves once written
  } catch (err) {
    // drop, cancel or HASH_MISMATCH: nothing was committed to the file
  }
});
```

- The destination is only closed (`close()`, which is the commit for a `FileSystemWritableFileStream` and the rename for a Node path) after size and hash have been checked. On any failure (drop, cancel, `HASH_MISMATCH`, write error) it gets `abort()` and `saveTo()` rejects.
- If the destination fails to write (disk full, permission), the transfer is canceled and the sender gets `ABORTED`.
- With a path or a `FileSystemFileHandle`, the sender only gets the delivery confirmation (and `'done'` is only emitted) after the destination confirmed the write. If the commit fails (e.g. rename refused, disk full on flush), the sender gets `ABORTED` instead of `done`, and can keep its copy.
- In Node, a fresh download to a path never leaves unverified content at the destination: while the transfer runs, anyone reading the destination sees the previous content. The exceptions are `keepPartial` and resuming, where the destination is already a partial (see Resuming).
- Two receptions to the same path at the same time, in the same process: the second is refused before touching the file.
- Generic `WritableStream` and `Writable` destinations receive data as it arrives, before verification: if another part of the app uses the destination, write somewhere temporary and only use it once `saveTo()` resolves.
- In the browser, a path (`string`) passed to `accept()` is ignored, as before; `saveTo(path)` throws `UNSUPPORTED`.

**`createWritable()` support:** Chrome/Edge 86+, Firefox 111+ and Safari 26+ (macOS and iOS). On Safari/iOS before 26, OPFS can only be written with `createSyncAccessHandle()`, which exists only inside a Worker. The alternative is to build your own `WritableStream` in the Worker that writes through the sync handle, and pass it to `saveTo()` (a `WritableStream` can be transferred to the page with `postMessage`, or the whole receive can run in the Worker):

```javascript
// worker.js
const root = await navigator.storage.getDirectory();
const handle = await root.getFileHandle('file.part', { create: true });
const access = await handle.createSyncAccessHandle();
let pos = 0;
const dest = new WritableStream({
  write(chunk) { pos += access.write(chunk, { at: pos }); },
  close() { access.flush(); access.close(); },
  abort() { access.close(); }   // bytes already written stay in the file
});
```

#### Resuming an interrupted transfer

If the connection drops, the receiver can ask for just what is missing. The receiver picks the point (`offset`) in `accept()` itself: no extra message between the applications, and any peer serving the same file can complete the transfer.

```javascript
// Browser (OPFS)
p.on('file', async (peer, offer) => {
  const handle = await root.getFileHandle(`${expectedHash}.part`, { create: true });
  const partial = await handle.getFile();
  const offset = offer.resumable && partial.size < offer.size ? partial.size : 0;
  try {
    await offer.accept(handle, {
      expectedHash,
      offset,                                  // 0 = from the start
      prefix: offset > 0 ? partial : undefined, // the bytes [0, offset) we already have
      keepPartial: true                        // on a drop, keep what arrived
    });
    // done and verified: rename/move the .part
  } catch (err) {
    if (err.code === 'HASH_MISMATCH') await root.removeEntry(`${expectedHash}.part`);
  }
});

// Node
const partial = `./received/${expectedHash}.part`;
const have = fs.existsSync(partial) ? fs.statSync(partial).size : 0;
await offer.accept(partial, have > 0 && offer.resumable && have < offer.size
  ? { expectedHash, offset: have, prefix: partial }
  : { expectedHash });
```

- **Nothing changes for the sender:** `sendFile` marks the offer as `offer.resumable` when the size is known and the source can start mid-way (`File`/`Blob`, `Uint8Array`, or a path in Node). Streams are not resumable. The sender only reads from `offset` on, and `tx.offset` tells where it started.
- **`accept({ offset })` rules:** requires `offer.resumable` (else `UNSUPPORTED`), `0 < offset < size` (else `RangeError`), `expectedHash` and `prefix`. These failures do not consume the offer: you can call `accept()` again, for example from zero.
- **`prefix`:** exactly the first `offset` bytes. It can be a `Blob`/`File` (in OPFS, `await handle.getFile()`), a `Uint8Array`, a `ReadableStream` or, in Node, a path or `Readable`. It is read in chunks (constant memory) to recompute the hash of the whole file before asking for the rest. The SHA-256 state is not saved across sessions, because neither `@noble/hashes` nor Node's `crypto` offer a stable format for it; the cost is re-reading the prefix locally, about 3 to 10 s per GB in the browser.
- **Destination:** with a path or a `FileSystemFileHandle`, the file is cut at `offset` and writing continues from there, keeping the beginning. In Node, the path must have at least `offset` bytes (otherwise `RangeError`, without touching it), and the rest is written straight into it, without copying the partial (which would block the process with multi-GB partials). On failure, the destination goes back to just the first `offset` bytes; if the process dies midway, what arrived stays in the destination and the next resume continues from its size. With a `WritableStream` or `Writable`, positioning the destination is up to the application. The `stream` (and `blob()`) delivers only the bytes from `offset` on.
- **`keepPartial: true`:** on an interruption (`PEER_CLOSED`, `ABORTED`, `TIMEOUT`), the destination is closed instead of aborted, and what arrived stays written. In OPFS this is required, because `abort()` discards the whole session. Invalid content (`HASH_MISMATCH`) still aborts the destination. For a Node path, the bytes go straight to the final name for the whole transfer, so not even a process crash loses what already arrived. Use a temporary name (`.part`): the partial has not been verified.
- `progress` (on both sides) reports absolute values: `received`/`sent` already include the `offset`.
- **A corrupted prefix is only detected at the end**, with `HASH_MISMATCH`, after downloading the rest. With `keepPartial`, when resuming into a Node path or a `FileSystemFileHandle`, the destination is emptied (0 bytes) and the error carries `partialDiscarded: true`: the next attempt starts over instead of downloading the rest and failing again. In other cases, discard the partial yourself.
- **On a resumed transfer, a `HASH_MISMATCH` does not identify which peer sent the bad content.** The prefix may have come from another peer, in an earlier attempt. Discard the partial and decide, in the application, whether to avoid any of the peers involved. Finding the bad block (and the peer) would need per-block hashes, which is out of scope.
- **Compatibility:** resuming uses protocol version 3 (peerlink 1.2+). With a 1.1 peer (protocol v2) the connection works as before, without resuming: a 1.1 sender never marks `resumable`, and a 1.2 peer never marks `resumable` for a 1.1 receiver.

### Streams

```javascript
// Sender: a one-way WritableStream (us → peer)
const writable = await p.createStream(peer, { name: 'log' });
const writer = writable.getWriter();
await writer.write(new TextEncoder().encode('line 1\n'));
await writer.close();   // resolves when the receiver acknowledges the end

// Receiver
p.on('stream', async (peer, readable, meta) => {
  const reader = readable.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    console.log(meta.name, new TextDecoder().decode(value));
  }
});
```

### Audio and video (browser)

```javascript
const media = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
const session = p.sendMedia(peer, media, { kind: 'camera' });
// session.stop() ends it

p.on('media', (peer, stream, meta) => {
  const video = Object.assign(document.createElement('video'), { srcObject: stream, autoplay: true });
  document.body.append(video);
});
```

### Node.js

```javascript
import Peerlink, { toNodeReadable } from '@kalmonv/peerlink';   // CommonJS: require('@kalmonv/peerlink').default

const p = new Peerlink({ identifier: 'my-room' });
p.on('peerconnect', (peer) => p.sendFile(peer, './report.pdf'));
p.on('file', (peer, offer) => offer.accept(`./received/${offer.name}`));
await p.start();
```

See also [`examples/`](examples): sending a file between two Node processes, and a browser chat.

### Direct connection (contacts)

To talk to one specific person without a shared room: whoever wants to be found listens at a secret address, and whoever has the secret dials it.

```javascript
// Once: Alice creates her contact secret and hands it to whoever may call her,
// over a safe channel (QR code, invite...), together with her id.
const secret = Peerlink.generateSecret();

// Alice: become reachable (needs neither identifier nor start())
const alice = new Peerlink({ id: alicesFixedId });
alice.on('peerconnect', (peer) => {
  if (peer.source === 'listen') console.log('call from', peer.id);
});
await alice.listen({ secret });

// Bob: call Alice
const bob = new Peerlink();
const peer = await bob.dial({ secret, expectId: alicesFixedId });   // TIMEOUT after 30 s
await bob.send(peer, 'hi!');
```

- **The address changes every day.** On the tracker it is `HMAC-SHA256(secret, "peerlink-direct|" + epoch)`, with a 24 h epoch (`addressPeriod`). For 15 min before and after the switch (`addressSkew`), the listener is at both addresses. The tracker never sees the secret, and addresses from different days have no visible link to each other.
- **Almost free:** the listener never makes offers. The caller first only checks the address and makes offers only if someone is there. Calling someone who is offline creates no `RTCPeerConnection`.
- **Once connected, the caller leaves the address;** the connection stays.
- **One secret per instance.** It is the listener's "contact card": all their contacts dial with it. To revoke someone's access, generate a new secret and hand it out again. `listen()` with another secret replaces the previous one.
- **Works alongside the room.** The same instance can be in a room (`start()`) and listen; `pause()` and `resume()` apply to both. A contact who is also in the room does not get a duplicate connection.
- **Identity is up to the app.** Peerlink proves the other side knows the secret, not who they are ([Security](#-security)).

---

## 📡 Relay server (large rooms)

Without a relay, the room is a full mesh: every peer connects to every other one, which caps a room at a few dozen people. With the `relay` option, each peer keeps **a single WebSocket connection** to a server that forwards room messages, and WebRTC is used only for what needs a direct connection (files, streams, voice and video), opened on demand with `connectTo`.

```javascript
const p = new Peerlink({
  identifier: 'my-app/room-1',
  secret,                                         // recommended: encrypts everything that goes through the server
  relay: { urls: ['wss://relay.example.com'] },
});

p.on('broadcast', ({ from, topic, data }) => show(from, data));
p.on('direct', ({ from, data }) => handleRequest(from, data));

await p.start();                                  // joins the relay room (the tracker is not used)
p.subscribe('channel:general');                   // topics: only subscribers receive

await p.broadcast({ text: 'hi, room' });          // to the whole room
await p.broadcast({ typing: true }, { topic: 'channel:general' });
await p.sendTo(otherPeerId, { request: 'summary' }); // to one peer, no WebRTC connection

const peer = await p.connectTo(otherPeerId);      // direct WebRTC, signaled through the relay
p.sendFile(peer, file);
```

- **One copy per send.** The sender produces one copy and each peer receives one, in a single hop. The server does the fan-out.
- **With `secret`, the server can neither read nor forge anything.** Content and topic names are encrypted (AES-256-GCM, key derived from the secret). Receivers check the sender, topic, type and timestamp (±60 s), and drop replays. The server still sees metadata: who is in the room, when, message sizes and who opens direct connections with whom.
- **Fire and forget.** `broadcast` and `sendTo` resolve when the message leaves for the server, with no delivery receipt, and the server stores nothing. Apps that need guarantees recover what was missed themselves. A `sendTo` to someone not in the room produces a `relaywarning` with `UNREACHABLE`.
- **Pacing.** The server limits each socket's message rate and bytes. Peerlink knows those limits and spaces its sends: in a burst, promises take longer to resolve and nothing is lost. With more than 1000 sends queued, new ones reject with `RELAY_FAILED`.
- **Presence (optional).** With `relay.presence: true`, `relayPeers` lists who is in the room and `relayjoin`/`relayleave` report changes. Ids are declared: identity is still up to the app.
- **Order.** Between one sender and one receiver, messages arrive in the order they were sent.
- **Automatic reconnection**, with a randomized wait (the whole room does not come back at the same instant when the server restarts) and zombie-socket detection. Subscribed topics survive drops, `pause`/`resume` and room changes.
- **`connectTo`** opens a WebRTC connection to a specific peer (`peer.source === 'relay'`), with the usual handshake and `secret` proof. If both sides call it at the same time, a single connection remains. With `acceptConnections: false`, the peer refuses (`REJECTED`).
- **Without a server:** by default (`fallback: 'none'`), Peerlink only keeps reconnecting, and `broadcast` rejects with `RELAY_FAILED`. With `fallback: 'room'`, after 5 to 15 s without the relay the room falls back to the tracker (full mesh) and `broadcast`/`sendTo` go over WebRTC connections. Use `'room'` only if the app's rooms are small: in a large room, everyone would hit the tracker at once.

> **⚠️ Turning on the relay is a migration of the whole app.** While the relay is up, the instance does not join the tracker, and the relay room has a different hash. Clients with and without the relay in the same room **do not see each other**, with no error. And `peers` lists only open WebRTC connections (`connectTo`, `listen`, `dial` and degraded mode), not the room: to talk to the room, use `broadcast`. The relay has no room roster; presence is up to the app.

The server protocol (frames, limits, security) is described in [`servidor.md`](servidor.md) (Portuguese), and the reference server lives in [`servidor/`](servidor).

---

## 📖 API reference

Full typings are in [`types/index.d.ts`](types/index.d.ts). Events are typed in `on`/`once`/`off`.

### `new Peerlink(options)`

| Option | Default | Description |
| --- | --- | --- |
| `identifier` | — (required) | Room: peers with the same identifier find each other. |
| `id` | random | Fixed instance id (40 hex): the tracker peerId and the HELLO id. It is declared, not proven. |
| `trackers` | `openwebtorrent`, `webtorrent.dev` | WebSocket URLs of WebTorrent trackers. |
| `secret` | — | Shared secret: the room is derived from it and peers must prove it ([Security](#-security)). |
| `rtcConfig` | public STUN | `RTCPeerConnection` configuration ([STUN and TURN](#-stun-and-turn)). |
| `wrtc` | `@roamhq/wrtc` | Node only: WebRTC implementation. |
| `chunkSize` | `16384` | Bytes per frame, 1024 to 65536. |
| `messageTimeout` | `30000` | How long (ms) to wait for an acknowledgement or reply. |
| `maxMessageSize` | 16 MiB | Largest `send`/`reply` message (above it: `TOO_LARGE`). Use files or streams for more. |
| `heartbeatInterval` | `5000` | PING interval (ms); `0` turns the heartbeat off. |
| `heartbeatTimeout` | `15000` | If no frame arrives from the peer in this time, the connection is closed. Below 3× `heartbeatInterval`, both sides ping every interval (without the savings above). |
| `offersWhenConnected` | `2` | WebRTC offers per announce and per tracker once there are peers (0 to 5; with no peers, up to 5). Never more than the room's peers not yet connected, according to the tracker's count. |
| `sdpTransform` | — | `(sdp, peer) => sdp` applied to every connection on renegotiations (e.g. media), before those from `peer.addSdpTransform()`. |
| `targetPeers` | `Infinity` | With this many peers, announces carry no offers (connections are not refused). Use `1` for a one-to-one conversation. |
| `addressPeriod` | `86400000` (24 h) | Direct mode: how often the secret address used by `listen()` changes. Must be the same on both sides. |
| `addressSkew` | `900000` (15 min) | Direct mode: near the switch, `listen()` announces on both addresses (clock tolerance). Smaller than half of `addressPeriod`. |
| `fileOptions.verifyHash` | `true` | Send and verify SHA-256 for files. |
| `fileOptions.maxFileSize` | `Infinity` | Larger offers are rejected automatically. |
| `fileOptions.maxBlobSize` | `536870912` (512 MiB) | Largest file `incoming.blob()` gathers in memory (above: `TOO_LARGE`). `Infinity` disables it. |
| `trackerReconnect.min` | `1000` | Wait (ms) before reconnecting to a tracker that went down. Doubles on each failure; the actual wait is drawn between half and the full value. |
| `trackerReconnect.max` | `30000` | Cap on the wait between attempts, even during a long outage. |
| `relay.urls` | — | WebSocket URLs of the [relay server](#-relay-server-large-rooms), in order: one at a time, moving to the next on failure. Without the `relay` option, nothing changes. |
| `relay.fallback` | `'none'` | Without a relay: `'none'` only reconnects; `'room'` falls back to the tracker after 5 to 15 s (small rooms only). |
| `relay.acceptConnections` | `true` | Accept `connectTo` from other peers (`false` → `REJECTED`). |
| `relay.presence` | `false` | Ask the server for the room list (`relayPeers`, `relayjoin`, `relayleave`). |
| `relay.maxMessageSize` | `15360` | Largest `broadcast`/`sendTo` payload, in bytes (above it: `TOO_LARGE`). |
| `relay.replayWindow` | `60000` | Accepted window (ms) for message timestamps. |
| `relay.seenTtl` | `180000` | Lifetime (ms) of the seen-message cache; at least 2 × `replayWindow`. |
| `relay.reconnect` | `{ min: 1000, max: 30000 }` | The first attempt after a drop waits a random time between 0 and `min`; later ones, between `min` and a ceiling that doubles up to `max`. |
| `WebSocket` | global, or `ws` | WebSocket implementation for the relay. On Node 18 to 21, with no global WebSocket, the `ws` package is loaded at `start()`. |
| `trackerReconnect.timeout` | `15000` | An announce with no answer for this long means the socket is dead (the network dropped without TCP noticing): it is closed and reconnected. If another room (in this or another instance) uses the same tracker, it first sends a confirmation announce, without offers: if that one gets an answer, the socket stays (the tracker only ignored that room). `0` disables it. |

Metadata (for streams, offers and media) is limited to 64 KiB.

### Methods

| Method | Returns | Description |
| --- | --- | --- |
| `start()` | `Promise<void>` | Connects to the trackers. While there are no peers, re-announces with backoff (2 to 30 s). |
| `pause()` | `void` | Leaves the room without destroying the instance: closes the connections (`peerclose`), tells the tracker and stops announcing. While paused it uses no network, but it cannot be found either. Listeners and options are kept. |
| `resume()` | `Promise<void>` | Undoes `pause()`: rejoins the room (if `start()` was called) and listens again (if `listen()` is active). `paused` tells the state. |
| `listen({ secret })` | `Promise<void>` | Direct mode: become reachable at the secret address derived from `secret` (it changes every `addressPeriod`). Announces carry no offers; only those who know the secret can connect (`peer.source === 'listen'`). Needs neither `identifier` nor `start()`. |
| `unlisten()` | `void` | Stop being reachable at the secret address. Open connections stay. `listening` tells the state. |
| `dial({ secret, expectId?, timeout?, signal? })` | `Promise<PeerHandle>` | Direct mode: connect to whoever listens with `secret`. Offers are only made if someone is at the address. `expectId` disconnects anyone answering with another id (and resolves at once if there is already a live connection to it). `timeout` defaults to 30 s (`TIMEOUT`); `signal` → `ABORTED`; `pause()`/`destroy()` → `PEER_CLOSED`. Calls with the same secret and `expectId` share one attempt. |
| `Peerlink.generateSecret()` | `string` | A new contact secret (32 random bytes, hex). |
| `destroy()` | `void` | Closes peers and the tracker client; the instance cannot be restarted. |
| `setIdentifier(id)` | `Promise<void>` | Switches rooms; if started, re-announces in the new one. Existing connections are kept. |
| `requestMorePeers()` | `Promise<Map>` | Announces now with the maximum number of offers (ignores `targetPeers` and the tracker's count); resolves on the tracker's answer (or after ~2 s). |
| `reconnect()` | `void` | Reconnects the trackers that are down right away, resetting their backoff, and announces. Connected trackers are left alone (those silent for longer than `trackerReconnect.timeout` get an announce; with no answer, the socket is recycled). No effect while paused. In Node, call it when the network comes back. In the browser, `online` and coming back to the tab are already handled on their own, once per process for all instances: trackers that are down are reconnected, and each tracker silent for more than ~2 min gets a single probe announce, without offers. Coming back to the tab acts at most once a minute. |
| `broadcast(data, { topic? })` | `Promise<void>` | Relay: sends to the room, or only to subscribers of `topic`. Resolves when it leaves for the server. Without a relay: `RELAY_FAILED` (or, in degraded mode, over WebRTC connections). |
| `sendTo(peerId, data)` | `Promise<void>` | Relay: small message to one peer. Resolves on send; if the peer is not in the room, a `relaywarning` with `UNREACHABLE` follows. |
| `subscribe(topic)` / `unsubscribe(topic)` | `void` | Relay: subscribe to or leave a topic (up to 64). Can be called before `start()`. |
| `connectTo(peerId, { timeout?, signal? })` | `Promise<PeerHandle>` | Relay: WebRTC connection to a peer in the room (`peer.source === 'relay'`). With a live connection, resolves with it. Rejects with `TIMEOUT` (30 s), `ABORTED`, `UNREACHABLE`, `REJECTED`, `AUTH_FAILED`, `PEER_CLOSED` or `RELAY_FAILED`. |
| `relayConnected` | `boolean` | `true` while a relay is connected and joined. |
| `relayPeers` | `Set<string>` | With `relay.presence`: ids of who is in the relay room, without us. |
| `send(peer, data, { awaitReply })` | `Promise<[peer, reply, msg]>` | Message (string, JSON or `Uint8Array`). |
| `sendFile(peer, source, opts)` | `FileTransfer` | Options: `name`, `mime`, `size`, `hash`, `sha256` (hash declared in the offer), `signal` (`AbortSignal`). |
| `createStream(peer, meta)` | `Promise<WritableStream>` | One-way stream to the peer. |
| `sendMedia(peer, mediaStream, meta)` | `{ stream, stop() }` | Browser only. |
| `peers` | `Map<id, PeerHandle>` | Connected peers. With the relay, only open WebRTC connections, not the whole room. |
| `id` | `string` | Our peerId (random per instance). |

**PeerHandle:**
- Properties: `id`, `source` (`room`, `listen`, `dial` or `relay`: how the connection arrived), `closeReason` (why it closed; `null` while open), `latency` (RTT in ms), `lastSeen`, `protocolVersion`, `authenticated`, `connection` (the `RTCPeerConnection`, for advanced tweaks; `null` once closed).
- Methods: `isAlive()`, `isBusy()` (a message, file, stream or media is in progress), `close()`, `respond(data, opts)`, `getFingerprints()` (DTLS of both ends), `getStats()`, `getConnectionInfo()` (route in use: `{ type: 'direct' | 'relay', local, remote, protocol, relayProtocol, rtt }`), `addSdpTransform(fn)` (changes the SDP of the next renegotiations, e.g. Opus parameters; returns a function that removes it).
- Event: `close`.

**FileTransfer:**
- Members: `promise` (resolves on the ACK: size and hash checked, not necessarily on disk), `offset` (where sending started), `cancel(reason)`.
- Events: `progress {sent, total, speed}`, `accepted`, `rejected`, `done`, `error`.

**FileOffer:**
- Properties: `name` (sanitized), `size` (or `null`), `mime`, `hash` (the sender sends SHA-256 at the end), `sha256` (hash declared in the offer, or `null`), `resumable` (can be resumed).
- Methods: `accept(dest?, options)` (or `accept(options)`), with options `expectedHash`, `offset`, `prefix` and `keepPartial`; `reject(reason)`.

**IncomingFile:**
- Members: `stream`, `hash` (computed SHA-256, set at the end), `offset` (0, or the resume point), `blob()` (loads everything into memory, up to `maxBlobSize`), `saveTo(dest, { keepPartial })` (path in Node, `WritableStream`, `FileSystemFileHandle` or Node `Writable`), `cancel()`.
- Events: `progress {received, total}`, `done`, `error`.

### Events

| Event | Arguments | When |
| --- | --- | --- |
| `peerconnect` | `peer` | Handshake with a peer completed (`peer.source` tells whether it came from the room, `listen()` or `dial()`). |
| `peerclose` | `peer, reason` | Peer disconnected, stopped answering the heartbeat, or was closed. `reason` (same as `peer.closeReason`): `'local'` (`close()`), `'timeout'` (handshake or heartbeat), `'connection'` (WebRTC dropped), `'protocol'`, `'auth'`, `'replaced'` (deduplication), `'paused'` or `'destroyed'`. |
| `msg` | `peer, msg` | Message received: `msg.data`, `msg.reply()`, `msg.replyTo`. |
| `file` | `peer, offer` | File offer (rejected automatically when there is no listener). |
| `stream` | `peer, readable, meta` | Stream opened by the peer (rejected when there is no listener). |
| `media` | `peer, mediaStream, meta` | Audio/video received (browser). |
| `trackerconnect` | `url` | First answer from each tracker after `start()`, and again on the first one after an outage. |
| `trackerdisconnect` | `url` | Pair of `trackerconnect`: the tracker's socket closed, failed or stopped answering (once per outage; reconnecting is automatic), or the instance left the room (`pause()`, `destroy()`, room change). |
| `trackerwarning` | `err` | Recoverable tracker failure (`TRACKER_FAILED`); the client retries. |
| `broadcast` | `msg` | Relay: message from the room or a subscribed topic. `msg = { from, topic, data, id }`, with `id` = SHA-256 computed by the receiver. |
| `direct` | `msg` | Relay: `sendTo` message for us. `msg = { from, data, id }`. |
| `relayconnect` | `url` | Joined the relay room, including after a drop or a room change. |
| `relaydisconnect` | `url` | The relay dropped or the instance left the room (`pause()`, `destroy()`, room change). Reconnection is automatic. |
| `relaywarning` | `err` | Recoverable relay failure (`RELAY_FAILED`), or `UNREACHABLE` when a `sendTo` was for a peer not in the room (`err.peerId`). |
| `relayjoin` / `relayleave` | `peerId` | With `relay.presence`: a peer entered or left the room. When we drop, only `relaydisconnect` fires. |
| `error` | `err` | `PeerlinkError` with an `err.code` (see below). |

### Errors (`PeerlinkError.code`)

| Code | Meaning |
| --- | --- |
| `PEER_CLOSED` | The peer closed during the operation. |
| `TIMEOUT` | No acknowledgement or reply within `messageTimeout`. |
| `REJECTED` | The receiver rejected the file. |
| `ABORTED` | Transfer or stream canceled. |
| `HASH_MISMATCH` | The file arrived with a different hash (from `expectedHash` or the one the sender declared). |
| `TOO_LARGE` | Message, file or metadata over the limit. |
| `PROTOCOL` | Invalid frame or incompatible peer version. |
| `AUTH_FAILED` | The peer did not prove the `secret`. |
| `TRACKER_FAILED` | Tracker failure (original error in `err.cause`). |
| `RELAY_FAILED` | Relay unavailable, or no `relay` option. |
| `UNREACHABLE` | The peer is not in the relay room (or, in degraded mode, there is no connection to it). `err.peerId` says which. |
| `LISTENER` | One of your listeners threw (original in `err.cause`, event in `err.event`). |
| `WRTC_MISSING` | Node without `@roamhq/wrtc`. |
| `UNSUPPORTED` | Not available in this environment (e.g. `sendMedia` in Node). |

---

## 🧭 STUN and TURN

Without `rtcConfig`, public STUN servers (Google and Twilio) are used. That is enough on most home networks. When both peers sit behind restrictive NATs (symmetric NAT, corporate networks, mobile carriers), a direct connection fails and you need a **TURN** server. TURN relays the traffic, which stays end-to-end encrypted by DTLS:

```javascript
const p = new Peerlink({
  identifier: 'my-room',
  rtcConfig: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: ['turn:turn.example.com:3478', 'turns:turn.example.com:5349'], username: 'user', credential: 'pass' }
    ],
    // iceTransportPolicy: 'relay'   // force TURN (handy for testing)
  }
});
```

You can host your own TURN server with [coturn](https://github.com/coturn/coturn) or use a managed service. Passing `iceServers` replaces the default list, so include a STUN server too.

---

## ⚠️ Limitations

- **Symmetric NAT requires TURN.** Without it, some pairs of peers simply cannot connect.
- **Public trackers can go down or rate-limit announces.** In production, configure more than one or run your own (`npm run tracker` starts a local one using `bittorrent-tracker`). When a tracker goes down, reconnecting is automatic, waiting 1 s to 30 s (`trackerReconnect`).
- **No peer authentication by default.** Anyone who knows the `identifier` can join, and `peer.id` is self-declared. Use `secret` to restrict the room ([Security](#-security)).
- **Full mesh (without relay):**
  - Every peer connects to every other peer in the room, so very large rooms use many connections. For large rooms, use the [relay server](#-relay-server-large-rooms).
  - There is no torrent-style multi-peer transfer.
- **Resuming needs 1.2+ peers and sources of known size** (`File`/`Blob`, bytes or a path). A corrupted prefix is only detected at the end of the transfer, without identifying the peer responsible ([Resuming an interrupted transfer](#resuming-an-interrupted-transfer)).
- **Media works only in the browser.**
- **Direct connection:**
  - One listening secret per instance.
  - Both sides' clocks must agree within `addressSkew` (15 min).
  - The listener must be online: there is no later delivery of messages.
- **Relay:**
  - Depends on a server: without it, the room stops (default) or falls back to the full mesh (`fallback: 'room'`), which only suits small rooms.
  - No delivery receipts and no history on the server.
  - Messages up to 15 KiB; for more, use `connectTo` with files or streams.
  - Clocks must agree within `replayWindow` (60 s).
  - Clients with and without the relay in the same room do not see each other.
- **Not compatible with protocol version 1** (HELLO without a version): those peers are rejected with `PROTOCOL`. Versions 2 (peerlink 1.0 and 1.1), 3 (1.2) and 4 (2.0) interoperate. The relay's degraded-mode `broadcast` only reaches version 4 peers.

---

## 🔒 Security

- **The channel is encrypted.** WebRTC uses DTLS, so nobody on the path can read the data.
- **Without `secret`, peer identity is not authenticated.**
  - Anyone who knows the `identifier` can join the room.
  - `peer.id` is declared by the peer itself.
  - A malicious tracker could attempt a man-in-the-middle attack on signaling by swapping SDP offers.
- **With `secret`:**
  - The tracker room becomes `HMAC-SHA256(secret, identifier)`. Whoever only knows the `identifier` cannot find the peers, and the tracker never sees the `identifier`.
  - During the handshake, each side proves it knows the secret with an HMAC over both peerIds, random nonces from both sides (preventing replay) and both DTLS fingerprints.
  - A middleman terminating DTLS separately with each side sees different fingerprints, so the proof fails.
  - Peers that fail emit `error` with `AUTH_FAILED` and never reach `peerconnect`.

  ```javascript
  const p = new Peerlink({ identifier: 'my-room', secret: 'a long random secret' });
  ```

- **Limits of `secret`:**
  - Everyone who knows the secret is equally trusted, so any of them can claim any `peer.id`. There is no per-peer identity.
  - Protection is only as strong as the secret: use a long random value, not a short password.
- **Direct connection (`listen`/`dial`):**
  - Only those who know the contact secret can find the address. The connection proves the secret with the same HMAC bound to the DTLS fingerprints, so the tracker cannot put itself in the middle.
  - **What peerlink guarantees:** the other side knows the secret, and the channel was not intercepted.
  - **What it does not guarantee:** who the other side is. All contacts holding the same secret are indistinguishable, and `peer.id` (including the one checked by `expectId`) is declared by the peer itself.
  - **Identity is up to the app.** For example, a challenge proof signed with the contact's key and bound to the connection's fingerprints (`peer.getFingerprints()`). The app must also check that the proven author is the contact that was dialed.
  - A contact holding the secret can declare someone else's id and get in the way (e.g., be dropped as a duplicate in their place), but cannot impersonate them if the app checks identity.
  - The tracker sees the IPs of the listener and of the caller at the same address, that is, who looked for whom that day (not the content).
- **Relay server:**
  - With `secret`, the server cannot read content or topic names, forge messages, swap the sender, topic or type, or replay old messages (±60 s window and a 180 s cache). Without `secret`, content passes through the server in plain text.
  - The server still sees metadata: who is in the room, when they join and leave, message sizes and times, topics (hashed) and who opens direct connections with whom. It can drop someone's messages (selective censorship) or go down.
  - `secret` proves the sender knows the secret, not who they are: author identity is up to the app.
  - In `connectTo` signaling the server cannot put itself in the middle (the `secret` proof binds the DTLS fingerprints), and the id declared in HELLO must be the peer the server reported. At most 32 relay connections are in handshake at once, so nobody can make a peer open connections endlessly.
  - Someone removed from a group still knows the `secret`. To restrict content to members, the app should encrypt with its own key and rotate it on each removal.
- **Incoming data:**
  - Declared file sizes and `maxFileSize` are validated, and `offer.name` arrives sanitized (no path, no forbidden characters, no reserved Windows names).
  - Messages and metadata have size limits.
  - The memory a peer can take up is bounded: at most 64 incomplete messages and 64 unread incoming streams per peer. Above 2 × `maxMessageSize` being reassembled, credit for the other messages is withheld until the oldest one finishes, and a sender that ignores flow control has its message refused with `PROTOCOL`. Legitimate use does not hit these limits: the sender keeps at most 32 large messages in progress per peer (the rest wait their turn), and an incoming stream frees its slot as soon as all its data has been read or it was canceled. An app that keeps streams to read later can reach the limit: the 65th is refused with `TOO_LARGE`, and the error messages on both sides say there are unread streams.
  - An incomplete message that goes `messageTimeout` (30 s) without receiving data, while it has credit to send, is discarded: the receiver emits `TIMEOUT` and the sender gets `ABORTED` ("Message stalled"). Besides the per-peer budget, reassembly summed over all peers in the process is capped at 4 × `maxMessageSize`: above it, only the oldest message of each peer gets credit.
  - In Node, the temporary file of `saveTo(path)` is created with mode `0600` and without following symlinks; the final file keeps the permissions of the file it replaces (or the process defaults).
  - If the tracker sends `min interval`, Peerlink's extra announces (backoff with no peers, probe, `requestMorePeers`) respect that minimum. The first announce on each new connection does not wait.

---

## 🧪 Tests and debugging

```bash
npm test         # vitest + type checks (tsc), no external network
npm run testweb  # Vite + local tracker (ws://localhost:8000), opens test/browser.html
```

- **Node e2e:** the tests that use real WebRTC in Node run when `@roamhq/wrtc` works on the platform. Otherwise they are skipped with the reason; set `PEERLINK_REQUIRE_WRTC=1` to fail instead of skipping, which is useful in CI.
- **Browser:**
  - `test/browser.html` connects two instances on the same page over native WebRTC and runs the main scenarios, including a room with `secret`.
  - Results show as PASS/FAIL on the page and in `window.__PEERLINK_RESULTS__`.
  - To use another tracker, add `?tracker=wss://...`. To change the local tracker port, set `PEERLINK_TRACKER_PORT`.

**Debug logs** are off by default and never log message or file contents:

```bash
DEBUG=peerlink:* node app.js                 # Node
```

```javascript
localStorage.debug = 'peerlink:*';           // Browser (then reload)
```

Namespaces:
- `peerlink:core`: start, pause and resume;
- `peerlink:swarm`: announces and offers per swarm;
- `peerlink:tracker`;
- `peerlink:dial`: `dial()` attempts;
- `peerlink:relay`: relay connection, dropped messages, `connectTo` and degraded mode;
- `peerlink:peer`: connections, handshake and heartbeat.

Separate them with commas and prefix with `-` to exclude, e.g. `peerlink:*,-peerlink:tracker`.

---

## 📄 License

[MIT](LICENSE)
