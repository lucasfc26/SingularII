import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CalendarClock, Lock, Radio } from 'lucide-react';
import { liveService, type LiveEvent } from '@/services/community';
import { useQuery } from '@/hooks/useQuery';
import { useDocumentTitle } from '@/hooks/dom';
import { PageHero } from '@/components/layout/PageHero';
import { EVENT_TYPE_LABEL } from '@/components/content/Cards';
import { SmartImage } from '@/components/ui/Misc';
import { Badge } from '@/components/ui/Badge';
import { EventsLink } from '@/components/content/EventsLink';
import { EmptyState, ErrorState, GridSkeleton } from '@/components/ui/States';
import { fadeUp } from '@/animations/variants';
import { formatDate, formatTime } from '@/utils/format';
import { countdown, useNow } from '@/utils/live';
import { cn } from '@/utils/cn';

const REFRESH_MS = 30_000;

/** Ao Vivo: events streaming now and the next ones. */
export default function Live() {
  useDocumentTitle('Ao Vivo');
  const { data, loading, error, refetch } = useQuery(() => liveService.list(), [], ['events']);
  const now = useNow();
  // keeps itself current: a live that starts or ends moves on its own
  useEffect(() => {
    const t = window.setInterval(() => document.visibilityState === 'visible' && refetch(), REFRESH_MS);
    return () => window.clearInterval(t);
  }, [refetch]);

  return (
    <>
      <PageHero
        eyebrow="Transmissões"
        title={<>Ao <span className="text-gradient">Vivo.</span></>}
        description="Assista às palestras e eventos enquanto acontecem, comente com outras pessoas, baixe os materiais e emita seu certificado quando a organização liberar."
      />
      <div className="shell space-y-16">
        {loading && !data ? (
          <GridSkeleton count={3} />
        ) : error ? (
          <ErrorState message={error.message} onRetry={refetch} />
        ) : (
          <>
            <section aria-labelledby="no-ar">
              <h2 id="no-ar" className="mb-6 flex items-center gap-3 font-display text-2xl font-semibold">
                <span className="relative flex size-3"><span className="absolute inline-flex size-full animate-ping rounded-full bg-danger opacity-60" /><span className="relative inline-flex size-3 rounded-full bg-danger" /></span>
                Acontecendo agora
              </h2>
              {data!.now.length === 0 ? (
                <EmptyState icon={<Radio className="size-6" />} title="Nenhuma transmissão no ar" description="Quando um evento com transmissão começar, ele aparece aqui. A sala abre 15 minutos antes." action={<EventsLink variant="secondary">Ver a agenda de eventos</EventsLink>} />
              ) : (
                <div className="grid gap-6 lg:grid-cols-2">
                  {data!.now.map((e, i) => <LiveCard key={e.id} event={e} now={now} index={i} big />)}
                </div>
              )}
            </section>
            {data!.upcoming.length > 0 && (
              <section aria-labelledby="em-breve">
                <h2 id="em-breve" className="mb-6 flex items-center gap-2 font-display text-2xl font-semibold"><CalendarClock className="size-5 text-accent" /> Próximas transmissões</h2>
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {data!.upcoming.map((e, i) => <LiveCard key={e.id} event={e} now={now} index={i} />)}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </>
  );
}

function LiveCard({ event: e, now, index, big }: { event: LiveEvent; now: number; index: number; big?: boolean }) {
  const startsIn = Date.parse(e.startsAt) - now;
  return (
    <motion.div variants={fadeUp} initial="hidden" animate="show" transition={{ delay: index * 0.06 }} className="h-full">
      {/* every card has the same shape: 16:9 photo, fixed text area */}
      <Link to={`/ao-vivo/${e.slug}`} className="group panel flex h-full flex-col overflow-hidden transition hover:border-line-strong">
        <div className="relative aspect-video shrink-0 overflow-hidden">
          <SmartImage src={e.cover} alt="" size="card" className="absolute inset-0 transition duration-700 group-hover:scale-[1.03]" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
          <div className="absolute top-3 left-3 flex gap-2">
            {e.onAir ? (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-danger px-2 py-1 font-mono text-[11px] font-semibold tracking-widest text-white uppercase"><span className="size-1.5 animate-pulse rounded-full bg-white" /> Ao vivo</span>
            ) : (
              <span className="rounded-md bg-black/60 px-2 py-1 font-mono text-[11px] text-white backdrop-blur">começa em {countdown(startsIn)}</span>
            )}
            {e.liveVisibility === 'registered' && <span className="inline-flex items-center gap-1 rounded-md bg-black/60 px-2 py-1 text-[11px] text-white backdrop-blur"><Lock className="size-3" /> Inscritos</span>}
          </div>
          <div className="absolute inset-x-4 bottom-4 text-white">
            <p className={cn('line-clamp-2 font-display leading-tight font-semibold', big ? 'text-2xl' : 'text-lg')}>{e.title}</p>
            <p className="mt-1 text-xs text-white/75">{formatDate(e.startsAt)} · {formatTime(e.startsAt)}–{formatTime(e.endsAt)}</p>
          </div>
        </div>
        {big && (
          <div className="flex flex-1 items-center justify-between gap-3 p-4">
            <p className="line-clamp-2 min-h-[2.5rem] text-sm text-muted">{e.summary}</p>
            <Badge tone="secondary" className="shrink-0">{EVENT_TYPE_LABEL[e.type]}</Badge>
          </div>
        )}
      </Link>
    </motion.div>
  );
}
