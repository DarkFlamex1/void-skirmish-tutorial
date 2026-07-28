import type { SimEvent } from 'sim/world';

export type Score = { shots: number; hits: number; kills: number; streak: number; best: number };

export function newScore(): Score {
  return { shots: 0, hits: 0, kills: 0, streak: 0, best: 0 };
}

/**
 * The score is a FOLD over the event list, not something the simulation maintains. That is why
 * the same simulation can drive a scoreboard, a sound bank and a particle system without any of
 * them knowing about the others.
 */
export function applyEvents(sc: Score, events: readonly SimEvent[]): void {
  for (const e of events) {
    if (e.t === 'fire') {
      sc.shots++;
    } else if (e.t === 'hit') {
      sc.hits++;
      sc.streak++;
      if (sc.streak > sc.best) sc.best = sc.streak;
    } else if (e.t === 'kill') {
      sc.kills++;
    } else {
      // bounce or expire: the shot went nowhere
      sc.streak = 0;
    }
  }
}

export function accuracy(sc: Score): number {
  return sc.shots === 0 ? 0 : sc.hits / sc.shots;
}
