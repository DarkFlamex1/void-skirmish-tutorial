import type { Stats } from 'core/constants';
import type { GameObject, Kind } from 'sim/object';

export type SimEvent =
  | { t: 'fire'; x: number; y: number; rot: number }
  | { t: 'hit'; x: number; y: number; dmg: number; targetId: number }
  | { t: 'kill'; x: number; y: number; targetId: number }
  | { t: 'bounce'; x: number; y: number }
  | { t: 'expire'; x: number; y: number };

export class World {
  tick = 0;
  objects: GameObject[] = [];
  events: SimEvent[] = [];
  nextId = 1;
  stats: Stats;

  private pending: GameObject[] = [];
  private index = new Map<number, GameObject>();

  constructor(stats: Stats) {
    this.stats = stats;
  }

  add<T extends GameObject>(o: T): T {
    // TODO: number it from nextId, queue it in `pending`, and hand it straight back.
    // TODO: it must NOT be visible in `objects` until flush().
    return o;
  }

  kill(o: GameObject): void {
    // TODO: mark only. Removal is flush()'s job.
    void o;
  }

  byId(id: number): GameObject | undefined {
    // TODO: O(1), out of `index`
    void id;
    return undefined;
  }

  ofKind(kind: Kind, out: GameObject[]): GameObject[] {
    // TODO: clear and refill the CALLER's array, then return that same array
    void kind;
    return out;
  }

  emit(e: SimEvent): void {
    // TODO
    void e;
  }

  flush(): void {
    // TODO: append `pending` in insertion order
    // TODO: drop every !alive object in ONE pass, keeping the survivors' relative order
    // TODO: rebuild `index`, and clear `pending`
  }
}
