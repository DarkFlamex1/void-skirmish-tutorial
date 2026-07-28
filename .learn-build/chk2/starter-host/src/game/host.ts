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

export function createHostSession(
  stats: Stats,
  targetCount: number,
  net: Net,
  snapEvery: number,
): Session & { lastAck(): number } {
  const w = new World(stats);
  const view = newRenderView();
  const sc = newScore();

  // TODO: build exactly the world createLocalSession builds — ship at the centre, then the ring
  void ARENA;
  void Ship;
  void spawnRing;
  void targetCount;
  void capture;

  let lastSeq = 0;
  let latched: Input = 0;

  // TODO: latch the newest { t: 'input' }; IGNORE a seq you have already passed
  net.onMsg = () => {};
  void latched;

  return {
    tick(k: Input): void {
      // TODO: apply the local number OR the latched remote one, step once, fold, capture
      // TODO: every snapEvery ticks, net.send(encodeSnap(w, lastSeq))
      void k;
      void DT;
      void stepWorld;
      void applyEvents;
      void encodeSnap;
      void snapEvery;
    },
    view(): RenderView {
      // A plain capture: the host has the authoritative world and never interpolates.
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
