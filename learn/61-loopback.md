# 28. A transport you can reproduce

`createLink` joins two `Net` endpoints through one queue and one virtual clock. It adds latency,
jitter and packet loss on demand, and it draws all of it from a seed, so the same run produces the
same numbers every time. The constraint: you cannot debug netcode you cannot reproduce, and a
transport driven by wall-clock timers is not reproducible.

## What you're building

```ts
export type Net = { send(m: Msg): void; onMsg: (m: Msg) => void };
export type Link = { a: Net; b: Net; advance(ms: number): void };

export function createLink(latencyMs: number, jitterMs: number, drop: number, seed: number): Link;
```

1. `send` delivers nothing. It draws `rand()` once and returns without queueing when that draw is
   below `drop`; otherwise it queues the message with a due time of `clock + latencyMs` plus
   jitter.
2. Jitter is a second draw mapped to `(rand() * 2 - 1) * jitterMs`, and is skipped entirely when
   `jitterMs` is 0 — one draw per send on a jitter-free link, two on a jittery one.
3. `advance(ms)` moves the virtual clock forward, then delivers every message whose due time is at
   or before the clock, in due-time order, with send order breaking ties.
4. Delivery calls the *other* endpoint: `a.send` reaches `b.onMsg`, `b.send` reaches `a.onMsg`.
5. No wall clock, no timers, no `Math.random`. The link moves only when the caller advances it.

## Background

`mulberry32` is given to you rather than written by you — the lesson is the queue, not the
bit-twiddling. What matters about it is that it is a pure function of its own state: two links
built with seed 1 draw the identical sequence of numbers forever. The suite leans on that hard. It
builds two independent links with `drop: 0.5`, feeds each the same 1000 messages, and asserts the
two receivers saw the same count and the same seqs in the same order. A 50% loss rate that you can
re-run is a test; the same loss rate out of `Math.random` is an anecdote.

### Why a virtual clock

A link built on `setTimeout` needs real time to pass. Asserting a 100 ms latency would cost 100 ms
of wall clock per case and would go flaky the moment the machine is busy. `advance` replaces that
with arithmetic: `advance(99)` then `advance(1)` is an exact statement about a 100 ms link, it runs
in microseconds, and it cannot fail because a CI box was under load.

```mermaid
graph LR
  S["a.send(m)"] --> D{"rand() &lt; drop"}
  D -->|yes| X["dropped, no trace"]
  D -->|no| Q["queue at = clock + latency ± jitter"]
  A["advance(ms)"] --> C["clock += ms"]
  C --> O["sort by at, then by send order"]
  O --> W{"head.at &lt;= clock"}
  W -->|yes| B["b.onMsg(m)"]
  B --> W
  W -->|no| I["wait for the next advance"]
```

### Order, and the tie-break

Jitter is allowed to reorder messages — real networks do, and a peer that cannot cope with a
reordered input packet is a peer that breaks in the field. A tie is different. Two messages that
land on the same due time must arrive in the order they were sent, so each queued item carries a
monotonically increasing `order` and the comparator falls back to it. Writing the tie-break down
states the intent in the code, instead of leaving it to depend on sort stability and on the
accidental history of the queue array.

The jitter is symmetric, so the earliest a message can arrive is `latencyMs - jitterMs`. With
`latency 100, jitter 40` that floor is 60 ms, and the suite fires 200 messages and advances 59.9 ms
to prove nothing beat it.

What this link deliberately does not model: bandwidth, duplication, corruption, and the
head-of-line blocking a *reliable* ordered channel imposes. It models an unreliable unordered
channel — loss and reorder — which is the mode this kind of game traffic wants anyway.

### API reference

