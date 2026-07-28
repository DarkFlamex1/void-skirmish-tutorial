# 10. The World that owns them

The World owns the objects and their order. Deferred add/remove ensures that spawning mid-tick must not change what any other machine computes.

## What you're building

```ts
export class World {
  tick = 0; objects: GameObject[] = []; events: SimEvent[] = []; nextId = 1; stats: Stats;
  constructor(stats: Stats);
  add<T extends GameObject>(o: T): T;
  kill(o: GameObject): void;
  byId(id: number): GameObject | undefined;
  ofKind(kind: Kind, out: GameObject[]): GameObject[];
  emit(e: SimEvent): void;
  flush(): void;
}
```

1. Initialize state through a standard assignment in the constructor.
2. `add` assigns `this.nextId++`, queues into `pending`, and returns the object (it is not visible until flush).
3. `kill` only sets `alive = false`.
4. `byId` provides O(1) lookups.
5. `ofKind` clears and refills the caller's array.
6. `flush` appends `pending` in insertion order, drops dead objects, and rebuilds the index.

## Background

`ofKind` refills the caller's array so a per-frame query allocates nothing. `emit` appends and nothing here clears `events` — that is the tick function's job.

```mermaid
graph LR
  World --> GameObject
  World --> SimEvent
```

## Your turn

```exercise id=world path=sim/world.ts env=worker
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
```

```test for=world
import { describe, expect, it } from 'vitest';
import { BASE } from 'core/constants';
import { GameObject, KIND_BULLET, KIND_TARGET } from 'sim/object';
import type { Kind } from 'sim/object';
import { World } from 'sim/world';

class Thing extends GameObject {
  readonly kind: Kind;
  constructor(kind: Kind) {
    super();
    this.kind = kind;
  }
  write(): void {}
  read(): void {}
}

const fresh = (): World => new World({ ...BASE });

describe('World.add', () => {
  it('hands back the same object and numbers it from 1 in call order', () => {
    const w = fresh();
    const a = new Thing(KIND_TARGET);
    expect(w.add(a)).toBe(a);
    expect(a.id).toBe(1);
    expect(w.add(new Thing(KIND_TARGET)).id).toBe(2);
    expect(w.add(new Thing(KIND_TARGET)).id).toBe(3);
  });

  it('keeps the object invisible until flush', () => {
    const w = fresh();
    w.add(new Thing(KIND_TARGET));
    expect(w.objects).toHaveLength(0);
    expect(w.byId(1)).toBeUndefined();
    w.flush();
    expect(w.objects).toHaveLength(1);
    expect(w.byId(1)).toBeDefined();
  });
});

describe('World.kill', () => {
  it('only marks; removal waits for flush', () => {
    const w = fresh();
    const a = w.add(new Thing(KIND_TARGET));
    w.flush();
    w.kill(a);
    expect(w.objects).toHaveLength(1);
    w.flush();
    expect(w.objects).toHaveLength(0);
    expect(w.byId(a.id)).toBeUndefined();
  });

  it('preserves the relative order of the survivors', () => {
    const w = fresh();
    const [a, b, c, d] = [1, 2, 3, 4].map(() => w.add(new Thing(KIND_TARGET)));
    w.flush();
    w.kill(b);
    w.flush();
    expect(w.objects).toEqual([a, c, d]);
  });
});

describe('World.ofKind', () => {
  it('refills the caller\'s array and returns that same instance', () => {
    const w = fresh();
    w.add(new Thing(KIND_TARGET));
    w.add(new Thing(KIND_BULLET));
    w.add(new Thing(KIND_TARGET));
    w.flush();

    const out: GameObject[] = [];
    expect(w.ofKind(KIND_TARGET, out)).toBe(out);
    expect(out).toHaveLength(2);
    expect(w.ofKind(KIND_BULLET, out)).toBe(out);
    expect(out).toHaveLength(1);
  });
});

describe('World.emit', () => {
  it('appends events and never clears them itself', () => {
    const w = fresh();
    w.emit({ t: 'bounce', x: 1, y: 2 });
    w.emit({ t: 'expire', x: 3, y: 4 });
    expect(w.events).toHaveLength(2);
    w.flush();
    expect(w.events).toHaveLength(2);
  });
});
```

```hint for=world
`add` assigns `id` and pushes to `this.pending`.
```

```hint for=world
`flush` rebuilds the array by copying alive objects back into it.
```

```hint for=world
Rebuild `this.index` at the end of `flush`.
```

## Why this shape

Separating state changes from execution allows us to iterate cleanly over entities without mid-loop splice surprises.

Read more in [Simulation](../docs/#/simulation).
