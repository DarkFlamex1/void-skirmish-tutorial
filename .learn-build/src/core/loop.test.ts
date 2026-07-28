import { describe, expect, it } from 'vitest';
import { makeStepper } from 'core/loop';

const STEP = 1000 / 60; // 16.666… ms

describe('makeStepper', () => {
  it('carries the remainder instead of dropping it', () => {
    const s = makeStepper(STEP, 8);
    let n = 0;
    // 16 < 16.666, so the first frame owes a step; the carry pays for it on the second
    expect(s.advance(16, () => n++)).toBe(0);
    expect(n).toBe(0);
    expect(s.advance(16, () => n++)).toBe(1);
    expect(n).toBe(1);
  });

  it('runs one step per whole slice in a long frame', () => {
    const s = makeStepper(STEP, 8);
    let n = 0;
    // 84 / 16.666… = 5.04, so five whole steps and 0.67 ms carried
    expect(s.advance(84, () => n++)).toBe(5);
    expect(n).toBe(5);
  });

  it('drops the backlog at maxSteps instead of banking it', () => {
    const s = makeStepper(STEP, 8);
    let n = 0;
    expect(s.advance(10000, () => n++)).toBe(8);
    // the next ordinary frame must run exactly one step, not 592
    expect(s.advance(16.7, () => n++)).toBe(1);
  });

  it('does nothing on a zero-length frame', () => {
    const s = makeStepper(STEP, 8);
    let n = 0;
    expect(s.advance(0, () => n++)).toBe(0);
    expect(n).toBe(0);
  });

  it('reports the leftover fraction of a step as alpha', () => {
    const s = makeStepper(STEP, 8);
    s.advance(8, () => {});
    // 8 / 16.666… = 0.48
    expect(s.alpha()).toBeCloseTo(0.48, 2);
  });

  it('keeps alpha below 1 after every call', () => {
    const s = makeStepper(STEP, 8);
    for (const ms of [0, 8, 16, 33, 100, 999]) {
      s.advance(ms, () => {});
      expect(s.alpha()).toBeLessThan(1);
      expect(s.alpha()).toBeGreaterThanOrEqual(0);
    }
  });

  it('is exactly zero immediately after a backlog drop', () => {
    const s = makeStepper(STEP, 8);
    s.advance(10000, () => {});
    expect(s.alpha()).toBe(0);
  });
});
