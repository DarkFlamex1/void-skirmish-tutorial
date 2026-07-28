# 13. Collision without knowing

One function, and it names no damageable type at all. `collide` knows that bullets exist and that
`GameObject.onHit` exists; damage, events and death all live in the receiver's override. That is
what makes the next chapter's `Target` a new file and zero edits here, and it is the same
indirection that lets a decoded snapshot of a mixed object list behave exactly like a simulated one.

## What you're building

```ts
export function collide(w: World): void { /* … */ }
```

1. Walk `w.objects`. Skip anything that is not an alive `Bullet`.
2. For each surviving bullet `b`, walk `w.objects` again looking for a victim. Skip `o` when
   `o === b`, when `o.alive` is false, when `o.kind === KIND_BULLET`, when `o.id === b.owner`, or
   when `overlaps(b.x, b.y, b.radius, o.x, o.y, o.radius)` is false.
3. On the **first** object that survives all five filters: call `o.onHit(b.dmg, b, w)`, call
   `w.kill(b)`, and stop scanning for that bullet. One bullet, one victim.
4. The third argument to `onHit` is the bullet instance itself, not a position pair.
5. `collide` writes exactly one field of its own: the bullet's `alive` flag, through `w.kill`. It
   subtracts no health, emits no event and kills no victim.
6. No concrete damageable type appears anywhere in this file. The only class it imports is
   `Bullet`.

## Background

### Generic by construction

```mermaid
graph TD
  collide["sim/collide.ts collide(w)"] -->|"onHit(dmg, bullet, world)"| base["GameObject.onHit"]
  base --> target["Target: health, hit + kill events, respawn"]
  base --> dummy["Dummy: the test file's own class"]
  base --> future["a mine, a drone: one new file each"]
```

The test file defines its own `class Dummy extends GameObject` whose `onHit` records the damage and
the source. `Dummy` is not `Target`, nothing else in the course knows it exists, and
`sim/collide.ts` has never heard of it. A green suite therefore *is* the proof that collision is
generic: if the function named a concrete type anywhere, `Dummy` could not be hit.

### Why the two loops narrow differently

The outer loop uses `b instanceof Bullet` because it needs the *fields* — `dmg` and `owner` live on
`Bullet`, not on the base — and `instanceof` is the narrowing TypeScript understands. The inner loop
only has to *exclude* bullets, so `o.kind === KIND_BULLET` is enough: an integer compare, no class
involved. Bullets pass through each other, which is why that filter is there at all.

### The five filters, and what each one prevents

- `o === b` — a bullet is in the array it is scanning.
- `!o.alive` — `w.kill` only sets a flag, and `flush()` has not run yet. Without this guard a
  target killed earlier in the same tick would still absorb a shot, and a bullet that expired in
  its own `update` would still collide. Both guards exist because the array outlives the deaths in
  it.
- `o.kind === KIND_BULLET` — shots do not shoot each other down.
- `o.id === b.owner` — you never hit yourself, which is why the muzzle offset is cosmetic rather
  than load-bearing.
- `overlaps(…)` — circles only, and touching counts. `overlaps` compares squared distance against
  the squared radius sum with `<=`, so centres exactly `radius + radius` apart is a hit. The test
  puts a radius-4 bullet at (100, 100) and a radius-20 dummy at (124, 100): 24 apart, 4 + 20 = 24,
  and it expects damage. Using `<` instead turns every exact-boundary hit into a miss, which is a
  bug you feel long before you can reproduce it.

### One bullet, one victim

The `break` after the hit is part of the contract. Stack two dummies at the same point and the
first in `w.objects` order takes the damage and the second takes none — the test asserts exactly
that. First in array order means first in insertion order, because `World.flush` appends pending
objects in the order they were added and compacts survivors without reordering them. So the
tie-break is not arbitrary: it is the same on every machine that added the same objects in the same
sequence.

### `by` is the bullet

`onHit(dmg, by, w)` hands over the projectile, not two coordinates. The receiver reads `by.x` and
`by.y` to place its `hit` event at the point of impact rather than at its own centre — the next
lesson's `Target` does exactly that, and chapter 4 puts the particle burst there. Passing the object
allocates nothing and gives the receiver everything else too, `owner` included, if it ever wants to
attribute a kill. The test asserts identity: `d.by` is the very bullet instance.

### Against the flat version

The shipped game's `collide` is 22 lines and names `Ship` four times: it reads `s.hp`, writes
`s.hp`, looks up `w.stats[s.id]` for a radius and checks `s.team`, and it inlines splash damage over
`w.ships`. That is the right code for a game with exactly two entity kinds. Add a third and every
one of those lines needs a branch, plus a second nested loop. The version here pays for genericity
with one virtual call per hit and buys the ability to add an entity kind without opening this file.

