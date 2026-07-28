# 5. The fixed timestep

Build a fixed-timestep accumulator. This is the pivot of the engine: the display refreshes at whatever rate it likes, but the simulation only ever advances in whole `stepMs` slices. This is what lets two machines agree at all.

## What you're building

```ts
export type Stepper = {
  advance(elapsedMs: number, step: () => void): number;
  alpha(): number;
};
export function makeStepper(stepMs: number, maxSteps: number): Stepper;
```

1. `advance` adds `elapsedMs` to an accumulator.
2. While the accumulator is `>= stepMs` AND the step count is `< maxSteps`, call `step()`, subtract `stepMs`, and increment the step count.
3. If the step count hits `maxSteps`, drop the backlog (set accumulator to 0) instead of banking it.
4. Return the number of steps that ran.
5. `alpha` returns the leftover fraction of one step, always in `[0, 1)`.

## Background

A 100 ms frame at a 1000/60 ms step yields **5** steps, not 6, because 6 × 16.666… is 100.000000000000014. Pixi's `maxElapsedMS = 100` clamp is roughly six steps. We set `MAX_STEPS = 8` so the spiral-of-death guard sits ABOVE the largest frame Pixi will ever report, not below.

`alpha` is the remainder, which we use later to blend frames smoothly.

| API | Purpose | Link |
| --- | --- | --- |
| `app.ticker` | The render loop | [docs](https://pixijs.download/release/docs/ticker.Ticker.html) |

## Your turn

```exercise id=fixed-loop path=core/loop.ts env=worker
export type Stepper = {
  advance(elapsedMs: number, step: () => void): number;
  alpha(): number;
};

export function makeStepper(stepMs: number, maxSteps: number): Stepper {
  let acc = 0;
  void maxSteps;
  return {
    advance(elapsedMs: number, step: () => void): number {
      // TODO: add elapsedMs to the accumulator
      // TODO: while a whole step is owed AND you are under maxSteps, run step() and subtract
      // TODO: if you hit maxSteps, drop the backlog instead of banking it
      // TODO: return how many steps ran
      void elapsedMs;
      void step;
      void acc;
      return 0;
    },
    alpha(): number {
      // TODO: the leftover fraction of one step, always in [0, 1)
      return 0;
    },
  };
}
```

```test for=fixed-loop
import { describe, expect, it } from 'vitest';
import { makeStepper } from 'core/loop';

const STEP = 1000 / 60; // 16.666… ms

describe('makeStepper', () => {
  it('carries the remainder instead of dropping it', () => {
    const s = makeStepper(STEP, 8);
    let n = 0;
    // 16 < 16.666, so the first frame owes a step; the carry pays for it on the second
    expect(s.advance(16, () => n++)).toBe(0);
    expect(n).toBe(0);
    expect(s.advance(16, () => n++)).toBe(1);
    expect(n).toBe(1);
  });

  it('runs one step per whole slice in a long frame', () => {
    const s = makeStepper(STEP, 8);
    let n = 0;
    // 84 / 16.666… = 5.04, so five whole steps and 0.67 ms carried
    expect(s.advance(84, () => n++)).toBe(5);
    expect(n).toBe(5);
  });

  it('drops the backlog at maxSteps instead of banking it', () => {
    const s = makeStepper(STEP, 8);
    let n = 0;
    expect(s.advance(10000, () => n++)).toBe(8);
    // the next ordinary frame must run exactly one step, not 592
    expect(s.advance(16.7, () => n++)).toBe(1);
  });

  it('does nothing on a zero-length frame', () => {
    const s = makeStepper(STEP, 8);
    let n = 0;
    expect(s.advance(0, () => n++)).toBe(0);
    expect(n).toBe(0);
  });

  it('reports the leftover fraction of a step as alpha', () => {
    const s = makeStepper(STEP, 8);
    s.advance(8, () => {});
    // 8 / 16.666… = 0.48
    expect(s.alpha()).toBeCloseTo(0.48, 2);
  });

  it('keeps alpha below 1 after every call', () => {
    const s = makeStepper(STEP, 8);
    for (const ms of [0, 8, 16, 33, 100, 999]) {
      s.advance(ms, () => {});
      expect(s.alpha()).toBeLessThan(1);
      expect(s.alpha()).toBeGreaterThanOrEqual(0);
    }
  });

  it('is exactly zero immediately after a backlog drop', () => {
    const s = makeStepper(STEP, 8);
    s.advance(10000, () => {});
    expect(s.alpha()).toBe(0);
  });
});
```

```hint for=fixed-loop
Accumulate `elapsedMs` across frames.
```

```hint for=fixed-loop
Use a `while` loop to run `step()` and subtract `stepMs`.
```

## Why this shape

A fixed timestep is a strict networking requirement: floating-point math across different frame rates yields completely different positions within seconds.

Read more about loops in [Sessions](../docs/#/sessions).

```preview for=fixed-loop
import { createApp } from 'render/app';
import { shipContext, fromContext } from 'render/shapes';
import { place } from 'render/transform';
import { makeStepper } from 'core/loop';

export function mount(canvas: HTMLCanvasElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  void (async () => {
    const app = await createApp(canvas);
    if (stopped) { app.destroy(); return; }
    
    const ship = fromContext(shipContext(0x4da3ff));
    app.stage.addChild(ship);

    const stepper = makeStepper(1000 / 60, 8);
    let simX = 100;
    const speed = 300;

    const frame = () => {
      stepper.advance(app.ticker.deltaMS, () => {
        simX += speed * (1/60);
        if (simX > 1500) simX = 100;
      });
      place(ship, simX, 450, 0, 2);
    };

    app.ticker.add(frame);
    app.start();
    teardown = (): void => { app.ticker.remove(frame); app.destroy(); };
  })();

  return () => { stopped = true; teardown(); };
}
```
