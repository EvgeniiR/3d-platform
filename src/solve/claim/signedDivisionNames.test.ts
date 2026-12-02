import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { RAD_ONE, radSub } from '../../math/rad';
import type { Claim } from './types';
import { schoolConstructionTitle, schoolGoalTitle, schoolIntroduction, schoolIntroducedTitle } from './schoolProofNames';

const names = { points: (ids: readonly string[]) => ids.join(''), plane: () => undefined };
afterEach(() => setAppLocale('ru'));

it.each([
  ['-1', false],
  ['-1/3', false],
  ['-sqrt(2)', false],
  ['4/3', false],
  ['2', false],
  ['1+sqrt(2)', false],
  ['0', true],
  ['1', true],
  ['1/3', true],
  ['sqrt(2)/2', true],
  ['1/2', true],
] as const)('describes the actual carrier for directed parameter %s in both languages and endpoint orders', (value, segment) => {
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    for (const reversed of [false, true]) {
      const t = parseExact(value);
      const claim: Extract<Claim, { kind: 'division' }> = {
        kind: 'division',
        point: 'P2',
        a: reversed ? 'N' : 'O',
        b: reversed ? 'O' : 'N',
        t: reversed ? radSub(RAD_ONE, t) : t,
      };
      const phrases = [
        schoolGoalTitle(claim, names),
        schoolConstructionTitle(claim, claim.point, names),
        schoolIntroduction(claim, claim.point, names),
        schoolIntroducedTitle(claim, names),
      ].filter((text) => text !== undefined);
      expect(phrases.length).toBeGreaterThanOrEqual(3);
      for (const phrase of phrases) {
        expect(phrase).toContain('P2');
        expect(phrase).toContain(reversed ? 'NO' : 'ON');
        if (segment) expect(phrase).toContain(locale === 'ru' ? 'отрезк' : 'segment');
        else {
          expect(phrase).toContain(locale === 'ru' ? 'прям' : 'line');
          expect(phrase).not.toContain(locale === 'ru' ? 'отрезк' : 'segment');
        }
        if (locale === 'en') expect(phrase).not.toMatch(/[А-Яа-яЁё]/u);
      }
    }
  }
});
