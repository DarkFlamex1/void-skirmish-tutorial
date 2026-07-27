import { describe, expect, it } from 'vitest';
import { ARENA, BASE_STATS, DT, WALL_BOUNCE } from '../core/constants';
import { IN_FIRE, IN_LEFT, IN_RIGHT, IN_THRUST } from '../core/types';
import type { Input, PlayerId, World } from '../core/types';
import type { ModifierPool } from '../content/schema';
import type { Player } from '../game/match';
import { createWorld, stepShip, stepWorld } from './step';

/** Hand-built so every expected number below is exact and independent of shipped content. */
const POOL: ModifierPool = {
  tough: {
    id: 'tough',
    name: 'Tough',
    desc: '+40 hp',
    maxStacks: 2,
    stats: { hpMax: { add: 40 } },
  },
  spread: {
    id: 'spread',
    name: 'Spread',
    desc: '+2 bullets',
    maxStacks: 1,
    stats: { bulletCount: { add: 2 } },
  },
  // bulletSpeed/lifetime are bent so a ricochet bullet can cross the arena three times
  // inside its own lifetime — that isolates death-by-bounce-exhaustion from death-by-age.
  ricochet: {
    id: 'ricochet',
    name: 'Ricochet',
    desc: '2 bounces, fast',
    maxStacks: 1,
    stats: { bulletBounces: { add: 2 }, bulletSpeed: { mul: 3 }, bulletLifetime: { mul: 2 } },
  },
  sticky: {
    id: 'sticky',
    name: 'Sticky',
    desc: 'mines last 4s',
    maxStacks: 1,
    stats: { stickyDuration: { add: 4 } },
  },
  warhead: {
    id: 'warhead',
    name: 'Warhead',
    desc: '70px splash',
    maxStacks: 1,
    stats: { explodeRadius: { add: 70 } },
  },
  seeker: {
    id: 'seeker',
    name: 'Seeker',
    desc: 'homes at 2.5 rad/s',
    maxStacks: 1,
    stats: { homing: { add: 2.5 } },
  },
};

const p = (id: PlayerId, team: 0 | 1, mods: string[] = []): Player => ({
  id,
  name: `p${id}`,
  team,
  mods,
});

/** One tick for the whole world with a per-player input map. */
const tick = (w: World, ks: Record<PlayerId, Input>) =>
  stepWorld(w, new Map(Object.entries(ks).map(([k, v]) => [Number(k), v])), DT);

describe('createWorld', () => {
  it('spawns each team on its own side, spread over the arena height', () => {
    const w = createWorld([p(0, 0), p(1, 1), p(2, 1)], POOL);
    const [a, b, c] = w.ships;

    expect(a.x).toBe(ARENA.w * 0.18);
    expect(a.y).toBe(ARENA.h / 2);
    expect(a.rot).toBe(0);

    expect(b.x).toBe(ARENA.w * 0.82);
    expect(b.y).toBe(ARENA.h / 3);
    expect(b.rot).toBe(Math.PI);

    expect(c.x).toBe(ARENA.w * 0.82);
    expect(c.y).toBe((ARENA.h * 2) / 3);

    for (const s of w.ships) {
      expect(s.vx).toBe(0);
      expect(s.vy).toBe(0);
      expect(s.cool).toBe(0);
      expect(s.k).toBe(0);
    }
    expect(w.tick).toBe(0);
    expect(w.bullets).toEqual([]);
    expect(w.nextBulletId).toBe(1);
  });

  it('resolves modifiers into stats and spawns at the resolved hpMax', () => {
    const w = createWorld([p(0, 0, ['tough', 'tough']), p(1, 1)], POOL);

    expect(w.stats[0].hpMax).toBe(BASE_STATS.hpMax + 80);
    expect(w.ships[0].hp).toBe(BASE_STATS.hpMax + 80);
    expect(w.stats[1].hpMax).toBe(BASE_STATS.hpMax);
    expect(w.ships[1].hp).toBe(BASE_STATS.hpMax);
  });
});

