/**
 * PeerJS star topology: the host is the hub, every peer holds exactly one connection to it.
 *
 * Four source-verified facts about peerjs 1.5.5 shape this file:
 *
 * 1. You cannot get a lossy data channel. PeerJS's `reliable` option sets only
 *    `RTCDataChannelInit.ordered`; it never sets `maxRetransmits`/`maxPacketLifeTime`, so SCTP
 *    stays fully reliable either way. We omit the option, which gives the default
 *    `{ ordered: false }` — unordered but retransmitted, the better primitive here — and handle
 *    staleness in the application layer. The three staleness guards live in the sessions, NOT in
 *    this file: a peer ignores `snap` with `tick <= lastTick` and `match` with `v <= local.v`;
 *    the host ignores `input` with `seq <= stored.seq`.
 * 2. ONE `DataConnection` per client, never two — each one allocates its own
 *    `RTCPeerConnection`, so a "snapshot channel + event channel" split would double the host's
 *    PC count. One connection; messages are discriminated by `t`.
 * 3. Default `binary` serialization, plain objects on the wire. It msgpack-encodes and
 *    auto-chunks above 16300 bytes. Never pass `serialization: 'json'` (it hard-errors above
 *    16300 bytes instead of chunking), and never use the key `__peerData` in a payload — it is
 *    reserved by the chunker.
 * 4. `conn.send()` before `open` silently drops (it emits a `not-open-yet` error and returns).
 *    Nothing here sends before `conn.on('open')`.
 */

import { Peer } from 'peerjs';
import type { DataConnection } from 'peerjs';
import { MAX_PLAYERS } from '../core/constants';
import type { PlayerId } from '../core/types';
import { roomCode } from './ids';
import type { Msg } from './protocol';

declare global {
  /** ES2024; the pinned tsconfig's `lib` stops at ES2023. Baseline-available in every browser that runs this game. */
  interface PromiseConstructor {
    withResolvers<T>(): {
      promise: Promise<T>;
      resolve: (value: T | PromiseLike<T>) => void;
      reject: (reason?: unknown) => void;
    };
  }
}

export type Net = {
  /** host -> one peer; silent no-op if that peer is gone */
  send(to: PlayerId, m: Msg): void;
  /** peer -> host */
  toHost(m: Msg): void;
  /** host: connected peer ids in join order */
  clients(): readonly PlayerId[];
  /** host: channel open AND nothing still queued */
  ready(to: PlayerId): boolean;
  /** assigned by the session; `from` is 0 on a peer */
  onMsg: (from: PlayerId, m: Msg) => void;
  /** assigned by the session */
  onLeave: (id: PlayerId) => void;
};

/** The cloud broker's id namespace is global across all apps, so prefix to cut collisions. */
const ID_PREFIX = 'ast-';
const ID_ATTEMPTS = 5;
const HOST_ID: PlayerId = 0;
const NO_CLIENTS: readonly PlayerId[] = [];

/**
 * Signalling override: `VITE_PEER_HOST=localhost` in `.env` points at a self-hosted broker
 * (`npx peerjs --port 9000 --path /ast`). Switching brokers is a config change, not a code
 * change. `import.meta.env` values are untyped, so narrow rather than trust.
 */
const envHost: unknown = import.meta.env.VITE_PEER_HOST;
const SIGNAL =
  typeof envHost === 'string' && envHost !== ''
    ? { host: envHost, port: 9000, path: '/ast' }
    : undefined;

/**
 * Dev latency knob: `?lag=120` delays every outbound message by 120 ms. DevTools throttling does
 * not touch WebRTC, so this is the only practical way to verify prediction and interpolation on
 * a single machine.
 */
const LAG = (() => {
  const m = typeof location === 'undefined' ? null : /[?&]lag=(\d+)/.exec(location.search);
  return m ? Number(m[1]) : 0;
})();

