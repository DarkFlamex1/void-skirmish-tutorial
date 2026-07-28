import type { World } from 'sim/world';

export const KIND_SHIP = 0;
export const KIND_BULLET = 1;
export const KIND_TARGET = 2;

export type Kind = number;

export abstract class GameObject {
  // TODO: id, alive, x, y, rot, radius, hp, hpMax — plain class fields with defaults
  id = 0;

  abstract readonly kind: Kind;

  // TODO: a do-nothing update and a do-nothing onHit, both overridable
  abstract write(out: number[]): void;
  abstract read(t: readonly number[], i: number): void;
}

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
