import {
  ARENA,
  BASE_STATS,
  CORRECTION_DECAY,
  DT,
  HARD_SNAP_DIST,
  HISTORY_MAX,
  INTERP_DELAY_MS,
  SNAP_BUFFER_MAX,
  SPREAD_RAD,
} from '../core/constants';
import type { Stats } from '../core/constants';
import { angleDelta, clamp, lerp, lerpAngle } from '../core/math';
import { IN_FIRE } from '../core/types';
import type { Bullet, Input, PlayerId, Ship, WorldView } from '../core/types';
import { resolveStats } from '../core/stats';
import { readInput } from '../input';
import { stepShip } from '../sim/step';
import type { ModifierPool } from '../content/schema';
import type { Net } from '../net/peer';
import type { Msg, Snap } from '../net/protocol';
import { decodeSnap } from '../net/protocol';
import { emptyState, Phase, teamOf } from './match';
import type { MatchState } from './match';
import type { Session } from './host';

/** A received snapshot, decoded once on arrival rather than once per rendered frame. */
type Frame = {
  recvAt: number;
  /** `ack[pid]` from the wire — tells us which of our own inputs the host has consumed. */
  ack: Record<number, number>;
  ships: Map<PlayerId, Ship>;
  bullets: Map<number, Bullet>;
  view: WorldView;
};

/**
 * A locally predicted shot, drawn only for the window between pressing fire and the host
 * acknowledging that input. Purely cosmetic: it never touches the simulation and deals no
 * damage. It is aged in *ticks*, not wall time, so it sits on exactly the same timeline as the
 * predicted ship and as the authoritative bullet that replaces it once `ack >= seq`.
 */
type Ghost = { seq: number; x: number; y: number; vx: number; vy: number; r: number };

const blankShip = (): Ship => ({
  id: -1,
  team: 0,
  x: 0,
  y: 0,
  vx: 0,
  vy: 0,
  rot: 0,
  hp: 0,
  cool: 0,
  k: 0,
});

const blankBullet = (): Bullet => ({
  id: -1,
  owner: -1,
  team: 0,
  x: 0,
  y: 0,
  vx: 0,
  vy: 0,
  r: BASE_STATS.bulletRadius,
  dmg: 0,
  life: 1,
  bounces: 0,
  explode: 0,
  stick: 0,
  homing: 0,
  stuck: false,
});

