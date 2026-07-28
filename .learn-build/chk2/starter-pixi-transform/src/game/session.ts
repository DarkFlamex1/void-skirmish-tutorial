import { ARENA, DT } from 'core/constants';
import type { Stats } from 'core/constants';
import type { Input } from 'core/input';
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
 * The seam. Everything downstream — renderer, HUD, audio, VFX — talks to THIS and never to a
 * World, so chapter 6 can drop a host or a peer in behind it without touching any of them.
 */
export type Session = {
  tick(k: Input): void;
  view(): RenderView;
  events(): readonly SimEvent[];
  score(): Score;
};

export function createLocalSession(stats: Stats, targetCount: number): Session {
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

  return {
    tick(k: Input): void {
      ship.k = k;
      stepWorld(w, DT);
      applyEvents(sc, w.events);
      capture(w, view);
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
  };
}
