# 31. Living with latency

Living with latency. A peer has no simulation for remote entities at all, so it must render in the past and interpolate between the two ring frames that bracket that moment.

## What you're building

```ts
export function createPeerSession(stats: Stats, net: Net, dt: number, now: () => number): Session & { frames(): number };
```

1. On snapshot: ignore if `tick <= lastTick`. 
2. Decode into the peer world. Rebuild `predicted` from the authoritative ship, then `replay(history, s.ack)`.
3. The new visual offset is `(what was shown) - (where prediction now is)`. Beyond `HARD_SNAP_DIST`, zero the offset.
4. Capture a new frame into the 16-slot ring, stamped with `now()`.
5. `tick(k)` bumps `seq`, steps `predicted`, and counts a local predicted `fire` event.
6. `view()` decays offsets by `CORRECTION_DECAY`. It blends the two ring frames bracketing `now() - INTERP_DELAY_MS`. With no bracket, HOLD the newest.

## Background

```mermaid
graph LR
  Snapshot --> Decode
  Decode --> Ring
  Ring --> Blend
  Blend --> View
  Snapshot --> Replay
  Replay --> PredictedShip
  PredictedShip --> View
```

The peer interpolates inside `view()` while local and host sessions leave interpolation to their caller. That asymmetry is the lesson.

## Your turn

```exercise id=reconcile path=game/client.ts env=worker
import { ARENA } from 'core/constants';
import type { Stats } from 'core/constants';
import { IN_FIRE, has } from 'core/input';
import type { Input } from 'core/input';
import { angleDelta } from 'core/math';
import { pushInput, replay } from 'game/predict';
import type { History } from 'game/predict';
import type { Session } from 'game/session';
import type { Net } from 'net/loopback';
import { decodeSnap } from 'net/protocol';
import { blend } from 'render/blend';
import { KIND_SHIP } from 'sim/object';
import type { GameObject } from 'sim/object';
import { Ship } from 'sim/ship';
import { newScore } from 'sim/score';
import type { Score } from 'sim/score';
import { capture, copyInto, newRenderView } from 'sim/view';
import type { RenderView } from 'sim/view';
import { World } from 'sim/world';
import type { SimEvent } from 'sim/world';

export const INTERP_DELAY_MS = 110;
export const SNAP_BUFFER_MAX = 16;
export const CORRECTION_DECAY = 0.82;
export const HARD_SNAP_DIST = 120;

const HISTORY_MAX = 120;

type Frame = { at: number; view: RenderView };

export function createPeerSession(
  stats: Stats,
  net: Net,
  dt: number,
  now: () => number,
): Session & { frames(): number } {
  const w = new World(stats);
  const ring: Frame[] = [];
  const history: History = [];
  const out = newRenderView();
  const sc = newScore();
  const local: SimEvent[] = [];
  const scratch: GameObject[] = [];

  const predicted = new Ship();
  predicted.x = ARENA.w / 2;
  predicted.y = ARENA.h / 2;
  predicted.hp = stats.hpMax;
  predicted.hpMax = stats.hpMax;
  predicted.radius = stats.radius;

  let ownId = 0;
  let seq = 0;
  let lastTick = -1;
  let offX = 0;
  let offY = 0;
  let offRot = 0;

  // TODO on a snapshot:
  // TODO   ignore it when its tick is not newer than the newest you have applied
  // TODO   remember what is CURRENTLY on screen (predicted + offset)
  // TODO   decodeSnap into the peer world
  // TODO   rebuild `predicted` from the authoritative ship, then replay(history, s.ack)
  // TODO   drop acknowledged history
  // TODO   the new offset is (what was shown) - (where the prediction now is)
  // TODO   beyond HARD_SNAP_DIST, zero the offset instead of smoothing it
  // TODO   stamp a ring slot with now() and capture into it, reusing the oldest of 16
  net.onMsg = () => {};
  void decodeSnap;
  void capture;
  void replay;
  void angleDelta;
  void KIND_SHIP;
  void scratch;
  void ring;
  void lastTick;

  return {
    tick(k: Input): void {
      // TODO: clear last tick's local events, bump seq, push it into history, send it
      // TODO: step the predicted ship, and on a fresh trigger record a predicted 'fire'
      void k;
      void seq;
      void pushInput;
      void HISTORY_MAX;
      void predicted;
      void has;
      void IN_FIRE;
      void local;
      void sc;
      void dt;
      void stats;
      void net;
    },

    view(): RenderView {
      // TODO: decay offX/offY/offRot by CORRECTION_DECAY, snapping tiny values to exactly 0
      // TODO: find the two ring frames bracketing now() - INTERP_DELAY_MS and blend them
      // TODO: with no bracketing pair, HOLD the newest — never extrapolate
      // TODO: finally overwrite the own-ship record with predicted + the decaying offset
      void blend;
      void copyInto;
      void ownId;
      void INTERP_DELAY_MS;
      void CORRECTION_DECAY;
      void HARD_SNAP_DIST;
      void SNAP_BUFFER_MAX;
      void offX;
      void offY;
      void offRot;
      void now;
      return out;
    },

    events(): readonly SimEvent[] {
      return local;
    },

    score(): Score {
      return sc;
    },

    frames(): number {
      return ring.length;
    },
  };
}
```

