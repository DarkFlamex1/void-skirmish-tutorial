/* Void Skirmish learn — the workbench.
 *
 * A plain script, like learn.js, sharing its globals (LESSONS, EX, BY_PATH, progress, …).
 *
 * Monaco is both the editor and the compiler: it gives real TypeScript IntelliSense and
 * red-squiggle diagnostics across the student's whole virtual project, and its bundled
 * `tsWorker` performs the transpile — which is why no separate TypeScript is vendored.
 *
 * Every virtual module is a Monaco model at `file:///<vpath>`. With `baseUrl: 'file:///'` and
 * NodeJs resolution a bare import `'sim/ship'` resolves to `file:///sim/ship.ts` with no
 * `paths` mapping at all, so the specifier a student writes is the vpath minus `.ts` — exactly
 * what the exported project uses once the paths become relative.
 */

/* globals monaco, require, LESSONS, EX, BY_PATH, routeOf, progress, recordProgress, escapeHtml */

const MONACO_DIR = 'vendor/monaco';
// `.js`, not `.mjs`: plenty of static servers (python -m http.server among them) hand `.mjs`
// back as text/plain, and a browser refuses to evaluate that as a module.
const PIXI_URL = new URL('vendor/pixi.min.js', location.href).href;
const HARNESS_URL = new URL('harness.js', location.href).href;
const RUNNER_URL = new URL('runner.js', location.href).href;
const RUN_TIMEOUT_MS = 3000;

/**
 * The single source of truth for which matchers exist: this declaration and
 * `learn/harness.js` are written together, so a matcher the student can autocomplete is
 * always a matcher they can run — and one real vitest also implements.
 */
const VITEST_DTS = [
  "declare module 'vitest' {",
  '  export interface Assertion<T = unknown> {',
  '    toBe(expected: T): void;',
  '    toEqual(expected: unknown): void;',
  '    toBeCloseTo(expected: number, digits?: number): void;',
  '    toBeTruthy(): void;',
  '    toBeFalsy(): void;',
  '    toBeNull(): void;',
  '    toBeUndefined(): void;',
  '    toBeDefined(): void;',
  '    toBeInstanceOf(expected: abstract new (...args: never[]) => unknown): void;',
  '    toBeGreaterThan(expected: number): void;',
  '    toBeGreaterThanOrEqual(expected: number): void;',
  '    toBeLessThan(expected: number): void;',
  '    toBeLessThanOrEqual(expected: number): void;',
  '    toHaveLength(expected: number): void;',
  '    toContain(expected: unknown): void;',
  '    toThrow(expected?: string | RegExp): void;',
  '    toThrowError(expected?: string | RegExp): void;',
  '    readonly not: Assertion<T>;',
  '  }',
  '  export function expect<T>(actual: T): Assertion<T>;',
  '  export function describe(name: string, fn: () => void): void;',
  '  export function it(name: string, fn: () => void | Promise<void>): void;',
  '  export function test(name: string, fn: () => void | Promise<void>): void;',
  '  export function beforeEach(fn: () => void | Promise<void>): void;',
  '  export function afterEach(fn: () => void | Promise<void>): void;',
  '}',
].join('\n');

/** A student-visible failure: a bad import, a syntax error, a cycle. Never a bug in the site. */
class CompileError extends Error {
  constructor(message) { super(message); this.name = 'CompileError'; }
}

// ─────────────────────────── Monaco boot (once, lazily) ───────────────────────────

let monacoBoot = null;

function themeName() { return document.documentElement.dataset.theme === 'light' ? 'vs' : 'vs-dark'; }

function onThemeChange() {
  if (window.monaco && monaco.editor) monaco.editor.setTheme(themeName());
}

