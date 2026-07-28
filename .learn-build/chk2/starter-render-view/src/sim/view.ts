import type { Kind } from 'sim/object';
import type { World } from 'sim/world';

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
  // TODO
  return { tick: 0, n: 0, objects: [] };
}

export function capture(w: World, out: RenderView): void {
  // TODO: copy w.tick, then every ALIVE object's eight fields into out.objects[i]
  // TODO: push a fresh record only when i is past the end — the pool never shrinks
  // TODO: finish by setting out.n
  void w;
  void out;
}

export function copyInto(src: RenderView, dst: RenderView): void {
  // TODO: same growth rule, field by field, so the copy shares no records with the source
  void src;
  void dst;
}
