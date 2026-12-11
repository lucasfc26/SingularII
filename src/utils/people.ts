import type { PersonRef } from '@/types';

/** "Lucas Frota" → "lucasfrota" (same rule as the API). */
export const personHandle = (name: string) =>
  name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 40) || 'usuario';

/** Demo mode: a stable 4-hex-digit tag from the account id (the API stores a random one). */
export function demoTag(id: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  return ((h >>> 0) & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

/** Link to a public profile: /perfil/lucasfrota#A4B7 (undefined when the account has no link yet). */
export function personTo(p: PersonRef | undefined) {
  if (!p?.handle || !p.tag) return undefined;
  return `/perfil/${p.handle}#${p.tag}`;
}
export const personUrl = (p: PersonRef) => (p.handle && p.tag ? `${window.location.origin}/perfil/${p.handle}#${p.tag}` : undefined);

/** Profile-only accounts without an e-mail get a placeholder address that never receives mail. */
export const hasRealEmail = (email: string) => !/@sem-conta\.invalid$/i.test(email);
