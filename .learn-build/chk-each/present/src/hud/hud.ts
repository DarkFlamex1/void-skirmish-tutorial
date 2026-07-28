import { accuracy } from 'sim/score';
import type { Score } from 'sim/score';

/** Everything interpolated into the HUD passes through here first. */
export function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;',
  );
}

/**
 * The canvas draws the world; the DOM draws the words. The caller reads hp and hpMax off the
 * ship record in the RenderView, so the HUD never touches a GameObject either.
 */
export function hudHtml(sc: Score, hp: number, hpMax: number, tick: number): string {
  const pct = hpMax > 0 ? Math.max(0, Math.min(100, Math.round((hp / hpMax) * 100))) : 0;
  const acc = Math.round(accuracy(sc) * 100);
  return (
    `<div class="hpbar"><div class="hpfill" style="width:${pct}%"></div></div>` +
    '<div class="stats">' +
    `<span>hp <b>${Math.max(0, Math.round(hp))}</b>/${Math.max(0, Math.round(hpMax))}</span>` +
    `<span>kills <b>${sc.kills}</b></span>` +
    `<span>hits <b>${sc.hits}</b>/${sc.shots}</span>` +
    `<span>accuracy <b>${acc}%</b></span>` +
    `<span>streak <b>${sc.streak}</b> (best ${sc.best})</span>` +
    `<span>tick <b>${tick}</b></span>` +
    '</div>'
  );
}
