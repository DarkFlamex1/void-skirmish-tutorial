import { describe, expect, it } from 'vitest';
import { ARENA, BASE } from 'core/constants';
import { IN_FIRE, IN_LEFT, IN_RIGHT, IN_THRUST } from 'core/input';
import { Bullet } from 'sim/bullet';
import { Ship } from 'sim/ship';
import { World } from 'sim/world';

const DT = 1 / 60;

/** A spread copy of BASE, so a test can retune one stat without touching the shared table. */
function arena(): { w: World; s: Ship } {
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

describe('Ship.step turning', () => {
  it('turns right at the tuned rate', () => {
    const { w, s } = arena();
    s.step(IN_RIGHT, w.stats, DT);
    // 3.6 rad/s for 1/60 s
    expect(s.rot).toBeCloseTo(3.6 / 60, 10);
  });

  it('cancels opposing turn bits exactly', () => {
    const { w, s } = arena();
    s.step(IN_LEFT | IN_RIGHT, w.stats, DT);
    expect(s.rot).toBe(0);
  });
});

describe('Ship.step velocity', () => {
  it('applies thrust and then drag, in that order', () => {
    const { w, s } = arena();
    s.step(IN_THRUST, w.stats, DT);
    // (420 / 60) * (1 - 0.6/60)
    expect(s.vx).toBeCloseTo((420 / 60) * (1 - 0.6 / 60), 9);
    expect(s.vy).toBe(0);
  });

  it('bleeds speed to drag when nothing is pressed', () => {
    const { w, s } = arena();
    s.vx = 100;
    s.step(0, w.stats, DT);
    // 100 * (1 - 0.6/60)
    expect(s.vx).toBeCloseTo(100 * (1 - 0.6 / 60), 10);
  });

  it('clamps speed uniformly without changing heading', () => {
    const { w, s } = arena();
    s.vx = 1000;
    s.step(0, w.stats, DT);
    expect(Math.hypot(s.vx, s.vy)).toBeCloseTo(600, 6);
  });

  it('integrates with the NEW velocity, not the old one', () => {
    const { w, s } = arena();
    s.vx = 60;
    s.step(0, w.stats, DT);
    // 800 + 60 * (1 - 0.6/60) / 60
    expect(s.x).toBeCloseTo(800 + (60 * (1 - 0.6 / 60)) / 60, 9);
  });
});

describe('Ship.step walls', () => {
  it('clamps to the left wall and reflects with restitution', () => {
    const { w, s } = arena();
    s.x = s.radius + 1;
    s.vx = -600;
    s.step(0, w.stats, DT);
    expect(s.x).toBe(s.radius);
    expect(s.vx).toBeGreaterThan(0);
    // 600 * (1 - 0.6/60) * 0.55
    expect(s.vx).toBeCloseTo(600 * (1 - 0.6 / 60) * 0.55, 9);
  });

  it('mirrors that behaviour on the other three walls', () => {
    const back = 600 * (1 - 0.6 / 60) * 0.55;

    const right = arena();
    right.s.x = ARENA.w - right.s.radius - 1;
    right.s.vx = 600;
    right.s.step(0, right.w.stats, DT);
    expect(right.s.x).toBe(ARENA.w - right.s.radius);
    expect(right.s.vx).toBeCloseTo(-back, 9);

    const top = arena();
    top.s.y = top.s.radius + 1;
    top.s.vy = -600;
    top.s.step(0, top.w.stats, DT);
    expect(top.s.y).toBe(top.s.radius);
    expect(top.s.vy).toBeCloseTo(back, 9);

    const bottom = arena();
    bottom.s.y = ARENA.h - bottom.s.radius - 1;
    bottom.s.vy = 600;
    bottom.s.step(0, bottom.w.stats, DT);
    expect(bottom.s.y).toBe(ARENA.h - bottom.s.radius);
    expect(bottom.s.vy).toBeCloseTo(-back, 9);
  });
});

describe('Ship.step cooldown and death', () => {
  it('counts the cooldown down and never below zero', () => {
    const { w, s } = arena();
    s.cool = 0.1;
    s.step(0, w.stats, DT);
    expect(s.cool).toBeCloseTo(0.1 - 1 / 60, 10);
    for (let i = 0; i < 10; i++) s.step(0, w.stats, DT);
    expect(s.cool).toBe(0);
  });

  it('freezes a dead ship but still records its input', () => {
    const { w, s } = arena();
    s.hp = 0;
    s.cool = 0.3;
    s.step(IN_THRUST | IN_RIGHT, w.stats, DT);
    expect(s.x).toBe(800);
    expect(s.y).toBe(450);
    expect(s.rot).toBe(0);
    expect(s.cool).toBe(0);
    expect(s.k).toBe(IN_THRUST | IN_RIGHT);
  });

  it('never spawns anything, however hard you hold fire', () => {
    const { w, s } = arena();
    for (let i = 0; i < 100; i++) s.step(IN_FIRE, w.stats, DT);
    w.flush();
    expect(w.objects).toHaveLength(1);
  });
});

describe('Ship.update firing', () => {
  it('spawns one bullet and emits one fire event', () => {
    const { w, s } = arena();
    s.k = IN_FIRE;
    s.update(DT, w);
    w.flush();
    expect(w.objects).toHaveLength(2);
    expect(w.events.filter((e) => e.t === 'fire')).toHaveLength(1);
  });

  it('fans a multi-shot symmetrically around the heading', () => {
    const { w, s } = arena();
    w.stats.bulletCount = 3;
    s.k = IN_FIRE;
    s.update(DT, w);
    w.flush();
    const shots = w.objects.filter((o): o is Bullet => o instanceof Bullet);
    expect(shots).toHaveLength(3);
    // SPREAD = 0.12 rad between adjacent shots, centred on rot = 0
    expect(Math.atan2(shots[0].vy, shots[0].vx)).toBeCloseTo(-0.12, 6);
    expect(Math.atan2(shots[1].vy, shots[1].vx)).toBeCloseTo(0, 6);
    expect(Math.atan2(shots[2].vy, shots[2].vx)).toBeCloseTo(0.12, 6);
    for (const b of shots) {
      expect(Math.hypot(b.vx, b.vy)).toBeCloseTo(700, 6);
      expect(b.owner).toBe(s.id);
    }
  });

  it('spawns at the muzzle, clear of the hull', () => {
    const { w, s } = arena();
    s.k = IN_FIRE;
    s.update(DT, w);
    w.flush();
    const b = w.objects.find((o): o is Bullet => o instanceof Bullet) as Bullet;
    // radius 14 + bulletRadius 4 + 1
    expect(b.x).toBeCloseTo(s.x + 19 * Math.cos(s.rot), 6);
    expect(b.y).toBeCloseTo(s.y + 19 * Math.sin(s.rot), 6);
  });

  it('does not add the ship velocity to the shot', () => {
    const { w, s } = arena();
    s.vx = 500;
    s.k = IN_FIRE;
    s.update(DT, w);
    w.flush();
    const b = w.objects.find((o): o is Bullet => o instanceof Bullet) as Bullet;
    expect(b.vx).toBeCloseTo(700, 6);
  });
});
