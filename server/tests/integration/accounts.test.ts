import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, prisma, reseed, resetTokens } from './helpers.js';
import { outbox } from '../../src/lib/mailer.js';
import { env } from '../../src/env.js';

/** Last e-mail sent to an address (console transport in tests). */
const lastMail = (to: string) => [...outbox].reverse().find((m) => m.to === to)!;
const codeIn = (to: string) => lastMail(to).text.match(/\b(\d{6})\b/)![1]!;
const tempIn = (to: string) => lastMail(to).text.match(/Senha temporária: (\S+)/)![1]!;
/** Lets a new e-mail be requested right away (skips the 60 s cooldown). */
const skipCooldown = (email: string) => prisma.authToken.updateMany({ where: { user: { email } }, data: { createdAt: new Date(Date.now() - 120_000) } });

beforeAll(async () => {
  await reseed();
  resetTokens();
});
beforeEach(() => {
  outbox.length = 0;
});
afterEach(() => {
  env.emailVerificationRequired = false;
});
afterAll(() => prisma.$disconnect());

describe('cadastro com senha + confirmação e verificação por e-mail', () => {
  const base = { name: 'Bia Cadastro', interests: [], newsletter: false };

  it('rejects a password that is too short or a confirmation that does not match', async () => {
    const short = await api().post('/api/auth/register').send({ ...base, email: 'bia1@example.com', password: 'abc123', passwordConfirm: 'abc123' });
    expect(short.status).toBe(400);
    expect(short.body.error).toMatch(/8 caracteres/);
    const diff = await api().post('/api/auth/register').send({ ...base, email: 'bia1@example.com', password: 'segredo123', passwordConfirm: 'segredo124' });
    expect(diff.status).toBe(400);
    expect(diff.body.error).toMatch(/não conferem/);
  });

  it('rejects an e-mail without a valid format (message in Portuguese)', async () => {
    const res = await api().post('/api/auth/register').send({ ...base, email: 'bia@semdominio', password: 'segredo123', passwordConfirm: 'segredo123' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Informe um e-mail válido.');
  });

  it('sends a 6-digit code on sign up; the code confirms the address', async () => {
    const res = await api().post('/api/auth/register').send({ ...base, email: ' Bia2@Example.com ', password: 'segredo123', passwordConfirm: 'segredo123' });
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('bia2@example.com');
    expect(res.body.user.emailVerifiedAt).toBeUndefined();
    const code = codeIn('bia2@example.com');
    expect(lastMail('bia2@example.com').subject).toMatch(/código/i);
    // only the hash is stored
    const t = await prisma.authToken.findFirst({ where: { user: { email: 'bia2@example.com' } } });
    expect(t!.codeHash).not.toContain(code);

    const wrong = await api().post('/api/auth/verify-email').send({ email: 'bia2@example.com', code: code === '000000' ? '111111' : '000000' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.code).toBe('TOKEN_INVALID');
    const ok = await api().post('/api/auth/verify-email').send({ email: 'bia2@example.com', code });
    expect(ok.status).toBe(200);
    expect(ok.body.user.emailVerifiedAt).toBeTruthy();
    expect(ok.body.token).toBeTruthy();
  });

  it('when verification is required, login is blocked until the code is confirmed', async () => {
    env.emailVerificationRequired = true;
    const reg = await api().post('/api/auth/register').send({ ...base, email: 'bia3@example.com', password: 'segredo123', passwordConfirm: 'segredo123' });
    expect(reg.status).toBe(201);
    expect(reg.body.token).toBeUndefined();
    expect(reg.body.verificationRequired).toBe(true);
    const blocked = await api().post('/api/auth/login').send({ email: 'bia3@example.com', password: 'segredo123' });
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('EMAIL_NOT_VERIFIED');
    await api().post('/api/auth/verify-email').send({ email: 'bia3@example.com', code: codeIn('bia3@example.com') }).expect(200);
    await api().post('/api/auth/login').send({ email: 'bia3@example.com', password: 'segredo123' }).expect(200);
  });

  it('resend has a cooldown, does not reveal unknown e-mails and voids the old code', async () => {
    await api().post('/api/auth/register').send({ ...base, email: 'bia4@example.com', password: 'segredo123', passwordConfirm: 'segredo123' }).expect(201);
    const first = codeIn('bia4@example.com');
    const tooSoon = await api().post('/api/auth/resend-verification').send({ email: 'bia4@example.com' });
    expect(tooSoon.status).toBe(429);
    await skipCooldown('bia4@example.com');
    await api().post('/api/auth/resend-verification').send({ email: 'bia4@example.com' }).expect(200);
    const second = codeIn('bia4@example.com');
    if (first !== second) {
      const old = await api().post('/api/auth/verify-email').send({ email: 'bia4@example.com', code: first });
      expect(old.status).toBe(400);
    }
    const unknown = await api().post('/api/auth/resend-verification').send({ email: 'ninguem@example.com' });
    expect(unknown.status).toBe(200);
  });

  it('locks a code after 5 wrong attempts', async () => {
    await api().post('/api/auth/register').send({ ...base, email: 'bia5@example.com', password: 'segredo123', passwordConfirm: 'segredo123' }).expect(201);
    const code = codeIn('bia5@example.com');
    const bad = code === '999999' ? '888888' : '999999';
    for (let i = 0; i < 5; i++) await api().post('/api/auth/verify-email').send({ email: 'bia5@example.com', code: bad });
    const locked = await api().post('/api/auth/verify-email').send({ email: 'bia5@example.com', code });
    expect(locked.status).toBe(429);
  });
});

describe('esqueci minha senha', () => {
  const email = 'leitor@singularii.ciencia';

  it('answers the same for unknown e-mails (no enumeration)', async () => {
    const res = await api().post('/api/auth/forgot-password').send({ email: 'nao.existe@example.com' });
    expect(res.status).toBe(200);
    expect(res.body.message).toMatch(/Se houver uma conta/);
    expect(outbox).toHaveLength(0);
  });

  it('e-mails a temporary password; the current password keeps working until the reset', async () => {
    await api().post('/api/auth/forgot-password').send({ email }).expect(200);
    const mail = lastMail(email);
    expect(mail.text).toContain('/redefinir-senha?email=leitor%40singularii.ciencia');
    const temp = tempIn(email);
    // someone asking a reset for your e-mail cannot lock you out
    await api().post('/api/auth/login').send({ email, password: 'cosmos123' }).expect(200);
    // typing the temporary password on the login page points to the reset page
    const viaLogin = await api().post('/api/auth/login').send({ email, password: temp });
    expect(viaLogin.status).toBe(409);
    expect(viaLogin.body.code).toBe('PASSWORD_RESET_REQUIRED');
    expect(viaLogin.body.email).toBe(email);
  });

  it('reset needs the temporary password and the new password twice', async () => {
    await skipCooldown(email);
    await api().post('/api/auth/forgot-password').send({ email }).expect(200);
    const temp = tempIn(email);
    const mismatch = await api().post('/api/auth/reset-password').send({ email, tempPassword: temp, newPassword: 'novaSenha123', newPasswordConfirm: 'outra123456' });
    expect(mismatch.status).toBe(400);
    const wrongTemp = await api().post('/api/auth/reset-password').send({ email, tempPassword: 'xxxx-xxxx-xxxx', newPassword: 'novaSenha123', newPasswordConfirm: 'novaSenha123' });
    expect(wrongTemp.status).toBe(400);
    expect(wrongTemp.body.code).toBe('TOKEN_INVALID');
  });

  it('after reset: new password works, old one and the temporary one do not', async () => {
    await skipCooldown(email);
    await api().post('/api/auth/forgot-password').send({ email }).expect(200);
    const temp = tempIn(email);
    const ok = await api().post('/api/auth/reset-password').send({ email, tempPassword: temp, newPassword: 'novaSenha123', newPasswordConfirm: 'novaSenha123' });
    expect(ok.status).toBe(200);
    expect(ok.body.token).toBeTruthy();
    await api().post('/api/auth/login').send({ email, password: 'novaSenha123' }).expect(200);
    await api().post('/api/auth/login').send({ email, password: 'cosmos123' }).expect(401);
    const reuse = await api().post('/api/auth/reset-password').send({ email, tempPassword: temp, newPassword: 'outraSenha123', newPasswordConfirm: 'outraSenha123' });
    expect(reuse.status).toBe(400);
    expect(reuse.body.code).toBe('TOKEN_EXPIRED');
  });

  it('an expired temporary password is refused', async () => {
    await skipCooldown(email);
    await api().post('/api/auth/forgot-password').send({ email }).expect(200);
    await prisma.authToken.updateMany({ where: { user: { email }, kind: 'reset', usedAt: null }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await api().post('/api/auth/reset-password').send({ email, tempPassword: tempIn(email), newPassword: 'novaSenha456', newPasswordConfirm: 'novaSenha456' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('TOKEN_EXPIRED');
  });

  it('logged-in password change needs the current password', async () => {
    const { body } = await api().post('/api/auth/login').send({ email, password: 'novaSenha123' });
    const h = { Authorization: `Bearer ${body.token}` };
    await api().post('/api/auth/change-password').set(h).send({ currentPassword: 'errada', newPassword: 'trocada123', newPasswordConfirm: 'trocada123' }).expect(400);
    await api().post('/api/auth/change-password').set(h).send({ currentPassword: 'novaSenha123', newPassword: 'trocada123', newPasswordConfirm: 'trocada123' }).expect(200);
    await api().post('/api/auth/login').send({ email, password: 'trocada123' }).expect(200);
    // password can no longer be set through PATCH /users
    await api().patch(`/api/users/${body.user.id}`).set(h).send({ password: 'semsenhaatual' }).expect(400);
  });
});

describe('administração de contas', () => {
  it('admin creates a reader account: invite e-mail with temporary password, account pending until first access', async () => {
    const res = await api().post('/api/users').set(await bearer('admin')).send({ name: 'Convidada', email: 'Convidada@Example.com', role: 'leitor' });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('pending');
    expect(res.body.email).toBe('convidada@example.com');
    expect(lastMail('convidada@example.com').subject).toMatch(/Sua conta/);
    const temp = tempIn('convidada@example.com');
    const done = await api().post('/api/auth/reset-password').send({ email: 'convidada@example.com', tempPassword: temp, newPassword: 'minhaSenha1', newPasswordConfirm: 'minhaSenha1' });
    expect(done.status).toBe(200);
    expect(done.body.user.status).toBe('active');
  });

  it('only the superadmin creates staff accounts', async () => {
    await api().post('/api/users').set(await bearer('admin')).send({ name: 'Novo Editor', email: 'novo.editor@example.com', role: 'editor' }).expect(403);
    await api().post('/api/users').set(await bearer('superadmin')).send({ name: 'Novo Editor', email: 'novo.editor@example.com', role: 'editor' }).expect(201);
  });

  it('admin changes name and e-mail of a profile; duplicates and bad e-mails are refused', async () => {
    const u = await prisma.user.findUniqueOrThrow({ where: { email: 'convidada@example.com' } });
    const res = await api().patch(`/api/users/${u.id}`).set(await bearer('admin')).send({ name: 'Convidada Silva', email: 'convidada.silva@example.com' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ name: 'Convidada Silva', email: 'convidada.silva@example.com' });
    await api().patch(`/api/users/${u.id}`).set(await bearer('admin')).send({ email: 'admin@singularii.ciencia' }).expect(409);
    await api().patch(`/api/users/${u.id}`).set(await bearer('admin')).send({ email: 'sem-arroba' }).expect(400);
  });

  it('a reader cannot change their own e-mail or role', async () => {
    const { body } = await api().post('/api/auth/login').send({ email: 'convidada.silva@example.com', password: 'minhaSenha1' });
    const res = await api().patch(`/api/users/${body.user.id}`).set({ Authorization: `Bearer ${body.token}` }).send({ email: 'outro@example.com', role: 'admin', name: 'Convidada S.' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ email: 'convidada.silva@example.com', role: 'leitor', name: 'Convidada S.' });
  });

  it('admin sends a password reset to a user; a reader cannot', async () => {
    const u = await prisma.user.findUniqueOrThrow({ where: { email: 'convidada.silva@example.com' } });
    const res = await api().post(`/api/users/${u.id}/send-password-reset`).set(await bearer('admin'));
    expect(res.status).toBe(200);
    expect(res.body.message).toContain('convidada.silva@example.com');
    expect(tempIn('convidada.silva@example.com')).toBeTruthy();
    await api().post(`/api/users/${u.id}/send-password-reset`).set(await bearer('colaborador')).expect(403);
  });

  it('admin cannot reset or edit the superadmin; superadmin can reset staff', async () => {
    const sa = await prisma.user.findUniqueOrThrow({ where: { email: 'admin@singularii.ciencia' } });
    await api().post(`/api/users/${sa.id}/send-password-reset`).set(await bearer('admin')).expect(403);
    await api().patch(`/api/users/${sa.id}`).set(await bearer('admin')).send({ name: 'x y' }).expect(403);
    const ed = await prisma.user.findUniqueOrThrow({ where: { email: 'editora@singularii.ciencia' } });
    await api().post(`/api/users/${ed.id}/send-password-reset`).set(await bearer('superadmin')).expect(200);
  });
});

describe('foto de perfil', () => {
  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  it('a user sets and removes their own photo', async () => {
    const { body } = await api().post('/api/auth/login').send({ email: 'convidada.silva@example.com', password: 'minhaSenha1' });
    const h = { Authorization: `Bearer ${body.token}` };
    const set = await api().patch(`/api/users/${body.user.id}`).set(h).send({ avatar: tinyPng });
    expect(set.status).toBe(200);
    expect(set.body.avatar).toBe(tinyPng);
    const cleared = await api().patch(`/api/users/${body.user.id}`).set(h).send({ avatar: null });
    expect(cleared.body.avatar).toBeUndefined();
  });
  it('refuses non-image data and photos that are too big', async () => {
    const { body } = await api().post('/api/auth/login').send({ email: 'convidada.silva@example.com', password: 'minhaSenha1' });
    const h = { Authorization: `Bearer ${body.token}` };
    await api().patch(`/api/users/${body.user.id}`).set(h).send({ avatar: 'data:text/html;base64,PHNjcmlwdD4=' }).expect(400);
    await api().patch(`/api/users/${body.user.id}`).set(h).send({ avatar: `data:image/png;base64,${'A'.repeat(500_000)}` }).expect(413);
  });
});