describe('stepShip', () => {
  it('accelerates monotonically under thrust and never exceeds maxSpeed', () => {
    const w = createWorld([p(0, 0)], POOL);
    const s = w.ships[0];
    const st = w.stats[0];

    let last = 0;
    for (let i = 0; i < 60; i++) {
      stepShip(s, IN_THRUST, st, DT);
      const sp = Math.hypot(s.vx, s.vy);
      expect(sp).toBeGreaterThan(last);
      expect(sp).toBeLessThanOrEqual(st.maxSpeed);
      last = sp;
    }
    // Thrust is along +X at rot 0, so all of it lands in vx.
    expect(s.vy).toBe(0);
    expect(s.vx).toBeGreaterThan(300);
  });

  it('clamps an overspeed ship to exactly maxSpeed', () => {
    const w = createWorld([p(0, 0)], POOL);
    const s = w.ships[0];
    const st = w.stats[0];
    s.vx = 4000;
    s.vy = 3000;

    stepShip(s, 0, st, DT);

    expect(Math.hypot(s.vx, s.vy)).toBeCloseTo(st.maxSpeed, 9);
    // direction preserved by the uniform scale
    expect(s.vy / s.vx).toBeCloseTo(3 / 4, 9);
  });

  it('bounces off the left wall: position clamped to radius, velocity reversed and damped', () => {
    const w = createWorld([p(0, 0)], POOL);
    const s = w.ships[0];
    const st = w.stats[0];
    s.x = st.radius + 1;
    s.vx = -600;

    stepShip(s, 0, st, DT);

    const afterDrag = -600 * (1 - st.drag * DT);
    expect(s.x).toBe(st.radius); // exactly on the wall, never past it
    expect(s.vx).toBeGreaterThan(0); // reversed
    expect(s.vx).toBeCloseTo(-afterDrag * WALL_BOUNCE, 9);
    expect(Math.abs(s.vx)).toBeLessThan(Math.abs(afterDrag)); // energy lost

    // and it does not stick: the next steps carry it away from the wall
    stepShip(s, 0, st, DT);
    expect(s.x).toBeGreaterThan(st.radius);
  });

  it('turns left and right at turnRate and records the applied input', () => {
    const w = createWorld([p(0, 0)], POOL);
    const s = w.ships[0];
    const st = w.stats[0];

    stepShip(s, IN_RIGHT, st, DT);
    expect(s.rot).toBeCloseTo(st.turnRate * DT, 12);
    expect(s.k).toBe(IN_RIGHT);

    stepShip(s, IN_LEFT, st, DT);
    expect(s.rot).toBeCloseTo(0, 12);

    stepShip(s, IN_LEFT | IN_RIGHT, st, DT);
    expect(s.rot).toBeCloseTo(0, 12); // opposing inputs cancel
  });

  it('never appends bullets, even with fire held — firing is stepWorld-only', () => {
    const w = createWorld([p(0, 0), p(1, 1)], POOL);
    const s = w.ships[0];
    const st = w.stats[0];

    for (let i = 0; i < 60; i++) stepShip(s, IN_THRUST | IN_FIRE, st, DT);

    expect(w.bullets).toHaveLength(0);
    expect(w.nextBulletId).toBe(1);
    expect(s.cool).toBe(0); // cooldown only ever decays here
  });

  it('freezes a dead ship but still records its input and clears the cooldown', () => {
    const w = createWorld([p(0, 0)], POOL);
    const s = w.ships[0];
    const st = w.stats[0];
    s.hp = 0;
    s.cool = 0.3;
    s.vx = 500;

    stepShip(s, IN_THRUST, st, DT);

    expect(s.k).toBe(IN_THRUST);
    expect(s.cool).toBe(0);
    expect(s.x).toBe(ARENA.w * 0.18);
    expect(s.vx).toBe(500);
    expect(s.rot).toBe(0);
  });
});

