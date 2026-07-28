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
