# 8. Six helpers

Six pure functions, and the simulation needs no seventh. Each is a total function of its arguments
— no state, no clock, no `Math.random` — which is the whole reason a peer can replay the same
inputs and land on the same numbers.

Two of the six are subtler than they look: `angleDelta`, because rotation wraps, and `q1`, because
rounding a tie is asymmetric about zero.

## What you're building

```ts
export function clamp(v: number, a: number, b: number): number;
export function lerp(a: number, b: number, t: number): number;
/** Shortest signed delta from `a` to `b`, in (-PI, PI]. */
export function angleDelta(a: number, b: number): number;
export function lerpAngle(a: number, b: number, t: number): number;
export function overlaps(ax: number, ay: number, ar: number, bx: number, by: number, br: number): boolean;
/** One-decimal quantisation. Every number that goes on the wire passes through here. */
export function q1(v: number): number;
```

1. `clamp(v, a, b)` returns `a` below `a`, `b` above `b`, and `v` in between.
2. `lerp(a, b, t)` is `a` at `t = 0` and `b` at `t = 1`, linear in between. `t` is not clamped; the
   caller owns the range.
3. `angleDelta(a, b)` is the shortest signed rotation from `a` to `b`, in `(-π, π]`.
   `angleDelta(0, 3π/2)` is `-π/2`, and `angleDelta(-3, 3)` is `6 - 2π ≈ -0.283` — **negative**,
   because the short way round from `-3` to `3` runs backwards across the seam.
4. `lerpAngle(a, b, t)` interpolates along that short way. Halfway from `3` to `-3` sits near `π`,
   so its magnitude is greater than 3 and never near 0.
5. `overlaps` is `true` when two circles intersect **or exactly touch**: centres 12 apart with radii
   5 and 7 is a hit. Squared distance only — no `Math.sqrt`.
6. `q1(v)` keeps one decimal place. `q1(3.14159)` is `3.1`, `q1(-0.06)` is `-0.1`, `q1(2)` is `2`,
   and `q1(-0.05)` is `-0`.

## Background

### Rotation has no bounds, so a difference has to be wrapped

`rot` is radians and nothing in the simulation ever normalises it. A ship holding right for two
seconds at `turnRate` 3.6 reaches `rot` 7.2 and keeps going; holding left reaches −7.2. Two
rotations that look 0.1 rad apart on screen can be 6.4 apart as numbers.

So any code that compares or interpolates two rotations has to fold the raw difference into one
turn's worth of window first, and that window has to be centred on zero — `(-π, π]` — so the result
carries a sign meaning "which way round is shorter".

The trap is the remainder operator. JavaScript's `%` keeps the sign of its **left** operand, so
`-1 % 6` is `-1`, not `5`. One `%` therefore gives you a half-open range on the positive side and
its mirror on the negative side, not a single continuous window. The fix is to shift the value into
positive territory before the modulus and take the same shift back off afterwards.

Concretely, on `angleDelta(-3, 3)`: the raw difference is `+6`. A full turn is `2π ≈ 6.283`, so
`+6` and `6 - 2π ≈ -0.283` describe the same rotation, and the second one is the one inside the
window. `-3` and `+3` straddle `π ≈ 3.1416` — they are 0.283 rad apart, on the far side of the seam
from zero. Going the other direction, `lerpAngle(3, -3, 0.5)` lands on `3 + 0.283 / 2 ≈ 3.14`,
which is `π`, the midpoint reached by crossing the seam. It is not 0, which is where a plain
`lerp` would have put it.

### A circle test does not need a square root

`overlaps` compares the squared distance between the centres against the squared sum of the radii.
`27-collide.md` calls it once per alive bullet per candidate object: 20 bullets against 17 other
objects is 340 calls per tick, or 20,400 a second at 60 Hz. A `Math.sqrt` on one side of that
comparison is work that cancels out against squaring the other side.

Exact touching counting as a hit is the more interesting rule. `<` and `<=` differ on exactly one
input, and that input is reachable: two machines computing the same positions arrive at the same
boundary case and have to reach the same verdict. Decide it once, in one function, and the question
never comes up in collision code again.

### `q1` and the tie rule

`q1` scales by 10, rounds, and scales back. `Math.round` is round-half-**up** — ties go toward
`+∞`, not away from zero:

| Input | `v * 10` | `Math.round` | `q1` |
| --- | --- | --- | --- |
| `0.05` | `0.5` | `1` | `0.1` |
| `-0.05` | `-0.5`, exactly | `-0` | `-0` |
| `-0.06` | `-0.6` | `-1` | `-0.1` |

So `q1(-0.05)` is `-0`, not `-0.1`. The function is not symmetric about zero, and the asymmetry
sits precisely on the tie. `-0 === 0` is `true`, so nothing downstream misbehaves, but
`Object.is(-0, 0)` is `false`, and the test asserts `toBe(-0)` because that is what the code does.

This is worth knowing about anything that quantises for a wire. `60-protocol.md` runs every
position, radius and health value through `q1` on the way out. The receiver does not re-quantise —
it takes what it is given — so the sender's tie rule *is* the protocol's tie rule. A quantiser
reimplemented slightly differently on the other side of a link is a source of drift that no amount
of interpolation hides.

One decimal on a 1600 × 900 arena is at most 0.05 units of positional error, well under a pixel,
and it shortens `1443.2938471` to `1443.3` in the JSON — 11 characters down to 6.

### API reference

