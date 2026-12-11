import { describe, expect, it } from 'vitest';
import { articles } from '@/data/articles';
import { news } from '@/data/news';
import { events } from '@/data/events';
import { duplicateArticle, duplicateEvent, duplicateNews } from './duplicate';

describe('duplicar', () => {
  it('article and news copies are drafts with new id/slug, no views or owner', () => {
    const a = duplicateArticle({ ...articles[0]!, views: 900, createdById: 'u1', status: 'published', featured: true });
    expect(a.id).not.toBe(articles[0]!.id);
    expect(a.slug).not.toBe(articles[0]!.slug);
    expect(a).toMatchObject({ status: 'draft', views: 0, featured: false, createdById: undefined });
    expect(a.title).toMatch(/\(cópia\)$/);
    const n = duplicateNews({ ...news[0]!, views: 50, highlight: true, status: 'published' });
    expect(n).toMatchObject({ status: 'draft', views: 0, highlight: false });
    expect(n.body).toEqual(news[0]!.body);
  });
  it('event copy keeps the content but none of the people', () => {
    const src = { ...events[0]!, registeredCount: 120, views: 30, certificateEnabled: true, certificateCode: 'ABC123', statusOverride: 'full' as const };
    const e = duplicateEvent(src);
    expect(e).toMatchObject({ registeredCount: 0, views: 0, certificateEnabled: false, certificateCode: undefined, statusOverride: undefined, createdById: undefined });
    expect(e.schedule).toEqual(src.schedule);
    expect(e.speakers).toEqual(src.speakers);
    expect(e.description).toBe(src.description);
    // a deep copy: editing the copy never touches the original
    e.schedule.push({ time: '23:00', title: 'extra' } as never);
    expect(src.schedule.length).toBe(events[0]!.schedule.length);
  });
});
