/* Void Skirmish docs viewer.
   Static: needs any static file server (`npm run dev` → /docs/, or `python -m http.server`).
   Add a new doc == add one line to DOCS. */

const DOCS = [
  { file: 'README.md',        title: 'Overview' },
  { file: 'architecture.md',  title: 'Architecture' },
  { file: 'core.md',          title: 'Core' },
  { file: 'content.md',       title: 'Content' },
  { file: 'simulation.md',    title: 'Simulation' },
  { file: 'match.md',         title: 'Match flow' },
  { file: 'networking.md',    title: 'Networking' },
  { file: 'prediction.md',    title: 'Peer netcode' },
  { file: 'sessions.md',      title: 'Sessions' },
  { file: 'presentation.md',  title: 'Presentation' },
  { file: 'player-flow.md',   title: 'Player flow' },
  { file: 'testing.md',       title: 'Testing' },
];

const HOME = 'README';
const routeOf = (file) => file.replace(/\.md$/i, '');

const $ = (id) => document.getElementById(id);
const el = { doc: $('doc'), nav: $('docNav'), pager: $('pager'), progress: $('progress'),
             input: $('searchInput'), results: $('searchResults'), sidebar: $('sidebar'), scrim: $('scrim') };

/** route -> { meta, frag, toc, headings } */
const store = new Map();
/** flat searchable sections */
const index = [];

let current = null;
let hits = [];
let hitAt = -1;

// ─────────────────────────── theme ───────────────────────────

const THEME_KEY = 'vs-docs-theme';

function setTheme(name) {
  document.documentElement.dataset.theme = name;
  try { localStorage.setItem(THEME_KEY, name); } catch { /* private mode */ }
  svgCache.clear();
  if (mermaidLib) { mermaidLib.initialize(mermaidConfig()); }
  if (current) paintDiagrams();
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

/** Tiny TS/JS highlighter — cosmetic only, never throws on odd input. */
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

/** Parse one doc into a reusable detached fragment + its TOC. */
function build(meta, md) {
  const route = routeOf(meta.file);
  const host = document.createElement('div');
  host.innerHTML = marked.parse(md);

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

/** Searchable text of one block: no code-bar chrome, diagrams contribute their source. */
function plainText(node) {
  if (node.classList.contains('mermaid')) return node.dataset.src || '';
  if (!node.querySelector('.code-bar, .mermaid')) return node.textContent;
  const copy = node.cloneNode(true);
  for (const junk of copy.querySelectorAll('.code-bar, .mermaid')) {
    if (junk.classList.contains('mermaid')) junk.replaceWith(document.createTextNode(junk.dataset.src || ''));
    else junk.remove();
  }
  return copy.textContent;
}

/** Flatten a built doc into heading-scoped search sections. */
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

/** Render every diagram in the mounted doc. Cached per (theme, source). */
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

function renderNav() {
  const frag = document.createDocumentFragment();
  DOCS.forEach((meta, i) => {
    const route = routeOf(meta.file);
    const group = document.createElement('div');
    group.className = 'nav-group';
    group.dataset.route = route;
    const a = document.createElement('a');
    a.className = 'nav-doc';
    a.href = `#/${route}`;
    a.innerHTML = `<span class="nav-idx">${i === 0 ? '·' : i}</span><span>${escapeHtml(meta.title)}</span>`;
    group.append(a);
    frag.append(group);
  });
  el.nav.replaceChildren(frag);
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
  const i = DOCS.findIndex((d) => routeOf(d.file) === route);
  const frag = document.createDocumentFragment();
  const link = (meta, kind) => {
    const a = document.createElement('a');
    a.className = kind;
    a.href = `#/${routeOf(meta.file)}`;
    a.innerHTML = `<span class="lbl">${kind === 'prev' ? 'Previous' : 'Next'}</span><span class="ttl">${escapeHtml(meta.title)}</span>`;
    return a;
  };
  if (i > 0) frag.append(link(DOCS[i - 1], 'prev'));
  else frag.append(document.createElement('div'));
  if (i >= 0 && i < DOCS.length - 1) frag.append(link(DOCS[i + 1], 'next'));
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
  const built = store.get(route) || store.get(HOME);
  if (!built) return;

  if (current !== built.route) {
    current = built.route;
    el.doc.setAttribute('aria-busy', 'true');
    el.doc.replaceChildren(built.frag.cloneNode(true));
    el.doc.removeAttribute('aria-busy');
    document.title = `${built.meta.title} — Void Skirmish docs`;
    renderToc(built.route);
    renderPager(built.route);
    for (const a of document.querySelectorAll('.topbar-links a')) {
      if (a.getAttribute('href') === `#/${built.route}`) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    paintDiagrams();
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
  el.doc.innerHTML = '<p class="m-wait">Loading documentation…</p>';

  const texts = await Promise.all(DOCS.map(async (meta) => {
    const res = await fetch(meta.file, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`${meta.file}: HTTP ${res.status}`);
    return res.text();
  })).catch((err) => err);

  if (texts instanceof Error) {
    el.doc.innerHTML =
      `<div class="doc-error"><h1>Could not load the markdown</h1>` +
      `<p><code>${escapeHtml(texts.message)}</code></p>` +
      `<p>This page reads the <code>.md</code> files over HTTP, so it needs a static server — ` +
      `<code>npm run dev</code> then open <code>/docs/</code>, or <code>python -m http.server</code> ` +
      `in this folder. Opening it straight off the filesystem (<code>file://</code>) is blocked by the browser.</p></div>`;
    el.doc.removeAttribute('aria-busy');
    return;
  }

  // two passes: register routes first so cross-doc link rewriting can resolve them
  DOCS.forEach((meta) => store.set(routeOf(meta.file), null));
  DOCS.forEach((meta, i) => {
    const built = build(meta, texts[i]);
    store.set(built.route, built);
  });
  for (const meta of DOCS) indexDoc(store.get(routeOf(meta.file)));

  show(parseHash());
}

boot();
