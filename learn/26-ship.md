# 12. The driven object

The driven entity, and the most demanding exercise in the course. It is split in two on purpose:
`step` is pure kinematics and never touches the world, `update` calls `step` and then fires. A
peer replays `step` and only `step`, so reconciliation can never spawn a bullet the host did not
authorise — the invariant every later prediction lesson is built on.

## What you're building

```ts
export class Ship extends GameObject {
  readonly kind = KIND_SHIP;

  vx = 0;
  vy = 0;
  cool = 0;      // seconds until the next shot is allowed
  k: Input = 0;  // the input latched for this tick

  /** Kinematics only. This method must never touch the world. */
  step(k: Input, st: Stats, dt: number): void { /* … */ }

  update(dt: number, w: World): void { /* … */ }
  tryFire(w: World): void { /* … */ }

  write(out: number[]): void { /* … */ }
  read(t: readonly number[], i: number): void { /* … */ }
}
```

`x`, `y`, `rot`, `radius`, `hp` and `hpMax` come from `GameObject`. Note that `step` takes its
stats as an argument and has no `World` in scope: the rule that it must not touch the world is
enforced by the parameter list, not by a comment.

1. `step(k, st, dt)` runs nine things in exactly this order:
   1. `this.k = k` — recorded even on a dead ship, so a remote thrust flame stays correct.
   2. If `hp <= 0`, set `cool = 0` and return. A dead ship freezes: position, velocity and
      rotation all hold.
   3. Turn: `rot += (right − left) * st.turnRate * dt`, where each term is 1 or 0. Both bits held
      cancels to exactly 0.
   4. Thrust, only while `IN_THRUST` is held, along the **post-turn** heading:
      `vx += cos(rot) * st.thrust * dt`, `vy += sin(rot) * st.thrust * dt`.
   5. Drag: `vx` and `vy` both multiplied by `1 - st.drag * dt`.
   6. Speed clamp: if `hypot(vx, vy)` exceeds `st.maxSpeed`, scale **both** components by
      `st.maxSpeed / speed`. A uniform scale, so the heading survives.
   7. Integrate with the **new** velocity: `x += vx * dt`, `y += vy * dt`.
   8. Per axis: clamp the position to `radius` from the wall, **then** flip that axis's velocity
      to `-v * WALL_BOUNCE`.
   9. `cool = Math.max(0, cool - dt)`.
2. `update(dt, w)` calls `this.step(this.k, w.stats, dt)` and then, if `IN_FIRE` is set in
   `this.k`, calls `this.tryFire(w)`. Those two lines are the whole method.
3. `tryFire(w)` returns immediately when `hp <= 0` or `cool > 0`. Otherwise it sets
   `cool = w.stats.fireCooldown` and spawns `w.stats.bulletCount` bullets through `w.add`.
4. Each bullet starts at the muzzle: `radius + bulletRadius + 1` px along `rot` from the ship's
   centre. Its angle is `rot + SPREAD * (i - (n - 1) / 2)` and its speed is `bulletSpeed`. **None
   of the ship's velocity is added.**
5. Each bullet gets `owner = this.id`, plus `dmg`, `life` and `radius` from `w.stats` —
   `bulletDamage`, `bulletLifetime`, `bulletRadius`.
6. One `{ t: 'fire', x, y, rot }` per volley, from the ship's own position, after the loop — not
   one per bullet.
7. `write` pushes `q1(vx)`, `q1(vy)`, `k`. `read` assigns the same three in the same order.

## Background

### The split

```mermaid
graph LR
  tick["sim/tick.ts stepWorld"] --> update["Ship.update"]
  update --> step["Ship.step"]
  update --> fire["Ship.tryFire"]
  fire --> world["World.add · World.emit"]
  peer["game/predict.ts replay"] --> step
```

`step` sits below the world. It reads a `Stats` object and an input number and writes only its own
fields, so there is nothing it could spawn, kill or emit even by accident. `tryFire` sits above
the world and does nothing else: it is the only method on this class that can change the object
list. `update` is the one place the two halves meet, and it is two lines long.

### The order is load-bearing

**Turn before thrust.** Thrust uses the heading computed this tick, so holding a turn and thrust
together curves. Reverse them and the ship accelerates along last tick's heading — a one-tick lag
that is visible at 60 Hz.

