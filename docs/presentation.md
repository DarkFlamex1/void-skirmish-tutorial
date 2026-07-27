# Presentation — input, canvas, HUD

Two independent output surfaces stacked on one page, plus one input reader. Neither imports `net/`.

```
#stage > canvas#game     Pixi WebGL, 1600x900, aspect-ratio 16/9   -> render/scene.ts
#hud                     position: fixed; inset: 0; pointer-events: none  -> render/hud.ts
```

`#hud` is transparent to the mouse except for `button`, `input` and `.clickable`
(`pointer-events: auto` in `style.css`), so the HUD can cover the arena without eating clicks.

## `src/input.ts` — 45 lines

```ts
const BIND: Record<string, Input> = {
  ArrowUp: IN_THRUST, KeyW: IN_THRUST,
  ArrowLeft: IN_LEFT, KeyA: IN_LEFT,
  ArrowRight: IN_RIGHT, KeyD: IN_RIGHT,
  Space: IN_FIRE, KeyJ: IN_FIRE,
};
const down = new Set<string>();

export function readInput(): Input {
  let k = 0;
  for (const code of down) k |= BIND[code];
  return k;
}
```

Keyed by `event.code` (physical key, layout-independent). A `Set` of held codes OR'd into a bitmask
on read — polled, not event-driven, because the sim needs the input state *at a tick boundary*, not
whenever the OS delivered a keypress.

Three guards:

| Guard | Reason |
| --- | --- |
| `typing()` — ignore keys while an `<input>`/`<textarea>` has focus | typing a room code must not fly the ship |
| `window` existence check around the listeners | `game/host.ts` imports `readInput` directly, so it must stay importable in Vitest with no DOM — `readInput()` then correctly returns `0` |
| `blur` → `down.clear()` | a tab switch swallows the `keyup`, which would otherwise leave the ship thrusting forever |

Consumers: `host.ts` (`inputs.set(0, readInput())`), `client.ts` (`const k = readInput()`),
`tools/main.ts` (sandbox). Same function in all three, so control feel is identical.

## `src/render/scene.ts` — Pixi, allocation-free per frame

### Construction

```ts
await app.init({
  canvas: document.getElementById(canvasId) as HTMLCanvasElement,
  width: ARENA.w, height: ARENA.h,
  background: BACKGROUND, antialias: true,
  autoStart: false,          // The game owns its fixed-timestep loop; see src/main.ts.
});
```

`canvasId` is a parameter so `tools.html` can mount a second, separate scene.

Geometry is tessellated **exactly once** into shared `GraphicsContext` objects, then every instance
is `new Graphics(ctx)`:

```ts
const HULL_CTX: readonly GraphicsContext[] = [
  new GraphicsContext().poly([14, 0, -11, 10, -11, -10], true).fill(TEAM_COLOR[0]),
  new GraphicsContext().poly([14, 0, -11, 10, -11, -10], true).fill(TEAM_COLOR[1]),
];
```

Per-frame work is therefore transform mutation only — `clear()` + redraw would re-tessellate on
the GPU every frame. The hull nose sits at `+X` to match `rot = 0`, and is sized against
`BASE_STATS.radius = 14` so `present` can scale by a plain ratio.

Pools, allocated in full at construction and never grown or destroyed:

| Pool | Size | Notes |
| --- | --- | --- |
| `ships` | `MAX_PLAYERS` = 6 | each `ShipView` = `{ root: Container, hulls: [Graphics, Graphics], flame: Graphics }` |
| `bullets` | `BULLET_POOL` = 256 | purely visual cap; the sim is unaffected — extra bullets still collide and expire, they just are not drawn |

Both team hulls live in every ship view, picked by toggling `visible`. A ship's team is not known
until `present`, and one view per (slot, team) pair would double the pool and add "find a free view
of the right team" bookkeeping. Cost: six permanently hidden `Graphics`.

Layers: `wallLayer` (stroked once, never touched again) → `bulletLayer` → `shipLayer`. Same-type
children are grouped per layer so interleaving never breaks GPU batching.

### `present(scene, view, stats)`

Allocation-free: no `new`, no literals, no closures.

