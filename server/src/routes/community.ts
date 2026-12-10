import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { ah, HttpError, notFound } from '../lib/errors.js';
import { requireAuth, requirePerm, type AuthUser } from '../lib/auth.js';
import { canManage } from '../lib/permissions.js';
import { liveWhere } from '../lib/domain.js';
import { clean } from '../lib/serialize.js';
import { getSettings, invalidateSettings } from '../lib/settings.js';

/* ================================================================ notifications (the bell) */
export const notificationsRouter = Router();

notificationsRouter.get('/', ah(async (req, res) => {
  const user = requireAuth(req);
  const [items, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 30 }),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  res.json({ unread, items: items.map(clean) });
}));

/** Marks the given notifications (or all of them) as read. */
notificationsRouter.post('/read', ah(async (req, res) => {
  const user = requireAuth(req);
  const { ids } = z.object({ ids: z.array(z.string()).max(100).optional() }).parse(req.body ?? {});
  await prisma.notification.updateMany({ where: { userId: user.id, readAt: null, ...(ids && { id: { in: ids } }) }, data: { readAt: new Date() } });
  res.json({ unread: await prisma.notification.count({ where: { userId: user.id, readAt: null } }) });
}));

notificationsRouter.delete('/:id', ah(async (req, res) => {
  const user = requireAuth(req);
  await prisma.notification.deleteMany({ where: { id: req.params.id, userId: user.id } });
  res.status(204).end();
}));

/* ================================================================ ticker ("Agora" on the news page) */
export const tickerRouter = Router();
const tickerInput = z.object({
  text: z.string().trim().min(2, 'Escreva o texto.').max(200, 'Use até 200 caracteres.'),
  url: z.string().trim().max(500).refine((v) => !v || /^(https?:\/\/|\/)/.test(v), 'O link deve começar com https:// ou /').optional().nullable(),
  active: z.boolean().optional(),
  startsAt: z.coerce.date().optional().nullable(),
  endsAt: z.coerce.date().optional().nullable(),
});

/** Public: custom texts on air now, plus the latest news when that option is on. */
tickerRouter.get('/', ah(async (_req, res) => {
  const now = new Date();
  const [settings, items] = await Promise.all([
    getSettings(),
    prisma.tickerItem.findMany({
      where: { active: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gte: now } }] }] },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    }),
  ]);
  const showNews = settings?.tickerShowNews ?? true;
  const news = showNews
    ? await prisma.news.findMany({ where: liveWhere(now), orderBy: { publishedAt: 'desc' }, take: 6, select: { id: true, slug: true, title: true, publishedAt: true } })
    : [];
  res.json({ showNews, items: items.map((i) => ({ id: i.id, text: i.text, url: i.url ?? undefined })), news });
}));

/** Panel: every item, including scheduled and inactive ones. */
tickerRouter.get('/all', ah(async (req, res) => {
  requirePerm(req, 'ticker:manage');
  const [settings, items] = await Promise.all([getSettings(), prisma.tickerItem.findMany({ orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] })]);
  res.json({ showNews: settings?.tickerShowNews ?? true, items: items.map(clean) });
}));

tickerRouter.post('/', ah(async (req, res) => {
  requirePerm(req, 'ticker:manage');
  const input = tickerInput.parse(req.body);
  if (input.startsAt && input.endsAt && input.endsAt <= input.startsAt) throw new HttpError(400, 'O fim deve ser depois do início.');
  const last = await prisma.tickerItem.aggregate({ _max: { position: true } });
  res.status(201).json(clean(await prisma.tickerItem.create({ data: { ...input, url: input.url || null, position: (last._max.position ?? 0) + 1 } })));
}));

tickerRouter.put('/order', ah(async (req, res) => {
  requirePerm(req, 'ticker:manage');
  const { ids } = z.object({ ids: z.array(z.string()).max(200) }).parse(req.body);
  await prisma.$transaction(ids.map((id, position) => prisma.tickerItem.updateMany({ where: { id }, data: { position } })));
  res.json({ ok: true });
}));

tickerRouter.put('/options', ah(async (req, res) => {
  requirePerm(req, 'ticker:manage');
  const { showNews } = z.object({ showNews: z.boolean() }).parse(req.body);
  await prisma.settings.update({ where: { id: 'settings' }, data: { tickerShowNews: showNews } });
  invalidateSettings();
  res.json({ showNews });
}));

tickerRouter.patch('/:id', ah(async (req, res) => {
  requirePerm(req, 'ticker:manage');
  const input = tickerInput.partial().parse(req.body);
  const cur = await prisma.tickerItem.findUnique({ where: { id: req.params.id } });
  if (!cur) throw notFound();
  const startsAt = input.startsAt === undefined ? cur.startsAt : input.startsAt;
  const endsAt = input.endsAt === undefined ? cur.endsAt : input.endsAt;
  if (startsAt && endsAt && endsAt <= startsAt) throw new HttpError(400, 'O fim deve ser depois do início.');
  res.json(clean(await prisma.tickerItem.update({ where: { id: cur.id }, data: { ...input, ...(input.url !== undefined && { url: input.url || null }) } })));
}));

tickerRouter.delete('/:id', ah(async (req, res) => {
  requirePerm(req, 'ticker:manage');
  await prisma.tickerItem.deleteMany({ where: { id: req.params.id } });
  res.status(204).end();
}));

/* ================================================================ Ao Vivo */
export const liveRouter = Router();
const SOON_MS = 15 * 60_000; // the live page opens 15 min before the start

