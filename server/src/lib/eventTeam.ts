import { prisma } from '../db.js';
import type { AuthUser } from './auth.js';
import { canManage } from './permissions.js';

interface TeamEvent {
  createdById: string | null;
  speakers: unknown;
  committee?: unknown;
}

const list = (v: unknown) => (Array.isArray(v) ? v : []) as unknown[];
const str = (o: unknown, k: string) => (o && typeof o === 'object' && typeof (o as Record<string, unknown>)[k] === 'string' ? ((o as Record<string, unknown>)[k] as string) : undefined);

/** Accounts on the event's organizing committee. */
export const committeeUserIds = (event: { committee?: unknown }) => list(event.committee).map((m) => str(m, 'userId')).filter((x): x is string => !!x);

/**
 * The event's team: administrators, editors, whoever created the event, the
 * organizing committee and speakers whose profile is linked to their account.
 * They run the live room (chat, check-in, certificate QR), pin comments and see
 * who watched online.
 */
export async function isEventTeam(user: AuthUser | undefined, event: TeamEvent) {
  if (!user) return false;
  if (canManage(user, event) || user.role === 'editor') return true;
  if (committeeUserIds(event).includes(user.id)) return true;
  const profileIds = list(event.speakers).map((s) => str(s, 'profileId')).filter((x): x is string => !!x);
  if (!profileIds.length) return false;
  return !!(await prisma.author.findFirst({ where: { id: { in: profileIds }, userId: user.id }, select: { id: true } }));
}
