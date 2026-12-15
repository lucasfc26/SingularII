import type {
  Article, Category, EventItem, EventStatus, ListParams, MediaItem, NewsItem,
  Paginated, PlatformSettings, Registration, Subscriber, User, Supporter, Attachment, MediaSource, Block,
  Topic, Level, Certificate, Author, Role, StoredComment, NewsletterCampaign, StoredReaction, AppNotification, TickerItem, StoredLiveWatch, CommitteePerson, PublicPerson, PersonRef,
  Opportunity, OpportunityApplication, Course, CourseEnrollment, ExamAttempt,
} from '@/types';
import { opportunities as opportunitySeed } from '@/data/opportunities';
import { courses as courseSeed } from '@/data/courses';
import { authors as authorSeed } from '@/data/authors';
import { hashSecret, numericCode, temporaryPassword, type MailPreview } from './secrets';
import { assertPasswordRules, normalizeEmail } from './rules';
import { supporters as supporterSeed } from '@/data/supporters';
import { fileFamily } from '@/utils/files';
import { demoTag, hasRealEmail, personHandle } from '@/utils/people';
import { articles as articleSeed, news as newsSeed, events as eventSeed } from '@/data/seed';
import { levels as levelSeed } from '@/data/levels';
import { media as mediaSeed } from '@/data/media';
import { users as userSeed, registrations as regSeed, DEMO_PASSWORD } from '@/data/users';
import { categories as categorySeed, topics as topicSeed } from '@/data/taxonomy';
import { createCollection, emitChange } from './store';
import { matches, paginate, byDate } from './query';
import { ApiError, API_MODE, delay, request, tokenStore } from './http';
import { canManageItem, isAdminRole, session } from './session';
import { buildCertificate, certificateBlocker, newCertificateCode, newVerificationCode } from '@/utils/certificates';
import { sortTopics } from '@/utils/topicLayout';
import { sectionEnabled, type SiteSection } from '@/utils/sections';
import { uid } from '@/utils/format';

/* ---------------- Collections ---------------- */
/** Demo authors/speakers become accounts without a password, marked Autor/Palestrante (same as the API seed). */
function authorAccounts(): User[] {
  const writers = new Set([...articleSeed, ...newsSeed].map((x) => x.authorId));
  const talkers = new Set(eventSeed.flatMap((e) => e.speakers.map((s) => s.profileId)));
  const since = new Date(Date.now() - 500 * 86_400_000).toISOString();
  return authorSeed.map((a) => ({
    id: a.id, name: a.name, email: `perfil-${a.slug}@sem-conta.invalid`, role: 'leitor', status: 'active', createdAt: since, lastSeenAt: since,
    interests: [], newsletter: false, hue: a.hue, avatar: a.avatar, bio: a.bio, position: a.role, affiliation: a.affiliation, links: a.links ?? [],
    slug: a.slug, isAuthor: writers.has(a.id) || !talkers.has(a.id), isSpeaker: talkers.has(a.id), profileOnly: true,
  }));
}
export const db = {
  articles: createCollection<Article>('articles', articleSeed),
  news: createCollection<NewsItem>('news', newsSeed),
  events: createCollection<EventItem>('events', eventSeed),
  media: createCollection<MediaItem>('media', mediaSeed),
  users: createCollection<User>('users', [...userSeed, ...authorAccounts()]),
  registrations: createCollection<Registration>('registrations', regSeed),
  categories: createCollection<Category>('categories', categorySeed),
  subscribers: createCollection<Subscriber>('subscribers', []),
  supporters: createCollection<Supporter>('supporters', supporterSeed),
  topics: createCollection<Topic>('topics', topicSeed),
  levels: createCollection<Level>('levels', levelSeed),
  certificates: createCollection<Certificate>('certificates', []),
  /** Demo mode only: salted password hashes and one-time e-mail secrets. */
  credentials: createCollection<{ id: string; salt: string; hash: string }>('credentials', []),
  authTokens: createCollection<DemoToken>('authTokens', []),
  /** Demo mode only — in API mode these go through dedicated endpoints (services/platform.ts). */
  comments: createCollection<StoredComment>('comments', []),
  reactions: createCollection<StoredReaction>('reactions', []),
  notifications: createCollection<AppNotification>('notifications', []),
  liveWatches: createCollection<StoredLiveWatch>('liveWatches', []),
  ticker: createCollection<TickerItem>('ticker', []),
  /** Demo mode only — in API mode Vagas go through services/opportunities.ts. */
  opportunities: createCollection<Opportunity>('opportunities', opportunitySeed),
  opportunityApplications: createCollection<OpportunityApplication>('opportunityApplications', []),
  /** Demo mode only — in API mode Cursos go through services/courses.ts. */
  courses: createCollection<Course>('courses', courseSeed),
  courseEnrollments: createCollection<CourseEnrollment>('courseEnrollments', []),
  courseAttempts: createCollection<ExamAttempt>('courseAttempts', []),
  campaigns: createCollection<NewsletterCampaign>('campaigns', []),
  roleFeatures: createCollection<{ id: Role; features: string[] }>('roleFeatures', []),
  dailyViews: createCollection<{ id: string; day: string; kind: string; targetId: string; count: number }>('dailyViews', []),
  settings: createCollection<PlatformSettings>('settings', [
    {
      id: 'settings', name: 'SingularII', tagline: 'Observatório digital de divulgação científica',
      contactEmail: 'contato@singularii.ciencia', editorialEmail: 'pautas@singularii.ciencia', eventsEmail: 'eventos@singularii.ciencia',
      pressEmail: 'contato@singularii.ciencia', privacyEmail: 'privacidade@singularii.ciencia', maintenanceMessage: '',
      defaultTheme: 'dark', registrationsEnabled: true,
      newsletterEnabled: true, commentsEnabled: false, maintenanceMode: false,
    },
  ]),
};

const isLive = (x: { status: string; publishedAt: string }) =>
  x.status === 'published' || (x.status === 'scheduled' && new Date(x.publishedAt) <= new Date());

/** Which main pages are on (Configurações → Páginas do site); all on if the settings can't be read. */
async function sectionsOn(): Promise<(s: SiteSection) => boolean> {
  try {
    const s = await db.settings.get('settings');
    return (k) => sectionEnabled(s, k);
  } catch {
    return () => true;
  }
}

/** Stamp the author account on new content (the API does the same server-side). */
const stamp = <T extends { createdById?: string }>(item: T): T => ({ ...item, createdById: session.get().userId ?? item.createdById });

/** Demo-mode guard mirroring the backend's ownership rule. */
async function assertCanManage<T extends { createdById?: string }>(get: () => Promise<T>) {
  if (API_MODE) return;
  const item = await get();
  if (!canManageItem(item)) throw new ApiError('Você só pode alterar conteúdos criados por você.', 403);
}

/** Filters shared by articles/news/events: difficulty level and author account. */
type OwnerParams = { level?: string; createdById?: string };
const ownerFilter = <T extends { levels?: string[]; createdById?: string }>(items: T[], p: OwnerParams) =>
  items.filter((x) => (!p.level || x.levels?.includes(p.level)) && (!p.createdById || x.createdById === p.createdById));

