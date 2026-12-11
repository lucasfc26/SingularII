import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, ExternalLink, Pencil, Plus, Search, Star, Trash2 } from 'lucide-react';
import type { Article, PublishStatus } from '@/types';
import { articlesService } from '@/services';
import { useQuery } from '@/hooks/useQuery';
import { useDebounced, useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useToast } from '@/contexts/ToastContext';
import { getCategory } from '@/data/taxonomy';
import { useProfiles } from '@/hooks/useTaxonomy';
import { AdminPageHeader, Can, IconAction, RowActions, StatusBadge, Table, Td, Th } from '@/components/admin/AdminUI';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Form';
import { Segmented } from '@/components/ui/Misc';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { formatCompact, formatDate } from '@/utils/format';
import { isAdminRole } from '@/utils/permissions';
import { LevelBadges } from '@/components/content/LevelBadges';
import { duplicateArticle } from '@/utils/duplicate';
import { ArticleEditor, articleEditorPath, blankArticle, type ArticleHandoff } from '@/components/admin/ArticleEditor';

/** One opening of the side panel; `key` remounts the form with a fresh draft. */
interface Session { key: number; initial: Article; isNew: boolean }

export default function AdminArticles() {
  const { getProfile } = useProfiles();
  useDocumentTitle('Gerenciar artigos');
  const { can, user, role } = useAuth();
  // editors/colaboradores only see (and manage) what they created
  const mine = isAdminRole(role) ? undefined : user?.id;
  const confirm = useConfirm();
  const toast = useToast();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<PublishStatus | 'all'>('all');
  const [sort, setSort] = useState<'recent' | 'popular'>('recent');
  const dq = useDebounced(q);
  const { data, loading, error, refetch } = useQuery(() => articlesService.list({ q: dq, status, sort, pageSize: 100, createdById: mine }), [dq, status, sort, mine], ['articles']);
  const counts = useQuery(() => articlesService.list({ status: 'all', pageSize: 999, createdById: mine }), [mine], ['articles']);
  const c = (s: PublishStatus) => counts.data?.items.filter((a) => a.status === s).length ?? 0;

  const [session, setSession] = useState<Session | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const open = (a?: Article) => {
    setSession((prev) => ({ key: (prev?.key ?? 0) + 1, initial: a ? structuredClone(a) : blankArticle(), isNew: !a }));
    setDrawerOpen(true);
  };
  const close = () => setDrawerOpen(false);
  const expand = (h: ArticleHandoff) => navigate(articleEditorPath(h), { state: { handoff: h } });

  const remove = async (a: Article) => {
    if (!(await confirm({ title: 'Excluir artigo?', description: `“${a.title}” será removido permanentemente.`, confirmLabel: 'Excluir' }))) return;
    try {
      await articlesService.remove(a.id);
      toast({ title: 'Artigo excluído', variant: 'info' });
    } catch (e) {
      toast({ title: 'Não foi possível excluir', description: (e as Error).message, variant: 'error' });
    }
  };
  const duplicate = async (a: Article) => {
    try {
      await articlesService.create(duplicateArticle(a));
      toast({ title: 'Cópia criada como rascunho', description: 'Só o conteúdo foi copiado; visualizações e comentários ficam no original.' });
    } catch (e) {
      toast({ title: 'Não foi possível duplicar', description: (e as Error).message, variant: 'error' });
    }
  };
  const toggleFeatured = async (a: Article) => {
    await articlesService.update(a.id, { featured: !a.featured, featuredOrder: a.featured ? undefined : 999 });
    toast({ title: a.featured ? 'Removido do carrossel' : 'Adicionado ao carrossel', description: 'Ordene em Painel → Página inicial.' });
  };

  return (
    <>
      <AdminPageHeader title="Artigos" description={mine ? 'Seus artigos: rascunhos, agendamentos e publicações.' : 'Revista científica: rascunhos, agendamentos e publicações.'} actions={<Can perm="content:create"><Button onClick={() => open()} icon={<Plus className="size-4" />}>Novo artigo</Button></Can>} />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Segmented layoutId="adm-art" value={status} onChange={setStatus} options={[
          { value: 'all', label: 'Todos', count: counts.data?.total },
          { value: 'published', label: 'Publicados', count: c('published') },
          { value: 'scheduled', label: 'Agendados', count: c('scheduled') },
          { value: 'draft', label: 'Rascunhos', count: c('draft') },
        ]} className="w-fit" />
        <div className="grid gap-2 sm:grid-cols-[280px_160px]">
          <Input leading={<Search className="size-4" />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar artigos" aria-label="Buscar artigos" />
          <Select value={sort} onChange={(e) => setSort(e.target.value as 'recent' | 'popular')} aria-label="Ordenar"><option value="recent">Mais recentes</option><option value="popular">Mais vistos</option></Select>
        </div>
      </div>
      {error ? <ErrorState onRetry={refetch} /> : loading || !data ? (
        <div className="space-y-2">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-14" />)}</div>
      ) : data.items.length === 0 ? (
        <EmptyState title="Nenhum artigo" description="Ajuste os filtros ou crie o primeiro artigo." action={<Can perm="content:create"><Button onClick={() => open()}>Criar artigo</Button></Can>} />
      ) : (
        <Table>
          <thead><tr><Th>Artigo</Th><Th>Status</Th><Th>Autor</Th><Th>Data</Th><Th className="text-right">Views</Th><Th /></tr></thead>
          <tbody>
            {data.items.map((a) => (
              <tr key={a.id} className="transition hover:bg-fg/[0.02]">
                <Td>
                  <div className="flex items-center gap-3">
                    <img src={a.cover} alt="" className="size-11 shrink-0 rounded-md object-cover" loading="lazy" />
                    <div className="min-w-0">
                      <button onClick={() => open(a)} className="line-clamp-1 text-left font-medium hover:text-primary">{a.title}</button>
                      <p className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-muted">{getCategory(a.categoryId)?.name} {a.featured && <span className="text-accent">· carrossel</span>} <LevelBadges ids={a.levels} /></p>
                    </div>
                  </div>
                </Td>
                <Td><StatusBadge status={a.status} /></Td>
                <Td className="text-[13px] whitespace-nowrap">{getProfile(a.authorId).name}</Td>
                <Td className="font-mono text-xs whitespace-nowrap text-muted">{formatDate(a.status === 'scheduled' ? a.scheduledFor ?? a.publishedAt : a.publishedAt)}</Td>
                <Td className="text-right font-mono text-xs">{formatCompact(a.views)}</Td>
                <Td>
                  <RowActions>
                    <IconAction label={a.featured ? 'Remover do carrossel' : 'Adicionar ao carrossel'} onClick={() => toggleFeatured(a)} disabled={!can('home:manage')}><Star className={a.featured ? 'size-4 fill-accent text-accent' : 'size-4'} /></IconAction>
                    <IconAction label="Ver no site" onClick={() => window.open(`/artigos/${a.slug}`, '_blank')}><ExternalLink className="size-4" /></IconAction>
                    <IconAction label="Duplicar" onClick={() => duplicate(a)} disabled={!can('content:create')}><Copy className="size-4" /></IconAction>
                    <IconAction label="Editar" onClick={() => open(a)} disabled={!can('content:edit')}><Pencil className="size-4" /></IconAction>
                    <IconAction label="Excluir" danger onClick={() => remove(a)} disabled={!can('content:delete')}><Trash2 className="size-4" /></IconAction>
                  </RowActions>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      {session && (
        <ArticleEditor key={session.key} mode="drawer" open={drawerOpen} initial={session.initial} isNew={session.isNew} onClose={close} onSaved={close} onExpand={expand} />
      )}
    </>
  );
}
