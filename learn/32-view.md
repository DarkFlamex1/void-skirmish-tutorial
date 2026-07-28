# 17. The render view

The one adapter between the simulation and everything that draws or sends. `capture` flattens a
`World` into eight numbers and a discriminant per living entity — no methods, no class, no way back
into the world it came from. That flattening is what lets a peer, which has no simulation for remote
entities at all, hand the renderer something indistinguishable from a live world.

## What you're building

```ts
export type RenderObject = {
  id: number;
  kind: Kind;
  x: number;
  y: number;
  rot: number;
  radius: number;
  hp: number;
  hpMax: number;
};

export type RenderView = { tick: number; n: number; objects: RenderObject[] };

export function newRenderView(): RenderView;
export function capture(w: World, out: RenderView): void;
export function copyInto(src: RenderView, dst: RenderView): void;
```

1. `newRenderView()` returns `{ tick: 0, n: 0, objects: [] }`.
2. `capture` copies `w.tick` into `out.tick`.
3. It then walks `w.objects` in world order and copies every **alive** object's eight fields into
   `out.objects[i]`, incrementing `i` per object copied.
4. It pushes a fresh record only when `i` has run past the end of `out.objects`. The array never
   shrinks.
5. It finishes by setting `out.n = i`. Consumers iterate `0 .. n - 1`.
6. `copyInto` copies `tick`, then `src.n` records field by field under the same growth rule, then
   sets `dst.n`. Source and destination share no records.

## Background

**Why exactly these eight.** Every downstream consumer needs the same small set, and none of them
needs more:

| Field | Who reads it |
| --- | --- |
| `id` | `blend` matches records between two frames by id; `decodeSnap` names an entity |
| `kind` | the renderer picks a pool and a shape; the decoder picks a constructor |
| `x`, `y`, `rot` | `position.set` and `rotation` in `42-present.md` |
| `radius` | `scale.set(o.radius / BASE_RADIUS[o.kind])` — one shape, tessellated once, scaled per entity |
| `hp`, `hpMax` | the health bar, and the `hpMax > 0 && hp <= 0` test that dims a dead entity to `alpha = 0.18` |

Note what is *not* here. There is no `alive` flag: a dead entity is expressed by absence, not by a
field. There is no `vx`/`vy`: the renderer never integrates, it interpolates between two captured
frames (`41-blend.md`). There is no `cool`, no `respawn`, no `owner` — those are simulation
internals, and a renderer that could read them would eventually start deciding things with them.

**Zero `instanceof`, zero downcasts.** This is the payoff from putting `hp`, `hpMax` and `radius` on
`GameObject` rather than on each subclass (`23-gameobject.md`). Because they are on the base, the
body of `capture` is eight assignments in a loop. Had health lived on `Ship` and `Target` only, this
file would need a type test and a branch per entity kind, and every new kind would mean editing it.

**`n` is the count; `objects.length` is the pool.** They are different numbers on purpose. Shoot six
of the seven objects out of a world and `n` drops to 1 while `objects.length` stays 7 — the six
stale records are still sitting there holding last frame's values. Nothing reads past `n`. A
consumer that writes `for (const o of v.objects)` will draw six ghosts at the positions where things
used to be, and the bug will look like a rendering fault rather than an iteration fault. Iterate
`0 .. n - 1`.

**A steady-state frame allocates nothing.** After the first few ticks the pool is large enough, so
`capture` pushes nothing, builds no array, creates no object literal and closes over nothing. The
test proves it by capturing 50 times and asserting both `v.objects` and `v.objects[0]` are the same
references they were on the first call. This runs 60 times a second for as long as the game is open;
one object literal per entity per tick is a steady stream of garbage and a periodic collection pause
in the middle of a firefight.

**Why `copyInto` must not share records.** A caller that wants to interpolate keeps two views, `prev`
and `next`, and blends between them. If `copyInto` assigned records wholesale — `dst.objects[i] =
src.objects[i]` — both views would point at the same eight numbers, writing `next` would rewrite
`prev`, and the interpolation would silently become a no-op with `t` having no effect. The test pins
it: after the copy it sets `a.objects[0].x = -999` and asserts `b.objects[0].x` is still `800`.

**The `alive` filter.** After `stepWorld` has run, `flush()` has already dropped every dead object,
so the filter looks redundant. It is what makes `capture` independent of *when* it is called: mid-tick,
between the update pass and the flush, dead objects are still in the array. A function that is only
correct at one point in the tick is a function someone will call at another point.

### API reference

| Symbol | Purpose | Reference |
| --- | --- | --- |
| `Array.prototype.push` | grows the pool by one blank record, never more | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/push) |
| `GameObject` | where `x`, `y`, `rot`, `radius`, `hp`, `hpMax` and `id` all live | [9. The GameObject](23-gameobject.md) |
| `World.objects` / `World.flush` | the array you walk, and what keeps its order stable | [10. The World that owns them](24-world.md) |
| `blend` | interpolates two views by matching `id` | [20. Render between ticks](41-blend.md) |
| `present` | turns a view into Pixi transforms, one pass, no allocation | [21. Pooled rendering](42-present.md) |
| `encodeSnap` | puts the same eight fields on the wire | [27. The wire format](60-protocol.md) |

## Your turn