**Thrust before drag.** Drag is applied to the velocity that already includes this tick's thrust.
One tick of `IN_THRUST` from rest at `rot = 0` gives `(420 / 60) × (1 − 0.6 / 60) = 6.93` px/s, and
the test pins that to nine decimals. Swap the two and the answer is exactly 7 — a 1 % error every
tick, which is enough to walk a peer's ship away from the host's inside a second.

**Integrate with the new velocity.** From `vx = 60` with nothing pressed, drag brings the velocity
to `60 × 0.99 = 59.4` and the position moves by `59.4 / 60 = 0.99` px, not 1. Using the old
velocity would be a different integrator with a different trajectory, and both machines have to
pick the same one.

**Clamp position, then flip velocity, per axis.** The position is pinned to exactly `radius` first,
so a ship can never end a tick outside the arena however fast it arrived — no tunnelling. Then that
axis's velocity becomes `-v * 0.55`. Do it the other way round and the ship ends the tick outside
the wall with an inward velocity; if that velocity is small the same test fires again next tick and
the ship sticks to the wall, flipping sign forever. A ship reaching the left wall at 600 px/s
leaves at `600 × (1 − 0.6 / 60) × 0.55 = 326.7` px/s — drag first, then restitution. The axes are
handled separately because a corner hit has to reflect both components; one combined test would
reflect only one of them.

**Cooldown last.** It decays whatever the input is, and step 2 clears it on a dead ship, so
respawning never inherits a stale cooldown. Ten ticks of `dt = 1/60` take a `cool` of 0.1 to
exactly 0 and no lower.

### Firing

The muzzle offset is `14 + 4 + 1 = 19` px with `BASE`. `collide` already refuses to hit a bullet's
owner, so the offset is not what keeps you safe; it is what makes a shot look like it left the
barrel, and what stops a point-blank shot from being born on the far side of what it is aimed at.

The fan angle `SPREAD * (i - (n - 1) / 2)` is symmetric about the heading for any count. One bullet
gets an offset of 0. Three get −0.12, 0 and +0.12 rad, which the test reads back with `Math.atan2`.
Two would get ±0.06.

Bullets do not inherit ship velocity. Every shot leaves at exactly 700 px/s along its fan angle,
and the test proves it by giving the ship `vx = 500` and expecting 700, not 1200. Since `maxSpeed`
is 600 and `bulletSpeed` is 700, a ship can never outrun its own shots. Inheriting velocity would
be more physical and would cost two things: a ship flying backwards at 600 would fire shots that
crawl at 100, and the shot's initial state would depend on the shooter's predicted velocity, so a
peer 2 px/s off the host would predict every bullet in the wrong place forever.

All tuning is read from `w.stats` at the moment of firing, never captured when the ship is built.
A modifier that changes `bulletCount` or `fireCooldown` is felt on the very next shot — chapter 5's
preview flips one with a checkbox.

`tryFire` guards `hp <= 0` as well as `cool > 0`. `update` calls `step` first, and `step` returns
early for a dead ship, but `update` still checks `IN_FIRE` afterwards. Without the health guard in
`tryFire`, a corpse with the fire bit held would keep shooting.

### The preview

Arrows or WASD to turn and thrust, Space or J to fire. Drive into a wall and watch the bounce: the
hull stops exactly at 14 px and comes back at 55 % of the speed it arrived with. Everything in that
preview which is not `Ship` is scaffolding — a handful of inline `Graphics`, its own `keydown`
listener, and a hand-rolled tick loop, because `sim/tick.ts` is two lessons away.

| Symbol | Purpose | Reference |
| --- | --- | --- |
| `has(k, bit)` | test one input bit | [7. One number of input](21-input-bits.md) |
| `Stats` | the 12 resolved numbers `step` and `tryFire` read | [6. One file for every number](20-constants.md) |
| `SPREAD`, `WALL_BOUNCE` | 0.12 rad between fan shots; 0.55 restitution | [6. One file for every number](20-constants.md) |
| `World.add(o)` | queue a new object and assign its id | [10. The World that owns them](24-world.md) |
| `World.emit(e)` | append a `SimEvent` to this tick's list | [10. The World that owns them](24-world.md) |
| `Bullet` | what `tryFire` spawns | [11. The simplest object](25-bullet.md) |
| `Math.hypot` | the speed test, without writing the square root yourself | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/hypot) |
| `Math.cos` / `Math.sin` | heading to a unit vector | [MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Math/cos) |

## Your turn

