# 6. One file for every number

Chapter 2 builds the simulation and nothing else: a `GameObject` base class with one virtual
`update(dt, world)`, a `World` that owns the objects and their order, and then the whole rule set —
ships, bullets, targets, collision, one tick — on top of those two files. No canvas, no keyboard,
no rendering until chapter 4.

It starts with the numbers. `core/constants.ts` holds every tuning value in the game, and nothing
else holds any. A host and a peer that disagree about `thrust` by one unit disagree about where
your ship is within a second.

## What you're building

```ts
export const DT = 1 / 60;                            // seconds per simulation step
export const ARENA = { w: 1600, h: 900 } as const;   // units, not pixels
export const WALL_BOUNCE = 0.55;                     // ship velocity retained on a wall hit
export const SPREAD = 0.12;                          // radians between adjacent shots

export const BASE = { /* twelve keys — every value is in the table below */ } as const;

export type StatKey = keyof typeof BASE;
export type Stats = Record<StatKey, number>;
```

1. `DT` is `1 / 60`. The simulation is never stepped by any other amount.
2. `ARENA` is 1600 by 900, declared `as const` so `ARENA.w` has the literal type `1600` and no
   caller can reassign it.
3. `WALL_BOUNCE` is `0.55` and `SPREAD` is `0.12` radians.
4. `BASE` carries exactly the twelve stats in the table below — twelve keys, no thirteenth.
   `Object.keys(BASE)` has length 12.
5. `BASE.hpMax / BASE.bulletDamage` is exactly `5`. The test asserts it, so five hits to kill is a
   decision rather than an accident of two unrelated numbers.
6. `StatKey` and `Stats` are **derived** from `BASE` with `keyof typeof`. Neither is a hand-written
   list of names.

## Background

Twelve stats, all `number`, all folded the same way by chapter 5.

| Stat | Value | Unit | What reads it |
| --- | --- | --- | --- |
| `turnRate` | 3.6 | rad/s | `Ship.step` — 0.06 rad in one tick |
| `thrust` | 420 | units/s² | `Ship.step` |
| `maxSpeed` | 600 | units/s | `Ship.step`, as a uniform clamp on the velocity vector |
| `drag` | 0.6 | per second | `Ship.step` — `v *= 1 - drag * dt` |
| `hpMax` | 100 | hp | `Ship`, `Target`, and the HUD's health bar |
| `radius` | 14 | units | collision **and** the renderer's scale reference |
| `fireCooldown` | 0.35 | s | `Ship.tryFire` |
| `bulletSpeed` | 700 | units/s | `Ship.tryFire` |
| `bulletRadius` | 4 | units | `Bullet` collision |
| `bulletDamage` | 20 | hp | `Target.onHit` |
| `bulletLifetime` | 1.5 | s | `Bullet.update` |
| `bulletCount` | 1 | count | how many bullets one shot spawns |

`radius` doing two jobs is deliberate. `42-present.md` tessellates the ship hull once against 14
and scales every instance by `o.radius / 14`, so a modifier that grows the collision circle grows
the drawing with it and the two can never drift apart.

`hpMax` and `bulletDamage` are the only pair with a stated relationship: 100 / 20 = five hits to
kill. It is asserted rather than commented, so raising `bulletDamage` to 25 breaks a test and makes
you decide about it on purpose.

The derivation is the load-bearing part of the file:

```ts
export type StatKey = keyof typeof BASE;   // 'turnRate' | 'thrust' | … all twelve
export type Stats = Record<StatKey, number>;
```

`StatKey` is computed from the object, so adding a thirteenth key to `BASE` widens the type
everywhere at once. `50-schema.md` builds its validation vocabulary from `Object.keys(BASE)` at
runtime for the same reason: a new stat becomes a legal modifier target with no second list to
update. A hand-written union would drift the first time somebody added a stat and forgot.

`Stats` is `Record<StatKey, number>` rather than `typeof BASE`, because a *resolved* stat block
holds arbitrary numbers — `thrust` after a modifier is 260, not the literal `420`.

### API reference

