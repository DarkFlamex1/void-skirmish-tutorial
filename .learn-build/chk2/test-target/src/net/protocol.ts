import type { Input } from 'core/input';
import { q1 } from 'core/math';
import { Bullet } from 'sim/bullet';
import { KIND_BULLET, KIND_SHIP, KIND_TARGET } from 'sim/object';
import type { GameObject, Kind } from 'sim/object';
import { Ship } from 'sim/ship';
import { Target } from 'sim/target';
import type { World } from 'sim/world';

/** The one place the wire learns about concrete types. Everything else stays generic. */
export const FACTORY: Record<Kind, () => GameObject> = {
  [KIND_SHIP]: () => new Ship(),
  [KIND_BULLET]: () => new Bullet(),
  [KIND_TARGET]: () => new Target(),
};

export type Snap = { t: 'snap'; tick: number; ack: number; objs: number[][] };
export type Msg = { t: 'input'; seq: number; k: Input } | Snap;

/** Slots 0..7 of every tuple, then whatever the subclass's own `write` appends. */
const PREFIX = 8;

/**
 * One tuple per alive object: `[kind, id, x, y, rot, radius, hp, hpMax, ...own fields]`.
 *
 * Everything is quantised to one decimal EXCEPT `rot`. 0.1 rad is 5.7 degrees, which is larger
 * than a whole tick of turning (3.6/60 = 0.06 rad) — quantising rotation would make every remote
 * ship visibly jitter.
 */
export function encodeSnap(w: World, ack: number): Snap {
  const objs: number[][] = [];
  for (const o of w.objects) {
    if (!o.alive) continue;
    const t: number[] = [o.kind, o.id, q1(o.x), q1(o.y), o.rot, q1(o.radius), q1(o.hp), q1(o.hpMax)];
    o.write(t);
    objs.push(t);
  }
  return { t: 'snap', tick: w.tick, ack, objs };
}

/**
 * Mutates `w` in place to match the snapshot. Absent ids are killed, new ids are constructed
 * through FACTORY, and `o.id` is assigned DIRECTLY rather than through `w.add` — which would
 * mint a fresh id and desynchronise the peer from the host for good.
 */
export function decodeSnap(s: Snap, w: World): void {
  const seen = new Set<number>();
  for (const t of s.objs) seen.add(t[1]);

  for (const o of w.objects) if (!seen.has(o.id)) w.kill(o);

  for (const t of s.objs) {
    const kind = t[0];
    const id = t[1];
    let o = w.byId(id);
    if (o === undefined) {
      const make = FACTORY[kind];
      if (make === undefined) continue; // a kind this build does not know: skip, never throw
      o = make();
      o.id = id;
      // Appended directly; `flush()` below is what puts it in the id index.
      w.objects.push(o);
    }
    o.alive = true;
    o.x = t[2];
    o.y = t[3];
    o.rot = t[4];
    o.radius = t[5];
    o.hp = t[6];
    o.hpMax = t[7];
    o.read(t, PREFIX);
  }

  w.flush();
}
