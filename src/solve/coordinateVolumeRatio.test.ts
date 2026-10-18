import { describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { radToTex } from '../math/format';
import { parseExact } from '../math/parse';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { PART_REFERENCES } from './bench/references.parts';
import { referencePartInput } from './parts/testSupport';
import { solve } from './solvers';
import type { SolveInput } from './types';

function ratioInput(fixture: string, numerator: string, denominator: string): SolveInput {
  const source = referencePartInput(fixture, { kind: 'solid-volume-ratio', numerator, denominator });
  const slots = Object.fromEntries(Object.entries(source.targetSlots!).map(([key, id]) => [key, [id]]));
  return assembleSolveInput({ scene: source.scene!, taskKind: 'volume-ratio', slots });
}

describe('the coordinate volume ratio', () => {
  const ratios = PART_REFERENCES.filter((reference) => reference.question.kind === 'solid-volume-ratio');

  it('covers the independently authored ratio references', () => {
    expect(ratios.length).toBeGreaterThan(10);
  });

  it.each(ratios.map((reference) => [reference.task, reference] as const))('%s: gives the authored ratio', (_task, reference) => {
    const question = reference.question;
    if (question.kind !== 'solid-volume-ratio') throw Error('Expected a ratio reference');
    const input = ratioInput(reference.fixture, question.numerator, question.denominator);
    const result = solve('volume-ratio', { ...input, method: 'coordinate' });
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    // The reference states the value independently of the solver; the answer ends with that exact number.
    expect(result.solution.answerTex.endsWith(`=${radToTex(parseExact(reference.expected.tex)!)}`), result.solution.answerTex).toBe(true);
    expect(new Set(result.solution.steps.map((step) => step.id)).size).toBe(result.solution.steps.length);
    expect(result.solution.steps.every((step) => step.lines.length > 0 && step.cues.length > 0)).toBe(true);
    // The geometric argument, where the parts family admits the figure, prints the very same answer.
    const school = solve('volume-ratio', { ...input, method: 'synthetic' });
    if (school.ok) expect(school.solution.answerTex).toBe(result.solution.answerTex);
  });

  it('is language-independent in its answer and has no Russian text in English', () => {
    const input = ratioInput('parts-box', 'H', 'S');
    const russian = solve('volume-ratio', { ...input, method: 'coordinate' });
    setAppLocale('en');
    try {
      const english = solve('volume-ratio', { ...input, method: 'coordinate' });
      expect(russian.ok && english.ok && english.solution.answerTex).toBe(russian.ok && russian.solution.answerTex);
      if (!english.ok) throw Error(english.error);
      const text = english.solution.steps.flatMap((step) => [step.title, step.note ?? '']).join(' ');
      expect(text).not.toMatch(/[А-Яа-яЁё]/);
    } finally {
      setAppLocale('ru');
    }
  });

  it('keeps the identity quotient of one body named twice to a single measurement', () => {
    const result = solve('volume-ratio', { ...ratioInput('parts-cube', 'S', 'S'), method: 'coordinate' });
    expect(result.ok && result.solution.answerTex).toBe('\\dfrac{V_{APQR}}{V_{APQR}}=1');
  });
});