```exercise id=ship path=sim/ship.ts env=worker
import { ARENA, SPREAD, WALL_BOUNCE } from 'core/constants';
import type { Stats } from 'core/constants';
import { IN_FIRE, IN_LEFT, IN_RIGHT, IN_THRUST, has } from 'core/input';
import type { Input } from 'core/input';
import { q1 } from 'core/math';
import { Bullet } from 'sim/bullet';
import { GameObject, KIND_SHIP } from 'sim/object';
import type { World } from 'sim/world';

export class Ship extends GameObject {
  readonly kind = KIND_SHIP;

  vx = 0;
  vy = 0;
  cool = 0;
  k: Input = 0;

  /** Kinematics only. This method must never touch the world. */
  step(k: Input, st: Stats, dt: number): void {
    // TODO 1: record k
    // TODO 2: a dead ship sets cool = 0 and returns
    // TODO 3: turn by (right - left) * turnRate * dt
    // TODO 4: thrust along the CURRENT heading
    // TODO 5: drag: v *= 1 - drag*dt
    // TODO 6: clamp speed by a uniform scale, so the heading survives
    // TODO 7: integrate position with the NEW velocity
    // TODO 8: per axis, clamp position to the wall and THEN flip velocity by -WALL_BOUNCE
    // TODO 9: cool = max(0, cool - dt)
    void k;
    void st;
    void dt;
    void ARENA;
    void WALL_BOUNCE;
    void IN_LEFT;
    void IN_RIGHT;
    void IN_THRUST;
    void has;
  }

  update(dt: number, w: World): void {
    // TODO: step with your own latched input, then fire if IN_FIRE is held
    void dt;
    void w;
    void IN_FIRE;
  }

  tryFire(w: World): void {
    // TODO: bail while cool > 0 (or while dead); then set cool = w.stats.fireCooldown
    // TODO: spawn w.stats.bulletCount bullets at the muzzle offset radius + bulletRadius + 1
    // TODO: fan them by SPREAD * (i - (n-1)/2), at bulletSpeed, with NO inherited ship velocity
    // TODO: set owner, dmg, life and radius from w.stats, then emit one 'fire' event
    void w;
    void SPREAD;
    void Bullet;
  }

  write(out: number[]): void {
    // TODO: quantised vx, quantised vy, k
    void out;
    void q1;
  }

  read(t: readonly number[], i: number): void {
    void t;
    void i;
  }
}
```

```test for=ship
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
```

```hint for=ship
Two halves: `step` is handed its stats and never sees a `World`, so the compiler stops you reaching for one; `update` is the only place the two halves meet, and it is two lines.
```

```hint for=ship
Work the nine steps in the listed order — record, dead-check, turn, thrust, drag, speed clamp, integrate, walls, cooldown — using `Math.hypot` for the speed test and one shared scale factor for the clamp so the heading survives.
```

```hint for=ship
`this.vx *= …` — the drag factor is one minus something times `dt`; and the fan angle is `this.rot + SPREAD * …`, where the bracket is symmetric about zero for any bullet count.
```

