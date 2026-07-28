import { overlaps } from 'core/math';
import { Bullet } from 'sim/bullet';
import { KIND_BULLET } from 'sim/object';
import type { World } from 'sim/world';

export function collide(w: World): void {
  // TODO: for every alive Bullet, find the FIRST alive object that is
  // TODO:   not the bullet itself, not another bullet, not the bullet's owner, and overlapping
  // TODO: then call that object's onHit(dmg, bullet, w), kill the bullet, and move on
  // TODO: name no concrete damageable type anywhere in this file
  void w;
  void overlaps;
  void Bullet;
  void KIND_BULLET;
}
