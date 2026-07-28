import type { Stats } from 'core/constants';
import type { Input } from 'core/input';
import type { Ship } from 'sim/ship';

export type History = { seq: number; k: Input }[];

/** A ring of the newest `max` inputs. 120 entries at 60 Hz is two seconds of history. */
export function pushInput(h: History, seq: number, k: Input, max: number): void {
  h.push({ seq, k });
  while (h.length > max) h.shift();
}

/**
 * Re-applies every input the host has not acknowledged yet, in seq order.
 *
 * It calls `ship.step`, NEVER `ship.update`. `step` is the half of Ship that touches no world,
 * so a replay can never spawn a bullet the host did not authorise. That split is the whole
 * reason client-side prediction is safe here.
 */
export function replay(ship: Ship, h: History, ack: number, st: Stats, dt: number): void {
  const pending: { seq: number; k: Input }[] = [];
  for (const e of h) if (e.seq > ack) pending.push(e);
  pending.sort((a, b) => a.seq - b.seq);
  for (const e of pending) ship.step(e.k, st, dt);
}
