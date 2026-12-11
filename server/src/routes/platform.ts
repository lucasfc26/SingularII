import express, { Router, type Request } from 'express';
import { createReadStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { ah, forbidden, HttpError, notFound } from '../lib/errors.js';
import { requireAuth, requirePerm, type AuthUser } from '../lib/auth.js';
import { canWatch } from './community.js';
import { isEventTeam } from '../lib/eventTeam.js';
import { ALL_FEATURES, can, featuresOf, LOCKED_FOR_SUPERADMIN, loadGrants, ROLES } from '../lib/permissions.js';
import { createLimiter } from '../lib/rateLimit.js';
import { getSettings } from '../lib/settings.js';
import { liveWhere } from '../lib/domain.js';
import { clean } from '../lib/serialize.js';
import { dashboardStats, publicStats } from '../lib/stats.js';

const limited = (max: number, windowMs: number, message: string) => {
  const hit = createLimiter(max, windowMs);
  return (req: Request, key = '') => {
    if (env.nodeEnv === 'test') return;
    const r = hit(`${req.ip}|${req.user?.id ?? ''}|${key}`);
    if (!r.ok) throw new HttpError(429, message);
  };
};

/* ================================================================ features */
export const featuresRouter = Router();

/** What the signed-in person may see in the panel (sidebar is built from this). */
featuresRouter.get('/mine', ah(async (req, res) => {
  const user = requireAuth(req);
  const granted = new Set(featuresOf(user.role));
  const pages = await prisma.feature.findMany({ where: { kind: 'page', key: { in: [...granted] } }, orderBy: { position: 'asc' } });
  res.json({ role: user.role, permissions: [...granted], pages: pages.map((p) => ({ key: p.key, label: p.label, path: p.path, icon: p.icon })) });
}));

/** Full matrix (superadmin): every feature and the roles that have it. */
featuresRouter.get('/', ah(async (req, res) => {
  requirePerm(req, 'admins:manage');
  const [features, grants] = await Promise.all([prisma.feature.findMany({ orderBy: { position: 'asc' } }), prisma.roleFeature.findMany()]);
  res.json({
    roles: ROLES,
    locked: { superadmin: ALL_FEATURES, leitor: [] },
    features: features.map((f) => ({ ...clean(f), roles: grants.filter((g) => g.featureKey === f.key).map((g) => g.role) })),
  });
}));

/** Replace the features of a role. The superadmin keeps everything. */
featuresRouter.put('/roles/:role', ah(async (req, res) => {
  requirePerm(req, 'admins:manage');
  const role = req.params.role!;
  if (!(ROLES as string[]).includes(role)) throw new HttpError(400, 'Papel inválido.');
  if (role === 'superadmin') throw new HttpError(400, 'O superadministrador sempre tem todas as funcionalidades.');
  const { features } = z.object({ features: z.array(z.string()).max(200) }).parse(req.body);
  const unknown = features.filter((f) => !ALL_FEATURES.includes(f));
  if (unknown.length) throw new HttpError(400, `Funcionalidade desconhecida: ${unknown.join(', ')}`);
  if (role === 'leitor' && features.some((f) => f.startsWith('page:') || LOCKED_FOR_SUPERADMIN.includes(f))) throw new HttpError(400, 'Leitores não acessam o painel.');
  await prisma.$transaction([
    prisma.roleFeature.deleteMany({ where: { role } }),
    prisma.roleFeature.createMany({ data: [...new Set(features)].map((featureKey) => ({ role, featureKey })) }),
  ]);
  await loadGrants(prisma);
  res.json({ role, features: featuresOf(role) });
}));


/* ================================================================ comments */
export const commentsRouter = Router();
const TARGETS = ['article', 'news', 'event', 'live'] as const;
type Target = (typeof TARGETS)[number];

async function findTarget(type: Target, id: string) {
  if (type === 'article') return prisma.article.findFirst({ where: { id, ...liveWhere() }, select: { id: true, title: true, slug: true, allowComments: true, createdById: true } });
  if (type === 'news') return prisma.news.findFirst({ where: { id, ...liveWhere() }, select: { id: true, title: true, slug: true, allowComments: true, createdById: true } });
  if (type === 'live') {
    // chat of the live room: open only while the event's team keeps it open
    const e = await prisma.event.findUnique({ where: { id }, select: { id: true, title: true, slug: true, liveChatOpen: true, createdById: true, liveVisibility: true, streamUrl: true } });
    return e && e.streamUrl ? { id: e.id, title: e.title, slug: e.slug, allowComments: e.liveChatOpen, createdById: e.createdById, liveVisibility: e.liveVisibility } : null;
  }
  return prisma.event.findUnique({ where: { id }, select: { id: true, title: true, slug: true, allowComments: true, createdById: true } });
}

/** Pinning: moderators anywhere; on events and their live chat, also the event's team (committee included). */
async function canPin(type: Target, targetId: string, user: AuthUser | undefined) {
  if (!user) return false;
  if (can(user.role, 'comments:moderate')) return true;
  if (type !== 'event' && type !== 'live') return false;
  const ev = await prisma.event.findUnique({ where: { id: targetId }, select: { createdById: true, speakers: true, committee: true } });
  return !!ev && isEventTeam(user, ev);
}

/** Comments follow the platform switch; the live chat only its own switch (and who may watch). */
function commentsOpen(type: Target, target: { allowComments: boolean }, globalOn: boolean) {
  return type === 'live' ? target.allowComments : globalOn && target.allowComments;
}
async function checkLiveAccess(type: Target, target: { id: string; liveVisibility?: string; createdById: string | null }, user: AuthUser | undefined) {
  if (type !== 'live') return;
  const access = await canWatch({ id: target.id, liveVisibility: target.liveVisibility ?? 'public', createdById: target.createdById }, user);
  if (!access.ok) throw new HttpError(403, 'O chat desta transmissão é só para inscritos.', 'LIVE_PRIVATE');
}

const author = { select: { id: true, name: true, hue: true, avatar: true, handle: true, tag: true } } as const;
const commentLimit = limited(6, 60_000, 'Você está comentando rápido demais. Aguarde um minuto.');
const reactionLimit = limited(60, 60_000, 'Muitas reações seguidas. Aguarde um minuto.');
const TARGET_PATH: Record<Target, string> = { article: '/artigos/', news: '/noticias/', event: '/eventos/', live: '/ao-vivo/' };

/** Public list for one article/news/event, and whether new comments are accepted. */
commentsRouter.get('/', ah(async (req, res) => {
  const q = z.object({ type: z.enum(TARGETS), id: z.string().min(1) }).parse(req.query);
  const [settings, target] = await Promise.all([getSettings(), findTarget(q.type, q.id)]);
  if (!target) throw notFound();
  await checkLiveAccess(q.type, target, req.user);
  const rows = await prisma.comment.findMany({
    where: { targetType: q.type, targetId: q.id, status: 'visible' },
    orderBy: { createdAt: 'asc' },
    include: { user: author, reactions: { select: { kind: true, userId: true } } },
    take: 1000,
  });
  const moderator = can(req.user?.role, 'comments:moderate');
  const pinner = await canPin(q.type, q.id, req.user);
  const view = (c: (typeof rows)[number]) => ({
    id: c.id,
    body: c.body,
    createdAt: c.createdAt,
    editedAt: c.editedAt,
    pinned: c.pinned,
    user: c.user,
    parentId: c.parentId,
    canDelete: moderator || c.userId === req.user?.id,
    canEdit: !!req.user && c.userId === req.user.id,
    reactions: { heart: c.reactions.filter((r) => r.kind === 'heart').length, like: c.reactions.filter((r) => r.kind === 'like').length },
    mine: c.reactions.filter((r) => r.userId === req.user?.id).map((r) => r.kind),
  });
  // threads: top-level comments with their replies (replies of hidden comments are not shown)
  // pinned comments come first (oldest pin on top), then the rest in order
  const top = rows.filter((c) => !c.parentId).sort((a, b) => Number(b.pinned) - Number(a.pinned));
  res.json({
    canPin: pinner,
    enabled: commentsOpen(q.type, target, !!settings?.commentsEnabled),
    globalEnabled: q.type === 'live' ? true : !!settings?.commentsEnabled,
    itemEnabled: target.allowComments,
    total: rows.filter((c) => !c.parentId || top.some((t) => t.id === c.parentId)).length,
    items: top.map((c) => ({ ...view(c), replies: rows.filter((r) => r.parentId === c.id).map(view) })),
  });
}));

commentsRouter.post('/', ah(async (req, res) => {
  const user = requireAuth(req);
  const input = z.object({ type: z.enum(TARGETS), id: z.string().min(1), body: z.string().trim().min(2, 'Escreva um comentário.').max(2000, 'Use até 2000 caracteres.'), replyTo: z.string().min(1).optional() }).parse(req.body);
  const [settings, target] = await Promise.all([getSettings(), findTarget(input.type, input.id)]);
  if (!target) throw notFound();
  await checkLiveAccess(input.type, target, user);
  if (input.type === 'live') {
    if (!target.allowComments) throw new HttpError(403, 'O chat está fechado. Ele abre quando a organização liberar.', 'CHAT_CLOSED');
  } else {
    if (!settings?.commentsEnabled) throw new HttpError(403, 'Os comentários estão desativados na plataforma.', 'COMMENTS_DISABLED');
    if (!target.allowComments) throw new HttpError(403, 'Os comentários estão desativados para este conteúdo.', 'COMMENTS_DISABLED');
  }
  if (env.emailVerificationRequired) {
    const u = await prisma.user.findUnique({ where: { id: user.id }, select: { emailVerifiedAt: true } });
    if (!u?.emailVerifiedAt) throw new HttpError(403, 'Confirme seu e-mail para comentar.', 'EMAIL_NOT_VERIFIED');
  }
  // a reply joins the thread of the top-level comment and notifies who was answered
  let parent: { id: string; parentId: string | null; userId: string } | null = null;
  if (input.replyTo) {
    parent = await prisma.comment.findFirst({ where: { id: input.replyTo, targetType: input.type, targetId: input.id, status: 'visible' }, select: { id: true, parentId: true, userId: true } });
    if (!parent) throw new HttpError(404, 'O comentário que você quer responder não existe mais.');
  }
  commentLimit(req);
  const c = await prisma.comment.create({ data: { targetType: input.type, targetId: input.id, userId: user.id, body: input.body, parentId: parent ? parent.parentId ?? parent.id : null }, include: { user: author } });
  if (parent && parent.userId !== user.id) {
    await prisma.notification.create({
      data: {
        userId: parent.userId,
        actorId: user.id,
        kind: 'comment_reply',
        title: `${c.user.name} respondeu ao seu comentário`,
        body: `${target.title}: “${input.body.slice(0, 140)}${input.body.length > 140 ? '…' : ''}”`,
        link: `${TARGET_PATH[input.type]}${target.slug}#comentario-${c.id}`,
      },
    });
  }
  res.status(201).json({ id: c.id, body: c.body, createdAt: c.createdAt, user: c.user, parentId: c.parentId, canDelete: true, canEdit: true, pinned: false, reactions: { heart: 0, like: 0 }, mine: [], replies: [] });
}));

/** The author edits the text; the comment shows "editado" from then on. */
commentsRouter.put('/:id', ah(async (req, res) => {
  const user = requireAuth(req);
  const { body } = z.object({ body: z.string().trim().min(2, 'Escreva um comentário.').max(2000, 'Use até 2000 caracteres.') }).parse(req.body);
  const c = await prisma.comment.findUnique({ where: { id: req.params.id } });
  if (!c || c.status !== 'visible') throw notFound('Comentário não encontrado.');
  if (c.userId !== user.id) throw forbidden('Você só pode editar os seus comentários.');
  commentLimit(req, 'edit');
  if (body === c.body) return res.json({ id: c.id, body: c.body, editedAt: c.editedAt });
  const saved = await prisma.comment.update({ where: { id: c.id }, data: { body, editedAt: new Date() } });
  res.json({ id: saved.id, body: saved.body, editedAt: saved.editedAt });
}));

/** Pin/unpin a top-level comment (event team on events and the live chat; moderators anywhere). */
commentsRouter.post('/:id/pin', ah(async (req, res) => {
  const user = requireAuth(req);
  const { pinned } = z.object({ pinned: z.boolean() }).parse(req.body);
  const c = await prisma.comment.findUnique({ where: { id: req.params.id } });
  if (!c || c.status !== 'visible') throw notFound('Comentário não encontrado.');
  if (c.parentId) throw new HttpError(400, 'Só comentários principais podem ser fixados, não respostas.');
  if (!(await canPin(c.targetType as Target, c.targetId, user))) throw forbidden('Só a organização do evento e a moderação fixam comentários.');
  const saved = await prisma.comment.update({ where: { id: c.id }, data: { pinned } });
  res.json({ id: saved.id, pinned: saved.pinned });
}));

/** Heart / thumbs-up: toggles the signed-in person's reaction. */
commentsRouter.post('/:id/reactions', ah(async (req, res) => {
  const user = requireAuth(req);
  const { kind } = z.object({ kind: z.enum(['heart', 'like']) }).parse(req.body);
  const c = await prisma.comment.findFirst({ where: { id: req.params.id, status: 'visible' }, select: { id: true, targetType: true, targetId: true } });
  if (!c) throw notFound('Comentário não encontrado.');
  const [settings, target] = await Promise.all([getSettings(), findTarget(c.targetType as Target, c.targetId)]);
  if (!target || !commentsOpen(c.targetType as Target, target, !!settings?.commentsEnabled)) throw new HttpError(403, 'Os comentários estão desativados para este conteúdo.', 'COMMENTS_DISABLED');
  await checkLiveAccess(c.targetType as Target, target, user);
  reactionLimit(req);
  const key = { commentId_userId_kind: { commentId: c.id, userId: user.id, kind } };
  const existing = await prisma.commentReaction.findUnique({ where: key });
  if (existing) await prisma.commentReaction.delete({ where: key });
  else await prisma.commentReaction.create({ data: { commentId: c.id, userId: user.id, kind } });
  const all = await prisma.commentReaction.findMany({ where: { commentId: c.id }, select: { kind: true, userId: true } });
  res.json({ reactions: { heart: all.filter((r) => r.kind === 'heart').length, like: all.filter((r) => r.kind === 'like').length }, mine: all.filter((r) => r.userId === user.id).map((r) => r.kind) });
}));

/** Moderation list: every comment with the title of what it refers to. */
commentsRouter.get('/moderation', ah(async (req, res) => {
  requirePerm(req, 'comments:moderate');
  const q = z.object({ status: z.enum(['visible', 'hidden', 'all']).default('all'), q: z.string().optional() }).parse(req.query);
  const rows = await prisma.comment.findMany({
    where: { ...(q.status !== 'all' && { status: q.status }), ...(q.q && { body: { contains: q.q, mode: 'insensitive' as const } }) },
    orderBy: { createdAt: 'desc' },
    include: { user: { select: { id: true, name: true, email: true, hue: true, avatar: true } } },
    take: 300,
  });
  const ids = (t: Target) => [...new Set(rows.filter((r) => r.targetType === t).map((r) => r.targetId))];
  const [a, n, e] = await Promise.all([
    prisma.article.findMany({ where: { id: { in: ids('article') } }, select: { id: true, title: true, slug: true } }),
    prisma.news.findMany({ where: { id: { in: ids('news') } }, select: { id: true, title: true, slug: true } }),
    prisma.event.findMany({ where: { id: { in: [...ids('event'), ...ids('live')] } }, select: { id: true, title: true, slug: true } }),
  ]);
  const titles = new Map([...a.map((x) => [`article:${x.id}`, x]), ...n.map((x) => [`news:${x.id}`, x]), ...e.map((x) => [`event:${x.id}`, x]), ...e.map((x) => [`live:${x.id}`, x])] as [string, { title: string; slug: string }][]);
  res.json(rows.map((r) => ({ ...clean(r), target: titles.get(`${r.targetType}:${r.targetId}`) ?? null })));
}));

commentsRouter.patch('/:id', ah(async (req, res) => {
  requirePerm(req, 'comments:moderate');
  const { status } = z.object({ status: z.enum(['visible', 'hidden']) }).parse(req.body);
  res.json(clean(await prisma.comment.update({ where: { id: req.params.id }, data: { status } })));
}));

commentsRouter.delete('/:id', ah(async (req, res) => {
  const user = requireAuth(req);
  const c = await prisma.comment.findUnique({ where: { id: req.params.id } });
  if (!c) throw notFound();
  if (c.userId !== user.id && !can(user.role, 'comments:moderate')) throw forbidden('Você só pode excluir os seus comentários.');
  await prisma.comment.delete({ where: { id: c.id } });
  res.status(204).end();
}));

/* ================================================================ uploads */
export const uploadsRouter = Router();
const uploadDir = resolve(env.uploadDir);
// types the browser would run as a page: always downloaded, never shown inline
const ACTIVE = /^(text\/html|application\/xhtml|image\/svg|text\/xml|application\/xml|application\/javascript|text\/javascript)/i;
const INLINE = /^(image\/(png|jpe?g|gif|webp|avif)|video\/|audio\/|application\/pdf)/i;

uploadsRouter.post('/', express.raw({ type: () => true, limit: `${env.uploadMaxMb}mb` }), ah(async (req, res) => {
  const user = requirePerm(req, 'media:upload');
  const body = req.body as Buffer;
  if (!Buffer.isBuffer(body) || body.length === 0) throw new HttpError(400, 'Envie o arquivo no corpo da requisição.');
  const name = decodeURIComponent(String(req.headers['x-file-name'] ?? 'arquivo')).replace(/[\\/\u0000-\u001f]/g, '_').slice(0, 200) || 'arquivo';
  const mime = String(req.headers['content-type'] ?? 'application/octet-stream').split(';')[0]!.slice(0, 120);
  const ext = extname(name).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 10);
  const id = randomUUID();
  const day = new Date().toISOString().slice(0, 7);
  await mkdir(join(uploadDir, day), { recursive: true });
  const rel = `${day}/${id}${ext}`;
  await writeFile(join(uploadDir, rel), body);
  const f = await prisma.storedFile.create({ data: { id, name, mime, size: body.length, path: rel, createdById: user.id } });
  res.status(201).json({ id: f.id, name: f.name, mime: f.mime, size: f.size, url: `/api/uploads/${f.id}` });
}));

