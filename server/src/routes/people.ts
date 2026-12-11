import { Router } from 'express';
import { z } from 'zod';
import type { User } from '@prisma/client';
import { prisma } from '../db.js';
import { ah, forbidden, HttpError, notFound } from '../lib/errors.js';
import { requirePerm } from '../lib/auth.js';
import { can } from '../lib/permissions.js';
import { assertAvatar, normalizeEmail } from '../lib/accounts.js';
import { isHexColor } from '../lib/domain.js';
import { isProfileOnly, isTag, personHandle, profileOf, publicPerson, syncSpeakerCopies, usedProfileIds, withProfileIds } from '../lib/people.js';
import { randomBytes } from 'node:crypto';

/** Public profiles of platform accounts: /perfil/<handle>#<tag>. */
export const peopleRouter = Router();

/**
 * With the tag (the 4 hex digits after #) the account is found even if the name
 * changed. Without it, a handle shared by several people returns the choices.
 */
peopleRouter.get('/:handle', ah(async (req, res) => {
  const { tag } = z.object({ tag: z.string().optional() }).parse(req.query);
  const handle = personHandle(req.params.handle!);
  const visible = { status: { not: 'suspended' } };
  const user = isTag(tag) ? await prisma.user.findFirst({ where: { tag: tag.toUpperCase(), ...visible } }) : null;
  if (user) return res.json({ person: publicPerson(user) });
  const same = await prisma.user.findMany({ where: { handle, tag: { not: null }, ...visible }, orderBy: { createdAt: 'asc' }, take: 20 });
  if (same.length === 1) return res.json({ person: publicPerson(same[0]!) });
  if (!same.length) throw notFound('Perfil não encontrado.');
  res.json({ choices: same.map((u) => ({ name: u.name, handle: u.handle, tag: u.tag, hue: u.hue, ...(u.avatar && { avatar: u.avatar }), ...(u.affiliation && { affiliation: u.affiliation }) })) });
}));

/* ------------------------------------------------------------ authors & speakers */
/**
 * Authors (articles/news) and speakers (events) are platform accounts marked with
 * the categories "Autor" / "Palestrante" (Usuários). The editors can also create a
 * profile-only account (no password) for someone who has no account yet.
 */
export const profilesRouter = Router();

/** Public list: accounts marked as author/speaker plus any account already used in content. */
profilesRouter.get('/', ah(async (req, res) => {
  const used = await usedProfileIds(prisma);
  const rows = await prisma.user.findMany({ where: { OR: [{ isAuthor: true }, { isSpeaker: true }, { id: { in: [...used] } }] }, orderBy: { name: 'asc' } });
  const team = !!req.user && can(req.user.role, 'content:edit');
  res.json(rows.map((u) => profileOf(u, team)));
}));

const links = z.array(z.object({ label: z.string().trim().min(1, 'Dê um nome a cada link.').max(60), url: z.string().trim().url('Link inválido.').refine((u) => /^https?:\/\//i.test(u), 'Use links http(s).') })).max(8, 'Use até 8 links.');
const profileInput = z.object({
  name: z.string().trim().min(2, 'Informe o nome.').max(120),
  /** Função (the old "role" field of the author profiles) */
  role: z.string().trim().max(80).optional(),
  position: z.string().trim().max(80).optional(),
  affiliation: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(1200).optional(),
  hue: z.string().refine(isHexColor, 'Cor inválida.').optional(),
  avatar: z.string().nullable().optional(),
  links: links.nullable().optional(),
  email: z.string().trim().max(254).optional().nullable(),
  isAuthor: z.boolean().optional(),
  isSpeaker: z.boolean().optional(),
});
const msg = (e: z.ZodError) => e.issues[0]?.message ?? 'Dados inválidos.';

function profileData(input: Partial<z.infer<typeof profileInput>>) {
  const data: Record<string, unknown> = {};
  if (input.name !== undefined) Object.assign(data, { name: input.name, handle: personHandle(input.name) });
  const position = input.position ?? input.role;
  if (position !== undefined) data.position = position || null;
  if (input.affiliation !== undefined) data.affiliation = input.affiliation || null;
  if (input.bio !== undefined) data.bio = input.bio || null;
  if (input.hue !== undefined) data.hue = input.hue;
  if (input.avatar !== undefined) {
    assertAvatar(input.avatar);
    data.avatar = input.avatar || null;
  }
  if (input.links !== undefined) data.links = input.links ?? [];
  if (input.isAuthor !== undefined) data.isAuthor = input.isAuthor;
  if (input.isSpeaker !== undefined) data.isSpeaker = input.isSpeaker;
  return data;
}

async function loginEmail(raw: string | null | undefined, exceptId?: string) {
  if (!raw) return undefined;
  const e = z.string().email().safeParse(raw);
  if (!e.success) throw new HttpError(400, 'Informe um e-mail válido.');
  const email = normalizeEmail(e.data);
  const other = await prisma.user.findUnique({ where: { email } });
  if (other && other.id !== exceptId) throw new HttpError(409, 'Já existe uma conta com este e-mail. Marque essa conta como autor/palestrante em Usuários.', 'EMAIL_IN_USE');
  return email;
}

/** Editors create profile-only accounts; with an e-mail the person can claim it later ("Esqueci minha senha"). */
profilesRouter.post('/', ah(async (req, res) => {
  const me = requirePerm(req, 'content:edit');
  const parsed = profileInput.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, msg(parsed.error));
  const input = parsed.data;
  const email = (await loginEmail(input.email)) ?? `perfil-${personHandle(input.name)}-${randomBytes(4).toString('hex')}@sem-conta.invalid`;
  const data = profileData(input);
  if (!input.isAuthor && !input.isSpeaker) data.isAuthor = true;
  const user = await withProfileIds(input.name, (ids) => prisma.user.create({
    data: { ...(data as object), ...ids, name: input.name, email, passwordHash: '', role: 'leitor', status: 'active', createdById: me.id } as never,
  }));
  res.status(201).json(profileOf(user, true));
}));

/** Who may change someone's author/speaker profile. */
function assertCanEditProfile(me: { id: string; role: string }, target: User) {
  if (me.id === target.id) return;
  if (target.role === 'superadmin' && me.role !== 'superadmin') throw forbidden('Apenas o superadministrador altera este perfil.');
  if (can(me.role, 'users:manage')) return;
  if (isProfileOnly(target) && target.createdById === me.id) return;
  throw forbidden('Você só pode alterar perfis criados por você. Peça a um administrador.');
}

profilesRouter.patch('/:id', ah(async (req, res) => {
  const me = requirePerm(req, 'content:edit');
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) throw notFound('Perfil não encontrado.');
  assertCanEditProfile(me, target);
  const parsed = profileInput.partial().safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, msg(parsed.error));
  const data = profileData(parsed.data);
  // the login e-mail is only set here for profile-only accounts (an account's own e-mail is the person's)
  if (parsed.data.email && isProfileOnly(target)) {
    const email = await loginEmail(parsed.data.email, target.id);
    if (email && email !== target.email) data.email = email;
  }
  const user = await prisma.user.update({ where: { id: target.id }, data });
  if (user.name !== target.name || user.hue !== target.hue) await syncSpeakerCopies(prisma, user);
  res.json(profileOf(user, true));
}));
