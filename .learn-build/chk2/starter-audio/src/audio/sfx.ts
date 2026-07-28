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
