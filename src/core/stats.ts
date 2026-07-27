import { BASE_STATS } from './constants';
import type { StatKey, Stats } from './constants';
import { clamp } from './math';
import type { ModifierPool } from '../content/schema';

/**
 * Fold a list of modifier ids into a concrete stat block.
 *
 * Fold order is fixed — **all adds, then all muls** — so the result is independent of pick
 * order. That is required for correctness, not neatness: the host and every peer resolve
 * stats independently from the same id list and must agree exactly.
 */
export function resolveStats(mods: readonly string[], pool: ModifierPool): Stats {
  const add: Record<string, number> = {};
  const mul: Record<string, number> = {};
  for (const id of mods) {
    const m = pool[id];
    if (!m) continue; // unknown id: ignore, never throw in the sim
    for (const [k, e] of Object.entries(m.stats)) {
      if (!e) continue;
      add[k] = (add[k] ?? 0) + (e.add ?? 0);
      mul[k] = (mul[k] ?? 1) * (e.mul ?? 1);
    }
  }

  const out: Stats = { ...BASE_STATS };
  for (const k of Object.keys(BASE_STATS) as StatKey[]) {
    out[k] = (BASE_STATS[k] + (add[k] ?? 0)) * (mul[k] ?? 1);
  }

  // guards so bad content can never break the sim
  out.fireCooldown = Math.max(0.05, out.fireCooldown);
  out.radius = clamp(out.radius, 6, 40);
  out.maxSpeed = clamp(out.maxSpeed, 50, 2000);
  out.hpMax = Math.max(10, out.hpMax);
  out.bulletCount = clamp(Math.round(out.bulletCount), 1, 8);
  out.bulletBounces = Math.max(0, Math.round(out.bulletBounces));
  out.drag = clamp(out.drag, 0, 5);
  return out;
}