```test for=reconcile
import { describe, expect, it } from 'vitest';
import { ARENA, BASE } from 'core/constants';
import { IN_FIRE } from 'core/input';
import { CORRECTION_DECAY, HARD_SNAP_DIST, SNAP_BUFFER_MAX, createPeerSession } from 'game/client';
import type { Net } from 'net/loopback';
import { encodeSnap } from 'net/protocol';
import type { Snap } from 'net/protocol';
import { KIND_SHIP, KIND_TARGET } from 'sim/object';
import { Ship } from 'sim/ship';
import { spawnRing } from 'sim/target';
import { World } from 'sim/world';

const stats = { ...BASE };
const DT = 1 / 60;

function authority(): { w: World; s: Ship } {
  const w = new World({ ...BASE });
  const s = w.add(new Ship());
  s.x = ARENA.w / 2;
  s.y = ARENA.h / 2;
  s.radius = BASE.radius;
  s.hp = BASE.hpMax;
  s.hpMax = BASE.hpMax;
  w.flush();
  spawnRing(w, 4, 60);
  return { w, s };
}

function rig(): {
  peer: ReturnType<typeof createPeerSession>;
  host: { w: World; s: Ship };
  sent: unknown[];
  deliver: (ack?: number) => void;
  raw: (s: Snap) => void;
  clock: { t: number };
} {
  const clock = { t: 0 };
  const sent: unknown[] = [];
  const net: Net = { send: (m) => sent.push(m), onMsg: () => {} };
  const peer = createPeerSession(stats, net, DT, () => clock.t);
  const host = authority();
  const deliver = (ack = 0): void => {
    host.w.tick++;
    net.onMsg(encodeSnap(host.w, ack));
  };
  return { peer, host, sent, deliver, raw: (s: Snap) => net.onMsg(s), clock };
}

function own(peer: ReturnType<typeof createPeerSession>): { x: number; y: number } {
  const v = peer.view();
  for (let i = 0; i < v.n; i++) if (v.objects[i].kind === KIND_SHIP) return { x: v.objects[i].x, y: v.objects[i].y };
  throw new Error('no own ship in the view');
}

describe('createPeerSession shape', () => {
  it('shows the whole replicated world once a snapshot has landed', () => {
    const { peer, deliver } = rig();
    deliver();
    const v = peer.view();
    expect(v.n).toBe(5);
    expect(v.objects.slice(0, v.n).filter((o) => o.kind === KIND_SHIP)).toHaveLength(1);
    expect(v.objects.slice(0, v.n).filter((o) => o.kind === KIND_TARGET)).toHaveLength(4);
  });

  it('hands out the same RenderView object every frame', () => {
    const { peer, deliver } = rig();
    deliver();
    expect(peer.view()).toBe(peer.view());
  });

  it('predicts its own muzzle flash and forgets it next tick', () => {
    const { peer, deliver } = rig();
    deliver();
    peer.tick(IN_FIRE);
    expect(peer.events().filter((e) => e.t === 'fire')).toHaveLength(1);
    peer.tick(0);
    expect(peer.events().filter((e) => e.t === 'fire')).toHaveLength(0);
    expect(peer.score().shots).toBe(1);
  });

  it('sends one input message per tick', () => {
    const { peer, sent } = rig();
    peer.tick(0);
    peer.tick(IN_FIRE);
    expect(sent).toHaveLength(2);
  });
});

describe('createPeerSession interpolation', () => {
  it('blends the two frames that bracket now minus the interpolation delay', () => {
    const { peer, host, deliver, clock } = rig();
    const target = host.w.objects[1];
    const x0 = target.x;

    clock.t = 0;
    deliver();
    target.x = x0 + 100;
    clock.t = 50;
    deliver();

    // target time 135 - 110 = 25, one half of the way from frame 0 to frame 50
    clock.t = 135;
    const v = peer.view();
    const seen = v.objects.slice(0, v.n).find((o) => o.id === target.id);
    expect(seen?.x).toBeCloseTo(x0 + 50, 4);
  });

  it('holds the newest frame rather than extrapolating past it', () => {
    const { peer, host, deliver, clock } = rig();
    const target = host.w.objects[1];
    clock.t = 0;
    deliver();
    target.x += 100;
    clock.t = 50;
    deliver();

    clock.t = 5000;
    const v = peer.view();
    const seen = v.objects.slice(0, v.n).find((o) => o.id === target.id);
    expect(seen?.x).toBeCloseTo(target.x, 1);
  });

  it('ignores a snapshot older than one it has already applied', () => {
    const { peer, host, deliver, raw, clock } = rig();
    const target = host.w.objects[1];
    const good = target.x;

    clock.t = 0;
    deliver();
    clock.t = 5000;
    expect(peer.view().objects.slice(0, peer.view().n).find((o) => o.id === target.id)?.x).toBeCloseTo(good, 1);

    // same contents, but stamped with a tick the peer has already passed
    target.x = good + 400;
    const stale = encodeSnap(host.w, 0);
    stale.tick = host.w.tick - 1;
    raw(stale);

    expect(peer.view().objects.slice(0, peer.view().n).find((o) => o.id === target.id)?.x).toBeCloseTo(good, 1);

    // and a fresh one is still accepted (clock pushed on so it is the held frame, not a blend)
    deliver();
    clock.t = 20000;
    expect(peer.view().objects.slice(0, peer.view().n).find((o) => o.id === target.id)?.x).toBeCloseTo(good + 400, 1);
  });

  it('never keeps more than SNAP_BUFFER_MAX frames', () => {
    const { peer, deliver, clock } = rig();
    for (let i = 0; i < 40; i++) {
      clock.t = i * 50;
      deliver();
      expect(peer.frames()).toBeLessThanOrEqual(SNAP_BUFFER_MAX);
    }
    expect(peer.frames()).toBe(SNAP_BUFFER_MAX);
  });
});

describe('createPeerSession reconciliation', () => {
  it('decays a small correction away smoothly and lands on exactly zero', () => {
    const { peer, host, deliver, clock } = rig();
    clock.t = 0;
    deliver();
    clock.t = 1000;
    peer.view(); // establish what is on screen

    // the host disagrees by 40 px
    host.s.x += 40;
    deliver();
    const authX = host.s.x;

    let calls = 0;
    let err = Math.abs(own(peer).x - authX);
    while (err >= 1 && calls < 25) {
      calls++;
      err = Math.abs(own(peer).x - authX);
    }
    expect(calls).toBeLessThan(25);
    expect(err).toBeLessThan(1);

    for (let i = 0; i < 40; i++) peer.view();
    expect(own(peer).x).toBe(authX);
  });

  it('snaps instead of smoothing when the error is beyond saving', () => {
    const { peer, host, deliver, clock } = rig();
    clock.t = 0;
    deliver();
    clock.t = 1000;
    peer.view();

    host.s.x += HARD_SNAP_DIST + 80;
    deliver();
    expect(own(peer).x).toBe(host.s.x);
  });

  it('decays by CORRECTION_DECAY per view call', () => {
    const { peer, host, deliver, clock } = rig();
    clock.t = 0;
    deliver();
    clock.t = 1000;
    peer.view();

    host.s.x += 40;
    deliver();
    const authX = host.s.x;
    const first = own(peer).x - authX;
    const second = own(peer).x - authX;
    expect(second / first).toBeCloseTo(CORRECTION_DECAY, 6);
  });
});
```

```hint for=reconcile
Calculate offset using the difference between the previously visible coordinates and the newly predicted ones.
```

```hint for=reconcile
Use `Math.hypot(offX, offY) > HARD_SNAP_DIST` to check for hard snaps.
```

```hint for=reconcile
Blend factor is `(target - a.at) / (b.at - a.at)`.
```

## Why this shape

The visual error is measured against what the player was already looking at, so a correction is never visible as a jump. Extrapolation is what makes remote entities overshoot and snap back, which is why we hold the newest frame instead.

`view().tick` comes from the blended snapshots so it advances by `snapEvery`, not by 1. `score()` counts only the shots it predicted because hits are the host's to know. 

Read more in [Prediction](../docs/#/prediction).
