/**
 * Notifications (the bell), the "Agora" ticker and the Ao Vivo room.
 * API mode uses the dedicated endpoints; demo mode keeps everything in localStorage.
 */
import type { AppNotification, EventItem, LiveAttendanceRow, LiveCheckin, NewsItem, Registration, TickerItem, User } from '@/types';
import { db } from './index';
import { ApiError, API_MODE, request } from './http';
import { emitChange } from './store';
import { session } from './session';
import { isStaff } from '@/utils/permissions';
import { uid } from '@/utils/format';
import { demoIsEventTeam, eventSeconds, MAX_HEARTBEAT_GAP, requiredWatchSeconds } from './eventTeam';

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
/** Online attendance of the signed-in person. */
export interface MyLiveAttendance {
  seconds: number;
  checkins: LiveCheckin[];
  attended: boolean;
  registered: boolean;
  /** attendance by watched time can count: confirmed registration, or automatic registration turned on
   *  (the "Confirmar presença" button is only for `registered`) */
  canConfirm: boolean;
  /** already checked in since the organizers last opened the check-in */
  checkedIn: boolean;
}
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
  /** "Confirmar presença" button open to viewers */
  checkinOpen?: boolean;
  /** people without a registration get one when they reach the attendance */
  autoRegister?: boolean;
  /** share of the event (%) that confirms attendance automatically */
  attendancePercent?: number;
  requiredSeconds?: number;
  me?: MyLiveAttendance;
  /** this person runs the room (team, committee, editors, the event's speakers) */
  canRun?: boolean;
}
export interface LiveControls { chatOpen?: boolean; certificateOpen?: boolean; checkinOpen?: boolean; autoRegister?: boolean }
export interface LiveAttendance { totalSeconds: number; requiredSeconds?: number; percent?: number; rows: LiveAttendanceRow[] }

/** The room opens 15 minutes before the start. */
export const SOON_MS = 15 * 60_000;
const isOnAir = (e: Pick<EventItem, 'startsAt' | 'endsAt'>, now = Date.now()) => Date.parse(e.startsAt) - SOON_MS <= now && now <= Date.parse(e.endsAt);