describe('stepWorld firing and collisions', () => {
  /** Shooter (team 0) at x=400, stationary enemy (team 1) 200 units to its right. */
  const duel = (mods: string[] = []) => {
    const w = createWorld([p(0, 0, mods), p(1, 1)], POOL);
    w.ships[0].x = 400;
    w.ships[0].y = 450;
    w.ships[0].rot = 0;
    w.ships[1].x = 600;
    w.ships[1].y = 450;
    return w;
  };

  it('spawns one bullet at the nose, without inheriting ship velocity', () => {
    const w = duel();
    const st = w.stats[0];
    w.ships[0].vx = 300;

    tick(w, { 0: IN_FIRE, 1: 0 });

    expect(w.bullets).toHaveLength(1);
    const b = w.bullets[0];
    expect(b.id).toBe(1);
    expect(w.nextBulletId).toBe(2);
    expect(b.owner).toBe(0);
    expect(b.team).toBe(0);
    // Spawned at the nose of the *stepped* ship, then advanced one bullet step.
    const nose = w.ships[0].x + st.radius + st.bulletRadius + 1;
    expect(nose).toBeGreaterThan(400 + st.radius); // the shooter did move this tick
    expect(b.x).toBeCloseTo(nose + st.bulletSpeed * DT, 6);
    expect(b.vx).toBeCloseTo(st.bulletSpeed, 9); // exactly bulletSpeed, not 300 + bulletSpeed
    expect(b.vy).toBeCloseTo(0, 9);
    expect(b.dmg).toBe(st.bulletDamage);
    expect(b.life).toBeCloseTo(st.bulletLifetime - DT, 9);
    expect(w.ships[0].cool).toBe(st.fireCooldown);
  });

  it('removes exactly bulletDamage hp on a hit and consumes the bullet', () => {
    const w = duel();
    const st = w.stats[0];

    for (let i = 0; i < 30; i++) tick(w, { 0: i === 0 ? IN_FIRE : 0, 1: 0 });

    expect(w.ships[1].hp).toBe(st.hpMax - st.bulletDamage);
    expect(w.bullets).toHaveLength(0);
    expect(w.ships[0].hp).toBe(st.hpMax); // shooter untouched
  });

  it('lets a same-team bullet pass straight through', () => {
    const w = createWorld([p(0, 0), p(1, 0)], POOL);
    w.ships[0].x = 400;
    w.ships[0].y = 450;
    w.ships[0].rot = 0;
    w.ships[1].x = 600;
    w.ships[1].y = 450;

    for (let i = 0; i < 30; i++) tick(w, { 0: i === 0 ? IN_FIRE : 0, 1: 0 });

    expect(w.ships[1].hp).toBe(w.stats[1].hpMax);
    // still flying well past the ally, so it was ignored rather than consumed
    expect(w.bullets).toHaveLength(1);
    expect(w.bullets[0].x).toBeGreaterThan(600);
  });

  it('kills in exactly five hits and never drives hp below zero', () => {
    const w = duel();
    const st = w.stats[0];
    const seen: number[] = [w.ships[1].hp];

    for (let i = 0; i < 240; i++) {
      tick(w, { 0: IN_FIRE, 1: 0 });
      expect(w.ships[1].hp).toBeGreaterThanOrEqual(0);
      if (w.ships[1].hp !== seen[seen.length - 1]) seen.push(w.ships[1].hp);
    }

    expect(seen).toEqual([100, 80, 60, 40, 20, 0]);
    expect(w.ships[1].hp).toBe(0);
    expect(st.hpMax / st.bulletDamage).toBe(5);
  });

  it('fires bulletCount bullets in a nose-centred fan', () => {
    const w = duel(['spread']);

    tick(w, { 0: IN_FIRE, 1: 0 });

    expect(w.bullets).toHaveLength(3);
    const angles = w.bullets.map((b) => Math.atan2(b.vy, b.vx));
    expect(angles[1]).toBeCloseTo(0, 9); // middle shot dead on the nose
    expect(angles[0]).toBeLessThan(angles[1]);
    expect(angles[2]).toBeGreaterThan(angles[1]);
    expect(angles[2] - angles[1]).toBeCloseTo(angles[1] - angles[0], 9);
  });

  it('expires bullets at the wall and advances the tick counter', () => {
    const w = duel();
    w.ships[1].x = 40; // out of the line of fire

    for (let i = 0; i < 200; i++) tick(w, { 0: i === 0 ? IN_FIRE : 0, 1: 0 });

    expect(w.tick).toBe(200);
    expect(w.bullets).toHaveLength(0);
    expect(w.ships[1].hp).toBe(w.stats[1].hpMax);
  });

  it('does not collide ships with each other', () => {
    const w = duel();
    w.ships[1].x = 400;
    w.ships[1].y = 450; // exactly on top of the shooter

    for (let i = 0; i < 30; i++) tick(w, { 0: IN_THRUST, 1: 0 });

    expect(w.ships[0].x).toBeGreaterThan(400); // flew straight through
    expect(w.ships[1].x).toBe(400);
    expect(w.ships[0].hp).toBe(w.stats[0].hpMax);
    expect(w.ships[1].hp).toBe(w.stats[1].hpMax);
  });
});

