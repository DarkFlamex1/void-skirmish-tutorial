# 21. Pooled rendering

`render/present.ts` is the renderer: one pass over a `RenderView`, writing five properties per record
onto pooled `Graphics` that were created once. It allocates nothing, branches on `kind` alone, and
imports no simulation class — so it cannot tell a locally simulated world from one replicated off a
host, which is exactly why a peer needs no renderer of its own.

## What you're building

```ts
export const BASE_RADIUS: Record<Kind, number>;

export type Scene = { layers: Layers; pools: Record<Kind, Graphics[]> };

export function createScene(app: Application, perKind: Record<Kind, number>): Scene;

export function present(scene: Scene, v: RenderView): void;
```

1. `BASE_RADIUS` records the radius each kind's geometry was authored at: the hull polygon from
   [11. Graphics, once](11-pixi-shapes.md), the bullet circle at `BASE.bulletRadius` from
   [20. One file for every number](20-constants.md), and `TARGET_RADIUS` from
   [30. Targets that come back](30-target.md).
2. `createScene` builds the layers with `buildStage`, then for each kind creates **one**
   `GraphicsContext` and `perKind[kind]` `Graphics` that share it.
3. Every pool member is added to that kind's layer and starts `visible = false`. A kind absent from
   `perKind` gets no pool at all.
4. `present` resets a per-kind write cursor, then walks `v.objects[0 .. v.n - 1]` once.
5. Each record claims the next slot in its kind's pool and receives exactly five writes: `visible`,
   `position`, `rotation`, `scale` (the ratio `o.radius / BASE_RADIUS[o.kind]`) and `alpha`.
6. `alpha` is `o.hpMax > 0 && o.hp <= 0 ? 0.18 : 1` — has a health bar, and none left.
7. A record whose pool is already full, or whose kind has no pool, is skipped.
8. After the pass, every slot from each kind's cursor to the end of that pool is hidden.
9. No `instanceof`, no downcast, and no allocation anywhere in `present`.

## Background

**A pool, not a scene rebuild.** The obvious renderer creates a `Graphics` per visible object and
destroys it when the object dies. At 256 bullets and 60 frames a second that is up to 15,360
constructions per second, each one a GPU buffer upload, each one garbage. Instead every member of
every pool is built up front and hidden; drawing a frame is then transform mutation on objects that
already exist, and the number of children under each layer never changes for the lifetime of the
scene. The last test asserts precisely that: a hundred frames with a changing bullet count leave
`children.length` identical on all three layers.

**One tessellation per kind.** Each pool is built from a single `GraphicsContext` through
`fromContext`, so all 256 bullets share one tessellated circle. `clear()` plus a redraw per frame
would re-tessellate on the GPU sixty times a second for geometry that never changes. This is the
payoff for the shape of [11. Graphics, once](11-pixi-shapes.md).

```mermaid
graph TD
  ST["app.stage"] --> LB["layers.bullets"]
  ST --> LT["layers.targets"]
  ST --> LS["layers.ships"]
  LB --> PB["pools[KIND_BULLET]<br/>256 Graphics, one context"]
  LT --> PT["pools[KIND_TARGET]<br/>16 Graphics, one context"]
  LS --> PS["pools[KIND_SHIP]<br/>1 Graphics, one context"]
```

Add order is draw order, so bullets sit under targets and targets under ships. Same-kind children stay
grouped in one layer, which is what keeps GPU batching intact.

**The cursor is module-level on purpose.** `present` runs on every rendered frame — 60 to 144 times a
second — inside a budget of 16.67 ms or less, shared with the simulation. A fresh `{}`, `Map` or array
per call would be three allocations a frame, roughly 500 a second, for state that lives for the
duration of one function call. So the per-kind write cursor is a module-level `number[]`, and the first
three statements of `present` reset it. That is safe because `present` is synchronous and never
re-entrant: no `await`, no callback, no second caller mid-pass.

**Records past the end of a pool are skipped, and that is not a bug.** A pool size is a *visual* cap.
Present 100 bullets into a 64-member pool and 64 are drawn; the other 36 still move, still collide and
still expire. The simulation never learns that the renderer ran out of slots, which is the same
decision `src/render/scene.ts` makes with `BULLET_POOL = 256`. The alternative — growing the pool
on demand — moves an allocation into the hot path to fix something the player cannot see.

**Scale is a plain ratio.** The hull was authored around radius 14, so a record with `radius` 28 draws
at `scale` 2. One number drives the sprite size and the hitbox together: a modifier that widens a ship
makes it visibly bigger *and* easier to hit, with no second constant to keep in sync.

**`alpha` needs no type test.** `o.hpMax > 0 && o.hp <= 0` reads as "this thing has a health bar and
has none left". A bullet carries `hpMax` 0, so it never fades however low its `hp` sits. A killed
target carries `hpMax` 60 and `hp` 0, so it drops to `alpha` 0.18 and stays exactly where it died for
its three-second respawn — the fade is the only signal that it is down. Getting there with
`instanceof Target` would mean importing the class, and then this file could no longer render a world
it did not simulate.

