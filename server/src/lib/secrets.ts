import { randomInt } from 'node:crypto';

/** Characters that cannot be confused with each other (no 0/O, 1/I/l). */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

/** Cryptographically random numeric code, e.g. "042917". */
export const numericCode = (digits = 6) => Array.from({ length: digits }, () => randomInt(10)).join('');

/** Cryptographically random temporary password, e.g. "kP7m-Qx3a-Rt". */
export function temporaryPassword(len = 12) {
  const raw = Array.from({ length: len }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return raw.match(/.{1,4}/g)!.join('-');
}