describe('bullet behaviours (each keyed off a stat crossing zero)', () => {
  it('bounces a ricochet bullet at full speed and kills it when the bounces run out', () => {
    const w = createWorld([p(0, 0, ['ricochet']), p(1, 1)], POOL);
    const st = w.stats[0];
    w.ships[0].x = 1500;
    w.ships[0].y = 450;
    w.ships[0].rot = 0;
    w.ships[1].x = 40; // out of the flight line
    w.ships[1].y = 100;

    tick(w, { 0: IN_FIRE, 1: 0 });
    expect(w.bullets[0].bounces).toBe(2);

    let flips = 0;
    let prev = Math.sign(w.bullets[0].vx);
    let death = -1;
    for (let i = 1; i < 400; i++) {
      tick(w, { 0: 0, 1: 0 });
      const b = w.bullets[0];
      if (b === undefined) {
        death = i;
        break;
      }
      const sign = Math.sign(b.vx);
      if (sign === prev) continue;
      prev = sign;
      flips++;
      expect(Math.abs(b.vx)).toBeCloseTo(st.bulletSpeed, 6); // no restitution for bullets
      expect(b.x).toBe(sign < 0 ? ARENA.w - b.r : b.r); // clamped inside, never past the wall
      expect(b.bounces).toBe(2 - flips);
    }

    expect(flips).toBe(2);
    expect(death).toBeGreaterThan(0);
    // Died on the third wall hit, not of old age.
    expect(death * DT).toBeLessThan(st.bulletLifetime);
  });

  it('turns a sticky bullet into a mine that still expires and still damages', () => {
    const w = createWorld([p(0, 0, ['sticky']), p(1, 1)], POOL);
    const st = w.stats[0];
    w.ships[0].x = 1500;
    w.ships[0].y = 450;
    w.ships[0].rot = 0;
    w.ships[1].x = 40;
    w.ships[1].y = 100;

    for (let i = 0; i < 20; i++) tick(w, { 0: i === 0 ? IN_FIRE : 0, 1: 0 });

    const mine = w.bullets[0];
    expect(mine.stuck).toBe(true);
    expect(mine.x).toBe(ARENA.w - mine.r);
    expect(mine.vx).toBe(0);
    expect(mine.vy).toBe(0);
    expect(mine.life).toBeLessThanOrEqual(st.stickyDuration);
    expect(mine.life).toBeGreaterThan(st.stickyDuration - 1);

    const { x, y, life } = mine;
    for (let i = 0; i < 10; i++) tick(w, { 0: 0, 1: 0 });
    expect(mine.x).toBe(x); // mines do not move
    expect(mine.y).toBe(y);
    expect(mine.life).toBeCloseTo(life - 10 * DT, 6); // but they do expire

    w.ships[1].x = x; // an enemy walks into it
    w.ships[1].y = y;
    tick(w, { 0: 0, 1: 0 });

    expect(w.ships[1].hp).toBe(w.stats[1].hpMax - st.bulletDamage);
    expect(w.bullets).toHaveLength(0);
  });

  it('splashes half damage onto other enemies and never onto allies', () => {
    const w = createWorld([p(0, 0, ['warhead']), p(1, 1), p(2, 1), p(3, 1), p(4, 0)], POOL);
    const st = w.stats[0];
    w.ships[0].x = 400;
    w.ships[0].y = 450;
    w.ships[0].rot = 0;
    w.ships[1].x = 600; // takes the direct hit
    w.ships[1].y = 450;
    w.ships[2].x = 600; // enemy inside the blast
    w.ships[2].y = 500;
    w.ships[3].x = 600; // enemy well outside it
    w.ships[3].y = 830;
    w.ships[4].x = 600; // ally inside the blast
    w.ships[4].y = 400;

    for (let i = 0; i < 40; i++) tick(w, { 0: i === 0 ? IN_FIRE : 0, 1: 0, 2: 0, 3: 0, 4: 0 });

    expect(w.ships[1].hp).toBe(w.stats[1].hpMax - st.bulletDamage);
    expect(w.ships[2].hp).toBe(w.stats[2].hpMax - st.bulletDamage / 2);
    expect(w.ships[3].hp).toBe(w.stats[3].hpMax);
    expect(w.ships[4].hp).toBe(w.stats[4].hpMax);
    expect(w.bullets).toHaveLength(0);
  });

  it('curves a homing bullet into an enemy a straight shot would miss', () => {
    const fireOffTarget = (mods: string[]) => {
      const w = createWorld([p(0, 0, mods), p(1, 1)], POOL);
      w.ships[0].x = 400;
      w.ships[0].y = 450;
      w.ships[0].rot = -0.6; // aimed well above the target
      w.ships[1].x = 900;
      w.ships[1].y = 450;
      for (let i = 0; i < 120; i++) tick(w, { 0: i === 0 ? IN_FIRE : 0, 1: 0 });
      return w;
    };

    expect(fireOffTarget([]).ships[1].hp).toBe(BASE_STATS.hpMax);
    expect(fireOffTarget(['seeker']).ships[1].hp).toBe(BASE_STATS.hpMax - BASE_STATS.bulletDamage);
  });
});