/* ---------------- Articles ---------------- */
export const articlesService = {
  async list(params: ListParams & OwnerParams & { featured?: boolean; seriesId?: string } = {}): Promise<Paginated<Article>> {
    const all = await db.articles.list();
    let items = ownerFilter(all, params).filter((a) => (params.status === 'all' ? true : params.status ? a.status === params.status : isLive(a)));
    if (params.categoryId) items = items.filter((a) => a.categoryId === params.categoryId);
    if (params.topic) items = items.filter((a) => a.topics.includes(params.topic!));
    if (params.tag) items = items.filter((a) => a.tags.includes(params.tag!));
    if (params.featured) items = items.filter((a) => a.featured);
    if (params.seriesId) items = items.filter((a) => a.series?.id === params.seriesId);
    items = items.filter((a) => matches(params.q, a.title, a.excerpt, a.tags));
    items.sort(params.sort === 'popular' ? (a, b) => b.views - a.views : byDate((a) => a.publishedAt, params.sort === 'oldest' ? 'oldest' : 'recent'));
    return paginate(items, params.page, params.pageSize ?? 100);
  },
  getBySlug: (slug: string) => db.articles.find((a) => a.slug === slug),
  get: (id: string) => db.articles.get(id),
  async related(article: Article, limit = 3) {
    const all = (await db.articles.list()).filter((a) => a.id !== article.id && isLive(a));
    const score = (a: Article) => a.topics.filter((t) => article.topics.includes(t)).length * 2 + (a.categoryId === article.categoryId ? 1 : 0);
    return all.sort((a, b) => score(b) - score(a)).slice(0, limit);
  },
  async tags() {
    const all = await db.articles.list();
    return [...new Set(all.flatMap((a) => a.tags))].sort();
  },
  /** Articles shown in the home carousel, in the order chosen by the admin. */
  async carousel() {
    const all = (await db.articles.list()).filter((a) => a.featured && isLive(a));
    return all.sort((a, b) => (a.featuredOrder ?? 1e9) - (b.featuredOrder ?? 1e9) || +new Date(b.publishedAt) - +new Date(a.publishedAt));
  },
  /** Replace the carousel selection (admin only): ids in display order. */
  async setCarousel(ids: string[]) {
    if (API_MODE) {
      await request('/home/carousel', { method: 'PUT', body: { articleIds: ids } });
      emitChange('articles');
      return;
    }
    if (!isAdminRole(session.get().role)) throw new ApiError('Apenas administradores definem o carrossel.', 403);
    const all = await db.articles.list();
    await db.articles.replaceAll(all.map((a) => {
      const i = ids.indexOf(a.id);
      return { ...a, featured: i >= 0, featuredOrder: i >= 0 ? i : undefined };
    }));
  },
  create: (a: Article) => db.articles.create(stamp(a)),
  async update(id: string, patch: Partial<Article>) {
    await assertCanManage(() => db.articles.get(id));
    return db.articles.update(id, { ...patch, updatedAt: new Date().toISOString() });
  },
  async remove(id: string) {
    await assertCanManage(() => db.articles.get(id));
    return db.articles.remove(id);
  },
};

/* ---------------- News ---------------- */
export const newsService = {
  async list(params: ListParams & OwnerParams = {}): Promise<Paginated<NewsItem>> {
    const all = await db.news.list();
    let items = ownerFilter(all, params).filter((n) => (params.status === 'all' ? true : params.status ? n.status === params.status : isLive(n)));
    if (params.categoryId) items = items.filter((n) => n.categoryId === params.categoryId);
    if (params.topic) items = items.filter((n) => n.topics.includes(params.topic!));
    items = items.filter((n) => matches(params.q, n.title, n.excerpt, n.source.name));
    items.sort(params.sort === 'popular' ? (a, b) => b.views - a.views : byDate((n) => n.publishedAt, params.sort === 'oldest' ? 'oldest' : 'recent'));
    return paginate(items, params.page, params.pageSize ?? 100);
  },
  getBySlug: (slug: string) => db.news.find((n) => n.slug === slug),
  get: (id: string) => db.news.get(id),
  async related(item: NewsItem, limit = 3) {
    const all = (await db.news.list()).filter((n) => n.id !== item.id && isLive(n));
    return all.sort((a, b) => Number(b.categoryId === item.categoryId) - Number(a.categoryId === item.categoryId)).slice(0, limit);
  },
  create: (n: NewsItem) => db.news.create(stamp(n)),
  async update(id: string, patch: Partial<NewsItem>) {
    await assertCanManage(() => db.news.get(id));
    return db.news.update(id, patch);
  },
  async remove(id: string) {
    await assertCanManage(() => db.news.get(id));
    return db.news.remove(id);
  },
};

/* ---------------- Events ---------------- */
export function eventStatus(e: EventItem, now = new Date()): EventStatus {
  if (new Date(e.endsAt) < now) return 'completed';
  if (e.statusOverride) return e.statusOverride;
  if (e.registeredCount >= e.capacity) return 'full';
  if (e.registrationDeadline && new Date(e.registrationDeadline) < now) return 'closed';
  if (e.registrationOpensAt && new Date(e.registrationOpensAt) > now) return 'soon';
  return 'open';
}

/** Why a confirmed registration is refused, for a status other than `open`. */
export const registrationClosedMessage = (st: EventStatus) =>
  st === 'full' ? 'Este evento atingiu o limite de participantes.' : st === 'soon' ? 'As inscrições para este evento ainda não abriram.' : 'As inscrições para este evento estão encerradas.';

export const eventsService = {
  async list(params: OwnerParams & { q?: string; type?: string; modality?: string; status?: EventStatus | 'all'; when?: 'upcoming' | 'past' | 'all'; topic?: string } = {}) {
    const all = await db.events.list();
    const now = new Date();
    let items = ownerFilter(all, params);
    if (params.when === 'upcoming') items = items.filter((e) => new Date(e.endsAt) >= now);
    if (params.when === 'past') items = items.filter((e) => new Date(e.endsAt) < now);
    if (params.type) items = items.filter((e) => e.type === params.type);
    if (params.modality) items = items.filter((e) => e.modality === params.modality);
    if (params.topic) items = items.filter((e) => e.topics.includes(params.topic!));
    if (params.status && params.status !== 'all') items = items.filter((e) => eventStatus(e) === params.status);
    items = items.filter((e) => matches(params.q, e.title, e.summary, e.tags, e.location?.city));
    items.sort(byDate((e) => e.startsAt, params.when === 'past' ? 'recent' : 'oldest'));
    return items;
  },
  getBySlug: (slug: string) => db.events.find((e) => e.slug === slug),
  get: (id: string) => db.events.get(id),
  create: (e: EventItem) => db.events.create(stamp(e)),
  async update(id: string, patch: Partial<EventItem>) {
    await assertCanManage(() => db.events.get(id));
    if (API_MODE) return db.events.update(id, patch);
    // demo: opening the check-in starts a new round (the API does the same)
    const cur = await db.events.get(id);
    const { liveCheckinOpenedAt: _ignored, ...rest } = patch;
    return db.events.update(id, { ...rest, ...(rest.liveCheckinOpen && !cur.liveCheckinOpen && { liveCheckinOpenedAt: new Date().toISOString() }) });
  },
  async remove(id: string) {
    await assertCanManage(() => db.events.get(id));
    return db.events.remove(id);
  },

  /** Organizing committee with the current name and photo of each account. */
  async committee(event: Pick<EventItem, 'id' | 'committee'>): Promise<CommitteePerson[]> {
    if (!event.committee?.length) return [];
    if (API_MODE) return request<CommitteePerson[]>(`/events/${event.id}/committee`);
    const users = await db.users.list();
    return event.committee.flatMap((m) => {
      const u = users.find((x) => x.id === m.userId);
      return u ? [{ ...m, name: u.name, hue: u.hue, avatar: u.avatar, handle: personRefOf(u).handle, tag: personRefOf(u).tag }] : [];
    });
  },

  async registrations(eventId: string) {
    if (API_MODE) return request<Registration[]>(`/events/${eventId}/registrations`);
    return (await db.registrations.list()).filter((r) => r.eventId === eventId).sort(byDate((r) => r.createdAt));
  },
  async myRegistrations(userId?: string, email?: string) {
    if (API_MODE) return request<Registration[]>(userId && userId !== session.get().userId ? `/users/${userId}/registrations` : '/registrations/mine');
    return (await db.registrations.list()).filter((r) => (userId && r.userId === userId) || (email && r.email === email));
  },
  async register(event: EventItem, input: { name: string; email: string; userId?: string; status: 'confirmed' | 'interested' }) {
    if (API_MODE) {
      const reg = await request<Registration>(`/events/${event.id}/registrations`, { method: 'POST', body: input });
      emitChange('registrations');
      emitChange('events');
      return reg;
    }
    const settings = await settingsService.get();
    if (!settings.registrationsEnabled) throw new ApiError('As inscrições estão temporariamente desativadas.', 403);
    const fresh = await db.events.get(event.id);
    const status = eventStatus(fresh);
    if (input.status === 'confirmed' && status !== 'open') {
      throw new ApiError(registrationClosedMessage(status), 409);
    }
    const existing = (await db.registrations.list()).find(
      (r) => r.eventId === event.id && r.status !== 'cancelled' && (r.email === input.email || (input.userId && r.userId === input.userId)),
    );
    if (existing && existing.status === input.status) throw new ApiError('Você já está inscrito neste evento.', 409);
    const reg: Registration = existing
      ? { ...existing, status: input.status }
      : { id: uid('reg'), eventId: event.id, createdAt: new Date().toISOString(), code: `HZ-${Math.random().toString(36).slice(2, 7).toUpperCase()}`, ...input };
    if (existing) await db.registrations.update(existing.id, { status: input.status });
    else await db.registrations.create(reg);
    if (input.status === 'confirmed' && existing?.status !== 'confirmed') {
      await db.events.update(event.id, { registeredCount: fresh.registeredCount + 1 });
    }
    return reg;
  },
  async cancelRegistration(reg: Registration) {
    if (API_MODE) {
      await request(`/registrations/${reg.id}/cancel`, { method: 'POST' });
      emitChange('registrations');
      emitChange('events');
      return;
    }
    await db.registrations.update(reg.id, { status: 'cancelled' });
    if (reg.status === 'confirmed') {
      const ev = await db.events.get(reg.eventId);
      await db.events.update(ev.id, { registeredCount: Math.max(0, ev.registeredCount - 1) });
    }
  },
  setAttendance: (regId: string, attended: boolean) => db.registrations.update(regId, { attended }),
};

