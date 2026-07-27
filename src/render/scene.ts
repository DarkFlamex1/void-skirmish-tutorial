import { Application, Container, Graphics, GraphicsContext } from 'pixi.js';
import { ARENA, BASE_STATS, MAX_PLAYERS, TEAM_COLOR } from '../core/constants';
import type { Stats } from '../core/constants';
import { IN_THRUST } from '../core/types';
import type { PlayerId, WorldView } from '../core/types';

/**
 * Purely visual cap on simultaneously drawn bullets. The simulation is
 * unaffected: extra bullets still collide and expire, they just are not drawn.
 */
const BULLET_POOL = 256;

const BACKGROUND = 0x0b0d17;
const WALL_COLOR = 0x2a3358;
const FLAME_COLOR = 0xffa14d;
// White so `tint = TEAM_COLOR[team]` in `present` yields the exact team colour rather than
// a multiply of two hues.
const BULLET_COLOR = 0xffffff;

/**
 * Geometry is tessellated exactly once, here, and shared by every instance via
 * `new Graphics(ctx)`. Per-frame work is therefore transform mutation only —
 * `clear()` + redraw would re-tessellate on the GPU every single frame.
 *
 * The hull nose sits at +X so it matches `rot = 0`, and it is sized against
 * `BASE_STATS.radius = 14` so `present` can scale by a plain ratio.
 */
const HULL_CTX: readonly GraphicsContext[] = [
  new GraphicsContext().poly([14, 0, -11, 10, -11, -10], true).fill(TEAM_COLOR[0]),
  new GraphicsContext().poly([14, 0, -11, 10, -11, -10], true).fill(TEAM_COLOR[1]),
];
const FLAME_CTX = new GraphicsContext().poly([-11, 5, -11, -5, -22, 0], true).fill(FLAME_COLOR);
const BULLET_CTX = new GraphicsContext().circle(0, 0, BASE_STATS.bulletRadius).fill(BULLET_COLOR);

type ShipView = {
  root: Container;
  /**
   * Both team hulls live in every view and are picked by toggling `visible`.
   * A ship's team is not known until `present`, and the alternative — one view
   * per (slot, team) pair — doubles the pool and adds slot bookkeeping to find
   * a free view of the right team. This way pool index i is simply ship i, at
   * a cost of six permanently hidden Graphics.
   */
  hulls: readonly [Graphics, Graphics];
  flame: Graphics;
};

export type Scene = {
  app: Application;
  ships: readonly ShipView[];
  bullets: readonly Graphics[];
};

/**
 * `canvasId` is a parameter so the dev tool page can mount a second, separate
 * scene alongside the game canvas.
 */
export async function createScene(canvasId = 'game'): Promise<Scene> {
  const app = new Application();
  await app.init({
    canvas: document.getElementById(canvasId) as HTMLCanvasElement,
    width: ARENA.w,
    height: ARENA.h,
    background: BACKGROUND,
    antialias: true,
    // The game owns its fixed-timestep loop; see src/main.ts.
    autoStart: false,
  });

  // The arena boundary: stroked once at construction, never touched again.
  const wallLayer = new Graphics()
    .rect(0, 0, ARENA.w, ARENA.h)
    .stroke({ width: 4, color: WALL_COLOR, alignment: 1 });

  // Same-type children are grouped per layer so interleaving never breaks GPU
  // batching. Order is walls, then bullets, then ships on top.
  const bulletLayer = new Container();
  const shipLayer = new Container();
  app.stage.addChild(wallLayer, bulletLayer, shipLayer);

  // Both pools are allocated in full here and are never grown or destroyed;
  // during play only `visible` is toggled.
  const ships: ShipView[] = [];
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const root = new Container();
    const hulls: [Graphics, Graphics] = [new Graphics(HULL_CTX[0]), new Graphics(HULL_CTX[1])];
    const flame = new Graphics(FLAME_CTX);
    flame.visible = false;
    hulls[1].visible = false;
    root.visible = false;
    // Flame first so the exhaust draws behind the hull.
    root.addChild(flame, hulls[0], hulls[1]);
    shipLayer.addChild(root);
    ships.push({ root, hulls, flame });
  }

  const bullets: Graphics[] = [];
  for (let i = 0; i < BULLET_POOL; i++) {
    const g = new Graphics(BULLET_CTX);
    g.visible = false;
    bulletLayer.addChild(g);
    bullets.push(g);
  }

  return { app, ships, bullets };
}

/**
 * Pushes one frame of world state onto the pooled views. Allocation-free: no
 * `new`, no literals, no closures — it runs every rendered frame.
 */
export function present(scene: Scene, v: WorldView, stats: Record<PlayerId, Stats>): void {
  const views = scene.ships;
  const nShips = v.ships.length < views.length ? v.ships.length : views.length;
  for (let i = 0; i < nShips; i++) {
    const s = v.ships[i];
    const view = views[i];
    const root = view.root;
    const alive = s.hp > 0;
    root.visible = true;
    root.position.set(s.x, s.y);
    root.rotation = s.rot;
    // A player who joined mid-round has no stats entry yet — fall back to base
    // rather than throwing.
    root.scale.set((stats[s.id]?.radius ?? BASE_STATS.radius) / BASE_STATS.radius);
    root.alpha = alive ? 1 : 0.18;
    view.hulls[0].visible = s.team === 0;
    view.hulls[1].visible = s.team === 1;
    view.flame.visible = alive && (s.k & IN_THRUST) !== 0;
  }
  for (let i = nShips; i < views.length; i++) views[i].root.visible = false;

  const pool = scene.bullets;
  const nBullets = v.bullets.length < pool.length ? v.bullets.length : pool.length;
  for (let i = 0; i < nBullets; i++) {
    const b = v.bullets[i];
    const g = pool[i];
    g.visible = true;
    g.position.set(b.x, b.y);
    g.scale.set(b.r / BASE_STATS.bulletRadius);
    g.tint = TEAM_COLOR[b.team];
    g.alpha = b.stuck ? 0.7 : 1;
  }
  for (let i = nBullets; i < pool.length; i++) pool[i].visible = false;
}
