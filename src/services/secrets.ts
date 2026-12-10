/** Browser-side helpers for the demo (localStorage) mode of the account flows. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

const randomInts = (n: number, max: number) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (x) => x % max);

export const numericCode = (digits = 6) => randomInts(digits, 10).join('');

export const temporaryPassword = (len = 12) => randomInts(len, ALPHABET.length).map((i) => ALPHABET[i]).join('').match(/.{1,4}/g)!.join('-');

/** SHA-256 with a per-item salt — the demo never keeps passwords in plain text. */
export async function hashSecret(secret: string, salt: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${secret}`));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

export interface MailPreview {
  to: string;
  subject: string;
  text: string;
}
