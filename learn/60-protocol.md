# 27. The wire format

`encodeSnap` flattens a living world into arrays of numbers; `decodeSnap` rebuilds it inside
somebody else's `World`. Between them sits `FACTORY`, the one place in the whole course where the
wire learns that `Ship`, `Bullet` and `Target` exist. The constraint it satisfies: a snapshot must
be able to name an entity the receiver has never seen, and the receiver must know what to build.

## What you're building

```ts
export const FACTORY: Record<Kind, () => GameObject>;

export type Snap = { t: 'snap'; tick: number; ack: number; objs: number[][] };
export type Msg = { t: 'input'; seq: number; k: Input } | Snap;

export function encodeSnap(w: World, ack: number): Snap;
export function decodeSnap(s: Snap, w: World): void;
```

1. `encodeSnap` emits one tuple per **alive** object, in `w.objects` order:
   `[kind, id, x, y, rot, radius, hp, hpMax, ...own fields]` — eight prefix slots, then whatever
   that object's own `write` appends.
2. Every prefix slot goes through `q1` except three: `kind` and `id` are already integers, and
   `rot` is copied through untouched.
3. The returned `Snap` carries `w.tick` and the `ack` it was handed.
4. `decodeSnap` kills every object in `w` whose id the snapshot does not mention.
5. Per tuple it looks the id up with `w.byId`. A miss builds the object with `FACTORY[kind]()`,
   assigns `o.id = id` **directly** — never through `w.add` — and pushes it onto `w.objects`. A
   `kind` this build does not know is skipped, never thrown.
6. Then it writes the eight prefix fields, sets `alive = true`, and calls `o.read(t, 8)`.
7. One `w.flush()` at the end. `w.nextId` is never touched.

## Background

Nothing in this chapter touches PeerJS or a real socket. The transport is an in-page deterministic
link you build in the next lesson, so every netcode behaviour here — loss, reordering, prediction
error, the interpolation delay — is a unit test with an expected number, not a two-tab experiment
you re-run and hope.

This is also where the `GameObject` design pays for itself. Replicating a heterogeneous object
list is the problem every networked engine actually solves, and the four pieces are already
built: `id` names an entity, `kind` says which constructor to call, `write`/`read` move the fields
a subclass owns, and deferred add/remove means a world being decoded can be mutated mid-frame
without changing what any other machine computes.

```mermaid
sequenceDiagram
  participant P as peer
  participant H as host
  P->>H: input seq=41 k=9
  P->>H: input seq=42 k=1
  Note over H: ship.k = k | latched<br/>stepWorld(w, 1/60)
  H->>P: snap tick=120 ack=42 objs
  Note over P: decodeSnap into World<br/>capture into a ring frame<br/>replay inputs after ack=42
  P->>H: input seq=43 k=1
```

### The tuple

|Slot|Field|Quantised|
|---|---|---|
|0|`kind`|no — an integer discriminant|
|1|`id`|no — an integer|
|2|`x`|`q1`|
|3|`y`|`q1`|
|4|`rot`|**no**|
|5|`radius`|`q1`|
|6|`hp`|`q1`|
|7|`hpMax`|`q1`|
|8+|whatever `write` appended|the subclass decides|

`Ship.write` pushes `q1(vx), q1(vy), k`, so a ship is 11 numbers. `Bullet.write` pushes
`q1(vx), q1(vy), owner`, so a bullet is 11 too. `Target.write` pushes nothing, so a target is 8 —
and its health still crosses the wire, because `hp` is slot 6 of the prefix. That is what putting
`hp` and `hpMax` on `GameObject` instead of on each subclass bought you.

### Why `rot` is the one exception

0.1 rad is 5.73°. One tick of turning at `turnRate` 3.6 rad/s is 3.6/60 = 0.06 rad, or 3.44°. A
0.1 rad grid is therefore coarser than a whole tick of turning: a steadily rotating remote ship
would sit on one grid line for a tick or two, jump, then sit again. That reads as jitter, on the
one field a player watches most closely. On a position, `q1` costs at most 0.05 px, which nobody
can see. Quantise the fields whose rounding error is smaller than the error a player can perceive,
and leave the rest alone.

### Why `o.id` is assigned directly

`w.add` mints an id from `nextId`. On a receiver that is exactly wrong: the host has already named
the entity, and a peer that renames it can never talk about it again — the next snapshot for id 7
would create id 8, then 9, then 10, and the peer would accumulate one ghost per snapshot. So
decode writes `o.id` itself, appends straight to `w.objects`, and lets the closing `flush()`
rebuild the id index. That is also why `nextId` comes out untouched: a peer never mints an id, so
host and peer can never collide on one.

### One mutation point

