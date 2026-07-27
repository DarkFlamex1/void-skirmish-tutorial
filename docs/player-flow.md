# Player flow — end to end

One player's journey through every system, in order, with the code that runs at each step.
Read [architecture.md](architecture.md) first if you have not.

Legend for the layer column: **DOM** · **Session** · **Net** · **Sim** · **Render**

```mermaid
graph TD
  L[0. Page load] --> A[1. Landing: host or join]
  A --> B[2. Handshake + hello]
  B --> C[3. Lobby]
  C --> D[4. Countdown]
  D --> E[5. Playing: input loop]
  E --> F[6. Playing: what you see]
  F --> G[7. Round resolves]
  G --> H[8. Pick an upgrade]
  H --> D
  G --> I[9. Match end]
  I --> C
  E --> J[X. Someone disconnects]
```

---

## 0. Page load

`index.html` loads `src/main.ts`. `boot()` creates the Pixi scene, then shows the landing HUD.
No `Session` exists yet, and the ticker callback is a no-op until one does:

```ts
// src/main.ts
const scene = await createScene();
let session: Session | null = null;
renderLanding(/* onHost */, /* onJoin */);
// …
scene.app.ticker.add((ticker) => { const s = session; if (!s) return; /* … */ });
scene.app.start();
```

Meanwhile, at module scope: `content/pool.ts` has already validated all 13 modifiers through zod
(`POOL = loadPool(JSON.parse(raw))`), `render/scene.ts` has tessellated the hull geometry once, and
`input.ts` has attached its `keydown`/`keyup`/`blur` listeners.

| Layer | Happens |
| --- | --- |
| Render | Pixi `Application.init({ autoStart: false })`, 6 ship views + 256 bullet views pooled |
| DOM | `renderLanding` writes the name/code form; one delegated `click` listener already installed |
| Content | `POOL` validated or the page throws — broken content never reaches a match |

## 1. Landing: host or join

You type a name and click. The delegated listener disables the buttons, saves the name, and calls
into `main.ts`:

```ts
// src/render/hud.ts
if (act === 'host') {
  landing.onHost(name).catch((err: unknown) => fail(err instanceof Error ? err.message : String(err)));
  return;
}
const codeEl = document.getElementById('cd');
const code = (codeEl instanceof HTMLInputElement ? codeEl.value.trim().toUpperCase() : '');
if (code.length !== 6) {
  fail('Room codes are 6 characters.');
  return;
}
landing.onJoin(code, name).catch(/* … */);
```

`fail()` re-enables the buttons, so a wrong code is recoverable without a reload.

### If you host

```ts
// src/main.ts
const { net, code } = await host();
session = createHostSession(net, POOL, code, name);
```

`host()` (`net/peer.ts`) rolls a 6-char code, claims `ast-<CODE>` on the broker, and retries up to
5 times on `unavailable-id`. You are `PlayerId 0`, team 0, and your `MatchState` starts at `v: 0`
with you already in it.

### If you join

```ts
// src/main.ts
const net = await join(code, name);
session = createPeerSession(net, POOL, code);
```

Your `Session.id` is `-1` and your `MatchState` is `emptyState(-1)` — no truth yet.

## 2. Handshake and `hello`

```mermaid
sequenceDiagram
  participant P as Peer
  participant B as Broker
  participant H as Host
  P->>B: new Peer() -> awaitOpen
  B-->>P: open (id assigned)
  P->>B: connect("ast-ABC123")
  B->>H: signalling (SDP/ICE)
  H-->>P: DataConnection open
  P->>H: {t:'hello', name}
  H->>H: freeId(), nextTeam(), commit()
  H-->>P: {t:'match', you:1, s:{v:1, …}}
```

Ordering is not optional. `awaitOpen` must settle before `peer.connect()`, because
`Socket.send()` returns early while the socket is still `_disconnected` — an early OFFER is dropped
with no error and the join hangs forever.

`join()` sends the `hello` itself so no session has to remember to. On the host side:

```ts
// src/game/host.ts
case 'hello': {
  if (playerOf(from)) return;
  if (state.players.length >= MAX_PLAYERS) return;
  const id = from >= 0 ? from : freeId();
  if (id < 0) return;
  state.players.push({ id, name: m.name.slice(0, 16) || `Player ${id}`, team: nextTeam(state.players), mods: [] });
  commit();
  return;
}
```

`commit()` is the moment you become real to everyone: `v++`, re-resolve render stats, and send
`{ t:'match', you: pid, s: state }` to every client. **`you` is per-recipient** — that is how your
peer learns its own `PlayerId`:

