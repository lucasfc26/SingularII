import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, prisma, reseed, resetTokens } from './helpers.js';
import { outbox } from '../../src/lib/mailer.js';
import { invalidateSettings } from '../../src/lib/settings.js';

const setSettings = async (patch: Record<string, unknown>) =>
  api().patch('/api/settings').set(await bearer('superadmin')).send(patch).expect(200);

beforeAll(async () => {
  await reseed();
  invalidateSettings();
  resetTokens();
});
beforeEach(() => {
  outbox.length = 0;
});
afterAll(() => prisma.$disconnect());

describe('funcionalidades por papel (tabelas Feature/RoleFeature)', () => {
  it('the catalog is in the database and the signed-in person receives their features', async () => {
    expect(await prisma.feature.count()).toBeGreaterThan(20);
    const me = await api().get('/api/auth/me').set(await bearer('colaborador')).expect(200);
    expect(me.body.permissions).toContain('page:articles');
    expect(me.body.permissions).not.toContain('page:settings');
    const mine = await api().get('/api/features/mine').set(await bearer('colaborador')).expect(200);
    const paths = mine.body.pages.map((p: { path: string }) => p.path);
    expect(paths).toContain('/admin/artigos');
    expect(paths).not.toContain('/admin/configuracoes');
    expect(paths).not.toContain('/admin/usuarios');
  });
  it('readers get no panel page', async () => {
    const mine = await api().get('/api/features/mine').set(await bearer('leitor')).expect(200);
    expect(mine.body.pages).toEqual([]);
  });
  it('only the superadmin reads and changes the matrix', async () => {
    await api().get('/api/features').set(await bearer('admin')).expect(403);
    await api().put('/api/features/roles/editor').set(await bearer('admin')).send({ features: [] }).expect(403);
    const m = await api().get('/api/features').set(await bearer('superadmin')).expect(200);
    expect(m.body.features.find((f: { key: string }) => f.key === 'page:events').roles).toContain('editor');
  });
  it('removing a feature from a role is enforced by the API and the sidebar', async () => {
    const editorFeatures = (await api().get('/api/features/mine').set(await bearer('editor'))).body.permissions as string[];
    await api().get('/api/stats/dashboard').set(await bearer('editor')).expect(200);
    await api().put('/api/features/roles/editor').set(await bearer('superadmin')).send({ features: editorFeatures.filter((f) => f !== 'dashboard:view' && f !== 'page:dashboard') }).expect(200);
    await api().get('/api/stats/dashboard').set(await bearer('editor')).expect(403);
    const mine = await api().get('/api/features/mine').set(await bearer('editor'));
    expect(mine.body.pages.map((p: { key: string }) => p.key)).not.toContain('page:dashboard');
    // and back
    await api().put('/api/features/roles/editor').set(await bearer('superadmin')).send({ features: editorFeatures }).expect(200);
    await api().get('/api/stats/dashboard').set(await bearer('editor')).expect(200);
  });
  it('the superadmin cannot be restricted; unknown features and panel pages for readers are refused', async () => {
    const h = await bearer('superadmin');
    await api().put('/api/features/roles/superadmin').set(h).send({ features: [] }).expect(400);
    await api().put('/api/features/roles/editor').set(h).send({ features: ['hack:all'] }).expect(400);
    await api().put('/api/features/roles/leitor').set(h).send({ features: ['page:settings'] }).expect(400);
  });
});

