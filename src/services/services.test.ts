import { beforeEach, describe, expect, it } from 'vitest';
import type { EventItem, Topic, User } from '@/types';
import { articlesService, certificatesService, db, eventStatus, levelsService, topicsService } from './index';
import { session } from './session';

/** Regression suite for the demo (localStorage) data layer: same rules the API enforces. */
beforeEach(() => {
  localStorage.clear();
  session.set('u1', 'superadmin');
});

describe('ownership', () => {
  it('editor cannot edit or delete content created by someone else', async () => {
    const all = await db.articles.list();
    const notMine = all.find((a) => a.createdById !== 'u3')!;
    session.set('u3', 'editor');
    await expect(articlesService.update(notMine.id, { title: 'x' })).rejects.toMatchObject({ status: 403 });
    await expect(articlesService.remove(notMine.id)).rejects.toMatchObject({ status: 403 });
  });
  it('editor manages own content; creations are stamped with the author', async () => {
    session.set('u3', 'editor');
    const base = (await db.articles.list())[0];
    const created = await articlesService.create({ ...base, id: 'mine-1', slug: 'mine-1', createdById: undefined });
    expect(created.createdById).toBe('u3');
    await expect(articlesService.update('mine-1', { title: 'Editado' })).resolves.toMatchObject({ title: 'Editado' });
  });
  it('admin manages everything', async () => {
    const theirs = (await db.articles.list()).find((a) => a.createdById === 'u3')!;
    await expect(articlesService.update(theirs.id, { title: 'Admin' })).resolves.toMatchObject({ title: 'Admin' });
  });
});

describe('home carousel', () => {
  it('admin picks and orders the carousel articles', async () => {
    const live = (await articlesService.carousel()).map((a) => a.id);
    const pick = [live[1], live[0]];
    await articlesService.setCarousel(pick);
    expect((await articlesService.carousel()).map((a) => a.id)).toEqual(pick);
  });
  it('editor cannot change the carousel', async () => {
    session.set('u3', 'editor');
    await expect(articlesService.setCarousel([])).rejects.toMatchObject({ status: 403 });
  });
});

describe('topics', () => {
  const topic: Topic = { id: 't-new', slug: 'ondas', name: 'Ondas', tagline: '', description: '', cover: '', visual: 'cosmos', keyFigure: { label: '', value: '' }, layout: { colSpan: 2, rowSpan: 1 } } as Topic;
  it('create → associate content → rename slug → delete detaches', async () => {
    await topicsService.create(topic);
    await expect(topicsService.create(topic)).rejects.toMatchObject({ status: 409 });
    const [a] = await db.articles.list();
    const [e] = await db.events.list();
    await topicsService.setContent('ondas', { articles: [a.id], news: [], events: [e.id] });
    expect(await topicsService.content('ondas')).toEqual({ articles: [a.id], news: [], events: [e.id] });
    await topicsService.update('t-new', { slug: 'ondas-gravitacionais' });
    expect((await db.articles.get(a.id)).topics).toContain('ondas-gravitacionais');
    await topicsService.remove('t-new');
    expect((await db.articles.get(a.id)).topics).not.toContain('ondas-gravitacionais');
  });
  it('reorder persists positions', async () => {
    const ids = (await topicsService.list()).map((t) => t.id).reverse();
    await topicsService.reorder(ids);
    expect((await topicsService.list()).map((t) => t.id)).toEqual(ids);
  });
});

describe('levels', () => {
  it('ships médio/graduação/pós with green/yellow/red; deleting detaches from content', async () => {
    const lv = await levelsService.list();
    expect(lv.map((l) => [l.name, l.color])).toEqual([['Ensino médio', '#22C55E'], ['Graduação', '#EAB308'], ['Pós-graduação', '#EF4444']]);
    const tagged = (await db.articles.list()).find((a) => a.levels?.includes('lvl-pos'))!;
    await levelsService.remove('lvl-pos');
    expect((await db.articles.get(tagged.id)).levels).not.toContain('lvl-pos');
  });
});

describe('certificates', () => {
  it('participant claims with the code after attending; certificate carries name, speaker and hours', async () => {
    const past = (await db.events.list()).find((e) => new Date(e.endsAt) < new Date()) as EventItem;
    const ev = await certificatesService.configure(past.id, { enabled: true, workloadHours: 4, requiresAttendance: true, regenerate: true });
    const user = { id: 'u5', name: 'Ana Teste', email: 'ana.teste@x.com' } as User;
    // registered before the event happened
    const reg = await db.registrations.create({ id: 'r-test', eventId: ev.id, userId: user.id, name: user.name, email: user.email, status: 'confirmed', createdAt: ev.startsAt, code: 'TEST' });
    session.set('u5', 'leitor');
    await expect(certificatesService.claim(ev.certificateCode!, user)).rejects.toMatchObject({ status: 403 }); // not marked present
    await expect(certificatesService.claim('CERT-ZZZZZZ', user)).rejects.toMatchObject({ status: 404 });
    await db.registrations.update(reg.id, { attended: true });
    const cert = await certificatesService.claim(ev.certificateCode!.toLowerCase(), user);
    expect(cert).toMatchObject({ participantName: 'Ana Teste', hours: 4, eventTitle: ev.title, speakers: ev.speakers.map((s) => s.name) });
    const checked = await certificatesService.verify(cert.verificationCode);
    expect(checked).toMatchObject({ id: cert.id });
    // public check: no e-mail or internal ids, same as the API
    expect(checked).not.toHaveProperty('participantEmail');
    expect(checked).not.toHaveProperty('registrationId');
    // claiming twice returns the same certificate instead of duplicating
    expect((await certificatesService.claim(ev.certificateCode!, user)).id).toBe(cert.id);
  });
});

describe('registration window', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  const ev = { endsAt: '2027-01-10T12:00:00Z', registeredCount: 0, capacity: 10 } as EventItem;
  it('is "soon" before registrations open and "open" after', () => {
    expect(eventStatus({ ...ev, registrationOpensAt: '2026-12-11T12:00:00Z' }, now)).toBe('soon');
    expect(eventStatus({ ...ev, registrationOpensAt: '2026-12-09T12:00:00Z' }, now)).toBe('open');
  });
  it('a manual "open" opens early', () => {
    expect(eventStatus({ ...ev, registrationOpensAt: '2026-12-11T12:00:00Z', statusOverride: 'open' }, now)).toBe('open');
  });
});
