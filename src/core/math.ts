export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** shortest signed delta from a to b, in (-PI, PI] */
export const angleDelta = (a: number, b: number) =>
  ((((b - a) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;

export const lerpAngle = (a: number, b: number, t: number) => a + angleDelta(a, b) * t;

/** turn from `a` toward `b` by at most `max` radians */
export const turnToward = (a: number, b: number, max: number) =>
  a + clamp(angleDelta(a, b), -max, max);

export const overlaps = (
  ax: number,
  ay: number,
  ar: number,
  bx: number,
  by: number,
  br: number,
) => {
  const dx = ax - bx;
  const dy = ay - by;
  const r = ar + br;
  return dx * dx + dy * dy <= r * r;
};
