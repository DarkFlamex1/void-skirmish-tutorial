/* Void Skirmish learn — the in-browser test harness.
 *
 * An API-compatible SUBSET of vitest: `describe`, `it`/`test`, `expect`, `beforeEach`,
 * `afterEach`. The subset is deliberate — `learn/workbench.js` registers a `vitest` ambient
 * declaration whose surface is exactly what this file implements, so a matcher you can
 * autocomplete is always a matcher you can run, and every test written against it runs
 * unmodified under real vitest in the exported project.
 *
 * The linker rewrites `import … from 'vitest'` to this module's URL.
 */

let root = newSuite(null);
let current = root;

function newSuite(name) {
  return { name, suites: [], tests: [], before: [], after: [] };
}

export function __reset() {
  root = newSuite(null);
  current = root;
}

export function describe(name, fn) {
  const suite = newSuite(String(name));
  current.suites.push(suite);
  const parent = current;
  current = suite;
  try { fn(); } finally { current = parent; }
}

export function it(name, fn) {
  current.tests.push({ name: String(name), fn });
}

export const test = it;

export function beforeEach(fn) { current.before.push(fn); }
export function afterEach(fn) { current.after.push(fn); }

/** Runs the registered tree in declaration order. Never throws: every failure becomes a row. */
export async function __run() {
  const rows = [];
  await walk(root, [], [], rows);
  return rows;
}

async function walk(suite, path, chain, rows) {
  const here = chain.concat([suite]);
  for (const t of suite.tests) {
    const started = now();
    const row = { path, name: t.name, ok: true, message: '', stack: '', ms: 0 };
    try {
      for (const s of here) for (const hook of s.before) await hook();
      await t.fn();
    } catch (err) {
      row.ok = false;
      row.message = messageOf(err);
      row.stack = frameOf(err);
    }
    try {
      for (let i = here.length - 1; i >= 0; i--) for (const hook of here[i].after) await hook();
    } catch (err) {
      if (row.ok) { row.ok = false; row.message = `afterEach: ${messageOf(err)}`; row.stack = frameOf(err); }
    }
    row.ms = Math.round((now() - started) * 100) / 100;
    rows.push(row);
  }
  for (const child of suite.suites) await walk(child, path.concat([child.name]), here, rows);
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function messageOf(err) {
  if (err instanceof Error) return err.message || String(err);
  return String(err);
}

/** First stack frame that is not this file — the workbench maps blob URLs back to module paths. */
function frameOf(err) {
  const lines = String((err && err.stack) || '').split('\n').slice(1);
  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    if (t.includes('/harness.js')) continue;
    return t;
  }
  return '';
}

// ─────────────────────────── formatting ───────────────────────────

function show(v, depth = 0) {
  if (v === null) return 'null';
  if (v === undefined) return 'undefined';
  const t = typeof v;
  if (t === 'string') return depth === 0 ? JSON.stringify(v) : JSON.stringify(v);
  if (t === 'number' || t === 'boolean' || t === 'bigint') return String(v);
  if (t === 'function') return `[Function ${v.name || 'anonymous'}]`;
  if (t === 'symbol') return String(v);
  if (depth > 2) return Array.isArray(v) ? '[…]' : '{…}';
  if (Array.isArray(v)) {
    const body = v.slice(0, 8).map((x) => show(x, depth + 1)).join(', ');
    return `[${body}${v.length > 8 ? `, …${v.length - 8} more` : ''}]`;
  }
  const name = v.constructor && v.constructor !== Object ? `${v.constructor.name} ` : '';
  const keys = Object.keys(v);
  const body = keys.slice(0, 10).map((k) => `${k}: ${show(v[k], depth + 1)}`).join(', ');
  return `${name}{ ${body}${keys.length > 10 ? `, …${keys.length - 10} more` : ''} }`;
}

// ─────────────────────────── equality ───────────────────────────

function deepEqual(a, b, seen) {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;

  const pair = seen.get(a);
  if (pair && pair.has(b)) return true;
  if (pair) pair.add(b); else seen.set(a, new Set([b]));

  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i], seen)) return false;
    return true;
  }
  if (a instanceof Map) {
    if (a.size !== b.size) return false;
    for (const [k, v] of a) { if (!b.has(k) || !deepEqual(v, b.get(k), seen)) return false; }
    return true;
  }
  if (a instanceof Set) {
    if (a.size !== b.size) return false;
    for (const v of a) if (!b.has(v)) return false;
    return true;
  }
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!deepEqual(a[k], b[k], seen)) return false;
  }
  return true;
}

// ─────────────────────────── expect ───────────────────────────

