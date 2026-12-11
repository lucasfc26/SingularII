import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, prisma, reseed, resetTokens } from './helpers.js';

const day = 864e5;
let evId = ''; // past event owned by the editor (u3)

beforeAll(async () => {
  await reseed();
  resetTokens();
  const ev = await prisma.event.create({
    data: {
      id: 'ev-cert', slug: 'palestra-certificado', title: 'Palestra com certificado', type: 'palestra', modality: 'presencial',
      startsAt: new Date(Date.now() - 2 * day), endsAt: new Date(Date.now() - 2 * day + 3 * 36e5), organizer: { name: 'SingularII' },
      capacity: 50, speakers: [{ id: 'sp1', name: 'Helena Vasconcelos' }, { id: 'sp2', name: 'Rafael Monteiro' }], schedule: [], createdById: 'u3',
    },
  });
  evId = ev.id;
  await prisma.event.create({
    data: {
      id: 'ev-open', slug: 'oficina-aberta', title: 'Oficina aberta', type: 'workshop', modality: 'online',
      startsAt: new Date(Date.now() + 5 * day), endsAt: new Date(Date.now() + 5 * day + 2 * 36e5), organizer: { name: 'SingularII' },
      capacity: 30, registeredCount: 3, speakers: [], schedule: [], createdById: 'u1',
    },
  });
  // the reader (u5) is registered and confirmed, attendance not yet marked
  await prisma.registration.create({ data: { id: 'reg-cert', eventId: evId, userId: 'u5', name: 'Marcony Cunha', email: 'leitor@singularii.ciencia', status: 'confirmed', code: 'HZ-TEST1' } });
  await prisma.registration.create({ data: { id: 'reg-cert2', eventId: evId, userId: 'u6', name: 'Pedro Henrique Alves', email: 'pedro.alves@example.com', status: 'confirmed', attended: true, code: 'HZ-TEST2' } });
});
afterAll(() => prisma.$disconnect());

describe('registrations', () => {
  let regId = '';
  const upcoming = async () => (await prisma.event.findUnique({ where: { id: 'ev-open' } }))!;

  it('a visitor registers, duplicates are refused and the counter moves', async () => {
    const ev = await upcoming();
    const res = await api().post(`/api/events/${ev.id}/registrations`).set(await bearer('leitor')).send({ name: 'Leitor', email: 'leitor@singularii.ciencia', status: 'confirmed' });
    expect(res.status).toBe(201);
    expect(res.body.userId).toBe('u5');
    regId = res.body.id;
    expect((await prisma.event.findUnique({ where: { id: ev.id } }))!.registeredCount).toBe(ev.registeredCount + 1);
    const dup = await api().post(`/api/events/${ev.id}/registrations`).set(await bearer('leitor')).send({ name: 'Leitor', email: 'leitor@singularii.ciencia', status: 'confirmed' });
    expect(dup.status).toBe(409);
  });
  it('a participant only sees their own registrations of an event', async () => {
    const ev = await upcoming();
    const regs = (await api().get(`/api/events/${ev.id}/registrations`).set(await bearer('leitor'))).body;
    expect(regs.every((r: { email: string }) => r.email === 'leitor@singularii.ciencia')).toBe(true);
    expect((await api().get(`/api/events/${ev.id}/registrations`)).body).toEqual([]);
  });
  it('cancelling frees the seat', async () => {
    const before = (await prisma.registration.findUnique({ where: { id: regId }, include: { event: true } }))!.event.registeredCount;
    expect((await api().post(`/api/registrations/${regId}/cancel`).set(await bearer('leitor'))).status).toBe(204);
    const after = (await prisma.registration.findUnique({ where: { id: regId }, include: { event: true } }))!;
    expect(after.status).toBe('cancelled');
    expect(after.event.registeredCount).toBe(before - 1);
  });
  it('someone else cannot cancel it', async () => {
    expect((await api().post('/api/registrations/reg-cert/cancel').set(await bearer('colaborador'))).status).toBe(403);
  });
  it('confirmed registration is refused when the event is over', async () => {
    const res = await api().post(`/api/events/${evId}/registrations`).send({ name: 'Tarde Demais', email: 'tarde@example.com', status: 'confirmed' });
    expect(res.status).toBe(409);
  });
});

