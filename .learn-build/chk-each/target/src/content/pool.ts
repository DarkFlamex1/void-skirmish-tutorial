import { BASE } from 'core/constants';
import type { StatKey, Stats } from 'core/constants';
import { clamp } from 'core/math';
import { validateMods } from 'content/schema';
import type { ModDef } from 'content/schema';

export type ModPool = Record<string, ModDef>;

export function loadPool(raw: unknown): ModPool {
  const parsed = validateMods(raw);
  if (!parsed.ok) {
    throw new Error(parsed.issues.map((i) => `${i.path}: ${i.message}`).join('\n'));
  }
  const pool: ModPool = {};
  for (const mod of parsed.value) {
    if (pool[mod.id] !== undefined) throw new Error(`duplicate modifier id "${mod.id}"`);
    pool[mod.id] = mod;
  }
  return pool;
}

/**
 * ALL adds, THEN all muls: `(base + add) * mul`. That ordering is not tidiness, it is a
 * correctness requirement — the host and every peer resolve stats independently from the same id
 * list and must land on identical numbers, so the result cannot depend on pick order.
 *
 * Unknown ids are skipped rather than thrown on: a peer running an older content file must still
 * be able to play, just without that modifier.
 */
export function resolveStats(mods: readonly string[], pool: ModPool): Stats {
  const keys = Object.keys(BASE) as StatKey[];
  const add: Record<string, number> = {};
  const mul: Record<string, number> = {};
  for (const k of keys) {
    add[k] = 0;
    mul[k] = 1;
  }

  for (const id of mods) {
    const mod = pool[id];
    if (mod === undefined) continue;
    for (const k of Object.keys(mod.stats) as StatKey[]) {
      const e = mod.stats[k];
      if (e === undefined) continue;
      if (e.add !== undefined) add[k] += e.add;
      if (e.mul !== undefined) mul[k] *= e.mul;
    }
  }

  const out: Record<string, number> = {};
  for (const k of keys) out[k] = (BASE[k] + add[k]) * mul[k];

  // Clamps last, so no stack of modifiers can produce an unplayable ship.
  out.fireCooldown = Math.max(0.05, out.fireCooldown);
  out.radius = clamp(out.radius, 6, 40);
  out.maxSpeed = clamp(out.maxSpeed, 50, 2000);
  out.hpMax = Math.max(10, out.hpMax);
  out.bulletCount = clamp(Math.round(out.bulletCount), 1, 8);
  out.drag = clamp(out.drag, 0, 5);

  return out as Stats;
}
