import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, prisma, reseed, resetTokens } from './helpers.js';
import { invalidateSettings } from '../../src/lib/settings.js';

const setSettings = async (patch: Record<string, unknown>) => {
  await api().patch('/api/settings').set(await bearer('superadmin')).send(patch).expect(200);
  invalidateSettings();
};

beforeAll(async () => {
  await reseed();
  invalidateSettings();
  resetTokens();
});
afterAll(() => prisma.$disconnect());

describe('páginas do site (superadmin)', () => {
  it('only the superadmin switches pages on and off; admins can still save the other settings', async () => {
    await api().patch('/api/settings').set(await bearer('admin')).send({ newsEnabled: false }).expect(403);
    // the admin form sends every field back unchanged: that is accepted
    const current = (await api().get('/api/settings')).body;
    await api().patch('/api/settings').set(await bearer('admin')).send({ ...current, tagline: 'Nova descrição' }).expect(200);
    await setSettings({ newsEnabled: false });
    expect((await api().get('/api/settings')).body.newsEnabled).toBe(false);
    await setSettings({ newsEnabled: true });
  });

  it('a page switched off answers 404 to visitors (lists come back empty); the team still reaches it', async () => {
    const slug = (await prisma.event.findFirstOrThrow()).slug;
    await setSettings({ eventsEnabled: false, articlesEnabled: false, liveEnabled: false });
    expect((await api().get('/api/events').expect(200)).body).toEqual([]);
    await api().get(`/api/events/${slug}`).expect(404);
    expect((await api().get('/api/articles').set(await bearer('leitor')).expect(200)).body).toEqual([]);
    expect((await api().get('/api/live').expect(200)).body).toEqual({ now: [], upcoming: [] });
    expect((await api().get('/api/events').set(await bearer('editor')).expect(200)).body.length).toBeGreaterThan(0);
    // other pages keep working
    expect((await api().get('/api/news').expect(200)).body.length).toBeGreaterThan(0);
    await setSettings({ eventsEnabled: true, articlesEnabled: true, liveEnabled: true });
    expect((await api().get('/api/events').expect(200)).body.length).toBeGreaterThan(0);
  });
});

