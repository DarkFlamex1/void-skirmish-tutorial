# 22. Particles and shake

Particles and shake. This is a NEW subsystem — `src/` has no particles or screen shake at all.

## What you're building

```ts
export type Particle = { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; size: number };
export type Vfx = { particles: Particle[]; shake: number; frame: number; next: number };
export function createVfx(max: number): Vfx;
export function onEvents(vfx: Vfx, events: readonly SimEvent[]): void;
export function stepVfx(vfx: Vfx, dt: number): void;
export function shakeOffset(vfx: Vfx): { x: number; y: number };
```

1. `createVfx` allocates the WHOLE pool once.
2. `onEvents`: `fire` -> 3 particles, `hit` -> 8, `kill` -> 24 plus `shake = min(1, shake + 0.6)`.
3. Reuse pool slots through `next`; never grow the array.
4. `stepVfx`: integrate, `shake *= 1 - 6*dt` (snap to EXACTLY 0 below 0.01), `frame++`.
5. `shakeOffset` derives from `shake` and `frame` ONLY.

## Background

`Vfx` carries a fourth field, `next`: the write cursor into the fixed pool. It is what makes particle reuse deterministic without `Math.random()`. Direction and speed come from the golden angle and `frame`.

## Your turn

```exercise id=vfx path=render/vfx.ts env=worker
import type { SimEvent } from 'sim/world';

export type Particle = { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; size: number };
export type Vfx = { particles: Particle[]; shake: number; frame: number; next: number };

/** The golden angle. Use it — and `frame` — instead of Math.random, which is banned here. */
const GOLDEN = 2.399963229728653;

export function createVfx(max: number): Vfx {
  // TODO: allocate the WHOLE pool once, every particle dead
  void max;
  return { particles: [], shake: 0, frame: 0, next: 0 };
}

export function onEvents(vfx: Vfx, events: readonly SimEvent[]): void {
  // TODO: 'fire' -> 3 particles, 'hit' -> 8, 'kill' -> 24 plus shake = min(1, shake + 0.6)
  // TODO: reuse pool slots through `next`; never grow the array
  // TODO: derive direction and speed from GOLDEN and `frame`, never from Math.random
  void vfx;
  void events;
  void GOLDEN;
}

export function stepVfx(vfx: Vfx, dt: number): void {
  // TODO: integrate every live particle, burn its life, and clamp life at zero
  // TODO: shake *= 1 - 6*dt, and snap to EXACTLY 0 below 0.01
  // TODO: frame++
  void vfx;
  void dt;
}

export function shakeOffset(vfx: Vfx): { x: number; y: number } {
  // TODO: derived from shake and frame only — two machines must shake identically
  void vfx;
  return { x: 0, y: 0 };
}
```

