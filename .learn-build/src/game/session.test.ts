import { describe, expect, it } from 'vitest';
import { BASE } from 'core/constants';
import { IN_FIRE } from 'core/input';
import { createLocalSession } from 'game/session';
import { KIND_SHIP } from 'sim/object';

const stats = { ...BASE };

describe('createLocalSession', () => {
  it('starts with one ship and the whole ring', () => {
    const s = createLocalSession(stats, 6);
    const v = s.view();
    expect(v.n).toBe(7);
    expect(v.objects.slice(0, v.n).filter((o) => o.kind === KIND_SHIP)).toHaveLength(1);
  });

  it('reports this tick\'s events and only this tick\'s', () => {
    const s = createLocalSession(stats, 6);
    s.tick(IN_FIRE);
    expect(s.events().filter((e) => e.t === 'fire')).toHaveLength(1);
    s.tick(0);
    expect(s.events().filter((e) => e.t === 'fire')).toHaveLength(0);
  });

  it('scores hits on the ring the ship is already pointing at', () => {
    const s = createLocalSession(stats, 6);
    // rot 0 aims due +X, and spawnRing puts target 0 at (1088, 450)
    for (let i = 0; i < 400; i++) s.tick(IN_FIRE);
    expect(s.score().shots).toBeGreaterThan(0);
    expect(s.score().hits).toBeGreaterThan(0);
  });

  it('hands out the same RenderView object every frame', () => {
    const s = createLocalSession(stats, 6);
    expect(s.view()).toBe(s.view());
    s.tick(0);
    expect(s.view()).toBe(s.view());
  });

  it('advances the view tick by exactly one per call', () => {
    const s = createLocalSession(stats, 6);
    const t0 = s.view().tick;
    s.tick(0);
    expect(s.view().tick).toBe(t0 + 1);
    s.tick(0);
    expect(s.view().tick).toBe(t0 + 2);
  });
});
