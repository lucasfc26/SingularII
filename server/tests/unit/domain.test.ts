import { describe, expect, it } from 'vitest';
import {
  certificateBlocker, eventHours, eventStatus, isHexColor, isLive, newCertificateCode, newVerificationCode, validLayout,
} from '../../src/lib/domain.js';

const now = new Date('2026-06-01T12:00:00Z');
const day = 864e5;

describe('isLive', () => {
  it('published is always live', () => expect(isLive({ status: 'published', publishedAt: new Date(+now + day) }, now)).toBe(true));
  it('scheduled is live only after its date', () => {
    expect(isLive({ status: 'scheduled', publishedAt: new Date(+now - day) }, now)).toBe(true);
    expect(isLive({ status: 'scheduled', publishedAt: new Date(+now + day) }, now)).toBe(false);
  });
  it('draft is never live', () => expect(isLive({ status: 'draft', publishedAt: new Date(+now - day) }, now)).toBe(false));
});

describe('eventStatus', () => {
  const base = { endsAt: new Date(+now + day), registeredCount: 0, capacity: 10 };
  it('completed after the end, even with override', () => expect(eventStatus({ ...base, endsAt: new Date(+now - 1), statusOverride: 'open' }, now)).toBe('completed'));
  it('override wins while running', () => expect(eventStatus({ ...base, statusOverride: 'closed' }, now)).toBe('closed'));
  it('full when capacity reached', () => expect(eventStatus({ ...base, registeredCount: 10 }, now)).toBe('full'));
  it('closed after the deadline', () => expect(eventStatus({ ...base, registrationDeadline: new Date(+now - 1) }, now)).toBe('closed'));
  it('soon before registrations open', () => expect(eventStatus({ ...base, registrationOpensAt: new Date(+now + 1) }, now)).toBe('soon'));
  it('open once the opening date passes', () => expect(eventStatus({ ...base, registrationOpensAt: new Date(+now - 1) }, now)).toBe('open'));
  it('override opens registrations early', () => expect(eventStatus({ ...base, registrationOpensAt: new Date(+now + 1), statusOverride: 'open' }, now)).toBe('open'));
  it('open otherwise', () => expect(eventStatus(base, now)).toBe('open'));
});

describe('certificateBlocker', () => {
  const ev = { certificateEnabled: true, certificateRequiresAttendance: true, startsAt: new Date(+now - day), endsAt: new Date(+now - day / 2) };
  const reg = { status: 'confirmed', attended: true };
  it('allows a present, confirmed participant', () => expect(certificateBlocker(ev, reg, now)).toBeNull());
  it('blocks when not released', () => expect(certificateBlocker({ ...ev, certificateEnabled: false }, reg, now)?.status).toBe(403));
  it('blocks before the event starts', () => expect(certificateBlocker({ ...ev, startsAt: new Date(+now + day) }, reg, now)?.status).toBe(409));
  it('blocks without a confirmed registration', () => {
    expect(certificateBlocker(ev, null, now)?.message).toMatch(/inscrição/);
    expect(certificateBlocker(ev, { status: 'interested', attended: true }, now)).not.toBeNull();
  });
  it('requires attendance only when configured', () => {
    expect(certificateBlocker(ev, { status: 'confirmed', attended: false }, now)?.message).toMatch(/presença/);
    expect(certificateBlocker({ ...ev, certificateRequiresAttendance: false }, { status: 'confirmed', attended: false }, now)).toBeNull();
  });
});

describe('eventHours', () => {
  it('uses the configured workload', () => expect(eventHours({ certificateEnabled: true, certificateRequiresAttendance: true, startsAt: now, endsAt: now, workloadHours: 8 })).toBe(8));
  it('falls back to the duration rounded to half hours', () => {
    const endsAt = new Date(+now + 3.2 * 36e5);
    expect(eventHours({ certificateEnabled: true, certificateRequiresAttendance: true, startsAt: now, endsAt })).toBe(3);
  });
  it('never returns less than half an hour', () => expect(eventHours({ certificateEnabled: true, certificateRequiresAttendance: true, startsAt: now, endsAt: now })).toBe(0.5));
});

describe('codes', () => {
  it('certificate code format', () => expect(newCertificateCode()).toMatch(/^CERT-[A-Z2-9]{6}$/));
  it('verification code format, without ambiguous chars', () => {
    for (let i = 0; i < 200; i++) expect(newVerificationCode()).toMatch(/^SGII-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  });
  it('is deterministic with a seeded random', () => expect(newCertificateCode(() => 0)).toBe('CERT-AAAAAA'));
});

describe('validators', () => {
  it('validLayout accepts 2/3/4/6 columns and 1/2 rows', () => {
    expect(validLayout({ colSpan: 4, rowSpan: 2 })).toBe(true);
    expect(validLayout({ colSpan: 5, rowSpan: 1 })).toBe(false);
    expect(validLayout({ colSpan: 2, rowSpan: 3 })).toBe(false);
    expect(validLayout(null)).toBe(false);
  });
  it('isHexColor', () => {
    expect(isHexColor('#22C55E')).toBe(true);
    expect(isHexColor('#fff')).toBe(true);
    expect(isHexColor('green')).toBe(false);
  });
});
