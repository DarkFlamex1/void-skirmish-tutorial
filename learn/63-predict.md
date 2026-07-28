# 30. Replaying your own input

`pushInput` keeps the newest 120 inputs. `replay` re-applies the ones the host has not
acknowledged yet, in ascending seq order, by calling `ship.step` — never `ship.update`. The
constraint: a peer must move its own ship on the frame the key goes down, and it must not be able
to invent a bullet the host never fired.

## What you're building

```ts
export type History = { seq: number; k: Input }[];

export function pushInput(h: History, seq: number, k: Input, max: number): void;
export function replay(ship: Ship, h: History, ack: number, st: Stats, dt: number): void;
```

1. `pushInput` appends `{ seq, k }`, then drops from the front until at most `max` remain. At
   60 Hz, `max = 120` is two seconds of history.
2. `replay` selects every entry with `seq > ack`, orders them ascending by seq, and calls
   `ship.step(k, st, dt)` once per entry.
3. `replay` calls `ship.step` and nothing else. Its signature takes no `World`, so it cannot spawn.
4. It mutates the ship it was handed, in place, and returns nothing.

## Background

At a 200 ms round trip, a key press that has to reach the host and come back as a snapshot takes
200 ms — twelve ticks — to move anything on screen. That is roughly the delay at which players stop
calling controls sluggish and start calling them broken. So the peer applies your input to its own
ship immediately, and repairs the difference when the truth arrives.

### The replay window

Every snapshot carries an `ack`: the highest seq the host had accepted when it sent. Everything up
to and including that seq is already baked into the authoritative position inside the snapshot, so
replaying it would apply it twice. Everything after it is input the host has not seen yet.

|seq|18|19|20|21|22|23|24|
|---|---|---|---|---|---|---|---|
|who applied it|host|host|host — `ack = 20`|peer|peer|peer|peer|

That is the whole algorithm: reseed the ship from the snapshot, then re-run the tail. The window is
the round trip expressed in ticks, which is why the history has to be longer than the worst latency
you intend to survive — 120 entries covers two seconds, and a link worse than that is not a link
you can play a shooter over.

### Ascending order, and why it is stated

`step` is not commutative. Turning and then thrusting sends the thrust somewhere else than
thrusting and then turning, because thrust is applied along the current `rot`. The local history is
built in seq order by `pushInput`, so the sort is a guard rather than a fix — it costs one pass over
at most 120 short records, and it removes an assumption that everything downstream would otherwise
depend on silently.

### `step`, never `update`

This is why chapter 2 split `Ship` in two. `step(k, st, dt)` is kinematics only: turn, thrust,
drag, speed clamp, integrate, wall clamp and bounce, cooldown. It touches no world and takes none.
`update(dt, w)` calls `step` and then `tryFire`, and `tryFire` is the half that calls `w.add`.

A replay that called `update` would spawn a bullet per replayed tick, on the peer, every time a
snapshot landed — bullets that exist on one machine, damage nothing, and vanish at the next
snapshot. `replay` has no `World` parameter, so that mistake is not reachable from here. The suite
pins it anyway: 60 history entries with `IN_FIRE` set on every one, replayed, and the world's object
count is unchanged.

### Why the bound is 1e-6 and not "close enough"

`step` is a pure function of the ship's fields, `k`, `st` and `dt` — no `Math.random`, no
`Date.now`, no DOM, nothing read from outside its arguments. Two machines that feed it identical
inputs from identical state get identical IEEE doubles, not approximately identical ones. Chapter 2's
rule that the simulation stays RNG-free and clock-free was not tidiness; this assertion is what it
was for.

The proof runs like this:

1. One ship at (800, 450) in a fresh world.
2. `script(30)` builds a 30-tick input script — thrust on even ticks, right every third, left every
   seventh, fire every fifth. The periods overlap deliberately, so no two ticks look alike.
3. Drive the host world 30 ticks through `stepWorld`, pushing each input into the history first.
4. At tick 20, `detach(s)` copies the ship's fields onto a fresh `Ship`. That stands in for what a
   snapshot would have delivered.
5. `replay(predicted, h, 20, w.stats, DT)` — everything after seq 20.
6. Each of `x`, `y`, `vx`, `vy` and `rot` differs from the host's by less than 1e-6.

