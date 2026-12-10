import { describe, expect, it } from 'vitest';
import { createLimiter } from '../../src/lib/rateLimit.js';
import { numericCode, temporaryPassword } from '../../src/lib/secrets.js';
import { assertAvatar, assertPassword } from '../../src/lib/accounts.js';
import { passwordResetMail, verificationMail } from '../../src/lib/mailer.js';

describe('secrets', () => {
  it('numeric codes have exactly 6 digits and vary', () => {
    const codes = new Set(Array.from({ length: 50 }, () => numericCode()));
    for (const c of codes) expect(c).toMatch(/^\d{6}$/);
    expect(codes.size).toBeGreaterThan(40);
  });
  it('temporary passwords avoid ambiguous characters', () => {
    const t = temporaryPassword();
    expect(t).toMatch(/^[A-HJ-NP-Za-km-np-z2-9]{4}-[A-HJ-NP-Za-km-np-z2-9]{4}-[A-HJ-NP-Za-km-np-z2-9]{4}$/);
  });
});

describe('rate limiter', () => {
  it('blocks after max hits and frees the key after the window', () => {
    let now = 0;
    const hit = createLimiter(3, 1000, () => now);
    expect([1, 2, 3].map(() => hit('ip').ok)).toEqual([true, true, true]);
    expect(hit('ip')).toMatchObject({ ok: false, retryAfter: 1 });
    expect(hit('other').ok).toBe(true);
    now = 1001;
    expect(hit('ip').ok).toBe(true);
  });
});

describe('validation', () => {
  it('passwords: 8+ characters and matching confirmation', () => {
    expect(() => assertPassword('1234567')).toThrow(/8 caracteres/);
    expect(() => assertPassword('12345678', '12345679')).toThrow(/não conferem/);
    expect(() => assertPassword('12345678', '12345678')).not.toThrow();
  });
  it('avatars: small images or https only', () => {
    expect(() => assertAvatar(null)).not.toThrow();
    expect(() => assertAvatar('https://example.com/a.jpg')).not.toThrow();
    expect(() => assertAvatar('data:image/jpeg;base64,/9j/AA==')).not.toThrow();
    expect(() => assertAvatar('http://example.com/a.jpg')).toThrow();
    expect(() => assertAvatar('data:image/svg+xml;base64,PHN2Zz4=')).toThrow();
  });
});

describe('e-mail templates', () => {
  it('escape names in HTML and carry code/link in the text version', () => {
    const v = verificationMail('<b>Ana</b>', 'ana@x.com', '123456');
    expect(v.html).not.toContain('<b>Ana</b>');
    expect(v.text).toContain('123456');
    const r = passwordResetMail('Ana', 'ana+1@x.com', 'abcd-efgh-jkmn');
    expect(r.text).toContain('redefinir-senha?email=ana%2B1%40x.com');
    expect(r.text).toContain('abcd-efgh-jkmn');
  });
});
