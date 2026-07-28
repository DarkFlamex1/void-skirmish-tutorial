import { ARENA, SPREAD, WALL_BOUNCE } from 'core/constants';
import type { Stats } from 'core/constants';
import { IN_FIRE, IN_LEFT, IN_RIGHT, IN_THRUST, has } from 'core/input';
import type { Input } from 'core/input';
import { q1 } from 'core/math';
import { Bullet } from 'sim/bullet';
import { GameObject, KIND_SHIP } from 'sim/object';
import type { World } from 'sim/world';

/**
 * The driven entity. It is deliberately split in two:
 *
 *   `step`   pure kinematics, never touches the world.
 *   `update` calls `step`, then fires.
 *
 * A peer replays `step` and only `step` when it reconciles, so it can never spawn a bullet the
 * host did not authorise. That split is the whole reason 63-predict works.
 */
export class Ship extends GameObject {
  readonly kind = KIND_SHIP;

  vx = 0;
  vy = 0;
  cool = 0;
  k: Input = 0;

  step(k: Input, st: Stats, dt: number): void {
    this.k = k;
    if (this.hp <= 0) {
      this.cool = 0;
      return;
    }

    this.rot += ((has(k, IN_RIGHT) ? 1 : 0) - (has(k, IN_LEFT) ? 1 : 0)) * st.turnRate * dt;

    if (has(k, IN_THRUST)) {
      this.vx += Math.cos(this.rot) * st.thrust * dt;
      this.vy += Math.sin(this.rot) * st.thrust * dt;
    }

    const d = 1 - st.drag * dt;
    this.vx *= d;
    this.vy *= d;

    const sp = Math.hypot(this.vx, this.vy);
    if (sp > st.maxSpeed) {
      const f = st.maxSpeed / sp;
      this.vx *= f;
      this.vy *= f;
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Position is clamped BEFORE the velocity flip, per axis, so a ship can neither tunnel
    // through a wall nor stick to one.
    if (this.x < this.radius) {
      this.x = this.radius;
      this.vx = -this.vx * WALL_BOUNCE;
    } else if (this.x > ARENA.w - this.radius) {
      this.x = ARENA.w - this.radius;
      this.vx = -this.vx * WALL_BOUNCE;
    }
    if (this.y < this.radius) {
      this.y = this.radius;
      this.vy = -this.vy * WALL_BOUNCE;
    } else if (this.y > ARENA.h - this.radius) {
      this.y = ARENA.h - this.radius;
      this.vy = -this.vy * WALL_BOUNCE;
    }

    this.cool = Math.max(0, this.cool - dt);
  }

  update(dt: number, w: World): void {
    this.step(this.k, w.stats, dt);
    if (has(this.k, IN_FIRE)) this.tryFire(w);
  }

  /** All tuning comes from `w.stats`, so a modifier change is felt on the very next shot. */
  tryFire(w: World): void {
    if (this.hp <= 0 || this.cool > 0) return;
    const st = w.stats;
    this.cool = st.fireCooldown;

    const n = st.bulletCount;
    const off = this.radius + st.bulletRadius + 1;
    const nx = this.x + Math.cos(this.rot) * off;
    const ny = this.y + Math.sin(this.rot) * off;

    for (let i = 0; i < n; i++) {
      const a = this.rot + SPREAD * (i - (n - 1) / 2);
      const b = w.add(new Bullet());
      b.x = nx;
      b.y = ny;
      // Bullets do not inherit ship velocity: a fast ship can never outrun its own shots.
      b.vx = Math.cos(a) * st.bulletSpeed;
      b.vy = Math.sin(a) * st.bulletSpeed;
      b.radius = st.bulletRadius;
      b.dmg = st.bulletDamage;
      b.life = st.bulletLifetime;
      b.owner = this.id;
    }

    w.emit({ t: 'fire', x: this.x, y: this.y, rot: this.rot });
  }

  write(out: number[]): void {
    out.push(q1(this.vx), q1(this.vy), this.k);
  }

  read(t: readonly number[], i: number): void {
    this.vx = t[i];
    this.vy = t[i + 1];
    this.k = t[i + 2];
  }
}
