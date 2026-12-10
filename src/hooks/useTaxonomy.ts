import { useTaxonomy } from '@/contexts/TaxonomyContext';

export const useTopics = () => {
  const { topics, getTopic, loading } = useTaxonomy();
  return { topics, getTopic, loading };
};
export const useLevels = () => {
  const { levels, getLevel, loading } = useTaxonomy();
  return { levels, getLevel, loading };
};
