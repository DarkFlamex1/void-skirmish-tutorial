import { Graphics, GraphicsContext } from 'pixi.js';

/**
 * Geometry is tessellated exactly once, here, and shared by every instance via
 * `new Graphics(ctx)`. Per-frame work is then transform mutation only — `clear()` plus a
 * redraw would re-tessellate on the GPU every single frame.
 *
 * The hull nose sits at +X so it matches `rot = 0`, and it is sized against radius 14 so the
 * renderer can scale by a plain ratio.
 */
export function shipContext(color: number): GraphicsContext {
  return new GraphicsContext().poly([14, 0, -11, 10, -11, -10], true).fill(color);
}

export function bulletContext(radius: number): GraphicsContext {
  return new GraphicsContext().circle(0, 0, radius).fill(0xffffff);
}

export function fromContext(ctx: GraphicsContext): Graphics {
  return new Graphics(ctx);
}
