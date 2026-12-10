import { useState } from 'react';
import { Award, Copy, Download, ExternalLink, Pencil, Plus, Search, Trash2, UserCheck, UserPlus, Users, X } from 'lucide-react';
import type { Certificate, EventItem, EventStatus, Registration, Speaker } from '@/types';
import { certificatesService, eventsService, eventStatus, supportersService } from '@/services';
import { CertificatesPanel } from '@/components/admin/CertificatesPanel';
import { ProfileEditor } from '@/components/admin/ProfileEditor';
import { useProfiles } from '@/hooks/useTaxonomy';
import { LevelPicker, TopicChips } from '@/components/admin/TaxonomyPickers';
import { isAdminRole } from '@/utils/permissions';
import { Link } from 'react-router-dom';
import { useQuery } from '@/hooks/useQuery';
import { useDebounced, useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useToast } from '@/contexts/ToastContext';
import { AdminPageHeader, Can, IconAction, NoPermission, RowActions, Table, Td, Th } from '@/components/admin/AdminUI';
import { AttachmentsEditor, CoverField, LinksEditor, SupporterPicker, TagInput } from '@/components/admin/Fields';
import { CapacityBar, EVENT_TYPE_LABEL, EventStatusBadge, MODALITY_LABEL, STATUS_META } from '@/components/content/Cards';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Switch, Textarea } from '@/components/ui/Form';
import { Avatar } from '@/components/ui/Misc';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { downloadFile, toCSV } from '@/utils/files';
import { formatDate, formatTime, fromLocalInput, slugify, toLocalInput, uid } from '@/utils/format';
import { useSiteSettings } from '@/contexts/SettingsContext';
import { duplicateEvent } from '@/utils/duplicate';
import { isEmbeddable } from '@/utils/video';

const blank = (): EventItem => ({
  id: uid('ev'), slug: '', title: '', summary: '', description: '', cover: '', type: 'palestra', modality: 'presencial',
  startsAt: new Date(Date.now() + 7 * 864e5).toISOString(), endsAt: new Date(Date.now() + 7 * 864e5 + 7200e3).toISOString(),
  location: { venue: '', address: '', city: '' }, organizer: { name: 'SingularII', about: 'Plataforma de divulgação científica.', contact: 'eventos@singularii.ciencia' },
  capacity: 100, registeredCount: 0, speakers: [], schedule: [], topics: [], tags: [], levels: [],
  workloadHours: 2, certificateEnabled: false, certificateRequiresAttendance: true,
});

