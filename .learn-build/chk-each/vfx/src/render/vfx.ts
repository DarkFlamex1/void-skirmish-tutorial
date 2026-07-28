import type { SimEvent } from 'sim/world';

export type Particle = { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; size: number };
export type Vfx = { particles: Particle[]; shake: number; frame: number; next: number };

/** The golden angle. Use it — and `frame` — instead of Math.random, which is banned here. */
const GOLDEN = 2.399963229728653;

export function createVfx(max: number): Vfx {
  // TODO: allocate the WHOLE pool once, every particle dead
  void max;
  return { particles: [], shake: 0, frame: 0, next: 0 };
}

export function onEvents(vfx: Vfx, events: readonly SimEvent[]): void {
  // TODO: 'fire' -> 3 particles, 'hit' -> 8, 'kill' -> 24 plus shake = min(1, shake + 0.6)
  // TODO: reuse pool slots through `next`; never grow the array
  // TODO: derive direction and speed from GOLDEN and `frame`, never from Math.random
  void vfx;
  void events;
  void GOLDEN;
}

export function stepVfx(vfx: Vfx, dt: number): void {
  // TODO: integrate every live particle, burn its life, and clamp life at zero
  // TODO: shake *= 1 - 6*dt, and snap to EXACTLY 0 below 0.01
  // TODO: frame++
  void vfx;
  void dt;
}

export function shakeOffset(vfx: Vfx): { x: number; y: number } {
  // TODO: derived from shake and frame only — two machines must shake identically
  void vfx;
  return { x: 0, y: 0 };
}
