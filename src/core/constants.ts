/** Every tuning number in the game lives here and nowhere else. */

export const DT = 1 / 60; // fixed sim step, seconds
export const SNAP_EVERY = 3; // ticks between snapshots -> 20 Hz
export const ARENA = { w: 1600, h: 900 } as const;
export const WALL_BOUNCE = 0.55; // ship velocity retained on wall hit
export const INTERP_DELAY_MS = 110; // how far in the past remote entities render
/**
 * Snapshots the peer keeps for interpolation. Must cover `INTERP_DELAY_MS` plus jitter — at
 * SNAP_EVERY=3 that is ~50 ms per frame, so 16 is ~800 ms of history. Two frames is NOT
 * enough: the pair has to bracket `now - INTERP_DELAY_MS`, not merely be the latest two.
 */
export const SNAP_BUFFER_MAX = 16;
export const CORRECTION_DECAY = 0.82; // per-frame decay of own-ship visual error
export const HARD_SNAP_DIST = 120; // px of prediction error above which we snap, not smooth
export const MAX_PLAYERS = 6;
export const ROUNDS = 5;
export const COUNTDOWN_MS = 3000;
export const ROUND_TIMEOUT_MS = 60_000;
export const PICK_TIMEOUT_MS = 20_000;
export const DRAW_PAUSE_MS = 2500; // roundEnd duration when nobody picks
export const OFFER_COUNT = 3;
export const SPREAD_RAD = 0.12; // angle between adjacent shots of a multi-shot
export const HISTORY_MAX = 120; // peer input ring buffer length
export const TEAM_COLOR = [0x4da3ff, 0xff6b4d] as const;

export const BASE_STATS = {
  turnRate: 3.6, // rad/s
  thrust: 420, // units/s^2
  maxSpeed: 600, // units/s
  drag: 0.6, // per second: v *= 1 - drag*dt
  hpMax: 100,
  radius: 14, // ship collision sphere AND visual scale reference
  fireCooldown: 0.35, // s
  bulletSpeed: 700,
  bulletRadius: 4,
  bulletDamage: 20, // 5 hits to kill at base hp
  bulletLifetime: 1.5, // s
  bulletCount: 1,
  bulletBounces: 0, // wall bounces before the bullet dies
  explodeRadius: 0, // >0: on impact, deal 50% damage to other enemies inside this radius
  stickyDuration: 0, // >0: on wall hit the bullet stops and lives this long as a mine
  homing: 0, // rad/s the bullet may turn toward the nearest enemy
} as const;

export type StatKey = keyof typeof BASE_STATS;
export type Stats = Record<StatKey, number>;
