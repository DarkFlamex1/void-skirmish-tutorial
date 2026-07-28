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
