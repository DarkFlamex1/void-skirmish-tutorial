# Simulation — `src/sim/step.ts`

252 lines, the whole rules engine. Pure: no DOM, no network, no `Math.random`, no time source.
Everything is driven by `(World, inputs, dt)`.

## Public surface

| Export | Who calls it |
| --- | --- |
| `createWorld(players, pool)` | `host.ts` (`beginRound`, `toLobby`), dev sandbox |
| `stepWorld(w, inputs, dt)` | **`host.ts` only**, and the dev sandbox |
| `stepShip(s, k, st, dt)` | `host.ts` via `stepWorld`, **and `client.ts` for prediction** |

`tryFire`, `stepBullets`, `collide`, `nearestEnemy`, `radiusOf` are module-private.

## The split that makes prediction safe

`stepShip` is ship kinematics only and **deliberately never touches `World.bullets`**. Firing
lives in `tryFire`, which is private and reachable only from `stepWorld`.

```mermaid
graph LR
  host[host.ts] --> stepWorld
  stepWorld --> stepShip
  stepWorld --> tryFire
  stepWorld --> stepBullets
  stepWorld --> collide
  peer[client.ts] --> stepShip
```

That is the only reason a peer can replay its own inputs through the host's real function without
spawning ghost bullets the host never authorised. Pinned by
`sim/step.test.ts › 'never appends bullets, even with fire held — firing is stepWorld-only'`.

## `stepShip` — order is the contract

```ts
export function stepShip(s: Ship, k: Input, st: Stats, dt: number): void {
  s.k = k;
  if (s.hp <= 0) { s.cool = 0; return; }

  s.rot += (((k & IN_RIGHT) !== 0 ? 1 : 0) - ((k & IN_LEFT) !== 0 ? 1 : 0)) * st.turnRate * dt;

  if ((k & IN_THRUST) !== 0) {
    s.vx += Math.cos(s.rot) * st.thrust * dt;
    s.vy += Math.sin(s.rot) * st.thrust * dt;
  }

  const d = 1 - st.drag * dt;   // v *= 1 - drag*dt
  s.vx *= d; s.vy *= d;
  // …maxSpeed clamp, integrate, wall bounce per axis, s.cool -= dt
}
```

1. Record `k` — even on a dead ship, so remote thrust flames stay correct.
2. Turn, then thrust: thrust uses the **post-turn** heading, so holding turn+thrust curves.
3. Drag, then speed clamp, then integrate.
4. Wall bounce: position clamped to `radius` **before** the velocity flip, **per axis**. A ship
   can therefore neither tunnel through a wall nor stick to one. Restitution `WALL_BOUNCE = 0.55`.
5. Cooldown decays last.

Dead ships freeze completely (`hp <= 0` → early return) but keep `k` and clear `cool`.

## `stepWorld` — the fixed order

```ts
export function stepWorld(w: World, inputs: ReadonlyMap<PlayerId, Input>, dt: number): void {
  for (const s of w.ships) stepShip(s, inputs.get(s.id) ?? 0, w.stats[s.id], dt);
  for (const s of w.ships) {
    if (s.hp > 0 && ((inputs.get(s.id) ?? 0) & IN_FIRE) !== 0) tryFire(w, s, w.stats[s.id]);
  }
  stepBullets(w, dt);
  collide(w);
  w.bullets = w.bullets.filter((b) => b.life > 0);   // one pass, no splice-during-iterate
  w.tick++;
}
```

Load-bearing details:

- **Two passes over ships.** All ships move, *then* all fire. A bullet therefore leaves the nose
  at the post-step position. `client.ts` mirrors this order exactly in its own `tick()`.
- A missing input is `0`, not "hold last". A silent peer coasts.
- Bullets are integrated on the very tick they spawn, which the peer's ghost ageing compensates
  for with a `+ 1` (see [prediction.md](prediction.md)).
- Ships **never collide with each other** — they pass through
  (`step.test.ts › 'does not collide ships with each other'`).

## `tryFire`

Gated on `s.cool > 0`. Spawns `st.bulletCount` bullets from the nose at
`radius + bulletRadius + 1`, fanned by `SPREAD_RAD × (i − (n−1)/2)` so the fan stays centred on
the nose. Two rules:

- **Bullets do not inherit ship velocity** — a fast ship can never outrun its own shots.
- Each bullet **copies the shooter's resolved stats now**, so behaviour is frozen at spawn.

## `stepBullets` — the four behaviours

```ts
for (const b of w.bullets) {
  b.life -= dt;
  if (b.stuck) continue;          // mines don't move, but they expire and still collide
  if (b.homing > 0) { /* turnToward(nearestEnemy) at b.homing * dt */ }
  b.x += b.vx * dt; b.y += b.vy * dt;
  // wall contact:
  //   bounces > 0  -> decrement, reflect at FULL speed (no restitution)
  //   stick > 0    -> clamp, zero velocity, life = b.stick, stuck = true
  //   else         -> life = 0
}
```

`nearestEnemy` is squared-distance, skipping dead ships and own team. Homing turns the velocity
vector while preserving speed.

## `collide`

Bullet-major loop, first hit wins, then `break`.

```ts
if (s.hp <= 0 || s.id === b.owner || s.team === b.team) continue;  // no friendly fire, ever
if (!overlaps(b.x, b.y, b.r, s.x, s.y, radiusOf(w, s.id))) continue;
s.hp = Math.max(0, s.hp - b.dmg);
if (b.explode > 0) { /* 50% dmg to other enemies inside b.explode */ }
b.life = 0;
```

- Ship radius comes from `w.stats[id]` via `radiusOf`, falling back to `BASE_STATS.radius` for a
  player with no stats entry (mid-round joiner).
- Splash excludes the direct victim and the shooter's own team — friendly fire is impossible
  including from explosions.
- `hp` never goes below 0.

## `createWorld`

```ts
const st = resolveStats(p.mods, pool);
stats[p.id] = st;
ships.push({
  id: p.id, team: p.team,
  x: p.team === 0 ? ARENA.w * 0.18 : ARENA.w * 0.82,
  y: (ARENA.h * (i + 1)) / (n + 1),
  vx: 0, vy: 0,
  rot: p.team === 0 ? 0 : Math.PI,
  hp: st.hpMax, cool: 0, k: 0,
});
```

Deterministic: team 0 at 18% width facing +X, team 1 at 82% facing −X, both spread evenly over
arena height by team size. Stats are resolved **once here** and frozen in `World.stats` for the
whole round — the sim never re-reads `Player.mods`.

`nextBulletId` restarts at 1 every round. That is why `client.ts` clears its snapshot buffer on
`resetRound()`: a stale frame would otherwise interpolate a fresh bullet from an unrelated dead
one with the same id.

## Connections out

| Direction | Link |
| --- | --- |
| in | `core/constants` (`ARENA`, `WALL_BOUNCE`, `SPREAD_RAD`, `BASE_STATS`), `core/math`, `core/types`, `core/stats`, `content/schema` (type), `game/match` (`Player` type) |
| out | `game/host.ts` (`stepWorld`, `createWorld`), `game/client.ts` (`stepShip`), `tools/main.ts` |
| never | `net/`, `render/`, DOM |
