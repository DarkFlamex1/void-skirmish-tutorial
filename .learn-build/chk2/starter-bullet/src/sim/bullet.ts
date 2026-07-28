import { ARENA } from 'core/constants';
import { q1 } from 'core/math';
import { GameObject, KIND_BULLET } from 'sim/object';
import type { World } from 'sim/world';

export class Bullet extends GameObject {
  readonly kind = KIND_BULLET;

  vx = 0;
  vy = 0;
  dmg = 0;
  life = 0;
  owner = 0;

  update(dt: number, w: World): void {
    // TODO: burn life; at or below zero emit { t: 'expire', ... }, kill yourself and return
    // TODO: integrate x and y with your own velocity
    // TODO: past any arena edge, emit { t: 'bounce', ... } and die there
    void dt;
    void w;
    void ARENA;
  }

  write(out: number[]): void {
    // TODO: quantised vx, quantised vy, owner — exactly three numbers
    void out;
    void q1;
  }

  read(t: readonly number[], i: number): void {
    // TODO: the same three, in the same order, starting at i
    void t;
    void i;
  }
}
