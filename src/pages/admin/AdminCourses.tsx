import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Award, CheckCircle2, ExternalLink, GraduationCap, Pencil, Plus, Trash2, Users, XCircle } from 'lucide-react';
import type { Course, CourseEnrollment, ExamAttempt } from '@/types';
import { coursesService } from '@/services/courses';
import { useQuery } from '@/hooks/useQuery';
import { useDocumentTitle } from '@/hooks/dom';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirm } from '@/contexts/ConfirmContext';
import { useToast } from '@/contexts/ToastContext';
import { useSiteSettings } from '@/contexts/SettingsContext';
import { AdminPageHeader, IconAction, NoPermission, RowActions, Table, Td, Th } from '@/components/admin/AdminUI';
import { Avatar } from '@/components/ui/Misc';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Form';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { formatDate } from '@/utils/format';
import { formatHours } from '@/utils/certificates';
import { ATTEMPT_STATUS, COURSE_STATUS, formatScore, verdict } from '@/utils/courses';
import { cn } from '@/utils/cn';

/** Panel → Cursos: courses with lessons and exam, students' progress and the exams to grade. */
export default function AdminCourses() {
  useDocumentTitle('Cursos');
  const { can } = useAuth();
  const { sectionOn } = useSiteSettings();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, refetch } = useQuery(() => coursesService.managed(), [], ['courses']);
  const [viewing, setViewing] = useState<Course | null>(null);

  if (!can('courses:manage')) return <NoPermission what="criar cursos" />;

  const remove = async (c: Course) => {
    if (!(await confirm({ title: 'Excluir este curso?', description: `“${c.title}”, as inscrições, as provas e os certificados emitidos por ele serão apagados.`, confirmLabel: 'Excluir' }))) return;
    try {
      await coursesService.remove(c.id);
      toast({ title: 'Curso excluído', variant: 'info' });
      refetch();
    } catch (e) {
      toast({ title: 'Não foi possível excluir', description: (e as Error).message, variant: 'error' });
    }
  };
  const items = data ?? [];

  return (
    <>
      <AdminPageHeader
        title="Cursos"
        description="Crie cursos com aulas (texto e vídeos do YouTube), um tempo mínimo em cada aula e uma prova final. Quem é aprovado recebe o certificado."
        actions={<Button to="/admin/cursos/novo" icon={<Plus className="size-4" />}>Novo curso</Button>}
      />
      {!sectionOn('courses') && (
        <p className="mb-6 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm text-warning">A página Cursos está desativada pelo superadministrador: visitantes não a veem. Você pode preparar os cursos mesmo assim.</p>
      )}

      {error ? (
        <ErrorState message={error.message} onRetry={refetch} />
      ) : loading && !data ? (
        <Skeleton className="h-48" />
      ) : items.length === 0 ? (
        <EmptyState icon={<GraduationCap className="size-6" />} title="Nenhum curso ainda" description="Monte as aulas, defina o tempo mínimo de cada uma e a prova final." action={<Button to="/admin/cursos/novo" icon={<Plus className="size-4" />}>Novo curso</Button>} />
      ) : (
        <Table>
          <thead>
            <tr><Th>Curso</Th><Th>Aulas</Th><Th>Prova</Th><Th>Situação</Th><Th>Alunos</Th><Th className="text-right">Ações</Th></tr>
          </thead>
          <tbody>
            {items.map((c) => (
              <tr key={c.id}>
                <Td>
                  <Link to={`/admin/cursos/${c.id}/editar`} className="font-medium hover:text-primary">{c.title}</Link>
                  <p className="mt-0.5 text-xs text-muted">{c.hours != null ? formatHours(c.hours) : ''}{c.certificateEnabled ? ' · com certificado' : ''}{c.responsible ? ` · ${c.responsible.name}` : ''}</p>
                </Td>
                <Td className="text-xs text-muted">{c.lessons.length}</Td>
                <Td className="text-xs text-muted">{c.examCount ? `${c.examCount} questões · mínimo ${c.passingScore}` : 'Sem prova'}</Td>
                <Td><Badge tone={COURSE_STATUS[c.status].tone} dot>{c.status === 'published' ? 'Publicado' : c.status === 'closed' ? 'Encerrado' : 'Rascunho'}</Badge></Td>
                <Td>
                  <button onClick={() => setViewing(c)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm transition hover:bg-fg/[0.06]">
                    <Users className="size-4 text-muted" /> {c.enrolledCount ?? 0}
                  </button>
                </Td>
                <Td>
                  <RowActions>
                    {c.status !== 'draft' && <IconAction label="Ver no site" onClick={() => window.open(`/cursos/${c.slug}`, '_blank')}><ExternalLink className="size-4" /></IconAction>}
                    <IconAction label="Alunos e provas" onClick={() => setViewing(c)}><Users className="size-4" /></IconAction>
                    <IconAction label="Editar" onClick={() => navigate(`/admin/cursos/${c.id}/editar`)}><Pencil className="size-4" /></IconAction>
                    <IconAction label="Excluir" danger onClick={() => remove(c)}><Trash2 className="size-4" /></IconAction>
                  </RowActions>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing ? `Alunos e provas — ${viewing.title}` : ''} size="xl">
        {viewing && <Students courseId={viewing.id} />}
      </Modal>
    </>
  );
}

/** Students of a course: progress, exams (written answers to grade) and certificate. */
function Students({ courseId }: { courseId: string }) {
  const course = useQuery(() => coursesService.get(courseId), [courseId], ['courses']);
  const { data, loading, error, refetch } = useQuery(() => coursesService.enrollments(courseId), [courseId], ['courses']);
  if (error || course.error) return <ErrorState message={(error ?? course.error)!.message} onRetry={() => { refetch(); course.refetch(); }} />;
  if ((loading && !data) || !course.data) return <Skeleton className="h-40" />;
  if (!data?.length) return <EmptyState icon={<Users className="size-6" />} title="Nenhum aluno ainda" description="Quando alguém se inscrever, aparece aqui com o progresso nas aulas." />;
  const pending = data.flatMap((e) => (e.attempts ?? []).filter((a) => a.status === 'pending').map((a) => ({ a, e })));
  return (
    <div className="space-y-6">
      {pending.length > 0 && (
        <section aria-labelledby="corrigir">
          <h3 id="corrigir" className="mb-3 font-display text-base font-semibold">Provas para corrigir <Badge tone="warning">{pending.length}</Badge></h3>
          <div className="space-y-4">
            {pending.map(({ a, e }) => <GradeAttempt key={a.id} course={course.data!} attempt={a} enrollment={e} onDone={refetch} />)}
          </div>
        </section>
      )}
      <section aria-labelledby="alunos">
        <h3 id="alunos" className="mb-3 font-display text-base font-semibold">Alunos ({data.filter((e) => e.status !== 'withdrawn').length})</h3>
        <ul className="divide-y divide-line rounded-xl border border-line">
          {data.map((e) => {
            const last = e.attempts?.[0];
            const pct = e.lessonsTotal ? Math.round(((e.lessonsDone ?? 0) / e.lessonsTotal) * 100) : 0;
            return (
              <li key={e.id} className={cn('flex flex-wrap items-center gap-4 p-3', e.status === 'withdrawn' && 'opacity-60')}>
                <Avatar name={e.user?.name ?? e.name} hue={e.user?.hue} src={e.user?.avatar} size={36} />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium">{e.user?.name ?? e.name}</p>
                  <p className="text-xs text-muted"><a href={`mailto:${e.email}`} className="hover:text-fg">{e.email}</a> · desde {formatDate(e.createdAt)}</p>
                </div>
                <div className="w-36">
                  <div className="mb-1 flex justify-between font-mono text-[10px] text-muted"><span>aulas</span><span>{e.lessonsDone}/{e.lessonsTotal}</span></div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-fg/10"><div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
                </div>
                <div className="flex w-48 flex-wrap justify-end gap-1.5">
                  {e.status === 'withdrawn' && <Badge tone="neutral">Saiu do curso</Badge>}
                  {last && <Badge tone={ATTEMPT_STATUS[last.status].tone} dot>{last.score != null ? `Nota ${formatScore(last.score)}` : ATTEMPT_STATUS[last.status].label}</Badge>}
                  {e.certificate && <Link to={`/certificados/${e.certificate.id}`} target="_blank"><Badge tone="success"><Award className="size-3" /> Certificado</Badge></Link>}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function GradeAttempt({ course, attempt, enrollment, onDone }: { course: Course; attempt: ExamAttempt; enrollment: CourseEnrollment; onDone: () => void }) {
  const toast = useToast();
  const [grades, setGrades] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  const textQs = course.exam.filter((q) => q.kind === 'text' && !(q.id in attempt.grades));
  const parsed = Object.fromEntries(Object.entries(grades).map(([k, v]) => [k, Number(v.replace(',', '.'))]));
  const complete = textQs.every((q) => grades[q.id]?.trim() && !Number.isNaN(parsed[q.id]));
  const preview = complete ? verdict(course.exam, { ...attempt.grades, ...parsed }, course.passingScore) : null;

  const save = async () => {
    setSaving(true);
    try {
      const r = await coursesService.grade(attempt.id, parsed, feedback);
      toast({ title: r.status === 'passed' ? 'Aprovado(a) — certificado emitido' : 'Correção salva', description: 'O aluno foi notificado.' });
      onDone();
    } catch (e) {
      toast({ title: 'Não foi possível salvar', description: (e as Error).message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-warning/40 p-4">
      <p className="text-sm"><strong>{enrollment.user?.name ?? enrollment.name}</strong> <span className="text-muted">· enviada em {formatDate(attempt.submittedAt)}</span></p>
      <ol className="mt-4 space-y-4">
        {course.exam.map((q, i) => {
          const a = attempt.answers[q.id];
          if (q.kind === 'choice') {
            const right = a === q.correct;
            return (
              <li key={q.id} className="text-sm">
                <p className="text-muted"><span className="font-mono">{i + 1}.</span> {q.prompt}</p>
                <p className={cn('mt-1 flex items-center gap-1.5', right ? 'text-success' : 'text-danger')}>
                  {right ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" />}
                  {typeof a === 'number' ? q.options[a] : 'Sem resposta'} <span className="font-mono text-xs text-muted">({formatScore(attempt.grades[q.id] ?? 0)}/{formatScore(q.points)})</span>
                </p>
              </li>
            );
          }
          const pending = !(q.id in attempt.grades);
          return (
            <li key={q.id} className="text-sm">
              <p className="font-medium"><span className="font-mono text-muted">{i + 1}.</span> {q.prompt}</p>
              <p className="mt-2 rounded-lg bg-fg/[0.04] p-3 whitespace-pre-line">{typeof a === 'string' && a ? a : <span className="text-muted">Sem resposta</span>}</p>
              {q.guidance && <p className="mt-2 text-xs text-muted"><strong>Orientação:</strong> {q.guidance}</p>}
              {pending ? (
                <label className="mt-2 flex items-center gap-2 text-sm">
                  Nota
                  <Input inputMode="decimal" value={grades[q.id] ?? ''} onChange={(e) => setGrades((g) => ({ ...g, [q.id]: e.target.value }))} className="w-20" aria-label={`Nota da questão ${i + 1}`} />
                  <span className="text-muted">de {formatScore(q.points)}</span>
                </label>
              ) : <p className="mt-1 font-mono text-xs text-muted">Nota: {formatScore(attempt.grades[q.id] ?? 0)}/{formatScore(q.points)}</p>}
            </li>
          );
        })}
      </ol>
      <Textarea className="mt-4" rows={2} maxLength={3000} value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="Comentário para o aluno (opcional)" aria-label="Comentário para o aluno" />
      <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
        {preview && <span className={cn('text-sm', preview.status === 'passed' ? 'text-success' : 'text-danger')}>Nota final {formatScore(preview.score)} — {preview.status === 'passed' ? 'aprovado(a)' : `abaixo de ${course.passingScore}`}</span>}
        <Button size="sm" loading={saving} disabled={!complete} onClick={save}>Salvar correção</Button>
      </div>
    </div>
  );
}
