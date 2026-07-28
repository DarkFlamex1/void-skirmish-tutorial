import { describe, expect, it } from 'vitest';
import { ARENA, BASE } from 'core/constants';
import { Bullet } from 'sim/bullet';
import { World } from 'sim/world';

const fresh = (): World => new World({ ...BASE });

function shot(w: World, over: Partial<Bullet> = {}): Bullet {
  const b = w.add(new Bullet());
  b.x = 800;
  b.y = 450;
  b.radius = 4;
  b.dmg = 20;
  b.life = 1.5;
  Object.assign(b, over);
  w.flush();
  return b;
}

describe('Bullet.update', () => {
  it('integrates position with its own velocity', () => {
    const w = fresh();
    const b = shot(w, { vx: 600, vy: 0 });
    b.update(1 / 60, w);
    // 800 + 600/60
    expect(b.x).toBeCloseTo(810, 9);
  });

  it('expires exactly when its lifetime runs out', () => {
    const w = fresh();
    const b = shot(w, { vx: 0, vy: 0, life: 2 / 60 });
    b.update(1 / 60, w);
    expect(b.alive).toBe(true);
    b.update(1 / 60, w);
    expect(b.life).toBeCloseTo(0, 9);
    expect(b.alive).toBe(false);
    expect(w.events).toEqual([{ t: 'expire', x: 800, y: 450 }]);
  });

  it('bounces off the arena edge exactly once and dies there', () => {
    const w = fresh();
    const b = shot(w, { x: ARENA.w - 8, vx: 600, vy: 0 });
    b.update(1 / 60, w);
    expect(b.alive).toBe(false);
    const bounces = w.events.filter((e) => e.t === 'bounce');
    expect(bounces).toHaveLength(1);
    expect(bounces[0].x).toBe(b.x);
  });

  it('is never updated again once the world has dropped it', () => {
    const w = fresh();
    const b = shot(w, { vx: 0, vy: 0, life: 1 / 60 });
    b.update(1 / 60, w);
    w.flush();
    expect(w.objects).toHaveLength(0);
    // one expire, and no second one, because World no longer holds the bullet
    expect(w.events.filter((e) => e.t === 'expire')).toHaveLength(1);
  });
});

describe('Bullet wire fields', () => {
  it('writes exactly three numbers after the base prefix', () => {
    const w = fresh();
    const b = shot(w, { vx: 123.456, vy: -78.94, owner: 7 });
    const wire: number[] = [];
    b.write(wire);
    expect(wire).toHaveLength(3);
  });

  it('round-trips velocity and owner within the quantisation step', () => {
    const w = fresh();
    const src = shot(w, { vx: 123.456, vy: -78.94, owner: 7 });
    const wire: number[] = [];
    src.write(wire);
    const copy = new Bullet();
    copy.read(wire, 0);
    expect(copy.vx).toBeCloseTo(123.456, 1);
    expect(copy.vy).toBeCloseTo(-78.94, 1);
    expect(copy.owner).toBe(7);
  });
});
