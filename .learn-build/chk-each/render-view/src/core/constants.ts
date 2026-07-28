/** Every tuning number in the game lives here and nowhere else. */

export const DT = 1 / 60; // fixed sim step, seconds
export const ARENA = { w: 1600, h: 900 } as const;
export const WALL_BOUNCE = 0.55; // ship velocity retained on a wall hit
export const SPREAD = 0.12; // radians between adjacent shots of a multi-shot

export const BASE = {
  turnRate: 3.6, // rad/s
  thrust: 420, // units/s^2
  maxSpeed: 600, // units/s
  drag: 0.6, // per second: v *= 1 - drag*dt
  hpMax: 100,
  radius: 14, // collision sphere AND the visual scale reference
  fireCooldown: 0.35, // s
  bulletSpeed: 700,
  bulletRadius: 4,
  bulletDamage: 20, // five hits to kill at base hp
  bulletLifetime: 1.5, // s
  bulletCount: 1,
} as const;

export type StatKey = keyof typeof BASE;
export type Stats = Record<StatKey, number>;
