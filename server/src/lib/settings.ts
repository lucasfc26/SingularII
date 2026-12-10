import type { Settings } from '@prisma/client';
import { prisma } from '../db.js';

/** Platform settings read on most requests (maintenance mode): cached for a few seconds. */
let cache: { value: Settings | null; at: number } | null = null;
const TTL = 5_000;

export async function getSettings(): Promise<Settings | null> {
  if (cache && Date.now() - cache.at < TTL) return cache.value;
  const value = await prisma.settings.findUnique({ where: { id: 'settings' } });
  cache = { value, at: Date.now() };
  return value;
}

export const invalidateSettings = () => {
  cache = null;
};
