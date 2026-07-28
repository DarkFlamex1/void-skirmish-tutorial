import type { Stats } from 'core/constants';
import type { GameObject, Kind } from 'sim/object';

/**
 * Everything the simulation wants to tell the outside world. Presentation subscribes to these
 * instead of the simulation calling `play()` or `spawnParticle()` inline — which is the only
 * reason `audio/sfx.ts` is thirty lines and the simulation stays pure.
 */
export type SimEvent =
  | { t: 'fire'; x: number; y: number; rot: number }
  | { t: 'hit'; x: number; y: number; dmg: number; targetId: number }
  | { t: 'kill'; x: number; y: number; targetId: number }
  | { t: 'bounce'; x: number; y: number }
  | { t: 'expire'; x: number; y: number };

/**
 * Owns the objects and, more importantly, owns their ORDER. Adds and removes are deferred to
 * `flush()` so that spawning mid-tick cannot change what any other machine computes.
 */
export class World {
  tick = 0;
  objects: GameObject[] = [];
  events: SimEvent[] = [];
  nextId = 1;
  stats: Stats;

  private pending: GameObject[] = [];
  private index = new Map<number, GameObject>();

  // A plain assignment, not a parameter property: `erasableSyntaxOnly` bans those.
  constructor(stats: Stats) {
    this.stats = stats;
  }

  add<T extends GameObject>(o: T): T {
    o.id = this.nextId++;
    this.pending.push(o);
    return o;
  }

  kill(o: GameObject): void {
    o.alive = false;
  }

  byId(id: number): GameObject | undefined {
    return this.index.get(id);
  }

  /** Refills the CALLER's array and hands it back, so a per-frame query allocates nothing. */
  ofKind(kind: Kind, out: GameObject[]): GameObject[] {
    out.length = 0;
    for (const o of this.objects) if (o.kind === kind) out.push(o);
    return out;
  }

  emit(e: SimEvent): void {
    this.events.push(e);
  }

  /** Appends the pending adds in insertion order, drops the dead in one pass, reindexes. */
  flush(): void {
    for (const o of this.pending) this.objects.push(o);
    this.pending.length = 0;

    let n = 0;
    for (let i = 0; i < this.objects.length; i++) {
      const o = this.objects[i];
      if (o.alive) this.objects[n++] = o;
    }
    this.objects.length = n;

    this.index.clear();
    for (const o of this.objects) this.index.set(o.id, o);
  }
}
