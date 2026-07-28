import type { World } from 'sim/world';

export const KIND_SHIP = 0;
export const KIND_BULLET = 1;
export const KIND_TARGET = 2;

export type Kind = number;

export abstract class GameObject {
  id = 0;
  alive = true;

  x = 0;
  y = 0;
  rot = 0;
  radius = 0;

  hp = 0;
  hpMax = 0;

  abstract readonly kind: Kind;

  // TODO: a default `update(dt, w)` that does nothing at all, so a subclass may ignore it.
  // TODO: `noUnusedParameters` is on, so name the parameters `_dt` and `_w`.

  // TODO: a default `onHit(dmg, by, w)` that does nothing either — the base holds the DATA,
  // TODO: the subclass holds the BEHAVIOUR.

  abstract write(out: number[]): void;
  abstract read(t: readonly number[], i: number): void;
}

/** One concrete subclass, exercising all four members. Nothing else in the course uses it. */
export class Marker extends GameObject {
  readonly kind = KIND_TARGET;

  // TODO: update advances x by dt * 100
  // TODO: onHit sets alive to false
  // TODO: write pushes hp; read assigns hp from t[i]

  write(out: number[]): void {
    void out;
  }

  read(t: readonly number[], i: number): void {
    void t;
    void i;
  }
}
