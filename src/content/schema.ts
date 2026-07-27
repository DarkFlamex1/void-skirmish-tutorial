import * as z from 'zod';
import { BASE_STATS } from '../core/constants';
import type { StatKey } from '../core/constants';

/** Single source of truth for the stat vocabulary — derived, never hand-written. */
const STAT_KEYS = Object.keys(BASE_STATS) as StatKey[];
const IS_STAT_KEY: Record<string, true> = Object.fromEntries(STAT_KEYS.map((k) => [k, true]));

/** Keys of an unknown record that are not real stats. `[]` for anything not an object. */
const unknownStatKeys = (v: unknown): string[] =>
  typeof v === 'object' && v !== null ? Object.keys(v).filter((k) => !IS_STAT_KEY[k]) : [];

const Effect = z
  .object({ add: z.number().optional(), mul: z.number().positive().optional() })
  .refine((e) => e.add !== undefined || e.mul !== undefined, 'effect needs add or mul');

/**
 * `z.record(z.string(), Effect)` + a key refinement rather than `z.record(z.enum(STAT_KEYS), …)`:
 * in zod 4 an enum-keyed record demands *every* key be present, which would force all 16 stats
 * into every modifier. The refinement gives the same safety and a better error message.
 */
const Modifier = z.object({
  id: z.string().regex(/^[a-z0-9_]+$/),
  name: z.string().min(1).max(24),
  desc: z.string().min(1).max(80),
  maxStacks: z.number().int().min(1).max(5),
  stats: z
    .record(z.string(), Effect)
    .refine((s) => Object.keys(s).length > 0, 'needs at least one stat')
    .refine((s) => unknownStatKeys(s).length === 0, {
      error: (iss) => `unknown stat key: ${unknownStatKeys(iss.input).join(', ')}`,
    }),
});

const Document = z.array(Modifier);

export type ModifierDef = {
  id: string;
  name: string;
  desc: string;
  maxStacks: number;
  stats: Partial<Record<StatKey, { add?: number; mul?: number }>>;
};

export type ModifierPool = Record<string, ModifierDef>;

/** Validate a raw modifier array and index it by id. Throws on any content error. */
export function loadPool(raw: unknown): ModifierPool {
  const r = Document.safeParse(raw);
  if (!r.success) throw new Error(z.prettifyError(r.error));
  const pool: ModifierPool = {};
  for (const m of r.data) {
    if (Object.prototype.hasOwnProperty.call(pool, m.id)) {
      throw new Error(`duplicate modifier id: ${m.id}`);
    }
    pool[m.id] = m;
  }
  return pool;
}
