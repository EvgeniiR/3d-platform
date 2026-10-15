import { describe, expect, it } from 'vitest';
import { requestLocale } from './requestLocale';
import { setPasswordLetter } from './mail/letters';

describe('request language', () => {
  it('selects supported language by quality and order without shared mutable state', () => {
    for (const [header, expected] of [
      ['en-US,en;q=0.9,ru;q=0.5', 'en'],
      ['ru-RU,en;q=0.8', 'ru'],
      ['fr,ru;q=0.2,en;q=0.7', 'en'],
      ['ru;q=0,en;q=0.5', 'en'],
      ['en;q=bad,ru;q=0.3', 'ru'],
      ['en;q=2', 'ru'],
      ['de', 'ru'],
      ['', 'ru'],
    ] as const) {
      expect(requestLocale({ headers: { 'accept-language': header } })).toBe(expected);
    }
    expect(requestLocale({ headers: {} })).toBe('ru');
  });

  it('writes English recovery instructions and retains the token in the fragment', () => {
    for (const isNew of [true, false]) {
      const letter = setPasswordLetter('teacher@example.org', 'https://example.org', 'secret-token', isNew, 'en');
      expect(letter.to).toBe('teacher@example.org');
      expect(letter.text).toContain('one hour');
      expect(letter.text).toContain('only once');
      expect(letter.text).not.toMatch(/[А-Яа-яЁё]/);
      const link = new URL(/https:\/\/\S+/.exec(letter.text)![0]);
      expect(link.searchParams.get('lang')).toBe('en');
      expect(link.hash).toBe('#reset=secret-token');
      expect(link.search).not.toContain('secret-token');
    }
    expect(setPasswordLetter('teacher@example.org', 'https://example.org', 'secret-token', false).text).toContain('Ссылка работает час');
  });
});
