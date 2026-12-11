/**
 * Notifications (the bell), the "Agora" ticker and the Ao Vivo room.
 * API mode uses the dedicated endpoints; demo mode keeps everything in localStorage.
 */
import type { AppNotification, EventItem, NewsItem, TickerItem } from '@/types';
import { db } from './index';
import { ApiError, API_MODE, request } from './http';
import { emitChange } from './store';
import { session } from './session';
import { isStaff } from '@/utils/permissions';
import { uid } from '@/utils/format';

const me = () => session.get();
const requireUser = () => {
  const s = me();
  if (!s.userId) throw new ApiError('Entre na sua conta para continuar.', 401);
  return s;
};
const requireStaff = () => {
  const s = requireUser();
  if (!isStaff(s.role ?? undefined) || s.role === 'colaborador') throw new ApiError('Você não tem permissão para esta ação.', 403);
  return s;
};
const live = (x: { status: string; publishedAt: string }) => x.status === 'published' || (x.status === 'scheduled' && new Date(x.publishedAt) <= new Date());

/* ================================================================ notifications */
export interface NotificationList { unread: number; items: AppNotification[] }

export const notificationsService = {
  async list(): Promise<NotificationList> {
    if (API_MODE) return request('/notifications');
    const s = requireUser();
    const items = (await db.notifications.list()).filter((n) => n.userId === s.userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30);
    return { unread: items.filter((n) => !n.readAt).length, items };
  },
  async markRead(ids?: string[]): Promise<number> {
    if (API_MODE) {
      const r = await request<{ unread: number }>('/notifications/read', { method: 'POST', body: { ids } });
      emitChange('notifications');
      return r.unread;
    }
    const s = requireUser();
    const mine = (await db.notifications.list()).filter((n) => n.userId === s.userId);
    for (const n of mine) if (!n.readAt && (!ids || ids.includes(n.id))) await db.notifications.update(n.id, { readAt: new Date().toISOString() });
    return (await this.list()).unread;
  },
  async remove(id: string) {
    if (API_MODE) {
      await request<void>(`/notifications/${id}`, { method: 'DELETE' });
      emitChange('notifications');
      return;
    }
    const s = requireUser();
    const n = (await db.notifications.list()).find((x) => x.id === id && x.userId === s.userId);
    if (n) await db.notifications.remove(n.id);
  },
};

/* ================================================================ ticker */
export interface PublicTicker { showNews: boolean; items: { id: string; text: string; url?: string }[]; news: Pick<NewsItem, 'id' | 'slug' | 'title' | 'publishedAt'>[] }
export interface TickerInput { text: string; url?: string | null; active?: boolean; startsAt?: string | null; endsAt?: string | null }

const onAirNow = (t: TickerItem, now = Date.now()) => t.active && (!t.startsAt || Date.parse(t.startsAt) <= now) && (!t.endsAt || Date.parse(t.endsAt) >= now);
function checkTicker(i: Partial<TickerInput>) {
  if (i.text !== undefined && (i.text.trim().length < 2 || i.text.length > 200)) throw new ApiError('Escreva um texto de 2 a 200 caracteres.', 400);
  if (i.url && !/^(https?:\/\/|\/)/.test(i.url)) throw new ApiError('O link deve começar com https:// ou /', 400);
  if (i.startsAt && i.endsAt && Date.parse(i.endsAt) <= Date.parse(i.startsAt)) throw new ApiError('O fim deve ser depois do início.', 400);
}

export const tickerService = {
  async public(): Promise<PublicTicker> {
    if (API_MODE) return request('/ticker');
    const [settings, items, news] = await Promise.all([db.settings.get('settings'), db.ticker.list(), db.news.list()]);
    const showNews = settings.tickerShowNews !== false;
    return {
      showNews,
      items: items.filter((t) => onAirNow(t)).sort((a, b) => a.position - b.position).map((t) => ({ id: t.id, text: t.text, url: t.url ?? undefined })),
      news: showNews ? news.filter(live).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 6).map(({ id, slug, title, publishedAt }) => ({ id, slug, title, publishedAt })) : [],
    };
  },
  async all(): Promise<{ showNews: boolean; items: TickerItem[] }> {
    if (API_MODE) return request('/ticker/all');
    requireStaff();
    const [settings, items] = await Promise.all([db.settings.get('settings'), db.ticker.list()]);
    return { showNews: settings.tickerShowNews !== false, items: items.sort((a, b) => a.position - b.position) };
  },
  async create(input: TickerInput): Promise<TickerItem> {
    checkTicker(input);
    if (API_MODE) {
      const t = await request<TickerItem>('/ticker', { method: 'POST', body: input });
      emitChange('ticker');
      return t;
    }
    requireStaff();
    const items = await db.ticker.list();
    return db.ticker.create({ id: uid('tck'), text: input.text.trim(), url: input.url || null, active: input.active ?? true, startsAt: input.startsAt || null, endsAt: input.endsAt || null, position: Math.max(0, ...items.map((i) => i.position)) + 1, createdAt: new Date().toISOString() });
  },
  async update(id: string, patch: Partial<TickerInput>): Promise<TickerItem> {
    checkTicker(patch);
    if (API_MODE) {
      const t = await request<TickerItem>(`/ticker/${id}`, { method: 'PATCH', body: patch });
      emitChange('ticker');
      return t;
    }
    requireStaff();
    return db.ticker.update(id, { ...patch, ...(patch.url !== undefined && { url: patch.url || null }) } as Partial<TickerItem>);
  },
  async remove(id: string) {
    if (API_MODE) {
      await request<void>(`/ticker/${id}`, { method: 'DELETE' });
      emitChange('ticker');
      return;
    }
    requireStaff();
    await db.ticker.remove(id);
  },
  async reorder(ids: string[]) {
    if (API_MODE) {
      await request('/ticker/order', { method: 'PUT', body: { ids } });
      emitChange('ticker');
      return;
    }
    requireStaff();
    for (const [position, id] of ids.entries()) await db.ticker.update(id, { position });
  },
  async setShowNews(showNews: boolean) {
    if (API_MODE) {
      await request('/ticker/options', { method: 'PUT', body: { showNews } });
      emitChange('settings');
      emitChange('ticker');
      return;
    }
    requireStaff();
    await db.settings.update('settings', { tickerShowNews: showNews });
  },
};

