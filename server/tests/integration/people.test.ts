import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, EMAILS, prisma, reseed, resetTokens } from './helpers.js';

/** Public profiles for every account: /perfil/<handle>#<tag>. */
beforeAll(async () => {
  await reseed();
  resetTokens();
});
afterAll(() => prisma.$disconnect());

const user = (who: keyof typeof EMAILS) => prisma.user.findUniqueOrThrow({ where: { email: EMAILS[who] } });

describe('perfis públicos', () => {
  it('the seed gives every account a handle and a unique 4-hex tag', async () => {
    const all = await prisma.user.findMany();
    expect(all.length).toBeGreaterThan(0);
    for (const u of all) {
      expect(u.tag).toMatch(/^[0-9A-F]{4}$/);
      expect(u.handle).toMatch(/^[a-z0-9]+$/);
    }
    expect(new Set(all.map((u) => u.tag)).size).toBe(all.length);
  });

  it('finds a reader by handle#tag and never exposes the login e-mail', async () => {
    const me = await user('leitor');
    const res = await api().get(`/api/people/${me.handle}`).query({ tag: me.tag!.toLowerCase() }).expect(200);
    expect(res.body.person).toMatchObject({ name: me.name, handle: me.handle, tag: me.tag });
    expect(JSON.stringify(res.body)).not.toContain(me.email);
    expect(res.body.person.passwordHash).toBeUndefined();
  });

  it('saves Função, Instituição, contact e-mail, bio, color and links, and validates them', async () => {
    const me = await user('leitor');
    const h = await bearer('leitor');
    await api().patch(`/api/users/${me.id}`).set(h).send({ contactEmail: 'nao-e-email' }).expect(400);
    await api().patch(`/api/users/${me.id}`).set(h).send({ links: [{ label: 'x', url: 'javascript:alert(1)' }] }).expect(400);
    await api().patch(`/api/users/${me.id}`).set(h).send({ hue: 'red' }).expect(400);
    await api().patch(`/api/users/${me.id}`).set(h).send({ position: 'x'.repeat(81) }).expect(400);
    await api().patch(`/api/users/${me.id}`).set(h)
      .send({ position: 'Estudante de Física', affiliation: 'UFC', contactEmail: 'Contato@Exemplo.com', bio: 'Gosto de buracos negros.', hue: '#5FD3A0', links: [{ label: 'Lattes', url: 'https://lattes.cnpq.br/1' }] })
      .expect(200);
    const res = await api().get(`/api/people/${me.handle}`).query({ tag: me.tag }).expect(200);
    expect(res.body.person).toMatchObject({ position: 'Estudante de Física', affiliation: 'UFC', contactEmail: 'contato@exemplo.com', bio: 'Gosto de buracos negros.', hue: '#5FD3A0', links: [{ label: 'Lattes', url: 'https://lattes.cnpq.br/1' }] });
    // clearing the contact e-mail removes it
    await api().patch(`/api/users/${me.id}`).set(h).send({ contactEmail: '' }).expect(200);
    expect((await user('leitor')).contactEmail).toBeNull();
  });

  it('a rename moves the handle but keeps the tag, so old links still work', async () => {
    const me = await user('leitor');
    await api().patch(`/api/users/${me.id}`).set(await bearer('leitor')).send({ name: 'Ána Júlia Teste' }).expect(200);
    const after = await user('leitor');
    expect(after.handle).toBe('anajuliateste');
    expect(after.tag).toBe(me.tag);
    const old = await api().get(`/api/people/${me.handle}`).query({ tag: me.tag }).expect(200);
    expect(old.body.person.handle).toBe('anajuliateste');
    // handle and tag cannot be set by hand
    await api().patch(`/api/users/${me.id}`).set(await bearer('leitor')).send({ handle: 'outro', tag: '0000' }).expect(200);
    expect(await user('leitor')).toMatchObject({ handle: 'anajuliateste', tag: me.tag });
  });

  it('same name: without the tag the API lists the choices; unknown is 404; suspended accounts are hidden', async () => {
    const a = await user('leitor');
    const signup = await api().post('/api/auth/register').send({ name: a.name, email: 'homonimo@exemplo.com', password: 'cosmos123' });
    expect(signup.status).toBeLessThan(300);
    const b = await prisma.user.findUniqueOrThrow({ where: { email: 'homonimo@exemplo.com' } });
    expect(b.handle).toBe(a.handle);
    expect(b.tag).not.toBe(a.tag);
    const list = await api().get(`/api/people/${a.handle}`).expect(200);
    expect(list.body.choices.map((c: { tag: string }) => c.tag).sort()).toEqual([a.tag, b.tag].sort());
    expect(JSON.stringify(list.body)).not.toContain('homonimo@exemplo.com');
    await api().get('/api/people/ninguemcomessenome').expect(404);
    await prisma.user.update({ where: { id: b.id }, data: { status: 'suspended' } });
    await api().get(`/api/people/${b.handle}`).query({ tag: b.tag }).expect(200).then((r) => expect(r.body.person?.tag).not.toBe(b.tag));
    const only = await api().get(`/api/people/${a.handle}`).expect(200);
    expect(only.body.person.tag).toBe(a.tag);
  });
});