describe('modo de manutenção', () => {
  it('visitors get 503 with the configured message; the team and sign-in keep working', async () => {
    await setSettings({ maintenanceMode: true, maintenanceMessage: 'Voltamos às 18h.' });
    const r = await api().get('/api/articles').expect(503);
    expect(r.body).toMatchObject({ code: 'MAINTENANCE', error: 'Voltamos às 18h.' });
    await api().get('/api/articles').set(await bearer('leitor')).expect(503);
    await api().get('/api/articles').set(await bearer('editor')).expect(200);
    await api().get('/api/settings').expect(200);
    await api().post('/api/auth/login').send({ email: 'leitor@singularii.ciencia', password: 'cosmos123' }).expect(200);
    await setSettings({ maintenanceMode: false });
    await api().get('/api/articles').expect(200);
  });
  it('stored files stay readable (img tags send no token), but uploading still needs the team', async () => {
    const up = await api().post('/api/uploads').set(await bearer('editor')).set('Content-Type', 'image/png').set('X-File-Name', 'capa.png').send(Buffer.from('png-bytes')).expect(201);
    await setSettings({ maintenanceMode: true });
    const r = await api().get(up.body.url).buffer(true).expect(200);
    expect(Buffer.from(r.body).toString()).toBe('png-bytes');
    await api().post('/api/uploads').set('Content-Type', 'image/png').send(Buffer.from('x')).expect(503);
    await setSettings({ maintenanceMode: false });
  });
});

describe('inscrições em eventos (configuração global)', () => {
  it('turning registrations off blocks new sign-ups; turning on allows again', async () => {
    const ev = await prisma.event.findFirst({ where: { endsAt: { gt: new Date() }, capacity: { gt: 500 } } }) ?? await prisma.event.findFirst({ where: { endsAt: { gt: new Date() } }, orderBy: { capacity: 'desc' } });
    await prisma.event.update({ where: { id: ev!.id }, data: { capacity: 10_000, statusOverride: null, registrationDeadline: null } });
    await setSettings({ registrationsEnabled: false });
    const off = await api().post(`/api/events/${ev!.id}/registrations`).set(await bearer('colaborador')).send({ name: 'Colab', email: 'colaborador@singularii.ciencia', status: 'confirmed' });
    expect(off.status).toBe(403);
    await setSettings({ registrationsEnabled: true });
    await api().post(`/api/events/${ev!.id}/registrations`).set(await bearer('colaborador')).send({ name: 'Colab', email: 'colaborador@singularii.ciencia', status: 'confirmed' }).expect(201);
  });
});

describe('duplicar evento', () => {
  it('a copy sent with the original counters keeps only the content, none of the people', async () => {
    const h = await bearer('admin');
    const src = await prisma.event.findFirst({ where: { registeredCount: { gt: 0 } } });
    await prisma.event.update({ where: { id: src!.id }, data: { views: 77, certificateEnabled: true, certificateCode: 'CODIGO-ORIGINAL' } });
    const original = (await api().get(`/api/events/${src!.id}`).set(h).expect(200)).body;
    // what the panel sends: the whole event with a new id/slug/title
    const copy = { ...original, id: `${original.id}-copia`, slug: `${original.slug}-copia`, title: `${original.title} (cópia)`, registeredCount: 0, views: 0, certificateEnabled: false, certificateCode: undefined };
    // even a client that forgets to reset the counters can't carry them over
    const tampered = { ...copy, id: `${original.id}-copia2`, slug: `${original.slug}-copia2`, registeredCount: 999, views: 999, certificateCode: 'CODIGO-ORIGINAL' };
    for (const body of [copy, tampered]) {
      const r = await api().post('/api/events').set(h).send(body).expect(201);
      expect(r.body.registeredCount).toBe(0);
      expect(r.body.views).toBe(0);
      expect(r.body.certificateCode ?? null).toBeNull();
      expect(r.body.description).toBe(original.description);
      expect(await prisma.registration.count({ where: { eventId: r.body.id } })).toBe(0);
      expect(await prisma.certificate.count({ where: { eventId: r.body.id } })).toBe(0);
    }
  });
});

