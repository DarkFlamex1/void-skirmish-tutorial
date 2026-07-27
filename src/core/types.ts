import type { Stats } from './constants';

export type PlayerId = number; // 0..5; the host is always 0
export type Team = 0 | 1;

export const IN_THRUST = 1;
export const IN_LEFT = 2;
export const IN_RIGHT = 4;
export const IN_FIRE = 8;
export type Input = number; // bitmask of the above

export type Ship = {
  id: PlayerId;
  team: Team;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number; // radians; 0 = facing +X (nose right)
  hp: number;
  cool: number; // seconds until the next shot is allowed
  k: Input; // last applied input — snapshotted so peers can draw thrust flames
};

export type Bullet = {
  id: number;
  owner: PlayerId;
  team: Team;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  dmg: number;
  life: number;
  bounces: number;
  explode: number;
  stick: number;
  homing: number;
  stuck: boolean;
};

export type World = {
  tick: number;
  ships: Ship[];
  bullets: Bullet[];
  nextBulletId: number;
  stats: Record<PlayerId, Stats>; // resolved once per round, not per tick
};

export type WorldView = { ships: readonly Ship[]; bullets: readonly Bullet[] };
