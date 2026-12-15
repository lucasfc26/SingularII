/**
 * Cursos: the team (courses:manage) writes courses with lessons and a final
 * exam; signed-in people enroll, spend the minimum time on each lesson, take
 * the exam and get a certificate when they pass. Written answers are graded
 * by the course's author (or an admin).
 */
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type { Course, CourseAttempt, CourseEnrollment, Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { ah, forbidden, HttpError, notFound } from '../lib/errors.js';
import { requireAuth, requirePerm, type AuthUser } from '../lib/auth.js';
import { can, canManage, isAdmin, isStaff } from '../lib/permissions.js';
import { clean } from '../lib/serialize.js';
import { getSettings } from '../lib/settings.js';
import { createLimiter } from '../lib/rateLimit.js';
import { newVerificationCode } from '../lib/domain.js';
import {
  allLessonsDone, autoGrade, courseHours, creditTime, lessonDone, publicExam, verdict,
  type Answers, type Grades, type Lesson, type Progress, type Question,
} from '../lib/courses.js';
import { slugify } from './content.js';

const ID = z.string().trim().regex(/^[\w-]{1,48}$/, 'Identificador inválido.');
const VIDEO = z.string().trim().max(500).refine((v) => /^https?:\/\/\S+\.\S+/i.test(v), 'Os vídeos devem ser links https:// (YouTube ou Vimeo).');

const lessonInput = z.object({
  id: ID,
  title: z.string().trim().min(1, 'Toda aula precisa de um título.').max(200),
  content: z.string().max(30000, 'Use até 30.000 caracteres por aula.').default(''),
  videos: z.array(VIDEO).max(6, 'Use até 6 vídeos por aula.').default([]),
  minutes: z.number().int().min(0).max(600, 'O tempo mínimo de uma aula vai até 600 minutos.').default(0),
});
const questionInput = z.discriminatedUnion('kind', [
  z.object({
    id: ID,
    kind: z.literal('choice'),
    prompt: z.string().trim().min(1, 'Toda questão precisa de um enunciado.').max(2000),
    options: z.array(z.string().trim().min(1, 'Preencha todas as alternativas.').max(500)).min(2, 'Use ao menos 2 alternativas.').max(8),
    correct: z.number().int().min(0),
    points: z.number().min(0.5).max(100).default(1),
  }),
  z.object({
    id: ID,
    kind: z.literal('text'),
    prompt: z.string().trim().min(1, 'Toda questão precisa de um enunciado.').max(2000),
    guidance: z.string().max(3000).default(''),
    points: z.number().min(0.5).max(100).default(1),
  }),
]);
const optionalText = (max: number) => z.string().trim().max(max, `Use até ${max} caracteres.`);
const input = z.object({
  title: z.string().trim().min(3, 'Informe o título do curso.').max(160, 'Use até 160 caracteres no título.'),
  summary: optionalText(400).default(''),
  description: optionalText(12000).default(''),
  cover: z.string().trim().max(2_000_000).default(''),
  tags: z.array(z.string().trim().min(1).max(40)).max(12, 'Use até 12 tags.').default([]),
  instructors: z.array(z.string().trim().min(1).max(120)).max(10, 'Use até 10 nomes.').default([]),
  workloadHours: z.number().min(0.5).max(1000).nullable().optional(),
  passingScore: z.number().int().min(0).max(100).default(70),
  certificateEnabled: z.boolean().default(true),
  status: z.enum(['draft', 'published', 'closed']).default('published'),
  lessons: z.array(lessonInput).max(100, 'Use até 100 aulas.').default([]),
  exam: z.array(questionInput).max(60, 'Use até 60 questões.').default([]),
}).superRefine((c, ctx) => {
  const ids = [...c.lessons.map((l) => l.id), ...c.exam.map((q) => q.id)];
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: 'Aulas e questões precisam de identificadores únicos.' });
  if (c.exam.some((q) => q.kind === 'choice' && q.correct >= q.options.length)) ctx.addIssue({ code: 'custom', message: 'Marque a alternativa correta de cada questão.' });
});

