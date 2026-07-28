# 24. Words are DOM

The canvas draws the world, the DOM draws the words.

## What you're building

```ts
export function esc(s: string): string;
export function hudHtml(sc: Score, hp: number, hpMax: number, tick: number): string;
```

1. `esc` escapes `&`, `<`, `>`, and `"`.
2. `hudHtml` renders the health bar (`<div class="hpfill" style="width:NN%">`), the score, accuracy as a WHOLE-number percent, streak, and tick.
3. Do not return `NaN` when `hpMax` is 0.

## Background

```mermaid
graph TD
  RenderView --> HUD
  Score --> HUD
```

`esc('&amp;')` is `'&amp;amp;'`.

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
Replace `&` first, then `<` and `>`, then `"`.
```

```hint for=hud
Calculate the percentage using `hpMax > 0 ? (hp / hpMax) * 100 : 0`.
```

## Why this shape

The HUD re-renders on state change, never per rendered frame: the exported `src/main.ts` only rebuilds it on a frame where at least one simulation step ran. 

Read more in [Presentation](../docs/#/presentation).
