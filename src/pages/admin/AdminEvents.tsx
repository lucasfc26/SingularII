import { useState } from 'react';
import { Award, Copy, Download, ExternalLink, MonitorPlay, Pencil, Plus, Search, Trash2, UserCheck, Users } from 'lucide-react';
import type { Certificate, EventItem, EventStatus, Registration } from '@/types';
import { certificatesService, eventsService, eventStatus } from '@/services';
import { CertificatesPanel } from '@/components/admin/CertificatesPanel';
import { LiveAttendanceList } from '@/components/content/LiveAttendance';
import { isAdminRole } from '@/utils/permissions';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@/hooks/useQuery';
import { useDebounced, useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useToast } from '@/contexts/ToastContext';
import { AdminPageHeader, IconAction, NoPermission, RowActions, Table, Td, Th } from '@/components/admin/AdminUI';
import { blankEvent, EventEditor, eventEditorPath, type EventHandoff } from '@/components/admin/EventEditor';
import { CapacityBar, EVENT_TYPE_LABEL, EventStatusBadge, MODALITY_LABEL, STATUS_META } from '@/components/content/Cards';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Form';
import { Avatar } from '@/components/ui/Misc';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { downloadFile, toCSV } from '@/utils/files';
import { formatDate, formatTime } from '@/utils/format';
import { duplicateEvent } from '@/utils/duplicate';

/** One opening of the side panel; `key` remounts the form with a fresh draft. */
interface Session { key: number; initial: EventItem; isNew: boolean; copiedFrom: string | null }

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
      {event && (event.streamUrl || event.streamPrivate) && (
        <details className="panel mb-5 p-4">
          <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold"><MonitorPlay className="size-4 text-accent" /> Participação online (Ao Vivo)</summary>
          <div className="mt-4"><LiveAttendanceList eventId={event.id} eventSlug={event.slug} /></div>
        </details>
      )}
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
  useDocumentTitle('Gerenciar eventos');
  const { can, user, role } = useAuth();
  const mine = isAdminRole(role) ? undefined : user?.id;
  const confirm = useConfirm();
  const toast = useToast();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [statusF, setStatusF] = useState<EventStatus | 'all'>('all');
  const dq = useDebounced(q);
  const { data, loading } = useQuery(() => eventsService.list({ q: dq, status: statusF, when: 'all', createdById: mine }), [dq, statusF, mine], ['events']);
  const [session, setSession] = useState<Session | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [attendees, setAttendees] = useState<EventItem | null>(null);

  if (!can('events:manage')) return <NoPermission what="gerenciar eventos" />;

  const start = (initial: EventItem, isNew: boolean, copiedFrom: string | null = null) => {
    setSession((prev) => ({ key: (prev?.key ?? 0) + 1, initial, isNew, copiedFrom }));
    setDrawerOpen(true);
  };
  const open = (e?: EventItem) => start(e ? structuredClone(e) : blankEvent(), !e);
  /** Opens the editor with a copy of the content (no participants); nothing is saved until "Salvar". */
  const duplicate = (e: EventItem) => start(duplicateEvent(e), true, e.title);
  const close = () => setDrawerOpen(false);
  const expand = (h: EventHandoff) => navigate(eventEditorPath(h), { state: { handoff: h } });

  const remove = async (e: EventItem) => {
    if (!(await confirm({ title: 'Excluir evento?', description: `“${e.title}” e suas ${e.registeredCount} inscrições deixarão de aparecer no site.`, confirmLabel: 'Excluir evento' }))) return;
    try {
      await eventsService.remove(e.id);
      toast({ title: 'Evento excluído', variant: 'info' });
    } catch (err) {
      toast({ title: 'Não foi possível excluir', description: (err as Error).message, variant: 'error' });
    }
  };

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

      {session && (
        <EventEditor key={session.key} mode="drawer" open={drawerOpen} initial={session.initial} isNew={session.isNew} copiedFrom={session.copiedFrom} onClose={close} onSaved={close} onExpand={expand} />
      )}
    </>
  );
}
