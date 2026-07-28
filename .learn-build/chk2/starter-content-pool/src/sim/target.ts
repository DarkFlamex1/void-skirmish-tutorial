import { ARENA } from 'core/constants';
import { GameObject, KIND_TARGET } from 'sim/object';
import type { World } from 'sim/world';

export const RESPAWN_S = 3;
export const TARGET_RADIUS = 20;
/** 900 * 0.32 = 288 — a ring that fits the short axis with room to fly around it. */
export const RING_R = Math.min(ARENA.w, ARENA.h) * 0.32;

/** The first entity that can be damaged. It never leaves the world; it just goes dark. */
export class Target extends GameObject {
  readonly kind = KIND_TARGET;
  respawn = 0;

  onHit(dmg: number, by: GameObject, w: World): void {
    this.hp = Math.max(0, this.hp - dmg);
    w.emit({ t: 'hit', x: by.x, y: by.y, dmg, targetId: this.id });
    if (this.hp <= 0) w.emit({ t: 'kill', x: by.x, y: by.y, targetId: this.id });
    // Deliberately no w.kill(this): a target that respawns must stay in the world, or its id
    // would change and every peer would see a different entity come back.
  }

  update(dt: number, _w: World): void {
    if (this.hp > 0) return;
    this.respawn += dt;
    if (this.respawn >= RESPAWN_S) {
      this.hp = this.hpMax;
      this.respawn = 0;
    }
  }

  // Empty on purpose. `hp` already travels in the eight-slot base prefix (60-protocol), and
  // `respawn` is host-only bookkeeping a peer must never see.
  write(_out: number[]): void {}
  read(_t: readonly number[], _i: number): void {}
}

export function spawnRing(w: World, count: number, hpMax: number): Target[] {
  const out: Target[] = [];
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count;
    const t = w.add(new Target());
    t.x = ARENA.w / 2 + Math.cos(a) * RING_R;
    t.y = ARENA.h / 2 + Math.sin(a) * RING_R;
    t.radius = TARGET_RADIUS;
    t.hp = hpMax;
    t.hpMax = hpMax;
    out.push(t);
  }
  w.flush();
  return out;
}
