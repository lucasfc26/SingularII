import { beforeEach, describe, expect, it } from 'vitest';
import { authService, db, searchAll, settingsService } from './index';
import { notificationsService } from './community';
import { opportunitiesService } from './opportunities';
import { session } from './session';
import { sectionEnabled, sectionForPath } from '@/utils/sections';

/** Regression suite for Vagas and the page switches in demo mode (same rules as the API). */
const as = async (email: string) => {
  const u = await authService.login(email, 'cosmos123');
  session.set(u.id, u.role);
  return u;
};
const SUPER = 'admin@singularii.ciencia';
const ADMIN = 'administrador@singularii.ciencia';
const EDITOR = 'editora@singularii.ciencia';
const READER = 'leitor@singularii.ciencia';

beforeEach(() => {
  session.set(null, null);
});

describe('páginas do site', () => {
  it('maps public routes to their section', () => {
    expect(sectionForPath('/noticias')).toBe('news');
    expect(sectionForPath('/eventos/semana-de-astronomia')).toBe('events');
    expect(sectionForPath('/ao-vivo/abc')).toBe('live');
    expect(sectionForPath('/vagas')).toBe('opportunities');
    expect(sectionForPath('/explorar')).toBeUndefined();
    expect(sectionEnabled({}, 'articles')).toBe(true);
    expect(sectionEnabled({ articlesEnabled: false }, 'articles')).toBe(false);
  });

  it('only the superadmin switches pages; admins still save the rest', async () => {
    await as(ADMIN);
    await expect(settingsService.update({ newsEnabled: false })).rejects.toMatchObject({ status: 403 });
    const cur = await settingsService.get();
    await settingsService.update({ ...cur, tagline: 'Outra descrição' });
    await as(SUPER);
    await settingsService.update({ newsEnabled: false });
    expect((await settingsService.get()).newsEnabled).toBe(false);
    await settingsService.update({ newsEnabled: true });
  });

  it('search skips pages switched off', async () => {
    await as(SUPER);
    await settingsService.update({ articlesEnabled: false });
    session.set(null, null);
    expect((await searchAll('a')).some((h) => h.kind === 'artigo')).toBe(false);
    await as(SUPER);
    await settingsService.update({ articlesEnabled: true });
  });
});

