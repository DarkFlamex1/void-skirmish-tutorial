import { describe, expect, it } from 'vitest';
import { createApp } from 'render/app';
import { buildStage } from 'render/stage';

describe('buildStage', () => {
  it('adds exactly three layers, bottom to top', async () => {
    const app = await createApp(document.createElement('canvas'));
    const layers = buildStage(app);
    expect(app.stage.children).toHaveLength(3);
    expect(app.stage.children[0]).toBe(layers.bullets);
    expect(app.stage.children[1]).toBe(layers.targets);
    expect(app.stage.children[2]).toBe(layers.ships);
    app.destroy();
  });

  it('parents every layer to the stage and starts them empty', async () => {
    const app = await createApp(document.createElement('canvas'));
    const layers = buildStage(app);
    expect(layers.ships.parent).toBe(app.stage);
    expect(layers.bullets.children).toHaveLength(0);
    expect(layers.targets.children).toHaveLength(0);
    expect(layers.ships.children).toHaveLength(0);
    app.destroy();
  });
});
