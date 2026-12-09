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
  protect: ['certificateCode', 'registeredCount'],
  beforeWrite: (data) => {
    if (typeof data.workloadHours === 'number' && (data.workloadHours < 0 || data.workloadHours > 1000)) throw new HttpError(400, 'Carga horária inválida.');
  },
  // the claim code is only visible to who manages the event
  present: (row, user) => (canManage(user, row as { createdById?: string | null }) ? row : { ...row, certificateCode: null }),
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

export const authorsRouter = resource({
  model: 'Author',
  delegate: prisma.author as never,
  orderBy: { name: 'asc' },
  perms: { create: 'taxonomy:manage', update: 'taxonomy:manage', remove: 'taxonomy:manage' },
});
