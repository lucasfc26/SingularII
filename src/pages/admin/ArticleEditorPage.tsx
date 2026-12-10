import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import type { Article } from '@/types';
import { articlesService } from '@/services';
import { useQuery } from '@/hooks/useQuery';
import { useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { NoPermission } from '@/components/admin/AdminUI';
import { ArticleEditor, blankArticle, type ArticleHandoff } from '@/components/admin/ArticleEditor';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { Button } from '@/components/ui/Button';

/** Full-page editor of an article; also receives drafts expanded from the side panel. */
export default function ArticleEditorPage() {
  const { id } = useParams();
  const isNew = !id;
  const { can } = useAuth();
  const navigate = useNavigate();
  const handoff = (useLocation().state as { handoff?: ArticleHandoff } | null)?.handoff;
  // a draft brought from the side panel wins over what is saved
  const fromPanel = handoff && (isNew ? handoff.isNew : handoff.draft.id === id) ? handoff : undefined;
  const [blank] = useState(() => blankArticle());
  useDocumentTitle(isNew ? 'Novo artigo' : 'Editar artigo');

  const loaded = useQuery(() => (id && !fromPanel ? articlesService.get(id) : Promise.resolve(null)), [id, !!fromPanel]);

  if (!can(isNew ? 'content:create' : 'content:edit')) return <NoPermission what={isNew ? 'criar artigos' : 'editar artigos'} />;
  if (loaded.error) return <EmptyState title="Artigo não encontrado" action={<Button to="/admin/artigos">Voltar aos artigos</Button>} />;

  const initial: Article | null | undefined = fromPanel?.draft ?? (isNew ? blank : loaded.data);
  if (!initial || loaded.loading) return <div className="space-y-4"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-96" /></div>;

  return (
    <ArticleEditor
      key={id ?? 'new'}
      mode="page"
      initial={initial}
      isNew={isNew}
      startTouched={fromPanel?.touched}
      startDirty={fromPanel?.dirty}
      startPublishMode={fromPanel?.publishMode}
      onClose={() => navigate('/admin/artigos')}
      // continue on the edit address with what was saved; also drops the panel
      // draft from history, so reloading never brings back an older version
      onSaved={(a) => navigate(`/admin/artigos/${a.id}/editar`, { replace: true })}
    />
  );
}