Both passes only mark. `w.kill` sets `alive = false`; the tuple pass sets it back to `true` for
everything the snapshot did mention. Nothing leaves `w.objects` until the single `flush()` at the
end, which drops the dead in one pass and reindexes. A decoded world is never observed with half a
snapshot applied to it.

### API reference

|Symbol|Purpose|Reference|
|---|---|---|
|`q1(v)`|One-decimal quantisation, `Math.round(v * 10) / 10`|[22-math.md](22-math.md)|
|`GameObject.write` / `read`|The two halves of the fields a subclass owns|[23-gameobject.md](23-gameobject.md)|
|`World.byId` / `objects` / `kill` / `flush`|Id lookup, deterministic order, deferred removal|[24-world.md](24-world.md)|
|`Set`|Collects the ids a snapshot mentions, for the absent-id pass|[MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Set)|
|`JSON.stringify`|What the size assertion measures on both forms|[MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/stringify)|

## Your turn

```exercise id=protocol path=net/protocol.ts env=worker
import type { Input } from 'core/input';
import { q1 } from 'core/math';
import { Bullet } from 'sim/bullet';
import { KIND_BULLET, KIND_SHIP, KIND_TARGET } from 'sim/object';
import type { GameObject, Kind } from 'sim/object';
import { Ship } from 'sim/ship';
import { Target } from 'sim/target';
import type { World } from 'sim/world';

/** The ONE place the wire learns about concrete types. */
export const FACTORY: Record<Kind, () => GameObject> = {
  [KIND_SHIP]: () => new Ship(),
  [KIND_BULLET]: () => new Bullet(),
  [KIND_TARGET]: () => new Target(),
};

export type Snap = { t: 'snap'; tick: number; ack: number; objs: number[][] };
export type Msg = { t: 'input'; seq: number; k: Input } | Snap;

const PREFIX = 8;

export function encodeSnap(w: World, ack: number): Snap {
  // TODO: one tuple per ALIVE object: [kind, id, x, y, rot, radius, hp, hpMax, ...write(t)]
  // TODO: q1 everything in the prefix EXCEPT kind, id and rot
  void w;
  void q1;
  return { t: 'snap', tick: 0, ack, objs: [] };
}

export function decodeSnap(s: Snap, w: World): void {
  // TODO: kill every object in `w` whose id the snapshot does not mention
  // TODO: per tuple, find it by id, or build it with FACTORY and assign o.id DIRECTLY
  // TODO:   (w.add would mint a fresh id and desynchronise the peer for good)
  // TODO: write the eight prefix fields, then call o.read(t, PREFIX)
  // TODO: one flush() at the end
  void s;
  void w;
  void PREFIX;
  void KIND_BULLET;
}
```