```ts
root.position.set(s.x, s.y);
root.rotation = s.rot;
// A player who joined mid-round has no stats entry yet — fall back to base rather than throwing.
root.scale.set((stats[s.id]?.radius ?? BASE_STATS.radius) / BASE_STATS.radius);
root.alpha = alive ? 1 : 0.18;
view.hulls[0].visible = s.team === 0;
view.hulls[1].visible = s.team === 1;
view.flame.visible = alive && (s.k & IN_THRUST) !== 0;
```

| Visual | Driven by |
| --- | --- |
| Position / rotation | `Ship.x/y/rot` |
| Ship size | `stats[id].radius / 14` — a `reinforced` build is visibly bigger *and* a bigger hitbox |
| Dead ship | `alpha = 0.18`, flame off |
| Thrust flame | `s.k & IN_THRUST` — the only reason `k` is on the wire |
| Bullet colour | `g.tint = TEAM_COLOR[b.team]`; the base texture is white so tint yields the exact hue rather than a multiply of two |
| Mine | `alpha = 0.7` when `b.stuck` |

Slots past the live count are hidden, never destroyed. `present` receives a `WorldView` and a stats
record — it cannot tell a host from a peer, which is what lets the dev sandbox reuse it verbatim.

## `src/render/hud.ts` — DOM, one `innerHTML` per state version

### Render triggers

| Trigger | What redraws |
| --- | --- |
| `MatchState.v` change (from `main.ts`) | the whole HUD, via `renderHud` |
| 250 ms `setInterval` | the countdown text and the HP bars only |

```ts
// The visible countdown and the HP bars are driven here, not per frame: `renderHud` only
// runs on a MatchState version change, and a per-frame DOM write is never acceptable.
setInterval(() => { /* msLeft -= 250; update #timer; update .hpfill widths */ }, 250);
```

The interval reads live HP from `live.session.view()` and max HP from `live.session.stats()`, so the
bars follow the *rendered* world — on a peer that means the interpolated/predicted view, matching
what the player sees on the canvas. Colour thresholds: >50% green, >20% amber, else red.

### Screens

One `switch (state.phase)`, five branches, plus a `hostGone` short-circuit before it:

| Phase | Content |
| --- | --- |
| landing (pre-session) | name field (persisted to `localStorage` as `ast.name`), Host button, code field + Join, error line |
| `lobby` | room code, player rows; host also gets clickable rows (team flip) and a Start button gated on `canStart` |
| `countdown` | `ROUND n`, seconds, score line |
| `playing` | side panel of HP rows (`data-hp="{id}"`), top panel with score + timer |
| `roundEnd` | winner/DRAW banner, offer cards for *your* offer, per-player `picked` / `choosing…`, timer |
| `matchEnd` | winner banner, roster, host-only Back-to-lobby |

Role branching is one line: `const isHost = session.start !== undefined;`.

### Event handling

A single delegated `click` listener installed once at module scope, dispatching on
`[data-act]`:

```ts
const el = t.closest('[data-act]');
const act = el.dataset.act;   // host | join | start | lobby | flip | pick
```

`flip` reads `data-pid`, `pick` reads `data-mid`. Landing actions set `busy`, disable every button,
and route failures to `fail(msg)` which re-enables them — so a bad room code is recoverable without
a reload.

All interpolated text goes through `esc()` (`&`, `<`, `>`, `"`), because player names arrive over
the network.

Offer cards are built from `POOL` on the peer side too — the wire carries only ids, so `name` and
`desc` are looked up locally:

```ts
for (const id of ids) {
  const m = POOL[id];
  if (!m) continue;
  out += `<div class="card" data-act="pick" data-mid="${esc(id)}"><b>${esc(m.name)}</b>${esc(m.desc)}</div>`;
}
```

### `style.css`

Dark palette with team colours as CSS variables (`--t0: #4da3ff`, `--t1: #ff6b4d`) mirroring
`TEAM_COLOR` in `constants.ts` — the one intentional duplication, because CSS cannot read TS. The
canvas is `width: 100%; max-width: 1600px; aspect-ratio: 16 / 9`, so the arena letterboxes rather
than reflowing; there is no camera and no scaling logic in TS.
