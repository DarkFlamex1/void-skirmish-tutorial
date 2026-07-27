import { afterEach, describe, expect, it, vi } from 'vitest';
import { DT, INTERP_DELAY_MS } from '../core/constants';
import { IN_FIRE } from '../core/types';
import type { PlayerId } from '../core/types';
import { POOL } from '../content/pool';
import type { Net } from '../net/peer';
import type { BulletTuple, Msg, ShipTuple } from '../net/protocol';
import { createPeerSession } from './client';
import type { Session } from './host';
import { emptyState, Phase } from './match';
import type { MatchState } from './match';

/** `readInput` reads a module-level Set that only a real DOM fills; drive it directly. */
const input = vi.hoisted(() => ({ k: 0 }));
vi.mock('../input', () => ({ readInput: () => input.k }));

/** Wall clock the session reads through `performance.now()`. */
let clock = 0;
const at = (ms: number) => {
  clock = ms;
};

afterEach(() => vi.restoreAllMocks());

type Rig = {
  session: Session;
  snap: (tick: number, ships: ShipTuple[], bullets?: BulletTuple[], ack?: Record<number, number>) => void;
};

function rig(you: PlayerId): Rig {
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  input.k = 0;
  const net: Net = {
    send: () => {},
    toHost: () => {},
    clients: () => [],
    ready: () => false,
    onMsg: () => {},
    onLeave: () => {},
  };
  const session = createPeerSession(net, POOL, 'TESTRM');
  const deliver = (m: Msg) => net.onMsg(0, m);

  const state: MatchState = emptyState(1);
  state.phase = Phase.Playing;
  state.round = 1;
  state.players = [
    { id: 0, name: 'host', team: 0, mods: [] },
    { id: 1, name: 'peer', team: 1, mods: [] },
  ];
  deliver({ t: 'match', you, s: state });

  return {
    session,
    snap: (tick, ships, bullets = [], ack = {}) =>
      deliver({ t: 'snap', tick, ack, ships, bullets }),
  };
}

/** A remote ship at `x`, travelling +X, on a fixed y. */
const shipAt = (x: number): ShipTuple => [0, x, 450, 0, 2000, 0, 100, 0];
/** A stationary ship for a given id, nose along +X. */
const idle = (id: number, x: number): ShipTuple => [id, x, 450, 0, 0, 0, 100, 0];

const remoteX = (s: Session) => s.view().ships.find((sh) => sh.id === 0)?.x;
const ownBullets = (s: Session) => s.view().bullets.filter((b) => b.owner === s.id);

describe('remote interpolation', () => {
  /**
   * The bug this pins: with only the newest two snapshots buffered, `now - INTERP_DELAY_MS`
   * (110 ms) always falls *before* the older of the pair — the second-newest snapshot is only
   * ~50 ms old — so `t` clamped to 0 on every frame and remote entities stepped at the 20 Hz
   * snapshot rate instead of interpolating.
   */
  it('interpolates between the two snapshots that bracket the render time', () => {
    const { session, snap } = rig(1);
    at(0);
    snap(3, [shipAt(100)]);
    at(50);
    snap(6, [shipAt(200)]);
    at(100);
    snap(9, [shipAt(300)]);
    at(150);
    snap(12, [shipAt(400)]);

    // renderTime = 160 - 110 = 50 -> exactly the second snapshot.
    at(160);
    expect(remoteX(session)).toBeCloseTo(200, 6);

    // renderTime = 75 -> halfway between the 50 ms and 100 ms snapshots.
    at(185);
    expect(remoteX(session)).toBeCloseTo(250, 6);

    at(210);
    expect(remoteX(session)).toBeCloseTo(300, 6);
  });

  it('advances on every frame, not once per snapshot', () => {
    const { session, snap } = rig(1);
    for (let i = 0; i <= 6; i++) {
      at(i * 50);
      snap(3 + i * 3, [shipAt(100 + i * 100)]);
    }

    const seen: number[] = [];
    // 60 Hz sampling across two snapshot intervals.
    for (let ms = 160; ms <= 260; ms += 1000 / 60) {
      at(ms);
      const x = remoteX(session);
      expect(x).toBeDefined();
      seen.push(x ?? 0);
    }
    expect(new Set(seen).size).toBe(seen.length); // every frame differs
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThan(seen[i - 1]);
  });

  it('holds the newest snapshot when the stream stalls instead of extrapolating', () => {
    const { session, snap } = rig(1);
    at(0);
    snap(3, [shipAt(100)]);
    at(50);
    snap(6, [shipAt(200)]);

    at(50 + INTERP_DELAY_MS + 1000); // a full second with nothing new
    expect(remoteX(session)).toBeCloseTo(200, 6);
  });

  it('renders the newest snapshot verbatim before the delay window is covered', () => {
    const { session, snap } = rig(1);
    at(0);
    snap(3, [shipAt(100)]);
    at(10); // renderTime is negative — older than anything buffered
    expect(remoteX(session)).toBeCloseTo(100, 6);
  });

  it('ignores a snapshot that arrives out of order', () => {
    const { session, snap } = rig(1);
    at(0);
    snap(9, [shipAt(300)]);
    at(50);
    snap(6, [shipAt(200)]); // stale: tick 6 < 9
    at(160);
    expect(remoteX(session)).toBeCloseTo(300, 6);
  });

  it('draws the local ship from prediction, converging on the authoritative position', () => {
    const { session, snap } = rig(0); // we are ship 0 this time
    at(0);
    snap(3, [shipAt(100)]);
    at(50);
    snap(6, [shipAt(200)]);

    // The 100-unit correction is absorbed visually rather than snapped (it is under
    // HARD_SNAP_DIST), decaying by CORRECTION_DECAY per rendered frame.
    at(160);
    const first = session.view().ships.find((s) => s.id === 0)?.x ?? 0;
    expect(first).toBeGreaterThan(100);
    expect(first).toBeLessThan(200);

    for (let i = 0; i < 40; i++) {
      at(160 + i);
      session.view();
    }
    // Exponential decay is asymptotic: after 40 frames the 100-unit error is under 0.05.
    const settled = session.view().ships.find((s) => s.id === 0)?.x ?? 0;
    expect(Math.abs(settled - 200)).toBeLessThan(0.05);
  });
});

