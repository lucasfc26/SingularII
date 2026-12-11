/**
 * Demo mode: the event's team, as the API decides it (server/src/lib/eventTeam.ts):
 * administrators, editors, whoever created the event, the organizing committee and
 * the speakers (accounts).
 */
import type { EventItem, User } from '@/types';

export async function demoIsEventTeam(e: Pick<EventItem, 'createdById' | 'speakers' | 'committee'>, user: Pick<User, 'id' | 'role'> | undefined) {
  if (!user) return false;
  if (user.role === 'superadmin' || user.role === 'admin' || user.role === 'editor' || e.createdById === user.id) return true;
  if ((e.committee ?? []).some((m) => m.userId === user.id)) return true;
  // speakers are accounts: profileId is the account id
  return (e.speakers ?? []).some((sp) => sp.profileId === user.id);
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
