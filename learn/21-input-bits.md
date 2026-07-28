# 7. One number of input

One tick of input is one number. Four bits — thrust, left, right, fire — packed into a single
integer, because that number is what goes on the wire, what a peer replays during prediction, and
what a deterministic test script is made of.

The file is nine lines of code, and it fixes the shape of chapter 6's input message.

## What you're building

```ts
export const IN_THRUST = 1;
export const IN_LEFT = 2;
export const IN_RIGHT = 4;
export const IN_FIRE = 8;

export type Input = number;

export function has(k: Input, bit: number): boolean;
export function withBit(k: Input, bit: number, on: boolean): Input;
```

1. Four distinct powers of two — 1, 2, 4, 8. One bit per action, no two actions sharing a bit.
2. `Input` is an alias for `number`. Not a class, not an object: nothing to allocate and nothing to
   serialise.
3. `has(k, bit)` returns `true` when that bit is set in `k` and `false` otherwise. It returns a
   `boolean`, not the masked number.
4. `withBit(k, bit, on)` returns `k` with that one bit forced on or off. Every other bit is
   untouched, and calling it with the bit already in the requested state returns `k` unchanged.
5. All four bits set is `15`.

## Background

A bitmask stores one boolean per bit position of an integer. With the four constants above:

| Held | Binary | `Input` |
| --- | --- | --- |
| nothing | `0000` | 0 |
| thrust | `0001` | 1 |
| left + right | `0110` | 6 |
| thrust + fire | `1001` | 9 |
| all four | `1111` | 15 |

Three operators do all the work. `&` keeps only the bits both operands have, so it **isolates**:
`9 & IN_FIRE` is 8, where `9 & IN_LEFT` is 0. `|` keeps the bits either operand has, so it
**sets**. `~` inverts every bit, so `~bit` is a mask of everything except that one.

JavaScript's bitwise operators coerce their operands to 32-bit signed integers, so 31 actions fit
in one of these numbers before you need a second. The game uses four.

The alternative is `{ thrust: boolean; left: boolean; right: boolean; fire: boolean }`. Count what
it costs at 60 ticks a second:

- one object allocated per tick, and `63-predict.md` keeps 120 ticks of input history — 120 live
  objects instead of 120 numbers in one array;
- on the wire, `{"thrust":true,"left":false,"right":false,"fire":true}` is 54 characters of JSON
  against `9`, which is one, and chapter 6 sends one input message per tick;
- comparing two inputs becomes a four-field walk instead of `a === b`.

`left + right` being a legal value matters more than the size. The simulation resolves it to zero
turn rather than rejecting it, because a bitmask has no invalid states to validate. That removes an
entire class of desync — "the peer sent an input the host refuses" — by construction.

### API reference

| Symbol | Purpose | Link |
| --- | --- | --- |
| `&` | Isolate one bit, for `has` | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Bitwise_AND) |
| `\|` | Merge one bit in | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Bitwise_OR) |
| `~` | Invert, to build the mask that clears one bit | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Bitwise_NOT) |

## Your turn

```exercise id=input-bits path=core/input.ts env=worker
export const IN_THRUST = 0; // TODO
export const IN_LEFT = 0; // TODO
export const IN_RIGHT = 0; // TODO
export const IN_FIRE = 0; // TODO

export type Input = number;

export function has(k: Input, bit: number): boolean {
  // TODO: is that one bit set?
  void k;
  void bit;
  return false;
}

export function withBit(k: Input, bit: number, on: boolean): Input {
  // TODO: set or clear one bit and leave the rest alone
  void bit;
  void on;
  return k;
}
```

```test for=input-bits
import { describe, expect, it } from 'vitest';
import { IN_FIRE, IN_LEFT, IN_RIGHT, IN_THRUST, has, withBit } from 'core/input';

describe('input bits', () => {
  it('assigns one distinct power of two per action', () => {
    expect(IN_THRUST).toBe(1);
    expect(IN_LEFT).toBe(2);
    expect(IN_RIGHT).toBe(4);
    expect(IN_FIRE).toBe(8);
  });

  it('reads a single bit out of a packed number', () => {
    // 9 = 1001b = thrust + fire
    expect(has(9, IN_FIRE)).toBe(true);
    expect(has(9, IN_THRUST)).toBe(true);
    expect(has(9, IN_LEFT)).toBe(false);
    expect(has(0, IN_THRUST)).toBe(false);
  });

  it('sets and clears one bit without disturbing the others', () => {
    expect(withBit(0, IN_LEFT, true)).toBe(2);
    // 3 = thrust + left; clearing left leaves thrust
    expect(withBit(3, IN_LEFT, false)).toBe(1);
  });

  it('is idempotent when the bit is already in the requested state', () => {
    expect(withBit(2, IN_LEFT, true)).toBe(2);
    expect(withBit(1, IN_LEFT, false)).toBe(1);
  });

  it('packs all four actions into 15', () => {
    let k = 0;
    for (const bit of [IN_THRUST, IN_LEFT, IN_RIGHT, IN_FIRE]) k = withBit(k, bit, true);
    expect(k).toBe(15);
  });
});
```