export function createPeerSession(net: Net, pool: ModifierPool, code: string): Session {
  let state: MatchState = emptyState(-1);
  let statsById: Record<PlayerId, Stats> = {};

  /**
   * Received snapshots, oldest first. A two-frame window cannot work: rendering at
   * `now - INTERP_DELAY_MS` (110 ms) needs a pair that *brackets* that instant, and the
   * second-newest snapshot is only ~50 ms old, so `t` would clamp to 0 on every frame and
   * remote entities would step at the 20 Hz snapshot rate instead of interpolating.
   */
  const frames: Frame[] = [];
  let lastTick = -1;

  /** Our own ship, simulated at "now" from the last authoritative snapshot. */
  let pred: Ship | null = null;
  const history: { seq: number; k: Input }[] = [];
  let seq = 0;

  /** Predicted own shots, oldest first, covering the pre-acknowledgement window only. */
  const ghosts: Ghost[] = [];
  /**
   * Mirrors the host's `Ship.cool` for firing purposes. It cannot live on `pred.cool`: the
   * snapshot replay in `onSnap` re-runs `stepShip` over unacked inputs, which would decrement
   * the same cooldown twice and let the ghost fire faster than the host does.
   */
  let fireCool = 0;

  // Visual-only error carried after a correction, decayed per rendered frame.
  let offX = 0;
  let offY = 0;
  let offRot = 0;

  // Reused output buffers: `pool*` only ever grows, `out*` is re-lengthed each frame.
  const poolShips: Ship[] = [];
  const poolBullets: Bullet[] = [];
  const outShips: Ship[] = [];
  const outBullets: Bullet[] = [];
  const outView: WorldView = { ships: outShips, bullets: outBullets };

  const session: Session = {
    id: -1,
    code,
    tick,
    view,
    state: () => state,
    stats: () => statsById,
    pick: (mid: string) => {
      if (state.phase === Phase.RoundEnd) net.toHost({ t: 'pick', mid });
    },
  };

  const statsFor = (id: PlayerId): Stats => statsById[id] ?? BASE_STATS;

  function resetRound(): void {
    // `createWorld` restarts `nextBulletId` at 1 every round, so a stale buffer would
    // interpolate a fresh bullet from an unrelated dead one carrying the same id.
    frames.length = 0;
    lastTick = -1;
    pred = null;
    history.length = 0;
    offX = 0;
    offY = 0;
    offRot = 0;
    ghosts.length = 0;
    fireCool = 0;
  }

  function frameOf(s: Snap): Frame {
    const view = decodeSnap(s, (id) => teamOf(state, id));
    const ships = new Map<PlayerId, Ship>();
    const bullets = new Map<number, Bullet>();
    for (const sh of view.ships) ships.set(sh.id, sh);
    for (const b of view.bullets) bullets.set(b.id, b);
    return { recvAt: performance.now(), ack: s.ack, ships, bullets, view };
  }

  function onSnap(s: Snap): void {
    if (s.tick <= lastTick) return; // unordered channel: ignore anything stale
    lastTick = s.tick;
    const fresh = frameOf(s);
    frames.push(fresh);
    // A render stall must not grow this without bound; `view()` trims from the front.
    if (frames.length > SNAP_BUFFER_MAX) frames.shift();

    const mine = fresh.ships.get(session.id);
    if (!mine) return; // spectating (joined mid-round): nothing to predict

    const had = pred !== null;
    const beforeX = pred ? pred.x : 0;
    const beforeY = pred ? pred.y : 0;
    const beforeRot = pred ? pred.rot : 0;

    if (!pred) pred = blankShip();
    pred.id = mine.id;
    pred.team = mine.team;
    pred.x = mine.x;
    pred.y = mine.y;
    pred.vx = mine.vx;
    pred.vy = mine.vy;
    pred.rot = mine.rot;
    pred.hp = mine.hp;
    pred.k = mine.k;

    // Replay exactly the inputs the host has not consumed yet. Because the replay starts
    // from authoritative state, prediction has no accumulating drift.
    const acked = s.ack[session.id] ?? 0;
    while (history.length > 0 && history[0].seq <= acked) history.shift();
    const st = statsFor(session.id);
    for (const h of history) stepShip(pred, h.k, st, DT);

    if (!had) return; // first snapshot of a round: nothing to smooth away
    offX += beforeX - pred.x;
    offY += beforeY - pred.y;
    offRot += angleDelta(pred.rot, beforeRot);
    if (Math.hypot(offX, offY) > HARD_SNAP_DIST) {
      offX = 0;
      offY = 0;
      offRot = 0;
    }
  }

  net.onMsg = (_from: PlayerId, m: Msg): void => {
    if (m.t === 'match') {
      if (m.s.v <= state.v) return; // unordered channel: ignore anything stale
      const wasPhase = state.phase;
      session.id = m.you;
      state = m.s;
      // Stats never cross the wire: both sides resolve them from the same id list.
      statsById = {};
      for (const p of state.players) statsById[p.id] = resolveStats(p.mods, pool);
      if (state.phase === Phase.Countdown && wasPhase !== Phase.Countdown) resetRound();
      if (state.phase === Phase.Lobby || state.phase === Phase.MatchEnd) resetRound();
      return;
    }
    if (m.t === 'snap') onSnap(m);
  };

  net.onLeave = () => {
    // No host migration: the match is simply over for this peer.
    state = emptyState(state.v + 1);
    session.hostGone = true;
    resetRound();
  };

  /**
   * Mirrors the host's private `tryFire` exactly — same cooldown gate, same nose offset, same
   * spread — so the predicted shot leaves the muzzle on the very frame you press fire instead
   * of `RTT + snapshot + INTERP_DELAY_MS` later. Measured at 131 ms on loopback before this.
   */
  function fire(s: Ship, st: Stats, atSeq: number): void {
    const n = st.bulletCount;
    const off = st.radius + st.bulletRadius + 1;
    const nx = s.x + Math.cos(s.rot) * off;
    const ny = s.y + Math.sin(s.rot) * off;
    for (let i = 0; i < n; i++) {
      const a = s.rot + SPREAD_RAD * (i - (n - 1) / 2);
      ghosts.push({
        seq: atSeq,
        x: nx,
        y: ny,
        vx: Math.cos(a) * st.bulletSpeed,
        vy: Math.sin(a) * st.bulletSpeed,
        r: st.bulletRadius,
      });
    }
  }

  function tick(): void {
    if (state.phase !== Phase.Playing || !pred || pred.hp <= 0) return;
    const k = readInput();
    const s = ++seq;
    history.push({ seq: s, k });
    if (history.length > HISTORY_MAX) history.shift();
    net.toHost({ t: 'input', seq: s, k });
    // The *same* function the host runs, which is why prediction is exact.
    const st = statsFor(session.id);
    stepShip(pred, k, st, DT);
    // Host order: every ship steps, then the fire pass runs against the stepped position.
    fireCool = Math.max(0, fireCool - DT);
    if ((k & IN_FIRE) !== 0 && fireCool <= 0) {
      fireCool = st.fireCooldown;
      fire(pred, st, s);
    }
  }

  function shipSlot(i: number): Ship {
    while (poolShips.length <= i) poolShips.push(blankShip());
    return poolShips[i];
  }

  function bulletSlot(i: number): Bullet {
    while (poolBullets.length <= i) poolBullets.push(blankBullet());
    return poolBullets[i];
  }

  function view(): WorldView {
    offX *= CORRECTION_DECAY;
    offY *= CORRECTION_DECAY;
    offRot *= CORRECTION_DECAY;

    let n = 0;
    let m = 0;
    if (frames.length > 0) {
      const now = performance.now();
      const renderAt = now - INTERP_DELAY_MS;

      // Drop everything strictly older than the frame we interpolate *from*, keeping the
      // newest two so a starved buffer still has something to hold on.
      while (frames.length > 2 && frames[1].recvAt <= renderAt) frames.shift();

      // Bracketing pair: the last frame at or before `renderAt`, and the one after it.
      let i = -1;
      for (let j = 0; j < frames.length; j++) {
        if (frames[j].recvAt <= renderAt) i = j;
        else break;
      }
      // Behind the buffer (just reset) -> hold the oldest. Ahead of it (snapshots stalled)
      // -> hold the newest; never extrapolate, which would overshoot and snap back.
      const a = frames[i < 0 ? 0 : i];
      const b = frames[i < 0 ? 0 : Math.min(i + 1, frames.length - 1)];
      const span = b.recvAt - a.recvAt;
      const t = span > 0 ? clamp((renderAt - a.recvAt) / span, 0, 1) : 1;

      for (const c of b.view.ships) {
        const o = shipSlot(n++);
        if (pred && c.id === session.id) {
          // Your own ship is drawn at "now"; everyone else INTERP_DELAY_MS in the past.
          o.id = pred.id;
          o.team = pred.team;
          o.x = pred.x + offX;
          o.y = pred.y + offY;
          o.vx = pred.vx;
          o.vy = pred.vy;
          o.rot = pred.rot + offRot;
          o.hp = pred.hp;
          o.k = pred.k;
          continue;
        }
        const p = a === b ? undefined : a.ships.get(c.id);
        o.id = c.id;
        o.team = c.team;
        o.hp = c.hp;
        o.k = c.k;
        if (p) {
          o.x = lerp(p.x, c.x, t);
          o.y = lerp(p.y, c.y, t);
          o.vx = lerp(p.vx, c.vx, t);
          o.vy = lerp(p.vy, c.vy, t);
          o.rot = lerpAngle(p.rot, c.rot, t);
        } else {
          o.x = c.x;
          o.y = c.y;
          o.vx = c.vx;
          o.vy = c.vy;
          o.rot = c.rot;
        }
      }

      // Remote bullets ride the same timeline as remote ships, so a shot and the ship it
      // hits stay visually consistent.
      for (const c of b.view.bullets) {
        if (c.owner === session.id) continue; // drawn at "now" below, with the local ship
        const o = bulletSlot(m++);
        const p = a === b ? undefined : a.bullets.get(c.id);
        o.id = c.id;
        o.owner = c.owner;
        o.team = c.team;
        o.r = c.r;
        o.stuck = c.stuck;
        o.vx = c.vx;
        o.vy = c.vy;
        if (p) {
          o.x = lerp(p.x, c.x, t);
          o.y = lerp(p.y, c.y, t);
        } else if (a !== b) {
          // Born inside this bracket. Pinning it to `c` froze every new bullet at the muzzle
          // for a full snapshot interval (measured: 3 frames) and then jumped it ~35 units.
          // Bullets fly at constant velocity, so rewinding to the render instant is exact.
          const back = (b.recvAt - renderAt) / 1000;
          o.x = c.x - c.vx * back;
          o.y = c.y - c.vy * back;
        } else {
          // Starved buffer: `renderAt` is past the newest frame. Hold, exactly as the ships
          // above do — extrapolating here would fly bullets through held-still ships.
          o.x = c.x;
          o.y = c.y;
        }
      }

      /**
       * Our own bullets are drawn on the same timeline as our own ship, which is `pred` — the
       * last authoritative state replayed over `history.length` unacked inputs. So the bullet
       * in that same snapshot has to advance by exactly that many ticks.
       *
       * Using wall time since `recvAt` instead is wrong and was measured to be: it ignores the
       * downstream latency baked into the snapshot, so under `?lag=120` the authoritative
       * bullet rendered ~120 ms behind the ghost and the hand-off jumped 70 units backwards.
       */
      const newest = frames[frames.length - 1];
      const ahead = history.length * DT;
      for (const c of newest.view.bullets) {
        if (c.owner !== session.id) continue;
        const o = bulletSlot(m++);
        o.id = c.id;
        o.owner = c.owner;
        o.team = c.team;
        o.r = c.r;
        o.stuck = c.stuck;
        o.vx = c.vx;
        o.vy = c.vy;
        // Clamped so a ricochet that turned inside the window cannot be drawn through a wall.
        o.x = clamp(c.x + c.vx * ahead, c.r, ARENA.w - c.r);
        o.y = clamp(c.y + c.vy * ahead, c.r, ARENA.h - c.r);
      }

      // Predicted shots the host has not acknowledged yet. The `+ 1` matches `stepWorld`,
      // which integrates a bullet once on the very tick `tryFire` spawns it.
      const acked = newest.ack[session.id] ?? 0;
      while (ghosts.length > 0 && ghosts[0].seq <= acked) ghosts.shift();
      for (const g of ghosts) {
        const age = (seq - g.seq + 1) * DT;
        const o = bulletSlot(m++);
        o.id = -1;
        o.owner = session.id;
        o.team = teamOf(state, session.id);
        o.r = g.r;
        o.stuck = false;
        o.vx = g.vx;
        o.vy = g.vy;
        o.x = clamp(g.x + g.vx * age, g.r, ARENA.w - g.r);
        o.y = clamp(g.y + g.vy * age, g.r, ARENA.h - g.r);
      }
    }

    outShips.length = n;
    outBullets.length = m;
    for (let i = 0; i < n; i++) outShips[i] = poolShips[i];
    for (let i = 0; i < m; i++) outBullets[i] = poolBullets[i];
    return outView;
  }

  return session;
}
