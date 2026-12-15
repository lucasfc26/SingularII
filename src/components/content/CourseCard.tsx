import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Award, BookOpen, Clock, FileQuestion } from 'lucide-react';
import type { Course } from '@/types';
import { Badge } from '../ui/Badge';
import { SmartImage } from '../ui/Misc';
import { spotlightHandler } from '@/hooks/dom';
import { formatHours } from '@/utils/certificates';
import { courseState, formatMinutes } from '@/utils/courses';

export function CourseCard({ item }: { item: Course }) {
  const to = `/cursos/${item.slug}`;
  const state = courseState(item);
  return (
    <motion.article whileHover={{ y: -4 }} transition={{ type: 'spring', stiffness: 300, damping: 24 }} className="h-full">
      <div onMouseMove={spotlightHandler} className="spotlight panel group flex h-full flex-col overflow-hidden hover:border-line-strong">
        {item.cover && (
          <Link to={to} className="relative block aspect-[16/8] overflow-hidden" tabIndex={-1} aria-hidden>
            <SmartImage src={item.cover} alt="" size="card" className="size-full" imgClassName="transition duration-700 group-hover:scale-[1.04]" />
          </Link>
        )}
        <div className="relative z-[2] flex flex-1 flex-col p-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={state.tone} dot>{state.label}</Badge>
            {item.certificateEnabled && <Badge tone="secondary"><Award className="size-3" aria-hidden /> Certificado</Badge>}
          </div>
          <Link to={to} className="mt-3 block">
            <h3 className="font-display text-lg leading-snug font-semibold text-fg transition hover:text-primary">{item.title}</h3>
          </Link>
          {item.summary && <p className="mt-2 line-clamp-3 text-sm text-muted">{item.summary}</p>}
          <dl className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] text-fg/80">
            <div className="flex items-center gap-1.5">
              <dt className="sr-only">Aulas</dt>
              <BookOpen className="size-3.5 text-muted" aria-hidden />
              <dd>{item.lessons.length} {item.lessons.length === 1 ? 'aula' : 'aulas'}{item.totalMinutes ? ` · ${formatMinutes(item.totalMinutes)}` : ''}</dd>
            </div>
            {item.hours != null && (
              <div className="flex items-center gap-1.5">
                <dt className="sr-only">Carga horária</dt>
                <Clock className="size-3.5 text-muted" aria-hidden />
                <dd>{formatHours(item.hours)}</dd>
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <dt className="sr-only">Prova</dt>
              <FileQuestion className="size-3.5 text-muted" aria-hidden />
              <dd>{item.examCount ? `Prova com ${item.examCount} ${item.examCount === 1 ? 'questão' : 'questões'}` : 'Sem prova'}</dd>
            </div>
          </dl>
          {item.instructors.length > 0 && <p className="mt-3 line-clamp-1 text-xs text-muted">Com {item.instructors.join(', ')}</p>}
          <div className="mt-auto pt-5">
            <Link to={to} className="flex h-9 items-center justify-center rounded-[10px] border border-line text-[13px] font-medium text-fg transition hover:border-line-strong hover:bg-fg/5">
              {item.status === 'published' ? 'Ver curso e se inscrever' : 'Ver curso'}
            </Link>
          </div>
        </div>
      </div>
    </motion.article>
  );
}
