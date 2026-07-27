# Networking — `src/net/`

Host-authoritative star over WebRTC data channels. Three files: `peer.ts` (transport),
`protocol.ts` (wire contract + codec), `ids.ts` (room codes).

## Topology

```mermaid
graph TD
  B[PeerJS broker<br/>signalling only] -.-> H
  B -.-> P1
  B -.-> P2
  H[Host = PlayerId 0<br/>simulates the world] <--> P1[Peer 1]
  H <--> P2[Peer 2]
  P1 -.->|no path| P2
```

The host is the hub. Each peer holds **exactly one** `DataConnection` to it and there is no
peer-to-peer path — `makePeerNet.send(to, m)` forwards to the host if `to === 0` and otherwise
drops. The broker is used for signalling only; once ICE completes, gameplay traffic never touches
it.

Room code = the PeerJS id. The host claims `ast-<CODE>`; a peer calls
`peer.connect('ast-' + code)`. The `ast-` prefix exists because the cloud broker's id namespace is
global across all apps.

### `ids.ts`

```ts
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  // no I, O, 0, 1 — codes get read aloud
const LEN = 6;
crypto.getRandomValues(b);
```

`crypto.getRandomValues` is the only `Crypto` member available in an insecure context.
`crypto.randomUUID()` is secure-context gated and is `undefined` on a LAN origin like
`http://192.168.1.20:5173` — i.e. it fails only on the second test device, so it must never appear
in this project.

## The `Net` interface

The one abstraction the sessions see. Both roles implement it; neither session knows about
PeerJS.

```ts
export type Net = {
  send(to: PlayerId, m: Msg): void;   // host -> one peer; no-op if that peer is gone
  toHost(m: Msg): void;               // peer -> host
  clients(): readonly PlayerId[];     // host: connected peer ids in join order
  ready(to: PlayerId): boolean;       // host: channel open AND nothing still queued
  onMsg: (from: PlayerId, m: Msg) => void;   // assigned by the session
  onLeave: (id: PlayerId) => void;           // assigned by the session
};
```

`ready()` exposes `bufferSize` so the host can **skip** a backed-up client rather than queue for
it: a late snapshot is worse than none. That check is the only backpressure in the system.

Constructors: `host(): Promise<{ net, code }>` and `join(code, name): Promise<Net>`. `join` sends
the `hello` itself, so no session has to remember to.

## Wire contract — `protocol.ts`

Four message types, discriminated by `t`, all on one channel.

| Message | Direction | Rate |
| --- | --- | --- |
| `{ t:'hello', name }` | peer → host | once, after the channel opens |
| `{ t:'input', seq, k }` | peer → host | every sim tick, 60 Hz |
| `{ t:'pick', mid }` | peer → host | on click, during `roundEnd` |
| `{ t:'snap', tick, ack, ships, bullets }` | host → peer | every `SNAP_EVERY` (3) ticks, 20 Hz |
| `{ t:'match', you, s }` | host → peer | on every `MatchState` change |

`input` is 12 bytes of meaning: a sequence number and a 4-bit mask. `ack` is the reply channel:

```ts
export type Snap = {
  t: 'snap';
  tick: number;
  /** `ack[pid]` = the highest `input.seq` the host has consumed. The whole basis of prediction. */
  ack: Record<number, number>;
  ships: ShipTuple[];
  bullets: BulletTuple[];
};
```

**No zod on the wire.** Peers are trusted (they are invited by room code); per-packet validation at
60 Hz is not worth it. zod guards content only. The one runtime check is a crash guard:

```ts
function asMsg(d: unknown): Msg | null {
  if (d === null || typeof d !== 'object' || !('t' in d) || typeof d.t !== 'string') return null;
  return d as Msg;
}
```

### Snapshot codec

Tuples, not objects, and `encodeSnap`/`decodeSnap` are the **only** functions that know the
layout — a binary codec could replace them without touching sim, game or render code.

```ts
export type ShipTuple = [id: number, x: number, y: number, rot: number,
                         vx: number, vy: number, hp: number, k: number];
export type BulletTuple = [id: number, x: number, y: number,
                           vx: number, vy: number, owner: number, r: number];

const q = (v: number) => Math.round(v * 10) / 10;   // quantise to 0.1 px
```

Three deliberate omissions:

| Field | Why it is not sent |
| --- | --- |
| `rot` quantisation | A 0.1 rad grid is 5.7° — larger than one tick of turning (`turnRate * DT` = 0.06 rad). Snapping it every snapshot would make local aim visibly stutter after each prediction reset. Angles are cheap; keep them exact. |
| `team` | Cannot change mid-round. `decodeSnap` fills it from `teamOf`, derived on the peer from `MatchState.players`. |
| `Bullet.dmg/life/bounces/explode/stick/homing`, `Ship.cool` | The renderer never reads them and a peer never simulates. Given harmless defaults on decode. |
| `stuck` | Derived: `stuck: vx === 0 && vy === 0` — a mine is the only bullet with zero velocity. |

Six ships × 8 numbers + N bullets × 7 numbers, msgpack-encoded, 20 times a second.

