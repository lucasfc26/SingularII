import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, prisma, reseed, resetTokens } from './helpers.js';

beforeAll(async () => {
  await reseed();
  resetTokens();
  // one draft owned by the editor and one by the superadmin
  await prisma.article.update({ where: { id: 'art-1' }, data: { status: 'draft', createdById: 'u3' } });
  await prisma.article.update({ where: { id: 'art-2' }, data: { status: 'draft', createdById: 'u1' } });
});
afterAll(() => prisma.$disconnect());

const newArticle = (id: string) => ({
  id, slug: `teste-${id}`, title: 'Artigo de teste', subtitle: '', excerpt: 'Resumo', cover: 'https://example.com/c.jpg', categoryId: 'cat-cosmologia',
  topics: ['cosmologia'], tags: ['teste'], levels: ['lvl-medio'], authorId: 'a1', readingTime: 3, featured: false, views: 0,
  status: 'draft', content: [{ id: 'b1', type: 'paragraph', html: '<p>Olá</p>' }], references: [], createdById: 'u1', uiOnly: true,
});

describe('visibility', () => {
  it('anonymous visitors only see live articles', async () => {
    const res = await api().get('/api/articles');
    const ids = res.body.map((a: { id: string }) => a.id);
    expect(ids).not.toContain('art-1');
    expect(ids).not.toContain('art-2');
    expect(res.body.every((a: { status: string }) => a.status !== 'draft')).toBe(true);
  });
  it('an editor also sees only their own drafts', async () => {
    const ids = (await api().get('/api/articles').set(await bearer('editor'))).body.map((a: { id: string }) => a.id);
    expect(ids).toContain('art-1');
    expect(ids).not.toContain('art-2');
  });
  it('admins see every draft', async () => {
    const ids = (await api().get('/api/articles').set(await bearer('admin'))).body.map((a: { id: string }) => a.id);
    expect(ids).toEqual(expect.arrayContaining(['art-1', 'art-2']));
  });
  it('GET /:id of a hidden draft is 404', async () => expect((await api().get('/api/articles/art-2')).status).toBe(404));
});

describe('ownership', () => {
  it('editor creating content becomes its owner (createdById is forced)', async () => {
    const res = await api().post('/api/articles').set(await bearer('editor')).send(newArticle('art-ed'));
    expect(res.status).toBe(201);
    expect(res.body.createdById).toBe('u3');
    expect(res.body.levels).toEqual(['lvl-medio']);
  });
  it('editor edits own content but not someone else’s', async () => {
    expect((await api().patch('/api/articles/art-ed').set(await bearer('editor')).send({ title: 'Novo' })).body.title).toBe('Novo');
    const denied = await api().patch('/api/articles/art-2').set(await bearer('editor')).send({ title: 'Hack' });
    expect(denied.status).toBe(403);
    expect((await api().delete('/api/articles/art-2').set(await bearer('editor'))).status).toBe(403);
  });
  it('another editor cannot touch it either; admin can', async () => {
    expect((await api().patch('/api/articles/art-ed').set(await bearer('editor2')).send({ title: 'x' })).status).toBe(403);
    expect((await api().patch('/api/articles/art-ed').set(await bearer('admin')).send({ title: 'Admin' })).status).toBe(200);
  });
  it('ownership cannot be transferred through PATCH', async () => {
    const res = await api().patch('/api/articles/art-ed').set(await bearer('editor')).send({ createdById: 'u16' });
    expect(res.body.createdById).toBe('u3');
  });
  it('colaborador cannot publish', async () => {
    const res = await api().post('/api/articles').set(await bearer('colaborador')).send({ ...newArticle('art-col'), status: 'published' });
    expect(res.status).toBe(403);
    const draft = await api().post('/api/articles').set(await bearer('colaborador')).send(newArticle('art-col'));
    expect(draft.status).toBe(201);
  });
  it('readers cannot create content', async () => {
    expect((await api().post('/api/articles').set(await bearer('leitor')).send(newArticle('art-x'))).status).toBe(403);
    expect((await api().post('/api/articles').send(newArticle('art-y'))).status).toBe(401);
  });
  it('duplicate slug is a 409', async () => {
    const res = await api().post('/api/articles').set(await bearer('admin')).send({ ...newArticle('art-dup'), slug: 'teste-art-ed' });
    expect(res.status).toBe(409);
  });
  it('editor deletes own news; events hide the certificate code from others', async () => {
    const own = await prisma.news.findFirst({ where: { createdById: 'u3' } });
    expect((await api().delete(`/api/news/${own!.id}`).set(await bearer('editor'))).status).toBe(204);
    const ownEvent = await prisma.event.findFirst({ where: { createdById: 'u3' } });
    const cfg = await api().post(`/api/events/${ownEvent!.id}/certificates/config`).set(await bearer('editor')).send({ enabled: true, workloadHours: 4, requiresAttendance: true });
    expect(cfg.body.certificateCode).toMatch(/^CERT-/);
    const pub = (await api().get('/api/events')).body as { certificateCode?: string; createdById: string }[];
    expect(pub.every((e) => !e.certificateCode)).toBe(true);
    const mine = (await api().get('/api/events').set(await bearer('editor'))).body as { certificateCode?: string; createdById: string }[];
    expect(mine.filter((e) => e.createdById !== 'u3').every((e) => !e.certificateCode)).toBe(true);
    expect(mine.some((e) => e.createdById === 'u3' && e.certificateCode)).toBe(true);
  });
});

describe('home carousel', () => {
  it('only admins choose the carousel articles', async () => {
    expect((await api().put('/api/home/carousel').set(await bearer('editor')).send({ articleIds: ['art-3'] })).status).toBe(403);
  });
  it('sets selection and order', async () => {
    const res = await api().put('/api/home/carousel').set(await bearer('admin')).send({ articleIds: ['art-5', 'art-3', 'art-4'] });
    expect(res.status).toBe(200);
    expect((await api().get('/api/home/carousel')).body.articleIds).toEqual(['art-5', 'art-3', 'art-4']);
    const featured = await prisma.article.findMany({ where: { featured: true }, orderBy: { featuredOrder: 'asc' } });
    expect(featured.map((a) => a.id)).toEqual(['art-5', 'art-3', 'art-4']);
  });
  it('rejects unknown ids', async () => {
    expect((await api().put('/api/home/carousel').set(await bearer('admin')).send({ articleIds: ['nope'] })).status).toBe(400);
  });
  it('editors cannot sneak articles into the carousel via PATCH', async () => {
    const res = await api().patch('/api/articles/art-ed').set(await bearer('editor')).send({ featured: true, featuredOrder: 0 });
    expect(res.body.featured).toBe(false);
  });
});
