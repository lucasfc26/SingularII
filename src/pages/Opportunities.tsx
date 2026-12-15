import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Briefcase, Search } from 'lucide-react';
import { opportunitiesService } from '@/services/opportunities';
import { useQuery } from '@/hooks/useQuery';
import { useDebounced, useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { PageHero } from '@/components/layout/PageHero';
import { OpportunityCard } from '@/components/content/OpportunityCard';
import { Chip, Segmented } from '@/components/ui/Misc';
import { Input, Select } from '@/components/ui/Form';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState, GridSkeleton } from '@/components/ui/States';
import { fadeUp, stagger } from '@/animations/variants';
import { formatDate } from '@/utils/format';
import { APPLICATION_STATUS, OPPORTUNITY_KIND_LABEL, OPPORTUNITY_LEVEL_LABEL, OPPORTUNITY_LEVELS } from '@/utils/opportunities';

/** Vagas: internships, scholarships, projects and scientific initiation, with applications. */
export default function Opportunities() {
  useDocumentTitle('Vagas');
  const { user } = useAuth();
  const [only, setOnly] = useState<'open' | 'all'>('open');
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [level, setLevel] = useState('');
  const dq = useDebounced(q);
  const { data, loading, error, refetch } = useQuery(() => opportunitiesService.list({ q: dq, kind: kind || undefined, level: level || undefined, only }), [dq, kind, level, only], ['opportunities']);
  const mine = useQuery(() => (user ? opportunitiesService.mine() : Promise.resolve([])), [user?.id], ['opportunities']);
  const myApps = mine.data?.filter((a) => a.status !== 'withdrawn') ?? [];
  const clear = () => { setQ(''); setKind(''); setLevel(''); setOnly('all'); };

  return (
    <>
      <PageHero
        eyebrow="Oportunidades"
        title={<>Vagas para quem quer <span className="text-gradient">fazer ciência.</span></>}
        description="Estágios, bolsas, iniciação científica, monitorias e projetos de pesquisa e extensão. Filtre pelo seu nível, leia os detalhes e inscreva-se com uma mensagem para a pessoa responsável."
      />
      <div className="shell">
        {myApps.length > 0 && (
          <section className="panel mb-12 p-5" aria-labelledby="minhas-inscricoes">
            <h2 id="minhas-inscricoes" className="mb-3 font-display text-lg font-semibold">Minhas inscrições</h2>
            <ul className="divide-y divide-line">
              {myApps.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span className="min-w-0">
                    {a.opportunity ? <Link to={`/vagas/${a.opportunity.slug}`} className="font-medium hover:text-primary">{a.opportunity.title}</Link> : <span className="font-medium">Vaga removida</span>}
                    <span className="block font-mono text-[11px] text-muted">Enviada em {formatDate(a.createdAt)}{a.opportunity ? ` · ${OPPORTUNITY_KIND_LABEL[a.opportunity.kind]}` : ''}</span>
                  </span>
                  <Badge tone={APPLICATION_STATUS[a.status].tone} dot>{APPLICATION_STATUS[a.status].label}</Badge>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <Segmented layoutId="opp-only" value={only} onChange={setOnly} options={[{ value: 'open', label: 'Inscrições abertas' }, { value: 'all', label: 'Todas as vagas' }]} className="w-fit" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[260px_200px]">
            <Input leading={<Search className="size-4" />} placeholder="Buscar vagas, áreas, grupos" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar vagas" />
            <Select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Tipo de vaga">
              <option value="">Todos os tipos</option>
              {Object.entries(OPPORTUNITY_KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </div>
        </div>
        <div className="mb-8 flex flex-wrap items-center gap-2" role="group" aria-label="Nível procurado">
          <span className="mr-1 font-mono text-[11px] tracking-[0.12em] text-muted uppercase">Nível</span>
          <Chip active={!level} onClick={() => setLevel('')}>Todos</Chip>
          {OPPORTUNITY_LEVELS.map((l) => <Chip key={l} active={level === l} onClick={() => setLevel(level === l ? '' : l)}>{OPPORTUNITY_LEVEL_LABEL[l]}</Chip>)}
        </div>

        {error ? (
          <ErrorState message={error.message} onRetry={refetch} />
        ) : loading || !data ? (
          <GridSkeleton />
        ) : data.length === 0 ? (
          <EmptyState
            icon={<Briefcase className="size-6" />}
            title={only === 'open' && !dq && !kind && !level ? 'Nenhuma vaga aberta no momento' : 'Nenhuma vaga encontrada'}
            description="Novas oportunidades aparecem aqui assim que a equipe publica. Veja também as vagas encerradas."
            action={<Button variant="secondary" onClick={clear}>Ver todas as vagas</Button>}
          />
        ) : (
          <motion.div key={only + dq + kind + level} variants={stagger} initial="hidden" animate="show" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {data.map((o) => <motion.div key={o.id} variants={fadeUp}><OpportunityCard item={o} /></motion.div>)}
          </motion.div>
        )}
      </div>
    </>
  );
}
