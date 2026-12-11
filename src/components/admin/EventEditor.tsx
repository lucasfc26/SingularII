import { memo, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, UserPlus, X } from 'lucide-react';
import type { EventItem, EventStatus, ScheduleItem, Speaker } from '@/types';
import { eventsService, supportersService } from '@/services';
import { useQuery } from '@/hooks/useQuery';
import { useToast } from '@/contexts/ToastContext';
import { useSiteSettings } from '@/contexts/SettingsContext';
import { useProfiles } from '@/hooks/useTaxonomy';
import { useDraft } from '@/hooks/useDraft';
import { LevelPicker, TopicChips } from './TaxonomyPickers';
import { ProfileEditor } from './ProfileEditor';
import { AttachmentsEditor, CoverField, LinksEditor, SupporterPicker, TagInput } from './Fields';
import { Can, EditorBar, Section } from './AdminUI';
import { EVENT_TYPE_LABEL, MODALITY_LABEL } from '@/components/content/Cards';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Switch, Textarea } from '@/components/ui/Form';
import { Avatar } from '@/components/ui/Misc';
import { fromLocalInput, slugify, toLocalInput, uid } from '@/utils/format';
import { isEmbeddable } from '@/utils/video';

export const blankEvent = (): EventItem => ({
  id: uid('ev'), slug: '', title: '', summary: '', description: '', cover: '', type: 'palestra', modality: 'presencial',
  startsAt: new Date(Date.now() + 7 * 864e5).toISOString(), endsAt: new Date(Date.now() + 7 * 864e5 + 7200e3).toISOString(),
  location: { venue: '', address: '', city: '' }, organizer: { name: 'SingularII', about: 'Plataforma de divulgação científica.', contact: 'eventos@singularii.ciencia' },
  capacity: 100, registeredCount: 0, speakers: [], schedule: [], topics: [], tags: [], levels: [],
  workloadHours: 2, certificateEnabled: false, certificateRequiresAttendance: true,
});

/** Shared empty list, so memoized fields see the same value between renders. */
const NONE: never[] = [];

/** What the side panel hands to the full page so nothing typed is lost. */
export interface EventHandoff {
  draft: EventItem;
  isNew: boolean;
  touched: boolean;
  dirty: boolean;
  /** title of the event this draft was duplicated from */
  copiedFrom?: string | null;
}

export const eventEditorPath = (h: Pick<EventHandoff, 'draft' | 'isNew'>) => (h.isNew ? '/admin/eventos/novo' : `/admin/eventos/${h.draft.id}/editar`);

interface Props {
  initial: EventItem;
  isNew: boolean;
  copiedFrom?: string | null;
  startTouched?: boolean;
  startDirty?: boolean;
  /** drawer: side panel over the list; page: full page with a sticky bar. */
  mode: 'drawer' | 'page';
  /** drawer only */
  open?: boolean;
  onClose: () => void;
  onSaved: (e: EventItem, wasNew: boolean) => void;
  /** drawer only: move the current draft to its own page. */
  onExpand?: (h: EventHandoff) => void;
}

/**
 * Create/edit form of an event. Owns its draft, so typing re-renders only the
 * form, never the list behind it.
 */
