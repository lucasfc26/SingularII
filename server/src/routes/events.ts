import { Router } from 'express';
import { z } from 'zod';
import type { CourseCertificate, Event, Registration } from '@prisma/client';
import { prisma } from '../db.js';
import { ah, forbidden, HttpError, notFound } from '../lib/errors.js';
import { requireAuth, requirePerm, type AuthUser } from '../lib/auth.js';
import { can, canManage, isAdmin } from '../lib/permissions.js';
import { clean } from '../lib/serialize.js';
import { certificateBlocker, eventHours, eventStatus, newCertificateCode, newRegistrationCode, newVerificationCode, registrationClosedMessage } from '../lib/domain.js';

async function getEvent(id: string) {
  const ev = await prisma.event.findUnique({ where: { id } });
  if (!ev) throw notFound('Evento não encontrado');
  return ev;
}

function assertManager(user: AuthUser, ev: Event) {
  if (!can(user.role, 'events:manage') && !can(user.role, 'certificates:manage')) throw forbidden();
  if (!canManage(user, ev)) throw forbidden('Você só pode gerenciar eventos criados por você.');
}

/** Issue (idempotent) a certificate for a confirmed registration. */
async function issue(ev: Event, reg: Registration, by: 'code' | 'staff', userId?: string) {
  const existing = await prisma.certificate.findUnique({ where: { registrationId: reg.id } });
  if (existing) return existing;
  const speakers = (ev.speakers as { name: string }[] | null)?.map((s) => s.name) ?? [];
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.certificate.create({
        data: {
          verificationCode: newVerificationCode(),
          eventId: ev.id,
          registrationId: reg.id,
          userId: reg.userId ?? userId ?? null,
          participantName: reg.name,
          participantEmail: reg.email,
          eventTitle: ev.title,
          speakers,
          hours: eventHours(ev),
          eventStartsAt: ev.startsAt,
          eventEndsAt: ev.endsAt,
          issuedBy: by,
        },
      });
    } catch (e) {
      if (attempt < 3 && (e as { code?: string }).code === 'P2002') continue; // verification code collision
      throw e;
    }
  }
}

/* ------------------------------------------------ /events/:id/... */
export const eventActionsRouter = Router({ mergeParams: true });

/** Organizing committee with the current name and photo of each account (public). */
eventActionsRouter.get('/:id/committee', ah(async (req, res) => {
  const ev = await getEvent(req.params.id!);
  const members = (Array.isArray(ev.committee) ? ev.committee : []) as { id: string; userId: string; role: string; name: string }[];
  const users = await prisma.user.findMany({ where: { id: { in: members.map((m) => m.userId) } }, select: { id: true, name: true, hue: true, avatar: true, handle: true, tag: true } });
  const byId = new Map(users.map((u) => [u.id, u]));
  res.json(members.flatMap((m) => {
    const u = byId.get(m.userId);
    return u ? [{ id: m.id, userId: m.userId, role: m.role, name: u.name, hue: u.hue, ...(u.avatar && { avatar: u.avatar }), ...(u.handle && u.tag && { handle: u.handle, tag: u.tag }) }] : [];
  }));
}));

/** Registrations of an event: managers see all; a participant only theirs. */
eventActionsRouter.get('/:id/registrations', ah(async (req, res) => {
  const ev = await getEvent(req.params.id!);
  const u = req.user;
  if (!u) return res.json([]);
  const where = canManage(u, ev) && (can(u.role, 'events:manage') || can(u.role, 'certificates:manage'))
    ? { eventId: ev.id }
    : { eventId: ev.id, OR: [{ userId: u.id }, { email: u.email }] };
  const rows = await prisma.registration.findMany({ where, orderBy: { createdAt: 'desc' } });
  res.json(rows.map(clean));
}));