describe('vagas', () => {
  let id = '';
  let slug = '';

  it('the team publishes a vacancy; readers cannot', async () => {
    await api().post('/api/opportunities').set(await bearer('leitor')).send({ title: 'Bolsa X', kind: 'bolsa' }).expect(403);
    await api().post('/api/opportunities').set(await bearer('editor')).send({ title: 'Ab', kind: 'bolsa' }).expect(400);
    const res = await api().post('/api/opportunities').set(await bearer('editor')).send({
      title: 'Iniciação científica em óptica quântica', kind: 'iniciacao_cientifica', summary: 'Montagem de experimentos.', levels: ['graduacao'], tags: ['óptica'],
      applicationPrompt: 'Qual seu semestre?',
    }).expect(201);
    id = res.body.id;
    slug = res.body.slug;
    expect(slug).toBe('iniciacao-cientifica-em-optica-quantica');
    expect(res.body.accepting).toBe(true);
    expect(res.body.applicationsCount).toBe(0);
    const pub = await api().get(`/api/opportunities/${slug}`).expect(200);
    expect(pub.body.responsible.name).toBeTruthy();
    expect(pub.body.applicationsCount).toBeUndefined();
  });

  it('drafts are only visible to their author and admins', async () => {
    const d = await api().post('/api/opportunities').set(await bearer('editor')).send({ title: 'Rascunho de vaga', kind: 'outro', status: 'draft' }).expect(201);
    await api().get(`/api/opportunities/${d.body.id}`).expect(404);
    await api().get(`/api/opportunities/${d.body.id}`).set(await bearer('editor2')).expect(404);
    await api().get(`/api/opportunities/${d.body.id}`).set(await bearer('admin')).expect(200);
    expect((await api().get('/api/opportunities')).body.some((o: { id: string }) => o.id === d.body.id)).toBe(false);
  });

  it('only the author (or an admin) edits it', async () => {
    await api().patch(`/api/opportunities/${id}`).set(await bearer('editor2')).send({ stipend: 'R$ 1' }).expect(403);
    const r = await api().patch(`/api/opportunities/${id}`).set(await bearer('editor')).send({ stipend: 'R$ 700/mês' }).expect(200);
    expect(r.body.stipend).toBe('R$ 700/mês');
    expect(r.body.title).toBe('Iniciação científica em óptica quântica'); // untouched fields stay
  });

  it('a signed-in student applies with a message; the author is notified and sees it', async () => {
    await api().post(`/api/opportunities/${id}/applications`).send({ message: 'Oi' }).expect(401);
    const app = await api().post(`/api/opportunities/${id}/applications`).set(await bearer('leitor')).send({ message: 'Estou no 4º semestre.' }).expect(201);
    expect(app.body.status).toBe('pending');
    await api().post(`/api/opportunities/${id}/applications`).set(await bearer('leitor')).send({ message: 'de novo' }).expect(409);
    await api().post(`/api/opportunities/${id}/applications`).set(await bearer('editor')).send({}).expect(409); // own vacancy

    const notes = await api().get('/api/notifications').set(await bearer('editor')).expect(200);
    expect(notes.body.items.some((n: { kind: string }) => n.kind === 'opportunity_application')).toBe(true);

    await api().get(`/api/opportunities/${id}/applications`).set(await bearer('editor2')).expect(403);
    const list = await api().get(`/api/opportunities/${id}/applications`).set(await bearer('editor')).expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].message).toBe('Estou no 4º semestre.');

    const mine = await api().get('/api/opportunities/applications/mine').set(await bearer('leitor')).expect(200);
    expect(mine.body[0].opportunity.slug).toBe(slug);
  });

  it('the author moves the application along and the student is notified; the student can withdraw', async () => {
    const appId = (await prisma.opportunityApplication.findFirstOrThrow({ where: { opportunityId: id } })).id;
    await api().patch(`/api/opportunities/applications/${appId}`).set(await bearer('editor2')).send({ status: 'accepted' }).expect(403);
    await api().patch(`/api/opportunities/applications/${appId}`).set(await bearer('editor')).send({ status: 'accepted' }).expect(200);
    const notes = await api().get('/api/notifications').set(await bearer('leitor')).expect(200);
    expect(notes.body.items.some((n: { kind: string; link: string }) => n.kind === 'opportunity_status' && n.link === `/vagas/${slug}`)).toBe(true);
    await api().post(`/api/opportunities/applications/${appId}/withdraw`).set(await bearer('colaborador')).expect(404);
    await api().post(`/api/opportunities/applications/${appId}/withdraw`).set(await bearer('leitor')).expect(200);
    // after withdrawing the student may apply again
    await api().post(`/api/opportunities/${id}/applications`).set(await bearer('leitor')).send({ message: 'Voltei' }).expect(201);
  });

  it('closed vacancies and past deadlines refuse applications', async () => {
    await api().patch(`/api/opportunities/${id}`).set(await bearer('editor')).send({ deadline: new Date(Date.now() - 60_000).toISOString() }).expect(200);
    await api().post(`/api/opportunities/${id}/applications`).set(await bearer('colaborador')).send({}).expect(409);
    await api().patch(`/api/opportunities/${id}`).set(await bearer('editor')).send({ deadline: null, status: 'closed' }).expect(200);
    await api().post(`/api/opportunities/${id}/applications`).set(await bearer('colaborador')).send({}).expect(409);
  });

  it('switched off by the superadmin, Vagas is 404 for visitors but stays in the panel', async () => {
    await setSettings({ opportunitiesEnabled: false });
    await api().get('/api/opportunities').expect(404);
    await api().get('/api/opportunities').set(await bearer('leitor')).expect(404);
    await api().get('/api/opportunities').set(await bearer('editor')).expect(200);
    await setSettings({ opportunitiesEnabled: true });
    await api().get('/api/opportunities').expect(200);
  });

  it('deleting a vacancy removes its applications', async () => {
    await api().delete(`/api/opportunities/${id}`).set(await bearer('editor2')).expect(403);
    await api().delete(`/api/opportunities/${id}`).set(await bearer('editor')).expect(204);
    expect(await prisma.opportunityApplication.count({ where: { opportunityId: id } })).toBe(0);
  });
});
