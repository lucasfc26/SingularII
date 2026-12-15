import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, Building2, CalendarClock, CheckCircle2, Clock, ExternalLink, LogIn, MapPin, Send, Users, Wallet } from 'lucide-react';
import { opportunitiesService } from '@/services/opportunities';
import { useQuery } from '@/hooks/useQuery';
import { useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useToast } from '@/contexts/ToastContext';
import { LevelTags } from '@/components/content/OpportunityCard';
import { ShareButtons } from '@/components/content/Share';
import { Avatar } from '@/components/ui/Misc';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Field, Textarea } from '@/components/ui/Form';
import { ArticleSkeleton, ErrorState } from '@/components/ui/States';
import { EASE } from '@/animations/variants';
import { formatDate, formatDateLong, formatTime } from '@/utils/format';
import { personTo } from '@/utils/people';
import { APPLICATION_MESSAGE_MAX, APPLICATION_STATUS, MODALITY_LABEL, OPPORTUNITY_KIND_LABEL, opportunityState } from '@/utils/opportunities';
import NotFound from './NotFound';

export default function OpportunityDetail() {
  const { slug = '' } = useParams();
  const { pathname } = useLocation();
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const { data: item, loading, error, refetch } = useQuery(() => opportunitiesService.get(slug), [slug], ['opportunities']);
  const mine = useQuery(() => (user ? opportunitiesService.mine() : Promise.resolve([])), [user?.id], ['opportunities']);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  useDocumentTitle(item?.title ?? 'Vaga');

  if (error && (error as { status?: number }).status === 404) return <NotFound />;
  if (error) return <div className="shell pt-40"><ErrorState message={error.message} onRetry={refetch} /></div>;
  if (loading || !item) return <div className="shell pt-40"><ArticleSkeleton /></div>;

  const state = opportunityState(item);
  const application = mine.data?.find((a) => a.opportunityId === item.id && a.status !== 'withdrawn');
  const own = !!user && item.createdById === user.id;
  const responsible = item.responsible;

  const apply = async () => {
    setFormError(null);
    if (message.length > APPLICATION_MESSAGE_MAX) return setFormError(`Use até ${APPLICATION_MESSAGE_MAX} caracteres.`);
    setSending(true);
    try {
      await opportunitiesService.apply(item.id, message);
      setMessage('');
      toast({ title: 'Inscrição enviada', description: 'A pessoa responsável recebeu sua mensagem. Acompanhe a situação nesta página.' });
      mine.refetch();
    } catch (e) {
      setFormError((e as Error).message);
    } finally {
      setSending(false);
    }
  };
  const withdraw = async () => {
    if (!application) return;
    if (!(await confirm({ title: 'Cancelar sua inscrição?', description: 'Você pode se inscrever de novo enquanto as inscrições estiverem abertas.', confirmLabel: 'Cancelar inscrição' }))) return;
    try {
      await opportunitiesService.withdraw(application.id);
      toast({ title: 'Inscrição cancelada', variant: 'info' });
      mine.refetch();
    } catch (e) {
      toast({ title: 'Não foi possível cancelar', description: (e as Error).message, variant: 'error' });
    }
  };

  const facts = [
    item.organization && { icon: Building2, label: 'Oferecida por', value: item.organization },
    { icon: MapPin, label: 'Modalidade e local', value: `${MODALITY_LABEL[item.modality]}${item.location ? ` · ${item.location}` : ''}` },
    item.stipend && { icon: Wallet, label: 'Bolsa / remuneração', value: item.stipend },
    item.workload && { icon: Clock, label: 'Carga horária', value: item.workload },
    item.vacancies && { icon: Users, label: 'Número de vagas', value: String(item.vacancies) },
    item.deadline && { icon: CalendarClock, label: 'Inscrições até', value: `${formatDateLong(item.deadline)}, ${formatTime(item.deadline)}` },
  ].filter(Boolean) as { icon: typeof Building2; label: string; value: string }[];

  return (
    <article className="shell pt-32 md:pt-40">
      <Link to="/vagas" className="mb-8 inline-flex items-center gap-2 text-sm text-muted transition hover:text-fg"><ArrowLeft className="size-4" /> Vagas</Link>
      <div className="grid gap-10 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0">
          <motion.header initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EASE }}>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="secondary">{OPPORTUNITY_KIND_LABEL[item.kind]}</Badge>
              <Badge tone={state.tone} dot>{state.label}</Badge>
            </div>
            <h1 className="mt-5 font-display text-[clamp(2rem,5vw,3.2rem)] leading-[1.05] font-semibold tracking-[-0.03em]">{item.title}</h1>
            {item.summary && <p className="mt-5 text-lg leading-relaxed text-muted">{item.summary}</p>}
            <div className="mt-6">
              <p className="mb-2 font-mono text-[11px] tracking-[0.12em] text-muted uppercase">Nível procurado</p>
              {item.levels.length ? <LevelTags levels={item.levels} /> : <p className="text-sm text-muted">Aberta a todos os níveis.</p>}
            </div>
            {item.tags.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Áreas">
                {item.tags.map((t) => <li key={t} className="rounded-md border border-line px-2 py-0.5 font-mono text-[11px] text-muted">#{t}</li>)}
              </ul>
            )}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-y border-line py-4">
              {responsible ? (
                <div className="flex items-center gap-3">
                  <Avatar name={responsible.name} hue={responsible.hue} src={responsible.avatar} size={48} />
                  <div className="text-sm">
                    <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Responsável</p>
                    <p className="font-medium">{personTo(responsible) ? <Link to={personTo(responsible)!} className="hover:text-primary">{responsible.name}</Link> : responsible.name}</p>
                    {(responsible.position || responsible.affiliation) && <p className="text-xs text-muted">{[responsible.position, responsible.affiliation].filter(Boolean).join(' · ')}</p>}
                  </div>
                </div>
              ) : <span className="font-mono text-[11px] text-muted">Publicada em {formatDate(item.createdAt)}</span>}
              <ShareButtons title={item.title} />
            </div>
          </motion.header>

          {item.description && (
            <div className="mt-10 max-w-none text-[16.5px] leading-relaxed whitespace-pre-line text-fg/90">{item.description}</div>
          )}
          {item.externalUrl && (
            <Button className="mt-8" variant="secondary" href={item.externalUrl} icon={<ExternalLink className="size-4" />}>Ler o edital completo</Button>
          )}
        </div>

        <aside className="space-y-5 lg:sticky lg:top-28 lg:self-start">
          <dl className="panel space-y-4 p-5">
            {facts.map(({ icon: Icon, label, value }) => (
              <div key={label} className="flex gap-3">
                <Icon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                <div className="min-w-0">
                  <dt className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">{label}</dt>
                  <dd className="text-sm">{value}</dd>
                </div>
              </div>
            ))}
          </dl>

          <section className="panel p-5" aria-labelledby="inscricao">
            <h2 id="inscricao" className="font-display text-lg font-semibold">Inscrição</h2>
            {application ? (
              <div className="mt-3 space-y-3">
                <p className="flex items-center gap-2 text-sm"><CheckCircle2 className="size-4 text-success" /> Você se inscreveu em {formatDate(application.createdAt)}.</p>
                <p className="text-sm">Situação: <Badge tone={APPLICATION_STATUS[application.status].tone} dot>{APPLICATION_STATUS[application.status].label}</Badge></p>
                {application.message && <blockquote className="rounded-lg border border-line bg-fg/[0.03] p-3 text-sm whitespace-pre-line text-muted">{application.message}</blockquote>}
                {item.accepting && (application.status === 'pending' || application.status === 'reviewing') && (
                  <Button variant="ghost" size="sm" onClick={withdraw}>Cancelar inscrição</Button>
                )}
              </div>
            ) : own ? (
              <p className="mt-3 text-sm text-muted">Você é responsável por esta vaga. Acompanhe as inscrições no <Link to="/admin/vagas" className="text-primary hover:underline">painel → Vagas</Link>.</p>
            ) : !item.accepting ? (
              <p className="mt-3 text-sm text-muted">{item.status === 'draft' ? 'Esta vaga é um rascunho e ainda não recebe inscrições.' : 'As inscrições para esta vaga estão encerradas.'}</p>
            ) : !user ? (
              <div className="mt-3">
                <p className="text-sm text-muted">Entre na sua conta para se inscrever e enviar uma mensagem à pessoa responsável.</p>
                <div className="mt-4 flex gap-2">
                  <Button to="/login" state={{ from: pathname }} icon={<LogIn className="size-4" />}>Entrar</Button>
                  <Button to="/cadastro" variant="secondary">Criar conta</Button>
                </div>
              </div>
            ) : (
              <form className="mt-3 space-y-4" onSubmit={(e) => { e.preventDefault(); apply(); }} noValidate>
                <p className="text-sm text-muted">Sua inscrição leva seu nome e e-mail da conta ({user.email}).</p>
                <Field label="Mensagem para a pessoa responsável" hint={`${message.length}/${APPLICATION_MESSAGE_MAX}`} error={formError ?? undefined}>
                  {(id) => (
                    <Textarea
                      id={id}
                      rows={7}
                      maxLength={APPLICATION_MESSAGE_MAX}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder={item.applicationPrompt || 'Apresente-se: curso, semestre, experiência e por que você se interessa por esta vaga.'}
                    />
                  )}
                </Field>
                {item.applicationPrompt && <p className="-mt-2 text-xs text-muted">Pergunta da vaga: {item.applicationPrompt}</p>}
                <Button type="submit" className="w-full" loading={sending} icon={<Send className="size-4" />}>Enviar inscrição</Button>
              </form>
            )}
          </section>
        </aside>
      </div>
    </article>
  );
}
