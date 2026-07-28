import { BASE } from 'core/constants';
import type { StatKey, Stats } from 'core/constants';
import { clamp } from 'core/math';
import { validateMods } from 'content/schema';
import type { ModDef } from 'content/schema';

export type ModPool = Record<string, ModDef>;

export function loadPool(raw: unknown): ModPool {
  // TODO: validate; on failure throw one Error with every issue joined by \n
  // TODO: reject a duplicate id
  void raw;
  void validateMods;
  return {};
}

export function resolveStats(mods: readonly string[], pool: ModPool): Stats {
  // TODO: gather ALL adds, then ALL muls, then out[k] = (BASE[k] + add) * mul
  // TODO: an unknown id is skipped in silence — never thrown on
  // TODO: clamps LAST: fireCooldown >= 0.05, radius 6..40, maxSpeed 50..2000, hpMax >= 10,
  // TODO:   bulletCount = clamp(round(...), 1, 8), drag 0..5
  void mods;
  void pool;
  void clamp;
  const keys = Object.keys(BASE) as StatKey[];
  void keys;
  return { ...BASE };
}
