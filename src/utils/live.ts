import { useEffect, useState } from 'react';
import { itemTime } from './schedule';

/** Countdown like "2 h 14 min" / "8 min 05 s". */
export function countdown(ms: number) {
  if (ms <= 0) return 'agora';
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`;
  return `${m} min ${String(sec).padStart(2, '0')} s`;
}

/** Current time, updated every `every` ms. */
export function useNow(every = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), every);
    return () => window.clearInterval(t);
  }, [every]);
  return now;
}

/**
 * Index of the schedule item happening now: the latest one that has started.
 * Times are "HH:MM" on the item's day (`date`, or the event's first day).
 */
export function currentScheduleIndex(schedule: { time: string; date?: string }[], startsAt: string, endsAt: string, now = Date.now()) {
  if (now < Date.parse(startsAt) || now > Date.parse(endsAt)) return -1;
  let idx = -1;
  let best = -Infinity;
  schedule.forEach((s, i) => {
    const t = itemTime(s, { startsAt });
    if (t <= now && t >= best) {
      best = t;
      idx = i;
    }
  });
  return idx;
}
