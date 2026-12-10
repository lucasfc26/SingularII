import { beforeEach, describe, expect, it } from 'vitest';
import { authService, db, profilesService, usersService } from './index';
import { session } from './session';

/** Regression suite for account flows in demo mode (same rules as the API). */
const codeOf = (text: string) => text.match(/\b(\d{6})\b/)![1]!;
const tempOf = (text: string) => text.match(/Senha temporária: (\S+)/)![1]!;
const base = { name: 'Ana Demo', interests: [], newsletter: false };

beforeEach(() => {
  localStorage.clear();
  session.set(null, null);
});

describe('cadastro', () => {
  it('needs 8+ characters and the same password twice', async () => {
    await expect(authService.register({ ...base, email: 'a@x.com', password: 'abc', passwordConfirm: 'abc' })).rejects.toMatchObject({ status: 400 });
    await expect(authService.register({ ...base, email: 'a@x.com', password: 'segredo123', passwordConfirm: 'segredo124' })).rejects.toThrow(/não conferem/);
  });
  it('creates the account with its own password and e-mails a code that confirms the address', async () => {
    const r = await authService.register({ ...base, email: 'Ana@X.com', password: 'segredo123', passwordConfirm: 'segredo123' });
    expect(r.email).toBe('ana@x.com');
    expect(r.user?.emailVerifiedAt).toBeUndefined();
    await expect(authService.verifyEmail('ana@x.com', '000000' === codeOf(r.preview!.text) ? '111111' : '000000')).rejects.toMatchObject({ code: 'TOKEN_INVALID' });
    const u = await authService.verifyEmail('ana@x.com', codeOf(r.preview!.text));
    expect(u.emailVerifiedAt).toBeTruthy();
    // the password chosen on sign up is the one that works (not the demo password)
    await expect(authService.login('ana@x.com', 'cosmos123')).rejects.toMatchObject({ status: 401 });
    await expect(authService.login('ana@x.com', 'segredo123')).resolves.toMatchObject({ email: 'ana@x.com' });
  });
  it('passwords are never stored in plain text', async () => {
    await authService.register({ ...base, email: 'b@x.com', password: 'segredo123', passwordConfirm: 'segredo123' });
    expect(JSON.stringify(db.credentials.snapshot())).not.toContain('segredo123');
  });
});

describe('esqueci minha senha', () => {
  it('generic answer for unknown e-mails', async () => {
    const r = await authService.forgotPassword('ninguem@x.com');
    expect(r.message).toMatch(/Se houver uma conta/);
    expect(r.preview).toBeUndefined();
  });
  it('temporary password + new password twice; old password keeps working until then', async () => {
    const r = await authService.forgotPassword('leitor@singularii.ciencia');
    const temp = tempOf(r.preview!.text);
    expect(r.preview!.text).toContain('/redefinir-senha?email=leitor%40singularii.ciencia');
    await expect(authService.login('leitor@singularii.ciencia', 'cosmos123')).resolves.toBeTruthy();
    await expect(authService.login('leitor@singularii.ciencia', temp)).rejects.toMatchObject({ code: 'PASSWORD_RESET_REQUIRED' });
    await expect(authService.resetPassword({ email: 'leitor@singularii.ciencia', tempPassword: temp, newPassword: 'novaSenha1', newPasswordConfirm: 'outra' })).rejects.toThrow(/não conferem/);
    await authService.resetPassword({ email: 'leitor@singularii.ciencia', tempPassword: temp, newPassword: 'novaSenha1', newPasswordConfirm: 'novaSenha1' });
    await expect(authService.login('leitor@singularii.ciencia', 'novaSenha1')).resolves.toBeTruthy();
    await expect(authService.login('leitor@singularii.ciencia', 'cosmos123')).rejects.toMatchObject({ status: 401 });
    await expect(authService.resetPassword({ email: 'leitor@singularii.ciencia', tempPassword: temp, newPassword: 'x1234567', newPasswordConfirm: 'x1234567' })).rejects.toMatchObject({ code: 'TOKEN_EXPIRED' });
  });
  it('a second request within 60 s is silently ignored (no spam, no enumeration)', async () => {
    await authService.forgotPassword('leitor@singularii.ciencia');
    const again = await authService.forgotPassword('leitor@singularii.ciencia');
    expect(again.preview).toBeUndefined();
    expect(again.message).toMatch(/Se houver uma conta/);
  });
});

