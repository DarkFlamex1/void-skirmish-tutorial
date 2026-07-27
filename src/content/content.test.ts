import { describe, expect, it } from 'vitest';
import { BASE_STATS } from '../core/constants';
import { POOL } from './pool';
import { loadPool } from './schema';

const good = {
  id: 'ok_mod',
  name: 'OK Mod',
  desc: '+10% thrust',
  maxStacks: 1,
  stats: { thrust: { mul: 1.1 } },
};

describe('POOL', () => {
  it('holds exactly the 13 shipped modifiers with unique, well-formed ids', () => {
    const ids = Object.keys(POOL);
    expect(ids).toHaveLength(13);
    expect(new Set(ids).size).toBe(13);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9_]+$/);
      expect(POOL[id].id).toBe(id);
    }
  });

  it('only ever references real stat keys', () => {
    for (const m of Object.values(POOL)) {
      const keys = Object.keys(m.stats);
      expect(keys.length).toBeGreaterThan(0);
      for (const k of keys) expect(BASE_STATS).toHaveProperty(k);
    }
  });

  it('has picker-ready names, descriptions and stack limits', () => {
    for (const m of Object.values(POOL)) {
      expect(m.name.length).toBeGreaterThan(0);
      expect(m.name.length).toBeLessThanOrEqual(24);
      expect(m.desc.length).toBeGreaterThan(0);
      expect(m.desc.length).toBeLessThanOrEqual(80);
      expect(Number.isInteger(m.maxStacks)).toBe(true);
      expect(m.maxStacks).toBeGreaterThanOrEqual(1);
      expect(m.maxStacks).toBeLessThanOrEqual(5);
    }
  });
});

describe('loadPool', () => {
  it('accepts a well-formed document', () => {
    expect(Object.keys(loadPool([good]))).toEqual(['ok_mod']);
  });

  it('names the offending key when a modifier targets an unknown stat', () => {
    const bad = [{ ...good, stats: { speed: { mul: 2 } } }];
    expect(() => loadPool(bad)).toThrowError(/speed/);
  });

  it('rejects a modifier with no stats at all', () => {
    expect(() => loadPool([{ ...good, stats: {} }])).toThrowError(/at least one stat/);
  });

  it('rejects an effect that sets neither add nor mul', () => {
    expect(() => loadPool([{ ...good, stats: { thrust: {} } }])).toThrowError(/add or mul/);
  });

  it('rejects duplicate ids', () => {
    expect(() => loadPool([good, { ...good, name: 'Clone' }])).toThrowError(/duplicate/);
  });

  it('rejects a non-array document', () => {
    expect(() => loadPool(good)).toThrowError();
  });
});
