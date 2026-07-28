export const DT = 1 / 60;
export const ARENA = { w: 0, h: 0 } as const; // TODO: the arena is 1600 x 900
export const WALL_BOUNCE = 0; // TODO
export const SPREAD = 0; // TODO: radians between adjacent shots

// TODO: twelve stats, exactly as the contract lists them
export const BASE = {
  turnRate: 0,
} as const;

export type StatKey = keyof typeof BASE;
export type Stats = Record<StatKey, number>;