/* ---- demo helpers ---- */
const signedInUser = async () => {
  const s = me();
  return s.userId ? (await db.users.list()).find((u) => u.id === s.userId) : undefined;
};
const findLive = async (idOrSlug: string) => {
  const e = (await db.events.list()).find((x) => x.id === idOrSlug || x.slug === idOrSlug);
  if (!e || !e.streamUrl) throw new ApiError('Esta transmissão não existe.', 404);
  return e;
};
const isMine = (r: Registration, u: User) => r.userId === u.id || r.email.toLowerCase() === u.email.toLowerCase();
async function demoAccess(e: EventItem, user: User | undefined) {
  const registered = !!user && (await db.registrations.list()).some((r) => r.eventId === e.id && r.status === 'confirmed' && isMine(r, user));
  const manager = await demoIsEventTeam(e, user);
  const canWatch = (e.liveVisibility ?? 'public') === 'public' || manager || registered;
  return { registered, manager, canWatch };
}
async function demoMine(e: EventItem, u: User): Promise<MyLiveAttendance> {
  const w = (await db.liveWatches.list()).find((x) => x.eventId === e.id && x.userId === u.id);
  const reg = (await db.registrations.list()).find((r) => r.eventId === e.id && r.status === 'confirmed' && isMine(r, u));
  const checkins = w?.checkins ?? [];
  const round = e.liveCheckinOpenedAt;
  return { seconds: w?.seconds ?? 0, checkins, attended: !!reg?.attended, registered: !!reg, canConfirm: !!reg || !!e.liveAutoRegister, checkedIn: !!round && checkins.some((c) => c.round === round) };
}
/** Confirms attendance of confirmed registrations; others only with the automatic registration on (same as the API). */
async function demoMarkAttended(e: EventItem, u: User) {
  const reg = (await db.registrations.list()).find((r) => r.eventId === e.id && r.status !== 'cancelled' && isMine(r, u));
  if (reg?.status === 'confirmed' && reg.attended) return;
  if (reg?.status !== 'confirmed' && !e.liveAutoRegister) return;
  if (reg) await db.registrations.update(reg.id, { attended: true, status: 'confirmed' });
  else await db.registrations.create({ id: uid('reg'), eventId: e.id, userId: u.id, name: u.name, email: u.email, createdAt: new Date().toISOString(), status: 'confirmed', attended: true, code: `HZ-${Math.random().toString(36).slice(2, 7).toUpperCase()}` });
  if (reg?.status !== 'confirmed') {
    const fresh = await db.events.get(e.id);
    await db.events.update(e.id, { registeredCount: fresh.registeredCount + 1 });
  }
  emitChange('registrations');
}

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
    const e = await findLive(idOrSlug);
    const user = await signedInUser();
    const { registered, manager, canWatch } = await demoAccess(e, user);
    const visibility = e.liveVisibility ?? 'public';
    const open = !!e.certificateEnabled && !!e.liveCertificateOpen && !!e.certificateCode;
    return {
      id: e.id, slug: e.slug, onAir: isOnAir(e), ended: Date.now() > Date.parse(e.endsAt), visibility, canWatch,
      reason: canWatch ? undefined : user ? 'registration' : 'login',
      streamUrl: canWatch ? e.streamUrl ?? undefined : undefined,
      certificate: open ? (manager || registered ? { open: true, code: e.certificateCode } : { open: true }) : { open: false },
      certificateEnabled: !!e.certificateEnabled && !!e.certificateCode,
      chatOpen: !!e.liveChatOpen,
      checkinOpen: !!e.liveCheckinOpen,
      autoRegister: !!e.liveAutoRegister,
      attendancePercent: e.liveAttendancePercent ?? undefined,
      requiredSeconds: requiredWatchSeconds(e) ?? undefined,
      me: user && canWatch ? await demoMine(e, user) : undefined,
      canRun: manager,
    };
  },
  /** Open/close the chat or the check-in, or release the certificate QR code, from the room. */
  async controls(idOrSlug: string, input: LiveControls): Promise<Required<LiveControls>> {
    if (API_MODE) {
      const r = await request<Required<LiveControls>>(`/live/${encodeURIComponent(idOrSlug)}/controls`, { method: 'PUT', body: input });
      emitChange('events');
      return r;
    }
    const room = await this.room(idOrSlug);
    if (!room.canRun) throw new ApiError('Só a organização e os palestrantes do evento controlam a sala.', 403);
    if (input.certificateOpen && !room.certificateEnabled) throw new ApiError('Ative os certificados do evento no painel antes de liberar o QR Code.', 400);
    const e = await db.events.update(room.id, {
      ...(input.chatOpen !== undefined && { liveChatOpen: input.chatOpen }),
      ...(input.certificateOpen !== undefined && { liveCertificateOpen: input.certificateOpen }),
      ...(input.checkinOpen !== undefined && { liveCheckinOpen: input.checkinOpen }),
      ...(input.checkinOpen && !(await db.events.get(room.id)).liveCheckinOpen && { liveCheckinOpenedAt: new Date().toISOString() }),
      ...(input.autoRegister !== undefined && { liveAutoRegister: input.autoRegister }),
    });
    emitChange('events');
    return { chatOpen: !!e.liveChatOpen, certificateOpen: !!e.liveCertificateOpen, checkinOpen: !!e.liveCheckinOpen, autoRegister: !!e.liveAutoRegister };
  },
  /** Heartbeat of the room while the stream is on screen: counts the time watched. */
  async heartbeat(eventId: string): Promise<MyLiveAttendance & { onAir: boolean }> {
    if (API_MODE) return request(`/live/${encodeURIComponent(eventId)}/heartbeat`, { method: 'POST' });
    const s = requireUser();
    const e = await findLive(eventId);
    const user = await db.users.get(s.userId!);
    if (!(await demoAccess(e, user)).canWatch) throw new ApiError('Esta transmissão é só para inscritos.', 403, 'LIVE_PRIVATE');
    const now = new Date();
    const onAir = Date.parse(e.startsAt) <= now.getTime() && now.getTime() <= Date.parse(e.endsAt);
    if (onAir) {
      const prev = (await db.liveWatches.list()).find((x) => x.eventId === e.id && x.userId === user.id);
      if (prev) {
        const gap = Math.round((now.getTime() - Date.parse(prev.lastSeenAt)) / 1000);
        const seconds = Math.min(eventSeconds(e), prev.seconds + (gap > 0 ? Math.min(gap, MAX_HEARTBEAT_GAP) : 0));
        await db.liveWatches.update(prev.id, { seconds, lastSeenAt: now.toISOString() });
        const required = requiredWatchSeconds(e);
        if (required !== null && seconds >= required) await demoMarkAttended(e, user);
      } else {
        await db.liveWatches.create({ id: uid('lw'), eventId: e.id, userId: user.id, seconds: 0, firstSeenAt: now.toISOString(), lastSeenAt: now.toISOString(), checkins: [] });
      }
    }
    return { onAir, ...(await demoMine(e, user)) };
  },
  /** "Confirmar presença" during the part of the event happening now. */
  async checkin(eventId: string, itemId?: string): Promise<MyLiveAttendance> {
    if (API_MODE) {
      const r = await request<MyLiveAttendance>(`/live/${encodeURIComponent(eventId)}/checkin`, { method: 'POST', body: { itemId } });
      emitChange('registrations');
      return r;
    }
    const s = requireUser();
    const e = await findLive(eventId);
    const user = await db.users.get(s.userId!);
    if (!(await demoAccess(e, user)).canWatch) throw new ApiError('Esta transmissão é só para inscritos.', 403, 'LIVE_PRIVATE');
    const now = Date.now();
    const round = e.liveCheckinOpenedAt;
    if (!e.liveCheckinOpen || !round) throw new ApiError('A confirmação de presença não está aberta agora.', 409, 'CHECKIN_CLOSED');
    if (now < Date.parse(e.startsAt) - SOON_MS || now > Date.parse(e.endsAt)) throw new ApiError('A confirmação de presença só vale durante o evento.', 409, 'CHECKIN_CLOSED');
    const registered = (await db.registrations.list()).some((r) => r.eventId === e.id && r.status === 'confirmed' && isMine(r, user));
    // the button skips the watched time: confirmed registrations only, even with the automatic registration on
    if (!registered) throw new ApiError('Só quem tem inscrição confirmada no evento registra presença pelo botão.', 403, 'REGISTRATION_REQUIRED');
    const item = e.schedule.find((x) => x.id === itemId);
    const prev = (await db.liveWatches.list()).find((x) => x.eventId === e.id && x.userId === user.id);
    const checkins = prev?.checkins ?? [];
    if (!checkins.some((c) => c.round === round)) {
      const next = [...checkins, { at: new Date(now).toISOString(), round, ...(item && { itemId: item.id, label: item.title }) }];
      if (prev) await db.liveWatches.update(prev.id, { checkins: next });
      else await db.liveWatches.create({ id: uid('lw'), eventId: e.id, userId: user.id, seconds: 0, firstSeenAt: new Date().toISOString(), lastSeenAt: new Date().toISOString(), checkins: next });
    }
    await demoMarkAttended(e, user);
    return demoMine(e, user);
  },
  /** Organizers: who watched online, for how long, and their check-ins. */
  async attendance(eventId: string): Promise<LiveAttendance> {
    if (API_MODE) return request(`/live/${encodeURIComponent(eventId)}/attendance`);
    const e = (await db.events.list()).find((x) => x.id === eventId || x.slug === eventId);
    if (!e) throw new ApiError('Evento não encontrado.', 404);
    if (!(await demoIsEventTeam(e, await signedInUser()))) throw new ApiError('Só a organização do evento vê a participação online.', 403);
    const [watches, users, regs] = await Promise.all([db.liveWatches.list(), db.users.list(), db.registrations.list()]);
    const rows = watches.filter((w) => w.eventId === e.id).sort((a, b) => b.seconds - a.seconds).flatMap((w): LiveAttendanceRow[] => {
      const u = users.find((x) => x.id === w.userId);
      if (!u) return [];
      return [{ userId: u.id, name: u.name, email: u.email, hue: u.hue, avatar: u.avatar, seconds: w.seconds, firstSeenAt: w.firstSeenAt, lastSeenAt: w.lastSeenAt, checkins: w.checkins, attended: regs.some((r) => r.eventId === e.id && r.status === 'confirmed' && isMine(r, u) && !!r.attended) }];
    });
    return { totalSeconds: eventSeconds(e), requiredSeconds: requiredWatchSeconds(e) ?? undefined, percent: e.liveAttendancePercent ?? undefined, rows };
  },
};