function bootMonaco() {
  if (monacoBoot) return monacoBoot;
  monacoBoot = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `${MONACO_DIR}/vs/loader.js`;
    s.onload = resolve;
    s.onerror = () => reject(new Error(`${MONACO_DIR}/vs/loader.js failed to load`));
    document.head.append(s);
  }).then(() => new Promise((resolve) => {
    // Must be a path relative to the PAGE; worker-proxy.js then sets its own baseUrl so
    // `importScripts('vs/base/worker/workerMain.js')` resolves next to itself.
    self.MonacoEnvironment = { getWorkerUrl: () => `${MONACO_DIR}/worker-proxy.js` };
    require.config({ paths: { vs: `${MONACO_DIR}/vs` } });
    require(['vs/editor/editor.main'], resolve);
  })).then(async () => {
    const res = await fetch('vendor/pixi.d.ts.txt', { cache: 'force-cache' });
    if (!res.ok) throw new Error(`vendor/pixi.d.ts.txt: HTTP ${res.status}`);
    const pixiDts = await res.text();

    const ts = monaco.languages.typescript;
    ts.typescriptDefaults.setCompilerOptions({
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.NodeJs,
      baseUrl: 'file:///',
      lib: ['es2023', 'dom'],
      // Stricter than the repo's own tsconfig on purpose: the editor is the only place a type
      // error is visible before `tsc` runs in the exported project.
      strict: true,
      allowNonTsExtensions: true,
      noEmitOnError: false,
      skipLibCheck: true,
    });
    ts.typescriptDefaults.setEagerModelSync(true);
    ts.typescriptDefaults.addExtraLib(pixiDts, 'file:///node_modules/pixi.js/index.d.ts');
    ts.typescriptDefaults.addExtraLib(VITEST_DTS, 'file:///vitest.d.ts');
    monaco.editor.setTheme(themeName());
    return monaco;
  });
  return monacoBoot;
}

// ─────────────────────────── models ───────────────────────────

const uriFor = (path) => monaco.Uri.parse(`file:///${path}`);
const testPathOf = (ex) => ex.path.replace(/\.ts$/, '.test.ts');
const previewPathOf = (ex) => `__preview/${ex.id}.ts`;

function setModel(uri, text) {
  const existing = monaco.editor.getModel(uri);
  if (!existing) return monaco.editor.createModel(text, 'typescript', uri);
  if (existing.getValue() !== text) existing.setValue(text);
  return existing;
}

/** One shared scanner. `sim/object.ts` and `sim/world.ts` import each other's types on purpose,
    so every walk over this needs a visited set. */
