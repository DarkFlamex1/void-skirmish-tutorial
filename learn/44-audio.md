# 23. Sound from events

Sound from events. Also a new subsystem, and thirty lines for the same reason. Oscillators only, zero asset files, five recipes.

## What you're building

```ts
export type SfxSpec = { freq: number; ms: number; type: OscillatorType; gain: number };
export function sfxFor(e: SimEvent): SfxSpec | null;
export function playAll(ctx: AudioContext, events: readonly SimEvent[], now: number): void;
```

1. Map `fire` to 660/45/square/0.06, `hit` to 320/60/triangle/0.10, `kill` to 140/220/sawtooth/0.14, `bounce` to 220/35/sine/0.05, `expire` to null.
2. `playAll` connects an `OscillatorNode` to a `GainNode`, ramps gain to 0 over `ms`, and starts/stops it.

## Background

`playAll` is pure side effect and is deliberately not unit-tested; the preview is its proof. 

| API | Purpose | Link |
| --- | --- | --- |
| `AudioContext` | Audio node graph | [MDN](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext) |

## Your turn

```exercise id=audio path=audio/sfx.ts env=worker
import type { SimEvent } from 'sim/world';

export type SfxSpec = { freq: number; ms: number; type: OscillatorType; gain: number };

export function sfxFor(e: SimEvent): SfxSpec | null {
  // TODO: fire 660/45/square/0.06, hit 320/60/triangle/0.10,
  // TODO: kill 140/220/sawtooth/0.14, bounce 220/35/sine/0.05, expire -> null
  void e;
  return null;
}

export function playAll(ctx: AudioContext, events: readonly SimEvent[], now: number): void {
  // TODO: one OscillatorNode + GainNode per spec, gain ramped linearly to 0 over `ms`
  // TODO: not unit-tested — this is pure side effect, and the preview is its proof
  void ctx;
  void events;
  void now;
  void sfxFor;
}
```

```test for=audio
import { describe, expect, it } from 'vitest';
import { sfxFor } from 'audio/sfx';

describe('sfxFor', () => {
  it('gives firing a short high square', () => {
    expect(sfxFor({ t: 'fire', x: 0, y: 0, rot: 0 })).toEqual({ freq: 660, ms: 45, type: 'square', gain: 0.06 });
  });

  it('gives a hit a mid triangle', () => {
    expect(sfxFor({ t: 'hit', x: 0, y: 0, dmg: 20, targetId: 1 })).toEqual({ freq: 320, ms: 60, type: 'triangle', gain: 0.1 });
  });

  it('gives a kill a long low saw', () => {
    expect(sfxFor({ t: 'kill', x: 0, y: 0, targetId: 1 })).toEqual({ freq: 140, ms: 220, type: 'sawtooth', gain: 0.14 });
  });

  it('gives a wall bounce a clipped sine', () => {
    expect(sfxFor({ t: 'bounce', x: 0, y: 0 })).toEqual({ freq: 220, ms: 35, type: 'sine', gain: 0.05 });
  });

  it('stays silent when a bullet simply times out', () => {
    expect(sfxFor({ t: 'expire', x: 0, y: 0 })).toBeNull();
  });
});
```

```hint for=audio
Switch on `e.t` to map events to `SfxSpec`.
```

```hint for=audio
Use `ctx.createOscillator()` and `ctx.createGain()`.
```

## Why this shape

A browser will not start an `AudioContext` before a user gesture.

Read more in [Presentation](../docs/#/presentation).
