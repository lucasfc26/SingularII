import { beforeEach, describe, expect, it } from 'vitest';
import { authService, db, peopleService, personRefOf, usersService } from './index';
import { personTo } from '@/utils/people';
import { commentsService } from './platform';
import { liveService, notificationsService, tickerService } from './community';
import { session } from './session';
import { parseVideoUrl, isEmbeddable } from '@/utils/video';
import { countdown, currentScheduleIndex } from '@/utils/live';
import { dateLabel, dayLabel, eventDays, groupSchedule, isMultiDay } from '@/utils/schedule';
import type { EventItem } from '@/types';
import { pageForPath } from '@/utils/permissions';

/** Replies, reactions, notifications, ticker, Ao Vivo and video links (demo mode, same rules as the API). */
const as = async (email: string) => {
  const u = await authService.login(email, 'cosmos123');
  session.set(u.id, u.role);
  return u;
};
const SUPER = 'admin@singularii.ciencia';
const EDITOR = 'editora@singularii.ciencia';
const COLAB = 'colaborador@singularii.ciencia';
const READER = 'leitor@singularii.ciencia';

beforeEach(async () => {
  localStorage.clear();
  session.set(null, null);
  await db.settings.update('settings', { commentsEnabled: true });
});

const liveArticle = async () => (await db.articles.list()).find((a) => a.status === 'published')!;

