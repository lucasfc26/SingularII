import bcrypt from 'bcryptjs';
import type { User } from '@prisma/client';
import { prisma } from '../db.js';
import { HttpError } from './errors.js';
import { numericCode, temporaryPassword } from './secrets.js';
import { passwordResetMail, preview, sendMail, verificationMail } from './mailer.js';

export type TokenKind = 'verify' | 'reset';
export const TOKEN_TTL_MIN: Record<TokenKind, number> = { verify: 30, reset: 60 };
export const MAX_ATTEMPTS = 5;
export const RESEND_COOLDOWN_S = 60;
export const PASSWORD_MIN = 8;

export const normalizeEmail = (e: string) => e.trim().toLowerCase();

/** Rejects a new code while the previous one is still fresh (anti-spam). */
async function assertCooldown(userId: string, kind: TokenKind) {
  const last = await prisma.authToken.findFirst({ where: { userId, kind }, orderBy: { createdAt: 'desc' } });
  if (!last) return;
  const wait = RESEND_COOLDOWN_S - Math.floor((Date.now() - last.createdAt.getTime()) / 1000);
  if (wait > 0) throw new HttpError(429, `Aguarde ${wait} s para pedir outro e-mail.`, 'COOLDOWN', { retryAfter: wait });
}

/** Creates a one-time secret (only its hash is stored) and voids older ones of the same kind. */
async function issue(userId: string, kind: TokenKind, secret: string) {
  await prisma.authToken.updateMany({ where: { userId, kind, usedAt: null }, data: { usedAt: new Date() } });
  await prisma.authToken.create({
    data: { userId, kind, codeHash: await bcrypt.hash(secret, 10), expiresAt: new Date(Date.now() + TOKEN_TTL_MIN[kind] * 60_000) },
  });
}

/** The active (unused, unexpired) secret of a kind, if any. */
export const activeToken = (userId: string, kind: TokenKind) =>
  prisma.authToken.findFirst({ where: { userId, kind, usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } });

/** Checks a secret; counts failures and consumes it on success. */
export async function consume(userId: string, kind: TokenKind, secret: string) {
  const t = await activeToken(userId, kind);
  const expired = kind === 'verify' ? 'Código expirado ou inexistente. Peça um novo código.' : 'Senha temporária expirada ou inexistente. Peça uma nova em "Esqueci minha senha".';
  if (!t) throw new HttpError(400, expired, 'TOKEN_EXPIRED');
  if (t.attempts >= MAX_ATTEMPTS) throw new HttpError(429, 'Muitas tentativas erradas. Peça um novo e-mail.', 'TOO_MANY_ATTEMPTS');
  const ok = await bcrypt.compare(secret.trim(), t.codeHash);
  if (!ok) {
    await prisma.authToken.update({ where: { id: t.id }, data: { attempts: { increment: 1 } } });
    throw new HttpError(400, kind === 'verify' ? 'Código incorreto.' : 'Senha temporária incorreta.', 'TOKEN_INVALID', { attemptsLeft: MAX_ATTEMPTS - t.attempts - 1 });
  }
  await prisma.authToken.update({ where: { id: t.id }, data: { usedAt: new Date() } });
}

/** Sends a 6-digit e-mail confirmation code. */
export async function sendVerification(user: Pick<User, 'id' | 'name' | 'email'>, opts: { cooldown?: boolean } = {}) {
  if (opts.cooldown !== false) await assertCooldown(user.id, 'verify');
  const code = numericCode(6);
  await issue(user.id, 'verify', code);
  const mail = verificationMail(user.name, user.email, code);
  await sendMail(mail);
  return preview(mail);
}

/**
 * Sends a temporary password. It does NOT replace the current password: it only
 * works on the reset page, for 1 hour (so nobody can lock someone else out).
 */
export async function sendPasswordReset(user: Pick<User, 'id' | 'name' | 'email'>, opts: { invited?: boolean; cooldown?: boolean } = {}) {
  if (opts.cooldown !== false) await assertCooldown(user.id, 'reset');
  const temp = temporaryPassword();
  await issue(user.id, 'reset', temp);
  const mail = passwordResetMail(user.name, user.email, temp, opts.invited);
  await sendMail(mail);
  return preview(mail);
}

export function assertPassword(pw: string, confirm?: string) {
  if (pw.length < PASSWORD_MIN) throw new HttpError(400, `A senha precisa ter ao menos ${PASSWORD_MIN} caracteres.`);
  if (confirm !== undefined && pw !== confirm) throw new HttpError(400, 'As senhas não conferem.');
}

const AVATAR_MAX = 400_000; // ~300 KB of image as base64
/** Profile photo: small data:image URL (resized in the browser) or https URL; null removes. */
export function assertAvatar(v: unknown) {
  if (v === null || v === undefined || v === '') return;
  if (typeof v !== 'string') throw new HttpError(400, 'Foto inválida.');
  if (/^https:\/\/\S+$/i.test(v)) return;
  if (!/^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) throw new HttpError(400, 'Envie a foto em PNG, JPG ou WebP.');
  if (v.length > AVATAR_MAX) throw new HttpError(413, 'Foto muito grande (máx. ~300 KB).');
}
