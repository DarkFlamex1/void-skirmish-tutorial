import { UPDATE_PRIORITY } from 'pixi.js';
import { DT } from './core/constants';
import { POOL } from './content/pool';
import { createHostSession } from './game/host';
import type { Session } from './game/host';
import { createPeerSession } from './game/client';
import { host, join } from './net/peer';
import { renderHud, renderLanding } from './render/hud';
import { createScene, present } from './render/scene';

const STEP_MS = DT * 1000;
/**
 * Pixi clamps `deltaMS` at `maxElapsedMS = 100` (its `minFPS = 10` default), which is 6 sim
 * steps. A cap of 5 would therefore discard real simulation time on *every* frame slower than
 * ~83 ms — the host would quietly run the match in slow motion and every peer would lurch.
 * The spiral-of-death guard has to sit above the largest frame Pixi will ever report, not below.
 */
const MAX_STEPS = 8;

async function boot(): Promise<void> {
  const scene = await createScene();
  let session: Session | null = null;

  renderLanding(
    async (name) => {
      const { net, code } = await host();
      session = createHostSession(net, POOL, code, name);
    },
    async (code, name) => {
      const net = await join(code, name);
      session = createPeerSession(net, POOL, code);
    },
  );

  let acc = 0;
  let lastV = -2;
  scene.app.ticker.add(
    (ticker) => {
      const s = session;
      if (!s) return;
      acc += ticker.deltaMS; // v8: the callback receives the Ticker, not a delta number
      let steps = 0;
      while (acc >= STEP_MS && steps < MAX_STEPS) {
        s.tick();
        acc -= STEP_MS;
        steps++;
      }
      // Only reachable if the machine genuinely cannot keep up; dropping the backlog is the
      // right call there, but it must never trigger on a merely-slow frame (see MAX_STEPS).
      if (steps === MAX_STEPS) acc = 0;
      present(scene, s.view(), s.stats());
      const ms = s.state();
      if (ms.v !== lastV) {
        lastV = ms.v;
        renderHud(ms, s.id, s);
      }
    },
    undefined,
    UPDATE_PRIORITY.HIGH,
  );
  scene.app.start();
}

void boot();
