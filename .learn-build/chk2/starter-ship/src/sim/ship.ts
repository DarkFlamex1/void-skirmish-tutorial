import { ARENA, SPREAD, WALL_BOUNCE } from 'core/constants';
import type { Stats } from 'core/constants';
import { IN_FIRE, IN_LEFT, IN_RIGHT, IN_THRUST, has } from 'core/input';
import type { Input } from 'core/input';
import { q1 } from 'core/math';
import { Bullet } from 'sim/bullet';
import { GameObject, KIND_SHIP } from 'sim/object';
import type { World } from 'sim/world';

export class Ship extends GameObject {
  readonly kind = KIND_SHIP;

  vx = 0;
  vy = 0;
  cool = 0;
  k: Input = 0;

  /** Kinematics only. This method must never touch the world. */
  step(k: Input, st: Stats, dt: number): void {
    // TODO 1: record k
    // TODO 2: a dead ship sets cool = 0 and returns
    // TODO 3: turn by (right - left) * turnRate * dt
    // TODO 4: thrust along the CURRENT heading
    // TODO 5: drag: v *= 1 - drag*dt
    // TODO 6: clamp speed by a uniform scale, so the heading survives
    // TODO 7: integrate position with the NEW velocity
    // TODO 8: per axis, clamp position to the wall and THEN flip velocity by -WALL_BOUNCE
    // TODO 9: cool = max(0, cool - dt)
    void k;
    void st;
    void dt;
    void ARENA;
    void WALL_BOUNCE;
    void IN_LEFT;
    void IN_RIGHT;
    void IN_THRUST;
    void has;
  }

  update(dt: number, w: World): void {
    // TODO: step with your own latched input, then fire if IN_FIRE is held
    void dt;
    void w;
    void IN_FIRE;
  }

  tryFire(w: World): void {
    // TODO: bail while cool > 0 (or while dead); then set cool = w.stats.fireCooldown
    // TODO: spawn w.stats.bulletCount bullets at the muzzle offset radius + bulletRadius + 1
    // TODO: fan them by SPREAD * (i - (n-1)/2), at bulletSpeed, with NO inherited ship velocity
    // TODO: set owner, dmg, life and radius from w.stats, then emit one 'fire' event
    void w;
    void SPREAD;
    void Bullet;
  }

  write(out: number[]): void {
    // TODO: quantised vx, quantised vy, k
    void out;
    void q1;
  }

  read(t: readonly number[], i: number): void {
    void t;
    void i;
  }
}
