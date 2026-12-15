/**
 * Cursos: pure rules shared by the routes (and mirrored in src/utils/courses.ts
 * for the demo mode): lesson time, exam grading, workload.
 */

export interface Lesson {
  id: string;
  title: string;
  content: string;
  /** YouTube (or Vimeo) links played inside the lesson */
  videos: string[];
  /** Minimum time on the lesson, in minutes, before it counts as watched */
  minutes: number;
}

export type Question =
  | { id: string; kind: 'choice'; prompt: string; options: string[]; correct: number; points: number }
  | { id: string; kind: 'text'; prompt: string; guidance: string; points: number };

export interface LessonProgress {
  seconds: number;
  completedAt?: string | null;
}
export type Progress = Record<string, LessonProgress>;
export type Answers = Record<string, number | string>;
export type Grades = Record<string, number>;

/** Longest stretch one progress ping may credit (the page pings every ~15 s). */
export const MAX_PING_SECONDS = 60;

export const lessonDone = (l: Pick<Lesson, 'id'>, p: Progress) => !!p[l.id]?.completedAt;
export const allLessonsDone = (lessons: Pick<Lesson, 'id'>[], p: Progress) => lessons.every((l) => lessonDone(l, p));

/**
 * Credit time spent on a lesson. The credit can't exceed the real time since
 * the enrollment's last update, so several tabs or forged requests don't speed
 * a course up.
 */
export function creditTime(lesson: Lesson, prev: LessonProgress | undefined, seconds: number, lastUpdate: Date, now = new Date()): LessonProgress {
  const elapsed = Math.max(0, (now.getTime() - lastUpdate.getTime()) / 1000);
  const credit = Math.max(0, Math.min(seconds, MAX_PING_SECONDS, elapsed + 3));
  const total = Math.round((prev?.seconds ?? 0) + credit);
  const completedAt = prev?.completedAt ?? (total >= lesson.minutes * 60 ? now.toISOString() : null);
  return { seconds: total, completedAt };
}

/** Certificate workload: configured hours, or the lessons' minimum time rounded to half hours. */
export function courseHours(c: { workloadHours?: number | null; lessons: Pick<Lesson, 'minutes'>[] }) {
  if (c.workloadHours && c.workloadHours > 0) return c.workloadHours;
  const minutes = c.lessons.reduce((s, l) => s + (l.minutes || 0), 0);
  return Math.max(0.5, Math.round(minutes / 30) / 2);
}

export const totalPoints = (exam: Question[]) => exam.reduce((s, q) => s + q.points, 0);

/** Score (0-100, one decimal) for the points awarded. */
export function scoreOf(exam: Question[], grades: Grades) {
  const total = totalPoints(exam);
  if (!total) return 100;
  const got = exam.reduce((s, q) => s + Math.min(q.points, Math.max(0, grades[q.id] ?? 0)), 0);
  return Math.round((got / total) * 1000) / 10;
}

/**
 * Grade what can be graded automatically: multiple choice, and blank written
 * answers (0). `pending` lists the written answers the instructor must grade.
 */
export function autoGrade(exam: Question[], answers: Answers): { grades: Grades; pending: string[] } {
  const grades: Grades = {};
  const pending: string[] = [];
  for (const q of exam) {
    const a = answers[q.id];
    if (q.kind === 'choice') grades[q.id] = a === q.correct ? q.points : 0;
    else if (typeof a === 'string' && a.trim()) pending.push(q.id);
    else grades[q.id] = 0;
  }
  return { grades, pending };
}

export function verdict(exam: Question[], grades: Grades, passingScore: number) {
  const score = scoreOf(exam, grades);
  return { score, status: score >= passingScore ? ('passed' as const) : ('failed' as const) };
}

/** What students see of the exam: never the right option or the grading notes. */
export const publicExam = (exam: Question[]) =>
  exam.map((q) => (q.kind === 'choice' ? { id: q.id, kind: q.kind, prompt: q.prompt, options: q.options, points: q.points } : { id: q.id, kind: q.kind, prompt: q.prompt, points: q.points }));
