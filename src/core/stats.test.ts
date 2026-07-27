import { describe, expect, it } from 'vitest';
import { BASE_STATS } from './constants';
import type { StatKey } from './constants';
import { resolveStats } from './stats';
import { POOL } from '../content/pool';
import type { ModifierPool } from '../content/schema';

describe('resolveStats', () => {
  it('folds all adds before all muls, independent of pick order', () => {
    const forward = resolveStats(['heavy_rounds', 'heavy_rounds', 'scattershot'], POOL);
    // (20 base + 10 + 10) * 0.7 = 28 — not 20*0.7+10+10 = 34, and not (20+10)*0.7+10 = 31
    expect(forward.bulletDamage).toBeCloseTo(28, 10);

    const reversed = resolveStats(['scattershot', 'heavy_rounds', 'heavy_rounds'], POOL);
    expect(reversed).toEqual(forward);
  });

  it('leaves every untouched stat exactly at its base value', () => {
    const s = resolveStats(['sticky_mines'], POOL);
    expect(s.stickyDuration).toBe(4);
    for (const k of Object.keys(BASE_STATS) as StatKey[]) {
      if (k === 'stickyDuration') continue;
      expect(s[k]).toBe(BASE_STATS[k]);
    }
  });

  it('resolves rapid_fire x3 to the value the dev tool displays', () => {
    // 0.35 * 0.7^3 = 0.12005
    expect(resolveStats(['rapid_fire', 'rapid_fire', 'rapid_fire'], POOL).fireCooldown).toBeCloseTo(
      0.12005,
      10,
    );
  });

  it('clamps hostile content so the sim can never break', () => {
    const hostile: ModifierPool = {
      jam: {
        id: 'jam',
        name: 'Jam',
        desc: 'zeroes the cooldown',
        maxStacks: 1,
        stats: {
          fireCooldown: { mul: 0 },
          radius: { mul: 100 },
          maxSpeed: { mul: 0 },
          hpMax: { add: -1000 },
          bulletCount: { add: 99.4 },
          bulletBounces: { add: -5 },
          drag: { mul: 50 },
        },
      },
    };
    const s = resolveStats(['jam'], hostile);
    expect(s.fireCooldown).toBe(0.05);
    expect(s.radius).toBe(40);
    expect(s.maxSpeed).toBe(50);
    expect(s.hpMax).toBe(10);
    expect(s.bulletCount).toBe(8);
    expect(s.bulletBounces).toBe(0);
    expect(s.drag).toBe(5);
  });

  it('ignores unknown modifier ids instead of throwing', () => {
    expect(resolveStats(['no_such_modifier'], POOL)).toEqual({ ...BASE_STATS });
    expect(resolveStats([], POOL)).toEqual({ ...BASE_STATS });
  });
});