|Symbol|Purpose|Reference|
|---|---|---|
|`Msg`|The union the link carries; the link never inspects it|[60-protocol.md](60-protocol.md)|
|`Array.prototype.sort`|Orders the queue by due time, then by send order|[MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/sort)|
|`Array.prototype.shift`|Takes the due head off the front of the queue|[MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/shift)|
|`Math.imul`|32-bit multiply, the reason `mulberry32` stays in integer range|[MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/imul)|
|`RTCDataChannel`|What this stands in for once the game is real|[MDN](https://developer.mozilla.org/en-US/docs/Web/API/RTCDataChannel)|

## Your turn

```exercise id=loopback path=net/loopback.ts env=worker
import type { Msg } from 'net/protocol';

export type Net = { send(m: Msg): void; onMsg: (m: Msg) => void };

export type Link = { a: Net; b: Net; advance(ms: number): void };

/** Given to you, not written by you: the lesson is the queue, not the bit-twiddling. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createLink(latencyMs: number, jitterMs: number, drop: number, seed: number): Link {
  const rand = mulberry32(seed);
  let clock = 0;

  // TODO: a queue of { at, order, to, m }
  // TODO: send -> maybe drop (rand() < drop), else queue at clock + latency +/- jitter
  // TODO: advance(ms) -> move the clock, then deliver everything due, in DUE-TIME order,
  // TODO:   with send order breaking ties
  void rand;
  void clock;
  void latencyMs;
  void jitterMs;
  void drop;

  const a: Net = { send: () => {}, onMsg: () => {} };
  const b: Net = { send: () => {}, onMsg: () => {} };
  return { a, b, advance: () => {} };
}
```

```test for=loopback
import { describe, expect, it } from 'vitest';
import { createLink } from 'net/loopback';
import type { Msg } from 'net/protocol';

const input = (seq: number): Msg => ({ t: 'input', seq, k: seq & 15 });

function wired(latency: number, jitter: number, drop: number, seed = 1): { link: ReturnType<typeof createLink>; got: Msg[] } {
  const link = createLink(latency, jitter, drop, seed);
  const got: Msg[] = [];
  link.b.onMsg = (m) => got.push(m);
  return { link, got };
}

describe('createLink', () => {
  it('delivers nothing before the latency has elapsed', () => {
    const { link, got } = wired(100, 0, 0);
    link.a.send(input(1));
    link.advance(99);
    expect(got).toHaveLength(0);
    link.advance(1);
    expect(got).toHaveLength(1);
  });

  it('preserves the gap and the order between two sends', () => {
    const { link, got } = wired(100, 0, 0);
    link.a.send(input(1));
    link.advance(10);
    link.a.send(input(2));
    link.advance(90);
    expect(got).toHaveLength(1);
    link.advance(10);
    expect(got).toHaveLength(2);
    expect(got.map((m) => (m.t === 'input' ? m.seq : -1))).toEqual([1, 2]);
  });

  it('delivers nothing at all on a fully broken link', () => {
    const { link, got } = wired(100, 0, 1);
    for (let i = 0; i < 50; i++) link.a.send(input(i));
    link.advance(10000);
    expect(got).toHaveLength(0);
  });

  it('is reproducible: same seed, same losses, same sequence', () => {
    const one = wired(80, 20, 0.5, 1);
    const two = wired(80, 20, 0.5, 1);
    for (let i = 0; i < 1000; i++) {
      one.link.a.send(input(i));
      two.link.a.send(input(i));
      one.link.advance(1);
      two.link.advance(1);
    }
    one.link.advance(1000);
    two.link.advance(1000);
    expect(one.got).toHaveLength(two.got.length);
    expect(one.got.map((m) => (m.t === 'input' ? m.seq : -1))).toEqual(two.got.map((m) => (m.t === 'input' ? m.seq : -1)));
  });

  it('never delivers earlier than latency minus jitter', () => {
    const { link, got } = wired(100, 40, 0, 7);
    for (let i = 0; i < 200; i++) link.a.send(input(i));
    link.advance(59.9);
    expect(got).toHaveLength(0);
  });

  it('carries traffic in both directions', () => {
    const link = createLink(50, 0, 0, 3);
    const toA: Msg[] = [];
    link.a.onMsg = (m) => toA.push(m);
    link.b.send(input(9));
    link.advance(50);
    expect(toA).toHaveLength(1);
  });
});
```

```hint for=loopback
`send` decides *when*, never *whether it has arrived*. Delivery happens inside `advance`, off a virtual clock that only the caller moves.
```

```hint for=loopback
Each queued item needs a due time and a monotonic send counter; sort by the first with the second as tie-break, then `shift` while the head is due. Draw for the drop test before the jitter draw, and skip the jitter draw entirely when `jitterMs` is 0 — the number and order of draws is what the reproducibility test pins down.
```

## Why this shape

A netcode bug that appears once in fifty runs is not a bug you can fix; it is a rumour. Seeding the
link converts it into a case: the same seed, the same drops, the same reordering, the same failure,
every time, in milliseconds. Every behaviour in the four lessons that follow — a stale input
packet, a snapshot that arrives out of order, a 200 ms round trip, a 30% loss rate — is asserted
against this link with an exact expected number, and none of it needs two browser tabs.

`Net` is deliberately two functions and nothing else. Because that is the whole surface, neither
session can learn what is carrying it: the last case in this suite hands a host one end of a real
`Link` and it behaves identically. The real transport in `src/net/peer.ts` presents a wider
version of the same idea — `send(to, m)`, `toHost(m)`, `onMsg(from, m)` — over WebRTC data
channels, and swapping it in is a constructor argument, not a rewrite.
[The real transport, and the PeerJS quirks it has to survive](../docs/#/networking) ·
[how the shipped game tests this kind of thing](../docs/#/testing).