```test for=protocol
import { describe, expect, it } from 'vitest';
import { BASE } from 'core/constants';
import { IN_FIRE } from 'core/input';
import { Bullet } from 'sim/bullet';
import { KIND_TARGET } from 'sim/object';
import { Ship } from 'sim/ship';
import { Target, spawnRing } from 'sim/target';
import { stepWorld } from 'sim/tick';
import { World } from 'sim/world';
import { decodeSnap, encodeSnap } from 'net/protocol';

function host(): World {
  const w = new World({ ...BASE });
  const s = w.add(new Ship());
  s.x = 800;
  s.y = 450;
  s.rot = 0.6180339887;
  s.radius = BASE.radius;
  s.hp = 80;
  s.hpMax = 100;
  w.flush();
  spawnRing(w, 4, 60);
  return w;
}

describe('encodeSnap / decodeSnap', () => {
  it('round-trips a whole world into an empty one', () => {
    const a = host();
    const b = new World({ ...BASE });
    decodeSnap(encodeSnap(a, 0), b);

    expect(b.objects).toHaveLength(a.objects.length);
    expect(b.objects.map((o) => o.id)).toEqual(a.objects.map((o) => o.id));
    expect(b.objects.map((o) => o.kind)).toEqual(a.objects.map((o) => o.kind));
    for (let i = 0; i < a.objects.length; i++) {
      expect(b.objects[i].x).toBeCloseTo(a.objects[i].x, 1);
      expect(b.objects[i].y).toBeCloseTo(a.objects[i].y, 1);
    }
  });

  it('never quantises rotation', () => {
    const a = host();
    const b = new World({ ...BASE });
    decodeSnap(encodeSnap(a, 0), b);
    expect(b.objects[0].rot).toBe(a.objects[0].rot);
  });

  it('mutates existing objects in place instead of replacing them', () => {
    const a = host();
    const b = new World({ ...BASE });
    decodeSnap(encodeSnap(a, 0), b);
    const before = b.byId(1);
    a.objects[0].x = 1234;
    decodeSnap(encodeSnap(a, 0), b);
    expect(b.byId(1)).toBe(before);
    expect(b.byId(1)?.x).toBeCloseTo(1234, 1);
  });

  it('leaves nextId untouched, so host and peer can never collide on ids', () => {
    const a = host();
    const b = new World({ ...BASE });
    expect(b.nextId).toBe(1);
    decodeSnap(encodeSnap(a, 0), b);
    expect(b.nextId).toBe(1);
  });

  it('drops an object the snapshot no longer mentions', () => {
    const a = host();
    const b = new World({ ...BASE });
    decodeSnap(encodeSnap(a, 0), b);
    const gone = a.objects[a.objects.length - 1].id;
    a.kill(a.objects[a.objects.length - 1]);
    a.flush();
    decodeSnap(encodeSnap(a, 0), b);
    expect(b.byId(gone)).toBeUndefined();
  });

  it('builds a new entity with the right constructor', () => {
    const a = host();
    const s = a.objects[0] as Ship;
    s.k = IN_FIRE;
    stepWorld(a, 1 / 60);

    const b = new World({ ...BASE });
    decodeSnap(encodeSnap(a, 0), b);
    const shot = b.objects.find((o) => o instanceof Bullet);
    expect(shot).toBeInstanceOf(Bullet);
    expect(shot?.id).toBe(a.objects.find((o) => o instanceof Bullet)?.id);
  });

  it('carries a Target\'s health in the base prefix even though its own write is empty', () => {
    const a = host();
    const t = a.objects[1] as Target;
    t.hp = 20;
    const b = new World({ ...BASE });
    decodeSnap(encodeSnap(a, 0), b);
    const copy = b.byId(t.id);
    expect(copy).toBeInstanceOf(Target);
    expect(copy?.kind).toBe(KIND_TARGET);
    expect(copy?.hp).toBeCloseTo(20, 1);
  });

  it('is less than half the size of the objects it describes', () => {
    const w = new World({ ...BASE });
    for (let i = 0; i < 20; i++) {
      const b = w.add(new Bullet());
      b.x = 100 + i;
      b.y = 200;
      b.vx = 700;
      b.radius = 4;
      b.dmg = 20;
      b.life = 1.5;
      b.owner = 1;
    }
    w.flush();
    const wire = JSON.stringify(encodeSnap(w, 0)).length;
    const naive = JSON.stringify(w.objects).length;
    expect(wire).toBeLessThan(naive / 2);
  });
});
```

```hint for=protocol
Encoding is one flat array per living object. Decoding is three passes over the same world: what the snapshot mentions, what it does not, then each tuple in turn.
```

```hint for=protocol
`w.objects` is already in a deterministic order, so a plain loop is enough for encode. For decode, `w.byId(id)` tells you whether a tuple describes something you already have and `FACTORY[kind]()` builds the rest; `o.read(t, PREFIX)` comes after the eight prefix fields, never before.
```

```hint for=protocol
`const t: number[] = [o.kind, o.id, q1(o.x), …]` — eight slots, exactly one of which is copied through without `q1`; then `o.write(t)` appends whatever that subclass owns.
```

## Why this shape

A snapshot is 11 numbers for a ship, 11 for a bullet, 8 for a target, and nothing else: no keys,
no strings, no nesting. The size assertion is not decoration — `JSON.stringify` of 20 `Bullet`
instances is more than twice the wire form, and at one snapshot every third tick you pay that
difference 20 times a second, per peer, for as long as the match lasts.

`FACTORY` is a `Record<Kind, () => GameObject>`, which means adding a mine or a drone is one entry
here and one file under `sim/`. `encodeSnap`, `decodeSnap`, `collide`, `stepWorld`, `capture`,
`blend` and `present` all stay exactly as they are, because none of them names a concrete type. An
unknown `kind` is skipped rather than thrown for the same reason: a build that has not learned
about drones yet renders a world without them instead of dying on the first snapshot.

Two things here are deliberately simpler than a shipping protocol. `hpMax` rides in every snapshot
even though it changes exactly once, at spawn — 20 wasted numbers a second on a 20-object world.
The real fix is to split the wire in two: a spawn message carrying the immutable fields once, and
a snapshot carrying only what moves. That turns a missed spawn into a permanently wrong entity, so
it needs reliable delivery for one message class, which is a larger subject than this chapter has
room for. It is not implemented here, and now you know what is missing. The other simplification
is that a tuple is a JSON array of numbers rather than a packed `ArrayBuffer`; the shipped game
makes the same call, for the same reason — it is readable in a console.

The finished game's `src/net/protocol.ts` takes the opposite approach: two entity kinds, two
hand-written tuple types (`ShipTuple`, `BulletTuple`), one encode branch and one decode branch
each. That is the cheaper design at two kinds and the more expensive one at four.
[How the shipped protocol words it](../docs/#/networking).
