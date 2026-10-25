/** The trace method shows the face-by-face walk of its certified construction, each trace with its reason, before the metric part. */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { LIBRARY } from '../tasks/library';
import { inSampledBook, libraryInput } from '../tasks/libraryCorpus.testSupport';
import { solve } from './solvers';

afterEach(() => setAppLocale('ru'));
const traced = (id: string) => {
  const task = LIBRARY.find((entry) => entry.id === id)!;
  const outcome = solve(task.kind, { ...libraryInput(task).input, method: 'traces' });
  if (!outcome.ok) throw Error(outcome.error);
  return outcome.solution;
};

describe('the certified trace walk', () => {
  it.each([
    ['ru', 'След на грани A₁B₁C₁D₁', 'Замыкаем многоугольник сечения'],
    ['en', 'Trace on face A₁B₁C₁D₁', 'Close the section polygon'],
  ] as const)('opens the solution of a cube section in %s and closes the polygon before any length', (locale, first, closing) => {
    setAppLocale(locale);
    const solution = traced('supplement1-cube-klm');
    const titles = solution.steps.map((step) => step.title);
    expect(solution.argument).toBe('school');
    expect(titles[0]).toBe(first);
    const close = titles.indexOf(closing);
    expect(close).toBeGreaterThan(1);
    expect(titles.slice(0, close).every((title) => /^(След|(The )?[Tt]race)/.test(title))).toBe(true);
    // Each trace states its reason: the points it passes through and the plane it lies in.
    expect(solution.steps[0].lines.some((line) => line.includes('\\alpha\\cap'))).toBe(true);
    expect(solution.steps[2].lines.some((line) => line.includes('\\parallel'))).toBe(true);
  });

  it('builds a point once and prints no title twice', () => {
    const solution = traced('supplement1-cube-nm-parallel-ab1');
    const defined = solution.steps.flatMap((step) => step.definedPoints ?? (step.defines ? [step.defines] : []));
    expect(new Set(defined).size).toBe(defined.length);
    // A face step of the metric part states what the walk has not (a point outside the plane of a face), never a title twice.
    const titles = solution.steps.map((step) => step.title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('is a sweep over the school sections: a school trace solution never defines a point twice or repeats a title', () => {
    // The default tier takes the sampled school sections (`inSampledBook`); `DEEP=1` takes all of them.
    for (const task of LIBRARY.filter(
      (entry) => (entry.kind === 'section' || entry.kind === 'section-kind') && /^school-/.test(entry.id),
    ).filter(inSampledBook)) {
      const outcome = solve(task.kind, { ...libraryInput(task).input, method: 'traces' });
      if (!outcome.ok || outcome.solution.argument !== 'school') continue;
      const steps = outcome.solution.steps;
      const defined = steps.flatMap((step) => step.definedPoints ?? (step.defines ? [step.defines] : []));
      expect(new Set(defined).size, task.id).toBe(defined.length);
      expect(new Set(steps.map((step) => step.title)).size, task.id).toBe(steps.length);
    }
  }, 120_000);
});