describe('comentários', () => {
  let articleId = '';
  beforeAll(async () => {
    articleId = (await prisma.article.findFirst({ where: { status: 'published' } }))!.id;
  });

  it('global switch off: nobody comments', async () => {
    await setSettings({ commentsEnabled: false });
    const list = await api().get(`/api/comments?type=article&id=${articleId}`).expect(200);
    expect(list.body.enabled).toBe(false);
    const r = await api().post('/api/comments').set(await bearer('leitor')).send({ type: 'article', id: articleId, body: 'Ótimo texto!' });
    expect(r.status).toBe(403);
    expect(r.body.code).toBe('COMMENTS_DISABLED');
  });
  it('global on + item on: signed-in readers comment; anonymous cannot', async () => {
    await setSettings({ commentsEnabled: true });
    await api().post('/api/comments').send({ type: 'article', id: articleId, body: 'Oi' }).expect(401);
    const c = await api().post('/api/comments').set(await bearer('leitor')).send({ type: 'article', id: articleId, body: 'Ótimo texto!' }).expect(201);
    expect(c.body.user.name).toBeTruthy();
    const list = await api().get(`/api/comments?type=article&id=${articleId}`).expect(200);
    expect(list.body.enabled).toBe(true);
    expect(list.body.items.map((x: { body: string }) => x.body)).toContain('Ótimo texto!');
    // e-mail of the commenter is never public
    expect(JSON.stringify(list.body)).not.toContain('@');
  });
  it('per-item switch (allowComments) also blocks', async () => {
    const ev = await prisma.event.findFirst();
    await api().patch(`/api/events/${ev!.id}`).set(await bearer('superadmin')).send({ allowComments: false }).expect(200);
    const r = await api().post('/api/comments').set(await bearer('leitor')).send({ type: 'event', id: ev!.id, body: 'Posso ir?' });
    expect(r.status).toBe(403);
    await api().patch(`/api/events/${ev!.id}`).set(await bearer('superadmin')).send({ allowComments: true }).expect(200);
    await api().post('/api/comments').set(await bearer('leitor')).send({ type: 'event', id: ev!.id, body: 'Posso ir?' }).expect(201);
  });
  it('drafts cannot be commented; empty comments are refused', async () => {
    const draft = await prisma.article.findFirst({ where: { status: 'draft' } });
    if (draft) await api().post('/api/comments').set(await bearer('leitor')).send({ type: 'article', id: draft.id, body: 'x x' }).expect(404);
    await api().post('/api/comments').set(await bearer('leitor')).send({ type: 'article', id: articleId, body: ' ' }).expect(400);
  });
  it('authors delete their own; others cannot; moderators hide and delete', async () => {
    const c = await api().post('/api/comments').set(await bearer('leitor')).send({ type: 'article', id: articleId, body: 'Comentário a moderar' }).expect(201);
    await api().delete(`/api/comments/${c.body.id}`).set(await bearer('colaborador')).expect(403);
    await api().patch(`/api/comments/${c.body.id}`).set(await bearer('editor')).send({ status: 'hidden' }).expect(200);
    const list = await api().get(`/api/comments?type=article&id=${articleId}`);
    expect(list.body.items.map((x: { id: string }) => x.id)).not.toContain(c.body.id);
    const mod = await api().get('/api/comments/moderation').set(await bearer('editor')).expect(200);
    expect(mod.body.find((x: { id: string }) => x.id === c.body.id).target.title).toBeTruthy();
    await api().get('/api/comments/moderation').set(await bearer('leitor')).expect(403);
    const own = await api().post('/api/comments').set(await bearer('leitor')).send({ type: 'article', id: articleId, body: 'Vou apagar' }).expect(201);
    await api().delete(`/api/comments/${own.body.id}`).set(await bearer('leitor')).expect(204);
  });
});

