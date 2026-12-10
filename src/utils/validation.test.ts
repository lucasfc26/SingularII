import { describe, expect, it } from 'vitest';
import { confirmError, emailError, isEmail, maskCode, maskEmail, passwordError, passwordStrength } from './validation';

describe('máscara de e-mail', () => {
  it('lowercases and drops spaces and accents while typing', () => {
    expect(maskEmail('  João.Silva @Exemplo.COM ')).toBe('joao.silva@exemplo.com');
  });
  it('keeps a single "@" and only valid domain characters', () => {
    expect(maskEmail('ana@@exemplo@.com')).toBe('ana@exemplo.com');
    expect(maskEmail('ana@exem_plo..com')).toBe('ana@exemplo.com');
  });
  it('keeps characters allowed before the @ (plus addressing)', () => {
    expect(maskEmail('ana+eventos@ufc.br')).toBe('ana+eventos@ufc.br');
  });
});

describe('validação', () => {
  it('requires name@domain.tld', () => {
    expect(isEmail('ana@ufc.br')).toBe(true);
    expect(isEmail('ana@ufc')).toBe(false);
    expect(isEmail('ana.ufc.br')).toBe(false);
    expect(emailError('')).toBe('Informe seu e-mail.');
    expect(emailError('ana@ufc')).toMatch(/nome@dominio/);
  });
  it('password: 8+ characters, confirmation must match', () => {
    expect(passwordError('1234567')).toMatch(/8 caracteres/);
    expect(passwordError('12345678')).toBeUndefined();
    expect(confirmError('abcdefgh', '')).toBe('Repita a senha.');
    expect(confirmError('abcdefgh', 'abcdefgx')).toBe('As senhas não conferem.');
    expect(confirmError('abcdefgh', 'abcdefgh')).toBeUndefined();
    expect(passwordStrength('Abcdefg1!')).toBe(4);
  });
  it('verification code keeps 6 digits', () => expect(maskCode('12a 34-567')).toBe('123456'));
});
