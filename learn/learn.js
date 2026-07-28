/* Void Skirmish learn — lesson viewer.
   Static: needs any static file server (`npm run learn`, or `python -m http.server`).
   Add a lesson == add one line to LESSONS and one .md file beside this one.

   Lesson files live FLAT in learn/: `routeOf` only strips `.md`, and `parseHash` splits the
   hash on its first `/` to separate route from heading anchor, so a route containing a slash
   would break every deep link. */

const LESSONS = [
  { file: '00-orientation.md',    title: 'Orientation',                  chapter: 'Start here' },

  { file: '10-pixi-app.md',       title: 'Booting Pixi',                 chapter: '1 · Pixi primer' },
  { file: '11-pixi-shapes.md',    title: 'Graphics, once',               chapter: '1 · Pixi primer' },
  { file: '12-pixi-stage.md',     title: 'Layers',                       chapter: '1 · Pixi primer' },
  { file: '13-pixi-transform.md', title: 'Moving things',                chapter: '1 · Pixi primer' },
  { file: '14-fixed-loop.md',     title: 'The fixed timestep',           chapter: '1 · Pixi primer' },

  { file: '20-constants.md',      title: 'One file for every number',    chapter: '2 · Objects that tick' },
  { file: '21-input-bits.md',     title: 'One number of input',          chapter: '2 · Objects that tick' },
  { file: '22-math.md',           title: 'Six helpers',                  chapter: '2 · Objects that tick' },
  { file: '23-gameobject.md',     title: 'The GameObject',               chapter: '2 · Objects that tick' },
  { file: '24-world.md',          title: 'The World that owns them',     chapter: '2 · Objects that tick' },
  { file: '25-bullet.md',         title: 'The simplest object',          chapter: '2 · Objects that tick' },
  { file: '26-ship.md',           title: 'The driven object',            chapter: '2 · Objects that tick' },
  { file: '27-collide.md',        title: 'Collision without knowing',    chapter: '2 · Objects that tick' },
  { file: '28-tick.md',           title: 'One tick',                     chapter: '2 · Objects that tick' },

  { file: '30-target.md',         title: 'Targets that come back',       chapter: '3 · Firing range' },
  { file: '31-scoring.md',        title: 'Score from events',            chapter: '3 · Firing range' },
  { file: '32-view.md',           title: 'The render view',              chapter: '3 · Firing range' },
  { file: '33-session.md',        title: 'The seam',                     chapter: '3 · Firing range' },

  { file: '40-keyboard.md',       title: 'Sampling input',               chapter: '4 · Presentation' },
  { file: '41-blend.md',          title: 'Render between ticks',         chapter: '4 · Presentation' },
  { file: '42-present.md',        title: 'Pooled rendering',             chapter: '4 · Presentation' },
  { file: '43-vfx.md',            title: 'Particles and shake',          chapter: '4 · Presentation' },
  { file: '44-audio.md',          title: 'Sound from events',            chapter: '4 · Presentation' },
  { file: '45-hud.md',            title: 'Words are DOM',                chapter: '4 · Presentation' },

  { file: '50-schema.md',         title: "Validate, don't trust",        chapter: '5 · Content' },
  { file: '51-pool.md',           title: 'Folding modifiers',            chapter: '5 · Content' },

  { file: '60-protocol.md',       title: 'The wire format',              chapter: '6 · Network seam' },
  { file: '61-loopback.md',       title: 'A transport you can reproduce', chapter: '6 · Network seam' },
  { file: '62-host.md',           title: 'Authority',                    chapter: '6 · Network seam' },
  { file: '63-predict.md',        title: 'Replaying your own input',     chapter: '6 · Network seam' },
  { file: '64-reconcile.md',      title: 'Living with latency',          chapter: '6 · Network seam' },
  { file: '65-capstone.md',       title: 'Two clients, one truth',       chapter: '6 · Network seam' },

  { file: '70-export.md',         title: 'Ship it',                      chapter: '7 · Ship it' },
];

const HOME = '00-orientation';
const SELFTEST = '__selftest';
const routeOf = (file) => file.replace(/\.md$/i, '');

const $ = (id) => document.getElementById(id);
const el = { doc: $('doc'), nav: $('docNav'), pager: $('pager'), progress: $('progress'),
             input: $('searchInput'), results: $('searchResults'), sidebar: $('sidebar'), scrim: $('scrim') };

