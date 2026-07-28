# 19. Sampling input

`input/keyboard.ts` collapses the keyboard into one integer. `createInput` attaches three listeners
to an `EventTarget`, keeps the held physical key codes in a `Set`, and ORs them into a single number
on demand. The simulation consumes exactly one number per fixed tick and that number is what goes on
the wire, so input is sampled at tick time — never queued as it arrives.

## What you're building

```ts
export type InputSource = { read(): Input; dispose(): void };

export function createInput(target: EventTarget): InputSource;
```

1. `BIND` maps physical key codes to bits: `ArrowUp` and `KeyW` to `IN_THRUST`, `ArrowLeft` and
   `KeyA` to `IN_LEFT`, `ArrowRight` and `KeyD` to `IN_RIGHT`, `Space` and `KeyJ` to `IN_FIRE`.
   Eight entries, four bits, two ways to reach each bit.
2. A `keydown` adds the event's `code` to a held set, but only when `BIND` has an entry for that
   code. An unbound key changes nothing.
3. A `keyup` removes the code from the set.
4. A `blur` event on the target clears the whole set.
5. `read()` ORs the bit of every held code into one number and returns it. Nothing held is `0`, all
   four held is `15`.
6. `dispose()` removes all three listeners and clears the set. After `dispose()` later events change
   nothing and `read()` stays `0`.

## Background

This is the first lesson of the presentation chapter, so it is worth naming what the whole chapter
has in common. Everything after this file consumes a `RenderView` — the flat, pooled array of
eight-number records from [32. The render view](32-view.md) — and switches on `kind`. Nothing in this
chapter imports `sim/object.ts` for an *entity*: no `GameObject`, no `World`, no `instanceof`, no
downcast. `render/present.ts` is the one file that imports from `sim/object.ts` at all, and it takes
the three `KIND_*` constants and nothing else. Those are integers, not entities.

That restriction is the whole reason the chapter is reusable. A locally simulated world and a world
replicated from a remote host produce the same eight numbers per record, so the same five consumers
draw both without knowing which they were handed.

```mermaid
graph LR
  KB["input/keyboard.ts<br/>read() -> Input"] --> SS["Session.tick(k)"]
  SS --> RV["RenderView<br/>tick, n, objects[]"]
  SS --> EV["Session.events()"]
  RV --> BL["render/blend.ts<br/>two frames, one output"]
  BL --> PR["render/present.ts<br/>Pixi pools"]
  RV --> HD["hud/hud.ts<br/>DOM string"]
  EV --> VF["render/vfx.ts<br/>particles, shake"]
  EV --> AU["audio/sfx.ts<br/>oscillators"]
```

**Pull, never push.** An event-driven reader would push each keypress onto a queue and let the tick
drain it. That breaks on the case that matters most: the player holds thrust for six seconds and the
browser fires exactly one event in that time. The simulation does not want edges, it wants state —
and a bitmask of currently held keys *is* state, available at any instant, at no cost. The queue
design would have to reconstruct that state anyway, from timestamps it does not have.

**Physical codes, not characters.** `KeyboardEvent.code` names the position of the key on the board.
`KeyW` is the key where W sits on a US layout, whatever character it actually produces.
`KeyboardEvent.key` is the character. On an AZERTY keyboard that key emits `z`, and binding `key`
would move thrust to a different finger; binding `code` keeps WASD under the same three fingers on
every layout. The same rule is why fire is `Space` rather than `' '`.

**The `blur` handler is not defensive tidiness.** Alt-tab while thrusting and your page receives the
`keydown`; the `keyup` goes to whatever took focus. `KeyW` would stay in the held set forever and the
ship would thrust until the tab closed. One listener and one `.clear()` closes that hole.

**`dispose()` exists because previews re-mount.** Every preview panel from here on builds a session,
a scene and an input source, and tears all three down when you edit the file. Without a matching
removal, listeners stack: the third re-mount reads each key three times. Harmless for an idempotent
`|=`, fatal for a ticker callback. `removeEventListener` matches on function identity, so the
handlers have to be named values, not inline arrows.

This exercise runs with `env=dom` — on the page rather than in the module worker the rest of the
chapter uses. A worker has no `KeyboardEvent` constructor, so the test could not build the events it
dispatches. Note also that `createInput` takes an `EventTarget` parameter instead of reaching for
`window`: that is what lets the tests drive it with a bare `new EventTarget()` and no browser focus
at all.

### API reference