describe('newsletter por e-mail (SMTP)', () => {
  it('subscribing sends a welcome e-mail with an unsubscribe link that works', async () => {
    const r = await api().post('/api/newsletter').send({ email: 'Nova.Leitora@Example.com' }).expect(201);
    expect(r.body.email).toBe('nova.leitora@example.com');
    const mail = outbox.find((m) => m.to === 'nova.leitora@example.com')!;
    const token = mail.text.match(/cancelar\?token=([\w-]+)/)![1]!;
    await api().post('/api/newsletter').send({ email: 'nova.leitora@example.com' }).expect(409);
    await api().post('/api/newsletter/unsubscribe').send({ token }).expect(200);
    expect((await prisma.subscriber.findUnique({ where: { email: 'nova.leitora@example.com' } }))!.unsubscribedAt).toBeTruthy();
    // can subscribe again
    await api().post('/api/newsletter').send({ email: 'nova.leitora@example.com' }).expect(201);
  });
  it('an edition goes to every active subscriber with their own unsubscribe link, only once', async () => {
    await prisma.subscriber.createMany({ data: [{ email: 'a1@example.com' }, { email: 'a2@example.com' }, { email: 'saiu@example.com', unsubscribedAt: new Date() }], skipDuplicates: true });
    const art = await prisma.article.findFirst({ where: { status: 'published' } });
    const h = await bearer('admin');
    await api().post('/api/newsletter/campaigns').set(await bearer('editor')).send({ subject: 'X' }).expect(403);
    const c = await api().post('/api/newsletter/campaigns').set(h).send({ subject: 'Novidades de dezembro', intro: 'Olá!\n\nConfira.', items: [{ kind: 'article', id: art!.id }] }).expect(201);
    const pv = await api().get(`/api/newsletter/campaigns/${c.body.id}/preview`).set(h).expect(200);
    expect(pv.body.html).toContain(art!.title.replace(/&/g, '&#38;').slice(0, 10));
    outbox.length = 0;
    const s = await api().post(`/api/newsletter/campaigns/${c.body.id}/send`).set(h).expect(202);
    const active = await prisma.subscriber.count({ where: { unsubscribedAt: null } });
    expect(s.body.recipients).toBe(active);
    const sent = outbox.filter((m) => m.subject === 'Novidades de dezembro');
    expect(sent.map((m) => m.to)).toContain('a1@example.com');
    expect(sent.map((m) => m.to)).not.toContain('saiu@example.com');
    expect(sent[0]!.text).toContain('/newsletter/cancelar?token=');
    expect(new Set(sent.map((m) => m.text.match(/token=([\w-]+)/)![1])).size).toBe(sent.length);
    const done = await prisma.newsletterCampaign.findUnique({ where: { id: c.body.id } });
    expect(done).toMatchObject({ status: 'sent', sentCount: active, failedCount: 0 });
    await api().post(`/api/newsletter/campaigns/${c.body.id}/send`).set(h).expect(409);
    await api().patch(`/api/newsletter/campaigns/${c.body.id}`).set(h).send({ subject: 'Outro' }).expect(409);
  });
  it('the newsletter switch in Configurações blocks subscriptions and sending', async () => {
    await setSettings({ newsletterEnabled: false });
    await api().post('/api/newsletter').send({ email: 'bloqueado@example.com' }).expect(403);
    const c = await api().post('/api/newsletter/campaigns').set(await bearer('admin')).send({ subject: 'Bloqueada' }).expect(201);
    await api().post(`/api/newsletter/campaigns/${c.body.id}/send`).set(await bearer('admin')).expect(403);
    await setSettings({ newsletterEnabled: true });
  });
});

describe('e-mails configuráveis', () => {
  it('stores the addresses shown on the site and validates them', async () => {
    const s = await setSettings({ contactEmail: 'Fale@UFC.br', editorialEmail: 'pautas@ufc.br', eventsEmail: '', pressEmail: 'imprensa@ufc.br' });
    expect(s.body).toMatchObject({ contactEmail: 'fale@ufc.br', editorialEmail: 'pautas@ufc.br', pressEmail: 'imprensa@ufc.br' });
    await api().patch('/api/settings').set(await bearer('superadmin')).send({ editorialEmail: 'nao-e-email' }).expect(400);
    await api().patch('/api/settings').set(await bearer('superadmin')).send({ contactEmail: '' }).expect(400);
    await api().patch('/api/settings').set(await bearer('editor')).send({ contactEmail: 'x@y.com' }).expect(403);
    expect((await api().get('/api/settings')).body.editorialEmail).toBe('pautas@ufc.br');
  });
});

