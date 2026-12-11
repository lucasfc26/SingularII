import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { ah, forbidden, HttpError, notFound } from '../lib/errors.js';
import { requireAuth, requirePerm, signToken } from '../lib/auth.js';
import { can, featuresOf, isRole } from '../lib/permissions.js';
import { clean, pickFields } from '../lib/serialize.js';
import { temporaryPassword } from '../lib/secrets.js';
import { rateLimit } from '../lib/rateLimit.js';
import { hasRealEmail, personHandle, profileUsage, syncSpeakerCopies, withProfileIds } from '../lib/people.js';
import { activeToken, assertAvatar, assertPassword, consume, normalizeEmail, sendPasswordReset, sendVerification } from '../lib/accounts.js';

/** Never the password hash; profile-only accounts (authors/speakers without sign-in) are flagged. */
const publicUser = ({ passwordHash, ...u }: Record<string, unknown>) => clean({ ...u, ...(!passwordHash && { profileOnly: true }) });
const SELF_FIELDS = ['name', 'location', 'bio', 'interests', 'newsletter', 'hue', 'avatar', 'position', 'affiliation', 'contactEmail', 'links'];
const email = z.string().trim().email().max(254).transform(normalizeEmail);
/** The signed-in person: profile plus the panel features their role grants (from the database). */
const selfUser = (u: Record<string, unknown>) => ({ ...publicUser(u), permissions: featuresOf(String(u.role)) });
const session = (u: Parameters<typeof signToken>[0] & Record<string, unknown>) => ({ token: signToken(u), user: selfUser(u) });
const GENERIC_RESET = 'Se houver uma conta com este e-mail, enviamos uma senha temporária. Confira a caixa de entrada e o spam.';

/* ------------------------------------------------------------ auth */
export const authRouter = Router();

authRouter.post('/login', rateLimit(30), ah(async (req, res) => {
  const body = z.object({ email, password: z.string().min(1) }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  if (!user) throw new HttpError(401, 'E-mail ou senha incorretos.');
  if (!(await bcrypt.compare(body.password, user.passwordHash))) {
    // typing the temporary password here sends the person to the reset page
    const reset = await activeToken(user.id, 'reset');
    if (reset && (await bcrypt.compare(body.password.trim(), reset.codeHash))) {
      throw new HttpError(409, 'Esta é uma senha temporária: defina sua nova senha.', 'PASSWORD_RESET_REQUIRED', { email: user.email });
    }
    throw new HttpError(401, 'E-mail ou senha incorretos.');
  }
  if (user.status === 'suspended') throw new HttpError(403, 'Esta conta está suspensa. Entre em contato com a equipe.');
  if (env.emailVerificationRequired && !user.emailVerifiedAt) {
    throw new HttpError(403, 'Confirme seu e-mail para entrar. Enviamos um código para você.', 'EMAIL_NOT_VERIFIED', { email: user.email });
  }
  const updated = await prisma.user.update({ where: { id: user.id }, data: { lastSeenAt: new Date() } });
  res.json(session(updated));
}));

authRouter.post('/register', rateLimit(10), ah(async (req, res) => {
  const input = z.object({
    name: z.string().trim().min(2).max(120),
    email,
    password: z.string(),
    passwordConfirm: z.string().optional(),
    interests: z.array(z.string()).default([]),
    newsletter: z.boolean().default(false),
  }).parse(req.body);
  assertPassword(input.password, input.passwordConfirm);
  if (await prisma.user.findUnique({ where: { email: input.email } })) throw new HttpError(409, 'Já existe uma conta com este e-mail.');
  const passwordHash = await bcrypt.hash(input.password, 10);
  const user = await withProfileIds(input.name, (ids) => prisma.user.create({
    data: { name: input.name, email: input.email, passwordHash, role: 'leitor', status: 'active', interests: input.interests, newsletter: input.newsletter, ...ids },
  }));
  const mailPreview = await sendVerification(user, { cooldown: false });
  if (env.emailVerificationRequired) {
    return res.status(201).json({ verificationRequired: true, email: user.email, preview: mailPreview });
  }
  res.status(201).json({ ...session(user), verificationRequired: false, preview: mailPreview });
}));

authRouter.post('/verify-email', rateLimit(20), ah(async (req, res) => {
  const body = z.object({ email, code: z.string().trim().regex(/^\d{6}$/, 'O código tem 6 números.') }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  if (!user) throw new HttpError(400, 'Código expirado ou inexistente. Peça um novo código.', 'TOKEN_EXPIRED');
  if (!user.emailVerifiedAt) await consume(user.id, 'verify', body.code);
  if (user.status === 'suspended') throw new HttpError(403, 'Esta conta está suspensa. Entre em contato com a equipe.');
  const updated = await prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: user.emailVerifiedAt ?? new Date(), lastSeenAt: new Date() } });
  res.json(session(updated));
}));