type EnrollmentStatus = 'active' | 'completed' | 'withdrawn';
const lessonsOf = (c: Pick<Course, 'lessons'>) => (Array.isArray(c.lessons) ? c.lessons : []) as unknown as Lesson[];
const examOf = (c: Pick<Course, 'exam'>) => (Array.isArray(c.exam) ? c.exam : []) as unknown as Question[];
const progressOf = (e: Pick<CourseEnrollment, 'progress'>) => ((e.progress && typeof e.progress === 'object' ? e.progress : {}) as unknown) as Progress;
const json = (v: unknown) => v as Prisma.InputJsonValue;

const personSelect = { id: true, name: true, hue: true, avatar: true, handle: true, tag: true, position: true, affiliation: true } as const;

/** The course's author or an admin, with the permission. */
const manages = (user: AuthUser | undefined, c: Pick<Course, 'createdById'>) => !!user && can(user.role, 'courses:manage') && canManage(user, c);

const visibleWhere = (user?: AuthUser): Prisma.CourseWhereInput => {
  if (user && isAdmin(user.role)) return {};
  if (user && can(user.role, 'courses:manage')) return { OR: [{ status: { not: 'draft' } }, { createdById: user.id }] };
  return { status: { not: 'draft' } };
};
const visibleTo = (c: Course, user?: AuthUser) => c.status !== 'draft' || (!!user && (isAdmin(user.role) || (c.createdById === user.id && can(user.role, 'courses:manage'))));

/**
 * What a person sees of a course. Lesson contents and the exam questions only
 * reach enrolled students (never the right answers) and whoever manages it.
 */
async function present(rows: (Course & { _count?: { enrollments: number } })[], user?: AuthUser, opts: { full?: boolean; enrolled?: boolean } = {}) {
  const ids = [...new Set(rows.map((r) => r.createdById).filter((x): x is string => !!x))];
  const people = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: personSelect })).map((u) => [u.id, clean(u)]));
  return rows.map(({ _count, ...c }) => {
    const lessons = lessonsOf(c);
    const exam = examOf(c);
    const managing = manages(user, c);
    const open = opts.full && (managing || opts.enrolled);
    return {
      ...clean(c as unknown as Record<string, unknown>),
      lessons: open ? lessons : lessons.map((l) => ({ id: l.id, title: l.title, minutes: l.minutes, content: '', videos: [], locked: true })),
      exam: open ? (managing ? exam : publicExam(exam)) : [],
      examCount: exam.length,
      hours: courseHours({ workloadHours: c.workloadHours, lessons }),
      totalMinutes: lessons.reduce((s, l) => s + (l.minutes || 0), 0),
      responsible: c.createdById ? people.get(c.createdById) : undefined,
      ...(managing && { canManage: true, enrolledCount: _count?.enrollments ?? 0 }),
    };
  });
}

async function uniqueSlug(title: string, exceptId?: string) {
  const base = slugify(title) || 'curso';
  for (let i = 0; ; i++) {
    const slug = i ? `${base}-${i + 1}` : base;
    const hit = await prisma.course.findUnique({ where: { slug }, select: { id: true } });
    if (!hit || hit.id === exceptId) return slug;
  }
}

const countEnrollments = { _count: { select: { enrollments: { where: { status: { not: 'withdrawn' } } } } } } as const;
const findCourse = (idOrSlug: string) => prisma.course.findFirst({ where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] }, include: countEnrollments });

const notify = (userId: string, actorId: string, kind: string, title: string, body: string, link: string) =>
  prisma.notification.create({ data: { userId, actorId, kind, title, body, link } }).catch((e) => console.error('[cursos] notificação não criada:', (e as Error).message));

/** Verification codes are shared with the event certificates: unique across both. */
async function freeVerificationCode() {
  for (;;) {
    const code = newVerificationCode();
    const [a, b] = await Promise.all([prisma.certificate.findUnique({ where: { verificationCode: code }, select: { id: true } }), prisma.courseCertificate.findUnique({ where: { verificationCode: code }, select: { id: true } })]);
    if (!a && !b) return code;
  }
}

