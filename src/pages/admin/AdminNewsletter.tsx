import { useEffect, useMemo, useState } from 'react';
import { Download, Eye, Mail, Pencil, Plus, Send, Trash2, UserMinus } from 'lucide-react';
import type { NewsletterCampaign, Subscriber } from '@/types';
import { articlesService, db, eventsService, newsService, type MailPreview } from '@/services';
import { campaignsService, type CampaignInput } from '@/services/platform';
import { useQuery } from '@/hooks/useQuery';
import { useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useToast } from '@/contexts/ToastContext';
import { useSiteSettings } from '@/contexts/SettingsContext';
import { AdminPageHeader, IconAction, NoPermission, Table, Td, Th } from '@/components/admin/AdminUI';
import { MailPreviewNotice } from '@/components/auth/AuthFields';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Field, Input, Textarea } from '@/components/ui/Form';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { downloadFile, toCSV } from '@/utils/files';
import { formatDate, relativeTime } from '@/utils/format';

const STATUS: Record<NewsletterCampaign['status'], { label: string; tone: 'warning' | 'primary' | 'success' | 'danger' }> = {
  draft: { label: 'Rascunho', tone: 'warning' },
  sending: { label: 'Enviando', tone: 'primary' },
  sent: { label: 'Enviada', tone: 'success' },
  failed: { label: 'Falhou', tone: 'danger' },
};
const blank = (): CampaignInput => ({ subject: '', intro: '', items: [] });