describe('administração de contas', () => {
  it('admin creates an account with an invite; the person sets their own password', async () => {
    session.set('u2', 'admin');
    const u = await usersService.create({ name: 'Convidado', email: 'convidado@x.com', role: 'leitor' });
    expect(u.status).toBe('pending');
    const temp = tempOf(u.preview!.text);
    const done = await authService.resetPassword({ email: 'convidado@x.com', tempPassword: temp, newPassword: 'minhaSenha1', newPasswordConfirm: 'minhaSenha1' });
    expect(done.status).toBe('active');
  });
  it('only the superadmin creates staff accounts', async () => {
    session.set('u2', 'admin');
    await expect(usersService.create({ name: 'Editor', email: 'ed@x.com', role: 'editor' })).rejects.toMatchObject({ status: 403 });
    session.set('u1', 'superadmin');
    await expect(usersService.create({ name: 'Editor', email: 'ed@x.com', role: 'editor' })).resolves.toMatchObject({ role: 'editor' });
  });
  it('admin changes name and e-mail; duplicates refused; readers cannot change their e-mail', async () => {
    session.set('u2', 'admin');
    const reader = db.users.snapshot().find((u) => u.email === 'leitor@singularii.ciencia')!;
    await expect(usersService.update(reader.id, { name: 'Leitor Novo', email: 'Novo.Leitor@X.com' })).resolves.toMatchObject({ name: 'Leitor Novo', email: 'novo.leitor@x.com' });
    await expect(usersService.update(reader.id, { email: 'admin@singularii.ciencia' })).rejects.toMatchObject({ status: 409 });
    session.set(reader.id, 'leitor');
    await expect(usersService.update(reader.id, { email: 'outro@x.com', name: 'Eu' })).resolves.toMatchObject({ email: 'novo.leitor@x.com', name: 'Eu' });
  });
  it('admin sends a password reset; cannot touch the superadmin', async () => {
    session.set('u2', 'admin');
    const reader = db.users.snapshot().find((u) => u.role === 'leitor' && u.status === 'active')!;
    const r = await usersService.sendPasswordReset(reader.id);
    expect(r.preview?.text).toMatch(/Senha temporária/);
    await expect(usersService.sendPasswordReset('u1')).rejects.toMatchObject({ status: 403 });
  });
});

describe('perfis de autores e palestrantes', () => {
  it('every seeded speaker has a profile and every author exists', async () => {
    const ids = new Set((await profilesService.list()).map((p) => p.id));
    for (const e of await db.events.list()) for (const s of e.speakers) expect(ids.has(s.profileId!)).toBe(true);
    for (const a of await db.articles.list()) expect(ids.has(a.authorId)).toBe(true);
  });
  it('creates profiles with unique slugs and lists their public content', async () => {
    session.set('u3', 'editor');
    const p = await profilesService.create({ name: 'Helena Vasconcelos', role: '', affiliation: '', bio: '', hue: '#6C8CFF' });
    expect(p.slug).toBe('helena-vasconcelos-2');
    expect(p.createdById).toBe('u3');
    const c = await profilesService.content('a1');
    expect(c.articles.length + c.events.length).toBeGreaterThan(0);
  });
  it('editing a profile updates the speaker copies; a profile in use cannot be deleted', async () => {
    session.set('u1', 'superadmin');
    await profilesService.update('a1', { name: 'Helena V. Souza' });
    const ev = (await db.events.list()).find((e) => e.speakers.some((s) => s.profileId === 'a1'))!;
    expect(ev.speakers.find((s) => s.profileId === 'a1')!.name).toBe('Helena V. Souza');
    await expect(profilesService.remove('a1')).rejects.toMatchObject({ status: 409 });
  });
  it('editors only edit the profiles they created', async () => {
    session.set('u3', 'editor');
    await expect(profilesService.update('a2', { bio: 'x' })).rejects.toMatchObject({ status: 403 });
  });
});
