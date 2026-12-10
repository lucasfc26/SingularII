/** Same rules as the API (server/src/lib/accounts.ts). */
export const PASSWORD_MIN = 8;

/** name@domain.tld — local part, one @, domain with a dot and a 2+ letter ending. */
export const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/i;

export const isEmail = (v: string) => v.length <= 254 && EMAIL_RE.test(v.trim());

/**
 * E-mail input mask: lowercase, no spaces or accents, only characters allowed
 * in an address and a single "@". Applied while typing.
 */
export function maskEmail(raw: string) {
  const plain = raw.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const allowed = plain.replace(/[^a-z0-9.!#$%&'*+/=?^_`{|}~@-]/g, '');
  const at = allowed.indexOf('@');
  if (at < 0) return allowed.slice(0, 254);
  // keep only the first "@"; the domain part accepts letters, digits, "-" and "."
  const local = allowed.slice(0, at);
  const domain = allowed.slice(at + 1).replace(/@/g, '').replace(/[^a-z0-9.-]/g, '').replace(/\.{2,}/g, '.');
  return `${local}@${domain}`.slice(0, 254);
}

export const emailError = (v: string) => (!v.trim() ? 'Informe seu e-mail.' : !isEmail(v) ? 'Use o formato nome@dominio.com.' : undefined);

export function passwordError(pw: string) {
  if (!pw) return 'Informe uma senha.';
  if (pw.length < PASSWORD_MIN) return `Use pelo menos ${PASSWORD_MIN} caracteres.`;
  return undefined;
}

export const confirmError = (pw: string, confirm: string) => (!confirm ? 'Repita a senha.' : pw !== confirm ? 'As senhas não conferem.' : undefined);

/** 0–4: length 8+, upper case, digit, symbol. */
export const passwordStrength = (pw: string) => [pw.length >= PASSWORD_MIN, /[A-Z]/.test(pw), /\d/.test(pw), /[^A-Za-z0-9]/.test(pw)].filter(Boolean).length;

/** Verification code input: digits only, max 6. */
export const maskCode = (v: string) => v.replace(/\D/g, '').slice(0, 6);