/* ---------------- Certificates ---------------- */
export const certificatesService = {
  /** Staff: enable/disable certificates, set workload and (re)generate the claim code. */
  async configure(eventId: string, cfg: { enabled: boolean; workloadHours: number; requiresAttendance: boolean; regenerate?: boolean }) {
    if (API_MODE) {
      const ev = await request<EventItem>(`/events/${eventId}/certificates/config`, { method: 'POST', body: cfg });
      emitChange('events');
      return ev;
    }
    const ev = await db.events.get(eventId);
    if (!canManageItem(ev)) throw new ApiError('Você só pode configurar eventos criados por você.', 403);
    return db.events.update(eventId, {
      certificateEnabled: cfg.enabled,
      workloadHours: cfg.workloadHours,
      certificateRequiresAttendance: cfg.requiresAttendance,
      certificateCode: cfg.regenerate || !ev.certificateCode ? newCertificateCode() : ev.certificateCode,
    });
  },
  /** Participant: claim the certificate of an event with the code (or QR link). */
  async claim(code: string, user: User | null) {
    if (API_MODE) {
      const c = await request<Certificate>('/certificates/claim', { method: 'POST', body: { code } });
      emitChange('certificates');
      return c;
    }
    if (!user) throw new ApiError('Entre na sua conta para emitir o certificado.', 401);
    const norm = code.trim().toUpperCase();
    const ev = (await db.events.list()).find((e) => e.certificateCode?.toUpperCase() === norm);
    if (!ev) throw new ApiError('Código de certificado inválido.', 404);
    const reg = (await db.registrations.list()).find((r) => r.eventId === ev.id && r.status === 'confirmed' && (r.userId === user.id || r.email.toLowerCase() === user.email.toLowerCase()));
    const blocker = certificateBlocker(ev, reg);
    if (blocker) throw new ApiError(blocker.message, blocker.status);
    return issueLocal(ev, reg!, 'code', user.id);
  },
  /** Staff: issue a certificate for one registration. */
  async issue(registrationId: string) {
    if (API_MODE) {
      const c = await request<Certificate>('/certificates/issue', { method: 'POST', body: { registrationId } });
      emitChange('certificates');
      return c;
    }
    const reg = await db.registrations.get(registrationId);
    const ev = await db.events.get(reg.eventId);
    if (!canManageItem(ev)) throw new ApiError('Você só pode emitir certificados de eventos criados por você.', 403);
    if (reg.status !== 'confirmed') throw new ApiError('A inscrição não está confirmada.', 409);
    return issueLocal(ev, reg, 'staff', reg.userId);
  },
  /** Staff: issue for every participant marked as present. */
  async issueAllAttended(eventId: string) {
    if (API_MODE) {
      const r = await request<{ issued: number }>(`/events/${eventId}/certificates/issue-attended`, { method: 'POST' });
      emitChange('certificates');
      return r.issued;
    }
    const regs = (await db.registrations.list()).filter((r) => r.eventId === eventId && r.status === 'confirmed' && r.attended);
    const existing = new Set((await db.certificates.list()).map((c) => c.registrationId));
    let issued = 0;
    for (const r of regs) if (!existing.has(r.id)) {
      await certificatesService.issue(r.id);
      issued++;
    }
    return issued;
  },
  async mine() {
    if (API_MODE) return request<Certificate[]>('/certificates/mine');
    const { userId } = session.get();
    const user = userId ? db.users.snapshot().find((u) => u.id === userId) : undefined;
    return (await db.certificates.list()).filter((c) => c.userId === userId || (user && c.participantEmail === user.email)).sort(byDate((c) => c.issuedAt));
  },
  async forEvent(eventId: string) {
    if (API_MODE) return request<Certificate[]>(`/events/${eventId}/certificates`);
    return (await db.certificates.list()).filter((c) => c.eventId === eventId);
  },
  /** Public: look a certificate up by id or verification code. */
  async verify(code: string) {
    if (API_MODE) return request<Certificate>(`/certificates/verify/${encodeURIComponent(code)}`);
    const norm = code.trim().toUpperCase();
    const cert = await db.certificates.find((c) => c.id === code || c.verificationCode.toUpperCase() === norm);
    if (!cert) return cert;
    // same as the API: the public check never reveals the e-mail or ids
    const { participantEmail: _e, userId: _u, registrationId: _r, ...printed } = cert;
    return printed as Certificate;
  },
  async revoke(id: string) {
    if (API_MODE) {
      await request(`/certificates/${id}`, { method: 'DELETE' });
      emitChange('certificates');
      return;
    }
    await db.certificates.remove(id);
  },
};

async function issueLocal(ev: EventItem, reg: Registration, by: Certificate['issuedBy'], userId?: string) {
  const existing = (await db.certificates.list()).find((c) => c.registrationId === reg.id);
  if (existing) return existing;
  if (by === 'code' && !reg.attended && !ev.certificateRequiresAttendance) await db.registrations.update(reg.id, { attended: true });
  const cert = buildCertificate(ev, { ...reg, userId: reg.userId ?? userId }, by, { id: uid('cert'), verificationCode: newVerificationCode() });
  return db.certificates.create(cert);
}

/* ---------------- Media / Downloads ---------------- */
/**
 * Everything published on the site (article/news images and videos, event
 * covers and every attached file) is collected here automatically, merged
 * with the media library and tagged with where it appeared.
 */
async function collectSiteMedia(): Promise<MediaItem[]> {
  const on = await sectionsOn();
  // items of pages switched off would link to a 404
  const [arts, nws, evs] = await Promise.all([on('articles') ? db.articles.list() : [], on('news') ? db.news.list() : [], on('events') ? db.events.list() : []]);
  const found: MediaItem[] = [];
  const add = (key: string, src: string, kind: MediaItem['kind'], title: string, source: MediaSource, opts: Partial<MediaItem> = {}) => {
    if (!src) return;
    found.push({
      id: `site-${key}`, title, description: opts.description ?? '', category: kind === 'file' ? 'documentos' : kind === 'video' ? 'educativos' : 'fotografias',
      kind, src, thumb: kind === 'image' ? src : opts.thumb ?? '', credit: opts.credit ?? source.title, aspect: kind === 'video' ? 16 / 9 : 1.5,
      createdAt: opts.createdAt ?? new Date().toISOString(), topics: opts.topics ?? [], sources: [source], derived: true, ...opts,
    });
  };
  const fromBlocks = (prefix: string, blocks: Block[], source: MediaSource, topics: string[], createdAt: string) =>
    blocks.forEach((b, i) => {
      if (b.type === 'image') add(`${prefix}-b${i}`, b.src, 'image', b.caption || source.title, source, { credit: b.credit ?? '', topics, createdAt, description: b.caption ?? '' });
      if (b.type === 'video') add(`${prefix}-b${i}`, b.src, 'video', b.caption || source.title, source, { thumb: b.poster, topics, createdAt, duration: '—' });
    });
  const fromFiles = (prefix: string, files: Attachment[] | undefined, source: MediaSource, topics: string[], createdAt: string) =>
    files?.forEach((a) => {
      const fam = fileFamily(a.name, a.mime, a.url);
      const kind: MediaItem['kind'] = fam === 'image' ? 'image' : fam === 'video' ? 'video' : 'file';
      add(`${prefix}-${a.id}`, a.url, kind, a.name.replace(/\.[^.]+$/, ''), source, { fileName: a.name, mime: a.mime, size: a.size, description: a.description ?? '', topics, createdAt });
    });

  for (const a of arts.filter(isLive)) {
    const src: MediaSource = { type: 'artigo', title: a.title, to: `/artigos/${a.slug}` };
    add(`art-${a.id}-cover`, a.cover, 'image', a.title, src, { topics: a.topics, createdAt: a.publishedAt, description: a.excerpt });
    fromBlocks(`art-${a.id}`, a.content, src, a.topics, a.publishedAt);
    fromFiles(`art-${a.id}`, a.attachments, src, a.topics, a.publishedAt);
  }
  for (const n of nws.filter(isLive)) {
    const src: MediaSource = { type: 'notícia', title: n.title, to: `/noticias/${n.slug}` };
    add(`news-${n.id}-cover`, n.cover, 'image', n.title, src, { topics: n.topics, createdAt: n.publishedAt, credit: n.source.name, description: n.excerpt });
    fromBlocks(`news-${n.id}`, n.body, src, n.topics, n.publishedAt);
    fromFiles(`news-${n.id}`, n.attachments, src, n.topics, n.publishedAt);
  }
  for (const e of evs) {
    const src: MediaSource = { type: 'evento', title: e.title, to: `/eventos/${e.slug}` };
    add(`ev-${e.id}-cover`, e.cover, 'image', e.title, src, { topics: e.topics, createdAt: e.startsAt, description: e.summary });
    fromFiles(`ev-${e.id}`, e.attachments, src, e.topics, e.startsAt);
  }
  return found;
}