/* ================================================================ Ao Vivo */
export type LiveEvent = Pick<EventItem, 'id' | 'slug' | 'title' | 'summary' | 'cover' | 'type' | 'modality' | 'startsAt' | 'endsAt' | 'liveVisibility' | 'organizer' | 'speakers'> & { onAir: boolean };
export interface LiveRoom {
  id: string;
  slug: string;
  onAir: boolean;
  ended: boolean;
  visibility: 'public' | 'registered';
  canWatch: boolean;
  reason?: 'login' | 'registration';
  streamUrl?: string;
  certificate: { open: boolean; code?: string };
  /** certificates are turned on for the event (needed to release the QR code) */
  certificateEnabled?: boolean;
  chatOpen?: boolean;
  /** this person runs the room (team, editors, the event's speakers) */
  canRun?: boolean;
}
/** The room opens 15 minutes before the start. */
export const SOON_MS = 15 * 60_000;
const isOnAir = (e: Pick<EventItem, 'startsAt' | 'endsAt'>, now = Date.now()) => Date.parse(e.startsAt) - SOON_MS <= now && now <= Date.parse(e.endsAt);

export const liveService = {
  async list(): Promise<{ now: LiveEvent[]; upcoming: LiveEvent[] }> {
    if (API_MODE) return request('/live');
    const now = Date.now();
    const rows = (await db.events.list())
      .filter((e) => e.streamUrl && Date.parse(e.endsAt) >= now && Date.parse(e.startsAt) <= now + 7 * 86_400_000)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map(({ id, slug, title, summary, cover, type, modality, startsAt, endsAt, liveVisibility, organizer, speakers }) => ({ id, slug, title, summary, cover, type, modality, startsAt, endsAt, liveVisibility: liveVisibility ?? 'public', organizer, speakers, onAir: isOnAir({ startsAt, endsAt }, now) }));
    return { now: rows.filter((e) => e.onAir), upcoming: rows.filter((e) => !e.onAir) };
  },
  async room(idOrSlug: string): Promise<LiveRoom> {
    if (API_MODE) return request(`/live/${encodeURIComponent(idOrSlug)}`);
    const e = (await db.events.list()).find((x) => x.id === idOrSlug || x.slug === idOrSlug);
    if (!e || !e.streamUrl) throw new ApiError('Esta transmissão não existe.', 404);
    const s = me();
    const user = s.userId ? (await db.users.list()).find((u) => u.id === s.userId) : undefined;
    const registered = !!user && (await db.registrations.list()).some((r) => r.eventId === e.id && r.status === 'confirmed' && (r.userId === user.id || r.email === user.email));
    const profiles = (e.speakers ?? []).map((sp) => sp.profileId).filter(Boolean) as string[];
    const speaker = !!user && profiles.length > 0 && (await db.authors.list()).some((a) => profiles.includes(a.id) && (a as { userId?: string }).userId === user.id);
    const manager = !!user && (user.role === 'superadmin' || user.role === 'admin' || user.role === 'editor' || e.createdById === user.id || speaker);
    const visibility = e.liveVisibility ?? 'public';
    const canWatch = visibility === 'public' || manager || registered;
    const open = !!e.certificateEnabled && !!e.liveCertificateOpen && !!e.certificateCode;
    return {
      id: e.id, slug: e.slug, onAir: isOnAir(e), ended: Date.now() > Date.parse(e.endsAt), visibility, canWatch,
      reason: canWatch ? undefined : user ? 'registration' : 'login',
      streamUrl: canWatch ? e.streamUrl ?? undefined : undefined,
      certificate: open ? (manager || registered ? { open: true, code: e.certificateCode } : { open: true }) : { open: false },
      certificateEnabled: !!e.certificateEnabled && !!e.certificateCode,
      chatOpen: !!e.liveChatOpen,
      canRun: manager,
    };
  },
  /** Open/close the chat or release the certificate QR code, from the room. */
  async controls(idOrSlug: string, input: { chatOpen?: boolean; certificateOpen?: boolean }): Promise<{ chatOpen: boolean; certificateOpen: boolean }> {
    if (API_MODE) {
      const r = await request<{ chatOpen: boolean; certificateOpen: boolean }>(`/live/${encodeURIComponent(idOrSlug)}/controls`, { method: 'PUT', body: input });
      emitChange('events');
      return r;
    }
    const room = await this.room(idOrSlug);
    if (!room.canRun) throw new ApiError('Só a organização e os palestrantes do evento controlam a sala.', 403);
    if (input.certificateOpen && !room.certificateEnabled) throw new ApiError('Ative os certificados do evento no painel antes de liberar o QR Code.', 400);
    const e = await db.events.update(room.id, { ...(input.chatOpen !== undefined && { liveChatOpen: input.chatOpen }), ...(input.certificateOpen !== undefined && { liveCertificateOpen: input.certificateOpen }) });
    emitChange('events');
    return { chatOpen: !!e.liveChatOpen, certificateOpen: !!e.liveCertificateOpen };
  },
};