/** Issue (idempotent) the certificate of a completed enrollment. */
async function issueCertificate(course: Course, enrollment: CourseEnrollment) {
  const existing = await prisma.courseCertificate.findUnique({ where: { enrollmentId: enrollment.id } });
  if (existing) return existing;
  return prisma.courseCertificate.create({
    data: {
      verificationCode: await freeVerificationCode(),
      courseId: course.id,
      enrollmentId: enrollment.id,
      userId: enrollment.userId,
      participantName: enrollment.name,
      participantEmail: enrollment.email,
      courseTitle: course.title,
      instructors: course.instructors,
      hours: courseHours({ workloadHours: course.workloadHours, lessons: lessonsOf(course) }),
      startedAt: enrollment.createdAt,
      completedAt: enrollment.completedAt ?? new Date(),
    },
  });
}

/** Mark the course as completed and, when the course gives one, issue the certificate. */
async function complete(course: Course, enrollment: CourseEnrollment) {
  const done = enrollment.status === 'completed' ? enrollment : await prisma.courseEnrollment.update({ where: { id: enrollment.id }, data: { status: 'completed', completedAt: new Date() } });
  const certificate = course.certificateEnabled ? await issueCertificate(course, done) : null;
  return { enrollment: done, certificate };
}

/** The signed-in person's enrollment, attempts and certificate in one course. */
async function mineIn(courseId: string, userId: string) {
  const enrollment = await prisma.courseEnrollment.findUnique({ where: { courseId_userId: { courseId, userId } }, include: { attempts: { orderBy: { submittedAt: 'desc' } }, certificate: true } });
  if (!enrollment) return null;
  const { attempts, certificate, ...e } = enrollment;
  return {
    enrollment: clean(e as unknown as Record<string, unknown>),
    attempts: attempts.map((a) => clean(a as unknown as Record<string, unknown>)),
    certificate: certificate ? { id: certificate.id, verificationCode: certificate.verificationCode } : null,
  };
}

export const coursesRouter = Router();

/** The page is switched off by the superadmin: it does not exist for visitors (the team keeps the panel). */
coursesRouter.use(ah(async (req: Request, _res: Response, next: NextFunction) => {
  const s = await getSettings();
  if (s && !s.coursesEnabled && !isStaff(req.user?.role)) throw notFound('Página não encontrada');
  next();
}));

coursesRouter.get('/', ah(async (req, res) => {
  const rows = await prisma.course.findMany({ where: visibleWhere(req.user), orderBy: { createdAt: 'desc' }, include: countEnrollments });
  res.json(await present(rows, req.user));
}));

/** The signed-in person's courses, with progress. */
coursesRouter.get('/enrollments/mine', ah(async (req, res) => {
  const user = requireAuth(req);
  const rows = await prisma.courseEnrollment.findMany({
    where: { userId: user.id, status: { not: 'withdrawn' } },
    orderBy: { updatedAt: 'desc' },
    include: { course: true, certificate: { select: { id: true, verificationCode: true } } },
  });
  res.json(rows.filter((r) => r.course.status !== 'draft' || r.course.createdById === user.id).map(({ course, certificate, ...e }) => {
    const lessons = lessonsOf(course);
    const p = progressOf(e);
    return {
      ...clean(e as unknown as Record<string, unknown>),
      course: { id: course.id, slug: course.slug, title: course.title, cover: course.cover, status: course.status },
      lessonsDone: lessons.filter((l) => lessonDone(l, p)).length,
      lessonsTotal: lessons.length,
      certificate,
    };
  }));
}));

