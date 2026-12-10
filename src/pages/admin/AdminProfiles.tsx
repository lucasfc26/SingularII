import { useMemo, useState } from 'react';
import { ExternalLink, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { Author } from '@/types';
import { db, profilesService } from '@/services';
import { canManageItem } from '@/services/session';
import { useProfiles } from '@/hooks/useTaxonomy';
import { useQuery } from '@/hooks/useQuery';
import { useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useToast } from '@/contexts/ToastContext';
import { AdminPageHeader, IconAction, NoPermission, Table, Td, Th } from '@/components/admin/AdminUI';
import { ProfileEditor } from '@/components/admin/ProfileEditor';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Form';
import { Avatar } from '@/components/ui/Misc';
import { EmptyState, Skeleton } from '@/components/ui/States';

/** Public profiles of authors (articles/news) and speakers (events). */
export default function AdminProfiles() {
  useDocumentTitle('Autores e palestrantes');
  const { can, user, role } = useAuth();
  const confirm = useConfirm();
  const toast = useToast();
  const { profiles, loading } = useProfiles();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Author | null | undefined>(undefined);
  // how many articles/news/talks each profile has
  const usage = useQuery(async () => {
    const [a, n, e] = await Promise.all([db.articles.list(), db.news.list(), db.events.list()]);
    const count = new Map<string, { texts: number; talks: number }>();
    const bump = (id: string, k: 'texts' | 'talks') => count.set(id, { texts: 0, talks: 0, ...count.get(id), [k]: (count.get(id)?.[k] ?? 0) + 1 });
    a.forEach((x) => bump(x.authorId, 'texts'));
    n.forEach((x) => bump(x.authorId, 'texts'));
    e.forEach((x) => x.speakers.forEach((s) => s.profileId && bump(s.profileId, 'talks')));
    return count;
  }, [], ['articles', 'news', 'events']);

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? profiles.filter((p) => [p.name, p.role, p.affiliation].some((x) => x?.toLowerCase().includes(t))) : profiles;
  }, [profiles, q]);

  if (!can('content:edit')) return <NoPermission what="gerenciar autores e palestrantes" />;
  const canEdit = (p: Author) => canManageItem(p, user?.id, role ?? null);

  const remove = async (p: Author) => {
    if (!(await confirm({ title: `Excluir o perfil de ${p.name}?`, description: 'A página pública deixa de existir. Perfis em uso não podem ser excluídos.', confirmLabel: 'Excluir' }))) return;
    try {
      await profilesService.remove(p.id);
      toast({ title: 'Perfil excluído', variant: 'info' });
    } catch (e) {
      toast({ title: 'Não foi possível excluir', description: (e as Error).message, variant: 'error' });
    }
  };

  return (
    <>
      <AdminPageHeader
        title="Autores e palestrantes"
        description="Cada autor de artigo/notícia e cada palestrante de evento tem um perfil público com foto, biografia e links."
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setEditing(null)}>Novo perfil</Button>}
      />
      <div className="mb-4 max-w-sm"><Input leading={<Search className="size-4" />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome, função ou instituição" aria-label="Buscar perfis" /></div>
      {loading ? <Skeleton className="h-96" /> : list.length === 0 ? <EmptyState title="Nenhum perfil encontrado" /> : (
        <Table>
          <thead><tr><Th>Pessoa</Th><Th>Instituição</Th><Th>Publicações</Th><Th>Palestras</Th><Th /></tr></thead>
          <tbody>
            {list.map((p) => {
              const u = usage.data?.get(p.id);
              return (
                <tr key={p.id}>
                  <Td><div className="flex items-center gap-3"><Avatar name={p.name} hue={p.hue} src={p.avatar} size={36} /><div><p className="font-medium">{p.name}</p><p className="text-xs text-muted">{p.role || '—'}</p></div></div></Td>
                  <Td className="text-[13px]">{p.affiliation || '—'}</Td>
                  <Td className="font-mono text-xs">{u?.texts ?? 0}</Td>
                  <Td className="font-mono text-xs">{u?.talks ?? 0}</Td>
                  <Td>
                    <div className="flex justify-end gap-1">
                      <IconAction label="Ver página pública" onClick={() => window.open(`/perfis/${p.slug}`, '_blank')}><ExternalLink className="size-4" /></IconAction>
                      <IconAction label={`Editar ${p.name}`} disabled={!canEdit(p)} onClick={() => setEditing(p)}><Pencil className="size-4" /></IconAction>
                      <IconAction label={`Excluir ${p.name}`} danger disabled={!canEdit(p)} onClick={() => remove(p)}><Trash2 className="size-4" /></IconAction>
                    </div>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
      <ProfileEditor open={editing !== undefined} profile={editing} onClose={() => setEditing(undefined)} />
    </>
  );
}
