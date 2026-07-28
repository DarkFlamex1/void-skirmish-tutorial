import { describe, expect, it } from 'vitest';
import { BASE } from 'core/constants';
import { KIND_SHIP } from 'sim/object';
import { Ship } from 'sim/ship';
import { spawnRing } from 'sim/target';
import { capture, copyInto, newRenderView } from 'sim/view';
import { World } from 'sim/world';

function populated(): World {
  const w = new World({ ...BASE });
  const s = w.add(new Ship());
  s.x = 800;
  s.y = 450;
  s.radius = BASE.radius;
  s.hp = 70;
  s.hpMax = 100;
  w.flush();
  spawnRing(w, 4, 60);
  w.tick = 12;
  return w;
}

describe('capture', () => {
  it('flattens every alive object into eight fields', () => {
    const w = populated();
    const v = newRenderView();
    capture(w, v);
    expect(v.n).toBe(5);
    expect(v.tick).toBe(12);
    const ship = v.objects[0];
    expect(ship.kind).toBe(KIND_SHIP);
    expect(ship.id).toBe(1);
    expect(ship.x).toBe(800);
    expect(ship.y).toBe(450);
    expect(ship.radius).toBe(BASE.radius);
    expect(ship.hp).toBe(70);
    expect(ship.hpMax).toBe(100);
  });

  it('drops dead objects from n but never shrinks the pool', () => {
    const w = populated();
    const v = newRenderView();
    capture(w, v);
    const pooled = v.objects.length;
    w.kill(w.objects[0]);
    w.flush();
    capture(w, v);
    expect(v.n).toBe(4);
    expect(v.objects).toHaveLength(pooled);
  });

  it('allocates nothing on a steady-state frame', () => {
    const w = populated();
    const v = newRenderView();
    capture(w, v);
    const pool = v.objects;
    const first = v.objects[0];
    for (let i = 0; i < 50; i++) capture(w, v);
    expect(v.objects).toBe(pool);
    expect(v.objects[0]).toBe(first);
  });
});

describe('copyInto', () => {
  it('produces field-equal but not identity-equal records', () => {
    const w = populated();
    const a = newRenderView();
    const b = newRenderView();
    capture(w, a);
    copyInto(a, b);
    expect(b.n).toBe(a.n);
    expect(b.objects[0]).not.toBe(a.objects[0]);
    expect(b.objects[0]).toEqual(a.objects[0]);

    a.objects[0].x = -999;
    expect(b.objects[0].x).toBe(800);
  });

  it('grows a smaller destination without losing anything', () => {
    const w = populated();
    const big = newRenderView();
    capture(w, big);
    const small = newRenderView();
    small.objects.push({ id: 0, kind: 0, x: 0, y: 0, rot: 0, radius: 0, hp: 0, hpMax: 0 });
    small.objects.push({ id: 0, kind: 0, x: 0, y: 0, rot: 0, radius: 0, hp: 0, hpMax: 0 });
    small.n = 2;
    copyInto(big, small);
    expect(small.n).toBe(5);
    expect(small.objects.length).toBeGreaterThanOrEqual(5);
    expect(small.objects[4]).toEqual(big.objects[4]);
  });
});
