# 1. Booting Pixi

`createApp` is the one place this project touches Pixi's bootstrap. It initialises a 1600 × 900
renderer against a canvas you hand it, clears to the arena's near-black, and leaves Pixi's own
ticker **stopped** — the game owns a fixed-timestep loop, and time has to enter through exactly
one door. That single door is what lets a host and a peer agree on how far the world moved.

## What you're building

```ts
export async function createApp(canvas: HTMLCanvasElement): Promise<Application>;
```

1. Construct an `Application`, then `await app.init(...)`. Pixi 8 splits construction from
   initialisation, which is why this function is async and returns a promise.
2. Render into the canvas you were given — `app.canvas` must be that exact element, not a new one.
3. Size the drawing surface to the arena: `width: 1600`, `height: 900`, so `app.screen` reports
   1600 × 900.
4. Clear to `background: 0x0b0d17`, with `antialias: true`.
5. Pass `autoStart: false`, so `app.ticker.started` is `false` when the promise resolves.
6. Return the initialised `Application`. Nothing else in the course calls `init`.

## Background

### Two-phase construction

`new Application()` allocates a shell: a stage `Container`, a `Ticker`, and an empty renderer slot.
It cannot draw anything. `init()` is what picks a backend — WebGL, or WebGPU where available —
acquires the context and compiles the first shaders, and that work is asynchronous. So every Pixi 8
program has an `await` in its startup path, and everything that consumes `createApp` inherits it.

Three things come out of `init` that later lessons depend on:

- `app.stage` — the root `Container`. Lesson 3 hangs three layers off it and nothing else ever
  touches it.
- `app.ticker` — one animation-frame pump. Lesson 5 subscribes a single callback to it.
- `app.screen` — the logical size, 1600 × 900 here. The simulation's arena is
  `{ w: 1600, h: 900 }`, so one world unit is one pixel and there is no camera transform to get
  wrong. CSS stretches the canvas to fill whatever the window is; the simulation never learns the
  window size, which is precisely why two machines with different monitors compute identical
  positions.

### Why `autoStart: false`

Left at its default, `init()` calls `ticker.start()` before it resolves, and the ticker then fires
once per animation frame — 60 times a second on one machine, 144 on another, twice in quick
succession after a stalled frame. Drive a simulation directly from that callback and the game runs
2.4× faster on the 144 Hz monitor. Scaling every calculation by the frame delta does not fix it
either: two machines would still compute different numbers from different deltas, and chapter 6
needs them to compute the same ones. The fix is to refuse to advance except in whole fixed slices,
which is lesson 5. Until that accumulator exists, nothing should tick at all — so the ticker stays
stopped, and `app.start()` is called by whatever code ends up owning the loop.

### This exercise runs on the page, not in a worker

Most exercises in this course run in a module worker with a 3-second watchdog. The four Pixi
lessons in this chapter are marked `env=dom` instead, because `init()` needs a real WebGL context
and a real `document.createElement('canvas')`, and a worker has neither. The trade is that a
runaway loop here freezes the tab rather than tripping the watchdog — reload to recover.

Notice that each test builds its own `Application` and calls `app.destroy()` at the end. A browser
keeps only a limited number of live WebGL contexts and starts losing the oldest, so leaking one per
test would make some later suite fail for no visible reason.

| Symbol | Purpose | Reference |
| --- | --- | --- |
| `Application` | Renderer, stage and ticker behind one façade | [app.Application](https://pixijs.download/release/docs/app.Application.html) |
| `Application.init(options)` | Async setup; reads `canvas`, `width`, `height`, `background`, `antialias`, `autoStart` | [app.Application](https://pixijs.download/release/docs/app.Application.html) |
| `Application.screen` | The logical drawing size, as a rectangle | [app.Application](https://pixijs.download/release/docs/app.Application.html) |
| `Application.canvas` | The element the renderer draws into | [app.Application](https://pixijs.download/release/docs/app.Application.html) |
| `Application.ticker` | The per-frame pump; `started` says whether it is running | [ticker.Ticker](https://pixijs.download/release/docs/ticker.Ticker.html) |
| `HTMLCanvasElement` | The DOM element you pass in | [MDN](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement) |

## Your turn

```exercise id=pixi-app path=render/app.ts env=dom
import { Application } from 'pixi.js';

export async function createApp(canvas: HTMLCanvasElement): Promise<Application> {
  const app = new Application();
  // TODO: await app.init({ ... }) with the canvas, the arena size, the background, antialias,
  // TODO: and autoStart turned off — the game owns its own loop.
  void canvas;
  return app;
}
```

```test for=pixi-app
import { describe, expect, it } from 'vitest';
import { Application } from 'pixi.js';
import { createApp } from 'render/app';

describe('createApp', () => {
  it('returns an initialised Application bound to the canvas it was given', async () => {
    const canvas = document.createElement('canvas');
    const app = await createApp(canvas);
    expect(app).toBeInstanceOf(Application);
    expect(app.canvas).toBe(canvas);
    expect(app.renderer).toBeDefined();
    app.destroy();
  });

  it('sizes the screen to the arena', async () => {
    const app = await createApp(document.createElement('canvas'));
    expect(app.screen.width).toBe(1600);
    expect(app.screen.height).toBe(900);
    app.destroy();
  });

  it('leaves the ticker stopped so the fixed-step loop owns time', async () => {
    const app = await createApp(document.createElement('canvas'));
    expect(app.ticker.started).toBe(false);
    app.destroy();
  });
});
```

```hint for=pixi-app
An `Application` can do nothing until you await its setup call — `expect(app.renderer).toBeDefined()` is what catches skipping it.
```

```hint for=pixi-app
`init` takes a single options object; the keys the assertions read are `canvas`, `width`, `height` and the one flag that decides whether Pixi starts a ticker of its own.
```

## Why this shape

One bootstrap, one clock. Every later chapter assumes both.

`createApp` being the only caller of `init` means the arena is 1600 × 900 everywhere, on every
machine, without a single runtime check. Positions on the wire are plain world coordinates because
world coordinates and pixels are the same thing here — chapter 6's snapshot tuple carries `x` and
`y` quantised to one decimal and nothing else. No viewport, no scale factor, no device pixel ratio
for the two machines to disagree about.

`autoStart: false` is the first half of a rule chapter 6 cannot survive without: **the simulation
advances only when something explicitly asks it to.** Pixi's ticker is a display clock, and a
display clock is the wrong clock for a world two machines have to replay identically. Lesson 5
builds the right one. Lessons 2 to 4 draw with the ticker under deliberate manual control, and the
one preview that animates calls `app.start()` for itself, because decoration is allowed to run at
display rate and a simulation is not.

The finished game does the same thing at a larger scale: one `createScene()` owns the entire Pixi
surface, and `main.ts` calls `app.start()` only once a session exists to drive.
[Sessions and the fixed-step loop](../docs/#/sessions) covers that side;
[the presentation layer](../docs/#/presentation) is the tour of the rendering code itself.

```preview for=pixi-app
import { createApp } from 'render/app';

export function mount(canvas: HTMLCanvasElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  void (async () => {
    const app = await createApp(canvas);
    if (stopped) { app.destroy(); return; }
    app.start();
    teardown = (): void => app.destroy();
  })();

  return () => { stopped = true; teardown(); };
}
```
