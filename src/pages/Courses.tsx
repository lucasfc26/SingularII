import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Award, GraduationCap, Search } from 'lucide-react';
import { coursesService } from '@/services/courses';
import { useQuery } from '@/hooks/useQuery';
import { useDebounced, useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { PageHero } from '@/components/layout/PageHero';
import { CourseCard } from '@/components/content/CourseCard';
import { Segmented } from '@/components/ui/Misc';
import { Input } from '@/components/ui/Form';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState, GridSkeleton } from '@/components/ui/States';
import { fadeUp, stagger } from '@/animations/variants';

/** Cursos: lessons with a minimum time, a final exam and a certificate. */
export default function Courses() {
  useDocumentTitle('Cursos');
  const { user } = useAuth();
  const [only, setOnly] = useState<'open' | 'all'>('open');
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const { data, loading, error, refetch } = useQuery(() => coursesService.list({ q: dq, only }), [dq, only], ['courses']);
  const mine = useQuery(() => (user ? coursesService.mine() : Promise.resolve([])), [user?.id], ['courses']);

  return (
    <>
      <PageHero
        eyebrow="Formação"
        title={<>Cursos para aprender <span className="text-gradient">no seu ritmo.</span></>}
        description="Aulas com texto e vídeo, um tempo mínimo em cada uma e uma prova final. Com a nota mínima, o certificado é emitido na hora e pode ser verificado por qualquer pessoa."
      />
      <div className="shell">
        {(mine.data?.length ?? 0) > 0 && (
          <section className="panel mb-12 p-5" aria-labelledby="meus-cursos">
            <h2 id="meus-cursos" className="mb-3 font-display text-lg font-semibold">Meus cursos</h2>
            <ul className="divide-y divide-line">
              {mine.data!.map((e) => {
                const pct = e.lessonsTotal ? Math.round(((e.lessonsDone ?? 0) / e.lessonsTotal) * 100) : 0;
                return (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <span className="min-w-0 flex-1">
                      {e.course ? <Link to={`/cursos/${e.course.slug}`} className="font-medium hover:text-primary">{e.course.title}</Link> : <span className="font-medium">Curso removido</span>}
                      <span className="mt-1.5 flex items-center gap-3">
                        <span className="h-1.5 w-40 max-w-full overflow-hidden rounded-full bg-fg/10" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Aulas concluídas">
                          <span className="block h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                        </span>
                        <span className="font-mono text-[11px] text-muted">{e.lessonsDone}/{e.lessonsTotal} aulas</span>
                      </span>
                    </span>
                    {e.certificate ? (
                      <Button to={`/certificados/${e.certificate.id}`} size="sm" variant="secondary" icon={<Award className="size-4" />}>Certificado</Button>
                    ) : (
                      <Badge tone={e.status === 'completed' ? 'success' : 'primary'} dot>{e.status === 'completed' ? 'Concluído' : 'Em andamento'}</Badge>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <Segmented layoutId="course-only" value={only} onChange={setOnly} options={[{ value: 'open', label: 'Inscrições abertas' }, { value: 'all', label: 'Todos os cursos' }]} className="w-fit" />
          <Input leading={<Search className="size-4" />} placeholder="Buscar cursos, temas, professores" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar cursos" className="sm:w-72" />
        </div>

        {error ? (
          <ErrorState message={error.message} onRetry={refetch} />
        ) : loading || !data ? (
          <GridSkeleton />
        ) : data.length === 0 ? (
          <EmptyState
            icon={<GraduationCap className="size-6" />}
            title={dq ? 'Nenhum curso encontrado' : 'Nenhum curso com inscrições abertas'}
            description="Novos cursos aparecem aqui assim que a equipe publica."
            action={<Button variant="secondary" onClick={() => { setQ(''); setOnly('all'); }}>Ver todos os cursos</Button>}
          />
        ) : (
          <motion.div key={only + dq} variants={stagger} initial="hidden" animate="show" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {data.map((c) => <motion.div key={c.id} variants={fadeUp}><CourseCard item={c} /></motion.div>)}
          </motion.div>
        )}
      </div>
    </>
  );
}
