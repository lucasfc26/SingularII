import { beforeEach, describe, expect, it } from 'vitest';
import { authService, certificatesService, searchAll, settingsService } from './index';
import { coursesService, type CourseInput } from './courses';
import { session } from './session';
import { autoGrade, courseHours, creditTime, scoreOf, verdict } from '@/utils/courses';
import { sectionForPath } from '@/utils/sections';
import type { ExamQuestion } from '@/types';

/** Regression suite for Cursos in demo mode (same rules as the API). */
const as = async (email: string) => {
  const u = await authService.login(email, 'cosmos123');
  session.set(u.id, u.role);
  return u;
};
const SUPER = 'admin@singularii.ciencia';
const EDITOR = 'editora@singularii.ciencia';
const COLAB = 'colaborador@singularii.ciencia';
const READER = 'leitor@singularii.ciencia';

const exam: ExamQuestion[] = [
  { id: 'q1', kind: 'choice', prompt: '2 + 2', options: ['3', '4'], correct: 1, points: 6 },
  { id: 'q2', kind: 'text', prompt: 'Explique.', guidance: '…', points: 4 },
];
const input = (patch: Partial<CourseInput> = {}): CourseInput => ({
  title: 'Curso de teste', summary: '', description: '', cover: '', tags: [], instructors: ['Prof. X'], workloadHours: null, passingScore: 70,
  certificateEnabled: true, status: 'published',
  lessons: [{ id: 'l1', title: 'Aula 1', content: 'Texto', videos: [], minutes: 0 }, { id: 'l2', title: 'Aula 2', content: 'Texto 2', videos: [], minutes: 0 }],
  exam, ...patch,
});

beforeEach(() => {
  session.set(null, null);
});

describe('regras dos cursos', () => {
  it('grades multiple choice at once and leaves written answers to the instructor', () => {
    const { grades, pending } = autoGrade(exam, { q1: 1, q2: 'resposta' });
    expect(grades).toEqual({ q1: 6 });
    expect(pending).toEqual(['q2']);
    expect(autoGrade(exam, { q1: 0, q2: '  ' })).toEqual({ grades: { q1: 0, q2: 0 }, pending: [] });
    expect(scoreOf(exam, { q1: 6, q2: 2 })).toBe(80);
    expect(verdict(exam, { q1: 6, q2: 0 }, 70)).toEqual({ score: 60, status: 'failed' });
  });

  it('credits lesson time only as real time passes', () => {
    const lesson = { id: 'l', title: '', content: '', videos: [], minutes: 1 };
    const now = new Date();
    const a = creditTime(lesson, undefined, 60, now, now);
    expect(a.seconds).toBe(3);
    expect(a.completedAt).toBeNull();
    const b = creditTime(lesson, a, 60, new Date(now.getTime() - 120_000), now);
    expect(b.seconds).toBe(63);
    expect(b.completedAt).toBeTruthy();
  });

  it('workload: configured hours or the lessons rounded to half hours', () => {
    expect(courseHours({ workloadHours: 4, lessons: [] })).toBe(4);
    expect(courseHours({ workloadHours: null, lessons: [{ minutes: 50 }, { minutes: 25 }] })).toBe(1.5);
    expect(courseHours({ workloadHours: null, lessons: [] })).toBe(0.5);
  });

  it('maps /cursos to its page switch', () => {
    expect(sectionForPath('/cursos/abc')).toBe('courses');
  });
});

describe('cursos (modo demonstração)', () => {
  it('lists the demo courses without contents or exam', async () => {
    const list = await coursesService.list();
    expect(list.length).toBeGreaterThanOrEqual(3);
    expect(list.every((c) => c.exam.length === 0 && c.lessons.every((l) => l.locked && !l.content))).toBe(true);
  });

  it('enroll, watch the lessons, take the exam, get graded and receive the certificate', async () => {
    await as(READER);
    await expect(coursesService.create(input())).rejects.toMatchObject({ status: 403 });
    await as(COLAB);
    const c = await coursesService.create(input());
    expect(c.exam[0]).toMatchObject({ correct: 1 });

    await as(READER);
    const before = await coursesService.get(c.slug);
    expect(before.lessons[0]!.locked).toBe(true);
    await coursesService.enroll(c.id);
    const after = await coursesService.get(c.slug);
    expect(after.lessons[0]!.content).toBe('Texto');
    expect(after.exam[0]).not.toHaveProperty('correct');
    expect(after.exam[1]).not.toHaveProperty('guidance');

    await expect(coursesService.submitExam(c.id, { q1: 1 })).rejects.toMatchObject({ status: 409 });
    await coursesService.ping(c.id, 'l1', 0);
    await coursesService.ping(c.id, 'l2', 0);
    const { attempt } = await coursesService.submitExam(c.id, { q1: 1, q2: 'Minha resposta' });
    expect(attempt.status).toBe('pending');

    await as(EDITOR);
    await expect(coursesService.grade(attempt.id, { q2: 4 }, '')).rejects.toMatchObject({ status: 403 });
    await as(COLAB);
    await expect(coursesService.grade(attempt.id, { q2: 9 }, '')).rejects.toMatchObject({ status: 400 });
    const graded = await coursesService.grade(attempt.id, { q2: 2 }, 'Bom');
    expect(graded).toMatchObject({ status: 'passed', score: 80 });

    await as(READER);
    const me = (await coursesService.get(c.slug)).me!;
    expect(me.enrollment.status).toBe('completed');
    const cert = (await certificatesService.mine()).find((x) => x.kind === 'course' && x.eventId === c.id)!;
    expect(cert.eventTitle).toBe('Curso de teste');
    expect((await certificatesService.verify(cert.verificationCode))?.participantEmail).toBeUndefined();
    expect((await coursesService.mine()).some((e) => e.courseId === c.id && e.certificate)).toBe(true);
  });

  it('a course without exam completes with the lessons', async () => {
    await as(COLAB);
    const c = await coursesService.create(input({ title: 'Sem prova', exam: [], lessons: [{ id: 'a', title: 'Única', content: '', videos: [], minutes: 0 }] }));
    await as(READER);
    await coursesService.enroll(c.id);
    const me = await coursesService.ping(c.id, 'a', 0);
    expect(me.enrollment.status).toBe('completed');
    expect(me.certificate).toBeTruthy();
  });

  it('refuses invalid exams and videos', async () => {
    await as(COLAB);
    await expect(coursesService.create(input({ exam: [{ ...exam[0]!, correct: 5 } as ExamQuestion] }))).rejects.toMatchObject({ status: 400 });
    await expect(coursesService.create(input({ lessons: [{ id: 'x', title: 'A', content: '', videos: ['não é link'], minutes: 0 }] }))).rejects.toMatchObject({ status: 400 });
  });

  it('switched off, Cursos disappears for visitors and from the search', async () => {
    await as(SUPER);
    await settingsService.update({ coursesEnabled: false });
    session.set(null, null);
    await expect(coursesService.list()).rejects.toMatchObject({ status: 404 });
    expect((await searchAll('astronomia')).some((h) => h.kind === 'curso')).toBe(false);
    await as(SUPER);
    await settingsService.update({ coursesEnabled: true });
    session.set(null, null);
    expect((await searchAll('astronomia observacional')).some((h) => h.kind === 'curso')).toBe(true);
  });
});
