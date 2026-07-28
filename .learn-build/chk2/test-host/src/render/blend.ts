import { lerp, lerpAngle } from 'core/math';
import type { RenderObject, RenderView } from 'sim/view';

function blank(): RenderObject {
  return { id: 0, kind: 0, x: 0, y: 0, rot: 0, radius: 0, hp: 0, hpMax: 0 };
}

/**
 * Interpolates between two frames of the same world. `n` is at most a few dozen, so matching
 * ids is a linear scan — building an index would cost more than it saves and would allocate.
 *
 * An id present only in `b` is emitted at b's exact values: a newborn has nothing to
 * interpolate from. An id present only in `a` is dropped.
 */
export function blend(a: RenderView, b: RenderView, t: number, out: RenderView): void {
  out.tick = b.tick;
  let n = 0;

  for (let i = 0; i < b.n; i++) {
    const nb = b.objects[i];

    let na: RenderObject | null = null;
    for (let j = 0; j < a.n; j++) {
      if (a.objects[j].id === nb.id) {
        na = a.objects[j];
        break;
      }
    }

    if (n >= out.objects.length) out.objects.push(blank());
    const o = out.objects[n];
    n++;

    o.id = nb.id;
    o.kind = nb.kind;
    o.hpMax = nb.hpMax;

    if (na === null) {
      o.x = nb.x;
      o.y = nb.y;
      o.rot = nb.rot;
      o.radius = nb.radius;
      o.hp = nb.hp;
    } else {
      o.x = lerp(na.x, nb.x, t);
      o.y = lerp(na.y, nb.y, t);
      o.rot = lerpAngle(na.rot, nb.rot, t);
      o.radius = lerp(na.radius, nb.radius, t);
      o.hp = lerp(na.hp, nb.hp, t);
    }
  }

  out.n = n;
}
