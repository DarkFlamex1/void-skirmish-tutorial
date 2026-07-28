/* Void Skirmish learn — project export.
 *
 * The topbar's download button builds one self-contained Node script, `create-firing-range.mjs`,
 * and downloads it. No archive format and no dependency: the script is a `FILES` object plus
 * mkdirSync/writeFileSync. What comes out is a normal Vite + vitest project whose test files are
 * the lesson tests, unmodified — which is the proof that the in-browser harness is an honest
 * subset of vitest.
 */

/* globals EX, BY_PATH, LESSONS, routeOf, moduleSource, newContext, escapeHtml */

const EXPORT_ROOT = 'firing-range';

const EXPORT_TSCONFIG = `{
  "compilerOptions": {
    "target": "es2023",
    "module": "esnext",
    "lib": ["ES2023", "DOM"],
    "types": ["vite/client"],
    "allowArbitraryExtensions": true,
    "skipLibCheck": true,

    /* Bundler mode */
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "moduleDetection": "force",
    "noEmit": true,

    /* Linting */
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "erasableSyntaxOnly": true,
    "noFallthroughCasesInSwitch": true
  },
  "include": ["src"]
}
`;

/**
 * The six `env=dom` suites need a real GPU context or a real `KeyboardEvent`, neither of which a
 * Node test runner has. They stay green in the course workbench, which runs them on the page; the
 * other 25 run here, unmodified, which is the whole point of the exported project.
 */
const EXPORT_VITEST_CONFIG = `import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    exclude: [
      '**/node_modules/**',
      'src/render/app.test.ts',
      'src/render/shapes.test.ts',
      'src/render/stage.test.ts',
      'src/render/transform.test.ts',
      'src/render/present.test.ts',
      'src/input/keyboard.test.ts',
    ],
  },
});
`;

const EXPORT_PACKAGE = `{
  "name": "firing-range",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "test": "vitest",
    "test:run": "vitest run"
  },
  "dependencies": {
    "pixi.js": "8.19.0"
  },
  "devDependencies": {
    "typescript": "~6.0.2",
    "vite": "^8.1.1",
    "vitest": "^4.1.10"
  }
}
`;

