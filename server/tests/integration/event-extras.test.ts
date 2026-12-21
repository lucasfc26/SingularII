import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, EMAILS, prisma, reseed, resetTokens } from './helpers.js';
import { invalidateSettings } from '../../src/lib/settings.js';

/** Event notices, organizing committee, multi-day program, pinned/edited comments and online attendance. */
beforeAll(async () => {
  await reseed();
  invalidateSettings();
  resetTokens();
  await api().patch('/api/settings').set(await bearer('superadmin')).send({ commentsEnabled: true }).expect(200);
});
afterAll(() => prisma.$disconnect());

const userId = async (who: keyof typeof EMAILS) => (await prisma.user.findUniqueOrThrow({ where: { email: EMAILS[who] } })).id;

/** First event, on air now (100 min) with a public stream. */
async function liveEvent(extra: Record<string, unknown> = {}) {
  const ev = await prisma.event.findFirstOrThrow({ orderBy: { startsAt: 'asc' } });
  const now = Date.now();
  return prisma.event.update({
    where: { id: ev.id },
    data: { startsAt: new Date(now - 60_000), endsAt: new Date(now + 100 * 60_000), streamUrl: 'https://youtu.be/dQw4w9WgXcQ', liveVisibility: 'public', liveCheckinOpen: false, liveCheckinOpenedAt: null, liveAutoRegister: false, committee: [], ...extra },
  });
}

describe('comissão organizadora, avisos e programação', () => {
  it('committee: accounts only, one coordinator, names from the account; public list has photos', async () => {
    const ev = await liveEvent();
    const h = await bearer('admin');
    const colab = await userId('colaborador');
    const leitor = await userId('leitor');
    await api().patch(`/api/events/${ev.id}`).set(h).send({ committee: [{ userId: 'nao-existe', role: 'member' }] }).expect(400);
    await api().patch(`/api/events/${ev.id}`).set(h).send({ committee: [{ userId: colab, role: 'coordinator' }, { userId: leitor, role: 'coordinator' }] }).expect(400);
    await api().patch(`/api/events/${ev.id}`).set(h).send({ committee: [{ userId: colab, role: 'member' }, { userId: colab, role: 'vice' }] }).expect(400);
    const ok = await api().patch(`/api/events/${ev.id}`).set(h).send({ committee: [{ userId: colab, role: 'coordinator', name: 'ignorado' }, { userId: leitor, role: 'member' }] }).expect(200);
    const colabName = (await prisma.user.findUniqueOrThrow({ where: { id: colab } })).name;
    expect(ok.body.committee[0]).toMatchObject({ userId: colab, role: 'coordinator', name: colabName });
    await prisma.user.update({ where: { id: leitor }, data: { avatar: 'https://example.com/foto.jpg' } });
    const pub = await api().get(`/api/events/${ev.id}/committee`).expect(200);
    expect(pub.body).toHaveLength(2);
    expect(pub.body.find((p: { userId: string }) => p.userId === leitor)).toMatchObject({ role: 'member', avatar: 'https://example.com/foto.jpg' });
    expect(pub.body[0].email).toBeUndefined();
  });

  it('notices need a title and safe links; program days are YYYY-MM-DD; attendance share 1–100', async () => {
    const ev = await liveEvent();
    const h = await bearer('admin');
    const at = new Date().toISOString();
    await api().patch(`/api/events/${ev.id}`).set(h).send({ updates: [{ id: 'u1', title: 'x', createdAt: at }] }).expect(400);
    await api().patch(`/api/events/${ev.id}`).set(h).send({ updates: [{ id: 'u1', title: 'Mudança de sala', url: 'javascript:alert(1)', createdAt: at }] }).expect(400);
    const ok = await api().patch(`/api/events/${ev.id}`).set(h).send({ updates: [{ id: 'u1', title: 'Mudança de sala', body: 'Agora no auditório 2', url: 'https://example.com', linkLabel: 'Mapa', createdAt: at }] }).expect(200);
    expect(ok.body.updates[0]).toMatchObject({ title: 'Mudança de sala', url: 'https://example.com' });
    await api().patch(`/api/events/${ev.id}`).set(h).send({ schedule: [{ id: 's1', time: '09:00', title: 'A', date: '13/12/2026' }] }).expect(400);
    await api().patch(`/api/events/${ev.id}`).set(h).send({ schedule: [{ id: 's1', time: '09:00', title: 'A', date: '2026-12-13', description: 'Detalhes' }] }).expect(200);
    await api().patch(`/api/events/${ev.id}`).set(h).send({ liveAttendancePercent: 0 }).expect(400);
    await api().patch(`/api/events/${ev.id}`).set(h).send({ liveAttendancePercent: 101 }).expect(400);
    await api().patch(`/api/events/${ev.id}`).set(h).send({ liveAttendancePercent: 75 }).expect(200);
    await api().patch(`/api/events/${ev.id}`).set(h).send({ liveAttendancePercent: null }).expect(200);
  });
});

