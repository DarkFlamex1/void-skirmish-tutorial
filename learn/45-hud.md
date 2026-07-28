# 24. Words are DOM

<!--PROSE:intro-->

## What you're building

<!--PROSE:contract-->

## Background

<!--PROSE:background-->

## Your turn

```exercise id=hud path=hud/hud.ts env=worker
import { accuracy } from 'sim/score';
import type { Score } from 'sim/score';

export function esc(s: string): string {
  // TODO: escape &, <, > and " — and mind the ORDER, or an entity survives intact
  return s;
}

export function hudHtml(sc: Score, hp: number, hpMax: number, tick: number): string {
  // TODO: an hp bar as <div class="hpfill" style="width:NN%">, clamped, and never NaN when
  // TODO:   hpMax is 0
  // TODO: then the score, the accuracy as a WHOLE-number percent, the streak and the tick
  void sc;
  void hp;
  void hpMax;
  void tick;
  void accuracy;
  return '';
}
```

```test for=hud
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
```

```hint for=hud
TODO-HINT-1
```

```hint for=hud
TODO-HINT-2
```

## Why this shape

<!--PROSE:why-->