/** Newsletter: editions sent by e-mail (SMTP) to the subscribers, and the subscriber list. */
export default function AdminNewsletter() {
  useDocumentTitle('Newsletter');
  const { can } = useAuth();
  const { settings } = useSiteSettings();
  const toast = useToast();
  const confirm = useConfirm();
  const campaigns = useQuery(() => campaignsService.list(), [], ['campaigns']);
  const subs = useQuery(() => db.subscribers.list(), [], ['subscribers']);
  const [editing, setEditing] = useState<(CampaignInput & { id?: string }) | null>(null);
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const [mail, setMail] = useState<MailPreview | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // follow the counters while an edition is being sent
  const sending = campaigns.data?.some((c) => c.status === 'sending');
  useEffect(() => {
    if (!sending) return;
    const t = setInterval(() => campaigns.refetch(), 2000);
    return () => clearInterval(t);
  }, [sending, campaigns]);

  if (!can('newsletter:send')) return <NoPermission what="enviar a newsletter" />;

  const active = (subs.data ?? []).filter((s) => !s.unsubscribedAt);

  const preview$ = async (c: NewsletterCampaign) => {
    try {
      setPreview(await campaignsService.preview(c.id));
    } catch (e) {
      toast({ title: 'Não foi possível gerar a prévia', description: (e as Error).message, variant: 'error' });
    }
  };
  const test = async (c: NewsletterCampaign) => {
    setBusy(c.id);
    try {
      const r = await campaignsService.test(c.id);
      toast({ title: r.message ?? 'E-mail de teste enviado' });
      if (r.preview) setMail(r.preview);
    } catch (e) {
      toast({ title: 'Falha no envio de teste', description: (e as Error).message, variant: 'error' });
    } finally {
      setBusy(null);
    }
  };
  const send = async (c: NewsletterCampaign) => {
    if (!settings.newsletterEnabled) return toast({ title: 'A newsletter está desligada', description: 'Ative em Configurações para enviar.', variant: 'warning' });
    if (!active.length) return toast({ title: 'Ainda não há inscritos ativos', variant: 'warning' });
    if (!(await confirm({ title: `Enviar "${c.subject}"?`, description: `A edição vai para ${active.length} inscrito(s) por e-mail. Depois de enviada ela não pode ser alterada.`, confirmLabel: 'Enviar agora' }))) return;
    setBusy(c.id);
    try {
      const r = await campaignsService.send(c.id);
      toast({ title: 'Envio iniciado', description: r.message });
      campaigns.refetch();
    } catch (e) {
      toast({ title: 'Não foi possível enviar', description: (e as Error).message, variant: 'error' });
    } finally {
      setBusy(null);
    }
  };
  const remove = async (c: NewsletterCampaign) => {
    if (!(await confirm({ title: 'Excluir edição?', description: c.status === 'sent' ? 'Só o registro some do painel; os e-mails já enviados continuam com quem recebeu.' : 'O rascunho será apagado.', confirmLabel: 'Excluir' }))) return;
    await campaignsService.remove(c.id);
    campaigns.refetch();
  };
  const removeSub = async (s: Subscriber) => {
    if (!(await confirm({ title: `Remover ${s.email}?`, description: 'O endereço sai da lista e deixa de receber a newsletter.', confirmLabel: 'Remover' }))) return;
    await campaignsService.removeSubscriber(s.id);
  };

  return (
    <>
      <AdminPageHeader
        title="Newsletter"
        description={settings.newsletterEnabled ? `${active.length} inscrito(s) ativo(s). As edições são enviadas por e-mail (SMTP) com link de cancelamento individual.` : 'A newsletter está desligada em Configurações: ninguém se inscreve e nada é enviado.'}
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setEditing(blank())}>Nova edição</Button>}
      />

      <section>
        <h2 className="mb-3 font-display text-lg font-semibold">Edições</h2>
        {campaigns.loading || !campaigns.data ? <Skeleton className="h-48" /> : campaigns.data.length === 0 ? (
          <EmptyState title="Nenhuma edição ainda" description="Crie uma edição, escolha os conteúdos e envie para os inscritos." />
        ) : (
          <Table>
            <thead><tr><Th>Assunto</Th><Th>Situação</Th><Th>Destinatários</Th><Th>Data</Th><Th /></tr></thead>
            <tbody>
              {campaigns.data.map((c) => (
                <tr key={c.id}>
                  <Td><p className="font-medium">{c.subject}</p><p className="text-xs text-muted">{c.items.length} conteúdo(s)</p></Td>
                  <Td><Badge tone={STATUS[c.status].tone} dot>{STATUS[c.status].label}</Badge></Td>
                  <Td className="font-mono text-xs">{c.status === 'draft' ? `${active.length} previstos` : `${c.sentCount}/${c.recipients}${c.failedCount ? ` · ${c.failedCount} falha(s)` : ''}`}</Td>
                  <Td className="font-mono text-xs text-muted" title={formatDate(c.sentAt ?? c.createdAt)}>{c.sentAt ? `enviada ${relativeTime(c.sentAt)}` : `criada ${relativeTime(c.createdAt)}`}</Td>
                  <Td>
                    <div className="flex justify-end gap-1">
                      <IconAction label="Pré-visualizar" onClick={() => preview$(c)}><Eye className="size-4" /></IconAction>
                      {c.status === 'draft' && (
                        <>
                          <IconAction label="Editar" onClick={() => setEditing({ id: c.id, subject: c.subject, intro: c.intro, items: c.items })}><Pencil className="size-4" /></IconAction>
                          <IconAction label="Enviar teste para mim" disabled={busy === c.id} onClick={() => test(c)}><Mail className="size-4" /></IconAction>
                          <IconAction label="Enviar para os inscritos" disabled={busy === c.id} onClick={() => send(c)}><Send className="size-4" /></IconAction>
                        </>
                      )}
                      {c.status !== 'sending' && <IconAction label="Excluir" danger onClick={() => remove(c)}><Trash2 className="size-4" /></IconAction>}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>

      <section className="mt-10">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold">Inscritos</h2>
          <Button size="sm" variant="ghost" icon={<Download className="size-4" />} disabled={!active.length} onClick={() => downloadFile('inscritos-newsletter.csv', toCSV(active.map((s) => ({ email: s.email, inscrito_em: s.createdAt }))), 'text/csv;charset=utf-8')}>Exportar CSV</Button>
        </div>
        {subs.loading || !subs.data ? <Skeleton className="h-40" /> : subs.data.length === 0 ? <EmptyState title="Nenhum inscrito" description="As inscrições feitas no site aparecem aqui." /> : (
          <Table>
            <thead><tr><Th>E-mail</Th><Th>Inscrição</Th><Th>Situação</Th><Th /></tr></thead>
            <tbody>
              {subs.data.map((s) => (
                <tr key={s.id}>
                  <Td className="text-[13px]">{s.email}</Td>
                  <Td className="font-mono text-xs text-muted">{formatDate(s.createdAt)}</Td>
                  <Td>{s.unsubscribedAt ? <Badge tone="neutral">Cancelou {relativeTime(s.unsubscribedAt)}</Badge> : <Badge tone="success" dot>Ativo</Badge>}</Td>
                  <Td><div className="flex justify-end"><IconAction label={`Remover ${s.email}`} danger onClick={() => removeSub(s)}><UserMinus className="size-4" /></IconAction></div></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>

      <CampaignEditor value={editing} onClose={() => setEditing(null)} onSaved={() => campaigns.refetch()} />

      <Modal open={!!preview} onClose={() => setPreview(null)} title={preview?.subject ?? 'Prévia'} side>
        {preview && <iframe title="Prévia do e-mail" sandbox="" srcDoc={preview.html} className="h-[70vh] w-full rounded-lg border border-line bg-[#05060A]" />}
      </Modal>
      <Modal open={!!mail} onClose={() => setMail(null)} title="E-mail de teste"><MailPreviewNotice preview={mail} /></Modal>
    </>
  );
}

/** Create/edit a draft: subject, intro text and the contents to feature. */
function CampaignEditor({ value, onClose, onSaved }: { value: (CampaignInput & { id?: string }) | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [d, setD] = useState<CampaignInput & { id?: string }>(blank());
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (value) setD(value);
    setTouched(false);
  }, [value]);
  const content = useQuery(async () => {
    if (!value) return [];
    const [a, n, e] = await Promise.all([articlesService.list({ pageSize: 12 }), newsService.list({ pageSize: 12 }), eventsService.list({ when: 'upcoming' })]);
    return [
      ...e.slice(0, 8).map((x) => ({ kind: 'event' as const, id: x.id, title: x.title, meta: formatDate(x.startsAt) })),
      ...a.items.map((x) => ({ kind: 'article' as const, id: x.id, title: x.title, meta: formatDate(x.publishedAt) })),
      ...n.items.map((x) => ({ kind: 'news' as const, id: x.id, title: x.title, meta: formatDate(x.publishedAt) })),
    ];
  }, [!!value]);
  const selected = useMemo(() => new Set(d.items.map((i) => `${i.kind}:${i.id}`)), [d.items]);
  const toggle = (kind: 'article' | 'news' | 'event', id: string) =>
    setD((x) => ({ ...x, items: selected.has(`${kind}:${id}`) ? x.items.filter((i) => !(i.kind === kind && i.id === id)) : [...x.items, { kind, id }] }));

  const subjectError = d.subject.trim().length < 3 ? 'Informe o assunto.' : undefined;
  const save = async () => {
    setTouched(true);
    if (subjectError) return;
    setSaving(true);
    try {
      const input = { subject: d.subject.trim(), intro: d.intro, items: d.items };
      if (d.id) await campaignsService.update(d.id, input);
      else await campaignsService.create(input);
      toast({ title: 'Rascunho salvo', description: 'Use a prévia e o envio de teste antes de mandar para os inscritos.' });
      onSaved();
      onClose();
    } catch (e) {
      toast({ title: 'Não foi possível salvar', description: (e as Error).message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };
  const LABEL = { article: 'Artigo', news: 'Notícia', event: 'Evento' } as const;

  return (
    <Modal open={!!value} onClose={onClose} side title={d.id ? 'Editar edição' : 'Nova edição'} footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={save} loading={saving}>Salvar rascunho</Button></>}>
      <div className="space-y-5">
        <Field label="Assunto do e-mail" required error={touched ? subjectError : undefined}>{(id) => <Input id={id} maxLength={150} value={d.subject} onChange={(e) => setD({ ...d, subject: e.target.value })} placeholder="Ex.: Novidades do observatório — dezembro" />}</Field>
        <Field label="Texto de abertura" hint="Parágrafos separados por uma linha em branco.">{(id) => <Textarea id={id} rows={6} maxLength={5000} value={d.intro} onChange={(e) => setD({ ...d, intro: e.target.value })} placeholder="Olá! Nesta edição…" />}</Field>
        <div>
          <p className="mb-2 text-[13px] font-medium">Conteúdos da edição <span className="text-muted">({d.items.length} selecionado(s), na ordem em que forem marcados)</span></p>
          {content.loading || !content.data ? <Skeleton className="h-40" /> : (
            <ul className="max-h-80 space-y-1 overflow-y-auto rounded-lg border border-line p-2">
              {content.data.map((c) => (
                <li key={`${c.kind}:${c.id}`}>
                  <label className="flex cursor-pointer items-start gap-2 rounded-md p-2 text-sm hover:bg-fg/[0.04]">
                    <input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" checked={selected.has(`${c.kind}:${c.id}`)} onChange={() => toggle(c.kind, c.id)} />
                    <span className="min-w-0"><span className="font-mono text-[10px] text-muted uppercase">{LABEL[c.kind]} · {c.meta}</span><span className="block">{c.title}</span></span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
}
