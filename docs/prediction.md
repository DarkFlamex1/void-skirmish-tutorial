# Peer netcode — prediction, reconciliation, interpolation

All in `src/game/client.ts`. A peer **never simulates the world**; it only predicts its own ship
and draws everything else from snapshots.

## Two timelines in one frame

```mermaid
graph LR
  subgraph now
    own[your ship: pred<br/>+ your bullets<br/>+ ghost shots]
  end
  subgraph past["now - 110 ms"]
    rem[remote ships<br/>remote bullets]
  end
```

| Entity | Timeline | Source |
| --- | --- | --- |
| Your ship | now | `pred` = last snapshot + replay of unacked inputs |
| Your bullets | now | newest snapshot, advanced `history.length` ticks |
| Your unacked shots | now | `ghosts[]`, cosmetic only |
| Remote ships | `now − INTERP_DELAY_MS` | lerp between the bracketing snapshot pair |
| Remote bullets | `now − INTERP_DELAY_MS` | same bracket, so a shot and the ship it hits stay consistent |

## Prediction — `tick()`

Runs at 60 Hz from the main loop. Only while `Playing`, with a live predicted ship:

```ts
function tick(): void {
  if (state.phase !== Phase.Playing || !pred || pred.hp <= 0) return;
  const k = readInput();
  const s = ++seq;
  history.push({ seq: s, k });
  if (history.length > HISTORY_MAX) history.shift();
  net.toHost({ t: 'input', seq: s, k });
  // The *same* function the host runs, which is why prediction is exact.
  const st = statsFor(session.id);
  stepShip(pred, k, st, DT);
  // Host order: every ship steps, then the fire pass runs against the stepped position.
  fireCool = Math.max(0, fireCool - DT);
  if ((k & IN_FIRE) !== 0 && fireCool <= 0) {
    fireCool = st.fireCooldown;
    fire(pred, st, s);
  }
}
```

Send, then step. `stepShip` is imported from `sim/step.ts` — not a reimplementation — and the
step/fire ordering mirrors `stepWorld`'s two passes exactly.

`fireCool` is a separate variable and **must not** live on `pred.cool`: the snapshot replay in
`onSnap` re-runs `stepShip` over unacked inputs, which would decrement the same cooldown twice and
let the ghost fire faster than the host does.

## Reconciliation — `onSnap()`

```ts
function onSnap(s: Snap): void {
  if (s.tick <= lastTick) return;           // unordered channel: ignore anything stale
  lastTick = s.tick;
  const fresh = frameOf(s);
  frames.push(fresh);
  if (frames.length > SNAP_BUFFER_MAX) frames.shift();

  const mine = fresh.ships.get(session.id);
  if (!mine) return;                        // spectating (joined mid-round): nothing to predict

  const had = pred !== null;
  const beforeX = pred ? pred.x : 0; /* …beforeY, beforeRot… */

  if (!pred) pred = blankShip();
  // copy the authoritative tuple into pred (x, y, vx, vy, rot, hp, k, id, team)

  // Replay exactly the inputs the host has not consumed yet. Because the replay starts
  // from authoritative state, prediction has no accumulating drift.
  const acked = s.ack[session.id] ?? 0;
  while (history.length > 0 && history[0].seq <= acked) history.shift();
  const st = statsFor(session.id);
  for (const h of history) stepShip(pred, h.k, st, DT);

  if (!had) return;                         // first snapshot of a round: nothing to smooth away
  offX += beforeX - pred.x;
  offY += beforeY - pred.y;
  offRot += angleDelta(pred.rot, beforeRot);
  if (Math.hypot(offX, offY) > HARD_SNAP_DIST) { offX = 0; offY = 0; offRot = 0; }
}
```

Four steps: **gate stale → re-seed from authority → drop acked history → replay the rest.**

Because every reseed starts from authoritative state, error cannot accumulate
(`sim/predict.test.ts › 'prediction does not drift when the peer keeps replaying from each new
snapshot'`).

### Error smoothing

The correction is applied to the **camera, not the state**. `pred` jumps to truth immediately;
the visual delta is stashed in `offX/offY/offRot` and decayed once per rendered frame in `view()`:

```ts
offX *= CORRECTION_DECAY;   // 0.82 -> ~99% gone in 25 frames
```

Above `HARD_SNAP_DIST = 120` px the offset is discarded outright — smoothing a large error would
slide the ship across the arena, so it snaps instead.

## Interpolation — `view()`

Called once per rendered frame. Picks the pair of snapshots that **bracket** `renderAt`:

```ts
const now = performance.now();
const renderAt = now - INTERP_DELAY_MS;

// Drop everything strictly older than the frame we interpolate *from*, keeping the
// newest two so a starved buffer still has something to hold on.
while (frames.length > 2 && frames[1].recvAt <= renderAt) frames.shift();

let i = -1;
for (let j = 0; j < frames.length; j++) {
  if (frames[j].recvAt <= renderAt) i = j;
  else break;
}
const a = frames[i < 0 ? 0 : i];
const b = frames[i < 0 ? 0 : Math.min(i + 1, frames.length - 1)];
const span = b.recvAt - a.recvAt;
const t = span > 0 ? clamp((renderAt - a.recvAt) / span, 0, 1) : 1;
```

