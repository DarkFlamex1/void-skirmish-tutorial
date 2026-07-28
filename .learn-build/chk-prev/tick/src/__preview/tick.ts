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
