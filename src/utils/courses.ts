import type { AttemptStatus, Course, CourseLesson, CourseStatus, ExamQuestion, LessonProgress } from '@/types';

/* Same rules as server/src/lib/courses.ts (demo mode applies them in the browser). */

export const COURSE_STATUS: Record<CourseStatus, { label: string; tone: 'success' | 'warning' | 'neutral' }> = {
  published: { label: 'Inscrições abertas', tone: 'success' },
  closed: { label: 'Inscrições encerradas', tone: 'neutral' },
  draft: { label: 'Rascunho', tone: 'warning' },
};

export const ATTEMPT_STATUS: Record<AttemptStatus, { label: string; tone: 'warning' | 'success' | 'danger' }> = {
  pending: { label: 'Em correção', tone: 'warning' },
  passed: { label: 'Aprovado(a)', tone: 'success' },
  failed: { label: 'Não aprovado(a)', tone: 'danger' },
};

/** Longest stretch one progress ping may credit (the page pings every ~15 s). */
export const MAX_PING_SECONDS = 60;
export const PING_EVERY_SECONDS = 15;

type Progress = Record<string, LessonProgress>;
export const lessonDone = (l: Pick<CourseLesson, 'id'>, p: Progress | undefined) => !!p?.[l.id]?.completedAt;
export const allLessonsDone = (lessons: Pick<CourseLesson, 'id'>[], p: Progress | undefined) => lessons.every((l) => lessonDone(l, p));

/** Credit time on a lesson, never more than the real time since the last update. */
export function creditTime(lesson: CourseLesson, prev: LessonProgress | undefined, seconds: number, lastUpdate: Date, now = new Date()): LessonProgress {
  const elapsed = Math.max(0, (now.getTime() - lastUpdate.getTime()) / 1000);
  const credit = Math.max(0, Math.min(seconds, MAX_PING_SECONDS, elapsed + 3));
  const total = Math.round((prev?.seconds ?? 0) + credit);
  const completedAt = prev?.completedAt ?? (total >= lesson.minutes * 60 ? now.toISOString() : null);
  return { seconds: total, completedAt };
}

/** Certificate workload: configured hours, or the lessons' minimum time rounded to half hours. */
export function courseHours(c: Pick<Course, 'workloadHours'> & { lessons: Pick<CourseLesson, 'minutes'>[] }) {
  if (c.workloadHours && c.workloadHours > 0) return c.workloadHours;
  const minutes = c.lessons.reduce((s, l) => s + (l.minutes || 0), 0);
  return Math.max(0.5, Math.round(minutes / 30) / 2);
}

export const totalPoints = (exam: ExamQuestion[]) => exam.reduce((s, q) => s + q.points, 0);

export function scoreOf(exam: ExamQuestion[], grades: Record<string, number>) {
  const total = totalPoints(exam);
  if (!total) return 100;
  const got = exam.reduce((s, q) => s + Math.min(q.points, Math.max(0, grades[q.id] ?? 0)), 0);
  return Math.round((got / total) * 1000) / 10;
}

/** Multiple choice and blank written answers are graded now; `pending` = written answers for the instructor. */
export function autoGrade(exam: ExamQuestion[], answers: Record<string, number | string>) {
  const grades: Record<string, number> = {};
  const pending: string[] = [];
  for (const q of exam) {
    const a = answers[q.id];
    if (q.kind === 'choice') grades[q.id] = a === q.correct ? q.points : 0;
    else if (typeof a === 'string' && a.trim()) pending.push(q.id);
    else grades[q.id] = 0;
  }
  return { grades, pending };
}

export function verdict(exam: ExamQuestion[], grades: Record<string, number>, passingScore: number) {
  const score = scoreOf(exam, grades);
  return { score, status: score >= passingScore ? ('passed' as const) : ('failed' as const) };
}

/** What students see of the exam: never the right option or the grading notes. */
export const publicExam = (exam: ExamQuestion[]): ExamQuestion[] =>
  exam.map((q) => (q.kind === 'choice' ? { id: q.id, kind: q.kind, prompt: q.prompt, options: q.options, points: q.points } : { id: q.id, kind: q.kind, prompt: q.prompt, points: q.points }));

export const formatMinutes = (m: number) => {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
};

export const formatClock = (s: number) => {
  const v = Math.max(0, Math.floor(s));
  const h = Math.floor(v / 3600);
  const mm = String(Math.floor((v % 3600) / 60)).padStart(2, '0');
  const ss = String(v % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};

export const formatScore = (n: number) => String(n).replace('.', ',');

/** Short state for the course card. */
export function courseState(c: Pick<Course, 'status'>) {
  return COURSE_STATUS[c.status];
}
