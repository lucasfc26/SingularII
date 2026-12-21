import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { ah, HttpError, notFound } from '../lib/errors.js';
import { requireAuth, requirePerm, type AuthUser } from '../lib/auth.js';
import type { Event } from '@prisma/client';
import { createLimiter } from '../lib/rateLimit.js';
import { eventSeconds, heartbeatDelta, liveWhere, newRegistrationCode, requiredWatchSeconds } from '../lib/domain.js';
import { isEventTeam } from '../lib/eventTeam.js';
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
  // whoever runs the room (team, committee, the event's speakers) always watches
  const full = await prisma.event.findUnique({ where: { id: event.id }, select: { createdById: true, speakers: true, committee: true } });
  if (full && (await isEventTeam(user, full))) return { ok: true, registered: false };
  const reg = await prisma.registration.findFirst({ where: { eventId: event.id, status: 'confirmed', OR: [{ userId: user.id }, { email: user.email }] }, select: { id: true } });
  return reg ? { ok: true, registered: true } : { ok: false, registered: false, reason: 'registration' as const };
}

const findLive = async (idOrSlug: string) => {
  const event = await prisma.event.findFirst({ where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] } });
  if (!event || !event.streamUrl) throw notFound('Esta transmissão não existe.');
  return event;
};
const mineWhere = (user: AuthUser) => ({ OR: [{ userId: user.id }, { email: user.email }] });

/**
 * Confirms the attendance of someone who watched online (enough time or a check-in).
 * Only confirmed registrations get it — unless the organizers turned on the automatic
 * registration, which then creates (or confirms) the registration. Returns whether it did.
 */
async function markAttended(event: Event, user: AuthUser) {
  const reg = await prisma.registration.findFirst({ where: { eventId: event.id, status: { not: 'cancelled' }, ...mineWhere(user) } });
  if (reg?.status === 'confirmed' && reg.attended) return true;
  if (reg?.status !== 'confirmed' && !event.liveAutoRegister) return false;
  await prisma.$transaction(async (tx) => {
    if (reg) await tx.registration.update({ where: { id: reg.id }, data: { attended: true, status: 'confirmed' } });
    else await tx.registration.create({ data: { eventId: event.id, userId: user.id, name: user.name, email: user.email.toLowerCase(), status: 'confirmed', attended: true, code: newRegistrationCode() } });
    if (reg?.status !== 'confirmed') await tx.event.update({ where: { id: event.id }, data: { registeredCount: { increment: 1 } } });
  });
  return true;
}

const checkinList = (v: unknown) => (Array.isArray(v) ? v : []) as { at: string; round?: string; itemId?: string; label?: string }[];

/** What the signed-in person sees about their own online attendance. */
async function myAttendance(event: Event, user: AuthUser) {
  const [watch, reg] = await Promise.all([
    prisma.liveWatch.findUnique({ where: { eventId_userId: { eventId: event.id, userId: user.id } } }),
    prisma.registration.findFirst({ where: { eventId: event.id, status: 'confirmed', ...mineWhere(user) }, select: { attended: true } }),
  ]);
  const checkins = checkinList(watch?.checkins);
  const round = event.liveCheckinOpenedAt?.toISOString();
  return {
    seconds: watch?.seconds ?? 0,
    checkins,
    attended: !!reg?.attended,
    registered: !!reg,
    /** attendance can count for this person: registered, or automatic registration on */
    canConfirm: !!reg || event.liveAutoRegister,
    /** already checked in since the organizers last opened the check-in */
    checkedIn: !!round && checkins.some((c) => c.round === round),
  };
}

