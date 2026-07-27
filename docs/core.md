# Core

`src/core/` is the leaf layer: no local imports beyond itself. Four files.

## `constants.ts` — every tuning number, and nowhere else

```ts
export const DT = 1 / 60;            // fixed sim step
export const SNAP_EVERY = 3;         // ticks between snapshots -> 20 Hz
export const ARENA = { w: 1600, h: 900 } as const;
export const INTERP_DELAY_MS = 110;  // how far in the past remote entities render
```

| Group | Constants |
| --- | --- |
| Timing | `DT` 1/60, `SNAP_EVERY` 3 (→20 Hz snapshots) |
| Arena | `ARENA` 1600×900, `WALL_BOUNCE` 0.55 (ship restitution) |
| Netcode | `INTERP_DELAY_MS` 110, `SNAP_BUFFER_MAX` 16 (≈800 ms), `CORRECTION_DECAY` 0.82, `HARD_SNAP_DIST` 120, `HISTORY_MAX` 120 |
| Match | `MAX_PLAYERS` 6, `ROUNDS` 5, `COUNTDOWN_MS` 3000, `ROUND_TIMEOUT_MS` 60000, `PICK_TIMEOUT_MS` 20000, `DRAW_PAUSE_MS` 2500, `OFFER_COUNT` 3 |
| Weapons | `SPREAD_RAD` 0.12 |
| Visual | `TEAM_COLOR` `[0x4da3ff, 0xff6b4d]` (blue, red) |

Two sizings are load-bearing and documented at the constant:

- `SNAP_BUFFER_MAX = 16` — the interpolation buffer must *bracket* `now - INTERP_DELAY_MS`, not
  merely hold the latest two frames. At 50 ms per snapshot, 16 is ~800 ms of history.
- `BASE_STATS.radius = 14` doubles as the renderer's scale reference: `scene.ts` tessellates the
  hull against 14 and scales by `stats[id].radius / BASE_STATS.radius`.

### `BASE_STATS` — the stat vocabulary

16 keys, all `number`, all folded the same way. `StatKey = keyof typeof BASE_STATS`, and
`Stats = Record<StatKey, number>`. Ship: `turnRate` 3.6, `thrust` 420, `maxSpeed` 600, `drag` 0.6,
`hpMax` 100, `radius` 14. Weapon: `fireCooldown` 0.35, `bulletSpeed` 700, `bulletRadius` 4,
`bulletDamage` 20 (5 hits to kill), `bulletLifetime` 1.5, `bulletCount` 1. Behaviour flags, each
inert at 0 and switched on by a modifier: `bulletBounces`, `explodeRadius`, `stickyDuration`,
`homing`.

That last group is why the sim has no weapon types — a "mine launcher" is
`stickyDuration > 0`, nothing more ([simulation.md](simulation.md)).

**Integrates with:** `content/schema.ts` derives its validation vocabulary from
`Object.keys(BASE_STATS)`, so adding a stat here immediately makes it a legal modifier target.

## `types.ts` — the data model

```ts
export const IN_THRUST = 1;
export const IN_LEFT = 2;
export const IN_RIGHT = 4;
export const IN_FIRE = 8;
export type Input = number; // bitmask
```

| Type | Notes |
| --- | --- |
| `PlayerId` | `0..5`; **the host is always 0** |
| `Team` | `0 \| 1` |
| `Input` | 4-bit mask; one number is the whole per-tick input packet |
| `Ship` | pose + `hp` + `cool` + `k` (last applied input) |
| `Bullet` | pose + a *copy* of the shooter's behaviour stats |
| `World` | `tick`, `ships`, `bullets`, `nextBulletId`, `stats` |
| `WorldView` | `{ ships: readonly Ship[]; bullets: readonly Bullet[] }` — what the renderer sees |

Three field choices matter:

- `Ship.k` is snapshotted and sent on the wire purely so peers can draw thrust flames
  (`scene.ts` checks `s.k & IN_THRUST`).
- `Bullet` carries `dmg`/`bounces`/`explode`/`stick`/`homing` per-instance, copied at spawn. A
  bullet therefore never looks its owner up again and outlives modifier changes.
- `World.stats` is resolved **once per round** in `createWorld`, not per tick.

## `math.ts` — five helpers

`clamp`, `lerp`, `angleDelta` (shortest signed delta, `(-PI, PI]`), `lerpAngle`, `turnToward`,
`overlaps` (squared-distance circle test, no `sqrt`).

`angleDelta` is used in two unrelated places for the same reason — never interpolate or correct
rotation the long way round: `lerpAngle` in the peer's remote interpolation, and the raw
`angleDelta` in its own-ship correction (`offRot += angleDelta(pred.rot, beforeRot)`).
`turnToward` is the homing-bullet turn limiter.

## `stats.ts` — modifier folding

One exported function. **All adds, then all muls**, so the result is independent of pick order:

```ts
export function resolveStats(mods: readonly string[], pool: ModifierPool): Stats {
  const add: Record<string, number> = {};
  const mul: Record<string, number> = {};
  for (const id of mods) {
    const m = pool[id];
    if (!m) continue;              // unknown id: ignore, never throw in the sim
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
```

Order independence is a **networking** requirement, not neatness: the host and every peer fold
the same id list independently and must land on identical numbers, because stats are never sent.
`heavy_rounds ×2 + scattershot` = `(20+10+10) × 0.7 = 28` from either direction
(`core/stats.test.ts`).

The clamps and the `if (!m) continue` mean hostile or stale content degrades rather than throws.
`resolveStats` is called from four places: `createWorld` (sim), `commit` (host render stats),
the `match` handler (peer render stats), and the dev tool.
