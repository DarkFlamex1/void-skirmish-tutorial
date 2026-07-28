import { overlaps } from 'core/math';
import { Bullet } from 'sim/bullet';
import { KIND_BULLET } from 'sim/object';
import type { World } from 'sim/world';

/**
 * Bullets against everything else. This function names no concrete damageable type: it knows
 * only `GameObject.onHit`. Damage, events and death all live in the receiver's override, which
 * is why adding a mine or a drone is one new file and zero edits here.
 */
export function collide(w: World): void {
  for (const b of w.objects) {
    if (!(b instanceof Bullet) || !b.alive) continue;
    for (const o of w.objects) {
      if (o === b || !o.alive) continue;
      if (o.kind === KIND_BULLET) continue; // bullets pass through each other
      if (o.id === b.owner) continue; // never your own shot
      if (!overlaps(b.x, b.y, b.radius, o.x, o.y, o.radius)) continue;

      o.onHit(b.dmg, b, w);
      w.kill(b);
      break; // one bullet, one victim
    }
  }
}
