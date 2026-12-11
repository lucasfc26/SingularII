import { z } from 'zod';
import { prisma } from '../db.js';
import { resource } from '../lib/resource.js';
import { forbidden, HttpError } from '../lib/errors.js';
import { can, canManage, isAdmin, isStaff } from '../lib/permissions.js';
import { liveWhere } from '../lib/domain.js';
import type { AuthUser } from '../lib/auth.js';

/**
 * Articles/news visibility: everyone sees live items; staff also see their
 * own drafts; admins see everything.
 */
const contentVisibility = (user?: AuthUser) => {
  if (user && isAdmin(user.role)) return undefined;
  if (user && isStaff(user.role)) return { OR: [...liveWhere().OR, { createdById: user.id }] };
  return liveWhere();
};

/** Publishing requires content:publish; carousel flags are admin-only. */
function publishGuard(kind: 'article' | 'news') {
  return (data: Record<string, unknown>, { user, existing }: { user: AuthUser; existing?: Record<string, unknown> }) => {
    const goingLive = data.status && data.status !== 'draft' && data.status !== existing?.status;
    if (goingLive && !can(user.role, 'content:publish')) throw forbidden('Seu papel não pode publicar — salve como rascunho para revisão.');
    if (kind === 'article') {
      const changesCarousel = ('featured' in data && data.featured !== (existing?.featured ?? false)) || ('featuredOrder' in data && data.featuredOrder !== (existing?.featuredOrder ?? null));
      if (changesCarousel && !can(user.role, 'home:manage')) {
        delete data.featured;
        delete data.featuredOrder;
      }
      data.updatedAt = new Date();
    } else if ('highlight' in data && data.highlight !== existing?.highlight && !can(user.role, 'content:publish')) {
      delete data.highlight;
    }
  };
}

export const articlesRouter = resource({
  model: 'Article',
  delegate: prisma.article as never,
  visibleWhere: contentVisibility,
  orderBy: { publishedAt: 'desc' },
  perms: { create: 'content:create', update: 'content:edit', remove: 'content:delete' },
  owned: true,
  protect: ['views'],
  beforeWrite: publishGuard('article'),
});

export const newsRouter = resource({
  model: 'News',
  delegate: prisma.news as never,
  visibleWhere: contentVisibility,
  orderBy: { publishedAt: 'desc' },
  perms: { create: 'content:create', update: 'content:edit', remove: 'content:delete' },
  owned: true,
  protect: ['views'],
  beforeWrite: publishGuard('news'),
});

export const eventsRouter = resource({
  model: 'Event',
  delegate: prisma.event as never,
  orderBy: { startsAt: 'asc' },
  perms: { create: 'events:manage', update: 'events:manage', remove: 'events:delete' },
  owned: true,
  // certificate code and counters are managed by dedicated endpoints
  protect: ['certificateCode', 'registeredCount', 'views', 'liveCheckinOpenedAt'],
  beforeWrite: async (data, { existing }) => {
    // opening the check-in starts a new round: one check-in per person per opening
    if (data.liveCheckinOpen === true && !existing?.liveCheckinOpen) data.liveCheckinOpenedAt = new Date();
    if (typeof data.workloadHours === 'number' && (data.workloadHours < 0 || data.workloadHours > 1000)) throw new HttpError(400, 'Carga horária inválida.');
    if ('speakers' in data) await linkSpeakers(data);
    if ('committee' in data) await linkCommittee(data);
    if ('updates' in data) data.updates = checkUpdates(data.updates);
    if ('schedule' in data) data.schedule = checkSchedule(data.schedule);
    for (const k of ['summaryBlocks', 'descriptionBlocks'] as const) if (k in data) data[k] = checkBlocks(data[k]);
    if ('liveAttendancePercent' in data && data.liveAttendancePercent != null) {
      const pct = Number(data.liveAttendancePercent);
      if (!Number.isInteger(pct) || pct < 1 || pct > 100) throw new HttpError(400, 'O percentual de presença deve ser um número inteiro de 1 a 100.');
      data.liveAttendancePercent = pct;
    }
  },
  // the claim code is only visible to who manages the event
  // who doesn't manage the event never gets the claim code, and the stream link of a
  // "registered only" live comes from /live/:id after checking the registration
  present: (row, user) => {
    if (canManage(user, row as { createdById?: string | null })) return row;
    const r = row as { liveVisibility?: string; streamUrl?: string | null };
    return { ...row, certificateCode: null, ...(r.liveVisibility === 'registered' && { streamUrl: null, streamPrivate: true }) };
  },
});

export const mediaRouter = resource({
  model: 'Media',
  delegate: prisma.media as never,
  orderBy: { createdAt: 'desc' },
  perms: { create: 'media:upload', update: 'media:upload', remove: 'media:delete' },
  owned: true,
});

export const supportersRouter = resource({
  model: 'Supporter',
  delegate: prisma.supporter as never,
  orderBy: { name: 'asc' },
  perms: { create: 'events:manage', update: 'events:manage', remove: 'events:manage' },
  afterRemove: async (row) => {
    const id = row.id as string;
    const evs = await prisma.event.findMany({ where: { OR: [{ organizers: { has: id } }, { supporters: { has: id } }] } });
    for (const e of evs) {
      await prisma.event.update({ where: { id: e.id }, data: { organizers: e.organizers.filter((x) => x !== id), supporters: e.supporters.filter((x) => x !== id) } });
    }
  },
});