The second case is the guard that keeps the first one honest: it asserts the host moved more than
10 px between tick 20 and tick 30. Without it, `replay` could be an empty function and case one
would still pass, because a snapshot that never moved agrees with a prediction that never ran. Any
proof of the form "these two agree" needs a companion proof that there was something to disagree
about. The third case reseeds from the host every five ticks across all 30 and holds the same bound,
which is the shape a real client runs at — a snapshot every third tick, a replay after each one.

### `cool` drifts, and that is acceptable

A replayed `step` decrements `cool` toward zero and never fires, because `step` cannot fire. So a
peer's cooldown can come out of a replay slightly ahead of the host's, and `cool` is not on the wire
for the reseed to correct. The worst case is bounded and cosmetic: the peer believes it may fire a
fraction of a tick early, draws a muzzle flash, and no bullet follows, because the host owns the
bullet. The alternative is one more number in every snapshot, twenty times a second, to prevent an
effect no player can see. `64-reconcile.md` returns to this.

### API reference

|Symbol|Purpose|Reference|
|---|---|---|
|`Ship.step(k, st, dt)`|Kinematics only; touches no world|[26-ship.md](26-ship.md)|
|`Ship.update(dt, w)`|`step` plus firing — the half `replay` must not call|[26-ship.md](26-ship.md)|
|`Stats`|The twelve resolved numbers `step` reads|[20-constants.md](20-constants.md)|
|`Array.prototype.shift`|Drops the oldest history entry|[MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/shift)|
|`Array.prototype.sort`|Puts the pending inputs in ascending seq order|[MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/sort)|

## Your turn

```exercise id=predict path=game/predict.ts env=worker
import type { Stats } from 'core/constants';
import type { Input } from 'core/input';
import type { Ship } from 'sim/ship';

export type History = { seq: number; k: Input }[];

export function pushInput(h: History, seq: number, k: Input, max: number): void {
  // TODO: append, then drop from the front until at most `max` remain
  void h;
  void seq;
  void k;
  void max;
}

export function replay(ship: Ship, h: History, ack: number, st: Stats, dt: number): void {
  // TODO: for every entry with seq > ack, in ASCENDING seq order, call ship.step(k, st, dt)
  // TODO: ship.step — never ship.update. A replay must not be able to spawn a bullet.
  void ship;
  void h;
  void ack;
  void st;
  void dt;
}
```

