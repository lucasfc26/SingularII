import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowUp, CheckCircle2, ChevronDown, CircleDot, ExternalLink, ListChecks, PenLine, Plus, Timer, Trash2, Video, X } from 'lucide-react';
import type { Course, CourseLesson, ExamQuestion } from '@/types';
import { coursesService, validateCourse, type CourseInput } from '@/services/courses';
import { useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useToast } from '@/contexts/ToastContext';
import { EditorBar, NoPermission, Section } from '@/components/admin/AdminUI';
import { CoverField, TagInput } from '@/components/admin/Fields';
import { Button } from '@/components/ui/Button';
import { Field, Input, Select, Switch, Textarea } from '@/components/ui/Form';
import { ErrorState, Skeleton } from '@/components/ui/States';
import { EASE } from '@/animations/variants';
import { formatHours } from '@/utils/certificates';
import { courseHours, formatMinutes, totalPoints } from '@/utils/courses';
import { parseVideoUrl } from '@/utils/video';
import { uid } from '@/utils/format';
import { cn } from '@/utils/cn';

const empty = (): CourseInput => ({
  title: '', summary: '', description: '', cover: '', tags: [], instructors: [], workloadHours: null, passingScore: 70, certificateEnabled: true, status: 'draft',
  lessons: [newLesson()], exam: [],
});
function newLesson(): CourseLesson {
  return { id: uid('les'), title: '', content: '', videos: [], minutes: 5 };
}
const newQuestion = (kind: ExamQuestion['kind']): ExamQuestion =>
  kind === 'choice' ? { id: uid('q'), kind, prompt: '', options: ['', '', ''], correct: 0, points: 1 } : { id: uid('q'), kind, prompt: '', guidance: '', points: 2 };
