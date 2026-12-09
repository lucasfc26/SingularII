import type { Certificate, EventItem, Registration } from '@/types';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I to avoid typos

export function randomCode(length: number, rand: () => number = Math.random) {
  return Array.from({ length }, () => ALPHABET[Math.floor(rand() * ALPHABET.length)]).join('');
}

/** Code participants type (or scan as QR) to claim an event certificate. */
export const newCertificateCode = (rand?: () => number) => `CERT-${randomCode(6, rand)}`;
/** Public code printed on the certificate to verify authenticity. */
export const newVerificationCode = (rand?: () => number) => `SGII-${randomCode(4, rand)}-${randomCode(4, rand)}`;

/** Why a participant can't claim the certificate yet (null when they can). */
export function certificateBlocker(ev: EventItem, reg: Registration | undefined, now = new Date()): { message: string; status: number } | null {
  if (!ev.certificateEnabled) return { message: 'Os certificados deste evento ainda não foram liberados.', status: 403 };
  if (new Date(ev.startsAt) > now) return { message: 'O certificado fica disponível depois que o evento começar.', status: 409 };
  if (!reg || reg.status !== 'confirmed') return { message: 'Não encontramos uma inscrição confirmada sua neste evento.', status: 403 };
  if (ev.certificateRequiresAttendance && !reg.attended) return { message: 'Sua presença ainda não foi confirmada pela organização do evento.', status: 403 };
  return null;
}

/** Workload in hours: configured value or the event duration, rounded to 0.5h. */
export function eventHours(ev: EventItem) {
  if (ev.workloadHours && ev.workloadHours > 0) return ev.workloadHours;
  const h = (+new Date(ev.endsAt) - +new Date(ev.startsAt)) / 36e5;
  return Math.max(0.5, Math.round(h * 2) / 2);
}

export function buildCertificate(
  ev: EventItem,
  reg: Registration,
  issuedBy: Certificate['issuedBy'],
  ids: { id: string; verificationCode: string },
  now = new Date(),
): Certificate {
  return {
    ...ids,
    eventId: ev.id,
    registrationId: reg.id,
    userId: reg.userId,
    participantName: reg.name,
    participantEmail: reg.email,
    eventTitle: ev.title,
    speakers: ev.speakers.map((s) => s.name),
    hours: eventHours(ev),
    eventStartsAt: ev.startsAt,
    eventEndsAt: ev.endsAt,
    issuedAt: now.toISOString(),
    issuedBy,
  };
}

/** Link encoded in the QR code shown to participants. */
export const claimUrl = (code: string, origin = typeof window !== 'undefined' ? window.location.origin : '') =>
  `${origin}/certificados?codigo=${encodeURIComponent(code)}`;

export const formatHours = (h: number) => `${String(h).replace('.', ',')} ${h === 1 ? 'hora' : 'horas'}`;
