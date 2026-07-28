import { describe, expect, it } from 'vitest';
import { BASE } from 'core/constants';
import { Bullet } from 'sim/bullet';
import { RESPAWN_S, Target, spawnRing } from 'sim/target';
import { World } from 'sim/world';

const fresh = (): World => new World({ ...BASE });

function shooter(w: World, x: number, y: number): Bullet {
  const b = new Bullet();
  b.x = x;
  b.y = y;
  b.dmg = 20;
  return b;
}

describe('spawnRing', () => {
  it('places the requested count on a circle around the arena centre', () => {
    const w = fresh();
    const ts = spawnRing(w, 4, 60);
    expect(ts).toHaveLength(4);
    for (const t of ts) {
      expect(t.hp).toBe(60);
      expect(t.hpMax).toBe(60);
      expect(t.radius).toBe(20);
    }
    // World.nextId starts at 1, so the ids are 1..4 — not 0-based
    expect(ts.map((t) => t.id)).toEqual([1, 2, 3, 4]);
  });

  it('starts the ring at angle zero, due +X of the centre', () => {
    const w = fresh();
    const ts = spawnRing(w, 4, 60);
    // 800 + 288, 450 + 0
    expect(ts[0].x).toBeCloseTo(1088, 6);
    expect(ts[0].y).toBeCloseTo(450, 6);
  });

  it('leaves the world usable straight away', () => {
    const w = fresh();
    spawnRing(w, 3, 60);
    expect(w.objects).toHaveLength(3);
    expect(w.byId(1)).toBeDefined();
  });
});

describe('Target.onHit', () => {
  it('takes damage and reports the impact position, not its own', () => {
    const w = fresh();
    const t = spawnRing(w, 1, 60)[0];
    const b = shooter(w, 111, 222);
    t.onHit(20, b, w);
    expect(t.hp).toBe(40);
    const hits = w.events.filter((e) => e.t === 'hit');
    expect(hits).toHaveLength(1);
    expect(hits[0]).toEqual({ t: 'hit', x: 111, y: 222, dmg: 20, targetId: t.id });
    expect(w.events.filter((e) => e.t === 'kill')).toHaveLength(0);
  });

  it('emits hit AND kill on the blow that empties it, and stays in the world', () => {
    const w = fresh();
    const t = spawnRing(w, 1, 40)[0];
    const b = shooter(w, 5, 6);
    t.onHit(20, b, w);
    t.onHit(20, b, w);
    expect(t.hp).toBe(0);
    expect(t.alive).toBe(true);
    expect(w.events.filter((e) => e.t === 'hit')).toHaveLength(2);
    expect(w.events.filter((e) => e.t === 'kill')).toHaveLength(1);
  });
});

describe('Target.update', () => {
  it('stays down until the respawn timer elapses, then comes back whole', () => {
    const w = fresh();
    const t = spawnRing(w, 1, 60)[0];
    t.onHit(60, shooter(w, 0, 0), w);
    expect(t.hp).toBe(0);

    // 2.9 s: 174 ticks of 1/60
    for (let i = 0; i < 174; i++) t.update(1 / 60, w);
    expect(t.hp).toBe(0);

    // past 3.0 s
    for (let i = 0; i < 7; i++) t.update(1 / 60, w);
    expect(t.hp).toBe(60);
    expect(t.respawn).toBe(0);
  });

  it('respawns on the exact boundary when the clock is exact', () => {
    const w = fresh();
    const t = spawnRing(w, 1, 60)[0];
    t.onHit(60, shooter(w, 0, 0), w);
    for (let i = 0; i < RESPAWN_S; i++) t.update(1, w);
    expect(t.hp).toBe(60);
  });

  it('never starts the timer on a living target', () => {
    const w = fresh();
    const t = spawnRing(w, 1, 60)[0];
    for (let i = 0; i < 600; i++) t.update(1 / 60, w);
    expect(t.respawn).toBe(0);
    expect(t.hp).toBe(60);
  });
});

describe('Target wire fields', () => {
  it('writes nothing of its own', () => {
    const t = new Target();
    const wire: number[] = [];
    t.write(wire);
    expect(wire).toHaveLength(0);
  });
});
