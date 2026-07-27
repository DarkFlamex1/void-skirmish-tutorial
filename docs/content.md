# Content — the modifier pipeline

Data-driven progression: 13 modifiers in JSON, validated at import, folded into `Stats`.
No modifier has code behind it.

## Pipeline

```mermaid
graph LR
  json[content/modifiers.json] -->|?raw + JSON.parse| pool[content/pool.ts<br/>POOL]
  pool -->|loadPool: zod| schema[content/schema.ts]
  pool --> offers[match.ts makeOffers]
  pool --> resolve[core/stats.ts resolveStats]
  resolve --> world[sim createWorld<br/>World.stats]
  resolve --> render[Session.stats<br/>radius + hpMax]
  pool --> hudcards[render/hud.ts offerCards<br/>name + desc]
  pool --> tool[tools/main.ts]
```

## `pool.ts` — load once, at module scope

```ts
import raw from './modifiers.json?raw';
import { loadPool } from './schema';

export const POOL = loadPool(JSON.parse(raw));
```

`?raw` text rather than a JSON module import, so `tsconfig` needs no `resolveJsonModule`.
This throws at startup on invalid content — deliberate: broken content must never reach a match.

## `schema.ts` — validation, derived from `BASE_STATS`

The stat vocabulary is not hand-written; it is read off the constants:

```ts
const STAT_KEYS = Object.keys(BASE_STATS) as StatKey[];
const IS_STAT_KEY: Record<string, true> = Object.fromEntries(STAT_KEYS.map((k) => [k, true]));
```

Rules enforced per modifier:

| Field | Rule |
| --- | --- |
| `id` | `/^[a-z0-9_]+$/`, unique across the document (checked in `loadPool`) |
| `name` | 1–24 chars (fits the HUD card) |
| `desc` | 1–80 chars |
| `maxStacks` | int 1–5 |
| `stats` | ≥1 entry; every key must be a real `StatKey`; each effect needs `add` or `mul`; `mul` must be positive |

Two design notes:

- Effects are validated as `z.record(z.string(), Effect)` plus a key refinement, **not**
  `z.record(z.enum(STAT_KEYS), …)` — in zod 4 an enum-keyed record demands every key be present,
  which would force all 16 stats into every modifier. The refinement also names the offending key:
  `` `unknown stat key: ${…}` ``.
- `loadPool` throws `z.prettifyError(r.error)`, i.e. a human-readable report. `tools.html` renders
  that string verbatim instead of crashing.

## The 13 shipped modifiers

Every one is a pure stat delta. Nine are tradeoffs.

| id | Effect | max |
| --- | --- | --- |
| `engine_boost` | `thrust ×1.3` | 3 |
| `nimble` | `turnRate ×1.3` | 3 |
| `overdrive` | `maxSpeed ×1.25`, `drag ×1.2` | 2 |
| `rapid_fire` | `fireCooldown ×0.7` | 3 |
| `heavy_rounds` | `bulletDamage +10`, `bulletSpeed ×0.85` | 3 |
| `big_rounds` | `bulletRadius ×1.8` | 2 |
| `scattershot` | `bulletCount +1`, `bulletDamage ×0.7` | 2 |
| `ricochet` | `bulletBounces +2` | 2 |
| `sticky_mines` | `stickyDuration +4` | 1 |
| `warhead` | `explodeRadius +70` | 2 |
| `seeker` | `homing +2.5` | 2 |
| `long_shot` | `bulletLifetime ×1.5`, `bulletSpeed ×1.15` | 2 |
| `reinforced` | `hpMax +40`, `thrust ×0.9`, `radius ×1.1` | 2 |

The last four behaviour stats cross zero and switch on a sim branch that is otherwise dead:
`stepBullets` checks `b.bounces > 0`, `b.stick > 0`, `b.homing > 0`; `collide` checks
`b.explode > 0`. Adding a behaviour means adding a stat and a branch, not a weapon class.

## How offers are drawn

`makeOffers` (`game/match.ts`) filters the pool against what a player already holds, shuffles
(Fisher–Yates), and slices:

```ts
export function makeOffers(p: Player, pool: ModifierPool, count: number): string[] {
  const eligible: string[] = [];
  for (const id of Object.keys(pool)) {
    let held = 0;
    for (const m of p.mods) if (m === id) held++;
    if (held < pool[id].maxStacks) eligible.push(id);
  }
  // …shuffle…
  return eligible.slice(0, count);
}
```

Host-only. The result is stored in `MatchState.offers[pid]` and broadcast, so a peer never rolls
its own choices. `Player.mods` is a **multiset of ids** (`['rapid_fire','rapid_fire']`), which is
what makes stacking work with no extra bookkeeping.

## Dev tool — `tools.html` → `src/tools/main.ts`

Four sections, all fed by the same `POOL`:

1. **Validation** — runs `loadPool` in a `try/catch` and prints the zod report. On failure the
   rest of the page is not rendered.
2. **Table** — every modifier at every stack count, `base → resolved` with a signed %.
3. **Build inspector** — stack counters per id → `resolveStats` → all 16 stats plus three derived
   figures: `dps = bulletDamage * bulletCount / fireCooldown`,
   `terminal = min(thrust / drag, maxSpeed)`, `ttk = hpMax / dps`.
4. **Sandbox** — the real loop with no network: `createWorld` + `stepWorld` + `readInput` +
   `present`, ~30 lines, dummy target respawned each frame.

That sandbox is also a structural assertion. It is short *because* `sim/`, `render/` and `input`
are role-agnostic; if it ever needs more code, something above has grown a hidden dependency on
the network layer.

## Adding a modifier

1. Append the object to `src/content/modifiers.json`.
2. If it needs a new stat: add the key to `BASE_STATS`, and a branch in `sim/step.ts` if it is
   behavioural (`schema.ts` picks the key up automatically).
3. Check the row and the build in `tools.html`.
4. `src/content/content.test.ts` asserts the pool size (13) — update it.
