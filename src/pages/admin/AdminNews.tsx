import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, ExternalLink, Flame, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { NewsItem, PublishStatus } from '@/types';
import { newsService } from '@/services';
import { useQuery } from '@/hooks/useQuery';
import { useDebounced, useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useToast } from '@/contexts/ToastContext';
import { categories, getCategory } from '@/data/taxonomy';
import { isAdminRole } from '@/utils/permissions';
import { AdminPageHeader, Can, IconAction, RowActions, StatusBadge, Table, Td, Th } from '@/components/admin/AdminUI';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Form';
import { blankNews, NewsEditor, newsEditorPath, type NewsHandoff } from '@/components/admin/NewsEditor';
import { Segmented } from '@/components/ui/Misc';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { formatDate } from '@/utils/format';
import { duplicateNews } from '@/utils/duplicate';

/** One opening of the side panel; `key` remounts the form with a fresh draft. */
interface Session { key: number; initial: NewsItem; isNew: boolean }

export default function AdminNews() {
  useDocumentTitle('Gerenciar notícias');
  const { can, user, role } = useAuth();
  const mine = isAdminRole(role) ? undefined : user?.id;
  const confirm = useConfirm();
  const toast = useToast();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [status, setStatus] = useState<PublishStatus | 'all'>('all');
  const dq = useDebounced(q);
  const { data, loading } = useQuery(() => newsService.list({ q: dq, status, categoryId: cat || undefined, pageSize: 200, createdById: mine }), [dq, status, cat, mine], ['news']);

  const [session, setSession] = useState<Session | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const open = (n?: NewsItem) => {
    setSession((prev) => ({ key: (prev?.key ?? 0) + 1, initial: n ? structuredClone(n) : blankNews(), isNew: !n }));
    setDrawerOpen(true);
  };
  const close = () => setDrawerOpen(false);
  const expand = (h: NewsHandoff) => navigate(newsEditorPath(h), { state: { handoff: h } });

  const duplicate = async (n: NewsItem) => {
    try {
      await newsService.create(duplicateNews(n));
      toast({ title: 'Cópia criada como rascunho', description: 'Só o conteúdo foi copiado; visualizações e comentários ficam no original.' });
    } catch (e) {
      toast({ title: 'Não foi possível duplicar', description: (e as Error).message, variant: 'error' });
    }
  };
  const remove = async (n: NewsItem) => {
    if (!(await confirm({ title: 'Excluir notícia?', description: `“${n.title}” será removida.`, confirmLabel: 'Excluir' }))) return;
    try {
      await newsService.remove(n.id);
      toast({ title: 'Notícia excluída', variant: 'info' });
    } catch (e) {
      toast({ title: 'Não foi possível excluir', description: (e as Error).message, variant: 'error' });
    }
  };

  return (
    <>
      <AdminPageHeader title="Notícias" description="Publique, agende e destaque as notícias do portal." actions={<Can perm="content:create"><Button onClick={() => open()} icon={<Plus className="size-4" />}>Nova notícia</Button></Can>} />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Segmented layoutId="adm-news" value={status} onChange={setStatus} options={[{ value: 'all', label: 'Todas' }, { value: 'published', label: 'Publicadas' }, { value: 'scheduled', label: 'Agendadas' }, { value: 'draft', label: 'Rascunhos' }]} className="w-fit" />
        <div className="grid gap-2 sm:grid-cols-[260px_200px]">
          <Input leading={<Search className="size-4" />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar notícias" aria-label="Buscar notícias" />
          <Select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoria"><option value="">Todas as categorias</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        </div>
      </div>

      {loading || !data ? <div className="space-y-2">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-14" />)}</div> : data.items.length === 0 ? (
        <EmptyState title="Nenhuma notícia encontrada" />
      ) : (
        <Table>
          <thead><tr><Th>Notícia</Th><Th>Status</Th><Th>Fonte</Th><Th>Data</Th><Th /></tr></thead>
          <tbody>
            {data.items.map((n) => (
              <tr key={n.id} className="hover:bg-fg/[0.02]">
                <Td>
                  <div className="flex items-center gap-3">
                    <img src={n.cover} alt="" className="size-11 shrink-0 rounded-md object-cover" loading="lazy" />
                    <div className="min-w-0">
                      <button onClick={() => open(n)} className="line-clamp-1 text-left font-medium hover:text-primary">{n.title}</button>
                      <p className="font-mono text-[11px] text-muted">{getCategory(n.categoryId)?.name}{n.highlight && <span className="text-danger"> · importante</span>}</p>
                    </div>
                  </div>
                </Td>
                <Td><StatusBadge status={n.status} /></Td>
                <Td className="text-[13px]">{n.source.name}</Td>
                <Td className="font-mono text-xs whitespace-nowrap text-muted">{formatDate(n.publishedAt)}</Td>
                <Td>
                  <RowActions>
                    <IconAction label={n.highlight ? 'Remover destaque' : 'Destacar'} disabled={!can('content:publish')} onClick={async () => { await newsService.update(n.id, { highlight: !n.highlight }); toast({ title: n.highlight ? 'Destaque removido' : 'Notícia destacada' }); }}><Flame className={n.highlight ? 'size-4 text-danger' : 'size-4'} /></IconAction>
                    <IconAction label="Ver no site" onClick={() => window.open(`/noticias/${n.slug}`, '_blank')}><ExternalLink className="size-4" /></IconAction>
                    <IconAction label="Editar" disabled={!can('content:edit')} onClick={() => open(n)}><Pencil className="size-4" /></IconAction>
                    <IconAction label="Duplicar" disabled={!can('content:create')} onClick={() => duplicate(n)}><Copy className="size-4" /></IconAction>
                    <IconAction label="Excluir" danger disabled={!can('content:delete')} onClick={() => remove(n)}><Trash2 className="size-4" /></IconAction>
                  </RowActions>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      {session && (
        <NewsEditor key={session.key} mode="drawer" open={drawerOpen} initial={session.initial} isNew={session.isNew} onClose={close} onSaved={close} onExpand={expand} />
      )}
    </>
  );
}