describe('video links', () => {
  it('recognizes YouTube (watch, short, shorts, live, embed) and builds a privacy-friendly embed', () => {
    for (const u of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ', 'https://youtube.com/shorts/dQw4w9WgXcQ', 'https://www.youtube.com/live/dQw4w9WgXcQ?si=x', 'https://www.youtube.com/embed/dQw4w9WgXcQ']) {
      const v = parseVideoUrl(u)!;
      expect(v.provider).toBe('youtube');
      expect(v.id).toBe('dQw4w9WgXcQ');
      expect(v.embed).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
      expect(v.watch).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    }
  });
  it('keeps the start time', () => {
    expect(parseVideoUrl('https://youtu.be/dQw4w9WgXcQ?t=1m30s')!.embed).toContain('start=90');
    expect(parseVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42')!.watch).toContain('t=42s');
  });
  it('recognizes Vimeo and video files; refuses anything else', () => {
    expect(parseVideoUrl('https://vimeo.com/76979871')!.embed).toBe('https://player.vimeo.com/video/76979871?autoplay=1&dnt=1');
    expect(parseVideoUrl('https://cdn.example.org/aula.mp4')!.provider).toBe('file');
    expect(parseVideoUrl('/api/uploads/abc')!.provider).toBe('file');
    expect(isEmbeddable('https://meet.google.com/abc-defg-hij')).toBe(false);
    expect(isEmbeddable('javascript:alert(1)')).toBe(false);
    expect(isEmbeddable('')).toBe(false);
  });
});

describe('comment replies, reactions and notifications', () => {
  it('a reply joins the thread and notifies who was answered (never yourself)', async () => {
    const a = await liveArticle();
    await as(READER);
    const root = await commentsService.create('article', a.id, 'Pergunta do leitor');
    await commentsService.create('article', a.id, 'eu mesmo complementando', root.id);
    expect((await notificationsService.list()).unread).toBe(0);

    await as(EDITOR);
    const reply = await commentsService.create('article', a.id, 'Resposta da editora', root.id);
    await as(COLAB);
    const deep = await commentsService.create('article', a.id, 'concordo', reply.id);
    expect(deep.parentId).toBe(root.id); // one level of nesting

    const thread = (await commentsService.list('article', a.id)).items.find((c) => c.id === root.id)!;
    expect(thread.replies!.map((r) => r.body).sort()).toEqual(['Resposta da editora', 'concordo', 'eu mesmo complementando']);

    await as(READER);
    const n = await notificationsService.list();
    expect(n.unread).toBe(1);
    expect(n.items[0]!.link).toBe(`/artigos/${a.slug}#comentario-${reply.id}`);
    expect(await notificationsService.markRead()).toBe(0);
    await as(EDITOR);
    expect((await notificationsService.list()).unread).toBe(1);
  });
  it('heart and thumbs-up toggle, one of each per person', async () => {
    const a = await liveArticle();
    await as(READER);
    const c = await commentsService.create('article', a.id, 'Reaja a isto');
    await as(COLAB);
    expect(await commentsService.react(c.id, 'heart')).toEqual({ reactions: { heart: 1, like: 0 }, mine: ['heart'] });
    expect((await commentsService.react(c.id, 'like')).reactions).toEqual({ heart: 1, like: 1 });
    expect(await commentsService.react(c.id, 'heart')).toEqual({ reactions: { heart: 0, like: 1 }, mine: ['like'] });
    session.set(null, null);
    await expect(commentsService.react(c.id, 'heart')).rejects.toMatchObject({ status: 401 });
  });
  it('reactions follow the comments switch', async () => {
    const a = await liveArticle();
    await as(READER);
    const c = await commentsService.create('article', a.id, 'Antes de fechar');
    await db.settings.update('settings', { commentsEnabled: false });
    await expect(commentsService.react(c.id, 'like')).rejects.toMatchObject({ status: 403 });
  });
  it('deleting a comment removes its replies', async () => {
    const a = await liveArticle();
    await as(READER);
    const root = await commentsService.create('article', a.id, 'Raiz');
    await as(EDITOR);
    await commentsService.create('article', a.id, 'Resposta', root.id);
    await as(SUPER);
    await commentsService.remove(root.id);
    expect((await db.comments.list()).filter((c) => c.parentId === root.id)).toHaveLength(0);
  });
});

describe('ticker ("Agora")', () => {
  it('only active texts on air, before the news; the news can be turned off', async () => {
    await as(EDITOR);
    await tickerService.create({ text: 'Inscrições abertas', url: '/eventos' });
    await tickerService.create({ text: 'Desligado', active: false });
    await tickerService.create({ text: 'Amanhã', startsAt: new Date(Date.now() + 86_400_000).toISOString() });
    let pub = await tickerService.public();
    expect(pub.items.map((i) => i.text)).toEqual(['Inscrições abertas']);
    expect(pub.news.length).toBeGreaterThan(0);
    await tickerService.setShowNews(false);
    pub = await tickerService.public();
    expect(pub.news).toEqual([]);
  });
  it('refuses bad links and readers', async () => {
    await as(EDITOR);
    await expect(tickerService.create({ text: 'oi oi', url: 'javascript:alert(1)' })).rejects.toMatchObject({ status: 400 });
    await as(READER);
    await expect(tickerService.create({ text: 'hack' })).rejects.toMatchObject({ status: 403 });
  });
  it('has its own panel page', () => expect(pageForPath('/admin/faixa-agora')?.key).toBe('page:ticker'));
});

describe('Ao Vivo', () => {
  const setup = async (patch: Record<string, unknown>) => {
    const ev = (await db.events.list())[0]!;
    const now = Date.now();
    await db.events.update(ev.id, { startsAt: new Date(now - 10 * 60_000).toISOString(), endsAt: new Date(now + 60 * 60_000).toISOString(), streamUrl: 'https://youtu.be/dQw4w9WgXcQ', certificateEnabled: true, certificateCode: 'LIVE-1', liveCertificateOpen: false, liveVisibility: 'public', ...patch });
    return ev;
  };
  it('lists what is on air without the stream link', async () => {
    const ev = await setup({});
    const r = await liveService.list();
    const item = r.now.find((e) => e.id === ev.id)!;
    expect(item.onAir).toBe(true);
    expect((item as Record<string, unknown>).streamUrl).toBeUndefined();
  });
  it('registered-only: visitors and people without registration cannot watch', async () => {
    const ev = await setup({ liveVisibility: 'registered' });
    let room = await liveService.room(ev.slug);
    expect(room).toMatchObject({ canWatch: false, reason: 'login' });
    expect(room.streamUrl).toBeUndefined();
    const reader = await as(READER);
    await db.registrations.create({ id: 'reg-live', eventId: ev.id, userId: reader.id, name: reader.name, email: reader.email, status: 'confirmed', code: 'R-LIVE', createdAt: new Date().toISOString() } as never);
    room = await liveService.room(ev.slug);
    expect(room).toMatchObject({ canWatch: true, streamUrl: 'https://youtu.be/dQw4w9WgXcQ' });
    await as(COLAB);
    expect((await liveService.room(ev.slug)).canWatch).toBe(false); // not registered, doesn't run the event
    await as(SUPER);
    expect((await liveService.room(ev.slug)).canWatch).toBe(true); // organizers
  });
  it('certificate code only after release, only for registered people', async () => {
    const ev = await setup({});
    const reader = await as(READER);
    await db.registrations.create({ id: 'reg-live2', eventId: ev.id, userId: reader.id, name: reader.name, email: reader.email, status: 'confirmed', code: 'R-LIVE2', createdAt: new Date().toISOString() } as never);
    expect((await liveService.room(ev.slug)).certificate).toEqual({ open: false });
    await db.events.update(ev.id, { liveCertificateOpen: true });
    expect((await liveService.room(ev.slug)).certificate).toEqual({ open: true, code: 'LIVE-1' });
    session.set(null, null);
    expect((await liveService.room(ev.slug)).certificate).toEqual({ open: true });
  });
  it('countdown and current schedule item', () => {
    expect(countdown(0)).toBe('agora');
    expect(countdown(65_000)).toBe('1 min 05 s');
    expect(countdown(2 * 3600_000 + 14 * 60_000)).toBe('2 h 14 min');
    const start = new Date(); start.setHours(19, 0, 0, 0);
    const end = new Date(start); end.setHours(22);
    const at = new Date(start); at.setHours(20, 10);
    expect(currentScheduleIndex([{ time: '19:00' }, { time: '20:00' }, { time: '21:00' }], start.toISOString(), end.toISOString(), at.getTime())).toBe(1);
    expect(currentScheduleIndex([{ time: '19:00' }], start.toISOString(), end.toISOString(), start.getTime() - 1)).toBe(-1);
  });
});

describe('chat do Ao Vivo', () => {
  const live = async () => {
    const ev = (await db.events.list())[0]!;
    const now = Date.now();
    await db.events.update(ev.id, { startsAt: new Date(now - 60_000).toISOString(), endsAt: new Date(now + 3600_000).toISOString(), streamUrl: 'https://youtu.be/dQw4w9WgXcQ', liveChatOpen: false, liveVisibility: 'public' });
    return ev;
  };
  it('closed until the team opens it; independent of the comments setting', async () => {
    const ev = await live();
    await db.settings.update('settings', { commentsEnabled: false });
    await as(READER);
    expect((await commentsService.list('live', ev.id)).enabled).toBe(false);
    await expect(commentsService.create('live', ev.id, 'Oi pessoal')).rejects.toMatchObject({ status: 403, code: 'CHAT_CLOSED' });
    await expect(liveService.controls(ev.id, { chatOpen: true })).rejects.toMatchObject({ status: 403 });
    await as(EDITOR);
    expect((await liveService.room(ev.slug)).canRun).toBe(true);
    await liveService.controls(ev.id, { chatOpen: true });
    await as(READER);
    const m = await commentsService.create('live', ev.id, 'Pergunta pelo chat');
    expect((await commentsService.list('live', ev.id)).items.map((c) => c.id)).toContain(m.id);
    expect((await liveService.room(ev.slug)).chatOpen).toBe(true);
  });
});

describe('programação em vários dias', () => {
  it('groups by day and finds the item happening now across days', () => {
    const start = new Date(2026, 11, 12, 9, 0);
    const end = new Date(2026, 11, 13, 18, 0);
    const ev = { startsAt: start.toISOString(), endsAt: end.toISOString(), schedule: [
      { id: 'b', date: '2026-12-13', time: '09:00', title: 'Dia 2' },
      { id: 'a', time: '10:00', title: 'Dia 1, tarde' },
      { id: 'c', time: '09:00', title: 'Abertura' },
    ] };
    expect(isMultiDay(ev)).toBe(true);
    expect(eventDays(ev)).toEqual(['2026-12-12', '2026-12-13']);
    const days = groupSchedule(ev);
    expect(days.map((d) => d.date)).toEqual(['2026-12-12', '2026-12-13']);
    expect(days[0]!.items.map((x) => x.item.id)).toEqual(['c', 'a']);
    expect(currentScheduleIndex(ev.schedule, ev.startsAt, ev.endsAt, new Date(2026, 11, 12, 15, 0).getTime())).toBe(1);
    expect(currentScheduleIndex(ev.schedule, ev.startsAt, ev.endsAt, new Date(2026, 11, 13, 9, 30).getTime())).toBe(0);
    expect(dayLabel('2026-12-13', ev)).toMatch(/^Dia 2 · /);
    // weekly course: days are counted among the days with activities (1, 2, 3…, not 1, 8, 15…)
    const weekly = { startsAt: new Date(2027, 0, 2, 9).toISOString(), endsAt: new Date(2027, 0, 23, 12).toISOString(), schedule: [
      { id: 'w1', time: '09:00', title: 'Aula 1' },
      { id: 'w2', date: '2027-01-09', time: '09:00', title: 'Aula 2' },
      { id: 'w3', date: '2027-01-16', time: '09:00', title: 'Aula 3' },
    ] };
    expect(dayLabel('2027-01-09', weekly)).toMatch(/^Dia 2 · /);
    expect(dayLabel('2027-01-16', weekly)).toMatch(/^Dia 3 · /);
    expect(dateLabel('2027-01-09', true)).toMatch(/09\/01/);
  });
});

describe('comentários fixados e editados', () => {
  it('the author edits (marked as edited); the event committee pins on the event page', async () => {
    const ev = (await db.events.list())[0]!;
    const reader = await as(READER);
    const c = await commentsService.create('event', ev.id, 'Texto original');
    const other = await commentsService.create('event', ev.id, 'Outro comentário');
    await commentsService.edit(c.id, 'Texto corrigido');
    let list = await commentsService.list('event', ev.id);
    expect(list.items.find((x) => x.id === c.id)).toMatchObject({ body: 'Texto corrigido', canEdit: true });
    expect(list.items.find((x) => x.id === c.id)!.editedAt).toBeTruthy();
    expect(list.canPin).toBe(false);
    await expect(commentsService.pin(other.id, true)).rejects.toMatchObject({ status: 403 });

    const colab = await as(COLAB);
    await expect(commentsService.edit(c.id, 'invasão')).rejects.toMatchObject({ status: 403 });
    await db.events.update(ev.id, { committee: [{ id: 'cm1', userId: colab.id, role: 'coordinator', name: colab.name }] });
    expect((await commentsService.list('event', ev.id)).canPin).toBe(true);
    await commentsService.pin(other.id, true);
    list = await commentsService.list('event', ev.id);
    expect(list.items[0]).toMatchObject({ id: other.id, pinned: true });

    await as(READER);
    const reply = await commentsService.create('event', ev.id, 'resposta', c.id);
    await as(EDITOR);
    await expect(commentsService.pin(reply.id, true)).rejects.toMatchObject({ status: 400 });
    expect(reader.id).toBeTruthy();
  });
});

describe('presença pelo Ao Vivo', () => {
  const live = async (patch: Partial<EventItem> = {}) => {
    const ev = (await db.events.list())[0]!;
    const now = Date.now();
    await db.events.update(ev.id, { startsAt: new Date(now - 60_000).toISOString(), endsAt: new Date(now + 100 * 60_000).toISOString(), streamUrl: 'https://youtu.be/dQw4w9WgXcQ', liveVisibility: 'public', liveCheckinOpen: false, liveCheckinOpenedAt: null, liveAutoRegister: false, ...patch });
    // the reader starts without a registration in this event
    for (const r of (await db.registrations.list()).filter((x) => x.eventId === ev.id && x.email === READER)) await db.registrations.remove(r.id);
    return db.events.get(ev.id);
  };
  const register = async (eventId: string, u: { id: string; name: string; email: string }) =>
    db.registrations.create({ id: `reg-${u.id}`, eventId, userId: u.id, name: u.name, email: u.email, status: 'confirmed', code: 'R-1', createdAt: new Date().toISOString() });
  const rewind = async (userId: string, ms: number) => {
    const w = (await db.liveWatches.list()).find((x) => x.userId === userId)!;
    await db.liveWatches.update(w.id, { lastSeenAt: new Date(Date.now() - ms).toISOString() });
  };

  it('counts time between heartbeats (capped); only registered people get attendance', async () => {
    const ev = await live({ liveAttendancePercent: 1 }); // 1% of 101 min ≈ 61 s
    const reader = await as(READER);
    expect((await liveService.room(ev.slug)).requiredSeconds).toBe(61);
    await liveService.heartbeat(ev.id);
    await rewind(reader.id, 60_000);
    let r = await liveService.heartbeat(ev.id);
    expect(r).toMatchObject({ seconds: 60, attended: false, canConfirm: false });
    // a long gap counts 75 s at most; enough time, but no registration: no attendance
    await rewind(reader.id, 10 * 60_000);
    r = await liveService.heartbeat(ev.id);
    expect(r).toMatchObject({ seconds: 135, attended: false });
    expect((await db.registrations.list()).some((x) => x.eventId === ev.id && x.userId === reader.id)).toBe(false);
    // once registered, the time already watched counts
    await register(ev.id, reader);
    r = await liveService.heartbeat(ev.id);
    expect(r).toMatchObject({ attended: true, canConfirm: true });
  });

  it('automatic registration (opt-in): reaching the time registers the person', async () => {
    const ev = await live({ liveAttendancePercent: 1, liveAutoRegister: true });
    const reader = await as(READER);
    await liveService.heartbeat(ev.id);
    await rewind(reader.id, 70_000);
    const r = await liveService.heartbeat(ev.id);
    expect(r).toMatchObject({ attended: true, registered: true });
    expect((await db.registrations.list()).find((x) => x.eventId === ev.id && x.userId === reader.id)).toMatchObject({ status: 'confirmed', attended: true });
  });

  it('check-in: registered only, once per opening; the team controls it and sees who watched', async () => {
    const ev = await live({ schedule: [{ id: 'p1', time: '00:00', title: 'Abertura' }] });
    const reader = await as(READER);
    await expect(liveService.checkin(ev.id, 'p1')).rejects.toMatchObject({ code: 'CHECKIN_CLOSED' });
    await expect(liveService.controls(ev.id, { checkinOpen: true })).rejects.toMatchObject({ status: 403 });
    await expect(liveService.attendance(ev.id)).rejects.toMatchObject({ status: 403 });

    const colab = await as(COLAB);
    await db.events.update(ev.id, { committee: [{ id: 'cm1', userId: colab.id, role: 'member', name: colab.name }] });
    await liveService.controls(ev.id, { checkinOpen: true });

    await as(READER);
    await expect(liveService.checkin(ev.id, 'p1')).rejects.toMatchObject({ status: 403, code: 'REGISTRATION_REQUIRED' });
    await register(ev.id, reader);
    const r = await liveService.checkin(ev.id, 'p1');
    expect(r).toMatchObject({ attended: true, checkedIn: true });
    expect(r.checkins[0]).toMatchObject({ itemId: 'p1', label: 'Abertura' });
    // same opening: still one check-in, whatever part is sent
    expect((await liveService.checkin(ev.id, 'outra')).checkins).toHaveLength(1);

    // closing and opening again starts a new round
    await as(COLAB);
    await liveService.controls(ev.id, { checkinOpen: false });
    await new Promise((ok) => setTimeout(ok, 5));
    await liveService.controls(ev.id, { checkinOpen: true });
    await as(READER);
    expect((await liveService.room(ev.slug)).me?.checkedIn).toBe(false);
    expect((await liveService.checkin(ev.id, 'p1')).checkins).toHaveLength(2);

    await as(COLAB);
    const att = await liveService.attendance(ev.id);
    expect(att.rows.find((x) => x.userId === reader.id)).toMatchObject({ attended: true });
  });

  it('the check-in button stays for confirmed registrations, even with the automatic registration on', async () => {
    const ev = await live({ liveAutoRegister: true });
    await as(EDITOR);
    await liveService.controls(ev.id, { checkinOpen: true });
    const reader = await as(READER);
    expect((await liveService.room(ev.slug)).me).toMatchObject({ canConfirm: true, registered: false });
    await expect(liveService.checkin(ev.id)).rejects.toMatchObject({ status: 403, code: 'REGISTRATION_REQUIRED' });
    expect((await db.registrations.list()).find((x) => x.eventId === ev.id && x.userId === reader.id && x.status !== 'cancelled')).toBeUndefined();
  });
});

describe('perfis públicos (demo)', () => {
  it('finds a reader by handle#tag, keeps the tag after a rename and lists namesakes', async () => {
    const me = await as(READER);
    const ref = personRefOf(me);
    expect(ref.tag).toMatch(/^[0-9A-F]{4}$/);
    expect(personTo(ref)).toBe(`/perfil/${ref.handle}#${ref.tag}`);
    await usersService.update(me.id, { position: 'Estudante', affiliation: 'UFC', contactEmail: 'contato@exemplo.com', links: [{ label: 'Site', url: 'https://exemplo.com' }] });
    const found = await peopleService.get(ref.handle!, ref.tag!.toLowerCase());
    expect("person" in found && found.person).toMatchObject({ name: me.name, position: 'Estudante', affiliation: 'UFC', contactEmail: 'contato@exemplo.com' });
    expect(JSON.stringify(found)).not.toContain(me.email);
    await usersService.update(me.id, { name: 'Ána Teste' });
    const renamed = await peopleService.get(ref.handle!, ref.tag!);
    expect("person" in renamed && renamed.person).toMatchObject({ handle: 'anateste', tag: ref.tag });
    await authService.register({ name: 'Ana Teste', email: 'outra@exemplo.com', password: 'cosmos123' } as never);
    const many = await peopleService.get('anateste');
    expect("choices" in many && many.choices).toHaveLength(2);
    await expect(peopleService.get('ninguemaqui')).rejects.toThrow();
  });
});
