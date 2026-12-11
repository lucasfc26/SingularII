import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Eye, Plus, Save, Send } from 'lucide-react';
import type { Article, Category } from '@/types';
import { articlesService, categoriesService } from '@/services';
import { useQuery } from '@/hooks/useQuery';
import { useDraft } from '@/hooks/useDraft';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useSiteSettings } from '@/contexts/SettingsContext';
import { useProfiles } from '@/hooks/useTaxonomy';
import { LevelPicker, TopicChips } from './TaxonomyPickers';
import { BlockEditor, createBlock } from './BlockEditor';
import { AttachmentsEditor, CoverField, ReferencesEditor, TagInput } from './Fields';
import { EditorBar, Section } from './AdminUI';
import { BlockRenderer } from '@/components/content/BlockRenderer';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Switch, Textarea } from '@/components/ui/Form';
import { Avatar, Segmented, SmartImage } from '@/components/ui/Misc';
import { formatDateLong, fromLocalInput, readingTimeFromText, slugify, stripHtml, toLocalInput, uid } from '@/utils/format';

export const blankArticle = (authorId = 'a1'): Article => ({
  id: uid('art'), slug: '', title: '', subtitle: '', excerpt: '', cover: '', categoryId: 'cat-astrofisica', topics: [], tags: [],
  authorId, publishedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), readingTime: 1, featured: false, views: 0,
  status: 'draft', content: [createBlock('paragraph')], references: [],
});

const SERIES = [
  { id: 's-estrelas', title: 'Vida e morte das estrelas' },
  { id: 's-quantica', title: 'Fundamentos quânticos' },
];

/** Shared empty list, so memoized fields see the same value between renders. */
const NONE: never[] = [];

type PublishMode = 'now' | 'schedule';

/** What the side panel hands to the full page so nothing typed is lost. */
export interface ArticleHandoff {
  draft: Article;
  isNew: boolean;
  touched: boolean;
  dirty: boolean;
  publishMode: PublishMode;
}

export const articleEditorPath = (h: Pick<ArticleHandoff, 'draft' | 'isNew'>) => (h.isNew ? '/admin/artigos/novo' : `/admin/artigos/${h.draft.id}/editar`);

interface Props {
  initial: Article;
  isNew: boolean;
  startTouched?: boolean;
  startDirty?: boolean;
  startPublishMode?: PublishMode;
  /** drawer: side panel over the list; page: full page with a sticky bar. */
  mode: 'drawer' | 'page';
  /** drawer only */
  open?: boolean;
  onClose: () => void;
  onSaved: (a: Article, wasNew: boolean) => void;
  /** drawer only: move the current draft to its own page. */
  onExpand?: (h: ArticleHandoff) => void;
}

/**
 * Create/edit form of an article. Owns its draft, so typing re-renders only
 * the form, never the list behind it.
 */
