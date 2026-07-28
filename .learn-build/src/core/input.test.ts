import { describe, expect, it } from 'vitest';
import { IN_FIRE, IN_LEFT, IN_RIGHT, IN_THRUST, has, withBit } from 'core/input';

describe('input bits', () => {
  it('assigns one distinct power of two per action', () => {
    expect(IN_THRUST).toBe(1);
    expect(IN_LEFT).toBe(2);
    expect(IN_RIGHT).toBe(4);
    expect(IN_FIRE).toBe(8);
  });

  it('reads a single bit out of a packed number', () => {
    // 9 = 1001b = thrust + fire
    expect(has(9, IN_FIRE)).toBe(true);
    expect(has(9, IN_THRUST)).toBe(true);
    expect(has(9, IN_LEFT)).toBe(false);
    expect(has(0, IN_THRUST)).toBe(false);
  });

  it('sets and clears one bit without disturbing the others', () => {
    expect(withBit(0, IN_LEFT, true)).toBe(2);
    // 3 = thrust + left; clearing left leaves thrust
    expect(withBit(3, IN_LEFT, false)).toBe(1);
  });

  it('is idempotent when the bit is already in the requested state', () => {
    expect(withBit(2, IN_LEFT, true)).toBe(2);
    expect(withBit(1, IN_LEFT, false)).toBe(1);
  });

  it('packs all four actions into 15', () => {
    let k = 0;
    for (const bit of [IN_THRUST, IN_LEFT, IN_RIGHT, IN_FIRE]) k = withBit(k, bit, true);
    expect(k).toBe(15);
  });
});