describe('local fire prediction', () => {
  const MUZZLE = 800 + 14 + 4 + 1; // ship x + radius + bulletRadius + 1
  const STEP = 700 * DT; // bulletSpeed * DT

  /** Peer id 1, sitting still at x=800 facing +X, with one snapshot received. */
  function armed() {
    const r = rig(1);
    at(0);
    r.snap(3, [idle(1, 800)]);
    return r;
  }

  it('shows the shot on the very tick fire is pressed', () => {
    const { session } = armed();
    expect(ownBullets(session)).toHaveLength(0);

    input.k = IN_FIRE;
    session.tick();

    // Before this existed the peer waited RTT + a snapshot + INTERP_DELAY_MS — 131 ms on
    // loopback — for the host's bullet to come back.
    const shots = ownBullets(session);
    expect(shots).toHaveLength(1);
    expect(shots[0].x).toBeCloseTo(MUZZLE + STEP, 6); // one integration step, like stepWorld
    expect(shots[0].y).toBeCloseTo(450, 6);
  });

  it('respects the fire cooldown rather than emitting one per tick', () => {
    const { session } = armed();
    input.k = IN_FIRE;
    for (let i = 0; i < 30; i++) session.tick();
    // BASE_STATS.fireCooldown 0.35 s = 21 ticks, so ticks 1 and 22 fire.
    expect(ownBullets(session)).toHaveLength(2);
  });

  it('hands over to the authoritative bullet with no jump and no double image', () => {
    const { session, snap } = armed();
    input.k = IN_FIRE;
    session.tick(); // seq 1 fires
    input.k = 0;
    session.tick(); // seq 2
    session.tick(); // seq 3

    const predicted = ownBullets(session);
    expect(predicted).toHaveLength(1);
    expect(predicted[0].id).toBe(-1); // still the ghost
    const before = predicted[0].x;
    expect(before).toBeCloseTo(MUZZLE + 3 * STEP, 6);

    // The host consumed input 1 and reports the bullet one integration step off the muzzle.
    at(50);
    snap(6, [idle(1, 800)], [[1, MUZZLE + STEP, 450, 700, 0, 1, 4]], { 1: 1 });

    const authoritative = ownBullets(session);
    expect(authoritative).toHaveLength(1); // ghost retired, exactly one image
    expect(authoritative[0].id).toBe(1);
    // Same timeline as the predicted ship: snapshot + the two still-unacked inputs.
    expect(authoritative[0].x).toBeCloseTo(before, 6);
  });

  it('keeps the ghost while the host has not acknowledged the shot', () => {
    const { session, snap } = armed();
    input.k = IN_FIRE;
    session.tick();
    input.k = 0;

    at(50);
    snap(6, [idle(1, 800)], [], { 1: 0 }); // nothing acked yet
    expect(ownBullets(session).map((b) => b.id)).toEqual([-1]);
  });
});

describe('remote bullets', () => {
  it('rewinds a bullet born inside the bracket instead of pinning it to the muzzle', () => {
    const { session, snap } = rig(1);
    at(0);
    snap(3, [idle(1, 800), shipAt(1200)]);
    at(50);
    // Host bullet travelling -X, first seen in this frame.
    snap(6, [idle(1, 800), shipAt(1200)], [[1, 1000, 450, -700, 0, 0, 4]]);

    at(INTERP_DELAY_MS + 20); // renderAt = 20, inside the [0, 50] bracket
    const first = session.view().bullets.find((b) => b.owner === 0)?.x ?? 0;
    at(INTERP_DELAY_MS + 30); // renderAt = 30, still inside it
    const second = session.view().bullets.find((b) => b.owner === 0)?.x ?? 0;

    // Pinning to the newer frame froze every new bullet for a whole snapshot interval
    // (measured: 3 frames at 60 Hz) and then jumped it ~35 units.
    expect(first).toBeGreaterThan(1000);
    expect(second).toBeLessThan(first);
    expect(first - second).toBeCloseTo(700 * 0.01, 6);
  });

  it('never draws a remote bullet on the local ship timeline', () => {
    const { session, snap } = rig(1);
    at(0);
    snap(3, [idle(1, 800), shipAt(1200)], [[7, 1000, 450, -700, 0, 0, 4]]);
    at(INTERP_DELAY_MS);
    const b = session.view().bullets.find((x) => x.id === 7);
    expect(b?.owner).toBe(0);
    expect(b?.team).toBe(0); // tinted by the shooter's team, not ours
  });
});
