import type { Msg } from 'net/protocol';

export type Net = { send(m: Msg): void; onMsg: (m: Msg) => void };

export type Link = { a: Net; b: Net; advance(ms: number): void };

/**
 * A tiny seeded PRNG. Given to you rather than written by you: the point of this lesson is the
 * queue, not the bit-twiddling. Two links built with the same seed behave identically forever,
 * which is what turns a netcode heisenbug into a failing test.
 */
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

type Queued = { at: number; order: number; to: Net; m: Msg };

export function createLink(latencyMs: number, jitterMs: number, drop: number, seed: number): Link {
  const rand = mulberry32(seed);
  const queue: Queued[] = [];
  let clock = 0;
  let order = 0;

  function enqueue(to: Net, m: Msg): void {
    if (rand() < drop) return;
    const jitter = jitterMs > 0 ? (rand() * 2 - 1) * jitterMs : 0;
    queue.push({ at: clock + latencyMs + jitter, order: order++, to, m });
  }

  const a: Net = { send: (m) => enqueue(b, m), onMsg: () => {} };
  const b: Net = { send: (m) => enqueue(a, m), onMsg: () => {} };

  return {
    a,
    b,
    advance(ms: number): void {
      clock += ms;
      // Due-time order, with send order breaking ties: jitter may reorder, a tie may not.
      queue.sort((p, q) => p.at - q.at || p.order - q.order);
      while (queue.length > 0 && queue[0].at <= clock) {
        const item = queue.shift() as Queued;
        item.to.onMsg(item.m);
      }
    },
  };
}
