import { describe, expect, it } from 'vitest';
import { BASE, DT } from 'core/constants';
import { IN_FIRE, IN_LEFT, IN_RIGHT, IN_THRUST } from 'core/input';
import type { Input } from 'core/input';
import { Bullet } from 'sim/bullet';
import { GameObject, KIND_TARGET } from 'sim/object';
import type { Kind } from 'sim/object';
import { Ship } from 'sim/ship';
import { stepWorld } from 'sim/tick';
import { World } from 'sim/world';

class Counter extends GameObject {
  readonly kind: Kind = KIND_TARGET;
  ticks = 0;
  update(): void {
    this.ticks++;
  }
  write(): void {}
  read(): void {}
}

function crewed(): { w: World; s: Ship } {
  const w = new World({ ...BASE });
  const s = w.add(new Ship());
  s.x = 800;
  s.y = 450;
  s.radius = BASE.radius;
  s.hp = BASE.hpMax;
  s.hpMax = BASE.hpMax;
  w.flush();
  return { w, s };
}

/** 120 ticks of scripted input — the same shape as the peer-prediction proof in chapter 6. */
function script(seed: number): Input[] {
  const out: Input[] = [];
  for (let i = 0; i < 120; i++) {
    let k = 0;
    if ((i + seed) % 3 === 0) k |= IN_THRUST;
    if ((i + seed) % 5 === 0) k |= IN_LEFT;
    if ((i + seed) % 7 === 0) k |= IN_RIGHT;
    if ((i + seed) % 11 === 0) k |= IN_FIRE;
    out.push(k);
  }
  return out;
}

describe('stepWorld', () => {
  it('advances the tick counter by exactly one', () => {
    const { w } = crewed();
    stepWorld(w, DT);
    expect(w.tick).toBe(1);
    stepWorld(w, DT);
    expect(w.tick).toBe(2);
  });

  it('clears last tick\'s events before running this one', () => {
    const { w, s } = crewed();
    s.k = IN_FIRE;
    stepWorld(w, DT);
    expect(w.events.filter((e) => e.t === 'fire')).toHaveLength(1);
    s.k = 0;
    stepWorld(w, DT);
    expect(w.events.filter((e) => e.t === 'fire')).toHaveLength(0);
  });

  it('does not update an object spawned during the same pass', () => {
    const { w, s } = crewed();
    s.k = IN_FIRE;
    stepWorld(w, DT);
    const b = w.objects.find((o): o is Bullet => o instanceof Bullet) as Bullet;
    expect(b).toBeDefined();
    // untouched lifetime: it was born after the update pass had already read its length
    expect(b.life).toBe(BASE.bulletLifetime);
  });

  it('removes an object killed during the pass', () => {
    const { w } = crewed();
    const b = w.add(new Bullet());
    b.x = 800;
    b.y = 450;
    b.radius = 4;
    b.life = DT; // expires on its first update
    w.flush();
    expect(w.objects).toHaveLength(2);
    stepWorld(w, DT);
    expect(w.objects).toHaveLength(1);
  });

  it('never lets mid-pass growth extend the loop', () => {
    const { w, s } = crewed();
    const c = w.add(new Counter());
    w.flush();
    s.k = IN_FIRE;
    stepWorld(w, DT);
    expect(c.ticks).toBe(1);
  });

  it('is deterministic: identical worlds and identical input agree forever', () => {
    const a = crewed();
    const b = crewed();
    const ks = script(0);
    for (let i = 0; i < ks.length; i++) {
      a.s.k = ks[i];
      b.s.k = ks[i];
      stepWorld(a.w, DT);
      stepWorld(b.w, DT);
      expect(a.w.objects).toEqual(b.w.objects);
    }
  });

  it('diverges when the input differs, so the determinism test cannot pass on a stub', () => {
    const a = crewed();
    const b = crewed();
    const ks = script(0);
    for (let i = 0; i < ks.length; i++) {
      a.s.k = ks[i];
      b.s.k = i === 20 ? ks[i] | IN_THRUST | IN_RIGHT : ks[i];
      stepWorld(a.w, DT);
      stepWorld(b.w, DT);
    }
    expect(Math.hypot(a.s.x - b.s.x, a.s.y - b.s.y)).toBeGreaterThan(10);
  });
});
