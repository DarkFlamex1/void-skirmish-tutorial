# 20. Render between ticks

`render/blend.ts` interpolates between two frames of the same world. The simulation advances in whole
16.67 ms slices and the display refreshes whenever it likes, so most rendered frames fall between two
ticks; `blend` is what draws that in-between position. It is also the exact machinery a peer uses to
draw remote entities 110 ms in the past, which is why it works on a `RenderView` and never on a `World`.

## What you're building

```ts
export function blend(a: RenderView, b: RenderView, t: number, out: RenderView): void;
```

1. `out.tick` is `b.tick` — the output is stamped with the newer of the two frames.
2. For every record in `b` (indices `0 .. b.n - 1`), find the record in `a` with the same `id` by
   linear scan.
3. For a shared id: `lerp` `x`, `y`, `radius` and `hp`; `lerpAngle` `rot`; copy `id`, `kind` and
   `hpMax` straight from `b`.
4. An id present only in `b` is emitted at `b`'s exact values. A newborn has nothing to blend from.
5. An id present only in `a` is dropped.
6. `out` grows the way `capture` grows: push one fresh record only when the write index has reached
   `out.objects.length`. The array never shrinks. `out.n` is the number of records written.

## Background

**Why interpolation is not optional.** The simulation is pinned at 60 Hz — one tick every 16.67 ms,
because that is what makes two machines agree. A 144 Hz display asks for a frame every 6.94 ms, so
two out of every three frames have no new simulation state behind them. Draw the latest tick verbatim
and those frames repeat a position, then jump 16.67 ms of motion at once. At 600 px/s that jump is
10 px, and the eye reads it as stutter, not speed.

`t` comes from the accumulator you built in [14. The fixed timestep](14-fixed-loop.md). After
`advance` has run its whole steps, `alpha()` is the leftover fraction of a step — how far past the
newest tick real time has already travelled, always in `[0, 1)`. Hand `blend` the view captured
*before* the last step as `a`, the view after it as `b`, and that fraction as `t`, and the drawn frame
lands between the two most recent ticks. The picture is at most one tick behind the simulation and it
never stops moving.

**A linear scan is the right lookup.** `n` is a handful: one ship, eight targets, and with a 0.35 s
cooldown and a 1.5 s bullet lifetime about six bullets in flight — a few dozen records at worst. The
inner scan is then a few hundred integer comparisons per frame, which is nothing. A
`Map<number, RenderObject>` would have to be rebuilt every frame because ids come and go, and
rebuilding it allocates and hashes far more than the comparisons it saves. `blend` runs on every
rendered frame, so "allocates nothing" outranks "asymptotically better".

**A newborn is emitted, not faded in.** A bullet that spawned on the last tick exists in `b` and not
in `a`. There is no earlier position to interpolate from — treating a missing record as the origin
would fly every new bullet in from the top-left corner. Emitting `b`'s values means it appears at the
muzzle, at most one frame late.

**A corpse is dropped, not faded out.** An id in `a` but not in `b` died on the last tick. `blend`
never emits it, so `out.n` shrinks and [21. Pooled rendering](42-present.md) hides the slot. Nothing
in this chapter animates a removal; a bullet that hits a target vanishes on the tick boundary.

**`rot` is the one field that cannot use `lerp`.** Going from 3 rad to −3 rad, the difference is
−6 rad the naive way but only 0.283 rad the short way round, because the two angles sit either side of
π. A plain `lerp` would sweep the hull almost all the way round backwards in a single frame.
`lerpAngle` walks the shortest signed delta instead, so the midpoint of 3 and −3 is ±π — which is why
the test asserts `Math.abs(out.objects[0].rot) > 3` rather than a specific number.

**`blend` does not clamp `t`.** `alpha()` already guarantees `[0, 1)`, and the peer session computes
its own fraction from two snapshot timestamps. Nothing in the course ever passes `t > 1`, because
extrapolating a remote entity past its last known position is what makes it rubber-band; the peer
holds the newest frame instead. That decision lives in the caller, not here.

### API reference

