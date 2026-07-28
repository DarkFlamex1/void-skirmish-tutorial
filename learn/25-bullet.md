# 11. The simplest object

A bullet is the least interesting entity in the game, which is why it goes first. It moves, it
expires, it dies against a wall, and it damages nothing itself — damage belongs to whatever it
hits. Its `write` pushes three numbers after the eight-slot base prefix, and those three are all
a peer needs to draw a shot it never simulated.

## What you're building

```ts
export class Bullet extends GameObject {
  readonly kind = KIND_BULLET;

  vx = 0;     // world-space velocity, px/s
  vy = 0;
  dmg = 0;    // damage handed to whatever it hits
  life = 0;   // seconds remaining
  owner = 0;  // id of the ship that fired it

  update(dt: number, w: World): void { /* … */ }
  write(out: number[]): void { /* … */ }
  read(t: readonly number[], i: number): void { /* … */ }
}
```

`x`, `y`, `rot`, `radius`, `hp`, `hpMax`, `id` and `alive` all come from `GameObject`. A bullet
leaves `hp` and `hpMax` at 0, which is the base class's way of saying "this thing has no health
bar".

1. `kind` is `KIND_BULLET` and `readonly` — the discriminant a receiver uses to pick a
   constructor.
2. `update` burns lifetime first: `life -= dt`. If `life` has reached 0 or below, emit
   `{ t: 'expire', x, y }`, call `w.kill(this)`, and **return** — no integration, no wall test.
3. Otherwise integrate with its own velocity: `x += vx * dt`, `y += vy * dt`.
4. If the new position is past any of the four arena edges — measured against `radius`, not 0 —
   emit `{ t: 'bounce', x, y }` at the position it reached and call `w.kill(this)`. One event,
   then death.
5. A bullet never damages anything and never spawns anything. It overrides no `onHit`, so it
   inherits the base no-op.
6. `write` pushes exactly three numbers: `q1(vx)`, `q1(vy)`, `owner`. `read` assigns the same
   three, in the same order, from `t[i]`, `t[i + 1]`, `t[i + 2]`.

## Background

**Lifetime before movement.** A bullet whose last tick expires must not also report a wall hit,
so the expire branch returns rather than falling through. With `life = 2/60` and `dt = 1/60`, the
first `update` leaves it alive with `life` at 1/60, and the second takes it to 0 and emits exactly
one `expire`.

**Both deaths are deferred.** `w.kill(this)` sets `alive = false` and does nothing else; the
object stays in `w.objects` until `flush()` runs at the end of the tick. That is why a bullet is
never updated twice: the update pass in the next lesson guards on `alive`, and by the following
tick `World` no longer holds it at all. The test drives one bullet to expiry, calls `w.flush()`,
and asserts one `expire` event and an empty world — a second `expire` would mean something is
updating corpses.

**The wall test uses `radius`.** A bullet dies when its edge reaches the wall, the same
convention the ship uses when it clamps to `radius`. With a radius-4 bullet at x = 1592 and
`vx = 600`, one tick puts it at 1602, past `ARENA.w - radius` = 1596, and the emitted `bounce`
carries 1602 — the position it actually reached, not the wall it crossed. Chapter 4 turns that
coordinate into a particle burst and a 220 Hz sine of 35 ms.

**The event is named for what the player hears, not for what the physics does.** These bullets do
not bounce; the first wall ends the shot. The shipped game's bullets carry a `bounces` counter and
a `stick` timer and really do rebound at full speed, which is 58 lines of `stepBullets` against
the 20 here. Same shape, more rules.

**Three numbers on the wire.** `vx`, `vy` and `owner` are the fields a receiver cannot derive
from a position. `dmg` and `life` stay home: expiry and damage are decisions, and decisions belong
to the host. `q1` rounds to one decimal, so a `vx` of 123.456 comes back as 123.5 — the test pins
the round trip to one decimal place, which is exactly the quantisation step. `owner` is an integer
id and is pushed raw, because rounding an id is a bug and not a saving.

