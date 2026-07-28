import { Graphics, GraphicsContext } from 'pixi.js';
import type { Application } from 'pixi.js';
import { KIND_BULLET, KIND_SHIP, KIND_TARGET } from 'sim/object';
import type { Kind } from 'sim/object';
import type { RenderView } from 'sim/view';
import { bulletContext, fromContext, shipContext } from 'render/shapes';
import { buildStage } from 'render/stage';
import type { Layers } from 'render/stage';

export const BASE_RADIUS: Record<Kind, number> = {
  [KIND_SHIP]: 0, // TODO
  [KIND_BULLET]: 0, // TODO
  [KIND_TARGET]: 0, // TODO
};

export type Scene = { layers: Layers; pools: Record<Kind, Graphics[]> };

function targetContext(radius: number): GraphicsContext {
  return new GraphicsContext().circle(0, 0, radius).stroke({ width: 3, color: 0xa98fd4 });
}

export function createScene(app: Application, perKind: Record<Kind, number>): Scene {
  const layers = buildStage(app);
  const pools: Record<Kind, Graphics[]> = {};
  // TODO: for each kind, build ONE GraphicsContext and `perKind[kind]` Graphics that share it
  // TODO: add every member to that kind's layer and start it hidden
  void app;
  void perKind;
  void shipContext;
  void bulletContext;
  void fromContext;
  void targetContext;
  return { layers, pools };
}

export function present(scene: Scene, v: RenderView): void {
  // TODO: one pass over v.objects[0 .. v.n-1] with a per-kind cursor
  // TODO: write ONLY visible, position, rotation, scale (radius / BASE_RADIUS[kind]) and alpha
  // TODO: alpha is 0.18 for a thing that has a health bar and none left, otherwise 1
  // TODO: skip records past the end of their pool, and hide every unused slot at the end
  // TODO: no instanceof, no allocation
  void scene;
  void v;
}
