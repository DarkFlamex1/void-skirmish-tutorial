# 16. Score from events

A score derived from the event list, not maintained by the simulation. `applyEvents` is a fold: it
reads a tick's worth of `SimEvent`s and updates five counters. Nothing in `sim/` knows it exists,
which is exactly why the same list can also drive particles and sound without any of the three
consumers knowing about the others — and why no scoreboard number ever has to go on the wire.

## What you're building

```ts
export type Score = { shots: number; hits: number; kills: number; streak: number; best: number };

export function newScore(): Score;
export function applyEvents(sc: Score, events: readonly SimEvent[]): void;
export function accuracy(sc: Score): number;
```

1. `newScore()` returns all five counters at `0`.
2. `applyEvents` walks `events` in order and mutates `sc` in place. It returns nothing.
3. `fire` → `shots++`.
4. `hit` → `hits++`, `streak++`, and `best` rises to the new `streak` if that is higher.
5. `kill` → `kills++`, and **nothing else**. The killing blow is not a second hit.
6. `bounce` or `expire` → `streak = 0`. The shot went nowhere.
7. An empty list changes nothing.
8. `accuracy` is `hits / shots`, and exactly `0` when `shots === 0`.

## Background

**The five events.** `24-world.md` defined the whole vocabulary the simulation is allowed to speak:

| Event | Emitted by | Means |
| --- | --- | --- |
| `fire` | `Ship.tryFire` | one shot left the muzzle |
| `hit` | `Target.onHit` | a bullet reached something damageable |
| `kill` | `Target.onHit` | that blow emptied it |
| `bounce` | `Bullet.update` | the bullet reached a wall |
| `expire` | `Bullet.update` | the bullet ran out its 1.5 s lifetime |

Three of them are outcomes of a single shot, and every shot produces exactly one: it hits, it
bounces, or it expires. That is what makes `hits / shots` meaningful and `streak` well defined.

**A kill is not a hit.** The blow that empties a target emits both events from the one `onHit` call
(`30-target.md`). If `kill` also incremented `hits`, five bullets into a 100 hp target — `hpMax` 100
over `bulletDamage` 20 — would score 6 hits from 5 shots and `accuracy` would report 120 %.

**`streak` and `best`.** `streak` is the live counter and resets to zero on a miss. `best` is a
high-water mark: it only ever rises, so breaking a streak never loses the record. Two hits followed
by a `bounce` leaves `streak` at 0 and `best` at 2.

**One call per tick.** `stepWorld` clears `w.events` at the top of every tick and refills it
(`28-tick.md`), so the array a session hands you holds this tick's events and no others. Fold it
once, immediately after the step. Folding the same list twice double-counts, and there is nothing in
`Score` that could detect it — which is why `createLocalSession` calls `applyEvents` exactly once
per `tick()` in `33-session.md`.

**Three consumers, one list.** The simulation never calls `play()` or `spawnParticle()` inline. It
appends an event and moves on, and each subsystem folds the same array its own way.

```mermaid
graph LR
  step[stepWorld] --> ev[w.events]
  ev --> score[applyEvents - score]
  ev --> vfx[onEvents - particles and shake]
  ev --> audio[playAll - oscillators]
```

None of the three knows the other two exist, and none can affect the simulation. That is the whole
reason `audio/sfx.ts` in `44-audio.md` is thirty lines.

**`0 / 0` is `NaN`.** In JavaScript a zero-over-zero division yields `NaN`, `NaN` propagates through
every later arithmetic operation, and formatted into a HUD string it renders `NaN%` and never
recovers. `accuracy` exists as a function rather than an expression at the call site precisely so
that guard is written once. `45-hud.md` renders its result as a whole-number percent.

### API reference

| Symbol | Purpose | Reference |
| --- | --- | --- |
| `Math.max` | raises `best` to the new streak | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/max) |
| `NaN` | what an unguarded `0 / 0` gives you | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/NaN) |
| `for...of` | walks the event list in emission order | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/for...of) |
| `SimEvent` | the five-variant union you are switching on | [10. The World that owns them](24-world.md) |
| `stepWorld` | clears and refills `w.events` once per tick | [14. One tick](28-tick.md) |
| `Target.onHit` | emits `hit`, and `kill` on the emptying blow | [15. Targets that come back](30-target.md) |

