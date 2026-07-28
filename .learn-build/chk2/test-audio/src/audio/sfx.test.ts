import { describe, expect, it } from 'vitest';
import { sfxFor } from 'audio/sfx';

describe('sfxFor', () => {
  it('gives firing a short high square', () => {
    expect(sfxFor({ t: 'fire', x: 0, y: 0, rot: 0 })).toEqual({ freq: 660, ms: 45, type: 'square', gain: 0.06 });
  });

  it('gives a hit a mid triangle', () => {
    expect(sfxFor({ t: 'hit', x: 0, y: 0, dmg: 20, targetId: 1 })).toEqual({ freq: 320, ms: 60, type: 'triangle', gain: 0.1 });
  });

  it('gives a kill a long low saw', () => {
    expect(sfxFor({ t: 'kill', x: 0, y: 0, targetId: 1 })).toEqual({ freq: 140, ms: 220, type: 'sawtooth', gain: 0.14 });
  });

  it('gives a wall bounce a clipped sine', () => {
    expect(sfxFor({ t: 'bounce', x: 0, y: 0 })).toEqual({ freq: 220, ms: 35, type: 'sine', gain: 0.05 });
  });

  it('stays silent when a bullet simply times out', () => {
    expect(sfxFor({ t: 'expire', x: 0, y: 0 })).toBeNull();
  });
});
