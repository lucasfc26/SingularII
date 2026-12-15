import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Building2, CalendarClock, GraduationCap, MapPin, Wallet } from 'lucide-react';
import type { Opportunity } from '@/types';
import { Badge } from '../ui/Badge';
import { spotlightHandler } from '@/hooks/dom';
import { formatDate } from '@/utils/format';
import { MODALITY_LABEL, OPPORTUNITY_KIND_LABEL, OPPORTUNITY_LEVEL_LABEL, opportunityState } from '@/utils/opportunities';

/** Academic levels sought, as tags. */
export function LevelTags({ levels, className }: { levels: Opportunity['levels']; className?: string }) {
  if (!levels.length) return null;
  return (
    <ul className={className ?? 'flex flex-wrap gap-1.5'} aria-label="Nível procurado">
      {levels.map((l) => (
        <li key={l} className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-0.5 text-[11.5px] font-medium text-accent">
          <GraduationCap className="size-3" aria-hidden /> {OPPORTUNITY_LEVEL_LABEL[l]}
        </li>
      ))}
    </ul>
  );
}

export function OpportunityCard({ item }: { item: Opportunity }) {
  const to = `/vagas/${item.slug}`;
  const state = opportunityState(item);
  return (
    <motion.article whileHover={{ y: -4 }} transition={{ type: 'spring', stiffness: 300, damping: 24 }} className="h-full">
      <div onMouseMove={spotlightHandler} className="spotlight panel group flex h-full flex-col p-5 hover:border-line-strong">
        <div className="relative z-[2] flex flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="secondary">{OPPORTUNITY_KIND_LABEL[item.kind]}</Badge>
            <Badge tone={state.tone} dot>{state.label}</Badge>
          </div>
          <Link to={to} className="mt-3 block">
            <h3 className="font-display text-lg leading-snug font-semibold text-fg transition hover:text-primary">{item.title}</h3>
          </Link>
          {item.summary && <p className="mt-2 line-clamp-3 text-sm text-muted">{item.summary}</p>}
          <LevelTags levels={item.levels} className="mt-4 flex flex-wrap gap-1.5" />
          <dl className="mt-4 space-y-1.5 text-[13px] text-fg/80">
            {item.organization && (
              <div className="flex items-center gap-2">
                <dt className="sr-only">Oferecida por</dt>
                <Building2 className="size-3.5 shrink-0 text-muted" aria-hidden />
                <dd className="truncate">{item.organization}</dd>
              </div>
            )}
            <div className="flex items-center gap-2">
              <dt className="sr-only">Local</dt>
              <MapPin className="size-3.5 shrink-0 text-muted" aria-hidden />
              <dd className="truncate">{MODALITY_LABEL[item.modality]}{item.location ? ` · ${item.location}` : ''}</dd>
            </div>
            {item.stipend && (
              <div className="flex items-center gap-2">
                <dt className="sr-only">Remuneração</dt>
                <Wallet className="size-3.5 shrink-0 text-muted" aria-hidden />
                <dd className="truncate">{item.stipend}</dd>
              </div>
            )}
            {item.deadline && (
              <div className="flex items-center gap-2">
                <dt className="sr-only">Prazo</dt>
                <CalendarClock className="size-3.5 shrink-0 text-muted" aria-hidden />
                <dd>Inscrições até {formatDate(item.deadline)}</dd>
              </div>
            )}
          </dl>
          <div className="mt-auto pt-5">
            <Link to={to} className="flex h-9 items-center justify-center rounded-[10px] border border-line text-[13px] font-medium text-fg transition hover:border-line-strong hover:bg-fg/5">
              {item.accepting ? 'Ver vaga e se inscrever' : 'Ver vaga'}
            </Link>
          </div>
        </div>
      </div>
    </motion.article>
  );
}
