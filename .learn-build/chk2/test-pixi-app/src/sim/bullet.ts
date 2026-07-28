import { ARENA } from 'core/constants';
import { q1 } from 'core/math';
import { GameObject, KIND_BULLET } from 'sim/object';
import type { World } from 'sim/world';

/** The simplest entity: it moves, it expires, it dies on a wall. It damages nothing itself. */
export class Bullet extends GameObject {
  readonly kind = KIND_BULLET;

  vx = 0;
  vy = 0;
  dmg = 0;
  life = 0;
  owner = 0;

  update(dt: number, w: World): void {
    this.life -= dt;
    if (this.life <= 0) {
      w.emit({ t: 'expire', x: this.x, y: this.y });
      w.kill(this);
      return;
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    if (
      this.x < this.radius ||
      this.x > ARENA.w - this.radius ||
      this.y < this.radius ||
      this.y > ARENA.h - this.radius
    ) {
      w.emit({ t: 'bounce', x: this.x, y: this.y });
      w.kill(this);
    }
  }

  write(out: number[]): void {
    out.push(q1(this.vx), q1(this.vy), this.owner);
  }

  read(t: readonly number[], i: number): void {
    this.vx = t[i];
    this.vy = t[i + 1];
    this.owner = t[i + 2];
  }
}
