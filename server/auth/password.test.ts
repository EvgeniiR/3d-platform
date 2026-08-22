import { describe, expect, it } from 'vitest';

import { PASSWORD_MIN_LENGTH, hashPassword, passwordProblem, verifyPassword } from './password';

describe('пароли', () => {
  it('принимает верный пароль и отвергает неверный', async () => {
    const stored = await hashPassword('корова-забор-73-синий');
    expect(await verifyPassword('корова-забор-73-синий', stored)).toBe(true);
    expect(await verifyPassword('корова-забор-73-синии', stored)).toBe(false);
  });

  it('одинаковые пароли дают разные хеши: соль своя у каждого', async () => {
    const [first, second] = await Promise.all([hashPassword('одинаковый пароль'), hashPassword('одинаковый пароль')]);
    expect(first).not.toBe(second);
    expect(await verifyPassword('одинаковый пароль', second)).toBe(true);
  });

  it('хеш несёт свои параметры, а сам пароль в него не попадает', async () => {
    const stored = await hashPassword('пароль для разбора строки');
    expect(stored.startsWith('scrypt$32768$8$1$')).toBe(true);
    expect(stored).not.toContain('пароль');
  });

  it('повреждённая или чужая строка хеша — это отказ, а не исключение', async () => {
    for (const broken of ['', 'не хеш вовсе', 'scrypt$32768$8$1$соль', '$argon2id$v=19$m=65536']) {
      expect(await verifyPassword('любой пароль', broken)).toBe(false);
    }
  });

  it('короткий пароль отвергается по длине, а не по набору символов', () => {
    expect(passwordProblem('короткий')).toContain(String(PASSWORD_MIN_LENGTH));
    // Ни заглавных, ни цифр, ни знаков — и это принимается: длина важнее.
    expect(passwordProblem('несколько слов подряд без цифр')).toBeNull();
    expect(passwordProblem('я'.repeat(201))).toContain('длиннее');
  });
});