/** Library items + site items, de-duplicated by file URL, with every place each one appears. */
async function allMedia(): Promise<MediaItem[]> {
  const [library, site] = await Promise.all([db.media.list(), collectSiteMedia()]);
  const norm = (u: string) => u.replace('~large', '~medium');
  const bySrc = new Map<string, MediaItem>();
  for (const m of library) bySrc.set(norm(m.src), { ...m, sources: [...(m.sources ?? [])] });
  for (const d of site) {
    const key = norm(d.src);
    const hit = bySrc.get(key);
    if (hit) {
      if (!hit.sources!.some((x) => x.to === d.sources![0]!.to)) hit.sources!.push(d.sources![0]!);
      hit.topics = [...new Set([...hit.topics, ...d.topics])];
    } else bySrc.set(key, d);
  }
  return [...bySrc.values()];
}

export const mediaService = {
  async list(params: { q?: string; category?: string; kind?: MediaItem['kind'] | 'visual'; topic?: string; includeDerived?: boolean } = {}) {
    let items = params.includeDerived === false ? await db.media.list() : await allMedia();
    if (params.category) items = items.filter((m) => m.category === params.category);
    if (params.kind === 'visual') items = items.filter((m) => m.kind !== 'file');
    else if (params.kind) items = items.filter((m) => m.kind === params.kind);
    if (params.topic) items = items.filter((m) => m.topics.includes(params.topic!));
    return items
      .filter((m) => matches(params.q, m.title, m.description, m.credit, m.fileName, (m.sources ?? []).map((x) => x.title)))
      .sort(byDate((m) => m.createdAt));
  },
  create: (m: MediaItem) => db.media.create(m),
  update: (id: string, patch: Partial<MediaItem>) => db.media.update(id, patch),
  remove: (id: string) => db.media.remove(id),
};