/** route -> { meta, frag, toc } */
const store = new Map();
/** flat searchable sections */
const index = [];

/** exercise id -> { id, path, env, route, title, starter, test, preview, hints, previewOnly } */
const EX = new Map();
/** virtual path -> exercise id */
const BY_PATH = new Map();
/** fatal manifest problems found while building (duplicate id / duplicate path) */
const regErrors = [];

let current = null;
let hits = [];
let hitAt = -1;

// ─────────────────────────── progress ───────────────────────────

const PROGRESS_KEY = 'vs-learn-progress';

/** id -> { code: string, passed: boolean, at: number } */
let progress = (() => {
  try { return JSON.parse(localStorage.getItem(PROGRESS_KEY)) || {}; } catch { return {}; }
})();

function saveProgress() {
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress)); } catch { /* private mode */ }
}

function recordProgress(id, patch) {
  progress[id] = { code: '', passed: false, at: 0, ...progress[id], ...patch, at: Date.now() };
  saveProgress();
  refreshPips();
}

// ─────────────────────────── theme ───────────────────────────

const THEME_KEY = 'vs-learn-theme';

function setTheme(name) {
  document.documentElement.dataset.theme = name;
  try { localStorage.setItem(THEME_KEY, name); } catch { /* private mode */ }
  svgCache.clear();
  if (mermaidLib) { mermaidLib.initialize(mermaidConfig()); }
  if (current) paintDiagrams();
  if (typeof onThemeChange === 'function') onThemeChange(name);
}

