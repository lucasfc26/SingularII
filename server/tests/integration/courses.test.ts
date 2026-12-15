import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, prisma, reseed, resetTokens } from './helpers.js';
import { invalidateSettings } from '../../src/lib/settings.js';

const setSettings = async (patch: Record<string, unknown>) => {
  await api().patch('/api/settings').set(await bearer('superadmin')).send(patch).expect(200);
  invalidateSettings();
};

/** Pretend the student's last progress update was `seconds` ago (the server only credits real elapsed time). */
const rewind = (enrollmentId: string, seconds: number) =>
  prisma.$executeRaw`UPDATE "CourseEnrollment" SET "updatedAt" = NOW() - make_interval(secs => ${seconds}) WHERE id = ${enrollmentId}`;

beforeAll(async () => {
  await reseed();
  invalidateSettings();
  resetTokens();
});
afterAll(() => prisma.$disconnect());

const course = {
  title: 'Óptica geométrica em 3 aulas',
  summary: 'Reflexão, refração e lentes.',
  instructors: ['Profa. Ana'],
  passingScore: 70,
  status: 'published',
  lessons: [
    { id: 'l1', title: 'Reflexão', content: 'Ângulo de incidência = ângulo de reflexão.', videos: ['https://www.youtube.com/watch?v=abcdefghijk'], minutes: 1 },
    { id: 'l2', title: 'Refração', content: 'Lei de Snell.', videos: [], minutes: 0 },
  ],
  exam: [
    { id: 'q1', kind: 'choice', prompt: 'n1 sen θ1 = ?', options: ['n2 sen θ2', 'n2 cos θ2'], correct: 0, points: 6 },
    { id: 'q2', kind: 'text', prompt: 'Explique a miragem.', guidance: 'gradiente de índice de refração', points: 4 },
  ],
};