```test for=vfx
import { describe, expect, it } from 'vitest';
import { createVfx, onEvents, shakeOffset, stepVfx } from 'render/vfx';
import type { SimEvent } from 'sim/world';

const hit: SimEvent = { t: 'hit', x: 100, y: 100, dmg: 20, targetId: 1 };
const kill: SimEvent = { t: 'kill', x: 100, y: 100, targetId: 1 };

const live = (v: ReturnType<typeof createVfx>): number => v.particles.filter((p) => p.life > 0).length;

describe('particles', () => {
  it('spawns exactly eight on a hit', () => {
    const v = createVfx(512);
    onEvents(v, [hit]);
    expect(live(v)).toBe(8);
  });

  it('retires every particle once its lifetime is spent', () => {
    const v = createVfx(512);
    onEvents(v, [hit]);
    for (let i = 0; i < 60; i++) stepVfx(v, 1 / 60);
    expect(live(v)).toBe(0);
  });

  it('never grows the pool, however big the burst', () => {
    const v = createVfx(4);
    onEvents(v, [kill]);
    expect(v.particles).toHaveLength(4);
    expect(live(v)).toBe(4);
  });
});

describe('shake', () => {
  it('jumps to exactly 0.6 on a kill', () => {
    const v = createVfx(64);
    onEvents(v, [kill]);
    expect(v.shake).toBe(0.6);
  });

  it('decays to exactly zero inside a second', () => {
    const v = createVfx(64);
    onEvents(v, [kill]);
    for (let i = 0; i < 60; i++) stepVfx(v, 1 / 60);
    expect(v.shake).toBe(0);
  });

  it('offsets nothing when it is not shaking', () => {
    const v = createVfx(64);
    expect(shakeOffset(v)).toEqual({ x: 0, y: 0 });
  });

  it('is reproducible: same events in, same offsets out', () => {
    const a = createVfx(64);
    const b = createVfx(64);
    const seen: string[] = [];
    for (let i = 0; i < 40; i++) {
      const events: SimEvent[] = i === 3 || i === 17 ? [kill] : [];
      onEvents(a, events);
      onEvents(b, events);
      stepVfx(a, 1 / 60);
      stepVfx(b, 1 / 60);
      expect(shakeOffset(a)).toEqual(shakeOffset(b));
      seen.push(JSON.stringify(shakeOffset(a)));
    }
    // and it really did move, so the assertion above is not comparing zeros
    expect(new Set(seen).size).toBeGreaterThan(10);
  });
});
```

```hint for=vfx
Use `GOLDEN * (vfx.frame + j) + j * 0.37` to scatter angles deterministically.
```

```hint for=vfx
Do not use `Math.random()`.
```

```preview for=vfx
import { Container, Graphics, GraphicsContext } from 'pixi.js';
import { BASE } from 'core/constants';
import { makeStepper } from 'core/loop';
import { createLocalSession } from 'game/session';
import { createInput } from 'input/keyboard';
import { createApp } from 'render/app';
import { blend } from 'render/blend';
import { createScene, present } from 'render/present';
import { createVfx, onEvents, shakeOffset, stepVfx } from 'render/vfx';
import { KIND_BULLET, KIND_SHIP, KIND_TARGET } from 'sim/object';
import { copyInto, newRenderView } from 'sim/view';

const SPARK = new GraphicsContext().rect(-1, -1, 2, 2).fill(0xffd9a8);
const MAX_DRAWN = 256;

/** Same session as the last lesson, plus the particles and the camera shake. Kill a target. */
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

    const vfx = createVfx(512);
    const sparkLayer = new Container();
    app.stage.addChild(sparkLayer);
    const sparks: Graphics[] = [];
    for (let i = 0; i < MAX_DRAWN; i++) {
      const g = new Graphics(SPARK);
      g.visible = false;
      sparkLayer.addChild(g);
      sparks.push(g);
    }

    const prev = newRenderView();
    const next = newRenderView();
    const out = newRenderView();
    const stepper = makeStepper(1000 / 60, 8);

    const frame = (): void => {
      stepper.advance(app.ticker.deltaMS, () => {
        copyInto(session.view(), prev);
        session.tick(input.read());
        onEvents(vfx, session.events());
        stepVfx(vfx, 1 / 60);
      });
      copyInto(session.view(), next);
      blend(prev, next, stepper.alpha(), out);
      present(scene, out);

      let at = 0;
      for (const p of vfx.particles) {
        if (p.life <= 0 || at >= sparks.length) continue;
        const g = sparks[at++];
        g.visible = true;
        g.position.set(p.x, p.y);
        g.alpha = p.maxLife > 0 ? p.life / p.maxLife : 0;
        g.scale.set(p.size);
      }
      for (let i = at; i < sparks.length; i++) sparks[i].visible = false;

      const shake = shakeOffset(vfx);
      app.stage.position.set(shake.x, shake.y);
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

This subsystem is short precisely because the simulation emits events instead of calling `spawnParticle()` inline. Two machines must produce identical shake.

Read more in [Presentation](../docs/#/presentation).
