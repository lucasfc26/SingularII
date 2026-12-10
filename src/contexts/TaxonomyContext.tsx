import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { levelsService, topicsService } from '@/services';
import { useQuery } from '@/hooks/useQuery';
import type { Level, Topic } from '@/types';

interface TaxonomyCtx {
  topics: Topic[];
  levels: Level[];
  loading: boolean;
  getTopic: (slug: string) => Topic | undefined;
  getLevel: (id: string) => Level | undefined;
}

const Ctx = createContext<TaxonomyCtx | null>(null);

/** Loads topics and difficulty levels once for the whole app (refreshes after admin edits). */
export function TaxonomyProvider({ children }: { children: ReactNode }) {
  const t = useQuery(() => topicsService.list(), [], ['topics']);
  const l = useQuery(() => levelsService.list(), [], ['levels']);
  const value = useMemo<TaxonomyCtx>(() => {
    const topics = t.data ?? [];
    const levels = l.data ?? [];
    const bySlug = new Map(topics.map((x) => [x.slug, x]));
    const byId = new Map(levels.map((x) => [x.id, x]));
    return { topics, levels, loading: t.loading || l.loading, getTopic: (s) => bySlug.get(s), getLevel: (id) => byId.get(id) };
  }, [t.data, l.data, t.loading, l.loading]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTaxonomy() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useTaxonomy must be used within TaxonomyProvider');
  return c;
}