Three regimes, no extrapolation ever:

| Situation | Behaviour |
| --- | --- |
| Bracketed | `lerp(a, b, t)` per entity; `lerpAngle` for rotation |
| Behind the buffer (just reset) | `a = b = frames[0]` → render the oldest verbatim |
| Ahead of it (stream stalled) | `a = b = newest` → **hold**; extrapolating would overshoot and snap back |

**Why the buffer must be deep.** With only the newest two snapshots, `now − 110 ms` always falls
before the older of the pair — the second-newest is only ~50 ms old — so `t` clamps to 0 every
frame and remote entities step at 20 Hz instead of interpolating. Hence `SNAP_BUFFER_MAX = 16`
(≈800 ms). Pinned by `client.test.ts › 'advances on every frame, not once per snapshot'`.

Entity matching is by id through the per-frame `Map`s built in `frameOf` (`ships: Map<PlayerId,
Ship>`, `bullets: Map<number, Bullet>`), decoded once on arrival rather than once per frame.

## Bullets — three cases in one loop

### 1. Remote bullets: rewind newborns

A bullet present in `b` but not in `a` was born inside the bracket. Pinning it to `c` froze every
new bullet at the muzzle for a full snapshot interval (measured: 3 frames) and then jumped it ~35
units. Bullets fly at constant velocity, so rewinding to the render instant is exact:

```ts
const back = (b.recvAt - renderAt) / 1000;
o.x = c.x - c.vx * back;
o.y = c.y - c.vy * back;
```

### 2. Your own authoritative bullets: advance in *ticks*

They must sit on the same timeline as `pred`, which is "last authoritative state + `history.length`
unacked inputs". So the bullet advances by exactly that many ticks:

```ts
const ahead = history.length * DT;
// Clamped so a ricochet that turned inside the window cannot be drawn through a wall.
o.x = clamp(c.x + c.vx * ahead, c.r, ARENA.w - c.r);
```

> Using wall time since `recvAt` instead is wrong and was measured to be: it ignores the downstream
> latency baked into the snapshot, so under `?lag=120` the authoritative bullet rendered ~120 ms
> behind the ghost and the hand-off jumped 70 units backwards.

### 3. Ghost shots: the pre-ack window

`fire()` mirrors the host's private `tryFire` exactly — same cooldown gate, same nose offset, same
spread — so the shot leaves the muzzle on the frame you press fire instead of
`RTT + snapshot + INTERP_DELAY_MS` later (**measured at 131 ms on loopback before this**).

```ts
type Ghost = { seq: number; x: number; y: number; vx: number; vy: number; r: number };

const acked = newest.ack[session.id] ?? 0;
while (ghosts.length > 0 && ghosts[0].seq <= acked) ghosts.shift();
for (const g of ghosts) {
  const age = (seq - g.seq + 1) * DT;   // +1 matches stepWorld, which integrates on the spawn tick
  // …position = g + v * age, clamped to the arena
}
```

Ghosts are aged in **ticks, not wall time**, so they share the timeline with `pred` and with the
authoritative bullet that replaces them. Purely cosmetic: they never touch the simulation and deal
no damage. `ack >= seq` is the hand-off — the ghost disappears on the same frame the real bullet
appears (`client.test.ts › 'hands over to the authoritative bullet with no jump and no double
image'`).

## Round reset

```ts
function resetRound(): void {
  frames.length = 0; lastTick = -1; pred = null; history.length = 0;
  offX = 0; offY = 0; offRot = 0; ghosts.length = 0; fireCool = 0;
}
```

Fired on the `Lobby`/`MatchEnd`/entering-`Countdown` transitions in the `match` handler.
`createWorld` restarts `nextBulletId` at 1 every round, so a stale buffer would interpolate a fresh
bullet from an unrelated dead one carrying the same id.

## Allocation discipline

`view()` runs every rendered frame and allocates nothing: `poolShips`/`poolBullets` only grow,
`outShips`/`outBullets` are re-lengthed, and `outView` is a single reused object. `decodeSnap` is
the one allocating path and it runs 20 times a second, not 60.

## Constant → symptom map

| Constant | Too low | Too high |
| --- | --- | --- |
| `INTERP_DELAY_MS` 110 | remote entities stutter/hold on jitter | remotes visibly lag your shots |
| `SNAP_BUFFER_MAX` 16 | remotes step at 20 Hz | stale frames survive a stall |
| `CORRECTION_DECAY` 0.82 | correction pops | ship swims toward truth |
| `HARD_SNAP_DIST` 120 | frequent teleports | long visible desync slide |
| `HISTORY_MAX` 120 | under-replay after a 2 s hiccup | unbounded replay cost |
