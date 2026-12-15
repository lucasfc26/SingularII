import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, ExternalLink, Pencil, Plus, Trash2, Users } from 'lucide-react';
import type { ApplicationStatus, Opportunity, OpportunityApplication } from '@/types';
import { opportunitiesService, type OpportunityInput } from '@/services/opportunities';
import { useQuery } from '@/hooks/useQuery';
import { useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useToast } from '@/contexts/ToastContext';
import { useSiteSettings } from '@/contexts/SettingsContext';
import { AdminPageHeader, IconAction, NoPermission, RowActions, Table, Td, Th } from '@/components/admin/AdminUI';
import { TagInput } from '@/components/admin/Fields';
import { Avatar } from '@/components/ui/Misc';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/Form';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { formatDate, fromLocalInput, toLocalInput } from '@/utils/format';
import { personTo } from '@/utils/people';
import {
  APPLICATION_STATUS, MODALITY_LABEL, OPPORTUNITY_KIND_LABEL, OPPORTUNITY_KINDS, OPPORTUNITY_LEVEL_LABEL, OPPORTUNITY_LEVELS, opportunityState,
} from '@/utils/opportunities';

type Draft = OpportunityInput & { id?: string };
const empty: Draft = {
  title: '', kind: 'iniciacao_cientifica', summary: '', description: '', organization: '', levels: ['graduacao'], tags: [], modality: 'presencial',
  location: '', stipend: '', workload: '', vacancies: null, deadline: null, externalUrl: '', applicationPrompt: '', status: 'open',
};
const toDraft = (o: Opportunity): Draft => ({
  id: o.id, title: o.title, kind: o.kind, summary: o.summary, description: o.description, organization: o.organization, levels: o.levels, tags: o.tags,
  modality: o.modality, location: o.location, stipend: o.stipend, workload: o.workload, vacancies: o.vacancies ?? null, deadline: o.deadline ?? null,
  externalUrl: o.externalUrl ?? '', applicationPrompt: o.applicationPrompt, status: o.status,
});