| Symbol | Purpose | Link |
| --- | --- | --- |
| `Object.keys` | The runtime list of stat names, used by chapter 5's validator | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/keys) |
| `keyof typeof` | Turns a value's key set into a type | [TS handbook](https://www.typescriptlang.org/docs/handbook/2/keyof-types.html) |
| `Record<K, T>` | Every key of `K` mapped to `T` | [TS handbook](https://www.typescriptlang.org/docs/handbook/utility-types.html#recordkeys-type) |

## Your turn

```exercise id=game-constants path=core/constants.ts env=worker
export const DT = 1 / 60;
export const ARENA = { w: 0, h: 0 } as const; // TODO: the arena is 1600 x 900
export const WALL_BOUNCE = 0; // TODO
export const SPREAD = 0; // TODO: radians between adjacent shots

// TODO: twelve stats, exactly as the contract lists them
export const BASE = {
  turnRate: 0,
} as const;

export type StatKey = keyof typeof BASE;
export type Stats = Record<StatKey, number>;
```

```test for=game-constants
import { describe, expect, it } from 'vitest';
import { ARENA, BASE, DT, SPREAD, WALL_BOUNCE } from 'core/constants';

describe('constants', () => {
  it('fixes the simulation step at 60 Hz', () => {
    expect(DT).toBeCloseTo(1 / 60, 10);
  });

  it('describes a 1600x900 arena', () => {
    expect(ARENA.w).toBe(1600);
    expect(ARENA.h).toBe(900);
    expect(WALL_BOUNCE).toBe(0.55);
    expect(SPREAD).toBe(0.12);
  });

  it('carries exactly the twelve base stats', () => {
    expect(Object.keys(BASE)).toHaveLength(12);
    expect(BASE.turnRate).toBe(3.6);
    expect(BASE.thrust).toBe(420);
    expect(BASE.maxSpeed).toBe(600);
    expect(BASE.drag).toBe(0.6);
    expect(BASE.hpMax).toBe(100);
    expect(BASE.radius).toBe(14);
    expect(BASE.fireCooldown).toBe(0.35);
    expect(BASE.bulletSpeed).toBe(700);
    expect(BASE.bulletRadius).toBe(4);
    expect(BASE.bulletDamage).toBe(20);
    expect(BASE.bulletLifetime).toBe(1.5);
    expect(BASE.bulletCount).toBe(1);
  });

  it('takes five hits to kill at base health', () => {
    // 100 / 20 — asserted so the tuning is a decision, not an accident
    expect(BASE.hpMax / BASE.bulletDamage).toBe(5);
  });
});
```

```hint for=game-constants
Twelve keys and four scalars, all plain literals. The only things that can go wrong are a missing key and a misspelt one — `Object.keys(BASE)` has to come out at exactly 12.
```

```hint for=game-constants
Order inside `BASE` does not matter to the tests, but the names do: six ship stats (`turnRate`, `thrust`, `maxSpeed`, `drag`, `hpMax`, `radius`) and six weapon stats (`fireCooldown` plus the five `bullet*`). Leave the two `export type` lines alone — they already derive from whatever you write.
```

## Why this shape

One file for every number is a networking requirement before it is a tidiness one.

Both machines resolve their `Stats` independently. `51-pool.md` folds a list of modifier ids over
`BASE` on the host and again on every peer, and the resolved numbers are **never sent** — only the
id list is. If `thrust` were typed into `sim/ship.ts` there would be two copies of it, and the
moment one machine's copy differed the two simulations would diverge silently: the same input would
produce a different position, and the peer would spend the rest of the round being corrected.

`DT` earns its place for the same reason from the other direction. The simulation is stepped by
exactly `1 / 60` seconds, never by the real frame time, so two machines that ran the same number of
ticks did the same amount of physics. `14-fixed-loop.md` is the machinery that guarantees it; this
is the number it feeds in.

The shipped game does the same thing with 16 stats instead of 12. The four extra ones are behaviour
flags, each inert at 0 and switched on by a modifier, which is why it has no weapon types at all —
a mine launcher is `stickyDuration > 0` and nothing more. See [core.md](../docs/#/core).
