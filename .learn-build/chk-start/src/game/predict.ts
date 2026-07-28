import type { Stats } from 'core/constants';
import type { Input } from 'core/input';
import type { Ship } from 'sim/ship';

export type History = { seq: number; k: Input }[];

export function pushInput(h: History, seq: number, k: Input, max: number): void {
  // TODO: append, then drop from the front until at most `max` remain
  void h;
  void seq;
  void k;
  void max;
}

export function replay(ship: Ship, h: History, ack: number, st: Stats, dt: number): void {
  // TODO: for every entry with seq > ack, in ASCENDING seq order, call ship.step(k, st, dt)
  // TODO: ship.step — never ship.update. A replay must not be able to spawn a bullet.
  void ship;
  void h;
  void ack;
  void st;
  void dt;
}
