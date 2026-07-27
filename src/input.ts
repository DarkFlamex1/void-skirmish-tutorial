import { IN_FIRE, IN_LEFT, IN_RIGHT, IN_THRUST } from './core/types';
import type { Input } from './core/types';

const BIND: Record<string, Input> = {
  ArrowUp: IN_THRUST,
  KeyW: IN_THRUST,
  ArrowLeft: IN_LEFT,
  KeyA: IN_LEFT,
  ArrowRight: IN_RIGHT,
  KeyD: IN_RIGHT,
  Space: IN_FIRE,
  KeyJ: IN_FIRE,
};

const down = new Set<string>();

const typing = () => {
  const el = document.activeElement;
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
};

// Guarded so `game/host.ts` — which reads the local player's input directly — stays importable
// outside a browser. Without a DOM there are no keys, and `readInput()` correctly returns 0.
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    if (!(e.code in BIND) || typing()) return;
    e.preventDefault();
    down.add(e.code);
  });

  window.addEventListener('keyup', (e) => {
    if (!(e.code in BIND)) return;
    e.preventDefault();
    down.delete(e.code);
  });

  // A tab switch swallows the keyup, which would otherwise leave the ship thrusting forever.
  window.addEventListener('blur', () => down.clear());
}

export function readInput(): Input {
  let k = 0;
  for (const code of down) k |= BIND[code];
  return k;
}
