import raw from '../content/modifiers.json?raw';
import { loadPool } from '../content/schema';
import type { ModifierPool } from '../content/schema';
import { BASE_STATS, DT } from '../core/constants';
import type { Stats, StatKey } from '../core/constants';
import { resolveStats } from '../core/stats';
import type { Input, PlayerId } from '../core/types';
import { readInput } from '../input';
import { createWorld, stepWorld } from '../sim/step';
import { createScene, present } from '../render/scene';
import type { Player } from '../game/match';

/** Presentation only — which way is "better" is a UI concern, never content. */
const LOWER_IS_BETTER: Record<string, true> = { fireCooldown: true, drag: true, radius: true };

const STAT_KEYS = Object.keys(BASE_STATS) as StatKey[];
const root = document.getElementById('tool') as HTMLDivElement;

const num = (v: number) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 1000) / 1000));

function deltaCell(key: string, base: number, now: number): string {
  if (now === base) return `<span class="dim">${num(base)}</span>`;
  const better = LOWER_IS_BETTER[key] ? now < base : now > base;
  const pct = base === 0 ? null : Math.round(((now - base) / Math.abs(base)) * 100);
  const tag =
    pct === null ? `${now > base ? '+' : ''}${num(now - base)}` : `${pct > 0 ? '+' : ''}${pct}%`;
  return `<span class="${better ? 'good' : 'bad'}">${num(base)} &rarr; ${num(now)} <small>(${tag})</small></span>`;
}

// ---- 1. Validation ----

let pool: ModifierPool | null = null;
let validation: string;
try {
  pool = loadPool(JSON.parse(raw));
  validation = `<div class="ok">${Object.keys(pool).length} modifiers OK</div>`;
} catch (err) {
  const text = err instanceof Error ? err.message : String(err);
  validation = `<pre class="zerr">${text.replace(/</g, '&lt;')}</pre>
    <div class="dim">Fix src/content/modifiers.json and reload — the rest of this page is disabled.</div>`;
}

root.innerHTML = `
  <h1>Modifier Tool <span class="dim">— src/content/modifiers.json</span></h1>
  <h2>Validation</h2><div id="val">${validation}</div>
  ${
    pool
      ? `<h2>Modifiers</h2><div id="tbl"></div>
         <h2>Build inspector</h2>
         <div style="display:flex;gap:32px;align-items:flex-start;flex-wrap:wrap">
           <div id="picks"></div><div id="insp"></div>
         </div>
         <h2>Sandbox <span class="dim">— W/&uarr; thrust, A/D turn, Space fire</span></h2>
         <div class="hstack" style="justify-content:flex-start;margin-bottom:8px">
           <button id="apply">Apply build</button><span class="dim" id="sbnote"></span>
         </div>
         <canvas id="game"></canvas>`
      : ''
  }`;

// Invalid content disables the tool rather than throwing: the zod report above is the output.
if (pool) run(pool);