(function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem(THEME_KEY); } catch { /* ignore */ }
  const dark = saved ? saved === 'dark' : !window.matchMedia('(prefers-color-scheme: light)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();

$('themeToggle').addEventListener('click', () => {
  setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
});

// ─────────────────────────── markdown → DOM ───────────────────────────

marked.use({ gfm: true, breaks: false });

const KEYWORDS = new Set(('const let var function return if else for while do switch case break continue default ' +
  'new class extends implements interface type enum namespace declare abstract ' +
  'import export from as await async yield throw try catch finally delete instanceof typeof in of void ' +
  'this super null undefined true false readonly private public protected static get set satisfies keyof infer is ' +
  'number string boolean bigint symbol object any unknown never').split(' '));

const TOKENS = new RegExp([
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)/.source,                          // 1 comment
  /('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`)/.source, // 2 string
  /\b(0[xXbBoO][\da-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)\b/.source, // 3 number
  /([A-Za-z_$][\w$]*)/.source,                                      // 4 word
].join('|'), 'g');

const escapeHtml = (s) => s.replace(/[&<>]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'));

/** Tiny TS/JS highlighter — cosmetic only, never throws on odd input. Prose fences only;
    workbench editors are Monaco. */
function highlight(code) {
  let out = '';
  let last = 0;
  TOKENS.lastIndex = 0;
  for (let m; (m = TOKENS.exec(code)); ) {
    out += escapeHtml(code.slice(last, m.index));
    last = TOKENS.lastIndex;
    if (m[1]) out += `<span class="tok-com">${escapeHtml(m[1])}</span>`;
    else if (m[2]) out += `<span class="tok-str">${escapeHtml(m[2])}</span>`;
    else if (m[3]) out += `<span class="tok-num">${escapeHtml(m[3])}</span>`;
    else {
      const w = m[4];
      const cls = KEYWORDS.has(w) ? 'tok-key'
        : /^[A-Z]/.test(w) ? 'tok-typ'
        : code.slice(last).match(/^\s*\(/) ? 'tok-fun'
        : '';
      out += cls ? `<span class="${cls}">${escapeHtml(w)}</span>` : escapeHtml(w);
    }
  }
  return out + escapeHtml(code.slice(last));
}

function slugify(text) {
  return text.toLowerCase().trim()
    .replace(/[`'"*_~]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'section';
}

// ─────────────────────────── fenced-block extraction ───────────────────────────

const WB_KINDS = new Set(['exercise', 'test', 'preview', 'hint']);

/** `id=pixi-app path=render/app.ts env=dom` -> { id, path, env }. Values are unquoted, no spaces. */
function parseAttrs(info) {
  const out = {};
  for (const part of info.split(/\s+/).slice(1)) {
    const eq = part.indexOf('=');
    if (eq > 0) out[part.slice(0, eq)] = part.slice(eq + 1);
  }
  return out;
}

/**
 * `marked` only exposes the first word of an info string, so workbench attributes have to be
 * read off the raw markdown before parsing. Returns the markdown with every workbench fence
 * replaced by a mount point (or nothing), plus the blocks in file order.
 */
function extractBlocks(md) {
  const lines = md.split('\n');
  const out = [];
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const open = /^ {0,3}(`{3,})\s*(\S.*)?$/.exec(lines[i]);
    if (!open) { out.push(lines[i]); i++; continue; }

    const close = new RegExp(`^ {0,3}\`{${open[1].length},}\\s*$`);
    let j = i + 1;
    while (j < lines.length && !close.test(lines[j])) j++;

    const info = (open[2] || '').trim();
    const kind = info.split(/\s+/)[0];
    if (WB_KINDS.has(kind)) {
      const block = { kind, attrs: parseAttrs(info), body: lines.slice(i + 1, j).join('\n') };
      blocks.push(block);
      out.push(block);                       // placeholder, resolved below
    } else {
      for (let k = i; k < Math.min(j + 1, lines.length); k++) out.push(lines[k]);
    }
    i = j + 1;
  }

  const owned = new Set(blocks.filter((b) => b.kind === 'exercise').map((b) => b.attrs.id));
  const text = out.map((row) => {
    if (typeof row === 'string') return row;
    // An exercise always mounts. A preview whose `for` has no exercise in this file is a
    // preview-only panel (canvas + Restart, no editor, no tests) and mounts where it sits.
    if (row.kind === 'exercise') return `<div class="wb" data-ex="${escapeHtml(row.attrs.id || '')}"></div>`;
    if (row.kind === 'preview' && !owned.has(row.attrs.for)) {
      return `<div class="wb" data-ex="${escapeHtml(row.attrs.for || '')}"></div>`;
    }
    return '';
  }).join('\n');

  return { text, blocks };
}

/** Fold one lesson's blocks into the global EX / BY_PATH registries. */
function register(meta, route, blocks) {
  const local = new Map();

  for (const b of blocks) {
    if (b.kind !== 'exercise') continue;
    const { id, path, env } = b.attrs;
    if (!id || !path) { regErrors.push(`${meta.file}: exercise block needs id= and path=`); continue; }
    if (EX.has(id)) { regErrors.push(`${meta.file}: duplicate exercise id "${id}" (also in ${EX.get(id).route}.md)`); continue; }
    if (BY_PATH.has(path)) { regErrors.push(`${meta.file}: duplicate path "${path}" (also in ${BY_PATH.get(path)})`); continue; }
    const ex = { id, path, env: env === 'dom' ? 'dom' : 'worker', route, title: meta.title,
                 starter: b.body, test: null, preview: null, hints: [], previewOnly: false };
    EX.set(id, ex);
    BY_PATH.set(path, id);
    local.set(id, ex);
  }

  for (const b of blocks) {
    if (b.kind === 'exercise') continue;
    const id = b.attrs.for;
    if (!id) { regErrors.push(`${meta.file}: ${b.kind} block needs for=`); continue; }
    let ex = EX.get(id);
    if (!ex && b.kind === 'preview') {
      // preview-only lesson: no editor, no tests, just the canvas
      ex = { id, path: null, env: 'dom', route, title: meta.title,
             starter: '', test: null, preview: null, hints: [], previewOnly: true };
      EX.set(id, ex);
    }
    if (!ex) { regErrors.push(`${meta.file}: ${b.kind} for="${id}" has no matching exercise`); continue; }
    if (b.kind === 'test') ex.test = b.body;
    else if (b.kind === 'preview') ex.preview = b.body;
    else ex.hints.push(b.body);
  }
}

/** Parse one lesson into a reusable detached fragment + its TOC. */
function build(meta, md) {
  const route = routeOf(meta.file);
  const extracted = extractBlocks(md);
  register(meta, route, extracted.blocks);

  const host = document.createElement('div');
  host.innerHTML = marked.parse(extracted.text);

  const toc = [];
  const seen = new Map();

  for (const h of host.querySelectorAll('h1, h2, h3, h4')) {
    const base = slugify(h.textContent);
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    const id = n === 1 ? base : `${base}-${n}`;
    h.id = id;
    const a = document.createElement('a');
    a.className = 'anchor';
    a.href = `#/${route}/${id}`;
    a.textContent = '#';
    a.setAttribute('aria-label', `Link to “${h.textContent}”`);
    h.prepend(a);
    if (h.tagName === 'H2' || h.tagName === 'H3') {
      toc.push({ id, depth: h.tagName === 'H2' ? 2 : 3, text: h.textContent.replace(/^#/, '') });
    }
  }

  for (const a of host.querySelectorAll('a[href]')) {
    if (a.classList.contains('anchor')) continue;
    const href = a.getAttribute('href');
    if (/^(?:https?:|mailto:)/i.test(href)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; continue; }
    if (href.startsWith('#')) { a.setAttribute('href', `#/${route}/${href.slice(1)}`); continue; }
    const m = /^(?:\.\/)?([\w.-]+?)\.md(?:#(.*))?$/i.exec(href);
    if (m && store.has(m[1])) a.setAttribute('href', `#/${m[1]}${m[2] ? `/${m[2]}` : ''}`);
  }

  for (const pre of host.querySelectorAll('pre')) {
    const code = pre.firstElementChild;
    if (!code || code.tagName !== 'CODE') continue;
    const lang = (code.className.match(/language-([\w-]+)/) || [, ''])[1].toLowerCase();
    const text = code.textContent.replace(/\n$/, '');

    if (lang === 'mermaid') {
      const box = document.createElement('div');
      box.className = 'mermaid';
      box.dataset.src = text;
      box.innerHTML = '<span class="m-wait">rendering diagram…</span>';
      pre.replaceWith(box);
      continue;
    }

    const box = document.createElement('div');
    box.className = 'code';
    const bar = document.createElement('div');
    bar.className = 'code-bar';
    bar.innerHTML = `<span class="code-lang">${escapeHtml(lang || 'text')}</span><button class="copy" type="button">Copy</button>`;
    if (lang) code.innerHTML = highlight(text);
    pre.replaceWith(box);
    box.append(bar, pre);
  }

  for (const table of host.querySelectorAll('table')) {
    const wrap = document.createElement('div');
    wrap.className = 'table-wrap';
    table.replaceWith(wrap);
    wrap.append(table);
  }

  const frag = document.createDocumentFragment();
  frag.append(...host.childNodes);
  return { meta, route, frag, toc };
}

/** Searchable text of one block: no code-bar chrome, no workbench, diagrams give their source. */
function plainText(node) {
  if (node.classList.contains('wb')) return '';
  if (node.classList.contains('mermaid')) return node.dataset.src || '';
  if (!node.querySelector('.code-bar, .mermaid, .wb')) return node.textContent;
  const copy = node.cloneNode(true);
  for (const junk of copy.querySelectorAll('.code-bar, .mermaid, .wb')) {
    if (junk.classList.contains('mermaid')) junk.replaceWith(document.createTextNode(junk.dataset.src || ''));
    else junk.remove();
  }
  return copy.textContent;
}

/** Flatten a built lesson into heading-scoped search sections. */
function indexDoc(built) {
  const nodes = [...built.frag.childNodes];
  let section = { doc: built.route, docTitle: built.meta.title, heading: built.meta.title, id: '', text: '' };
  const push = () => { if (section.text.trim() || section.id) { section.hay = `${section.heading}\n${section.text}`.toLowerCase(); index.push(section); } };

  for (const node of nodes) {
    if (node.nodeType !== 1) continue;
    if (/^H[1-4]$/.test(node.tagName)) {
      push();
      const heading = node.textContent.replace(/^#/, '').trim();
      section = { doc: built.route, docTitle: built.meta.title, heading, id: node.id, text: '' };
    } else {
      section.text += `${plainText(node).replace(/\s+/g, ' ').trim()} `;
    }
  }
  push();
}

// ─────────────────────────── mermaid (lazy) ───────────────────────────

let mermaidLib = null;
let mermaidLoad = null;
const svgCache = new Map();
let svgSeq = 0;

function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

function mermaidConfig() {
  const dark = document.documentElement.dataset.theme === 'dark';
  return {
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    fontFamily: cssVar('--sans'),
    flowchart: { htmlLabels: true, curve: 'basis', padding: 12 },
    sequence: { actorMargin: 46, useMaxWidth: true },
    themeVariables: {
      darkMode: dark,
      background: cssVar('--bg-soft'),
      primaryColor: cssVar('--surface'),
      primaryTextColor: cssVar('--text'),
      primaryBorderColor: cssVar('--accent'),
      secondaryColor: cssVar('--surface-2'),
      secondaryBorderColor: cssVar('--alt'),
      tertiaryColor: cssVar('--bg-soft'),
      tertiaryBorderColor: cssVar('--line'),
      lineColor: cssVar('--text-mute'),
      textColor: cssVar('--text'),
      mainBkg: cssVar('--surface'),
      nodeBorder: cssVar('--accent'),
      clusterBkg: cssVar('--bg'),
      clusterBorder: cssVar('--line'),
      edgeLabelBackground: cssVar('--bg-soft'),
      fontSize: '14px',
      actorBkg: cssVar('--surface'),
      actorBorder: cssVar('--alt'),
      actorTextColor: cssVar('--text'),
      signalColor: cssVar('--text-dim'),
      signalTextColor: cssVar('--text-dim'),
      labelBoxBkgColor: cssVar('--surface-2'),
      labelBoxBorderColor: cssVar('--line'),
      labelTextColor: cssVar('--text'),
      loopTextColor: cssVar('--text-dim'),
      noteBkgColor: cssVar('--surface-2'),
      noteBorderColor: cssVar('--alt'),
      noteTextColor: cssVar('--text'),
      sequenceNumberColor: cssVar('--accent-in'),
    },
  };
}

function loadMermaid() {
  if (mermaidLoad) return mermaidLoad;
  mermaidLoad = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'vendor/mermaid.min.js';
    s.onload = () => resolve(window.mermaid);
    s.onerror = () => reject(new Error('vendor/mermaid.min.js failed to load'));
    document.head.append(s);
  }).then((lib) => { mermaidLib = lib; lib.initialize(mermaidConfig()); return lib; });
  return mermaidLoad;
}

/** Render every diagram in the mounted lesson. Cached per (theme, source). */
async function paintDiagrams() {
  const boxes = [...el.doc.querySelectorAll('.mermaid[data-src]')];
  if (!boxes.length) return;
  const theme = document.documentElement.dataset.theme;

  const pending = boxes.filter((b) => {
    const cached = svgCache.get(`${theme}\u0000${b.dataset.src}`);
    if (cached === undefined) return true;
    b.classList.remove('failed');
    b.innerHTML = cached;
    return false;
  });
  if (!pending.length) return;

  let lib;
  try { lib = await loadMermaid(); } catch (err) {
    for (const b of pending) fallback(b, err.message);
    return;
  }

  for (const b of pending) {
    const src = b.dataset.src;
    const key = `${theme}\u0000${src}`;
    try {
      const { svg } = await lib.render(`mmd-${++svgSeq}`, src);
      svgCache.set(key, svg);
      if (b.isConnected) { b.classList.remove('failed'); b.innerHTML = svg; }
    } catch (err) {
      fallback(b, String(err && err.message ? err.message : err));
    }
  }
}

function fallback(box, why) {
  box.classList.add('failed');
  box.textContent = '';
  const pre = document.createElement('pre');
  pre.textContent = `${why}\n\n${box.dataset.src}`;
  box.append(pre);
}

// ─────────────────────────── navigation ───────────────────────────

/** Exercise ids authored in one lesson, in file order. */
function exercisesOf(route) {
  const out = [];
  for (const ex of EX.values()) if (ex.route === route && !ex.previewOnly) out.push(ex.id);
  return out;
}

function refreshPips() {
  for (const pip of el.nav.querySelectorAll('.nav-pip')) {
    const ids = exercisesOf(pip.dataset.route);
    pip.hidden = ids.length === 0;
    pip.classList.toggle('on', ids.length > 0 && ids.every((id) => progress[id] && progress[id].passed));
  }
}

function renderNav() {
  const frag = document.createDocumentFragment();
  let chapter = null;
  LESSONS.forEach((meta, i) => {
    if (meta.chapter !== chapter) {
      chapter = meta.chapter;
      const h = document.createElement('h4');
      h.className = 'nav-chap';
      h.textContent = chapter;
      frag.append(h);
    }
    const route = routeOf(meta.file);
    const group = document.createElement('div');
    group.className = 'nav-group';
    group.dataset.route = route;
    const a = document.createElement('a');
    a.className = 'nav-doc';
    a.href = `#/${route}`;
    a.innerHTML = `<span class="nav-idx">${i === 0 ? '·' : i}</span><span>${escapeHtml(meta.title)}</span>` +
                  `<span class="nav-pip" data-route="${route}" hidden></span>`;
    group.append(a);
    frag.append(group);
  });
  el.nav.replaceChildren(frag);
  refreshPips();
}

function renderToc(route) {
  for (const stale of el.nav.querySelectorAll('.nav-toc')) stale.remove();
  for (const a of el.nav.querySelectorAll('.nav-doc')) a.removeAttribute('aria-current');

  const group = el.nav.querySelector(`.nav-group[data-route="${route}"]`);
  if (!group) return;
  group.firstElementChild.setAttribute('aria-current', 'page');

  const built = store.get(route);
  if (!built || !built.toc.length) return;
  const ul = document.createElement('ul');
  ul.className = 'nav-toc';
  for (const h of built.toc) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = `#/${route}/${h.id}`;
    a.dataset.id = h.id;
    if (h.depth === 3) a.className = 'lvl3';
    a.textContent = h.text;
    li.append(a);
    ul.append(li);
  }
  group.append(ul);
}

function renderPager(route) {
  const i = LESSONS.findIndex((d) => routeOf(d.file) === route);
  const frag = document.createDocumentFragment();
  const link = (meta, kind) => {
    const a = document.createElement('a');
    a.className = kind;
    a.href = `#/${routeOf(meta.file)}`;
    a.innerHTML = `<span class="lbl">${kind === 'prev' ? 'Previous' : 'Next'}</span><span class="ttl">${escapeHtml(meta.title)}</span>`;
    return a;
  };
  if (i > 0) frag.append(link(LESSONS[i - 1], 'prev'));
  else frag.append(document.createElement('div'));
  if (i >= 0 && i < LESSONS.length - 1) frag.append(link(LESSONS[i + 1], 'next'));
  el.pager.replaceChildren(frag);
}

function parseHash() {
  const raw = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  if (!raw) return { route: HOME, id: '' };
  const cut = raw.indexOf('/');
  const route = cut < 0 ? raw : raw.slice(0, cut);
  const id = cut < 0 ? '' : raw.slice(cut + 1);
  return { route: store.has(route) ? route : routeOf(route), id };
}

function show({ route, id }) {
  if (route === SELFTEST) {
    if (current === SELFTEST) return;
    if (typeof unmountWorkbenches === 'function') unmountWorkbenches();
    current = SELFTEST;
    document.title = 'Self-test — Void Skirmish learn';
    el.pager.replaceChildren();
    for (const a of el.nav.querySelectorAll('.nav-doc')) a.removeAttribute('aria-current');
    for (const stale of el.nav.querySelectorAll('.nav-toc')) stale.remove();
    if (typeof runSelfTest === 'function') runSelfTest(el.doc);
    else el.doc.innerHTML = '<div class="doc-error"><h1>Self-test unavailable</h1><p>workbench.js did not load.</p></div>';
    el.doc.removeAttribute('aria-busy');
    window.scrollTo({ top: 0, behavior: 'auto' });
    closeNav();
    return;
  }

  const built = store.get(route) || store.get(HOME);
  if (!built) return;

  if (current !== built.route) {
    if (typeof unmountWorkbenches === 'function') unmountWorkbenches();
    current = built.route;
    el.doc.setAttribute('aria-busy', 'true');
    el.doc.replaceChildren(built.frag.cloneNode(true));
    el.doc.removeAttribute('aria-busy');
    document.title = `${built.meta.title} — Void Skirmish learn`;
    renderToc(built.route);
    renderPager(built.route);
    for (const a of document.querySelectorAll('.topbar-links a')) {
      if (a.getAttribute('href') === `#/${built.route}`) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    paintDiagrams();
    if (typeof mountWorkbenches === 'function') mountWorkbenches(el.doc);
  }

  const target = id && el.doc.querySelector(`[id="${CSS.escape(id)}"]`);
  if (target) target.scrollIntoView({ block: 'start', behavior: 'auto' });
  else window.scrollTo({ top: 0, behavior: 'auto' });
  syncScroll();
  closeNav();
}

// scroll spy + progress, one rAF-coalesced listener
let queued = false;
function syncScroll() {
  const offset = 98;
  const heads = el.doc.querySelectorAll('h2[id], h3[id]');
  let active = '';
  for (const h of heads) {
    if (h.getBoundingClientRect().top <= offset) active = h.id;
    else break;
  }
  for (const a of el.nav.querySelectorAll('.nav-toc a')) a.classList.toggle('on', a.dataset.id === active);

  const span = document.documentElement.scrollHeight - window.innerHeight;
  el.progress.style.width = `${span > 8 ? Math.min(100, (window.scrollY / span) * 100) : 0}%`;
}
addEventListener('scroll', () => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; syncScroll(); });
}, { passive: true });

// ─────────────────────────── search ───────────────────────────

function search(query) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const phrase = query.toLowerCase().trim();
  const out = [];

  for (const s of index) {
    let score = 0;
    const heading = s.heading.toLowerCase();
    for (const t of terms) {
      if (!s.hay.includes(t)) { score = -1; break; }
      if (heading.includes(t)) score += 14;
      if (s.docTitle.toLowerCase().includes(t)) score += 6;
      let at = -1, n = 0;
      while ((at = s.hay.indexOf(t, at + 1)) !== -1 && n < 20) n++;
      score += n;
    }
    if (score < 0) continue;
    if (heading.includes(phrase)) score += 30;
    if (s.text.toLowerCase().includes(phrase)) score += 10;
    if (!s.id) score += 4;
    out.push({ s, score });
  }

  out.sort((a, b) => b.score - a.score || a.s.doc.localeCompare(b.s.doc));
  return out.slice(0, 24).map((r) => r.s).map((s) => ({ ...s, snip: snippet(s.text, terms) }));
}

function snippet(text, terms) {
  const low = text.toLowerCase();
  let at = -1;
  for (const t of terms) { const i = low.indexOf(t); if (i !== -1 && (at === -1 || i < at)) at = i; }
  const start = Math.max(0, at - 60);
  const raw = text.slice(start, start + 190);
  let html = escapeHtml(raw);
  const re = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  html = html.replace(re, '<mark>$1</mark>');
  return (start > 0 ? '…' : '') + html + (start + 190 < text.length ? '…' : '');
}

function renderResults(list, query) {
  hits = list;
  hitAt = -1;
  if (!query.trim()) { closeResults(); return; }

  const frag = document.createDocumentFragment();
  if (!list.length) {
    const p = document.createElement('div');
    p.className = 'results-empty';
    p.textContent = `No match for “${query.trim()}”`;
    frag.append(p);
  } else {
    const c = document.createElement('div');
    c.className = 'results-count';
    c.textContent = `${list.length}${list.length === 24 ? '+' : ''} section${list.length === 1 ? '' : 's'}`;
    frag.append(c);
    list.forEach((s, i) => {
      const a = document.createElement('a');
      a.className = 'hit';
      a.href = `#/${s.doc}${s.id ? `/${s.id}` : ''}`;
      a.setAttribute('role', 'option');
      a.dataset.i = String(i);
      a.innerHTML =
        `<span class="hit-top"><span class="hit-title">${escapeHtml(s.heading)}</span>` +
        `<span class="hit-doc">${escapeHtml(s.docTitle)}</span></span>` +
        `<span class="hit-snip">${s.snip}</span>`;
      frag.append(a);
    });
  }
  el.results.replaceChildren(frag);
  el.results.hidden = false;
  el.input.setAttribute('aria-expanded', 'true');
}

function closeResults() {
  el.results.hidden = true;
  el.results.replaceChildren();
  el.input.setAttribute('aria-expanded', 'false');
  hits = [];
  hitAt = -1;
}

function moveHit(step) {
  const items = el.results.querySelectorAll('.hit');
  if (!items.length) return;
  hitAt = hitAt < 0 ? (step > 0 ? 0 : items.length - 1) : (hitAt + step + items.length) % items.length;
  items.forEach((n, i) => n.classList.toggle('on', i === hitAt));
  items[hitAt].scrollIntoView({ block: 'nearest' });
}

let debounce = 0;
el.input.addEventListener('input', () => {
  clearTimeout(debounce);
  const q = el.input.value;
  debounce = setTimeout(() => renderResults(search(q), q), 70);
});
el.input.addEventListener('focus', () => { if (el.input.value.trim() && !hits.length) renderResults(search(el.input.value), el.input.value); });

el.input.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); moveHit(1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); moveHit(-1); }
  else if (e.key === 'Enter') {
    const pick = el.results.querySelectorAll('.hit')[hitAt < 0 ? 0 : hitAt];
    if (pick) { e.preventDefault(); location.hash = pick.getAttribute('href'); el.input.blur(); closeResults(); }
  } else if (e.key === 'Escape') { el.input.value = ''; closeResults(); el.input.blur(); }
});

