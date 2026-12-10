import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import type { EventItem } from '@/types';
import { eventsService } from '@/services';
import { useQuery } from '@/hooks/useQuery';
import { useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { NoPermission } from '@/components/admin/AdminUI';
import { blankEvent, EventEditor, type EventHandoff } from '@/components/admin/EventEditor';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { Button } from '@/components/ui/Button';

/** Full-page editor of an event; also receives drafts expanded from the side panel. */
export default function EventEditorPage() {
  const { id } = useParams();
  const isNew = !id;
  const { can } = useAuth();
  const navigate = useNavigate();
  const handoff = (useLocation().state as { handoff?: EventHandoff } | null)?.handoff;
  // a draft brought from the side panel wins over what is saved
  const fromPanel = handoff && (isNew ? handoff.isNew : handoff.draft.id === id) ? handoff : undefined;
  const [blank] = useState(blankEvent);
  useDocumentTitle(isNew ? 'Novo evento' : 'Editar evento');

  const loaded = useQuery(() => (id && !fromPanel ? eventsService.get(id) : Promise.resolve(null)), [id, !!fromPanel]);

  if (!can('events:manage')) return <NoPermission what="gerenciar eventos" />;
  if (loaded.error) return <EmptyState title="Evento não encontrado" action={<Button to="/admin/eventos">Voltar aos eventos</Button>} />;

  const initial: EventItem | null | undefined = fromPanel?.draft ?? (isNew ? blank : loaded.data);
  if (!initial || loaded.loading) return <div className="space-y-4"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-96" /></div>;

  return (
    <EventEditor
      key={id ?? 'new'}
      mode="page"
      initial={initial}
      isNew={isNew}
      copiedFrom={fromPanel?.copiedFrom}
      startTouched={fromPanel?.touched}
      startDirty={fromPanel?.dirty}
      onClose={() => navigate('/admin/eventos')}
      // continue on the edit address with what was saved; also drops the panel
      // draft from history, so reloading never brings back an older version
      onSaved={(ev) => navigate(`/admin/eventos/${ev.id}/editar`, { replace: true })}
    />
  );
}