describe('certificates', () => {
  let code = '';
  it('only the event owner (or an admin) releases certificates', async () => {
    expect((await api().post(`/api/events/${evId}/certificates/config`).set(await bearer('editor2')).send({ enabled: true, workloadHours: 3, requiresAttendance: true })).status).toBe(403);
    const res = await api().post(`/api/events/${evId}/certificates/config`).set(await bearer('editor')).send({ enabled: true, workloadHours: 3, requiresAttendance: true });
    expect(res.status).toBe(200);
    code = res.body.certificateCode;
    expect(code).toMatch(/^CERT-[A-Z2-9]{6}$/);
  });
  it('regenerating changes the code; keeping it does not', async () => {
    const h = await bearer('editor');
    const same = await api().post(`/api/events/${evId}/certificates/config`).set(h).send({ enabled: true, workloadHours: 3, requiresAttendance: true });
    expect(same.body.certificateCode).toBe(code);
    const regen = await api().post(`/api/events/${evId}/certificates/config`).set(h).send({ enabled: true, workloadHours: 3, requiresAttendance: true, regenerate: true });
    expect(regen.body.certificateCode).not.toBe(code);
    code = regen.body.certificateCode;
  });
  it('claim requires login, a valid code and confirmed attendance', async () => {
    expect((await api().post('/api/certificates/claim').send({ code })).status).toBe(401);
    expect((await api().post('/api/certificates/claim').set(await bearer('leitor')).send({ code: 'CERT-ZZZZZZ' })).status).toBe(404);
    const noPresence = await api().post('/api/certificates/claim').set(await bearer('leitor')).send({ code });
    expect(noPresence.status).toBe(403);
    expect(noPresence.body.error).toMatch(/presença/);
    // someone not registered
    expect((await api().post('/api/certificates/claim').set(await bearer('colaborador')).send({ code })).status).toBe(403);
  });
  it('after the organizer marks attendance the participant gets the certificate (case-insensitive code)', async () => {
    expect((await api().patch('/api/registrations/reg-cert').set(await bearer('leitor')).send({ attended: true })).status).toBe(403);
    expect((await api().patch('/api/registrations/reg-cert').set(await bearer('editor')).send({ attended: true })).body.attended).toBe(true);
    const res = await api().post('/api/certificates/claim').set(await bearer('leitor')).send({ code: code.toLowerCase() });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ participantName: 'Marcony Cunha', eventTitle: 'Palestra com certificado', speakers: ['Helena Vasconcelos', 'Rafael Monteiro'], hours: 3, issuedBy: 'code' });
    expect(res.body.verificationCode).toMatch(/^SGII-/);
  });
  it('claiming twice returns the same certificate', async () => {
    const a = await api().post('/api/certificates/claim').set(await bearer('leitor')).send({ code });
    const mine = (await api().get('/api/certificates/mine').set(await bearer('leitor'))).body;
    expect(mine).toHaveLength(1);
    expect(a.body.id).toBe(mine[0].id);
  });
  it('anyone can verify a certificate by its code', async () => {
    const [cert] = (await api().get('/api/certificates/mine').set(await bearer('leitor'))).body;
    const res = await api().get(`/api/certificates/verify/${cert.verificationCode.toLowerCase()}`);
    expect(res.status).toBe(200);
    expect(res.body.participantName).toBe('Marcony Cunha');
    // the public check never reveals the participant's e-mail or internal ids
    expect(res.body).not.toHaveProperty('participantEmail');
    expect(res.body).not.toHaveProperty('userId');
    expect(res.body).not.toHaveProperty('registrationId');
    expect((await api().get('/api/certificates/verify/SGII-XXXX-XXXX')).status).toBe(404);
  });
  it('organizer issues for every participant marked present', async () => {
    const res = await api().post(`/api/events/${evId}/certificates/issue-attended`).set(await bearer('editor'));
    expect(res.body.issued).toBe(1); // reg-cert2 (reg-cert already had one)
    const list = (await api().get(`/api/events/${evId}/certificates`).set(await bearer('editor'))).body;
    expect(list).toHaveLength(2);
    expect((await api().get(`/api/events/${evId}/certificates`).set(await bearer('editor2'))).status).toBe(403);
  });
  it('without the attendance requirement a confirmed participant can claim directly', async () => {
    await prisma.registration.create({ data: { id: 'reg-cert3', eventId: evId, userId: 'u13', name: 'Sofia Barbosa', email: 'sofia.barbosa@example.com', status: 'confirmed', code: 'HZ-TEST3' } });
    await api().post(`/api/events/${evId}/certificates/config`).set(await bearer('editor')).send({ enabled: true, workloadHours: 2.5, requiresAttendance: false });
    const login = await api().post('/api/auth/login').send({ email: 'sofia.barbosa@example.com', password: 'cosmos123' });
    const res = await api().post('/api/certificates/claim').set('Authorization', `Bearer ${login.body.token}`).send({ code });
    expect(res.status).toBe(201);
    expect(res.body.hours).toBe(2.5);
    expect((await prisma.registration.findUnique({ where: { id: 'reg-cert3' } }))!.attended).toBe(true);
  });
  it('disabled certificates cannot be claimed; organizer can revoke', async () => {
    await api().post(`/api/events/${evId}/certificates/config`).set(await bearer('editor')).send({ enabled: false, workloadHours: 3, requiresAttendance: true });
    await prisma.certificate.deleteMany({ where: { registrationId: 'reg-cert' } });
    const res = await api().post('/api/certificates/claim').set(await bearer('leitor')).send({ code });
    expect(res.status).toBe(403);
    const certs = (await api().get(`/api/events/${evId}/certificates`).set(await bearer('editor'))).body;
    expect((await api().delete(`/api/certificates/${certs[0].id}`).set(await bearer('editor'))).status).toBe(204);
  });
  it('event PATCH cannot overwrite the claim code', async () => {
    const before = (await prisma.event.findUnique({ where: { id: evId } }))!.certificateCode;
    await api().patch(`/api/events/${evId}`).set(await bearer('editor')).send({ certificateCode: 'CERT-HACKED', title: 'Renomeado' });
    const after = (await prisma.event.findUnique({ where: { id: evId } }))!;
    expect(after.certificateCode).toBe(before);
    expect(after.title).toBe('Renomeado');
  });
});