```ts
// src/game/client.ts
if (m.s.v <= state.v) return;   // unordered channel: ignore anything stale
session.id = m.you;
state = m.s;
statsById = {};
for (const p of state.players) statsById[p.id] = resolveStats(p.mods, pool);
```

| Layer | Happens |
| --- | --- |
| Net | Broker signalling → one `DataConnection`, `{ ordered: false }`, msgpack `binary` |
| Net | `watchConnectionState` attached — PeerJS alone will not notice a killed tab |
| Session | Host: roster append + `commit`. Peer: `id`, `state`, `statsById` all arrive together |
| DOM | `main.ts` sees `ms.v !== lastV` → `renderHud` draws the lobby |

## 3. Lobby

Everyone sees the room code and the roster. The host can click any row to flip its team, and Start
is gated:

```ts
// src/game/match.ts
export function canStart(players: readonly Player[]): boolean {
  return (
    players.length >= 2 &&
    players.some((p) => p.team === 0) &&
    players.some((p) => p.team === 1)
  );
}
```

Every host click ends in `commit()`, so a peer's lobby is never speculative — it redraws when the
host's version bumps and never before. Your `Session.tick()` is being called 60 times a second the
whole time and does nothing: the host's phase machine ignores `lobby`, and the peer's `tick()`
returns immediately (`state.phase !== Phase.Playing`).

The host clicks Start:

```ts
// src/game/host.ts
start: () => {
  if (state.phase !== Phase.Lobby || !canStart(state.players)) return;
  state.wins = [0, 0];
  state.lastWinner = null;
  state.matchWinner = null;
  for (const p of state.players) p.mods = [];
  beginRound(1);
}
```

## 4. Countdown (3 s)

`beginRound` builds the world and commits:

```ts
// src/game/host.ts
world = createWorld(state.players, pool);
phaseMs = COUNTDOWN_MS;
commit();
```

`createWorld` (`sim/step.ts`) folds each player's `mods` into a frozen `Stats` block and places the
ships deterministically — team 0 at 18% width facing `+X`, team 1 at 82% facing `−X`, spread over
arena height.

**The sim does not run, but snapshots do:**

```ts
// src/game/host.ts — tick()
if (state.phase === Phase.Playing || state.phase === Phase.Countdown) {
  if (++sinceSnap >= SNAP_EVERY) { sinceSnap = 0; sendSnap(); }
}
```

That is deliberate. Those 3 seconds are ~60 snapshots, which lets each peer fill its interpolation
buffer and seed `pred` from a real authoritative tuple, so the first live frame is already smooth
instead of snapping into place.

On the peer, entering `Countdown` wipes last round's netcode state:

```ts
// src/game/client.ts
if (state.phase === Phase.Countdown && wasPhase !== Phase.Countdown) resetRound();
```

Necessary because `createWorld` restarts `nextBulletId` at 1 — a stale frame would otherwise
interpolate a fresh bullet from an unrelated dead one with the same id.

| Layer | Happens |
| --- | --- |
| Sim | `createWorld`: `resolveStats` per player, deterministic spawns, `World.stats` frozen for the round |
| Net | 20 Hz `snap` stream starts; no `input` yet (peer `tick()` still gated on `Playing`) |
| Session | Peer `resetRound()`, then `onSnap` creates `pred` on the first frame containing your ship |
| Render | Ships drawn frozen at spawn, scaled by `stats[id].radius / 14` |

## 5. Playing — your input, tick by tick

`phaseMs <= 0` in `Countdown` flips the phase and commits. Now the two roles diverge.

### You are the host

Zero latency. Your keyboard is read straight into the input map:

```ts
// src/game/host.ts — tick()
inputs.clear();
inputs.set(0, readInput());                   // the host is a player too
for (const [pid, v] of latest) inputs.set(pid, v.k);
stepWorld(world, inputs, DT);
```

`latest` is a **last-value map**, not a queue: the host consumes each peer's newest input per tick.
No prediction, no reconciliation, no `ack` for player 0.

### You are a peer

```ts
// src/game/client.ts — tick()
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
```

Your ship moves **this frame**, before the host has heard about it. That works because `stepShip`
is imported from `sim/step.ts` — the host's own function — and because `stepShip` structurally
cannot spawn a bullet (firing lives in the private `tryFire`, reachable only from `stepWorld`). A
peer replaying its inputs therefore cannot invent damage.

The predicted shot is a `Ghost` — cosmetic, no damage, aged in ticks:

```ts
// src/game/client.ts
type Ghost = { seq: number; x: number; y: number; vx: number; vy: number; r: number };
```

