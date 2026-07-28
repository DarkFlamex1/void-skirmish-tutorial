import { describe, expect, it } from 'vitest';
import { createApp } from 'render/app';
import { createScene, present } from 'render/present';
import { KIND_BULLET, KIND_SHIP, KIND_TARGET } from 'sim/object';
import { newRenderView } from 'sim/view';
import type { RenderView } from 'sim/view';

const perKind = { [KIND_SHIP]: 1, [KIND_BULLET]: 64, [KIND_TARGET]: 8 };

function view(records: { kind: number; x?: number; radius?: number; hp?: number; hpMax?: number }[]): RenderView {
  const v = newRenderView();
  records.forEach((r, i) => {
    v.objects.push({
      id: i + 1, kind: r.kind, x: r.x ?? 0, y: 0, rot: 0,
      radius: r.radius ?? 4, hp: r.hp ?? 0, hpMax: r.hpMax ?? 0,
    });
  });
  v.n = records.length;
  return v;
}

describe('createScene', () => {
  it('builds every pool up front and hides it', async () => {
    const app = await createApp(document.createElement('canvas'));
    const scene = createScene(app, perKind);
    expect(scene.pools[KIND_BULLET]).toHaveLength(64);
    expect(scene.pools[KIND_BULLET].every((g) => g.visible === false)).toBe(true);
    app.destroy();
  });
});

describe('present', () => {
  it('shows exactly as many pool members as the view has records', async () => {
    const app = await createApp(document.createElement('canvas'));
    const scene = createScene(app, perKind);
    present(scene, view([{ kind: KIND_BULLET, x: 10 }, { kind: KIND_BULLET, x: 20 }]));
    expect(scene.pools[KIND_BULLET][0].visible).toBe(true);
    expect(scene.pools[KIND_BULLET][0].position.x).toBe(10);
    expect(scene.pools[KIND_BULLET][1].position.x).toBe(20);
    expect(scene.pools[KIND_BULLET][2].visible).toBe(false);

    present(scene, view([]));
    expect(scene.pools[KIND_BULLET].every((g) => g.visible === false)).toBe(true);
    app.destroy();
  });

  it('scales by the ratio of the record radius to the authored radius', async () => {
    const app = await createApp(document.createElement('canvas'));
    const scene = createScene(app, perKind);
    present(scene, view([{ kind: KIND_SHIP, radius: 28 }]));
    // 28 / 14
    expect(scene.pools[KIND_SHIP][0].scale.x).toBeCloseTo(2, 6);
    app.destroy();
  });

  it('fades a thing that has a health bar and no health left', async () => {
    const app = await createApp(document.createElement('canvas'));
    const scene = createScene(app, perKind);
    present(scene, view([
      { kind: KIND_TARGET, hp: 0, hpMax: 60 },
      { kind: KIND_BULLET, hp: 0, hpMax: 0 },
    ]));
    expect(scene.pools[KIND_TARGET][0].alpha).toBeCloseTo(0.18, 6);
    expect(scene.pools[KIND_BULLET][0].alpha).toBe(1);
    app.destroy();
  });

  it('allocates nothing across a hundred changing frames', async () => {
    const app = await createApp(document.createElement('canvas'));
    const scene = createScene(app, perKind);
    const before = [scene.layers.ships.children.length, scene.layers.bullets.children.length, scene.layers.targets.children.length];
    for (let i = 0; i < 100; i++) {
      present(scene, view(Array.from({ length: i % 20 }, () => ({ kind: KIND_BULLET, x: i }))));
    }
    expect([scene.layers.ships.children.length, scene.layers.bullets.children.length, scene.layers.targets.children.length]).toEqual(before);
    app.destroy();
  });

  it('survives more records than the pool can draw', async () => {
    const app = await createApp(document.createElement('canvas'));
    const scene = createScene(app, perKind);
    present(scene, view(Array.from({ length: 100 }, () => ({ kind: KIND_BULLET }))));
    expect(scene.pools[KIND_BULLET].every((g) => g.visible)).toBe(true);
    app.destroy();
  });
});
