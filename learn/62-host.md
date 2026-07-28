# 29. Authority

`createHostSession` is the authority. It builds the same world `createLocalSession` builds, latches
whatever input arrives over the wire, steps once per `tick()`, and ships a snapshot every
`snapEvery` ticks. The constraint: exactly one machine decides what happened, and that machine
never interpolates — it holds the real simulation, at the current tick, with nothing to smooth.

## What you're building

```ts
export function createHostSession(
  stats: Stats,
  targetCount: number,
  net: Net,
  snapEvery: number,
): Session & { lastAck(): number };
```

1. The world is `createLocalSession`'s, unchanged: one `Ship` at the arena centre with
   `hp = hpMax = stats.hpMax` and `radius = stats.radius`, a `flush()`, then
   `spawnRing(w, targetCount, stats.hpMax)`. One `RenderView`, one `Score`, captured once before
   the first tick.
2. `net.onMsg` returns early for anything that is not `{ t: 'input' }`, and for any `seq` at or
   below the highest it has already accepted. Otherwise it records that seq and latches `k`.
3. `tick(k)` applies `ship.k = k | latched`, calls `stepWorld(w, DT)`, folds `w.events` into the
   score with `applyEvents`, and `capture`s into the single view.
4. After the step, when `w.tick % snapEvery === 0`, it sends `encodeSnap(w, lastSeq)`.
5. `view()` returns that one `RenderView`. It is a plain `capture` — the host never interpolates.
6. `lastAck()` returns the highest seq it has accepted.

## Background

Authority means one clock and one truth. The host's `World` **is** the game. A peer holds a copy
that arrives late plus one locally predicted ship, and when the two disagree the host is right by
definition — not because it computes more carefully, but because "correct" is defined as "what the
host computed". A design that has to decide which of two simulations was right has already lost;
this one never asks.

### The latch

Input arrives whenever the network feels like it: zero packets between two ticks, or one, or three.
A tick has room for exactly one number. So the handler latches — it keeps the newest input it has
accepted, and the tick applies whatever is sitting in the latch. When nothing arrived the latch
still holds the previous value, which is exactly what a held-down thrust key should look like.

### Why an old `seq` is dropped

The reordering the previous lesson models is real: jitter can hand you `seq 5` and then `seq 3`.
Applying `seq 3` afterwards would undo a tick of the player's input, and the visible symptom is a
ship that stutters when the link is jittery — precisely when the player already suspects the
network. One comparison prevents it, `if (m.seq <= lastSeq) return;`. This is UDP-shaped thinking on
purpose: sequence numbers exist so a receiver can discard the past instead of replaying it. The
suite feeds `seq 5` then `seq 3` and asserts the ship turned by 3.6/60 rad, the effect of `seq 5`
alone.

### `k | latched`

The host is a `Session`, so its own caller drives it with `tick(k)` exactly like a local session —
a host running on a laptop has a keyboard too. The applied input is the bitwise union of the local
number and the newest remote one. Both are bitmasks over the same four bits, so a union is the
natural combination: thrust held on either side is thrust. Note what that implies about this
particular host — one ship, two possible drivers. Six independent players means one latch and one
`Ship` per player id, which is the `MAX_PLAYERS = 6` star the shipped game runs.

### Snapshot cadence, and the tick it names

`snapEvery = 3` at a 60 Hz step is 20 snapshots a second, the same rate the shipped game uses. The
send happens **after** `stepWorld`, so `w.tick` has already been incremented and the `tick` field
names the tick whose results the snapshot contains: nine `tick()` calls at `snapEvery = 3` produce
snapshots stamped 3, 6 and 9, never 0. Every one of them carries the highest seq accepted at send
time in `ack`, and that single number is what lets a peer discard the input history it no longer
needs to replay.

### Conformance

The first five cases in the suite are the five assertions `33-session.md` made about
`createLocalSession`, restated verbatim against the host: one ship plus the whole ring, this tick's
events and only this tick's, hits scored on the ring, the same `RenderView` object every frame, and
`view().tick` advancing by exactly one per call. Passing them is the whole point of the `Session`
type — a renderer or a HUD written against the local session runs against the host untouched.

### API reference

