import { Container } from 'pixi.js';
import type { Application } from 'pixi.js';

export type Layers = { bullets: Container; targets: Container; ships: Container };

export function buildStage(app: Application): Layers {
  const layers: Layers = {
    bullets: new Container(),
    targets: new Container(),
    ships: new Container(),
  };
  // TODO: add the three layers to app.stage — the add order IS the draw order
  void app;
  return layers;
}
