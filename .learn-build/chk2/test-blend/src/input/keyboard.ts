import { IN_FIRE, IN_LEFT, IN_RIGHT, IN_THRUST } from 'core/input';
import type { Input } from 'core/input';

export type InputSource = { read(): Input; dispose(): void };

/** Physical key positions, not characters: WASD stays WASD on an AZERTY keyboard. */
const BIND: Record<string, number> = {
  ArrowUp: IN_THRUST,
  KeyW: IN_THRUST,
  ArrowLeft: IN_LEFT,
  KeyA: IN_LEFT,
  ArrowRight: IN_RIGHT,
  KeyD: IN_RIGHT,
  Space: IN_FIRE,
  KeyJ: IN_FIRE,
};

/**
 * Pull, never push. The simulation consumes exactly one number per fixed tick, and that number
 * is what goes on the wire — so input is SAMPLED at tick time, not queued as it arrives.
 */
export function createInput(target: EventTarget): InputSource {
  const held = new Set<string>();

  const down = (e: Event): void => {
    const code = (e as KeyboardEvent).code;
    if (BIND[code] !== undefined) held.add(code);
  };
  const up = (e: Event): void => {
    held.delete((e as KeyboardEvent).code);
  };
  // Alt-tab away mid-thrust and the keyup never arrives; without this the ship flies forever.
  const clear = (): void => {
    held.clear();
  };

  target.addEventListener('keydown', down);
  target.addEventListener('keyup', up);
  target.addEventListener('blur', clear);

  return {
    read(): Input {
      let k = 0;
      for (const code of held) k |= BIND[code];
      return k;
    },
    dispose(): void {
      target.removeEventListener('keydown', down);
      target.removeEventListener('keyup', up);
      target.removeEventListener('blur', clear);
      held.clear();
    },
  };
}
