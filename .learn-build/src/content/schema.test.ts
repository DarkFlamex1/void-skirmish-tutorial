import { describe, expect, it } from 'vitest';
import { validateMods } from 'content/schema';

const good = [
  { id: 'heavy_rounds', name: 'Heavy rounds', desc: 'Slower, harder.', maxStacks: 3, stats: { bulletDamage: { add: 10 }, bulletSpeed: { mul: 0.8 } } },
];

describe('validateMods', () => {
  it('accepts a well-formed document and hands back the parsed array', () => {
    const r = validateMods(good);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toHaveLength(1);
      expect(r.value[0].id).toBe('heavy_rounds');
    }
  });

  it('rejects anything that is not an array, at the root', () => {
    const r = validateMods({ heavy_rounds: {} });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.issues).toHaveLength(1);
      expect(r.issues[0].path).toBe('');
    }
  });

  it('names an unknown stat key in the message', () => {
    const r = validateMods([{ ...good[0], stats: { thrst: { add: 1 } } }]);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.issues).toHaveLength(1);
      expect(r.issues[0].message).toContain('thrst');
      expect(r.issues[0].path).toBe('[0].stats.thrst');
    }
  });

  it('rejects a modifier that changes nothing', () => {
    const r = validateMods([{ ...good[0], stats: {} }]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues).toHaveLength(1);
  });

  it('rejects an effect with neither add nor mul', () => {
    const r = validateMods([{ ...good[0], stats: { thrust: {} } }]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0].message).toContain('add or mul');
  });

  it('rejects a multiplier of zero, which would erase the stat', () => {
    const r = validateMods([{ ...good[0], stats: { thrust: { mul: 0 } } }]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues).toHaveLength(1);
  });

  it('rejects more stacks than the UI can show', () => {
    const r = validateMods([{ ...good[0], maxStacks: 6 }]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues).toHaveLength(1);
  });

  it('collects every fault, not just the first', () => {
    const r = validateMods([{ id: 'Bad Id', name: '', desc: 'ok', maxStacks: 3, stats: { thrust: { add: 1 } } }]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues).toHaveLength(2);
  });
});
