import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft, Award, BookOpen, CheckCircle2, ChevronDown, Clock, FileQuestion, GraduationCap, Lock, LogIn, PlayCircle, Send, Timer, Users,
} from 'lucide-react';
import type { Course, CourseLesson, ExamQuestion } from '@/types';
import { coursesService } from '@/services/courses';
import { useQuery } from '@/hooks/useQuery';
import { useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useToast } from '@/contexts/ToastContext';
import { ShareButtons } from '@/components/content/Share';
import { Avatar, SmartImage } from '@/components/ui/Misc';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Form';
import { ArticleSkeleton, ErrorState } from '@/components/ui/States';
import { EASE } from '@/animations/variants';
import { formatDate } from '@/utils/format';
import { formatHours } from '@/utils/certificates';
import { parseVideoUrl } from '@/utils/video';
import { personTo } from '@/utils/people';
import { cn } from '@/utils/cn';
import { allLessonsDone, ATTEMPT_STATUS, courseState, formatClock, formatMinutes, formatScore, lessonDone, PING_EVERY_SECONDS } from '@/utils/courses';
import NotFound from './NotFound';

type Me = NonNullable<Course['me']>;

export default function CourseDetail() {
  const { slug = '' } = useParams();
  const { pathname } = useLocation();
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const { data: course, loading, error, refetch } = useQuery(() => coursesService.get(slug), [slug, user?.id], ['courses']);
  // progress pings answer with the enrollment: kept here so the page doesn't reload on every ping
  const [meOverride, setMeOverride] = useState<Me | null>(null);
  useEffect(() => setMeOverride(null), [course]);
  const [openLesson, setOpenLesson] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useDocumentTitle(course?.title ?? 'Curso');

  if (error && (error as { status?: number }).status === 404) return <NotFound />;
  if (error) return <div className="shell pt-40"><ErrorState message={error.message} onRetry={refetch} /></div>;
  if (loading || !course) return <div className="shell pt-40"><ArticleSkeleton /></div>;

  const me = meOverride ?? course.me ?? null;
  const enrolled = !!me && me.enrollment.status !== 'withdrawn';
  const progress = me?.enrollment.progress ?? {};
  const done = course.lessons.filter((l) => lessonDone(l, progress)).length;
  const pct = course.lessons.length ? Math.round((done / course.lessons.length) * 100) : 0;
  const completed = me?.enrollment.status === 'completed';
  const state = courseState(course);
  const responsible = course.responsible;
  const examCount = course.examCount ?? course.exam.length;

  const enroll = async () => {
    setBusy(true);
    try {
      await coursesService.enroll(course.id);
      toast({ title: 'Inscrição feita', description: 'Abra a primeira aula para começar. O tempo de cada aula é contado enquanto ela está aberta.' });
      refetch();
    } catch (e) {
      toast({ title: 'Não foi possível se inscrever', description: (e as Error).message, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const withdraw = async () => {
    if (!(await confirm({ title: 'Sair do curso?', description: 'Seu progresso fica guardado: se voltar a se inscrever, continua de onde parou.', confirmLabel: 'Sair do curso' }))) return;
    try {
      await coursesService.withdraw(course.id);
      toast({ title: 'Você saiu do curso', variant: 'info' });
      refetch();
    } catch (e) {
      toast({ title: 'Não foi possível sair', description: (e as Error).message, variant: 'error' });
    }
  };
  const claim = async () => {
    try {
      await coursesService.claimCertificate(course.id);
      toast({ title: 'Certificado emitido' });
      refetch();
    } catch (e) {
      toast({ title: 'Não foi possível emitir', description: (e as Error).message, variant: 'error' });
    }
  };

  const facts = [
    { icon: BookOpen, label: 'Aulas', value: `${course.lessons.length} ${course.lessons.length === 1 ? 'aula' : 'aulas'}${course.totalMinutes ? ` · ${formatMinutes(course.totalMinutes)} no mínimo` : ''}` },
    course.hours != null && { icon: Clock, label: 'Carga horária', value: formatHours(course.hours) },
    { icon: FileQuestion, label: 'Prova final', value: examCount ? `${examCount} ${examCount === 1 ? 'questão' : 'questões'} · nota mínima ${course.passingScore}` : 'Sem prova: conclua as aulas' },
    { icon: Award, label: 'Certificado', value: course.certificateEnabled ? 'Emitido ao concluir, com código de verificação' : 'Este curso não emite certificado' },
    course.canManage && course.enrolledCount != null && { icon: Users, label: 'Alunos', value: String(course.enrolledCount) },
  ].filter(Boolean) as { icon: typeof Clock; label: string; value: string }[];

  return (
    <article className="shell pt-32 md:pt-40">
      <Link to="/cursos" className="mb-8 inline-flex items-center gap-2 text-sm text-muted transition hover:text-fg"><ArrowLeft className="size-4" /> Cursos</Link>
      <div className="grid gap-10 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0">
          <motion.header initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: EASE }}>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={state.tone} dot>{state.label}</Badge>
              {course.tags.map((t) => <span key={t} className="rounded-md border border-line px-2 py-0.5 font-mono text-[11px] text-muted">#{t}</span>)}
            </div>
            <h1 className="mt-5 font-display text-[clamp(2rem,5vw,3.2rem)] leading-[1.05] font-semibold tracking-[-0.03em]">{course.title}</h1>
            {course.summary && <p className="mt-5 text-lg leading-relaxed text-muted">{course.summary}</p>}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-y border-line py-4">
              {responsible ? (
                <div className="flex items-center gap-3">
                  <Avatar name={responsible.name} hue={responsible.hue} src={responsible.avatar} size={48} />
                  <div className="text-sm">
                    <p className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Responsável</p>
                    <p className="font-medium">{personTo(responsible) ? <Link to={personTo(responsible)!} className="hover:text-primary">{responsible.name}</Link> : responsible.name}</p>
                    {course.instructors.length > 0 && <p className="text-xs text-muted">Com {course.instructors.join(', ')}</p>}
                  </div>
                </div>
              ) : <span className="font-mono text-[11px] text-muted">Publicado em {formatDate(course.createdAt)}</span>}
              <ShareButtons title={course.title} />
            </div>
          </motion.header>

          {course.cover && <SmartImage src={course.cover} alt="" className="mt-8 aspect-[16/7] overflow-hidden rounded-2xl" priority />}
          {course.description && <div className="mt-8 text-[16.5px] leading-relaxed whitespace-pre-line text-fg/90">{course.description}</div>}

          <section className="mt-12" aria-labelledby="aulas">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <h2 id="aulas" className="font-display text-2xl font-semibold">Aulas</h2>
              {enrolled && <span className="font-mono text-xs text-muted">{done}/{course.lessons.length} concluídas</span>}
            </div>
            {course.lessons.length === 0 ? (
              <p className="text-sm text-muted">As aulas deste curso ainda estão sendo preparadas.</p>
            ) : (
              <ol className="space-y-3">
                {course.lessons.map((l, i) => (
                  <LessonItem
                    key={l.id}
                    index={i}
                    lesson={l}
                    course={course}
                    enrolled={enrolled}
                    seconds={progress[l.id]?.seconds ?? 0}
                    done={lessonDone(l, progress)}
                    open={openLesson === l.id}
                    onToggle={() => setOpenLesson(openLesson === l.id ? null : l.id)}
                    onProgress={(m, finished) => {
                      setMeOverride(m);
                      if (finished) {
                        toast({ title: 'Aula concluída', description: allLessonsDone(course.lessons, m.enrollment.progress) ? (examCount ? 'Você concluiu todas as aulas: a prova final foi liberada.' : 'Você concluiu o curso!') : undefined });
                        if (m.enrollment.status === 'completed') refetch();
                      }
                    }}
                  />
                ))}
              </ol>
            )}
          </section>

          {examCount > 0 && (
            <ExamSection course={course} me={me} enrolled={enrolled} lessonsDone={allLessonsDone(course.lessons, progress)} onSubmitted={() => refetch()} />
          )}
        </div>

        <aside className="space-y-5 lg:sticky lg:top-28 lg:self-start">
          <dl className="panel space-y-4 p-5">
            {facts.map(({ icon: Icon, label, value }) => (
              <div key={label} className="flex gap-3">
                <Icon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                <div className="min-w-0">
                  <dt className="font-mono text-[10px] tracking-[0.12em] text-muted uppercase">{label}</dt>
                  <dd className="text-sm">{value}</dd>
                </div>
              </div>
            ))}
          </dl>

          <section className="panel p-5" aria-labelledby="inscricao-curso">
            <h2 id="inscricao-curso" className="font-display text-lg font-semibold">Sua inscrição</h2>
            {enrolled ? (
              <div className="mt-3 space-y-4">
                <div>
                  <div className="mb-1.5 flex justify-between text-xs text-muted"><span>Aulas concluídas</span><span className="font-mono">{pct}%</span></div>
                  <div className="h-2 overflow-hidden rounded-full bg-fg/10" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso do curso">
                    <motion.div className="h-full rounded-full bg-[linear-gradient(90deg,var(--primary),var(--accent))]" initial={false} animate={{ width: `${pct}%` }} transition={{ duration: 0.6, ease: EASE }} />
                  </div>
                </div>
                {completed ? (
                  <div className="space-y-3">
                    <p className="flex items-center gap-2 text-sm text-success"><CheckCircle2 className="size-4" /> Curso concluído{me?.enrollment.completedAt ? ` em ${formatDate(me.enrollment.completedAt)}` : ''}.</p>
                    {me?.certificate ? (
                      <Button to={`/certificados/${me.certificate.id}`} className="w-full" icon={<Award className="size-4" />}>Ver certificado</Button>
                    ) : course.certificateEnabled ? (
                      <Button onClick={claim} className="w-full" icon={<Award className="size-4" />}>Emitir certificado</Button>
                    ) : null}
                  </div>
                ) : (
                  <>
                    <p className="text-sm text-muted">{examCount ? 'Conclua todas as aulas para liberar a prova final.' : 'Conclua todas as aulas para receber o certificado.'}</p>
                    <Button variant="ghost" size="sm" onClick={withdraw}>Sair do curso</Button>
                  </>
                )}
              </div>
            ) : course.status !== 'published' ? (
              <p className="mt-3 text-sm text-muted">{course.status === 'draft' ? 'Este curso é um rascunho e ainda não recebe inscrições.' : 'As inscrições para este curso estão encerradas.'}</p>
            ) : !user ? (
              <div className="mt-3">
                <p className="text-sm text-muted">Entre na sua conta para se inscrever, assistir às aulas e fazer a prova.</p>
                <div className="mt-4 flex gap-2">
                  <Button to="/login" state={{ from: pathname }} icon={<LogIn className="size-4" />}>Entrar</Button>
                  <Button to="/cadastro" variant="secondary">Criar conta</Button>
                </div>
              </div>
            ) : (
              <div className="mt-3 space-y-4">
                <p className="text-sm text-muted">{me ? 'Você já fez este curso antes: seu progresso foi guardado.' : 'Gratuito. Seu nome no certificado é o da sua conta.'}</p>
                <Button className="w-full" loading={busy} onClick={enroll} icon={<GraduationCap className="size-4" />}>{me ? 'Voltar ao curso' : 'Inscrever-se no curso'}</Button>
              </div>
            )}
            {course.canManage && <p className="mt-4 border-t border-line pt-3 text-xs text-muted">Você gerencia este curso: <Link to={`/admin/cursos/${course.id}/editar`} className="text-primary hover:underline">editar</Link> ou ver alunos e provas no <Link to="/admin/cursos" className="text-primary hover:underline">painel → Cursos</Link>.</p>}
          </section>
        </aside>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ lessons */

function LessonItem({ index, lesson, course, enrolled, seconds, done, open, onToggle, onProgress }: {
  index: number; lesson: CourseLesson; course: Course; enrolled: boolean; seconds: number; done: boolean; open: boolean;
  onToggle: () => void; onProgress: (me: Me, finished: boolean) => void;
}) {
  const locked = lesson.locked || (!enrolled && !course.canManage);
  const required = lesson.minutes * 60;
  return (
    <li className={cn('panel overflow-hidden transition-colors', open && 'border-line-strong')}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-4 p-4 text-left transition hover:bg-fg/[0.03] sm:p-5">
        <span className={cn('grid size-9 shrink-0 place-items-center rounded-full font-mono text-sm', done ? 'bg-success/15 text-success' : 'bg-fg/[0.06] text-muted')}>
          {done ? <CheckCircle2 className="size-5" /> : index + 1}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{lesson.title}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 font-mono text-[11px] text-muted">
            {lesson.minutes > 0 && <span className="inline-flex items-center gap-1"><Timer className="size-3" /> mínimo {formatMinutes(lesson.minutes)}</span>}
            {!locked && lesson.videos.length > 0 && <span className="inline-flex items-center gap-1"><PlayCircle className="size-3" /> {lesson.videos.length} {lesson.videos.length === 1 ? 'vídeo' : 'vídeos'}</span>}
            {enrolled && !done && seconds > 0 && required > 0 && <span>{Math.min(100, Math.round((seconds / required) * 100))}% do tempo</span>}
          </span>
        </span>
        {locked && <Lock className="size-4 shrink-0 text-muted" aria-label="Disponível após a inscrição" />}
        <ChevronDown className={cn('size-5 shrink-0 text-muted transition-transform duration-300', open && 'rotate-180')} aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className="overflow-hidden">
            <div className="border-t border-line p-4 sm:p-6">
              {locked ? (
                <p className="flex items-center gap-2 text-sm text-muted"><Lock className="size-4" /> Inscreva-se no curso para assistir a esta aula.</p>
              ) : (
                <>
                  {enrolled && <LessonTimer course={course} lesson={lesson} seconds={seconds} done={done} onProgress={onProgress} />}
                  {lesson.videos.map((v, i) => <LessonVideo key={`${v}-${i}`} url={v} title={`${lesson.title} — vídeo ${i + 1}`} />)}
                  {lesson.content ? (
                    <div className="mt-5 text-[15.5px] leading-relaxed whitespace-pre-line text-fg/90">{lesson.content}</div>
                  ) : !lesson.videos.length && <p className="text-sm text-muted">Esta aula ainda não tem conteúdo.</p>}
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

function LessonVideo({ url, title }: { url: string; title: string }) {
  const v = parseVideoUrl(url);
  if (!v) return <a href={url} target="_blank" rel="noopener noreferrer" className="mt-4 block text-sm text-primary hover:underline">{url}</a>;
  return (
    <div className="mt-4 aspect-video overflow-hidden rounded-xl border border-line bg-black">
      {v.provider === 'file' ? (
        <video src={v.embed} controls preload="metadata" className="size-full" />
      ) : (
        // no autoplay: the lesson may have several videos
        <iframe src={v.embed.replace('autoplay=1', 'autoplay=0')} title={title} className="size-full" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" />
      )}
    </div>
  );
}

/**
 * Counts the time with the lesson open and the tab visible, and sends it to
 * the server every few seconds (the server only credits real elapsed time).
 */
function LessonTimer({ course, lesson, seconds, done, onProgress }: { course: Course; lesson: CourseLesson; seconds: number; done: boolean; onProgress: (me: Me, finished: boolean) => void }) {
  const required = lesson.minutes * 60;
  const [unsent, setUnsent] = useState(0);
  const [visible, setVisible] = useState(() => document.visibilityState === 'visible');
  const pending = useRef(0);
  const sending = useRef(false);
  const cb = useRef(onProgress);
  cb.current = onProgress;
  const doneRef = useRef(done);
  doneRef.current = done;

  const flush = (min = 1) => {
    const s = pending.current;
    if (s < min || sending.current || doneRef.current) return;
    sending.current = true;
    pending.current = 0;
    coursesService.ping(course.id, lesson.id, s)
      .then((m) => {
        setUnsent(pending.current);
        cb.current(m, !!m.enrollment.progress[lesson.id]?.completedAt);
      })
      .catch(() => { pending.current += s; })
      .finally(() => { sending.current = false; });
  };

  useEffect(() => {
    const on = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  useEffect(() => {
    if (done || !visible) return;
    const t = window.setInterval(() => {
      pending.current += 1;
      setUnsent(pending.current);
      const reached = seconds + pending.current >= required;
      if (pending.current >= PING_EVERY_SECONDS || reached) flush();
    }, 1000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, visible, seconds, required]);

  // closing the lesson (or leaving the page) sends what was counted
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => flush(3), []);

  const total = Math.min(required || 1, seconds + unsent);
  const pct = required ? Math.min(100, (total / required) * 100) : 100;
  return (
    <div className={cn('mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border p-3 text-sm', done ? 'border-success/30 bg-success/[0.06]' : 'border-line bg-fg/[0.02]')}>
      {done ? (
        <span className="flex items-center gap-2 text-success"><CheckCircle2 className="size-4" /> Aula concluída</span>
      ) : (
        <>
          <span className="flex items-center gap-2 font-mono tabular-nums"><Timer className={cn('size-4', visible ? 'text-primary' : 'text-muted')} /> {formatClock(total)} / {formatClock(required)}</span>
          <span className="h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-fg/10" aria-hidden>
            <span className="block h-full rounded-full bg-primary transition-[width] duration-1000 ease-linear" style={{ width: `${pct}%` }} />
          </span>
          <span className="w-full text-xs text-muted">{visible ? 'O tempo conta enquanto esta aula fica aberta. Ao atingir o mínimo, ela é concluída automaticamente.' : 'Pausado: volte para esta aba para continuar contando.'}</span>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ exam */

function ExamSection({ course, me, enrolled, lessonsDone, onSubmitted }: { course: Course; me: Me | null; enrolled: boolean; lessonsDone: boolean; onSubmitted: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [answers, setAnswers] = useState<Record<string, number | string>>({});
  const [sending, setSending] = useState(false);
  const attempts = me?.attempts ?? [];
  const passed = attempts.some((a) => a.status === 'passed');
  const pending = attempts.some((a) => a.status === 'pending');
  const canTake = enrolled && lessonsDone && !passed && !pending && course.exam.length > 0;
  const unanswered = course.exam.filter((q) => (q.kind === 'choice' ? typeof answers[q.id] !== 'number' : !String(answers[q.id] ?? '').trim())).length;

  const submit = async () => {
    if (!(await confirm({
      title: 'Enviar a prova?',
      description: unanswered ? `Há ${unanswered} ${unanswered === 1 ? 'questão sem resposta' : 'questões sem resposta'}, que valem zero. Depois de enviar não dá para mudar as respostas.` : 'Depois de enviar não dá para mudar as respostas.',
      confirmLabel: 'Enviar prova',
    }))) return;
    setSending(true);
    try {
      const { attempt } = await coursesService.submitExam(course.id, answers);
      setAnswers({});
      toast(
        attempt.status === 'pending'
          ? { title: 'Prova enviada', description: 'As respostas por extenso vão para correção. Você recebe uma notificação com o resultado.' }
          : attempt.status === 'passed'
            ? { title: `Aprovado(a) com nota ${formatScore(attempt.score ?? 0)}!`, description: course.certificateEnabled ? 'Seu certificado já está disponível.' : undefined }
            : { title: `Nota ${formatScore(attempt.score ?? 0)}`, description: `A nota mínima é ${course.passingScore}. Revise as aulas e tente de novo.`, variant: 'error' },
      );
      onSubmitted();
    } catch (e) {
      toast({ title: 'Não foi possível enviar', description: (e as Error).message, variant: 'error' });
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="mt-14" aria-labelledby="prova">
      <h2 id="prova" className="flex items-center gap-2 font-display text-2xl font-semibold"><FileQuestion className="size-6 text-accent" /> Prova final</h2>
      <p className="mt-2 text-sm text-muted">
        {course.examCount} {course.examCount === 1 ? 'questão' : 'questões'} · nota mínima {course.passingScore} de 100. Múltipla escolha é corrigida na hora; respostas por extenso, pela equipe do curso.
      </p>

      {attempts.length > 0 && (
        <ul className="mt-5 space-y-3">
          {attempts.map((a) => (
            <li key={a.id} className="panel p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm">Tentativa de {formatDate(a.submittedAt)}{a.score != null && <> · nota <strong className="font-mono">{formatScore(a.score)}</strong></>}</span>
                <Badge tone={ATTEMPT_STATUS[a.status].tone} dot>{ATTEMPT_STATUS[a.status].label}</Badge>
              </div>
              {a.feedback && <p className="mt-3 rounded-lg bg-fg/[0.03] p-3 text-sm whitespace-pre-line"><span className="mb-1 block font-mono text-[10px] tracking-[0.12em] text-muted uppercase">Comentário da correção</span>{a.feedback}</p>}
            </li>
          ))}
        </ul>
      )}

      {!enrolled ? (
        <p className="mt-5 flex items-center gap-2 text-sm text-muted"><Lock className="size-4" /> Inscreva-se e conclua as aulas para fazer a prova.</p>
      ) : passed ? null : pending ? (
        <p className="mt-5 text-sm text-muted">Sua prova está em correção. Você recebe uma notificação quando sair o resultado.</p>
      ) : !lessonsDone ? (
        <p className="mt-5 flex items-center gap-2 text-sm text-muted"><Lock className="size-4" /> A prova é liberada quando todas as aulas estiverem concluídas.</p>
      ) : canTake && (
        <form className="mt-6 space-y-5" onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
          {attempts.some((a) => a.status === 'failed') && <p className="text-sm text-muted">Você pode tentar de novo.</p>}
          {course.exam.map((q, i) => <QuestionField key={q.id} index={i} q={q} value={answers[q.id]} onChange={(v) => setAnswers((s) => ({ ...s, [q.id]: v }))} />)}
          <div className="flex flex-wrap items-center justify-end gap-3">
            {unanswered > 0 && <span className="text-xs text-muted">{unanswered} sem resposta</span>}
            <Button type="submit" loading={sending} icon={<Send className="size-4" />}>Enviar prova</Button>
          </div>
        </form>
      )}
    </section>
  );
}

function QuestionField({ index, q, value, onChange }: { index: number; q: ExamQuestion; value: number | string | undefined; onChange: (v: number | string) => void }) {
  const name = `q-${q.id}`;
  return (
    <fieldset className="panel p-5">
      <legend className="sr-only">Questão {index + 1}</legend>
      <p className="flex items-start justify-between gap-3">
        <span className="font-medium whitespace-pre-line"><span className="mr-2 font-mono text-sm text-muted">{index + 1}.</span>{q.prompt}</span>
        <span className="shrink-0 font-mono text-[11px] text-muted">{formatScore(q.points)} {q.points === 1 ? 'ponto' : 'pontos'}</span>
      </p>
      {q.kind === 'choice' ? (
        <div className="mt-4 space-y-2" role="radiogroup">
          {q.options.map((o, i) => (
            <label key={i} className={cn('flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition', value === i ? 'border-primary/60 bg-primary/[0.07]' : 'border-line hover:border-line-strong')}>
              <input type="radio" name={name} checked={value === i} onChange={() => onChange(i)} className="mt-0.5 accent-[var(--primary)]" />
              <span><span className="mr-1.5 font-mono text-muted">{String.fromCharCode(97 + i)})</span>{o}</span>
            </label>
          ))}
        </div>
      ) : (
        <Textarea className="mt-4" rows={6} maxLength={8000} value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)} placeholder="Escreva sua resposta" aria-label={`Resposta da questão ${index + 1}`} />
      )}
    </fieldset>
  );
}