export function EventEditor({ initial, isNew, copiedFrom = null, startTouched = false, startDirty = false, mode, open = true, onClose, onSaved, onExpand }: Props) {
  const { settings } = useSiteSettings();
  const toast = useToast();
  const sups = useQuery(() => supportersService.list(), [], ['supporters']);
  // field(k) is a stable setter, so the memoized fields below only re-render when their own value changes
  const { draft, setDraft, set, field, dirty, setDirty } = useDraft(initial, startDirty);
  const [touched, setTouched] = useState(startTouched);
  const [saving, setSaving] = useState(false);
  // index of the speaker row waiting for a new profile (-1 = add a new row)
  const [newProfileFor, setNewProfileFor] = useState<number | null>(null);
  const page = mode === 'page';

  useEffect(() => {
    if (!page) return;
    const warn = (e: BeforeUnloadEvent) => dirty && e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [page, dirty]);

  const errors = {
    title: !draft.title.trim() ? 'Informe o nome do evento.' : undefined,
    summary: !draft.summary.trim() ? 'Escreva uma descrição curta.' : undefined,
    dates: new Date(draft.endsAt) <= new Date(draft.startsAt) ? 'O término deve ser depois do início.' : undefined,
    location: draft.modality !== 'online' && !draft.location?.venue.trim() ? 'Informe o local.' : undefined,
    stream: draft.modality !== 'presencial' && !draft.streamUrl?.trim() ? 'Informe o link da transmissão.' : undefined,
    videos: (draft.videos ?? []).some((v) => v.trim() && !isEmbeddable(v)) ? 'Corrija os links de vídeo não reconhecidos.' : undefined,
    capacity: draft.capacity < 1 ? 'Defina ao menos 1 vaga.' : undefined,
    registration: draft.registrationOpensAt && draft.registrationDeadline && new Date(draft.registrationOpensAt) >= new Date(draft.registrationDeadline)
      ? 'A abertura deve ser antes do encerramento das inscrições.'
      : draft.registrationOpensAt && new Date(draft.registrationOpensAt) >= new Date(draft.endsAt)
        ? 'A abertura deve ser antes do término do evento.'
        : undefined,
    cover: !draft.cover ? 'Escolha uma imagem de capa.' : undefined,
    speakers: draft.speakers.some((s) => !s.profileId) ? 'Escolha o perfil de cada palestrante (ou crie um novo).' : undefined,
  };
  const e = (k: keyof typeof errors) => (touched ? errors[k] : undefined);

  const save = async () => {
    setTouched(true);
    if (Object.values(errors).some(Boolean)) return toast({ title: 'Revise os campos destacados', variant: 'error' });
    setSaving(true);
    const payload = { ...draft, slug: draft.slug || slugify(draft.title), location: draft.modality === 'online' ? undefined : draft.location, videos: (draft.videos ?? []).map((v) => v.trim()).filter(Boolean) };
    try {
      if (isNew) await eventsService.create(payload);
      else await eventsService.update(payload.id, payload);
    } catch (err) {
      setSaving(false);
      return toast({ title: 'Não foi possível salvar', description: (err as Error).message, variant: 'error' });
    }
    setSaving(false);
    setDirty(false);
    setDraft(payload);
    toast({ title: copiedFrom ? 'Cópia do evento criada' : isNew ? 'Evento criado' : 'Evento atualizado', description: copiedFrom ? `${payload.title} — sem inscritos, com o conteúdo de “${copiedFrom}”.` : payload.title });
    onSaved(payload, isNew);
  };

  const setSpeaker = (i: number, patch: Partial<Speaker>) => set('speakers', draft.speakers.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  const heading = copiedFrom ? 'Duplicar evento' : isNew ? 'Novo evento' : 'Editar evento';
  const saveButton = <Button size={page ? 'sm' : undefined} loading={saving} onClick={save}>{isNew ? 'Criar evento' : 'Salvar alterações'}</Button>;

  /* ---- sections, arranged differently in the side panel and on the page ---- */
  const copiedNote = copiedFrom && (
    <p className="rounded-lg border border-primary/30 bg-primary/10 p-3 text-[13px] leading-relaxed">
      Cópia de <strong>{copiedFrom}</strong>: programação, palestrantes, local, apoiadores e anexos foram copiados. <strong>Inscritos, presenças e certificados não</strong> (os certificados começam desligados e ganham um código novo ao serem ativados). Confira as datas e o nome; nada é salvo até você clicar em Criar evento.
    </p>
  );
  const basics = (
    <>
      <Field label="Nome do evento" required error={e('title')}>{(id) => <Input id={id} value={draft.title} onChange={(x) => set('title', x.target.value)} />}</Field>
      <Field label="Descrição curta" required error={e('summary')}>{(id) => <Textarea id={id} value={draft.summary} onChange={(x) => set('summary', x.target.value)} className="min-h-16" />}</Field>
      <Field label="Descrição detalhada" hint="Separe parágrafos com uma linha em branco.">{(id) => <Textarea id={id} value={draft.description} onChange={(x) => set('description', x.target.value)} className={page ? 'min-h-48' : 'min-h-32'} />}</Field>
    </>
  );
  const when = (
    <div className="@container">
      <div className="grid gap-4 @md:grid-cols-2">
        <Field label="Tipo">{(id) => <Select id={id} value={draft.type} onChange={(x) => set('type', x.target.value as EventItem['type'])}>{Object.entries(EVENT_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
        <Field label="Modalidade">{(id) => <Select id={id} value={draft.modality} onChange={(x) => set('modality', x.target.value as EventItem['modality'])}>{Object.entries(MODALITY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
        <Field label="Início" error={e('dates')}>{(id) => <Input id={id} type="datetime-local" value={toLocalInput(draft.startsAt)} onChange={(x) => set('startsAt', fromLocalInput(x.target.value))} />}</Field>
        <Field label="Término">{(id) => <Input id={id} type="datetime-local" value={toLocalInput(draft.endsAt)} onChange={(x) => set('endsAt', fromLocalInput(x.target.value))} />}</Field>
        <Field label="Abrir inscrições em" hint="Em branco: abertas desde já." error={e('registration')}>{(id) => <Input id={id} type="datetime-local" value={toLocalInput(draft.registrationOpensAt)} onChange={(x) => set('registrationOpensAt', x.target.value ? fromLocalInput(x.target.value) : undefined)} />}</Field>
        <Field label="Encerrar inscrições em" hint="Em branco: até o fim do evento.">{(id) => <Input id={id} type="datetime-local" value={toLocalInput(draft.registrationDeadline)} onChange={(x) => set('registrationDeadline', x.target.value ? fromLocalInput(x.target.value) : undefined)} />}</Field>
        <Field label="Limite de participantes" error={e('capacity')}>{(id) => <Input id={id} type="number" min={1} value={draft.capacity} onChange={(x) => set('capacity', Number(x.target.value))} />}</Field>
      </div>
    </div>
  );
  const where = (
    <>
      {draft.modality !== 'online' && (
        <div className="@container rounded-xl border border-line p-4">
          <div className="grid gap-4 @md:grid-cols-2">
            <Field label="Local" required error={e('location')} className="@md:col-span-2">{(id) => <Input id={id} value={draft.location?.venue ?? ''} onChange={(x) => set('location', { ...(draft.location ?? { address: '', city: '' }), venue: x.target.value })} />}</Field>
            <Field label="Endereço">{(id) => <Input id={id} value={draft.location?.address ?? ''} onChange={(x) => set('location', { ...(draft.location ?? { venue: '', city: '' }), address: x.target.value })} />}</Field>
            <Field label="Cidade">{(id) => <Input id={id} value={draft.location?.city ?? ''} onChange={(x) => set('location', { ...(draft.location ?? { venue: '', address: '' }), city: x.target.value })} />}</Field>
          </div>
        </div>
      )}
      {draft.modality !== 'presencial' && (
        <div className="space-y-3 rounded-xl border border-line p-4">
          <Field label="Link da transmissão" required error={e('stream')} hint="YouTube ou Vimeo tocam dentro da página Ao Vivo; outros serviços (Meet, Zoom…) abrem em uma nova aba.">{(id) => <Input id={id} type="url" placeholder="https://www.youtube.com/live/…" value={draft.streamUrl ?? ''} onChange={(x) => set('streamUrl', x.target.value)} />}</Field>
          <Field label="Quem pode assistir na página Ao Vivo">{(id) => (
            <Select id={id} value={draft.liveVisibility ?? 'public'} onChange={(x) => set('liveVisibility', x.target.value as 'public' | 'registered')}>
              <option value="public">Público: qualquer pessoa</option>
              <option value="registered">Privado: só quem tem inscrição confirmada</option>
            </Select>
          )}</Field>
          {draft.certificateEnabled && (
            <Switch checked={!!draft.liveCertificateOpen} onChange={(v) => set('liveCertificateOpen', v)} label="Liberar o QR Code do certificado na sala Ao Vivo" description="Os inscritos veem o código e o QR Code para emitir o certificado. Você também pode liberar durante a transmissão." />
          )}
        </div>
      )}
    </>
  );
  const videos = <VideosEditor value={draft.videos ?? NONE} onChange={field('videos')} error={e('videos')} />;
  const cover = (
    <div>
      <p className="mb-2 text-[13px] font-medium">Capa <span className="text-danger">*</span></p>
      <CoverField value={draft.cover} onChange={field('cover')} invalid={!!e('cover')} />
      {e('cover') && <p className="mt-1 text-xs text-danger">{e('cover')}</p>}
    </div>
  );
  const organizer = (
    <div className="@container">
      <div className="grid gap-4 @md:grid-cols-2">
        <Field label="Organizador">{(id) => <Input id={id} value={draft.organizer.name} onChange={(x) => set('organizer', { ...draft.organizer, name: x.target.value })} />}</Field>
        <Field label="Contato">{(id) => <Input id={id} value={draft.organizer.contact} onChange={(x) => set('organizer', { ...draft.organizer, contact: x.target.value })} />}</Field>
      </div>
    </div>
  );
  const speakers = <SpeakersEditor value={draft.speakers} onChange={field('speakers')} showMissing={touched} error={e('speakers')} onNewProfile={setNewProfileFor} />;
  const comments = (
    <Switch checked={draft.allowComments !== false} onChange={(v) => set('allowComments', v)} label="Permitir comentários" description={settings.commentsEnabled ? 'Leitores com conta podem comentar neste conteúdo.' : 'Os comentários estão desligados em Configurações; esta opção vale quando forem ligados.'} />
  );
  const program = <ScheduleEditor value={draft.schedule} speakers={draft.speakers} onChange={field('schedule')} />;
  const attachments = (
    <div className="rounded-xl border border-line p-4">
      <p className="mb-1 text-[13px] font-medium">Downloads (anexos)</p>
      <p className="mb-3 text-xs text-muted">Livros, pôsteres, slides e materiais. Aparecem no quadro lateral do evento e em Downloads.</p>
      <AttachmentsEditor value={draft.attachments ?? NONE} onChange={field('attachments')} />
    </div>
  );
  const links = (
    <div className="rounded-xl border border-line p-4">
      <p className="mb-3 text-[13px] font-medium">Links externos</p>
      <LinksEditor value={draft.links ?? NONE} onChange={field('links')} />
    </div>
  );
  const backers = (
    <div className="space-y-5 rounded-xl border border-line p-4">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-medium">Realização e apoio</p>
        <Link to="/admin/apoiadores" className="text-xs text-primary hover:underline">Cadastrar apoiador</Link>
      </div>
      {sups.data?.length ? (
        <>
          <SupporterPicker label="Realização" supporters={sups.data} value={draft.organizers ?? NONE} onChange={field('organizers')} />
          <SupporterPicker label="Apoio" supporters={sups.data} value={draft.supporters ?? NONE} onChange={field('supporters')} />
        </>
      ) : (
        <p className="text-xs text-muted">Nenhum apoiador cadastrado ainda.</p>
      )}
    </div>
  );
  const taxonomy = (
    <>
      <div>
        <p className="mb-2 text-[13px] font-medium">Áreas</p>
        <TopicChips value={draft.topics} onChange={field('topics')} />
      </div>
      <div>
        <p className="mb-2 text-[13px] font-medium">Nível de dificuldade</p>
        <LevelPicker value={draft.levels} onChange={field('levels')} />
      </div>
    </>
  );
  const workload = (
    <Field label="Carga horária (horas)" hint="Impressa no certificado. Libere os certificados em Inscritos e certificados.">
      {(id) => <Input id={id} type="number" min={0.5} step={0.5} value={draft.workloadHours ?? ''} onChange={(x) => set('workloadHours', x.target.value ? Number(x.target.value) : undefined)} className="w-32" />}
    </Field>
  );
  const tags = (
    <div>
      <p className="mb-2 text-[13px] font-medium">Tags</p>
      <TagInput value={draft.tags} onChange={field('tags')} />
    </div>
  );
  const status = (
    <Can perm="events:manage">
      <Field label="Status manual" hint="“Automático” calcula a partir de datas, vagas e prazo.">
        {(id) => (
          <Select id={id} value={draft.statusOverride ?? ''} onChange={(x) => set('statusOverride', (x.target.value || undefined) as EventStatus | undefined)}>
            <option value="">Automático</option>
            <option value="open">Inscrições abertas</option>
            <option value="closed">Inscrições encerradas</option>
            <option value="full">Evento lotado</option>
          </Select>
        )}
      </Field>
    </Can>
  );

  const profileEditor = (
    <ProfileEditor
      open={newProfileFor !== null}
      onClose={() => setNewProfileFor(null)}
      onSaved={(p) => {
        const sp = { profileId: p.id, name: p.name, role: p.role, affiliation: p.affiliation, hue: p.hue };
        // -1: add a new speaker row with the profile just created
        if (newProfileFor === -1 || newProfileFor === null) set('speakers', [...draft.speakers, { id: uid('sp'), ...sp }]);
        else setSpeaker(newProfileFor, sp);
      }}
    />
  );

  if (page) {
    return (
      <>
        <EditorBar backTo="/admin/eventos" backLabel="Eventos" dirty={dirty} isNew={isNew}>{saveButton}</EditorBar>
        <div className="grid gap-8 xl:grid-cols-[1fr_360px]">
          <div className="min-w-0 space-y-5">
            <h1 className="font-display text-2xl font-semibold tracking-tight">{heading}</h1>
            {copiedNote}
            {basics}
            {when}
            {where}
            {speakers}
            {program}
            {videos}
            {attachments}
            {links}
          </div>
          <aside className="space-y-5">
            <Section>{cover}</Section>
            <Section title="Publicação">{status}{comments}{workload}</Section>
            <Section>{taxonomy}{tags}</Section>
            <Section title="Organização">{organizer}</Section>
            {backers}
          </aside>
        </div>
        {profileEditor}
      </>
    );
  }

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        side
        title={heading}
        onExpand={onExpand && (() => onExpand({ draft, isNew, touched, dirty, copiedFrom }))}
        footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button>{saveButton}</>}
      >
        <div className="space-y-5">
          {copiedNote}
          {basics}
          {when}
          {where}
          {videos}
          {cover}
          {organizer}
          {speakers}
          <div className="rounded-xl border border-line p-4">{comments}</div>
          {program}
          {attachments}
          {links}
          {backers}
          {taxonomy}
          {workload}
          {tags}
          {status}
        </div>
      </Modal>
      {profileEditor}
    </>
  );
}

/* ------------------------------------------------------------------
   Repeating lists, memoized: they re-render only when their own list
   changes, not on every keystroke elsewhere in the form.
------------------------------------------------------------------- */

const VideosEditor = memo(function VideosEditor({ value, onChange, error }: { value: string[]; onChange: (v: string[]) => void; error?: string }) {
  return (
    <div className="rounded-xl border border-line p-4">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-[13px] font-medium">Vídeos</p>
        <Button size="sm" variant="secondary" onClick={() => onChange([...value, ''])} icon={<Plus className="size-3.5" />}>Adicionar vídeo</Button>
      </div>
      <p className="mb-3 text-xs text-muted">Links do YouTube ou do Vimeo (ou de um arquivo .mp4). O vídeo aparece na página do evento com o player, para dar play ali mesmo, expandir ou abrir na plataforma.</p>
      {!value.length && <p className="text-xs text-muted">Nenhum vídeo adicionado.</p>}
      <div className="space-y-2">
        {value.map((v, i) => (
          <div key={i}>
            <div className="flex items-center gap-2">
              <Input value={v} placeholder="https://www.youtube.com/watch?v=…" onChange={(x) => onChange(value.map((y, j) => (j === i ? x.target.value : y)))} className="h-8 text-xs" aria-label={`Link do vídeo ${i + 1}`} invalid={!!v && !isEmbeddable(v)} />
              <button onClick={() => onChange(value.filter((_, j) => j !== i))} className="px-1 text-muted hover:text-danger" aria-label="Remover vídeo"><X className="size-4" /></button>
            </div>
            {v && !isEmbeddable(v) && <p className="mt-1 text-xs text-danger">Link não reconhecido. Use youtube.com/watch?v=…, youtu.be/…, vimeo.com/… ou um arquivo .mp4.</p>}
          </div>
        ))}
      </div>
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
});

const SpeakersEditor = memo(function SpeakersEditor({ value, onChange, showMissing, error, onNewProfile }: { value: Speaker[]; onChange: (v: Speaker[]) => void; showMissing: boolean; error?: string; onNewProfile: (row: number) => void }) {
  const { profiles, getProfile } = useProfiles();
  const patch = (i: number, p: Partial<Speaker>) => onChange(value.map((s, j) => (j === i ? { ...s, ...p } : s)));
  /** Copy name/affiliation from the chosen public profile (kept in sync by the API). */
  const pickProfile = (i: number, profileId: string) => {
    const p = profiles.find((x) => x.id === profileId);
    patch(i, p ? { profileId: p.id, name: p.name, role: p.role, affiliation: p.affiliation, hue: p.hue } : { profileId: undefined });
  };
  return (
    <div className="rounded-xl border border-line p-4">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-[13px] font-medium">Palestrantes</p>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => onNewProfile(-1)} icon={<UserPlus className="size-3.5" />}>Novo perfil</Button>
          <Button size="sm" variant="secondary" onClick={() => onChange([...value, { id: uid('sp'), name: '', role: '', affiliation: '', hue: '#6C8CFF' }])} icon={<Plus className="size-3.5" />}>Adicionar</Button>
        </div>
      </div>
      <p className="mb-3 text-xs text-muted">Cada palestrante tem um perfil público (foto, biografia e links). Escolha um perfil existente ou crie um novo.</p>
      {value.length === 0 && <p className="text-xs text-muted">Nenhum palestrante adicionado.</p>}
      <div className="space-y-2">
        {value.map((s, i) => (
          <div key={s.id} className="grid grid-cols-[1fr_1fr_auto_auto] items-center gap-2">
            <Select value={s.profileId ?? ''} onChange={(x) => (x.target.value === '__new' ? onNewProfile(i) : pickProfile(i, x.target.value))} className={`h-8 text-xs ${showMissing && !s.profileId ? 'border-danger' : ''}`} aria-label="Perfil do palestrante">
              <option value="">{s.name ? `Escolha o perfil de ${s.name}…` : 'Escolha o perfil…'}</option>
              {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}{p.affiliation ? ` — ${p.affiliation}` : ''}</option>)}
              <option value="__new">+ Criar novo perfil…</option>
            </Select>
            <Input value={s.role} placeholder="Função neste evento (opcional)" onChange={(x) => patch(i, { role: x.target.value })} className="h-8 text-xs" aria-label="Função neste evento" />
            {s.profileId ? <Avatar name={s.name} hue={s.hue} src={getProfile(s.profileId).avatar} size={28} /> : <span className="size-7" />}
            <button onClick={() => onChange(value.filter((_, j) => j !== i))} className="px-1 text-muted hover:text-danger" aria-label="Remover palestrante"><X className="size-4" /></button>
          </div>
        ))}
      </div>
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
});

const ScheduleEditor = memo(function ScheduleEditor({ value, speakers, onChange }: { value: ScheduleItem[]; speakers: Speaker[]; onChange: (v: ScheduleItem[]) => void }) {
  const patch = (i: number, p: Partial<ScheduleItem>) => onChange(value.map((y, j) => (j === i ? { ...y, ...p } : y)));
  return (
    <div className="rounded-xl border border-line p-4">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-[13px] font-medium">Programação</p>
        <Button size="sm" variant="secondary" onClick={() => onChange([...value, { id: uid('sc'), time: '19:00', title: '' }])} icon={<Plus className="size-3.5" />}>Adicionar</Button>
      </div>
      <div className="space-y-2">
        {value.map((s, i) => (
          <div key={s.id} className="grid grid-cols-[90px_1fr_140px_auto] gap-2">
            <Input type="time" value={s.time} onChange={(x) => patch(i, { time: x.target.value })} className="h-8 text-xs" aria-label="Horário" />
            <Input value={s.title} placeholder="Atividade" onChange={(x) => patch(i, { title: x.target.value })} className="h-8 text-xs" aria-label="Atividade" />
            <Select value={s.speakerId ?? ''} onChange={(x) => patch(i, { speakerId: x.target.value || undefined })} className="h-8 text-xs" aria-label="Palestrante">
              <option value="">—</option>
              {speakers.map((sp) => <option key={sp.id} value={sp.id}>{sp.name || 'Sem nome'}</option>)}
            </Select>
            <button onClick={() => onChange(value.filter((_, j) => j !== i))} className="px-1 text-muted hover:text-danger" aria-label="Remover atividade"><X className="size-4" /></button>
          </div>
        ))}
      </div>
    </div>
  );
});
