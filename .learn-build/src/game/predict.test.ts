import { describe, expect, it } from 'vitest';
import { BASE, DT } from 'core/constants';
import { IN_FIRE, IN_LEFT, IN_RIGHT, IN_THRUST } from 'core/input';
import type { Input } from 'core/input';
import { pushInput, replay } from 'game/predict';
import type { History } from 'game/predict';
import { Ship } from 'sim/ship';
import { stepWorld } from 'sim/tick';
import { World } from 'sim/world';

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

function script(n: number): Input[] {
  const out: Input[] = [];
  for (let i = 0; i < n; i++) {
    let k = 0;
    if (i % 2 === 0) k |= IN_THRUST;
    if (i % 3 === 0) k |= IN_RIGHT;
    if (i % 7 === 0) k |= IN_LEFT;
    if (i % 5 === 0) k |= IN_FIRE;
    out.push(k);
  }
  return out;
}

function detach(src: Ship): Ship {
  const copy = new Ship();
  copy.id = src.id;
  copy.x = src.x;
  copy.y = src.y;
  copy.rot = src.rot;
  copy.vx = src.vx;
  copy.vy = src.vy;
  copy.cool = src.cool;
  copy.hp = src.hp;
  copy.hpMax = src.hpMax;
  copy.radius = src.radius;
  return copy;
}

describe('pushInput', () => {
  it('keeps only the newest entries', () => {
    const h: History = [];
    for (let i = 1; i <= 10; i++) pushInput(h, i, i, 4);
    expect(h.map((e) => e.seq)).toEqual([7, 8, 9, 10]);
  });
});

describe('replay', () => {
  it('reproduces the host trajectory to within 1e-6', () => {
    const { w, s } = crewed();
    const ks = script(30);
    const h: History = [];

    let snap: Ship | null = null;
    for (let i = 0; i < 30; i++) {
      pushInput(h, i + 1, ks[i], 120);
      if (i === 20) snap = detach(s);
      s.k = ks[i];
      stepWorld(w, DT);
    }

    const predicted = snap as Ship;
    // the host has already applied seqs 1..20, so replay everything after
    replay(predicted, h, 20, w.stats, DT);

    expect(Math.abs(predicted.x - s.x)).toBeLessThan(1e-6);
    expect(Math.abs(predicted.y - s.y)).toBeLessThan(1e-6);
    expect(Math.abs(predicted.vx - s.vx)).toBeLessThan(1e-6);
    expect(Math.abs(predicted.vy - s.vy)).toBeLessThan(1e-6);
    expect(Math.abs(predicted.rot - s.rot)).toBeLessThan(1e-6);
  });

  it('really has a window to replay, so the proof cannot pass on a stub', () => {
    const { w, s } = crewed();
    const ks = script(30);
    let snap: Ship | null = null;
    for (let i = 0; i < 30; i++) {
      if (i === 20) snap = detach(s);
      s.k = ks[i];
      stepWorld(w, DT);
    }
    const at20 = snap as Ship;
    expect(Math.hypot(s.x - at20.x, s.y - at20.y)).toBeGreaterThan(10);
  });

  it('holds up when the host reseeds it every five ticks', () => {
    const { w, s } = crewed();
    const ks = script(30);
    const h: History = [];
    const predicted = new Ship();
    predicted.radius = BASE.radius;
    predicted.hp = BASE.hpMax;
    predicted.hpMax = BASE.hpMax;
    predicted.x = 800;
    predicted.y = 450;

    for (let i = 0; i < 30; i++) {
      pushInput(h, i + 1, ks[i], 120);
      s.k = ks[i];
      stepWorld(w, DT);
      if ((i + 1) % 5 === 0) {
        predicted.x = s.x;
        predicted.y = s.y;
        predicted.rot = s.rot;
        predicted.vx = s.vx;
        predicted.vy = s.vy;
        predicted.cool = s.cool;
        replay(predicted, h, i + 1, w.stats, DT);
        expect(Math.abs(predicted.x - s.x)).toBeLessThan(1e-6);
        expect(Math.abs(predicted.rot - s.rot)).toBeLessThan(1e-6);
      }
    }
  });

  it('spawns nothing, however much of the history holds fire', () => {
    const { w, s } = crewed();
    const h: History = [];
    for (let i = 1; i <= 60; i++) pushInput(h, i, IN_FIRE, 120);
    const before = w.objects.length;
    replay(s, h, 0, w.stats, DT);
    w.flush();
    expect(w.objects).toHaveLength(before);
  });
});
