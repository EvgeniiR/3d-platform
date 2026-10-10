import { describe, expect, it } from 'vitest';

import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, hashPassword, passwordProblem, verifyPassword } from './password';

describe('passwords', () => {
  it('accepts the right password and rejects a wrong one', async () => {
    const stored = await hashPassword('корова-забор-73-синий');
    expect(await verifyPassword('корова-забор-73-синий', stored)).toBe(true);
    expect(await verifyPassword('корова-забор-73-синии', stored)).toBe(false);
  });

  it('identical passwords give different hashes: each has its own salt', async () => {
    const [first, second] = await Promise.all([hashPassword('одинаковый пароль'), hashPassword('одинаковый пароль')]);
    expect(first).not.toBe(second);
    expect(await verifyPassword('одинаковый пароль', second)).toBe(true);
  });

  it('the hash carries its parameters, and the password itself does not get into it', async () => {
    const stored = await hashPassword('пароль для разбора строки');
    expect(stored.startsWith('scrypt$32768$8$1$')).toBe(true);
    expect(stored).not.toContain('пароль');
  });

  it('a corrupted or foreign hash string is a refusal, not an exception', async () => {
    for (const broken of ['', 'не хеш вовсе', 'scrypt$32768$8$1$соль', '$argon2id$v=19$m=65536']) {
      expect(await verifyPassword('любой пароль', broken)).toBe(false);
    }
  });

  it('a short password is rejected by length, not by character set', () => {
    const justShort = 'я'.repeat(PASSWORD_MIN_LENGTH - 1);
    expect(passwordProblem(justShort)).toBe(`Пароль должен быть не короче ${PASSWORD_MIN_LENGTH} символов.`);
    // Exactly the minimum passes: no capitals, no digits, no signs — length is the whole rule.
    expect(passwordProblem('я'.repeat(PASSWORD_MIN_LENGTH))).toBeNull();
    expect(passwordProblem('аааааа')).toBeNull();
    // Counted in characters, not UTF-16 units: five letters and an emoji are six characters.
    expect(passwordProblem('слово😀')).toBeNull();
    expect(passwordProblem('я'.repeat(PASSWORD_MAX_LENGTH + 1))).toContain('длиннее');
    expect(passwordProblem('я'.repeat(PASSWORD_MAX_LENGTH))).toBeNull();
  });

  it('the rule is six characters', () => {
    expect(PASSWORD_MIN_LENGTH).toBe(6);
  });
});
