/* ------------------------------------------------------------------
   Services for features/permissions, comments, newsletter editions,
   file storage, view counting and statistics. API mode talks to the
   dedicated endpoints; demo mode applies the same rules in localStorage.
------------------------------------------------------------------- */
import type { CommentItem, CommentTarget, NewsletterCampaign, ReactionKind, Role, StoredComment } from '@/types';
import { db, personRefOf, type MailResult } from './index';
import { ApiError, API_BASE_URL, API_MODE, request, tokenStore } from './http';
import { emitChange } from './store';
import { session } from './session';
import { byDate } from './query';
import { ALL_FEATURES, defaultFeatures, FEATURES, can, type FeatureDef } from '@/utils/permissions';
import { compressImage, readFileAsDataURL } from '@/utils/files';
import { uid } from '@/utils/format';
import { allowed } from '@/utils/consent';
import { demoIsEventTeam } from './eventTeam';

const isLive = (x: { status: string; publishedAt: string }) =>
  x.status === 'published' || (x.status === 'scheduled' && new Date(x.publishedAt) <= new Date());
const me = () => session.get();
const requireUser = () => {
  const s = me();
  if (!s.userId) throw new ApiError('Entre na sua conta para continuar.', 401);
  return s as { userId: string; role: Role };
};

/* ================================================================ features */
export interface PanelPage { key: string; label: string; path: string; icon: string }
export interface FeatureRow extends Omit<FeatureDef, 'roles' | 'key'> { key: string; roles: Role[] }

/** Demo: grants per role saved in localStorage (defaults until the superadmin edits). */
async function demoGrants(role: Role | null): Promise<string[]> {
  if (!role) return [];
  if (role === 'superadmin') return ALL_FEATURES;
  const row = (await db.roleFeatures.list()).find((r) => r.id === role);
  return row ? row.features : defaultFeatures(role);
}

export const featuresService = {
  /** Features and sidebar pages of the signed-in person. */
  async mine(): Promise<{ permissions: string[]; pages: PanelPage[] }> {
    if (API_MODE) return request('/features/mine');
    const permissions = await demoGrants(me().role);
    const pages = FEATURES.filter((f) => f.kind === 'page' && permissions.includes(f.key)).map((f) => ({ key: f.key, label: f.label, path: f.path!, icon: f.icon! }));
    return { permissions, pages };
  },
  /** Matrix for the superadmin. */
  async matrix(): Promise<{ roles: Role[]; features: FeatureRow[] }> {
    if (API_MODE) return request('/features');
    if (!(await demoGrants(me().role)).includes('admins:manage')) throw new ApiError('Você não tem permissão para esta ação.', 403);
    const roles: Role[] = ['superadmin', 'admin', 'editor', 'colaborador', 'leitor'];
    const grants = Object.fromEntries(await Promise.all(roles.map(async (r) => [r, await demoGrants(r)] as const)));
    return { roles, features: FEATURES.map(({ roles: _r, ...f }) => ({ ...f, roles: roles.filter((r) => grants[r]!.includes(f.key)) })) };
  },
  async setRole(role: Role, features: string[]) {
    if (API_MODE) return request<{ role: Role; features: string[] }>(`/features/roles/${role}`, { method: 'PUT', body: { features } });
    if (role === 'superadmin') throw new ApiError('O superadministrador sempre tem todas as funcionalidades.', 400);
    if (role === 'leitor' && features.some((f) => f.startsWith('page:'))) throw new ApiError('Leitores não acessam o painel.', 400);
    const exists = (await db.roleFeatures.list()).some((r) => r.id === role);
    if (exists) await db.roleFeatures.update(role, { features });
    else await db.roleFeatures.create({ id: role, features });
    emitChange('features');
    return { role, features };
  },
};

/* ================================================================ comments */
export interface CommentThread { enabled: boolean; globalEnabled: boolean; itemEnabled: boolean; total?: number; items: CommentItem[]; /** the signed-in person can pin comments here */ canPin?: boolean }
export interface ReactionState { reactions: { heart: number; like: number }; mine: ReactionKind[] }
const TARGET_PATH: Record<CommentTarget, string> = { article: '/artigos/', news: '/noticias/', event: '/eventos/', live: '/ao-vivo/' };

