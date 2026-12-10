import type { ID } from '@/types';
import { useLevels } from '@/hooks/useTaxonomy';
import { cn } from '@/utils/cn';

/** Difficulty level tags (Ensino médio, Graduação…) in the admin-defined colors. */
export function LevelBadges({ ids, className, size = 'sm' }: { ids?: ID[]; className?: string; size?: 'sm' | 'md' }) {
  const { getLevel } = useLevels();
  const levels = (ids ?? []).map(getLevel).filter((l): l is NonNullable<typeof l> => !!l);
  if (!levels.length) return null;
  return (
    <span className={cn('flex flex-wrap gap-1.5', className)}>
      {levels.map((l) => (
        <LevelBadge key={l.id} name={l.name} color={l.color} size={size} title={l.description} />
      ))}
    </span>
  );
}

export function LevelBadge({ name, color, size = 'sm', title }: { name: string; color: string; size?: 'sm' | 'md'; title?: string }) {
  return (
    <span
      title={title ? `Nível: ${name} — ${title}` : `Nível: ${name}`}
      className={cn('inline-flex items-center gap-1.5 rounded-full border font-mono font-medium tracking-wide uppercase', size === 'md' ? 'px-2.5 py-1 text-[11px]' : 'px-2 py-0.5 text-[9.5px]')}
      style={{
        color: `color-mix(in oklab, ${color} 80%, var(--text))`,
        borderColor: `color-mix(in oklab, ${color} 45%, transparent)`,
        background: `color-mix(in oklab, ${color} 14%, transparent)`,
      }}
    >
      <span className="size-1.5 rounded-full" style={{ background: color }} aria-hidden />
      {name}
    </span>
  );
}
