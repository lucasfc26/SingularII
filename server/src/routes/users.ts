import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../db.js';
import { ah, forbidden, HttpError, notFound } from '../lib/errors.js';
import { requireAuth, requirePerm, signToken } from '../lib/auth.js';
import { can, isRole } from '../lib/permissions.js';
import { clean, pickFields } from '../lib/serialize.js';
import { randomCode } from '../lib/domain.js';

const publicUser = ({ passwordHash: _p, ...u }: Record<string, unknown>) => clean(u);
const SELF_FIELDS = ['name', 'location', 'bio', 'interests', 'newsletter', 'hue'];

/* ------------------------------------------------------------ auth */
export const authRouter = Router();

authRouter.post('/login', ah(async (req, res) => {
  const { email, password } = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw new HttpError(401, 'E-mail ou senha incorretos.');
  if (user.status === 'suspended') throw new HttpError(403, 'Esta conta está suspensa. Entre em contato com a equipe.');
  const updated = await prisma.user.update({ where: { id: user.id }, data: { lastSeenAt: new Date() } });
  res.json({ token: signToken(updated), user: publicUser(updated) });
}));

authRouter.post('/register', ah(async (req, res) => {
  const input = z.object({
    name: z.string().trim().min(2),
    email: z.string().trim().email(),
    password: z.string().min(6, 'A senha precisa ter ao menos 6 caracteres.'),
    interests: z.array(z.string()).default([]),
    newsletter: z.boolean().default(false),
  }).parse(req.body);
  const email = input.email.toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) throw new HttpError(409, 'Já existe uma conta com este e-mail.');
  const user = await prisma.user.create({
    data: { name: input.name, email, passwordHash: await bcrypt.hash(input.password, 10), role: 'leitor', status: 'active', interests: input.interests, newsletter: input.newsletter },
  });
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
}));

authRouter.get('/me', ah(async (req, res) => {
  const u = requireAuth(req);
  const user = await prisma.user.findUnique({ where: { id: u.id } });
  if (!user) throw notFound();
  res.json(publicUser(user));
}));

/* ------------------------------------------------------------ users */
export const usersRouter = Router();

usersRouter.get('/', ah(async (req, res) => {
  requirePerm(req, 'users:view');
  const rows = await prisma.user.findMany({ orderBy: { createdAt: 'desc' } });
  res.json(rows.map(publicUser));
}));

usersRouter.get('/:id', ah(async (req, res) => {
  const me = requireAuth(req);
  if (me.id !== req.params.id && !can(me.role, 'users:view')) throw forbidden();
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) throw notFound();
  res.json(publicUser(user));
}));

usersRouter.get('/:id/registrations', ah(async (req, res) => {
  requirePerm(req, 'users:view');
  const user = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!user) throw notFound();
  const rows = await prisma.registration.findMany({ where: { OR: [{ userId: user.id }, { email: user.email }] }, orderBy: { createdAt: 'desc' } });
  res.json(rows.map(clean));
}));

usersRouter.post('/', ah(async (req, res) => {
  const me = requirePerm(req, 'users:manage');
  const body = z.object({ name: z.string().trim().min(2), email: z.string().trim().email(), role: z.string().default('leitor'), password: z.string().min(6).optional() }).passthrough().parse(req.body);
  if (!isRole(body.role)) throw new HttpError(400, 'Papel inválido.');
  if (body.role !== 'leitor' && !can(me.role, 'admins:manage')) throw forbidden('Apenas o superadministrador cria contas da equipe.');
  const data = pickFields('User', body, ['passwordHash', 'id']);
  const user = await prisma.user.create({
    data: {
      ...(data as object),
      name: body.name,
      email: body.email.toLowerCase(),
      role: body.role,
      // without a password the invite stays pending until one is set
      passwordHash: await bcrypt.hash(body.password ?? randomCode(24), 10),
    } as never,
  });
  res.status(201).json(publicUser(user));
}));

usersRouter.patch('/:id', ah(async (req, res) => {
  const me = requireAuth(req);
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) throw notFound();
  const self = me.id === target.id;
  const manager = can(me.role, 'users:manage');
  if (!self && !manager) throw forbidden();
  const raw = req.body as Record<string, unknown>;
  const data = pickFields('User', raw, ['passwordHash', 'id', 'email', 'createdAt']);
  if (!manager) for (const k of Object.keys(data)) if (!SELF_FIELDS.includes(k)) delete data[k];
  if ('role' in data && data.role !== target.role) {
    if (!isRole(data.role)) throw new HttpError(400, 'Papel inválido.');
    if (!can(me.role, 'admins:manage')) throw forbidden('Apenas o superadministrador altera papéis da equipe.');
    if (self) throw forbidden('Você não pode alterar o seu próprio papel.');
  }
  if (target.role === 'superadmin' && !self && me.role !== 'superadmin') throw forbidden();
  if (typeof raw.password === 'string') {
    if (!self && !can(me.role, 'admins:manage')) throw forbidden();
    if (raw.password.length < 6) throw new HttpError(400, 'A senha precisa ter ao menos 6 caracteres.');
    data.passwordHash = await bcrypt.hash(raw.password, 10);
  }
  const user = await prisma.user.update({ where: { id: target.id }, data });
  res.json(publicUser(user));
}));

usersRouter.delete('/:id', ah(async (req, res) => {
  const me = requirePerm(req, 'users:manage');
  if (me.id === req.params.id) throw forbidden('Você não pode excluir a própria conta por aqui.');
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) throw notFound();
  if (target.role !== 'leitor' && !can(me.role, 'admins:manage')) throw forbidden();
  await prisma.user.delete({ where: { id: target.id } });
  res.status(204).end();
}));
