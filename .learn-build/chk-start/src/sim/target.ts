import { ARENA } from 'core/constants';
import { GameObject, KIND_TARGET } from 'sim/object';
import type { World } from 'sim/world';

export const RESPAWN_S = 3;
export const TARGET_RADIUS = 20;
export const RING_R = 0; // TODO: the short arena axis * 0.32

export class Target extends GameObject {
  readonly kind = KIND_TARGET;
  respawn = 0;

  onHit(dmg: number, by: GameObject, w: World): void {
    // TODO: subtract damage, never below zero
    // TODO: emit one 'hit' carrying the IMPACT position (that is `by`, not you) and your id
    // TODO: when the health reaches zero, also emit 'kill'
    // TODO: do NOT kill yourself — a target that respawns has to keep its id
    void dmg;
    void by;
    void w;
  }

  update(dt: number, _w: World): void {
    // TODO: only while down, run the respawn clock; at RESPAWN_S come back whole and reset it
    void dt;
  }

  write(_out: number[]): void {}
  read(_t: readonly number[], _i: number): void {}
}

export function spawnRing(w: World, count: number, hpMax: number): Target[] {
  const out: Target[] = [];
  // TODO: `count` targets at angle 2*PI*i/count on a circle of RING_R around the arena centre
  // TODO: give each one TARGET_RADIUS and full health, then flush so the caller can use the world
  void w;
  void count;
  void hpMax;
  void ARENA;
  return out;
}
