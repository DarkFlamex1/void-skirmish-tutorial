# 2. Graphics, once

Two geometries — a ship hull and a bullet — each tessellated exactly once and shared by every
instance that draws it. Per-frame rendering work then reduces to transform writes, which is the
property that lets a bullet pool be 256 interchangeable `Graphics` allocated at startup instead of
objects created the moment a snapshot arrives carrying eleven bullets that did not exist a frame
ago.

## What you're building

```ts
export function shipContext(color: number): GraphicsContext;
export function bulletContext(radius: number): GraphicsContext;
export function fromContext(ctx: GraphicsContext): Graphics;
```

1. `shipContext` returns a context holding one **closed** polygon, `[14, 0, -11, 10, -11, -10]`,
   filled with `color`. Its local bounds are 25 wide and 20 tall.
2. `bulletContext` returns a context holding one filled circle of `radius`, centred on the origin.
   At `radius = 4` the local bounds are 8 × 8.
3. `fromContext` returns a `Graphics` that **shares** the context it was handed. Two calls with the
   same context produce two display objects for which `a.context === b.context`.

## Background

### `Graphics` is two objects in Pixi 8

Pixi 8 split the old monolithic `Graphics` in half:

- a **`GraphicsContext`** owns the path — the sequence of `poly`, `circle` and `fill` commands —
  and the triangle list tessellated from it;
- a **`Graphics`** is a display object: a transform, a tint, an alpha, and a pointer to a context.

`new Graphics(ctx)` adopts an existing context instead of building a fresh one. That is the whole
lesson. Tessellate the hull once at startup, and every ship on screen becomes a `Graphics` with its
own transform pointing at the same geometry.

```mermaid
graph LR
  ctx["GraphicsContext — one polygon, tessellated once"] --> a["Graphics 0"]
  ctx --> b["Graphics 1"]
  ctx --> c["Graphics ..."]
  ctx --> d["Graphics 255"]
```

The alternative is the shape most tutorials show: `g.clear().circle(x, y, r).fill(0xffffff)` inside
the render loop. That rebuilds the path and re-uploads geometry for every instance on every frame.
For this game's bullet pool that is 256 tessellations a frame, 15,360 a second, every one of them
producing identical triangles.

### The hull

Three points, given as a flat `[x, y, x, y, x, y]` array with `true` for "close the path":

```text
  (-11, -10)
       \
        \______  (14, 0)   <- the nose, on +X
        /
       /
  (-11, 10)
```

The nose sits on **+X**, not on −Y. `rot = 0` has to mean "pointing right" because the simulation
thrusts along `Math.cos(rot), Math.sin(rot)` and `cos(0)` is 1. Draw the hull nose-up and every
ship in the game flies sideways — a bug you will hunt through the simulation for an hour before you
think to look at the polygon.

The origin is the pivot, not the centroid. The nose overhangs it by 14 and the tail by 11, and the
asymmetry is deliberate: `BASE.radius` is 14, so the furthest point of the drawing is exactly the
collision radius, and the ship rotates about the centre of its own collision circle. It also makes
scaling a single division — chapter 4's renderer writes `scale.set(o.radius / 14)` for a ship and
the drawing tracks the hitbox with a plain ratio.

The bounds fall straight out of the coordinates: x spans −11 to 14, so 25; y spans −10 to 10, so
20. `getLocalBounds()` measures the geometry before any transform is applied, which is why the test
can assert 25 × 20 on a `Graphics` that has never been placed or scaled.

### The bullet

`bulletContext` takes the radius and hard-codes the fill white. Radius is the parameter because it
varies — `BASE.bulletRadius` is 4, and a chapter 5 modifier can change it — while colour does not,
because white is the one fill a per-instance `tint` can turn into any other colour without a second
tessellation.