describe('comentários fixados e editados', () => {
  it('only the author edits (marked as edited); the committee pins top-level comments, shown first', async () => {
    const ev = await liveEvent();
    const a = (await api().post('/api/comments').set(await bearer('leitor')).send({ type: 'event', id: ev.id, body: 'Primeiro comentário' }).expect(201)).body;
    const b = (await api().post('/api/comments').set(await bearer('leitor')).send({ type: 'event', id: ev.id, body: 'Segundo comentário' }).expect(201)).body;
    await api().put(`/api/comments/${a.id}`).set(await bearer('editor')).send({ body: 'invasão' }).expect(403);
    const edited = await api().put(`/api/comments/${a.id}`).set(await bearer('leitor')).send({ body: 'Primeiro comentário (corrigido)' }).expect(200);
    expect(edited.body.editedAt).toBeTruthy();

    // a reader not on the team cannot pin
    let list = await api().get(`/api/comments?type=event&id=${ev.id}`).set(await bearer('colaborador')).expect(200);
    expect(list.body.canPin).toBe(false);
    await api().post(`/api/comments/${b.id}/pin`).set(await bearer('colaborador')).send({ pinned: true }).expect(403);

    await prisma.event.update({ where: { id: ev.id }, data: { committee: [{ id: 'cm1', userId: await userId('colaborador'), role: 'member', name: 'x' }] } });
    list = await api().get(`/api/comments?type=event&id=${ev.id}`).set(await bearer('colaborador')).expect(200);
    expect(list.body.canPin).toBe(true);
    await api().post(`/api/comments/${b.id}/pin`).set(await bearer('colaborador')).send({ pinned: true }).expect(200);
    list = await api().get(`/api/comments?type=event&id=${ev.id}`).set(await bearer('leitor')).expect(200);
    expect(list.body.items[0]).toMatchObject({ id: b.id, pinned: true });
    expect(list.body.items.find((c: { id: string }) => c.id === a.id)).toMatchObject({ body: 'Primeiro comentário (corrigido)', canEdit: true });

    const reply = (await api().post('/api/comments').set(await bearer('editor')).send({ type: 'event', id: ev.id, body: 'Resposta', replyTo: a.id }).expect(201)).body;
    await api().post(`/api/comments/${reply.id}/pin`).set(await bearer('editor')).send({ pinned: true }).expect(400);
  });
});

