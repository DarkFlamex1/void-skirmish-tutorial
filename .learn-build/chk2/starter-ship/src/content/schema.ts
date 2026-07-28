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

/** Derived from BASE, never hand-written: add a stat and the validator learns it for free. */
const STAT_KEYS = new Set(Object.keys(BASE));

const ID_RE = /^[a-z0-9_]+$/;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Content arrives as JSON — from a file today, from a mod folder tomorrow, possibly from a
 * peer. Validate it once, at the boundary, and everything downstream can be plain field access.
 * Every fault is collected, not just the first: fixing content one error per run is miserable.
 */
export function validateMods(raw: unknown): { ok: true; value: ModDef[] } | { ok: false; issues: Issue[] } {
  const issues: Issue[] = [];

  if (!Array.isArray(raw)) {
    return { ok: false, issues: [{ path: '', message: 'expected an array of modifiers' }] };
  }

  const out: ModDef[] = [];

  raw.forEach((entry, i) => {
    const at = `[${i}]`;
    if (!isRecord(entry)) {
      issues.push({ path: at, message: 'expected an object' });
      return;
    }

    const { id, name, desc, maxStacks, stats } = entry;

    if (typeof id !== 'string' || !ID_RE.test(id)) {
      issues.push({ path: `${at}.id`, message: 'expected lower-case letters, digits and underscores' });
    }
    if (typeof name !== 'string' || name.length < 1 || name.length > 24) {
      issues.push({ path: `${at}.name`, message: 'expected 1 to 24 characters' });
    }
    if (typeof desc !== 'string' || desc.length < 1 || desc.length > 80) {
      issues.push({ path: `${at}.desc`, message: 'expected 1 to 80 characters' });
    }
    if (typeof maxStacks !== 'number' || !Number.isInteger(maxStacks) || maxStacks < 1 || maxStacks > 5) {
      issues.push({ path: `${at}.maxStacks`, message: 'expected an integer from 1 to 5' });
    }

    if (!isRecord(stats)) {
      issues.push({ path: `${at}.stats`, message: 'expected an object of stat effects' });
    } else {
      const keys = Object.keys(stats);
      if (keys.length === 0) {
        issues.push({ path: `${at}.stats`, message: 'a modifier that changes nothing is a mistake' });
      }
      for (const key of keys) {
        const where = `${at}.stats.${key}`;
        if (!STAT_KEYS.has(key)) {
          issues.push({ path: where, message: `unknown stat "${key}"` });
          continue;
        }
        const effect = stats[key];
        if (!isRecord(effect)) {
          issues.push({ path: where, message: 'expected an object with add and/or mul' });
          continue;
        }
        const add = effect.add;
        const mul = effect.mul;
        if (add === undefined && mul === undefined) {
          issues.push({ path: where, message: 'expected add or mul' });
        }
        if (add !== undefined && typeof add !== 'number') {
          issues.push({ path: `${where}.add`, message: 'expected a number' });
        }
        if (mul !== undefined && (typeof mul !== 'number' || mul <= 0)) {
          issues.push({ path: `${where}.mul`, message: 'expected a number greater than 0' });
        }
      }
    }
  });

  if (issues.length > 0) return { ok: false, issues };
  for (const entry of raw) out.push(entry as ModDef);
  return { ok: true, value: out };
}
