import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import type { EventItem, ScheduleItem, Speaker } from '@/types';
import { useProfiles } from '@/hooks/useTaxonomy';
import { Avatar } from '@/components/ui/Misc';
import { dayLabel, groupSchedule, isMultiDay } from '@/utils/schedule';
import { cn } from '@/utils/cn';

type Ev = Pick<EventItem, 'startsAt' | 'endsAt' | 'schedule' | 'speakers'>;

/**
 * Program of an event: split by day when the event lasts more than one day.
 * Items with a description open below when clicked.
 * `timeline`: event page · `live`: Ao Vivo room (highlights the item happening now).
 */
export function EventSchedule({ event, variant = 'timeline', current = -1 }: { event: Ev; variant?: 'timeline' | 'live'; current?: number }) {
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const days = groupSchedule(event);
  const multi = isMultiDay(event) && days.length > 0;
  const toggle = (id: string) => setOpen((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const speaker = (id?: string) => event.speakers.find((s) => s.id === id);

  return (
    <div className={cn(variant === 'timeline' ? 'space-y-10' : 'space-y-5')}>
      {days.map((day) => (
        <div key={day.date}>
          {multi && (
            <h3 className={cn('font-display font-semibold first-letter:uppercase', variant === 'timeline' ? 'mb-4 text-lg' : 'mb-2 text-sm text-muted')}>
              {dayLabel(day.date, event)}
            </h3>
          )}
          {variant === 'timeline' ? (
            <ol className="relative space-y-1 border-l border-line pl-8">
              {day.items.map(({ item }, i) => (
                <motion.li key={item.id} initial={{ opacity: 0, x: -10 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.06 }} className="relative pb-6">
                  <span className="absolute top-1.5 -left-[37px] size-[9px] rounded-full border-2 border-accent bg-bg shadow-[0_0_10px_var(--accent)]" aria-hidden />
                  <Item item={item} sp={speaker(item.speakerId)} open={open.has(item.id)} onToggle={() => toggle(item.id)} variant="timeline" />
                </motion.li>
              ))}
            </ol>
          ) : (
            <ol className="space-y-1">
              {day.items.map(({ item, index }) => {
                const isNow = index === current;
                const past = current >= 0 && !isNow && dayIndexBefore(days, index, current);
                return (
                  <li key={item.id} className={cn('rounded-lg px-3 py-2.5 transition', isNow ? 'bg-danger/10 ring-1 ring-danger/30' : past && 'opacity-55')} aria-current={isNow ? 'step' : undefined}>
                    <Item item={item} sp={speaker(item.speakerId)} open={open.has(item.id)} onToggle={() => toggle(item.id)} variant="live" isNow={isNow} />
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      ))}
    </div>
  );
}

/** Whether the item at `index` comes before the current one in program order. */
function dayIndexBefore(days: ReturnType<typeof groupSchedule>, index: number, current: number) {
  const order = days.flatMap((d) => d.items.map((x) => x.index));
  return order.indexOf(index) < order.indexOf(current);
}

function Item({ item, sp, open, onToggle, variant, isNow }: { item: ScheduleItem; sp?: Speaker; open: boolean; onToggle: () => void; variant: 'timeline' | 'live'; isNow?: boolean }) {
  const { getProfile } = useProfiles();
  const hasMore = !!item.description?.trim();
  const avatar = sp?.profileId ? getProfile(sp.profileId)?.avatar : undefined;
  const head = variant === 'timeline' ? (
    <>
      <p className="font-mono text-sm text-accent">{item.time}</p>
      <p className="mt-1 flex items-start gap-2 font-display text-lg font-medium">
        <span className="min-w-0">{item.title}</span>
        {hasMore && <ChevronDown className={cn('mt-1.5 size-4 shrink-0 text-muted transition-transform', open && 'rotate-180')} aria-hidden />}
      </p>
      {sp && <p className="mt-2 flex items-center gap-2 text-sm text-fg/80"><Avatar name={sp.name} hue={sp.hue} src={avatar} size={22} /> {sp.name}</p>}
    </>
  ) : (
    <span className="flex gap-4">
      <span className="w-12 shrink-0 font-mono text-sm text-accent">{item.time}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 font-medium">
          {item.title}
          {isNow && <span className="rounded bg-danger px-1.5 py-0.5 font-mono text-[9px] tracking-widest text-white uppercase">agora</span>}
          {hasMore && <ChevronDown className={cn('ml-auto size-4 shrink-0 text-muted transition-transform', open && 'rotate-180')} aria-hidden />}
        </span>
        {sp && <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted"><Avatar name={sp.name} hue={sp.hue} src={avatar} size={16} /> {sp.name}</span>}
      </span>
    </span>
  );

  if (!hasMore) return head;
  const panelId = `programa-${item.id}`;
  return (
    <>
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={panelId} className="group -m-1 block w-[calc(100%+0.5rem)] rounded-lg p-1 text-left transition hover:bg-fg/[0.03]">
        {head}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div id={panelId} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }} className="overflow-hidden">
            <div className={cn('space-y-2 leading-relaxed whitespace-pre-line text-fg/80', variant === 'timeline' ? 'pt-3 text-[15px]' : 'pt-2 pl-16 text-sm')}>
              {item.description}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
