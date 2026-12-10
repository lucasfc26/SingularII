import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, prisma, reseed, resetTokens } from './helpers.js';
import { seed, upgrade } from '../../prisma/seed.js';

beforeAll(async () => {
  await reseed();
  resetTokens();
});
afterAll(() => prisma.$disconnect());

describe('perfis públicos (autores e palestrantes)', () => {
  it('seed: every speaker of every event points to a profile', async () => {
    const events = await prisma.event.findMany({ select: { speakers: true } });
    const ids = new Set((await prisma.author.findMany({ select: { id: true } })).map((a) => a.id));
    for (const e of events) for (const s of e.speakers as { profileId?: string }[]) expect(ids.has(s.profileId!)).toBe(true);
  });

  it('public list hides the contact e-mail; the team sees it', async () => {
    await prisma.author.update({ where: { id: 'a1' }, data: { email: 'helena@example.com' } });
    const pub = await api().get('/api/authors/a1');
    expect(pub.status).toBe(200);
    expect(pub.body.slug).toBe('helena-vasconcelos');
    expect(pub.body.email).toBeUndefined();
    const team = await api().get('/api/authors/a1').set(await bearer('editor'));
    expect(team.body.email).toBe('helena@example.com');
  });

  it('editor creates a profile (unique slug from the name), edits only their own', async () => {
    const h = await bearer('editor');
    const a = await api().post('/api/authors').set(h).send({ name: 'Helena Vasconcelos', role: 'Astrofísica', links: [{ label: 'Lattes', url: 'https://lattes.cnpq.br/1' }] });
    expect(a.status).toBe(201);
    expect(a.body.slug).toBe('helena-vasconcelos-2');
    await api().patch(`/api/authors/${a.body.id}`).set(h).send({ bio: 'Nova bio' }).expect(200);
    await api().patch('/api/authors/a2').set(h).send({ bio: 'x' }).expect(403);
    await api().patch('/api/authors/a2').set(await bearer('admin')).send({ bio: 'Atualizada pelo admin' }).expect(200);
    await api().post('/api/authors').set(await bearer('leitor')).send({ name: 'Leitor' }).expect(403);
  });

  it('validates links, colors and photos', async () => {
    const h = await bearer('editor');
    await api().post('/api/authors').set(h).send({ name: 'X Y', links: [{ label: 'site', url: 'javascript:alert(1)' }] }).expect(400);
    await api().post('/api/authors').set(h).send({ name: 'X Y', hue: 'red' }).expect(400);
    await api().post('/api/authors').set(h).send({ name: 'X Y', avatar: 'data:text/html;base64,AAA=' }).expect(400);
    await api().post('/api/authors').set(h).send({ name: 'X Y', email: 'nope' }).expect(400);
  });

  it('events: each speaker needs a profile; name/affiliation come from the profile', async () => {
    const h = await bearer('admin');
    const ev = (await prisma.event.findFirstOrThrow()).id;
    const bad = await api().patch(`/api/events/${ev}`).set(h).send({ speakers: [{ id: 's1', name: 'Sem perfil', role: '', affiliation: '', hue: '#fff' }] });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/perfil/);
    await api().patch(`/api/events/${ev}`).set(h).send({ speakers: [{ id: 's1', profileId: 'nao-existe' }] }).expect(400);
    const ok = await api().patch(`/api/events/${ev}`).set(h).send({ speakers: [{ id: 's1', profileId: 'a3' }] });
    expect(ok.status).toBe(200);
    expect(ok.body.speakers[0]).toMatchObject({ profileId: 'a3', name: 'Marina Okabe', affiliation: 'IFT-Unesp' });
  });

  it('a profile in use cannot be deleted; an unused one can', async () => {
    const h = await bearer('admin');
    const res = await api().delete('/api/authors/a1').set(h);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/em uso/);
    const tmp = await api().post('/api/authors').set(h).send({ name: 'Temporário' });
    await api().delete(`/api/authors/${tmp.body.id}`).set(h).expect(204);
  });

  it('upgrade() fixes databases from older versions without wiping data', async () => {
    await seed(prisma, { force: true, quiet: true });
    // simulate the old shape: no profiles for two speakers and unlinked speakers
    await prisma.author.deleteMany({ where: { id: { in: ['a7', 'a8'] } } });
    const ev = await prisma.event.findFirstOrThrow({ where: { speakers: { not: [] } } });
    const old = (ev.speakers as Record<string, unknown>[]).map(({ profileId: _p, ...s }) => s);
    await prisma.event.update({ where: { id: ev.id }, data: { speakers: old as never } });
    const users = await prisma.user.count();
    expect(await upgrade(prisma)).toBeGreaterThan(0);
    expect(await prisma.author.count({ where: { id: { in: ['a7', 'a8'] } } })).toBe(2);
    const fixed = await prisma.event.findUniqueOrThrow({ where: { id: ev.id } });
    expect((fixed.speakers as { profileId?: string }[]).every((s) => s.profileId)).toBe(true);
    expect(await prisma.user.count()).toBe(users);
    expect(await upgrade(prisma)).toBe(0); // idempotent
  });
});
