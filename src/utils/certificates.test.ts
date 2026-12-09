import { describe, expect, it } from 'vitest';
import type { EventItem, Registration } from '@/types';
import { buildCertificate, certificateBlocker, claimUrl, eventHours, formatHours, newCertificateCode } from './certificates';

const now = new Date('2026-06-10T12:00:00Z');
const ev = {
  id: 'e1', title: 'Palestra', startsAt: '2026-06-09T19:00:00Z', endsAt: '2026-06-09T22:00:00Z', speakers: [{ id: 's', name: 'Helena', role: '', affiliation: '', hue: '' }],
  certificateEnabled: true, certificateRequiresAttendance: true,
} as unknown as EventItem;
const reg = { id: 'r1', eventId: 'e1', userId: 'u5', name: 'Ana', email: 'ana@x.com', status: 'confirmed', attended: true } as Registration;

describe('certificates', () => {
  it('builds a certificate with participant, speakers and hours', () => {
    const c = buildCertificate(ev, reg, 'code', { id: 'c1', verificationCode: 'SGII-AAAA-BBBB' }, now);
    expect(c).toMatchObject({ participantName: 'Ana', speakers: ['Helena'], hours: 3, eventTitle: 'Palestra', issuedBy: 'code', issuedAt: now.toISOString() });
  });
  it('workload overrides duration', () => expect(eventHours({ ...ev, workloadHours: 8 })).toBe(8));
  it('blocks missing attendance only when required', () => {
    expect(certificateBlocker(ev, { ...reg, attended: false }, now)?.status).toBe(403);
    expect(certificateBlocker({ ...ev, certificateRequiresAttendance: false }, { ...reg, attended: false }, now)).toBeNull();
  });
  it('QR link points at the claim page with the code', () => expect(claimUrl('CERT-ABC123', 'https://x.org')).toBe('https://x.org/certificados?codigo=CERT-ABC123'));
  it('formats hours in Portuguese', () => {
    expect(formatHours(1)).toBe('1 hora');
    expect(formatHours(2.5)).toBe('2,5 horas');
  });
  it('codes avoid ambiguous characters', () => expect(newCertificateCode()).toMatch(/^CERT-[A-HJ-NP-Z2-9]{6}$/));
});