el.results.addEventListener('click', (e) => {
  if (e.target.closest('.hit')) closeResults();
});

document.addEventListener('click', (e) => {
  if (!$('search').contains(e.target)) closeResults();
});

addEventListener('keydown', (e) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
  if (document.activeElement?.closest?.('.wb-editor, .wb-solution-editor')) return;
  if ((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
    e.preventDefault();
    el.input.focus();
    el.input.select();
  }
});

// ─────────────────────────── chrome ───────────────────────────

el.doc.addEventListener('click', async (e) => {
  const btn = e.target.closest('.copy');
  if (!btn) return;
  const code = btn.closest('.code')?.querySelector('code');
  if (!code) return;
  try {
    await navigator.clipboard.writeText(code.textContent);
    btn.textContent = 'Copied';
  } catch {
    btn.textContent = 'Blocked';
  }
  btn.classList.add('done');
  setTimeout(() => { btn.textContent = 'Copy'; btn.classList.remove('done'); }, 1400);
});

function closeNav() { document.body.classList.remove('nav-open'); el.scrim.hidden = true; $('navToggle').setAttribute('aria-expanded', 'false'); }
$('navToggle').addEventListener('click', () => {
  const open = !document.body.classList.contains('nav-open');
  document.body.classList.toggle('nav-open', open);
  el.scrim.hidden = !open;
  $('navToggle').setAttribute('aria-expanded', String(open));
});
el.scrim.addEventListener('click', closeNav);
el.sidebar.addEventListener('click', (e) => { if (e.target.closest('a')) closeNav(); });


