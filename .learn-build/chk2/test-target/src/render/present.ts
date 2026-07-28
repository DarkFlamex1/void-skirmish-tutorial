import { Graphics, GraphicsContext } from 'pixi.js';
import type { Application } from 'pixi.js';
import { KIND_BULLET, KIND_SHIP, KIND_TARGET } from 'sim/object';
import type { Kind } from 'sim/object';
import type { RenderView } from 'sim/view';
import { bulletContext, fromContext, shipContext } from 'render/shapes';
import { buildStage } from 'render/stage';
import type { Layers } from 'render/stage';

/** The radius each kind's geometry was authored at, so `present` can scale by a plain ratio. */
export const BASE_RADIUS: Record<Kind, number> = {
  [KIND_SHIP]: 14,
  [KIND_BULLET]: 4,
  [KIND_TARGET]: 20,
};

export type Scene = { layers: Layers; pools: Record<Kind, Graphics[]> };

const KINDS: readonly Kind[] = [KIND_SHIP, KIND_BULLET, KIND_TARGET];
/** Per-kind write cursor. Module level, reset on entry: `present` must allocate nothing. */
const CURSOR: number[] = [0, 0, 0];

function targetContext(radius: number): GraphicsContext {
  return new GraphicsContext().circle(0, 0, radius).stroke({ width: 3, color: 0xa98fd4 });
}

function contextFor(kind: Kind): GraphicsContext {
  if (kind === KIND_SHIP) return shipContext(0x4da3ff);
  if (kind === KIND_BULLET) return bulletContext(BASE_RADIUS[KIND_BULLET]);
  return targetContext(BASE_RADIUS[KIND_TARGET]);
}

function layerFor(layers: Layers, kind: Kind): Layers[keyof Layers] {
  if (kind === KIND_SHIP) return layers.ships;
  if (kind === KIND_BULLET) return layers.bullets;
  return layers.targets;
}

export function createScene(app: Application, perKind: Record<Kind, number>): Scene {
  const layers = buildStage(app);
  const pools: Record<Kind, Graphics[]> = {};

  for (const kind of KINDS) {
    const count = perKind[kind];
    if (count === undefined) continue;
    // One tessellation per kind, shared by every member of that pool.
    const ctx = contextFor(kind);
    const layer = layerFor(layers, kind);
    const pool: Graphics[] = [];
    for (let i = 0; i < count; i++) {
      const g = fromContext(ctx);
      g.visible = false;
      layer.addChild(g);
      pool.push(g);
    }
    pools[kind] = pool;
  }

  return { layers, pools };
}

/**
 * One pass over the view, writing only `visible`, `position`, `rotation`, `scale` and
 * `alpha`. No `instanceof`, no import of any simulation class: this file cannot tell a locally
 * simulated world from a remotely replicated one, which is exactly the point.
 */
export function present(scene: Scene, v: RenderView): void {
  CURSOR[KIND_SHIP] = 0;
  CURSOR[KIND_BULLET] = 0;
  CURSOR[KIND_TARGET] = 0;

  for (let i = 0; i < v.n; i++) {
    const o = v.objects[i];
    const pool = scene.pools[o.kind];
    if (pool === undefined) continue;
    const at = CURSOR[o.kind];
    if (at >= pool.length) continue; // more records than slots: draw what fits, simulate all
    CURSOR[o.kind] = at + 1;

    const g = pool[at];
    g.visible = true;
    g.position.set(o.x, o.y);
    g.rotation = o.rot;
    g.scale.set(o.radius / BASE_RADIUS[o.kind]);
    // "has a health bar and has none left" — no downcast needed to know a thing is dead.
    g.alpha = o.hpMax > 0 && o.hp <= 0 ? 0.18 : 1;
  }

  for (const kind of KINDS) {
    const pool = scene.pools[kind];
    if (pool === undefined) continue;
    for (let i = CURSOR[kind]; i < pool.length; i++) pool[i].visible = false;
  }
}
