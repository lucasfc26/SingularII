import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Plus, UserPlus, X } from 'lucide-react';
import type { Block, CommitteeMember, CommitteeRole, EventItem, EventStatus, EventUpdate, ScheduleItem, Speaker, User } from '@/types';
import { eventsService, supportersService, usersService } from '@/services';
import { useAuth } from '@/contexts/AuthContext';
import { COMMITTEE_ROLE_LABEL } from '@/components/content/EventExtras';
import { dateLabel, eventDays, isMultiDay } from '@/utils/schedule';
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
import { blocksToText, hasBlocks, textToBlocks } from '@/utils/richBlocks';
import { BlockEditor, createBlock } from './BlockEditor';

/** The block editor starts with an empty paragraph to type in. */
const withParagraph = (b: Block[]) => (b.length ? b : [createBlock('paragraph')]);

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
  // short/detailed descriptions are edited as blocks; the plain text is kept in sync (cards, search, e-mails)
  const summaryBlocks = useMemo(() => draft.summaryBlocks ?? withParagraph(textToBlocks(draft.summary)), [draft.summaryBlocks, draft.summary]);
  const descriptionBlocks = useMemo(() => draft.descriptionBlocks ?? withParagraph(textToBlocks(draft.description)), [draft.descriptionBlocks, draft.description]);
  const setSummaryBlocks = useCallback((b: Block[]) => {
    setDraft((d) => ({ ...d, summaryBlocks: b, summary: blocksToText(b) }));
    setDirty(true);
  }, [setDraft, setDirty]);
  const setDescriptionBlocks = useCallback((b: Block[]) => {
    setDraft((d) => ({ ...d, descriptionBlocks: b, description: blocksToText(b) }));
    setDirty(true);
  }, [setDraft, setDirty]);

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
    updates: (draft.updates ?? []).some((u) => u.title.trim().length < 2) ? 'Dê um título a cada aviso.' : (draft.updates ?? []).some((u) => u.url && !/^(https?:\/\/|\/)/i.test(u.url.trim())) ? 'Os links dos avisos devem começar com https:// ou /.' : undefined,
    committee: (draft.committee ?? []).some((m) => !m.userId) ? 'Escolha a conta de cada pessoa da comissão (ou remova a linha).' : undefined,
    attendance: draft.liveAttendancePercent != null && !(Number.isInteger(draft.liveAttendancePercent) && draft.liveAttendancePercent >= 1 && draft.liveAttendancePercent <= 100) ? 'Use um número inteiro de 1 a 100.' : undefined,
    schedule: isMultiDay(draft) && draft.schedule.some((s) => s.date && !eventDays(draft).includes(s.date)) ? 'Há atividades em dias fora do período do evento.' : undefined,
  };
  const e = (k: keyof typeof errors) => (touched ? errors[k] : undefined);

  const save = async () => {
    setTouched(true);
    if (Object.values(errors).some(Boolean)) return toast({ title: 'Revise os campos destacados', variant: 'error' });
    setSaving(true);
    const days = eventDays(draft);
    const payload = {
      ...draft,
      slug: draft.slug || slugify(draft.title),
      summaryBlocks: hasBlocks(draft.summaryBlocks) ? draft.summaryBlocks : undefined,
      descriptionBlocks: hasBlocks(draft.descriptionBlocks) ? draft.descriptionBlocks : undefined,
      location: draft.modality === 'online' ? undefined : draft.location,
      videos: (draft.videos ?? []).map((v) => v.trim()).filter(Boolean),
      updates: (draft.updates ?? []).map((u) => ({ ...u, title: u.title.trim(), body: u.body?.trim() || undefined, url: u.url?.trim() || undefined, linkLabel: u.linkLabel?.trim() || undefined })),
      // one-day events keep no dates; items of the first day need none either
      schedule: draft.schedule.map((s) => ({ ...s, date: days.length > 1 && s.date && s.date !== days[0] ? s.date : undefined, description: s.description?.trim() || undefined })),
    };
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
      Cópia de <strong>{copiedFrom}</strong>: programação, palestrantes, local, apoiadores e anexos foram copiados. <strong>Inscritos, presenças, avisos e certificados não</strong> (os certificados começam desligados e ganham um código novo ao serem ativados). Confira as datas e o nome; nada é salvo até você clicar em Criar evento.
    </p>
  );
  const basics = (
    <>
      <Field label="Nome do evento" required error={e('title')}>{(id) => <Input id={id} value={draft.title} onChange={(x) => set('title', x.target.value)} />}</Field>
      <div>
        <p className="mb-1 text-[13px] font-medium">Descrição curta <span className="text-danger">*</span></p>
        <p className="mb-2 text-xs text-muted">Aparece no topo da página do evento. Nos cards e na busca vai só o texto.</p>
        <BlockEditor blocks={summaryBlocks} onChange={setSummaryBlocks} />
        {e('summary') && <p className="mt-1 text-xs text-danger">{e('summary')}</p>}
      </div>
      <div>
        <p className="mb-1 text-[13px] font-medium">Descrição detalhada</p>
        <p className="mb-2 text-xs text-muted">Parágrafos, cabeçalhos, listas, imagens… arraste ou use as setas para mudar a ordem.</p>
        <BlockEditor blocks={descriptionBlocks} onChange={setDescriptionBlocks} />
      </div>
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
          <Field label="Presença automática por tempo assistido (%)" error={e('attendance')} hint="Quem tem conta e assistir na sala Ao Vivo pelo menos esta parte do evento ganha a presença confirmada (para o certificado). Em branco: desligado. Vale só para inscritos, a menos que a inscrição automática esteja ligada. A organização também pode abrir o botão “Confirmar presença” durante a transmissão.">
            {(id) => <Input id={id} type="number" min={1} max={100} step={1} placeholder="Ex.: 75" value={draft.liveAttendancePercent ?? ''} onChange={(x) => set('liveAttendancePercent', x.target.value === '' ? null : Math.round(Number(x.target.value)))} className="w-32" />}
          </Field>
          <Switch checked={!!draft.liveAutoRegister} onChange={(v) => set('liveAutoRegister', v)} label="Inscrição automática pelo Ao Vivo" description="Desligado (padrão): só quem tem inscrição confirmada ganha presença e vê o botão “Confirmar presença”. Ligado: quem assiste sem inscrição e atinge o tempo mínimo também ganha presença e é inscrito automaticamente, com direito ao certificado. O botão “Confirmar presença” continua só para inscritos." />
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
  const program = <ScheduleEditor value={draft.schedule} speakers={draft.speakers} onChange={field('schedule')} startsAt={draft.startsAt} endsAt={draft.endsAt} error={e('schedule')} />;
  const updates = <UpdatesEditor value={draft.updates ?? NONE} onChange={field('updates')} error={e('updates')} />;
  const committee = <CommitteeEditor value={draft.committee ?? NONE} onChange={field('committee')} error={e('committee')} />;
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
      kind={{ isSpeaker: true }}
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
            {committee}
            {program}
            {updates}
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
          {committee}
          <div className="rounded-xl border border-line p-4">{comments}</div>
          {program}
          {updates}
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
          <Button size="sm" variant="ghost" onClick={() => onNewProfile(-1)} icon={<UserPlus className="size-3.5" />}>Novo palestrante</Button>
          <Button size="sm" variant="secondary" onClick={() => onChange([...value, { id: uid('sp'), name: '', role: '', affiliation: '', hue: '#6C8CFF' }])} icon={<Plus className="size-3.5" />}>Adicionar</Button>
        </div>
      </div>
      <p className="mb-3 text-xs text-muted">Palestrantes são usuários marcados como “Palestrante” em Usuários, com perfil público (foto, biografia e links). Escolha um da lista ou crie um novo.</p>
      {value.length === 0 && <p className="text-xs text-muted">Nenhum palestrante adicionado.</p>}
      <div className="space-y-2">
        {value.map((s, i) => (
          <div key={s.id} className="grid grid-cols-[1fr_1fr_auto_auto] items-center gap-2">
            <Select value={s.profileId ?? ''} onChange={(x) => (x.target.value === '__new' ? onNewProfile(i) : pickProfile(i, x.target.value))} className={`h-8 text-xs ${showMissing && !s.profileId ? 'border-danger' : ''}`} aria-label="Perfil do palestrante">
              <option value="">{s.name ? `Escolha o perfil de ${s.name}…` : 'Escolha o perfil…'}</option>
              {profiles.filter((p) => p.isSpeaker || p.id === s.profileId).map((p) => <option key={p.id} value={p.id}>{p.name}{p.affiliation ? ` — ${p.affiliation}` : ''}</option>)}
              <option value="__new">+ Criar novo palestrante…</option>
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

const ScheduleEditor = memo(function ScheduleEditor({ value, speakers, onChange, startsAt, endsAt, error }: { value: ScheduleItem[]; speakers: Speaker[]; onChange: (v: ScheduleItem[]) => void; startsAt: string; endsAt: string; error?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const patch = (i: number, p: Partial<ScheduleItem>) => onChange(value.map((y, j) => (j === i ? { ...y, ...p } : y)));
  const range = { startsAt, endsAt };
  const days = eventDays(range);
  const multi = days.length > 1;
  const cols = multi ? 'grid-cols-[150px_90px_1fr_140px_auto_auto]' : 'grid-cols-[90px_1fr_140px_auto_auto]';
  return (
    <div className="rounded-xl border border-line p-4">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-[13px] font-medium">Programação</p>
        <Button size="sm" variant="secondary" onClick={() => onChange([...value, { id: uid('sc'), time: '19:00', title: '', ...(multi && value.length && { date: value[value.length - 1]!.date }) }])} icon={<Plus className="size-3.5" />}>Adicionar</Button>
      </div>
      <p className="mb-3 text-xs text-muted">
        {multi ? 'O evento dura mais de um dia: escolha o dia de cada atividade. ' : ''}Abra uma atividade (seta) para escrever a descrição, que aparece quando o visitante clica nela.
      </p>
      <div className="space-y-2">
        {value.map((s, i) => (
          <div key={s.id} className="rounded-lg">
            <div className={`grid ${cols} items-center gap-2`}>
              {multi && (
                <Select value={s.date || days[0]} onChange={(x) => patch(i, { date: x.target.value })} className={`h-8 text-xs ${s.date && !days.includes(s.date) ? 'border-danger' : ''}`} aria-label="Dia">
                  {s.date && !days.includes(s.date) && <option value={s.date}>{s.date} (fora do período)</option>}
                  {days.map((d) => <option key={d} value={d}>{dateLabel(d, true)}</option>)}
                </Select>
              )}
              <Input type="time" value={s.time} onChange={(x) => patch(i, { time: x.target.value })} className="h-8 text-xs" aria-label="Horário" />
              <Input value={s.title} placeholder="Atividade" onChange={(x) => patch(i, { title: x.target.value })} className="h-8 text-xs" aria-label="Atividade" />
              <Select value={s.speakerId ?? ''} onChange={(x) => patch(i, { speakerId: x.target.value || undefined })} className="h-8 text-xs" aria-label="Palestrante">
                <option value="">—</option>
                {speakers.map((sp) => <option key={sp.id} value={sp.id}>{sp.name || 'Sem nome'}</option>)}
              </Select>
              <button type="button" onClick={() => setOpen(open === s.id ? null : s.id)} className={`px-1 transition hover:text-fg ${s.description?.trim() ? 'text-accent' : 'text-muted'}`} aria-expanded={open === s.id} aria-label={open === s.id ? 'Fechar descrição' : 'Editar descrição'} title="Descrição">
                <ChevronDown className={`size-4 transition-transform ${open === s.id ? 'rotate-180' : ''}`} />
              </button>
              <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="px-1 text-muted hover:text-danger" aria-label="Remover atividade"><X className="size-4" /></button>
            </div>
            {open === s.id && (
              <Textarea value={s.description ?? ''} onChange={(x) => patch(i, { description: x.target.value })} placeholder="Descrição da atividade: o que vai acontecer, materiais, sala…" className="mt-2 min-h-20 text-xs" aria-label={`Descrição de ${s.title || 'atividade'}`} autoFocus />
            )}
          </div>
        ))}
      </div>
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
});

/** News, notices and links shown at the top of the event page. */
const UpdatesEditor = memo(function UpdatesEditor({ value, onChange, error }: { value: EventUpdate[]; onChange: (v: EventUpdate[]) => void; error?: string }) {
  const patch = (i: number, p: Partial<EventUpdate>) => onChange(value.map((u, j) => (j === i ? { ...u, ...p } : u)));
  return (
    <div className="rounded-xl border border-line p-4">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-[13px] font-medium">Avisos e notícias do evento</p>
        <Button size="sm" variant="secondary" onClick={() => onChange([{ id: uid('upd'), title: '', createdAt: new Date().toISOString() }, ...value])} icon={<Plus className="size-3.5" />}>Novo aviso</Button>
      </div>
      <p className="mb-3 text-xs text-muted">Aparecem no topo da página do evento, do mais novo para o mais antigo: mudanças de sala, notícias, links para inscrições, gravações…</p>
      {!value.length && <p className="text-xs text-muted">Nenhum aviso publicado.</p>}
      <div className="space-y-3">
        {value.map((u, i) => (
          <div key={u.id} className="space-y-2 rounded-lg border border-line p-3">
            <div className="flex items-center gap-2">
              <Input value={u.title} placeholder="Título do aviso" onChange={(x) => patch(i, { title: x.target.value })} className="h-8 text-xs" aria-label="Título do aviso" invalid={!!error && u.title.trim().length < 2} />
              <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="px-1 text-muted hover:text-danger" aria-label="Remover aviso"><X className="size-4" /></button>
            </div>
            <Textarea value={u.body ?? ''} placeholder="Texto (opcional)" onChange={(x) => patch(i, { body: x.target.value })} className="min-h-16 text-xs" aria-label="Texto do aviso" />
            <div className="grid gap-2 sm:grid-cols-[1fr_180px]">
              <Input value={u.url ?? ''} placeholder="Link (opcional): https://…" onChange={(x) => patch(i, { url: x.target.value })} className="h-8 text-xs" aria-label="Link do aviso" invalid={!!u.url && !/^(https?:\/\/|\/)/i.test(u.url.trim())} />
              <Input value={u.linkLabel ?? ''} placeholder="Texto do link" onChange={(x) => patch(i, { linkLabel: x.target.value })} className="h-8 text-xs" aria-label="Texto do link" disabled={!u.url} />
            </div>
          </div>
        ))}
      </div>
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
});

const ROLE_ORDER: CommitteeRole[] = ['coordinator', 'vice', 'member'];

/** Organizing committee: accounts from Usuários, as coordinator, vice-coordinator or member. */
const CommitteeEditor = memo(function CommitteeEditor({ value, onChange, error }: { value: CommitteeMember[]; onChange: (v: CommitteeMember[]) => void; error?: string }) {
  const { can } = useAuth();
  const allowed = can('users:view');
  const users = useQuery(() => (allowed ? usersService.list() : Promise.resolve([] as User[])), [allowed], ['users']);
  const byId = new Map((users.data ?? []).map((u) => [u.id, u]));
  const sorted = (users.data ?? []).filter((u) => u.status !== 'suspended').sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const taken = (role: CommitteeRole, except?: string) => value.some((m) => m.role === role && m.id !== except);
  const add = (role: CommitteeRole) => onChange([...value, { id: uid('cm'), userId: '', role, name: '' }]);
  const patch = (id: string, p: Partial<CommitteeMember>) => onChange(value.map((m) => (m.id === id ? { ...m, ...p } : m)));
  const pick = (id: string, userId: string) => patch(id, { userId, name: byId.get(userId)?.name ?? '' });
  const rows = [...value].sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));

  return (
    <div className="rounded-xl border border-line p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-medium">Comissão organizadora</p>
        <div className="flex flex-wrap gap-2">
          {!taken('coordinator') && <Button size="sm" variant="ghost" onClick={() => add('coordinator')} icon={<Plus className="size-3.5" />}>Coordenador(a)</Button>}
          {!taken('vice') && <Button size="sm" variant="ghost" onClick={() => add('vice')} icon={<Plus className="size-3.5" />}>Vice</Button>}
          <Button size="sm" variant="secondary" onClick={() => add('member')} icon={<Plus className="size-3.5" />}>Membro</Button>
        </div>
      </div>
      <p className="mb-3 text-xs text-muted">Escolha contas cadastradas em Usuários. A comissão aparece na página do evento e, como a organização, controla a sala Ao Vivo, fixa comentários e vê quem assistiu online.</p>
      {!allowed && <p className="mb-3 text-xs text-warning">Seu papel não pode ver a lista de usuários; peça a um administrador para montar a comissão.</p>}
      {!value.length && <p className="text-xs text-muted">Nenhuma pessoa na comissão.</p>}
      <div className="space-y-2">
        {rows.map((m) => {
          const u = byId.get(m.userId);
          const used = new Set(value.filter((x) => x.id !== m.id).map((x) => x.userId));
          return (
            <div key={m.id} className="grid grid-cols-[150px_1fr_auto_auto] items-center gap-2">
              <Select value={m.role} onChange={(x) => patch(m.id, { role: x.target.value as CommitteeRole })} className="h-8 text-xs" aria-label="Função na comissão">
                {ROLE_ORDER.map((r) => <option key={r} value={r} disabled={r !== 'member' && taken(r, m.id)}>{COMMITTEE_ROLE_LABEL[r]}</option>)}
              </Select>
              <Select value={m.userId} onChange={(x) => pick(m.id, x.target.value)} className={`h-8 text-xs ${error && !m.userId ? 'border-danger' : ''}`} aria-label="Conta" disabled={!allowed}>
                <option value="">Escolha a pessoa…</option>
                {m.userId && !u && <option value={m.userId}>{m.name || 'Conta selecionada'}</option>}
                {sorted.filter((x) => !used.has(x.id)).map((x) => <option key={x.id} value={x.id}>{x.name} — {x.email}</option>)}
              </Select>
              {m.userId ? <Avatar name={u?.name ?? m.name} hue={u?.hue ?? '#6C8CFF'} src={u?.avatar} size={28} /> : <span className="size-7" />}
              <button type="button" onClick={() => onChange(value.filter((x) => x.id !== m.id))} className="px-1 text-muted hover:text-danger" aria-label="Remover da comissão"><X className="size-4" /></button>
            </div>
          );
        })}
      </div>
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
});
