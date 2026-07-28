# 15. Targets that come back

Chapter 2 built an engine: objects that tick, a `World` that owns their order, collision that names
no concrete type. Chapter 3 turns it into a game — a ring of targets that take damage and come
back, a score folded out of the event list, a flat view of the world for everything that draws or
sends, and the `Session` seam that chapter 6 replaces with a host and a peer.

This lesson is the first entity that can be damaged. It never leaves the world, because a target
that respawns has to come back with the same `id`: a peer that saw that id vanish would tear down
one entity and construct a different one in its place.

## What you're building

```ts
export const RESPAWN_S = 3;
export const TARGET_RADIUS = 20;
export const RING_R = Math.min(ARENA.w, ARENA.h) * 0.32;

export class Target extends GameObject {
  readonly kind = KIND_TARGET;
  respawn = 0;

  onHit(dmg: number, by: GameObject, w: World): void;
  update(dt: number, _w: World): void;
  write(_out: number[]): void;
  read(_t: readonly number[], _i: number): void;
}

export function spawnRing(w: World, count: number, hpMax: number): Target[];
```

1. `RING_R` is the short arena axis times `0.32` — `Math.min(1600, 900) * 0.32`, which is `288`.
2. `onHit` subtracts `dmg` from `hp` and never goes below zero.
3. `onHit` emits exactly one `hit` event carrying the **impact** position — `by.x` and `by.y`, not
   its own — plus `dmg` and `targetId: this.id`.
4. On the blow that empties it, `onHit` emits a `kill` at the same position **as well as** the
   `hit`. Both, in that order, from the one call.
5. `onHit` never calls `w.kill(this)`. A target that respawns stays in the world.
6. `update` runs the respawn clock only while `hp <= 0`: `respawn += dt`, and at
   `respawn >= RESPAWN_S` restore `hp = hpMax` and reset `respawn` to `0`.
7. `write` and `read` are empty bodies. Nothing a `Target` owns goes on the wire.
8. `spawnRing` adds `count` targets at angle `2πi / count` on a circle of radius `RING_R` around
   the arena centre, each with `radius = TARGET_RADIUS` and `hp = hpMax = hpMax`, then calls
   `w.flush()` and returns them in ring order.

## Background

**The ring.** The arena is 1600 × 900, so the centre is `(800, 450)` and `RING_R` is 288. Target 0
sits at angle zero, which is `(800 + 288, 450 + 0)` — due +X of the centre. That is not an
arbitrary choice: a `Ship` spawns at the centre with `rot = 0`, and `rot = 0` points due +X, so the
first target is already in the crosshairs before you touch a key. `33-session.md` fires 400 ticks
of `IN_FIRE` at nothing in particular and scores hits because of it.

`0.32` of the short axis leaves room to fly. The ring's top edge clears the wall by
`450 - 288 - 20 = 142` px, and a bullet crossing from the ship's muzzle to the near edge of a
target travels `288 - 20 - 19 = 249` px — 0.356 s at `bulletSpeed` 700, comfortably inside the
1.5 s `bulletLifetime`.

**Ids start at 1.** `World.add` assigns `o.id = this.nextId++` and `nextId` starts at `1`, so a
four-target ring gets ids 1, 2, 3, 4. Nothing in this course is 0-based on the wire; `id = 0` is
the "not yet added" value every `GameObject` starts with.

**`spawnRing` flushes.** `add` only queues into the world's `pending` array — that deferral is what
keeps a mid-tick spawn from changing what any other machine computes (`24-world.md`). A caller who
got four targets back that `w.byId` could not find, and that `stepWorld` would not update for one
tick, would have a puzzle rather than a world. So `spawnRing` ends with one `w.flush()`.

**Damage lives in the receiver.** `collide` (`27-collide.md`) has already done the geometry and
decided a hit happened; all it does is call `o.onHit(b.dmg, b, w)`. Every decision about what a hit
*costs* is here: the arithmetic, the floor at zero, both events, and the three-second clock. That
split is why `sim/collide.ts` has never heard of `Target`, and why an armoured target that halves
incoming damage is one new file and no edit to collision.

**Why `by`, not `this`.** The second argument is the bullet. Its position is where the impact
visually happened, up to `TARGET_RADIUS` = 20 px from the target's centre. The `hit` event carries
that point because chapter 4 spawns 8 particles at it (`43-vfx.md`) — particles at the centre of a
40 px disc look like the target exploded from the inside.

**The respawn boundary is `>=`.** `respawn` accumulates floating-point `dt`, so it will almost
never land exactly on `3`. One test steps 174 ticks of `1/60` (2.9 s) and asserts `hp` is still 0,
then 7 more to cross. A second test steps `dt = 1` three times, which lands on exactly `3.0` and
only respawns if the comparison is inclusive.

### API reference

