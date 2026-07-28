# 25. Validate, don't trust

Modifiers are JSON — an id, a name, a description, a stack cap, and a bag of stat effects. No
modifier has code behind it. This lesson builds the gate that JSON must pass before anything reads a
field off it, and it collects every fault in one run rather than stopping at the first. Content is
data, never code, because the host and every peer must resolve identical numbers from an identical
list of ids, and a list of ids is the only thing small enough to put on the wire.

## What you're building

```ts
export type Effect = { add?: number; mul?: number };

export type ModDef = {
  id: string;
  name: string;
  desc: string;
  maxStacks: number;
  stats: Partial<Record<StatKey, Effect>>;
};

export type Issue = { path: string; message: string };

export function validateMods(raw: unknown): { ok: true; value: ModDef[] } | { ok: false; issues: Issue[] };
```

1. The top level must be an array. If it is not, return exactly one issue with `path: ''` and stop —
   there is nothing to walk.
2. Each entry must be an object. `id` matches `/^[a-z0-9_]+$/`, `name` is 1 to 24 characters, `desc`
   is 1 to 80, and `maxStacks` is an integer from 1 to 5.
3. `stats` must be an object with at least one key. A modifier that changes nothing is a mistake,
   not a no-op.
4. Every key of `stats` must appear in `Object.keys(BASE)`. That set is derived from the constants,
   never hand-written.
5. Every effect needs `add` or `mul`. `add` must be a number; `mul` must be a number greater than 0,
   because `mul: 0` erases a stat and `mul: -1` inverts it.
6. Collect every fault. `Issue.path` is a JSON-ish pointer built from the index down —
   `[2].stats.thrst`, `[0].name`, `''` for the root itself.
7. Return `{ ok: true, value }` only when `issues` is empty. The parsed array is the input array,
   now safe to read as `ModDef[]`.

## Background

### The boundary is one function

The parameter is `raw: unknown`, and that is the point. Content arrives as text — from a file today,
from a mod folder tomorrow, possibly from a peer. Somewhere it stops being `unknown` and becomes
`ModDef[]`, and that transition belongs in exactly one place. After `validateMods` returns `ok`,
`loadPool`, `resolveStats` and the HUD card all do plain field access with no defensive checks.

Reading a field off `unknown` needs one narrowing predicate, and you need it twice — once for the
entry, once for each effect. Both `typeof null` and `typeof []` are `'object'`, so "is a record" has
to exclude both.

### The stat vocabulary is derived

`const STAT_KEYS = new Set(Object.keys(BASE));` — 12 keys today. Add a 13th to `core/constants.ts`
and this validator accepts it with no edit here, because the constants file is already the single
source of truth for the stat vocabulary. A hand-written `['thrust', 'turnRate', …]` array is a
second source of truth, and it goes stale the first time someone adds a stat: content that names a
real stat gets rejected, and the error message points at the content rather than at the list.

### Collect, do not bail

Every check pushes onto `issues` and keeps going. Only the root array check returns early, because a
non-array has no entries to inspect. Fixing content one error per run is miserable: a file with six
typos takes six edits and six runs to clear if the validator stops at the first, and the test named
`collects every fault, not just the first` feeds one entry with both a bad `id` and an empty `name`
and demands two issues.

There is exactly one skip inside the loop. Once a key is not a stat, checking its effect for `add` or
`mul` reports on a field nobody will keep — so the unknown-key branch records its issue and moves on.
That is why the unknown-stat test expects one issue, not two.

### Where this sits in the pipeline

```mermaid
graph LR
  json["modifiers.json<br/>unknown"] -->|validateMods| gate{"ok?"}
  gate -->|"false"| issues["Issue[]<br/>every fault, with a path"]
  gate -->|"true"| defs["ModDef[]"]
  defs -->|loadPool| pool["ModPool<br/>id -&gt; ModDef"]
  ids["picked ids<br/>readonly string[]"] --> resolve["resolveStats"]
  pool --> resolve
  resolve --> stats["Stats<br/>12 numbers"]
  stats --> world["World.stats"]
```

Ids flow left to right; numbers only ever come out of the right-hand end. The next lesson builds
`loadPool` and `resolveStats`.

### The same schema, with a library

The shipped game validates the same document with zod 4. This is `src/content/schema.ts`, verbatim:

```ts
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
```

Three things to read out of it. The key set is derived there too, off `BASE_STATS`. The effects are
a `z.record(z.string(), Effect)` plus a key refinement rather than `z.record(z.enum(STAT_KEYS), …)`,
because in zod 4 an enum-keyed record demands *every* key be present — that would force all 12 keys
of `BASE` into every modifier, 16 in the shipped game's larger stat block, and a modifier that
touches one stat would have to spell out the eleven it does not. And `loadPool` there reports with
`z.prettifyError(r.error)`: zod also collects the whole document's faults rather than throwing on
the first, which is the behaviour your `issues` array reproduces by hand.

Hand-rolling it here is deliberate. The zod schema above is 31 lines plus a dependency; the
`validateMods` you are about to write is around 68, and it makes the two ideas that matter explicit —
a derived vocabulary and a collected error list. A schema library stops being magic once you have
written that loop yourself.

