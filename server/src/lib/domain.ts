/** Pure domain rules shared by routes (unit-tested in tests/unit). */

export type PublishStatus = 'draft' | 'published' | 'scheduled';

export function isLive(x: { status: string; publishedAt: Date | string }, now = new Date()) {
  return x.status === 'published' || (x.status === 'scheduled' && new Date(x.publishedAt) <= now);
}

/** Prisma `where` for publicly visible articles/news. */
export const liveWhere = (now = new Date()) => ({
  OR: [{ status: 'published' }, { status: 'scheduled', publishedAt: { lte: now } }],
});

/** `soon`: registrations open later (registrationOpensAt in the future). */
export type EventStatus = 'soon' | 'open' | 'closed' | 'full' | 'completed';

export function eventStatus(
  e: { endsAt: Date | string; statusOverride?: string | null; registeredCount: number; capacity: number; registrationOpensAt?: Date | string | null; registrationDeadline?: Date | string | null },
  now = new Date(),
): EventStatus {
  if (new Date(e.endsAt) < now) return 'completed';
  if (e.statusOverride) return e.statusOverride as EventStatus;
  if (e.registeredCount >= e.capacity) return 'full';
  if (e.registrationDeadline && new Date(e.registrationDeadline) < now) return 'closed';
  if (e.registrationOpensAt && new Date(e.registrationOpensAt) > now) return 'soon';
  return 'open';
}

/** Why a confirmed registration is refused, for a status other than `open`. */
export const registrationClosedMessage = (st: EventStatus) =>
  st === 'full' ? 'Este evento atingiu o limite de participantes.' : st === 'soon' ? 'As inscrições para este evento ainda não abriram.' : 'As inscrições para este evento estão encerradas.';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const randomCode = (n: number, rand: () => number = Math.random) =>
  Array.from({ length: n }, () => ALPHABET[Math.floor(rand() * ALPHABET.length)]).join('');
export const newCertificateCode = (rand?: () => number) => `CERT-${randomCode(6, rand)}`;
export const newVerificationCode = (rand?: () => number) => `SGII-${randomCode(4, rand)}-${randomCode(4, rand)}`;
export const newRegistrationCode = (rand?: () => number) => `HZ-${randomCode(5, rand)}`;

interface EventLike {
  certificateEnabled: boolean;
  certificateRequiresAttendance: boolean;
  startsAt: Date | string;
  endsAt: Date | string;
  workloadHours?: number | null;
}
interface RegLike {
  status: string;
  attended?: boolean | null;
}

/** Why a participant can't claim the certificate (null when allowed). */
export function certificateBlocker(ev: EventLike, reg: RegLike | null | undefined, now = new Date()): { status: number; message: string } | null {
  if (!ev.certificateEnabled) return { status: 403, message: 'Os certificados deste evento ainda não foram liberados.' };
  if (new Date(ev.startsAt) > now) return { status: 409, message: 'O certificado fica disponível depois que o evento começar.' };
  if (!reg || reg.status !== 'confirmed') return { status: 403, message: 'Não encontramos uma inscrição confirmada sua neste evento.' };
  if (ev.certificateRequiresAttendance && !reg.attended) return { status: 403, message: 'Sua presença ainda não foi confirmada pela organização do evento.' };
  return null;
}

export function eventHours(ev: EventLike) {
  if (ev.workloadHours && ev.workloadHours > 0) return ev.workloadHours;
  const h = (+new Date(ev.endsAt) - +new Date(ev.startsAt)) / 36e5;
  return Math.max(0.5, Math.round(h * 2) / 2);
}

/* ---------------- Ao Vivo attendance ---------------- */

/** The room sends a heartbeat every 30 s while the stream is open and visible. */
export const HEARTBEAT_SECONDS = 30;
/** Longest gap between two heartbeats still counted (a slow or throttled tab). */
export const MAX_HEARTBEAT_GAP = 75;

/** Seconds of watching to add for a heartbeat: the time since the previous one, capped. */
export function heartbeatDelta(lastSeenAt: Date | string | null | undefined, now = new Date()) {
  if (!lastSeenAt) return 0;
  const gap = (now.getTime() - new Date(lastSeenAt).getTime()) / 1000;
  return gap > 0 ? Math.min(Math.round(gap), MAX_HEARTBEAT_GAP) : 0;
}

export const eventSeconds = (ev: { startsAt: Date | string; endsAt: Date | string }) => Math.max(0, Math.round((+new Date(ev.endsAt) - +new Date(ev.startsAt)) / 1000));

/** Seconds a person must watch for automatic attendance (null when the rule is off). */
export function requiredWatchSeconds(ev: { startsAt: Date | string; endsAt: Date | string; liveAttendancePercent?: number | null }) {
  const pct = ev.liveAttendancePercent;
  if (!pct || pct <= 0) return null;
  return Math.ceil((eventSeconds(ev) * Math.min(100, pct)) / 100);
}

/** Topic layout validation: widths on a 6-column grid. */
export const COL_SPANS = [2, 3, 4, 6] as const;
export function validLayout(l: unknown): l is { colSpan: 2 | 3 | 4 | 6; rowSpan: 1 | 2 } {
  if (!l || typeof l !== 'object') return false;
  const { colSpan, rowSpan } = l as Record<string, unknown>;
  return (COL_SPANS as readonly unknown[]).includes(colSpan) && (rowSpan === 1 || rowSpan === 2);
}

export const isHexColor = (c: unknown) => typeof c === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c);
