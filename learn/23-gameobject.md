# 9. The GameObject

The base class every entity in the simulation extends. Eight fields, two overridable methods, two
abstract ones — and three of those members exist purely so that chapter 6 can replicate a list of
mixed entity types across a link.

Ships, bullets and targets are the next three lessons. This one is the shape they share.

## What you're building

```ts
export const KIND_SHIP = 0;
export const KIND_BULLET = 1;
export const KIND_TARGET = 2;

export type Kind = number;

export abstract class GameObject {
  id = 0;
  alive = true;

  x = 0;
  y = 0;
  rot = 0;
  radius = 0;

  hp = 0;
  hpMax = 0;

  abstract readonly kind: Kind;

  update(_dt: number, _w: World): void;                     // default: does nothing
  onHit(_dmg: number, _by: GameObject, _w: World): void;    // default: does nothing

  abstract write(out: number[]): void;
  abstract read(t: readonly number[], i: number): void;
}
```

1. Three kind constants: `KIND_SHIP` 0, `KIND_BULLET` 1, `KIND_TARGET` 2. Plain `const`s, and `Kind`
   is `number` — not an `enum`.
2. Eight fields with the initialisers above. A fresh object is alive, unnamed (`id` 0) and at the
   origin with zero radius and zero health.
3. `kind` is `abstract readonly`: every concrete subclass declares its own, and nothing can change
   it after construction.
4. `update(dt, w)` and `onHit(dmg, by, w)` both default to doing nothing at all, so a subclass
   overrides only what it cares about. `noUnusedParameters` is on, hence `_dt`, `_w`, `_dmg`, `_by`.
5. `write(out)` and `read(t, i)` are abstract. Each subclass moves only its **own** extra fields —
   the eight above travel in the snapshot prefix `60-protocol.md` builds — and `i` is the index in
   the tuple where this object's own fields begin.
6. `Marker` is one concrete subclass exercising all four members: `kind` is `KIND_TARGET`, `update`
   advances `x` by `dt * 100`, `onHit` sets `alive` to `false`, `write` pushes `hp`, and `read`
   assigns `hp` from `t[i]`. Nothing else in the course uses it.

## Background

### Three members, three network requirements

Nothing here is speculative generality. Each of the three exists because a specific thing in
chapter 6 cannot be done without it.

1. **A stable integer `id`.** A snapshot has to name an entity — "object 7 is now at (412, 300)".
   `World` assigns ids from 1 upwards and never reuses one, so `id` is how a receiver decides
   between "move the object I already have" and "construct a new one". `0` means unassigned.
2. **A `kind` discriminant, plus `write`/`read`.** A receiver holding the tuple
   `[1, 7, 412, 300, …]` has to know which constructor to call. `kind` is that answer, and
   `60-protocol.md`'s `FACTORY` is the single lookup table from a kind to a `new`. `write` and `read`
   then move whatever the base does not.
3. **Deterministic order, with deferred add and remove.** That one belongs to `World`, and it is the
   next lesson.

### Why `hp` and `hpMax` sit on the base

Health is not universal — a bullet has none — so the obvious design puts `hp` on `Ship` and `Target`
only. Count what that costs.

Every consumer downstream reads the same fixed shape. `32-view.md` flattens each object into a
`RenderObject`, and `60-protocol.md` writes a snapshot prefix; both are the same eight slots, one
discriminant and seven numbers: `kind`, `id`, `x`, `y`, `rot`, `radius`, `hp`, `hpMax`. If `hp` lived
on the subclasses, both of those loops would need an `instanceof` and a downcast per object per
tick, and `45-hud.md` would need a third one to find the health bar's numbers.

Put them on the base and an entity with no health leaves both at `0`. That costs two numbers per
object and buys a rule with no exceptions: **`hpMax > 0` is the test for "this thing has a health
bar"**. `42-present.md` uses exactly that to dim dead objects — `o.hpMax > 0 && o.hp <= 0` — without
importing a single simulation class.

`onHit` stays the polymorphic hook. The base holds the *data*; the subclass holds the *behaviour*.
`Target.onHit` subtracts damage, emits a `hit` event and emits `kill` when health reaches zero;
`Marker.onHit` dies outright; the base's default does nothing. `27-collide.md` calls
`o.onHit(b.dmg, b, w)` and names no concrete type at all, which is why a fourth damageable entity
later is one new file and no edit to collision.

```mermaid
graph TD
  GO["GameObject<br/>id alive x y rot radius hp hpMax<br/>kind · update · onHit · write · read"]
  GO --> Ship["Ship — KIND_SHIP"]
  GO --> Bullet["Bullet — KIND_BULLET"]
  GO --> Target["Target — KIND_TARGET"]
  collide["collide()"] -->|"onHit(dmg, by, w)"| GO
  capture["capture()"] -->|"reads the eight slots"| GO
  encode["encodeSnap()"] -->|"kind, then write()"| GO
```

### What `erasableSyntaxOnly` forbids

`tsconfig.json` sets `erasableSyntaxOnly`, and the project you export in chapter 7 inherits it. It
permits only TypeScript syntax that vanishes when the types are stripped, which rules out three
things this file would otherwise reach for:

- **`enum`** — it emits a runtime object, so the three kinds are three `const`s and `Kind` is
  `number`.
- **`namespace`** — same reason.
- **Parameter properties** — `constructor(private stats: Stats)` emits an assignment, so the next
  lesson writes `this.stats = stats` in the constructor body instead.

Plain class fields with initialisers, `abstract`, `readonly` and `implements` all erase cleanly, and
all of them are fine to use. `noUnusedParameters` is also on, which is why an override that ignores
an argument still has to name it: the leading underscore in `_dt` is the compiler's opt-out.

