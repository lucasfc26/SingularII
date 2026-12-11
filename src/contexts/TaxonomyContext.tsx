import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { levelsService, profilesService, topicsService } from '@/services';
import { useQuery } from '@/hooks/useQuery';
import type { Author, Level, Topic } from '@/types';

interface TaxonomyCtx {
  topics: Topic[];
  levels: Level[];
  loading: boolean;
  getTopic: (slug: string) => Topic | undefined;
  getLevel: (id: string) => Level | undefined;
  /** Public profiles (authors and speakers). */
  profiles: Author[];
  /** Profile by id; a neutral placeholder when it no longer exists. */
  getProfile: (id?: string) => Author;
}

export const UNKNOWN_PROFILE: Author = { id: '', slug: '', name: 'Equipe SingularII', role: '', affiliation: '', bio: '', hue: '#6C8CFF' };

const Ctx = createContext<TaxonomyCtx | null>(null);

/** Loads topics and difficulty levels once for the whole app (refreshes after admin edits). */
export function TaxonomyProvider({ children }: { children: ReactNode }) {
  const t = useQuery(() => topicsService.list(), [], ['topics']);
  const l = useQuery(() => levelsService.list(), [], ['levels']);
  const p = useQuery(() => profilesService.list(), [], ['users', 'articles', 'news', 'events']);
  const value = useMemo<TaxonomyCtx>(() => {
    const topics = t.data ?? [];
    const levels = l.data ?? [];
    const bySlug = new Map(topics.map((x) => [x.slug, x]));
    const byId = new Map(levels.map((x) => [x.id, x]));
    const profiles = p.data ?? [];
    const profileById = new Map(profiles.map((x) => [x.id, x]));
    return {
      topics, levels, profiles, loading: t.loading || l.loading || p.loading,
      getTopic: (s) => bySlug.get(s), getLevel: (id) => byId.get(id),
      getProfile: (id) => (id && profileById.get(id)) || UNKNOWN_PROFILE,
    };
  }, [t.data, l.data, p.data, t.loading, l.loading, p.loading]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTaxonomy() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useTaxonomy must be used within TaxonomyProvider');
  return c;
}