|Symbol|Purpose|Reference|
|---|---|---|
|`Session`|The type every session in the course implements|[33-session.md](33-session.md)|
|`stepWorld(w, dt)`|One deterministic tick over the object list|[28-tick.md](28-tick.md)|
|`spawnRing(w, n, hpMax)`|The ring of respawning targets|[30-target.md](30-target.md)|
|`applyEvents(sc, events)`|Folds this tick's events into the score|[31-scoring.md](31-scoring.md)|
|`capture(w, out)`|Flattens the world into the one `RenderView`|[32-view.md](32-view.md)|
|`encodeSnap(w, ack)`|The wire form of the whole world|[60-protocol.md](60-protocol.md)|
|`Net`|`send` and `onMsg`, with no idea what carries them|[61-loopback.md](61-loopback.md)|
|`\|`|Bitwise OR — unions two input bitmasks|[MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Bitwise_OR)|

## Your turn

```exercise id=host path=game/host.ts env=worker
import { ARENA, DT } from 'core/constants';
import type { Stats } from 'core/constants';
import type { Input } from 'core/input';
import type { Session } from 'game/session';
import { encodeSnap } from 'net/protocol';
import type { Net } from 'net/loopback';
import { Ship } from 'sim/ship';
import { applyEvents, newScore } from 'sim/score';
import type { Score } from 'sim/score';
import { spawnRing } from 'sim/target';
import { stepWorld } from 'sim/tick';
import { capture, newRenderView } from 'sim/view';
import type { RenderView } from 'sim/view';
import { World } from 'sim/world';
import type { SimEvent } from 'sim/world';

export function createHostSession(
  stats: Stats,
  targetCount: number,
  net: Net,
  snapEvery: number,
): Session & { lastAck(): number } {
  const w = new World(stats);
  const view = newRenderView();
  const sc = newScore();

  // TODO: build exactly the world createLocalSession builds — ship at the centre, then the ring
  void ARENA;
  void Ship;
  void spawnRing;
  void targetCount;
  void capture;

  let lastSeq = 0;
  let latched: Input = 0;

  // TODO: latch the newest { t: 'input' }; IGNORE a seq you have already passed
  net.onMsg = () => {};
  void latched;

  return {
    tick(k: Input): void {
      // TODO: apply the local number OR the latched remote one, step once, fold, capture
      // TODO: every snapEvery ticks, net.send(encodeSnap(w, lastSeq))
      void k;
      void DT;
      void stepWorld;
      void applyEvents;
      void encodeSnap;
      void snapEvery;
    },
    view(): RenderView {
      // A plain capture: the host has the authoritative world and never interpolates.
      return view;
    },
    events(): readonly SimEvent[] {
      return w.events;
    },
    score(): Score {
      return sc;
    },
    lastAck(): number {
      return lastSeq;
    },
  };
}
```

