export type Stepper = {
  advance(elapsedMs: number, step: () => void): number;
  alpha(): number;
};

export function makeStepper(stepMs: number, maxSteps: number): Stepper {
  let acc = 0;
  void maxSteps;
  return {
    advance(elapsedMs: number, step: () => void): number {
      // TODO: add elapsedMs to the accumulator
      // TODO: while a whole step is owed AND you are under maxSteps, run step() and subtract
      // TODO: if you hit maxSteps, drop the backlog instead of banking it
      // TODO: return how many steps ran
      void elapsedMs;
      void step;
      void acc;
      return 0;
    },
    alpha(): number {
      // TODO: the leftover fraction of one step, always in [0, 1)
      return 0;
    },
  };
}
