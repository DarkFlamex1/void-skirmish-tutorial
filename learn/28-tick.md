# 14. One tick

The five-line order, and why each line is where it is. The cached length means an object spawned during the pass is not updated in the same tick, so spawn order cannot leak into simulation results.

## What you're building

```ts
export function stepWorld(w: World, dt: number): void;
```

1. Clear last tick's events.
2. CACHE `objects.length`, then update every alive object once.
3. Call `collide(w)`.
4. Call `w.flush()`.
5. Increment `w.tick`.

## Background

The signature takes no input — a caller sets `ship.k` first, which is what lets one function serve one ship or six.

```mermaid
graph TD
  Start --> ClearEvents
  ClearEvents --> UpdateObjects
  UpdateObjects --> Collide
  Collide --> Flush
  Flush --> End
```

The determinism test: two worlds driven by the same 120-entry input script agree after every tick, and a third that differs at exactly one tick ends more than 10 px away, which is the anti-no-op guard that stops the test passing on a stub.

## Your turn

```exercise id=tick path=sim/tick.ts env=worker
import { collide } from 'sim/collide';
import type { World } from 'sim/world';

export function stepWorld(w: World, dt: number): void {
  // TODO 1: clear last tick's events
  // TODO 2: CACHE objects.length, then update every alive object once
  // TODO 3: collide
  // TODO 4: flush
  // TODO 5: tick++
  void w;
  void dt;
  void collide;
}
```

```test for=tick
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
```

```hint for=tick
Store `w.objects.length` before entering the update loop.
```

```hint for=tick
Only call `update` if `o.alive` is true.
```

```preview for=tick
import { Container, Graphics, GraphicsContext } from 'pixi.js';
import { createApp } from 'render/app';
import { ARENA, BASE, DT } from 'core/constants';
import { IN_FIRE, IN_LEFT, IN_RIGHT, IN_THRUST } from 'core/input';
import { GameObject, KIND_BULLET, KIND_TARGET } from 'sim/object';
import type { Kind } from 'sim/object';
import { Ship } from 'sim/ship';
import { stepWorld } from 'sim/tick';
import { World } from 'sim/world';

const HULL = new GraphicsContext().poly([14, 0, -11, 10, -11, -10], true).fill(0x4da3ff);
const SHOT = new GraphicsContext().circle(0, 0, 4).fill(0xffffff);
const DUMMY = new GraphicsContext().circle(0, 0, 20).stroke({ width: 3, color: 0xa98fd4 });
const WALL = new GraphicsContext().rect(0, 0, ARENA.w, ARENA.h).stroke({ width: 4, color: 0x2a3358, alignment: 1 });

const KEYS: Record<string, number> = {
  ArrowUp: IN_THRUST, KeyW: IN_THRUST,
  ArrowLeft: IN_LEFT, KeyA: IN_LEFT,
  ArrowRight: IN_RIGHT, KeyD: IN_RIGHT,
  Space: IN_FIRE, KeyJ: IN_FIRE,
};

/** A stand-in for sim/target.ts, which is the next chapter. It just soaks up damage. */
class Dummy extends GameObject {
  readonly kind: Kind = KIND_TARGET;
  onHit(dmg: number): void {
    this.hp = Math.max(0, this.hp - dmg);
  }
  update(dt: number): void {
    if (this.hp <= 0) {
      this.hp = this.hpMax;
      void dt;
    }
  }
  write(): void {}
  read(): void {}
}

export function mount(canvas: HTMLCanvasElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  void (async () => {
    const app = await createApp(canvas);
    if (stopped) {
      app.destroy();
      return;
    }

    const readout = document.createElement('div');
    readout.className = 'wb-prev-note';
    canvas.parentElement?.append(readout);

    const bulletLayer = new Container();
    const targetLayer = new Container();
    const shipLayer = new Container();
    app.stage.addChild(new Graphics(WALL), bulletLayer, targetLayer, shipLayer);

    const hull = new Graphics(HULL);
    shipLayer.addChild(hull);
    const shots: Graphics[] = [];
    for (let i = 0; i < 64; i++) {
      const g = new Graphics(SHOT);
      g.visible = false;
      bulletLayer.addChild(g);
      shots.push(g);
    }

    const w = new World({ ...BASE });
    const ship = w.add(new Ship());
    ship.x = 300;
    ship.y = ARENA.h / 2;
    ship.radius = BASE.radius;
    ship.hp = BASE.hpMax;
    ship.hpMax = BASE.hpMax;

    const marks: { obj: Dummy; g: Graphics }[] = [];
    for (let i = 0; i < 3; i++) {
      const d = w.add(new Dummy());
      d.x = 1100;
      d.y = 220 + i * 230;
      d.radius = 20;
      d.hp = 60;
      d.hpMax = 60;
      const g = new Graphics(DUMMY);
      g.position.set(d.x, d.y);
      targetLayer.addChild(g);
      marks.push({ obj: d, g });
    }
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
        stepWorld(w, DT);
        acc -= DT * 1000;
        steps++;
      }
      if (steps === 8) acc = 0;

      hull.position.set(ship.x, ship.y);
      hull.rotation = ship.rot;
      for (const m of marks) m.g.alpha = m.obj.hp > 0 ? 1 : 0.2;

      let at = 0;
      for (const o of w.objects) {
        if (o.kind !== KIND_BULLET || at >= shots.length) continue;
        const g = shots[at++];
        g.visible = true;
        g.position.set(o.x, o.y);
      }
      for (let i = at; i < shots.length; i++) shots[i].visible = false;

      readout.textContent = `tick ${w.tick} · objects ${w.objects.length}`;
    };

    app.ticker.add(frame);
    app.start();
    canvas.focus();

    teardown = (): void => {
      canvas.removeEventListener('keydown', down);
      canvas.removeEventListener('keyup', up);
      canvas.removeEventListener('blur', blur);
      readout.remove();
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

A strict, reproducible order guarantees that the host and the peer end up in exactly the same state.

Compare the flat version in `src/sim/step.ts` and link [Simulation](../docs/#/simulation).