```test for=host
import { describe, expect, it } from 'vitest';
import { BASE } from 'core/constants';
import { IN_FIRE, IN_RIGHT } from 'core/input';
import { createHostSession } from 'game/host';
import type { Net, Link } from 'net/loopback';
import { createLink } from 'net/loopback';
import type { Msg, Snap } from 'net/protocol';
import { KIND_SHIP } from 'sim/object';

const stats = { ...BASE };

function solo(snapEvery = 3): { host: ReturnType<typeof createHostSession>; sent: Msg[]; net: Net } {
  const sent: Msg[] = [];
  const net: Net = { send: (m) => sent.push(m), onMsg: () => {} };
  return { host: createHostSession(stats, 6, net, snapEvery), sent, net };
}

describe('createHostSession conformance', () => {
  it('starts with one ship and the whole ring', () => {
    const { host } = solo();
    const v = host.view();
    expect(v.n).toBe(7);
    expect(v.objects.slice(0, v.n).filter((o) => o.kind === KIND_SHIP)).toHaveLength(1);
  });

  it('reports this tick\'s events and only this tick\'s', () => {
    const { host } = solo();
    host.tick(IN_FIRE);
    expect(host.events().filter((e) => e.t === 'fire')).toHaveLength(1);
    host.tick(0);
    expect(host.events().filter((e) => e.t === 'fire')).toHaveLength(0);
  });

  it('scores hits on the ring', () => {
    const { host } = solo();
    for (let i = 0; i < 400; i++) host.tick(IN_FIRE);
    expect(host.score().shots).toBeGreaterThan(0);
    expect(host.score().hits).toBeGreaterThan(0);
  });

  it('hands out the same RenderView object every frame', () => {
    const { host } = solo();
    expect(host.view()).toBe(host.view());
  });

  it('advances the view tick by exactly one per call', () => {
    const { host } = solo();
    const t0 = host.view().tick;
    host.tick(0);
    expect(host.view().tick).toBe(t0 + 1);
  });
});

describe('createHostSession authority', () => {
  it('ignores an input packet older than one it has already applied', () => {
    const { host, net } = solo();
    net.onMsg({ t: 'input', seq: 5, k: IN_RIGHT });
    net.onMsg({ t: 'input', seq: 3, k: 0 });
    host.tick(0);
    expect(host.lastAck()).toBe(5);
    // IN_RIGHT for one tick: 3.6/60 rad
    expect(host.view().objects[0].rot).toBeCloseTo(3.6 / 60, 9);
  });

  it('sends one snapshot every snapEvery ticks and stamps the tick it describes', () => {
    const { host, sent } = solo(3);
    for (let i = 0; i < 9; i++) host.tick(0);
    const snaps = sent.filter((m): m is Snap => m.t === 'snap');
    expect(snaps).toHaveLength(3);
    expect(snaps.map((s) => s.tick)).toEqual([3, 6, 9]);
  });

  it('acknowledges the highest seq it has seen at send time', () => {
    const { host, sent, net } = solo(1);
    net.onMsg({ t: 'input', seq: 11, k: 0 });
    host.tick(0);
    const snap = sent[0] as Snap;
    expect(snap.ack).toBe(11);
  });

  it('applies zero and never throws when nothing arrived', () => {
    const { host } = solo();
    expect(() => host.tick(0)).not.toThrow();
    expect(host.lastAck()).toBe(0);
  });

  it('runs over a real link without either side knowing', () => {
    const link: Link = createLink(60, 0, 0, 1);
    const host = createHostSession(stats, 4, link.a, 3);
    const seen: Msg[] = [];
    link.b.onMsg = (m) => seen.push(m);
    link.b.send({ t: 'input', seq: 1, k: IN_FIRE });
    for (let i = 0; i < 10; i++) {
      link.advance(1000 / 60);
      host.tick(0);
    }
    expect(host.lastAck()).toBe(1);
    expect(seen.filter((m) => m.t === 'snap').length).toBeGreaterThan(0);
  });
});
```

```hint for=host
The world is `createLocalSession`'s, character for character. Everything new is bookkeeping: the highest seq you have accepted, and the input that came with it.
```

```hint for=host
In `onMsg`, return early both for a message that is not an input and for a `seq` you have already passed. In `tick`, combine the argument with the latch bitwise, and send after `stepWorld` when `w.tick % snapEvery === 0` — so the snapshot is stamped with the tick it describes.
```

## Why this shape

Because only the host runs `stepWorld`, only the host resolves a collision, spawns a bullet or
applies damage. Nothing in this system needs consensus, voting, locking or a tie-break: a peer that
disagrees is wrong, and it finds out 20 times a second. That is the entire reason the next two
lessons can be about *smoothing* rather than about agreement.

The host does not interpolate, and that asymmetry is worth naming now. Its `view()` is a plain
`capture` straight off the world, because it has the state at the current tick — there is nothing
to interpolate between. Its display still runs at whatever rate the monitor runs at, so smoothing
between the 60 Hz simulation and the frame rate is still needed; it belongs to the **caller**,
which keeps two captures and `blend`s them with `makeStepper(...).alpha()` as the weight
([41-blend.md](41-blend.md)). A peer cannot do that, because it has no simulation to sample twice.
That is `64-reconcile.md`.

Count the difference between this file and `game/session.ts`: a message handler, two variables, one
`|`, and one `net.send`. Everything else is identical. That is what putting the seam at `Session`
in chapter 3 bought — the network arrives as an addition rather than a rewrite, and every consumer
downstream of `view()` never learns it happened. [Host and peer sessions in the shipped
game](../docs/#/sessions).
