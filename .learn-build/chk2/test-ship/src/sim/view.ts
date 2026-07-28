import type { Kind } from 'sim/object';
import type { World } from 'sim/world';

/**
 * The one adapter between the simulation and everything that draws or sends. Eight numbers and
 * a discriminant — no methods, no class, no way back into the World.
 */
export type RenderObject = {
  id: number;
  kind: Kind;
  x: number;
  y: number;
  rot: number;
  radius: number;
  hp: number;
  hpMax: number;
};

export type RenderView = { tick: number; n: number; objects: RenderObject[] };

export function newRenderView(): RenderView {
  return { tick: 0, n: 0, objects: [] };
}

function blank(): RenderObject {
  return { id: 0, kind: 0, x: 0, y: 0, rot: 0, radius: 0, hp: 0, hpMax: 0 };
}

/**
 * Copies every ALIVE object's eight fields into the pool. The array never shrinks; consumers
 * iterate `0 .. n-1`. On a steady-state frame this allocates nothing at all.
 *
 * Zero `instanceof`, zero downcasts: because hp, hpMax and radius live on GameObject, this is
 * eight assignments in a loop.
 */
export function capture(w: World, out: RenderView): void {
  out.tick = w.tick;
  let i = 0;
  for (const o of w.objects) {
    if (!o.alive) continue;
    if (i >= out.objects.length) out.objects.push(blank());
    const r = out.objects[i];
    r.id = o.id;
    r.kind = o.kind;
    r.x = o.x;
    r.y = o.y;
    r.rot = o.rot;
    r.radius = o.radius;
    r.hp = o.hp;
    r.hpMax = o.hpMax;
    i++;
  }
  out.n = i;
}

/** Same growth rule, field by field, so a caller can keep last tick's frame around. */
export function copyInto(src: RenderView, dst: RenderView): void {
  dst.tick = src.tick;
  for (let i = 0; i < src.n; i++) {
    if (i >= dst.objects.length) dst.objects.push(blank());
    const a = src.objects[i];
    const b = dst.objects[i];
    b.id = a.id;
    b.kind = a.kind;
    b.x = a.x;
    b.y = a.y;
    b.rot = a.rot;
    b.radius = a.radius;
    b.hp = a.hp;
    b.hpMax = a.hpMax;
  }
  dst.n = src.n;
}
