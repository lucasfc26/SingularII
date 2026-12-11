import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, EMAILS, prisma, reseed, resetTokens } from './helpers.js';
import { invalidateSettings } from '../../src/lib/settings.js';

/** Replies, reactions, notifications, ticker and the Ao Vivo room. */
beforeAll(async () => {
  await reseed();
  invalidateSettings();
  resetTokens();
  await api().patch('/api/settings').set(await bearer('superadmin')).send({ commentsEnabled: true }).expect(200);
});
afterAll(() => prisma.$disconnect());

describe('respostas, reações e notificações', () => {
  let articleId = '';
  let rootId = '';
  beforeAll(async () => {
    articleId = (await prisma.article.findFirst({ where: { status: 'published' } }))!.id;
    rootId = (await api().post('/api/comments').set(await bearer('leitor')).send({ type: 'article', id: articleId, body: 'Pergunta do leitor' }).expect(201)).body.id;
  });

  it('a reply joins the thread and notifies the author of the answered comment', async () => {
    const reply = await api().post('/api/comments').set(await bearer('editor')).send({ type: 'article', id: articleId, body: 'Resposta da editora', replyTo: rootId }).expect(201);
    expect(reply.body.parentId).toBe(rootId);
    // replying to a reply stays in the same thread (one level) and notifies who was answered
    const deep = await api().post('/api/comments').set(await bearer('colaborador')).send({ type: 'article', id: articleId, body: '@Editora concordo', replyTo: reply.body.id }).expect(201);
    expect(deep.body.parentId).toBe(rootId);
    const list = await api().get(`/api/comments?type=article&id=${articleId}`).expect(200);
    const thread = list.body.items.find((c: { id: string }) => c.id === rootId);
    expect(thread.replies.map((r: { body: string }) => r.body)).toEqual(['Resposta da editora', '@Editora concordo']);
    expect(list.body.total).toBeGreaterThanOrEqual(3);

    const leitor = await api().get('/api/notifications').set(await bearer('leitor')).expect(200);
    expect(leitor.body.unread).toBe(1);
    expect(leitor.body.items[0]).toMatchObject({ kind: 'comment_reply' });
    expect(leitor.body.items[0].link).toMatch(new RegExp(`^/artigos/.+#comentario-${reply.body.id}$`));
    const editora = await api().get('/api/notifications').set(await bearer('editor')).expect(200);
    expect(editora.body.unread).toBe(1);
  });
  it('replying to yourself does not notify; replies to another item are refused', async () => {
    const before = (await api().get('/api/notifications').set(await bearer('leitor'))).body.unread;
    await api().post('/api/comments').set(await bearer('leitor')).send({ type: 'article', id: articleId, body: 'complementando', replyTo: rootId }).expect(201);
    expect((await api().get('/api/notifications').set(await bearer('leitor'))).body.unread).toBe(before);
    const other = (await prisma.article.findFirst({ where: { status: 'published', id: { not: articleId } } }))!.id;
    await api().post('/api/comments').set(await bearer('editor')).send({ type: 'article', id: other, body: 'fora do lugar', replyTo: rootId }).expect(404);
  });
  it('notifications are private and can be marked as read', async () => {
    const mine = (await api().get('/api/notifications').set(await bearer('leitor'))).body.items[0];
    // someone else can't mark or delete them
    await api().post('/api/notifications/read').set(await bearer('editor')).send({ ids: [mine.id] }).expect(200);
    expect((await prisma.notification.findUnique({ where: { id: mine.id } }))!.readAt).toBeNull();
    await api().delete(`/api/notifications/${mine.id}`).set(await bearer('editor')).expect(204);
    expect(await prisma.notification.findUnique({ where: { id: mine.id } })).not.toBeNull();
    const r = await api().post('/api/notifications/read').set(await bearer('leitor')).send({}).expect(200);
    expect(r.body.unread).toBe(0);
    await api().get('/api/notifications').expect(401);
  });
  it('heart and thumbs-up toggle, one of each per person', async () => {
    const h = await bearer('colaborador');
    let r = await api().post(`/api/comments/${rootId}/reactions`).set(h).send({ kind: 'heart' }).expect(200);
    expect(r.body).toMatchObject({ reactions: { heart: 1, like: 0 }, mine: ['heart'] });
    r = await api().post(`/api/comments/${rootId}/reactions`).set(h).send({ kind: 'like' }).expect(200);
    expect(r.body.reactions).toEqual({ heart: 1, like: 1 });
    await api().post(`/api/comments/${rootId}/reactions`).set(await bearer('editor')).send({ kind: 'heart' }).expect(200);
    r = await api().post(`/api/comments/${rootId}/reactions`).set(h).send({ kind: 'heart' }).expect(200); // toggles off
    expect(r.body).toMatchObject({ reactions: { heart: 1, like: 1 }, mine: ['like'] });
    await api().post(`/api/comments/${rootId}/reactions`).send({ kind: 'heart' }).expect(401);
    await api().post(`/api/comments/${rootId}/reactions`).set(h).send({ kind: 'angry' }).expect(400);
    const list = await api().get(`/api/comments?type=article&id=${articleId}`).set(h).expect(200);
    expect(list.body.items.find((c: { id: string }) => c.id === rootId)).toMatchObject({ reactions: { heart: 1, like: 1 }, mine: ['like'] });
  });
  it('deleting a comment removes its replies and reactions', async () => {
    await api().delete(`/api/comments/${rootId}`).set(await bearer('admin')).expect(204);
    expect(await prisma.comment.count({ where: { parentId: rootId } })).toBe(0);
    expect(await prisma.commentReaction.count({ where: { commentId: rootId } })).toBe(0);
  });
});

