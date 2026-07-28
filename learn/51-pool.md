# 26. Folding modifiers

`resolveStats` folds a list of modifier ids into 12 concrete numbers: all the adds, then all the
muls, then the clamps. `loadPool` is the gate in front of it. Pick order must not change the answer,
because the host and every peer run this fold independently over the same id list and have to land
on identical numbers — and it is the id list that travels, never the numbers.

## What you're building

```ts
export type ModPool = Record<string, ModDef>;

export function loadPool(raw: unknown): ModPool;

export function resolveStats(mods: readonly string[], pool: ModPool): Stats;
```

1. `loadPool` validates with `validateMods`. On failure it throws one `Error` whose message is every
   issue formatted `path: message` and joined with `\n` — one throw, the whole report.
2. `loadPool` indexes the survivors by `id` and throws on a duplicate id. Two definitions for one id
   means one of them silently wins, which is worse than refusing to load.
3. `resolveStats` starts every stat at `add = 0` and `mul = 1`, for all 12 keys of `BASE`.
4. It walks `mods` in order and accumulates: `add[k] += e.add`, `mul[k] *= e.mul`. Nothing is written
   to the output during the walk.
5. Then, per key, `out[k] = (BASE[k] + add[k]) * mul[k]`. Every add lands before every mul.
6. An unknown id is skipped in silence. `resolveStats` never throws.
7. The clamps come last: `fireCooldown` at least 0.05, `radius` in 6..40, `maxSpeed` in 50..2000,
   `hpMax` at least 10, `bulletCount` = `clamp(Math.round(…), 1, 8)`, `drag` in 0..5.

## Background

### Two accumulators, not one running value

The obvious fold is wrong. Apply each modifier as you meet it — `v = (v + add) * mul`, modifier by
modifier — and the answer depends on the order they arrive in. With `a` = `thrust { add: 100 }` and
`b` = `thrust { mul: 0.5 }`:

| Order | Naive running value | Correct |
| --- | --- | --- |
| `['a', 'b']` | `(420 + 100) * 0.5 = 260` | `260` |
| `['b', 'a']` | `420 * 0.5 + 100 = 310` | `260` |

Two accumulators make that disagreement unrepresentable. A sum of adds and a product of muls, then
one `(base + add) * mul` at the end — there is a single ordering left in the whole function, and it
is the one written into the contract. The test asserts `260` with the arithmetic in a comment above
it, so a solution that drifts back to a running value fails on the number rather than on a feeling.

Stacking falls out for free. `['a', 'a']` accumulates `+100` twice and resolves to
`(420 + 100 + 100) * 1 = 620`; nothing counts stacks, and a build is a plain multiset of ids. That is
also how the shipped game stores a player's picks — `Player.mods` is `['rapid_fire', 'rapid_fire']`,
not a map of counts.

### Unknown ids are skipped, not rejected

`loadPool` is strict and `resolveStats` is lenient, on purpose. A bad document is an authoring error
and it should stop the program at load. A modifier id nobody recognises at resolve time is version
skew: a peer running last week's content file resolves the ids it knows and drops the rest. Throwing
there converts a cosmetic mismatch into a dead session mid-match, and it throws inside the tick loop,
which is the worst possible place to discover it.

### Clamps last, so bad content cannot make an unplayable ship

No stack of modifiers may produce a ship the simulation cannot run. `fireCooldown { mul: 0.0001 }`
resolves to 0.000035 s, 476 times shorter than one 16.7 ms tick — the cooldown never
survives a tick, so the ship fires on every one of them: 60 shots a second, 90 bullets in flight at a
1.5 s lifetime. The 0.05 floor caps it at 20 shots a second and 30 in flight. `bulletCount { add: 99 }`
becomes 8, which is what the 0.12 rad spread fan and the bullet pool can carry, and it is rounded
before it is capped, because `add: 0.5` would otherwise ask a `for` loop for half a bullet.

The clamps sit *after* the fold rather than inside it, and that is not a style choice. Clamp as you
go — which is what a running-value fold invites — and the guard itself becomes order-dependent: with
`hpMax { add: -95 }` and `hpMax { mul: 4 }`, the correct answer is `(100 - 95) * 4 = 20`, but clamping
between the two steps floors 5 to 10 and returns 40. One clamp pass over finished numbers has no such
window.

`src/core/stats.ts` in the shipped game is this same function with one extra guard,
`bulletBounces = Math.max(0, Math.round(…))`, because its stat block carries 16 keys including four
behavioural ones. The fold is unchanged: all adds, all muls, clamps, done.

### The preview

Tick a checkbox and the ship changes on the next tick. Nothing incremental happens — the picker
holds a `Set<string>` of ids, and every change re-runs `resolveStats([...picked], pool)` from
scratch. Same id list in, same 12 numbers out, no state carried over from the previous build. That
is exactly what each machine does independently when a pick is broadcast.

### API reference

