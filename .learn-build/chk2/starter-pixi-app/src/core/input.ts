/**
 * One tick of input is ONE NUMBER. That is not thrift for its own sake: this number is what
 * goes on the wire, what a peer replays during prediction, and what a test script is made of.
 */
export const IN_THRUST = 1;
export const IN_LEFT = 2;
export const IN_RIGHT = 4;
export const IN_FIRE = 8;

export type Input = number;

export function has(k: Input, bit: number): boolean {
  return (k & bit) !== 0;
}

export function withBit(k: Input, bit: number, on: boolean): Input {
  return on ? k | bit : k & ~bit;
}