### API reference

| Symbol | Purpose | Reference |
| --- | --- | --- |
| `Array.isArray` | the only reliable array test; `typeof []` is `'object'` | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/isArray) |
| `Object.keys` | the stat vocabulary, read off `BASE` | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Object/keys) |
| `Set.prototype.has` | O(1) membership for the 12 stat names | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Set/has) |
| `Number.isInteger` | `maxStacks` must be an integer, not `2.5` | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Number/isInteger) |
| `RegExp.prototype.test` | the `id` shape check | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/RegExp/test) |
| `Array.prototype.forEach` | index and entry together, so a path can name `[2]` | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/forEach) |
| `JSON.parse` | how the document becomes `unknown` in the first place | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/parse) |

## Your turn

```exercise id=content-schema path=content/schema.ts env=worker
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
```

```test for=content-schema
import { describe, expect, it } from 'vitest';
import { validateMods } from 'content/schema';

const good = [
  { id: 'heavy_rounds', name: 'Heavy rounds', desc: 'Slower, harder.', maxStacks: 3, stats: { bulletDamage: { add: 10 }, bulletSpeed: { mul: 0.8 } } },
];

describe('validateMods', () => {
  it('accepts a well-formed document and hands back the parsed array', () => {
    const r = validateMods(good);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toHaveLength(1);
      expect(r.value[0].id).toBe('heavy_rounds');
    }
  });

  it('rejects anything that is not an array, at the root', () => {
    const r = validateMods({ heavy_rounds: {} });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.issues).toHaveLength(1);
      expect(r.issues[0].path).toBe('');
    }
  });

  it('names an unknown stat key in the message', () => {
    const r = validateMods([{ ...good[0], stats: { thrst: { add: 1 } } }]);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.issues).toHaveLength(1);
      expect(r.issues[0].message).toContain('thrst');
      expect(r.issues[0].path).toBe('[0].stats.thrst');
    }
  });

  it('rejects a modifier that changes nothing', () => {
    const r = validateMods([{ ...good[0], stats: {} }]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues).toHaveLength(1);
  });

  it('rejects an effect with neither add nor mul', () => {
    const r = validateMods([{ ...good[0], stats: { thrust: {} } }]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].message).toContain('add or mul');
  });

  it('rejects a multiplier of zero, which would erase the stat', () => {
    const r = validateMods([{ ...good[0], stats: { thrust: { mul: 0 } } }]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues).toHaveLength(1);
  });

  it('rejects more stacks than the UI can show', () => {
    const r = validateMods([{ ...good[0], maxStacks: 6 }]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues).toHaveLength(1);
  });

  it('collects every fault, not just the first', () => {
    const r = validateMods([{ id: 'Bad Id', name: '', desc: 'ok', maxStacks: 3, stats: { thrust: { add: 1 } } }]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues).toHaveLength(2);
  });
});
```

```hint for=content-schema
A validator that returns on the first fault can only ever report one fault — so make every check push onto a list and let the walk finish, and give yourself one narrowing predicate for "non-null object, not an array" before you read any field off `unknown`.
```

```hint for=content-schema
`Array.isArray` at the root, `Number.isInteger` for `maxStacks`, `/^[a-z0-9_]+$/.test(id)` for the id, and `STAT_KEYS.has(key)` for each stat name; build the path as you descend — `[i]`, then `[i].stats`, then `[i].stats.<key>`.
```

```hint for=content-schema
The unknown-key branch pushes its issue at the path it already built for that key and then `continue`s — that one `continue` is what keeps this test at exactly one issue instead of also complaining that the unknown key's effect has no `add` or `mul`.
```

## Why this shape

Validation is a boundary, not a habit. It runs once per document, and nothing downstream repeats it:
`Ship.tryFire` reads `w.stats.bulletCount` and trusts it, because a number that reached
`World.stats` came through this function. The shipped game makes that literal, with
`export const POOL = loadPool(JSON.parse(raw))` at module scope: broken content throws at startup
and can never reach a match.

The networking reason is what fixes the shape. A build travels as ids: `['heavy_rounds',
'heavy_rounds']` is a couple of dozen bytes, and the receiver resolves it against its own copy of the
content file. That only works if both machines agree on what a valid modifier *is* — same key set,
same bounds, same rejections. Derive the key set from `BASE` on both sides and they cannot drift
apart; hand-write it on one side and a peer will accept a modifier the host refuses, resolve a stat
the host never applied, and diverge one tick later with nothing in the logs to say why.

`mul: 0` is rejected for the same reason a wall clamp exists. Content is the one input to the
simulation that a player can edit, and `bulletSpeed: { mul: 0 }` is a bullet that never leaves the
muzzle. The next lesson clamps the survivors; this one refuses the ones that have no defensible
meaning at all.

The shipped pipeline — 13 modifiers, the zod schema, and the dev tool that renders the validation
report instead of crashing — is written up in [Content](../docs/#/content).