uploadsRouter.get('/:id', ah(async (req, res) => {
  const f = await prisma.storedFile.findUnique({ where: { id: req.params.id } });
  if (!f) throw notFound();
  const full = join(uploadDir, f.path);
  if (!full.startsWith(uploadDir)) throw notFound();
  const st = await stat(full).catch(() => null);
  if (!st) throw notFound();
  const inline = INLINE.test(f.mime) && !ACTIVE.test(f.mime);
  res.setHeader('Content-Type', inline ? f.mime : ACTIVE.test(f.mime) ? 'application/octet-stream' : f.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name)}`);
  // Range support so videos can be seeked
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, st.size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), st.size - 1) : st.size - 1;
    if (start >= st.size || start > end) return res.status(416).setHeader('Content-Range', `bytes */${st.size}`).end();
    res.status(206).setHeader('Content-Range', `bytes ${start}-${end}/${st.size}`);
    res.setHeader('Content-Length', String(end - start + 1));
    return createReadStream(full, { start, end }).pipe(res);
  }
  res.setHeader('Content-Length', String(st.size));
  createReadStream(full).pipe(res);
}));

uploadsRouter.delete('/:id', ah(async (req, res) => {
  const user = requirePerm(req, 'media:delete');
  const f = await prisma.storedFile.findUnique({ where: { id: req.params.id } });
  if (!f) throw notFound();
  if (f.createdById !== user.id && !can(user.role, 'settings:manage')) throw forbidden();
  await rm(join(uploadDir, f.path), { force: true });
  await prisma.storedFile.delete({ where: { id: f.id } });
  res.status(204).end();
}));

/* ================================================================ views */
export const viewsRouter = Router();
const seen = createLimiter(1, 30 * 60_000);

/** Count a page view (once per visitor and item every 30 min). */
viewsRouter.post('/', ah(async (req, res) => {
  const { kind, id } = z.object({ kind: z.enum(['article', 'news', 'event']), id: z.string().min(1).max(64) }).parse(req.body);
  if (env.nodeEnv !== 'test' && !seen(`${req.ip}|${kind}|${id}`).ok) return res.json({ counted: false });
  const day = new Date(new Date().toISOString().slice(0, 10));
  const delegate = { article: prisma.article, news: prisma.news, event: prisma.event }[kind] as unknown as { updateMany(a: unknown): Promise<{ count: number }> };
  const { count } = await delegate.updateMany({ where: { id }, data: { views: { increment: 1 } } });
  if (!count) throw notFound();
  await prisma.dailyView.upsert({ where: { day_kind_targetId: { day, kind, targetId: id } }, create: { day, kind, targetId: id, count: 1 }, update: { count: { increment: 1 } } });
  res.json({ counted: true });
}));

/* ================================================================ stats */
export const statsRouter = Router();
let pubCache: { at: number; value: Awaited<ReturnType<typeof publicStats>> } | null = null;

/** Site numbers (public, cached for 1 minute). */
statsRouter.get('/public', ah(async (_req, res) => {
  if (!pubCache || Date.now() - pubCache.at > 60_000 || env.nodeEnv === 'test') pubCache = { at: Date.now(), value: await publicStats() };
  res.json(pubCache.value);
}));

statsRouter.get('/dashboard', ah(async (req, res) => {
  requirePerm(req, 'dashboard:view');
  res.json(await dashboardStats());
}));
