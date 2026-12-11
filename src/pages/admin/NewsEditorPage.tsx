import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import type { NewsItem } from '@/types';
import { newsService } from '@/services';
import { useQuery } from '@/hooks/useQuery';
import { useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { NoPermission } from '@/components/admin/AdminUI';
import { blankNews, NewsEditor, type NewsHandoff } from '@/components/admin/NewsEditor';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { Button } from '@/components/ui/Button';

/** Full-page editor of a news item; also receives drafts expanded from the side panel. */
export default function NewsEditorPage() {
  const { id } = useParams();
  const isNew = !id;
  const { can } = useAuth();
  const navigate = useNavigate();
  const handoff = (useLocation().state as { handoff?: NewsHandoff } | null)?.handoff;
  // a draft brought from the side panel wins over what is saved
  const fromPanel = handoff && (isNew ? handoff.isNew : handoff.draft.id === id) ? handoff : undefined;
  const [blank] = useState(blankNews);
  useDocumentTitle(isNew ? 'Nova notícia' : 'Editar notícia');

  const loaded = useQuery(() => (id && !fromPanel ? newsService.get(id) : Promise.resolve(null)), [id, !!fromPanel]);

  if (!can(isNew ? 'content:create' : 'content:edit')) return <NoPermission what={isNew ? 'criar notícias' : 'editar notícias'} />;
  if (loaded.error) return <EmptyState title="Notícia não encontrada" action={<Button to="/admin/noticias">Voltar às notícias</Button>} />;

  const initial: NewsItem | null | undefined = fromPanel?.draft ?? (isNew ? blank : loaded.data);
  if (!initial || loaded.loading) return <div className="space-y-4"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-96" /></div>;

  return (
    <NewsEditor
      key={id ?? 'new'}
      mode="page"
      initial={initial}
      isNew={isNew}
      startTouched={fromPanel?.touched}
      startDirty={fromPanel?.dirty}
      onClose={() => navigate('/admin/noticias')}
      // continue on the edit address with what was saved; also drops the panel
      // draft from history, so reloading never brings back an older version
      onSaved={(n) => navigate(`/admin/noticias/${n.id}/editar`, { replace: true })}
    />
  );
}
