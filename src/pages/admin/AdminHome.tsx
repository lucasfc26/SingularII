import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, GalleryHorizontal, Plus, Save, Search, X } from 'lucide-react';
import { articlesService } from '@/services';
import { useQuery } from '@/hooks/useQuery';
import { useDebounced, useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { AdminPageHeader, NoPermission, StatusBadge } from '@/components/admin/AdminUI';
import { LevelBadges } from '@/components/content/LevelBadges';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Form';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { formatDate } from '@/utils/format';

/** Admin chooses which articles appear in the home carousel, and in what order. */
export default function AdminHome() {
  useDocumentTitle('Página inicial');
  const { can } = useAuth();
  const toast = useToast();
  const all = useQuery(() => articlesService.list({ status: 'all', pageSize: 500 }), [], ['articles']);
  const current = useQuery(() => articlesService.carousel(), [], ['articles']);
  const [ids, setIds] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (all.data) setIds(all.data.items.filter((a) => a.featured).sort((a, b) => (a.featuredOrder ?? 1e9) - (b.featuredOrder ?? 1e9)).map((a) => a.id));
  }, [all.data]);

  const byId = useMemo(() => new Map((all.data?.items ?? []).map((a) => [a.id, a])), [all.data]);
  const dirty = useMemo(() => {
    const orig = (all.data?.items ?? []).filter((a) => a.featured).sort((a, b) => (a.featuredOrder ?? 1e9) - (b.featuredOrder ?? 1e9)).map((a) => a.id);
    return orig.join() !== ids.join();
  }, [all.data, ids]);

  if (!can('home:manage')) return <NoPermission what="definir o carrossel da página inicial" />;

  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    const next = [...ids];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setIds(next);
  };
  const save = async () => {
    setSaving(true);
    try {
      await articlesService.setCarousel(ids);
      toast({ title: 'Carrossel atualizado', description: `${ids.length} artigo(s) na página inicial.` });
    } catch (e) {
      toast({ title: 'Não foi possível salvar', description: (e as Error).message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const candidates = (all.data?.items ?? []).filter((a) => !ids.includes(a.id) && (!dq || a.title.toLowerCase().includes(dq.toLowerCase())));
  const liveCount = current.data?.length ?? 0;

  return (
    <>
      <AdminPageHeader
        title="Página inicial"
        description="Escolha e ordene os artigos do carrossel “Em destaque”. Rascunhos selecionados só aparecem quando forem publicados."
        actions={<Button icon={<Save className="size-4" />} disabled={!dirty} loading={saving} onClick={save}>Salvar carrossel</Button>}
      />
      {all.loading && !all.data ? <Skeleton className="h-96" /> : (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="panel p-4" aria-labelledby="sel-title">
            <h2 id="sel-title" className="mb-1 flex items-center gap-2 text-sm font-semibold"><GalleryHorizontal className="size-4 text-accent" /> No carrossel ({ids.length})</h2>
            <p className="mb-4 text-xs text-muted">{liveCount} visível(is) agora no site. A ordem abaixo é a ordem dos slides; as setas voltam ao primeiro depois do último.</p>
            {ids.length === 0 ? <EmptyState title="Carrossel vazio" description="Adicione artigos da lista ao lado." /> : (
              <ol className="space-y-2">
                {ids.map((id, i) => {
                  const a = byId.get(id);
                  if (!a) return null;
                  return (
                    <li key={id} className="flex items-center gap-3 rounded-xl border border-line p-2">
                      <span className="w-6 text-center font-mono text-xs text-muted">{i + 1}</span>
                      <img src={a.cover} alt="" className="size-12 shrink-0 rounded-md object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-1 text-sm font-medium">{a.title}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5"><StatusBadge status={a.status} /><LevelBadges ids={a.levels} /></div>
                      </div>
                      <div className="flex">
                        <button onClick={() => move(i, -1)} disabled={i === 0} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-fg/5 disabled:opacity-30" aria-label="Mover para cima"><ArrowUp className="size-4" /></button>
                        <button onClick={() => move(i, 1)} disabled={i === ids.length - 1} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-fg/5 disabled:opacity-30" aria-label="Mover para baixo"><ArrowDown className="size-4" /></button>
                        <button onClick={() => setIds(ids.filter((x) => x !== id))} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-fg/5 hover:text-danger" aria-label="Remover do carrossel"><X className="size-4" /></button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
          <section className="panel p-4" aria-labelledby="add-title">
            <h2 id="add-title" className="mb-3 text-sm font-semibold">Adicionar artigos</h2>
            <Input leading={<Search className="size-4" />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar artigos" className="mb-3" aria-label="Buscar artigos" />
            <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto">
              {candidates.map((a) => (
                <li key={a.id} className="flex items-center gap-3 py-2">
                  <img src={a.cover} alt="" className="size-10 shrink-0 rounded-md object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-sm">{a.title}</p>
                    <p className="font-mono text-[11px] text-muted">{formatDate(a.publishedAt)} · {a.status === 'published' ? 'publicado' : a.status === 'scheduled' ? 'agendado' : 'rascunho'}</p>
                  </div>
                  <Button size="sm" variant="secondary" icon={<Plus className="size-3.5" />} onClick={() => setIds([...ids, a.id])}>Adicionar</Button>
                </li>
              ))}
              {candidates.length === 0 && <li className="py-6 text-center text-sm text-muted">Nenhum artigo disponível.</li>}
            </ul>
          </section>
        </div>
      )}
    </>
  );
}
