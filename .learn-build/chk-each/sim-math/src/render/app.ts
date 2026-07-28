import { Application } from 'pixi.js';

/** The one place the game touches Pixi's bootstrap. Nothing else in the project calls init(). */
export async function createApp(canvas: HTMLCanvasElement): Promise<Application> {
  const app = new Application();
  await app.init({
    canvas,
    width: 1600,
    height: 900,
    background: 0x0b0d17,
    antialias: true,
    // The game owns its fixed-timestep loop, so Pixi must not run one of its own.
    autoStart: false,
  });
  return app;
}