async function demoTarget(type: CommentTarget, id: string) {
  if (type === 'article') return (await db.articles.list()).find((x) => x.id === id && isLive(x));
  if (type === 'news') return (await db.news.list()).find((x) => x.id === id && isLive(x));
  const e = (await db.events.list()).find((x) => x.id === id);
  // the live chat follows its own switch (liveChatOpen), not the comments setting
  if (type === 'live') return e && e.streamUrl ? { ...e, allowComments: !!e.liveChatOpen } : undefined;
  return e;
}
const openFor = (type: CommentTarget, itemOn: boolean, globalOn: boolean) => (type === 'live' ? itemOn : globalOn && itemOn);

/** Demo: moderators pin anywhere; the event's team (committee included) on events and the live chat. */
async function demoCanPin(type: CommentTarget, targetId: string) {
  const s = me();
  if (!s.userId) return false;
  if (can(await demoGrants(s.role), 'comments:moderate')) return true;
  if (type !== 'event' && type !== 'live') return false;
  const e = (await db.events.list()).find((x) => x.id === targetId);
  return !!e && demoIsEventTeam(e, { id: s.userId, role: s.role! });
}

export const commentsService = {
  async list(type: CommentTarget, id: string): Promise<CommentThread> {
    if (API_MODE) return request(`/comments?type=${type}&id=${encodeURIComponent(id)}`);
    const [settings, target, all, users, reactions] = await Promise.all([db.settings.get('settings'), demoTarget(type, id), db.comments.list(), db.users.list(), db.reactions.list()]);
    if (!target) throw new ApiError('Não encontrado', 404);
    const s = me();
    const moderator = can(await demoGrants(s.role), 'comments:moderate');
    const rows = all.filter((c) => c.targetType === type && c.targetId === id && c.status === 'visible').sort(byDate((c) => c.createdAt, 'oldest'));
    const view = (c: StoredComment): CommentItem => {
      const u = users.find((x) => x.id === c.userId);
      const rs = reactions.filter((r) => r.commentId === c.id);
      return {
        id: c.id, body: c.body, createdAt: c.createdAt, parentId: c.parentId ?? null, pinned: !!c.pinned, editedAt: c.editedAt ?? null,
        user: { id: c.userId, name: u?.name ?? 'Conta removida', hue: u?.hue ?? '#6C8CFF', avatar: u?.avatar, ...(u && { handle: personRefOf(u).handle, tag: personRefOf(u).tag }) },
        canDelete: moderator || c.userId === s.userId,
        canEdit: !!s.userId && c.userId === s.userId,
        reactions: { heart: rs.filter((r) => r.kind === 'heart').length, like: rs.filter((r) => r.kind === 'like').length },
        mine: rs.filter((r) => r.userId === s.userId).map((r) => r.kind),
      };
    };
    const top = rows.filter((c) => !c.parentId).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
    const items = top.map((c) => ({ ...view(c), replies: rows.filter((r) => r.parentId === c.id).map(view) }));
    const itemEnabled = target.allowComments !== false;
    return { enabled: openFor(type, itemEnabled, settings.commentsEnabled), globalEnabled: type === 'live' || settings.commentsEnabled, itemEnabled, total: items.reduce((n, c) => n + 1 + (c.replies?.length ?? 0), 0), items, canPin: await demoCanPin(type, id) };
  },
  async create(type: CommentTarget, id: string, body: string, replyTo?: string): Promise<CommentItem> {
    if (API_MODE) {
      const c = await request<CommentItem>('/comments', { method: 'POST', body: { type, id, body, replyTo } });
      emitChange('comments');
      return c;
    }
    const u = requireUser();
    const text = body.trim();
    if (text.length < 2) throw new ApiError('Escreva um comentário.', 400);
    if (text.length > 2000) throw new ApiError('Use até 2000 caracteres.', 400);
    const [settings, target] = await Promise.all([db.settings.get('settings'), demoTarget(type, id)]);
    if (!target) throw new ApiError('Não encontrado', 404);
    if (type === 'live') {
      if (target.allowComments === false) throw new ApiError('O chat está fechado. Ele abre quando a organização liberar.', 403, 'CHAT_CLOSED');
    } else {
      if (!settings.commentsEnabled) throw new ApiError('Os comentários estão desativados na plataforma.', 403, 'COMMENTS_DISABLED');
      if (target.allowComments === false) throw new ApiError('Os comentários estão desativados para este conteúdo.', 403, 'COMMENTS_DISABLED');
    }
    let parent: StoredComment | undefined;
    if (replyTo) {
      parent = (await db.comments.list()).find((x) => x.id === replyTo && x.targetType === type && x.targetId === id && x.status === 'visible');
      if (!parent) throw new ApiError('O comentário que você quer responder não existe mais.', 404);
    }
    const c = await db.comments.create({ id: uid('cmt'), targetType: type, targetId: id, userId: u.userId, body: text, status: 'visible', createdAt: new Date().toISOString(), parentId: parent ? parent.parentId ?? parent.id : null });
    const user = await db.users.get(u.userId);
    if (parent && parent.userId !== u.userId) {
      await db.notifications.create({
        id: uid('ntf'), userId: parent.userId, actorId: u.userId, kind: 'comment_reply',
        title: `${user.name} respondeu ao seu comentário`,
        body: `${target.title}: “${text.slice(0, 140)}${text.length > 140 ? '…' : ''}”`,
        link: `${TARGET_PATH[type]}${target.slug}#comentario-${c.id}`,
        readAt: null, createdAt: new Date().toISOString(),
      });
      emitChange('notifications');
    }
    return { id: c.id, body: c.body, createdAt: c.createdAt, parentId: c.parentId, user: { id: user.id, name: user.name, hue: user.hue, avatar: user.avatar, handle: personRefOf(user).handle, tag: personRefOf(user).tag }, canDelete: true, canEdit: true, pinned: false, reactions: { heart: 0, like: 0 }, mine: [], replies: [] };
  },
  /** The author changes the text; the comment shows "editado" from then on. */
  async edit(commentId: string, body: string): Promise<{ id: string; body: string; editedAt?: string | null }> {
    const text = body.trim();
    if (text.length < 2) throw new ApiError('Escreva um comentário.', 400);
    if (text.length > 2000) throw new ApiError('Use até 2000 caracteres.', 400);
    if (API_MODE) {
      const r = await request<{ id: string; body: string; editedAt?: string | null }>(`/comments/${commentId}`, { method: 'PUT', body: { body: text } });
      emitChange('comments');
      return r;
    }
    const u = requireUser();
    const c = (await db.comments.list()).find((x) => x.id === commentId && x.status === 'visible');
    if (!c) throw new ApiError('Comentário não encontrado.', 404);
    if (c.userId !== u.userId) throw new ApiError('Você só pode editar os seus comentários.', 403);
    if (text === c.body) return { id: c.id, body: c.body, editedAt: c.editedAt };
    const saved = await db.comments.update(c.id, { body: text, editedAt: new Date().toISOString() });
    return { id: saved.id, body: saved.body, editedAt: saved.editedAt };
  },
  /** Pin/unpin a top-level comment (event team on events and the live chat; moderators anywhere). */
  async pin(commentId: string, pinned: boolean) {
    if (API_MODE) {
      await request(`/comments/${commentId}/pin`, { method: 'POST', body: { pinned } });
      emitChange('comments');
      return;
    }
    requireUser();
    const c = (await db.comments.list()).find((x) => x.id === commentId && x.status === 'visible');
    if (!c) throw new ApiError('Comentário não encontrado.', 404);
    if (c.parentId) throw new ApiError('Só comentários principais podem ser fixados, não respostas.', 400);
    if (!(await demoCanPin(c.targetType, c.targetId))) throw new ApiError('Só a organização do evento e a moderação fixam comentários.', 403);
    await db.comments.update(c.id, { pinned });
  },
  /** Heart / thumbs-up: toggles the signed-in person's reaction. */
  async react(commentId: string, kind: ReactionKind): Promise<ReactionState> {
    if (API_MODE) return request<ReactionState>(`/comments/${commentId}/reactions`, { method: 'POST', body: { kind } });
    const u = requireUser();
    const c = (await db.comments.list()).find((x) => x.id === commentId && x.status === 'visible');
    if (!c) throw new ApiError('Comentário não encontrado.', 404);
    const [settings, target] = await Promise.all([db.settings.get('settings'), demoTarget(c.targetType, c.targetId)]);
    if (!target || !openFor(c.targetType, target.allowComments !== false, settings.commentsEnabled)) throw new ApiError('Os comentários estão desativados para este conteúdo.', 403, 'COMMENTS_DISABLED');
    const existing = (await db.reactions.list()).find((r) => r.commentId === commentId && r.userId === u.userId && r.kind === kind);
    if (existing) await db.reactions.remove(existing.id);
    else await db.reactions.create({ id: uid('rct'), commentId, userId: u.userId, kind, createdAt: new Date().toISOString() });
    const all = (await db.reactions.list()).filter((r) => r.commentId === commentId);
    return { reactions: { heart: all.filter((r) => r.kind === 'heart').length, like: all.filter((r) => r.kind === 'like').length }, mine: all.filter((r) => r.userId === u.userId).map((r) => r.kind) };
  },
  async remove(commentId: string) {
    if (API_MODE) {
      await request<void>(`/comments/${commentId}`, { method: 'DELETE' });
      emitChange('comments');
      return;
    }
    const u = requireUser();
    const c = await db.comments.get(commentId);
    if (c.userId !== u.userId && !can(await demoGrants(u.role), 'comments:moderate')) throw new ApiError('Você só pode excluir os seus comentários.', 403);
    const gone = new Set([commentId, ...(await db.comments.list()).filter((x) => x.parentId === commentId).map((x) => x.id)]);
    for (const r of (await db.reactions.list()).filter((r) => gone.has(r.commentId))) await db.reactions.remove(r.id);
    for (const id of gone) await db.comments.remove(id);
  },
  async setStatus(commentId: string, status: 'visible' | 'hidden') {
    if (API_MODE) {
      await request(`/comments/${commentId}`, { method: 'PATCH', body: { status } });
      emitChange('comments');
      return;
    }
    if (!can(await demoGrants(me().role), 'comments:moderate')) throw new ApiError('Você não tem permissão para esta ação.', 403);
    await db.comments.update(commentId, { status });
  },
  /** Moderation list with the title of what each comment refers to. */
  async moderation(params: { status?: 'visible' | 'hidden' | 'all'; q?: string } = {}): Promise<StoredComment[]> {
    if (API_MODE) {
      const qs = new URLSearchParams({ status: params.status ?? 'all', ...(params.q ? { q: params.q } : {}) });
      return request(`/comments/moderation?${qs}`);
    }
    if (!can(await demoGrants(me().role), 'comments:moderate')) throw new ApiError('Você não tem permissão para esta ação.', 403);
    const [all, users, a, n, e] = await Promise.all([db.comments.list(), db.users.list(), db.articles.list(), db.news.list(), db.events.list()]);
    const title = (c: StoredComment) => (c.targetType === 'article' ? a : c.targetType === 'news' ? n : e).find((x) => x.id === c.targetId);
    const q = params.q?.trim().toLowerCase();
    return all
      .filter((c) => (!params.status || params.status === 'all' || c.status === params.status) && (!q || c.body.toLowerCase().includes(q)))
      .sort(byDate((c) => c.createdAt))
      .map((c) => {
        const u = users.find((x) => x.id === c.userId);
        const t = title(c);
        return { ...c, user: u && { id: u.id, name: u.name, email: u.email, hue: u.hue, avatar: u.avatar }, target: t ? { title: t.title, slug: t.slug } : null };
      });
  },
};

