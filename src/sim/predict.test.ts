import { describe, expect, it } from 'vitest';
import { DT } from '../core/constants';
import { IN_FIRE, IN_LEFT, IN_RIGHT, IN_THRUST } from '../core/types';
import type { Input, PlayerId, Ship } from '../core/types';
import type { ModifierPool } from '../content/schema';
import type { Player } from '../game/match';
import { createWorld, stepShip, stepWorld } from './step';

const POOL: ModifierPool = {};

const PLAYERS: Player[] = [
  { id: 0, name: 'host', team: 0, mods: [] },
  { id: 1, name: 'peer', team: 1, mods: [] },
];

/**
 * 30 ticks of scripted input for player 0: thrust, both turns, fire, released frames, and
 * combinations — enough that any ordering difference between `stepShip` and the host path
 * (turn before thrust, drag before clamp, clamp before the wall flip) shows up as divergence.
 */
const SCRIPT: readonly Input[] = [
  IN_THRUST,
  IN_THRUST,
  IN_THRUST | IN_FIRE,
  IN_THRUST | IN_LEFT,
  IN_THRUST | IN_LEFT,
  IN_LEFT,
  IN_LEFT | IN_FIRE,
  0,
  IN_RIGHT,
  IN_THRUST | IN_RIGHT,
  IN_THRUST | IN_RIGHT | IN_FIRE,
  IN_THRUST | IN_RIGHT,
  IN_THRUST,
  IN_THRUST | IN_FIRE,
  IN_LEFT,
  IN_THRUST | IN_LEFT,
  IN_THRUST | IN_LEFT | IN_FIRE,
  0,
  IN_FIRE,
  IN_THRUST,
  IN_THRUST | IN_RIGHT,
  IN_THRUST | IN_RIGHT | IN_FIRE,
  IN_RIGHT,
  IN_THRUST | IN_LEFT,
  IN_THRUST | IN_LEFT | IN_FIRE,
  IN_THRUST,
  IN_LEFT | IN_RIGHT | IN_THRUST,
  IN_THRUST | IN_FIRE,
  IN_RIGHT,
  IN_THRUST | IN_RIGHT,
];

const ACK = 20; // the host had consumed inputs 1..20 when the captured snapshot went out
const TICKS = 30;

describe('peer prediction', () => {
  it('replaying unacked inputs through stepShip reproduces the host ship exactly', () => {
    const w = createWorld(PLAYERS, POOL);
    const st = w.stats[0];

    // The host runs the full authoritative sim.
    let snap: Pick<Ship, 'x' | 'y' | 'vx' | 'vy' | 'rot'> | null = null;
    for (let i = 0; i < TICKS; i++) {
      const inputs = new Map<PlayerId, Input>([
        [0, SCRIPT[i]],
        [1, 0],
      ]);
      stepWorld(w, inputs, DT);
      if (w.tick === ACK) {
        const h = w.ships[0];
        snap = { x: h.x, y: h.y, vx: h.vx, vy: h.vy, rot: h.rot };
      }
    }
    expect(snap).not.toBeNull();
    if (snap === null) return;

    const hostShip = w.ships[0];
    expect(w.tick).toBe(TICKS);
    expect(hostShip.hp).toBeGreaterThan(0); // the host ship must not have been frozen by death
    expect(w.bullets.length).toBeGreaterThan(0); // the host really did fire during the window

    // The peer knows only the snapshot tuple plus its own unacked inputs.
    const pred: Ship = {
      id: 0,
      team: 0,
      x: snap.x,
      y: snap.y,
      vx: snap.vx,
      vy: snap.vy,
      rot: snap.rot,
      hp: st.hpMax,
      cool: 0,
      k: 0,
    };
    for (let i = ACK; i < TICKS; i++) stepShip(pred, SCRIPT[i], st, DT);

    // The replay window must be a real one, or this test would pass on a no-op.
    expect(Math.hypot(hostShip.x - snap.x, hostShip.y - snap.y)).toBeGreaterThan(10);

    expect(Math.abs(pred.x - hostShip.x)).toBeLessThan(1e-6);
    expect(Math.abs(pred.y - hostShip.y)).toBeLessThan(1e-6);
    expect(Math.abs(pred.vx - hostShip.vx)).toBeLessThan(1e-6);
    expect(Math.abs(pred.vy - hostShip.vy)).toBeLessThan(1e-6);
    expect(Math.abs(pred.rot - hostShip.rot)).toBeLessThan(1e-6);

    // `cool` is deliberately NOT asserted: the host's `tryFire` resets it to `fireCooldown`
    // whenever a shot goes out, and the peer's replay never fires, so `cool` legitimately
    // diverges. Moving firing into `stepShip` to "fix" that would make every peer spawn ghost
    // bullets the host never authorised — the exact failure the stepShip/tryFire split prevents.
  });

  it('prediction does not drift when the peer keeps replaying from each new snapshot', () => {
    // Two hosts fed the same script stay bit-identical, and a peer re-seeded from an
    // authoritative tuple every ACK ticks ends where the host does — no accumulating error.
    const w = createWorld(PLAYERS, POOL);
    const st = w.stats[0];
    const pred: Ship = { ...w.ships[0] };

    for (let i = 0; i < TICKS; i++) {
      const k = SCRIPT[i];
      stepWorld(
        w,
        new Map<PlayerId, Input>([
          [0, k],
          [1, 0],
        ]),
        DT,
      );
      stepShip(pred, k, st, DT);
      if (w.tick % 5 === 0) {
        // snapshot arrives, fully acked: overwrite the predicted ship
        const h = w.ships[0];
        pred.x = h.x;
        pred.y = h.y;
        pred.vx = h.vx;
        pred.vy = h.vy;
        pred.rot = h.rot;
      }
      expect(Math.abs(pred.x - w.ships[0].x)).toBeLessThan(1e-6);
      expect(Math.abs(pred.rot - w.ships[0].rot)).toBeLessThan(1e-6);
    }
  });
});
