import { memo } from 'react';
import { useLevels, useTopics } from '@/hooks/useTaxonomy';
import { Chip } from '@/components/ui/Misc';
import { cn } from '@/utils/cn';

const toggle = (xs: string[], x: string) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);

/** Multi-select of the topics managed in Admin → Temas. */
export const TopicChips = memo(function TopicChips({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { topics } = useTopics();
  return <div className="flex flex-wrap gap-1.5">{topics.map((t) => <Chip key={t.slug} active={value.includes(t.slug)} onClick={() => onChange(toggle(value, t.slug))}>{t.name}</Chip>)}</div>;
});

/** Multi-select of difficulty levels, each in its own color. */
export const LevelPicker = memo(function LevelPicker({ value = [], onChange }: { value?: string[]; onChange: (v: string[]) => void }) {
  const { levels } = useLevels();
  if (!levels.length) return <p className="text-xs text-muted">Nenhum nível cadastrado (Painel → Níveis).</p>;
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Nível de dificuldade">
      {levels.map((l) => {
        const on = value.includes(l.id);
        return (
          <button
            key={l.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(toggle(value, l.id))}
            className={cn('inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[13px] transition', on ? 'text-fg' : 'border-line text-muted hover:text-fg')}
            style={on ? { borderColor: l.color, background: `color-mix(in oklab, ${l.color} 18%, transparent)` } : undefined}
          >
            <span className="size-2 rounded-full" style={{ background: l.color }} aria-hidden />
            {l.name}
          </button>
        );
      })}
    </div>
  );
});