`fire()` mirrors `tryFire` exactly (same cooldown gate, same nose offset, same spread) so the muzzle
flash is instant rather than `RTT + snapshot + INTERP_DELAY_MS` later — **measured at 131 ms on
loopback before this existed**.

### Round trip

```mermaid
sequenceDiagram
  participant K as Keyboard
  participant C as Peer session
  participant H as Host
  K->>C: keydown -> down Set
  loop every 16.7 ms
    C->>C: readInput() -> k
    C->>H: {t:'input', seq, k}
    C->>C: stepShip(pred, k) — instant feedback
  end
  loop every 3 ticks
    H->>H: stepWorld(world, inputs, DT)
    H->>C: {t:'snap', tick, ack, ships, bullets}
  end
  C->>C: onSnap: reseed pred, drop acked history, replay the rest
```

The host is authoritative on every outcome: hits, deaths, bullet lifetimes, round resolution. The
peer is authoritative on nothing — it is only *early*.

## 6. Playing — what you actually see

`main.ts` calls `present(scene, s.view(), s.stats())` once per rendered frame. On a peer, `view()`
composes **two timelines**:

```ts
// src/game/client.ts — view()
const now = performance.now();
const renderAt = now - INTERP_DELAY_MS;   // 110 ms in the past
```

| What | Timeline | How |
| --- | --- | --- |
| Your ship | now | `pred.x + offX`, `pred.rot + offRot` |
| Your bullets | now | newest snapshot advanced `history.length * DT` |
| Your unacked shots | now | `ghosts`, aged `(seq - g.seq + 1) * DT` |
| Everyone else | `now − 110 ms` | `lerp`/`lerpAngle` between the bracketing snapshot pair |

Your own ship is exempt from the delay, which is the entire point — you get instant control while
remote entities get smooth motion. Remote ships and remote bullets share one timeline, so a shot and
the ship it hits stay visually consistent.

Correction is applied to the **camera, not the state**. `pred` snaps to authority in `onSnap`; the
visual delta decays:

```ts
offX += beforeX - pred.x;
offY += beforeY - pred.y;
offRot += angleDelta(pred.rot, beforeRot);
if (Math.hypot(offX, offY) > HARD_SNAP_DIST) { offX = 0; offY = 0; offRot = 0; }
// …and in view(): offX *= CORRECTION_DECAY;
```

Small errors dissolve over ~25 frames; anything past 120 px snaps, because smoothing that would
slide your ship across the arena.

The ghost hand-off is what you never notice: `ack >= seq` drops the ghost on the exact frame the
authoritative bullet — advanced by the same number of ticks — takes its place. Full mechanics in
[prediction.md](prediction.md).

Meanwhile the HUD is *not* redrawing. `MatchState.v` has not changed since the phase flip, so the
250 ms interval in `hud.ts` handles the timer and the HP bars, reading the same interpolated view
you are looking at:

```ts
// src/render/hud.ts
const view = live.session.view();
const stats = live.session.stats();
const max = stats[s.id]?.hpMax ?? 100;
const pct = Math.max(0, Math.min(100, (s.hp / max) * 100));
row.style.width = `${pct}%`;
```

| Layer | Happens |
| --- | --- |
| Sim | Host only: `stepShip` ×N → `tryFire` ×N → `stepBullets` → `collide` → filter dead → `tick++` |
| Net | 60 Hz `input` up, 20 Hz `snap` down; host skips any client with `bufferSize > 0` |
| Session | Peer: `onSnap` reconciles, `view()` interpolates |
| Render | `present()` mutates transforms only — no allocation, no re-tessellation |

## 7. The round resolves

Every host tick, after `stepWorld`:

```ts
// src/game/host.ts — tick()
case Phase.Playing: {
  const o = roundOutcome(world, state.players);
  if (o.over) endRound(o.winner);
  else if (phaseMs <= 0) endRound(timeoutOutcome(world, state.players));
  return;
}
```

`roundOutcome` returns a discriminated union precisely because team `0` is falsy:
`{ over: false } | { over: true; winner: Team | null }`. A 60 s timeout falls back to
`timeoutOutcome`: more ships alive → more total hp → draw.

`endRound` awards the win and offers upgrades **to the losing team only**:

```ts
// src/game/host.ts
if (winner !== null) {
  const loser = winner === 0 ? 1 : 0;
  for (const p of state.players) {
    if (p.team !== loser) continue;
    const offer = makeOffers(p, pool, OFFER_COUNT);
    if (offer.length > 0) state.offers[p.id] = offer;
  }
}
phaseMs = Object.keys(state.offers).length > 0 ? PICK_TIMEOUT_MS : DRAW_PAUSE_MS;
commit();
```

