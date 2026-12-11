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

describe('autores e palestrantes são usuários', () => {
  it('every seeded speaker and author is an account marked with the category; nobody signs in to them', async () => {
    const ids = new Set((await profilesService.list()).map((p) => p.id));
    for (const e of await db.events.list()) for (const sp of e.speakers) expect(ids.has(sp.profileId!)).toBe(true);
    for (const a of await db.articles.list()) expect(ids.has(a.authorId)).toBe(true);
    const helena = await db.users.get('a1');
    expect(helena).toMatchObject({ name: 'Helena Vasconcelos', isAuthor: true, profileOnly: true, slug: 'helena-vasconcelos' });
    await expect(authService.login(helena.email, 'cosmos123')).rejects.toMatchObject({ status: 401 });
  });
  it('an editor creates a profile-only account and lists its public content', async () => {
    session.set('u3', 'editor');
    const p = await profilesService.create({ name: 'Helena Vasconcelos', role: 'Astrofísica', isSpeaker: true });
    expect(p).toMatchObject({ isSpeaker: true, isAuthor: false, profileOnly: true, createdById: 'u3' });
    expect((await db.users.get(p.id)).role).toBe('leitor');
    await expect(profilesService.create({ name: 'Outra', email: (await db.users.get('u6')).email })).rejects.toMatchObject({ status: 409 });
    const c = await profilesService.content('a1');
    expect(c.articles.length + c.events.length).toBeGreaterThan(0);
  });
  it('editing updates the speaker copies; an account in use cannot be deleted', async () => {
    session.set('u1', 'superadmin');
    await profilesService.update('a1', { name: 'Helena V. Souza' });
    const ev = (await db.events.list()).find((e) => e.speakers.some((sp) => sp.profileId === 'a1'))!;
    expect(ev.speakers.find((sp) => sp.profileId === 'a1')!.name).toBe('Helena V. Souza');
    await expect(usersService.remove('a1')).rejects.toMatchObject({ status: 409 });
  });
  it('editors only edit the profiles they created', async () => {
    session.set('u3', 'editor');
    await expect(profilesService.update('a2', { bio: 'x' })).rejects.toMatchObject({ status: 403 });
  });
});

describe('Meu perfil: e-mail e exclusão', () => {
  it('changing the e-mail needs the password and sends a code to the new address', async () => {
    const me = await authService.login((await db.users.get('u7')).email, 'cosmos123');
    session.set(me.id, me.role);
    await expect(authService.changeEmail({ password: 'errada', email: 'novo@x.com' })).rejects.toMatchObject({ status: 400 });
    await expect(authService.changeEmail({ password: 'cosmos123', email: (await db.users.get('u6')).email })).rejects.toMatchObject({ status: 409 });
    const r = await authService.changeEmail({ password: 'cosmos123', email: 'Novo@X.com' });
    expect(r.user).toMatchObject({ email: 'novo@x.com', emailVerifiedAt: undefined });
    expect(r.preview?.to).toBe('novo@x.com');
    await expect(authService.login('novo@x.com', 'cosmos123')).resolves.toMatchObject({ id: me.id });
  });
  it('deleting needs the password; the only superadmin cannot', async () => {
    const reg = await authService.register({ ...base, email: 'tchau@x.com', password: 'segredo123', passwordConfirm: 'segredo123' });
    session.set(reg.user!.id, 'leitor');
    await expect(authService.deleteAccount('errada')).rejects.toMatchObject({ status: 400 });
    await authService.deleteAccount('segredo123');
    await expect(authService.login('tchau@x.com', 'segredo123')).rejects.toMatchObject({ status: 401 });
    session.set('u1', 'superadmin');
    await expect(authService.deleteAccount('cosmos123')).rejects.toMatchObject({ status: 409 });
  });
});