```preview for=ship
import { Container, Graphics, GraphicsContext } from 'pixi.js';
import { createApp } from 'render/app';
import { ARENA, BASE, DT } from 'core/constants';
import { IN_FIRE, IN_LEFT, IN_RIGHT, IN_THRUST } from 'core/input';
import { Bullet } from 'sim/bullet';
import { KIND_BULLET } from 'sim/object';
import { Ship } from 'sim/ship';
import { World } from 'sim/world';

const HULL = new GraphicsContext().poly([14, 0, -11, 10, -11, -10], true).fill(0x4da3ff);
const SHOT = new GraphicsContext().circle(0, 0, 4).fill(0xffffff);
const WALL = new GraphicsContext().rect(0, 0, ARENA.w, ARENA.h).stroke({ width: 4, color: 0x2a3358, alignment: 1 });

const KEYS: Record<string, number> = {
  ArrowUp: IN_THRUST, KeyW: IN_THRUST,
  ArrowLeft: IN_LEFT, KeyA: IN_LEFT,
  ArrowRight: IN_RIGHT, KeyD: IN_RIGHT,
  Space: IN_FIRE, KeyJ: IN_FIRE,
};

/**
 * Everything here that is not `Ship` is scaffolding: this preview draws with a handful of inline
 * Graphics and its own keydown listener, because render/ and input/ are chapters away. The one
 * thing under test is the class you just wrote.
 */
export function mount(canvas: HTMLCanvasElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  void (async () => {
    const app = await createApp(canvas);
    if (stopped) {
      app.destroy();
      return;
    }

    const bulletLayer = new Container();
    const shipLayer = new Container();
    app.stage.addChild(new Graphics(WALL), bulletLayer, shipLayer);

    const hull = new Graphics(HULL);
    shipLayer.addChild(hull);
    const pool: Graphics[] = [];
    for (let i = 0; i < 64; i++) {
      const g = new Graphics(SHOT);
      g.visible = false;
      bulletLayer.addChild(g);
      pool.push(g);
    }

    const w = new World({ ...BASE });
    const ship = w.add(new Ship());
    ship.x = ARENA.w / 2;
    ship.y = ARENA.h / 2;
    ship.radius = BASE.radius;
    ship.hp = BASE.hpMax;
    ship.hpMax = BASE.hpMax;
    w.flush();

    const held = new Set<string>();
    const down = (e: KeyboardEvent): void => {
      if (KEYS[e.code] !== undefined) {
        held.add(e.code);
        e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent): void => void held.delete(e.code);
    const blur = (): void => held.clear();
    canvas.tabIndex = 0;
    canvas.addEventListener('keydown', down);
    canvas.addEventListener('keyup', up);
    canvas.addEventListener('blur', blur);

    let acc = 0;
    const frame = (): void => {
      acc += app.ticker.deltaMS;
      let steps = 0;
      while (acc >= DT * 1000 && steps < 8) {
        let k = 0;
        for (const code of held) k |= KEYS[code];
        ship.k = k;
        // A hand-rolled tick: sim/tick.ts is two lessons away.
        w.events.length = 0;
        const n = w.objects.length;
        for (let i = 0; i < n; i++) {
          const o = w.objects[i];
          if (o.alive) o.update(DT, w);
        }
        w.flush();
        w.tick++;
        acc -= DT * 1000;
        steps++;
      }
      if (steps === 8) acc = 0;

      hull.position.set(ship.x, ship.y);
      hull.rotation = ship.rot;
      let at = 0;
      for (const o of w.objects) {
        if (o.kind !== KIND_BULLET || !(o instanceof Bullet) || at >= pool.length) continue;
        const g = pool[at++];
        g.visible = true;
        g.position.set(o.x, o.y);
      }
      for (let i = at; i < pool.length; i++) pool[i].visible = false;
    };

    app.ticker.add(frame);
    app.start();
    canvas.focus();

    teardown = (): void => {
      canvas.removeEventListener('keydown', down);
      canvas.removeEventListener('keyup', up);
      canvas.removeEventListener('blur', blur);
      app.ticker.remove(frame);
      app.destroy();
    };
  })();

  return () => {
    stopped = true;
    teardown();
  };
}
```

## Why this shape

A peer replays `step` and only `step`. `game/predict.ts` walks its unacked input history and calls
`ship.step(k, st, dt)` for each entry; if it called `update` instead, every reconciliation would
spawn bullets the host never authorised, and the peer would deal damage no one else agreed to. The
test in this lesson holds `IN_FIRE` through 100 calls to `step`, flushes, and asserts the world
still contains exactly one object. That single assertion is what makes chapter 6 possible.

The shipped game reaches the same invariant a different way: `src/sim/step.ts` exports `stepShip`
and keeps `tryFire` module-private, reachable only from `stepWorld`. Here the split is two methods
on one class and the enforcement is the parameter list — `step` has no world to touch, so no
`private` keyword is needed and no future caller can get it wrong.

Everything else in `step` exists to make two machines agree. There is no `Math.random`, no
`Date.now()`, no DOM, and every number comes from `k`, `st` and `dt`. Ordering the nine operations
differently is not a matter of taste: it produces different floating-point results from identical
inputs, and two players then see different games. The order is the contract, which is why nearly
every assertion in this lesson pins an exact arithmetic expression rather than a range.

`write` sends `q1(vx)`, `q1(vy)` and `k`, and not `cool`. The input bits are what a receiver needs
to draw a thrust flame; the cooldown is host state a peer predicts for itself, where the worst case
is a predicted muzzle flash with no bullet behind it.

Read the flat original: [simulation — `src/sim/step.ts`](../docs/#/simulation), and how a peer uses
the split: [prediction](../docs/#/prediction).