| Symbol | Purpose | Reference |
| --- | --- | --- |
| `GameObject` | the base holding `id`, `alive`, `x`, `y`, `rot`, `radius`, `hp`, `hpMax` | [9. The GameObject](23-gameobject.md) |
| `World.emit(e)` | append a `SimEvent` to this tick's list | [10. The World that owns them](24-world.md) |
| `World.kill(o)` | flag `alive = false`; removal waits for `flush()` | [10. The World that owns them](24-world.md) |
| `q1(v)` | round to one decimal — the wire's quantisation step | [8. Six helpers](22-math.md) |
| `ARENA` | `{ w: 1600, h: 900 }`, the arena in pixels | [6. One file for every number](20-constants.md) |

## Your turn

```exercise id=bullet path=sim/bullet.ts env=worker
import { ARENA } from 'core/constants';
import { q1 } from 'core/math';
import { GameObject, KIND_BULLET } from 'sim/object';
import type { World } from 'sim/world';

export class Bullet extends GameObject {
  readonly kind = KIND_BULLET;

  vx = 0;
  vy = 0;
  dmg = 0;
  life = 0;
  owner = 0;

  update(dt: number, w: World): void {
    // TODO: burn life; at or below zero emit { t: 'expire', ... }, kill yourself and return
    // TODO: integrate x and y with your own velocity
    // TODO: past any arena edge, emit { t: 'bounce', ... } and die there
    void dt;
    void w;
    void ARENA;
  }

  write(out: number[]): void {
    // TODO: quantised vx, quantised vy, owner — exactly three numbers
    void out;
    void q1;
  }

  read(t: readonly number[], i: number): void {
    // TODO: the same three, in the same order, starting at i
    void t;
    void i;
  }
}
```

```test for=bullet
import { describe, expect, it } from 'vitest';
import { ARENA, BASE } from 'core/constants';
import { Bullet } from 'sim/bullet';
import { World } from 'sim/world';

const fresh = (): World => new World({ ...BASE });

function shot(w: World, over: Partial<Bullet> = {}): Bullet {
  const b = w.add(new Bullet());
  b.x = 800;
  b.y = 450;
  b.radius = 4;
  b.dmg = 20;
  b.life = 1.5;
  Object.assign(b, over);
  w.flush();
  return b;
}

describe('Bullet.update', () => {
  it('integrates position with its own velocity', () => {
    const w = fresh();
    const b = shot(w, { vx: 600, vy: 0 });
    b.update(1 / 60, w);
    // 800 + 600/60
    expect(b.x).toBeCloseTo(810, 9);
  });

  it('expires exactly when its lifetime runs out', () => {
    const w = fresh();
    const b = shot(w, { vx: 0, vy: 0, life: 2 / 60 });
    b.update(1 / 60, w);
    expect(b.alive).toBe(true);
    b.update(1 / 60, w);
    expect(b.life).toBeCloseTo(0, 9);
    expect(b.alive).toBe(false);
    expect(w.events).toEqual([{ t: 'expire', x: 800, y: 450 }]);
  });

  it('bounces off the arena edge exactly once and dies there', () => {
    const w = fresh();
    const b = shot(w, { x: ARENA.w - 8, vx: 600, vy: 0 });
    b.update(1 / 60, w);
    expect(b.alive).toBe(false);
    const bounces = w.events.filter((e) => e.t === 'bounce');
    expect(bounces).toHaveLength(1);
    expect(bounces[0].x).toBe(b.x);
  });

  it('is never updated again once the world has dropped it', () => {
    const w = fresh();
    const b = shot(w, { vx: 0, vy: 0, life: 1 / 60 });
    b.update(1 / 60, w);
    w.flush();
    expect(w.objects).toHaveLength(0);
    // one expire, and no second one, because World no longer holds the bullet
    expect(w.events.filter((e) => e.t === 'expire')).toHaveLength(1);
  });
});

describe('Bullet wire fields', () => {
  it('writes exactly three numbers after the base prefix', () => {
    const w = fresh();
    const b = shot(w, { vx: 123.456, vy: -78.94, owner: 7 });
    const wire: number[] = [];
    b.write(wire);
    expect(wire).toHaveLength(3);
  });

  it('round-trips velocity and owner within the quantisation step', () => {
    const w = fresh();
    const src = shot(w, { vx: 123.456, vy: -78.94, owner: 7 });
    const wire: number[] = [];
    src.write(wire);
    const copy = new Bullet();
    copy.read(wire, 0);
    expect(copy.vx).toBeCloseTo(123.456, 1);
    expect(copy.vy).toBeCloseTo(-78.94, 1);
    expect(copy.owner).toBe(7);
  });
});
```

