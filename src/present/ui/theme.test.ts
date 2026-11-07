import { expect, it } from 'vitest';
import { contrast } from '../../ui/themeTokens.testSupport';
import { readTheme, ROOMS, storeTheme } from './theme';

function memory() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) };
}

it('is dark until a light room is chosen, and remembers the choice', () => {
  const storage = memory();
  expect(readTheme(storage)).toBe('dark');
  storeTheme('light', storage);
  expect(readTheme(storage)).toBe('light');
  storeTheme('dark', storage);
  expect(readTheme(storage)).toBe('dark');
});

it('stands without a storage, or with one that refuses', () => {
  const refusing = {
    getItem(): string {
      throw new Error('denied');
    },
    setItem(): void {
      throw new Error('denied');
    },
  };
  expect(readTheme(null)).toBe('dark');
  expect(readTheme(refusing)).toBe('dark');
  expect(() => storeTheme('light', refusing)).not.toThrow();
  expect(() => storeTheme('light', null)).not.toThrow();
});

it.each(['dark', 'light'] as const)('keeps every text readable on the bands of the %s room', (theme) => {
  const room = ROOMS[theme];
  const legible = ['--ink', '--ink-soft', '--ink-faint', '--amber', '--red', '--teal'].filter(
    (name) => contrast(room[name], room['--band']) < 4.5,
  );
  expect(legible).toEqual([]);
});
