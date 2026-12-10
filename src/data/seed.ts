/**
 * Seed decoration: who created each item (so editors only see their own) and
 * a difficulty level. Kept apart from the content files so they stay readable.
 */
import type { Article, EventItem, NewsItem } from '@/types';
import { articles as rawArticles } from './articles';
import { news as rawNews } from './news';
import { events as rawEvents } from './events';

/** u1 = superadmin, u3 = editora (demo accounts in data/users.ts). */
const owner = (i: number) => (i % 3 === 0 ? 'u3' : 'u1');
const LEVELS = ['lvl-medio', 'lvl-graduacao', 'lvl-pos'];
const level = (i: number) => [LEVELS[i % 3]!];

export const articles: Article[] = rawArticles.map((a, i) => ({
  ...a,
  createdById: a.createdById ?? owner(i),
  levels: a.levels ?? level(i),
  featuredOrder: a.featured ? i : undefined,
}));
export const news: NewsItem[] = rawNews.map((n, i) => ({ ...n, createdById: n.createdById ?? owner(i), levels: n.levels ?? level(i + 1) }));
export const events: EventItem[] = rawEvents.map((e, i) => {
  const hours = Math.max(1, Math.round((+new Date(e.endsAt) - +new Date(e.startsAt)) / 36e5));
  const past = new Date(e.endsAt) < new Date();
  return {
    ...e,
    createdById: e.createdById ?? owner(i),
    levels: e.levels ?? level(i),
    workloadHours: e.workloadHours ?? Math.min(hours, 40),
    certificateEnabled: e.certificateEnabled ?? past,
    certificateCode: e.certificateCode ?? (past ? `CERT-${e.id.replace(/\W/g, '').toUpperCase()}` : undefined),
    certificateRequiresAttendance: e.certificateRequiresAttendance ?? true,
  };
});
