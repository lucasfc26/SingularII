/**
 * Cookie / local-storage consent (LGPD). The site sets no advertising or
 * tracking cookies; what it keeps in the browser falls in three groups:
 *  - necessary: login session and this choice itself (always on);
 *  - preferences: the light/dark theme;
 *  - statistics: the anonymous view counter of articles, news and events.
 * Raise VERSION when the groups change, so everyone is asked again.
 */
export const CONSENT_KEY = 'singularii:consent';
export const CONSENT_EVENT = 'singularii:consent';
const VERSION = 1;
const THEME_KEY = 'horizonte:theme';

export interface Consent {
  version: number;
  preferences: boolean;
  statistics: boolean;
  /** ISO date of the choice (shown in the preferences dialog). */
  decidedAt: string;
}

export function getConsent(): Consent | null {
  try {
    const raw = localStorage.getItem(CONSENT_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as Consent;
    return c.version === VERSION ? c : null;
  } catch {
    return null;
  }
}

export function saveConsent(choice: { preferences: boolean; statistics: boolean }): Consent {
  const c: Consent = { version: VERSION, preferences: !!choice.preferences, statistics: !!choice.statistics, decidedAt: new Date().toISOString() };
  try {
    localStorage.setItem(CONSENT_KEY, JSON.stringify(c));
    // withdrawing a group deletes what it had stored
    if (!c.preferences) localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, document.documentElement.getAttribute('data-theme') ?? 'dark');
  } catch {
    /* storage blocked: the choice lasts for this visit */
  }
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: c }));
  return c;
}

/** Whether a group may be used now. Nothing optional runs before a choice. */
export const allowed = (group: 'preferences' | 'statistics') => !!getConsent()?.[group];

/** Ask to reopen the preferences dialog (footer link). */
export const OPEN_CONSENT_EVENT = 'singularii:consent:open';
export const openConsentPreferences = () => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT));