/* ================================================================ newsletter editions */
export type CampaignInput = Pick<NewsletterCampaign, 'subject' | 'intro' | 'items'>;

export const campaignsService = {
  async list(): Promise<NewsletterCampaign[]> {
    if (API_MODE) return request('/newsletter/campaigns');
    return (await db.campaigns.list()).sort(byDate((c) => c.createdAt));
  },
  async create(input: CampaignInput): Promise<NewsletterCampaign> {
    if (API_MODE) return request('/newsletter/campaigns', { method: 'POST', body: input });
    if (input.subject.trim().length < 3) throw new ApiError('Informe o assunto.', 400);
    return db.campaigns.create({ id: uid('nl'), ...input, subject: input.subject.trim(), status: 'draft', recipients: 0, sentCount: 0, failedCount: 0, createdAt: new Date().toISOString(), createdById: me().userId ?? undefined });
  },
  async update(id: string, input: Partial<CampaignInput>): Promise<NewsletterCampaign> {
    if (API_MODE) return request(`/newsletter/campaigns/${id}`, { method: 'PATCH', body: input });
    const c = await db.campaigns.get(id);
    if (c.status !== 'draft') throw new ApiError('Edições já enviadas não podem ser alteradas.', 409);
    return db.campaigns.update(id, input);
  },
  async remove(id: string) {
    if (API_MODE) return request<void>(`/newsletter/campaigns/${id}`, { method: 'DELETE' });
    return db.campaigns.remove(id);
  },
  async preview(id: string): Promise<{ subject: string; html: string; text: string }> {
    if (API_MODE) return request(`/newsletter/campaigns/${id}/preview`);
    const c = await db.campaigns.get(id);
    const text = `${c.intro}\n\n(${c.items.length} conteúdo(s) selecionado(s))`;
    const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
    return { subject: c.subject, text, html: `<div style="font-family:Arial;padding:24px"><h1>${esc(c.subject)}</h1><p>${esc(c.intro)}</p></div>` };
  },
  async test(id: string): Promise<MailResult> {
    if (API_MODE) return request(`/newsletter/campaigns/${id}/test`, { method: 'POST' });
    const c = await db.campaigns.get(id);
    const u = await db.users.get(requireUser().userId);
    return { message: `Teste enviado para ${u.email}.`, preview: { to: u.email, subject: `[Teste] ${c.subject}`, text: c.intro } };
  },
  async send(id: string): Promise<{ recipients: number; message: string }> {
    if (API_MODE) {
      const r = await request<{ recipients: number; message: string }>(`/newsletter/campaigns/${id}/send`, { method: 'POST' });
      emitChange('campaigns');
      return r;
    }
    const settings = await db.settings.get('settings');
    if (!settings.newsletterEnabled) throw new ApiError('Ative a newsletter em Configurações antes de enviar.', 403);
    const c = await db.campaigns.get(id);
    if (c.status !== 'draft') throw new ApiError('Esta edição já foi enviada ou está sendo enviada.', 409);
    const subs = (await db.subscribers.list()).filter((s) => !s.unsubscribedAt);
    await db.campaigns.update(id, { status: 'sent', recipients: subs.length, sentCount: subs.length, failedCount: 0, sentAt: new Date().toISOString() });
    return { recipients: subs.length, message: `Enviada para ${subs.length} inscrito(s) (simulado no modo demonstração).` };
  },
  async removeSubscriber(id: string) {
    if (API_MODE) await request<void>(`/subscribers/${id}`, { method: 'DELETE' });
    else await db.subscribers.remove(id);
    emitChange('subscribers');
  },
};