describe('presença pelo Ao Vivo', () => {
  const watchKey = async (eventId: string) => ({ eventId_userId: { eventId, userId: await userId('leitor') } });
  const rewind = async (eventId: string, ms: number) => prisma.liveWatch.update({ where: await watchKey(eventId), data: { lastSeenAt: new Date(Date.now() - ms) } });
  const clearRegs = async (eventId: string) => prisma.registration.deleteMany({ where: { eventId, OR: [{ userId: await userId('leitor') }, { email: EMAILS.leitor }] } });
  const register = async (eventId: string) => prisma.registration.create({ data: { eventId, userId: await userId('leitor'), name: 'Leitor', email: EMAILS.leitor, status: 'confirmed', code: `T-${Date.now()}` } });

  it('server clock only, capped gaps; the client cannot send a time; only registered people get attendance', async () => {
    const ev = await liveEvent({ liveAttendancePercent: 1 }); // 1% of 101 min ≈ 61 s
    await clearRegs(ev.id);
    const h = await bearer('leitor');
    const room = await api().get(`/api/live/${ev.slug}`).set(h).expect(200);
    expect(room.body).toMatchObject({ attendancePercent: 1, requiredSeconds: 61, checkinOpen: false, autoRegister: false });
    expect(room.body.me).toMatchObject({ seconds: 0, attended: false, canConfirm: false });

    await api().post(`/api/live/${ev.id}/heartbeat`).set(h).send({ seconds: 99999 }).expect(200);
    await rewind(ev.id, 60_000);
    let r = await api().post(`/api/live/${ev.id}/heartbeat`).set(h).send({ seconds: 99999 }).expect(200);
    expect(r.body).toMatchObject({ seconds: 60, attended: false, canConfirm: false });
    await rewind(ev.id, 10 * 60_000);
    r = await api().post(`/api/live/${ev.id}/heartbeat`).set(h).expect(200);
    expect(r.body).toMatchObject({ seconds: 135, attended: false });
    expect(await prisma.registration.count({ where: { eventId: ev.id, userId: await userId('leitor') } })).toBe(0);

    // registering later: the time already watched counts on the next heartbeat
    await register(ev.id);
    r = await api().post(`/api/live/${ev.id}/heartbeat`).set(h).expect(200);
    expect(r.body).toMatchObject({ attended: true, canConfirm: true });
  });

  it('two heartbeats at the same moment do not count the same stretch twice', async () => {
    const ev = await liveEvent();
    const h = await bearer('leitor');
    await api().post(`/api/live/${ev.id}/heartbeat`).set(h).expect(200);
    await rewind(ev.id, 40_000);
    await Promise.all([1, 2, 3].map(() => api().post(`/api/live/${ev.id}/heartbeat`).set(h)));
    const w = await prisma.liveWatch.findUniqueOrThrow({ where: await watchKey(ev.id) });
    expect(w.seconds).toBeGreaterThanOrEqual(40);
    expect(w.seconds).toBeLessThanOrEqual(42);
  });

  it('automatic registration (opt-in by the team): reaching the time registers the person', async () => {
    const ev = await liveEvent({ liveAttendancePercent: 1 });
    await clearRegs(ev.id);
    const h = await bearer('leitor');
    await api().put(`/api/live/${ev.id}/controls`).set(h).send({ autoRegister: true }).expect(403);
    const ctl = await api().put(`/api/live/${ev.id}/controls`).set(await bearer('editor')).send({ autoRegister: true }).expect(200);
    expect(ctl.body.autoRegister).toBe(true);
    await api().post(`/api/live/${ev.id}/heartbeat`).set(h).expect(200);
    await rewind(ev.id, 70_000);
    const r = await api().post(`/api/live/${ev.id}/heartbeat`).set(h).expect(200);
    expect(r.body).toMatchObject({ attended: true, registered: true });
    expect(await prisma.registration.findFirstOrThrow({ where: { eventId: ev.id, userId: await userId('leitor') } })).toMatchObject({ status: 'confirmed', attended: true });
  });

  it('the check-in button skips the time, so it stays for confirmed registrations even with automatic registration', async () => {
    const ev = await liveEvent({ liveAttendancePercent: 75 });
    await clearRegs(ev.id);
    await prisma.liveWatch.deleteMany({ where: { eventId: ev.id } });
    const h = await bearer('leitor');
    await api().put(`/api/live/${ev.id}/controls`).set(await bearer('editor')).send({ autoRegister: true, checkinOpen: true }).expect(200);
    const refused = await api().post(`/api/live/${ev.id}/checkin`).set(h).send({}).expect(403);
    expect(refused.body.code).toBe('REGISTRATION_REQUIRED');
    expect(await prisma.registration.count({ where: { eventId: ev.id, userId: await userId('leitor') } })).toBe(0);
    // once registered, the button confirms the attendance without the 75%
    await register(ev.id);
    const ok = await api().post(`/api/live/${ev.id}/checkin`).set(h).send({}).expect(200);
    expect(ok.body).toMatchObject({ attended: true, checkedIn: true, seconds: 0 });
    await prisma.liveWatch.deleteMany({ where: { eventId: ev.id } });
  });

  it('no time counts before the event starts; anonymous heartbeats are refused', async () => {
    const ev = await liveEvent();
    await prisma.event.update({ where: { id: ev.id }, data: { startsAt: new Date(Date.now() + 10 * 60_000), endsAt: new Date(Date.now() + 70 * 60_000) } });
    const r = await api().post(`/api/live/${ev.id}/heartbeat`).set(await bearer('editor')).expect(200);
    expect(r.body).toMatchObject({ onAir: false, seconds: 0 });
    await api().post(`/api/live/${ev.id}/heartbeat`).expect(401);
  });

  it('check-in: registered only, during the event, one per opening; the team sees who watched', async () => {
    const ev = await liveEvent({ schedule: [{ id: 'p1', time: '00:00', title: 'Abertura' }] });
    await clearRegs(ev.id);
    const leitor = await bearer('leitor');
    await api().post(`/api/live/${ev.id}/checkin`).set(leitor).send({ itemId: 'p1' }).expect(409);
    await api().put(`/api/live/${ev.id}/controls`).set(await bearer('colaborador')).send({ checkinOpen: true }).expect(403);
    await api().get(`/api/live/${ev.id}/attendance`).set(await bearer('colaborador')).expect(403);
    // opening it through the event form needs to manage the event; the round date is never taken from the client
    await api().patch(`/api/events/${ev.id}`).set(await bearer('admin')).send({ liveCheckinOpenedAt: '2000-01-01T00:00:00Z' }).expect(200);
    expect((await prisma.event.findUniqueOrThrow({ where: { id: ev.id } })).liveCheckinOpenedAt).toBeNull();

    await prisma.event.update({ where: { id: ev.id }, data: { committee: [{ id: 'cm1', userId: await userId('colaborador'), role: 'vice', name: 'x' }] } });
    const ctl = await api().put(`/api/live/${ev.id}/controls`).set(await bearer('colaborador')).send({ checkinOpen: true }).expect(200);
    expect(ctl.body.checkinOpen).toBe(true);

    const refused = await api().post(`/api/live/${ev.id}/checkin`).set(leitor).send({ itemId: 'p1' }).expect(403);
    expect(refused.body.code).toBe('REGISTRATION_REQUIRED');
    await register(ev.id);
    const c1 = await api().post(`/api/live/${ev.id}/checkin`).set(leitor).send({ itemId: 'p1' }).expect(200);
    expect(c1.body).toMatchObject({ attended: true, checkedIn: true });
    expect(c1.body.checkins).toEqual([expect.objectContaining({ itemId: 'p1', label: 'Abertura' })]);
    // same opening: one check-in, whatever part is sent
    const c2 = await api().post(`/api/live/${ev.id}/checkin`).set(leitor).send({ itemId: 'outra' }).expect(200);
    expect(c2.body.checkins).toHaveLength(1);
    // a new opening allows one more
    await api().put(`/api/live/${ev.id}/controls`).set(await bearer('colaborador')).send({ checkinOpen: false }).expect(200);
    await api().put(`/api/live/${ev.id}/controls`).set(await bearer('colaborador')).send({ checkinOpen: true }).expect(200);
    const c3 = await api().post(`/api/live/${ev.id}/checkin`).set(leitor).send({ itemId: 'p1' }).expect(200);
    expect(c3.body.checkins).toHaveLength(2);

    // after the end: refused even with the check-in open
    await prisma.event.update({ where: { id: ev.id }, data: { endsAt: new Date(Date.now() - 1000), startsAt: new Date(Date.now() - 3600_000) } });
    await api().put(`/api/live/${ev.id}/controls`).set(await bearer('colaborador')).send({ checkinOpen: false }).expect(200);
    await api().put(`/api/live/${ev.id}/controls`).set(await bearer('colaborador')).send({ checkinOpen: true }).expect(200);
    await api().post(`/api/live/${ev.id}/checkin`).set(leitor).send({}).expect(409);

    const att = await api().get(`/api/live/${ev.id}/attendance`).set(await bearer('colaborador')).expect(200);
    expect(att.body.rows.find((x: { email: string }) => x.email === EMAILS.leitor)).toMatchObject({ attended: true });
  });
});

describe('descrições do evento em blocos', () => {
  it('saves the block descriptions; rejects unknown block types; empty clears', async () => {
    const ev = await liveEvent();
    const h = await bearer('admin');
    const blocks = [{ id: 'b1', type: 'heading', level: 2, text: 'Programação' }, { id: 'b2', type: 'paragraph', html: '<strong>Olá</strong>' }];
    const ok = await api().patch(`/api/events/${ev.id}`).set(h).send({ summaryBlocks: blocks, descriptionBlocks: blocks, summary: 'Programação\n\nOlá' }).expect(200);
    expect(ok.body.summaryBlocks).toHaveLength(2);
    expect(ok.body.descriptionBlocks[1]).toMatchObject({ type: 'paragraph' });
    await api().patch(`/api/events/${ev.id}`).set(h).send({ descriptionBlocks: [{ id: 'x', type: 'script', html: 'x' }] }).expect(400);
    await api().patch(`/api/events/${ev.id}`).set(h).send({ descriptionBlocks: 'texto' }).expect(400);
    const cleared = await api().patch(`/api/events/${ev.id}`).set(h).send({ descriptionBlocks: [] }).expect(200);
    expect(cleared.body.descriptionBlocks).toBeUndefined();
  });
});
