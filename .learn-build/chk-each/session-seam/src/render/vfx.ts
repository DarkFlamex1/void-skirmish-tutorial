import type { SimEvent } from 'sim/world';

export type Particle = { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; size: number };

/** `next` is the write cursor into the fixed pool; `frame` is the deterministic clock. */
export type Vfx = { particles: Particle[]; shake: number; frame: number; next: number };

/** The golden angle: consecutive spawns fan out instead of clumping, with no RNG at all. */
const GOLDEN = 2.399963229728653;

export function createVfx(max: number): Vfx {
  const particles: Particle[] = [];
  for (let i = 0; i < max; i++) {
    particles.push({ x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 0, size: 0 });
  }
  return { particles, shake: 0, frame: 0, next: 0 };
}

function burst(vfx: Vfx, n: number, x: number, y: number, speed: number, life: number, size: number): void {
  for (let j = 0; j < n; j++) {
    const p = vfx.particles[vfx.next];
    vfx.next = (vfx.next + 1) % vfx.particles.length;
    const a = GOLDEN * (vfx.frame + j) + j * 0.37;
    const f = a - Math.floor(a); // deterministic 0..1 from the same angle
    const sp = speed * (0.4 + 0.6 * f);
    p.x = x;
    p.y = y;
    p.vx = Math.cos(a) * sp;
    p.vy = Math.sin(a) * sp;
    p.life = life;
    p.maxLife = life;
    p.size = size;
  }
}

/**
 * VFX is a fold over the same event list the score reads. The simulation never calls into here,
 * which is why it stays pure and why this file can be deleted without breaking the game.
 */
export function onEvents(vfx: Vfx, events: readonly SimEvent[]): void {
  for (const e of events) {
    if (e.t === 'fire') burst(vfx, 3, e.x, e.y, 90, 0.18, 2);
    else if (e.t === 'hit') burst(vfx, 8, e.x, e.y, 180, 0.35, 2.5);
    else if (e.t === 'kill') {
      burst(vfx, 24, e.x, e.y, 320, 0.7, 3.5);
      vfx.shake = Math.min(1, vfx.shake + 0.6);
    }
  }
}

export function stepVfx(vfx: Vfx, dt: number): void {
  for (const p of vfx.particles) {
    if (p.life <= 0) continue;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const drag = 1 - 2 * dt;
    p.vx *= drag;
    p.vy *= drag;
    p.life -= dt;
    if (p.life < 0) p.life = 0;
  }
  vfx.shake *= 1 - 6 * dt;
  if (vfx.shake < 0.01) vfx.shake = 0;
  vfx.frame++;
}

/** Derived from `shake` and `frame`, never from Math.random — two machines must shake alike. */
export function shakeOffset(vfx: Vfx): { x: number; y: number } {
  if (vfx.shake <= 0) return { x: 0, y: 0 };
  const mag = vfx.shake * 14;
  return { x: Math.cos(vfx.frame * 1.7) * mag, y: Math.sin(vfx.frame * 2.3) * mag };
}
