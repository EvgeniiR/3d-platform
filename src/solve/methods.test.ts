import { afterEach, describe, expect, it } from 'vitest';
import { getSolutionMethodSpec } from './methods';
import { setAppLocale } from '../i18n/locale';
import { TASK_SPECS } from './types';
import { traceContinuationDescription } from './solutionMethodSpecs';

afterEach(() => setAppLocale('ru'));

describe('solution method explanations', () => {
  it('keeps the trace method name independent of its completed continuation in both languages', () => {
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const method = getSolutionMethodSpec('traces', 'section');
      expect(method.method).toBe('traces');
      expect(method.label).toBe(getSolutionMethodSpec('traces').label);
      expect(traceContinuationDescription(undefined)).toBeNull();
      expect(traceContinuationDescription('school')).toBe(
        locale === 'ru' ? 'После построения: школьные теоремы и формулы.' : 'After construction: school theorems and formulas.',
      );
      expect(traceContinuationDescription('traces-coordinate')).toBe(
        locale === 'ru'
          ? 'После построения: вычисления по координатам вершин сечения.'
          : 'After construction: calculations using the coordinates of the section vertices.',
      );
    }
  });
  it('describes the measurement that follows each trace construction', () => {
    for (const task of TASK_SPECS) {
      const description = getSolutionMethodSpec('traces', task.kind).description;
      // Both sections say that the vertices on the edges are found by similarity and what measures them.
      expect(description.includes('находим подобием')).toBe(task.kind === 'section' || task.kind === 'section-kind');
      expect(description.includes('по формулам планиметрии')).toBe(task.kind === 'section');
      expect(description.includes('определяем по координатам найденных вершин')).toBe(task.kind === 'section-kind');
    }
  });
});
