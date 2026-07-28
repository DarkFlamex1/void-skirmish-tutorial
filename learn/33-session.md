# 18. The seam

`Session` is the only type the rest of the game will ever see. Four members — `tick`, `view`,
`events`, `score` — and behind them, in this lesson, a local world you simulate yourself. Chapter 6
adds a host and a peer behind the same four members and changes nothing in `render/`, `input/`,
`audio/` or `hud/`. This is the hinge the whole course turns on.

## What you're building

```ts
export type Session = {
  tick(k: Input): void;
  view(): RenderView;
  events(): readonly SimEvent[];
  score(): Score;
};

export function createLocalSession(stats: Stats, targetCount: number): Session;
```

1. Build one `World(stats)`.
2. `w.add(new Ship())` at the arena centre — `ARENA.w / 2`, `ARENA.h / 2` — with `hp` and `hpMax`
   both `stats.hpMax` and `radius` from `stats.radius`. Then `w.flush()`.
3. `spawnRing(w, targetCount, stats.hpMax)`.
4. `capture` once before returning, so a session is usable before its first `tick()`.
5. `tick(k)` does exactly four things in this order: latch `k` onto the ship, `stepWorld(w, DT)`,
   fold `w.events` into the score, `capture` into the view.
6. `view()` returns the same `RenderView` object on every call — never a fresh one.
7. `events()` returns `w.events`: this tick's events and only this tick's.
8. `score()` returns the same `Score` object on every call.

## Background

**Who consumes what.** The four members are not a grab bag; each has one caller.

| Member | Called by | Cadence |
| --- | --- | --- |
| `tick(k)` | the fixed-step loop (`14-fixed-loop.md`) | 0 to 8 times per frame |
| `view()` | `copyInto`, `blend`, `present` | once per frame |
| `events()` | `onEvents` for particles, `playAll` for sound | once per tick |
| `score()` | the HUD, on change | rarely |

**One number in.** `tick(k)` takes an input bitmask (`21-input-bits.md`), sampled once per fixed tick
by `40-keyboard.md`. It is deliberately the whole input surface: one number, four bits, and it is
exactly what chapter 6 puts on the wire as `{ t: 'input', seq, k }`. A session that took a
`KeyboardEvent`, a callback or a held-keys `Set` would be a session you could not send.

**`stepWorld` has no input parameter.** `28-tick.md` made that choice: a caller assigns `ship.k`
before stepping, which is what lets one function serve one ship or six. The session is where
"which ship is mine" lives, and it is the only place that knows.

**The order inside `tick` is not free.** `stepWorld` truncates `w.events` at the top of the tick and
refills it during the update pass, so the fold has to come after the step. `capture` has to come
after `stepWorld` too, because `flush()` runs inside it — capture before the step and the view shows
a bullet the tick has already removed, one frame late, forever.

**`events()` is a borrow, not a copy.** It hands out the live array. It is valid until the next
`tick()`, which empties it in place. Consume it in the same frame — chapter 4 does, feeding the same
array to particles and to the oscillators — or copy it yourself.

**Nothing is allocated per frame.** One `World`, one `Ship`, one `RenderView`, one `Score`, all built
once in the setup before the `return`. The returned object literal is four accessors over variables
that setup captured, so `view()` is a getter and not a snapshot. The test asserts
`s.view() === s.view()` for exactly this reason. A caller that wants last tick's frame keeps its own
view and uses `copyInto` (`32-view.md`).

**Holding the ship reference is safe.** `World.flush` compacts `objects` in place — survivors keep
their relative order and nothing is replaced — so the reference the closure took at setup stays
valid for the life of the session. Nothing in the firing range damages the ship anyway: `collide`
skips a bullet's own `owner`, and bullets die on the walls, so `hp` stays at 100 and the health bar
is there for chapter 6.

**`stats` comes in from outside.** The session never reads `BASE` directly. It takes a resolved
`Stats` and hands it to the `World`, which is where `Ship.tryFire` reads its tuning from
(`26-ship.md`). Chapter 5 produces that object by folding a modifier-id list (`51-pool.md`), and
chapter 6 relies on both machines folding the same list to the same numbers.

**The seam.** Everything above the dashed line talks to `Session`. Everything below it is what a
particular implementation happens to own.

```mermaid
graph LR
  loop["fixed loop"] -->|"tick(k)"| S["Session - one type"]
  S --> L["createLocalSession - ch 3"]
  S --> H["createHostSession - ch 6"]
  S --> P["createPeerSession - ch 6"]
  L --> WL["World"]
  H --> WH["World + snapshot pump"]
  P --> WP["decoded World + frame ring"]
  WL --> CAP["capture"]
  WH --> CAP
  WP --> CAP
  CAP --> V["RenderView"]
  V --> PR["render/present"]
  V --> HD["hud/hud"]
  S -->|"events()"| FX["render/vfx, audio/sfx"]
```

