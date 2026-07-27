# Sessions — the two roles and the loop

`Session` is the seam between the network and everything else. Two implementations, one interface,
declared in `src/game/host.ts` (see [architecture.md](architecture.md) for the type).

| | Host (`host.ts`, 308 lines) | Peer (`client.ts`, 418 lines) |
| --- | --- | --- |
| `id` | `0`, always | `-1` until the first `match` sets it from `you` |
| Owns | `World`, `MatchState`, phase clock | nothing authoritative |
| `tick()` | `stepWorld` + phase machine + snapshot pump | send input, `stepShip` on own ship only |
| `view()` | `world` directly — zero latency | reconstructed from snapshots (two timelines) |
| `stats()` | re-resolved in `commit()` from the roster | re-resolved on every `match` |
| Optional members | `start`, `flipTeam`, `toLobby` | `hostGone` |

## The loop — `src/main.ts`

One fixed-step accumulator drives both roles. Pixi's ticker provides the wall clock; Pixi does not
drive the simulation (`autoStart: false`).

```ts
const STEP_MS = DT * 1000;
const MAX_STEPS = 8;

scene.app.ticker.add((ticker) => {
  const s = session;
  if (!s) return;
  acc += ticker.deltaMS;              // v8: the callback receives the Ticker, not a delta number
  let steps = 0;
  while (acc >= STEP_MS && steps < MAX_STEPS) {
    s.tick();
    acc -= STEP_MS;
    steps++;
  }
  if (steps === MAX_STEPS) acc = 0;   // genuinely can't keep up: drop the backlog
  present(scene, s.view(), s.stats());
  const ms = s.state();
  if (ms.v !== lastV) { lastV = ms.v; renderHud(ms, s.id, s); }
}, undefined, UPDATE_PRIORITY.HIGH);
```

Three things to keep:

- **`MAX_STEPS = 8`, not 5.** Pixi clamps `deltaMS` at `maxElapsedMS = 100` (its `minFPS = 10`
  default), which is 6 sim steps. A cap of 5 would discard real simulation time on *every* frame
  slower than ~83 ms — the host would silently run the match in slow motion and every peer would
  lurch. The spiral-of-death guard must sit **above** the largest frame Pixi will report.
- **Simulation and rendering are decoupled.** `tick()` runs 0..8 times per frame; `present()` runs
  exactly once. Interpolation is what makes that look right on a peer.
- **The HUD re-renders only on `MatchState.v` change.** `innerHTML` at 60 Hz is not acceptable;
  per-frame HUD values (timer, HP bars) are handled by a 250 ms interval inside `hud.ts`.

## Host session

### `commit()` — the single broadcast point

```ts
function commit(): void {
  state.v++;
  state.msLeft = Math.max(0, Math.round(phaseMs));
  statsById = {};
  for (const p of state.players) statsById[p.id] = resolveStats(p.mods, pool);
  for (const pid of net.clients()) net.send(pid, { t: 'match', you: pid, s: state });
}
```

**The ONLY way `state` reaches peers.** Never mutate `state` without ending here. `you: pid` is
per-recipient — that is how a peer learns its own `PlayerId`.

`statsById` is *render* stats, deliberately separate from `world.stats`:

> `world.stats` is the simulation's copy, frozen at `createWorld` for the whole round. Between the
> final pick and `matchEnd` the two would otherwise disagree and the host would draw ship radii the
> peers do not.

Pinned by `host.test.ts › 'resolves stats from the roster, not the round-frozen world copy'`.

### `tick()`

```ts
function tick(): void {
  phaseMs -= DT * 1000;

  if (state.phase === Phase.Playing) {
    inputs.clear();
    inputs.set(0, readInput());                        // the host is a player too
    for (const [pid, v] of latest) inputs.set(pid, v.k);
    stepWorld(world, inputs, DT);
  }

  if (state.phase === Phase.Playing || state.phase === Phase.Countdown) {
    if (++sinceSnap >= SNAP_EVERY) { sinceSnap = 0; sendSnap(); }
  }

  switch (state.phase) { /* countdown -> playing; playing -> endRound; roundEnd -> leaveRoundEnd */ }
}
```

