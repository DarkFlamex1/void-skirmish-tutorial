import { IN_FIRE, IN_LEFT, IN_RIGHT, IN_THRUST } from 'core/input';
import type { Input } from 'core/input';

export type InputSource = { read(): Input; dispose(): void };

// TODO: ArrowUp/KeyW -> thrust, ArrowLeft/KeyA -> left, ArrowRight/KeyD -> right,
// TODO: Space/KeyJ -> fire. Physical codes, so WASD stays WASD on any layout.
const BIND: Record<string, number> = {};

export function createInput(target: EventTarget): InputSource {
  const held = new Set<string>();

  // TODO: keydown adds a BOUND code, keyup removes it, and blur clears everything
  void target;
  void IN_FIRE;
  void IN_LEFT;
  void IN_RIGHT;
  void IN_THRUST;

  return {
    read(): Input {
      // TODO: OR every held binding into one number
      void held;
      void BIND;
      return 0;
    },
    dispose(): void {
      // TODO: remove every listener you added
    },
  };
}
