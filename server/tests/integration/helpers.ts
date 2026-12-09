import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { createApp } from '../../src/app.js';
import { seed } from '../../prisma/seed.js';

const url = process.env.DATABASE_URL ?? '';
// Safety: integration tests wipe the database — only run against a *test* DB.
if (!/test/i.test(url)) throw new Error(`Integration tests need a test database (DATABASE_URL must contain "test"). Got: ${url.replace(/\/\/.*@/, '//***@')}`);

export const prisma = new PrismaClient();
export const app = createApp();
export const api = () => request(app);

export const PASSWORD = 'cosmos123';
export const EMAILS = {
  superadmin: 'admin@singularii.ciencia',
  admin: 'administrador@singularii.ciencia',
  editor: 'editora@singularii.ciencia', // u3
  colaborador: 'colaborador@singularii.ciencia',
  leitor: 'leitor@singularii.ciencia', // u5
  editor2: 'eduardo.campos@example.com', // u16, another editor
} as const;

export const reseed = () => seed(prisma, { force: true, quiet: true });

const tokens = new Map<string, string>();
export async function tokenFor(who: keyof typeof EMAILS) {
  const cached = tokens.get(who);
  if (cached) return cached;
  const res = await api().post('/api/auth/login').send({ email: EMAILS[who], password: PASSWORD });
  if (res.status !== 200) throw new Error(`login ${who} failed: ${res.status} ${JSON.stringify(res.body)}`);
  tokens.set(who, res.body.token);
  return res.body.token as string;
}
export const resetTokens = () => tokens.clear();
export const bearer = async (who: keyof typeof EMAILS) => ({ Authorization: `Bearer ${await tokenFor(who)}` });
