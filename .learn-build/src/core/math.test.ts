import { describe, expect, it } from 'vitest';
import { angleDelta, clamp, lerp, lerpAngle, overlaps, q1 } from 'core/math';

describe('clamp', () => {
  it('bounds a value on both sides and passes it through in between', () => {
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(4, 0, 10)).toBe(4);
    expect(clamp(99, 0, 10)).toBe(10);
  });
});

describe('lerp', () => {
  it('interpolates linearly', () => {
    // 0 + (10 - 0) * 0.25
    expect(lerp(0, 10, 0.25)).toBe(2.5);
    expect(lerp(0, 10, 0)).toBe(0);
    expect(lerp(0, 10, 1)).toBe(10);
  });
});

describe('angleDelta', () => {
  it('takes the short way round', () => {
    // 3*PI/2 forward is the same as PI/2 backward
    expect(angleDelta(0, (3 * Math.PI) / 2)).toBeCloseTo(-Math.PI / 2, 10);
  });

  it('crosses the +/-PI seam rather than travelling the long way', () => {
    // -3 -> 3 is +6 rad the long way, or 6 - 2*PI = -0.283 rad the short way
    expect(angleDelta(-3, 3)).toBeCloseTo(6 - 2 * Math.PI, 10);
  });

  it('is zero for equal angles', () => {
    expect(angleDelta(1.2, 1.2)).toBeCloseTo(0, 12);
  });
});

describe('lerpAngle', () => {
  it('interpolates across the seam, not through zero', () => {
    // halfway from 3 to -3 is PI, not 0
    expect(Math.abs(lerpAngle(3, -3, 0.5))).toBeGreaterThan(3);
  });
});

describe('overlaps', () => {
  it('counts exact touching as an overlap', () => {
    // centres 12 apart, radii 5 + 7 = 12
    expect(overlaps(0, 0, 5, 12, 0, 7)).toBe(true);
  });

  it('rejects circles that are clearly apart', () => {
    expect(overlaps(0, 0, 5, 100, 0, 7)).toBe(false);
  });
});

describe('q1', () => {
  it('keeps one decimal place', () => {
    expect(q1(3.14159)).toBe(3.1);
    expect(q1(-0.06)).toBe(-0.1);
    expect(q1(2)).toBe(2);
  });

  it('rounds halves away from negative, the way Math.round does', () => {
    // -0.05 * 10 is exactly -0.5, and Math.round(-0.5) is -0
    expect(q1(-0.05)).toBe(-0);
  });
});