function wireSend(conn: DataConnection, m: Msg): void {
  if (LAG > 0) {
    setTimeout(() => {
      if (conn.open) void conn.send(m);
    }, LAG);
    return;
  }
  void conn.send(m);
}

/** `bufferSize` is declared on peerjs's `BufferedConnection`, which `DataConnection` hides. */
function bufferedBytes(conn: DataConnection): number {
  if ('bufferSize' in conn && typeof conn.bufferSize === 'number') return conn.bufferSize;
  return 0;
}

/**
 * Measured, not assumed: when the other end's tab is killed, PeerJS never notices. Its
 * `Negotiator` only watches `iceConnectionState`, which stalls at `disconnected` — `failed`
 * never arrives, so no `close`/`error` fires, `conn.open` stays `true` forever and the host
 * keeps simulating a ghost ship still holding its last input. `RTCPeerConnection.connectionState`
 * is the aggregate signal and *does* reach `failed` (~8 s after the kill), so watch that too.
 */
function watchConnectionState(conn: DataConnection, gone: () => void): void {
  const pc = conn.peerConnection;
  if (!pc) return;
  pc.addEventListener('connectionstatechange', () => {
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') gone();
  });
}

/** Peers are trusted, so this is a crash guard, not validation. */
function asMsg(d: unknown): Msg | null {
  if (d === null || typeof d !== 'object' || !('t' in d) || typeof d.t !== 'string') return null;
  return d as Msg;
}

function errType(err: unknown): string {
  if (err === null || typeof err !== 'object' || !('type' in err)) return '';
  return typeof err.type === 'string' ? err.type : '';
}

function errText(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const type = errType(err);
  return type === '' ? err.message : `${type}: ${err.message}`;
}

// ---------------------------------------------------------------------------- handshake

/**
 * Resolves once the broker has accepted this `Peer`; rejects with the `PeerError` that killed it.
 *
 * Nothing may be sent before this settles. `Socket.send()` returns early while the socket is
 * still `_disconnected` — the queue-until-`_id` branch sits *after* that guard — so an OFFER
 * produced by an early `peer.connect()` is dropped on the floor with no error and the join
 * hangs forever.
 */
function awaitOpen(peer: Peer): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  const onOpen = () => {
    peer.off('error', onError);
    resolve();
  };
  const onError = (err: unknown) => {
    peer.off('open', onOpen);
    reject(err);
  };
  peer.once('open', onOpen);
  peer.once('error', onError);
  return promise;
}

// ---------------------------------------------------------------------------- host

async function claimPeer(code: string): Promise<Peer> {
  const peer = new Peer(ID_PREFIX + code, { ...SIGNAL });
  try {
    await awaitOpen(peer);
  } catch (err) {
    peer.destroy();
    throw err;
  }
  return peer;
}

export async function host(): Promise<{ net: Net; code: string }> {
  let last: unknown;
  for (let attempt = 0; attempt < ID_ATTEMPTS; attempt++) {
    const code = roomCode();
    let peer: Peer;
    try {
      peer = await claimPeer(code);
    } catch (err) {
      last = err;
      // The 6-char code collided with a live room on the shared cloud broker; roll another.
      if (errType(err) === 'unavailable-id') continue;
      throw err instanceof Error ? err : new Error(errText(err));
    }
    return { net: makeHostNet(peer), code };
  }
  throw new Error(`Could not claim a room code after ${ID_ATTEMPTS} attempts (${errText(last)})`);
}