The host reads its own keyboard directly via `readInput()` — no loopback, no prediction, no `ack`
for player 0. Peer inputs come from `latest`, a **last-value map**: the host does not queue inputs,
it consumes the newest each tick. A peer that stalls for 100 ms has its last input repeated, which
is exactly what `stepWorld`'s "missing input is 0" fallback would *not* do — the entry only
disappears on disconnect.

### `sendSnap()`

```ts
function sendSnap(): void {
  for (const pid of net.clients()) ack[pid] = latest.get(pid)?.seq ?? 0;
  const snap = encodeSnap(world, ack);
  // Skip a backed-up client rather than queueing: a late snapshot is worse than none.
  for (const pid of net.clients()) if (net.ready(pid)) net.send(pid, snap);
}
```

One `Snap` object, sent to every ready client. `ack` is the whole table, not per-recipient, so a
peer could in principle see others' progress; it only reads its own entry.

### `net.onMsg` — the host's inbound switch

```ts
net.onMsg = (from: PlayerId, m: Msg): void => {
  switch (m.t) {
    case 'hello': { /* dedupe, cap at MAX_PLAYERS, name.slice(0,16), nextTeam, commit */ }
    case 'input': {
      if (m.seq > (latest.get(from)?.seq ?? 0)) latest.set(from, { seq: m.seq, k: m.k });
      return;
    }
    case 'pick': {
      applyPick(from, m.mid);
      return;
    }
    default:
      return; // snap / match are host->peer only
  }
};
```

`applyPick` validates three things before accepting: phase is `roundEnd`, the mid was actually
offered to *that* player, and they have not already picked.

```ts
if (state.phase !== Phase.RoundEnd) return;
if (!state.offers[from]?.includes(mid)) return;
if (state.picked.includes(from)) return;
```

That is the only place a peer can influence match state, and it is fully server-validated
(`host.test.ts › 'ignores a pick that was never offered'`).

### `dropPlayer(pid)` — `net.onLeave`

Removes the player from the roster, the ship from the world, and the id from `world.stats`,
`offers`, `ack`, `picked`, `picks`, `latest`. Then: fewer than 2 players outside the lobby → dump
everyone to the lobby; otherwise `commit()`.

Round resolution is *not* special-cased — the now-empty team has no live ships, so the normal
`roundOutcome` check resolves the round on the next tick. Whether the *match* can continue is
decided in `leaveRoundEnd`, after the banner has been shown.

### Host-only controls

`start()` (guards `Lobby` + `canStart`, resets wins and all mods), `flipTeam(pid)` (lobby only),
`toLobby()` (matchEnd only). Each ends in `commit()` or `beginRound()`, which commits.

## Peer session

Inbound handling is two branches:

```ts
net.onMsg = (_from: PlayerId, m: Msg): void => {
  if (m.t === 'match') {
    if (m.s.v <= state.v) return;                     // unordered channel: ignore stale
    const wasPhase = state.phase;
    session.id = m.you;
    state = m.s;
    // Stats never cross the wire: both sides resolve them from the same id list.
    statsById = {};
    for (const p of state.players) statsById[p.id] = resolveStats(p.mods, pool);
    if (state.phase === Phase.Countdown && wasPhase !== Phase.Countdown) resetRound();
    if (state.phase === Phase.Lobby || state.phase === Phase.MatchEnd) resetRound();
    return;
  }
  if (m.t === 'snap') onSnap(m);
};
```

`state` is **replaced**, not merged — the host's copy is the truth, so there is nothing to
reconcile. `session.id` arriving in the same message is why `pred` cannot exist before the first
`match`.

Outbound is three lines total: `hello` (sent by `join()` in `peer.ts`), `input` (in `tick()`),
`pick`:

```ts
pick: (mid: string) => { if (state.phase === Phase.RoundEnd) net.toHost({ t: 'pick', mid }); }
```

The peer applies nothing locally — it waits for the `match` broadcast, which is why the HUD can
show `picked` / `choosing…` per player without any client-side optimism.

### Host loss

```ts
net.onLeave = () => {
  // No host migration: the match is simply over for this peer.
  state = emptyState(state.v + 1);
  session.hostGone = true;
  resetRound();
};
```

`v + 1` forces one final HUD re-render, which `hud.ts` intercepts before its phase switch:
`if (session.hostGone)` → `HOST DISCONNECTED / Reload to play again.`

Prediction and interpolation internals: [prediction.md](prediction.md).