function run(POOL: ModifierPool): void {
  const IDS = Object.keys(POOL);

  // ---- 2. Table: base -> resolved at every stack count ----

  let table =
    '<table><thead><tr><th>id</th><th>name</th><th>desc</th><th>max</th><th>stat</th>' +
    '<th>&times;1</th><th>&times;2</th><th>&times;3</th><th>&times;4</th><th>&times;5</th></tr></thead><tbody>';
  for (const id of IDS) {
    const m = POOL[id];
    const keys = Object.keys(m.stats) as StatKey[];
    keys.forEach((k, i) => {
      table += '<tr>';
      if (i === 0) {
        const span = ` rowspan="${keys.length}"`;
        table += `<td${span}><code>${id}</code></td><td${span}>${m.name}</td><td${span}>${m.desc}</td><td${span}>${m.maxStacks}</td>`;
      }
      table += `<td><code>${k}</code></td>`;
      for (let n = 1; n <= 5; n++) {
        if (n > m.maxStacks) {
          table += '<td></td>';
          continue;
        }
        const st = resolveStats(Array<string>(n).fill(id), POOL);
        table += `<td>${deltaCell(k, BASE_STATS[k], st[k])}</td>`;
      }
      table += '</tr>';
    });
  }
  const tbl = document.getElementById('tbl');
  if (tbl) tbl.innerHTML = `${table}</tbody></table>`;

  // ---- 3. Build inspector ----

  const counts: Record<string, number> = {};
  for (const id of IDS) counts[id] = 0;

  const buildMods = (): string[] => {
    const mods: string[] = [];
    for (const id of IDS) for (let i = 0; i < counts[id]; i++) mods.push(id);
    return mods;
  };

  const derived = (s: Stats) => {
    const dps = (s.bulletDamage * s.bulletCount) / s.fireCooldown;
    return { dps, terminal: Math.min(s.thrust / s.drag, s.maxSpeed), ttk: s.hpMax / dps };
  };

  function renderInspector(): void {
    const st = resolveStats(buildMods(), POOL);
    const d = derived(st);
    const b = derived(BASE_STATS);
    let html = '<table><thead><tr><th>stat</th><th>base &rarr; build</th></tr></thead><tbody>';
    for (const k of STAT_KEYS) {
      html += `<tr><td><code>${k}</code></td><td>${deltaCell(k, BASE_STATS[k], st[k])}</td></tr>`;
    }
    html += `<tr><td><b>DPS</b></td><td>${deltaCell('dps', Math.round(b.dps), Math.round(d.dps))}</td></tr>`;
    html += `<tr><td><b>terminal speed</b></td><td>${deltaCell('terminal', Math.round(b.terminal), Math.round(d.terminal))}</td></tr>`;
    html += `<tr><td><b>time to kill</b></td><td>${deltaCell('ttk', +b.ttk.toFixed(2), +d.ttk.toFixed(2))}</td></tr>`;
    const insp = document.getElementById('insp');
    if (insp) insp.innerHTML = `${html}</tbody></table>`;
  }

  let picksHtml = '';
  for (const id of IDS) {
    picksHtml += `<div class="pickrow"><input type="number" min="0" max="${POOL[id].maxStacks}" value="0" data-id="${id}" />
      <code>${id}</code> <span class="dim">max ${POOL[id].maxStacks}</span></div>`;
  }
  const picks = document.getElementById('picks');
  if (picks) picks.innerHTML = picksHtml;

  root.addEventListener('input', (e) => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || !t.dataset.id) return;
    const id = t.dataset.id;
    counts[id] = Math.max(0, Math.min(POOL[id].maxStacks, Math.round(Number(t.value) || 0)));
    t.value = String(counts[id]);
    renderInspector();
  });
  renderInspector();

  // ---- 4. Sandbox: the whole game loop minus the network ----
  // ~30 lines precisely because sim, render and input are all role-agnostic. If this needs
  // more, something above has a hidden dependency on the network layer.

  const SANDBOX: Player[] = [
    { id: 0, name: 'you', team: 0, mods: [] },
    { id: 1, name: 'dummy', team: 1, mods: [] },
  ];
  let world = createWorld(SANDBOX, POOL);
  const inputs = new Map<PlayerId, Input>();

  document.getElementById('apply')?.addEventListener('click', () => {
    SANDBOX[0].mods = buildMods();
    world = createWorld(SANDBOX, POOL);
    const note = document.getElementById('sbnote');
    if (note) note.textContent = `${SANDBOX[0].mods.length} modifiers applied`;
  });

  void (async () => {
    const scene = await createScene('game');
    let acc = 0;
    scene.app.ticker.add((ticker) => {
      acc += ticker.deltaMS;
      let steps = 0;
      while (acc >= DT * 1000 && steps < 5) {
        inputs.clear();
        inputs.set(0, readInput());
        stepWorld(world, inputs, DT);
        acc -= DT * 1000;
        steps++;
      }
      if (steps === 5) acc = 0;
      // keep the dummy alive so the sandbox never ends
      for (const s of world.ships) if (s.id === 1 && s.hp <= 0) s.hp = world.stats[1].hpMax;
      present(scene, world, world.stats);
    });
    scene.app.start();
  })();
}
