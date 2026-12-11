import type { EventItem, ScheduleItem } from '@/types';

/** Local calendar day (YYYY-MM-DD) of a date. */
export function dayKey(d: Date | string) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

/** Every calendar day the event covers, from the first to the last. */
export function eventDays(ev: Pick<EventItem, 'startsAt' | 'endsAt'>): string[] {
  const days: string[] = [];
  const d = new Date(ev.startsAt);
  d.setHours(12, 0, 0, 0);
  const last = dayKey(ev.endsAt);
  for (let i = 0; i < 366; i++) {
    const k = dayKey(d);
    days.push(k);
    if (k >= last) break;
    d.setDate(d.getDate() + 1);
  }
  return days;
}

export const isMultiDay = (ev: Pick<EventItem, 'startsAt' | 'endsAt'>) => dayKey(ev.startsAt) !== dayKey(ev.endsAt);

/** Day of a program item: its own date, or the first day of the event. */
export const itemDay = (s: Pick<ScheduleItem, 'date'>, ev: Pick<EventItem, 'startsAt'>) => s.date || dayKey(ev.startsAt);

/** Moment an item starts (local time on its day). */
export function itemTime(s: Pick<ScheduleItem, 'date' | 'time'>, ev: Pick<EventItem, 'startsAt'>) {
  const [y, mo, d] = itemDay(s, ev).split('-').map(Number);
  const [h, m] = s.time.split(':').map(Number);
  return new Date(y!, (mo ?? 1) - 1, d ?? 1, h ?? 0, m ?? 0, 0, 0).getTime();
}

export interface ScheduleDay { date: string; items: { item: ScheduleItem; index: number }[] }

/** Program grouped by day, each day in time order (index = position in event.schedule). */
export function groupSchedule(ev: Pick<EventItem, 'startsAt' | 'schedule'>): ScheduleDay[] {
  const days = new Map<string, ScheduleDay>();
  ev.schedule.forEach((item, index) => {
    const date = itemDay(item, ev);
    if (!days.has(date)) days.set(date, { date, items: [] });
    days.get(date)!.items.push({ item, index });
  });
  return [...days.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({ ...d, items: d.items.sort((a, b) => a.item.time.localeCompare(b.item.time) || a.index - b.index) }));
}

/** "sábado, 12 de dezembro" · short: "sáb., 12/12" */
export function dateLabel(date: string, short = false) {
  const [y, m, d] = date.split('-').map(Number);
  const opts: Intl.DateTimeFormatOptions = short ? { weekday: 'short', day: '2-digit', month: '2-digit' } : { weekday: 'long', day: 'numeric', month: 'long' };
  return new Date(y!, (m ?? 1) - 1, d ?? 1).toLocaleDateString('pt-BR', opts);
}

/**
 * "Dia 2 · sábado, 31 de janeiro": days are numbered among the days that have
 * activities in the program (a weekly course is Dia 1, 2, 3…, not 1, 8, 15…).
 */
export function dayLabel(date: string, ev: Pick<EventItem, 'startsAt' | 'schedule'>) {
  const used = [...new Set(ev.schedule.map((s) => itemDay(s, ev)))].sort();
  const n = used.indexOf(date);
  return n >= 0 ? `Dia ${n + 1} · ${dateLabel(date)}` : dateLabel(date);
}
