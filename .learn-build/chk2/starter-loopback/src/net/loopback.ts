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
