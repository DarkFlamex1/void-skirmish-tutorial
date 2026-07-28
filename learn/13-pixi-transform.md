# 4. Moving things

<!--PROSE:intro-->

## What you're building

<!--PROSE:contract-->

## Background

<!--PROSE:background-->

## Your turn

```exercise id=pixi-transform path=render/transform.ts env=dom
import type { Container } from 'pixi.js';

export function place(g: Container, x: number, y: number, rot: number, scale: number): void {
  // TODO: write position, rotation and a UNIFORM scale
  void g;
  void x;
  void y;
  void rot;
  void scale;
}

export function spin(g: Container, dt: number, radPerSec: number): void {
  // TODO: advance rotation, and touch nothing else
  void g;
  void dt;
  void radPerSec;
}
```

```test for=pixi-transform
import { describe, expect, it } from 'vitest';
import { Container } from 'pixi.js';
import { place, spin } from 'render/transform';

describe('place', () => {
  it('writes position, rotation and a uniform scale', () => {
    const g = new Container();
    place(g, 120, 340, 1.25, 2);
    expect(g.position.x).toBe(120);
    expect(g.position.y).toBe(340);
    expect(g.rotation).toBe(1.25);
    expect(g.scale.x).toBe(2);
    expect(g.scale.y).toBe(2);
  });
});

describe('spin', () => {
  it('accumulates rotation across calls', () => {
    const g = new Container();
    // three steps of PI rad/s at 1/60 s each = 3 * PI / 60 = PI / 20
    spin(g, 1 / 60, Math.PI);
    spin(g, 1 / 60, Math.PI);
    spin(g, 1 / 60, Math.PI);
    expect(g.rotation).toBeCloseTo(Math.PI / 20, 9);
  });

  it('never touches position', () => {
    const g = new Container();
    place(g, 50, 60, 0, 1);
    spin(g, 1 / 60, Math.PI);
    expect(g.position.x).toBe(50);
    expect(g.position.y).toBe(60);
  });
});
```

```hint for=pixi-transform
TODO-HINT-1
```

```hint for=pixi-transform
TODO-HINT-2
```

```preview for=pixi-transform
import { Container } from 'pixi.js';
import { createApp } from 'render/app';
import { fromContext, shipContext } from 'render/shapes';
import { buildStage } from 'render/stage';
import { place, spin } from 'render/transform';

export function mount(canvas: HTMLCanvasElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  void (async () => {
    const app = await createApp(canvas);
    if (stopped) {
      app.destroy();
      return;
    }
    const layers = buildStage(app);

    const orbit = new Container();
    const hull = fromContext(shipContext(0x4da3ff));
    layers.ships.addChild(orbit);
    orbit.addChild(hull);
    place(hull, 288, 0, 0, 1.8);

    let t = 0;
    const frame = (): void => {
      const dt = app.ticker.deltaMS / 1000;
      t += dt;
      // the orbit container carries the ship around; the ship spins in place inside it
      place(orbit, 800, 450, t * 0.6, 1);
      spin(hull, dt, Math.PI);
    };
    app.ticker.add(frame);
    app.start();

    teardown = (): void => {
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

<!--PROSE:why-->