```hint for=bullet
Two deaths, one wire pair: whichever way the bullet dies it emits its own event before `w.kill(this)`, and whatever order `write` pushes in, `read` assigns in the same order.
```

```hint for=bullet
Burn `life` and `return` from the expire branch before you integrate; the edge test compares `x` against `this.radius` and `ARENA.w - this.radius`, and `y` against `this.radius` and `ARENA.h - this.radius`; in `write`, `q1` the two velocity components and push `owner` raw.
```

## Why this shape

A `Bullet` is under 50 lines because it does one thing and reports two facts. It never calls
`playSound`, never spawns a particle and never subtracts a hit point. It emits `expire` and
`bounce` and forgets them, and something outside the simulation decides what those mean —
`render/vfx.ts` ignores both, `audio/sfx.ts` maps `bounce` to a sine and `expire` to `null`. Wire
a `play()` call into `update` instead and the simulation stops being replayable: a peer
reconciling ten ticks of history would fire ten sounds for one shot.

Deferred death is the other half of the same argument. `w.kill` only sets a flag, so the object
list never changes shape while something is iterating it. That is what lets `stepWorld` walk the
array while bullets are dying in it, and it is what lets `60-protocol` decode a snapshot into a
live world mid-frame — a decoder that spliced arrays would have to know who else was reading them.

The three own fields are the smallest `write`/`read` pair in the course, and they set the pattern
every later object follows: send what cannot be derived, quantise what is continuous, leave
integers alone, and keep host-only state off the wire entirely.

Compare the flat version this refactors: [simulation — `src/sim/step.ts`](../docs/#/simulation).

```preview for=bullet
import { createApp } from 'render/app';
import { bulletContext, fromContext } from 'render/shapes';
import { place } from 'render/transform';
import { makeStepper } from 'core/loop';
import { World } from 'sim/world';
import { Bullet } from 'sim/bullet';
import { BASE, DT } from 'core/constants';
import { Graphics } from 'pixi.js';

export function mount(canvas: HTMLCanvasElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  void (async () => {
    const app = await createApp(canvas);
    if (stopped) { app.destroy(); return; }
    
    const w = new World({...BASE});
    const views = new Map<number, Graphics>();
    app.stage.addChild(new Graphics().rect(0, 0, 1600, 900).stroke({width: 4, color: 0x555555}));

    const stepper = makeStepper(1000 / 60, 8);
    let fireTimer = 0;

    const frame = () => {
      stepper.advance(app.ticker.deltaMS, () => {
        fireTimer -= DT;
        if (fireTimer <= 0) {
          fireTimer = 0.1;
          const b = w.add(new Bullet());
          b.x = 800; b.y = 450; b.radius = 4; b.life = 3;
          const a = Math.random() * Math.PI * 2;
          b.vx = Math.cos(a) * 800;
          b.vy = Math.sin(a) * 800;
        }

        w.events.length = 0;
        for (const o of w.objects) if (o.alive) o.update(DT, w);
        w.flush();
      });

      const aliveIds = new Set<number>();
      for (const o of w.objects) {
        aliveIds.add(o.id);
        let g = views.get(o.id);
        if (!g) {
          g = fromContext(bulletContext(4));
          app.stage.addChild(g);
          views.set(o.id, g);
        }
        place(g, o.x, o.y, 0, 1);
      }

      for (const [id, g] of views.entries()) {
        if (!aliveIds.has(id)) {
          g.removeFromParent();
          views.delete(id);
        }
      }
    };

    app.ticker.add(frame);
    app.start();

    teardown = (): void => { app.ticker.remove(frame); app.destroy(); };
  })();

  return () => { stopped = true; teardown(); };
}
```