describe('arquivos (storage)', () => {
  it('uploads keep the bytes on disk and serve them back (with ranges for videos)', async () => {
    const bytes = Buffer.from('%PDF-1.4 conteúdo de teste do livro');
    const up = await api().post('/api/uploads').set(await bearer('colaborador')).set('Content-Type', 'application/pdf').set('X-File-Name', encodeURIComponent('Livro de Física.pdf')).send(bytes).expect(201);
    expect(up.body).toMatchObject({ name: 'Livro de Física.pdf', mime: 'application/pdf', size: bytes.length });
    expect(await prisma.storedFile.findUnique({ where: { id: up.body.id } })).toBeTruthy();
    const get = await api().get(up.body.url).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); }).expect(200);
    expect(Buffer.compare(get.body as Buffer, bytes)).toBe(0);
    expect(get.headers['content-disposition']).toContain('inline');
    const part = await api().get(up.body.url).set('Range', 'bytes=0-3').expect(206);
    expect(part.headers['content-range']).toBe(`bytes 0-3/${bytes.length}`);
  });
  it('pages (HTML/SVG) are always downloaded, never rendered; readers cannot upload', async () => {
    const up = await api().post('/api/uploads').set(await bearer('editor')).set('Content-Type', 'text/html').set('X-File-Name', 'x.html').send(Buffer.from('<script>alert(1)</script>')).expect(201);
    const r = await api().get(up.body.url).expect(200);
    expect(r.headers['content-disposition']).toContain('attachment');
    expect(r.headers['content-type']).toContain('application/octet-stream');
    await api().post('/api/uploads').set(await bearer('leitor')).set('Content-Type', 'application/pdf').send(Buffer.from('x')).expect(403);
  });
});

describe('estatísticas reais', () => {
  it('views are counted per item and per day', async () => {
    const art = await prisma.article.findFirst({ where: { status: 'published' } });
    await api().post('/api/views').send({ kind: 'article', id: art!.id }).expect(200);
    expect((await prisma.article.findUnique({ where: { id: art!.id } }))!.views).toBe(art!.views + 1);
    expect(await prisma.dailyView.count({ where: { targetId: art!.id } })).toBe(1);
    await api().post('/api/views').send({ kind: 'article', id: 'nao-existe' }).expect(404);
  });
  it('site numbers come from the database and match the dashboard', async () => {
    const pub = (await api().get('/api/stats/public').expect(200)).body;
    const dash = (await api().get('/api/stats/dashboard').set(await bearer('admin')).expect(200)).body;
    expect(dash.public).toEqual(pub);
    const now = new Date();
    const live = { OR: [{ status: 'published' }, { status: 'scheduled', publishedAt: { lte: now } }] };
    expect(pub.articlesPublished).toBe(await prisma.article.count({ where: live }));
    expect(pub.eventsHeld).toBe(await prisma.event.count({ where: { endsAt: { lt: now } } }));
    expect(pub.contentsAvailable).toBe(pub.articlesPublished + (await prisma.news.count({ where: live })) + (await prisma.event.count()) + (await prisma.media.count()));
    expect(dash.totals.users).toBe(await prisma.user.count());
    expect(dash.growth).toHaveLength(12);
    expect(dash.series.views.reduce((a: number, b: number) => a + b, 0)).toBeGreaterThan(0);
    await api().get('/api/stats/dashboard').set(await bearer('leitor')).expect(403);
  });
});