/* ================================================================ files */
export interface StoredFileInfo { url: string; name: string; mime: string; size: number }
const MAX_INLINE = 2 * 1024 * 1024;

/**
 * Keep a file. API mode: uploaded to the server storage (survives reloads and
 * is shared with every visitor). Demo mode: stored inline when small enough.
 */
export async function storeFile(file: File | Blob, name = (file as File).name ?? 'arquivo'): Promise<StoredFileInfo> {
  const mime = file.type || 'application/octet-stream';
  if (API_MODE) {
    const token = tokenStore.get();
    const res = await fetch(`${API_BASE_URL}/uploads`, {
      method: 'POST',
      headers: { 'Content-Type': mime, 'X-File-Name': encodeURIComponent(name), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: file,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(data.error ?? (res.status === 413 ? 'Arquivo grande demais para o servidor.' : res.statusText), res.status);
    return { url: data.url, name: data.name, mime: data.mime, size: data.size };
  }
  if (file.size > MAX_INLINE) throw new ApiError('No modo demonstração (sem servidor) o limite é 2 MB por arquivo. Use um link externo.', 413);
  return { url: await readFileAsDataURL(file as File), name, mime, size: file.size };
}

/** Compress an image in the browser, then store it. */
export async function storeImage(file: File, maxSide = 1400, quality = 0.85, type: 'image/jpeg' | 'image/png' = 'image/jpeg') {
  const { dataUrl, aspect } = await compressImage(file, maxSide, quality, type);
  if (!API_MODE) return { url: dataUrl, aspect };
  const blob = await (await fetch(dataUrl)).blob();
  const ext = type === 'image/png' ? '.png' : '.jpg';
  const stored = await storeFile(blob, file.name.replace(/\.[^.]+$/, '') + ext);
  return { url: stored.url, aspect };
}

/* ================================================================ views */
const counted = new Set<string>();
export const viewsService = {
  /** Count one view per page load (the server also ignores repeats for 30 min). */
  async track(kind: CommentTarget, id: string) {
    const key = `${kind}:${id}`;
    // anonymous statistics: only with consent (Preferências de cookies)
    if (counted.has(key) || !allowed('statistics')) return;
    counted.add(key);
    try {
      if (API_MODE) {
        await request('/views', { method: 'POST', body: { kind, id } });
        return;
      }
      const col = kind === 'article' ? db.articles : kind === 'news' ? db.news : db.events;
      const item = (await (col.list as () => Promise<{ id: string; views?: number }[]>)()).find((x) => x.id === id);
      if (!item) return;
      await (col.update as (id: string, p: { views: number }) => Promise<unknown>)(id, { views: (item.views ?? 0) + 1 });
      const day = new Date().toISOString().slice(0, 10);
      const rowId = `${day}|${kind}|${id}`;
      const row = (await db.dailyViews.list()).find((r) => r.id === rowId);
      if (row) await db.dailyViews.update(rowId, { count: row.count + 1 });
      else await db.dailyViews.create({ id: rowId, day, kind, targetId: id, count: 1 });
    } catch {
      /* counting is best effort */
    }
  },
};

/* ================================================================ stats */
export interface PublicStats { articlesPublished: number; eventsHeld: number; peopleReached: number; contentsAvailable: number }

async function demoPublicStats(now = new Date()): Promise<PublicStats> {
  const [a, n, e, m, u, s, r] = await Promise.all([db.articles.list(), db.news.list(), db.events.list(), db.media.list(), db.users.list(), db.subscribers.list(), db.registrations.list()]);
  const articles = a.filter(isLive).length;
  const people = new Set([
    ...u.filter((x) => x.status !== 'suspended').map((x) => x.email),
    ...s.filter((x) => !x.unsubscribedAt).map((x) => x.email),
    ...r.filter((x) => x.status !== 'cancelled').map((x) => x.email),
  ].map((x) => x.toLowerCase())).size;
  return { articlesPublished: articles, eventsHeld: e.filter((x) => new Date(x.endsAt) < now).length, peopleReached: people, contentsAvailable: articles + n.filter(isLive).length + e.length + m.length };
}

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
function lastMonths(now = new Date()) {
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (11 - i), 1);
    return { key: monthKey(d), label: d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '') };
  });
}
export function perMonth(dates: (string | undefined)[], months: { key: string }[], weights?: number[]) {
  const idx = new Map(months.map((m, i) => [m.key, i]));
  const out = months.map(() => 0);
  dates.forEach((d, i) => {
    if (!d) return;
    const j = idx.get(monthKey(new Date(d)));
    if (j !== undefined) out[j]! += weights?.[i] ?? 1;
  });
  return out;
}
/** % change of the last 30 days over the 30 days before (null = no base to compare). */
export function trend(dates: (string | undefined)[], now = new Date()) {
  const day = 86_400_000;
  const t = now.getTime();
  let cur = 0;
  let prev = 0;
  for (const d of dates) {
    if (!d) continue;
    const x = new Date(d).getTime();
    if (x > t) continue;
    if (x > t - 30 * day) cur++;
    else if (x > t - 60 * day) prev++;
  }
  return prev === 0 ? (cur > 0 ? null : 0) : Math.round(((cur - prev) / prev) * 100);
}

