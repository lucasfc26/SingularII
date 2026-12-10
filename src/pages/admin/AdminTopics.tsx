import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, LayoutGrid, Pencil, Plus, Save, Search, Trash2, TriangleAlert, Undo2 } from 'lucide-react';
import type { Topic, TopicColSpan, TopicVisualKind } from '@/types';
import { articlesService, eventsService, newsService, topicsService } from '@/services';
import { useQuery } from '@/hooks/useQuery';
import { useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useToast } from '@/contexts/ToastContext';
import { topics as defaultTopics } from '@/data/taxonomy';
import { AdminPageHeader, NoPermission } from '@/components/admin/AdminUI';
import { CoverField } from '@/components/admin/Fields';
import { TopicCard, TopicVisual } from '@/components/cosmic/TopicVisual';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Checkbox, Field, Input, Select, Switch, Textarea } from '@/components/ui/Form';
import { Segmented } from '@/components/ui/Misc';
import { EmptyState, Skeleton } from '@/components/ui/States';
import { applyPreset, layoutOf, placeTopics, ROW_PRESETS, sortTopics, WIDTH_OPTIONS } from '@/utils/topicLayout';
import { slugify, uid } from '@/utils/format';
import { cn } from '@/utils/cn';

const VISUALS: { value: TopicVisualKind; label: string }[] = [
  { value: 'blackhole', label: 'Buraco negro' },
  { value: 'spacetime', label: 'Espaço-tempo' },
  { value: 'wave', label: 'Ondas quânticas' },
  { value: 'star', label: 'Estrela' },
  { value: 'cosmos', label: 'Expansão cósmica' },
  { value: 'telescope', label: 'Espelho de telescópio' },
  { value: 'particles', label: 'Partículas' },
  { value: 'pendulum', label: 'Pêndulo' },
  { value: 'darkmatter', label: 'Matéria escura' },
  { value: 'darkenergy', label: 'Energia escura' },
];

/** Banners that ship with the platform (one per default topic). */
const DEFAULT_COVERS = [...new Map(defaultTopics.map((t) => [t.cover, t.name])).entries()].map(([src, name]) => ({ src, name }));

const blank = (position: number): Topic => ({
  id: uid('topic'), slug: '', name: '', tagline: '', description: '', cover: DEFAULT_COVERS[0]!.src, visual: 'cosmos',
  keyFigure: { label: '', value: '' }, layout: { colSpan: 2, rowSpan: 1 }, position, showOnHome: false,
});

type Sel = { articles: string[]; news: string[]; events: string[] };

