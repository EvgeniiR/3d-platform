/** Real source tasks through public dispatch; frozen complete trace yardsticks stay unchanged. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { sectionInput } from './sections/prepare.testSupport';
import { schoolTraceMeasurement } from './traceSchoolMeasurement';
import * as sections from './sections/solve';
import { routeKey } from './routes';

afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});
describe('complete school trace measurement', () => {
  it('preserves a supported saved route and marks a fallback from an unavailable route', () => {
    vi.spyOn(sections, 'solvePreparedSection').mockReturnValue({ status: 'not-found', reason: 'search' } as never);
    const input = { ...sectionInput('pyramid'), method: 'traces' as const, route: { kind: 'traces' as const, sections: [] } };
    const result = schoolTraceMeasurement('section', input);
    expect(result?.ok).toBe(true);
    if (!result?.ok) throw Error('The explicitly requested face route must remain independent');
    expect(routeKey(result.solution.route!)).toBe('traces:');
    expect(result.solution.steps.some((step) => step.id === 'traces-coordinate-frame')).toBe(true);
    expect(result.diagnostics).toBeUndefined();
    const diagonal = {
      kind: 'traces' as const,
      sections: [
        ['S', 'B', 'D'],
        ['S', 'A', 'C'],
      ],
    };
    const continued = schoolTraceMeasurement('section', { ...input, route: diagonal });
    expect(continued?.ok).toBe(true);
    if (!continued?.ok) throw Error('The legacy route fallback must remain explicitly identified');
    expect(routeKey(continued.solution.route!)).toBe('traces:');
    expect(continued.solution.routeFallback).toBe(true);
    expect(continued.solution.argument).toBe('traces-coordinate');
    expect(continued.diagnostics).toBeUndefined();
  });

  it('identifies the coordinate continuation when a school attempt cannot finish', () => {
    vi.spyOn(sections, 'solvePreparedSection').mockReturnValue({ status: 'not-found', reason: 'search' } as never);
    const outcome = schoolTraceMeasurement('section', { ...sectionInput(), method: 'traces' });
    expect(outcome?.ok && outcome.solution.argument).toBe('traces-coordinate');
    expect(outcome?.ok && outcome.diagnostics).toBeUndefined();
  });
});
