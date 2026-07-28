import { Container } from 'pixi.js';
import type { Application } from 'pixi.js';

/**
 * Same-kind children are grouped per layer so interleaving never breaks GPU batching, and the
 * add order IS the draw order: bullets under targets under ships.
 */
export type Layers = { bullets: Container; targets: Container; ships: Container };

export function buildStage(app: Application): Layers {
  const layers: Layers = {
    bullets: new Container(),
    targets: new Container(),
    ships: new Container(),
  };
  app.stage.addChild(layers.bullets, layers.targets, layers.ships);
  return layers;
}
