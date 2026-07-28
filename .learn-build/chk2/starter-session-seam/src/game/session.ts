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

export type Session = {
  tick(k: Input): void;
  view(): RenderView;
  events(): readonly SimEvent[];
  score(): Score;
};

export function createLocalSession(stats: Stats, targetCount: number): Session {
  const w = new World(stats);
  const view = newRenderView();
  const sc = newScore();

  // TODO: add one Ship at the arena centre with full health and the tuned radius, then flush
  // TODO: spawnRing(w, targetCount, stats.hpMax)
  // TODO: capture once, so a session is usable before its first tick
  void ARENA;
  void Ship;
  void spawnRing;
  void targetCount;
  void capture;

  return {
    tick(k: Input): void {
      // TODO: latch k onto the ship, step the world, fold the events into the score, capture
      void k;
      void DT;
      void stepWorld;
      void applyEvents;
    },
    view(): RenderView {
      // TODO: the SAME object every time — never a fresh one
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