| Symbol | Purpose | Reference |
| --- | --- | --- |
| `lerp(a, b, t)` | Scalar interpolation for `x`, `y`, `radius` and `hp` | [22. Six helpers](22-math.md) |
| `lerpAngle(a, b, t)` | Angular interpolation along the shortest signed delta | [22. Six helpers](22-math.md) |
| `RenderView`, `RenderObject` | The flat pooled frame format both inputs and the output use | [32. The render view](32-view.md) |
| `capture`, `copyInto` | The growth rule `blend` copies, and how a caller keeps frame `a` | [32. The render view](32-view.md) |
| `Stepper.alpha()` | Supplies `t`: the leftover fraction of a fixed step | [14. The fixed timestep](14-fixed-loop.md) |
| `Ticker.deltaMS` | Milliseconds since the last rendered frame, fed to `advance` | [Pixi docs](https://pixijs.download/release/docs/ticker.Ticker.html) |

## Your turn

```exercise id=blend path=render/blend.ts env=worker
import { lerp, lerpAngle } from 'core/math';
import type { RenderObject, RenderView } from 'sim/view';

export function blend(a: RenderView, b: RenderView, t: number, out: RenderView): void {
  // TODO: for every record in b, find the record with the same id in a (a linear scan is right:
  // TODO:   n is a few dozen and an index would allocate)
  // TODO: lerp x, y, radius and hp; lerpAngle rot; copy id, kind and hpMax straight from b
  // TODO: an id only in b is emitted at b's exact values — a newborn has nothing to blend from
  // TODO: an id only in a is dropped
  // TODO: grow `out` the same way capture() does, and set out.n
  void a;
  void b;
  void t;
  void out;
  void lerp;
  void lerpAngle;
  const unused: RenderObject | null = null;
  void unused;
}
```

```test for=blend
import { describe, expect, it } from 'vitest';
import { blend } from 'render/blend';
import { newRenderView } from 'sim/view';
import type { RenderView } from 'sim/view';

function frame(records: { id: number; x?: number; rot?: number; hp?: number }[]): RenderView {
  const v = newRenderView();
  for (const r of records) {
    v.objects.push({ id: r.id, kind: 2, x: r.x ?? 0, y: 0, rot: r.rot ?? 0, radius: 10, hp: r.hp ?? 0, hpMax: 100 });
  }
  v.n = records.length;
  return v;
}

describe('blend', () => {
  it('takes the midpoint of a shared id', () => {
    const out = newRenderView();
    blend(frame([{ id: 1, x: 0 }]), frame([{ id: 1, x: 100 }]), 0.5, out);
    expect(out.n).toBe(1);
    expect(out.objects[0].x).toBeCloseTo(50, 9);
  });

  it('rotates across the seam, not through zero', () => {
    const out = newRenderView();
    blend(frame([{ id: 1, rot: 3 }]), frame([{ id: 1, rot: -3 }]), 0.5, out);
    expect(Math.abs(out.objects[0].rot)).toBeGreaterThan(3);
  });

  it('reproduces a at t=0 and b at t=1', () => {
    const out = newRenderView();
    const a = frame([{ id: 1, x: 10, hp: 20 }]);
    const b = frame([{ id: 1, x: 90, hp: 80 }]);
    blend(a, b, 0, out);
    expect(out.objects[0].x).toBeCloseTo(10, 9);
    expect(out.objects[0].hp).toBeCloseTo(20, 9);
    blend(a, b, 1, out);
    expect(out.objects[0].x).toBeCloseTo(90, 9);
    expect(out.objects[0].hp).toBeCloseTo(80, 9);
  });

  it('emits a newborn at its exact values', () => {
    const out = newRenderView();
    blend(frame([{ id: 1, x: 0 }]), frame([{ id: 1, x: 100 }, { id: 2, x: 700 }]), 0.5, out);
    expect(out.n).toBe(2);
    expect(out.objects[1].id).toBe(2);
    expect(out.objects[1].x).toBe(700);
  });

  it('drops an id that only the older frame knows about', () => {
    const out = newRenderView();
    blend(frame([{ id: 1 }, { id: 2 }]), frame([{ id: 1 }]), 0.5, out);
    expect(out.n).toBe(1);
    expect(out.objects[0].id).toBe(1);
  });

  it('reuses its output records frame after frame', () => {
    const out = newRenderView();
    const a = frame([{ id: 1, x: 0 }]);
    const b = frame([{ id: 1, x: 100 }]);
    blend(a, b, 0.25, out);
    const pool = out.objects;
    const first = out.objects[0];
    blend(a, b, 0.75, out);
    expect(out.objects).toBe(pool);
    expect(out.objects[0]).toBe(first);
  });
});
```

```hint for=blend
Two nested loops and one output cursor: the outer walks `b`'s records, the inner walks `a` looking for the same `id`, and whether the inner found anything decides which of the two branches writes the output record.
```

```hint for=blend
`lerp` handles `x`, `y`, `radius` and `hp`; `rot` is the exception and needs `lerpAngle`. Grow `out` exactly as `capture` does — push one blank record only when your write cursor has reached `out.objects.length` — and assign `out.n` once, after the loop, from that cursor.
```

## Why this shape

The same function serves two callers that look nothing alike. A local or host session hands it the
view before and after the last tick with `alpha()` as the weight: interpolation between two states the
caller simulated itself. A peer hands it two *received snapshots* — buffered in a 16-frame ring — and
a weight computed from `now() - INTERP_DELAY_MS`, which is 110 ms in the past. A peer has no
simulation for remote entities at all; it has samples arriving every third tick, and rendering them
110 ms late is what guarantees two samples bracketing the current display time already exist.

That is only possible because `blend` takes two `RenderView` values and knows nothing else. It cannot
ask an object how it moves, so it cannot accidentally simulate. Give it two frames from the same world
and it produces a third frame in the same format — which then feeds `present`, the HUD, or another
`blend`, with no branch anywhere asking where the numbers came from.

`INTERP_DELAY_MS = 110` is a deliberate trade: 110 ms of extra visual latency on remote entities in
exchange for never extrapolating. [64. Living with latency](64-reconcile.md) spends it, and
[prediction](../docs/#/prediction) documents the shipped game making the same trade with the same
constant.

```preview for=blend
import { createApp } from 'render/app';
import { makeStepper } from 'core/loop';
import { blend } from 'render/blend';
import { newRenderView, copyInto } from 'sim/view';
import { Graphics, GraphicsContext } from 'pixi.js';

export function mount(canvas: HTMLCanvasElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  void (async () => {
    const app = await createApp(canvas);
    if (stopped) { app.destroy(); return; }

    const SHIP_CTX = new GraphicsContext().poly([14, 0, -11, 10, -11, -10], true).fill(0x4da3ff);
    const gRaw = new Graphics(SHIP_CTX);
    const gBlend = new Graphics(SHIP_CTX);
    gBlend.tint = 0x55ff55;
    app.stage.addChild(gRaw, gBlend);

    const prev = newRenderView();
    const next = newRenderView();
    const out = newRenderView();
    
    next.n = 2;
    next.objects.push(
      { id: 1, kind: 0, x: 200, y: 300, rot: 0, radius: 14, hp: 100, hpMax: 100 },
      { id: 2, kind: 0, x: 200, y: 600, rot: 0, radius: 14, hp: 100, hpMax: 100 }
    );
    copyInto(next, prev);

    // Simulate at 10Hz to make the jitter very obvious
    const stepper = makeStepper(100, 8);

    const frame = () => {
      stepper.advance(app.ticker.deltaMS, () => {
        copyInto(next, prev);
        next.objects[0].x += 20;
        next.objects[1].x += 20;
        if (next.objects[0].x > 1400) {
          next.objects[0].x = 200;
          next.objects[1].x = 200;
          copyInto(next, prev);
        }
      });

      blend(prev, next, stepper.alpha(), out);

      gRaw.position.set(next.objects[0].x, next.objects[0].y);
      gBlend.position.set(out.objects[1].x, out.objects[1].y);
    };

    app.ticker.add(frame);
    app.start();

    teardown = (): void => {
      app.ticker.remove(frame);
      app.destroy();
    };
  })();

  return () => { stopped = true; teardown(); };
}
```