eventActionsRouter.post('/:id/registrations', ah(async (req, res) => {
  const input = z.object({ name: z.string().trim().min(2), email: z.string().trim().email(), status: z.enum(['confirmed', 'interested']) }).parse(req.body);
  const email = input.email.toLowerCase();
  const settings = await prisma.settings.findUnique({ where: { id: 'settings' } });
  if (settings && !settings.registrationsEnabled) throw new HttpError(403, 'As inscrições estão temporariamente desativadas.');
  const userId = req.user?.id;

  const reg = await prisma.$transaction(async (tx) => {
    const ev = await tx.event.findUnique({ where: { id: req.params.id } });
    if (!ev) throw notFound('Evento não encontrado');
    const st = eventStatus(ev);
    if (input.status === 'confirmed' && st !== 'open') throw new HttpError(409, registrationClosedMessage(st));
    const existing = await tx.registration.findFirst({
      where: { eventId: ev.id, status: { not: 'cancelled' }, OR: [{ email }, ...(userId ? [{ userId }] : [])] },
    });
    if (existing && existing.status === input.status) throw new HttpError(409, 'Você já está inscrito neste evento.');
    const saved = existing
      ? await tx.registration.update({ where: { id: existing.id }, data: { status: input.status } })
      : await tx.registration.create({ data: { eventId: ev.id, userId, name: input.name, email, status: input.status, code: newRegistrationCode() } });
    if (input.status === 'confirmed' && existing?.status !== 'confirmed') await tx.event.update({ where: { id: ev.id }, data: { registeredCount: { increment: 1 } } });
    return saved;
  });
  res.status(201).json(clean(reg));
}));

/** Enable/disable certificates, set workload and (re)generate the claim code. */
eventActionsRouter.post('/:id/certificates/config', ah(async (req, res) => {
  const user = requireAuth(req);
  const ev = await getEvent(req.params.id!);
  assertManager(user, ev);
  const cfg = z.object({ enabled: z.boolean(), workloadHours: z.number().min(0.5).max(1000), requiresAttendance: z.boolean(), regenerate: z.boolean().optional() }).parse(req.body);
  let code = ev.certificateCode;
  if (cfg.regenerate || !code) {
    for (let i = 0; i < 5; i++) {
      code = newCertificateCode();
      if (!(await prisma.event.findUnique({ where: { certificateCode: code } }))) break;
    }
  }
  const updated = await prisma.event.update({
    where: { id: ev.id },
    data: { certificateEnabled: cfg.enabled, workloadHours: cfg.workloadHours, certificateRequiresAttendance: cfg.requiresAttendance, certificateCode: code },
  });
  res.json(clean(updated));
}));

eventActionsRouter.get('/:id/certificates', ah(async (req, res) => {
  const user = requireAuth(req);
  const ev = await getEvent(req.params.id!);
  assertManager(user, ev);
  const rows = await prisma.certificate.findMany({ where: { eventId: ev.id }, orderBy: { issuedAt: 'desc' } });
  res.json(rows.map(clean));
}));

eventActionsRouter.post('/:id/certificates/issue-attended', ah(async (req, res) => {
  const user = requireAuth(req);
  const ev = await getEvent(req.params.id!);
  assertManager(user, ev);
  const regs = await prisma.registration.findMany({ where: { eventId: ev.id, status: 'confirmed', attended: true, certificate: null } });
  for (const r of regs) await issue(ev, r, 'staff');
  res.json({ issued: regs.length });
}));

/* ------------------------------------------------ /registrations */
export const registrationsRouter = Router();

registrationsRouter.get('/', ah(async (req, res) => {
  const user = requirePerm(req, 'dashboard:view');
  const where = isAdmin(user.role) ? {} : { event: { createdById: user.id } };
  const rows = await prisma.registration.findMany({ where, orderBy: { createdAt: 'desc' } });
  res.json(rows.map(clean));
}));

registrationsRouter.get('/mine', ah(async (req, res) => {
  const user = requireAuth(req);
  const rows = await prisma.registration.findMany({ where: { OR: [{ userId: user.id }, { email: user.email }] }, orderBy: { createdAt: 'desc' } });
  res.json(rows.map(clean));
}));

registrationsRouter.post('/:id/cancel', ah(async (req, res) => {
  const user = requireAuth(req);
  const reg = await prisma.registration.findUnique({ where: { id: req.params.id }, include: { event: true } });
  if (!reg) throw notFound();
  const own = reg.userId === user.id || reg.email === user.email;
  if (!own && !canManage(user, reg.event)) throw forbidden();
  if (reg.status === 'cancelled') return res.status(204).end();
  await prisma.$transaction([
    prisma.registration.update({ where: { id: reg.id }, data: { status: 'cancelled' } }),
    ...(reg.status === 'confirmed' && reg.event.registeredCount > 0 ? [prisma.event.update({ where: { id: reg.eventId }, data: { registeredCount: { decrement: 1 } } })] : []),
  ]);
  res.status(204).end();
}));

