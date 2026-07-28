/**
 * A fixed-timestep accumulator. The display refreshes at whatever rate it likes; the simulation
 * only ever advances in whole `stepMs` slices, which is what lets two machines agree at all.
 */
export type Stepper = {
  /** Runs `step` zero or more times and returns how many times it ran. */
  advance(elapsedMs: number, step: () => void): number;
  /** Leftover fraction of a step, always in [0, 1). Chapter 4 uses it as the blend weight. */
  alpha(): number;
};

export function makeStepper(stepMs: number, maxSteps: number): Stepper {
  let acc = 0;
  return {
    advance(elapsedMs: number, step: () => void): number {
      acc += elapsedMs;
      let n = 0;
      while (acc >= stepMs && n < maxSteps) {
        step();
        acc -= stepMs;
        n++;
      }
      // Only reachable when the machine genuinely cannot keep up. Dropping the backlog is the
      // right call there — banking it would spiral.
      if (n === maxSteps) acc = 0;
      return n;
    },
    alpha(): number {
      return acc / stepMs;
    },
  };
}
