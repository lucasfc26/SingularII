import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, EMAILS, PASSWORD, prisma, reseed, resetTokens } from './helpers.js';
import { upgrade } from '../../prisma/seed.js';

beforeAll(async () => {
  await reseed();
  resetTokens();
});
afterAll(() => prisma.$disconnect());

const userId = async (who: keyof typeof EMAILS) => (await prisma.user.findUniqueOrThrow({ where: { email: EMAILS[who] } })).id;

describe('autores e palestrantes são usuários', () => {
  it('seed: authors/speakers are profile-only accounts; every author and speaker points to an account', async () => {
    const ids = new Set((await prisma.user.findMany({ select: { id: true } })).map((u) => u.id));
    for (const a of await prisma.article.findMany({ select: { authorId: true } })) expect(ids.has(a.authorId)).toBe(true);
    for (const n of await prisma.news.findMany({ select: { authorId: true } })) expect(ids.has(n.authorId)).toBe(true);
    for (const e of await prisma.event.findMany({ select: { speakers: true } })) for (const s of e.speakers as { profileId?: string }[]) expect(ids.has(s.profileId!)).toBe(true);
    const helena = await prisma.user.findUniqueOrThrow({ where: { id: 'a1' } });
    expect(helena).toMatchObject({ name: 'Helena Vasconcelos', slug: 'helena-vasconcelos', position: 'Astrofísica', isAuthor: true, passwordHash: '' });
    expect(helena.tag).toMatch(/^[0-9A-F]{4}$/);
    // nobody signs in to a profile-only account
    await api().post('/api/auth/login').send({ email: helena.email, password: '' }).expect(400);
    await api().post('/api/auth/login').send({ email: helena.email, password: 'qualquer' }).expect(401);
  });

  it('public list has authors/speakers without e-mails; the team sees which are profile-only', async () => {
    const pub = await api().get('/api/profiles').expect(200);
    const a1 = pub.body.find((p: { id: string }) => p.id === 'a1');
    expect(a1).toMatchObject({ name: 'Helena Vasconcelos', role: 'Astrofísica', slug: 'helena-vasconcelos', isAuthor: true });
    expect(a1.profileOnly).toBeUndefined();
    expect(JSON.stringify(pub.body)).not.toMatch(/@/);
    const team = await api().get('/api/profiles').set(await bearer('editor')).expect(200);
    expect(team.body.find((p: { id: string }) => p.id === 'a1').profileOnly).toBe(true);
    // marking an account as speaker puts it on the list
    const leitor = await userId('leitor');
    expect(pub.body.some((p: { id: string }) => p.id === leitor)).toBe(false);
    await api().patch(`/api/users/${leitor}`).set(await bearer('admin')).send({ isSpeaker: true }).expect(200);
    const after = await api().get('/api/profiles').expect(200);
    expect(after.body.find((p: { id: string }) => p.id === leitor)).toMatchObject({ isSpeaker: true });
  });

  it('editor creates a profile-only account and edits only the ones they created', async () => {
    const h = await bearer('editor');
    const a = await api().post('/api/profiles').set(h).send({ name: 'Nova Palestrante', role: 'Astrônoma', isSpeaker: true, links: [{ label: 'Lattes', url: 'https://lattes.cnpq.br/1' }] });
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({ name: 'Nova Palestrante', role: 'Astrônoma', isSpeaker: true, isAuthor: false, profileOnly: true });
    const row = await prisma.user.findUniqueOrThrow({ where: { id: a.body.id } });
    expect(row).toMatchObject({ role: 'leitor', passwordHash: '', createdById: await userId('editor') });
    await api().patch(`/api/profiles/${a.body.id}`).set(h).send({ bio: 'Nova bio', email: 'nova@exemplo.com' }).expect(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: a.body.id } })).email).toBe('nova@exemplo.com');
    await api().patch('/api/profiles/a2').set(h).send({ bio: 'x' }).expect(403);
    await api().patch('/api/profiles/a2').set(await bearer('admin')).send({ bio: 'Atualizada pelo admin' }).expect(200);
    await api().post('/api/profiles').set(await bearer('leitor')).send({ name: 'Leitor' }).expect(403);
    // an e-mail that already has an account is refused
    const dup = await api().post('/api/profiles').set(h).send({ name: 'Outra', email: EMAILS.leitor });
    expect(dup.status).toBe(409);
  });

  it('validates links, colors and photos', async () => {
    const h = await bearer('editor');
    await api().post('/api/profiles').set(h).send({ name: 'X Y', links: [{ label: 'site', url: 'javascript:alert(1)' }] }).expect(400);
    await api().post('/api/profiles').set(h).send({ name: 'X Y', hue: 'red' }).expect(400);
    await api().post('/api/profiles').set(h).send({ name: 'X Y', avatar: 'data:text/html;base64,AAA=' }).expect(400);
    await api().post('/api/profiles').set(h).send({ name: 'X Y', email: 'nope' }).expect(400);
  });

  it('events: each speaker is an account; name/affiliation come from it and follow renames', async () => {
    const h = await bearer('admin');
    const ev = (await prisma.event.findFirstOrThrow()).id;
    const bad = await api().patch(`/api/events/${ev}`).set(h).send({ speakers: [{ id: 's1', name: 'Sem perfil', role: '', affiliation: '', hue: '#fff' }] });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/perfil/);
    await api().patch(`/api/events/${ev}`).set(h).send({ speakers: [{ id: 's1', profileId: 'nao-existe' }] }).expect(400);
    const ok = await api().patch(`/api/events/${ev}`).set(h).send({ speakers: [{ id: 's1', profileId: 'a3' }] });
    expect(ok.status).toBe(200);
    expect(ok.body.speakers[0]).toMatchObject({ profileId: 'a3', name: 'Marina Okabe', affiliation: 'IFT-Unesp' });
    await api().patch('/api/profiles/a3').set(h).send({ name: 'Marina Okabe Silva' }).expect(200);
    const after = await prisma.event.findUniqueOrThrow({ where: { id: ev } });
    expect((after.speakers as { name: string }[])[0]!.name).toBe('Marina Okabe Silva');
  });

  it('an account used as author/speaker cannot be deleted; an unused one can', async () => {
    const h = await bearer('admin');
    const res = await api().delete('/api/users/a1').set(h);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/autor/);
    const tmp = await api().post('/api/profiles').set(await bearer('editor')).send({ name: 'Temporário' });
    await api().delete(`/api/users/${tmp.body.id}`).set(h).expect(204);
  });

  it('no invite or reset e-mail goes to a profile without e-mail', async () => {
    await api().post('/api/users/a2/send-password-reset').set(await bearer('admin')).expect(409);
    const helena = await prisma.user.findUniqueOrThrow({ where: { id: 'a1' } });
    const r = await api().post('/api/auth/forgot-password').send({ email: helena.email }).expect(200);
    expect(r.body.preview).toBeUndefined();
  });

  it('upgrade() is idempotent', async () => {
    await upgrade(prisma);
    expect(await upgrade(prisma)).toBe(0);
  });
});

