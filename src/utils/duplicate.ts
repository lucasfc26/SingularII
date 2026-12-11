import type { Article, EventItem, NewsItem } from '@/types';
import { uid } from './format';

/**
 * Copies of content for "Duplicar". Only the content is copied: views,
 * comments, sign-ups, certificates and the owner stay with the original
 * (the owner of the copy is whoever duplicates it).
 */
const suffix = () => Date.now().toString(36);

export function duplicateArticle(a: Article): Article {
  return { ...structuredClone(a), id: uid('art'), slug: `${a.slug}-copia-${suffix()}`, title: `${a.title} (cópia)`, status: 'draft', scheduledFor: undefined, featured: false, featuredOrder: undefined, views: 0, createdById: undefined };
}

export function duplicateNews(n: NewsItem): NewsItem {
  return { ...structuredClone(n), id: uid('news'), slug: `${n.slug}-copia-${suffix()}`, title: `${n.title} (cópia)`, status: 'draft', scheduledFor: undefined, highlight: false, views: 0, createdById: undefined };
}

/**
 * Event copy: program, speakers, place, supporters, attachments and workload.
 * Never the people: no registrations, no counter, no certificates. Certificates
 * start off, so the copy gets its own claim code when they are turned on.
 */
export function duplicateEvent(e: EventItem): EventItem {
  return {
    ...structuredClone(e),
    id: uid('evt'),
    slug: `${e.slug}-copia-${suffix()}`,
    title: `${e.title} (cópia)`,
    registeredCount: 0,
    views: 0,
    statusOverride: undefined,
    featured: false,
    certificateEnabled: false,
    liveCertificateOpen: false,
    liveCheckinOpen: false,
    liveCheckinOpenedAt: undefined,
    // notices belong to the original edition
    updates: [],
    certificateCode: undefined,
    createdById: undefined,
  };
}
