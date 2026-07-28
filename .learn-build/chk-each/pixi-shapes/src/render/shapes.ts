import { Graphics, GraphicsContext } from 'pixi.js';

export function shipContext(color: number): GraphicsContext {
  // TODO: one closed polygon [14, 0, -11, 10, -11, -10], filled with `color`
  void color;
  return new GraphicsContext();
}

export function bulletContext(radius: number): GraphicsContext {
  // TODO: one filled circle of `radius` at the origin
  void radius;
  return new GraphicsContext();
}

export function fromContext(ctx: GraphicsContext): Graphics {
  // TODO: build a Graphics that SHARES this context instead of redrawing the geometry
  void ctx;
  return new Graphics();
}
