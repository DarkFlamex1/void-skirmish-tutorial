import type { World } from 'sim/world';

/**
 * The discriminant a receiver uses to pick a constructor. Plain consts, not an enum:
 * `erasableSyntaxOnly` is on, so `enum` and parameter properties are banned across the project.
 */
export const KIND_SHIP = 0;
export const KIND_BULLET = 1;
export const KIND_TARGET = 2;

export type Kind = number;

/**
 * Every entity in the simulation. Three things here exist purely so the network layer can do
 * its job later: a stable integer `id` (a snapshot has to name an entity), a `kind`
 * (a receiver has to know which constructor to call), and the `write`/`read` pair
 * (the fields have to move).
 *
 * `hp`/`hpMax` sit on the base and not on each subclass so that every consumer downstream —
 * the render view, the wire prefix, the HUD — reads a fixed set of eight numbers plus one
 * discriminant and never downcasts. An entity with no health leaves both at 0, and
 * `hpMax > 0` is the test for "this thing has a health bar". `onHit` stays the polymorphic
 * hook: the base holds the data, the subclass holds the behaviour.
 */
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

  update(_dt: number, _w: World): void {}

  onHit(_dmg: number, _by: GameObject, _w: World): void {}

  abstract write(out: number[]): void;
  abstract read(t: readonly number[], i: number): void;
}

/** A minimal concrete subclass, here to exercise all four members. Nothing else uses it. */
export class Marker extends GameObject {
  readonly kind = KIND_TARGET;

  update(dt: number, _w: World): void {
    this.x += dt * 100;
  }

  onHit(_dmg: number, _by: GameObject, _w: World): void {
    this.alive = false;
  }

  write(out: number[]): void {
    out.push(this.hp);
  }

  read(t: readonly number[], i: number): void {
    this.hp = t[i];
  }
}
