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

/** Topic layout validation: widths on a 6-column grid. */
export const COL_SPANS = [2, 3, 4, 6] as const;
export function validLayout(l: unknown): l is { colSpan: 2 | 3 | 4 | 6; rowSpan: 1 | 2 } {
  if (!l || typeof l !== 'object') return false;
  const { colSpan, rowSpan } = l as Record<string, unknown>;
  return (COL_SPANS as readonly unknown[]).includes(colSpan) && (rowSpan === 1 || rowSpan === 2);
}

export const isHexColor = (c: unknown) => typeof c === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c);