const toInput = (c: Course): CourseInput => ({
  title: c.title, summary: c.summary, description: c.description, cover: c.cover, tags: c.tags, instructors: c.instructors, workloadHours: c.workloadHours ?? null,
  passingScore: c.passingScore, certificateEnabled: c.certificateEnabled, status: c.status, lessons: c.lessons.map(({ locked: _l, ...l }) => l), exam: c.exam,
});
const move = <T,>(xs: T[], i: number, d: -1 | 1) => {
  const j = i + d;
  if (j < 0 || j >= xs.length) return xs;
  const out = [...xs];
  [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
};

/** Panel → Cursos → new / edit: course data, lessons (collapsible) and the final exam. */
export default function CourseEditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const toast = useToast();
  const [draft, setDraft] = useState<CourseInput | null>(id ? null : empty());
  const [saved, setSaved] = useState<string>(() => (id ? '' : JSON.stringify(empty())));
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [openLesson, setOpenLesson] = useState<string | null>(null);
  const [slug, setSlug] = useState<string | null>(null);
  useDocumentTitle(id ? 'Editar curso' : 'Novo curso');

  useEffect(() => {
    if (!id) return;
    let alive = true;
    coursesService.get(id).then((c) => {
      if (!alive) return;
      const input = toInput(c);
      setSlug(c.slug);
      setDraft(input);
      setSaved(JSON.stringify(input));
    }).catch((e: Error) => alive && setLoadError(e));
    return () => { alive = false; };
  }, [id]);

  const dirty = !!draft && JSON.stringify(draft) !== saved;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const hours = useMemo(() => (draft ? courseHours(draft) : 0), [draft]);
  if (!can('courses:manage')) return <NoPermission what="criar cursos" />;
  if (loadError) return <ErrorState message={loadError.message} />;
  if (!draft) return <Skeleton className="h-96" />;

  const set = <K extends keyof CourseInput>(k: K, v: CourseInput[K]) => setDraft((d) => d && { ...d, [k]: v });
  const setLesson = (i: number, patch: Partial<CourseLesson>) => set('lessons', draft.lessons.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const setQuestion = (i: number, q: ExamQuestion) => set('exam', draft.exam.map((x, j) => (j === i ? q : x)));

  const save = async (status?: CourseInput['status']) => {
    const input = { ...draft, ...(status && { status }) };
    setFormError(null);
    try {
      if (input.title.trim().length < 3) throw new Error('Informe o título do curso.');
      validateCourse(input);
    } catch (e) {
      setFormError((e as Error).message);
      return;
    }
    setSaving(true);
    try {
      const c = id ? await coursesService.update(id, input) : await coursesService.create(input);
      const next = toInput(c);
      setSlug(c.slug);
      setDraft(next);
      setSaved(JSON.stringify(next));
      toast({ title: id ? 'Curso salvo' : next.status === 'draft' ? 'Rascunho criado' : 'Curso publicado' });
      if (!id) navigate(`/admin/cursos/${c.id}/editar`, { replace: true });
    } catch (e) {
      setFormError((e as Error).message);
      toast({ title: 'Não foi possível salvar', description: (e as Error).message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const examPoints = totalPoints(draft.exam);
  return (
    <>
      <EditorBar backTo="/admin/cursos" backLabel="Cursos" dirty={dirty} isNew={!id}>
        {slug && <Button variant="ghost" size="sm" icon={<ExternalLink className="size-4" />} onClick={() => window.open(`/cursos/${slug}`, '_blank')}>Ver no site</Button>}
        {draft.status === 'draft' && <Button variant="secondary" size="sm" loading={saving} onClick={() => save('published')}>Publicar</Button>}
        <Button size="sm" loading={saving} onClick={() => save()}>{id ? 'Salvar' : 'Criar curso'}</Button>
      </EditorBar>
      {formError && <p role="alert" className="mb-5 rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm text-danger">{formError}</p>}

      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-8">
          <div className="space-y-4">
            <Field label="Título" required>
              {(fid) => <Input id={fid} maxLength={160} value={draft.title} onChange={(e) => set('title', e.target.value)} placeholder="Ex.: Introdução à astronomia observacional" className="h-12 text-lg" />}
            </Field>
            <Field label="Resumo" hint={`${draft.summary.length}/400 · aparece no card do curso`}>
              {(fid) => <Textarea id={fid} rows={2} maxLength={400} value={draft.summary} onChange={(e) => set('summary', e.target.value)} />}
            </Field>
            <Field label="Apresentação" hint="Para quem é o curso, o que se aprende, como é a avaliação…">
              {(fid) => <Textarea id={fid} rows={6} maxLength={12000} value={draft.description} onChange={(e) => set('description', e.target.value)} />}
            </Field>
          </div>

          {/* ---------------------------------------------------------------- lessons */}
          <section aria-labelledby="ed-aulas">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="ed-aulas" className="font-display text-xl font-semibold">Aulas</h2>
                <p className="text-sm text-muted">Clique na seta para abrir cada aula. O tempo mínimo é contado enquanto o aluno está com a aula aberta.</p>
              </div>
              <span className="font-mono text-xs text-muted">{draft.lessons.length} aulas · {formatMinutes(draft.lessons.reduce((s, l) => s + (l.minutes || 0), 0))}</span>
            </div>
            <ol className="space-y-3">
              {draft.lessons.map((l, i) => {
                const open = openLesson === l.id;
                return (
                  <li key={l.id} className={cn('panel overflow-hidden', open && 'border-line-strong')}>
                    <div className="flex items-center gap-2 p-3">
                      <button type="button" onClick={() => setOpenLesson(open ? null : l.id)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left hover:bg-fg/[0.03]">
                        <ChevronDown className={cn('size-5 shrink-0 text-muted transition-transform duration-300', open ? 'rotate-0' : '-rotate-90')} aria-hidden />
                        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-fg/[0.06] font-mono text-xs text-muted">{i + 1}</span>
                        <span className="min-w-0 flex-1">
                          <span className={cn('block truncate font-medium', !l.title && 'text-muted italic')}>{l.title || 'Aula sem título'}</span>
                          <span className="flex gap-3 font-mono text-[11px] text-muted">
                            <span className="inline-flex items-center gap-1"><Timer className="size-3" /> {formatMinutes(l.minutes || 0)}</span>
                            {l.videos.length > 0 && <span className="inline-flex items-center gap-1"><Video className="size-3" /> {l.videos.length}</span>}
                          </span>
                        </span>
                      </button>
                      <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Subir aula" disabled={i === 0} onClick={() => set('lessons', move(draft.lessons, i, -1))}><ArrowUp className="size-4" /></Button>
                      <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Descer aula" disabled={i === draft.lessons.length - 1} onClick={() => set('lessons', move(draft.lessons, i, 1))}><ArrowDown className="size-4" /></Button>
                      <Button type="button" variant="ghost" size="icon" className="size-8 hover:text-danger" aria-label="Remover aula" onClick={() => set('lessons', draft.lessons.filter((x) => x.id !== l.id))}><Trash2 className="size-4" /></Button>
                    </div>
                    <AnimatePresence initial={false}>
                      {open && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25, ease: EASE }} className="overflow-hidden">
                          <div className="space-y-4 border-t border-line p-4">
                            <div className="grid gap-4 sm:grid-cols-[1fr_170px]">
                              <Field label="Título da aula" required>{(fid) => <Input id={fid} autoFocus maxLength={200} value={l.title} onChange={(e) => setLesson(i, { title: e.target.value })} />}</Field>
                              <Field label="Tempo mínimo (min)" hint="0 = sem tempo mínimo">
                                {(fid) => <Input id={fid} type="number" min={0} max={600} value={l.minutes} onChange={(e) => setLesson(i, { minutes: Math.max(0, Math.min(600, Math.round(Number(e.target.value) || 0))) })} />}
                              </Field>
                            </div>
                            <VideosEditor value={l.videos} onChange={(videos) => setLesson(i, { videos })} />
                            <Field label="Texto da aula" hint="Parágrafos separados por uma linha em branco.">
                              {(fid) => <Textarea id={fid} rows={10} maxLength={30000} value={l.content} onChange={(e) => setLesson(i, { content: e.target.value })} />}
                            </Field>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </li>
                );
              })}
            </ol>
            <Button type="button" variant="secondary" className="mt-3" icon={<Plus className="size-4" />} onClick={() => { const l = newLesson(); set('lessons', [...draft.lessons, l]); setOpenLesson(l.id); }}>Adicionar aula</Button>
          </section>

          {/* ---------------------------------------------------------------- exam */}
          <section aria-labelledby="ed-prova">
            <div className="mb-3">
              <h2 id="ed-prova" className="font-display text-xl font-semibold">Prova final</h2>
              <p className="text-sm text-muted">
                Liberada quando o aluno conclui todas as aulas. Múltipla escolha é corrigida na hora; respostas por extenso você corrige em <strong>Cursos → Alunos e provas</strong>. Sem questões, o curso é concluído ao terminar as aulas.
              </p>
            </div>
            <ol className="space-y-3">
              {draft.exam.map((q, i) => (
                <QuestionEditor
                  key={q.id}
                  index={i}
                  q={q}
                  onChange={(nq) => setQuestion(i, nq)}
                  onRemove={() => set('exam', draft.exam.filter((x) => x.id !== q.id))}
                  onMove={(d) => set('exam', move(draft.exam, i, d))}
                  first={i === 0}
                  last={i === draft.exam.length - 1}
                />
              ))}
            </ol>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button type="button" variant="secondary" icon={<ListChecks className="size-4" />} onClick={() => set('exam', [...draft.exam, newQuestion('choice')])}>Múltipla escolha</Button>
              <Button type="button" variant="secondary" icon={<PenLine className="size-4" />} onClick={() => set('exam', [...draft.exam, newQuestion('text')])}>Resposta por extenso</Button>
              {draft.exam.length > 0 && <span className="ml-auto font-mono text-xs text-muted">{draft.exam.length} questões · {String(examPoints).replace('.', ',')} pontos</span>}
            </div>
          </section>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-36 xl:self-start">
          <Section title="Publicação">
            <Select aria-label="Situação" value={draft.status} onChange={(e) => set('status', e.target.value as CourseInput['status'])}>
              <option value="draft">Rascunho — só você vê</option>
              <option value="published">Publicado — recebe inscrições</option>
              <option value="closed">Encerrado — visível, sem novas inscrições</option>
            </Select>
            <p className="text-xs text-muted">Alunos já inscritos continuam o curso mesmo depois de encerrado.</p>
          </Section>
          <Section title="Capa">
            <CoverField value={draft.cover} onChange={(v) => set('cover', v)} />
          </Section>
          <Section title="Certificado e avaliação">
            <Switch checked={draft.certificateEnabled} onChange={(v) => set('certificateEnabled', v)} label="Emitir certificado" description="Ao ser aprovado na prova (ou concluir as aulas, sem prova)." />
            <Field label="Nota mínima para aprovação (0–100)">
              {(fid) => <Input id={fid} type="number" min={0} max={100} value={draft.passingScore} onChange={(e) => set('passingScore', Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))))} />}
            </Field>
            <Field label="Carga horária do certificado (h)" hint={draft.workloadHours ? undefined : `Vazio = tempo mínimo das aulas (${formatHours(hours)})`}>
              {(fid) => <Input id={fid} type="number" min={0.5} step={0.5} value={draft.workloadHours ?? ''} onChange={(e) => set('workloadHours', e.target.value ? Math.max(0.5, Number(e.target.value)) : null)} placeholder={String(hours)} />}
            </Field>
          </Section>
          <Section title="Professores e tags">
            <Field label="Ministrado por" hint="Nomes impressos no certificado.">
              {() => <TagInput value={draft.instructors} onChange={(v) => set('instructors', v)} />}
            </Field>
            <Field label="Tags">
              {() => <TagInput value={draft.tags} onChange={(v) => set('tags', v)} suggestions={['astronomia', 'física moderna', 'python', 'cosmologia', 'ensino de física', 'iniciantes']} />}
            </Field>
          </Section>
        </aside>
      </div>
    </>
  );
}

function VideosEditor({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const add = () => {
    const v = url.trim();
    if (!v) return;
    if (!parseVideoUrl(v)) return setError('Cole um link do YouTube (youtube.com/watch?v=… ou youtu.be/…), do Vimeo ou de um arquivo de vídeo.');
    if (value.length >= 6) return setError('Use até 6 vídeos por aula.');
    onChange([...value, v]);
    setUrl('');
    setError(null);
  };
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium">Vídeos</p>
      {value.length > 0 && (
        <ul className="mb-2 space-y-1.5">
          {value.map((v, i) => {
            const p = parseVideoUrl(v);
            return (
              <li key={`${v}-${i}`} className="flex items-center gap-3 rounded-lg border border-line p-2">
                {p?.thumb ? <img src={p.thumb} alt="" className="h-10 w-16 shrink-0 rounded object-cover" /> : <span className="grid h-10 w-16 shrink-0 place-items-center rounded bg-fg/[0.06]"><Video className="size-4 text-muted" /></span>}
                <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted">{v}</span>
                <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Remover vídeo" onClick={() => onChange(value.filter((_, j) => j !== i))}><X className="size-4" /></Button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex gap-2">
        <Input value={url} onChange={(e) => { setUrl(e.target.value); setError(null); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} placeholder="https://www.youtube.com/watch?v=…" aria-label="Link do vídeo" invalid={!!error} />
        <Button type="button" variant="secondary" onClick={add} icon={<Plus className="size-4" />}>Anexar</Button>
      </div>
      {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  );
}

function QuestionEditor({ index, q, onChange, onRemove, onMove, first, last }: {
  index: number; q: ExamQuestion; onChange: (q: ExamQuestion) => void; onRemove: () => void; onMove: (d: -1 | 1) => void; first: boolean; last: boolean;
}) {
  const confirm = useConfirm();
  const switchKind = async (kind: ExamQuestion['kind']) => {
    if (kind === q.kind) return;
    if (q.prompt && !(await confirm({ title: 'Trocar o tipo da questão?', description: 'As alternativas ou a orientação de correção serão descartadas; o enunciado fica.', confirmLabel: 'Trocar' }))) return;
    onChange({ ...newQuestion(kind), id: q.id, prompt: q.prompt });
  };
  return (
    <li className="panel space-y-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid size-7 place-items-center rounded-full bg-fg/[0.06] font-mono text-xs text-muted">{index + 1}</span>
        <Select aria-label="Tipo da questão" value={q.kind} onChange={(e) => switchKind(e.target.value as ExamQuestion['kind'])} className="w-56">
          <option value="choice">Múltipla escolha</option>
          <option value="text">Resposta por extenso</option>
        </Select>
        <label className="flex items-center gap-2 text-sm text-muted">
          Pontos
          <Input type="number" min={0.5} max={100} step={0.5} value={q.points} onChange={(e) => onChange({ ...q, points: Math.max(0.5, Math.min(100, Number(e.target.value) || 0.5)) })} className="w-20" aria-label="Pontos da questão" />
        </label>
        <div className="ml-auto flex">
          <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Subir questão" disabled={first} onClick={() => onMove(-1)}><ArrowUp className="size-4" /></Button>
          <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Descer questão" disabled={last} onClick={() => onMove(1)}><ArrowDown className="size-4" /></Button>
          <Button type="button" variant="ghost" size="icon" className="size-8 hover:text-danger" aria-label="Remover questão" onClick={onRemove}><Trash2 className="size-4" /></Button>
        </div>
      </div>
      <Textarea rows={2} maxLength={2000} value={q.prompt} onChange={(e) => onChange({ ...q, prompt: e.target.value })} placeholder="Enunciado da questão" aria-label={`Enunciado da questão ${index + 1}`} />
      {q.kind === 'choice' ? (
        <div className="space-y-2" role="radiogroup" aria-label="Alternativa correta">
          <p className="text-xs text-muted">Marque a alternativa correta.</p>
          {q.options.map((o, i) => (
            <div key={i} className="flex items-center gap-2">
              <button
                type="button"
                role="radio"
                aria-checked={q.correct === i}
                aria-label={`Alternativa ${String.fromCharCode(97 + i)} é a correta`}
                onClick={() => onChange({ ...q, correct: i })}
                className={cn('grid size-8 shrink-0 place-items-center rounded-full border transition', q.correct === i ? 'border-success bg-success/15 text-success' : 'border-line text-muted hover:border-line-strong')}
              >
                {q.correct === i ? <CheckCircle2 className="size-4" /> : <CircleDot className="size-4 opacity-40" />}
              </button>
              <span className="w-4 font-mono text-sm text-muted">{String.fromCharCode(97 + i)})</span>
              <Input value={o} maxLength={500} onChange={(e) => onChange({ ...q, options: q.options.map((x, j) => (j === i ? e.target.value : x)) })} placeholder={`Alternativa ${String.fromCharCode(97 + i)}`} />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                aria-label="Remover alternativa"
                disabled={q.options.length <= 2}
                onClick={() => {
                  const options = q.options.filter((_, j) => j !== i);
                  const correct = q.correct === i ? 0 : (q.correct ?? 0) > i ? (q.correct ?? 0) - 1 : q.correct ?? 0;
                  onChange({ ...q, options, correct });
                }}
              >
                <X className="size-4" />
              </Button>
            </div>
          ))}
          {q.options.length < 8 && <Button type="button" variant="ghost" size="sm" icon={<Plus className="size-4" />} onClick={() => onChange({ ...q, options: [...q.options, ''] })}>Alternativa</Button>}
        </div>
      ) : (
        <Field label="Orientação para a correção (só a equipe vê)" hint="Resposta esperada, critérios, pontos-chave.">
          {(fid) => <Textarea id={fid} rows={3} maxLength={3000} value={q.guidance ?? ''} onChange={(e) => onChange({ ...q, guidance: e.target.value })} />}
        </Field>
      )}
    </li>
  );
}