describe('faixa "Agora" (ticker)', () => {
  it('the team adds texts; the public sees only active ones on air, plus the news when enabled', async () => {
    const h = await bearer('editor');
    const a = await api().post('/api/ticker').set(h).send({ text: 'Inscrições abertas para a Semana de Física', url: '/eventos' }).expect(201);
    await api().post('/api/ticker').set(h).send({ text: 'Texto desativado', active: false }).expect(201);
    await api().post('/api/ticker').set(h).send({ text: 'Ainda não começou', startsAt: new Date(Date.now() + 86_400_000).toISOString() }).expect(201);
    await api().post('/api/ticker').set(h).send({ text: 'Já acabou', endsAt: new Date(Date.now() - 1000).toISOString() }).expect(201);
    const pub = await api().get('/api/ticker').expect(200);
    expect(pub.body.items.map((i: { text: string }) => i.text)).toEqual(['Inscrições abertas para a Semana de Física']);
    expect(pub.body.showNews).toBe(true);
    expect(pub.body.news.length).toBeGreaterThan(0);
    await api().put('/api/ticker/options').set(h).send({ showNews: false }).expect(200);
    invalidateSettings();
    expect((await api().get('/api/ticker').expect(200)).body.news).toEqual([]);
    await api().patch(`/api/ticker/${a.body.id}`).set(h).send({ text: 'Texto editado' }).expect(200);
    expect((await api().get('/api/ticker')).body.items[0].text).toBe('Texto editado');
    await api().post('/api/ticker').set(h).send({ text: 'link perigoso', url: 'javascript:alert(1)' }).expect(400);
  });
  it('readers and visitors cannot change it', async () => {
    await api().post('/api/ticker').set(await bearer('leitor')).send({ text: 'hack' }).expect(403);
    await api().get('/api/ticker/all').expect(401);
  });
});