export function ArticleEditor({ initial, isNew, startTouched = false, startDirty = false, startPublishMode, mode, open = true, onClose, onSaved, onExpand }: Props) {
  const { settings } = useSiteSettings();
  const { profiles: authors, getProfile } = useProfiles();
  const { can } = useAuth();
  const toast = useToast();
  // field(k) is a stable setter, so the memoized fields below only re-render when their own value changes
  const { draft, setDraft, set, field, dirty, setDirty } = useDraft(initial, startDirty);
  const [touched, setTouched] = useState(startTouched);
  const [saving, setSaving] = useState<null | 'draft' | 'published' | 'scheduled'>(null);
  const [preview, setPreview] = useState(false);
  const [publishMode, setPublishMode] = useState<PublishMode>(startPublishMode ?? (initial.status === 'scheduled' ? 'schedule' : 'now'));
  const [newCat, setNewCat] = useState<string | null>(null);
  const page = mode === 'page';

  const cats = useQuery(() => categoriesService.list(), [], ['categories']);
  const tags = useQuery(() => articlesService.tags(), []);

  useEffect(() => {
    if (!page) return;
    const warn = (e: BeforeUnloadEvent) => dirty && e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [page, dirty]);

  const wordsText = useMemo(() => draft.content.map((b) => ('html' in b ? stripHtml(b.html) : 'text' in b ? b.text : 'items' in b ? b.items.join(' ') : '')).join(' '), [draft.content]);

  const errors = {
    title: !draft.title.trim() ? 'O título é obrigatório.' : undefined,
    excerpt: !draft.excerpt.trim() ? 'Escreva um resumo para os cards.' : undefined,
    cover: !draft.cover ? 'Escolha uma imagem de capa.' : undefined,
  };

  const save = async (status: Article['status']) => {
    setTouched(true);
    if (errors.title || (status !== 'draft' && (errors.excerpt || errors.cover))) {
      toast({ title: 'Revise os campos destacados', description: status === 'draft' ? 'O rascunho precisa de um título.' : 'Para publicar: título, resumo e capa.', variant: 'error' });
      return;
    }
    setSaving(status);
    const payload: Article = {
      ...draft,
      slug: draft.slug || slugify(draft.title),
      status,
      readingTime: readingTimeFromText(wordsText),
      publishedAt: status === 'scheduled' ? draft.scheduledFor ?? new Date().toISOString() : status === 'published' && draft.status !== 'published' ? new Date().toISOString() : draft.publishedAt,
      scheduledFor: status === 'scheduled' ? draft.scheduledFor : undefined,
      updatedAt: new Date().toISOString(),
    };
    try {
      if (isNew) await articlesService.create(payload);
      else await articlesService.update(payload.id, payload);
    } catch (e) {
      setSaving(null);
      return toast({ title: 'Não foi possível salvar', description: (e as Error).message, variant: 'error' });
    }
    setSaving(null);
    setDirty(false);
    setDraft(payload);
    toast({ title: status === 'draft' ? 'Rascunho salvo' : status === 'scheduled' ? 'Publicação agendada' : 'Artigo publicado', description: payload.title });
    onSaved(payload, isNew);
  };

  const createCategory = async () => {
    if (!newCat?.trim()) return;
    const c: Category = { id: uid('cat'), slug: slugify(newCat), name: newCat.trim(), description: '', hue: '#6C8CFF' };
    await categoriesService.create(c);
    set('categoryId', c.id);
    setNewCat(null);
    toast({ title: 'Categoria criada', description: c.name });
  };

  const author = getProfile(draft.authorId);
  const size = page ? 'sm' : undefined;
  const actions = (
    <>
      <Button variant="secondary" size={size} icon={<Eye className="size-4" />} onClick={() => setPreview(true)}>{page ? 'Pré-visualizar' : 'Prévia'}</Button>
      <Button variant="secondary" size={size} icon={<Save className="size-4" />} loading={saving === 'draft'} onClick={() => save('draft')}>Salvar rascunho</Button>
      {can('content:publish') ? (
        publishMode === 'now' ? (
          <Button size={size} icon={<Send className="size-4" />} loading={saving === 'published'} onClick={() => save('published')}>{draft.status === 'published' && !isNew ? 'Atualizar' : 'Publicar agora'}</Button>
        ) : (
          <Button size={size} icon={<CalendarClock className="size-4" />} loading={saving === 'scheduled'} onClick={() => save('scheduled')}>Agendar</Button>
        )
      ) : (
        <span className="text-xs text-muted">Envie para revisão de um editor</span>
      )}
    </>
  );

  /* ---- sections, arranged differently in the side panel and on the page ---- */
  const title = page ? (
    <>
      <textarea
        value={draft.title}
        onChange={(e) => set('title', e.target.value)}
        placeholder="Título do artigo"
        rows={1}
        aria-label="Título"
        aria-invalid={touched && !!errors.title}
        className="w-full resize-none bg-transparent font-display text-4xl leading-tight font-semibold tracking-tight outline-none [field-sizing:content] placeholder:text-muted/50"
      />
      {touched && errors.title && <p className="text-xs text-danger">{errors.title}</p>}
      <textarea value={draft.subtitle} onChange={(e) => set('subtitle', e.target.value)} placeholder="Subtítulo — uma frase que convide à leitura" rows={2} aria-label="Subtítulo" className="w-full resize-none bg-transparent text-lg text-muted outline-none [field-sizing:content] placeholder:text-muted/50" />
    </>
  ) : (
    <>
      <Field label="Título" required error={touched ? errors.title : undefined}>{(id) => <Input id={id} value={draft.title} onChange={(e) => set('title', e.target.value)} />}</Field>
      <Field label="Subtítulo">{(id) => <Input id={id} value={draft.subtitle} placeholder="Uma frase que convide à leitura" onChange={(e) => set('subtitle', e.target.value)} />}</Field>
    </>
  );
  const content = (
    <>
      <BlockEditor blocks={draft.content} onChange={field('content')} />
      <p className="font-mono text-[11px] text-muted">{wordsText.split(/\s+/).filter(Boolean).length} palavras · ~{readingTimeFromText(wordsText)} min de leitura</p>
    </>
  );
  const publishing = (
    <>
      <Segmented layoutId={`pub-mode-${mode}`} value={publishMode} onChange={setPublishMode} options={[{ value: 'now', label: 'Imediata' }, { value: 'schedule', label: 'Agendar' }]} />
      {publishMode === 'schedule' && (
        <Field label="Data e hora">
          {(fid) => <Input id={fid} type="datetime-local" value={toLocalInput(draft.scheduledFor)} min={toLocalInput(new Date().toISOString())} onChange={(e) => set('scheduledFor', fromLocalInput(e.target.value))} />}
        </Field>
      )}
      <Switch checked={draft.featured} onChange={field('featured')} label="No carrossel da página inicial" description={can('home:manage') ? 'A ordem é definida em Painel → Página inicial.' : 'Somente administradores escolhem os artigos do carrossel.'} disabled={!can('home:manage')} />
      <Switch checked={draft.allowComments !== false} onChange={field('allowComments')} label="Permitir comentários" description={settings.commentsEnabled ? 'Leitores com conta podem comentar neste conteúdo.' : 'Os comentários estão desligados em Configurações; esta opção vale quando forem ligados.'} />
    </>
  );
  const cover = (
    <>
      <CoverField value={draft.cover} onChange={field('cover')} invalid={touched && !!errors.cover} />
      {touched && errors.cover && <p className="text-xs text-danger">{errors.cover}</p>}
    </>
  );
  const details = (
    <>
      <Field label="Resumo" required={!page} error={touched ? errors.excerpt : undefined} hint={`${draft.excerpt.length}/220`}>
        {(fid) => <Textarea id={fid} maxLength={220} value={draft.excerpt} onChange={(e) => set('excerpt', e.target.value)} invalid={touched && !!errors.excerpt} />}
      </Field>
      <Field label="Slug (URL)" hint={`/artigos/${draft.slug || slugify(draft.title) || '...'}`}>
        {(fid) => <Input id={fid} value={draft.slug} placeholder={slugify(draft.title)} onChange={(e) => set('slug', slugify(e.target.value))} />}
      </Field>
      <Field label="Autor" hint="Autores são usuários marcados como “Autor” em Usuários.">
        {(fid) => (
          <Select id={fid} value={draft.authorId} onChange={(e) => set('authorId', e.target.value)}>
            {authors.filter((a) => a.isAuthor || a.id === draft.authorId).map((a) => <option key={a.id} value={a.id}>{a.name}{a.role ? ` — ${a.role}` : ''}</option>)}
          </Select>
        )}
      </Field>
      <Field label="Categoria">
        {(fid) => (
          <div className="flex gap-2">
            <div className="flex-1">
              <Select id={fid} value={draft.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
                {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </div>
            {can('taxonomy:manage') && <Button type="button" variant="secondary" size="icon" onClick={() => setNewCat('')} aria-label="Nova categoria"><Plus className="size-4" /></Button>}
          </div>
        )}
      </Field>
      <div>
        <p className="mb-2 text-[13px] font-medium">Áreas do conhecimento</p>
        <TopicChips value={draft.topics} onChange={field('topics')} />
      </div>
      <div>
        <p className="mb-2 text-[13px] font-medium">Nível de dificuldade</p>
        <LevelPicker value={draft.levels} onChange={field('levels')} />
      </div>
      <div>
        <p className="mb-2 text-[13px] font-medium">Tags</p>
        <TagInput value={draft.tags} onChange={field('tags')} suggestions={tags.data} />
      </div>
      <Field label="Série">
        {(fid) => (
          <Select id={fid} value={draft.series?.id ?? ''} onChange={(e) => {
            const s = SERIES.find((x) => x.id === e.target.value);
            set('series', s ? { ...s, part: draft.series?.part ?? 1, total: draft.series?.total ?? 3 } : undefined);
          }}>
            <option value="">Sem série</option>
            {SERIES.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
          </Select>
        )}
      </Field>
      {draft.series && (
        <div className="grid grid-cols-2 gap-2">
          <Field label="Parte">{(fid) => <Input id={fid} type="number" min={1} value={draft.series!.part} onChange={(e) => set('series', { ...draft.series!, part: Number(e.target.value) })} />}</Field>
          <Field label="Total">{(fid) => <Input id={fid} type="number" min={1} value={draft.series!.total} onChange={(e) => set('series', { ...draft.series!, total: Number(e.target.value) })} />}</Field>
        </div>
      )}
    </>
  );
  const attachments = <AttachmentsEditor value={draft.attachments ?? NONE} onChange={field('attachments')} />;
  const references = <ReferencesEditor value={draft.references} onChange={field('references')} />;

  const dialogs = (
    <>
      <Modal open={newCat !== null} onClose={() => setNewCat(null)} size="sm" title="Nova categoria" footer={<><Button variant="ghost" onClick={() => setNewCat(null)}>Cancelar</Button><Button onClick={createCategory} disabled={!newCat?.trim()}>Criar</Button></>}>
        <Field label="Nome da categoria">{(fid) => <Input id={fid} autoFocus value={newCat ?? ''} onChange={(e) => setNewCat(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && createCategory()} />}</Field>
      </Modal>
      <Modal open={preview} onClose={() => setPreview(false)} size="full" title="Pré-visualização" description="Assim o artigo aparecerá para os leitores.">
        {preview && (
          <article className="mx-auto max-w-3xl py-4">
            <h1 className="font-display text-4xl leading-tight font-semibold">{draft.title || 'Sem título'}</h1>
            {draft.subtitle && <p className="mt-4 text-lg text-muted">{draft.subtitle}</p>}
            <div className="mt-6 flex items-center gap-3 border-y border-line py-4 text-sm">
              <Avatar name={author.name} hue={author.hue} src={author.avatar} size={32} />
              <span>{author.name}</span>
              <span className="font-mono text-xs text-muted">{formatDateLong(draft.scheduledFor ?? draft.publishedAt)} · {readingTimeFromText(wordsText)} min</span>
            </div>
            {draft.cover && <SmartImage src={draft.cover} alt="" className="my-8 aspect-[16/8] rounded-xl" />}
            <BlockRenderer blocks={draft.content} />
            {draft.references.length > 0 && (
              <ol className="mt-10 space-y-2 border-t border-line pt-6 text-sm">
                {draft.references.map((r, i) => <li key={r.id}><span className="font-mono text-accent">[{i + 1}]</span> {r.authors} ({r.year}). <em>{r.title}</em>. {r.source}.</li>)}
              </ol>
            )}
          </article>
        )}
      </Modal>
    </>
  );

  if (page) {
    return (
      <>
        <EditorBar backTo="/admin/artigos" backLabel="Artigos" dirty={dirty} isNew={isNew}>{actions}</EditorBar>
        <div className="grid gap-8 xl:grid-cols-[1fr_340px]">
          <div className="min-w-0 space-y-4">
            {title}
            <div className="space-y-4 border-t border-line pt-8">{content}</div>
          </div>
          <aside className="space-y-5">
            <Section title="Publicação">{publishing}</Section>
            <Section title="Capa">{cover}</Section>
            <Section>{details}</Section>
            <Section title="Downloads (anexos)">{attachments}</Section>
            <Section title="Referências bibliográficas">{references}</Section>
          </aside>
        </div>
        {dialogs}
      </>
    );
  }

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        side
        title={isNew ? 'Novo artigo' : 'Editar artigo'}
        onExpand={onExpand && (() => onExpand({ draft, isNew, touched, dirty, publishMode }))}
        footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button>{actions}</>}
      >
        <div className="space-y-4">
          {title}
          {details}
          <div className="space-y-4 rounded-xl border border-line p-4">{publishing}</div>
          <div>
            <p className="mb-2 text-[13px] font-medium">Capa <span className="text-danger">*</span></p>
            {cover}
          </div>
          <div>
            <p className="mb-2 text-[13px] font-medium">Downloads (anexos)</p>
            {attachments}
          </div>
          <div>
            <p className="mb-2 text-[13px] font-medium">Referências bibliográficas</p>
            {references}
          </div>
          <div className="space-y-3 border-t border-line pt-4">
            <p className="text-[13px] font-medium">Conteúdo</p>
            {content}
          </div>
        </div>
      </Modal>
      {dialogs}
    </>
  );
}