**A boundary check you can read off the panel.** Run these tests with nothing else completed and the
reference-code banner lists exactly three modules: `sim/object.ts`, `render/shapes.ts` and
`render/stage.ts`. `RenderView` and `Kind` are types, so those imports are erased at emit and never
enter the runtime graph, and the only value this file pulls out of the simulation is the three `KIND_*`
integers. If `sim/world.ts` or `sim/ship.ts` ever shows up in that banner, the renderer has reached
past `sim/view.ts` into the simulation and the boundary this chapter is built on is already gone.

This exercise runs with `env=dom`: the tests call `createApp`, which needs a real WebGL context, and a
module worker has none. On this page a runaway loop freezes the tab — reload to recover.

### API reference

| Symbol | Purpose | Reference |
| --- | --- | --- |
| `Application` | Owns the renderer, the stage and the ticker | [Pixi docs](https://pixijs.download/release/docs/app.Application.html) |
| `Container` | The layer type; `addChild` parents a pool member into it | [Pixi docs](https://pixijs.download/release/docs/scene.Container.html) |
| `Container.visible` / `position` / `rotation` / `scale` / `alpha` | The only five properties `present` writes | [Pixi docs](https://pixijs.download/release/docs/scene.Container.html) |
| `Graphics` | A drawable instance; `new Graphics(ctx)` shares tessellated geometry | [Pixi docs](https://pixijs.download/release/docs/scene.Graphics.html) |
| `GraphicsContext` | The tessellated geometry itself, built once per kind | [Pixi docs](https://pixijs.download/release/docs/scene.GraphicsContext.html) |
| `buildStage`, `Layers` | The three-layer stage from chapter 1 | [12. Layers](12-pixi-stage.md) |
| `shipContext`, `bulletContext`, `fromContext` | Shared geometry and instances from it | [11. Graphics, once](11-pixi-shapes.md) |

## Your turn

```exercise id=present path=render/present.ts env=dom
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
```

```test for=present
import { describe, expect, it } from 'vitest';
import { createApp } from 'render/app';
import { createScene, present } from 'render/present';
import { KIND_BULLET, KIND_SHIP, KIND_TARGET } from 'sim/object';
import { newRenderView } from 'sim/view';
import type { RenderView } from 'sim/view';

const perKind = { [KIND_SHIP]: 1, [KIND_BULLET]: 64, [KIND_TARGET]: 8 };

function view(records: { kind: number; x?: number; radius?: number; hp?: number; hpMax?: number }[]): RenderView {
  const v = newRenderView();
  records.forEach((r, i) => {
    v.objects.push({
      id: i + 1, kind: r.kind, x: r.x ?? 0, y: 0, rot: 0,
      radius: r.radius ?? 4, hp: r.hp ?? 0, hpMax: r.hpMax ?? 0,
    });
  });
  v.n = records.length;
  return v;
}

describe('createScene', () => {
  it('builds every pool up front and hides it', async () => {
    const app = await createApp(document.createElement('canvas'));
    const scene = createScene(app, perKind);
    expect(scene.pools[KIND_BULLET]).toHaveLength(64);
    expect(scene.pools[KIND_BULLET].every((g) => g.visible === false)).toBe(true);
    app.destroy();
  });
});

describe('present', () => {
  it('shows exactly as many pool members as the view has records', async () => {
    const app = await createApp(document.createElement('canvas'));
    const scene = createScene(app, perKind);
    present(scene, view([{ kind: KIND_BULLET, x: 10 }, { kind: KIND_BULLET, x: 20 }]));
    expect(scene.pools[KIND_BULLET][0].visible).toBe(true);
    expect(scene.pools[KIND_BULLET][0].position.x).toBe(10);
    expect(scene.pools[KIND_BULLET][1].position.x).toBe(20);
    expect(scene.pools[KIND_BULLET][2].visible).toBe(false);

    present(scene, view([]));
    expect(scene.pools[KIND_BULLET].every((g) => g.visible === false)).toBe(true);
    app.destroy();
  });

  it('scales by the ratio of the record radius to the authored radius', async () => {
    const app = await createApp(document.createElement('canvas'));
    const scene = createScene(app, perKind);
    present(scene, view([{ kind: KIND_SHIP, radius: 28 }]));
    // 28 / 14
    expect(scene.pools[KIND_SHIP][0].scale.x).toBeCloseTo(2, 6);
    app.destroy();
  });

  it('fades a thing that has a health bar and no health left', async () => {
    const app = await createApp(document.createElement('canvas'));
    const scene = createScene(app, perKind);
    present(scene, view([
      { kind: KIND_TARGET, hp: 0, hpMax: 60 },
      { kind: KIND_BULLET, hp: 0, hpMax: 0 },
    ]));
    expect(scene.pools[KIND_TARGET][0].alpha).toBeCloseTo(0.18, 6);
    expect(scene.pools[KIND_BULLET][0].alpha).toBe(1);
    app.destroy();
  });

  it('allocates nothing across a hundred changing frames', async () => {
    const app = await createApp(document.createElement('canvas'));
    const scene = createScene(app, perKind);
    const before = [scene.layers.ships.children.length, scene.layers.bullets.children.length, scene.layers.targets.children.length];
    for (let i = 0; i < 100; i++) {
      present(scene, view(Array.from({ length: i % 20 }, () => ({ kind: KIND_BULLET, x: i }))));
    }
    expect([scene.layers.ships.children.length, scene.layers.bullets.children.length, scene.layers.targets.children.length]).toEqual(before);
    app.destroy();
  });

  it('survives more records than the pool can draw', async () => {
    const app = await createApp(document.createElement('canvas'));
    const scene = createScene(app, perKind);
    present(scene, view(Array.from({ length: 100 }, () => ({ kind: KIND_BULLET }))));
    expect(scene.pools[KIND_BULLET].every((g) => g.visible)).toBe(true);
    app.destroy();
  });
});
```

```hint for=present
Two loops in `createScene` (kinds, then members of that kind's pool) and two in `present` (the records, then the hide pass). The per-kind cursor is what connects them: one write position per kind, reset at the top of every call.
```

```hint for=present
`fromContext(ctx)` gives you a `Graphics` sharing one tessellation, and `layer.addChild(g)` parents it. In `present`, `position.set(…)`, `rotation`, `scale.set(…)` and `alpha` are the only four value writes besides `visible` — and the argument to `scale.set` is a ratio of two radii, not a size.
```

```preview for=present
import { BASE } from 'core/constants';
import { makeStepper } from 'core/loop';
import { createLocalSession } from 'game/session';
import { createInput } from 'input/keyboard';
import { createApp } from 'render/app';
import { blend } from 'render/blend';
import { createScene, present } from 'render/present';
import { KIND_BULLET, KIND_SHIP, KIND_TARGET } from 'sim/object';
import { copyInto, newRenderView } from 'sim/view';

/** The chapter-3 session, drawn by the renderer you just wrote. Click the canvas, then fly. */
export function mount(canvas: HTMLCanvasElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  void (async () => {
    const app = await createApp(canvas);
    if (stopped) {
      app.destroy();
      return;
    }

    const session = createLocalSession({ ...BASE }, 8);
    const scene = createScene(app, { [KIND_SHIP]: 1, [KIND_BULLET]: 256, [KIND_TARGET]: 16 });
    const input = createInput(canvas);
    canvas.tabIndex = 0;

    const prev = newRenderView();
    const next = newRenderView();
    const out = newRenderView();
    const stepper = makeStepper(1000 / 60, 8);

    const frame = (): void => {
      stepper.advance(app.ticker.deltaMS, () => {
        copyInto(session.view(), prev);
        session.tick(input.read());
      });
      copyInto(session.view(), next);
      blend(prev, next, stepper.alpha(), out);
      present(scene, out);
    };

    app.ticker.add(frame);
    app.start();
    canvas.focus();

    teardown = (): void => {
      input.dispose();
      app.ticker.remove(frame);
      app.destroy();
    };
  })();

  return () => {
    stopped = true;
    teardown();
  };
}
```

## Why this shape

`present` takes a `Scene` and a `RenderView` and nothing else. It has no reference to a `World`, no
`GameObject` import, no `instanceof`, so there is no code path by which it could ask an object to
update itself or notice that half its records were decoded off the network thirty milliseconds ago. On
a peer, remote entities have no simulation at all — they are interpolated samples produced by
[20. Render between ticks](41-blend.md) — and this file cannot tell. That is the difference between a
renderer you reuse and a renderer you rewrite for multiplayer.

The allocation rule has the same root. A frame budget at 60 Hz is 16.67 ms and the simulation is
already spending part of it. A renderer that allocates per object per frame hands the collector a
steady stream of short-lived garbage, and the pause lands in the middle of a frame — which the player
reads as a stutter indistinguishable from a network hitch. Fixed pools and five property writes make
the render cost constant and boring.

One consequence worth knowing: pool slots are addressed by cursor order, not by entity id. Bullet 17
may be drawn by slot 0 this frame and slot 3 the next, and no `id -> view` map exists to prevent it.
That is fine here because nothing in the renderer animates across frames — every pixel of smoothing
comes from `blend` upstream, which matches by id before `present` ever sees the numbers. The shipped
game makes the same call, with fixed index-addressed pools and no map; see
[presentation — input, canvas, HUD](../docs/#/presentation).
