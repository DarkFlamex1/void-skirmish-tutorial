import type { SimEvent } from 'sim/world';

export type Score = { shots: number; hits: number; kills: number; streak: number; best: number };

export function newScore(): Score {
  // TODO: everything at zero
  return { shots: 0, hits: 0, kills: 0, streak: 0, best: 0 };
}

export function applyEvents(sc: Score, events: readonly SimEvent[]): void {
  // TODO: 'fire' -> a shot
  // TODO: 'hit'  -> a hit, extend the streak, and remember the best streak
  // TODO: 'kill' -> a kill, and NOT a second hit
  // TODO: 'bounce' or 'expire' -> the streak is over
  void sc;
  void events;
}

export function accuracy(sc: Score): number {
  // TODO: hits over shots, and zero before the first shot
  void sc;
  return 0;
}