/** Staff: mark attendance. */
registrationsRouter.patch('/:id', ah(async (req, res) => {
  const user = requireAuth(req);
  const reg = await prisma.registration.findUnique({ where: { id: req.params.id }, include: { event: true } });
  if (!reg) throw notFound();
  assertManager(user, reg.event);
  const { attended } = z.object({ attended: z.boolean() }).parse(req.body);
  const updated = await prisma.registration.update({ where: { id: reg.id }, data: { attended } });
  res.json(clean(updated));
}));

/* ------------------------------------------------ /certificates */
export const certificatesRouter = Router();

/** A course certificate in the same shape as an event certificate (the pages show both). */
const courseCertificateShape = (c: CourseCertificate) => ({
  id: c.id,
  kind: 'course',
  verificationCode: c.verificationCode,
  eventId: c.courseId,
  registrationId: c.enrollmentId,
  userId: c.userId,
  participantName: c.participantName,
  participantEmail: c.participantEmail,
  eventTitle: c.courseTitle,
  speakers: c.instructors,
  hours: c.hours,
  eventStartsAt: c.startedAt,
  eventEndsAt: c.completedAt,
  issuedAt: c.issuedAt,
  issuedBy: 'course',
});

/** Participant claims with the event code (typed or via QR). */
certificatesRouter.post('/claim', ah(async (req, res) => {
  const user = requireAuth(req);
  const { code } = z.object({ code: z.string().trim().min(4) }).parse(req.body);
  const ev = await prisma.event.findFirst({ where: { certificateCode: { equals: code.toUpperCase(), mode: 'insensitive' } } });
  if (!ev) throw new HttpError(404, 'Código de certificado inválido.');
  const reg = await prisma.registration.findFirst({ where: { eventId: ev.id, status: 'confirmed', OR: [{ userId: user.id }, { email: user.email }] } });
  const blocker = certificateBlocker(ev, reg);
  if (blocker) throw new HttpError(blocker.status, blocker.message);
  if (!reg!.attended && !ev.certificateRequiresAttendance) await prisma.registration.update({ where: { id: reg!.id }, data: { attended: true } });
  const cert = await issue(ev, reg!, 'code', user.id);
  res.status(201).json(clean(cert));
}));

/** Staff issues for one registration (from the admin panel). */
certificatesRouter.post('/issue', ah(async (req, res) => {
  const user = requireAuth(req);
  const { registrationId } = z.object({ registrationId: z.string() }).parse(req.body);
  const reg = await prisma.registration.findUnique({ where: { id: registrationId }, include: { event: true } });
  if (!reg) throw notFound('Inscrição não encontrada');
  assertManager(user, reg.event);
  if (reg.status !== 'confirmed') throw new HttpError(409, 'A inscrição não está confirmada.');
  const cert = await issue(reg.event, reg, 'staff');
  res.status(201).json(clean(cert));
}));

certificatesRouter.get('/mine', ah(async (req, res) => {
  const user = requireAuth(req);
  const mine = { OR: [{ userId: user.id }, { participantEmail: user.email }] };
  const [events, courses] = await Promise.all([
    prisma.certificate.findMany({ where: mine, orderBy: { issuedAt: 'desc' } }),
    prisma.courseCertificate.findMany({ where: mine, orderBy: { issuedAt: 'desc' } }),
  ]);
  const rows = [...events.map((c) => ({ ...c, kind: 'event' })), ...courses.map(courseCertificateShape)];
  res.json(rows.sort((a, b) => +b.issuedAt - +a.issuedAt).map((r) => clean(r as Record<string, unknown>)));
}));

/** Public verification by verification code or id. */
certificatesRouter.get('/verify/:code', ah(async (req, res) => {
  const code = req.params.code!;
  const where = { OR: [{ id: code }, { verificationCode: { equals: code.toUpperCase(), mode: 'insensitive' as const } }] };
  const ev = await prisma.certificate.findFirst({ where });
  const course = ev ? null : await prisma.courseCertificate.findFirst({ where });
  const cert = ev ? { ...ev, kind: 'event' } : course ? courseCertificateShape(course) : null;
  if (!cert) throw notFound('Certificado não encontrado.');
  // public answer: what is printed on the certificate, never the participant's e-mail or ids
  const { participantEmail: _e, userId: _u, registrationId: _r, ...printed } = cert;
  res.json(clean(printed));
}));

certificatesRouter.delete('/:id', ah(async (req, res) => {
  const user = requireAuth(req);
  const cert = await prisma.certificate.findUnique({ where: { id: req.params.id }, include: { event: true } });
  if (!cert) throw notFound();
  assertManager(user, cert.event);
  await prisma.certificate.delete({ where: { id: cert.id } });
  res.status(204).end();
}));
