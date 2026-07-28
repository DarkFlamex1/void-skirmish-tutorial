import { ARENA } from 'core/constants';
import type { Stats } from 'core/constants';
import { IN_FIRE, has } from 'core/input';
import type { Input } from 'core/input';
import { angleDelta } from 'core/math';
import { pushInput, replay } from 'game/predict';
import type { History } from 'game/predict';
import type { Session } from 'game/session';
import type { Net } from 'net/loopback';
import { decodeSnap } from 'net/protocol';
import { blend } from 'render/blend';
import { KIND_SHIP } from 'sim/object';
import type { GameObject } from 'sim/object';
import { Ship } from 'sim/ship';
import { newScore } from 'sim/score';
import type { Score } from 'sim/score';
import { capture, copyInto, newRenderView } from 'sim/view';
import type { RenderView } from 'sim/view';
import { World } from 'sim/world';
import type { SimEvent } from 'sim/world';

export const INTERP_DELAY_MS = 110;
export const SNAP_BUFFER_MAX = 16;
export const CORRECTION_DECAY = 0.82;
export const HARD_SNAP_DIST = 120;

const HISTORY_MAX = 120;

type Frame = { at: number; view: RenderView };

/**
 * The peer. It has no simulation for remote entities at all — only decoded snapshots — so it
 * renders them INTERP_DELAY_MS in the past and interpolates between the two frames that bracket
 * that moment. Its own ship is the exception: that one is predicted locally and reconciled
 * against the host, with the leftover error decayed away instead of teleported.
 *
 * That asymmetry is the lesson, and it is invisible from outside: this is a Session like any
 * other, so nothing in render/, input/, audio/ or hud/ changes.
 */
export function createPeerSession(
  stats: Stats,
  net: Net,
  dt: number,
  now: () => number,
): Session & { frames(): number } {
  const w = new World(stats);
  const ring: Frame[] = [];
  const history: History = [];
  const out = newRenderView();
  const sc = newScore();
  const local: SimEvent[] = [];
  const scratch: GameObject[] = [];

  const predicted = new Ship();
  predicted.x = ARENA.w / 2;
  predicted.y = ARENA.h / 2;
  predicted.hp = stats.hpMax;
  predicted.hpMax = stats.hpMax;
  predicted.radius = stats.radius;

  let ownId = 0;
  let seq = 0;
  let lastTick = -1;
  let offX = 0;
  let offY = 0;
  let offRot = 0;

  net.onMsg = (m) => {
    if (m.t !== 'snap') return;
    // Out-of-order snapshots are worse than none: applying an old one would drag every remote
    // entity backwards for a frame.
    if (m.tick <= lastTick) return;
    lastTick = m.tick;

    const first = ownId === 0;
    const shownX = predicted.x + offX;
    const shownY = predicted.y + offY;
    const shownRot = predicted.rot + offRot;

    decodeSnap(m, w);

    const ships = w.ofKind(KIND_SHIP, scratch);
    if (ships.length > 0) {
      const auth = ships[0] as Ship;
      ownId = auth.id;
      predicted.id = auth.id;
      predicted.x = auth.x;
      predicted.y = auth.y;
      predicted.rot = auth.rot;
      predicted.vx = auth.vx;
      predicted.vy = auth.vy;
      predicted.hp = auth.hp;
      predicted.hpMax = auth.hpMax;
      predicted.radius = auth.radius;
      // `cool` is not on the wire, so it stays locally predicted — the worst case is a
      // predicted muzzle flash with no bullet behind it, never a bullet the host did not fire.

      replay(predicted, history, m.ack, stats, dt);
      while (history.length > 0 && history[0].seq <= m.ack) history.shift();

      // The visual error is measured against what the player was ALREADY looking at, so a
      // correction is never visible as a jump.
      offX = first ? 0 : shownX - predicted.x;
      offY = first ? 0 : shownY - predicted.y;
      offRot = first ? 0 : angleDelta(predicted.rot, shownRot);
      if (Math.hypot(offX, offY) > HARD_SNAP_DIST) {
        // Past this much error, smoothing would take longer than the player's patience.
        offX = 0;
        offY = 0;
        offRot = 0;
      }
    }

    // Bounded ring, reusing the oldest record instead of allocating a new RenderView.
    if (ring.length === SNAP_BUFFER_MAX) ring.push(ring.shift() as Frame);
    else ring.push({ at: 0, view: newRenderView() });
    const frame = ring[ring.length - 1];
    frame.at = now();
    capture(w, frame.view);
  };

  return {
    tick(k: Input): void {
      local.length = 0;
      seq++;
      pushInput(history, seq, k, HISTORY_MAX);
      net.send({ t: 'input', seq, k });

      predicted.step(k, stats, dt);
      if (has(k, IN_FIRE) && predicted.cool <= 0) {
        predicted.cool = stats.fireCooldown;
        // Predicted feedback only: the host owns the bullet, this owns the muzzle flash.
        local.push({ t: 'fire', x: predicted.x, y: predicted.y, rot: predicted.rot });
        sc.shots++;
      }
    },

    view(): RenderView {
      offX *= CORRECTION_DECAY;
      offY *= CORRECTION_DECAY;
      offRot *= CORRECTION_DECAY;
      if (Math.abs(offX) < 0.01) offX = 0;
      if (Math.abs(offY) < 0.01) offY = 0;
      if (Math.abs(offRot) < 0.0001) offRot = 0;

      const target = now() - INTERP_DELAY_MS;
      let lo = -1;
      for (let i = 0; i < ring.length; i++) if (ring[i].at <= target) lo = i;

      if (lo >= 0 && lo + 1 < ring.length) {
        const a = ring[lo];
        const b = ring[lo + 1];
        const span = b.at - a.at;
        blend(a.view, b.view, span > 0 ? (target - a.at) / span : 1, out);
      } else if (ring.length > 0) {
        // No bracketing pair: hold the newest. Extrapolating is what makes remote entities
        // overshoot and snap back.
        copyInto(ring[ring.length - 1].view, out);
      } else {
        out.n = 0;
      }

      for (let i = 0; i < out.n; i++) {
        const r = out.objects[i];
        if (r.id !== ownId) continue;
        r.x = predicted.x + offX;
        r.y = predicted.y + offY;
        r.rot = predicted.rot + offRot;
        r.hp = predicted.hp;
        r.hpMax = predicted.hpMax;
        r.radius = predicted.radius;
      }

      return out;
    },

    events(): readonly SimEvent[] {
      return local;
    },

    score(): Score {
      // A peer counts only what it predicts. Hits are the host's to know; a production client
      // would either receive them as events or infer them from snapshot deltas.
      return sc;
    },

    frames(): number {
      return ring.length;
    },
  };
}
