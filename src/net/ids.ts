/**
 * Room-code generation.
 *
 * `crypto.getRandomValues` is the ONLY `Crypto` member usable from an insecure context.
 * `crypto.randomUUID()` is secure-context gated and is `undefined` on a LAN-IP origin such as
 * `http://192.168.1.20:5173`, which reproduces only on the second test device. It must never
 * appear anywhere in this project.
 */

/** No I, O, 0 or 1 — codes get read aloud over voice chat. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const LEN = 6;

export function roomCode(): string {
  const b = new Uint8Array(LEN);
  crypto.getRandomValues(b);
  let s = '';
  for (let i = 0; i < LEN; i++) s += ALPHABET[b[i] % ALPHABET.length];
  return s;
}
