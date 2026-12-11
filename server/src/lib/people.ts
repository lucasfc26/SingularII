/**
 * Public profiles of platform accounts: /perfil/<handle>#<tag>.
 * handle = the name without accents, spaces or symbols ("Lucas Frota" → "lucasfrota");
 * tag = 4 hexadecimal digits, unique per account, so people with the same name
 * get different links and a link keeps working when the name changes.
 */
import { randomInt } from 'node:crypto';
import type { PrismaClient, User } from '@prisma/client';

export const personHandle = (name: string) =>
  name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 40) || 'usuario';

export const newTag = () => randomInt(0, 0x10000).toString(16).toUpperCase().padStart(4, '0');
export const isTag = (t: unknown): t is string => typeof t === 'string' && /^[0-9A-F]{4}$/i.test(t);

/** Gives a handle and a unique tag to the accounts that don't have them yet (and refreshes handles of renamed ones). */
export async function ensureProfileIds(prisma: PrismaClient, ids?: string[]) {
  const users = await prisma.user.findMany({ where: ids ? { id: { in: ids } } : { OR: [{ tag: null }, { handle: null }] }, select: { id: true, name: true, handle: true, tag: true } });
  let changed = 0;
  for (const u of users) {
    const handle = personHandle(u.name);
    if (u.tag && u.handle === handle) continue;
    for (let attempt = 0; ; attempt++) {
      try {
        await prisma.user.update({ where: { id: u.id }, data: { handle, ...(!u.tag && { tag: newTag() }) } });
        changed++;
        break;
      } catch (e) {
        if (attempt < 20 && (e as { code?: string }).code === 'P2002') continue; // tag already taken
        throw e;
      }
    }
  }
  return changed;
}

export const personPath = (u: { handle: string | null; tag: string | null }) => (u.handle && u.tag ? `/perfil/${u.handle}#${u.tag}` : undefined);

/** What anyone may see of an account: never the login e-mail, role details or activity data. */
export function publicPerson(u: User) {
  const links = Array.isArray(u.links) ? (u.links as { label: string; url: string }[]) : [];
  return {
    id: u.id,
    name: u.name,
    handle: u.handle,
    tag: u.tag,
    hue: u.hue,
    ...(u.avatar && { avatar: u.avatar }),
    ...(u.position && { position: u.position }),
    ...(u.affiliation && { affiliation: u.affiliation }),
    ...(u.contactEmail && { contactEmail: u.contactEmail }),
    ...(u.bio && { bio: u.bio }),
    ...(u.location && { location: u.location }),
    links,
    memberSince: u.createdAt,
    /** the team shows a badge (Equipe) */
    staff: u.role !== 'leitor',
    isAuthor: u.isAuthor,
    isSpeaker: u.isSpeaker,
  };
}

/** Fields for links to a person (comments, committee…). */
export const personLink = { handle: true, tag: true } as const;

/** Runs a user create with a fresh handle/tag, trying another tag if it is already taken. */
export async function withProfileIds<T>(name: string, create: (ids: { handle: string; tag: string }) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await create({ handle: personHandle(name), tag: newTag() });
    } catch (e) {
      const err = e as { code?: string; meta?: { target?: unknown } };
      if (attempt < 20 && err.code === 'P2002' && String(err.meta?.target ?? '').includes('tag')) continue;
      throw e;
    }
  }
}

/** Accounts without a password were created as profiles only (authors/speakers who never signed up). */
export const isProfileOnly = (u: { passwordHash: string }) => !u.passwordHash;
/** Placeholder login e-mail of a profile-only account (the .invalid domain never receives mail). */
export const PLACEHOLDER_EMAIL = /@sem-conta\.invalid$/i;
export const hasRealEmail = (email: string) => !PLACEHOLDER_EMAIL.test(email);

/** Ids of the accounts used as authors (articles/news) or speakers (events). */
export async function usedProfileIds(prisma: PrismaClient) {
  const [a, n, events] = await Promise.all([
    prisma.article.findMany({ select: { authorId: true }, distinct: ['authorId'] }),
    prisma.news.findMany({ select: { authorId: true }, distinct: ['authorId'] }),
    prisma.event.findMany({ select: { speakers: true } }),
  ]);
  const ids = new Set<string>([...a.map((x) => x.authorId), ...n.map((x) => x.authorId)]);
  for (const e of events) for (const s of (Array.isArray(e.speakers) ? e.speakers : []) as { profileId?: string }[]) if (s?.profileId) ids.add(s.profileId);
  return ids;
}

/** Where an account is used as author/speaker (blocks deleting it). */
export async function profileUsage(prisma: PrismaClient, id: string) {
  const [articles, news, events] = await Promise.all([
    prisma.article.count({ where: { authorId: id } }),
    prisma.news.count({ where: { authorId: id } }),
    prisma.event.findMany({ select: { speakers: true } }),
  ]);
  const talks = events.filter((e) => ((Array.isArray(e.speakers) ? e.speakers : []) as { profileId?: string }[]).some((s) => s?.profileId === id)).length;
  return { articles, news, talks, total: articles + news + talks };
}

/** Author/speaker card data for articles, news and events (public: no e-mail). */
export function profileOf(u: User, team = false) {
  const links = Array.isArray(u.links) ? (u.links as { label: string; url: string }[]) : [];
  return {
    id: u.id,
    userId: u.id,
    name: u.name,
    handle: u.handle,
    tag: u.tag,
    ...(u.slug && { slug: u.slug }),
    role: u.position ?? '',
    affiliation: u.affiliation ?? '',
    bio: u.bio ?? '',
    hue: u.hue,
    ...(u.avatar && { avatar: u.avatar }),
    links,
    isAuthor: u.isAuthor,
    isSpeaker: u.isSpeaker,
    ...(team && { profileOnly: isProfileOnly(u), ...(u.createdById && { createdById: u.createdById }), ...(isProfileOnly(u) && hasRealEmail(u.email) && { email: u.email }) }),
  };
}

/** Speakers keep a copy of the name/color in the event: refresh it after a profile change. */
export async function syncSpeakerCopies(prisma: PrismaClient, u: Pick<User, 'id' | 'name' | 'hue'>) {
  for (const ev of await prisma.event.findMany({ select: { id: true, speakers: true } })) {
    const speakers = (Array.isArray(ev.speakers) ? ev.speakers : []) as Record<string, unknown>[];
    if (!speakers.some((s) => s?.profileId === u.id && (s.name !== u.name || s.hue !== u.hue))) continue;
    await prisma.event.update({ where: { id: ev.id }, data: { speakers: speakers.map((s) => (s?.profileId === u.id ? { ...s, name: u.name, hue: u.hue } : s)) as never } });
  }
}
