import { useTaxonomy } from '@/contexts/TaxonomyContext';

export const useTopics = () => {
  const { topics, getTopic, loading } = useTaxonomy();
  return { topics, getTopic, loading };
};
export const useLevels = () => {
  const { levels, getLevel, loading } = useTaxonomy();
  return { levels, getLevel, loading };
};

/** Public profiles of authors and speakers. */
export const useProfiles = () => {
  const { profiles, getProfile, loading } = useTaxonomy();
  return { profiles, getProfile, loading };
};