function specifiersOf(text) {
  const re = /(\bfrom\s*|\bimport\s*\(\s*|\bexport\s+[^;]*?\bfrom\s*)(['"])([^'"]+)\2/g;
  const out = [];
  for (let m; (m = re.exec(text)); ) if (!out.includes(m[3])) out.push(m[3]);
  return out;
}

function rewriteSpecifiers(text, map) {
  const re = /(\bfrom\s*|\bimport\s*\(\s*|\bexport\s+[^;]*?\bfrom\s*)(['"])([^'"]+)\2/g;
  return text.replace(re, (whole, pre, quote, spec) => (map.has(spec) ? pre + quote + map.get(spec) + quote : whole));
}

const vpathOf = (spec) => (BY_PATH.has(`${spec}.ts`) ? `${spec}.ts` : BY_PATH.has(spec) ? spec : null);

/** Models for the exercise's whole TypeScript import closure, so IntelliSense resolves. */
async function ensureModels(ex, liveText) {
  if (!ex.path) return;
  const ctx = newContext({ liveId: ex.id, liveCode: liveText });
  const seen = new Set([ex.path]);
  const queue = [{ path: ex.path, text: liveText }];
  while (queue.length) {
    const { path, text } = queue.shift();
    if (path !== ex.path) setModel(uriFor(path), text);
    for (const spec of specifiersOf(text)) {
      const vp = vpathOf(spec);
      if (!vp || seen.has(vp)) continue;
      seen.add(vp);
      try { queue.push({ path: vp, text: await moduleSource(vp, ctx) }); } catch { /* missing solution: skip */ }
    }
  }
}

// ─────────────────────────── reference solutions ───────────────────────────

const solutionCache = new Map();

function b64ToText(b64) {
  const bin = atob(b64.replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function loadSolution(id) {
  if (!solutionCache.has(id)) {
    solutionCache.set(id, fetch(`solutions/${id}.b64`, { cache: 'no-cache' })
      .then((r) => { if (!r.ok) throw new CompileError(`solutions/${id}.b64: HTTP ${r.status}`); return r.text(); })
      .then(b64ToText)
      .catch((err) => { solutionCache.delete(id); throw err instanceof CompileError ? err : new CompileError(String(err.message || err)); }));
  }
  return solutionCache.get(id);
}

/**
 * Source selection for one virtual module:
 *   1. the exercise currently being run → the live editor buffer;
 *   2. else the saved code, but only if that exercise `passed`;
 *   3. else the reference solution, and the panel names it in the banner.
 *
 * Rule 2 deliberately uses `passed`, not merely "saved": linking a half-written module would
 * break every downstream preview with an error that looks like this lesson's fault.
 */
async function moduleSource(path, ctx) {
  const id = BY_PATH.get(path);
  if (!id) throw new CompileError(`unknown module path "${path}" — no lesson declares it`);
  if (!ctx.referenceOnly) {
    if (id === ctx.liveId) return ctx.liveCode;
    const saved = progress[id];
    if (saved && saved.passed && saved.code) return saved.code;
  }
  ctx.banner.add(path);
  return loadSolution(id);
}

// ─────────────────────────── transpile and link ───────────────────────────

function newContext(opts) {
  return {
    liveId: opts.liveId || null,
    liveCode: opts.liveCode || '',
    referenceOnly: !!opts.referenceOnly,
    previewLimit: opts.previewLimit == null ? null : opts.previewLimit,
    built: new Map(),
    stack: [],
    urls: [],
    banner: new Set(),
    semantic: 0,
  };
}

function revokeContext(ctx) {
  for (const url of ctx.urls.splice(0)) URL.revokeObjectURL(url);
}

function flattenMessage(m) {
  if (typeof m === 'string') return m;
  if (!m) return '';
  let out = m.messageText || '';
  for (let n = m.next && m.next[0]; n; n = n.next && n.next[0]) out += ` ${n.messageText}`;
  return out;
}

function formatDiagnostics(model, label, diags) {
  return diags.slice(0, 8).map((d) => {
    const pos = model.getPositionAt(d.start || 0);
    return `${label}:${pos.lineNumber}:${pos.column} — ${flattenMessage(d.messageText)}`;
  }).join('\n');
}

/**
 * Syntactic errors block the run; semantic ones only warn. Real vitest does not typecheck, so
 * blocking on a type error would teach a false model of the toolchain.
 */
async function emitModule(uri, label, ctx) {
  const model = monaco.editor.getModel(uri);
  const getWorker = await monaco.languages.typescript.getTypeScriptWorker();
  const client = await getWorker(uri);
  const key = uri.toString();

  const syntactic = await client.getSyntacticDiagnostics(key);
  if (syntactic.length) throw new CompileError(formatDiagnostics(model, label, syntactic));

  const semantic = await client.getSemanticDiagnostics(key);
  ctx.semantic += semantic.length;

  const out = await client.getEmitOutput(key);
  const file = (out.outputFiles || []).find((f) => /\.js$/.test(f.name)) || (out.outputFiles || [])[0];
  if (!file) throw new CompileError(`${label}: the compiler emitted nothing`);
  return file.text;
}

function lessonIndexOfRoute(route) {
  return LESSONS.findIndex((l) => routeOf(l.file) === route);
}

function guardForwardImport(path, ctx, label) {
  if (ctx.previewLimit === null) return;
  const owner = EX.get(BY_PATH.get(path));
  if (owner && lessonIndexOfRoute(owner.route) > ctx.previewLimit) {
    throw new CompileError(`${label}: preview cannot import ${path} — it is authored later`);
  }
}

async function resolveSpecifier(spec, ctx, label) {
  const vp = vpathOf(spec);
  if (vp) { guardForwardImport(vp, ctx, label); return buildModule(vp, ctx); }
  if (spec === 'pixi.js') return PIXI_URL;
  if (spec === 'vitest') return HARNESS_URL;
  throw new CompileError(`${label}: unknown import "${spec}" — use a module path, "pixi.js" or "vitest"`);
}

async function resolveAll(js, ctx, label) {
  if (/\bimport\s*\(\s*(?!['"])/.test(js)) {
    throw new CompileError(`${label}: dynamic import() needs a literal module path`);
  }
  const map = new Map();
  for (const spec of specifiersOf(js)) map.set(spec, await resolveSpecifier(spec, ctx, label));
  return map;
}

function makeBlob(js, ctx) {
  const url = URL.createObjectURL(new Blob([js], { type: 'text/javascript' }));
  ctx.urls.push(url);
  return url;
}

/**
 * Depth-first from the emitted JS: emit, scan, recurse into every unbuilt vpath, then blob.
 * Dependencies are discovered, never declared, so the graph can never drift from the code.
 * Type-only imports vanish during emit and are correctly never built — which is also what
 * breaks the `sim/object.ts` ⇄ `sim/world.ts` type cycle at runtime.
 */
async function buildModule(path, ctx) {
  const done = ctx.built.get(path);
  if (done) return done;
  if (ctx.stack.includes(path)) {
    throw new CompileError(`runtime import cycle: ${[...ctx.stack, path].join(' → ')}`);
  }
  ctx.stack.push(path);
  try {
    const src = await moduleSource(path, ctx);
    setModel(uriFor(path), src);
    const js = await emitModule(uriFor(path), path, ctx);
    const map = await resolveAll(js, ctx, path);
    const url = makeBlob(rewriteSpecifiers(js, map), ctx);
    ctx.built.set(path, url);
    return url;
  } finally {
    ctx.stack.pop();
  }
}

/** Links an entry module (a test file or a preview) that is not itself a registered vpath. */
async function linkEntry(uri, label, ctx) {
  const js = await emitModule(uri, label, ctx);
  const map = await resolveAll(js, ctx, label);
  return makeBlob(rewriteSpecifiers(js, map), ctx);
}

/** blob: URL → the module path it was built from, so stack frames read like source. */
function humanise(text, ctx, entryUrl, entryLabel) {
  let out = String(text || '');
  for (const [path, url] of ctx.built) out = out.split(url).join(path);
  if (entryUrl) out = out.split(entryUrl).join(entryLabel);
  return out;
}

// ─────────────────────────── run environments ───────────────────────────

/** Pure exercises: a module worker, so `while (true) {}` costs 3 s and not the tab. */
function runInWorker(testUrl) {
  return new Promise((resolve) => {
    let worker;
    try {
      worker = new Worker(`${RUNNER_URL}?test=${encodeURIComponent(testUrl)}`, { type: 'module' });
    } catch (err) {
      resolve({ error: `could not start the test worker: ${err.message || err}` });
      return;
    }
    const timer = setTimeout(() => {
      worker.terminate();
      resolve({ error: 'timed out after 3s — check for an infinite loop' });
    }, RUN_TIMEOUT_MS);
    worker.onmessage = (e) => { clearTimeout(timer); worker.terminate(); resolve(e.data); };
    worker.onerror = (e) => { clearTimeout(timer); worker.terminate(); resolve({ error: e.message || 'worker failed to start' }); };
  });
}

/** Pixi/DOM exercises: WebGL and KeyboardEvent do not exist in a worker, so these run here. */
async function runOnPage(testUrl) {
  try {
    const dynImport = new Function('u', 'return import(u)');
    const H = await dynImport(HARNESS_URL);
    H.__reset();
    await dynImport(testUrl);
    return { results: await H.__run() };
  } catch (err) {
    return { error: `${err && err.name === 'CompileError' ? '' : `${(err && err.name) || 'Error'}: `}${(err && err.message) || err}` };
  }
}

// ─────────────────────────── panels ───────────────────────────

const livePanels = [];

function mountWorkbenches(container) {
  for (const host of container.querySelectorAll('.wb')) {
    const ex = EX.get(host.dataset.ex);
    if (!ex) {
      host.innerHTML = `<div class="wb-warn">No exercise is registered for id <code>${escapeHtml(host.dataset.ex || '')}</code>.</div>`;
      continue;
    }
    livePanels.push(createPanel(host, ex));
  }
}

function unmountWorkbenches() {
  for (const p of livePanels.splice(0)) p.dispose();
}

function button(label, act, extra) {
  return `<button class="wb-btn${extra && extra.primary ? ' primary' : ''}" type="button" data-act="${act}"` +
         `${extra && extra.disabled ? ' disabled' : ''}${extra && extra.title ? ` title="${extra.title}"` : ''}>${label}</button>`;
}

function createPanel(host, ex) {
  const state = { editor: null, model: null, hintsShown: 0, previewStop: null, disposed: false, running: false };
  const saved = progress[ex.id] || null;

  if (ex.previewOnly) {
    host.innerHTML =
      `<div class="wb-head"><span class="wb-name">${escapeHtml(ex.title)}</span>` +
      `<span class="wb-env">preview</span></div>` +
      `<div class="wb-preview"><div class="wb-prev-bar"><span class="wb-hint-n">Live preview</span>` +
      `${button('Restart', 'restart')}</div><div class="wb-prev-host"></div>` +
      `<div class="wb-prev-msg"></div></div>`;
  } else {
    host.innerHTML =
      `<div class="wb-head">` +
        `<span class="wb-name">${escapeHtml(ex.title)}</span>` +
        `<code class="wb-path">${escapeHtml(ex.path)}</code>` +
        `<span class="wb-env">${ex.env}</span>` +
        `<span class="wb-pill">${saved && saved.passed ? 'passed' : saved && saved.code ? 'failing' : 'not started'}</span>` +
      `</div>` +
      `<div class="wb-editor"><div class="wb-boot">loading editor…</div></div>` +
      `<div class="wb-actions">` +
        button('Run tests', 'run', { primary: true }) +
        button('Reset', 'reset') +
        (ex.hints.length ? button('Hint', 'hint') : '') +
        button('Show solution', 'solution', { disabled: !(saved && saved.passed), title: 'pass the tests first' }) +
        `<span class="wb-kbd">Ctrl/Cmd + Enter</span>` +
      `</div>` +
      (ex.env === 'dom'
        ? `<div class="wb-note">Runs on the page, not in a worker: WebGL and <code>KeyboardEvent</code> do not exist in a worker. A runaway loop here freezes the tab — reload to recover.</div>`
        : '') +
      `<div class="wb-hints"></div>` +
      `<div class="wb-banner" hidden></div>` +
      `<div class="wb-warn" hidden></div>` +
      `<div class="wb-results"></div>` +
      `<div class="wb-solution" hidden></div>` +
      (ex.preview
        ? `<div class="wb-preview"><div class="wb-prev-bar"><span class="wb-hint-n">Live preview</span>` +
          `${button('Restart', 'restart')}</div><div class="wb-prev-host"></div><div class="wb-prev-msg"></div></div>`
        : '');
  }

  const q = (sel) => host.querySelector(sel);
  const pill = q('.wb-pill');
  const banner = q('.wb-banner');
  const warn = q('.wb-warn');
  const results = q('.wb-results');
  const hintBox = q('.wb-hints');
  const solutionBox = q('.wb-solution');
  const prevHost = q('.wb-prev-host');
  const prevMsg = q('.wb-prev-msg');

  const setPill = (text, cls) => {
    if (!pill) return;
    pill.textContent = text;
    pill.className = `wb-pill${cls ? ` ${cls}` : ''}`;
  };

  // ── editor ──────────────────────────────────────────────
  if (!ex.previewOnly) {
    bootMonaco().then((m) => {
      if (state.disposed) return;
      const editorHost = q('.wb-editor');
      editorHost.textContent = '';
      const initial = saved && saved.code ? saved.code : ex.starter;
      state.model = setModel(uriFor(ex.path), initial);
      state.editor = m.editor.create(editorHost, {
        model: state.model,
        automaticLayout: true,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        fontSize: 13,
        fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--mono').trim(),
        tabSize: 2,
        renderWhitespace: 'none',
        theme: themeName(),
        fixedOverflowWidgets: true,
      });
      const fit = () => {
        editorHost.style.height = `${Math.min(560, Math.max(140, state.editor.getContentHeight() + 12))}px`;
        state.editor.layout();
      };
      state.editor.onDidContentSizeChange(fit);
      fit();
      state.editor.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.Enter, () => { void run(); });

      let saveTimer = 0;
      state.model.onDidChangeContent(() => {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => recordProgress(ex.id, { code: state.model.getValue() }), 400);
      });

      void ensureModels(ex, initial);
      if (ex.preview) void startPreview();
    }).catch((err) => {
      const editorHost = q('.wb-editor');
      if (editorHost) editorHost.innerHTML = `<div class="wb-boot">editor failed to load: ${escapeHtml(String(err.message || err))}</div>`;
    });
  } else {
    bootMonaco().then(() => { if (!state.disposed) void startPreview(); })
      .catch((err) => { if (prevMsg) prevMsg.innerHTML = `<div class="wb-warn">${escapeHtml(String(err.message || err))}</div>`; });
  }

  // ── running ─────────────────────────────────────────────
  async function run() {
    if (state.running || !state.editor) return;
    state.running = true;
    setPill('running', 'running');
    results.replaceChildren();
    banner.hidden = true;
    warn.hidden = true;

    const ctx = newContext({ liveId: ex.id, liveCode: state.editor.getValue() });
    const started = performance.now();
    let entryUrl = null;
    let outcome;
    try {
      const uri = uriFor(testPathOf(ex));
      setModel(uri, ex.test || '');
      entryUrl = await linkEntry(uri, testPathOf(ex), ctx);
      outcome = ex.env === 'dom' ? await runOnPage(entryUrl) : await runInWorker(entryUrl);
    } catch (err) {
      revokeContext(ctx);
      state.running = false;
      if (err instanceof CompileError) {
        renderCompileError(err.message);
        setPill('failing', 'failing');
        recordProgress(ex.id, { passed: false });
        return;
      }
      throw err;
    }
    const ms = Math.round(performance.now() - started);

    if (ctx.banner.size) {
      banner.hidden = false;
      banner.innerHTML = `Using reference code for: <code>${[...ctx.banner].sort().map(escapeHtml).join('</code>, <code>')}</code>`;
    }
    if (ctx.semantic) {
      warn.hidden = false;
      warn.innerHTML = `${ctx.semantic} type error${ctx.semantic === 1 ? '' : 's'} — vitest does not typecheck, ` +
                       `but <code>tsc</code> in your exported project will.`;
    }

    if (outcome.error) {
      renderRunError(humanise(outcome.error, ctx, entryUrl, testPathOf(ex)));
      setPill('failing', 'failing');
      recordProgress(ex.id, { passed: false });
    } else {
      const rows = outcome.results || [];
      renderResults(rows, ms, ctx, entryUrl);
      const passed = rows.length > 0 && rows.every((r) => r.ok);
      setPill(passed ? 'passed' : 'failing', passed ? 'passed' : 'failing');
      recordProgress(ex.id, { passed, code: state.editor.getValue() });
      const solBtn = host.querySelector('[data-act="solution"]');
      if (solBtn) { solBtn.disabled = !passed; if (passed) solBtn.removeAttribute('title'); }
      if (ex.preview) void startPreview();
    }
    revokeContext(ctx);
    state.running = false;
  }

  function renderCompileError(message) {
    const box = document.createElement('div');
    box.className = 'wb-detail';
    box.textContent = message;
    const head = document.createElement('div');
    head.className = 'wb-summary bad';
    head.textContent = 'Compile error — nothing ran';
    results.replaceChildren(head, box);
  }

  function renderRunError(message) {
    const box = document.createElement('div');
    box.className = 'wb-detail';
    box.textContent = message;
    const head = document.createElement('div');
    head.className = 'wb-summary bad';
    head.textContent = message.startsWith('timed out')
      ? 'Timed out — nothing was reported'
      : 'The module threw before any test ran';
    results.replaceChildren(head, box);
  }

  function renderResults(rows, ms, ctx, entryUrl) {
    const frag = document.createDocumentFragment();
    let suite = null;
    for (const r of rows) {
      const label = r.path.join(' › ');
      if (label !== suite) {
        suite = label;
        if (label) {
          const h = document.createElement('div');
          h.className = 'wb-suite';
          h.textContent = label;
          frag.append(h);
        }
      }
      const row = document.createElement('div');
      row.className = `wb-row ${r.ok ? 'ok' : 'bad'}`;
      row.innerHTML = `<span class="mark">${r.ok ? '✓' : '✗'}</span><span>${escapeHtml(r.name)}</span>`;
      frag.append(row);
      if (!r.ok) {
        const detail = document.createElement('div');
        detail.className = 'wb-detail';
        detail.textContent = humanise(r.stack ? `${r.message}\n${r.stack}` : r.message, ctx, entryUrl, testPathOf(ex));
        frag.append(detail);
      }
    }
    const failed = rows.filter((r) => !r.ok).length;
    const sum = document.createElement('div');
    sum.className = `wb-summary ${failed ? 'bad' : 'ok'}`;
    sum.textContent = `${rows.length - failed} passed, ${failed} failed in ${ms}ms`;
    frag.append(sum);
    results.replaceChildren(frag);
  }

  // ── preview ─────────────────────────────────────────────
  async function stopPreview() {
    if (state.previewStop) {
      try { state.previewStop(); } catch { /* a broken teardown must not wedge the page */ }
      state.previewStop = null;
    }
    if (prevHost) prevHost.replaceChildren();
  }

  async function startPreview() {
    if (!ex.preview || !prevHost) return;
    await stopPreview();
    prevMsg.replaceChildren();

    let target;
    if (ex.previewOnly) {
      target = document.createElement('div');
      prevHost.append(target);
    } else {
      target = document.createElement('canvas');
      prevHost.append(target);
    }

    const ctx = newContext({
      liveId: ex.id,
      liveCode: state.editor ? state.editor.getValue() : '',
      previewLimit: lessonIndexOfRoute(ex.route),
    });
    try {
      const uri = uriFor(previewPathOf(ex));
      setModel(uri, ex.preview);
      const url = await linkEntry(uri, `preview(${ex.id})`, ctx);
      const dynImport = new Function('u', 'return import(u)');
      const mod = await dynImport(url);
      if (state.disposed) { revokeContext(ctx); return; }
      state.previewStop = mod.mount(target) || null;
      if (ctx.banner.size) {
        const note = document.createElement('div');
        note.className = 'wb-banner';
        note.innerHTML = `Preview is using reference code for: <code>${[...ctx.banner].sort().map(escapeHtml).join('</code>, <code>')}</code>`;
        prevMsg.append(note);
      }
    } catch (err) {
      prevHost.replaceChildren();
      const box = document.createElement('div');
      box.className = 'wb-warn';
      box.textContent = humanise(String((err && err.message) || err), ctx, null, '');
      prevMsg.append(box);
    }
    revokeContext(ctx);
  }

  // ── buttons ─────────────────────────────────────────────
  host.addEventListener('click', async (e) => {
    const btn = e.target.closest('.wb-btn');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'run') void run();
    else if (act === 'restart') void startPreview();
    else if (act === 'reset') {
      if (!state.model) return;
      if (!confirm(`Reset ${ex.path} to the starter code? Your edits are lost.`)) return;
      state.model.setValue(ex.starter);
      recordProgress(ex.id, { code: ex.starter, passed: false });
      setPill('not started', '');
      results.replaceChildren();
      solutionBox.hidden = true;
      const solBtn = host.querySelector('[data-act="solution"]');
      if (solBtn) { solBtn.disabled = true; solBtn.title = 'pass the tests first'; }
    } else if (act === 'hint') {
      const i = state.hintsShown;
      if (i >= ex.hints.length) return;
      const div = document.createElement('div');
      div.className = 'wb-hint';
      div.innerHTML = `<span class="wb-hint-n">Hint ${i + 1}</span> ${marked.parseInline(ex.hints[i])}`;
      hintBox.append(div);
      state.hintsShown++;
      if (state.hintsShown >= ex.hints.length) { btn.disabled = true; btn.textContent = 'No more hints'; }
    } else if (act === 'solution') {
      if (!solutionBox.hidden) { solutionBox.hidden = true; solutionBox.replaceChildren(); return; }
      solutionBox.hidden = false;
      solutionBox.innerHTML = `<span class="wb-hint-n">Reference solution — ${escapeHtml(ex.path)}</span><div class="wb-solution-editor"></div>`;
      try {
        const text = await loadSolution(ex.id);
        const m = await bootMonaco();
        const holder = solutionBox.querySelector('.wb-solution-editor');
        const ro = m.editor.create(holder, {
          value: text, language: 'typescript', readOnly: true, automaticLayout: true,
          minimap: { enabled: false }, scrollBeyondLastLine: false, fontSize: 13,
          fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--mono').trim(),
          tabSize: 2, theme: themeName(),
        });
        holder.style.height = `${Math.min(560, Math.max(140, ro.getContentHeight() + 12))}px`;
        ro.layout();
        state.solutionEditor = ro;
      } catch (err) {
        solutionBox.innerHTML = `<div class="wb-warn">${escapeHtml(String(err.message || err))}</div>`;
      }
    }
  });

  return {
    dispose() {
      state.disposed = true;
      void stopPreview();
      if (state.editor) state.editor.dispose();     // the editor, never the model
      if (state.solutionEditor) state.solutionEditor.dispose();
    },
  };
}

// ─────────────────────────── self-test harness (#/__selftest) ───────────────────────────

/**
 * Links every exercise against reference code only and runs its suite. Not in LESSONS, not in
 * the nav: it is the regression harness for every future lesson edit, because a red reference
 * poisons every downstream preview.
 */
async function runSelfTest(docEl) {
  docEl.innerHTML =
    '<h1>Self-test</h1>' +
    '<p>Every exercise, linked against <strong>reference code only</strong> and run in order. ' +
    'A red row means the reference solution or the test is wrong — fix it before authoring more, ' +
    'because downstream previews link against that reference.</p>' +
    '<div id="stRows"></div><div id="stTotal" class="selftest-total"></div>';

  const rows = docEl.querySelector('#stRows');
  const total = docEl.querySelector('#stTotal');

  try { await bootMonaco(); } catch (err) {
    total.className = 'selftest-total bad';
    total.textContent = `Monaco failed to boot: ${err.message || err}`;
    return;
  }

  const all = [...EX.values()].filter((ex) => !ex.previewOnly && ex.test);
  all.sort((a, b) => lessonIndexOfRoute(a.route) - lessonIndexOfRoute(b.route));

  let green = 0;
  for (const ex of all) {
    const row = document.createElement('div');
    row.className = 'selftest-row';
    row.innerHTML = `<span class="mark">·</span><span>${escapeHtml(ex.id)}</span><span class="why">running…</span>`;
    rows.append(row);

    const ctx = newContext({ referenceOnly: true });
    let verdict;
    try {
      const uri = uriFor(testPathOf(ex));
      setModel(uri, ex.test);
      const url = await linkEntry(uri, testPathOf(ex), ctx);
      const outcome = ex.env === 'dom' ? await runOnPage(url) : await runInWorker(url);
      if (outcome.error) verdict = { ok: false, why: humanise(outcome.error, ctx, url, testPathOf(ex)) };
      else {
        const bad = (outcome.results || []).filter((r) => !r.ok);
        const n = (outcome.results || []).length;
        verdict = bad.length || n === 0
          ? { ok: false, why: n === 0 ? 'no tests ran' : `${bad.length}/${n} failed — ${humanise(bad[0].message, ctx, url, testPathOf(ex))}` }
          : { ok: true, why: `${n} assertions` };
      }
    } catch (err) {
      verdict = { ok: false, why: String((err && err.message) || err) };
    }
    revokeContext(ctx);

    if (verdict.ok) green++;
    row.className = `selftest-row ${verdict.ok ? 'ok' : 'bad'}`;
    row.innerHTML = `<span class="mark">${verdict.ok ? '✓' : '✗'}</span>` +
                    `<span>${escapeHtml(ex.id)}</span><span class="why">${escapeHtml(verdict.why)}</span>`;
    total.className = 'selftest-total';
    total.textContent = `${green}/${all.length} green…`;
  }

  total.className = `selftest-total ${green === all.length ? 'ok' : 'bad'}`;
  total.textContent = `${green}/${all.length} green`;
}