describe('vagas', () => {
  it('lists open vacancies first and filters by level and kind', async () => {
    const open = await opportunitiesService.list({ only: 'open' });
    expect(open.length).toBeGreaterThan(0);
    expect(open.every((o) => o.accepting)).toBe(true);
    const all = await opportunitiesService.list();
    expect(all.some((o) => !o.accepting)).toBe(true);
    const firstClosed = all.findIndex((o) => !o.accepting);
    expect(all.slice(firstClosed).every((o) => !o.accepting)).toBe(true);
    expect((await opportunitiesService.list({ level: 'mestrado' })).every((o) => o.levels.includes('mestrado'))).toBe(true);
    expect((await opportunitiesService.list({ kind: 'estagio' })).every((o) => o.kind === 'estagio')).toBe(true);
    // visitors never see who applied
    expect(all.every((o) => o.applicationsCount === undefined)).toBe(true);
  });

  it('readers cannot publish; the editor publishes and only the author edits', async () => {
    await as(READER);
    await expect(opportunitiesService.create({ title: 'Bolsa X', kind: 'bolsa', summary: '', description: '', organization: '', levels: [], tags: [], modality: 'remoto', location: '', stipend: '', workload: '', applicationPrompt: '', status: 'open' })).rejects.toMatchObject({ status: 403 });
    await as(EDITOR);
    const o = await opportunitiesService.create({ title: 'Monitoria de Física I', kind: 'monitoria', summary: 'Plantões de dúvidas', description: '', organization: 'DF', levels: ['graduacao'], tags: [' ensino ', 'ensino'], modality: 'presencial', location: '', stipend: '', workload: '6 h', applicationPrompt: '', status: 'open' });
    expect(o.slug).toBe('monitoria-de-fisica-i');
    expect(o.tags).toEqual(['ensino']);
    expect(o.canManage).toBe(true);
    await as('colaborador@singularii.ciencia');
    await expect(opportunitiesService.update(o.id, { stipend: 'R$ 1' })).rejects.toMatchObject({ status: 403 });
  });

  it('a student applies with a message; the author is notified and decides; the student sees the result', async () => {
    await as(EDITOR);
    const o = await opportunitiesService.create({ title: 'Estágio em astronomia observacional', kind: 'estagio', summary: '', description: '', organization: '', levels: ['ensino_medio'], tags: [], modality: 'presencial', location: '', stipend: '', workload: '', applicationPrompt: 'Quais dias você pode?', status: 'open' });
    await expect(opportunitiesService.apply(o.id, 'eu')).rejects.toMatchObject({ status: 409 }); // own vacancy

    session.set(null, null);
    await expect(opportunitiesService.apply(o.id, 'oi')).rejects.toMatchObject({ status: 401 });
    const reader = await as(READER);
    const app = await opportunitiesService.apply(o.id, '  Posso às terças e quintas.  ');
    expect(app.message).toBe('Posso às terças e quintas.');
    await expect(opportunitiesService.apply(o.id, 'de novo')).rejects.toMatchObject({ status: 409 });
    await expect(opportunitiesService.applications(o.id)).rejects.toMatchObject({ status: 403 });

    const editor = await as(EDITOR);
    expect((await notificationsService.list()).items.some((n) => n.kind === 'opportunity_application' && n.userId === editor.id)).toBe(true);
    const apps = await opportunitiesService.applications(o.id);
    expect(apps).toHaveLength(1);
    expect(apps[0]!.user?.id).toBe(reader.id);
    await opportunitiesService.setStatus(apps[0]!.id, 'accepted');

    await as(READER);
    const mine = await opportunitiesService.mine();
    expect(mine.find((a) => a.opportunityId === o.id)?.status).toBe('accepted');
    expect((await notificationsService.list()).items.some((n) => n.kind === 'opportunity_status' && n.link === `/vagas/${o.slug}`)).toBe(true);
  });

  it('closed vacancies refuse applications; a withdrawn application can be sent again', async () => {
    await as(EDITOR);
    const o = await opportunitiesService.create({ title: 'Projeto de extensão em escolas', kind: 'projeto', summary: '', description: '', organization: '', levels: [], tags: [], modality: 'presencial', location: '', stipend: '', workload: '', applicationPrompt: '', status: 'open' });
    await as(READER);
    const a = await opportunitiesService.apply(o.id, '');
    await opportunitiesService.withdraw(a.id);
    await opportunitiesService.apply(o.id, 'Voltei');
    await as(EDITOR);
    await opportunitiesService.update(o.id, { status: 'closed' });
    await as('colaborador@singularii.ciencia');
    await expect(opportunitiesService.apply(o.id, '')).rejects.toMatchObject({ status: 409 });
  });

  it('drafts are only visible to their author and admins', async () => {
    await as(EDITOR);
    const d = await opportunitiesService.create({ title: 'Vaga em rascunho', kind: 'outro', summary: '', description: '', organization: '', levels: [], tags: [], modality: 'remoto', location: '', stipend: '', workload: '', applicationPrompt: '', status: 'draft' });
    session.set(null, null);
    await expect(opportunitiesService.get(d.slug)).rejects.toMatchObject({ status: 404 });
    await as(ADMIN);
    expect((await opportunitiesService.get(d.slug)).id).toBe(d.id);
  });

  it('switched off, Vagas is 404 for visitors but the team keeps the panel', async () => {
    await as(SUPER);
    await settingsService.update({ opportunitiesEnabled: false });
    session.set(null, null);
    await expect(opportunitiesService.list()).rejects.toMatchObject({ status: 404 });
    await as(EDITOR);
    expect((await opportunitiesService.managed()).length).toBeGreaterThan(0);
    await as(SUPER);
    await settingsService.update({ opportunitiesEnabled: true });
    expect(await db.opportunities.list()).not.toHaveLength(0);
  });
});