describe('Ao Vivo', () => {
  let eventId = '';
  beforeAll(async () => {
    const ev = await prisma.event.findFirst({ where: { registrations: { some: { status: 'confirmed', email: EMAILS.leitor } } } }) ?? await prisma.event.findFirst();
    eventId = ev!.id;
    const now = Date.now();
    await prisma.event.update({ where: { id: eventId }, data: { startsAt: new Date(now - 30 * 60_000), endsAt: new Date(now + 60 * 60_000), streamUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', liveVisibility: 'public', certificateEnabled: true, certificateCode: 'LIVE-CODE-1', liveCertificateOpen: false } });
    await prisma.registration.deleteMany({ where: { eventId, email: { in: [EMAILS.leitor, EMAILS.colaborador] } } });
    await prisma.registration.create({ data: { eventId, name: 'Leitor', email: EMAILS.leitor, status: 'confirmed', code: 'REG-LIVE-1' } });
  });

  it('lists what is on air without exposing the stream link', async () => {
    const r = await api().get('/api/live').expect(200);
    const on = r.body.now.find((e: { id: string }) => e.id === eventId);
    expect(on).toBeTruthy();
    expect(on.streamUrl).toBeUndefined();
  });
  it('public live: anyone watches', async () => {
    const r = await api().get(`/api/live/${eventId}`).expect(200);
    expect(r.body).toMatchObject({ onAir: true, canWatch: true, streamUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' });
  });
  it('registered-only live: the link only reaches registered people and the team', async () => {
    await prisma.event.update({ where: { id: eventId }, data: { liveVisibility: 'registered' } });
    const anon = await api().get(`/api/live/${eventId}`).expect(200);
    expect(anon.body).toMatchObject({ canWatch: false, reason: 'login' });
    expect(anon.body.streamUrl).toBeUndefined();
    const colab = await api().get(`/api/live/${eventId}`).set(await bearer('colaborador')).expect(200);
    expect(colab.body).toMatchObject({ canWatch: false, reason: 'registration' });
    const leitor = await api().get(`/api/live/${eventId}`).set(await bearer('leitor')).expect(200);
    expect(leitor.body).toMatchObject({ canWatch: true, streamUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' });
    const admin = await api().get(`/api/live/${eventId}`).set(await bearer('admin')).expect(200);
    expect(admin.body.canWatch).toBe(true);
    // the regular event endpoint doesn't leak it either
    const pub = await api().get(`/api/events/${eventId}`).expect(200);
    expect(pub.body.streamUrl ?? null).toBeNull();
    expect(pub.body.streamPrivate).toBe(true);
  });
  it('certificate code appears only when released, and only to registered people', async () => {
    let r = await api().get(`/api/live/${eventId}`).set(await bearer('leitor')).expect(200);
    expect(r.body.certificate).toEqual({ open: false });
    await prisma.event.update({ where: { id: eventId }, data: { liveCertificateOpen: true, liveVisibility: 'public' } });
    r = await api().get(`/api/live/${eventId}`).set(await bearer('leitor')).expect(200);
    expect(r.body.certificate).toEqual({ open: true, code: 'LIVE-CODE-1' });
    const notRegistered = await api().get(`/api/live/${eventId}`).set(await bearer('colaborador')).expect(200);
    expect(notRegistered.body.certificate).toEqual({ open: true });
    const anon = await api().get(`/api/live/${eventId}`).expect(200);
    expect(anon.body.certificate.code).toBeUndefined();
  });
});

describe('chat do Ao Vivo', () => {
  let eventId = '';
  beforeAll(async () => {
    const ev = (await prisma.event.findFirst({ where: { NOT: { id: { in: [] } } }, orderBy: { startsAt: 'desc' } }))!;
    eventId = ev.id;
    const now = Date.now();
    // the colaborador is linked to a speaker profile of this event
    const colab = (await prisma.user.findUnique({ where: { email: EMAILS.colaborador } }))!;
    const profile = await prisma.author.create({ data: { name: 'Palestrante Teste', slug: `palestrante-teste-${now}`, userId: colab.id, hue: '#6C8CFF' } as never });
    await prisma.event.update({
      where: { id: eventId },
      data: { startsAt: new Date(now - 10 * 60_000), endsAt: new Date(now + 60 * 60_000), streamUrl: 'https://youtu.be/dQw4w9WgXcQ', liveVisibility: 'public', liveChatOpen: false, createdById: null, speakers: [{ id: 'sp-t', name: 'Palestrante Teste', role: '', affiliation: '', hue: '#6C8CFF', profileId: profile.id }] },
    });
    // the platform comments switch does not affect the chat
    await api().patch('/api/settings').set(await bearer('superadmin')).send({ commentsEnabled: false }).expect(200);
  });

  it('starts closed: nobody posts, the room says so', async () => {
    const room = await api().get(`/api/live/${eventId}`).set(await bearer('leitor')).expect(200);
    expect(room.body).toMatchObject({ chatOpen: false, canRun: false });
    const r = await api().post('/api/comments').set(await bearer('leitor')).send({ type: 'live', id: eventId, body: 'Oi pessoal' });
    expect(r.status).toBe(403);
    expect(r.body.code).toBe('CHAT_CLOSED');
  });
  it('readers cannot open it; a speaker linked to the event can, even with comments off', async () => {
    await api().put(`/api/live/${eventId}/controls`).set(await bearer('leitor')).send({ chatOpen: true }).expect(403);
    await api().put(`/api/live/${eventId}/controls`).set(await bearer('editor2')).send({ chatOpen: true }).expect(200); // editors run any event
    await api().put(`/api/live/${eventId}/controls`).set(await bearer('colaborador')).send({ chatOpen: false }).expect(200);
    const room = await api().get(`/api/live/${eventId}`).set(await bearer('colaborador')).expect(200);
    expect(room.body).toMatchObject({ canRun: true, chatOpen: false });
    await api().put(`/api/live/${eventId}/controls`).set(await bearer('colaborador')).send({ chatOpen: true }).expect(200);
    const msg = await api().post('/api/comments').set(await bearer('leitor')).send({ type: 'live', id: eventId, body: 'Que pergunta boa!' }).expect(201);
    const list = await api().get(`/api/comments?type=live&id=${eventId}`).expect(200);
    expect(list.body.enabled).toBe(true);
    expect(list.body.items.map((c: { id: string }) => c.id)).toContain(msg.body.id);
    // chat messages are not comments of the event page
    const page = await api().get(`/api/comments?type=event&id=${eventId}`).expect(200);
    expect(page.body.items.map((c: { id: string }) => c.id)).not.toContain(msg.body.id);
  });
  it('registered-only live: the chat is private too', async () => {
    await prisma.event.update({ where: { id: eventId }, data: { liveVisibility: 'registered' } });
    await api().get(`/api/comments?type=live&id=${eventId}`).expect(403);
    await api().post('/api/comments').set(await bearer('editor')).send({ type: 'live', id: eventId, body: 'equipe aqui' }).expect(201);
    // the speaker watches without a registration
    expect((await api().get(`/api/live/${eventId}`).set(await bearer('colaborador')).expect(200)).body.canWatch).toBe(true);
    await prisma.event.update({ where: { id: eventId }, data: { liveVisibility: 'public' } });
  });
  it('releasing the certificate needs certificates turned on', async () => {
    await prisma.event.update({ where: { id: eventId }, data: { certificateEnabled: false, certificateCode: null } });
    await api().put(`/api/live/${eventId}/controls`).set(await bearer('admin')).send({ certificateOpen: true }).expect(400);
    await prisma.event.update({ where: { id: eventId }, data: { certificateEnabled: true, certificateCode: 'CHAT-CERT-1' } });
    const r = await api().put(`/api/live/${eventId}/controls`).set(await bearer('admin')).send({ certificateOpen: true }).expect(200);
    expect(r.body).toEqual({ chatOpen: true, certificateOpen: true, checkinOpen: false, autoRegister: false });
  });
});
