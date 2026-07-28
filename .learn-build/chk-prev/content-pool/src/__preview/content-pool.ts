import { playAll } from 'audio/sfx';
import { BASE } from 'core/constants';
import { makeStepper } from 'core/loop';
import { loadPool, resolveStats } from 'content/pool';
import { createLocalSession } from 'game/session';
import { hudHtml } from 'hud/hud';
import { createInput } from 'input/keyboard';
import { createApp } from 'render/app';
import { blend } from 'render/blend';
import { createScene, present } from 'render/present';
import { KIND_BULLET, KIND_SHIP, KIND_TARGET } from 'sim/object';
import { copyInto, newRenderView } from 'sim/view';
import type { RenderObject, RenderView } from 'sim/view';

const DOC = [
  { id: 'twin_link', name: 'Twin link', desc: 'Two barrels instead of one.', maxStacks: 2, stats: { bulletCount: { add: 1 }, fireCooldown: { mul: 1.25 } } },
  { id: 'heavy_rounds', name: 'Heavy rounds', desc: 'Slower, harder.', maxStacks: 3, stats: { bulletDamage: { add: 15 }, bulletSpeed: { mul: 0.75 } } },
  { id: 'light_frame', name: 'Light frame', desc: 'Nimble and fragile.', maxStacks: 2, stats: { turnRate: { mul: 1.6 }, thrust: { add: 200 }, hpMax: { mul: 0.6 } } },
  { id: 'autoloader', name: 'Autoloader', desc: 'Fire far more often.', maxStacks: 3, stats: { fireCooldown: { mul: 0.45 } } },
];

function ownShip(v: RenderView): RenderObject | null {
  for (let i = 0; i < v.n; i++) if (v.objects[i].kind === KIND_SHIP) return v.objects[i];
  return null;
}

/**
 * Tick a box and the stats re-resolve from the id list alone — which is exactly what the host
 * and every peer would do independently, arriving at identical numbers.
 */
export function mount(canvas: HTMLCanvasElement): () => void {
  let stopped = false;
  let teardown = (): void => {};

  void (async () => {
    const app = await createApp(canvas);
    if (stopped) {
      app.destroy();
      return;
    }

    const host = canvas.parentElement;
    const picker = document.createElement('div');
    picker.className = 'wb-picker';
    const hud = document.createElement('div');
    hud.className = 'wb-prev-note';
    host?.append(picker, hud);

    const pool = loadPool(DOC);
    const picked = new Set<string>();
    let session = createLocalSession(resolveStats([], pool), 8);

    for (const mod of DOC) {
      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.addEventListener('change', () => {
        if (box.checked) picked.add(mod.id);
        else picked.delete(mod.id);
        session = createLocalSession(resolveStats([...picked], pool), 8);
      });
      label.append(box, document.createTextNode(` ${mod.name}`));
      label.title = mod.desc;
      picker.append(label);
    }

    const scene = createScene(app, { [KIND_SHIP]: 1, [KIND_BULLET]: 256, [KIND_TARGET]: 16 });
    const input = createInput(canvas);
    canvas.tabIndex = 0;

    let audio: AudioContext | null = null;
    const wake = (): void => {
      if (audio === null) audio = new AudioContext();
      void audio.resume();
    };
    canvas.addEventListener('pointerdown', wake);
    canvas.addEventListener('keydown', wake);

    const prev = newRenderView();
    const next = newRenderView();
    const out = newRenderView();
    const stepper = makeStepper(1000 / 60, 8);

    const frame = (): void => {
      const steps = stepper.advance(app.ticker.deltaMS, () => {
        copyInto(session.view(), prev);
        session.tick(input.read());
        if (audio !== null) playAll(audio, session.events(), audio.currentTime);
      });
      copyInto(session.view(), next);
      blend(prev, next, stepper.alpha(), out);
      present(scene, out);
      if (steps > 0) {
        const ship = ownShip(out);
        hud.innerHTML = hudHtml(session.score(), ship ? ship.hp : 0, ship ? ship.hpMax : 0, out.tick);
      }
    };

    app.ticker.add(frame);
    app.start();
    canvas.focus();

    teardown = (): void => {
      canvas.removeEventListener('pointerdown', wake);
      canvas.removeEventListener('keydown', wake);
      input.dispose();
      picker.remove();
      hud.remove();
      app.ticker.remove(frame);
      app.destroy();
    };
  })();

  return () => {
    stopped = true;
    teardown();
  };
}