describe('cursos', () => {
  let id = '';
  let slug = '';

  it('demo courses are seeded', async () => {
    const list = await api().get('/api/courses').expect(200);
    expect(list.body.length).toBeGreaterThanOrEqual(3);
    // lists never carry lesson contents or the exam
    expect(list.body.every((c: { exam: unknown[]; lessons: { content: string }[] }) => c.exam.length === 0 && c.lessons.every((l) => !l.content))).toBe(true);
  });

  it('the team creates a course; readers cannot; invalid exams are refused', async () => {
    await api().post('/api/courses').set(await bearer('leitor')).send(course).expect(403);
    await api().post('/api/courses').set(await bearer('colaborador')).send({ ...course, exam: [{ ...course.exam[0], correct: 5 }] }).expect(400);
    await api().post('/api/courses').set(await bearer('colaborador')).send({ ...course, lessons: [course.lessons[0], { ...course.lessons[1], id: 'l1' }] }).expect(400);
    const res = await api().post('/api/courses').set(await bearer('colaborador')).send(course).expect(201);
    id = res.body.id;
    slug = res.body.slug;
    expect(slug).toBe('optica-geometrica-em-3-aulas');
    expect(res.body.exam[0].correct).toBe(0); // the author sees the answers
    expect(res.body.hours).toBe(0.5);
  });

  it('visitors see the syllabus but not the contents nor the answers', async () => {
    const pub = await api().get(`/api/courses/${slug}`).expect(200);
    expect(pub.body.lessons.map((l: { title: string }) => l.title)).toEqual(['Reflexão', 'Refração']);
    expect(pub.body.lessons[0].content).toBe('');
    expect(pub.body.lessons[0].locked).toBe(true);
    expect(pub.body.exam).toEqual([]);
    expect(pub.body.examCount).toBe(2);
    expect(pub.body.me).toBeNull();
  });

  it('a student enrolls and then gets the contents, never the right answers', async () => {
    await api().post(`/api/courses/${id}/enroll`).expect(401);
    const me = await api().post(`/api/courses/${id}/enroll`).set(await bearer('leitor')).expect(201);
    expect(me.body.enrollment.status).toBe('active');
    await api().post(`/api/courses/${id}/enroll`).set(await bearer('leitor')).expect(409);
    const c = await api().get(`/api/courses/${slug}`).set(await bearer('leitor')).expect(200);
    expect(c.body.lessons[0].content).toContain('incidência');
    expect(c.body.exam).toHaveLength(2);
    expect(c.body.exam[0].correct).toBeUndefined();
    expect(c.body.exam[1].guidance).toBeUndefined();
  });

  it('lesson time is credited only as real time passes', async () => {
    const e = await prisma.courseEnrollment.findFirstOrThrow({ where: { courseId: id } });
    // claiming a full minute right after enrolling credits only a few seconds
    let r = await api().post(`/api/courses/${id}/lessons/l1/progress`).set(await bearer('leitor')).send({ seconds: 60 }).expect(200);
    expect(r.body.enrollment.progress.l1.seconds).toBeLessThan(10);
    expect(r.body.enrollment.progress.l1.completedAt).toBeNull();
    // the exam is locked until every lesson is done
    await api().post(`/api/courses/${id}/exam`).set(await bearer('leitor')).send({ answers: { q1: 0 } }).expect(409);
    await rewind(e.id, 120);
    r = await api().post(`/api/courses/${id}/lessons/l1/progress`).set(await bearer('leitor')).send({ seconds: 60 }).expect(200);
    expect(r.body.enrollment.progress.l1.completedAt).toBeTruthy();
    // a lesson without minimum time is done on the first ping
    r = await api().post(`/api/courses/${id}/lessons/l2/progress`).set(await bearer('leitor')).send({ seconds: 0 }).expect(200);
    expect(r.body.enrollment.progress.l2.completedAt).toBeTruthy();
    await api().post(`/api/courses/${id}/lessons/l2/progress`).set(await bearer('colaborador')).send({ seconds: 5 }).expect(403); // not enrolled
  });

  it('written answers wait for the author, who grades them; passing issues the certificate', async () => {
    const sent = await api().post(`/api/courses/${id}/exam`).set(await bearer('leitor')).send({ answers: { q1: 0, q2: 'O ar quente perto do chão tem índice de refração menor.' } }).expect(201);
    expect(sent.body.attempt.status).toBe('pending');
    expect(sent.body.attempt.grades.q1).toBe(6);
    await api().post(`/api/courses/${id}/exam`).set(await bearer('leitor')).send({ answers: { q1: 0 } }).expect(409); // still being graded

    const notes = await api().get('/api/notifications').set(await bearer('colaborador')).expect(200);
    expect(notes.body.items.some((n: { kind: string }) => n.kind === 'course_exam')).toBe(true);

    const attemptId = sent.body.attempt.id;
    await api().patch(`/api/courses/attempts/${attemptId}`).set(await bearer('editor2')).send({ grades: { q2: 4 } }).expect(403);
    await api().patch(`/api/courses/attempts/${attemptId}`).set(await bearer('colaborador')).send({ grades: {} }).expect(400);
    await api().patch(`/api/courses/attempts/${attemptId}`).set(await bearer('colaborador')).send({ grades: { q2: 9 } }).expect(400); // above the question's points
    const graded = await api().patch(`/api/courses/attempts/${attemptId}`).set(await bearer('colaborador')).send({ grades: { q2: 3 }, feedback: 'Muito bem.' }).expect(200);
    expect(graded.body.score).toBe(90);
    expect(graded.body.status).toBe('passed');
    await api().patch(`/api/courses/attempts/${attemptId}`).set(await bearer('colaborador')).send({ grades: { q2: 0 } }).expect(409);

    const me = (await api().get(`/api/courses/${slug}`).set(await bearer('leitor')).expect(200)).body.me;
    expect(me.enrollment.status).toBe('completed');
    expect(me.certificate.verificationCode).toMatch(/^SGII-/);

    // the certificate is listed with the event ones and verifiable in public, without the e-mail
    const mine = await api().get('/api/certificates/mine').set(await bearer('leitor')).expect(200);
    const cert = mine.body.find((c: { kind: string; eventId: string }) => c.kind === 'course' && c.eventId === id);
    expect(cert.eventTitle).toBe(course.title);
    expect(cert.speakers).toEqual(['Profa. Ana']);
    const pub = await api().get(`/api/certificates/verify/${me.certificate.verificationCode}`).expect(200);
    expect(pub.body.kind).toBe('course');
    expect(pub.body.participantEmail).toBeUndefined();

    const resNotes = await api().get('/api/notifications').set(await bearer('leitor')).expect(200);
    expect(resNotes.body.items.some((n: { kind: string; link: string }) => n.kind === 'course_result' && n.link === `/cursos/${slug}`)).toBe(true);

    const students = await api().get(`/api/courses/${id}/enrollments`).set(await bearer('colaborador')).expect(200);
    expect(students.body[0].lessonsDone).toBe(2);
    expect(students.body[0].certificate).toBeTruthy();
    await api().post(`/api/courses/${id}/exam`).set(await bearer('leitor')).send({ answers: { q1: 0 } }).expect(409); // already passed
  });

  it('an all-multiple-choice exam is graded at once; failing allows another try', async () => {
    const c = await api().post('/api/courses').set(await bearer('editor')).send({ ...course, title: 'Curso só de múltipla escolha', lessons: [{ id: 'a', title: 'Única', content: '', videos: [], minutes: 0 }], exam: [course.exam[0]] }).expect(201);
    await api().post(`/api/courses/${c.body.id}/enroll`).set(await bearer('colaborador')).expect(201);
    await api().post(`/api/courses/${c.body.id}/lessons/a/progress`).set(await bearer('colaborador')).send({ seconds: 0 }).expect(200);
    const fail = await api().post(`/api/courses/${c.body.id}/exam`).set(await bearer('colaborador')).send({ answers: { q1: 1 } }).expect(201);
    expect(fail.body.attempt).toMatchObject({ status: 'failed', score: 0 });
    const pass = await api().post(`/api/courses/${c.body.id}/exam`).set(await bearer('colaborador')).send({ answers: { q1: 0 } }).expect(201);
    expect(pass.body.attempt).toMatchObject({ status: 'passed', score: 100 });
    expect(pass.body.me.certificate).toBeTruthy();
  });

  it('a course without exam is completed with the lessons', async () => {
    const c = await api().post('/api/courses').set(await bearer('editor')).send({ ...course, title: 'Curso sem prova', lessons: [{ id: 'a', title: 'Única', content: '', videos: [], minutes: 0 }], exam: [] }).expect(201);
    await api().post(`/api/courses/${c.body.id}/enroll`).set(await bearer('leitor')).expect(201);
    const r = await api().post(`/api/courses/${c.body.id}/lessons/a/progress`).set(await bearer('leitor')).send({ seconds: 0 }).expect(200);
    expect(r.body.enrollment.status).toBe('completed');
    expect(r.body.certificate).toBeTruthy();
  });

  it('drafts and closed courses refuse enrollments; only the author edits', async () => {
    await api().patch(`/api/courses/${id}`).set(await bearer('editor2')).send({ status: 'closed' }).expect(403);
    const r = await api().patch(`/api/courses/${id}`).set(await bearer('colaborador')).send({ status: 'closed' }).expect(200);
    expect(r.body.title).toBe(course.title); // untouched fields stay
    await api().post(`/api/courses/${id}/enroll`).set(await bearer('editor2')).expect(409);
    const d = await api().post('/api/courses').set(await bearer('colaborador')).send({ ...course, title: 'Curso rascunho', status: 'draft' }).expect(201);
    await api().get(`/api/courses/${d.body.id}`).expect(404);
    await api().get(`/api/courses/${d.body.id}`).set(await bearer('admin')).expect(200);
  });

  it('switched off by the superadmin, Cursos is 404 for visitors but stays in the panel', async () => {
    await setSettings({ coursesEnabled: false });
    await api().get('/api/courses').expect(404);
    await api().get('/api/courses').set(await bearer('leitor')).expect(404);
    await api().get('/api/courses').set(await bearer('editor')).expect(200);
    await api().patch('/api/settings').set(await bearer('admin')).send({ coursesEnabled: true }).expect(403);
    await setSettings({ coursesEnabled: true });
  });

  it('deleting a course removes enrollments, attempts and certificates', async () => {
    await api().delete(`/api/courses/${id}`).set(await bearer('editor2')).expect(403);
    await api().delete(`/api/courses/${id}`).set(await bearer('colaborador')).expect(204);
    expect(await prisma.courseEnrollment.count({ where: { courseId: id } })).toBe(0);
    expect(await prisma.courseAttempt.count({ where: { courseId: id } })).toBe(0);
    expect(await prisma.courseCertificate.count({ where: { courseId: id } })).toBe(0);
  });
});

describe('seed upgrade', () => {
  it('adds the demo courses and vacancies once to an older database', async () => {
    const { upgrade } = await import('../../prisma/seed.js');
    await prisma.course.deleteMany();
    await prisma.opportunity.deleteMany({ where: { id: 'opp-monitoria-fisica-basica' } });
    await prisma.settings.update({ where: { id: 'settings' }, data: { seedVersion: 0 } });
    await upgrade(prisma);
    expect(await prisma.course.count()).toBe(3);
    expect(await prisma.opportunity.count({ where: { id: 'opp-monitoria-fisica-basica' } })).toBe(1);
    // deleted demo rows stay deleted afterwards
    await prisma.course.deleteMany();
    await upgrade(prisma);
    expect(await prisma.course.count()).toBe(0);
  });
});