authRouter.post('/resend-verification', rateLimit(10), ah(async (req, res) => {
  const body = z.object({ email }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  // same answer whether the account exists or not (no e-mail enumeration)
  const mailPreview = user && !user.emailVerifiedAt && user.status !== 'suspended' ? await sendVerification(user) : undefined;
  res.json({ ok: true, message: 'Se este e-mail tiver uma conta não confirmada, enviamos um novo código.', preview: mailPreview });
}));

authRouter.post('/forgot-password', rateLimit(10), ah(async (req, res) => {
  const body = z.object({ email }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  let mailPreview;
  if (user && user.status !== 'suspended' && hasRealEmail(user.email)) {
    try {
      mailPreview = await sendPasswordReset(user);
    } catch (e) {
      // a cooldown would reveal that the account exists: answer the same way
      if (!(e instanceof HttpError && e.code === 'COOLDOWN')) throw e;
    }
  }
  res.json({ ok: true, message: GENERIC_RESET, preview: mailPreview });
}));

authRouter.post('/reset-password', rateLimit(20), ah(async (req, res) => {
  const body = z.object({ email, tempPassword: z.string().min(1), newPassword: z.string(), newPasswordConfirm: z.string().optional() }).parse(req.body);
  assertPassword(body.newPassword, body.newPasswordConfirm);
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  if (!user) throw new HttpError(400, 'Senha temporária expirada ou inexistente. Peça uma nova em "Esqueci minha senha".', 'TOKEN_EXPIRED');
  if (user.status === 'suspended') throw new HttpError(403, 'Esta conta está suspensa. Entre em contato com a equipe.');
  await consume(user.id, 'reset', body.tempPassword);
  const updated = await prisma.user.update({
    where: { id: user.id },
    // the e-mail with the temporary password also proves the address
    data: { passwordHash: await bcrypt.hash(body.newPassword, 10), emailVerifiedAt: user.emailVerifiedAt ?? new Date(), status: user.status === 'pending' ? 'active' : user.status, lastSeenAt: new Date() },
  });
  res.json(session(updated));
}));

authRouter.get('/me', ah(async (req, res) => {
  const u = requireAuth(req);
  const user = await prisma.user.findUnique({ where: { id: u.id } });
  if (!user) throw notFound();
  res.json(selfUser(user));
}));

/** Logged-in: change own password (needs the current one). */
authRouter.post('/change-password', rateLimit(20), ah(async (req, res) => {
  const me = requireAuth(req);
  const body = z.object({ currentPassword: z.string().min(1), newPassword: z.string(), newPasswordConfirm: z.string().optional() }).parse(req.body);
  assertPassword(body.newPassword, body.newPasswordConfirm);
  const user = await prisma.user.findUnique({ where: { id: me.id } });
  if (!user) throw notFound();
  if (!(await bcrypt.compare(body.currentPassword, user.passwordHash))) throw new HttpError(400, 'A senha atual está incorreta.');
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(body.newPassword, 10) } });
  res.json({ ok: true });
}));

/** Logged-in: change own login e-mail (needs the password). The new address must be confirmed again. */
authRouter.post('/change-email', rateLimit(10), ah(async (req, res) => {
  const me = requireAuth(req);
  const body = z.object({ password: z.string().min(1, 'Informe sua senha.'), email }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { id: me.id } });
  if (!user) throw notFound();
  if (!(await bcrypt.compare(body.password, user.passwordHash))) throw new HttpError(400, 'Senha incorreta.', 'WRONG_PASSWORD');
  if (body.email === user.email) throw new HttpError(400, 'Este já é o seu e-mail.');
  if (await prisma.user.findUnique({ where: { email: body.email } })) throw new HttpError(409, 'Já existe uma conta com este e-mail.');
  const updated = await prisma.user.update({ where: { id: user.id }, data: { email: body.email, emailVerifiedAt: null } });
  // old codes were sent to the old address
  await prisma.authToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
  const mailPreview = await sendVerification(updated, { cooldown: false });
  res.json({ user: selfUser(updated), verificationRequired: env.emailVerificationRequired, preview: mailPreview });
}));