| Symbol | Purpose | Link |
| --- | --- | --- |
| `Math.round` | Round half up; the tie rule `q1` inherits | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/round) |
| `Math.PI` | Half a turn — the half-width of `angleDelta`'s window | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/PI) |
| `%` | Remainder; keeps the sign of its left operand | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Remainder) |
| `Object.is` | Distinguishes `-0` from `0`, which `===` does not | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/is) |

## Your turn

```exercise id=sim-math path=core/math.ts env=worker
export function clamp(v: number, a: number, b: number): number {
  // TODO
  void a;
  void b;
  return v;
}

export function lerp(a: number, b: number, t: number): number {
  // TODO
  void b;
  void t;
  return a;
}

/** shortest signed delta from a to b, in (-PI, PI] */
export function angleDelta(a: number, b: number): number {
  // TODO: wrap the difference into (-PI, PI]
  return b - a;
}

export function lerpAngle(a: number, b: number, t: number): number {
  // TODO: interpolate along the SHORT way round
  void b;
  void t;
  return a;
}

export function overlaps(ax: number, ay: number, ar: number, bx: number, by: number, br: number): boolean {
  // TODO: circle overlap, squared distance only — no Math.sqrt
  void ax;
  void ay;
  void ar;
  void bx;
  void by;
  void br;
  return false;
}

export function q1(v: number): number {
  // TODO: one decimal place
  return v;
}
```

```test for=sim-math
import { describe, expect, it } from 'vitest';
import { angleDelta, clamp, lerp, lerpAngle, overlaps, q1 } from 'core/math';

describe('clamp', () => {
  it('bounds a value on both sides and passes it through in between', () => {
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(4, 0, 10)).toBe(4);
    expect(clamp(99, 0, 10)).toBe(10);
  });
});

describe('lerp', () => {
  it('interpolates linearly', () => {
    // 0 + (10 - 0) * 0.25
    expect(lerp(0, 10, 0.25)).toBe(2.5);
    expect(lerp(0, 10, 0)).toBe(0);
    expect(lerp(0, 10, 1)).toBe(10);
  });
});

describe('angleDelta', () => {
  it('takes the short way round', () => {
    // 3*PI/2 forward is the same as PI/2 backward
    expect(angleDelta(0, (3 * Math.PI) / 2)).toBeCloseTo(-Math.PI / 2, 10);
  });

  it('crosses the +/-PI seam rather than travelling the long way', () => {
    // -3 -> 3 is +6 rad the long way, or 6 - 2*PI = -0.283 rad the short way
    expect(angleDelta(-3, 3)).toBeCloseTo(6 - 2 * Math.PI, 10);
  });

  it('is zero for equal angles', () => {
    expect(angleDelta(1.2, 1.2)).toBeCloseTo(0, 12);
  });
});

describe('lerpAngle', () => {
  it('interpolates across the seam, not through zero', () => {
    // halfway from 3 to -3 is PI, not 0
    expect(Math.abs(lerpAngle(3, -3, 0.5))).toBeGreaterThan(3);
  });
});

describe('overlaps', () => {
  it('counts exact touching as an overlap', () => {
    // centres 12 apart, radii 5 + 7 = 12
    expect(overlaps(0, 0, 5, 12, 0, 7)).toBe(true);
  });

  it('rejects circles that are clearly apart', () => {
    expect(overlaps(0, 0, 5, 100, 0, 7)).toBe(false);
  });
});

describe('q1', () => {
  it('keeps one decimal place', () => {
    expect(q1(3.14159)).toBe(3.1);
    expect(q1(-0.06)).toBe(-0.1);
    expect(q1(2)).toBe(2);
  });

  it('rounds halves away from negative, the way Math.round does', () => {
    // -0.05 * 10 is exactly -0.5, and Math.round(-0.5) is -0
    expect(q1(-0.05)).toBe(-0);
  });
});
```

```hint for=sim-math
Four of the six are a single arithmetic expression. The two that need thought: a rotation difference means nothing until it is folded into one turn centred on zero, and a circle test never needs a square root.
```

```hint for=sim-math
`%` keeps the sign of its left operand, so shift the difference positive before the modulus and take the same shift back off afterwards — the shift is a whole turn plus a half. `q1` is `Math.round` between two scalings.
```

```hint for=sim-math
`overlaps` ends in `dx * dx + dy * dy … r * r`, where `r` is the sum of the two radii — the comparison you pick there is what decides whether exact touching counts.
```

## Why this shape

These six are the entire mathematical vocabulary of the simulation, and that is a determinism claim
rather than a minimalism one. Every one is pure: same arguments, same result, on any machine, in any
order, at any time. No `Date.now()`, no `Math.random()`, no accumulated state. `63-predict.md`
replays ten ticks of your own input on top of an authoritative snapshot and asserts the result
matches the host to within `1e-6` — which holds only if every arithmetic step in between is
reproducible.

Two of the six exist specifically to serve the network layer:

- `angleDelta` and `lerpAngle` are why rotation is the one snapshot field `60-protocol.md` does
  **not** quantise. 0.1 rad is 5.7°, larger than a single tick of turning at 3.6 rad/s (0.06 rad),
  so a quantised rotation makes every remote ship visibly jitter. It travels raw and is interpolated
  the short way round.
- `q1` is where the snapshot's size is decided, and `41-blend.md` and `64-reconcile.md` are what
  make the resulting 0.05-unit steps invisible.

The shipped game keeps the same helpers but puts quantisation in its protocol module rather than in
its maths file, and adds a `turnToward` turn limiter for homing bullets. See
[core.md](../docs/#/core).
