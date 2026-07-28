import { describe, expect, it } from 'vitest';
import { BASE } from 'core/constants';
import { loadPool, resolveStats } from 'content/pool';

const doc = [
  { id: 'a', name: 'A', desc: 'thrust add', maxStacks: 3, stats: { thrust: { add: 100 } } },
  { id: 'b', name: 'B', desc: 'thrust mul', maxStacks: 3, stats: { thrust: { mul: 0.5 } } },
];

describe('loadPool', () => {
  it('rejects a duplicate id', () => {
    expect(() => loadPool([doc[0], doc[0]])).toThrow(/duplicate/);
  });

  it('reports every validation issue in one message', () => {
    expect(() => loadPool([{ id: 'Bad', name: '', desc: 'x', maxStacks: 9, stats: {} }])).toThrow(/maxStacks/);
  });
});

describe('resolveStats', () => {
  it('does not depend on pick order', () => {
    const pool = loadPool(doc);
    expect(resolveStats(['a', 'b'], pool)).toEqual(resolveStats(['b', 'a'], pool));
  });

  it('applies every add before every mul', () => {
    const pool = loadPool(doc);
    // (420 + 100) * 0.5 = 260 — NOT 420 * 0.5 + 100 = 310
    expect(resolveStats(['a', 'b'], pool).thrust).toBe(260);
  });

  it('leaves BASE alone when nothing is picked', () => {
    const pool = loadPool(doc);
    expect(resolveStats([], pool)).toEqual({ ...BASE });
  });

  it('ignores an id it has never heard of', () => {
    const pool = loadPool(doc);
    expect(() => resolveStats(['nope'], pool)).not.toThrow();
    expect(resolveStats(['nope'], pool).thrust).toBe(BASE.thrust);
  });

  it('stacks the same id twice', () => {
    const pool = loadPool(doc);
    // (420 + 100 + 100) * 1
    expect(resolveStats(['a', 'a'], pool).thrust).toBe(620);
  });

  it('clamps a hostile modifier instead of trusting it', () => {
    const pool = loadPool([
      { id: 'machinegun', name: 'MG', desc: 'no cooldown', maxStacks: 1, stats: { fireCooldown: { mul: 0.0001 } } },
      { id: 'shotgun', name: 'SG', desc: 'absurd count', maxStacks: 1, stats: { bulletCount: { add: 99 } } },
    ]);
    expect(resolveStats(['machinegun'], pool).fireCooldown).toBe(0.05);
    expect(resolveStats(['shotgun'], pool).bulletCount).toBe(8);
  });
});