### API reference

| Symbol | Purpose | Link |
| --- | --- | --- |
| `abstract class` | A base that cannot be instantiated and can demand members of its subclasses | [TS handbook](https://www.typescriptlang.org/docs/handbook/2/classes.html#abstract-classes-and-members) |
| `readonly` field | Fixes `kind` at construction | [TS handbook](https://www.typescriptlang.org/docs/handbook/2/classes.html) |
| `erasableSyntaxOnly` | Why there is no `enum` here | [TS config reference](https://www.typescriptlang.org/tsconfig/#erasableSyntaxOnly) |
| `Array.prototype.push` | How `write` appends to the tuple | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/push) |

## Your turn

```exercise id=gameobject path=sim/object.ts env=worker
import type { World } from 'sim/world';

export const KIND_SHIP = 0;
export const KIND_BULLET = 1;
export const KIND_TARGET = 2;

export type Kind = number;

export abstract class GameObject {
  id = 0;
  alive = true;

  x = 0;
  y = 0;
  rot = 0;
  radius = 0;

  hp = 0;
  hpMax = 0;

  abstract readonly kind: Kind;

  // TODO: a default `update(dt, w)` that does nothing at all, so a subclass may ignore it.
  // TODO: `noUnusedParameters` is on, so name the parameters `_dt` and `_w`.

  // TODO: a default `onHit(dmg, by, w)` that does nothing either — the base holds the DATA,
  // TODO: the subclass holds the BEHAVIOUR.

  abstract write(out: number[]): void;
  abstract read(t: readonly number[], i: number): void;
}

/** One concrete subclass, exercising all four members. Nothing else in the course uses it. */
export class Marker extends GameObject {
  readonly kind = KIND_TARGET;

  // TODO: update advances x by dt * 100
  // TODO: onHit sets alive to false
  // TODO: write pushes hp; read assigns hp from t[i]

  write(out: number[]): void {
    void out;
  }

  read(t: readonly number[], i: number): void {
    void t;
    void i;
  }
}
```

```test for=gameobject
import { describe, expect, it } from 'vitest';
import { GameObject, KIND_TARGET, Marker } from 'sim/object';
import type { Kind } from 'sim/object';
import type { World } from 'sim/world';

// Nothing in these tests touches the world, so a bare stand-in is enough and keeps this
// lesson independent of the next one.
const w = {} as World;

class Inert extends GameObject {
  readonly kind: Kind = KIND_TARGET;
  write(): void {}
  read(): void {}
}

describe('GameObject', () => {
  it('starts alive, unnamed and at the origin', () => {
    const m = new Marker();
    expect(m.alive).toBe(true);
    expect(m.id).toBe(0);
    expect(m.x).toBe(0);
    expect(m.y).toBe(0);
    expect(m.rot).toBe(0);
    expect(m.radius).toBe(0);
    expect(m.hp).toBe(0);
    expect(m.hpMax).toBe(0);
  });

  it('gives a subclass that overrides nothing a no-op update', () => {
    const o = new Inert();
    const before = { x: o.x, y: o.y, rot: o.rot, hp: o.hp };
    o.update(0.5, w);
    expect({ x: o.x, y: o.y, rot: o.rot, hp: o.hp }).toEqual(before);
  });

  it('gives a subclass that overrides nothing a no-op onHit', () => {
    const o = new Inert();
    o.hp = 40;
    o.onHit(10, o, w);
    expect(o.alive).toBe(true);
    expect(o.hp).toBe(40);
  });
});

describe('Marker', () => {
  it('advances 100 units per second in update', () => {
    const m = new Marker();
    m.update(0.5, w);
    expect(m.x).toBe(50);
  });

  it('dies on any hit', () => {
    const m = new Marker();
    m.onHit(10, new Marker(), w);
    expect(m.alive).toBe(false);
  });

  it('round-trips its own fields through write and read', () => {
    const src = new Marker();
    src.hp = 37;
    const wire: number[] = [];
    src.write(wire);
    const copy = new Marker();
    copy.read(wire, 0);
    expect(copy.hp).toBe(37);
  });
});
```

```hint for=gameobject
Both defaults exist so that a subclass may ignore them — an empty body is the entire implementation, and the parameter names are what keeps `noUnusedParameters` quiet.
```

```hint for=gameobject
`Marker.write` appends to the array it is handed; `read` takes its value from the index it is handed. The two have to agree on the slot count, because `60-protocol.md` packs several objects into one flat tuple and passes each one its own starting offset.
```

## Why this shape

The shipped game does not do this. `src/sim/step.ts` keeps two flat arrays of plain structs —
`ships` and `bullets` — with a step function per kind, no base class and no virtual call anywhere.
For two entity kinds that is the right call: polymorphism you never use is cost without benefit.

Three kinds is where it stops paying. Add targets to the flat design and you add a third array, a
third step function, a third branch in collision, a third case in the snapshot encoder and a third
in the renderer. Add a mine after that and you do it all again. The base class collapses the lot:
`28-tick.md` walks one array and calls one virtual `update`, `27-collide.md` calls `onHit` and never
learns that `Target` exists, and `60-protocol.md` learns a new kind by adding one line to `FACTORY`.

The abstraction stays deliberately thin — one base class, one container, one virtual `update`. No
components, no systems registry, no message bus. Each of those buys composition this course never
needs, and each puts another layer between what the code says and what order things happen in, which
is the one property the network layer cannot afford to lose.

Read the flat version and judge the trade for yourself: [simulation.md](../docs/#/simulation).
