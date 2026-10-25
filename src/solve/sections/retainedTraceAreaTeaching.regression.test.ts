import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { solveSection } from './solve';
import { retainedTraceSectionAreaPlanner, SECTION_RULES } from './registry';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { checkedTraceTeaching } from './retainedTraceTeachingCore';
import { retainedTraceAreaTeachingModel } from './retainedTraceAreaTeaching';
afterEach(() => setAppLocale('ru'));
function solve(id: string) {
  const loaded = loadLibraryTask(findLibraryTask(id)!);
  if (!loaded.ok) throw Error(loaded.error);
  const input = {
    ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots }),
    method: 'traces' as const,
    chapter: 'polyhedra' as const,
  };
  return solveSection(input, 'section', { planners: retainedTraceSectionAreaPlanner });
}
describe('complete retained trace area teaching', () => {
  it.each([
    { locale: 'ru' as const, id: 'supplement1-prism-parallel-a1n-mb', n: 243, d: 2, stages: 3 },
    { locale: 'en' as const, id: 'supplement1-prism-parallel-a1n-mb', n: 243, d: 2, stages: 3 },
    { locale: 'ru' as const, id: 'supplement1-cube-klm', n: 8869, d: 16, stages: 5 },
    { locale: 'en' as const, id: 'supplement1-cube-klm', n: 8869, d: 16, stages: 5 },
    { locale: 'ru' as const, id: 'supplement1-cube-parallel-bc1', n: 384, d: 1, stages: 4 },
    { locale: 'en' as const, id: 'supplement1-cube-parallel-bc1', n: 384, d: 1, stages: 4 },
    { locale: 'ru' as const, id: 'supplement1-cube-parallel-d1cek', n: 336, d: 1, stages: 6 },
    { locale: 'en' as const, id: 'supplement1-cube-parallel-d1cek', n: 336, d: 1, stages: 6 },
  ])('presents $id in $locale under its fixed source ceiling', ({ locale, id, n, d, stages }) => {
    setAppLocale(locale);
    const result = solve(id);
    expect(result.status, 'error' in result ? result.error : '').toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(radEq(result.squaredArea, radFromRat(rat(n, d)))).toBe(true);
    expect(result.visibleSteps).toBeLessThanOrEqual(stages === 6 ? 6 : 5);
    const fresh = replay(
      result.snapshot,
      result.candidate,
      result.store,
      SECTION_RULES,
      { goalCorners: result.snapshot.section!.goalCorners.length },
      SECTION_AUTHORITY,
      {
        context: result.proof.context,
        goalPolicy: sectionGoalPolicy(result.snapshot, result.proof.context),
      },
    );
    expect(fresh.ok, !fresh.ok ? fresh.error : '').toBe(true);
    expect(retainedTraceAreaTeachingModel(result.snapshot, result.proof)?.stages).toHaveLength(stages);
    for (const step of result.solution.steps) {
      expect(step.lines.length).toBeLessThanOrEqual(9);
      expect(step.note!.length).toBeLessThanOrEqual(340);
      expect(step.cues.length).toBeGreaterThan(0);
      for (const line of step.lines) {
        expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
        expect(line).not.toContain('\\dfrac{\\dfrac');
        for (const divisor of line.split(':').slice(1)) {
          // A whole-number divisor or a single fraction needs no grouping; compound divisors do.
          const text = divisor.trimStart();
          expect(
            text.startsWith('\\left(') ||
              /^[1-9][0-9]*(?:\s*[=)]|\s*$)/.test(text) ||
              /^\\dfrac\{[^{}]*\}\{[^{}]*\}(?:\s*=|\s*$)/.test(text),
          ).toBe(true);
        }
      }
    }
    if (id === 'supplement1-cube-parallel-d1cek') {
      const formulas = result.solution.steps.flatMap((s) => s.lines).join(' ');
      expect(formulas).toContain('\\varphi=\\angle');
      expect(formulas).not.toMatch(/2ab|ab\\sin|a\^2b\^2|a\^2\+b\^2-d\^2/);
    }
    if (locale === 'en') expect(result.solution.steps.flatMap((s) => [s.title, s.note]).join('\n')).not.toMatch(/[А-Яа-я]/);
  });
  it('rejects omission of one consumed conclusion from a multioutput theorem', () => {
    const result = solve('supplement1-prism-parallel-a1n-mb');
    if (result.status !== 'proved') throw Error(result.status);
    const b = checkedTraceTeaching(result.snapshot, result.proof);
    for (const app of b.topological()) {
      const printed = b.consumed(app).filter((c) => !(app.rule === 'metric.isosceles-altitude' && c.kind === 'orthogonal-directions'));
      b.stage(app.id, 'Theorem', 'Checked theorem.', 20, [app], [b.row(app, () => '1=1', printed)]);
    }
    expect(() => b.finish(100)).toThrow('metric.isosceles-altitude:orthogonal-directions');
  });
  it('falls back for altered expected producers, foreign applications and incomplete evidence', () => {
    const result = solve('supplement1-prism-parallel-a1n-mb');
    if (result.status !== 'proved') throw Error(result.status);
    const proof = result.proof,
      source = proof.applications.find((a) => a.rule === 'metric.division-length')!;
    expect(
      retainedTraceAreaTeachingModel(result.snapshot, { ...proof, applications: proof.applications.filter((a) => a !== source) }),
    ).toBeNull();
    expect(
      retainedTraceAreaTeachingModel(result.snapshot, { ...proof, applications: [...proof.applications, { ...source, id: 'foreign' }] }),
    ).toBeNull();
    expect(
      retainedTraceAreaTeachingModel(result.snapshot, {
        ...proof,
        applications: proof.applications.map((a) =>
          a === source
            ? { ...a, rule: 'metric.pythagoras-converse', binding: { kind: 'metric.pythagoras-converse', at: 'A', a: 'B', b: 'C' } }
            : a,
        ),
      }),
    ).toBeNull();
  });
});