```exercise id=render-view path=sim/view.ts env=worker
import type { Kind } from 'sim/object';
import type { World } from 'sim/world';

export type RenderObject = {
  id: number;
  kind: Kind;
  x: number;
  y: number;
  rot: number;
  radius: number;
  hp: number;
  hpMax: number;
};

export type RenderView = { tick: number; n: number; objects: RenderObject[] };

export function newRenderView(): RenderView {
  // TODO
  return { tick: 0, n: 0, objects: [] };
}

export function capture(w: World, out: RenderView): void {
  // TODO: copy w.tick, then every ALIVE object's eight fields into out.objects[i]
  // TODO: push a fresh record only when i is past the end — the pool never shrinks
  // TODO: finish by setting out.n
  void w;
  void out;
}

export function copyInto(src: RenderView, dst: RenderView): void {
  // TODO: same growth rule, field by field, so the copy shares no records with the source
  void src;
  void dst;
}
```

```test for=render-view
import { describe, expect, it } from 'vitest';
import { BASE } from 'core/constants';
import { KIND_SHIP } from 'sim/object';
import { Ship } from 'sim/ship';
import { spawnRing } from 'sim/target';
import { capture, copyInto, newRenderView } from 'sim/view';
import { World } from 'sim/world';

function populated(): World {
  const w = new World({ ...BASE });
  const s = w.add(new Ship());
  s.x = 800;
  s.y = 450;
  s.radius = BASE.radius;
  s.hp = 70;
  s.hpMax = 100;
  w.flush();
  spawnRing(w, 4, 60);
  w.tick = 12;
  return w;
}

describe('capture', () => {
  it('flattens every alive object into eight fields', () => {
    const w = populated();
    const v = newRenderView();
    capture(w, v);
    expect(v.n).toBe(5);
    expect(v.tick).toBe(12);
    const ship = v.objects[0];
    expect(ship.kind).toBe(KIND_SHIP);
    expect(ship.id).toBe(1);
    expect(ship.x).toBe(800);
    expect(ship.y).toBe(450);
    expect(ship.radius).toBe(BASE.radius);
    expect(ship.hp).toBe(70);
    expect(ship.hpMax).toBe(100);
  });

  it('drops dead objects from n but never shrinks the pool', () => {
    const w = populated();
    const v = newRenderView();
    capture(w, v);
    const pooled = v.objects.length;
    w.kill(w.objects[0]);
    w.flush();
    capture(w, v);
    expect(v.n).toBe(4);
    expect(v.objects).toHaveLength(pooled);
  });

  it('allocates nothing on a steady-state frame', () => {
    const w = populated();
    const v = newRenderView();
    capture(w, v);
    const pool = v.objects;
    const first = v.objects[0];
    for (let i = 0; i < 50; i++) capture(w, v);
    expect(v.objects).toBe(pool);
    expect(v.objects[0]).toBe(first);
  });
});

describe('copyInto', () => {
  it('produces field-equal but not identity-equal records', () => {
    const w = populated();
    const a = newRenderView();
    const b = newRenderView();
    capture(w, a);
    copyInto(a, b);
    expect(b.n).toBe(a.n);
    expect(b.objects[0]).not.toBe(a.objects[0]);
    expect(b.objects[0]).toEqual(a.objects[0]);

    a.objects[0].x = -999;
    expect(b.objects[0].x).toBe(800);
  });

  it('grows a smaller destination without losing anything', () => {
    const w = populated();
    const big = newRenderView();
    capture(w, big);
    const small = newRenderView();
    small.objects.push({ id: 0, kind: 0, x: 0, y: 0, rot: 0, radius: 0, hp: 0, hpMax: 0 });
    small.objects.push({ id: 0, kind: 0, x: 0, y: 0, rot: 0, radius: 0, hp: 0, hpMax: 0 });
    small.n = 2;
    copyInto(big, small);
    expect(small.n).toBe(5);
    expect(small.objects.length).toBeGreaterThanOrEqual(5);
    expect(small.objects[4]).toEqual(big.objects[4]);
  });
});
```

```hint for=render-view
Both functions are the same three steps in a loop: skip what is not alive, make sure a record exists at index `i`, then write the eight fields into it. Never build an array, and never assign a record wholesale.
```

```hint for=render-view
`out.objects.push(...)` fires only when `i >= out.objects.length`, and `out.n` is set after the loop, not inside it — `n` is the count you ended up with. `copyInto` iterates `0 .. src.n - 1`, never `src.objects.length`, because the tail of the pool is stale.
```

## Why this shape

`RenderObject` has no methods and no reference to the entity it came from. That is the boundary the
whole course is built around: `render/`, `hud/`, `audio/` and `net/` all consume a `RenderView`, and
none of them can call `update`, add an object, or read a field the simulation did not choose to
publish. It is checkable rather than aspirational — the verification for `42-present.md` links the
renderer and asserts its runtime import graph contains `render/shapes.ts`, `render/stage.ts` and
`sim/object.ts` for the `KIND_*` constants, and nothing from `sim/world.ts` or `sim/ship.ts`.

The flattening is what makes a peer possible. On a peer there is no live simulation for remote
entities: `decodeSnap` writes tuples into a decoded `World`, `capture` stamps that world into a ring
of 16 frames, and `view()` blends the two frames bracketing `now() - 110 ms` (`64-reconcile.md`).
The renderer cannot tell the difference, because a live simulation and a pair of interpolated
snapshots produce the same eight numbers. If `present` took a `World`, a peer would have nothing to
pass it — the entities it draws were never simulated on that machine.

The wire format is the same prefix by design. `encodeSnap` writes
`[kind, id, q1(x), q1(y), rot, q1(radius), q1(hp), q1(hpMax), ...]` and then whatever a subclass's
`write` appends. The view and the tuple are not the same thing — one is mutable and pooled, the
other is quantised and disposable — but they agree on which eight fields describe an entity, and
that is not a coincidence: both exist because a consumer outside the simulation needs a fixed,
method-free description of what is in the world. The shipped game's version of this projection is
in [Presentation](../docs/#/presentation).
