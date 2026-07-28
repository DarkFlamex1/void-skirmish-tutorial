import { BASE } from 'core/constants';
import type { StatKey } from 'core/constants';

export type Effect = { add?: number; mul?: number };

export type ModDef = {
  id: string;
  name: string;
  desc: string;
  maxStacks: number;
  stats: Partial<Record<StatKey, Effect>>;
};

export type Issue = { path: string; message: string };

/** Derived from BASE, never a hand-written list. */
const STAT_KEYS = new Set(Object.keys(BASE));

export function validateMods(raw: unknown): { ok: true; value: ModDef[] } | { ok: false; issues: Issue[] } {
  const issues: Issue[] = [];
  // TODO: the top level must be an array; if it is not, one issue with path ''
  // TODO: per entry, check id /^[a-z0-9_]+$/, name 1..24, desc 1..80, maxStacks an int 1..5
  // TODO: `stats` must be a non-empty object, every key must be in STAT_KEYS,
  // TODO:   every effect needs add or mul, and mul must be > 0
  // TODO: paths look like [2].stats.thrst — and collect EVERY fault, not just the first
  void raw;
  void STAT_KEYS;
  return { ok: false, issues };
}