const liveSelect = {
  id: true, slug: true, title: true, summary: true, cover: true, type: true, modality: true, startsAt: true, endsAt: true,
  liveVisibility: true, organizer: true, speakers: true, streamUrl: true,
} as const;

/** Whether this person may watch the stream of a "registered only" live. */
export async function canWatch(event: { id: string; liveVisibility: string; createdById: string | null }, user?: AuthUser) {
  if (event.liveVisibility !== 'registered') return { ok: true, registered: false };
  if (!user) return { ok: false, registered: false, reason: 'login' as const };
  // whoever runs the room (team, editors, the event's speakers) always watches
  const full = await prisma.event.findUnique({ where: { id: event.id }, select: { createdById: true, speakers: true } });
  if (full && (await runsLive(user, full))) return { ok: true, registered: false };
  const reg = await prisma.registration.findFirst({ where: { eventId: event.id, status: 'confirmed', OR: [{ userId: user.id }, { email: user.email }] }, select: { id: true } });
  return reg ? { ok: true, registered: true } : { ok: false, registered: false, reason: 'registration' as const };
}

/**
 * Who runs the live room (opens the chat, releases the certificate): administrators,
 * editors, whoever created the event, and speakers whose profile is linked to their account.
 */
async function runsLive(user: AuthUser | undefined, event: { createdById: string | null; speakers: unknown }) {
  if (!user) return false;
  if (canManage(user, event) || user.role === 'editor') return true;
  const profileIds = (Array.isArray(event.speakers) ? event.speakers : [])
    .map((s) => (s && typeof s === 'object' ? (s as { profileId?: unknown }).profileId : undefined))
    .filter((x): x is string => typeof x === 'string');
  if (!profileIds.length) return false;
  return !!(await prisma.author.findFirst({ where: { id: { in: profileIds }, userId: user.id }, select: { id: true } }));
}

/** Open/close the chat and release/withdraw the certificate QR code, from the room. */
liveRouter.put('/:id/controls', ah(async (req, res) => {
  const user = requireAuth(req);
  const input = z.object({ chatOpen: z.boolean().optional(), certificateOpen: z.boolean().optional() }).parse(req.body);
  const event = await prisma.event.findFirst({ where: { OR: [{ id: req.params.id }, { slug: req.params.id }] } });
  if (!event || !event.streamUrl) throw notFound('Esta transmissão não existe.');
  if (!(await runsLive(user, event))) throw new HttpError(403, 'Só a organização e os palestrantes do evento controlam a sala.');
  if (input.certificateOpen && !(event.certificateEnabled && event.certificateCode)) throw new HttpError(400, 'Ative os certificados do evento no painel antes de liberar o QR Code.');
  const e = await prisma.event.update({
    where: { id: event.id },
    data: { ...(input.chatOpen !== undefined && { liveChatOpen: input.chatOpen }), ...(input.certificateOpen !== undefined && { liveCertificateOpen: input.certificateOpen }) },
  });
  res.json({ chatOpen: e.liveChatOpen, certificateOpen: e.liveCertificateOpen });
}));

/** Lives on air now and the next ones (7 days); the stream link is never listed here. */
liveRouter.get('/', ah(async (_req, res) => {
  const now = Date.now();
  const rows = await prisma.event.findMany({
    where: { streamUrl: { not: null }, endsAt: { gte: new Date(now) }, startsAt: { lte: new Date(now + 7 * 86_400_000) } },
    orderBy: { startsAt: 'asc' },
    select: liveSelect,
  });
  const out = rows.filter((e) => e.streamUrl).map(({ streamUrl: _s, ...e }) => ({ ...e, onAir: e.startsAt.getTime() - SOON_MS <= now && now <= e.endsAt.getTime() }));
  res.json({ now: out.filter((e) => e.onAir), upcoming: out.filter((e) => !e.onAir) });
}));

/** Live room: stream link and certificate code, only for who may see them. */
liveRouter.get('/:id', ah(async (req, res) => {
  const event = await prisma.event.findFirst({ where: { OR: [{ id: req.params.id }, { slug: req.params.id }] } });
  if (!event || !event.streamUrl) throw notFound('Esta transmissão não existe.');
  const now = Date.now();
  const onAir = event.startsAt.getTime() - SOON_MS <= now && now <= event.endsAt.getTime();
  const access = await canWatch(event, req.user);
  const manager = await runsLive(req.user, event);
  // the certificate code is shown during the live only when the organizers release it
  const certificateOpen = event.certificateEnabled && event.liveCertificateOpen && !!event.certificateCode;
  const showCode = certificateOpen && (manager || access.registered || (event.liveVisibility === 'public' && !!req.user && !!(await prisma.registration.findFirst({ where: { eventId: event.id, status: 'confirmed', OR: [{ userId: req.user.id }, { email: req.user.email }] }, select: { id: true } }))));
  res.json({
    id: event.id,
    slug: event.slug,
    onAir,
    ended: now > event.endsAt.getTime(),
    visibility: event.liveVisibility,
    canWatch: access.ok,
    reason: access.ok ? undefined : access.reason,
    streamUrl: access.ok ? event.streamUrl : undefined,
    certificate: certificateOpen ? (showCode ? { open: true, code: event.certificateCode } : { open: true }) : { open: false },
    certificateEnabled: event.certificateEnabled && !!event.certificateCode,
    chatOpen: event.liveChatOpen,
    /** this person runs the room: chat and certificate switches */
    canRun: manager,
  });
}));
