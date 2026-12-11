import { beforeEach, describe, expect, it } from 'vitest';
import { allowed, CONSENT_KEY, getConsent, saveConsent } from './consent';

beforeEach(() => localStorage.clear());

describe('consentimento de cookies', () => {
  it('nothing optional is allowed before a choice', () => {
    expect(getConsent()).toBeNull();
    expect(allowed('preferences')).toBe(false);
    expect(allowed('statistics')).toBe(false);
  });
  it('saves each group separately', () => {
    saveConsent({ preferences: true, statistics: false });
    expect(allowed('preferences')).toBe(true);
    expect(allowed('statistics')).toBe(false);
    expect(getConsent()?.decidedAt).toBeTruthy();
  });
  it('withdrawing preferences deletes the stored theme', () => {
    saveConsent({ preferences: true, statistics: true });
    localStorage.setItem('horizonte:theme', 'light');
    saveConsent({ preferences: false, statistics: true });
    expect(localStorage.getItem('horizonte:theme')).toBeNull();
  });
  it('asks again when the stored choice is from an older version', () => {
    localStorage.setItem(CONSENT_KEY, JSON.stringify({ version: 0, preferences: true, statistics: true, decidedAt: '2020-01-01' }));
    expect(getConsent()).toBeNull();
  });
});