### API reference

| Symbol | Purpose | Reference |
| --- | --- | --- |
| `stepWorld` | one fixed step; takes no input, by design | [14. One tick](28-tick.md) |
| `capture` | flattens the world into the one reused view | [17. The render view](32-view.md) |
| `applyEvents` | folds this tick's events into the score | [16. Score from events](31-scoring.md) |
| `spawnRing` | the target ring, already flushed | [15. Targets that come back](30-target.md) |
| `DT`, `ARENA` | the fixed step and the arena box | [6. One file for every number](20-constants.md) |
| `makeStepper` | your caller — it decides how many ticks a frame gets | [5. The fixed timestep](14-fixed-loop.md) |
| Closures | how the returned object keeps `w`, `ship`, `view` and `sc` alive | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Closures) |

## Your turn

```exercise id=session-seam path=game/session.ts env=worker
import { ARENA, DT } from 'core/constants';
import type { Stats } from 'core/constants';
import type { Input } from 'core/input';
import { Ship } from 'sim/ship';
import { applyEvents, newScore } from 'sim/score';
import type { Score } from 'sim/score';
import { spawnRing } from 'sim/target';
import { stepWorld } from 'sim/tick';
import { capture, newRenderView } from 'sim/view';
import type { RenderView } from 'sim/view';
import { World } from 'sim/world';
import type { SimEvent } from 'sim/world';

export type Session = {
  tick(k: Input): void;
  view(): RenderView;
  events(): readonly SimEvent[];
  score(): Score;
};

export function createLocalSession(stats: Stats, targetCount: number): Session {
  const w = new World(stats);
  const view = newRenderView();
  const sc = newScore();

  // TODO: add one Ship at the arena centre with full health and the tuned radius, then flush
  // TODO: spawnRing(w, targetCount, stats.hpMax)
  // TODO: capture once, so a session is usable before its first tick
  void ARENA;
  void Ship;
  void spawnRing;
  void targetCount;
  void capture;

  return {
    tick(k: Input): void {
      // TODO: latch k onto the ship, step the world, fold the events into the score, capture
      void k;
      void DT;
      void stepWorld;
      void applyEvents;
    },
    view(): RenderView {
      // TODO: the SAME object every time — never a fresh one
      return view;
    },
    events(): readonly SimEvent[] {
      return w.events;
    },
    score(): Score {
      return sc;
    },
  };
}
```

```test for=session-seam
import { describe, expect, it } from 'vitest';
import { BASE } from 'core/constants';
import { IN_FIRE } from 'core/input';
import { createLocalSession } from 'game/session';
import { KIND_SHIP } from 'sim/object';

const stats = { ...BASE };

describe('createLocalSession', () => {
  it('starts with one ship and the whole ring', () => {
    const s = createLocalSession(stats, 6);
    const v = s.view();
    expect(v.n).toBe(7);
    expect(v.objects.slice(0, v.n).filter((o) => o.kind === KIND_SHIP)).toHaveLength(1);
  });

  it('reports this tick\'s events and only this tick\'s', () => {
    const s = createLocalSession(stats, 6);
    s.tick(IN_FIRE);
    expect(s.events().filter((e) => e.t === 'fire')).toHaveLength(1);
    s.tick(0);
    expect(s.events().filter((e) => e.t === 'fire')).toHaveLength(0);
  });

  it('scores hits on the ring the ship is already pointing at', () => {
    const s = createLocalSession(stats, 6);
    // rot 0 aims due +X, and spawnRing puts target 0 at (1088, 450)
    for (let i = 0; i < 400; i++) s.tick(IN_FIRE);
    expect(s.score().shots).toBeGreaterThan(0);
    expect(s.score().hits).toBeGreaterThan(0);
  });

  it('hands out the same RenderView object every frame', () => {
    const s = createLocalSession(stats, 6);
    expect(s.view()).toBe(s.view());
    s.tick(0);
    expect(s.view()).toBe(s.view());
  });

  it('advances the view tick by exactly one per call', () => {
    const s = createLocalSession(stats, 6);
    const t0 = s.view().tick;
    s.tick(0);
    expect(s.view().tick).toBe(t0 + 1);
    s.tick(0);
    expect(s.view().tick).toBe(t0 + 2);
  });
});
```

```hint for=session-seam
Everything before the `return` runs once; the object literal is four accessors over variables that setup already captured. Nothing inside `tick` constructs anything.
```

