# 0. Orientation

You are going to build a firing range: one player ship, a ring of targets that take damage and
come back three seconds later, health, a score, particles, screen shake and sound. Thirty-one
exercises, one file each, every one verified by a test suite that runs in this page. None of it is
multiplayer — and all of it obeys the five constraints that let a host-authoritative peer-to-peer
layer drop in afterwards without a rewrite.

## What you're building

Two contracts carry the whole course. Chapter 2 writes the second one, chapter 3 the first, and
chapters 4 through 6 do nothing but consume them.

```ts
// game/session.ts — the seam between the simulation and everything that draws it
export type Session = {
  tick(k: Input): void;
  view(): RenderView;
  events(): readonly SimEvent[];
  score(): Score;
};

// sim/object.ts — every entity in the simulation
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

  update(_dt: number, _w: World): void {}

  onHit(_dmg: number, _by: GameObject, _w: World): void {}

  abstract write(out: number[]): void;
  abstract read(t: readonly number[], i: number): void;
}
```

Five rules hold for every file you write. Each one is a networking requirement, not a matter of
taste — the cost of breaking it is named after the requirement.

1. **The simulation is pure and deterministic.** No DOM, no `Date.now()`, no `Math.random()`, no
   reading a clock. Time arrives as a `dt` argument; randomness arrives as a seed you pass in.
   A remote peer has to replay the same ticks over the same inputs and land on the same numbers to
   the last bit. One `Math.random()` inside `update` and the two machines diverge within a second,
   with nothing in the logs to say why.
2. **Every entity is a `GameObject` with a stable integer `id`, a `kind`, and a `write`/`read`
   pair.** A snapshot has to name an entity — that is the `id`, and it must not change when a
   target dies and respawns. A receiver has to know which constructor to call for an entity it has
   never seen — that is the `kind`. And the fields have to move — that is `write`/`read`. Chapter 2
   builds all three long before chapter 6 uses them, because bolting an id scheme onto a live
   simulation afterwards means touching every file.
3. **The renderer is a dumb projection of a read-only view.** `render/`, `input/`, `audio/` and
   `hud/` see a `RenderView` — a flat, pooled array of eight numbers and one discriminant per
   entity — and never a `World`, never a `GameObject`, never a method that mutates. On a peer the
   view is interpolated from snapshots 110 ms in the past, not simulated: there is no live
   simulation for remote entities to reach into. Code that switches on `kind` keeps working; code
   that called `instanceof Target` would not.
4. **Content is data, never code.** A modifier is a JSON record with `add` and `mul` numbers,
   validated at load and folded into `Stats` by one pure function. Both machines resolve stats
   independently from the same list of ids and must land on identical numbers, so the fold has to
   be order-independent and resolved `Stats` never travel over the wire. A modifier expressed as a
   callback could not be validated, could not be sent, and could not be replayed.
5. **Input is sampled once per fixed tick as one number.** Four bits — `IN_THRUST = 1`,
   `IN_LEFT = 2`, `IN_RIGHT = 4`, `IN_FIRE = 8`, all four set is 15 — read once per tick, never
   per keyboard event. That number is what goes on the wire, what gets acknowledged, and what gets
   replayed during reconciliation. An event-driven input path has no single value to send.

## Background

### The workbench

Each exercise is one editor, one contract and one test suite. Nothing is installed and there is no
build step; the page carries its own toolchain.

