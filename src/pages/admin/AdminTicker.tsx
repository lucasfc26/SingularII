import { useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus, Radio, Trash2 } from 'lucide-react';
import type { TickerItem } from '@/types';
import { tickerService, type TickerInput } from '@/services/community';
import { useQuery } from '@/hooks/useQuery';
import { useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useToast } from '@/contexts/ToastContext';
import { AdminPageHeader, IconAction, NoPermission, RowActions, Table, Td, Th } from '@/components/admin/AdminUI';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Field, Input, Switch } from '@/components/ui/Form';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { formatDate, formatTime, fromLocalInput, toLocalInput } from '@/utils/format';

type Draft = TickerInput & { id?: string };
const empty: Draft = { text: '', url: '', active: true, startsAt: null, endsAt: null };

function stateOf(t: TickerItem, now = Date.now()) {
  if (!t.active) return { label: 'Desativado', tone: 'neutral' as const };
  if (t.startsAt && Date.parse(t.startsAt) > now) return { label: 'Agendado', tone: 'secondary' as const };
  if (t.endsAt && Date.parse(t.endsAt) < now) return { label: 'Encerrado', tone: 'neutral' as const };
  return { label: 'No ar', tone: 'success' as const };
}
const when = (iso?: string | null) => (iso ? `${formatDate(iso)} ${formatTime(iso)}` : '');

