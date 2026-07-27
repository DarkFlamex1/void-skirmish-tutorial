# Match flow — `src/game/match.ts`

Pure state + pure decision functions. No I/O, no timers, no mutation of anything it does not own.
`host.ts` owns the clock and calls these; `client.ts` and `hud.ts` only read the resulting state.

## `MatchState` — the replicated blob

```ts
export type MatchState = {
  v: number;                          // version, incremented on every broadcast
  phase: Phase;
  round: number;                      // 0 in lobby, else 1..ROUNDS
  players: Player[];
  wins: [number, number];
  offers: Record<PlayerId, string[]>; // populated only in roundEnd, only for losers
  picked: PlayerId[];
  msLeft: number;                     // remaining ms in this phase at send time; display only
  lastWinner: Team | null;            // winner of the round that just ended; null = draw
  matchWinner: Team | null;           // set in matchEnd; null = draw
};

export type Player = { id: PlayerId; name: string; team: Team; mods: string[] };
```

Three fields carry protocol meaning:

- **`v`** is the peer's staleness gate (`if (m.s.v <= state.v) return;`) *and* the HUD's re-render
  trigger (`main.ts` compares against `lastV`). One counter, two jobs.
- **`msLeft`** is a snapshot of the host's phase clock at send time. It is display only; the peer
  decrements its local copy by 250 ms on an interval in `hud.ts` and never acts on it.
- **`Player.mods`** is a multiset of modifier ids and the *only* representation of a build. Both
  sides fold it with `resolveStats`; stats never travel.

`emptyState(-1)` is the peer's initial value — `v: -1` marks a state no `match` message has filled
yet, so the first real broadcast (`v: 1` or higher) always passes the gate.

## Phases

```mermaid
stateDiagram-v2
  [*] --> Lobby
  Lobby --> Countdown: host start(), canStart
  Countdown --> Playing: COUNTDOWN_MS elapsed
  Playing --> RoundEnd: roundOutcome.over
  Playing --> RoundEnd: ROUND_TIMEOUT_MS -> timeoutOutcome
  RoundEnd --> Countdown: all picked or PICK_TIMEOUT_MS, round < ROUNDS
  RoundEnd --> MatchEnd: round >= ROUNDS
  RoundEnd --> Lobby: canStart false (someone left)
  MatchEnd --> Lobby: host toLobby()
  Playing --> Lobby: players < 2
```

| Phase | Duration | Sim runs? | Snapshots? |
| --- | --- | --- | --- |
| `lobby` | until host clicks Start | no | no |
| `countdown` | `COUNTDOWN_MS` 3000 | **no** — world frozen at spawn | **yes** |
| `playing` | until resolved, cap `ROUND_TIMEOUT_MS` 60000 | yes | yes |
| `roundEnd` | `PICK_TIMEOUT_MS` 20000, or `DRAW_PAUSE_MS` 2500 with no offers | no | no |
| `matchEnd` | until host clicks Back to lobby | no | no |

Countdown sends snapshots without stepping — that is what lets peers build their interpolation
buffer and seed `pred` before the round is live, so the first `Playing` frame is already smooth.
Pinned by `host.test.ts › 'freezes the world during the countdown'`.

## Decision functions

### `roundOutcome(w, players)` — discriminated on purpose

```ts
export type RoundOutcome = { over: false } | { over: true; winner: Team | null };
```

> Discriminated on purpose: team `0` is falsy, so a `Team | null` return would make
> `if (!outcome)` silently wrong.

Scans `w.ships` for `hp > 0`, mapping each to its `Player` — **only players that actually have a
ship count**, so a mid-round joiner cannot keep a round alive. Both alive → `{over:false}`; one
side → that team wins; neither → `winner: null` (simultaneous wipe is a legitimate draw).

A disconnect needs no special case here: `dropPlayer` removes the ship, and the next tick's
`roundOutcome` resolves the round for the other side.

### `timeoutOutcome(w, players)` — the 60 s tiebreak

More ships alive → more total hp → `null`.

### `makeOffers(p, pool, count)`

Eligible = not yet at `maxStacks`; Fisher–Yates shuffle; `slice(0, count)`. Returns `[]` once
everything is maxed, which `endRound` treats as "no offer for this player" — see the
`DRAW_PAUSE_MS` note below. Details in [content.md](content.md).

### Lobby helpers

| Function | Rule |
| --- | --- |
| `nextTeam(players)` | the team with fewer players; tie → 0 |
| `canStart(players)` | ≥2 players **and** both teams manned |
| `matchWinnerOf(wins)` | higher round count; equal → `null` (a match can legitimately draw) |
| `teamOf(state, id)` | roster lookup; used by `decodeSnap` since `team` never crosses the wire |

## Round-end mechanics

Driven by `host.ts`, but the rules are worth stating here:

1. `endRound(winner)` → `wins[winner]++`, clear `offers`/`picked`, then generate an offer for
   **every member of the losing team**. Losers upgrade; that is the rubber band.
2. Phase length depends on whether anyone got an offer:
   ```ts
   phaseMs = Object.keys(state.offers).length > 0 ? PICK_TIMEOUT_MS : DRAW_PAUSE_MS;
   ```
3. The advance condition guards the vacuous case:
   ```ts
   const ids = Object.keys(state.offers);
   const allPicked = ids.length > 0 && ids.every((key) => state.picked.includes(Number(key)));
   if (allPicked || phaseMs <= 0) leaveRoundEnd();
   ```
   Without `ids.length > 0`, `every` on an empty set is vacuously true and a draw would skip its
   banner entirely (`host.test.ts › 'holds the DRAW banner for DRAW_PAUSE_MS instead of resolving on
   the next tick'`).
4. `leaveRoundEnd` folds picks into `Player.mods`, **defaulting a timed-out player to
   `offer[0]`** — nobody is punished for going AFK during the pick:
   ```ts
   const mid = picks.get(pid) ?? offer[0];
   ```
5. Then: `canStart` false → abandon to lobby; `round >= ROUNDS` → `matchEnd`; else
   `beginRound(round + 1)`.

## Reads and writes

| Consumer | What it uses |
| --- | --- |
| `host.ts` | mutates `state`, calls every decision function |
| `client.ts` | replaces `state` wholesale on `match`; `teamOf` for decode; `Phase` gates `tick()` and `pick()` |
| `hud.ts` | `switch (state.phase)` for the whole UI; `canStart` to enable the Start button |
| `protocol.ts` | `MatchState` is the payload of `{ t:'match' }` |
| `sim/step.ts` | `Player` type only (for `createWorld`) |
