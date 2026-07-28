import { describe, expect, it } from 'vitest';
import { blend } from 'render/blend';
import { newRenderView } from 'sim/view';
import type { RenderView } from 'sim/view';

function frame(records: { id: number; x?: number; rot?: number; hp?: number }[]): RenderView {
  const v = newRenderView();
  for (const r of records) {
    v.objects.push({ id: r.id, kind: 2, x: r.x ?? 0, y: 0, rot: r.rot ?? 0, radius: 10, hp: r.hp ?? 0, hpMax: 100 });
  }
  v.n = records.length;
  return v;
}

describe('blend', () => {
  it('takes the midpoint of a shared id', () => {
    const out = newRenderView();
    blend(frame([{ id: 1, x: 0 }]), frame([{ id: 1, x: 100 }]), 0.5, out);
    expect(out.n).toBe(1);
    expect(out.objects[0].x).toBeCloseTo(50, 9);
  });

  it('rotates across the seam, not through zero', () => {
    const out = newRenderView();
    blend(frame([{ id: 1, rot: 3 }]), frame([{ id: 1, rot: -3 }]), 0.5, out);
    expect(Math.abs(out.objects[0].rot)).toBeGreaterThan(3);
  });

  it('reproduces a at t=0 and b at t=1', () => {
    const out = newRenderView();
    const a = frame([{ id: 1, x: 10, hp: 20 }]);
    const b = frame([{ id: 1, x: 90, hp: 80 }]);
    blend(a, b, 0, out);
    expect(out.objects[0].x).toBeCloseTo(10, 9);
    expect(out.objects[0].hp).toBeCloseTo(20, 9);
    blend(a, b, 1, out);
    expect(out.objects[0].x).toBeCloseTo(90, 9);
    expect(out.objects[0].hp).toBeCloseTo(80, 9);
  });

  it('emits a newborn at its exact values', () => {
    const out = newRenderView();
    blend(frame([{ id: 1, x: 0 }]), frame([{ id: 1, x: 100 }, { id: 2, x: 700 }]), 0.5, out);
    expect(out.n).toBe(2);
    expect(out.objects[1].id).toBe(2);
    expect(out.objects[1].x).toBe(700);
  });

  it('drops an id that only the older frame knows about', () => {
    const out = newRenderView();
    blend(frame([{ id: 1 }, { id: 2 }]), frame([{ id: 1 }]), 0.5, out);
    expect(out.n).toBe(1);
    expect(out.objects[0].id).toBe(1);
  });

  it('reuses its output records frame after frame', () => {
    const out = newRenderView();
    const a = frame([{ id: 1, x: 0 }]);
    const b = frame([{ id: 1, x: 100 }]);
    blend(a, b, 0.25, out);
    const pool = out.objects;
    const first = out.objects[0];
    blend(a, b, 0.75, out);
    expect(out.objects).toBe(pool);
    expect(out.objects[0]).toBe(first);
  });
});
