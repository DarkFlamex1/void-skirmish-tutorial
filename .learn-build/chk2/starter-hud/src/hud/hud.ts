import { accuracy } from 'sim/score';
import type { Score } from 'sim/score';

export function esc(s: string): string {
  // TODO: escape &, <, > and " — and mind the ORDER, or an entity survives intact
  return s;
}

export function hudHtml(sc: Score, hp: number, hpMax: number, tick: number): string {
  // TODO: an hp bar as <div class="hpfill" style="width:NN%">, clamped, and never NaN when
  // TODO:   hpMax is 0
  // TODO: then the score, the accuracy as a WHOLE-number percent, the streak and the tick
  void sc;
  void hp;
  void hpMax;
  void tick;
  void accuracy;
  return '';
}
