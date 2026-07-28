import { describe, expect, it } from 'vitest';
import { ARENA, BASE, DT, SPREAD, WALL_BOUNCE } from 'core/constants';

describe('constants', () => {
  it('fixes the simulation step at 60 Hz', () => {
    expect(DT).toBeCloseTo(1 / 60, 10);
  });

  it('describes a 1600x900 arena', () => {
    expect(ARENA.w).toBe(1600);
    expect(ARENA.h).toBe(900);
    expect(WALL_BOUNCE).toBe(0.55);
    expect(SPREAD).toBe(0.12);
  });

  it('carries exactly the twelve base stats', () => {
    expect(Object.keys(BASE)).toHaveLength(12);
    expect(BASE.turnRate).toBe(3.6);
    expect(BASE.thrust).toBe(420);
    expect(BASE.maxSpeed).toBe(600);
    expect(BASE.drag).toBe(0.6);
    expect(BASE.hpMax).toBe(100);
    expect(BASE.radius).toBe(14);
    expect(BASE.fireCooldown).toBe(0.35);
    expect(BASE.bulletSpeed).toBe(700);
    expect(BASE.bulletRadius).toBe(4);
    expect(BASE.bulletDamage).toBe(20);
    expect(BASE.bulletLifetime).toBe(1.5);
    expect(BASE.bulletCount).toBe(1);
  });

  it('takes five hits to kill at base health', () => {
    // 100 / 20 — asserted so the tuning is a decision, not an accident
    expect(BASE.hpMax / BASE.bulletDamage).toBe(5);
  });
});
