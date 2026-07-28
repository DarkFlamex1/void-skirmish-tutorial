import { describe, expect, it } from 'vitest';
import { BASE } from 'core/constants';
import { IN_FIRE } from 'core/input';
import { Bullet } from 'sim/bullet';
import { KIND_TARGET } from 'sim/object';
import { Ship } from 'sim/ship';
import { Target, spawnRing } from 'sim/target';
import { stepWorld } from 'sim/tick';
import { World } from 'sim/world';
import { decodeSnap, encodeSnap } from 'net/protocol';

function host(): World {
  const w = new World({ ...BASE });
  const s = w.add(new Ship());
  s.x = 800;
  s.y = 450;
  s.rot = 0.6180339887;
  s.radius = BASE.radius;
  s.hp = 80;
  s.hpMax = 100;
  w.flush();
  spawnRing(w, 4, 60);
  return w;
}

describe('encodeSnap / decodeSnap', () => {
  it('round-trips a whole world into an empty one', () => {
    const a = host();
    const b = new World({ ...BASE });
    decodeSnap(encodeSnap(a, 0), b);

    expect(b.objects).toHaveLength(a.objects.length);
    expect(b.objects.map((o) => o.id)).toEqual(a.objects.map((o) => o.id));
    expect(b.objects.map((o) => o.kind)).toEqual(a.objects.map((o) => o.kind));
    for (let i = 0; i < a.objects.length; i++) {
      expect(b.objects[i].x).toBeCloseTo(a.objects[i].x, 1);
      expect(b.objects[i].y).toBeCloseTo(a.objects[i].y, 1);
    }
  });

  it('never quantises rotation', () => {
    const a = host();
    const b = new World({ ...BASE });
    decodeSnap(encodeSnap(a, 0), b);
    expect(b.objects[0].rot).toBe(a.objects[0].rot);
  });

  it('mutates existing objects in place instead of replacing them', () => {
    const a = host();
    const b = new World({ ...BASE });
    decodeSnap(encodeSnap(a, 0), b);
    const before = b.byId(1);
    a.objects[0].x = 1234;
    decodeSnap(encodeSnap(a, 0), b);
    expect(b.byId(1)).toBe(before);
    expect(b.byId(1)?.x).toBeCloseTo(1234, 1);
  });

  it('leaves nextId untouched, so host and peer can never collide on ids', () => {
    const a = host();
    const b = new World({ ...BASE });
    expect(b.nextId).toBe(1);
    decodeSnap(encodeSnap(a, 0), b);
    expect(b.nextId).toBe(1);
  });

  it('drops an object the snapshot no longer mentions', () => {
    const a = host();
    const b = new World({ ...BASE });
    decodeSnap(encodeSnap(a, 0), b);
    const gone = a.objects[a.objects.length - 1].id;
    a.kill(a.objects[a.objects.length - 1]);
    a.flush();
    decodeSnap(encodeSnap(a, 0), b);
    expect(b.byId(gone)).toBeUndefined();
  });

  it('builds a new entity with the right constructor', () => {
    const a = host();
    const s = a.objects[0] as Ship;
    s.k = IN_FIRE;
    stepWorld(a, 1 / 60);

    const b = new World({ ...BASE });
    decodeSnap(encodeSnap(a, 0), b);
    const shot = b.objects.find((o) => o instanceof Bullet);
    expect(shot).toBeInstanceOf(Bullet);
    expect(shot?.id).toBe(a.objects.find((o) => o instanceof Bullet)?.id);
  });

  it('carries a Target\'s health in the base prefix even though its own write is empty', () => {
    const a = host();
    const t = a.objects[1] as Target;
    t.hp = 20;
    const b = new World({ ...BASE });
    decodeSnap(encodeSnap(a, 0), b);
    const copy = b.byId(t.id);
    expect(copy).toBeInstanceOf(Target);
    expect(copy?.kind).toBe(KIND_TARGET);
    expect(copy?.hp).toBeCloseTo(20, 1);
  });

  it('is less than half the size of the objects it describes', () => {
    const w = new World({ ...BASE });
    for (let i = 0; i < 20; i++) {
      const b = w.add(new Bullet());
      b.x = 100 + i;
      b.y = 200;
      b.vx = 700;
      b.radius = 4;
      b.dmg = 20;
      b.life = 1.5;
      b.owner = 1;
    }
    w.flush();
    const wire = JSON.stringify(encodeSnap(w, 0)).length;
    const naive = JSON.stringify(w.objects).length;
    expect(wire).toBeLessThan(naive / 2);
  });
});
