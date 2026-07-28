import type { SimEvent } from 'sim/world';

export type SfxSpec = { freq: number; ms: number; type: OscillatorType; gain: number };

/**
 * One pure function from event to sound. No asset files, no loader, no mixer: five oscillator
 * recipes. This is thirty lines only because the simulation emits events instead of calling
 * play() inline.
 */
export function sfxFor(e: SimEvent): SfxSpec | null {
  switch (e.t) {
    case 'fire':
      return { freq: 660, ms: 45, type: 'square', gain: 0.06 };
    case 'hit':
      return { freq: 320, ms: 60, type: 'triangle', gain: 0.1 };
    case 'kill':
      return { freq: 140, ms: 220, type: 'sawtooth', gain: 0.14 };
    case 'bounce':
      return { freq: 220, ms: 35, type: 'sine', gain: 0.05 };
    default:
      return null;
  }
}

/** Pure side effect, and therefore not unit-tested: the preview is its proof. */
export function playAll(ctx: AudioContext, events: readonly SimEvent[], now: number): void {
  for (const e of events) {
    const spec = sfxFor(e);
    if (spec === null) continue;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const end = now + spec.ms / 1000;
    osc.type = spec.type;
    osc.frequency.setValueAtTime(spec.freq, now);
    gain.gain.setValueAtTime(spec.gain, now);
    gain.gain.linearRampToValueAtTime(0, end);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(end);
  }
}
