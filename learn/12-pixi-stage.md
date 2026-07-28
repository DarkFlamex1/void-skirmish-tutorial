# 3. Layers

Three containers on the stage, added bottom to top: bullets, then targets, then ships. Draw order
becomes a property of the renderer rather than of the entities, so nothing carries a z field and
nothing about layering ever goes on the wire — a receiver places a decoded object by its `kind`
alone.

## What you're building

```ts
export type Layers = { bullets: Container; targets: Container; ships: Container };

export function buildStage(app: Application): Layers;
```

1. Create three empty `Container`s and return them by name.
2. Add all three to `app.stage`, so `app.stage.children` has length 3.
3. The order is bullets at index 0, targets at index 1, ships at index 2 — bullets draw underneath,
   ships on top.
4. Every layer is parented to the stage and starts with zero children. The pools that fill them are
   built in chapter 4.

## Background

### The scene graph is an array, drawn in order

`app.stage` is a `Container`, and a `Container` renders its children in `children` array order:
index 0 first, therefore furthest back. There is no depth buffer and no automatic sort. `addChild`
order **is** draw order, and the only way to change it is to reorder the array.

Here that is a feature. Once the three layers exist, the question "does a bullet draw over a ship"
has one answer, decided once, at startup, in one line — instead of being a per-entity property that
some code path forgets to set.

```mermaid
graph TD
  stage["app.stage"] --> bullets["layers.bullets — index 0, drawn first"]
  stage --> targets["layers.targets — index 1"]
  stage --> ships["layers.ships — index 2, drawn last"]
  bullets --> bp["256 pooled Graphics"]
  targets --> tp["16 pooled Graphics"]
  ships --> sp["1 pooled Graphics"]
```

### Why group by kind

A batching renderer collects consecutive children that share GPU state — the same geometry, texture
and blend mode — into a single draw call. A change of state flushes the batch and starts a new one.
Put every entity in one flat container and the array interleaves by whatever order things spawned
in: ship, bullet, bullet, target, bullet, ship. Each transition is a potential flush, so a scene of
one ship, 16 targets and 256 bullets can cost hundreds of draw calls instead of a handful.

Grouping by kind makes each layer a run of identical geometry. The 256 bullets are contiguous and
share the one `GraphicsContext` from lesson 2, so they batch. Nothing has to be re-sorted per frame
to keep it that way, because entities never move between layers: a bullet is a bullet for its whole
life.

The second reason matters more as the game grows: **a layer is a handle.** Chapter 4's
`createScene` fills each layer once with a fixed pool and thereafter only toggles `visible` on its
members. Hiding every bullet is a loop over one container, not a filter over a mixed list — and the
per-kind cursor that walks a `RenderView` needs exactly one pool array per kind to walk into.

### Three layers, not five

Bullets under targets under ships is a gameplay decision, not an aesthetic one. A bullet that
vanishes behind a target reads as a hit; a bullet drawn on top of the ship that fired it hides the
thing you are steering. Particles and the HUD arrive in chapter 4, and neither needs a fourth
container: particles go in the bullet layer because they share its depth, and every word of text in
this game is DOM sitting above the canvas, never a Pixi object.

| Symbol | Purpose | Reference |
| --- | --- | --- |
| `Container` | A scene-graph node: one transform, one ordered child array | [scene.Container](https://pixijs.download/release/docs/scene.Container.html) |
| `Container.addChild(...children)` | Appends children; append order is draw order | [scene.Container](https://pixijs.download/release/docs/scene.Container.html) |
| `Container.children` | The ordered child array — index 0 is drawn first | [scene.Container](https://pixijs.download/release/docs/scene.Container.html) |
| `Container.parent` | The container a child was added to | [scene.Container](https://pixijs.download/release/docs/scene.Container.html) |
| `Application.stage` | The root container the renderer walks each frame | [app.Application](https://pixijs.download/release/docs/app.Application.html) |

## Your turn

```exercise id=pixi-stage path=render/stage.ts env=dom
import { Container } from 'pixi.js';
import type { Application } from 'pixi.js';

export type Layers = { bullets: Container; targets: Container; ships: Container };

export function buildStage(app: Application): Layers {
  const layers: Layers = {
    bullets: new Container(),
    targets: new Container(),
    ships: new Container(),
  };
  // TODO: add the three layers to app.stage — the add order IS the draw order
  void app;
  return layers;
}
```

```test for=pixi-stage
import { describe, expect, it } from 'vitest';
import { createApp } from 'render/app';
import { buildStage } from 'render/stage';

describe('buildStage', () => {
  it('adds exactly three layers, bottom to top', async () => {
    const app = await createApp(document.createElement('canvas'));
    const layers = buildStage(app);
    expect(app.stage.children).toHaveLength(3);
    expect(app.stage.children[0]).toBe(layers.bullets);
    expect(app.stage.children[1]).toBe(layers.targets);
    expect(app.stage.children[2]).toBe(layers.ships);
    app.destroy();
  });

  it('parents every layer to the stage and starts them empty', async () => {
    const app = await createApp(document.createElement('canvas'));
    const layers = buildStage(app);
    expect(layers.ships.parent).toBe(app.stage);
    expect(layers.bullets.children).toHaveLength(0);
    expect(layers.targets.children).toHaveLength(0);
    expect(layers.ships.children).toHaveLength(0);
    app.destroy();
  });
});
```

```hint for=pixi-stage
A container draws its children in array order, index 0 first, so "underneath" means "added earlier". There is no z-index to configure.
```

```hint for=pixi-stage
`Container.addChild` appends, and in Pixi 8 it is variadic — one call can add all three in the order the contract lists. The assertions compare `app.stage.children[0]`, `[1]` and `[2]` by identity.
```

## Why this shape

Layering is a renderer concern, and it stays there.

Chapter 6 replicates a heterogeneous object list: every snapshot tuple opens with `kind` and `id`,
and the receiver rebuilds objects from a factory keyed by `kind`. If draw order were entity state it
would have to travel in that tuple — one more number per object per snapshot, and one more thing
host and peer could disagree about. It does not travel, because the layer an object belongs to is a
pure function of its `kind`, computed locally and identically on every machine.

The argument runs the other way too. A peer holds no simulation for remote entities; it holds
decoded numbers and a `RenderView`. It can still draw a correct scene, because everything the
renderer needs is either in the view (position, rotation, radius, hp) or fixed at startup (the
geometry from lesson 2, the layers from this one). Nothing in the drawing path ever asks the
simulation a question, which is what makes the same `present` function work on a machine that
simulates and on one that only listens.

The finished game keeps three containers for the same reasons and never sorts them.
[The presentation layer](../docs/#/presentation) walks that code; the one-way layer rule behind it
is stated as an invariant in [the architecture overview](../docs/#/architecture).

```preview for=pixi-stage
import { Graphics } from 'pixi.js';
import { createApp } from 'render/app';
import { buildStage } from 'render/stage';

export function mount(canvas: HTMLCanvasElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  void (async () => {
    const app = await createApp(canvas);
    if (stopped) { app.destroy(); return; }
    
    const layers = buildStage(app);

    const b = new Graphics().rect(750, 400, 100, 100).fill(0x555555);
    layers.bullets.addChild(b);
    
    const t = new Graphics().rect(775, 425, 100, 100).fill(0xa98fd4);
    layers.targets.addChild(t);

    const s = new Graphics().rect(800, 450, 100, 100).fill(0x4da3ff);
    layers.ships.addChild(s);

    app.start();
    teardown = (): void => app.destroy();
  })();

  return () => { stopped = true; teardown(); };
}
```
