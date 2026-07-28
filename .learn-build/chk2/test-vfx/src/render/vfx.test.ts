import { describe, expect, it } from 'vitest';
import { createVfx, onEvents, shakeOffset, stepVfx } from 'render/vfx';
import type { SimEvent } from 'sim/world';

const hit: SimEvent = { t: 'hit', x: 100, y: 100, dmg: 20, targetId: 1 };
const kill: SimEvent = { t: 'kill', x: 100, y: 100, targetId: 1 };

const live = (v: ReturnType<typeof createVfx>): number => v.particles.filter((p) => p.life > 0).length;

describe('particles', () => {
  it('spawns exactly eight on a hit', () => {
    const v = createVfx(512);
    onEvents(v, [hit]);
    expect(live(v)).toBe(8);
  });

  it('retires every particle once its lifetime is spent', () => {
    const v = createVfx(512);
    onEvents(v, [hit]);
    for (let i = 0; i < 60; i++) stepVfx(v, 1 / 60);
    expect(live(v)).toBe(0);
  });

  it('never grows the pool, however big the burst', () => {
    const v = createVfx(4);
    onEvents(v, [kill]);
    expect(v.particles).toHaveLength(4);
    expect(live(v)).toBe(4);
  });
});

describe('shake', () => {
  it('jumps to exactly 0.6 on a kill', () => {
    const v = createVfx(64);
    onEvents(v, [kill]);
    expect(v.shake).toBe(0.6);
  });

  it('decays to exactly zero inside a second', () => {
    const v = createVfx(64);
    onEvents(v, [kill]);
    for (let i = 0; i < 60; i++) stepVfx(v, 1 / 60);
    expect(v.shake).toBe(0);
  });

  it('offsets nothing when it is not shaking', () => {
    const v = createVfx(64);
    expect(shakeOffset(v)).toEqual({ x: 0, y: 0 });
  });

  it('is reproducible: same events in, same offsets out', () => {
    const a = createVfx(64);
    const b = createVfx(64);
    const seen: string[] = [];
    for (let i = 0; i < 40; i++) {
      const events: SimEvent[] = i === 3 || i === 17 ? [kill] : [];
      onEvents(a, events);
      onEvents(b, events);
      stepVfx(a, 1 / 60);
      stepVfx(b, 1 / 60);
      expect(shakeOffset(a)).toEqual(shakeOffset(b));
      seen.push(JSON.stringify(shakeOffset(a)));
    }
    // and it really did move, so the assertion above is not comparing zeros
    expect(new Set(seen).size).toBeGreaterThan(10);
  });
});