const EXPORT_INDEX_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Firing Range</title>
    <style>
      :root { color-scheme: dark; }
      body { margin: 0; background: #07080f; color: #e8e2ef; font: 14px/1.6 ui-sans-serif, system-ui, sans-serif; }
      #stage { display: grid; place-items: center; padding: 12px; }
      canvas { max-width: 100%; height: auto; border-radius: 10px; }
      #hud { max-width: 1600px; margin: 0 auto; padding: 0 12px 24px; }
      .hpbar { height: 10px; background: #1b1a2a; border-radius: 999px; overflow: hidden; }
      .hpfill { height: 100%; background: linear-gradient(90deg, #c8802f, #e0a05a); }
      .stats { display: flex; gap: 18px; flex-wrap: wrap; margin-top: 8px; font-variant-numeric: tabular-nums; }
      .stats b { color: #e0a05a; }
    </style>
  </head>
  <body>
    <div id="stage"><canvas id="game"></canvas></div>
    <div id="hud"></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
`;

/**
 * Written out verbatim by the exporter — this is the one file the student never writes, because
 * it is the composition of everything they did write. It owns the two-view interpolation that
 * `64-reconcile.md` leaves to a local session's caller.
 */
const EXPORT_MAIN_TS = `import { UPDATE_PRIORITY } from 'pixi.js';
import { playAll } from './audio/sfx';
import { BASE } from './core/constants';
import { makeStepper } from './core/loop';
import { createLocalSession } from './game/session';
import { hudHtml } from './hud/hud';
import { createInput } from './input/keyboard';
import { createApp } from './render/app';
import { blend } from './render/blend';
import { createScene, present } from './render/present';
import { createVfx, onEvents, shakeOffset, stepVfx } from './render/vfx';
import { KIND_BULLET, KIND_SHIP, KIND_TARGET } from './sim/object';
import { copyInto, newRenderView } from './sim/view';
import type { RenderObject, RenderView } from './sim/view';

const TARGET_COUNT = 8;
/**
 * Pixi clamps \`deltaMS\` at its \`maxElapsedMS = 100\`, which is 6 sim steps. A cap below that
 * would discard real simulation time on every slow frame; see 14-fixed-loop.
 */
const MAX_STEPS = 8;

function ownShip(v: RenderView): RenderObject | null {
  for (let i = 0; i < v.n; i++) if (v.objects[i].kind === KIND_SHIP) return v.objects[i];
  return null;
}

async function boot(): Promise<void> {
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const hud = document.getElementById('hud') as HTMLElement;

  const app = await createApp(canvas);
  const session = createLocalSession({ ...BASE }, TARGET_COUNT);
  const input = createInput(window);
  const scene = createScene(app, { [KIND_SHIP]: 1, [KIND_BULLET]: 256, [KIND_TARGET]: 16 });
  const vfx = createVfx(512);

  const prev = newRenderView();
  const next = newRenderView();
  const out = newRenderView();
  const stepper = makeStepper(1000 / 60, MAX_STEPS);

  // Browsers refuse to start an AudioContext before a gesture, so it is created on the first one.
  let audio: AudioContext | null = null;
  const wake = (): void => {
    if (audio === null) audio = new AudioContext();
    void audio.resume();
  };
  window.addEventListener('pointerdown', wake);
  window.addEventListener('keydown', wake);

  app.ticker.add(
    (ticker) => {
      const steps = stepper.advance(ticker.deltaMS, () => {
        copyInto(session.view(), prev);
        session.tick(input.read());
        const events = session.events();
        onEvents(vfx, events);
        if (audio !== null) playAll(audio, events, audio.currentTime);
        stepVfx(vfx, 1 / 60);
      });

      copyInto(session.view(), next);
      // On a frame where 0 steps ran, \`prev\` still holds the previous frame's view and this
      // degenerates to a hold. That is correct, not a bug.
      blend(prev, next, stepper.alpha(), out);
      present(scene, out);

      const shake = shakeOffset(vfx);
      app.stage.position.set(shake.x, shake.y);

      // The canvas draws the world, the DOM draws the words — and only when a tick happened.
      if (steps > 0) {
        const ship = ownShip(out);
        hud.innerHTML = hudHtml(session.score(), ship ? ship.hp : 0, ship ? ship.hpMax : 0, out.tick);
      }
    },
    undefined,
    UPDATE_PRIORITY.HIGH,
  );

  app.start();
}

void boot();
`;

const EXPORT_README = `# Firing Range

Built lesson by lesson in the Void Skirmish course. Every file under \`src/\` except
\`src/main.ts\` is code you wrote; \`src/main.ts\` composes it into a game.

    node create-firing-range.mjs
    cd firing-range
    npm i
    npm run dev

Then open the URL Vite prints. Arrow keys or WASD to fly, Space or J to fire.

Run the same test suites you passed in the browser, this time under real vitest:

    npm run test:run

They run unmodified — that is the point. \`vitest.config.ts\` excludes six of the thirty-one:
\`render/app\`, \`render/shapes\`, \`render/stage\`, \`render/transform\`, \`render/present\` and
\`input/keyboard\` need a real GPU context or a real \`KeyboardEvent\`, and a Node runner has
neither. Those six stay green in the course workbench, which runs them on the page.

Typecheck and build:

    npm run build
`;

// ─────────────────────────── specifier rewriting ───────────────────────────

/** \`sim/ship\` imported from \`game/session.ts\` becomes \`../sim/ship\`; from \`sim/bullet.ts\`, \`./ship\`. */
function relativeSpecifier(fromPath, targetSpec) {
  const fromDir = fromPath.split('/').slice(0, -1);
  const to = targetSpec.split('/');
  let i = 0;
  while (i < fromDir.length && i < to.length - 1 && fromDir[i] === to[i]) i++;
  const up = fromDir.length - i;
  const rest = to.slice(i).join('/');
  return up > 0 ? `${'../'.repeat(up)}${rest}` : `./${rest}`;
}

function rewriteForExport(text, fromPath) {
  const re = /(\bfrom\s*|\bimport\s*\(\s*|\bexport\s+[^;]*?\bfrom\s*)(['"])([^'"]+)\2/g;
  return text.replace(re, (whole, pre, quote, spec) => {
    if (spec === 'pixi.js' || spec === 'vitest') return whole;
    const vp = BY_PATH.has(`${spec}.ts`) ? `${spec}.ts` : BY_PATH.has(spec) ? spec : null;
    if (!vp) return whole;
    return pre + quote + relativeSpecifier(fromPath, spec) + quote;
  });
}

// ─────────────────────────── build the script ───────────────────────────

async function collectFiles() {
  const files = {
    'package.json': EXPORT_PACKAGE,
    'tsconfig.json': EXPORT_TSCONFIG,
    'vitest.config.ts': EXPORT_VITEST_CONFIG,
    'index.html': EXPORT_INDEX_HTML,
    'README.md': EXPORT_README,
    'src/main.ts': EXPORT_MAIN_TS,
  };

  // Lesson order, so the generated script reads like the course.
  const exercises = [...EX.values()]
    .filter((ex) => !ex.previewOnly && ex.path)
    .sort((a, b) => LESSONS.findIndex((l) => routeOf(l.file) === a.route) -
                    LESSONS.findIndex((l) => routeOf(l.file) === b.route));

  const ctx = newContext({});
  for (const ex of exercises) {
    const src = await moduleSource(ex.path, ctx);
    files[`src/${ex.path}`] = rewriteForExport(src, ex.path);
    if (ex.test) {
      const testPath = ex.path.replace(/\.ts$/, '.test.ts');
      files[`src/${testPath}`] = rewriteForExport(ex.test, testPath);
    }
  }
  return { files, usedReference: [...ctx.banner].sort() };
}

function buildScript(files) {
  const entries = Object.keys(files)
    .map((p) => `  ${JSON.stringify(p)}: ${JSON.stringify(files[p])},`)
    .join('\n');
  return `#!/usr/bin/env node
/* Generated by the Void Skirmish course. Run it with: node create-firing-range.mjs */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const ROOT = ${JSON.stringify(EXPORT_ROOT)};

const FILES = {
${entries}
};

for (const [path, content] of Object.entries(FILES)) {
  const out = join(ROOT, path);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, content);
}

console.log(\`wrote \${Object.keys(FILES).length} files into \${ROOT}/\`);
console.log('next: cd ${EXPORT_ROOT} && npm i && npm run dev   (tests: npm run test:run)');
`;
}

async function exportProject(trigger) {
  const label = trigger && trigger.getAttribute('aria-label');
  if (trigger) trigger.setAttribute('aria-label', 'Exporting…');
  try {
    const { files, usedReference } = await collectFiles();
    const script = buildScript(files);
    const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'create-firing-range.mjs';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    if (usedReference.length) {
      console.info(`[learn] exported with reference code for: ${usedReference.join(', ')}`);
    }
  } catch (err) {
    alert(`Export failed: ${(err && err.message) || err}`);
  } finally {
    if (trigger && label) trigger.setAttribute('aria-label', label);
  }
}

document.getElementById('exportBtn').addEventListener('click', (e) => {
  void exportProject(e.currentTarget);
});

// `70-export.md` repeats the button inline.
document.addEventListener('click', (e) => {
  const inline = e.target.closest('[data-export]');
  if (inline) { e.preventDefault(); void exportProject(null); }
});