/** Logged-in: delete own account (needs the password). */
authRouter.post('/delete-account', rateLimit(10), ah(async (req, res) => {
  const me = requireAuth(req);
  const body = z.object({ password: z.string().min(1, 'Informe sua senha.') }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { id: me.id } });
  if (!user) throw notFound();
  if (!(await bcrypt.compare(body.password, user.passwordHash))) throw new HttpError(400, 'Senha incorreta.', 'WRONG_PASSWORD');
  if (user.role === 'superadmin' && (await prisma.user.count({ where: { role: 'superadmin', status: { not: 'suspended' } } })) <= 1) {
    throw new HttpError(409, 'Você é o único superadministrador. Passe o papel para outra pessoa antes de excluir sua conta.');
  }
  await assertNotInUse(user.id, 'Sua conta');
  await prisma.user.delete({ where: { id: user.id } });
  res.status(204).end();
}));

/** Accounts used as author/speaker keep the content's credits: they can't be deleted while in use. */
async function assertNotInUse(id: string, who: string) {
  const u = await profileUsage(prisma, id);
  if (!u.total) return;
  const parts = [u.articles && `${u.articles} artigo(s)`, u.news && `${u.news} notícia(s)`, u.talks && `${u.talks} evento(s) como palestrante`].filter(Boolean).join(', ');
  throw new HttpError(409, `${who} aparece como autor(a)/palestrante em ${parts}. Peça à equipe para trocar o autor/palestrante antes de excluir.`, 'PROFILE_IN_USE');
}

