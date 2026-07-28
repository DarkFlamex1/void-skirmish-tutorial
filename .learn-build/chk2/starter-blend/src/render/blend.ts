import { lerp, lerpAngle } from 'core/math';
import type { RenderObject, RenderView } from 'sim/view';

export function blend(a: RenderView, b: RenderView, t: number, out: RenderView): void {
  // TODO: for every record in b, find the record with the same id in a (a linear scan is right:
  // TODO:   n is a few dozen and an index would allocate)
  // TODO: lerp x, y, radius and hp; lerpAngle rot; copy id, kind and hpMax straight from b
  // TODO: an id only in b is emitted at b's exact values — a newborn has nothing to blend from
  // TODO: an id only in a is dropped
  // TODO: grow `out` the same way capture() does, and set out.n
  void a;
  void b;
  void t;
  void out;
  void lerp;
  void lerpAngle;
  const unused: RenderObject | null = null;
  void unused;
}
