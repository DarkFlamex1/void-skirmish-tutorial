import { ARENA, DT } from 'core/constants';
import type { Stats } from 'core/constants';
import type { Input } from 'core/input';
import type { Session } from 'game/session';
import { encodeSnap } from 'net/protocol';
import type { Net } from 'net/loopback';
import { Ship } from 'sim/ship';
import { applyEvents, newScore } from 'sim/score';
import type { Score } from 'sim/score';
import { spawnRing } from 'sim/target';
import { stepWorld } from 'sim/tick';
import { capture, newRenderView } from 'sim/view';
import type { RenderView } from 'sim/view';
import { World } from 'sim/world';
import type { SimEvent } from 'sim/world';

/**
 * The authority. It builds the same world as `createLocalSession` and its `view()` is a plain
 * `capture` — the host has the real simulation and never interpolates. The only additions are
 * latching remote input and shipping a snapshot every `snapEvery` ticks.
 */
export function createHostSession(
  stats: Stats,
  targetCount: number,
  net: Net,
  snapEvery: number,
): Session & { lastAck(): number } {
  const w = new World(stats);

  const ship = w.add(new Ship());
  ship.x = ARENA.w / 2;
  ship.y = ARENA.h / 2;
  ship.hp = stats.hpMax;
  ship.hpMax = stats.hpMax;
  ship.radius = stats.radius;
  w.flush();

  spawnRing(w, targetCount, stats.hpMax);

  const view = newRenderView();
  const sc = newScore();
  capture(w, view);

  let lastSeq = 0;
  let latched: Input = 0;

  net.onMsg = (m) => {
    if (m.t !== 'input') return;
    // An old packet that overtook a newer one must not undo it. UDP-shaped thinking, on purpose.
    if (m.seq <= lastSeq) return;
    lastSeq = m.seq;
    latched = m.k;
  };

  return {
    tick(k: Input): void {
      // The host is a Session too, so its own caller may drive it; the applied input is the
      // union of the local number and the newest remote one.
      ship.k = k | latched;
      stepWorld(w, DT);
      applyEvents(sc, w.events);
      capture(w, view);
      if (w.tick % snapEvery === 0) net.send(encodeSnap(w, lastSeq));
    },
    view(): RenderView {
      return view;
    },
    events(): readonly SimEvent[] {
      return w.events;
    },
    score(): Score {
      return sc;
    },
    lastAck(): number {
      return lastSeq;
    },
  };
}
