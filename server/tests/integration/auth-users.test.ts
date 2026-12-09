import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, prisma, reseed, resetTokens } from './helpers.js';

beforeAll(async () => {
  await reseed();
  resetTokens();
});
afterAll(() => prisma.$disconnect());

describe('auth', () => {
  it('logs in with the demo password and never leaks the hash', async () => {
    const res = await api().post('/api/auth/login').send({ email: 'ADMIN@singularii.ciencia', password: 'cosmos123' });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.role).toBe('superadmin');
    expect(res.body.user.passwordHash).toBeUndefined();
  });
  it('rejects a wrong password', async () => {
    const res = await api().post('/api/auth/login').send({ email: 'admin@singularii.ciencia', password: 'nope' });
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/incorretos/);
  });
  it('blocks suspended accounts', async () => {
    const res = await api().post('/api/auth/login').send({ email: 'gustavo.p@example.com', password: 'cosmos123' });
    expect(res.status).toBe(403);
  });
  it('registers a reader, refuses duplicates and returns /me', async () => {
    const body = { name: 'Ana Teste', email: 'ana.teste@example.com', password: 'segredo1', interests: ['cosmologia'], newsletter: true };
    const res = await api().post('/api/auth/register').send(body);
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('leitor');
    const dup = await api().post('/api/auth/register').send(body);
    expect(dup.status).toBe(409);
    const me = await api().get('/api/auth/me').set('Authorization', `Bearer ${res.body.token}`);
    expect(me.body.email).toBe('ana.teste@example.com');
  });
  it('validates the payload', async () => {
    const res = await api().post('/api/auth/register').send({ name: 'A', email: 'x', password: '1' });
    expect(res.status).toBe(400);
  });
  it('/me without token is 401', async () => expect((await api().get('/api/auth/me')).status).toBe(401));
});

describe('users', () => {
  it('readers cannot list users; editors can', async () => {
    expect((await api().get('/api/users').set(await bearer('leitor'))).status).toBe(403);
    const res = await api().get('/api/users').set(await bearer('editor'));
    expect(res.status).toBe(200);
    expect(res.body.every((u: Record<string, unknown>) => !('passwordHash' in u))).toBe(true);
  });
  it('a reader updates only safe fields of the own profile', async () => {
    const res = await api().patch('/api/users/u5').set(await bearer('leitor')).send({ bio: 'nova bio', role: 'superadmin', status: 'active' });
    expect(res.status).toBe(200);
    expect(res.body.bio).toBe('nova bio');
    expect(res.body.role).toBe('leitor');
  });
  it('a reader cannot edit someone else', async () => {
    expect((await api().patch('/api/users/u6').set(await bearer('leitor')).send({ bio: 'x' })).status).toBe(403);
  });
  it('only the superadmin changes roles', async () => {
    expect((await api().patch('/api/users/u6').set(await bearer('admin')).send({ role: 'editor' })).status).toBe(403);
    const ok = await api().patch('/api/users/u6').set(await bearer('superadmin')).send({ role: 'editor' });
    expect(ok.status).toBe(200);
    expect(ok.body.role).toBe('editor');
  });
  it('admins suspend readers', async () => {
    const res = await api().patch('/api/users/u7').set(await bearer('admin')).send({ status: 'suspended' });
    expect(res.body.status).toBe('suspended');
  });
});

describe('newsletter & settings', () => {
  it('subscribes once', async () => {
    expect((await api().post('/api/newsletter').send({ email: 'Nl@Example.com' })).status).toBe(201);
    expect((await api().post('/api/newsletter').send({ email: 'nl@example.com' })).status).toBe(409);
  });
  it('settings are public to read, admin-only to write', async () => {
    expect((await api().get('/api/settings/settings')).body.name).toBe('SingularII');
    expect((await api().patch('/api/settings/settings').set(await bearer('editor')).send({ name: 'X' })).status).toBe(403);
    const ok = await api().patch('/api/settings/settings').set(await bearer('admin')).send({ registrationsEnabled: false });
    expect(ok.body.registrationsEnabled).toBe(false);
  });
  it('unknown routes return 404 JSON', async () => {
    const res = await api().get('/api/nao-existe');
    expect(res.status).toBe(404);
    expect(res.body.error).toBeTruthy();
  });
});