function AttendeesDrawer({ event, onClose }: { event: EventItem | null; onClose: () => void }) {
  const [q, setQ] = useState('');
  const toast = useToast();
  const { data, loading } = useQuery(() => (event ? eventsService.registrations(event.id) : Promise.resolve([] as Registration[])), [event?.id], ['registrations']);
  const certs = useQuery(() => (event ? certificatesService.forEvent(event.id) : Promise.resolve([] as Certificate[])), [event?.id], ['certificates']);
  const certByReg = new Map((certs.data ?? []).map((c) => [c.registrationId, c]));
  const [issuing, setIssuing] = useState<string | null>(null);
  const issue = async (r: Registration) => {
    setIssuing(r.id);
    try {
      await certificatesService.issue(r.id);
      toast({ title: 'Certificado emitido', description: r.name });
      certs.refetch();
    } catch (e) {
      toast({ title: 'Não foi possível emitir', description: (e as Error).message, variant: 'error' });
    } finally {
      setIssuing(null);
    }
  };
  const toggleAttendance = async (r: Registration) => {
    try {
      await eventsService.setAttendance(r.id, !r.attended);
    } catch (e) {
      toast({ title: 'Não foi possível atualizar a presença', description: (e as Error).message, variant: 'error' });
    }
  };
  const list = (data ?? []).filter((r) => !q || `${r.name} ${r.email}`.toLowerCase().includes(q.toLowerCase()));
  const exportCsv = () => {
    if (!event || !data) return;
    const csv = toCSV(data.map((r) => ({ nome: r.name, email: r.email, status: r.status, codigo: r.code, inscrito_em: formatDate(r.createdAt), presente: r.attended === undefined ? '' : r.attended ? 'sim' : 'não' })));
    downloadFile(`inscritos-${event.slug}.csv`, '﻿' + csv, 'text/csv;charset=utf-8');
    toast({ title: 'Lista exportada', description: `${data.length} registros em CSV.` });
  };
  return (
    <Modal open={!!event} onClose={onClose} side title="Inscritos e certificados" description={event?.title} footer={<Button icon={<Download className="size-4" />} onClick={exportCsv} disabled={!data?.length}>Exportar CSV</Button>}>
      {event && <div className="mb-5"><CapacityBar registered={event.registeredCount} capacity={event.capacity} /></div>}
      {event && <CertificatesPanel event={event} issuedCount={certs.data?.length ?? 0} onIssued={certs.refetch} />}
      <Input leading={<Search className="size-4" />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome ou e-mail" className="mb-4" aria-label="Buscar inscritos" />
      {loading ? <Skeleton className="h-40" /> : list.length === 0 ? <EmptyState title="Nenhum inscrito" /> : (
        <ul className="divide-y divide-line">
          {list.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-3">
              <Avatar name={r.name} size={32} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{r.name}</p>
                <p className="truncate font-mono text-[11px] text-muted">{r.email} · {r.code}</p>
              </div>
              <span className={`font-mono text-[10px] uppercase ${r.status === 'confirmed' ? 'text-success' : r.status === 'cancelled' ? 'text-muted line-through' : 'text-warning'}`}>{r.status === 'confirmed' ? 'confirmado' : r.status === 'cancelled' ? 'cancelado' : 'interesse'}</span>
              {r.status === 'confirmed' && (
                <button onClick={() => toggleAttendance(r)} className={`rounded-md border px-2 py-1 text-[11px] ${r.attended ? 'border-success/40 bg-success/10 text-success' : 'border-line text-muted'}`} aria-pressed={!!r.attended}>
                  <UserCheck className="inline size-3" /> {r.attended ? 'Presente' : 'Marcar'}
                </button>
              )}
              {r.status === 'confirmed' && (certByReg.get(r.id) ? (
                <Link to={`/certificados/${certByReg.get(r.id)!.id}`} target="_blank" className="rounded-md border border-accent/40 bg-accent/10 px-2 py-1 text-[11px] text-accent" title={certByReg.get(r.id)!.verificationCode}>
                  <Award className="inline size-3" /> Ver
                </Link>
              ) : (
                <button onClick={() => issue(r)} disabled={issuing === r.id} className="rounded-md border border-line px-2 py-1 text-[11px] text-muted transition hover:text-fg disabled:opacity-50" title="Emitir certificado para este participante">
                  <Award className="inline size-3" /> Emitir
                </button>
              ))}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

export default function AdminEvents() {
  const { settings } = useSiteSettings();
  const { profiles, getProfile } = useProfiles();
  // index of the speaker row waiting for a new profile (-1 = add a new row)
  const [newProfileFor, setNewProfileFor] = useState<number | null>(null);
  useDocumentTitle('Gerenciar eventos');
  const { can, user, role } = useAuth();
  const mine = isAdminRole(role) ? undefined : user?.id;
  const confirm = useConfirm();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [statusF, setStatusF] = useState<EventStatus | 'all'>('all');
  const dq = useDebounced(q);
  const { data, loading } = useQuery(() => eventsService.list({ q: dq, status: statusF, when: 'all', createdById: mine }), [dq, statusF, mine], ['events']);
  const sups = useQuery(() => supportersService.list(), [], ['supporters']);
  const [editing, setEditing] = useState<EventItem | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [copiedFrom, setCopiedFrom] = useState<string | null>(null);
  const [attendees, setAttendees] = useState<EventItem | null>(null);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!can('events:manage')) return <NoPermission what="gerenciar eventos" />;

  const open = (e?: EventItem) => {
    setEditing(e ? structuredClone(e) : blank());
    setIsNew(!e);
    setCopiedFrom(null);
    setTouched(false);
  };
  /** Opens the editor with a copy of the content (no participants); nothing is saved until "Salvar". */
  const duplicate = (e: EventItem) => {
    setEditing(duplicateEvent(e));
    setIsNew(true);
    setTouched(false);
    setCopiedFrom(e.title);
  };
  const set = <K extends keyof EventItem>(k: K, v: EventItem[K]) => setEditing((e) => (e ? { ...e, [k]: v } : e));

  const errors = editing
    ? {
        title: !editing.title.trim() ? 'Informe o nome do evento.' : undefined,
        summary: !editing.summary.trim() ? 'Escreva uma descrição curta.' : undefined,
        dates: new Date(editing.endsAt) <= new Date(editing.startsAt) ? 'O término deve ser depois do início.' : undefined,
        location: editing.modality !== 'online' && !editing.location?.venue.trim() ? 'Informe o local.' : undefined,
        stream: editing.modality !== 'presencial' && !editing.streamUrl?.trim() ? 'Informe o link da transmissão.' : undefined,
        videos: (editing.videos ?? []).some((v) => v.trim() && !isEmbeddable(v)) ? 'Corrija os links de vídeo não reconhecidos.' : undefined,
        capacity: editing.capacity < 1 ? 'Defina ao menos 1 vaga.' : undefined,
        cover: !editing.cover ? 'Escolha uma imagem de capa.' : undefined,
        speakers: editing.speakers.some((s) => !s.profileId) ? 'Escolha o perfil de cada palestrante (ou crie um novo).' : undefined,
      }
    : {};

  const save = async () => {
    if (!editing) return;
    setTouched(true);
    if (Object.values(errors).some(Boolean)) return toast({ title: 'Revise os campos destacados', variant: 'error' });
    setSaving(true);
    const payload = { ...editing, slug: editing.slug || slugify(editing.title), location: editing.modality === 'online' ? undefined : editing.location, videos: (editing.videos ?? []).map((v) => v.trim()).filter(Boolean) };
    try {
      if (isNew) await eventsService.create(payload);
      else await eventsService.update(payload.id, payload);
    } catch (err) {
      setSaving(false);
      return toast({ title: 'Não foi possível salvar', description: (err as Error).message, variant: 'error' });
    }
    setSaving(false);
    setEditing(null);
    toast({ title: copiedFrom ? 'Cópia do evento criada' : isNew ? 'Evento criado' : 'Evento atualizado', description: copiedFrom ? `${payload.title} — sem inscritos, com o conteúdo de “${copiedFrom}”.` : payload.title });
    setCopiedFrom(null);
  };

  const remove = async (e: EventItem) => {
    if (!(await confirm({ title: 'Excluir evento?', description: `“${e.title}” e suas ${e.registeredCount} inscrições deixarão de aparecer no site.`, confirmLabel: 'Excluir evento' }))) return;
    try {
      await eventsService.remove(e.id);
      toast({ title: 'Evento excluído', variant: 'info' });
    } catch (err) {
      toast({ title: 'Não foi possível excluir', description: (err as Error).message, variant: 'error' });
    }
  };

  const setSpeaker = (i: number, patch: Partial<Speaker>) => editing && set('speakers', editing.speakers.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  /** Copy name/affiliation from the chosen public profile (kept in sync by the API). */
  const pickSpeakerProfile = (i: number, profileId: string) => {
    const p = profiles.find((x) => x.id === profileId);
    setSpeaker(i, p ? { profileId: p.id, name: p.name, role: p.role, affiliation: p.affiliation, hue: p.hue } : { profileId: undefined });
  };
  const e = (k: keyof typeof errors) => (touched ? errors[k] : undefined);

  return (
    <>
      <AdminPageHeader title="Eventos" description={mine ? 'Seus eventos: inscrições, presença e certificados.' : 'Agenda, inscrições, palestrantes, status e certificados.'} actions={<Button onClick={() => open()} icon={<Plus className="size-4" />}>Novo evento</Button>} />
      <div className="mb-4 grid gap-2 sm:grid-cols-[280px_220px]">
        <Input leading={<Search className="size-4" />} value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="Buscar eventos" aria-label="Buscar eventos" />
        <Select value={statusF} onChange={(ev) => setStatusF(ev.target.value as EventStatus | 'all')} aria-label="Status"><option value="all">Todos os status</option>{Object.entries(STATUS_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
      </div>
      {loading || !data ? <div className="space-y-2">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-16" />)}</div> : data.length === 0 ? <EmptyState title="Nenhum evento" /> : (
        <Table>
          <thead><tr><Th>Evento</Th><Th>Data</Th><Th>Status</Th><Th className="w-48">Vagas</Th><Th /></tr></thead>
          <tbody>
            {data.map((ev) => (
              <tr key={ev.id} className="hover:bg-fg/[0.02]">
                <Td>
                  <div className="flex items-center gap-3">
                    <img src={ev.cover} alt="" className="size-11 shrink-0 rounded-md object-cover" loading="lazy" />
                    <div className="min-w-0">
                      <button onClick={() => open(ev)} className="line-clamp-1 text-left font-medium hover:text-primary">{ev.title}</button>
                      <p className="font-mono text-[11px] text-muted">{EVENT_TYPE_LABEL[ev.type]} · {MODALITY_LABEL[ev.modality]}</p>
                    </div>
                  </div>
                </Td>
                <Td className="font-mono text-xs whitespace-nowrap text-muted">{formatDate(ev.startsAt)}<br />{formatTime(ev.startsAt)}</Td>
                <Td>
                  <Select
                    value={ev.statusOverride ?? 'auto'}
                    onChange={async (x) => { await eventsService.update(ev.id, { statusOverride: x.target.value === 'auto' ? undefined : (x.target.value as EventStatus) }); toast({ title: 'Status atualizado' }); }}
                    className="h-8 w-44 text-xs"
                    aria-label="Alterar status do evento"
                  >
                    <option value="auto">Automático · {STATUS_META[eventStatus({ ...ev, statusOverride: undefined })].label}</option>
                    <option value="open">Forçar: inscrições abertas</option>
                    <option value="closed">Forçar: encerradas</option>
                    <option value="full">Forçar: lotado</option>
                  </Select>
                  <div className="mt-1.5"><EventStatusBadge status={eventStatus(ev)} /></div>
                </Td>
                <Td><CapacityBar registered={ev.registeredCount} capacity={ev.capacity} /></Td>
                <Td>
                  <RowActions>
                    <IconAction label="Inscritos e certificados" onClick={() => setAttendees(ev)}><Users className="size-4" /></IconAction>
                    <IconAction label="Ver no site" onClick={() => window.open(`/eventos/${ev.slug}`, '_blank')}><ExternalLink className="size-4" /></IconAction>
                    <IconAction label="Editar" onClick={() => open(ev)}><Pencil className="size-4" /></IconAction>
                    <IconAction label="Duplicar (sem inscritos)" onClick={() => duplicate(ev)}><Copy className="size-4" /></IconAction>
                    <IconAction label="Excluir" danger disabled={!can('events:delete')} onClick={() => remove(ev)}><Trash2 className="size-4" /></IconAction>
                  </RowActions>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      <AttendeesDrawer event={attendees} onClose={() => setAttendees(null)} />

      <Modal open={!!editing} onClose={() => setEditing(null)} side title={copiedFrom ? 'Duplicar evento' : isNew ? 'Novo evento' : 'Editar evento'} footer={<><Button variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button><Button loading={saving} onClick={save}>{isNew ? 'Criar evento' : 'Salvar alterações'}</Button></>}>
        {editing && (
          <div className="space-y-5">
            {copiedFrom && (
              <p className="rounded-lg border border-primary/30 bg-primary/10 p-3 text-[13px] leading-relaxed">
                Cópia de <strong>{copiedFrom}</strong>: programação, palestrantes, local, apoiadores e anexos foram copiados. <strong>Inscritos, presenças e certificados não</strong> (os certificados começam desligados e ganham um código novo ao serem ativados). Confira as datas e o nome; nada é salvo até você clicar em Criar evento.
              </p>
            )}
            <Field label="Nome do evento" required error={e('title')}>{(id) => <Input id={id} value={editing.title} onChange={(x) => set('title', x.target.value)} />}</Field>
            <Field label="Descrição curta" required error={e('summary')}>{(id) => <Textarea id={id} value={editing.summary} onChange={(x) => set('summary', x.target.value)} className="min-h-16" />}</Field>
            <Field label="Descrição detalhada" hint="Separe parágrafos com uma linha em branco.">{(id) => <Textarea id={id} value={editing.description} onChange={(x) => set('description', x.target.value)} className="min-h-32" />}</Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Tipo">{(id) => <Select id={id} value={editing.type} onChange={(x) => set('type', x.target.value as EventItem['type'])}>{Object.entries(EVENT_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
              <Field label="Modalidade">{(id) => <Select id={id} value={editing.modality} onChange={(x) => set('modality', x.target.value as EventItem['modality'])}>{Object.entries(MODALITY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
              <Field label="Início" error={e('dates')}>{(id) => <Input id={id} type="datetime-local" value={toLocalInput(editing.startsAt)} onChange={(x) => set('startsAt', fromLocalInput(x.target.value))} />}</Field>
              <Field label="Término">{(id) => <Input id={id} type="datetime-local" value={toLocalInput(editing.endsAt)} onChange={(x) => set('endsAt', fromLocalInput(x.target.value))} />}</Field>
              <Field label="Limite de participantes" error={e('capacity')}>{(id) => <Input id={id} type="number" min={1} value={editing.capacity} onChange={(x) => set('capacity', Number(x.target.value))} />}</Field>
              <Field label="Encerrar inscrições em">{(id) => <Input id={id} type="datetime-local" value={toLocalInput(editing.registrationDeadline)} onChange={(x) => set('registrationDeadline', x.target.value ? fromLocalInput(x.target.value) : undefined)} />}</Field>
            </div>
            {editing.modality !== 'online' && (
              <div className="grid gap-4 rounded-xl border border-line p-4 sm:grid-cols-2">
                <Field label="Local" required error={e('location')} className="sm:col-span-2">{(id) => <Input id={id} value={editing.location?.venue ?? ''} onChange={(x) => set('location', { ...(editing.location ?? { address: '', city: '' }), venue: x.target.value })} />}</Field>
                <Field label="Endereço">{(id) => <Input id={id} value={editing.location?.address ?? ''} onChange={(x) => set('location', { ...(editing.location ?? { venue: '', city: '' }), address: x.target.value })} />}</Field>
                <Field label="Cidade">{(id) => <Input id={id} value={editing.location?.city ?? ''} onChange={(x) => set('location', { ...(editing.location ?? { venue: '', address: '' }), city: x.target.value })} />}</Field>
              </div>
            )}
            {editing.modality !== 'presencial' && (
              <div className="space-y-3 rounded-xl border border-line p-4">
                <Field label="Link da transmissão" required error={e('stream')} hint="YouTube ou Vimeo tocam dentro da página Ao Vivo; outros serviços (Meet, Zoom…) abrem em uma nova aba.">{(id) => <Input id={id} type="url" placeholder="https://www.youtube.com/live/…" value={editing.streamUrl ?? ''} onChange={(x) => set('streamUrl', x.target.value)} />}</Field>
                <Field label="Quem pode assistir na página Ao Vivo">{(id) => (
                  <Select id={id} value={editing.liveVisibility ?? 'public'} onChange={(x) => set('liveVisibility', x.target.value as 'public' | 'registered')}>
                    <option value="public">Público: qualquer pessoa</option>
                    <option value="registered">Privado: só quem tem inscrição confirmada</option>
                  </Select>
                )}</Field>
                {editing.certificateEnabled && (
                  <Switch checked={!!editing.liveCertificateOpen} onChange={(v) => set('liveCertificateOpen', v)} label="Liberar o QR Code do certificado na sala Ao Vivo" description="Os inscritos veem o código e o QR Code para emitir o certificado. Você também pode liberar durante a transmissão." />
                )}
              </div>
            )}
            <div className="rounded-xl border border-line p-4">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-[13px] font-medium">Vídeos</p>
                <Button size="sm" variant="secondary" onClick={() => set('videos', [...(editing.videos ?? []), ''])} icon={<Plus className="size-3.5" />}>Adicionar vídeo</Button>
              </div>
              <p className="mb-3 text-xs text-muted">Links do YouTube ou do Vimeo (ou de um arquivo .mp4). O vídeo aparece na página do evento com o player, para dar play ali mesmo, expandir ou abrir na plataforma.</p>
              {!(editing.videos ?? []).length && <p className="text-xs text-muted">Nenhum vídeo adicionado.</p>}
              <div className="space-y-2">
                {(editing.videos ?? []).map((v, i) => (
                  <div key={i}>
                    <div className="flex items-center gap-2">
                      <Input value={v} placeholder="https://www.youtube.com/watch?v=…" onChange={(x) => set('videos', (editing.videos ?? []).map((y, j) => (j === i ? x.target.value : y)))} className="h-8 text-xs" aria-label={`Link do vídeo ${i + 1}`} invalid={!!v && !isEmbeddable(v)} />
                      <button onClick={() => set('videos', (editing.videos ?? []).filter((_, j) => j !== i))} className="px-1 text-muted hover:text-danger" aria-label="Remover vídeo"><X className="size-4" /></button>
                    </div>
                    {v && !isEmbeddable(v) && <p className="mt-1 text-xs text-danger">Link não reconhecido. Use youtube.com/watch?v=…, youtu.be/…, vimeo.com/… ou um arquivo .mp4.</p>}
                  </div>
                ))}
              </div>
              {e('videos') && <p className="mt-2 text-xs text-danger">{e('videos')}</p>}
            </div>
            <div>
              <p className="mb-2 text-[13px] font-medium">Capa <span className="text-danger">*</span></p>
              <CoverField value={editing.cover} onChange={(v) => set('cover', v)} invalid={!!e('cover')} />
              {e('cover') && <p className="mt-1 text-xs text-danger">{e('cover')}</p>}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Organizador">{(id) => <Input id={id} value={editing.organizer.name} onChange={(x) => set('organizer', { ...editing.organizer, name: x.target.value })} />}</Field>
              <Field label="Contato">{(id) => <Input id={id} value={editing.organizer.contact} onChange={(x) => set('organizer', { ...editing.organizer, contact: x.target.value })} />}</Field>
            </div>

            <div className="rounded-xl border border-line p-4">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-[13px] font-medium">Palestrantes</p>
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setNewProfileFor(-1)} icon={<UserPlus className="size-3.5" />}>Novo perfil</Button>
                  <Button size="sm" variant="secondary" onClick={() => set('speakers', [...editing.speakers, { id: uid('sp'), name: '', role: '', affiliation: '', hue: '#6C8CFF' }])} icon={<Plus className="size-3.5" />}>Adicionar</Button>
                </div>
              </div>
              <p className="mb-3 text-xs text-muted">Cada palestrante tem um perfil público (foto, biografia e links). Escolha um perfil existente ou crie um novo.</p>
              {editing.speakers.length === 0 && <p className="text-xs text-muted">Nenhum palestrante adicionado.</p>}
              <div className="space-y-2">
                {editing.speakers.map((s, i) => (
                  <div key={s.id} className="grid grid-cols-[1fr_1fr_auto_auto] items-center gap-2">
                    <Select value={s.profileId ?? ''} onChange={(x) => (x.target.value === '__new' ? setNewProfileFor(i) : pickSpeakerProfile(i, x.target.value))} className={`h-8 text-xs ${touched && !s.profileId ? "border-danger" : ""}`} aria-label="Perfil do palestrante">
                      <option value="">{s.name ? `Escolha o perfil de ${s.name}…` : 'Escolha o perfil…'}</option>
                      {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}{p.affiliation ? ` — ${p.affiliation}` : ''}</option>)}
                      <option value="__new">+ Criar novo perfil…</option>
                    </Select>
                    <Input value={s.role} placeholder="Função neste evento (opcional)" onChange={(x) => setSpeaker(i, { role: x.target.value })} className="h-8 text-xs" aria-label="Função neste evento" />
                    {s.profileId ? <Avatar name={s.name} hue={s.hue} src={getProfile(s.profileId).avatar} size={28} /> : <span className="size-7" />}
                    <button onClick={() => set('speakers', editing.speakers.filter((_, j) => j !== i))} className="px-1 text-muted hover:text-danger" aria-label="Remover palestrante"><X className="size-4" /></button>
                  </div>
                ))}
              </div>
              {e('speakers') && <p className="mt-2 text-xs text-danger">{e('speakers')}</p>}
            </div>

            <div className="rounded-xl border border-line p-4">
              <Switch checked={editing.allowComments !== false} onChange={(v) => set('allowComments', v)} label="Permitir comentários" description={settings.commentsEnabled ? 'Leitores com conta podem comentar neste conteúdo.' : 'Os comentários estão desligados em Configurações; esta opção vale quando forem ligados.'} />
            </div>

            <div className="rounded-xl border border-line p-4">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-[13px] font-medium">Programação</p>
                <Button size="sm" variant="secondary" onClick={() => set('schedule', [...editing.schedule, { id: uid('sc'), time: '19:00', title: '' }])} icon={<Plus className="size-3.5" />}>Adicionar</Button>
              </div>
              <div className="space-y-2">
                {editing.schedule.map((s, i) => (
                  <div key={s.id} className="grid grid-cols-[90px_1fr_140px_auto] gap-2">
                    <Input type="time" value={s.time} onChange={(x) => set('schedule', editing.schedule.map((y, j) => (j === i ? { ...y, time: x.target.value } : y)))} className="h-8 text-xs" aria-label="Horário" />
                    <Input value={s.title} placeholder="Atividade" onChange={(x) => set('schedule', editing.schedule.map((y, j) => (j === i ? { ...y, title: x.target.value } : y)))} className="h-8 text-xs" aria-label="Atividade" />
                    <Select value={s.speakerId ?? ''} onChange={(x) => set('schedule', editing.schedule.map((y, j) => (j === i ? { ...y, speakerId: x.target.value || undefined } : y)))} className="h-8 text-xs" aria-label="Palestrante">
                      <option value="">—</option>
                      {editing.speakers.map((sp) => <option key={sp.id} value={sp.id}>{sp.name || 'Sem nome'}</option>)}
                    </Select>
                    <button onClick={() => set('schedule', editing.schedule.filter((_, j) => j !== i))} className="px-1 text-muted hover:text-danger" aria-label="Remover atividade"><X className="size-4" /></button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-line p-4">
              <p className="mb-1 text-[13px] font-medium">Downloads (anexos)</p>
              <p className="mb-3 text-xs text-muted">Livros, pôsteres, slides e materiais. Aparecem no quadro lateral do evento e em Downloads.</p>
              <AttachmentsEditor value={editing.attachments ?? []} onChange={(v) => set('attachments', v)} />
            </div>

            <div className="rounded-xl border border-line p-4">
              <p className="mb-3 text-[13px] font-medium">Links externos</p>
              <LinksEditor value={editing.links ?? []} onChange={(v) => set('links', v)} />
            </div>

            <div className="space-y-5 rounded-xl border border-line p-4">
              <div className="flex items-center justify-between">
                <p className="text-[13px] font-medium">Realização e apoio</p>
                <Link to="/admin/apoiadores" className="text-xs text-primary hover:underline">Cadastrar apoiador</Link>
              </div>
              {sups.data?.length ? (
                <>
                  <SupporterPicker label="Realização" supporters={sups.data} value={editing.organizers ?? []} onChange={(v) => set('organizers', v)} />
                  <SupporterPicker label="Apoio" supporters={sups.data} value={editing.supporters ?? []} onChange={(v) => set('supporters', v)} />
                </>
              ) : (
                <p className="text-xs text-muted">Nenhum apoiador cadastrado ainda.</p>
              )}
            </div>

            <div>
              <p className="mb-2 text-[13px] font-medium">Áreas</p>
              <TopicChips value={editing.topics} onChange={(v) => set('topics', v)} />
            </div>
            <div>
              <p className="mb-2 text-[13px] font-medium">Nível de dificuldade</p>
              <LevelPicker value={editing.levels} onChange={(v) => set('levels', v)} />
            </div>
            <Field label="Carga horária (horas)" hint="Impressa no certificado. Libere os certificados em Inscritos e certificados.">
              {(id) => <Input id={id} type="number" min={0.5} step={0.5} value={editing.workloadHours ?? ''} onChange={(x) => set('workloadHours', x.target.value ? Number(x.target.value) : undefined)} className="w-32" />}
            </Field>
            <div>
              <p className="mb-2 text-[13px] font-medium">Tags</p>
              <TagInput value={editing.tags} onChange={(v) => set('tags', v)} />
            </div>
            <Can perm="events:manage">
              <Field label="Status manual" hint="“Automático” calcula a partir de datas, vagas e prazo.">
                {(id) => (
                  <Select id={id} value={editing.statusOverride ?? ''} onChange={(x) => set('statusOverride', (x.target.value || undefined) as EventStatus | undefined)}>
                    <option value="">Automático</option>
                    <option value="open">Inscrições abertas</option>
                    <option value="closed">Inscrições encerradas</option>
                    <option value="full">Evento lotado</option>
                  </Select>
                )}
              </Field>
            </Can>
          </div>
        )}
      </Modal>
      <ProfileEditor
        open={newProfileFor !== null}
        onClose={() => setNewProfileFor(null)}
        onSaved={(p) => {
          if (!editing) return;
          const sp = { profileId: p.id, name: p.name, role: p.role, affiliation: p.affiliation, hue: p.hue };
          // -1: add a new speaker row with the profile just created
          if (newProfileFor === -1 || newProfileFor === null) set('speakers', [...editing.speakers, { id: uid('sp'), ...sp }]);
          else setSpeaker(newProfileFor, sp);
        }}
      />
    </>
  );
}
