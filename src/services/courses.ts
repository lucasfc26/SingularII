/**
 * Cursos: courses with lessons (text, videos, minimum time) and a final exam
 * that leads to a certificate. API mode uses /api/courses; demo mode applies
 * the same rules in localStorage.
 */
import type { Certificate, Course, CourseEnrollment, ExamAttempt, ExamQuestion } from '@/types';
import { db } from './index';
import { ApiError, API_MODE, request } from './http';
import { emitChange } from './store';
import { session } from './session';
import { matches } from './query';
import { can, defaultFeatures, isAdminRole } from '@/utils/permissions';
import { allLessonsDone, autoGrade, courseHours, creditTime, lessonDone, publicExam, verdict } from '@/utils/courses';
import { newVerificationCode } from '@/utils/certificates';
import { sectionEnabled } from '@/utils/sections';
import { slugify, uid } from '@/utils/format';

/** What the panel editor sends. */
export type CourseInput = Pick<Course, 'title' | 'summary' | 'description' | 'cover' | 'tags' | 'instructors' | 'passingScore' | 'certificateEnabled' | 'status' | 'lessons' | 'exam'> & {
  workloadHours?: number | null;
};
export interface CourseFilters {
  q?: string;
  /** open: only courses taking enrollments */
  only?: 'open' | 'all';
}
type Me = NonNullable<Course['me']>;

const CHANGE = 'courses';
const me = () => session.get();
const requireUser = () => {
  const s = me();
  if (!s.userId) throw new ApiError('Entre na sua conta para continuar.', 401);
  return s as { userId: string; role: NonNullable<ReturnType<typeof me>['role']> };
};

/* ------------------------------------------------------------------ validation */
const URL_RE = /^https?:\/\/\S+\.\S+/i;
export function validateCourse(i: Partial<CourseInput>) {
  if (i.title !== undefined && (i.title.trim().length < 3 || i.title.length > 160)) throw new ApiError('Informe um título de 3 a 160 caracteres.', 400);
  if (i.summary && i.summary.length > 400) throw new ApiError('Use até 400 caracteres no resumo.', 400);
  if (i.passingScore !== undefined && (i.passingScore < 0 || i.passingScore > 100)) throw new ApiError('A nota mínima vai de 0 a 100.', 400);
  for (const [n, l] of (i.lessons ?? []).entries()) {
    if (!l.title.trim()) throw new ApiError(`A aula ${n + 1} precisa de um título.`, 400);
    if (l.minutes < 0 || l.minutes > 600) throw new ApiError(`O tempo mínimo da aula ${n + 1} vai de 0 a 600 minutos.`, 400);
    if (l.videos.length > 6) throw new ApiError(`Use até 6 vídeos na aula ${n + 1}.`, 400);
    if (l.videos.some((v) => !URL_RE.test(v.trim()))) throw new ApiError(`Os vídeos da aula ${n + 1} devem ser links https:// (YouTube ou Vimeo).`, 400);
  }
  for (const [n, q] of (i.exam ?? []).entries()) {
    if (!q.prompt.trim()) throw new ApiError(`A questão ${n + 1} precisa de um enunciado.`, 400);
    if (!(q.points > 0)) throw new ApiError(`A questão ${n + 1} precisa valer ao menos 0,5 ponto.`, 400);
    if (q.kind === 'choice') {
      if (q.options.length < 2 || q.options.some((o) => !o.trim())) throw new ApiError(`Preencha ao menos 2 alternativas na questão ${n + 1}.`, 400);
      if (q.correct === undefined || q.correct < 0 || q.correct >= q.options.length) throw new ApiError(`Marque a alternativa correta da questão ${n + 1}.`, 400);
    }
  }
}

