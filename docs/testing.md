# Testing — what is pinned where

Vitest, no DOM environment configured. Seven test files, 1351 lines, 70 cases, ~0.5 s.
`npm run test:run`.

Every test in this repo defends a behaviour that was once wrong. The interesting ones are named
after the bug, not the function.

| File | Subject | Style |
| --- | --- | --- |
| `core/stats.test.ts` | `resolveStats` fold order + clamps | pure, shipped `POOL` |
| `content/content.test.ts` | `POOL` shape + `loadPool` rejections | pure |
| `sim/step.test.ts` | rules engine | pure, **hand-built pool** |
| `sim/predict.test.ts` | host/peer determinism | pure, scripted inputs |
| `game/match.test.ts` | outcomes, offers, lobby helpers | pure |
| `game/host.test.ts` | host session end-to-end | fake `Net`, driven by ticks |
| `game/client.test.ts` | peer netcode | fake `Net` + mocked clock/input |

No test touches PeerJS, Pixi or the DOM — a direct consequence of the layering
([architecture.md](architecture.md)).

## Harness patterns

### Pure sim — hand-built content

`sim/step.test.ts` defines its own `ModifierPool` so every expected number is exact and independent
of shipped content:

```ts
/** Hand-built so every expected number below is exact and independent of shipped content. */
const POOL: ModifierPool = {
  tough: { id: 'tough', /* … */ stats: { hpMax: { add: 40 } } },
  // bulletSpeed/lifetime are bent so a ricochet bullet can cross the arena three times
  // inside its own lifetime — that isolates death-by-bounce-exhaustion from death-by-age.
  ricochet: { /* bulletBounces +2, bulletSpeed x3, bulletLifetime x2 */ },
};
```

Balance changes to `modifiers.json` therefore cannot break the rules tests. `core/stats.test.ts` and
`match.test.ts` deliberately do the opposite and use the real `POOL`, because *that* is what they
are asserting about.

### Sessions — a `Net` that goes nowhere

Both session tests drive the session entirely through its two callbacks:

```ts
// src/game/host.test.ts
const net: Net = { send: () => {}, toHost: () => {}, clients: () => [], ready: () => false,
                   onMsg: () => {}, onLeave: () => {} };
const session = createHostSession(net, POOL, 'TESTRM', 'Host');
return { session, deliver: (from, m) => net.onMsg(from, m), leave: (id) => net.onLeave(id) };
```

`deliver(1, { t: 'hello', name: 'B' })` is a join. `leave(1)` is a disconnect. Time advances by
calling `session.tick()` `msToTicks(ms)` times. `clients: () => []` means nothing is ever sent —
the assertions read `session.state()` and `session.view()` instead.

### Peer netcode — mock the clock and the keyboard

```ts
// src/game/client.test.ts
/** `readInput` reads a module-level Set that only a real DOM fills; drive it directly. */
const input = vi.hoisted(() => ({ k: 0 }));
vi.mock('../input', () => ({ readInput: () => input.k }));

let clock = 0;
const at = (ms: number) => { clock = ms; };
vi.spyOn(performance, 'now').mockImplementation(() => clock);
```

Interpolation is a pure function of `(frames[].recvAt, performance.now())`, so a fake clock makes
110 ms of network delay a two-line test. Snapshots are injected as raw tuples:

```ts
const shipAt = (x: number): ShipTuple => [0, x, 450, 0, 2000, 0, 100, 0];
snap(3, [shipAt(100)]);
```

### Determinism — a 30-tick script

`sim/predict.test.ts` scripts 30 ticks of input covering thrust, both turns, fire, released frames
and combinations, then asserts a peer replaying inputs `ACK+1..30` from a captured snapshot lands
exactly where the host did:

> enough that any ordering difference between `stepShip` and the host path (turn before thrust,
> drag before clamp, clamp before the wall flip) shows up as divergence.

Second case: two hosts fed the same script stay bit-identical, and a peer re-seeded every ACK ticks
accumulates no drift.

## The invariants under test

| Invariant | Test |
| --- | --- |
| Fold order is add-then-mul, pick-order independent | `stats.test.ts › 'folds all adds before all muls, independent of pick order'` |
| Hostile content cannot break the sim | `stats.test.ts › 'clamps hostile content…'`, `'ignores unknown modifier ids instead of throwing'` |
| `stepShip` can never spawn a bullet | `step.test.ts › 'never appends bullets, even with fire held — firing is stepWorld-only'` |
| Walls neither trap nor tunnel | `step.test.ts › 'bounces off the left wall: position clamped to radius, velocity reversed and damped'` |
| Bullets do not inherit ship velocity | `step.test.ts › 'spawns one bullet at the nose, without inheriting ship velocity'` |
| No friendly fire; ships do not collide | `step.test.ts › 'lets a same-team bullet pass straight through'`, `'does not collide ships with each other'` |
| Exactly 5 hits to kill, hp floors at 0 | `step.test.ts › 'kills in exactly five hits and never drives hp below zero'` |
| Each behaviour stat switches its branch | `step.test.ts › 'bullet behaviours (each keyed off a stat crossing zero)'` |
| Prediction is exact and drift-free | `predict.test.ts` (both cases) |
| Countdown freezes the world | `host.test.ts › 'freezes the world during the countdown'` |
| Draw holds its banner for `DRAW_PAUSE_MS` | `host.test.ts › 'holds the DRAW banner for DRAW_PAUSE_MS instead of resolving on the next tick'` |
| Picks are server-validated | `host.test.ts › 'ignores a pick that was never offered'` |
| Render stats come from the roster, not the frozen world copy | `host.test.ts › 'resolves stats from the roster, not the round-frozen world copy'` |
| A disconnect resolves the round, then abandons an unfieldable match | `host.test.ts › 'resolves the round for the other team, then abandons a match it can no longer field'` |
| Interpolation brackets the render time | `client.test.ts › 'interpolates between the two snapshots that bracket the render time'` |
| Remotes advance per frame, not per snapshot | `client.test.ts › 'advances on every frame, not once per snapshot'` |
| A stalled stream holds instead of extrapolating | `client.test.ts › 'holds the newest snapshot when the stream stalls instead of extrapolating'` |
| Stale snapshots are dropped | `client.test.ts › 'ignores a snapshot that arrives out of order'` |
| Local ship is predicted and converges | `client.test.ts › 'draws the local ship from prediction, converging on the authoritative position'` |
| Fire shows instantly, respects cooldown, hands over cleanly | `client.test.ts › 'local fire prediction'` (4 cases) |
| Newborn remote bullets are rewound, not pinned | `client.test.ts › 'rewinds a bullet born inside the bracket instead of pinning it to the muzzle'` |
| Offers never exceed `maxStacks` | `match.test.ts › 'never offers a modifier the player has already maxed out'` |
| A shipless mid-round joiner cannot keep a round alive | `match.test.ts › 'ignores a shipless player who joined mid-round'` |

## Untested by design

`net/peer.ts` (transport quirks — verified by hand with two devices and `?lag=`), `render/scene.ts`,
`render/hud.ts`, `main.ts`, `tools/main.ts`. The dev tool's sandbox doubles as the manual harness for
sim + render + input with no network in the way.
