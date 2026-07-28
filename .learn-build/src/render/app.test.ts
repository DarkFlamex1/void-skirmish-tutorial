import { describe, expect, it } from 'vitest';
import { Application } from 'pixi.js';
import { createApp } from 'render/app';

describe('createApp', () => {
  it('returns an initialised Application bound to the canvas it was given', async () => {
    const canvas = document.createElement('canvas');
    const app = await createApp(canvas);
    expect(app).toBeInstanceOf(Application);
    expect(app.canvas).toBe(canvas);
    expect(app.renderer).toBeDefined();
    app.destroy();
  });

  it('sizes the screen to the arena', async () => {
    const app = await createApp(document.createElement('canvas'));
    expect(app.screen.width).toBe(1600);
    expect(app.screen.height).toBe(900);
    app.destroy();
  });

  it('leaves the ticker stopped so the fixed-step loop owns time', async () => {
    const app = await createApp(document.createElement('canvas'));
    expect(app.ticker.started).toBe(false);
    app.destroy();
  });
});