| Symbol | Purpose | Reference |
| --- | --- | --- |
| `overlaps(ax, ay, ar, bx, by, br)` | circle overlap, boundary inclusive, no square root | [8. Six helpers](22-math.md) |
| `GameObject.onHit(dmg, by, w)` | the polymorphic hook every damageable entity overrides | [9. The GameObject](23-gameobject.md) |
| `KIND_BULLET` | the discriminant the inner loop excludes on | [9. The GameObject](23-gameobject.md) |
| `World.kill(o)` | flag `alive = false`; removal waits for `flush()` | [10. The World that owns them](24-world.md) |
| `Bullet` | `dmg` and `owner` live here, not on the base | [11. The simplest object](25-bullet.md) |
| `instanceof` | the narrowing the outer loop needs | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/instanceof) |

## Your turn

```exercise id=collide path=sim/collide.ts env=worker
import { overlaps } from 'core/math';
import { Bullet } from 'sim/bullet';
import { KIND_BULLET } from 'sim/object';
import type { World } from 'sim/world';

export function collide(w: World): void {
  // TODO: for every alive Bullet, find the FIRST alive object that is
  // TODO:   not the bullet itself, not another bullet, not the bullet's owner, and overlapping
  // TODO: then call that object's onHit(dmg, bullet, w), kill the bullet, and move on
  // TODO: name no concrete damageable type anywhere in this file
  void w;
  void overlaps;
  void Bullet;
  void KIND_BULLET;
}
```

```test for=collide
import { describe, expect, it } from 'vitest';
import { BASE } from 'core/constants';
import { Bullet } from 'sim/bullet';
import { collide } from 'sim/collide';
import { GameObject, KIND_TARGET } from 'sim/object';
import type { Kind } from 'sim/object';
import { World } from 'sim/world';

/**
 * Not `Target`. Nothing else in the course knows this class exists, and `sim/collide.ts` has
 * never heard of it — so a green suite IS the proof that collision is generic.
 */
class Dummy extends GameObject {
  readonly kind: Kind = KIND_TARGET;
  hits: number[] = [];
  by: GameObject | null = null;
  onHit(dmg: number, by: GameObject): void {
    this.hits.push(dmg);
    this.by = by;
  }
  write(): void {}
  read(): void {}
}

function stage(): World {
  return new World({ ...BASE });
}

function bulletAt(w: World, x: number, y: number, owner = 99): Bullet {
  const b = w.add(new Bullet());
  b.x = x;
  b.y = y;
  b.radius = 4;
  b.dmg = 20;
  b.life = 1;
  b.owner = owner;
  return b;
}

function dummyAt(w: World, x: number, y: number): Dummy {
  const d = w.add(new Dummy());
  d.x = x;
  d.y = y;
  d.radius = 20;
  d.hp = 60;
  d.hpMax = 60;
  return d;
}

describe('collide', () => {
  it('hands damage to a type it has never heard of', () => {
    const w = stage();
    const b = bulletAt(w, 100, 100);
    const d = dummyAt(w, 100, 100);
    w.flush();
    collide(w);
    expect(d.hits).toEqual([20]);
    expect(b.alive).toBe(false);
  });

  it('passes the bullet itself as the impact source', () => {
    const w = stage();
    const b = bulletAt(w, 100, 100);
    const d = dummyAt(w, 100, 100);
    w.flush();
    collide(w);
    expect(d.by).toBe(b);
  });

  it('spends one bullet on one victim', () => {
    const w = stage();
    bulletAt(w, 100, 100);
    const first = dummyAt(w, 100, 100);
    const second = dummyAt(w, 100, 100);
    w.flush();
    collide(w);
    expect(first.hits).toHaveLength(1);
    expect(second.hits).toHaveLength(0);
  });

  it('never hits its own owner', () => {
    const w = stage();
    const d = dummyAt(w, 100, 100);
    w.flush();
    const b = bulletAt(w, 100, 100, d.id);
    w.flush();
    collide(w);
    expect(d.hits).toHaveLength(0);
    expect(b.alive).toBe(true);
  });

  it('never hits another bullet', () => {
    const w = stage();
    const a = bulletAt(w, 100, 100, 1);
    const b = bulletAt(w, 100, 100, 2);
    w.flush();
    collide(w);
    expect(a.alive).toBe(true);
    expect(b.alive).toBe(true);
  });

  it('skips objects that are already dead', () => {
    const w = stage();
    bulletAt(w, 100, 100);
    const d = dummyAt(w, 100, 100);
    w.flush();
    w.kill(d);
    collide(w);
    expect(d.hits).toHaveLength(0);
  });

  it('skips bullets that are already dead', () => {
    const w = stage();
    const b = bulletAt(w, 100, 100);
    const d = dummyAt(w, 100, 100);
    w.flush();
    w.kill(b);
    collide(w);
    expect(d.hits).toHaveLength(0);
  });

  it('counts exact touching as a hit', () => {
    const w = stage();
    bulletAt(w, 100, 100);
    // centres 24 apart, radii 4 + 20 = 24
    const d = dummyAt(w, 124, 100);
    w.flush();
    collide(w);
    expect(d.hits).toEqual([20]);
  });
});
```