## Transport facts that shaped `peer.ts`

Four source-verified properties of peerjs 1.5.5:

1. **You cannot get a lossy data channel.** PeerJS's `reliable` option sets only
   `RTCDataChannelInit.ordered`; it never sets `maxRetransmits`/`maxPacketLifeTime`, so SCTP stays
   fully reliable either way. The option is omitted, giving the default `{ ordered: false }` —
   unordered but retransmitted, the better primitive here — and **staleness is handled in the
   application layer**.
2. **One `DataConnection` per client, never two.** Each allocates its own `RTCPeerConnection`, so
   a "snapshot channel + event channel" split would double the host's PC count. One connection;
   messages are discriminated by `t`.
3. **Default `binary` serialization**, plain objects on the wire: msgpack-encoded, auto-chunked
   above 16300 bytes. Never `serialization: 'json'` (hard-errors above 16300 instead of chunking);
   never use the key `__peerData` in a payload (reserved by the chunker).
4. **`conn.send()` before `open` silently drops** (emits `not-open-yet` and returns). Nothing sends
   before `conn.on('open')`.

### The three staleness guards

An unordered channel means every message class needs a monotonic gate. They live in the sessions,
not the transport:

| Message | Guard | Location |
| --- | --- | --- |
| `snap` | `if (s.tick <= lastTick) return;` | `client.ts › onSnap` |
| `match` | `if (m.s.v <= state.v) return;` | `client.ts › net.onMsg` |
| `input` | `if (m.seq > (latest.get(from)?.seq ?? 0))` | `host.ts › net.onMsg` |

Pinned by `game/client.test.ts › 'ignores a snapshot that arrives out of order'`.

### Handshake ordering

Nothing may be sent before the broker accepts the `Peer`. `awaitOpen` enforces it:

```ts
function awaitOpen(peer: Peer): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  // …peer.once('open') resolves, peer.once('error') rejects with the PeerError
}
```

Why it matters: `Socket.send()` returns early while the socket is still `_disconnected` — the
queue-until-`_id` branch sits *after* that guard — so an OFFER produced by an early
`peer.connect()` is dropped on the floor with no error and the join hangs forever.

`Promise.withResolvers` is ES2024 and the pinned `tsconfig` `lib` stops at ES2023, so `peer.ts`
declares it in a `global` block.

### Room-code collision

The host retries up to `ID_ATTEMPTS = 5` codes, treating only `unavailable-id` as retryable:

```ts
if (errType(err) === 'unavailable-id') continue;   // collided with a live room; roll another
```

### Disconnect detection — the measured bug

> When the other end's tab is killed, PeerJS never notices. Its `Negotiator` only watches
> `iceConnectionState`, which stalls at `disconnected` — `failed` never arrives, so no
> `close`/`error` fires, `conn.open` stays `true` forever and the host keeps simulating a ghost
> ship still holding its last input.

`RTCPeerConnection.connectionState` *does* reach `failed` (~8 s after the kill), so it is watched
in addition to PeerJS's own events:

```ts
function watchConnectionState(conn: DataConnection, gone: () => void): void {
  const pc = conn.peerConnection;
  if (!pc) return;
  pc.addEventListener('connectionstatechange', () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') gone();
  });
}
```

`drop(pid)` is idempotent per id because `close` and `error` both land there and often both fire.

### Id assignment and reuse

```ts
const freeId = (): PlayerId | null => {
  for (let i = 1; i < MAX_PLAYERS; i++) if (!conns.has(i)) return i;
  return null;
};
```

Lowest free client id, so a slot freed by a disconnect is reused instead of overflowing past 5.
`null` → the connection is closed immediately (room full). Id 0 is always the host.
`host.ts` has its own parallel `freeId` over `state.players`.

### Signalling error recovery

A `network` PeerError means the signalling socket died; existing data channels survive, so both
roles just call `peer.reconnect()`. On a peer, `peer-unavailable` is ignored (a stale lookup for
some other id); anything else destroyed the peer, so `leave()` fires and the session sets
`hostGone`. **There is no host migration** — if the host goes, the match is over.

## Dev affordances

```ts
/** Dev latency knob: `?lag=120` delays every outbound message by 120 ms. */
const LAG = (() => {
  const m = typeof location === 'undefined' ? null : /[?&]lag=(\d+)/.exec(location.search);
  return m ? Number(m[1]) : 0;
})();

const envHost: unknown = import.meta.env.VITE_PEER_HOST;
const SIGNAL =
  typeof envHost === 'string' && envHost !== ''
    ? { host: envHost, port: 9000, path: '/ast' }
    : undefined;
```

`?lag=120` exists because DevTools throttling does not touch WebRTC — it is the only practical way
to verify prediction and interpolation on one machine. `VITE_PEER_HOST=localhost` points at
`npx peerjs --port 9000 --path /ast`, making a broker swap a config change rather than a code
change.

## Next

The peer half of the netcode — what it does with `ack`, `tick` and the snapshot buffer — is in
[prediction.md](prediction.md).