export default function AdminTopics() {
  useDocumentTitle('Temas');
  const { can } = useAuth();
  const confirm = useConfirm();
  const toast = useToast();
  const { data, loading } = useQuery(() => topicsService.list(), [], ['topics']);
  const [draft, setDraft] = useState<Topic[]>([]);
  const [selected, setSelected] = useState(0);
  const [savingLayout, setSavingLayout] = useState(false);
  const [editing, setEditing] = useState<Topic | null>(null);

  useEffect(() => {
    if (data) setDraft(sortTopics(data));
  }, [data]);

  const dirty = useMemo(() => {
    if (!data) return false;
    const orig = sortTopics(data);
    return draft.some((t, i) => t.id !== orig[i]?.id || JSON.stringify(layoutOf(t)) !== JSON.stringify(layoutOf(orig[i]!)) || !!t.showOnHome !== !!orig[i]!.showOnHome);
  }, [data, draft]);
  const grid = useMemo(() => placeTopics(draft), [draft]);

  if (!can('topics:manage')) return <NoPermission what="gerenciar os temas da exploração temática" />;

  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= draft.length) return;
    const next = [...draft];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setDraft(next);
    setSelected(j);
  };
  const patch = (i: number, p: Partial<Topic>) => setDraft((ts) => ts.map((t, k) => (k === i ? { ...t, ...p } : t)));

  const saveLayout = async () => {
    if (!data) return;
    setSavingLayout(true);
    try {
      const orig = new Map(data.map((t) => [t.id, t]));
      for (const t of draft) {
        const o = orig.get(t.id)!;
        if (JSON.stringify(layoutOf(t)) !== JSON.stringify(layoutOf(o)) || !!t.showOnHome !== !!o.showOnHome) {
          await topicsService.update(t.id, { layout: layoutOf(t), showOnHome: !!t.showOnHome });
        }
      }
      await topicsService.reorder(draft.map((t) => t.id));
      toast({ title: 'Disposição salva', description: 'A página Explorar e a home já usam o novo layout.' });
    } catch (e) {
      toast({ title: 'Não foi possível salvar', description: (e as Error).message, variant: 'error' });
    } finally {
      setSavingLayout(false);
    }
  };

  const remove = async (t: Topic) => {
    if (!(await confirm({ title: 'Excluir tema?', description: `“${t.name}” sai da exploração temática e é desvinculado dos artigos, notícias e eventos. Os conteúdos não são apagados.`, confirmLabel: 'Excluir tema' }))) return;
    try {
      await topicsService.remove(t.id);
      toast({ title: 'Tema excluído', variant: 'info' });
    } catch (e) {
      toast({ title: 'Não foi possível excluir', description: (e as Error).message, variant: 'error' });
    }
  };

  const sel = draft[selected];

  return (
    <>
      <AdminPageHeader
        title="Temas"
        description="Cards da exploração temática: conteúdo, banner, animação e a disposição na grade da página Explorar e da home."
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setEditing(blank(draft.length + 1))}>Novo tema</Button>}
      />

      {loading && !draft.length ? <Skeleton className="h-96" /> : !draft.length ? (
        <EmptyState title="Nenhum tema" description="Crie o primeiro tema da exploração temática." action={<Button onClick={() => setEditing(blank(1))}>Criar tema</Button>} />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          {/* ---------------- list with order / size controls */}
          <section className="panel overflow-hidden" aria-label="Ordem e tamanho dos cards">
            <ul className="divide-y divide-line">
              {draft.map((t, i) => {
                const l = layoutOf(t);
                return (
                  <li key={t.id} className={cn('flex flex-wrap items-center gap-3 px-4 py-3 transition', i === selected && 'bg-fg/[0.04]')} onClick={() => setSelected(i)}>
                    <span className="w-6 font-mono text-xs text-muted tabular-nums">{String(i + 1).padStart(2, '0')}</span>
                    <TopicVisual kind={t.visual} className="size-9 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{t.name}</p>
                      <p className="truncate font-mono text-[11px] text-muted">/categorias/{t.slug}</p>
                    </div>
                    <Select aria-label={`Largura de ${t.name}`} value={l.colSpan} onChange={(e) => patch(i, { layout: { ...l, colSpan: Number(e.target.value) as TopicColSpan } })} className="h-8 w-36 text-xs">
                      {WIDTH_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </Select>
                    <Select aria-label={`Altura de ${t.name}`} value={l.rowSpan} onChange={(e) => patch(i, { layout: { ...l, rowSpan: Number(e.target.value) as 1 | 2 } })} className="h-8 w-28 text-xs">
                      <option value={1}>Normal</option>
                      <option value={2}>Alto (2x)</option>
                    </Select>
                    <div className="flex">
                      <button type="button" onClick={(e) => { e.stopPropagation(); patch(i, { showOnHome: !t.showOnHome }); }} className={cn('grid size-8 place-items-center rounded-lg transition hover:bg-fg/[0.06]', t.showOnHome ? 'text-accent' : 'text-muted')} title={t.showOnHome ? 'Aparece na home (clique para ocultar)' : 'Não aparece na home (clique para mostrar)'} aria-pressed={!!t.showOnHome} aria-label="Mostrar na página inicial">
                        {t.showOnHome ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                      </button>
                      <button type="button" onClick={(e) => { e.stopPropagation(); move(i, -1); }} disabled={i === 0} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-fg/[0.06] hover:text-fg disabled:opacity-30" aria-label="Mover para cima"><ArrowUp className="size-4" /></button>
                      <button type="button" onClick={(e) => { e.stopPropagation(); move(i, 1); }} disabled={i === draft.length - 1} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-fg/[0.06] hover:text-fg disabled:opacity-30" aria-label="Mover para baixo"><ArrowDown className="size-4" /></button>
                      <button type="button" onClick={(e) => { e.stopPropagation(); setEditing(structuredClone(data!.find((x) => x.id === t.id) ?? t)); }} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-fg/[0.06] hover:text-fg" aria-label={`Editar ${t.name}`}><Pencil className="size-4" /></button>
                      <button type="button" onClick={(e) => { e.stopPropagation(); remove(t); }} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-fg/[0.06] hover:text-danger" aria-label={`Excluir ${t.name}`}><Trash2 className="size-4" /></button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* ---------------- live preview of the 6-column grid */}
          <section className="space-y-4" aria-label="Pré-visualização da grade">
            <div className="panel space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold"><LayoutGrid className="size-4 text-accent" /> Disposição (desktop)</h2>
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" icon={<Undo2 className="size-4" />} disabled={!dirty} onClick={() => data && setDraft(sortTopics(data))}>Descartar</Button>
                  <Button size="sm" icon={<Save className="size-4" />} disabled={!dirty} loading={savingLayout} onClick={saveLayout}>Salvar disposição</Button>
                </div>
              </div>
              {sel && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-muted">Montar linha a partir de <strong className="text-fg">{sel.name}</strong>:</span>
                  {ROW_PRESETS.map((p) => (
                    <button key={p.id} type="button" onClick={() => setDraft((ts) => applyPreset(ts, selected, p.spans))} disabled={selected + p.spans.length > draft.length} className="flex items-center gap-1.5 rounded-md border border-line px-2 py-1 transition hover:border-line-strong disabled:opacity-40" title={`Aplica ${p.spans.length} card(s) a partir do selecionado`}>
                      <span className="flex gap-0.5" aria-hidden>{p.spans.map((s, k) => <span key={k} className="h-2.5 rounded-[2px] bg-fg/40" style={{ width: s * 4 }} />)}</span>
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-6 gap-1.5" style={{ gridAutoRows: '46px' }}>
                {grid.placed.map(({ topic, row, col, layout }) => {
                  const i = draft.findIndex((t) => t.id === topic.id);
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      onClick={() => setSelected(i)}
                      className={cn('flex min-w-0 flex-col justify-end overflow-hidden rounded-md border bg-[#070912] p-2 text-left text-[11px] leading-tight text-white/85 transition', i === selected ? 'border-accent ring-2 ring-accent/40' : 'border-white/10 hover:border-white/30')}
                      style={{ gridColumn: `${col + 1} / span ${layout.colSpan}`, gridRow: `${row + 1} / span ${layout.rowSpan}`, backgroundImage: `linear-gradient(transparent, #05060Acc), url(${topic.cover})`, backgroundSize: 'cover', backgroundPosition: 'center' }}
                    >
                      <span className="truncate font-medium">{topic.name}</span>
                      {topic.showOnHome && <span className="font-mono text-[9px] text-[#53DDF5]">home</span>}
                    </button>
                  );
                })}
                {grid.holes.map((h) => <span key={`${h.row}-${h.col}`} className="rounded-md border border-dashed border-warning/50 bg-warning/5" style={{ gridColumn: `${h.col + 1} / span 1`, gridRow: `${h.row + 1} / span 1` }} aria-hidden />)}
              </div>
              {grid.holes.length > 0 ? (
                <p className="flex items-start gap-2 text-xs text-warning"><TriangleAlert className="mt-0.5 size-3.5 shrink-0" /> {grid.holes.length} espaço(s) vazio(s) na grade. Ajuste larguras/alturas ou use os modelos de linha acima para alinhar os cards.</p>
              ) : (
                <p className="text-xs text-muted">Grade completa, sem espaços vazios. No celular os cards ficam em uma coluna, todos da mesma altura; no tablet, em duas colunas.</p>
              )}
            </div>
            {sel && (
              <div className="panel p-4">
                <p className="mb-3 text-xs text-muted">Pré-visualização do card selecionado</p>
                <TopicCard topic={sel} linked={false} size={layoutOf(sel).colSpan >= 4 || layoutOf(sel).rowSpan === 2 ? 'large' : 'normal'} className="h-[300px]" />
              </div>
            )}
          </section>
        </div>
      )}

      <TopicEditor topic={editing} isNew={!!editing && !data?.some((t) => t.id === editing.id)} onClose={() => setEditing(null)} />
    </>
  );
}

/* ------------------------------------------------------------------ editor */

function TopicEditor({ topic, isNew, onClose }: { topic: Topic | null; isNew: boolean; onClose: () => void }) {
  const toast = useToast();
  const [t, setT] = useState<Topic | null>(topic);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<'dados' | 'visual' | 'conteudo'>('dados');
  const [sel, setSel] = useState<Sel | null>(null);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<keyof Sel>('articles');

  useEffect(() => {
    setT(topic);
    setTouched(false);
    setTab('dados');
    setSel(null);
    setQ('');
    if (topic && !isNew) topicsService.content(topic.slug).then(setSel);
    else if (topic) setSel({ articles: [], news: [], events: [] });
  }, [topic, isNew]);

  const all = useQuery(
    async () => {
      if (!topic) return null;
      const [a, n, e] = await Promise.all([articlesService.list({ status: 'all', pageSize: 500 }), newsService.list({ status: 'all', pageSize: 500 }), eventsService.list({ when: 'all' })]);
      return { articles: a.items.map((x) => ({ id: x.id, title: x.title })), news: n.items.map((x) => ({ id: x.id, title: x.title })), events: e.map((x) => ({ id: x.id, title: x.title })) };
    },
    [topic?.id],
  );

  if (!t) return <Modal open={false} onClose={onClose}>{null}</Modal>;
  const set = <K extends keyof Topic>(k: K, v: Topic[K]) => setT((x) => (x ? { ...x, [k]: v } : x));
  const slug = t.slug || slugify(t.name);
  const errors = {
    name: !t.name.trim() ? 'Informe o nome do tema.' : undefined,
    slug: !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? 'Use letras minúsculas, números e hífens.' : undefined,
    tagline: !t.tagline.trim() ? 'Escreva uma frase curta.' : undefined,
    cover: !t.cover ? 'Escolha um banner.' : undefined,
  };
  const l = layoutOf(t);

  const save = async () => {
    setTouched(true);
    if (Object.values(errors).some(Boolean)) {
      setTab('dados');
      return toast({ title: 'Revise os campos destacados', variant: 'error' });
    }
    setSaving(true);
    try {
      const payload = { ...t, slug, layout: l };
      if (isNew) await topicsService.create(payload);
      else await topicsService.update(t.id, payload);
      if (sel) await topicsService.setContent(slug, sel);
      toast({ title: isNew ? 'Tema criado' : 'Tema atualizado', description: t.name });
      onClose();
    } catch (e) {
      toast({ title: 'Não foi possível salvar', description: (e as Error).message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const list = (all.data?.[kind] ?? []).filter((x) => !q || x.title.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id: string) => sel && setSel({ ...sel, [kind]: sel[kind].includes(id) ? sel[kind].filter((x) => x !== id) : [...sel[kind], id] });
  const err = (k: keyof typeof errors) => (touched ? errors[k] : undefined);

  return (
    <Modal open={!!topic} onClose={onClose} size="xl" title={isNew ? 'Novo tema' : `Editar tema · ${topic?.name}`} footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={saving} onClick={save}>{isNew ? 'Criar tema' : 'Salvar'}</Button></>}>
      <Segmented layoutId="topic-tab" value={tab} onChange={setTab} className="mb-5 w-fit" options={[
        { value: 'dados', label: 'Dados' },
        { value: 'visual', label: 'Banner e animação' },
        { value: 'conteudo', label: 'Conteúdos', count: sel ? sel.articles.length + sel.news.length + sel.events.length : undefined },
      ]} />

      {tab === 'dados' && (
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Nome" required error={err('name')}>{(id) => <Input id={id} value={t.name} onChange={(e) => set('name', e.target.value)} placeholder="Ex.: Ondas Gravitacionais" />}</Field>
          <Field label="Endereço (slug)" error={err('slug')} hint={`/categorias/${slug || '...'}`}>{(id) => <Input id={id} value={t.slug} placeholder={slugify(t.name)} onChange={(e) => set('slug', slugify(e.target.value))} />}</Field>
          <Field label="Frase curta" required error={err('tagline')} className="md:col-span-2">{(id) => <Input id={id} value={t.tagline} onChange={(e) => set('tagline', e.target.value)} placeholder="Aparece nos cards menores" />}</Field>
          <Field label="Descrição" className="md:col-span-2" hint="Aparece nos cards grandes e no topo da página do tema.">{(id) => <Textarea id={id} value={t.description} onChange={(e) => set('description', e.target.value)} />}</Field>
          <Field label="Número em destaque · rótulo">{(id) => <Input id={id} value={t.keyFigure.label} onChange={(e) => set('keyFigure', { ...t.keyFigure, label: e.target.value })} placeholder="Ex.: Massa do Higgs" />}</Field>
          <Field label="Número em destaque · valor">{(id) => <Input id={id} value={t.keyFigure.value} onChange={(e) => set('keyFigure', { ...t.keyFigure, value: e.target.value })} placeholder="Ex.: 125,1 GeV/c²" />}</Field>
          <Field label="Largura na grade">{(id) => <Select id={id} value={l.colSpan} onChange={(e) => set('layout', { ...l, colSpan: Number(e.target.value) as TopicColSpan })}>{WIDTH_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>}</Field>
          <Field label="Altura">{(id) => <Select id={id} value={l.rowSpan} onChange={(e) => set('layout', { ...l, rowSpan: Number(e.target.value) as 1 | 2 })}><option value={1}>Normal</option><option value={2}>Alto (ocupa 2 linhas)</option></Select>}</Field>
          <div className="md:col-span-2"><Switch checked={!!t.showOnHome} onChange={(v) => set('showOnHome', v)} label="Mostrar na página inicial" description="Entra no bloco “Exploração temática” da home, na mesma ordem e disposição." /></div>
        </div>
      )}

      {tab === 'visual' && (
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="space-y-5">
            <div>
              <p className="mb-2 text-[13px] font-medium">Animação</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {VISUALS.map((v) => (
                  <button key={v.value} type="button" onClick={() => set('visual', v.value)} aria-pressed={t.visual === v.value} className={cn('flex flex-col items-center gap-1 rounded-lg border bg-[#070912] p-2 text-[10px] text-white/70 transition', t.visual === v.value ? 'border-accent ring-2 ring-accent/40' : 'border-white/10 hover:border-white/30')}>
                    <TopicVisual kind={v.value} className="size-14" />
                    {v.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 text-[13px] font-medium">Banner padrão</p>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                {DEFAULT_COVERS.map((c) => (
                  <button key={c.src} type="button" onClick={() => set('cover', c.src)} aria-pressed={t.cover === c.src} title={c.name} className={cn('aspect-[4/3] overflow-hidden rounded-md border transition', t.cover === c.src ? 'border-accent ring-2 ring-accent/40' : 'border-line hover:border-line-strong')}>
                    <img src={c.src} alt={c.name} className="size-full object-cover" loading="lazy" />
                  </button>
                ))}
              </div>
            </div>
            <div className="max-w-sm">
              <p className="mb-2 text-[13px] font-medium">…ou envie um banner novo</p>
              <CoverField value={DEFAULT_COVERS.some((c) => c.src === t.cover) ? '' : t.cover} onChange={(v) => set('cover', v || DEFAULT_COVERS[0]!.src)} invalid={!!err('cover')} />
            </div>
          </div>
          <div>
            <p className="mb-2 text-[13px] font-medium">Pré-visualização</p>
            <TopicCard topic={{ ...t, slug }} linked={false} size={l.colSpan >= 4 || l.rowSpan === 2 ? 'large' : 'normal'} className="h-[320px]" />
          </div>
        </div>
      )}

      {tab === 'conteudo' && (
        <div>
          <p className="mb-4 text-sm text-muted">Marque os artigos, notícias e eventos que pertencem a este tema. Eles aparecem na página do tema.</p>
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <Segmented layoutId="topic-kind" value={kind} onChange={setKind} options={[
              { value: 'articles', label: 'Artigos', count: sel?.articles.length },
              { value: 'news', label: 'Notícias', count: sel?.news.length },
              { value: 'events', label: 'Eventos', count: sel?.events.length },
            ]} className="w-fit" />
            <div className="sm:w-64"><Input leading={<Search className="size-4" />} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar por título" aria-label="Filtrar conteúdos" /></div>
          </div>
          {!sel || all.loading ? <Skeleton className="h-64" /> : (
            <ul className="max-h-[46vh] divide-y divide-line overflow-y-auto rounded-xl border border-line">
              {list.length === 0 && <li className="p-4 text-sm text-muted">Nada encontrado.</li>}
              {list.map((x) => (
                <li key={x.id} className="px-4 py-2.5">
                  <Checkbox checked={sel[kind].includes(x.id)} onChange={() => toggle(x.id)} label={x.title} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Modal>
  );
}