```hint for=input-bits
Each action owns one bit: testing one is a mask then a comparison, setting one is a merge, clearing one is a mask with everything except that bit.
```

```hint for=input-bits
`&` isolates, `|` merges, `~` inverts — and `has` has to hand back a `boolean`, so compare the masked value against 0 rather than returning it.
```

## Why this shape

Input is one number because that number is the unit of everything downstream.

- **On the wire.** Chapter 6's input message is `{ t: 'input', seq, k }`, and `k` is exactly this
  number. At 60 ticks a second per player, the size of `k` is the size of the game's uplink.
- **In prediction.** `63-predict.md` keeps a ring of `{ seq, k }` pairs and, when an authoritative
  snapshot arrives, replays every entry newer than the acknowledged one through `Ship.step`. Replay
  reproduces the host's arithmetic only if the input fed back in is bit-identical to the input that
  was sent — and a number either is or is not.
- **In tests.** `28-tick.md` proves determinism by driving two worlds through the same 120-entry
  input script and asserting their object arrays are equal after every tick. That script is an
  array of numbers written by hand, which is why the proof is a unit test rather than a two-tab
  experiment.

`40-keyboard.md` is the only file in the whole course that knows a key code exists. It samples the
held keys once per fixed tick and ORs them into one of these numbers; every layer after it sees the
number and never the keyboard. See [prediction.md](../docs/#/prediction) for how the shipped game
replays them.

```preview for=input-bits
import { createApp } from 'render/app';
import { Graphics } from 'pixi.js';
import { IN_THRUST, IN_LEFT, IN_RIGHT, IN_FIRE, has, withBit } from 'core/input';

export function mount(canvas: HTMLCanvasElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  void (async () => {
    const app = await createApp(canvas);
    if (stopped) { app.destroy(); return; }
    
    const g = new Graphics();
    app.stage.addChild(g);
    
    let k = 0;
    const update = () => {
      g.clear();
      const drawKey = (x: number, y: number, active: boolean) => {
        g.roundRect(x, y, 60, 60, 8).fill(active ? 0x4da3ff : 0x222222);
      };
      drawKey(800 - 30, 450 - 80, has(k, IN_THRUST));
      drawKey(800 - 100, 450, has(k, IN_LEFT));
      drawKey(800 + 40, 450, has(k, IN_RIGHT));
      drawKey(800 - 30, 450 + 80, has(k, IN_FIRE));
    };

    const down = (e: KeyboardEvent) => {
      if (e.code === 'KeyW' || e.code === 'ArrowUp') k = withBit(k, IN_THRUST, true);
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') k = withBit(k, IN_LEFT, true);
      if (e.code === 'KeyD' || e.code === 'ArrowRight') k = withBit(k, IN_RIGHT, true);
      if (e.code === 'Space') k = withBit(k, IN_FIRE, true);
      update(); e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'KeyW' || e.code === 'ArrowUp') k = withBit(k, IN_THRUST, false);
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') k = withBit(k, IN_LEFT, false);
      if (e.code === 'KeyD' || e.code === 'ArrowRight') k = withBit(k, IN_RIGHT, false);
      if (e.code === 'Space') k = withBit(k, IN_FIRE, false);
      update();
    };

    canvas.tabIndex = 0;
    canvas.addEventListener('keydown', down);
    canvas.addEventListener('keyup', up);
    canvas.addEventListener('blur', () => { k = 0; update(); });

    update();
    app.start();
    canvas.focus();

    teardown = (): void => {
      canvas.removeEventListener('keydown', down);
      canvas.removeEventListener('keyup', up);
      app.destroy();
    };
  })();

  return () => { stopped = true; teardown(); };
}
```