| Symbol | Purpose | Reference |
| --- | --- | --- |
| `Math.min` | picks the short arena axis for `RING_R` | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/min) |
| `Math.max` | floors health at zero | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/max) |
| `Math.cos` / `Math.sin` | ring offsets from an angle | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/cos) |
| `GameObject.onHit` | the polymorphic damage hook you are overriding | [9. The GameObject](23-gameobject.md) |
| `World.add` / `World.flush` | assigns the id, then makes the object visible | [10. The World that owns them](24-world.md) |
| `World.emit` | appends one `SimEvent` to this tick's list | [10. The World that owns them](24-world.md) |
| `collide` | your caller — it decides a hit happened, you decide what it costs | [13. Collision without knowing](27-collide.md) |

## Your turn

```exercise id=target path=sim/target.ts env=worker
import { ARENA } from 'core/constants';
import { GameObject, KIND_TARGET } from 'sim/object';
import type { World } from 'sim/world';

export const RESPAWN_S = 3;
export const TARGET_RADIUS = 20;
export const RING_R = 0; // TODO: the short arena axis * 0.32

export class Target extends GameObject {
  readonly kind = KIND_TARGET;
  respawn = 0;

  onHit(dmg: number, by: GameObject, w: World): void {
    // TODO: subtract damage, never below zero
    // TODO: emit one 'hit' carrying the IMPACT position (that is `by`, not you) and your id
    // TODO: when the health reaches zero, also emit 'kill'
    // TODO: do NOT kill yourself — a target that respawns has to keep its id
    void dmg;
    void by;
    void w;
  }

  update(dt: number, _w: World): void {
    // TODO: only while down, run the respawn clock; at RESPAWN_S come back whole and reset it
    void dt;
  }

  write(_out: number[]): void {}
  read(_t: readonly number[], _i: number): void {}
}

export function spawnRing(w: World, count: number, hpMax: number): Target[] {
  const out: Target[] = [];
  // TODO: `count` targets at angle 2*PI*i/count on a circle of RING_R around the arena centre
  // TODO: give each one TARGET_RADIUS and full health, then flush so the caller can use the world
  void w;
  void count;
  void hpMax;
  void ARENA;
  return out;
}
```

```test for=target
import { describe, expect, it } from 'vitest';
import { BASE } from 'core/constants';
import { Bullet } from 'sim/bullet';
import { RESPAWN_S, Target, spawnRing } from 'sim/target';
import { World } from 'sim/world';

const fresh = (): World => new World({ ...BASE });

function shooter(w: World, x: number, y: number): Bullet {
  const b = new Bullet();
  b.x = x;
  b.y = y;
  b.dmg = 20;
  return b;
}

describe('spawnRing', () => {
  it('places the requested count on a circle around the arena centre', () => {
    const w = fresh();
    const ts = spawnRing(w, 4, 60);
    expect(ts).toHaveLength(4);
    for (const t of ts) {
      expect(t.hp).toBe(60);
      expect(t.hpMax).toBe(60);
      expect(t.radius).toBe(20);
    }
    // World.nextId starts at 1, so the ids are 1..4 — not 0-based
    expect(ts.map((t) => t.id)).toEqual([1, 2, 3, 4]);
  });

  it('starts the ring at angle zero, due +X of the centre', () => {
    const w = fresh();
    const ts = spawnRing(w, 4, 60);
    // 800 + 288, 450 + 0
    expect(ts[0].x).toBeCloseTo(1088, 6);
    expect(ts[0].y).toBeCloseTo(450, 6);
  });

  it('leaves the world usable straight away', () => {
    const w = fresh();
    spawnRing(w, 3, 60);
    expect(w.objects).toHaveLength(3);
    expect(w.byId(1)).toBeDefined();
  });
});

describe('Target.onHit', () => {
  it('takes damage and reports the impact position, not its own', () => {
    const w = fresh();
    const t = spawnRing(w, 1, 60)[0];
    const b = shooter(w, 111, 222);
    t.onHit(20, b, w);
    expect(t.hp).toBe(40);
    const hits = w.events.filter((e) => e.t === 'hit');
    expect(hits).toHaveLength(1);
    expect(hits[0]).toEqual({ t: 'hit', x: 111, y: 222, dmg: 20, targetId: t.id });
    expect(w.events.filter((e) => e.t === 'kill')).toHaveLength(0);
  });

  it('emits hit AND kill on the blow that empties it, and stays in the world', () => {
    const w = fresh();
    const t = spawnRing(w, 1, 40)[0];
    const b = shooter(w, 5, 6);
    t.onHit(20, b, w);
    t.onHit(20, b, w);
    expect(t.hp).toBe(0);
    expect(t.alive).toBe(true);
    expect(w.events.filter((e) => e.t === 'hit')).toHaveLength(2);
    expect(w.events.filter((e) => e.t === 'kill')).toHaveLength(1);
  });
});

describe('Target.update', () => {
  it('stays down until the respawn timer elapses, then comes back whole', () => {
    const w = fresh();
    const t = spawnRing(w, 1, 60)[0];
    t.onHit(60, shooter(w, 0, 0), w);
    expect(t.hp).toBe(0);

    // 2.9 s: 174 ticks of 1/60
    for (let i = 0; i < 174; i++) t.update(1 / 60, w);
    expect(t.hp).toBe(0);

    // past 3.0 s
    for (let i = 0; i < 7; i++) t.update(1 / 60, w);
    expect(t.hp).toBe(60);
    expect(t.respawn).toBe(0);
  });

  it('respawns on the exact boundary when the clock is exact', () => {
    const w = fresh();
    const t = spawnRing(w, 1, 60)[0];
    t.onHit(60, shooter(w, 0, 0), w);
    for (let i = 0; i < RESPAWN_S; i++) t.update(1, w);
    expect(t.hp).toBe(60);
  });

  it('never starts the timer on a living target', () => {
    const w = fresh();
    const t = spawnRing(w, 1, 60)[0];
    for (let i = 0; i < 600; i++) t.update(1 / 60, w);
    expect(t.respawn).toBe(0);
    expect(t.hp).toBe(60);
  });
});

describe('Target wire fields', () => {
  it('writes nothing of its own', () => {
    const t = new Target();
    const wire: number[] = [];
    t.write(wire);
    expect(wire).toHaveLength(0);
  });
});
```