```hint for=collide
Two nested loops over the same array, and every rule in the contract is a `continue` — the only statement after the five filters is the hit itself.
```

```hint for=collide
The outer loop needs `b instanceof Bullet` because `dmg` and `owner` are `Bullet` fields; the inner loop only has to exclude bullets, so `o.kind === KIND_BULLET` is enough; and `break` after the hit is what makes one bullet spend itself once.
```

## Why this shape

This is the lesson the base class was for. `collide` dispatches through one virtual method, so the
set of things a bullet can damage is open: `Target` arrives next lesson and this file does not
change, and a mine or a drone later would not change it either. The alternative — a `switch` on
`kind`, or a chain of `instanceof` tests — puts the list of damageable types in two places, and the
two drift.

That matters on the wire more than it matters on disk. `net/protocol.ts` has a `FACTORY` that maps a
`kind` back to a constructor, and it is the *only* place in the whole course that mapping exists.
`collide` is the proof that the rest of the simulation does not need one: a peer that decodes a
snapshot gets whatever `FACTORY` built, and collision behaves identically without a second tag
table to keep in sync between the two machines. Every `switch` on `kind` you avoid writing is one
fewer thing that can be right on the host and wrong on the peer.

Keeping damage in the receiver has the same payoff for events. `collide` emits nothing; `Target`
emits `hit` and `kill` from inside its own override. So the event stream depends only on which
objects overlapped and in what array order — both of which two machines running the same inputs
agree on — and never on a policy branch inside the collision loop. Scoring and audio consume that
stream directly.

Read the flat original, which names `Ship` on purpose:
[simulation — `src/sim/step.ts`](../docs/#/simulation).

```preview for=collide
import { createApp } from 'render/app';
import { shipContext, bulletContext, fromContext } from 'render/shapes';
import { place } from 'render/transform';
import { makeStepper } from 'core/loop';
import { World } from 'sim/world';
import { Ship } from 'sim/ship';
import { Bullet } from 'sim/bullet';
import { GameObject, KIND_TARGET } from 'sim/object';
import { collide } from 'sim/collide';
import { BASE, DT } from 'core/constants';
import { IN_FIRE } from 'core/input';
import { Graphics, GraphicsContext } from 'pixi.js';

class Dummy extends GameObject {
  readonly kind = KIND_TARGET;
  onHit(dmg: number): void {
    this.hp -= dmg;
    if (this.hp < 0) this.hp = 0;
  }
  update() { if (this.hp <= 0) this.hp = this.hpMax; }
  write() {} read() {}
}

export function mount(canvas: HTMLCanvasElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  void (async () => {
    const app = await createApp(canvas);
    if (stopped) { app.destroy(); return; }
    
    const w = new World({...BASE});
    const s = w.add(new Ship());
    s.x = 400; s.y = 450; s.rot = 0; s.radius = 14; s.hp = 100;
    
    const dummies: Dummy[] = [];
    for (let i=0; i<5; i++) {
      const d = w.add(new Dummy());
      d.x = 1000; d.y = 200 + i*125; d.radius = 20; d.hp = d.hpMax = 60;
      dummies.push(d);
    }
    w.flush();

    const views = new Map<number, Graphics>();
    const DUMMY_CTX = new GraphicsContext().circle(0,0,20).fill(0xa98fd4);
    const stepper = makeStepper(1000 / 60, 8);
    let sweep = 0;

    const frame = () => {
      stepper.advance(app.ticker.deltaMS, () => {
        sweep += DT;
        s.rot = Math.sin(sweep) * 0.5;
        s.k = IN_FIRE;
        
        w.events.length = 0;
        for (const o of w.objects) if (o.alive) o.update(DT, w);
        collide(w);
        w.flush();
      });

      const aliveIds = new Set<number>();
      for (const o of w.objects) {
        aliveIds.add(o.id);
        let g = views.get(o.id);
        if (!g) {
          g = o instanceof Ship ? fromContext(shipContext(0x4da3ff)) :
              o instanceof Bullet ? fromContext(bulletContext(4)) :
              new Graphics(DUMMY_CTX);
          app.stage.addChild(g);
          views.set(o.id, g);
        }
        place(g, o.x, o.y, o.rot, 1);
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
