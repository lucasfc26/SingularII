import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { resource } from '../lib/resource.js';
import { ah, HttpError, notFound } from '../lib/errors.js';
import { requirePerm } from '../lib/auth.js';
import { isHexColor, validLayout } from '../lib/domain.js';

const VISUALS = ['pendulum', 'wave', 'spacetime', 'star', 'cosmos', 'telescope', 'particles', 'blackhole', 'darkmatter', 'darkenergy'];
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Rename (or remove, when `to` is null) a topic slug in every content item. */
async function retagTopic(from: string, to: string | null) {
  const fix = (xs: string[]) => (to ? xs.map((s) => (s === from ? to : s)) : xs.filter((s) => s !== from));
  const where = { topics: { has: from } };
  for (const a of await prisma.article.findMany({ where, select: { id: true, topics: true } })) await prisma.article.update({ where: { id: a.id }, data: { topics: fix(a.topics) } });
  for (const n of await prisma.news.findMany({ where, select: { id: true, topics: true } })) await prisma.news.update({ where: { id: n.id }, data: { topics: fix(n.topics) } });
  for (const e of await prisma.event.findMany({ where, select: { id: true, topics: true } })) await prisma.event.update({ where: { id: e.id }, data: { topics: fix(e.topics) } });
  for (const m of await prisma.media.findMany({ where, select: { id: true, topics: true } })) await prisma.media.update({ where: { id: m.id }, data: { topics: fix(m.topics) } });
}

export const topicsRouter = Router();

topicsRouter.put('/reorder', ah(async (req, res) => {
  requirePerm(req, 'topics:manage');
  const { ids } = z.object({ ids: z.array(z.string()).min(1) }).parse(req.body);
  await prisma.$transaction(ids.map((id, i) => prisma.topic.update({ where: { id }, data: { position: i + 1 } })));
  res.status(204).end();
}));

/** Associate exactly the given articles/news/events with a topic. */
topicsRouter.put('/:slug/content', ah(async (req, res) => {
  requirePerm(req, 'topics:manage');
  const slug = req.params.slug!;
  if (!(await prisma.topic.findUnique({ where: { slug } }))) throw notFound('Tema não encontrado');
  const sel = z.object({ articles: z.array(z.string()), news: z.array(z.string()), events: z.array(z.string()) }).parse(req.body);
  const sync = async (rows: { id: string; topics: string[] }[], ids: string[], update: (id: string, topics: string[]) => Promise<unknown>) => {
    for (const r of rows) {
      const has = r.topics.includes(slug);
      const want = ids.includes(r.id);
      if (has !== want) await update(r.id, want ? [...r.topics, slug] : r.topics.filter((t) => t !== slug));
    }
  };
  const sel2 = { select: { id: true, topics: true } } as const;
  await sync(await prisma.article.findMany(sel2), sel.articles, (id, topics) => prisma.article.update({ where: { id }, data: { topics } }));
  await sync(await prisma.news.findMany(sel2), sel.news, (id, topics) => prisma.news.update({ where: { id }, data: { topics } }));
  await sync(await prisma.event.findMany(sel2), sel.events, (id, topics) => prisma.event.update({ where: { id }, data: { topics } }));
  res.status(204).end();
}));

topicsRouter.use(resource({
  model: 'Topic',
  delegate: prisma.topic as never,
  orderBy: [{ position: 'asc' }, { name: 'asc' }],
  perms: { create: 'topics:manage', update: 'topics:manage', remove: 'topics:manage' },
  beforeWrite: async (data, { existing }) => {
    if (data.slug !== undefined && (typeof data.slug !== 'string' || !SLUG.test(data.slug))) throw new HttpError(400, 'Slug inválido: use letras minúsculas, números e hífens.');
    if (!existing && (!data.name || !data.slug)) throw new HttpError(400, 'Nome e slug são obrigatórios.');
    if (data.visual !== undefined && !VISUALS.includes(data.visual as string)) throw new HttpError(400, 'Animação inválida.');
    if (data.layout !== undefined && !validLayout(data.layout)) throw new HttpError(400, 'Layout inválido: largura 2, 3, 4 ou 6 colunas e altura 1 ou 2.');
    if (!existing && data.keyFigure === undefined) data.keyFigure = { label: '', value: '' };
    if (!existing && data.position === undefined) data.position = (await prisma.topic.count()) + 1;
    if (existing && data.slug && data.slug !== existing.slug) await retagTopic(existing.slug as string, data.slug as string);
  },
  afterRemove: async (row) => retagTopic(row.slug as string, null),
}));

export const levelsRouter = resource({
  model: 'Level',
  delegate: prisma.level as never,
  orderBy: [{ position: 'asc' }, { name: 'asc' }],
  perms: { create: 'levels:manage', update: 'levels:manage', remove: 'levels:manage' },
  beforeWrite: async (data, { existing }) => {
    if (!existing && (!data.name || !data.slug || !data.color)) throw new HttpError(400, 'Nome, slug e cor são obrigatórios.');
    if (data.color !== undefined && !isHexColor(data.color)) throw new HttpError(400, 'Cor inválida: use o formato #RRGGBB.');
    if (!existing && data.position === undefined) data.position = (await prisma.level.count()) + 1;
  },
  afterRemove: async (row) => {
    const id = row.id as string;
    const where = { levels: { has: id } };
    for (const a of await prisma.article.findMany({ where })) await prisma.article.update({ where: { id: a.id }, data: { levels: a.levels.filter((x) => x !== id) } });
    for (const n of await prisma.news.findMany({ where })) await prisma.news.update({ where: { id: n.id }, data: { levels: n.levels.filter((x) => x !== id) } });
    for (const e of await prisma.event.findMany({ where })) await prisma.event.update({ where: { id: e.id }, data: { levels: e.levels.filter((x) => x !== id) } });
  },
});

/** Home page configuration (carousel of articles). */
export const homeRouter = Router();
homeRouter.get('/carousel', ah(async (_req, res) => {
  const rows = await prisma.article.findMany({ where: { featured: true }, orderBy: [{ featuredOrder: 'asc' }, { publishedAt: 'desc' }], select: { id: true } });
  res.json({ articleIds: rows.map((r) => r.id) });
}));
homeRouter.put('/carousel', ah(async (req, res) => {
  requirePerm(req, 'home:manage');
  const { articleIds } = z.object({ articleIds: z.array(z.string()).max(20) }).parse(req.body);
  const found = await prisma.article.count({ where: { id: { in: articleIds } } });
  if (found !== articleIds.length) throw new HttpError(400, 'Algum artigo selecionado não existe.');
  await prisma.$transaction([
    prisma.article.updateMany({ where: { id: { notIn: articleIds } }, data: { featured: false, featuredOrder: null } }),
    ...articleIds.map((id, i) => prisma.article.update({ where: { id }, data: { featured: true, featuredOrder: i } })),
  ]);
  res.json({ articleIds });
}));