That is the rubber band: losers get stronger. Snapshots stop (the phase is no longer `Playing` or
`Countdown`), and the peer's `tick()` goes quiet on the next frame.

## 8. Pick an upgrade

If you lost, `state.offers[yourId]` holds 3 ids and your HUD renders cards. Names and descriptions
are looked up from your **local** `POOL` — the wire carried only ids.

You click. The peer sends and waits:

```ts
// src/game/client.ts
pick: (mid: string) => { if (state.phase === Phase.RoundEnd) net.toHost({ t: 'pick', mid }); }
```

Nothing is applied locally. The host validates all three ways it can be wrong:

```ts
// src/game/host.ts
function applyPick(from: PlayerId, mid: string): void {
  if (state.phase !== Phase.RoundEnd) return;
  if (!state.offers[from]?.includes(mid)) return;
  if (state.picked.includes(from)) return;
  picks.set(from, mid);
  state.picked.push(from);
  commit();
}
```

The `commit()` is what turns your card into `picked` in everyone's HUD, including your own. The host
uses the same path for its own click: `pick: (mid) => applyPick(0, mid)`.

Advance condition, with the vacuous-`every` guard:

```ts
// src/game/host.ts — tick()
const ids = Object.keys(state.offers);
const allPicked = ids.length > 0 && ids.every((key) => state.picked.includes(Number(key)));
if (allPicked || phaseMs <= 0) leaveRoundEnd();
```

`leaveRoundEnd` folds picks into the roster, defaulting an AFK player to their first offer:

```ts
const mid = picks.get(pid) ?? offer[0];
if (p && mid) p.mods.push(mid);
```

`Player.mods` is a multiset of ids and it is the **only** representation of your build. It rides the
`match` message; both sides then call `resolveStats(p.mods, POOL)` independently and must agree
exactly — which is why the fold is all-adds-then-all-muls and order-independent
([core.md](core.md)). Your bigger radius appears on every screen at once because
`present` scales by `stats[id].radius / 14`.

Then: roster can no longer field a match → back to lobby; `round >= ROUNDS` (5) → `matchEnd`;
otherwise `beginRound(round + 1)` and you are back at step 4 with a stronger ship.

## 9. Match end

```ts
// src/game/host.ts
state.phase = Phase.MatchEnd;
state.matchWinner = matchWinnerOf(state.wins);   // equal wins -> null, a legitimate draw
```

The HUD shows the banner and the final roster. Only the host has a Back-to-lobby button
(`isHost = session.start !== undefined`); `toLobby()` clears wins, wipes every `p.mods = []`, rebuilds
an empty world, and commits — peers see `Phase.Lobby` and call `resetRound()`.

## X. Someone disconnects

WebRTC will not tell you on its own. `net/peer.ts` watches the aggregate state as well as PeerJS's
events, because a killed tab stalls `iceConnectionState` at `disconnected` and `failed` never
arrives — the host would otherwise keep simulating a ghost ship holding its last input forever:

```ts
pc.addEventListener('connectionstatechange', () => {
  if (pc.connectionState === 'failed' || pc.connectionState === 'closed') gone();
});
```

`drop(pid)` (idempotent — `close` and `error` often both fire) → `net.onLeave` → `dropPlayer`:
the player leaves the roster, the ship leaves the world, and `ack`/`offers`/`picked`/`latest` are
purged. Round resolution needs no special case — the emptied team has no live ships, so the next
tick's `roundOutcome` awards the round normally. Whether the *match* continues is decided in
`leaveRoundEnd`, after the banner has been shown. Under 2 players outside the lobby → everyone back
to the lobby.

If the **host** vanishes, there is no migration:

```ts
// src/game/client.ts
net.onLeave = () => {
  state = emptyState(state.v + 1);
  session.hostGone = true;
  resetRound();
};
```

`v + 1` forces one last HUD render, which short-circuits to `HOST DISCONNECTED / Reload to play
again.`

---

## The whole loop on one page

```
                 60 Hz                          20 Hz
peer  readInput ──► {t:'input', seq, k} ──►  host  stepWorld(world, inputs, DT)
        │                                          │
        └─ stepShip(pred) ──► instant view          └─► encodeSnap(world, ack)
                                                          │
peer  onSnap ◄──────── {t:'snap', tick, ack, ships, bullets}
        ├─ reseed pred from the authoritative tuple
        ├─ drop history[seq <= ack], replay the rest
        └─ push frame; view() lerps remotes at now-110ms

                on any MatchState change (not per tick)
peer  net.onMsg ◄────── {t:'match', you, s}  ◄── host  commit()
```

Every number in that diagram lives in `src/core/constants.ts`.