- **The editor is [Monaco](https://microsoft.github.io/monaco-editor/), and it is also the
  compiler.** Its bundled TypeScript worker gives you real completion and red squiggles across
  every module you have written, then emits the JavaScript that actually runs. What you see typed
  is what executes.
- **Run tests** links your code and runs the suite. `Ctrl/Cmd + Enter` does the same from inside
  the editor. The pill in the panel header reads `not started`, then `failing` or `passed`.
- **Hint** reveals one hint at a time and escalates: the first names the concept, the second names
  the API or the ordering, the third gives the shape of one line with the operative expression
  left out. **Show solution** stays disabled until your suite is green.
- Your buffer is saved to `localStorage` as you type, so a reload keeps your work, and the pips in
  the sidebar mark the lessons you have passed.

### Skipping ahead, and the reference-code banner

[Collision without knowing](#/27-collide) imports `core/math.ts`, which you write in
[Six helpers](#/22-math). If you have not passed that lesson yet, the linker falls back to the
reference solution for that module and says so above the results:

    Using reference code for: core/math.ts, sim/object.ts

The fallback is deliberate and it is narrow: a module is linked from your buffer only once its own
suite has passed. Saved-but-failing code is never linked, because a half-written dependency breaks
the current lesson with an error that looks like the current lesson's fault. The banner is
therefore the honest list of what you have not done yet. Pass [Six helpers](#/22-math) and
`core/math.ts` disappears from it.

### Syntax errors block; type errors only warn

A syntax error stops the run before anything executes, and the panel says
`Compile error — nothing ran` with the position in the offending module,
`core/loop.ts:12:9 — <message>`.

A type error does not stop anything. You get a line above the results —
`3 type errors — vitest does not typecheck, but tsc in your exported project will` — and the tests
run anyway. That is not laxness, it is fidelity: real vitest does not typecheck either, so
blocking here would teach you a toolchain that does not exist. The gate that does block is
`npm run build` in the project you export in [Ship it](#/70-export).

### Two run environments

Twenty-five exercises are pure, so their tests run in a module worker with a 3 s watchdog. An
infinite loop costs three seconds and a message —
`timed out after 3s — check for an infinite loop` — and never the tab.

Six exercises need a real GPU context or a real `KeyboardEvent`, neither of which exists in a
worker, so they run on the page instead: `pixi-app`, `pixi-shapes`, `pixi-stage`,
`pixi-transform`, `keyboard` and `present`. Their panels carry a standing note, and the trade is
stated there too — a runaway loop in one of those six freezes the tab, and you reload to recover.

### What resolves in an import

An import specifier is the virtual path minus `.ts`, exactly as it will read in the project you
export:

```ts
import { Ship } from 'sim/ship';
import { Application, Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
```

`pixi.js` is the real Pixi 8.19.0 runtime and `vitest` is a harness with the same API for the
matchers the course uses. Nothing else resolves — anything unrecognised is a compile error naming
the specifier. A dynamic `import()` needs a literal path, because the graph is discovered by
reading your emitted code and a computed specifier cannot be followed.

### Reading a failing row

The results panel prints one row per `it`, grouped under its `describe`. A failure adds the
assertion message and the first stack frame beneath its row:

    makeStepper
    ✗ carries the remainder instead of dropping it
        expected 1 to be 0
        at core/loop.test.ts:11:37
    0 passed, 1 failed in 38ms

Three things to read there. The row name is the sentence the test author wrote, so it states the
behaviour you have not got yet. `expected 1 to be 0` is actual first, expected second — your code
returned 1 where the contract says 0. And the frame is a module path, not a `blob:` URL: the
workbench maps every generated URL back to the file it was built from, so a stack trace points at
a line you can read. Open the test block under the editor at that line; the arithmetic behind
every expected value is written in a comment above the assertion.

### The layers

Dependencies point one way only. Every arrow below is an import, and there is no arrow back.

```mermaid
flowchart TD
  core["core/<br/>constants · input · math · loop"]
  content["content/<br/>schema · pool"]
  sim["sim/<br/>object · world · ship · bullet · target<br/>collide · tick · view · score"]
  net["net/<br/>protocol · loopback"]
  game["game/<br/>session · host · predict · client"]
  view(["RenderView + SimEvent[]"])
  render["render/<br/>app · shapes · stage · transform<br/>blend · present · vfx"]
  input["input/ — keyboard"]
  audio["audio/ — sfx"]
  hud["hud/ — hud"]

  core --> content
  core --> sim
  core --> net
  sim --> net
  content --> game
  sim --> game
  net --> game
  game --> view
  view --> render
  view --> audio
  view --> hud
  core --> input
  input --> game
```

`core/` imports nothing local — it is constants, four input bits, six maths helpers and the fixed
timestep. `sim/` is the rules, and it is importable in a bare Node process: no DOM, no canvas, no
transport, which is why every simulation lesson is unit-testable. `game/` is the only place the
network meets the simulation. And the four presentation folders sit behind the flattened view, so
none of them can tell a locally simulated world from a replicated one.

There is exactly one edge that crosses back, and it is deliberate:
`game/client.ts` imports `blend` from `render/blend.ts` in
[Living with latency](#/64-reconcile), because a peer interpolates inside its own `view()` rather
than leaving it to a caller. That is the asymmetry that lesson is about, and it is one function,
not a layer.

### API reference

|Symbol|Purpose|Reference|
|---|---|---|
|`Application`|Pixi's renderer, stage and ticker in one object; every chapter-1 lesson starts here|[app.Application](https://pixijs.download/release/docs/app.Application.html)|
|`Ticker`|Drives one callback per frame and carries `deltaMS`, the only clock the course reads|[ticker.Ticker](https://pixijs.download/release/docs/ticker.Ticker.html)|
|`Worker`|Where the twenty-five pure suites run, so an infinite loop is a timeout and not a dead tab|[MDN Worker](https://developer.mozilla.org/en-US/docs/Web/API/Worker)|
|`KeyboardEvent`|`event.code` is the physical key, which is what the input bindings map|[MDN KeyboardEvent](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent)|
|`localStorage`|Holds your buffers and pass marks; clearing it resets the course|[MDN localStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)|
|`expect`|The matchers the harness implements — `toBe`, `toEqual`, `toBeCloseTo` and the rest|[vitest expect](https://vitest.dev/api/expect.html)|

## Why this shape

The five rules above are one decision restated five times: **the simulation is a pure function of
its inputs, and everything else is a projection of its output.** Take them away and a firing range
still works. Add a second machine and every one of them becomes the difference between a working
game and an unfixable one.

The order of the chapters follows from that. Pixi and the fixed timestep first, because a variable
timestep cannot be replayed. Then the entity engine, because a snapshot needs ids and kinds before
it needs anything else. Then the `Session` seam, so nothing downstream ever holds a `World`. Then
presentation, content, and only then the wire — by which point `createHostSession` and
`createPeerSession` are new files behind an existing type, and not one line of `render/`,
`input/`, `audio/` or `hud/` changes to accommodate them. Chapter 6's transport is an in-page link
with a seeded clock, latency and packet loss, so every netcode behaviour you build is a failing
test you can rerun rather than a two-tab experiment you cannot.

The finished multiplayer game this course is derived from is documented separately, and it is
worth reading alongside: the [layer rules and invariants](../docs/#/architecture) say the same
thing about a codebase that shipped, and the [overview](../docs/#/README) shows where it ended up.
Where the shipped game differs — it uses two flat arrays instead of a class hierarchy, because it
has exactly two entity kinds and never grew a third — the lesson that diverges says so and links
the comparison.

Start with [Booting Pixi](#/10-pixi-app).