function makeHostNet(peer: Peer): Net {
  const conns = new Map<PlayerId, DataConnection>();
  const order: PlayerId[] = [];

  const net: Net = {
    send(to, m) {
      const c = conns.get(to);
      if (c !== undefined && c.open) wireSend(c, m);
    },
    toHost(_m) {
      // The host is the hub. Nothing upstream to send to.
    },
    clients: () => order,
    ready(to) {
      const c = conns.get(to);
      return c !== undefined && c.open && bufferedBytes(c) === 0;
    },
    onMsg: () => {},
    onLeave: () => {},
  };

  /** Idempotent per id: `close` and `error` both land here, and often both fire. */
  const drop = (pid: PlayerId) => {
    if (!conns.delete(pid)) return;
    const i = order.indexOf(pid);
    if (i >= 0) order.splice(i, 1);
    net.onLeave(pid);
  };

  /** Lowest free client id, so a slot freed by a disconnect is reused instead of overflowing 5. */
  const freeId = (): PlayerId | null => {
    for (let i = 1; i < MAX_PLAYERS; i++) if (!conns.has(i)) return i;
    return null;
  };

  peer.on('connection', (conn) => {
    conn.on('open', () => {
      const pid = freeId();
      if (pid === null) {
        conn.close();
        return;
      }
      conns.set(pid, conn);
      order.push(pid);
      conn.on('data', (d) => {
        const m = asMsg(d);
        if (m !== null) net.onMsg(pid, m);
      });
      conn.on('close', () => drop(pid));
      // Includes `negotiation-failed`, which is what an ICE failure surfaces as.
      conn.on('error', () => drop(pid));
      watchConnectionState(conn, () => drop(pid));
    });
  });

  peer.on('error', (err) => {
    // Lost the signalling socket: existing data channels survive, so just re-register.
    if (err.type === 'network') {
      peer.reconnect();
      return;
    }
    console.error(`[net] host: ${errText(err)}`);
  });

  return net;
}

// ---------------------------------------------------------------------------- peer

function openConn(peer: Peer, conn: DataConnection): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  const stop = () => {
    conn.off('open', onOpen);
    conn.off('error', onFail);
    peer.off('error', onFail);
  };
  const onOpen = () => {
    stop();
    resolve();
  };
  const onFail = (err: unknown) => {
    stop();
    reject(err);
  };
  conn.once('open', onOpen);
  conn.once('error', onFail);
  peer.once('error', onFail);
  return promise;
}

export async function join(code: string, name: string): Promise<Net> {
  const peer = new Peer({ ...SIGNAL });
  try {
    await awaitOpen(peer);
  } catch (err) {
    peer.destroy();
    throw err instanceof Error ? err : new Error(errText(err));
  }
  const conn = peer.connect(ID_PREFIX + code.trim().toUpperCase());
  try {
    await openConn(peer, conn);
  } catch (err) {
    peer.destroy();
    throw errType(err) === 'peer-unavailable'
      ? new Error('No game found with that code')
      : err instanceof Error
        ? err
        : new Error(errText(err));
  }
  const net = makePeerNet(peer, conn);
  // Introduce ourselves here so no session has to remember to.
  wireSend(conn, { t: 'hello', name });
  return net;
}

function makePeerNet(peer: Peer, conn: DataConnection): Net {
  let left = false;

  const net: Net = {
    send(to, m) {
      // A peer only ever talks to the hub; there is no peer-to-peer path in a star.
      if (to === HOST_ID) net.toHost(m);
    },
    toHost(m) {
      if (conn.open) wireSend(conn, m);
    },
    clients: () => NO_CLIENTS,
    ready: (to) => to === HOST_ID && conn.open && bufferedBytes(conn) === 0,
    onMsg: () => {},
    onLeave: () => {},
  };

  const leave = () => {
    if (left) return;
    left = true;
    net.onLeave(HOST_ID);
  };

  conn.on('data', (d) => {
    const m = asMsg(d);
    if (m !== null) net.onMsg(HOST_ID, m);
  });
  conn.on('close', leave);
  conn.on('error', leave);
  watchConnectionState(conn, leave);

  peer.on('error', (err) => {
    if (err.type === 'network') {
      peer.reconnect();
      return;
    }
    // Stale lookups for other ids are not our problem; anything else destroyed the peer.
    if (err.type === 'peer-unavailable') return;
    console.error(`[net] peer: ${errText(err)}`);
    leave();
  });

  return net;
}
