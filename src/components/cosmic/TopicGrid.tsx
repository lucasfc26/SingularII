import { motion } from 'framer-motion';
import type { Topic } from '@/types';
import { fadeUp, inViewProps, stagger } from '@/animations/variants';
import { gridClass, isLarge, layoutOf } from '@/utils/topicLayout';
import { cn } from '@/utils/cn';
import { TopicCard } from './TopicVisual';

/**
 * Bento grid of topics driven by each topic's layout (set in the admin).
 * Phones: one column, every card the same height. Tablets: two columns.
 * Desktop: 6-column grid with fixed row height, so cards line up.
 */
export function TopicGrid({ topics, className }: { topics: Topic[]; className?: string }) {
  return (
    <motion.div variants={stagger} {...inViewProps} className={cn('grid auto-rows-[320px] grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-6 md:auto-rows-[300px]', className)}>
      {topics.map((t) => {
        const l = layoutOf(t);
        return (
          <motion.div key={t.slug} variants={fadeUp} className={gridClass(l)}>
            <TopicCard topic={t} size={isLarge(l) ? 'large' : 'normal'} className="h-full min-h-0" />
          </motion.div>
        );
      })}
    </motion.div>
  );
}