class AssertionError extends Error {
  constructor(message) { super(message); this.name = 'AssertionError'; }
}

const MATCHERS = {
  toBe(actual, expected) {
    return { pass: Object.is(actual, expected), why: `expected ${show(actual)} to be ${show(expected)}` };
  },
  toEqual(actual, expected) {
    return { pass: deepEqual(actual, expected, new Map()), why: `expected ${show(actual)} to equal ${show(expected)}` };
  },
  toBeCloseTo(actual, expected, digits = 2) {
    const tol = 10 ** -digits / 2;
    const delta = Math.abs(actual - expected);
    return { pass: delta < tol, why: `expected ${show(actual)} to be close to ${show(expected)} (within ${tol}, off by ${delta})` };
  },
  toBeTruthy(actual) { return { pass: !!actual, why: `expected ${show(actual)} to be truthy` }; },
  toBeFalsy(actual) { return { pass: !actual, why: `expected ${show(actual)} to be falsy` }; },
  toBeNull(actual) { return { pass: actual === null, why: `expected ${show(actual)} to be null` }; },
  toBeUndefined(actual) { return { pass: actual === undefined, why: `expected ${show(actual)} to be undefined` }; },
  toBeDefined(actual) { return { pass: actual !== undefined, why: `expected ${show(actual)} to be defined` }; },
  toBeInstanceOf(actual, ctor) {
    return { pass: actual instanceof ctor, why: `expected ${show(actual)} to be an instance of ${ctor && ctor.name}` };
  },
  toBeGreaterThan(actual, n) { return { pass: actual > n, why: `expected ${show(actual)} to be greater than ${show(n)}` }; },
  toBeGreaterThanOrEqual(actual, n) { return { pass: actual >= n, why: `expected ${show(actual)} to be >= ${show(n)}` }; },
  toBeLessThan(actual, n) { return { pass: actual < n, why: `expected ${show(actual)} to be less than ${show(n)}` }; },
  toBeLessThanOrEqual(actual, n) { return { pass: actual <= n, why: `expected ${show(actual)} to be <= ${show(n)}` }; },
  toHaveLength(actual, n) {
    const len = actual == null ? undefined : actual.length;
    return { pass: len === n, why: `expected length ${show(len)} to be ${show(n)}` };
  },
  toContain(actual, needle) {
    let pass = false;
    if (typeof actual === 'string') pass = actual.includes(needle);
    else if (actual && typeof actual.includes === 'function') pass = actual.includes(needle);
    else if (actual && typeof actual[Symbol.iterator] === 'function') pass = [...actual].includes(needle);
    return { pass, why: `expected ${show(actual)} to contain ${show(needle)}` };
  },
  toThrow(actual, expected) {
    if (typeof actual !== 'function') {
      return { pass: false, why: `toThrow needs a function, got ${show(actual)}` };
    }
    let thrown = null;
    let threw = false;
    try { actual(); } catch (err) { threw = true; thrown = err; }
    if (!threw) return { pass: false, why: `expected the function to throw` };
    const msg = thrown instanceof Error ? thrown.message : String(thrown);
    if (expected === undefined) return { pass: true, why: `expected the function not to throw, it threw ${JSON.stringify(msg)}` };
    const pass = expected instanceof RegExp ? expected.test(msg) : msg.includes(String(expected));
    return { pass, why: `expected the thrown message ${JSON.stringify(msg)} to match ${expected}` };
  },
};
MATCHERS.toThrowError = MATCHERS.toThrow;

function buildAssertion(actual, negated) {
  const api = {};
  for (const key of Object.keys(MATCHERS)) {
    api[key] = (...args) => {
      const { pass, why } = MATCHERS[key](actual, ...args);
      if (pass === !negated) return;
      throw new AssertionError(negated ? negate(key, why) : why);
    };
  }
  Object.defineProperty(api, 'not', {
    get: () => (negated ? buildAssertion(actual, false) : buildAssertion(actual, true)),
  });
  return api;
}

/** `.not` messages read as the inverse of the positive one, without a second message table. */
function negate(key, why) {
  if (key === 'toThrow' || key === 'toThrowError') return why;
  return why
    .replace(' to be close to ', ' not to be close to ')
    .replace(/ to be an instance of /, ' not to be an instance of ')
    .replace(/ to be (?!close|an instance)/, ' not to be ')
    .replace(' to equal ', ' not to equal ')
    .replace(' to contain ', ' not to contain ')
    .replace(' to be greater than ', ' not to be greater than ')
    .replace(' to be less than ', ' not to be less than ');
}

export function expect(actual) { return buildAssertion(actual, false); }