```hint for=session-seam
Setup order: `w.add(new Ship())`, position and health from `stats`, `w.flush()`, then `spawnRing`, then one `capture`. Inside `tick` the four calls are latch, step, fold, capture — and the fold has to read `w.events` while they are still this tick's.
```

## Why this shape

`Session.view()` hands out a `RenderView`, never a `World`. That single sentence is the contract.
Nothing downstream can call `update`, add an object, kill one, or read a field the simulation did not
publish, because a flat record of eight numbers gives it nothing to call. Every consumer in chapters
4 and 5 was written against that, and it is why they keep working when the thing behind the seam
changes completely.

Chapter 6 adds `createHostSession(stats, targetCount, net, snapEvery)` and
`createPeerSession(stats, net, dt, now)` behind this identical type. Nothing in `render/`, `input/`,
`audio/` or `hud/` is edited. A peer has no live simulation for remote entities at all — it has
snapshots decoded into a world, a 16-frame ring of captures, and an interpolated read of the two
frames bracketing `now() - 110 ms` — and only a flattened view makes that invisible to the renderer.
If `present` took a `World`, a peer would have no honest argument to pass it.

The five assertions in this lesson's test file are the conformance suite, not a smoke test. Read them
as the definition of `Session`:

1. a fresh session has one ship and the whole ring;
2. `events()` reports this tick's events and only this tick's;
3. driving `IN_FIRE` scores both shots and hits;
4. `view()` returns the same object every frame;
5. `view().tick` advances by exactly one per `tick()`.

`62-host.md` restates all five verbatim against `createHostSession`. `64-reconcile.md` restates them
against `createPeerSession` with two documented differences, and both differences are facts about
peers rather than bugs: its `view().tick` comes from the blended snapshots, so it advances by
`snapEvery` rather than by 1 — a peer has no tick of its own — and its `score()` counts only `shots`,
from its own predicted fire, because hits are the host's to know.

One asymmetry the seam deliberately hides: **the local and host sessions do not interpolate.** Their
caller does, holding a `prev` and a `next` view and blending with `makeStepper(...).alpha()`. The peer
interpolates *inside* `view()`, because it must render 110 ms in the past to have two snapshots to
blend between. Two different answers to "where is this entity right now", one type, and no consumer
that needs to know which it got. The shipped game splits its two roles the same way, down to the
`view()` line: [Sessions](../docs/#/sessions).

```preview for=session-seam
import { createApp } from 'render/app';
import { makeStepper } from 'core/loop';
import { createLocalSession } from 'game/session';
import { BASE } from 'core/constants';
import { KIND_SHIP, KIND_BULLET, KIND_TARGET } from 'sim/object';
import { Graphics, GraphicsContext } from 'pixi.js';

const KEYS: Record<string, number> = {
  ArrowUp: 1, KeyW: 1, ArrowLeft: 2, KeyA: 2, ArrowRight: 4, KeyD: 4, Space: 8, KeyJ: 8,
};

export function mount(canvas: HTMLCanvasElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  void (async () => {
    const app = await createApp(canvas);
    if (stopped) { app.destroy(); return; }
    
    const session = createLocalSession({...BASE}, 8);
    const SHIP_CTX = new GraphicsContext().poly([14, 0, -11, 10, -11, -10], true).fill(0x4da3ff);
    const BULLET_CTX = new GraphicsContext().circle(0,0,4).fill(0xffffff);
    const TARGET_CTX = new GraphicsContext().circle(0,0,20).stroke({width:3, color:0xa98fd4});
    
    const views = new Map<number, Graphics>();
    let k = 0;
    const down = (e: KeyboardEvent) => { if (KEYS[e.code]) { k |= KEYS[e.code]; e.preventDefault(); } };
    const up = (e: KeyboardEvent) => { if (KEYS[e.code]) k &= ~KEYS[e.code]; };
    canvas.tabIndex = 0;
    canvas.addEventListener('keydown', down);
    canvas.addEventListener('keyup', up);
    canvas.addEventListener('blur', () => k = 0);

    const stepper = makeStepper(1000 / 60, 8);

    const frame = () => {
      stepper.advance(app.ticker.deltaMS, () => session.tick(k));

      const v = session.view();
      const aliveIds = new Set<number>();
      for (let i=0; i<v.n; i++) {
        const o = v.objects[i];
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
    canvas.focus();

    teardown = (): void => {
      canvas.removeEventListener('keydown', down);
      canvas.removeEventListener('keyup', up);
      app.ticker.remove(frame);
      app.destroy();
    };
  })();

  return () => { stopped = true; teardown(); };
}
```