/** Custom texts of the "Agora" ticker on the news page. */
export default function AdminTicker() {
  useDocumentTitle('Faixa “Agora”');
  const { can } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, refetch } = useQuery(() => tickerService.all(), [], ['ticker', 'settings']);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!can('ticker:manage')) return <NoPermission what="editar a faixa “Agora”" />;
  const items = data?.items ?? [];

  const save = async () => {
    if (!draft) return;
    setError(null);
    if (draft.text.trim().length < 2) return setError('Escreva o texto.');
    setSaving(true);
    try {
      const input: TickerInput = { text: draft.text.trim(), url: draft.url?.trim() || null, active: draft.active, startsAt: draft.startsAt || null, endsAt: draft.endsAt || null };
      if (draft.id) await tickerService.update(draft.id, input);
      else await tickerService.create(input);
      toast({ title: draft.id ? 'Texto atualizado' : 'Texto adicionado à faixa' });
      setDraft(null);
      refetch();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const remove = async (t: TickerItem) => {
    if (!(await confirm({ title: 'Excluir este texto?', description: `“${t.text}” sai da faixa.`, confirmLabel: 'Excluir' }))) return;
    await tickerService.remove(t.id);
    toast({ title: 'Texto excluído', variant: 'info' });
    refetch();
  };
  const toggle = async (t: TickerItem) => {
    await tickerService.update(t.id, { active: !t.active });
    refetch();
  };
  const move = async (i: number, dir: -1 | 1) => {
    const ids = items.map((t) => t.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    await tickerService.reorder(ids);
    refetch();
  };
  const setShowNews = async (v: boolean) => {
    await tickerService.setShowNews(v);
    toast({ title: v ? 'As últimas notícias voltam à faixa' : 'A faixa mostra só os textos personalizados', variant: 'info' });
    refetch();
  };

  return (
    <>
      <AdminPageHeader
        title="Faixa “Agora”"
        description="Os textos que passam na faixa da página de Notícias. Eles aparecem antes das últimas notícias, na ordem abaixo."
        actions={<Button onClick={() => { setError(null); setDraft({ ...empty }); }} icon={<Plus className="size-4" />}>Novo texto</Button>}
      />

      <div className="panel mb-6 p-4">
        <Switch checked={data?.showNews ?? true} onChange={setShowNews} label="Mostrar também as últimas notícias" description="Desligado, a faixa mostra só os textos desta página (e some quando não houver nenhum no ar)." />
      </div>

      {loading && !data ? (
        <Skeleton className="h-48" />
      ) : items.length === 0 ? (
        <EmptyState icon={<Radio className="size-6" />} title="Nenhum texto personalizado" description="Adicione avisos como “Inscrições abertas” ou “Transmissão hoje às 19h”, com link opcional." action={<Button onClick={() => setDraft({ ...empty })} icon={<Plus className="size-4" />}>Novo texto</Button>} />
      ) : (
        <Table>
          <thead>
            <tr><Th className="w-20">Ordem</Th><Th>Texto</Th><Th>Período</Th><Th>Situação</Th><Th className="text-right">Ações</Th></tr>
          </thead>
          <tbody>
            {items.map((t, i) => {
              const st = stateOf(t);
              return (
                <tr key={t.id}>
                  <Td>
                    <div className="flex gap-0.5">
                      <IconAction label="Subir" onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp className="size-4" /></IconAction>
                      <IconAction label="Descer" onClick={() => move(i, 1)} disabled={i === items.length - 1}><ArrowDown className="size-4" /></IconAction>
                    </div>
                  </Td>
                  <Td>
                    <p className="font-medium">{t.text}</p>
                    {t.url && <p className="mt-0.5 truncate font-mono text-[11px] text-muted">{t.url}</p>}
                  </Td>
                  <Td className="text-xs text-muted">
                    {t.startsAt || t.endsAt ? <>{t.startsAt ? `de ${when(t.startsAt)}` : 'desde já'}<br />{t.endsAt ? `até ${when(t.endsAt)}` : 'sem fim'}</> : 'Sempre'}
                  </Td>
                  <Td><Badge tone={st.tone}>{st.label}</Badge></Td>
                  <Td>
                    <RowActions>
                      <IconAction label={t.active ? "Desativar" : "Ativar"} onClick={() => toggle(t)}><Radio className={t.active ? "size-4 text-success" : "size-4"} /></IconAction>
                      <IconAction label="Editar" onClick={() => { setError(null); setDraft({ id: t.id, text: t.text, url: t.url ?? '', active: t.active, startsAt: t.startsAt ?? null, endsAt: t.endsAt ?? null }); }}><Pencil className="size-4" /></IconAction>
                      <IconAction label="Excluir" danger onClick={() => remove(t)}><Trash2 className="size-4" /></IconAction>
                    </RowActions>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? 'Editar texto' : 'Novo texto da faixa'} size="md">
        {draft && (
          <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-4" noValidate>
            <Field label="Texto" required hint={`${draft.text.length}/200`} error={error ?? undefined}>
              {(id) => <Input id={id} maxLength={200} autoFocus value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} placeholder="Ex.: Inscrições abertas para a Semana de Astronomia" />}
            </Field>
            <Field label="Link (opcional)" hint="Um endereço do site, como /eventos, ou um link externo https://…">
              {(id) => <Input id={id} value={draft.url ?? ''} onChange={(e) => setDraft({ ...draft, url: e.target.value })} placeholder="/eventos/semana-de-astronomia" />}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Começa em (opcional)">{(id) => <Input id={id} type="datetime-local" value={draft.startsAt ? toLocalInput(draft.startsAt) : ''} onChange={(e) => setDraft({ ...draft, startsAt: e.target.value ? fromLocalInput(e.target.value) : null })} />}</Field>
              <Field label="Termina em (opcional)">{(id) => <Input id={id} type="datetime-local" value={draft.endsAt ? toLocalInput(draft.endsAt) : ''} onChange={(e) => setDraft({ ...draft, endsAt: e.target.value ? fromLocalInput(e.target.value) : null })} />}</Field>
            </div>
            <Switch checked={draft.active !== false} onChange={(v) => setDraft({ ...draft, active: v })} label="Ativo" description="Desligado, o texto fica guardado mas não aparece na faixa." />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setDraft(null)}>Cancelar</Button>
              <Button type="submit" loading={saving}>{draft.id ? 'Salvar' : 'Adicionar'}</Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
