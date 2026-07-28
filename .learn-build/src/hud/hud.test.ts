import { describe, expect, it } from 'vitest';
import { esc, hudHtml } from 'hud/hud';
import { newScore } from 'sim/score';

describe('esc', () => {
  it('escapes every character that can break out of markup', () => {
    expect(esc('<b>&"')).toBe('&lt;b&gt;&amp;&quot;');
  });

  it('escapes the ampersand first, so an entity cannot survive intact', () => {
    expect(esc('&amp;')).toBe('&amp;amp;');
  });
});

describe('hudHtml', () => {
  it('sizes the health bar as a percentage', () => {
    expect(hudHtml(newScore(), 60, 100, 0)).toContain('width:60%');
  });

  it('empties the bar at zero health', () => {
    expect(hudHtml(newScore(), 0, 100, 0)).toContain('width:0%');
  });

  it('never divides by zero for an entity with no health bar', () => {
    const html = hudHtml(newScore(), 0, 0, 0);
    expect(html).toContain('width:0%');
    expect(html).not.toContain('NaN');
  });

  it('renders accuracy as a whole-number percent', () => {
    const sc = newScore();
    sc.shots = 3;
    sc.hits = 2;
    // 2/3 = 66.67 -> 67
    expect(hudHtml(sc, 100, 100, 0)).toContain('67%');
  });

  it('shows the tick', () => {
    expect(hudHtml(newScore(), 100, 100, 4242)).toContain('4242');
  });
});
