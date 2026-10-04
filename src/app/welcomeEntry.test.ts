import { describe, expect, it } from 'vitest';
import { mayShowWelcome } from './welcomeEntry';

describe('the first-visit welcome entry', () => {
  it('is allowed on the bare address and on the language addresses a search result points at', () => {
    for (const search of ['', '?', '?lang=ru', '?lang=en', '?lang=']) {
      expect(mayShowWelcome('', search), search).toBe(true);
    }
  });

  it('is blocked by a hash, whatever the language parameter says', () => {
    for (const search of ['', '?lang=ru']) {
      expect(mayShowWelcome('#analytics', search), search).toBe(false);
      expect(mayShowWelcome('#s=abc', search), search).toBe(false);
    }
  });

  it('is blocked by any other parameter, with or without the language beside it', () => {
    for (const search of ['?auth=verified', '?lang=ru&auth=failed', '?task=1&lang=en', '?language=ru']) {
      expect(mayShowWelcome('', search), search).toBe(false);
    }
  });
});