/** The instructor grades the written answers of a pending attempt (the student is notified). */
coursesRouter.patch('/attempts/:id', ah(async (req, res) => {
  const user = requirePerm(req, 'courses:manage');
  const body = z.object({ grades: z.record(z.number().min(0)), feedback: z.string().trim().max(3000).default('') }).parse(req.body ?? {});
  const attempt = await prisma.courseAttempt.findUnique({ where: { id: req.params.id }, include: { enrollment: true } });
  if (!attempt) throw notFound();
  const course = await prisma.course.findUnique({ where: { id: attempt.courseId } });
  if (!course) throw notFound();
  if (!manages(user, course)) throw forbidden('Só quem criou o curso (ou um administrador) corrige as provas.');
  if (attempt.status !== 'pending') throw new HttpError(409, 'Esta prova já foi corrigida.');
  const exam = examOf(course);
  const grades: Grades = { ...(attempt.grades as Grades) };
  for (const q of exam) {
    if (q.kind !== 'text' || q.id in grades) continue;
    const g = body.grades[q.id];
    if (g === undefined) throw new HttpError(400, 'Dê a nota de todas as respostas por extenso.');
    if (g > q.points) throw new HttpError(400, `A nota máxima da questão é ${q.points}.`);
    grades[q.id] = g;
  }
  const { score, status } = verdict(exam, grades, course.passingScore);
  const updated = await prisma.courseAttempt.update({
    where: { id: attempt.id },
    data: { grades: json(grades), score, status, feedback: body.feedback, reviewedAt: new Date(), reviewedById: user.id },
  });
  let certificate = null;
  if (status === 'passed') certificate = (await complete(course, attempt.enrollment)).certificate;
  await notify(attempt.userId, user.id, 'course_result', status === 'passed' ? `Aprovado(a) em “${course.title}”` : `Resultado da prova de “${course.title}”`, `Nota ${String(score).replace('.', ',')}${status === 'passed' ? (certificate ? ' — seu certificado está disponível.' : '') : ` — mínimo para aprovação: ${course.passingScore}.`}`, `/cursos/${course.slug}`);
  res.json(clean(updated));
}));

coursesRouter.get('/:id', ah(async (req, res) => {
  const c = await findCourse(req.params.id!);
  if (!c || !visibleTo(c, req.user)) throw notFound('Curso não encontrado.');
  const me = req.user ? await mineIn(c.id, req.user.id) : null;
  const enrolled = !!me && me.enrollment.status !== 'withdrawn';
  res.json({ ...(await present([c], req.user, { full: true, enrolled }))[0], me });
}));

coursesRouter.post('/', ah(async (req, res) => {
  const user = requirePerm(req, 'courses:manage');
  const data = input.parse(req.body);
  const row = await prisma.course.create({ data: { ...data, lessons: json(data.lessons), exam: json(data.exam), slug: await uniqueSlug(data.title), createdById: user.id } });
  res.status(201).json((await present([row], user, { full: true }))[0]);
}));

coursesRouter.patch('/:id', ah(async (req, res) => {
  const user = requirePerm(req, 'courses:manage');
  const c = await prisma.course.findUnique({ where: { id: req.params.id } });
  if (!c) throw notFound();
  if (!manages(user, c)) throw forbidden('Você só pode alterar cursos criados por você.');
  // undefined = keep; the partial schema must not fill in defaults
  const data = input.innerType().partial().parse(req.body);
  for (const k of Object.keys(data) as (keyof typeof data)[]) if (!(k in (req.body ?? {}))) delete data[k];
  if (data.lessons || data.exam) input.parse({ ...clean(c as unknown as Record<string, unknown>), lessons: lessonsOf(c), exam: examOf(c), ...data });
  const row = await prisma.course.update({
    where: { id: c.id },
    data: {
      ...data,
      ...(data.lessons && { lessons: json(data.lessons) }),
      ...(data.exam && { exam: json(data.exam) }),
      ...(data.title && data.title !== c.title && { slug: await uniqueSlug(data.title, c.id) }),
    },
    include: countEnrollments,
  });
  res.json((await present([row], user, { full: true }))[0]);
}));

coursesRouter.delete('/:id', ah(async (req, res) => {
  const user = requirePerm(req, 'courses:manage');
  const c = await prisma.course.findUnique({ where: { id: req.params.id } });
  if (!c) throw notFound();
  if (!manages(user, c)) throw forbidden('Você só pode excluir cursos criados por você.');
  await prisma.course.delete({ where: { id: c.id } });
  res.status(204).end();
}));