| Symbol | Purpose | Reference |
| --- | --- | --- |
| `Object.keys` | the 12 stat keys, read off `BASE` for both the init pass and the write pass | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/keys) |
| `Math.max` | one-sided floors: `fireCooldown` and `hpMax` | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/max) |
| `Math.round` | `bulletCount` is a loop bound, so it must be an integer | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/round) |
| `Array.prototype.join` | every issue in one `Error` message, separated by `\n` | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/join) |
| `Error` | `loadPool` throws; `resolveStats` never does | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Error) |
| `clamp(v, a, b)` | the two-sided guards, your own helper from `core/math.ts` | [Six helpers](#/22-math) |

## Your turn

```exercise id=content-pool path=content/pool.ts env=worker
import { BASE } from 'core/constants';
import type { StatKey, Stats } from 'core/constants';
import { clamp } from 'core/math';
import { validateMods } from 'content/schema';
import type { ModDef } from 'content/schema';

export type ModPool = Record<string, ModDef>;

export function loadPool(raw: unknown): ModPool {
  // TODO: validate; on failure throw one Error with every issue joined by \n
  // TODO: reject a duplicate id
  void raw;
  void validateMods;
  return {};
}

export function resolveStats(mods: readonly string[], pool: ModPool): Stats {
  // TODO: gather ALL adds, then ALL muls, then out[k] = (BASE[k] + add) * mul
  // TODO: an unknown id is skipped in silence — never thrown on
  // TODO: clamps LAST: fireCooldown >= 0.05, radius 6..40, maxSpeed 50..2000, hpMax >= 10,
  // TODO:   bulletCount = clamp(round(...), 1, 8), drag 0..5
  void mods;
  void pool;
  void clamp;
  const keys = Object.keys(BASE) as StatKey[];
  void keys;
  return { ...BASE };
}
```

```test for=content-pool
import { describe, expect, it } from 'vitest';
import { BASE } from 'core/constants';
import { loadPool, resolveStats } from 'content/pool';

const doc = [
  { id: 'a', name: 'A', desc: 'thrust add', maxStacks: 3, stats: { thrust: { add: 100 } } },
  { id: 'b', name: 'B', desc: 'thrust mul', maxStacks: 3, stats: { thrust: { mul: 0.5 } } },
];

describe('loadPool', () => {
  it('rejects a duplicate id', () => {
    expect(() => loadPool([doc[0], doc[0]])).toThrow(/duplicate/);
  });

  it('reports every validation issue in one message', () => {
    expect(() => loadPool([{ id: 'Bad', name: '', desc: 'x', maxStacks: 9, stats: {} }])).toThrow(/maxStacks/);
  });
});

describe('resolveStats', () => {
  it('does not depend on pick order', () => {
    const pool = loadPool(doc);
    expect(resolveStats(['a', 'b'], pool)).toEqual(resolveStats(['b', 'a'], pool));
  });

  it('applies every add before every mul', () => {
    const pool = loadPool(doc);
    // (420 + 100) * 0.5 = 260 — NOT 420 * 0.5 + 100 = 310
    expect(resolveStats(['a', 'b'], pool).thrust).toBe(260);
  });

  it('leaves BASE alone when nothing is picked', () => {
    const pool = loadPool(doc);
    expect(resolveStats([], pool)).toEqual({ ...BASE });
  });

  it('ignores an id it has never heard of', () => {
    const pool = loadPool(doc);
    expect(() => resolveStats(['nope'], pool)).not.toThrow();
    expect(resolveStats(['nope'], pool).thrust).toBe(BASE.thrust);
  });

  it('stacks the same id twice', () => {
    const pool = loadPool(doc);
    // (420 + 100 + 100) * 1
    expect(resolveStats(['a', 'a'], pool).thrust).toBe(620);
  });

  it('clamps a hostile modifier instead of trusting it', () => {
    const pool = loadPool([
      { id: 'machinegun', name: 'MG', desc: 'no cooldown', maxStacks: 1, stats: { fireCooldown: { mul: 0.0001 } } },
      { id: 'shotgun', name: 'SG', desc: 'absurd count', maxStacks: 1, stats: { bulletCount: { add: 99 } } },
    ]);
    expect(resolveStats(['machinegun'], pool).fireCooldown).toBe(0.05);
    expect(resolveStats(['shotgun'], pool).bulletCount).toBe(8);
  });
});
```

```hint for=content-pool
Accumulate before you write: two maps keyed by stat, initialised for all 12 keys before you look at a single modifier — one holding a sum, one holding a product — and `BASE` untouched until both are complete.
```

```hint for=content-pool
`Object.keys(BASE) as StatKey[]` gives you the keys to initialise and the keys to write out; the clamp pass runs after the whole `(base + add) * mul` loop, and `bulletCount` needs its rounding inside `clamp`, not after it.
```

```preview for=content-pool
import { playAll } from 'audio/sfx';
import { BASE } from 'core/constants';
import { makeStepper } from 'core/loop';
import { loadPool, resolveStats } from 'content/pool';
import { createLocalSession } from 'game/session';
import { hudHtml } from 'hud/hud';
import { createInput } from 'input/keyboard';
import { createApp } from 'render/app';
import { blend } from 'render/blend';
import { createScene, present } from 'render/present';
import { KIND_BULLET, KIND_SHIP, KIND_TARGET } from 'sim/object';
import { copyInto, newRenderView } from 'sim/view';
import type { RenderObject, RenderView } from 'sim/view';

const DOC = [
  { id: 'twin_link', name: 'Twin link', desc: 'Two barrels instead of one.', maxStacks: 2, stats: { bulletCount: { add: 1 }, fireCooldown: { mul: 1.25 } } },
  { id: 'heavy_rounds', name: 'Heavy rounds', desc: 'Slower, harder.', maxStacks: 3, stats: { bulletDamage: { add: 15 }, bulletSpeed: { mul: 0.75 } } },
  { id: 'light_frame', name: 'Light frame', desc: 'Nimble and fragile.', maxStacks: 2, stats: { turnRate: { mul: 1.6 }, thrust: { add: 200 }, hpMax: { mul: 0.6 } } },
  { id: 'autoloader', name: 'Autoloader', desc: 'Fire far more often.', maxStacks: 3, stats: { fireCooldown: { mul: 0.45 } } },
];

function ownShip(v: RenderView): RenderObject | null {
  for (let i = 0; i < v.n; i++) if (v.objects[i].kind === KIND_SHIP) return v.objects[i];
  return null;
}

/**
 * Tick a box and the stats re-resolve from the id list alone — which is exactly what the host
 * and every peer would do independently, arriving at identical numbers.
 */
export function mount(canvas: HTMLCanvasElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  void (async () => {
    const app = await createApp(canvas);
    if (stopped) {
      app.destroy();
      return;
    }

    const host = canvas.parentElement;
    const picker = document.createElement('div');
    picker.className = 'wb-picker';
    const hud = document.createElement('div');
    hud.className = 'wb-prev-note';
    host?.append(picker, hud);

    const pool = loadPool(DOC);
    const picked = new Set<string>();
    let session = createLocalSession(resolveStats([], pool), 8);

    for (const mod of DOC) {
      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.addEventListener('change', () => {
        if (box.checked) picked.add(mod.id);
        else picked.delete(mod.id);
        session = createLocalSession(resolveStats([...picked], pool), 8);
      });
      label.append(box, document.createTextNode(` ${mod.name}`));
      label.title = mod.desc;
      picker.append(label);
    }

    const scene = createScene(app, { [KIND_SHIP]: 1, [KIND_BULLET]: 256, [KIND_TARGET]: 16 });
    const input = createInput(canvas);
    canvas.tabIndex = 0;

    let audio: AudioContext | null = null;
    const wake = (): void => {
      if (audio === null) audio = new AudioContext();
      void audio.resume();
    };
    canvas.addEventListener('pointerdown', wake);
    canvas.addEventListener('keydown', wake);

    const prev = newRenderView();
    const next = newRenderView();
    const out = newRenderView();
    const stepper = makeStepper(1000 / 60, 8);

    const frame = (): void => {
      const steps = stepper.advance(app.ticker.deltaMS, () => {
        copyInto(session.view(), prev);
        session.tick(input.read());
        if (audio !== null) playAll(audio, session.events(), audio.currentTime);
      });
      copyInto(session.view(), next);
      blend(prev, next, stepper.alpha(), out);
      present(scene, out);
      if (steps > 0) {
        const ship = ownShip(out);
        hud.innerHTML = hudHtml(session.score(), ship ? ship.hp : 0, ship ? ship.hpMax : 0, out.tick);
      }
    };

    app.ticker.add(frame);
    app.start();
    canvas.focus();

    teardown = (): void => {
      canvas.removeEventListener('pointerdown', wake);
      canvas.removeEventListener('keydown', wake);
      input.dispose();
      picker.remove();
      hud.remove();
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

Order independence is not tidiness, it is a correctness requirement. The host and every peer resolve
stats independently from the same id list, and they must land on identical numbers or the simulation
they are each running is not the same simulation. `World.stats` is read by `Ship.step` every tick —
`turnRate`, `thrust`, `drag`, `maxSpeed` — so a one-unit disagreement in `thrust` is a position
disagreement one tick later, and every correction after that is two machines arguing.

Resolved `Stats` never travel over the wire. Sending them would be 12 floats per pick change, and
worse, it would hide exactly the bug this fold is designed to make impossible: if the sender's fold
and the receiver's fold disagreed, nobody would find out, because only one of them would ever run.
Sending ids means both machines execute the same code over the same list, so a disagreement is a
content-file mismatch — loud, at load, from `loadPool` — rather than a slow divergence in flight.

The list order matters for one narrower reason. Two accumulators remove the semantic dependence on
order (260, never 310), but a product of three doubles can still differ in its last bit under a
different association. Both machines fold the *same list in the same order* — the host owns the pick
order and sends the ids in it — so the arithmetic is identical operation for operation, not merely
equivalent. That is the same discipline as the fixed step order in the simulation: pin the order once
and identical inputs give identical outputs.

The shipped modifier pipeline, its 13 modifiers and the dev tool that inspects every build is in
[Content](../docs/#/content); `BASE_STATS`, the `Stats` type and the fold live in
[Core](../docs/#/core).
