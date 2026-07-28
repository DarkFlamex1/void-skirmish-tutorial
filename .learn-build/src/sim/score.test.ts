import { describe, expect, it } from 'vitest';
import { accuracy, applyEvents, newScore } from 'sim/score';
import type { SimEvent } from 'sim/world';

const fire: SimEvent = { t: 'fire', x: 0, y: 0, rot: 0 };
const hit: SimEvent = { t: 'hit', x: 0, y: 0, dmg: 20, targetId: 3 };
const kill: SimEvent = { t: 'kill', x: 0, y: 0, targetId: 3 };
const bounce: SimEvent = { t: 'bounce', x: 0, y: 0 };

describe('applyEvents', () => {
  it('counts one shot per fire event', () => {
    const sc = newScore();
    applyEvents(sc, [fire, fire, fire]);
    expect(sc.shots).toBe(3);
  });

  it('counts a hit and opens a streak', () => {
    const sc = newScore();
    applyEvents(sc, [hit]);
    expect(sc.hits).toBe(1);
    expect(sc.streak).toBe(1);
    expect(sc.best).toBe(1);
  });

  it('breaks the streak on a miss but keeps the best', () => {
    const sc = newScore();
    applyEvents(sc, [hit, hit, bounce]);
    expect(sc.streak).toBe(0);
    expect(sc.best).toBe(2);
  });

  it('does not double-count the killing blow', () => {
    const sc = newScore();
    applyEvents(sc, [hit, kill]);
    expect(sc.hits).toBe(1);
    expect(sc.kills).toBe(1);
  });

  it('is a no-op on an empty tick', () => {
    const sc = newScore();
    applyEvents(sc, [fire, hit]);
    const before = { ...sc };
    applyEvents(sc, []);
    expect(sc).toEqual(before);
  });
});

describe('accuracy', () => {
  it('is zero before the first shot, never NaN', () => {
    expect(accuracy(newScore())).toBe(0);
  });

  it('is hits over shots', () => {
    const sc = newScore();
    applyEvents(sc, [fire, fire, fire, hit, hit]);
    // 2 / 3
    expect(accuracy(sc)).toBeCloseTo(0.6667, 4);
  });
});