const cleanInput = (i: Partial<CourseInput>): Partial<CourseInput> => ({
  ...i,
  ...(i.title !== undefined && { title: i.title.trim() }),
  ...(i.tags && { tags: [...new Set(i.tags.map((t) => t.trim()).filter(Boolean))] }),
  ...(i.instructors && { instructors: i.instructors.map((t) => t.trim()).filter(Boolean) }),
  ...(i.lessons && { lessons: i.lessons.map(({ locked: _l, ...l }) => ({ ...l, title: l.title.trim(), videos: l.videos.map((v) => v.trim()).filter(Boolean), minutes: Math.max(0, Math.round(l.minutes || 0)) })) }),
  ...(i.exam && { exam: i.exam.map((q) => (q.kind === 'choice' ? { ...q, options: q.options.map((o) => o.trim()) } : q)) }),
});

/* ------------------------------------------------------------------ demo helpers */
async function demoCanManage() {
  const role = me().role;
  if (!role) return false;
  if (role === 'superadmin') return true;
  const row = (await db.roleFeatures.list()).find((r) => r.id === role);
  return can(row ? row.features : defaultFeatures(role), 'courses:manage');
}
const demoManages = async (c: Pick<Course, 'createdById'>) => (await demoCanManage()) && (isAdminRole(me().role) || (!!me().userId && c.createdById === me().userId));

async function demoAssertEnabled() {
  const role = me().role;
  if (role && role !== 'leitor') return;
  if (!sectionEnabled(await db.settings.get('settings'), 'courses')) throw new ApiError('Página não encontrada', 404);
}

async function demoVisible() {
  const all = await db.courses.list();
  if (isAdminRole(me().role)) return all;
  const manager = await demoCanManage();
  return all.filter((c) => c.status !== 'draft' || (manager && c.createdById === me().userId));
}

async function demoMe(courseId: string, userId: string | null | undefined): Promise<Me | null> {
  if (!userId) return null;
  const e = (await db.courseEnrollments.list()).find((x) => x.courseId === courseId && x.userId === userId);
  if (!e) return null;
  const attempts = (await db.courseAttempts.list()).filter((a) => a.enrollmentId === e.id).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  const cert = (await db.certificates.list()).find((c) => c.kind === 'course' && c.registrationId === e.id);
  return { enrollment: e, attempts, certificate: cert ? { id: cert.id, verificationCode: cert.verificationCode } : null };
}

async function demoPresent(rows: Course[], opts: { full?: boolean } = {}): Promise<Course[]> {
  const [users, enrollments] = await Promise.all([db.users.list(), db.courseEnrollments.list()]);
  const out: Course[] = [];
  for (const c of rows) {
    const u = users.find((x) => x.id === c.createdById);
    const managing = await demoManages(c);
    const mine = opts.full ? await demoMe(c.id, me().userId) : null;
    const open = opts.full && (managing || (!!mine && mine.enrollment.status !== 'withdrawn'));
    out.push({
      ...c,
      lessons: open ? c.lessons : c.lessons.map((l) => ({ id: l.id, title: l.title, minutes: l.minutes, content: '', videos: [], locked: true })),
      exam: open ? (managing ? c.exam : publicExam(c.exam)) : [],
      examCount: c.exam.length,
      hours: courseHours(c),
      totalMinutes: c.lessons.reduce((s, l) => s + (l.minutes || 0), 0),
      responsible: u && { id: u.id, name: u.name, hue: u.hue, avatar: u.avatar, position: u.position, affiliation: u.affiliation },
      ...(managing ? { canManage: true, enrolledCount: enrollments.filter((e) => e.courseId === c.id && e.status !== 'withdrawn').length } : { canManage: undefined, enrolledCount: undefined }),
      ...(opts.full && { me: mine }),
    });
  }
  return out;
}

async function demoUniqueSlug(title: string, exceptId?: string) {
  const all = await db.courses.list();
  const base = slugify(title).slice(0, 60) || 'curso';
  for (let i = 0; ; i++) {
    const slug = i ? `${base}-${i + 1}` : base;
    const hit = all.find((c) => c.slug === slug);
    if (!hit || hit.id === exceptId) return slug;
  }
}

async function demoNotify(userId: string, kind: 'course_exam' | 'course_result', title: string, body: string, link: string) {
  await db.notifications.create({ id: uid('ntf'), userId, actorId: me().userId, kind, title, body, link, readAt: null, createdAt: new Date().toISOString() });
  emitChange('notifications');
}

