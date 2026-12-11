import { useEffect, useState } from 'react';
import type { NewsItem, PublishStatus } from '@/types';
import { newsService } from '@/services';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useSiteSettings } from '@/contexts/SettingsContext';
import { useProfiles } from '@/hooks/useTaxonomy';
import { useDraft } from '@/hooks/useDraft';
import { categories } from '@/data/taxonomy';
import { LevelPicker, TopicChips } from './TaxonomyPickers';
import { BlockEditor, createBlock } from './BlockEditor';
import { AttachmentsEditor, CoverField } from './Fields';
import { EditorBar, Section } from './AdminUI';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Switch, Textarea } from '@/components/ui/Form';
import { fromLocalInput, readingTimeFromText, slugify, toLocalInput, uid } from '@/utils/format';

export const blankNews = (): NewsItem => ({
  id: uid('news'), slug: '', title: '', excerpt: '', cover: '', categoryId: 'cat-astronomia', topics: [], authorId: 'a4',
  publishedAt: new Date().toISOString(), readingTime: 3, highlight: false, views: 0, source: { name: '', url: '' }, status: 'draft',
  body: [createBlock('paragraph')],
});

/** Shared empty list, so memoized fields see the same value between renders. */
const NONE: never[] = [];

/** What the side panel hands to the full page so nothing typed is lost. */
export interface NewsHandoff {
  draft: NewsItem;
  isNew: boolean;
  touched: boolean;
  dirty: boolean;
}

export const newsEditorPath = (h: Pick<NewsHandoff, 'draft' | 'isNew'>) => (h.isNew ? '/admin/noticias/nova' : `/admin/noticias/${h.draft.id}/editar`);

interface Props {
  initial: NewsItem;
  isNew: boolean;
  startTouched?: boolean;
  startDirty?: boolean;
  /** drawer: side panel over the list; page: full page with a sticky bar. */
  mode: 'drawer' | 'page';
  /** drawer only */
  open?: boolean;
  onClose: () => void;
  onSaved: (n: NewsItem, wasNew: boolean) => void;
  /** drawer only: move the current draft to its own page. */
  onExpand?: (h: NewsHandoff) => void;
}

/**
 * Create/edit form of a news item. Owns its draft, so typing re-renders only
 * the form, never the list behind it.
 */
