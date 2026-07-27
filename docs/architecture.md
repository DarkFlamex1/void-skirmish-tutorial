# Architecture

## Layers

Dependencies point one way only: down.

```
main.ts / tools/main.ts        entry: owns the loop, picks a role
  render/  (scene, hud)        draws WorldView + MatchState; imports no net
  game/    (host, client)      role sessions; the ONLY place net meets sim
  net/     (peer, protocol)    transport + wire codec; imports no render
  sim/     (step)              pure rules; imports no net, no render, no DOM
  content/ (pool, schema)      validated data
  core/    (constants, types, math, stats)   leaf; imports nothing local
```

Enforced by import direction, not tooling. Two consequences worth naming:

- `sim/step.ts` is importable in a bare Node/Vitest process — no DOM, no WebRTC. That is why
  `src/sim/*.test.ts` can run the real rules engine.
- `render/` receives `WorldView` (`readonly` ships + bullets) and `MatchState`, never a `Session`
  method that mutates. `hud.ts` is the one exception: it holds a `Session` to call `pick()`,
  `start?()`, `flipTeam?()`, `toLobby?()` — i.e. user intent flowing *up*.

## The role seam

`main.ts` branches on role exactly once, at construction, then never again:

```ts
// src/main.ts
renderLanding(
  async (name) => {
    const { net, code } = await host();
    session = createHostSession(net, POOL, code, name);
  },
  async (code, name) => {
    const net = await join(code, name);
    session = createPeerSession(net, POOL, code);
  },
);
```

Both produce a `Session` (`src/game/host.ts`). Everything downstream — loop, renderer, HUD —
is role-blind. Host-only capabilities are *optional members*, so the HUD hides a control by
checking for its absence rather than by knowing what a host is:

```ts
// src/game/host.ts
export type Session = {
  id: PlayerId;              // 0 on the host; -1 on a peer until the first `match`
  readonly code: string;
  tick(): void;              // exactly one DT step
  view(): WorldView;         // what to draw right now
  state(): MatchState;
  stats(): Record<PlayerId, Stats>;
  pick(mid: string): void;
  start?(): void;            // host only
  flipTeam?(pid: PlayerId): void;
  toLobby?(): void;
  hostGone?: boolean;        // peer only
};
```

`render/hud.ts` reads that seam directly: `const isHost = session.start !== undefined;`.

## The four invariants

Everything else in the codebase is a consequence of these.

1. **The host is the only simulator.** Only `stepWorld` mutates a `World`, and only
   `game/host.ts` calls it. A peer calls `stepShip` — kinematics only, which cannot spawn a
   bullet (see [simulation.md](simulation.md)).
2. **Stats never cross the wire.** Both sides fold the same modifier-id list with the same
   fixed order (adds, then muls) and must agree exactly ([core.md](core.md)).
3. **`MatchState` reaches peers through exactly one function.** `commit()` in `host.ts`
   increments `v` and broadcasts; nothing may mutate `state` without ending there.
4. **The channel is unordered.** Staleness is rejected in the *sessions*, never in the
   transport: three guards, one per message class ([networking.md](networking.md)).

## Determinism contract

Peer prediction is exact only because the peer re-runs the host's own function over the same
inputs from an authoritative starting point. Requirements:

| Requirement | Where held |
| --- | --- |
| Same step function | `stepShip` imported by both `host.ts` and `client.ts` |
| Same fixed `dt` | `DT = 1/60`, `core/constants.ts`; the loop never passes a variable delta |
| Same stats | `resolveStats(mods, POOL)` on both sides, order-independent fold |
| Same starting state | Every snapshot re-seeds `pred` from the authoritative tuple |

`Math.random` appears in exactly one place — `makeOffers` in `match.ts`, host-side only, and
the result is broadcast as data. The sim itself has no randomness.

## Build / config notes

- `tsconfig.json`: `target: es2023`, `lib: ["ES2023","DOM"]`, `noEmit`, `verbatimModuleSyntax`,
  `erasableSyntaxOnly`, `noUnusedLocals/Parameters`, `noFallthroughCasesInSwitch`.
  `Promise.withResolvers` (ES2024) is therefore hand-declared in `net/peer.ts`.
- `modifiers.json` is imported as `?raw` text and `JSON.parse`d, so `resolveJsonModule` is not
  needed (`content/pool.ts`).
- Pixi is initialised with `autoStart: false`; `main.ts` owns the timestep.
