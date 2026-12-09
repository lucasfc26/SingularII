import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, prisma, reseed, resetTokens } from './helpers.js';

beforeAll(async () => {
  await reseed();
  resetTokens();
});
afterAll(() => prisma.$disconnect());

const topic = {
  id: 'tp-test', slug: 'ondas-gravitacionais', name: 'Ondas Gravitacionais', tagline: 'Ondulações do espaço-tempo', description: 'LIGO, Virgo e KAGRA.',
  cover: 'https://example.com/ligo.jpg', visual: 'spacetime', keyFigure: { label: 'GW150914', value: '1,3 bi anos-luz' },
  layout: { colSpan: 3, rowSpan: 1 }, showOnHome: true,
};

describe('topics (exploração temática)', () => {
  it('are public and ordered by position', async () => {
    const res = await api().get('/api/topics');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(10);
    expect(res.body[0].slug).toBe('buracos-negros');
    expect(res.body[0].layout).toEqual({ colSpan: 4, rowSpan: 2 });
  });
  it('regression: default layout has no hanging tall card (Matéria Escura is normal height)', async () => {
    const res = await api().get('/api/topics');
    const dm = res.body.find((t: { slug: string }) => t.slug === 'materia-escura');
    expect(dm.layout.rowSpan).toBe(1);
  });
  it('only admins create topics', async () => {
    expect((await api().post('/api/topics').set(await bearer('editor')).send(topic)).status).toBe(403);
    const res = await api().post('/api/topics').set(await bearer('admin')).send(topic);
    expect(res.status).toBe(201);
    expect(res.body.position).toBe(11);
  });
  it('validates layout, slug and animation', async () => {
    const h = await bearer('admin');
    expect((await api().post('/api/topics').set(h).send({ ...topic, id: 'x1', slug: 'x1', layout: { colSpan: 5, rowSpan: 1 } })).status).toBe(400);
    expect((await api().post('/api/topics').set(h).send({ ...topic, id: 'x2', slug: 'Com Espaço' })).status).toBe(400);
    expect((await api().post('/api/topics').set(h).send({ ...topic, id: 'x3', slug: 'x3', visual: 'unicorn' })).status).toBe(400);
  });
  it('associates articles/news/events to a topic', async () => {
    const res = await api().put('/api/topics/ondas-gravitacionais/content').set(await bearer('admin')).send({ articles: ['art-3'], news: [], events: ['ev-1'] });
    expect(res.status).toBe(204);
    expect((await prisma.article.findUnique({ where: { id: 'art-3' } }))!.topics).toContain('ondas-gravitacionais');
    expect((await prisma.event.findUnique({ where: { id: 'ev-1' } }))!.topics).toContain('ondas-gravitacionais');
    // removing the selection detaches it again
    await api().put('/api/topics/ondas-gravitacionais/content').set(await bearer('admin')).send({ articles: [], news: [], events: ['ev-1'] });
    expect((await prisma.article.findUnique({ where: { id: 'art-3' } }))!.topics).not.toContain('ondas-gravitacionais');
  });
  it('renaming the slug re-tags content; deleting removes the tag', async () => {
    const h = await bearer('admin');
    const up = await api().patch('/api/topics/tp-test').set(h).send({ slug: 'ondas-g', layout: { colSpan: 6, rowSpan: 2 }, cover: 'https://example.com/novo-banner.jpg' });
    expect(up.status).toBe(200);
    expect(up.body.layout).toEqual({ colSpan: 6, rowSpan: 2 });
    expect((await prisma.event.findUnique({ where: { id: 'ev-1' } }))!.topics).toContain('ondas-g');
    expect((await api().delete('/api/topics/tp-test').set(h)).status).toBe(204);
    expect((await prisma.event.findUnique({ where: { id: 'ev-1' } }))!.topics).not.toContain('ondas-g');
  });
  it('reorders', async () => {
    const ids = (await api().get('/api/topics')).body.map((t: { id: string }) => t.id).reverse();
    expect((await api().put('/api/topics/reorder').set(await bearer('admin')).send({ ids })).status).toBe(204);
    expect((await api().get('/api/topics')).body[0].id).toBe(ids[0]);
  });
});

describe('levels (nível de dificuldade)', () => {
  it('seeds the three default levels with colors', async () => {
    const res = await api().get('/api/levels');
    expect(res.body.map((l: { name: string; color: string }) => `${l.name}:${l.color}`)).toEqual(['Ensino médio:#22C55E', 'Graduação:#EAB308', 'Pós-graduação:#EF4444']);
  });
  it('admin creates, recolors and deletes a level (detaching it from content)', async () => {
    const h = await bearer('admin');
    const c = await api().post('/api/levels').set(h).send({ id: 'lvl-extra', slug: 'extensao', name: 'Extensão', color: '#3B82F6' });
    expect(c.status).toBe(201);
    expect(c.body.position).toBe(4);
    expect((await api().post('/api/levels').set(h).send({ slug: 'x', name: 'X', color: 'azul' })).status).toBe(400);
    expect((await api().patch('/api/levels/lvl-extra').set(h).send({ color: '#123456' })).body.color).toBe('#123456');
    await prisma.article.update({ where: { id: 'art-4' }, data: { levels: ['lvl-extra', 'lvl-medio'] } });
    expect((await api().delete('/api/levels/lvl-extra').set(h)).status).toBe(204);
    expect((await prisma.article.findUnique({ where: { id: 'art-4' } }))!.levels).toEqual(['lvl-medio']);
  });
  it('editors cannot manage levels', async () => {
    expect((await api().post('/api/levels').set(await bearer('editor')).send({ slug: 'y', name: 'Y', color: '#000000' })).status).toBe(403);
  });
});
