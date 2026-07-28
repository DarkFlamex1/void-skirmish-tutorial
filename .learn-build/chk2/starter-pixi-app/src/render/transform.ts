import type { Container } from 'pixi.js';

/** Writes a pose onto a display object. No allocation: four field writes, nothing else. */
export function place(g: Container, x: number, y: number, rot: number, scale: number): void {
  g.position.set(x, y);
  g.rotation = rot;
  g.scale.set(scale);
}

/** Advances a rotation by `radPerSec` for `dt` seconds. Position is never touched. */
export function spin(g: Container, dt: number, radPerSec: number): void {
  g.rotation += radPerSec * dt;
}
