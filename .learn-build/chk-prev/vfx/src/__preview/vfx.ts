import { Container, Graphics, GraphicsContext } from 'pixi.js';
import { BASE } from 'core/constants';
import { makeStepper } from 'core/loop';
import { createLocalSession } from 'game/session';
import { createInput } from 'input/keyboard';
import { createApp } from 'render/app';
import { blend } from 'render/blend';
import { createScene, present } from 'render/present';
import { createVfx, onEvents, shakeOffset, stepVfx } from 'render/vfx';
import { KIND_BULLET, KIND_SHIP, KIND_TARGET } from 'sim/object';
import { copyInto, newRenderView } from 'sim/view';

const SPARK = new GraphicsContext().rect(-1, -1, 2, 2).fill(0xffd9a8);
const MAX_DRAWN = 256;

/** Same session as the last lesson, plus the particles and the camera shake. Kill a target. */
export function mount(canvas: HTMLCanvasElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  void (async () => {
    const app = await createApp(canvas);
    if (stopped) {
      app.destroy();
      return;
    }

    const session = createLocalSession({ ...BASE }, 8);
    const scene = createScene(app, { [KIND_SHIP]: 1, [KIND_BULLET]: 256, [KIND_TARGET]: 16 });
    const input = createInput(canvas);
    canvas.tabIndex = 0;

    const vfx = createVfx(512);
    const sparkLayer = new Container();
    app.stage.addChild(sparkLayer);
    const sparks: Graphics[] = [];
    for (let i = 0; i < MAX_DRAWN; i++) {
      const g = new Graphics(SPARK);
      g.visible = false;
      sparkLayer.addChild(g);
      sparks.push(g);
    }

    const prev = newRenderView();
    const next = newRenderView();
    const out = newRenderView();
    const stepper = makeStepper(1000 / 60, 8);

    const frame = (): void => {
      stepper.advance(app.ticker.deltaMS, () => {
        copyInto(session.view(), prev);
        session.tick(input.read());
        onEvents(vfx, session.events());
        stepVfx(vfx, 1 / 60);
      });
      copyInto(session.view(), next);
      blend(prev, next, stepper.alpha(), out);
      present(scene, out);

      let at = 0;
      for (const p of vfx.particles) {
        if (p.life <= 0 || at >= sparks.length) continue;
        const g = sparks[at++];
        g.visible = true;
        g.position.set(p.x, p.y);
        g.alpha = p.maxLife > 0 ? p.life / p.maxLife : 0;
        g.scale.set(p.size);
      }
      for (let i = at; i < sparks.length; i++) sparks[i].visible = false;

      const shake = shakeOffset(vfx);
      app.stage.position.set(shake.x, shake.y);
    };

    app.ticker.add(frame);
    app.start();
    canvas.focus();

    teardown = (): void => {
      input.dispose();
      app.ticker.remove(frame);
      app.destroy();
    };
  })();

  return () => {
    stopped = true;
    teardown();
  };
}