/** Panel → Vagas: publish vacancies and follow the applications of each one. */
export default function AdminOpportunities() {
  useDocumentTitle('Vagas');
  const { can } = useAuth();
  const { sectionOn } = useSiteSettings();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, refetch } = useQuery(() => opportunitiesService.managed(), [], ['opportunities']);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<Opportunity | null>(null);

  if (!can('opportunities:manage')) return <NoPermission what="publicar vagas" />;

  const open = (d: Draft) => { setFormError(null); setDraft(d); };
  const save = async () => {
    if (!draft) return;
    setFormError(null);
    if (draft.title.trim().length < 3) return setFormError('Informe o título da vaga.');
    setSaving(true);
    try {
      const { id, ...input } = draft;
      if (id) await opportunitiesService.update(id, input);
      else await opportunitiesService.create(input);
      toast({ title: id ? 'Vaga atualizada' : input.status === 'draft' ? 'Rascunho salvo' : 'Vaga publicada' });
      setDraft(null);
      refetch();
    } catch (e) {
      setFormError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const remove = async (o: Opportunity) => {
    if (!(await confirm({ title: 'Excluir esta vaga?', description: `“${o.title}” e as inscrições recebidas serão apagadas.`, confirmLabel: 'Excluir' }))) return;
    try {
      await opportunitiesService.remove(o.id);
      toast({ title: 'Vaga excluída', variant: 'info' });
      refetch();
    } catch (e) {
      toast({ title: 'Não foi possível excluir', description: (e as Error).message, variant: 'error' });
    }
  };
  const items = data ?? [];

  return (
    <>
      <AdminPageHeader
        title="Vagas"
        description="Estágios, bolsas, projetos, iniciação científica e outras oportunidades. Alunos se inscrevem pelo site com uma mensagem para você."
        actions={<Button onClick={() => open({ ...empty })} icon={<Plus className="size-4" />}>Nova vaga</Button>}
      />
      {!sectionOn('opportunities') && (
        <p className="mb-6 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm text-warning">A página Vagas está desativada pelo superadministrador: visitantes não a veem. Você pode preparar as vagas mesmo assim.</p>
      )}

      {error ? (
        <ErrorState message={error.message} onRetry={refetch} />
      ) : loading && !data ? (
        <Skeleton className="h-48" />
      ) : items.length === 0 ? (
        <EmptyState icon={<Briefcase className="size-6" />} title="Nenhuma vaga publicada" description="Publique uma vaga com o nível procurado, o prazo e uma pergunta para os candidatos." action={<Button onClick={() => open({ ...empty })} icon={<Plus className="size-4" />}>Nova vaga</Button>} />
      ) : (
        <Table>
          <thead>
            <tr><Th>Vaga</Th><Th>Nível</Th><Th>Prazo</Th><Th>Situação</Th><Th>Inscrições</Th><Th className="text-right">Ações</Th></tr>
          </thead>
          <tbody>
            {items.map((o) => {
              const st = opportunityState(o);
              return (
                <tr key={o.id}>
                  <Td>
                    <p className="font-medium">{o.title}</p>
                    <p className="mt-0.5 text-xs text-muted">{OPPORTUNITY_KIND_LABEL[o.kind]}{o.organization ? ` · ${o.organization}` : ''}{o.responsible ? ` · ${o.responsible.name}` : ''}</p>
                  </Td>
                  <Td className="text-xs text-muted">{o.levels.map((l) => OPPORTUNITY_LEVEL_LABEL[l]).join(', ') || 'Todos'}</Td>
                  <Td className="text-xs text-muted">{o.deadline ? formatDate(o.deadline) : 'Sem prazo'}</Td>
                  <Td><Badge tone={st.tone} dot>{st.label}</Badge></Td>
                  <Td>
                    <button onClick={() => setViewing(o)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm transition hover:bg-fg/[0.06]">
                      <Users className="size-4 text-muted" /> {o.applicationsCount ?? 0}
                    </button>
                  </Td>
                  <Td>
                    <RowActions>
                      {o.status !== 'draft' && <IconAction label="Ver no site" onClick={() => window.open(`/vagas/${o.slug}`, '_blank')}><ExternalLink className="size-4" /></IconAction>}
                      <IconAction label="Inscrições" onClick={() => setViewing(o)}><Users className="size-4" /></IconAction>
                      <IconAction label="Editar" onClick={() => open(toDraft(o))}><Pencil className="size-4" /></IconAction>
                      <IconAction label="Excluir" danger onClick={() => remove(o)}><Trash2 className="size-4" /></IconAction>
                    </RowActions>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? 'Editar vaga' : 'Nova vaga'} size="xl">
        {draft && <OpportunityForm draft={draft} setDraft={setDraft} saving={saving} error={formError} onSave={save} onCancel={() => setDraft(null)} />}
      </Modal>

      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing ? `Inscrições — ${viewing.title}` : ''} size="xl">
        {viewing && <ApplicationsList opportunity={viewing} />}
      </Modal>
    </>
  );
}

function OpportunityForm({ draft, setDraft, saving, error, onSave, onCancel }: { draft: Draft; setDraft: (d: Draft) => void; saving: boolean; error: string | null; onSave: () => void; onCancel: () => void }) {
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft({ ...draft, [k]: v });
  const toggleLevel = (l: Draft['levels'][number], on: boolean) => set('levels', on ? OPPORTUNITY_LEVELS.filter((x) => x === l || draft.levels.includes(x)) : draft.levels.filter((x) => x !== l));
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(); }} className="space-y-5" noValidate>
      <div className="grid gap-4 md:grid-cols-[1fr_220px]">
        <Field label="Título" required error={error ?? undefined}>
          {(id) => <Input id={id} autoFocus maxLength={160} value={draft.title} onChange={(e) => set('title', e.target.value)} placeholder="Ex.: Iniciação científica em astrofísica estelar" />}
        </Field>
        <Field label="Tipo">
          {(id) => (
            <Select id={id} value={draft.kind} onChange={(e) => set('kind', e.target.value as Draft['kind'])}>
              {OPPORTUNITY_KINDS.map((k) => <option key={k} value={k}>{OPPORTUNITY_KIND_LABEL[k]}</option>)}
            </Select>
          )}
        </Field>
      </div>
      <Field label="Resumo" hint={`${draft.summary.length}/400 · aparece no card da vaga`}>
        {(id) => <Textarea id={id} rows={2} maxLength={400} value={draft.summary} onChange={(e) => set('summary', e.target.value)} />}
      </Field>
      <Field label="Descrição completa" hint="Atividades, pré-requisitos, benefícios, etapas da seleção…">
        {(id) => <Textarea id={id} rows={8} maxLength={12000} value={draft.description} onChange={(e) => set('description', e.target.value)} />}
      </Field>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Nível procurado</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {OPPORTUNITY_LEVELS.map((l) => <Checkbox key={l} checked={draft.levels.includes(l)} onChange={(v) => toggleLevel(l, v)} label={OPPORTUNITY_LEVEL_LABEL[l]} />)}
        </div>
        <p className="mt-1.5 text-xs text-muted">Nenhum marcado = aberta a todos os níveis.</p>
      </fieldset>
      <Field label="Tags (áreas, habilidades)">
        {() => <TagInput value={draft.tags} onChange={(v) => set('tags', v)} suggestions={['astrofísica', 'cosmologia', 'física teórica', 'física experimental', 'python', 'divulgação', 'ensino de física', 'extensão']} />}
      </Field>

      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Grupo, laboratório ou departamento">{(id) => <Input id={id} maxLength={160} value={draft.organization} onChange={(e) => set('organization', e.target.value)} />}</Field>
        <div className="grid grid-cols-[140px_1fr] gap-3">
          <Field label="Modalidade">
            {(id) => (
              <Select id={id} value={draft.modality} onChange={(e) => set('modality', e.target.value as Draft['modality'])}>
                {Object.entries(MODALITY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Local">{(id) => <Input id={id} maxLength={160} value={draft.location} onChange={(e) => set('location', e.target.value)} placeholder="Campus do Pici" />}</Field>
        </div>
        <Field label="Bolsa / remuneração">{(id) => <Input id={id} maxLength={120} value={draft.stipend} onChange={(e) => set('stipend', e.target.value)} placeholder="R$ 700/mês · Voluntário" />}</Field>
        <Field label="Carga horária">{(id) => <Input id={id} maxLength={120} value={draft.workload} onChange={(e) => set('workload', e.target.value)} placeholder="20 h/semana" />}</Field>
        <Field label="Número de vagas (opcional)">
          {(id) => <Input id={id} type="number" min={1} value={draft.vacancies ?? ''} onChange={(e) => set('vacancies', e.target.value ? Math.max(1, Math.round(Number(e.target.value))) : null)} />}
        </Field>
        <Field label="Inscrições até (opcional)">
          {(id) => <Input id={id} type="datetime-local" value={draft.deadline ? toLocalInput(draft.deadline) : ''} onChange={(e) => set('deadline', e.target.value ? fromLocalInput(e.target.value) : null)} />}
        </Field>
      </div>
      <Field label="Link do edital (opcional)">{(id) => <Input id={id} value={draft.externalUrl ?? ''} onChange={(e) => set('externalUrl', e.target.value)} placeholder="https://…" />}</Field>
      <Field label="Pergunta para os candidatos (opcional)" hint="Aparece acima da caixa de mensagem da inscrição.">
        {(id) => <Input id={id} maxLength={300} value={draft.applicationPrompt} onChange={(e) => set('applicationPrompt', e.target.value)} placeholder="Conte seu semestre, disciplinas cursadas e por que se interessa pela vaga." />}
      </Field>
      <Field label="Situação">
        {(id) => (
          <Select id={id} value={draft.status} onChange={(e) => set('status', e.target.value as Draft['status'])}>
            <option value="open">Aberta — recebe inscrições até o prazo</option>
            <option value="closed">Encerrada — visível, sem novas inscrições</option>
            <option value="draft">Rascunho — só você vê</option>
          </Select>
        )}
      </Field>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button>
        <Button type="submit" loading={saving}>{draft.id ? 'Salvar' : draft.status === 'draft' ? 'Salvar rascunho' : 'Publicar vaga'}</Button>
      </div>
    </form>
  );
}

const DECISIONS: Exclude<ApplicationStatus, 'withdrawn'>[] = ['pending', 'reviewing', 'accepted', 'rejected'];

/** Applications of one vacancy: message, applicant profile and status. */
function ApplicationsList({ opportunity }: { opportunity: Opportunity }) {
  const toast = useToast();
  const { data, loading, error, refetch } = useQuery(() => opportunitiesService.applications(opportunity.id), [opportunity.id], ['opportunities']);
  const [busy, setBusy] = useState<string | null>(null);
  const setStatus = async (a: OpportunityApplication, status: Exclude<ApplicationStatus, 'withdrawn'>) => {
    setBusy(a.id);
    try {
      await opportunitiesService.setStatus(a.id, status);
      toast({ title: `Inscrição: ${APPLICATION_STATUS[status].label}`, description: 'O candidato foi notificado.' });
      refetch();
    } catch (e) {
      toast({ title: 'Não foi possível atualizar', description: (e as Error).message, variant: 'error' });
    } finally {
      setBusy(null);
    }
  };
  if (error) return <ErrorState message={error.message} onRetry={refetch} />;
  if (loading && !data) return <Skeleton className="h-40" />;
  if (!data?.length) return <EmptyState icon={<Users className="size-6" />} title="Nenhuma inscrição ainda" description="Quando alguém se inscrever, você recebe uma notificação no sino." />;
  return (
    <ul className="space-y-4">
      {data.map((a) => {
        const u = a.user;
        const to = u && personTo(u);
        return (
          <li key={a.id} className="rounded-xl border border-line p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <Avatar name={u?.name ?? a.name} hue={u?.hue} src={u?.avatar} size={40} />
                <div className="text-sm">
                  <p className="font-medium">{to ? <Link to={to} target="_blank" className="hover:text-primary">{u?.name ?? a.name}</Link> : u?.name ?? a.name}</p>
                  <p className="text-xs text-muted"><a href={`mailto:${a.email}`} className="hover:text-fg">{a.email}</a>{u?.affiliation ? ` · ${u.affiliation}` : ''}</p>
                  <p className="font-mono text-[11px] text-muted">Inscrição em {formatDate(a.createdAt)}</p>
                </div>
              </div>
              {a.status === 'withdrawn' ? (
                <Badge tone="neutral">Cancelada pelo candidato</Badge>
              ) : (
                <Select aria-label="Situação da inscrição" value={a.status} disabled={busy === a.id} onChange={(e) => setStatus(a, e.target.value as Exclude<ApplicationStatus, 'withdrawn'>)} className="w-44">
                  {DECISIONS.map((s) => <option key={s} value={s}>{APPLICATION_STATUS[s].label}</option>)}
                </Select>
              )}
            </div>
            {a.message ? <p className="mt-3 rounded-lg bg-fg/[0.03] p-3 text-sm whitespace-pre-line">{a.message}</p> : <p className="mt-3 text-xs text-muted">Sem mensagem.</p>}
          </li>
        );
      })}
    </ul>
  );
}