## Your turn

```exercise id=scoring path=sim/score.ts env=worker
import type { SimEvent } from 'sim/world';

export type Score = { shots: number; hits: number; kills: number; streak: number; best: number };

export function newScore(): Score {
  // TODO: everything at zero
  return { shots: 0, hits: 0, kills: 0, streak: 0, best: 0 };
}

export function applyEvents(sc: Score, events: readonly SimEvent[]): void {
  // TODO: 'fire' -> a shot
  // TODO: 'hit'  -> a hit, extend the streak, and remember the best streak
  // TODO: 'kill' -> a kill, and NOT a second hit
  // TODO: 'bounce' or 'expire' -> the streak is over
  void sc;
  void events;
}

export function accuracy(sc: Score): number {
  // TODO: hits over shots, and zero before the first shot
  void sc;
  return 0;
}
```

```test for=scoring
import { describe, expect, it } from 'vitest';
import { accuracy, applyEvents, newScore } from 'sim/score';
import type { SimEvent } from 'sim/world';

const fire: SimEvent = { t: 'fire', x: 0, y: 0, rot: 0 };
const hit: SimEvent = { t: 'hit', x: 0, y: 0, dmg: 20, targetId: 3 };
const kill: SimEvent = { t: 'kill', x: 0, y: 0, targetId: 3 };
const bounce: SimEvent = { t: 'bounce', x: 0, y: 0 };

describe('applyEvents', () => {
  it('counts one shot per fire event', () => {
    const sc = newScore();
    applyEvents(sc, [fire, fire, fire]);
    expect(sc.shots).toBe(3);
  });

  it('counts a hit and opens a streak', () => {
    const sc = newScore();
    applyEvents(sc, [hit]);
    expect(sc.hits).toBe(1);
    expect(sc.streak).toBe(1);
    expect(sc.best).toBe(1);
  });

  it('breaks the streak on a miss but keeps the best', () => {
    const sc = newScore();
    applyEvents(sc, [hit, hit, bounce]);
    expect(sc.streak).toBe(0);
    expect(sc.best).toBe(2);
  });

  it('does not double-count the killing blow', () => {
    const sc = newScore();
    applyEvents(sc, [hit, kill]);
    expect(sc.hits).toBe(1);
    expect(sc.kills).toBe(1);
  });

  it('is a no-op on an empty tick', () => {
    const sc = newScore();
    applyEvents(sc, [fire, hit]);
    const before = { ...sc };
    applyEvents(sc, []);
    expect(sc).toEqual(before);
  });
});

describe('accuracy', () => {
  it('is zero before the first shot, never NaN', () => {
    expect(accuracy(newScore())).toBe(0);
  });

  it('is hits over shots', () => {
    const sc = newScore();
    applyEvents(sc, [fire, fire, fire, hit, hit]);
    // 2 / 3
    expect(accuracy(sc)).toBeCloseTo(0.6667, 4);
  });
});
```

```hint for=scoring
One loop over `events`, one branch per `e.t`. Nothing here reads the world, a ship or a bullet — every number you need was handed to you.
```

```hint for=scoring
The five tags are `fire`, `hit`, `kill`, `bounce` and `expire`; `hit` is the only one that touches three fields, and `best` only ever rises. `accuracy` needs its `shots === 0` branch before the division, not after it.
```

## Why this shape

A `Score` is derived state, and derived state does not belong on the wire. Both machines can fold
the same event list and land on the same five numbers, so a snapshot never carries a score, never
quantises one, and never has to reconcile one. Put the counters in the simulation instead and every
one of them becomes authoritative state: in the snapshot, acked, corrected on every mispredict, and
wrong on the peer for 110 ms at a time.

That is not hypothetical. `createPeerSession` in `64-reconcile.md` folds its own predicted `fire`
events and counts nothing else — `shots` is knowledge a peer has locally, `hits` and `kills` are the
host's to know, and the peer's `Score` is honest about the difference rather than guessing. The same
function serves both roles because it only ever reads events.

The general form of the rule: the simulation emits, presentation subscribes, and the arrow only
points one way. `applyEvents` cannot spawn a bullet, cancel a hit or nudge a position, because all
it was given is a `readonly SimEvent[]`. The layer rule this enforces is in
[Architecture](../docs/#/architecture).