| Symbol | Purpose | Reference |
| --- | --- | --- |
| `GraphicsContext` | Owns a path and the triangles tessellated from it | [scene.GraphicsContext](https://pixijs.download/release/docs/scene.GraphicsContext.html) |
| `GraphicsContext.poly(points, close)` | Adds a polygon from a flat coordinate array | [scene.GraphicsContext](https://pixijs.download/release/docs/scene.GraphicsContext.html) |
| `GraphicsContext.circle(x, y, r)` | Adds a circle at a centre and radius | [scene.GraphicsContext](https://pixijs.download/release/docs/scene.GraphicsContext.html) |
| `GraphicsContext.fill(color)` | Fills the path built so far; returns the context | [scene.GraphicsContext](https://pixijs.download/release/docs/scene.GraphicsContext.html) |
| `Graphics` | Display object: transform, tint, alpha, and a context pointer | [scene.Graphics](https://pixijs.download/release/docs/scene.Graphics.html) |
| `Graphics.context` | The context this instance draws; identity is what the test compares | [scene.Graphics](https://pixijs.download/release/docs/scene.Graphics.html) |
| `Container.getLocalBounds()` | Untransformed extent of the geometry | [scene.Container](https://pixijs.download/release/docs/scene.Container.html) |

## Your turn

```exercise id=pixi-shapes path=render/shapes.ts env=dom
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
```

```test for=pixi-shapes
import { describe, expect, it } from 'vitest';
import { Graphics } from 'pixi.js';
import { bulletContext, fromContext, shipContext } from 'render/shapes';

describe('shipContext', () => {
  it('builds a hull whose local bounds match the polygon', () => {
    const g = fromContext(shipContext(0x4da3ff));
    expect(g).toBeInstanceOf(Graphics);
    const b = g.getLocalBounds();
    // x spans -11..14 = 25, y spans -10..10 = 20
    expect(b.width).toBeCloseTo(25, 1);
    expect(b.height).toBeCloseTo(20, 1);
  });

  it('shares one tessellation between every Graphics built from it', () => {
    const ctx = shipContext(0x4da3ff);
    const a = fromContext(ctx);
    const b = fromContext(ctx);
    expect(a.context).toBe(b.context);
  });
});

describe('bulletContext', () => {
  it('builds a circle of the requested radius', () => {
    const b = fromContext(bulletContext(4)).getLocalBounds();
    // a circle of r=4 is 8 across in both axes
    expect(b.width).toBeCloseTo(8, 1);
    expect(b.height).toBeCloseTo(8, 1);
  });
});
```

```hint for=pixi-shapes
A `GraphicsContext` holds geometry; a `Graphics` holds a transform and points at one. Sharing means two `Graphics` end up with the same `context` object, not two contexts built from the same commands.
```

```hint for=pixi-shapes
Every drawing method returns the context, so one expression can build and return it; `poly` wants the flat coordinate array plus a closing flag, and each path needs a `fill` after it. The `Graphics` constructor accepts a context.
```

## Why this shape

Geometry is content, not state. Two consequences carry straight into the network layer.

**Instances are interchangeable.** Because a `Graphics` holds nothing but a transform and a pointer
to shared geometry, chapter 4 allocates all 256 bullet views at startup, hides them, and reveals
the first `n` on each frame. There is no map from entity id to view and no allocation when a
snapshot brings bullets that did not exist before. A peer decoding a snapshot does no graphics work
at all — it writes numbers into views that already exist, which is what keeps a frame's cost
independent of how much the network delivered.

**The drawing is derived from one number.** The hull is authored at radius 14 and the bullet at
radius 4, so a view's scale is `o.radius / base`. The wire carries `radius` as a single quantised
number per object and the renderer needs nothing else to draw the right size. Author the geometry
at some arbitrary size instead and that ratio becomes a second constant host and peer both have to
hold, for no gain.

The shipped game does exactly this: `src/render/scene.ts` builds its hull and bullet contexts once
at module level and every pool member shares them. See
[the presentation layer](../docs/#/presentation).

```preview for=pixi-shapes
import { createApp } from 'render/app';
import { shipContext, bulletContext, fromContext } from 'render/shapes';

export function mount(canvas: HTMLCanvasElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  void (async () => {
    const app = await createApp(canvas);
    if (stopped) { app.destroy(); return; }
    
    const ship = fromContext(shipContext(0x4da3ff));
    ship.position.set(800, 450);
    ship.scale.set(3); // make it big

    const bullet = fromContext(bulletContext(10));
    bullet.position.set(900, 450);
    
    app.stage.addChild(ship, bullet);
    app.start();
    teardown = (): void => app.destroy();
  })();

  return () => { stopped = true; teardown(); };
}
```