// ─────────────────────────── boot ───────────────────────────

addEventListener('hashchange', () => show(parseHash()));

async function boot() {
  renderNav();
  el.doc.innerHTML = '<p class="m-wait">Loading lessons…</p>';

  const texts = await Promise.all(LESSONS.map(async (meta) => {
    const res = await fetch(meta.file, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`${meta.file}: HTTP ${res.status}`);
    return res.text();
  })).catch((err) => err);

  if (texts instanceof Error) {
    el.doc.innerHTML =
      `<div class="doc-error"><h1>Could not load the markdown</h1>` +
      `<p><code>${escapeHtml(texts.message)}</code></p>` +
      `<p>This page reads the <code>.md</code> files over HTTP, so it needs a static server — ` +
      `<code>npm run learn</code>, or <code>python -m http.server</code> in the repo root and open ` +
      `<code>/learn/</code>. Opening it straight off the filesystem (<code>file://</code>) is blocked ` +
      `by the browser.</p></div>`;
    el.doc.removeAttribute('aria-busy');
    return;
  }

  // two passes: register routes first so cross-lesson link rewriting can resolve them
  LESSONS.forEach((meta) => store.set(routeOf(meta.file), null));
  LESSONS.forEach((meta, i) => {
    const built = build(meta, texts[i]);
    store.set(built.route, built);
  });

  if (regErrors.length) {
    el.doc.innerHTML =
      `<div class="doc-error"><h1>Lesson manifest is broken</h1><ul>` +
      regErrors.map((e) => `<li><code>${escapeHtml(e)}</code></li>`).join('') +
      `</ul><p>Two exercises sharing an id or a virtual path would silently shadow one another ` +
      `at link time, so the site refuses to boot.</p></div>`;
    el.doc.removeAttribute('aria-busy');
    return;
  }

  for (const meta of LESSONS) indexDoc(store.get(routeOf(meta.file)));
  refreshPips();

  show(parseHash());
}

boot();