/** Public profile fields typed by the person: sizes, a real e-mail, http(s) links, a color. */
function checkProfileFields(data: Record<string, unknown>) {
  for (const [k, max] of [['position', 80], ['affiliation', 120], ['location', 80], ['bio', 1200]] as const) {
    if (!(k in data) || data[k] == null) continue;
    if (typeof data[k] !== 'string' || (data[k] as string).length > max) throw new HttpError(400, `Use até ${max} caracteres.`);
    data[k] = (data[k] as string).trim() || null;
  }
  if ('contactEmail' in data && !data.contactEmail) data.contactEmail = null;
  if ('contactEmail' in data && data.contactEmail) {
    const e = z.string().trim().email().max(254).safeParse(data.contactEmail);
    if (!e.success) throw new HttpError(400, 'Informe um e-mail de contato válido.');
    data.contactEmail = e.data.toLowerCase();
  }
  if ('hue' in data && !(typeof data.hue === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(data.hue))) throw new HttpError(400, 'Cor inválida.');
  if ('links' in data && data.links != null) {
    const links = z.array(z.object({ label: z.string().trim().min(1, 'Dê um nome a cada link.').max(60), url: z.string().trim().url('Link inválido.').refine((u) => /^https?:\/\//i.test(u), 'Use links http(s).') })).max(8, 'Use até 8 links.').safeParse(data.links);
    if (!links.success) throw new HttpError(400, links.error.issues[0]?.message ?? 'Links inválidos.');
    data.links = links.data;
  }
}

/* ------------------------------------------------------------ users */
export const usersRouter = Router();

/** Admins manage readers; only the superadmin manages staff accounts and other superadmins. */
const assertCanManageUser = (meRole: string, target: { role: string }) => {
  if (target.role !== 'leitor' && !can(meRole, 'admins:manage')) throw forbidden('Apenas o superadministrador gerencia contas da equipe.');
};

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

/**
 * Admin creates an account. Without a password, the person gets an e-mail with a
 * temporary password to choose their own (invite); the account stays "pending" until then.
 */
usersRouter.post('/', ah(async (req, res) => {
  const me = requirePerm(req, 'users:manage');
  const body = z.object({ name: z.string().trim().min(2).max(120), email, role: z.string().default('leitor'), password: z.string().optional(), sendInvite: z.boolean().default(true) }).passthrough().parse(req.body);
  if (!isRole(body.role)) throw new HttpError(400, 'Papel inválido.');
  assertCanManageUser(me.role, body);
  if (body.password !== undefined) assertPassword(body.password);
  assertAvatar((req.body as Record<string, unknown>).avatar);
  if (await prisma.user.findUnique({ where: { email: body.email } })) throw new HttpError(409, 'Já existe uma conta com este e-mail.');
  const data = pickFields('User', body, ['passwordHash', 'id', 'emailVerifiedAt', 'createdAt', 'lastSeenAt', 'handle', 'tag', 'slug', 'createdById']);
  const passwordHash = await bcrypt.hash(body.password ?? temporaryPassword(24), 10);
  const user = await withProfileIds(body.name, (ids) => prisma.user.create({
    data: {
      ...(data as object),
      ...ids,
      name: body.name,
      email: body.email,
      role: body.role,
      status: body.password ? 'active' : 'pending',
      passwordHash,
      // the admin vouches for the address it typed
      emailVerifiedAt: new Date(),
    } as never,
  }));
  const mailPreview = !body.password && body.sendInvite ? await sendPasswordReset(user, { invited: true, cooldown: false }) : undefined;
  res.status(201).json({ ...publicUser(user), preview: mailPreview });
}));

/** Admin asks the system to e-mail a temporary password to someone. */
usersRouter.post('/:id/send-password-reset', ah(async (req, res) => {
  const me = requirePerm(req, 'users:manage');
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) throw notFound();
  if (target.id !== me.id) assertCanManageUser(me.role, target);
  if (target.status === 'suspended') throw new HttpError(409, 'Reative a conta antes de enviar a redefinição.');
  if (!hasRealEmail(target.email)) throw new HttpError(409, 'Este perfil ainda não tem e-mail. Cadastre o e-mail da pessoa antes de enviar o convite.');
  // an administrator asking explicitly is not throttled by the 60 s cooldown
  const mailPreview = await sendPasswordReset(target, { invited: target.status === 'pending', cooldown: false });
  res.json({ ok: true, message: `Enviamos uma senha temporária para ${target.email}.`, preview: mailPreview });
}));

usersRouter.patch('/:id', ah(async (req, res) => {
  const me = requireAuth(req);
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) throw notFound();
  const self = me.id === target.id;
  const manager = can(me.role, 'users:manage');
  if (!self && !manager) throw forbidden();
  const raw = req.body as Record<string, unknown>;
  // the photo is the exception: administrators change it on any account but a superadmin's
  const photoOnly = Object.keys(raw).every((k) => k === 'avatar');
  if (!self && !(photoOnly && target.role !== 'superadmin')) assertCanManageUser(me.role, target);
  const data = pickFields('User', raw, ['passwordHash', 'id', 'createdAt', 'emailVerifiedAt', 'lastSeenAt', 'handle', 'tag', 'slug', 'createdById']);
  if (!manager) for (const k of Object.keys(data)) if (!SELF_FIELDS.includes(k)) delete data[k];
  if ('avatar' in data) assertAvatar(data.avatar);
  if ('name' in data && (typeof data.name !== 'string' || data.name.trim().length < 2)) throw new HttpError(400, 'Informe um nome com ao menos 2 caracteres.');
  // the link follows the name (the tag stays, so old links keep working)
  if (typeof data.name === 'string') data.handle = personHandle(data.name);
  checkProfileFields(data);
  if ('email' in data) {
    const next = email.safeParse(data.email);
    if (!next.success) throw new HttpError(400, 'Informe um e-mail válido.');
    data.email = next.data;
    if (next.data !== target.email) {
      if (await prisma.user.findUnique({ where: { email: next.data } })) throw new HttpError(409, 'Já existe uma conta com este e-mail.');
      data.emailVerifiedAt = new Date(); // changed by an administrator
    }
  }
  if ('role' in data && data.role !== target.role) {
    if (!isRole(data.role)) throw new HttpError(400, 'Papel inválido.');
    if (!can(me.role, 'admins:manage')) throw forbidden('Apenas o superadministrador altera papéis da equipe.');
    if (self) throw forbidden('Você não pode alterar o seu próprio papel.');
  }
  if (typeof raw.password === 'string') throw new HttpError(400, 'Para trocar a senha use "Alterar senha" ou envie uma redefinição por e-mail.');
  const user = await prisma.user.update({ where: { id: target.id }, data });
  if (user.name !== target.name || user.hue !== target.hue) await syncSpeakerCopies(prisma, user);
  res.json(self ? selfUser(user) : publicUser(user));
}));

usersRouter.delete('/:id', ah(async (req, res) => {
  const me = requirePerm(req, 'users:manage');
  if (me.id === req.params.id) throw forbidden('Você não pode excluir a própria conta por aqui.');
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) throw notFound();
  assertCanManageUser(me.role, target);
  await assertNotInUse(target.id, 'Esta conta');
  await prisma.user.delete({ where: { id: target.id } });
  res.status(204).end();
}));
