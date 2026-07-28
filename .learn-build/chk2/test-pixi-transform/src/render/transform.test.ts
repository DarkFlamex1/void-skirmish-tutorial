import { describe, expect, it } from 'vitest';
import { Container } from 'pixi.js';
import { place, spin } from 'render/transform';

describe('place', () => {
  it('writes position, rotation and a uniform scale', () => {
    const g = new Container();
    place(g, 120, 340, 1.25, 2);
    expect(g.position.x).toBe(120);
    expect(g.position.y).toBe(340);
    expect(g.rotation).toBe(1.25);
    expect(g.scale.x).toBe(2);
    expect(g.scale.y).toBe(2);
  });
});

describe('spin', () => {
  it('accumulates rotation across calls', () => {
    const g = new Container();
    // three steps of PI rad/s at 1/60 s each = 3 * PI / 60 = PI / 20
    spin(g, 1 / 60, Math.PI);
    spin(g, 1 / 60, Math.PI);
    spin(g, 1 / 60, Math.PI);
    expect(g.rotation).toBeCloseTo(Math.PI / 20, 9);
  });

  it('never touches position', () => {
    const g = new Container();
    place(g, 50, 60, 0, 1);
    spin(g, 1 / 60, Math.PI);
    expect(g.position.x).toBe(50);
    expect(g.position.y).toBe(60);
  });
});