/** Enroll (or come back after leaving: the progress is kept). */
coursesRouter.post('/:id/enroll', ah(async (req, res) => {
  const user = requireAuth(req);
  const c = await prisma.course.findUnique({ where: { id: req.params.id } });
  if (!c || !visibleTo(c, user)) throw notFound('Curso não encontrado.');
  const existing = await prisma.courseEnrollment.findUnique({ where: { courseId_userId: { courseId: c.id, userId: user.id } } });
  if (existing && existing.status !== 'withdrawn') throw new HttpError(409, 'Você já está inscrito neste curso.');
  if (c.status !== 'published') throw new HttpError(409, c.status === 'draft' ? 'Publique o curso antes de receber inscrições.' : 'Este curso não recebe novas inscrições.');
  if (existing) await prisma.courseEnrollment.update({ where: { id: existing.id }, data: { status: existing.completedAt ? 'completed' : 'active', name: user.name, email: user.email } });
  else await prisma.courseEnrollment.create({ data: { courseId: c.id, userId: user.id, name: user.name, email: user.email } });
  res.status(201).json(await mineIn(c.id, user.id));
}));

coursesRouter.post('/:id/withdraw', ah(async (req, res) => {
  const user = requireAuth(req);
  const e = await prisma.courseEnrollment.findUnique({ where: { courseId_userId: { courseId: req.params.id!, userId: user.id } } });
  if (!e || e.status === 'withdrawn') throw notFound();
  if (e.status === 'completed') throw new HttpError(409, 'Você já concluiu este curso.');
  await prisma.courseEnrollment.update({ where: { id: e.id }, data: { status: 'withdrawn' } });
  res.status(204).end();
}));

/** Time spent on a lesson (pinged by the lesson page while it is open and visible). */
coursesRouter.post('/:id/lessons/:lessonId/progress', ah(async (req, res) => {
  const user = requireAuth(req);
  const { seconds } = z.object({ seconds: z.number().min(0).max(3600) }).parse(req.body ?? {});
  const c = await prisma.course.findUnique({ where: { id: req.params.id } });
  if (!c) throw notFound('Curso não encontrado.');
  const e = await prisma.courseEnrollment.findUnique({ where: { courseId_userId: { courseId: c.id, userId: user.id } } });
  if (!e || e.status === 'withdrawn') throw new HttpError(403, 'Inscreva-se no curso para assistir às aulas.');
  const lessons = lessonsOf(c);
  const lesson = lessons.find((l) => l.id === req.params.lessonId);
  if (!lesson) throw notFound('Aula não encontrada.');
  const progress = progressOf(e);
  if (lessonDone(lesson, progress)) return res.json(await mineIn(c.id, user.id));
  const next = { ...progress, [lesson.id]: creditTime(lesson, progress[lesson.id], seconds, e.updatedAt) };
  const updated = await prisma.courseEnrollment.update({ where: { id: e.id }, data: { progress: json(next) } });
  // a course without an exam is completed when every lesson is
  if (!examOf(c).length && allLessonsDone(lessons, next)) await complete(c, updated);
  res.json(await mineIn(c.id, user.id));
}));

const examLimiter = createLimiter(15, 60 * 60_000);

