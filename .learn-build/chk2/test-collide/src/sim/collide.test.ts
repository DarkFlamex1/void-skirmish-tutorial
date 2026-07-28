import { describe, expect, it } from 'vitest';
import { BASE } from 'core/constants';
import { Bullet } from 'sim/bullet';
import { collide } from 'sim/collide';
import { GameObject, KIND_TARGET } from 'sim/object';
import type { Kind } from 'sim/object';
import { World } from 'sim/world';

/**
 * Not `Target`. Nothing else in the course knows this class exists, and `sim/collide.ts` has
 * never heard of it — so a green suite IS the proof that collision is generic.
 */
class Dummy extends GameObject {
  readonly kind: Kind = KIND_TARGET;
  hits: number[] = [];
  by: GameObject | null = null;
  onHit(dmg: number, by: GameObject): void {
    this.hits.push(dmg);
    this.by = by;
  }
  write(): void {}
  read(): void {}
}

function stage(): World {
  return new World({ ...BASE });
}

function bulletAt(w: World, x: number, y: number, owner = 99): Bullet {
  const b = w.add(new Bullet());
  b.x = x;
  b.y = y;
  b.radius = 4;
  b.dmg = 20;
  b.life = 1;
  b.owner = owner;
  return b;
}

function dummyAt(w: World, x: number, y: number): Dummy {
  const d = w.add(new Dummy());
  d.x = x;
  d.y = y;
  d.radius = 20;
  d.hp = 60;
  d.hpMax = 60;
  return d;
}

describe('collide', () => {
  it('hands damage to a type it has never heard of', () => {
    const w = stage();
    const b = bulletAt(w, 100, 100);
    const d = dummyAt(w, 100, 100);
    w.flush();
    collide(w);
    expect(d.hits).toEqual([20]);
    expect(b.alive).toBe(false);
  });

  it('passes the bullet itself as the impact source', () => {
    const w = stage();
    const b = bulletAt(w, 100, 100);
    const d = dummyAt(w, 100, 100);
    w.flush();
    collide(w);
    expect(d.by).toBe(b);
  });

  it('spends one bullet on one victim', () => {
    const w = stage();
    bulletAt(w, 100, 100);
    const first = dummyAt(w, 100, 100);
    const second = dummyAt(w, 100, 100);
    w.flush();
    collide(w);
    expect(first.hits).toHaveLength(1);
    expect(second.hits).toHaveLength(0);
  });

  it('never hits its own owner', () => {
    const w = stage();
    const d = dummyAt(w, 100, 100);
    w.flush();
    const b = bulletAt(w, 100, 100, d.id);
    w.flush();
    collide(w);
    expect(d.hits).toHaveLength(0);
    expect(b.alive).toBe(true);
  });

  it('never hits another bullet', () => {
    const w = stage();
    const a = bulletAt(w, 100, 100, 1);
    const b = bulletAt(w, 100, 100, 2);
    w.flush();
    collide(w);
    expect(a.alive).toBe(true);
    expect(b.alive).toBe(true);
  });

  it('skips objects that are already dead', () => {
    const w = stage();
    bulletAt(w, 100, 100);
    const d = dummyAt(w, 100, 100);
    w.flush();
    w.kill(d);
    collide(w);
    expect(d.hits).toHaveLength(0);
  });

  it('skips bullets that are already dead', () => {
    const w = stage();
    const b = bulletAt(w, 100, 100);
    const d = dummyAt(w, 100, 100);
    w.flush();
    w.kill(b);
    collide(w);
    expect(d.hits).toHaveLength(0);
  });

  it('counts exact touching as a hit', () => {
    const w = stage();
    bulletAt(w, 100, 100);
    // centres 24 apart, radii 4 + 20 = 24
    const d = dummyAt(w, 124, 100);
    w.flush();
    collide(w);
    expect(d.hits).toEqual([20]);
  });
});
