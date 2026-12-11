import { useEffect, useState } from 'react';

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

/** Index of the schedule item happening now (times are "HH:MM" on the event's day). */
export function currentScheduleIndex(schedule: { time: string }[], startsAt: string, endsAt: string, now = Date.now()) {
  if (now < Date.parse(startsAt) || now > Date.parse(endsAt)) return -1;
  const day = new Date(startsAt);
  let idx = -1;
  schedule.forEach((s, i) => {
    const [h, m] = s.time.split(':').map(Number);
    const t = new Date(day);
    t.setHours(h ?? 0, m ?? 0, 0, 0);
    if (t.getTime() <= now) idx = i;
  });
  return idx;
}