export type DashboardStats = Awaited<ReturnType<typeof demoDashboard>>;

async function demoDashboard(now = new Date()) {
  const months = lastMonths(now);
  const [pub, arts, nws, evs, usr, regs, media, subs, comments, views, cats] = await Promise.all([
    demoPublicStats(now), db.articles.list(), db.news.list(), db.events.list(), db.users.list(), db.registrations.list(), db.media.list(), db.subscribers.list(), db.comments.list(), db.dailyViews.list(), db.categories.list(),
  ]);
  const pubArts = arts.filter(isLive);
  const pubNews = nws.filter(isLive);
  const okRegs = regs.filter((r) => r.status !== 'cancelled');
  const series = {
    articles: perMonth(pubArts.map((a) => a.publishedAt), months),
    news: perMonth(pubNews.map((n) => n.publishedAt), months),
    events: perMonth(evs.map((e) => e.startsAt), months),
    users: perMonth(usr.map((u) => u.createdAt), months),
    registrations: perMonth(okRegs.map((r) => r.createdAt), months),
    views: perMonth(views.map((v) => v.day), months, views.map((v) => v.count)),
  };
  const viewTrend = trend(views.flatMap((v) => Array.from({ length: Math.min(v.count, 500) }, () => v.day)), now);
  return {
    public: pub,
    totals: {
      articles: arts.length, news: nws.length, events: evs.length, users: usr.length, registrations: okRegs.length,
      views: arts.reduce((s, a) => s + a.views, 0) + nws.reduce((s, n) => s + n.views, 0) + evs.reduce((s, e) => s + (e.views ?? 0), 0),
      media: media.length, subscribers: subs.filter((s) => !s.unsubscribedAt).length, comments: comments.length,
    },
    trends: {
      articles: trend(pubArts.map((a) => a.publishedAt), now), news: trend(pubNews.map((n) => n.publishedAt), now), events: trend(evs.map((e) => e.startsAt), now),
      users: trend(usr.map((u) => u.createdAt), now), registrations: trend(okRegs.map((r) => r.createdAt), now), views: viewTrend,
    },
    series,
    growth: months.map((m, i) => ({ label: m.label, views: series.views[i]!, users: series.users[i]! })),
    registrationsByEvent: evs.filter((e) => new Date(e.endsAt) >= now).sort(byDate((e) => e.startsAt, 'oldest')).slice(0, 6)
      .map((e) => ({ label: e.title.split(':')[0]!.slice(0, 22), value: e.registeredCount, capacity: e.capacity })),
    contentByCategory: cats.map((c) => ({ label: c.name, hue: c.hue, value: arts.filter((a) => a.categoryId === c.id).length + nws.filter((x) => x.categoryId === c.id).length })),
    recent: [...arts.map((a) => ({ kind: 'Artigo', id: a.id, title: a.title, status: a.status, date: a.updatedAt })), ...nws.map((x) => ({ kind: 'Notícia', id: x.id, title: x.title, status: x.status, date: x.publishedAt }))]
      .sort(byDate((x) => x.date)).slice(0, 7),
    upcoming: evs.filter((e) => new Date(e.startsAt) > now).sort(byDate((e) => e.startsAt, 'oldest')).slice(0, 5),
  };
}

export const statsService = {
  /** Numbers on the home page (same source as the dashboard). */
  publicStats: (): Promise<PublicStats> => (API_MODE ? request('/stats/public') : demoPublicStats()),
  dashboard: (): Promise<DashboardStats> => (API_MODE ? request('/stats/dashboard') : demoDashboard()),
};