/** Submit the final exam: multiple choice is graded now, written answers go to the instructor. */
coursesRouter.post('/:id/exam', ah(async (req, res) => {
  const user = requireAuth(req);
  if (!examLimiter(`exam:${user.id}`).ok) throw new HttpError(429, 'Muitas tentativas em pouco tempo. Tente de novo mais tarde.');
  const { answers } = z.object({ answers: z.record(z.union([z.number().int(), z.string().max(8000, 'Use até 8.000 caracteres por resposta.')])) }).parse(req.body ?? {});
  const c = await prisma.course.findUnique({ where: { id: req.params.id } });
  if (!c) throw notFound('Curso não encontrado.');
  const e = await prisma.courseEnrollment.findUnique({ where: { courseId_userId: { courseId: c.id, userId: user.id } }, include: { attempts: true } });
  if (!e || e.status === 'withdrawn') throw new HttpError(403, 'Inscreva-se no curso para fazer a prova.');
  const exam = examOf(c);
  if (!exam.length) throw new HttpError(409, 'Este curso não tem prova.');
  if (!allLessonsDone(lessonsOf(c), progressOf(e))) throw new HttpError(409, 'Conclua todas as aulas antes de fazer a prova.');
  if (e.attempts.some((a) => a.status === 'passed')) throw new HttpError(409, 'Você já foi aprovado(a) neste curso.');
  if (e.attempts.some((a) => a.status === 'pending')) throw new HttpError(409, 'Sua prova anterior ainda está em correção.');
  const clean_: Answers = {};
  for (const q of exam) {
    const a = answers[q.id];
    if (q.kind === 'choice' && typeof a === 'number' && a >= 0 && a < q.options.length) clean_[q.id] = a;
    if (q.kind === 'text' && typeof a === 'string') clean_[q.id] = a.trim();
  }
  const { grades, pending } = autoGrade(exam, clean_);
  const result = pending.length ? { score: null, status: 'pending' as const } : verdict(exam, grades, c.passingScore);
  const attempt: CourseAttempt = await prisma.courseAttempt.create({
    data: { courseId: c.id, enrollmentId: e.id, userId: user.id, answers: json(clean_), grades: json(grades), score: result.score, status: result.status, ...(result.status !== 'pending' && { reviewedAt: new Date() }) },
  });
  if (result.status === 'passed') await complete(c, e);
  if (result.status === 'pending' && c.createdById && c.createdById !== user.id) {
    await notify(c.createdById, user.id, 'course_exam', `${user.name} enviou a prova de “${c.title}”`, 'Há respostas por extenso para corrigir.', '/admin/cursos');
  }
  res.status(201).json({ attempt: clean(attempt), me: await mineIn(c.id, user.id) });
}));

/** Issue the certificate of a course completed before certificates were turned on. */
coursesRouter.post('/:id/certificate', ah(async (req, res) => {
  const user = requireAuth(req);
  const c = await prisma.course.findUnique({ where: { id: req.params.id } });
  if (!c) throw notFound('Curso não encontrado.');
  const e = await prisma.courseEnrollment.findUnique({ where: { courseId_userId: { courseId: c.id, userId: user.id } } });
  if (!e || e.status !== 'completed') throw new HttpError(409, 'Conclua o curso para emitir o certificado.');
  if (!c.certificateEnabled) throw new HttpError(409, 'Este curso não emite certificado.');
  res.status(201).json(clean(await issueCertificate(c, e)));
}));

/** Students of a course with their progress and exams (its author or an admin). */
coursesRouter.get('/:id/enrollments', ah(async (req, res) => {
  const user = requirePerm(req, 'courses:manage');
  const c = await prisma.course.findUnique({ where: { id: req.params.id } });
  if (!c) throw notFound();
  if (!manages(user, c)) throw forbidden('Só quem criou o curso (ou um administrador) vê os alunos.');
  const rows = await prisma.courseEnrollment.findMany({
    where: { courseId: c.id },
    orderBy: { createdAt: 'asc' },
    include: { attempts: { orderBy: { submittedAt: 'desc' } }, certificate: { select: { id: true, verificationCode: true } } },
  });
  const people = new Map((await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.userId) } }, select: { ...personSelect, email: true } })).map((u) => [u.id, clean(u)]));
  const lessons = lessonsOf(c);
  res.json(rows.map(({ attempts, certificate, ...e }) => ({
    ...clean(e as unknown as Record<string, unknown>),
    status: e.status as EnrollmentStatus,
    user: people.get(e.userId),
    lessonsDone: lessons.filter((l) => lessonDone(l, progressOf(e))).length,
    lessonsTotal: lessons.length,
    attempts: attempts.map((a) => clean(a as unknown as Record<string, unknown>)),
    certificate,
  })));
}));
