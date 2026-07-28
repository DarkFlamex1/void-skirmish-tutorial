import { Application } from 'pixi.js';

export async function createApp(canvas: HTMLCanvasElement): Promise<Application> {
  const app = new Application();
  // TODO: await app.init({ ... }) with the canvas, the arena size, the background, antialias,
  // TODO: and autoStart turned off — the game owns its own loop.
  void canvas;
  return app;
}
