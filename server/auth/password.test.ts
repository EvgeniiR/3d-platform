import { describe, expect, it } from 'vitest';

import { PASSWORD_MIN_LENGTH, hashPassword, passwordProblem, verifyPassword } from './password';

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
    expect(passwordProblem('короткий')).toContain(String(PASSWORD_MIN_LENGTH));
    // No capitals, no digits, no signs — and it is accepted: length matters more.
    expect(passwordProblem('несколько слов подряд без цифр')).toBeNull();
    expect(passwordProblem('я'.repeat(201))).toContain('длиннее');
  });
});
