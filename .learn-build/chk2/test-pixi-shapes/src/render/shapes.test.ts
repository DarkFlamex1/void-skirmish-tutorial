import { describe, expect, it } from 'vitest';
import { Graphics } from 'pixi.js';
import { bulletContext, fromContext, shipContext } from 'render/shapes';

describe('shipContext', () => {
  it('builds a hull whose local bounds match the polygon', () => {
    const g = fromContext(shipContext(0x4da3ff));
    expect(g).toBeInstanceOf(Graphics);
    const b = g.getLocalBounds();
    // x spans -11..14 = 25, y spans -10..10 = 20
    expect(b.width).toBeCloseTo(25, 1);
    expect(b.height).toBeCloseTo(20, 1);
  });

  it('shares one tessellation between every Graphics built from it', () => {
    const ctx = shipContext(0x4da3ff);
    const a = fromContext(ctx);
    const b = fromContext(ctx);
    expect(a.context).toBe(b.context);
  });
});

describe('bulletContext', () => {
  it('builds a circle of the requested radius', () => {
    const b = fromContext(bulletContext(4)).getLocalBounds();
    // a circle of r=4 is 8 across in both axes
    expect(b.width).toBeCloseTo(8, 1);
    expect(b.height).toBeCloseTo(8, 1);
  });
});
