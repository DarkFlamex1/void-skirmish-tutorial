/** Six helpers. Everything the simulation needs and nothing it does not. */

export function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Shortest signed delta from `a` to `b`, in (-PI, PI]. */
export function angleDelta(a: number, b: number): number {
  return ((((b - a) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
}

export function lerpAngle(a: number, b: number, t: number): number {
  return a + angleDelta(a, b) * t;
}

/** Circle overlap. Squared distance only — no Math.sqrt on the hot path. */
export function overlaps(ax: number, ay: number, ar: number, bx: number, by: number, br: number): boolean {
  const dx = ax - bx;
  const dy = ay - by;
  const r = ar + br;
  return dx * dx + dy * dy <= r * r;
}

/** One-decimal quantisation. Every number that goes on the wire passes through here. */
export function q1(v: number): number {
  return Math.round(v * 10) / 10;
}