export const categoriesRouter = resource({
  model: 'Category',
  delegate: prisma.category as never,
  orderBy: { name: 'asc' },
  perms: { create: 'taxonomy:manage', update: 'taxonomy:manage', remove: 'taxonomy:manage' },
});

/** Every speaker is a platform account (Usuários); name/role/affiliation are copied from it. */
async function linkSpeakers(data: Record<string, unknown>) {
  const speakers = (Array.isArray(data.speakers) ? data.speakers : []) as Record<string, unknown>[];
  const missing = speakers.filter((s) => !s.profileId);
  if (missing.length) throw new HttpError(400, 'Cada palestrante precisa de um perfil. Escolha um usuário palestrante ou crie o perfil.');
  const ids = [...new Set(speakers.map((s) => String(s.profileId)))];
  const profiles = await prisma.user.findMany({ where: { id: { in: ids } } });
  if (profiles.length !== ids.length) throw new HttpError(400, 'Perfil de palestrante não encontrado.');
  const byId = new Map(profiles.map((p) => [p.id, p]));
  data.speakers = speakers.map((s) => {
    const p = byId.get(String(s.profileId))!;
    return { ...s, id: s.id ?? p.id, profileId: p.id, name: p.name, role: s.role || p.position || '', affiliation: s.affiliation || p.affiliation || '', hue: p.hue };
  });
}

const COMMITTEE_ROLES = ['coordinator', 'vice', 'member'] as const;

/** Organizing committee: platform accounts; one coordinator and one vice at most. Names come from the account. */
async function linkCommittee(data: Record<string, unknown>) {
  if (data.committee == null) return;
  const parsed = z.array(z.object({ id: z.string().min(1).max(80).optional(), userId: z.string().min(1), role: z.enum(COMMITTEE_ROLES) })).max(60).safeParse(data.committee);
  if (!parsed.success) throw new HttpError(400, 'Comissão organizadora inválida.');
  const members = parsed.data;
  if (members.filter((m) => m.role === 'coordinator').length > 1) throw new HttpError(400, 'A comissão tem um só coordenador.');
  if (members.filter((m) => m.role === 'vice').length > 1) throw new HttpError(400, 'A comissão tem um só vice-coordenador.');
  const ids = [...new Set(members.map((m) => m.userId))];
  if (ids.length !== members.length) throw new HttpError(400, 'Cada pessoa aparece uma vez só na comissão.');
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  if (users.length !== ids.length) throw new HttpError(400, 'Conta da comissão organizadora não encontrada.');
  const byId = new Map(users.map((u) => [u.id, u]));
  data.committee = members.map((m) => ({ id: m.id ?? `cm-${m.userId}`, userId: m.userId, role: m.role, name: byId.get(m.userId)!.name }));
}

const httpUrl = z.string().trim().max(500).refine((u) => /^(https?:\/\/|\/)/i.test(u), 'O link deve começar com https:// ou /');

/** News and links posted inside the event. */
const BLOCK_TYPES = new Set(['heading', 'paragraph', 'list', 'quote', 'image', 'video', 'formula', 'chart', 'callout']);
/** Event descriptions written in the block editor: known block types, bounded size (HTML is sanitized when shown). */
function checkBlocks(v: unknown) {
  if (v == null) return null;
  if (!Array.isArray(v) || v.length > 200) throw new HttpError(400, 'Descrição inválida.');
  for (const b of v) {
    if (!b || typeof b !== 'object' || typeof (b as { id?: unknown }).id !== 'string' || !BLOCK_TYPES.has(String((b as { type?: unknown }).type))) throw new HttpError(400, 'Descrição com bloco inválido.');
  }
  if (JSON.stringify(v).length > 2_000_000) throw new HttpError(413, 'A descrição ficou grande demais. Use imagens por link ou menores.');
  return v.length ? v : null;
}

function checkUpdates(v: unknown) {
  if (v == null) return v;
  const parsed = z.array(z.object({
    id: z.string().min(1).max(80),
    title: z.string().trim().min(2, 'Dê um título a cada aviso.').max(160, 'Use até 160 caracteres no título do aviso.'),
    body: z.string().trim().max(4000).optional(),
    url: z.union([httpUrl, z.literal('')]).optional(),
    linkLabel: z.string().trim().max(80).optional(),
    createdAt: z.string().datetime({ offset: true }),
  })).max(100).safeParse(v);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Avisos inválidos.');
  return parsed.data.map((u) => ({ ...u, url: u.url || undefined }));
}

/** Program items: optional day (YYYY-MM-DD) and description. */
function checkSchedule(v: unknown) {
  if (!Array.isArray(v)) return v;
  for (const s of v as Record<string, unknown>[]) {
    if (s.date != null && s.date !== '' && !(typeof s.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.date))) throw new HttpError(400, 'Data inválida na programação.');
    if (typeof s.description === 'string' && s.description.length > 4000) throw new HttpError(400, 'Use até 4000 caracteres na descrição de cada atividade.');
  }
  return v;
}

export const slugify = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