describe('Meu perfil: e-mail e exclusão da conta', () => {
  it('changing the e-mail needs the password and asks to confirm the new address', async () => {
    const h = await bearer('colaborador');
    await api().post('/api/auth/change-email').set(h).send({ password: 'errada', email: 'novo@exemplo.com' }).expect(400);
    await api().post('/api/auth/change-email').set(h).send({ password: PASSWORD, email: EMAILS.leitor }).expect(409);
    await api().post('/api/auth/change-email').send({ password: PASSWORD, email: 'novo@exemplo.com' }).expect(401);
    const ok = await api().post('/api/auth/change-email').set(h).send({ password: PASSWORD, email: 'Novo.Colab@Exemplo.com' }).expect(200);
    expect(ok.body.user.email).toBe('novo.colab@exemplo.com');
    expect(ok.body.user.emailVerifiedAt).toBeUndefined();
    expect(await prisma.authToken.count({ where: { user: { email: 'novo.colab@exemplo.com' }, kind: 'verify', usedAt: null } })).toBe(1);
    await api().post('/api/auth/login').send({ email: EMAILS.colaborador, password: PASSWORD }).expect(401);
  });

  it('deleting the account needs the password; the last superadmin and credited authors cannot', async () => {
    await api().post('/api/auth/delete-account').set(await bearer('superadmin')).send({ password: PASSWORD }).expect(409);
    const reg = await api().post('/api/auth/register').send({ name: 'Conta Temporária', email: 'temporaria@exemplo.com', password: PASSWORD });
    const token = reg.body.token as string | undefined;
    const h = token ? { Authorization: `Bearer ${token}` } : await (async () => {
      await prisma.user.update({ where: { email: 'temporaria@exemplo.com' }, data: { emailVerifiedAt: new Date() } });
      const l = await api().post('/api/auth/login').send({ email: 'temporaria@exemplo.com', password: PASSWORD });
      return { Authorization: `Bearer ${l.body.token}` };
    })();
    await api().post('/api/auth/delete-account').set(h).send({ password: 'errada' }).expect(400);
    // credited as author: blocked
    const id = (await prisma.user.findUniqueOrThrow({ where: { email: 'temporaria@exemplo.com' } })).id;
    const art = await prisma.article.findFirstOrThrow();
    await prisma.article.update({ where: { id: art.id }, data: { authorId: id } });
    expect((await api().post('/api/auth/delete-account').set(h).send({ password: PASSWORD })).status).toBe(409);
    await prisma.article.update({ where: { id: art.id }, data: { authorId: art.authorId } });
    await api().post('/api/auth/delete-account').set(h).send({ password: PASSWORD }).expect(204);
    expect(await prisma.user.findUnique({ where: { email: 'temporaria@exemplo.com' } })).toBeNull();
  });
});
