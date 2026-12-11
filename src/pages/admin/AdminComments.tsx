import { useState } from 'react';
import { Eye, EyeOff, ExternalLink, Search, Trash2 } from 'lucide-react';
import type { StoredComment } from '@/types';
import { commentsService } from '@/services/platform';
import { useQuery } from '@/hooks/useQuery';
import { useDebounced, useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useToast } from '@/contexts/ToastContext';
import { useSiteSettings } from '@/contexts/SettingsContext';
import { AdminPageHeader, IconAction, NoPermission, Table, Td, Th } from '@/components/admin/AdminUI';
import { Badge } from '@/components/ui/Badge';
import { Input, Select } from '@/components/ui/Form';
import { Avatar } from '@/components/ui/Misc';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { formatDate, relativeTime } from '@/utils/format';

const KIND = { article: 'Artigo', news: 'Notícia', event: 'Evento', live: 'Chat ao vivo' } as const;
const LINK = { article: '/artigos/', news: '/noticias/', event: '/eventos/', live: '/ao-vivo/' } as const;

/** Moderation of comments on articles, news and events. */
export default function AdminComments() {
  useDocumentTitle('Comentários');
  const { can } = useAuth();
  const { settings } = useSiteSettings();
  const confirm = useConfirm();
  const toast = useToast();
  const [status, setStatus] = useState<'all' | 'visible' | 'hidden'>('all');
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 300);
  const { data, loading, refetch } = useQuery(() => commentsService.moderation({ status, q: dq }), [status, dq], ['comments']);

  if (!can('comments:moderate')) return <NoPermission what="moderar comentários" />;

  const toggle = async (c: StoredComment) => {
    try {
      await commentsService.setStatus(c.id, c.status === 'visible' ? 'hidden' : 'visible');
      toast({ title: c.status === 'visible' ? 'Comentário ocultado' : 'Comentário visível novamente', variant: 'info' });
      refetch();
    } catch (e) {
      toast({ title: 'Não foi possível alterar', description: (e as Error).message, variant: 'error' });
    }
  };
  const remove = async (c: StoredComment) => {
    if (!(await confirm({ title: 'Excluir comentário?', description: 'Ele some do site e não pode ser recuperado. Para apenas esconder, use "Ocultar".', confirmLabel: 'Excluir' }))) return;
    try {
      await commentsService.remove(c.id);
      toast({ title: 'Comentário excluído', variant: 'info' });
      refetch();
    } catch (e) {
      toast({ title: 'Não foi possível excluir', description: (e as Error).message, variant: 'error' });
    }
  };

  return (
    <>
      <AdminPageHeader
        title="Comentários"
        description={settings.commentsEnabled ? 'Comentários de artigos, notícias e eventos. Ocultar tira do site sem apagar.' : 'Os comentários estão desligados em Configurações: o público não pode comentar agora.'}
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-[320px_200px]">
        <Input leading={<Search className="size-4" />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar no texto" aria-label="Buscar comentários" />
        <Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Filtrar por situação">
          <option value="all">Todos</option>
          <option value="visible">Visíveis</option>
          <option value="hidden">Ocultos</option>
        </Select>
      </div>
      {loading || !data ? <Skeleton className="h-80" /> : data.length === 0 ? <EmptyState title="Nenhum comentário" description="Os comentários aparecem aqui assim que forem publicados." /> : (
        <Table>
          <thead><tr><Th>Comentário</Th><Th>Em</Th><Th>Quando</Th><Th>Situação</Th><Th /></tr></thead>
          <tbody>
            {data.map((c) => (
              <tr key={c.id}>
                <Td className="max-w-md">
                  <div className="flex gap-3">
                    <Avatar name={c.user?.name ?? '?'} hue={c.user?.hue ?? '#6C8CFF'} src={c.user?.avatar} size={30} />
                    <div className="min-w-0">
                      <p className="text-xs text-muted">{c.user?.name}{c.user?.email && ` · ${c.user.email}`}</p>
                      <p className="mt-0.5 line-clamp-3 text-[13px] whitespace-pre-line [overflow-wrap:anywhere]">{c.body}</p>
                    </div>
                  </div>
                </Td>
                <Td className="text-[13px]"><span className="font-mono text-[10px] text-muted uppercase">{KIND[c.targetType]}</span><br />{c.target?.title ?? <span className="text-muted">removido</span>}</Td>
                <Td className="font-mono text-xs text-muted" title={formatDate(c.createdAt)}>{relativeTime(c.createdAt)}</Td>
                <Td>{c.status === 'visible' ? <Badge tone="success" dot>Visível</Badge> : <Badge tone="warning" dot>Oculto</Badge>}</Td>
                <Td>
                  <div className="flex justify-end gap-1">
                    {c.target && <IconAction label="Ver no site" onClick={() => window.open(`${LINK[c.targetType]}${c.target!.slug}`, '_blank')}><ExternalLink className="size-4" /></IconAction>}
                    <IconAction label={c.status === 'visible' ? 'Ocultar' : 'Mostrar'} onClick={() => toggle(c)}>{c.status === 'visible' ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</IconAction>
                    <IconAction label="Excluir" danger onClick={() => remove(c)}><Trash2 className="size-4" /></IconAction>
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
