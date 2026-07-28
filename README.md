# Void Skirmish

## 🎓 Interactive Course

Run `npm run learn` to open the interactive course.

This built-in platform teaches you how to build a **fully playable, single-player firing range prototype** from scratch. 
You will write the code step-by-step directly in your browser — building the fixed-timestep loop, entity physics, collision, and presentation layer — backed by live, interactive visual previews and unit tests at every stage. Once finished, you can export your working prototype as a standalone project!

---

## 🛠️ System Documentation

Browser PvP arena shooter. 2 teams, up to 6 players, 5 rounds, host-authoritative over WebRTC.
Stack: TypeScript + Vite + Pixi.js (render) + PeerJS (transport) + zod (content validation) + Vitest.

## Read in this order

| Doc | Covers |
| --- | --- |
| [architecture.md](docs/architecture.md) | Layers, module graph, dependency rules, the four invariants |
| [core.md](docs/core.md) | `src/core/` — constants, types, math, stat folding |
| [content.md](docs/content.md) | `src/content/` — modifier JSON → validated pool → `Stats` |
| [simulation.md](docs/simulation.md) | `src/sim/step.ts` — the entire game rules engine |
| [match.md](docs/match.md) | `src/game/match.ts` — phase machine, round/match outcomes, offers |
| [networking.md](docs/networking.md) | `src/net/` — star topology, transport quirks, wire contract |
| [prediction.md](docs/prediction.md) | Peer netcode — prediction, reconciliation, interpolation, ghost shots |
| [sessions.md](docs/sessions.md) | `src/game/host.ts` + `client.ts` — the two `Session` implementations, main loop |
| [presentation.md](docs/presentation.md) | `src/input.ts`, `src/render/` — keys, Pixi scene, DOM HUD |
| [player-flow.md](docs/player-flow.md) | **End-to-end walkthrough**: landing → lobby → round → pick → match end |
| [testing.md](docs/testing.md) | Which test file pins which invariant |

## System map

```mermaid
graph TD
  main[main.ts<br/>fixed-step loop] --> S{Session}
  S --> host[game/host.ts<br/>authority]
  S --> peer[game/client.ts<br/>predict + interp]
  host --> sim[sim/step.ts]
  peer --> sim
  host --> match[game/match.ts]
  peer --> match
  host --> net[net/peer.ts + protocol.ts]
  peer --> net
  sim --> core[core/*]
  match --> core
  sim --> stats[core/stats.ts] --> content[content/pool.ts]
  main --> scene[render/scene.ts<br/>Pixi]
  main --> hud[render/hud.ts<br/>DOM]
  host --> input[input.ts]
  peer --> input
```

## Where responsibility lives

| Concern | Single owner |
| --- | --- |
| Tuning numbers | `src/core/constants.ts` |
| Game rules | `src/sim/step.ts` |
| Match/round flow | `src/game/match.ts` (pure) + `src/game/host.ts` (drives it) |
| Wire layout | `src/net/protocol.ts` |
| Transport quirks | `src/net/peer.ts` |
| Content data | `src/content/modifiers.json` |
| Pixels | `src/render/scene.ts` (canvas) + `src/render/hud.ts` (DOM) |

## Commands

```
npm run dev        # vite, localhost
npm run dev:lan    # vite --host, for a second device on the LAN
npm run test:run   # vitest, one shot
npm run build      # tsc && vite build
```

Two entry pages: `index.html` → `src/main.ts` (the game), `tools.html` → `src/tools/main.ts`
(modifier validator + build inspector + offline sandbox; see [content.md](docs/content.md)).

Dev flags: `?lag=120` delays every outbound message by 120 ms (`src/net/peer.ts`);
`VITE_PEER_HOST=localhost` points signalling at a self-hosted broker.
