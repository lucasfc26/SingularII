import { beforeEach, describe, expect, it } from 'vitest';
import { authService, db, newsletterService, settingsService } from './index';
import { campaignsService, commentsService, featuresService, statsService, trend, viewsService } from './platform';
import { session } from './session';
import { saveConsent } from '@/utils/consent';
import { can, defaultFeatures, FEATURES, pageForPath } from '@/utils/permissions';

/** Regression suite for the platform features in demo mode (same rules as the API). */
/** Sign in like AuthContext does (login + session). */
const as = async (email: string) => {
  const u = await authService.login(email, 'cosmos123');
  session.set(u.id, u.role);
  return u;
};
const SUPER = 'admin@singularii.ciencia';
const ADMIN = 'administrador@singularii.ciencia';
const COLAB = 'colaborador@singularii.ciencia';
const READER = 'leitor@singularii.ciencia';

beforeEach(() => {
  localStorage.clear();
  session.set(null, null);
});

describe('permissions catalog', () => {
  it('superadmin has every feature; leitor has no panel page', () => {
    expect(defaultFeatures('superadmin')).toHaveLength(FEATURES.length);
    expect(defaultFeatures('leitor').some((f) => f.startsWith('page:'))).toBe(false);
  });
  it('colaborador does not get settings, users or the team page', () => {
    const g = defaultFeatures('colaborador');
    expect(can(g, 'page:settings')).toBe(false);
    expect(can(g, 'page:users')).toBe(false);
    expect(can(g, 'page:admins')).toBe(false);
    expect(can(g, 'page:articles')).toBe(true);
  });
  it('maps admin paths to the page feature that guards them', () => {
    expect(pageForPath('/admin')?.key).toBe('page:dashboard');
    expect(pageForPath('/admin/artigos/novo')?.key).toBe('page:articles');
    expect(pageForPath('/admin/configuracoes')?.key).toBe('page:settings');
    expect(pageForPath('/admin/comentarios')?.key).toBe('page:comments');
  });
});

describe('features table', () => {
  it('builds the sidebar from the role grants and lets the superadmin change them', async () => {
    await as(COLAB);
    const before = await featuresService.mine();
    expect(before.pages.map((p) => p.key)).not.toContain('page:settings');
    await as(SUPER);
    const m = await featuresService.matrix();
    const colabGrants = m.features.filter((f) => f.roles.includes('colaborador')).map((f) => f.key);
    await featuresService.setRole('colaborador', colabGrants.filter((k) => k !== 'page:downloads'));
    await as(COLAB);
    expect((await featuresService.mine()).pages.map((p) => p.key)).not.toContain('page:downloads');
  });
  it('refuses to strip the superadmin or give panel pages to readers', async () => {
    await as(SUPER);
    await expect(featuresService.setRole('superadmin', [])).rejects.toMatchObject({ status: 400 });
    await expect(featuresService.setRole('leitor', ['page:dashboard'])).rejects.toMatchObject({ status: 400 });
  });
  it('only who manages the team can read the matrix', async () => {
    await as(COLAB);
    await expect(featuresService.matrix()).rejects.toMatchObject({ status: 403 });
  });
});

describe('comments', () => {
  const firstArticle = async () => (await db.articles.list()).find((a) => a.status === 'published')!;
  it('need the global switch and the item switch', async () => {
    const a = await firstArticle();
    await as(SUPER);
    await settingsService.update({ commentsEnabled: false });
    await as(READER);
    await expect(commentsService.create('article', a.id, 'Ótimo texto!')).rejects.toMatchObject({ code: 'COMMENTS_DISABLED' });
    await as(SUPER);
    await settingsService.update({ commentsEnabled: true });
    await db.articles.update(a.id, { allowComments: false });
    await as(READER);
    await expect(commentsService.create('article', a.id, 'Ótimo texto!')).rejects.toMatchObject({ code: 'COMMENTS_DISABLED' });
    await db.articles.update(a.id, { allowComments: true });
    await commentsService.create('article', a.id, 'Ótimo texto!');
    const t = await commentsService.list('article', a.id);
    expect(t.enabled).toBe(true);
    expect(t.items.map((c) => c.body)).toContain('Ótimo texto!');
  });
  it('require a login; hidden comments leave the page; only the author or a moderator deletes', async () => {
    const a = await firstArticle();
    await as(SUPER);
    await settingsService.update({ commentsEnabled: true });
    session.set(null, null);
    await expect(commentsService.create('article', a.id, 'anônimo')).rejects.toMatchObject({ status: 401 });
    await as(READER);
    const c = await commentsService.create('article', a.id, 'comentário do leitor');
    await as(COLAB);
    await expect(commentsService.remove(c.id)).rejects.toMatchObject({ status: 403 });
    await as(ADMIN);
    await commentsService.setStatus(c.id, 'hidden');
    expect((await commentsService.list('article', a.id)).items.find((x) => x.id === c.id)).toBeUndefined();
    expect((await commentsService.moderation({ status: 'hidden' })).map((x) => x.id)).toContain(c.id);
    await commentsService.remove(c.id);
    expect((await commentsService.moderation({})).map((x) => x.id)).not.toContain(c.id);
  });
});