async function demoIssue(c: Course, e: CourseEnrollment) {
  const existing = (await db.certificates.list()).find((x) => x.kind === 'course' && x.registrationId === e.id);
  if (existing) return existing;
  const cert: Certificate = {
    id: uid('cert'), kind: 'course', verificationCode: newVerificationCode(), eventId: c.id, registrationId: e.id, userId: e.userId,
    participantName: e.name, participantEmail: e.email, eventTitle: c.title, speakers: c.instructors, hours: courseHours(c),
    eventStartsAt: e.createdAt, eventEndsAt: e.completedAt ?? new Date().toISOString(), issuedAt: new Date().toISOString(), issuedBy: 'course',
  };
  const created = await db.certificates.create(cert);
  emitChange('certificates');
  return created;
}

async function demoComplete(c: Course, e: CourseEnrollment) {
  const done = e.status === 'completed' ? e : await db.courseEnrollments.update(e.id, { status: 'completed', completedAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
  if (c.certificateEnabled) await demoIssue(c, done);
  return done;
}

async function demoEnrollment(courseId: string) {
  const s = requireUser();
  const e = (await db.courseEnrollments.list()).find((x) => x.courseId === courseId && x.userId === s.userId);
  return { s, e };
}

/* ------------------------------------------------------------------ service */
export const coursesService = {
  async list(filters: CourseFilters = {}): Promise<Course[]> {
    const rows = API_MODE ? await request<Course[]>('/courses') : await (async () => {
      await demoAssertEnabled();
      return demoPresent(await demoVisible());
    })();
    return rows
      .filter((c) => (filters.only !== 'open' || c.status === 'published') && matches(filters.q, c.title, c.summary, c.tags, c.instructors, c.responsible?.name))
      .sort((a, b) => (a.status === b.status ? b.createdAt.localeCompare(a.createdAt) : a.status === 'published' ? -1 : b.status === 'published' ? 1 : 0));
  },
  /** Courses the signed-in person manages (panel). */
  async managed(): Promise<Course[]> {
    const rows = API_MODE ? await request<Course[]>('/courses') : await demoPresent(await demoVisible());
    return rows.filter((c) => c.canManage).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  /** Full course: lesson contents and exam for enrolled students and managers, plus `me`. */
  async get(idOrSlug: string): Promise<Course> {
    if (API_MODE) return request<Course>(`/courses/${encodeURIComponent(idOrSlug)}`);
    await demoAssertEnabled();
    const c = (await demoVisible()).find((x) => x.id === idOrSlug || x.slug === idOrSlug);
    if (!c) throw new ApiError('Curso não encontrado.', 404);
    return (await demoPresent([c], { full: true }))[0]!;
  },
  async create(input: CourseInput): Promise<Course> {
    validateCourse(input);
    const body = cleanInput(input) as CourseInput;
    if (API_MODE) {
      const c = await request<Course>('/courses', { method: 'POST', body });
      emitChange(CHANGE);
      return c;
    }
    const s = requireUser();
    if (!(await demoCanManage())) throw new ApiError('Você não tem permissão para esta ação.', 403);
    const now = new Date().toISOString();
    const c = await db.courses.create({ ...body, id: uid('course'), slug: await demoUniqueSlug(body.title), createdById: s.userId, createdAt: now, updatedAt: now });
    emitChange(CHANGE);
    return (await demoPresent([c], { full: true }))[0]!;
  },
  async update(id: string, patch: Partial<CourseInput>): Promise<Course> {
    validateCourse(patch);
    const body = cleanInput(patch);
    if (API_MODE) {
      const c = await request<Course>(`/courses/${id}`, { method: 'PATCH', body });
      emitChange(CHANGE);
      return c;
    }
    requireUser();
    const cur = await db.courses.get(id);
    if (!(await demoManages(cur))) throw new ApiError('Você só pode alterar cursos criados por você.', 403);
    const slug = body.title && body.title !== cur.title ? await demoUniqueSlug(body.title, id) : cur.slug;
    const c = await db.courses.update(id, { ...(body as Partial<Course>), slug, updatedAt: new Date().toISOString() });
    emitChange(CHANGE);
    return (await demoPresent([c], { full: true }))[0]!;
  },
  async remove(id: string) {
    if (API_MODE) {
      await request<void>(`/courses/${id}`, { method: 'DELETE' });
      emitChange(CHANGE);
      return;
    }
    const cur = await db.courses.get(id);
    if (!(await demoManages(cur))) throw new ApiError('Você só pode excluir cursos criados por você.', 403);
    await db.courses.remove(id);
    const enrollments = (await db.courseEnrollments.list()).filter((e) => e.courseId === id);
    for (const e of enrollments) await db.courseEnrollments.remove(e.id);
    for (const a of (await db.courseAttempts.list()).filter((x) => x.courseId === id)) await db.courseAttempts.remove(a.id);
    for (const c of (await db.certificates.list()).filter((x) => x.kind === 'course' && x.eventId === id)) await db.certificates.remove(c.id);
    emitChange(CHANGE);
  },

  /* ---------------------------------------------------------------- students */
  async enroll(courseId: string): Promise<Me> {
    if (API_MODE) {
      const r = await request<Me>(`/courses/${courseId}/enroll`, { method: 'POST' });
      emitChange(CHANGE);
      return r;
    }
    await demoAssertEnabled();
    const { s, e } = await demoEnrollment(courseId);
    const c = (await demoVisible()).find((x) => x.id === courseId);
    if (!c) throw new ApiError('Curso não encontrado.', 404);
    if (e && e.status !== 'withdrawn') throw new ApiError('Você já está inscrito neste curso.', 409);
    if (c.status !== 'published') throw new ApiError(c.status === 'draft' ? 'Publique o curso antes de receber inscrições.' : 'Este curso não recebe novas inscrições.', 409);
    const user = await db.users.get(s.userId);
    const now = new Date().toISOString();
    if (e) await db.courseEnrollments.update(e.id, { status: e.completedAt ? 'completed' : 'active', name: user.name, email: user.email, updatedAt: now });
    else await db.courseEnrollments.create({ id: uid('enr'), courseId, userId: s.userId, name: user.name, email: user.email, progress: {}, status: 'active', completedAt: null, createdAt: now, updatedAt: now });
    emitChange(CHANGE);
    return (await demoMe(courseId, s.userId))!;
  },
  async withdraw(courseId: string) {
    if (API_MODE) {
      await request(`/courses/${courseId}/withdraw`, { method: 'POST' });
      emitChange(CHANGE);
      return;
    }
    const { e } = await demoEnrollment(courseId);
    if (!e || e.status === 'withdrawn') throw new ApiError('Não encontrado', 404);
    if (e.status === 'completed') throw new ApiError('Você já concluiu este curso.', 409);
    await db.courseEnrollments.update(e.id, { status: 'withdrawn', updatedAt: new Date().toISOString() });
    emitChange(CHANGE);
  },
  /** Time spent on a lesson (the lesson page pings while it is open and visible). */
  async ping(courseId: string, lessonId: string, seconds: number): Promise<Me> {
    if (API_MODE) return request<Me>(`/courses/${courseId}/lessons/${encodeURIComponent(lessonId)}/progress`, { method: 'POST', body: { seconds } });
    const { s, e } = await demoEnrollment(courseId);
    if (!e || e.status === 'withdrawn') throw new ApiError('Inscreva-se no curso para assistir às aulas.', 403);
    const c = await db.courses.get(courseId);
    const lesson = c.lessons.find((l) => l.id === lessonId);
    if (!lesson) throw new ApiError('Aula não encontrada.', 404);
    if (lessonDone(lesson, e.progress)) return (await demoMe(courseId, s.userId))!;
    const progress = { ...e.progress, [lesson.id]: creditTime(lesson, e.progress[lesson.id], seconds, new Date(e.updatedAt)) };
    const updated = await db.courseEnrollments.update(e.id, { progress, updatedAt: new Date().toISOString() });
    if (!c.exam.length && allLessonsDone(c.lessons, progress)) await demoComplete(c, updated);
    if (lessonDone(lesson, progress)) emitChange(CHANGE);
    return (await demoMe(courseId, s.userId))!;
  },
  async submitExam(courseId: string, answers: Record<string, number | string>): Promise<{ attempt: ExamAttempt; me: Me }> {
    if (API_MODE) {
      const r = await request<{ attempt: ExamAttempt; me: Me }>(`/courses/${courseId}/exam`, { method: 'POST', body: { answers } });
      emitChange(CHANGE);
      emitChange('certificates');
      return r;
    }
    const { s, e } = await demoEnrollment(courseId);
    if (!e || e.status === 'withdrawn') throw new ApiError('Inscreva-se no curso para fazer a prova.', 403);
    const c = await db.courses.get(courseId);
    if (!c.exam.length) throw new ApiError('Este curso não tem prova.', 409);
    if (!allLessonsDone(c.lessons, e.progress)) throw new ApiError('Conclua todas as aulas antes de fazer a prova.', 409);
    const prev = (await db.courseAttempts.list()).filter((a) => a.enrollmentId === e.id);
    if (prev.some((a) => a.status === 'passed')) throw new ApiError('Você já foi aprovado(a) neste curso.', 409);
    if (prev.some((a) => a.status === 'pending')) throw new ApiError('Sua prova anterior ainda está em correção.', 409);
    const clean: Record<string, number | string> = {};
    for (const q of c.exam) {
      const a = answers[q.id];
      if (q.kind === 'choice' && typeof a === 'number' && a >= 0 && a < q.options.length) clean[q.id] = a;
      if (q.kind === 'text' && typeof a === 'string') clean[q.id] = a.trim().slice(0, 8000);
    }
    const { grades, pending } = autoGrade(c.exam, clean);
    const result = pending.length ? { score: null, status: 'pending' as const } : verdict(c.exam, grades, c.passingScore);
    const now = new Date().toISOString();
    const attempt = await db.courseAttempts.create({
      id: uid('att'), courseId, enrollmentId: e.id, userId: s.userId, answers: clean, grades, score: result.score, status: result.status, feedback: '', submittedAt: now, reviewedAt: result.status === 'pending' ? null : now, reviewedById: null,
    });
    if (result.status === 'passed') await demoComplete(c, e);
    if (result.status === 'pending' && c.createdById && c.createdById !== s.userId) {
      const user = await db.users.get(s.userId);
      await demoNotify(c.createdById, 'course_exam', `${user.name} enviou a prova de “${c.title}”`, 'Há respostas por extenso para corrigir.', '/admin/cursos');
    }
    emitChange(CHANGE);
    return { attempt, me: (await demoMe(courseId, s.userId))! };
  },
  /** Certificate of a course completed before certificates were turned on. */
  async claimCertificate(courseId: string) {
    if (API_MODE) {
      const c = await request<{ id: string; verificationCode: string }>(`/courses/${courseId}/certificate`, { method: 'POST' });
      emitChange(CHANGE);
      emitChange('certificates');
      return c;
    }
    const { e } = await demoEnrollment(courseId);
    const c = await db.courses.get(courseId);
    if (!e || e.status !== 'completed') throw new ApiError('Conclua o curso para emitir o certificado.', 409);
    if (!c.certificateEnabled) throw new ApiError('Este curso não emite certificado.', 409);
    const cert = await demoIssue(c, e);
    emitChange(CHANGE);
    return { id: cert.id, verificationCode: cert.verificationCode };
  },
  /** The signed-in person's courses with progress. */
  async mine(): Promise<CourseEnrollment[]> {
    if (API_MODE) return request<CourseEnrollment[]>('/courses/enrollments/mine');
    const s = me();
    if (!s.userId) return [];
    const [rows, courses, certs] = await Promise.all([db.courseEnrollments.list(), db.courses.list(), db.certificates.list()]);
    return rows
      .filter((e) => e.userId === s.userId && e.status !== 'withdrawn')
      .flatMap((e) => {
        const c = courses.find((x) => x.id === e.courseId);
        if (!c || (c.status === 'draft' && c.createdById !== s.userId)) return [];
        const cert = certs.find((x) => x.kind === 'course' && x.registrationId === e.id);
        return [{
          ...e,
          course: { id: c.id, slug: c.slug, title: c.title, cover: c.cover, status: c.status },
          lessonsDone: c.lessons.filter((l) => lessonDone(l, e.progress)).length,
          lessonsTotal: c.lessons.length,
          certificate: cert ? { id: cert.id, verificationCode: cert.verificationCode } : null,
        }];
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  /* ---------------------------------------------------------------- instructors */
  /** Students of a course with progress and exams (its author or an admin). */
  async enrollments(courseId: string): Promise<CourseEnrollment[]> {
    if (API_MODE) return request<CourseEnrollment[]>(`/courses/${courseId}/enrollments`);
    const c = await db.courses.get(courseId);
    if (!(await demoManages(c))) throw new ApiError('Só quem criou o curso (ou um administrador) vê os alunos.', 403);
    const [rows, users, attempts, certs] = await Promise.all([db.courseEnrollments.list(), db.users.list(), db.courseAttempts.list(), db.certificates.list()]);
    return rows
      .filter((e) => e.courseId === courseId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((e) => {
        const u = users.find((x) => x.id === e.userId);
        const cert = certs.find((x) => x.kind === 'course' && x.registrationId === e.id);
        return {
          ...e,
          user: u && { id: u.id, name: u.name, hue: u.hue, avatar: u.avatar, email: u.email, affiliation: u.affiliation },
          lessonsDone: c.lessons.filter((l) => lessonDone(l, e.progress)).length,
          lessonsTotal: c.lessons.length,
          attempts: attempts.filter((a) => a.enrollmentId === e.id).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
          certificate: cert ? { id: cert.id, verificationCode: cert.verificationCode } : null,
        };
      });
  },
  /** Grade the written answers of a pending attempt (the student is notified). */
  async grade(attemptId: string, grades: Record<string, number>, feedback: string): Promise<ExamAttempt> {
    if (API_MODE) {
      const a = await request<ExamAttempt>(`/courses/attempts/${attemptId}`, { method: 'PATCH', body: { grades, feedback } });
      emitChange(CHANGE);
      return a;
    }
    const a = await db.courseAttempts.get(attemptId);
    const c = await db.courses.get(a.courseId);
    if (!(await demoManages(c))) throw new ApiError('Só quem criou o curso (ou um administrador) corrige as provas.', 403);
    if (a.status !== 'pending') throw new ApiError('Esta prova já foi corrigida.', 409);
    const all = { ...a.grades };
    for (const q of c.exam as ExamQuestion[]) {
      if (q.kind !== 'text' || q.id in all) continue;
      const g = grades[q.id];
      if (g === undefined || Number.isNaN(g)) throw new ApiError('Dê a nota de todas as respostas por extenso.', 400);
      if (g < 0 || g > q.points) throw new ApiError(`A nota da questão vai de 0 a ${q.points}.`, 400);
      all[q.id] = g;
    }
    const { score, status } = verdict(c.exam, all, c.passingScore);
    const updated = await db.courseAttempts.update(a.id, { grades: all, score, status, feedback: feedback.trim(), reviewedAt: new Date().toISOString(), reviewedById: me().userId ?? null });
    const e = await db.courseEnrollments.get(a.enrollmentId);
    if (status === 'passed') await demoComplete(c, e);
    await demoNotify(a.userId, 'course_result', status === 'passed' ? `Aprovado(a) em “${c.title}”` : `Resultado da prova de “${c.title}”`, `Nota ${String(score).replace('.', ',')}${status === 'passed' ? '' : ` — mínimo para aprovação: ${c.passingScore}.`}`, `/cursos/${c.slug}`);
    emitChange(CHANGE);
    return updated;
  },
};