```hint for=target
The damage arithmetic and both events belong to the receiver — `collide` has already decided a hit happened. The impact position is on the argument named `by`, not on `this`.
```

```hint for=target
Order inside `onHit`: floor the health with `Math.max`, `w.emit` the `hit`, then the `kill` from the same call when nothing is left. In `spawnRing` the angle is `(Math.PI * 2 * i) / count`, `w.add` is what assigns the id, and one `w.flush()` after the loop is what makes the world usable.
```

## Why this shape

A snapshot is a list of tuples keyed by `id`, and `decodeSnap` (`60-protocol.md`) treats an id that
is present in the world but absent from the snapshot as dead. If `onHit` called `w.kill(this)`, the
target would leave `w.objects`, stop appearing in snapshots, and come back three seconds later with
a fresh id from `nextId`. Every peer would destroy one entity and construct another: a new health
bar, a new interpolation history, a visible pop where there should be a fade and a return. Holding
`hp` at 0 for 3 s instead means the entity is continuous for its whole life and only one field
changes. The shipped game does the same thing with dead ships — `src/sim/step.ts` freezes them
rather than removing them, and the renderer draws them at `alpha = 0.18`.

`write` and `read` are empty because `hp` is already on the wire. Every snapshot tuple opens with
the same eight slots — `[kind, id, q1(x), q1(y), rot, q1(radius), q1(hp), q1(hpMax)]` — and `write`
appends only what a subclass owns beyond that. A `Target` owns exactly one extra field, `respawn`,
and it is host-only bookkeeping: only the host runs `update`, so a peer that received `respawn`
could do nothing with it but display it, and a peer that ran its own respawn clock would disagree
with the host on the exact tick a target came back. Sending it would cost bytes per target per
snapshot to buy a desync.

The shipped game has no targets at all — it damages ships and nothing else — so this is the first
place the course adds an entity kind the multiplayer build never needed. Read the flat two-array
version it grew out of in [Simulation](../docs/#/simulation), then compare: adding `Target` here
was one file and zero edits to `collide`, `stepWorld` or the renderer.

```preview for=target
import { createApp } from 'render/app';
import { makeStepper } from 'core/loop';
import { World } from 'sim/world';
import { Ship } from 'sim/ship';
import { Bullet } from 'sim/bullet';
import { Target, spawnRing } from 'sim/target';
import { stepWorld } from 'sim/tick';
import { BASE, DT } from 'core/constants';
import { KIND_SHIP, KIND_BULLET, KIND_TARGET } from 'sim/object';
import { IN_FIRE, IN_RIGHT } from 'core/input';
import { Graphics, GraphicsContext } from 'pixi.js';

export function mount(canvas: HTMLCanvasElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  void (async () => {
    const app = await createApp(canvas);
    if (stopped) { app.destroy(); return; }
    
    const w = new World({...BASE});
    const s = w.add(new Ship());
    s.x = 800; s.y = 450; s.radius = 14; s.hp = 100;
    spawnRing(w, 8, 60);

    const views = new Map<number, Graphics>();
    const SHIP_CTX = new GraphicsContext().poly([14, 0, -11, 10, -11, -10], true).fill(0x4da3ff);
    const BULLET_CTX = new GraphicsContext().circle(0,0,4).fill(0xffffff);
    const TARGET_CTX = new GraphicsContext().circle(0,0,20).stroke({width:3, color:0xa98fd4});
    const stepper = makeStepper(1000 / 60, 8);

    const frame = () => {
      stepper.advance(app.ticker.deltaMS, () => {
        s.k = IN_FIRE | IN_RIGHT;
        stepWorld(w, DT);
      });

      const aliveIds = new Set<number>();
      for (const o of w.objects) {
        aliveIds.add(o.id);
        let g = views.get(o.id);
        if (!g) {
          g = o.kind === KIND_SHIP ? new Graphics(SHIP_CTX) :
              o.kind === KIND_BULLET ? new Graphics(BULLET_CTX) :
              new Graphics(TARGET_CTX);
          app.stage.addChild(g);
          views.set(o.id, g);
        }
        g.position.set(o.x, o.y);
        g.rotation = o.rot;
        if (o.kind === KIND_TARGET) g.alpha = o.hp > 0 ? 1 : 0.2;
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
