import { prisma } from '../db.js';
import { liveWhere } from './domain.js';

/**
 * Numbers shown on the site ("A curiosidade é apenas o começo") — the same
 * function feeds the admin dashboard, so both always agree.
 */
export async function publicStats(now = new Date()) {
  const live = liveWhere(now);
  const [articles, news, eventsHeld, events, media, userEmails, subscriberEmails, registrationEmails] = await Promise.all([
    prisma.article.count({ where: live }),
    prisma.news.count({ where: live }),
    prisma.event.count({ where: { endsAt: { lt: now } } }),
    prisma.event.count(),
    prisma.media.count(),
    prisma.user.findMany({ where: { status: { not: 'suspended' } }, select: { email: true } }),
    prisma.subscriber.findMany({ where: { unsubscribedAt: null }, select: { email: true } }),
    prisma.registration.findMany({ where: { status: { not: 'cancelled' } }, select: { email: true }, distinct: ['email'] }),
  ]);
  // people reached: distinct e-mails among accounts, newsletter subscribers and event participants
  const people = new Set([...userEmails, ...subscriberEmails, ...registrationEmails].map((x) => x.email.toLowerCase())).size;
  return {
    articlesPublished: articles,
    eventsHeld,
    peopleReached: people,
    contentsAvailable: articles + news + events + media,
  };
}

const monthKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

/** Last 12 months (oldest first) as keys and short pt-BR labels. */
export function lastMonths(now = new Date(), n = 12) {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (n - 1 - i), 1));
    return { key: monthKey(d), label: d.toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' }).replace('.', '') };
  });
}

/** Count dates per month for the given month keys. */
export function perMonth(dates: (Date | string | null | undefined)[], months: { key: string }[], weights?: number[]) {
  const idx = new Map(months.map((m, i) => [m.key, i]));
  const out = months.map(() => 0);
  dates.forEach((d, i) => {
    if (!d) return;
    const j = idx.get(monthKey(new Date(d)));
    if (j !== undefined) out[j]! += weights?.[i] ?? 1;
  });
  return out;
}

/** Growth of the last 30 days compared with the 30 days before (in %; null when there is no base). */
export function trend(dates: (Date | string | null | undefined)[], now = new Date()) {
  const day = 86_400_000;
  const t = now.getTime();
  let cur = 0;
  let prev = 0;
  for (const d of dates) {
    if (!d) continue;
    const x = new Date(d).getTime();
    if (x > t) continue;
    if (x > t - 30 * day) cur++;
    else if (x > t - 60 * day) prev++;
  }
  return prev === 0 ? (cur > 0 ? null : 0) : Math.round(((cur - prev) / prev) * 100);
}

export async function dashboardStats(now = new Date()) {
  const months = lastMonths(now);
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  const [pub, arts, nws, evs, users, regs, media, subs, comments, views, categories] = await Promise.all([
    publicStats(now),
    prisma.article.findMany({ select: { id: true, title: true, status: true, publishedAt: true, updatedAt: true, views: true, categoryId: true } }),
    prisma.news.findMany({ select: { id: true, title: true, status: true, publishedAt: true, views: true, categoryId: true } }),
    prisma.event.findMany({ select: { id: true, title: true, slug: true, startsAt: true, endsAt: true, capacity: true, registeredCount: true, views: true } }),
    prisma.user.findMany({ select: { createdAt: true } }),
    prisma.registration.findMany({ where: { status: { not: 'cancelled' } }, select: { id: true, name: true, eventId: true, createdAt: true, status: true } }),
    prisma.media.count(),
    prisma.subscriber.count({ where: { unsubscribedAt: null } }),
    prisma.comment.count(),
    prisma.dailyView.findMany({ where: { day: { gte: from } }, select: { day: true, count: true, kind: true } }),
    prisma.category.findMany({ select: { id: true, name: true, hue: true } }),
  ]);
  const isPublished = (x: { status: string; publishedAt: Date }) => x.status === 'published' || (x.status === 'scheduled' && x.publishedAt <= now);
  const pubArts = arts.filter(isPublished);
  const pubNews = nws.filter(isPublished);
  const series = {
    articles: perMonth(pubArts.map((a) => a.publishedAt), months),
    news: perMonth(pubNews.map((n) => n.publishedAt), months),
    events: perMonth(evs.map((e) => e.startsAt), months),
    users: perMonth(users.map((u) => u.createdAt), months),
    registrations: perMonth(regs.map((r) => r.createdAt), months),
    views: perMonth(views.map((v) => v.day), months, views.map((v) => v.count)),
  };
  return {
    public: pub,
    totals: {
      articles: arts.length,
      news: nws.length,
      events: evs.length,
      users: users.length,
      registrations: regs.length,
      views: arts.reduce((s, a) => s + a.views, 0) + nws.reduce((s, n) => s + n.views, 0) + evs.reduce((s, e) => s + e.views, 0),
      media,
      subscribers: subs,
      comments,
    },
    trends: {
      articles: trend(pubArts.map((a) => a.publishedAt), now),
      news: trend(pubNews.map((n) => n.publishedAt), now),
      events: trend(evs.map((e) => e.startsAt), now),
      users: trend(users.map((u) => u.createdAt), now),
      registrations: trend(regs.map((r) => r.createdAt), now),
      views: (() => {
        const day = 86_400_000;
        const t = now.getTime();
        const sum = (a: number, b: number) => views.filter((v) => v.day.getTime() > t - a * day && v.day.getTime() <= t - b * day).reduce((s, v) => s + v.count, 0);
        const cur = sum(30, 0);
        const prev = sum(60, 30);
        return prev === 0 ? (cur > 0 ? null : 0) : Math.round(((cur - prev) / prev) * 100);
      })(),
    },
    series,
    growth: months.map((m, i) => ({ label: m.label, views: series.views[i]!, users: series.users[i]! })),
    registrationsByEvent: evs
      .filter((e) => e.endsAt >= now)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
      .slice(0, 6)
      .map((e) => ({ label: e.title.split(':')[0]!.slice(0, 22), value: e.registeredCount, capacity: e.capacity })),
    contentByCategory: categories.map((c) => ({ label: c.name, hue: c.hue, value: arts.filter((a) => a.categoryId === c.id).length + nws.filter((n) => n.categoryId === c.id).length })),
    recent: [
      ...arts.map((a) => ({ kind: 'Artigo', id: a.id, title: a.title, status: a.status, date: a.updatedAt })),
      ...nws.map((n) => ({ kind: 'Notícia', id: n.id, title: n.title, status: n.status, date: n.publishedAt })),
    ]
      .sort((a, b) => b.date.getTime() - a.date.getTime())
      .slice(0, 7),
    upcoming: evs
      .filter((e) => e.startsAt > now)
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
      .slice(0, 5),
    recentRegistrations: regs.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 5),
  };
}
