/**
 * Demo mode: the event's team, as the API decides it (server/src/lib/eventTeam.ts):
 * administrators, editors, whoever created the event, the organizing committee and
 * speakers whose public profile is linked to their account.
 */
import type { EventItem, User } from '@/types';
import { db } from './index';

export async function demoIsEventTeam(e: Pick<EventItem, 'createdById' | 'speakers' | 'committee'>, user: Pick<User, 'id' | 'role'> | undefined) {
  if (!user) return false;
  if (user.role === 'superadmin' || user.role === 'admin' || user.role === 'editor' || e.createdById === user.id) return true;
  if ((e.committee ?? []).some((m) => m.userId === user.id)) return true;
  const profiles = (e.speakers ?? []).map((sp) => sp.profileId).filter(Boolean) as string[];
  return profiles.length > 0 && (await db.authors.list()).some((a) => profiles.includes(a.id) && (a as { userId?: string }).userId === user.id);
}

/** Seconds of the event and the share needed for automatic attendance (same rule as the API). */
export const eventSeconds = (e: Pick<EventItem, 'startsAt' | 'endsAt'>) => Math.max(0, Math.round((Date.parse(e.endsAt) - Date.parse(e.startsAt)) / 1000));
export function requiredWatchSeconds(e: Pick<EventItem, 'startsAt' | 'endsAt' | 'liveAttendancePercent'>) {
  const pct = e.liveAttendancePercent;
  if (!pct || pct <= 0) return null;
  return Math.ceil((eventSeconds(e) * Math.min(100, pct)) / 100);
}
/** Longest gap between two heartbeats still counted. */
export const MAX_HEARTBEAT_GAP = 75;