```test for=predict
import { describe, expect, it } from 'vitest';
import { BASE, DT } from 'core/constants';
import { IN_FIRE, IN_LEFT, IN_RIGHT, IN_THRUST } from 'core/input';
import type { Input } from 'core/input';
import { pushInput, replay } from 'game/predict';
import type { History } from 'game/predict';
import { Ship } from 'sim/ship';
import { stepWorld } from 'sim/tick';
import { World } from 'sim/world';

function crewed(): { w: World; s: Ship } {
  const w = new World({ ...BASE });
  const s = w.add(new Ship());
  s.x = 800;
  s.y = 450;
  s.radius = BASE.radius;
  s.hp = BASE.hpMax;
  s.hpMax = BASE.hpMax;
  w.flush();
  return { w, s };
}

function script(n: number): Input[] {
  const out: Input[] = [];
  for (let i = 0; i < n; i++) {
    let k = 0;
    if (i % 2 === 0) k |= IN_THRUST;
    if (i % 3 === 0) k |= IN_RIGHT;
    if (i % 7 === 0) k |= IN_LEFT;
    if (i % 5 === 0) k |= IN_FIRE;
    out.push(k);
  }
  return out;
}

function detach(src: Ship): Ship {
  const copy = new Ship();
  copy.id = src.id;
  copy.x = src.x;
  copy.y = src.y;
  copy.rot = src.rot;
  copy.vx = src.vx;
  copy.vy = src.vy;
  copy.cool = src.cool;
  copy.hp = src.hp;
  copy.hpMax = src.hpMax;
  copy.radius = src.radius;
  return copy;
}

describe('pushInput', () => {
  it('keeps only the newest entries', () => {
    const h: History = [];
    for (let i = 1; i <= 10; i++) pushInput(h, i, i, 4);
    expect(h.map((e) => e.seq)).toEqual([7, 8, 9, 10]);
  });
});

describe('replay', () => {
  it('reproduces the host trajectory to within 1e-6', () => {
    const { w, s } = crewed();
    const ks = script(30);
    const h: History = [];

    let snap: Ship | null = null;
    for (let i = 0; i < 30; i++) {
      pushInput(h, i + 1, ks[i], 120);
      if (i === 20) snap = detach(s);
      s.k = ks[i];
      stepWorld(w, DT);
    }

    const predicted = snap as Ship;
    // the host has already applied seqs 1..20, so replay everything after
    replay(predicted, h, 20, w.stats, DT);

    expect(Math.abs(predicted.x - s.x)).toBeLessThan(1e-6);
    expect(Math.abs(predicted.y - s.y)).toBeLessThan(1e-6);
    expect(Math.abs(predicted.vx - s.vx)).toBeLessThan(1e-6);
    expect(Math.abs(predicted.vy - s.vy)).toBeLessThan(1e-6);
    expect(Math.abs(predicted.rot - s.rot)).toBeLessThan(1e-6);
  });

  it('really has a window to replay, so the proof cannot pass on a stub', () => {
    const { w, s } = crewed();
    const ks = script(30);
    let snap: Ship | null = null;
    for (let i = 0; i < 30; i++) {
      if (i === 20) snap = detach(s);
      s.k = ks[i];
      stepWorld(w, DT);
    }
    const at20 = snap as Ship;
    expect(Math.hypot(s.x - at20.x, s.y - at20.y)).toBeGreaterThan(10);
  });

  it('holds up when the host reseeds it every five ticks', () => {
    const { w, s } = crewed();
    const ks = script(30);
    const h: History = [];
    const predicted = new Ship();
    predicted.radius = BASE.radius;
    predicted.hp = BASE.hpMax;
    predicted.hpMax = BASE.hpMax;
    predicted.x = 800;
    predicted.y = 450;

    for (let i = 0; i < 30; i++) {
      pushInput(h, i + 1, ks[i], 120);
      s.k = ks[i];
      stepWorld(w, DT);
      if ((i + 1) % 5 === 0) {
        predicted.x = s.x;
        predicted.y = s.y;
        predicted.rot = s.rot;
        predicted.vx = s.vx;
        predicted.vy = s.vy;
        predicted.cool = s.cool;
        replay(predicted, h, i + 1, w.stats, DT);
        expect(Math.abs(predicted.x - s.x)).toBeLessThan(1e-6);
        expect(Math.abs(predicted.rot - s.rot)).toBeLessThan(1e-6);
      }
    }
  });

  it('spawns nothing, however much of the history holds fire', () => {
    const { w, s } = crewed();
    const h: History = [];
    for (let i = 1; i <= 60; i++) pushInput(h, i, IN_FIRE, 120);
    const before = w.objects.length;
    replay(s, h, 0, w.stats, DT);
    w.flush();
    expect(w.objects).toHaveLength(before);
  });
});
```

```hint for=predict
`pushInput` is a bounded ring: append, then drop from the front while the length exceeds `max`. `replay` re-applies only what the host has not confirmed.
```

```hint for=predict
Select the entries whose `seq` is greater than `ack`, order them ascending, then call `ship.step(k, st, dt)` on each — the kinematic half from [26-ship.md](26-ship.md). `ship.update` would fire, and a replay that fires invents bullets the host never authorised.
```

## Why this shape

Prediction is only safe if the predicted code cannot cause an effect the authority did not
authorise. Here that is enforced by a signature rather than by a comment: `replay` has no `World`
parameter, so there is nothing to spawn into, and no amount of misreading the contract can produce
a peer-only bullet. A convention would have been forgotten in six months; an argument list that
does not contain the world cannot be.

The shipped game reaches the same invariant by a different route. `src/sim/step.ts` exports
`stepShip` and keeps `tryFire` private to `stepWorld`, so `src/game/client.ts` can only ever replay
kinematics. Flat structs there, a two-method class here, identical property: **the replayable half
of a ship touches nothing outside the ship.** If you take one transferable idea out of this chapter,
take that one.

The 1e-6 bound is also a statement about what a peer owes the player. It is not "the prediction
looks right"; it is "the prediction *is* the host's arithmetic, rerun". Every visible correction
from here on is therefore caused by missing information — an input still in flight, a collision the
peer could not know about — and never by two machines computing the same thing differently. That
distinction is what makes the next lesson tractable. [Predict, reconcile and interpolate in the
shipped game](../docs/#/prediction).