/** Open/close the chat and the check-in, release/withdraw the certificate QR code, from the room. */
liveRouter.put('/:id/controls', ah(async (req, res) => {
  const user = requireAuth(req);
  const input = z.object({ chatOpen: z.boolean().optional(), certificateOpen: z.boolean().optional(), checkinOpen: z.boolean().optional(), autoRegister: z.boolean().optional() }).parse(req.body);
  const event = await findLive(req.params.id!);
  if (!(await isEventTeam(user, event))) throw new HttpError(403, 'Só a organização e os palestrantes do evento controlam a sala.');
  if (input.certificateOpen && !(event.certificateEnabled && event.certificateCode)) throw new HttpError(400, 'Ative os certificados do evento no painel antes de liberar o QR Code.');
  const e = await prisma.event.update({
    where: { id: event.id },
    data: {
      ...(input.chatOpen !== undefined && { liveChatOpen: input.chatOpen }),
      ...(input.certificateOpen !== undefined && { liveCertificateOpen: input.certificateOpen }),
      ...(input.checkinOpen !== undefined && { liveCheckinOpen: input.checkinOpen }),
      // each opening is a new round: one check-in per person per round
      ...(input.checkinOpen && !event.liveCheckinOpen && { liveCheckinOpenedAt: new Date() }),
      ...(input.autoRegister !== undefined && { liveAutoRegister: input.autoRegister }),
    },
  });
  res.json({ chatOpen: e.liveChatOpen, certificateOpen: e.liveCertificateOpen, checkinOpen: e.liveCheckinOpen, autoRegister: e.liveAutoRegister });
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
  const event = await findLive(req.params.id!);
  const now = Date.now();
  const onAir = event.startsAt.getTime() - SOON_MS <= now && now <= event.endsAt.getTime();
  const access = await canWatch(event, req.user);
  const manager = await isEventTeam(req.user, event);
  // the certificate code is shown during the live only when the organizers release it
  const certificateOpen = event.certificateEnabled && event.liveCertificateOpen && !!event.certificateCode;
  const showCode = certificateOpen && (manager || access.registered || (event.liveVisibility === 'public' && !!req.user && !!(await prisma.registration.findFirst({ where: { eventId: event.id, status: 'confirmed', ...mineWhere(req.user) }, select: { id: true } }))));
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
    checkinOpen: event.liveCheckinOpen,
    autoRegister: event.liveAutoRegister,
    attendancePercent: event.liveAttendancePercent ?? undefined,
    requiredSeconds: requiredWatchSeconds(event) ?? undefined,
    me: req.user && access.ok ? await myAttendance(event, req.user) : undefined,
    /** this person runs the room: chat, check-in and certificate switches */
    canRun: manager,
  });
}));

const heartbeatLimit = createLimiter(20, 60_000);

/**
 * Heartbeat of the room (every 30 s while the page is open): adds the time since the
 * previous one while the event is on air, measured with the server's clock and capped,
 * and confirms attendance once the share set by the organizers is reached.
 * The client never sends a time: it can only say "I am still here".
 */
liveRouter.post('/:id/heartbeat', ah(async (req, res) => {
  const user = requireAuth(req);
  if (!heartbeatLimit(`${user.id}|${req.params.id}`).ok) throw new HttpError(429, 'Muitas atualizações seguidas.');
  const event = await findLive(req.params.id!);
  const access = await canWatch(event, user);
  if (!access.ok) throw new HttpError(403, 'Esta transmissão é só para inscritos.', 'LIVE_PRIVATE');
  const now = new Date();
  const onAir = event.startsAt <= now && now <= event.endsAt;
  const total = eventSeconds(event);
  if (onAir) {
    const prev = await prisma.liveWatch.findUnique({ where: { eventId_userId: { eventId: event.id, userId: user.id } } });
    if (prev) {
      const seconds = Math.min(total, prev.seconds + heartbeatDelta(prev.lastSeenAt, now));
      // only if no other tab counted this stretch in the meantime (never counts the same time twice)
      await prisma.liveWatch.updateMany({ where: { id: prev.id, lastSeenAt: prev.lastSeenAt }, data: { seconds, lastSeenAt: now } });
    } else {
      // first heartbeat: starts the clock (two tabs racing land on the same row)
      await prisma.liveWatch.upsert({ where: { eventId_userId: { eventId: event.id, userId: user.id } }, create: { eventId: event.id, userId: user.id, lastSeenAt: now, firstSeenAt: now }, update: { lastSeenAt: now } });
    }
    const required = requiredWatchSeconds(event);
    const watch = await prisma.liveWatch.findUniqueOrThrow({ where: { eventId_userId: { eventId: event.id, userId: user.id } }, select: { seconds: true } });
    if (required !== null && watch.seconds >= required) await markAttended(event, user);
  }
  res.json({ onAir, ...(await myAttendance(event, user)) });
}));

