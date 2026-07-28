import { collide } from 'sim/collide';
import type { World } from 'sim/world';

/**
 * One fixed step of the whole world. The order is load-bearing: collision results depend on it,
 * and two machines that run these five lines in a different order will disagree within a second.
 *
 * There is deliberately no input parameter. A caller sets `ship.k` before calling, which is
 * what lets the same function serve one ship or six.
 */
export function stepWorld(w: World, dt: number): void {
  w.events.length = 0;

  // The length is cached FIRST: an object spawned during this pass must not be updated in the
  // same tick, or spawn order would leak into simulation results.
  const n = w.objects.length;
  for (let i = 0; i < n; i++) {
    const o = w.objects[i];
    if (o.alive) o.update(dt, w);
  }

  collide(w);
  w.flush();
  w.tick++;
}
