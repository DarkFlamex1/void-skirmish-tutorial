import { describe, expect, it } from 'vitest';
import { GameObject, KIND_TARGET, Marker } from 'sim/object';
import type { Kind } from 'sim/object';
import type { World } from 'sim/world';

// Nothing in these tests touches the world, so a bare stand-in is enough and keeps this
// lesson independent of the next one.
const w = {} as World;

class Inert extends GameObject {
  readonly kind: Kind = KIND_TARGET;
  write(): void {}
  read(): void {}
}

describe('GameObject', () => {
  it('starts alive, unnamed and at the origin', () => {
    const m = new Marker();
    expect(m.alive).toBe(true);
    expect(m.id).toBe(0);
    expect(m.x).toBe(0);
    expect(m.y).toBe(0);
    expect(m.rot).toBe(0);
    expect(m.radius).toBe(0);
    expect(m.hp).toBe(0);
    expect(m.hpMax).toBe(0);
  });

  it('gives a subclass that overrides nothing a no-op update', () => {
    const o = new Inert();
    const before = { x: o.x, y: o.y, rot: o.rot, hp: o.hp };
    o.update(0.5, w);
    expect({ x: o.x, y: o.y, rot: o.rot, hp: o.hp }).toEqual(before);
  });

  it('gives a subclass that overrides nothing a no-op onHit', () => {
    const o = new Inert();
    o.hp = 40;
    o.onHit(10, o, w);
    expect(o.alive).toBe(true);
    expect(o.hp).toBe(40);
  });
});

describe('Marker', () => {
  it('advances 100 units per second in update', () => {
    const m = new Marker();
    m.update(0.5, w);
    expect(m.x).toBe(50);
  });

  it('dies on any hit', () => {
    const m = new Marker();
    m.onHit(10, new Marker(), w);
    expect(m.alive).toBe(false);
  });

  it('round-trips its own fields through write and read', () => {
    const src = new Marker();
    src.hp = 37;
    const wire: number[] = [];
    src.write(wire);
    const copy = new Marker();
    copy.read(wire, 0);
    expect(copy.hp).toBe(37);
  });
});