export function NewsEditor({ initial, isNew, startTouched = false, startDirty = false, mode, open = true, onClose, onSaved, onExpand }: Props) {
  const { settings } = useSiteSettings();
  const { profiles: authors } = useProfiles();
  const { can } = useAuth();
  const toast = useToast();
  // field(k) is a stable setter, so the memoized fields below only re-render when their own value changes
  const { draft, setDraft, set, field, dirty, setDirty } = useDraft(initial, startDirty);
  const [touched, setTouched] = useState(startTouched);
  const [saving, setSaving] = useState(false);
  const page = mode === 'page';

  useEffect(() => {
    if (!page) return;
    const warn = (e: BeforeUnloadEvent) => dirty && e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [page, dirty]);

  const save = async (st: PublishStatus) => {
    setTouched(true);
    const invalid = !draft.title.trim() || (st !== 'draft' && (!draft.excerpt.trim() || !draft.cover || !draft.source.name.trim()));
    if (invalid) return toast({ title: 'Preencha os campos obrigatórios', description: 'Título, resumo, capa e fonte são necessários para publicar.', variant: 'error' });
    setSaving(true);
    const text = draft.body.map((b) => ('html' in b ? b.html : 'text' in b ? b.text : '')).join(' ');
    const payload: NewsItem = {
      ...draft,
      slug: draft.slug || slugify(draft.title),
      status: st,
      readingTime: readingTimeFromText(text) + 1,
      publishedAt: st === 'scheduled' ? draft.scheduledFor ?? draft.publishedAt : st === 'published' && draft.status !== 'published' ? new Date().toISOString() : draft.publishedAt,
    };
    try {
      if (isNew) await newsService.create(payload);
      else await newsService.update(payload.id, payload);
    } catch (e) {
      setSaving(false);
      return toast({ title: 'Não foi possível salvar', description: (e as Error).message, variant: 'error' });
    }
    setSaving(false);
    setDirty(false);
    setDraft(payload);
    toast({ title: st === 'published' ? 'Notícia publicada' : st === 'scheduled' ? 'Notícia agendada' : 'Rascunho salvo', description: payload.title });
    onSaved(payload, isNew);
  };

  const err = (cond: boolean, msg: string) => (touched && cond ? msg : undefined);
  const scheduled = !!draft.scheduledFor && new Date(draft.scheduledFor) > new Date();
  const actions = (
    <>
      <Button size={page ? 'sm' : undefined} variant="secondary" loading={saving} onClick={() => save('draft')}>Salvar rascunho</Button>
      {can('content:publish') && (scheduled
        ? <Button size={page ? 'sm' : undefined} loading={saving} onClick={() => save('scheduled')}>Agendar</Button>
        : <Button size={page ? 'sm' : undefined} loading={saving} onClick={() => save('published')}>{page && draft.status === 'published' && !isNew ? 'Atualizar' : 'Publicar'}</Button>)}
    </>
  );

  /* ---- sections, arranged differently in the side panel and on the page ---- */
  const title = <Field label="Título" required error={err(!draft.title.trim(), 'Informe o título.')}>{(id) => <Input id={id} value={draft.title} onChange={(e) => set('title', e.target.value)} />}</Field>;
  const excerpt = <Field label="Resumo" required error={err(!draft.excerpt.trim(), 'Informe o resumo.')}>{(id) => <Textarea id={id} value={draft.excerpt} onChange={(e) => set('excerpt', e.target.value)} />}</Field>;
  const meta = (
    <div className="@container">
      <div className="grid gap-4 @md:grid-cols-2">
        <Field label="Categoria">{(id) => <Select id={id} value={draft.categoryId} onChange={(e) => set('categoryId', e.target.value)}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</Field>
        <Field label="Autor">{(id) => <Select id={id} value={draft.authorId} onChange={(e) => set('authorId', e.target.value)}>{authors.filter((a) => a.isAuthor || a.id === draft.authorId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>}</Field>
        <Field label="Fonte" required error={err(!draft.source.name.trim(), 'Informe a fonte.')}>{(id) => <Input id={id} value={draft.source.name} placeholder="Ex.: NASA" onChange={(e) => set('source', { ...draft.source, name: e.target.value })} />}</Field>
        <Field label="Link da fonte">{(id) => <Input id={id} type="url" value={draft.source.url} placeholder="https://" onChange={(e) => set('source', { ...draft.source, url: e.target.value })} />}</Field>
      </div>
    </div>
  );
  const schedule = (
    <Field label="Agendar publicação" hint="Deixe em branco para publicar imediatamente.">
      {(id) => <Input id={id} type="datetime-local" value={toLocalInput(draft.scheduledFor)} onChange={(e) => set('scheduledFor', e.target.value ? fromLocalInput(e.target.value) : undefined)} />}
    </Field>
  );
  const cover = (
    <div>
      <p className="mb-2 text-[13px] font-medium">Capa <span className="text-danger">*</span></p>
      <CoverField value={draft.cover} onChange={field('cover')} invalid={touched && !draft.cover} />
    </div>
  );
  const topics = (
    <div>
      <p className="mb-2 text-[13px] font-medium">Áreas relacionadas</p>
      <TopicChips value={draft.topics} onChange={field('topics')} />
    </div>
  );
  const levels = (
    <div>
      <p className="mb-2 text-[13px] font-medium">Nível de dificuldade</p>
      <LevelPicker value={draft.levels} onChange={field('levels')} />
    </div>
  );
  const switches = (
    <>
      <Switch checked={draft.highlight} onChange={(v) => set('highlight', v)} label="Notícia importante" description="Recebe destaque visual na listagem e na home." disabled={!can('content:publish')} />
      <Switch checked={draft.allowComments !== false} onChange={(v) => set('allowComments', v)} label="Permitir comentários" description={settings.commentsEnabled ? 'Leitores com conta podem comentar neste conteúdo.' : 'Os comentários estão desligados em Configurações; esta opção vale quando forem ligados.'} />
    </>
  );
  const attachments = (
    <div>
      <p className="mb-2 text-[13px] font-medium">Downloads (anexos)</p>
      <AttachmentsEditor value={draft.attachments ?? NONE} onChange={field('attachments')} />
    </div>
  );
  const content = (
    <div>
      <p className="mb-3 text-[13px] font-medium">Conteúdo</p>
      <BlockEditor blocks={draft.body} onChange={field('body')} />
    </div>
  );

  if (page) {
    return (
      <>
        <EditorBar backTo="/admin/noticias" backLabel="Notícias" dirty={dirty} isNew={isNew}>{actions}</EditorBar>
        <div className="grid gap-8 xl:grid-cols-[1fr_360px]">
          <div className="min-w-0 space-y-5">
            <h1 className="font-display text-2xl font-semibold tracking-tight">{isNew ? 'Nova notícia' : 'Editar notícia'}</h1>
            {title}
            {excerpt}
            <div className="border-t border-line pt-5">{content}</div>
          </div>
          <aside className="space-y-5">
            <Section title="Publicação">{schedule}{switches}</Section>
            <Section>{cover}</Section>
            <Section>{meta}{topics}{levels}</Section>
            <Section>{attachments}</Section>
          </aside>
        </div>
      </>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      side
      title={isNew ? 'Nova notícia' : 'Editar notícia'}
      onExpand={onExpand && (() => onExpand({ draft, isNew, touched, dirty }))}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button>{actions}</>}
    >
      <div className="space-y-4">
        {title}
        {excerpt}
        {meta}
        {schedule}
        {cover}
        {topics}
        {levels}
        {switches}
        {attachments}
        <div className="border-t border-line pt-4">{content}</div>
      </div>
    </Modal>
  );
}
