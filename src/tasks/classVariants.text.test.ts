import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import {
  classVariantCheckText,
  classVariantsRefusalText,
  teacherVariantWarningText,
  variantsCountText,
  variantsFewReasonText,
  type ClassVariantCheckCode,
  type ClassVariantsRefusal,
  type TeacherVariantWarning,
} from './classVariants';

afterEach(() => setAppLocale('ru'));

const WARNING_FIXTURES: TeacherVariantWarning[] = (() => {
  const answer = { tex: '\\dfrac{845}{3}' };
  const original = { tex: '48' };
  return [
    { kind: 'heavier-answer', answer, original },
    { kind: 'other-answer-kind', answer, original, fine: { variant: 'fraction', original: 'integer' } },
    { kind: 'other-answer-kind', answer, original, fine: { variant: 'pi', original: 'pi' } },
    { kind: 'more-steps', steps: 6, original: 4 },
    { kind: 'heavier-value', reason: 'rational-became-irrational', fact: 'AC_1 = 5\\sqrt{5}', original: '13' },
    { kind: 'heavier-value', reason: 'longer-number', fact: 'S = 12345', original: '12' },
    { kind: 'outside-profile', problem: null },
    { kind: 'outside-profile', problem: { kind: 'range', length: 'AB', value: '40', original: '5', ratio: 8 } },
    { kind: 'outside-profile', problem: { kind: 'whole', length: 'AB', value: '5/2', original: '3' } },
    {
      kind: 'outside-profile',
      problem: { kind: 'order', first: 'AB', second: 'AD', firstValue: '5', secondValue: '4', was: '<', now: '>' },
    },
    { kind: 'outside-profile', problem: { kind: 'ratio', first: 'AB', second: 'AD', was: 0.75, now: 2.5 } },
    { kind: 'outside-profile', problem: { kind: 'aspect', first: 'AB', second: 'AD', firstValue: '40', secondValue: '4' } },
    { kind: 'same-answer-as-original' },
    { kind: 'same-answer-as-other' },
  ];
})();

describe('refusal and count texts', () => {
  const codes: ClassVariantsRefusal[] = [
    'no-template',
    'no-length',
    'plain-statement',
    'literal-points',
    'no-stated-lengths',
    'answer-independent',
    'scale-only',
    'not-solved',
    'unrecognised-answer',
    'too-few',
  ];

  it('has a sentence for every code, and another one in English', () => {
    for (const code of codes) {
      const ru = classVariantsRefusalText(code);
      expect(ru).not.toBe('');
      setAppLocale('en');
      const en = classVariantsRefusalText(code);
      setAppLocale('ru');
      expect(en, code).not.toBe(ru);
    }
  });

  it('says how many variants were found, and how many of the requested when fewer', () => {
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      expect(variantsCountText(12, 12)).toContain('12');
      const fewer = variantsCountText(7, 12);
      expect(fewer).toContain('7');
      expect(fewer).toContain('12');
      expect(fewer).not.toBe(variantsCountText(12, 12));
      expect(variantsFewReasonText()).not.toBe('');
    }
    setAppLocale('ru');
    expect(variantsCountText(12, 12)).toBe('Подобрано вариантов: 12.');
    expect(variantsCountText(7, 12)).toBe('Равноценных вариантов нашлось 7 из 12.');
  });

  it('never speaks of a class, students or desks', () => {
    const sentences = (): string[] => [
      ...codes.map(classVariantsRefusalText),
      ...(['invalid-number', 'does-not-build', 'not-solved', 'duplicate', 'no-variants'] as const).map((code) =>
        classVariantCheckText(code),
      ),
      ...WARNING_FIXTURES.map(teacherVariantWarningText),
      variantsCountText(3, 3),
      variantsCountText(2, 3),
      variantsFewReasonText(),
    ];
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      for (const text of sentences()) expect(text, text).not.toMatch(/класс|ученик|учени|парт|student|class\b|desk|pupil/i);
    }
    setAppLocale('ru');
  });
});

describe('words for the editing of a set', () => {
  const checkCodes: ClassVariantCheckCode[] = ['invalid-number', 'does-not-build', 'not-solved', 'duplicate', 'no-variants'];
  const warnings = WARNING_FIXTURES;

  it('has a sentence in each language for every code and every warning', () => {
    const texts = (locale: 'ru' | 'en') => {
      setAppLocale(locale);
      const result = [
        ...checkCodes.map((code) => classVariantCheckText(code, 'plain-statement')),
        ...warnings.map(teacherVariantWarningText),
      ];
      setAppLocale('ru');
      return result;
    };
    const ru = texts('ru');
    const en = texts('en');
    ru.forEach((text, index) => {
      expect(text).not.toBe('');
      expect(en[index]).not.toBe(text);
      expect(en[index]).not.toMatch(/[А-Яа-яЁё]/);
    });
    expect(new Set(ru).size).toBe(ru.length);
    // A task that cannot have variants says which check refused it.
    expect(classVariantCheckText('no-variants', 'plain-statement')).toBe(classVariantsRefusalText('plain-statement'));
  });
});