/**
 * "Confirmar presença": open by the organizers during a part of the event. It confirms the
 * attendance without the watched time, so only confirmed registrations may use it — even
 * with the automatic registration on (that one only covers the attendance by time).
 */
liveRouter.post('/:id/checkin', ah(async (req, res) => {
  const user = requireAuth(req);
  const { itemId } = z.object({ itemId: z.string().max(80).optional() }).parse(req.body ?? {});
  const event = await findLive(req.params.id!);
  const access = await canWatch(event, user);
  if (!access.ok) throw new HttpError(403, 'Esta transmissão é só para inscritos.', 'LIVE_PRIVATE');
  const now = Date.now();
  if (!event.liveCheckinOpen || !event.liveCheckinOpenedAt) throw new HttpError(409, 'A confirmação de presença não está aberta agora.', 'CHECKIN_CLOSED');
  if (now < event.startsAt.getTime() - SOON_MS || now > event.endsAt.getTime()) throw new HttpError(409, 'A confirmação de presença só vale durante o evento.', 'CHECKIN_CLOSED');
  const mine = await prisma.registration.findFirst({ where: { eventId: event.id, status: 'confirmed', ...mineWhere(user) }, select: { id: true } });
  if (!mine) throw new HttpError(403, 'Só quem tem inscrição confirmada no evento registra presença pelo botão.', 'REGISTRATION_REQUIRED');
  const item = (Array.isArray(event.schedule) ? (event.schedule as { id?: string; title?: string }[]) : []).find((s) => s.id === itemId);
  const round = event.liveCheckinOpenedAt.toISOString();
  const key = { eventId_userId: { eventId: event.id, userId: user.id } };
  const prev = await prisma.liveWatch.findUnique({ where: key });
  const checkins = checkinList(prev?.checkins);
  // one check-in per person each time the organizers open it (a part of the event)
  if (!checkins.some((c) => c.round === round)) {
    checkins.push({ at: new Date(now).toISOString(), round, ...(item?.id && { itemId: item.id, label: item.title }) });
    await prisma.liveWatch.upsert({ where: key, create: { eventId: event.id, userId: user.id, checkins }, update: { checkins } });
  }
  await markAttended(event, user);
  res.json(await myAttendance(event, user));
}));

/** Organizers: who watched online, for how long, and their check-ins. */
liveRouter.get('/:id/attendance', ah(async (req, res) => {
  const user = requireAuth(req);
  const event = await prisma.event.findFirst({ where: { OR: [{ id: req.params.id }, { slug: req.params.id }] } });
  if (!event) throw notFound('Evento não encontrado.');
  if (!(await isEventTeam(user, event))) throw new HttpError(403, 'Só a organização do evento vê a participação online.');
  const rows = await prisma.liveWatch.findMany({ where: { eventId: event.id }, include: { user: { select: { id: true, name: true, email: true, hue: true, avatar: true } } }, orderBy: { seconds: 'desc' } });
  const regs = await prisma.registration.findMany({ where: { eventId: event.id, status: 'confirmed' }, select: { userId: true, email: true, attended: true } });
  res.json({
    totalSeconds: eventSeconds(event),
    requiredSeconds: requiredWatchSeconds(event) ?? undefined,
    percent: event.liveAttendancePercent ?? undefined,
    rows: rows.map((r) => ({
      userId: r.userId,
      name: r.user.name,
      email: r.user.email,
      hue: r.user.hue,
      avatar: r.user.avatar ?? undefined,
      seconds: r.seconds,
      firstSeenAt: r.firstSeenAt,
      lastSeenAt: r.lastSeenAt,
      checkins: checkinList(r.checkins),
      attended: regs.some((g) => (g.userId === r.userId || g.email === r.user.email) && g.attended),
    })),
  });
}));
