import { ApiError } from './http';
import { PASSWORD_MIN } from '@/utils/validation';

export const normalizeEmail = (e: string) => e.trim().toLowerCase();

export function assertPasswordRules(pw: string, confirm?: string) {
  if (pw.length < PASSWORD_MIN) throw new ApiError(`A senha precisa ter ao menos ${PASSWORD_MIN} caracteres.`, 400);
  if (confirm !== undefined && pw !== confirm) throw new ApiError('As senhas não conferem.', 400);
}

/** "Helena Vasconcelos" → "helena-vasconcelos" (same rule as the API). */
export const slugify = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
