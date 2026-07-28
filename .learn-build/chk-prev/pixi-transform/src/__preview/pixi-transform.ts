import { Container } from 'pixi.js';
import { createApp } from 'render/app';
import { fromContext, shipContext } from 'render/shapes';
import { buildStage } from 'render/stage';
import { place, spin } from 'render/transform';

export function mount(canvas: HTMLCanvasElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  void (async () => {
    const app = await createApp(canvas);
    if (stopped) {
      app.destroy();
      return;
    }
    const layers = buildStage(app);

    const orbit = new Container();
    const hull = fromContext(shipContext(0x4da3ff));
    layers.ships.addChild(orbit);
    orbit.addChild(hull);
    place(hull, 288, 0, 0, 1.8);

    let t = 0;
    const frame = (): void => {
      const dt = app.ticker.deltaMS / 1000;
      t += dt;
      // the orbit container carries the ship around; the ship spins in place inside it
      place(orbit, 800, 450, t * 0.6, 1);
      spin(hull, dt, Math.PI);
    };
    app.ticker.add(frame);
    app.start();

    teardown = (): void => {
      app.ticker.remove(frame);
      app.destroy();
    };
  })();

  return () => {
    stopped = true;
    teardown();
  };
}