describe('newsletter', () => {
  it('respects the switch, and unsubscribing stops the next editions', async () => {
    await as(SUPER);
    await settingsService.update({ newsletterEnabled: false });
    await expect(newsletterService.subscribe('fulano@x.com')).rejects.toBeTruthy();
    await settingsService.update({ newsletterEnabled: true });
    await newsletterService.subscribe('fulano@x.com');
    await newsletterService.subscribe('ciclana@x.com');
    const sub = (await db.subscribers.list()).find((s) => s.email === 'fulano@x.com')!;
    await newsletterService.unsubscribe(sub.unsubscribeToken!);
    const active = (await db.subscribers.list()).filter((s) => !s.unsubscribedAt).length;
    const c = await campaignsService.create({ subject: 'Edição de teste', intro: 'Olá', items: [] });
    const r = await campaignsService.send(c.id);
    expect(r.recipients).toBe(active);
    expect((await db.subscribers.list()).find((s) => s.email === 'ciclana@x.com')!.unsubscribedAt).toBeFalsy();
    // a sent edition can't be sent or edited again
    await expect(campaignsService.send(c.id)).rejects.toMatchObject({ status: 409 });
    await expect(campaignsService.update(c.id, { subject: 'outro' })).rejects.toMatchObject({ status: 409 });
  });
});

describe('settings', () => {
  it('stores the e-mails shown on the site', async () => {
    await as(SUPER);
    await settingsService.update({ editorialEmail: 'redacao@exemplo.org', pressEmail: 'imprensa@exemplo.org' });
    const s = await settingsService.get();
    expect(s.editorialEmail).toBe('redacao@exemplo.org');
    expect(s.pressEmail).toBe('imprensa@exemplo.org');
  });
});

describe('stats', () => {
  it('home numbers are the same the dashboard shows and follow the data', async () => {
    await as(SUPER);
    const pub = await statsService.publicStats();
    const dash = await statsService.dashboard();
    expect(dash.public).toEqual(pub);
    const published = (await db.articles.list()).filter((a) => a.status === 'published' && (!a.publishedAt || new Date(a.publishedAt) <= new Date())).length;
    expect(pub.articlesPublished).toBe(published);
    await settingsService.update({ newsletterEnabled: true });
    await newsletterService.subscribe('pessoa-nova@x.com');
    expect((await statsService.publicStats()).peopleReached).toBe(pub.peopleReached + 1);
  });
  it('trend compares the last 30 days with the 30 before', () => {
    const now = new Date('2026-06-30T12:00:00Z');
    const d = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
    expect(trend([d(1), d(2), d(40)], now)).toBe(100);
    expect(trend([d(1)], now)).toBeNull();
    expect(trend([], now)).toBe(0);
  });
  it('counts views only with the statistics consent', async () => {
    const a = (await db.articles.list())[1]!;
    await viewsService.track('article', a.id);
    expect((await db.articles.get(a.id)).views).toBe(a.views ?? 0);
  });
  it('counts a view once per page load', async () => {
    saveConsent({ preferences: false, statistics: true });
    const a = (await db.articles.list())[0]!;
    await viewsService.track('article', a.id);
    await viewsService.track('article', a.id);
    expect((await db.articles.get(a.id)).views).toBe((a.views ?? 0) + 1);
  });
});