/* ---------------- Supporters (Realização / Apoio) ---------------- */
export const supportersService = {
  async list(q?: string) {
    return (await db.supporters.list()).filter((s) => matches(q, s.name, s.description)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  },
  create: (s: Supporter) => db.supporters.create(s),
  update: (id: string, patch: Partial<Supporter>) => db.supporters.update(id, patch),
  async remove(id: string) {
    await db.supporters.remove(id);
    // detach from events
    const evs = await db.events.list();
    for (const e of evs.filter((x) => x.organizers?.includes(id) || x.supporters?.includes(id))) {
      await db.events.update(e.id, { organizers: e.organizers?.filter((x) => x !== id), supporters: e.supporters?.filter((x) => x !== id) });
    }
  },
};

/* ---------------- Users & auth ---------------- */
export type { MailPreview } from './secrets';

interface DemoToken {
  id: string;
  userId: string;
  kind: 'verify' | 'reset';
  salt: string;
  hash: string;
  expiresAt: string;
  usedAt?: string;
  attempts: number;
  createdAt: string;
}
const TOKEN_TTL_MIN = { verify: 30, reset: 60 } as const;
const MAX_ATTEMPTS = 5;
const COOLDOWN_S = 60;
const GENERIC_RESET = 'Se houver uma conta com este e-mail, enviamos uma senha temporária. Confira a caixa de entrada e o spam.';

/** Result of the account e-mails. `preview` is the simulated e-mail (demo / dev without SMTP). */
export interface MailResult {
  message?: string;
  preview?: MailPreview;
}
export interface RegisterResult extends MailResult {
  user?: User;
  verificationRequired: boolean;
  email: string;
}

const findUserByEmail = (email: string) => db.users.snapshot().find((u) => u.email.toLowerCase() === normalizeEmail(email));

/* demo-mode mirror of server/src/lib/accounts.ts */
const demo = {
  async setPassword(userId: string, password: string) {
    const salt = crypto.randomUUID();
    const row = { id: userId, salt, hash: await hashSecret(password, salt) };
    if (db.credentials.snapshot().some((c) => c.id === userId)) await db.credentials.update(userId, row);
    else await db.credentials.create(row);
  },
  async checkPassword(userId: string, password: string) {
    if (db.users.snapshot().find((u) => u.id === userId)?.profileOnly) return false;
    const c = db.credentials.snapshot().find((x) => x.id === userId);
    // demo accounts without a stored password keep the shared demo password
    return c ? c.hash === (await hashSecret(password, c.salt)) : password === DEMO_PASSWORD;
  },
  active: (userId: string, kind: DemoToken['kind']) =>
    db.authTokens.snapshot().filter((t) => t.userId === userId && t.kind === kind && !t.usedAt && new Date(t.expiresAt) > new Date()).sort(byDate((t) => t.createdAt))[0],
  cooldown(userId: string, kind: DemoToken['kind']) {
    const last = db.authTokens.snapshot().filter((t) => t.userId === userId && t.kind === kind).sort(byDate((t) => t.createdAt))[0];
    const wait = last ? COOLDOWN_S - Math.floor((Date.now() - new Date(last.createdAt).getTime()) / 1000) : 0;
    if (wait > 0) throw new ApiError(`Aguarde ${wait} s para pedir outro e-mail.`, 429, 'COOLDOWN');
  },
  async issue(userId: string, kind: DemoToken['kind'], secret: string) {
    for (const t of db.authTokens.snapshot().filter((x) => x.userId === userId && x.kind === kind && !x.usedAt)) await db.authTokens.update(t.id, { usedAt: new Date().toISOString() });
    const salt = crypto.randomUUID();
    await db.authTokens.create({ id: uid('tok'), userId, kind, salt, hash: await hashSecret(secret, salt), expiresAt: new Date(Date.now() + TOKEN_TTL_MIN[kind] * 60_000).toISOString(), attempts: 0, createdAt: new Date().toISOString() });
  },
  async consume(userId: string, kind: DemoToken['kind'], secret: string) {
    const t = demo.active(userId, kind);
    if (!t) throw new ApiError(kind === 'verify' ? 'Código expirado ou inexistente. Peça um novo código.' : 'Senha temporária expirada ou inexistente. Peça uma nova em "Esqueci minha senha".', 400, 'TOKEN_EXPIRED');
    if (t.attempts >= MAX_ATTEMPTS) throw new ApiError('Muitas tentativas erradas. Peça um novo e-mail.', 429, 'TOO_MANY_ATTEMPTS');
    if (t.hash !== (await hashSecret(secret.trim(), t.salt))) {
      await db.authTokens.update(t.id, { attempts: t.attempts + 1 });
      throw new ApiError(kind === 'verify' ? 'Código incorreto.' : 'Senha temporária incorreta.', 400, 'TOKEN_INVALID');
    }
    await db.authTokens.update(t.id, { usedAt: new Date().toISOString() });
  },
  async matchesReset(userId: string, secret: string) {
    const t = demo.active(userId, 'reset');
    return !!t && t.hash === (await hashSecret(secret.trim(), t.salt));
  },
  async sendVerification(user: User, cooldown = true): Promise<MailPreview> {
    if (cooldown) demo.cooldown(user.id, 'verify');
    const code = numericCode();
    await demo.issue(user.id, 'verify', code);
    return { to: user.email, subject: `Seu código de verificação: ${code}`, text: `Olá, ${user.name}!\n\nUse o código ${code} para confirmar seu e-mail. Ele vale por 30 minutos.` };
  },
  async sendReset(user: User, invited = false, cooldown = true): Promise<MailPreview> {
    if (cooldown) demo.cooldown(user.id, 'reset');
    const temp = temporaryPassword();
    await demo.issue(user.id, 'reset', temp);
    const link = `${window.location.origin}/redefinir-senha?email=${encodeURIComponent(user.email)}`;
    return {
      to: user.email,
      subject: invited ? 'Sua conta no SingularII' : 'Redefinição de senha do SingularII',
      text: `Olá, ${user.name}!\n\n${invited ? 'Uma conta foi criada para você.' : 'Recebemos um pedido para redefinir sua senha.'}\n\nSenha temporária: ${temp}\n\nEla vale por 1 hora. Acesse: ${link}`,
    };
  },
  assertCanManageUser(target: User) {
    const role = session.get().role;
    if (!isAdminRole(role)) throw new ApiError('Você não tem permissão para esta ação.', 403);
    if (target.role !== 'leitor' && role !== 'superadmin' && target.id !== session.get().userId) throw new ApiError('Apenas o superadministrador gerencia contas da equipe.', 403);
  },
};

export const usersService = {
  async list(params: { q?: string; role?: string; status?: string } = {}) {
    let items = await db.users.list();
    if (params.role) items = items.filter((u) => u.role === params.role);
    if (params.status) items = items.filter((u) => u.status === params.status);
    return items.filter((u) => matches(params.q, u.name, u.email, u.location)).sort(byDate((u) => u.createdAt));
  },
  get: (id: string) => db.users.get(id),
  async update(id: string, patch: Partial<User>) {
    if (API_MODE) return db.users.update(id, patch);
    const target = await db.users.get(id);
    const me = session.get();
    const self = me.userId === id;
    // the photo is the exception: administrators change it on any account but a superadmin's
    const photoOnly = Object.keys(patch).every((k) => k === 'avatar');
    if (!self && !(photoOnly && target.role !== 'superadmin' && isAdminRole(me.role))) demo.assertCanManageUser(target);
    const clean: Partial<User> = { ...patch };
    if (!isAdminRole(me.role)) {
      delete clean.email;
      delete clean.role;
      delete clean.status;
    }
    if (clean.email !== undefined) {
      const email = normalizeEmail(clean.email);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new ApiError('Informe um e-mail válido.', 400);
      if (email !== target.email && findUserByEmail(email)) throw new ApiError('Já existe uma conta com este e-mail.', 409);
      clean.email = email;
    }
    if (clean.name !== undefined && clean.name.trim().length < 2) throw new ApiError('Informe um nome com ao menos 2 caracteres.', 400);
    const updated = await db.users.update(id, clean);
    await syncSpeakerCopies(updated);
    return updated;
  },
  /** Admin creates an account; without a password the person gets an invite with a temporary password. */
  async create(input: { name: string; email: string; role: Role; sendInvite?: boolean }): Promise<User & MailResult> {
    if (API_MODE) {
      const u = await request<User & MailResult>('/users', { method: 'POST', body: { ...input, sendInvite: input.sendInvite ?? true } });
      emitChange('users');
      return u;
    }
    const role = session.get().role;
    if (!isAdminRole(role)) throw new ApiError('Você não tem permissão para esta ação.', 403);
    if (input.role !== 'leitor' && role !== 'superadmin') throw new ApiError('Apenas o superadministrador gerencia contas da equipe.', 403);
    const email = normalizeEmail(input.email);
    if (findUserByEmail(email)) throw new ApiError('Já existe uma conta com este e-mail.', 409);
    const now = new Date().toISOString();
    const user = await db.users.create({ id: uid('u'), name: input.name.trim(), email, role: input.role, status: 'pending', createdAt: now, lastSeenAt: now, interests: [], newsletter: false, hue: '#6C8CFF', emailVerifiedAt: now });
    await demo.setPassword(user.id, temporaryPassword(24));
    const preview = input.sendInvite === false ? undefined : await demo.sendReset(user, true, false);
    return { ...user, preview };
  },
  /** Admin: e-mail a temporary password to someone. */
  async sendPasswordReset(id: string): Promise<MailResult> {
    if (API_MODE) return request<MailResult>(`/users/${id}/send-password-reset`, { method: 'POST' });
    const target = await db.users.get(id);
    demo.assertCanManageUser(target);
    if (target.status === 'suspended') throw new ApiError('Reative a conta antes de enviar a redefinição.', 409);
    if (!hasRealEmail(target.email)) throw new ApiError('Este perfil ainda não tem e-mail. Cadastre o e-mail da pessoa antes de enviar o convite.', 409);
    const preview = await demo.sendReset(target, target.status === 'pending', false);
    return { message: `Enviamos uma senha temporária para ${target.email}.`, preview };
  },
  async remove(id: string) {
    if (!API_MODE) {
      demo.assertCanManageUser(await db.users.get(id));
      await assertNotInUse(id, 'Esta conta');
    }
    return db.users.remove(id);
  },
};

/** Accounts used as author/speaker keep the content's credits: they can't be deleted while in use (same rule as the API). */
async function assertNotInUse(id: string, who: string) {
  const u = await profilesService.usage(id);
  const parts = [u.articles.length && `${u.articles.length} artigo(s)`, u.news.length && `${u.news.length} notícia(s)`, u.events.length && `${u.events.length} evento(s) como palestrante`].filter(Boolean);
  if (parts.length) throw new ApiError(`${who} aparece como autor(a)/palestrante em ${parts.join(', ')}. Peça à equipe para trocar o autor/palestrante antes de excluir.`, 409, 'PROFILE_IN_USE');
}

export const authService = {
  async login(email: string, password: string) {
    if (API_MODE) {
      const r = await request<{ token: string; user: User }>('/auth/login', { method: 'POST', body: { email, password } });
      tokenStore.set(r.token);
      return r.user;
    }
    await delay(400, 800);
    const user = findUserByEmail(email);
    if (!user) throw new ApiError('E-mail ou senha incorretos.', 401);
    if (!(await demo.checkPassword(user.id, password))) {
      if (await demo.matchesReset(user.id, password)) throw new ApiError('Esta é uma senha temporária: defina sua nova senha.', 409, 'PASSWORD_RESET_REQUIRED', { email: user.email });
      throw new ApiError('E-mail ou senha incorretos.', 401);
    }
    if (user.status === 'suspended') throw new ApiError('Esta conta está suspensa. Entre em contato com a equipe.', 403);
    return db.users.update(user.id, { lastSeenAt: new Date().toISOString() });
  },
  async register(input: { name: string; email: string; interests: string[]; newsletter: boolean; password: string; passwordConfirm: string }): Promise<RegisterResult> {
    if (API_MODE) {
      const r = await request<{ token?: string; user?: User; verificationRequired: boolean; email?: string; preview?: MailPreview }>('/auth/register', { method: 'POST', body: input });
      if (r.token) tokenStore.set(r.token);
      return { user: r.user, verificationRequired: r.verificationRequired, email: r.user?.email ?? r.email ?? input.email, preview: r.preview };
    }
    await delay(500, 900);
    assertPasswordRules(input.password, input.passwordConfirm);
    const email = normalizeEmail(input.email);
    if (findUserByEmail(email)) throw new ApiError('Já existe uma conta com este e-mail.', 409);
    const now = new Date().toISOString();
    const user = await db.users.create({ id: uid('u'), name: input.name.trim(), email, role: 'leitor', status: 'active', createdAt: now, lastSeenAt: now, interests: input.interests, newsletter: input.newsletter, hue: '#6C8CFF' });
    await demo.setPassword(user.id, input.password);
    const preview = await demo.sendVerification(user, false);
    return { user, verificationRequired: false, email, preview };
  },
  async verifyEmail(email: string, code: string) {
    if (API_MODE) {
      const r = await request<{ token: string; user: User }>('/auth/verify-email', { method: 'POST', body: { email, code } });
      tokenStore.set(r.token);
      return r.user;
    }
    const user = findUserByEmail(email);
    if (!user) throw new ApiError('Código expirado ou inexistente. Peça um novo código.', 400, 'TOKEN_EXPIRED');
    if (!user.emailVerifiedAt) await demo.consume(user.id, 'verify', code);
    return db.users.update(user.id, { emailVerifiedAt: user.emailVerifiedAt ?? new Date().toISOString(), lastSeenAt: new Date().toISOString() });
  },
  async resendVerification(email: string): Promise<MailResult> {
    if (API_MODE) return request<MailResult>('/auth/resend-verification', { method: 'POST', body: { email } });
    const user = findUserByEmail(email);
    const preview = user && !user.emailVerifiedAt && user.status !== 'suspended' ? await demo.sendVerification(user) : undefined;
    return { message: 'Se este e-mail tiver uma conta não confirmada, enviamos um novo código.', preview };
  },
  async forgotPassword(email: string): Promise<MailResult> {
    if (API_MODE) return request<MailResult>('/auth/forgot-password', { method: 'POST', body: { email } });
    await delay(400, 700);
    const user = findUserByEmail(email);
    let preview: MailPreview | undefined;
    if (user && user.status !== 'suspended' && hasRealEmail(user.email)) {
      try {
        preview = await demo.sendReset(user);
      } catch (e) {
        if (!(e instanceof ApiError && e.code === 'COOLDOWN')) throw e;
      }
    }
    return { message: GENERIC_RESET, preview };
  },
  async resetPassword(input: { email: string; tempPassword: string; newPassword: string; newPasswordConfirm: string }) {
    if (API_MODE) {
      const r = await request<{ token: string; user: User }>('/auth/reset-password', { method: 'POST', body: input });
      tokenStore.set(r.token);
      return r.user;
    }
    assertPasswordRules(input.newPassword, input.newPasswordConfirm);
    const user = findUserByEmail(input.email);
    if (!user) throw new ApiError('Senha temporária expirada ou inexistente. Peça uma nova em "Esqueci minha senha".', 400, 'TOKEN_EXPIRED');
    if (user.status === 'suspended') throw new ApiError('Esta conta está suspensa. Entre em contato com a equipe.', 403);
    await demo.consume(user.id, 'reset', input.tempPassword);
    await demo.setPassword(user.id, input.newPassword);
    const now = new Date().toISOString();
    return db.users.update(user.id, { emailVerifiedAt: user.emailVerifiedAt ?? now, status: user.status === 'pending' ? 'active' : user.status, lastSeenAt: now, profileOnly: undefined });
  },
  async changePassword(input: { currentPassword: string; newPassword: string; newPasswordConfirm: string }) {
    if (API_MODE) {
      await request('/auth/change-password', { method: 'POST', body: input });
      return;
    }
    assertPasswordRules(input.newPassword, input.newPasswordConfirm);
    const { userId } = session.get();
    if (!userId) throw new ApiError('Entre na sua conta para continuar.', 401);
    if (!(await demo.checkPassword(userId, input.currentPassword))) throw new ApiError('A senha atual está incorreta.', 400);
    await demo.setPassword(userId, input.newPassword);
  },
  /** Change the login e-mail (needs the password); the new address must be confirmed again. */
  async changeEmail(input: { password: string; email: string }): Promise<{ user: User; verificationRequired: boolean; preview?: MailPreview }> {
    if (API_MODE) return request('/auth/change-email', { method: 'POST', body: input });
    const { userId } = session.get();
    if (!userId) throw new ApiError('Entre na sua conta para continuar.', 401);
    if (!(await demo.checkPassword(userId, input.password))) throw new ApiError('Senha incorreta.', 400, 'WRONG_PASSWORD');
    const email = normalizeEmail(input.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new ApiError('Informe um e-mail válido.', 400);
    const me = await db.users.get(userId);
    if (email === me.email) throw new ApiError('Este já é o seu e-mail.', 400);
    if (findUserByEmail(email)) throw new ApiError('Já existe uma conta com este e-mail.', 409);
    for (const t of db.authTokens.snapshot().filter((x) => x.userId === userId && !x.usedAt)) await db.authTokens.update(t.id, { usedAt: new Date().toISOString() });
    const user = await db.users.update(userId, { email, emailVerifiedAt: undefined });
    const preview = await demo.sendVerification(user, false);
    return { user, verificationRequired: false, preview };
  },
  /** Delete the signed-in account (needs the password). */
  async deleteAccount(password: string) {
    if (API_MODE) {
      await request('/auth/delete-account', { method: 'POST', body: { password } });
      tokenStore.set(null);
      return;
    }
    const { userId } = session.get();
    if (!userId) throw new ApiError('Entre na sua conta para continuar.', 401);
    if (!(await demo.checkPassword(userId, password))) throw new ApiError('Senha incorreta.', 400, 'WRONG_PASSWORD');
    const me = await db.users.get(userId);
    if (me.role === 'superadmin' && db.users.snapshot().filter((u) => u.role === 'superadmin' && u.status !== 'suspended').length <= 1) {
      throw new ApiError('Você é o único superadministrador. Passe o papel para outra pessoa antes de excluir sua conta.', 409);
    }
    await assertNotInUse(userId, 'Sua conta');
    await db.users.remove(userId);
    if (db.credentials.snapshot().some((c) => c.id === userId)) await db.credentials.remove(userId);
  },
  /** Current user from the stored token (API mode). */
  me: () => request<User>('/auth/me'),
  logout: () => tokenStore.set(null),
};

/* ---------------- Authors & speakers (accounts marked Autor/Palestrante) ---------------- */
export type ProfileDraft = Partial<Pick<Author, 'name' | 'role' | 'affiliation' | 'bio' | 'hue' | 'avatar' | 'links' | 'email' | 'isAuthor' | 'isSpeaker'>>;

/** Author/speaker card of an account (what articles, news and events show). */
export function profileOf(u: User, team = false): Author {
  const ref = personRefOf(u);
  return {
    id: u.id, userId: u.id, name: u.name, handle: ref.handle, tag: ref.tag, slug: u.slug, role: u.position ?? '', affiliation: u.affiliation ?? '', bio: u.bio ?? '',
    hue: u.hue, avatar: u.avatar, links: u.links ?? [], isAuthor: !!u.isAuthor, isSpeaker: !!u.isSpeaker,
    ...(team && { profileOnly: !!u.profileOnly, createdById: u.createdById, ...(u.profileOnly && hasRealEmail(u.email) && { email: u.email }) }),
  };
}
const isStaffRole = (role?: Role | null) => !!role && role !== 'leitor';

/** Ids of the accounts used as authors (articles/news) or speakers (events). */
async function usedProfileIds() {
  const [a, n, e] = await Promise.all([db.articles.list(), db.news.list(), db.events.list()]);
  return new Set<string>([...a.map((x) => x.authorId), ...n.map((x) => x.authorId), ...e.flatMap((x) => x.speakers.map((s) => s.profileId).filter((id): id is string => !!id))]);
}

function profileFields(p: ProfileDraft): Partial<User> {
  const out: Partial<User> = {};
  if (p.name !== undefined) {
    if (p.name.trim().length < 2) throw new ApiError('Informe o nome.', 400);
    out.name = p.name.trim();
  }
  if (p.role !== undefined) out.position = p.role.trim() || undefined;
  if (p.affiliation !== undefined) out.affiliation = p.affiliation.trim() || undefined;
  if (p.bio !== undefined) out.bio = p.bio.trim() || undefined;
  if (p.hue !== undefined) {
    if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(p.hue)) throw new ApiError('Cor inválida.', 400);
    out.hue = p.hue;
  }
  if (p.avatar !== undefined) out.avatar = p.avatar || undefined;
  if (p.links !== undefined) {
    const links = p.links ?? [];
    if (links.length > 8) throw new ApiError('Use até 8 links.', 400);
    if (links.some((l) => !l.label.trim() || !/^https?:\/\/\S+\.\S+/i.test(l.url.trim()))) throw new ApiError('Link inválido.', 400);
    out.links = links.map((l) => ({ label: l.label.trim(), url: l.url.trim() }));
  }
  if (p.isAuthor !== undefined) out.isAuthor = p.isAuthor;
  if (p.isSpeaker !== undefined) out.isSpeaker = p.isSpeaker;
  return out;
}
function demoLoginEmail(raw: string | undefined, exceptId?: string) {
  if (!raw?.trim()) return undefined;
  const email = normalizeEmail(raw);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new ApiError('Informe um e-mail válido.', 400);
  const other = findUserByEmail(email);
  if (other && other.id !== exceptId) throw new ApiError('Já existe uma conta com este e-mail. Marque essa conta como autor/palestrante em Usuários.', 409, 'EMAIL_IN_USE');
  return email;
}

export const profilesService = {
  /** Accounts marked as author/speaker plus any account already used in content. */
  async list(): Promise<Author[]> {
    if (API_MODE) return request<Author[]>('/profiles');
    const [users, used] = await Promise.all([db.users.list(), usedProfileIds()]);
    const team = isStaffRole(session.get().role);
    return users.filter((u) => u.isAuthor || u.isSpeaker || used.has(u.id)).map((u) => profileOf(u, team)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  },
  async get(id: string) {
    const p = (await profilesService.list()).find((x) => x.id === id);
    if (!p) throw new ApiError('Perfil não encontrado.', 404);
    return p;
  },
  /** Old author pages (/perfis/<slug>). */
  async getBySlug(slug: string) {
    const p = (await profilesService.list()).find((x) => x.slug === slug || x.id === slug);
    if (!p) throw new ApiError('Perfil não encontrado.', 404);
    return p;
  },
  /** A profile-only account (no password) for someone without an account yet. */
  async create(p: ProfileDraft & { name: string }): Promise<Author> {
    if (API_MODE) {
      const created = await request<Author>('/profiles', { method: 'POST', body: p });
      emitChange('users');
      return created;
    }
    const me = session.get();
    if (!isStaffRole(me.role)) throw new ApiError('Você não tem permissão para esta ação.', 403);
    const fields = profileFields(p);
    const email = demoLoginEmail(p.email) ?? `perfil-${personHandle(p.name)}-${uid('x').slice(-6)}@sem-conta.invalid`;
    const now = new Date().toISOString();
    const user = await db.users.create({
      id: uid('u'), name: p.name.trim(), email, role: 'leitor', status: 'active', createdAt: now, lastSeenAt: now, interests: [], newsletter: false, hue: '#6C8CFF',
      ...fields, isAuthor: fields.isAuthor || !fields.isSpeaker, isSpeaker: !!fields.isSpeaker, profileOnly: true, createdById: me.userId ?? undefined,
    });
    return profileOf(user, true);
  },
  async update(id: string, patch: ProfileDraft): Promise<Author> {
    if (API_MODE) {
      const updated = await request<Author>(`/profiles/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch });
      emitChange('users');
      emitChange('events');
      return updated;
    }
    const me = session.get();
    if (!isStaffRole(me.role) && me.userId !== id) throw new ApiError('Você não tem permissão para esta ação.', 403);
    const target = await db.users.get(id);
    const allowed = me.userId === id
      || (target.role === 'superadmin' ? me.role === 'superadmin' : isAdminRole(me.role))
      || (target.profileOnly && target.createdById === me.userId);
    if (!allowed) throw new ApiError(target.role === 'superadmin' ? 'Apenas o superadministrador altera este perfil.' : 'Você só pode alterar perfis criados por você. Peça a um administrador.', 403);
    const next = profileFields(patch);
    if (target.profileOnly && patch.email) {
      const email = demoLoginEmail(patch.email, id);
      if (email) next.email = email;
    }
    const updated = await db.users.update(id, next);
    await syncSpeakerCopies(updated);
    return profileOf(updated, true);
  },
  /** Public page: published articles/news by the person and events where they speak. */
  async content(id: string) {
    const on = await sectionsOn();
    const [a, n, e] = await Promise.all([on('articles') ? db.articles.list() : [], on('news') ? db.news.list() : [], on('events') ? db.events.list() : []]);
    return {
      articles: a.filter((x) => x.authorId === id && isLive(x)).sort(byDate((x) => x.publishedAt)),
      news: n.filter((x) => x.authorId === id && isLive(x)).sort(byDate((x) => x.publishedAt)),
      events: e.filter((x) => x.speakers.some((s) => s.profileId === id)).sort(byDate((x) => x.startsAt)),
    };
  },
  /** Where an account is used as author/speaker (blocks deleting it). */
  async usage(id: string) {
    const [a, n, e] = await Promise.all([db.articles.list(), db.news.list(), db.events.list()]);
    return { articles: a.filter((x) => x.authorId === id), news: n.filter((x) => x.authorId === id), events: e.filter((x) => x.speakers.some((s) => s.profileId === id)) };
  },
};

/** Events keep a copy of each speaker's name/color: refresh it after a change (demo; the API does the same). */
async function syncSpeakerCopies(u: Pick<User, 'id' | 'name' | 'hue'>) {
  for (const ev of (await db.events.list()).filter((e) => e.speakers.some((s) => s.profileId === u.id && (s.name !== u.name || s.hue !== u.hue)))) {
    await db.events.update(ev.id, { speakers: ev.speakers.map((s) => (s.profileId === u.id ? { ...s, name: u.name, hue: u.hue } : s)) });
  }
}

/* ---------------- Newsletter ---------------- */
export const newsletterService = {
  async subscribe(email: string) {
    if (API_MODE) return request<Subscriber & { message?: string; preview?: MailPreview }>('/newsletter', { method: 'POST', body: { email } });
    const settings = await db.settings.get('settings');
    if (!settings.newsletterEnabled) throw new ApiError('A newsletter está temporariamente desativada.', 403);
    const norm = email.trim().toLowerCase();
    const existing = (await db.subscribers.list()).find((s) => s.email === norm);
    if (existing && !existing.unsubscribedAt) throw new ApiError('Este e-mail já está inscrito na newsletter.', 409);
    const sub = existing
      ? await db.subscribers.update(existing.id, { unsubscribedAt: undefined, createdAt: new Date().toISOString() })
      : await db.subscribers.create({ id: uid('sub'), email: norm, createdAt: new Date().toISOString(), unsubscribeToken: uid('unsub') });
    const link = `${window.location.origin}/newsletter/cancelar?token=${sub.unsubscribeToken}`;
    return { ...sub, preview: { to: norm, subject: `Inscrição confirmada na newsletter do ${settings.name}`, text: `Sua inscrição está confirmada.\n\nPara cancelar a inscrição: ${link}` } };
  },
  async unsubscribe(token: string) {
    if (API_MODE) return request<{ ok: true; email: string }>('/newsletter/unsubscribe', { method: 'POST', body: { token } });
    const sub = (await db.subscribers.list()).find((s) => s.unsubscribeToken === token);
    if (!sub) throw new ApiError('Link de cancelamento inválido ou expirado.', 404);
    if (!sub.unsubscribedAt) await db.subscribers.update(sub.id, { unsubscribedAt: new Date().toISOString() });
    return { ok: true as const, email: sub.email };
  },
};

/* ---------------- Taxonomy ---------------- */
export const categoriesService = {
  list: () => db.categories.list(),
  create: (c: Category) => db.categories.create(c),
  remove: (id: string) => db.categories.remove(id),
};
export const topicsService = {
  list: async () => sortTopics(await db.topics.list()),
  getBySlug: (slug: string) => db.topics.find((t) => t.slug === slug),
  async create(t: Topic) {
    const all = await db.topics.list();
    if (all.some((x) => x.slug === t.slug)) throw new ApiError('Já existe um tema com este endereço (slug).', 409);
    return db.topics.create({ ...t, position: t.position ?? all.length + 1 });
  },
  async update(id: string, patch: Partial<Topic>) {
    const before = await db.topics.get(id);
    const updated = await db.topics.update(id, patch);
    if (!API_MODE && patch.slug && patch.slug !== before.slug) await renameTopicInContent(before.slug, patch.slug);
    return updated;
  },
  async remove(id: string) {
    const t = await db.topics.get(id);
    await db.topics.remove(id);
    if (!API_MODE) await renameTopicInContent(t.slug, null);
  },
  /** Persist a new display order (ids in order). */
  async reorder(ids: string[]) {
    if (API_MODE) {
      await request('/topics/reorder', { method: 'PUT', body: { ids } });
      emitChange('topics');
      return;
    }
    const all = await db.topics.list();
    await db.topics.replaceAll(all.map((t) => ({ ...t, position: ids.indexOf(t.id) >= 0 ? ids.indexOf(t.id) + 1 : t.position })));
  },
  /** Which articles/news/events are tagged with a topic. */
  async content(slug: string) {
    const [a, n, e] = await Promise.all([db.articles.list(), db.news.list(), db.events.list()]);
    return {
      articles: a.filter((x) => x.topics.includes(slug)).map((x) => x.id),
      news: n.filter((x) => x.topics.includes(slug)).map((x) => x.id),
      events: e.filter((x) => x.topics.includes(slug)).map((x) => x.id),
    };
  },
  /** Associate exactly these items with a topic (adds/removes the topic slug). */
  async setContent(slug: string, sel: { articles: string[]; news: string[]; events: string[] }) {
    if (API_MODE) {
      await request(`/topics/${encodeURIComponent(slug)}/content`, { method: 'PUT', body: sel });
      ['articles', 'news', 'events'].forEach(emitChange);
      return;
    }
    const apply = async <T extends { id: string; topics: string[] }>(col: { list: () => Promise<T[]>; update: (id: string, p: Partial<T>) => Promise<T> }, ids: string[]) => {
      for (const x of await col.list()) {
        const has = x.topics.includes(slug);
        const want = ids.includes(x.id);
        if (has !== want) await col.update(x.id, { topics: want ? [...x.topics, slug] : x.topics.filter((s) => s !== slug) } as Partial<T>);
      }
    };
    await apply(db.articles, sel.articles);
    await apply(db.news, sel.news);
    await apply(db.events, sel.events);
  },
};

async function renameTopicInContent(from: string, to: string | null) {
  const fix = (xs: string[]) => (to ? xs.map((s) => (s === from ? to : s)) : xs.filter((s) => s !== from));
  for (const col of [db.articles, db.news, db.events] as const) {
    const items = await (col.list as () => Promise<{ id: string; topics: string[] }[]>)();
    for (const x of items.filter((i) => i.topics.includes(from))) await (col.update as (id: string, p: { topics: string[] }) => Promise<unknown>)(x.id, { topics: fix(x.topics) });
  }
}

export const levelsService = {
  list: async () => (await db.levels.list()).sort((a, b) => a.position - b.position),
  create: (l: Level) => db.levels.create(l),
  update: (id: string, patch: Partial<Level>) => db.levels.update(id, patch),
  async remove(id: string) {
    await db.levels.remove(id);
    if (API_MODE) return;
    for (const col of [db.articles, db.news, db.events] as const) {
      const items = await (col.list as () => Promise<{ id: string; levels?: string[] }[]>)();
      for (const x of items.filter((i) => i.levels?.includes(id))) await (col.update as (id: string, p: { levels: string[] }) => Promise<unknown>)(x.id, { levels: x.levels!.filter((l) => l !== id) });
    }
  },
};

/* ---------------- Settings ---------------- */
const PAGE_SWITCHES = ['articlesEnabled', 'newsEnabled', 'eventsEnabled', 'liveEnabled', 'opportunitiesEnabled', 'coursesEnabled'] as const;

export const settingsService = {
  get: () => db.settings.get('settings'),
  async update(patch: Partial<PlatformSettings>) {
    if (!API_MODE) {
      // same rule as the API: only the superadmin switches the main pages on/off
      const cur = await db.settings.get('settings');
      const changed = PAGE_SWITCHES.some((k) => k in patch && patch[k] !== undefined && patch[k] !== (cur[k] ?? true));
      if (changed && session.get().role !== 'superadmin') throw new ApiError('Apenas o superadministrador habilita ou desabilita páginas do site.', 403);
    }
    return db.settings.update('settings', patch);
  },
};

/* ---------------- Global search ---------------- */
export type SearchHit = { kind: 'artigo' | 'notícia' | 'evento' | 'vaga' | 'curso' | 'mídia' | 'tema'; title: string; subtitle: string; to: string; image?: string };

export async function searchAll(q: string): Promise<SearchHit[]> {
  if (!q.trim()) return [];
  const on = await sectionsOn();
  const none = { items: [] as never[] };
  const [a, n, e, m, topics, o, cs] = await Promise.all([
    on('articles') ? articlesService.list({ q, pageSize: 5 }) : none,
    on('news') ? newsService.list({ q, pageSize: 5 }) : none,
    on('events') ? eventsService.list({ q }) : [],
    mediaService.list({ q }),
    topicsService.list(),
    on('opportunities') ? import('./opportunities').then((x) => x.opportunitiesService.list({ q })).catch(() => []) : [],
    on('courses') ? import('./courses').then((x) => x.coursesService.list({ q })).catch(() => []) : [],
  ]);
  const t = topics.filter((x) => matches(q, x.name, x.tagline, x.description));
  return [
    ...t.slice(0, 3).map((x) => ({ kind: 'tema' as const, title: x.name, subtitle: x.tagline, to: `/categorias/${x.slug}`, image: x.cover })),
    ...a.items.map((x) => ({ kind: 'artigo' as const, title: x.title, subtitle: x.excerpt, to: `/artigos/${x.slug}`, image: x.cover })),
    ...n.items.map((x) => ({ kind: 'notícia' as const, title: x.title, subtitle: x.excerpt, to: `/noticias/${x.slug}`, image: x.cover })),
    ...e.slice(0, 4).map((x) => ({ kind: 'evento' as const, title: x.title, subtitle: x.summary, to: `/eventos/${x.slug}`, image: x.cover })),
    ...o.slice(0, 4).map((x) => ({ kind: 'vaga' as const, title: x.title, subtitle: x.summary || x.organization, to: `/vagas/${x.slug}` })),
    ...cs.slice(0, 4).map((x) => ({ kind: 'curso' as const, title: x.title, subtitle: x.summary, to: `/cursos/${x.slug}`, image: x.cover || undefined })),
    ...m.slice(0, 5).map((x) => ({ kind: 'mídia' as const, title: x.fileName ?? x.title, subtitle: x.sources?.length ? `Em: ${x.sources.map((s) => s.title).join(' · ')}` : x.description, to: `/downloads?item=${encodeURIComponent(x.id)}`, image: x.thumb || undefined })),
  ];
}

/* ---------------- Public profiles of accounts: /perfil/<handle>#<tag> ---------------- */
export type PersonLookup = { person: PublicPerson } | { choices: (PersonRef & { name: string; hue: string; avatar?: string; affiliation?: string })[] };

/** Link fields of an account (demo mode derives them; the API stores them). */
export function personRefOf(u: { id: string; name: string; handle?: string; tag?: string }): PersonRef {
  if (API_MODE) return { name: u.name, handle: u.handle, tag: u.tag };
  return { name: u.name, handle: u.handle ?? personHandle(u.name), tag: u.tag ?? demoTag(u.id) };
}

export const peopleService = {
  /** With the tag the account is found even after a name change; without it, a shared name returns the choices. */
  async get(handle: string, tag?: string): Promise<PersonLookup> {
    const h = personHandle(handle);
    const t = tag && /^[0-9a-f]{4}$/i.test(tag) ? tag.toUpperCase() : undefined;
    if (API_MODE) return request<PersonLookup>(`/people/${encodeURIComponent(h)}${t ? `?tag=${t}` : ''}`);
    const users = (await db.users.list()).filter((u) => u.status !== 'suspended');
    const full = (u: User): PublicPerson => {
      const ref = personRefOf(u);
      return {
        id: u.id, name: u.name, handle: ref.handle!, tag: ref.tag!, hue: u.hue, avatar: u.avatar, position: u.position, affiliation: u.affiliation,
        contactEmail: u.contactEmail, bio: u.bio, location: u.location, links: u.links ?? [], memberSince: u.createdAt, staff: u.role !== 'leitor', isAuthor: !!u.isAuthor, isSpeaker: !!u.isSpeaker,
      };
    };
    const byTag = t ? users.find((u) => personRefOf(u).tag === t) : undefined;
    if (byTag) return { person: full(byTag) };
    const same = users.filter((u) => personRefOf(u).handle === h);
    if (same.length === 1) return { person: full(same[0]!) };
    if (!same.length) throw new ApiError('Perfil não encontrado.', 404);
    return { choices: same.map((u) => ({ ...personRefOf(u), name: u.name, hue: u.hue, avatar: u.avatar, affiliation: u.affiliation })) };
  },
};
