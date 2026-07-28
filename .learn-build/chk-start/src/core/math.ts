export function clamp(v: number, a: number, b: number): number {
  // TODO
  void a;
  void b;
  return v;
}

export function lerp(a: number, b: number, t: number): number {
  // TODO
  void b;
  void t;
  return a;
}

/** shortest signed delta from a to b, in (-PI, PI] */
export function angleDelta(a: number, b: number): number {
  // TODO: wrap the difference into (-PI, PI]
  return b - a;
}

export function lerpAngle(a: number, b: number, t: number): number {
  // TODO: interpolate along the SHORT way round
  void b;
  void t;
  return a;
}

export function overlaps(ax: number, ay: number, ar: number, bx: number, by: number, br: number): boolean {
  // TODO: circle overlap, squared distance only — no Math.sqrt
  void ax;
  void ay;
  void ar;
  void bx;
  void by;
  void br;
  return false;
}

export function q1(v: number): number {
  // TODO: one decimal place
  return v;
}