| Symbol | Purpose | Reference |
| --- | --- | --- |
| `KeyboardEvent.code` | Layout-independent physical key identity (`KeyW`, `Space`) | [MDN](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code) |
| `KeyboardEvent.key` | The character produced — deliberately *not* used here | [MDN](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/key) |
| `EventTarget.addEventListener` | Attaches `keydown`, `keyup` and `blur` | [MDN](https://developer.mozilla.org/en-US/docs/Web/API/EventTarget/addEventListener) |
| `EventTarget.removeEventListener` | Detaches by function identity, so keep the references | [MDN](https://developer.mozilla.org/en-US/docs/Web/API/EventTarget/removeEventListener) |
| `blur` event | Fires when the target loses focus; the missing-keyup fix | [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Element/blur_event) |
| `Set` | Holds the pressed codes; iteration order is insertion order | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Set) |
| `IN_THRUST`, `IN_LEFT`, `IN_RIGHT`, `IN_FIRE` | The four bits, from `core/input.ts` | [21. One number of input](21-input-bits.md) |

## Your turn

```exercise id=keyboard path=input/keyboard.ts env=dom
import { IN_FIRE, IN_LEFT, IN_RIGHT, IN_THRUST } from 'core/input';
import type { Input } from 'core/input';

export type InputSource = { read(): Input; dispose(): void };

// TODO: ArrowUp/KeyW -> thrust, ArrowLeft/KeyA -> left, ArrowRight/KeyD -> right,
// TODO: Space/KeyJ -> fire. Physical codes, so WASD stays WASD on any layout.
const BIND: Record<string, number> = {};

export function createInput(target: EventTarget): InputSource {
  const held = new Set<string>();

  // TODO: keydown adds a BOUND code, keyup removes it, and blur clears everything
  void target;
  void IN_FIRE;
  void IN_LEFT;
  void IN_RIGHT;
  void IN_THRUST;

  return {
    read(): Input {
      // TODO: OR every held binding into one number
      void held;
      void BIND;
      return 0;
    },
    dispose(): void {
      // TODO: remove every listener you added
    },
  };
}
```

```test for=keyboard
import { describe, expect, it } from 'vitest';
import { IN_RIGHT, IN_THRUST } from 'core/input';
import { createInput } from 'input/keyboard';

const key = (type: string, code: string): KeyboardEvent => new KeyboardEvent(type, { code });

describe('createInput', () => {
  it('ORs every held binding into one number', () => {
    const target = new EventTarget();
    const src = createInput(target);
    target.dispatchEvent(key('keydown', 'KeyW'));
    expect(src.read()).toBe(IN_THRUST);
    target.dispatchEvent(key('keydown', 'KeyD'));
    expect(src.read()).toBe(IN_THRUST | IN_RIGHT);
    target.dispatchEvent(key('keyup', 'KeyW'));
    expect(src.read()).toBe(IN_RIGHT);
    src.dispose();
  });

  it('ignores keys it has no binding for', () => {
    const target = new EventTarget();
    const src = createInput(target);
    target.dispatchEvent(key('keydown', 'KeyZ'));
    expect(src.read()).toBe(0);
    src.dispose();
  });

  it('drops every held key when the window loses focus', () => {
    const target = new EventTarget();
    const src = createInput(target);
    target.dispatchEvent(key('keydown', 'KeyW'));
    target.dispatchEvent(new Event('blur'));
    expect(src.read()).toBe(0);
    src.dispose();
  });

  it('stops listening after dispose', () => {
    const target = new EventTarget();
    const src = createInput(target);
    src.dispose();
    target.dispatchEvent(key('keydown', 'KeyW'));
    expect(src.read()).toBe(0);
  });
});
```

```hint for=keyboard
Two pieces of state and nothing else: a `Record<string, number>` from code to bit, and a `Set<string>` of what is down right now. `read()` is a fold over that set.
```

```hint for=keyboard
Key on `e.code`, and test membership with `BIND[code] !== undefined` — a bare truthiness test would also reject a legitimate bit, which is one reason the bits start at 1 rather than 0. `dispose()` must hand `removeEventListener` the same function objects `addEventListener` received, so declare the three handlers as named consts first.
```

## Why this shape

`Input` is a `number` because a number is what a protocol can carry with no schema, no versioning and
no allocation. Four bits of held keys fit in a single JSON integer, and [60. The wire format](60-protocol.md)
puts exactly that integer into every `{ t: 'input', seq, k }` message. A stream of key transitions
would need timestamps, ordering and de-duplication on the receiving side, and would still have to be
reduced to held state before the simulation could step.

Sampling is also what makes replay possible. [63. Replaying your own input](63-predict.md) keeps the
last 120 inputs and re-applies the unacknowledged ones on top of an authoritative ship position,
every tick a snapshot arrives. That works only because an input is a *value* you can store and apply
twice. A dispatched DOM event cannot be replayed.

The shipped game reads input the same way in `src/input.ts`, with two guards this exercise does not
need: it ignores keys while an `<input>` or `<textarea>` has focus, so typing a room code does not fly
the ship, and it wraps the listener registration in a `typeof window !== 'undefined'` check so the
module stays importable in a DOM-free test run, where `readInput()` then correctly returns `0`. See
[presentation — input, canvas, HUD](../docs/#/presentation) for that version, and
[prediction](../docs/#/prediction) for what the sampled number is later used for.

```preview for=keyboard
import { createApp } from 'render/app';
import { makeStepper } from 'core/loop';
import { createLocalSession } from 'game/session';
import { createInput } from 'input/keyboard';
import { BASE } from 'core/constants';
import { KIND_SHIP, KIND_BULLET, KIND_TARGET } from 'sim/object';
import { Graphics, GraphicsContext } from 'pixi.js';

export function mount(canvas: HTMLCanvasElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  void (async () => {
    const app = await createApp(canvas);
    if (stopped) { app.destroy(); return; }
    
    const session = createLocalSession({...BASE}, 8);
    const input = createInput(canvas);
    canvas.tabIndex = 0;
    
    const SHIP_CTX = new GraphicsContext().poly([14, 0, -11, 10, -11, -10], true).fill(0x4da3ff);
    const BULLET_CTX = new GraphicsContext().circle(0,0,4).fill(0xffffff);
    const TARGET_CTX = new GraphicsContext().circle(0,0,20).stroke({width:3, color:0xa98fd4});
    const views = new Map<number, Graphics>();
    const stepper = makeStepper(1000 / 60, 8);

    const frame = () => {
      stepper.advance(app.ticker.deltaMS, () => session.tick(input.read()));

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
      input.dispose();
      app.ticker.remove(frame);
      app.destroy();
    };
  })();

  return () => { stopped = true; teardown(); };
}
```
