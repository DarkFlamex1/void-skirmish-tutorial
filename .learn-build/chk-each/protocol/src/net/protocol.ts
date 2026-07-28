import type { Input } from 'core/input';
import { q1 } from 'core/math';
import { Bullet } from 'sim/bullet';
import { KIND_BULLET, KIND_SHIP, KIND_TARGET } from 'sim/object';
import type { GameObject, Kind } from 'sim/object';
import { Ship } from 'sim/ship';
import { Target } from 'sim/target';
import type { World } from 'sim/world';

/** The ONE place the wire learns about concrete types. */
export const FACTORY: Record<Kind, () => GameObject> = {
  [KIND_SHIP]: () => new Ship(),
  [KIND_BULLET]: () => new Bullet(),
  [KIND_TARGET]: () => new Target(),
};

export type Snap = { t: 'snap'; tick: number; ack: number; objs: number[][] };
export type Msg = { t: 'input'; seq: number; k: Input } | Snap;

const PREFIX = 8;

export function encodeSnap(w: World, ack: number): Snap {
  // TODO: one tuple per ALIVE object: [kind, id, x, y, rot, radius, hp, hpMax, ...write(t)]
  // TODO: q1 everything in the prefix EXCEPT kind, id and rot
  void w;
  void q1;
  return { t: 'snap', tick: 0, ack, objs: [] };
}

export function decodeSnap(s: Snap, w: World): void {
  // TODO: kill every object in `w` whose id the snapshot does not mention
  // TODO: per tuple, find it by id, or build it with FACTORY and assign o.id DIRECTLY
  // TODO:   (w.add would mint a fresh id and desynchronise the peer for good)
  // TODO: write the eight prefix fields, then call o.read(t, PREFIX)
  // TODO: one flush() at the end
  void s;
  void w;
  void PREFIX;
  void KIND_BULLET;
}
