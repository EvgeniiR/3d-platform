import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { radEq, radFromRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { solveSection } from './solve';
import { SECTION_RULES } from './registry';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';

/**
 * The divisors of a line that stay open: a colon must be followed by one operand (a number, a fraction, a symbol or a bracket) and then
 * by the end of the line, an equality or a closing bracket. A product, a quotient or a sum right after the divisor leaves it ambiguous
 * (a:b·c reads as a:(b·c)), so it has to be bracketed by the printer.
 */
function openDivisors(line: string): string[] {
  const open: string[] = [];
  const skipGroup = (at: number, opening: string, closing: string) => {
    let depth = 0;
    for (let i = at; i < line.length; i++) {
      if (line.startsWith(opening, i)) depth++;
      else if (line.startsWith(closing, i) && --depth === 0) return i + closing.length;
    }
    return line.length;
  };
  for (let colon = line.indexOf(':'); colon >= 0; colon = line.indexOf(':', colon + 1)) {
    let at = colon + 1;
    while (line[at] === ' ') at++;
    if (line.startsWith('\\left(', at)) at = skipGroup(at, '\\left(', '\\right)');
    else
      while (at < line.length) {
        if (line[at] === '{') at = skipGroup(at, '{', '}');
        else if (
          /[ =+\-:,&)]/.test(line[at]) ||
          line.startsWith('\\cdot', at) ||
          line.startsWith('\\right', at) ||
          line.startsWith('\\\\', at) ||
          line.startsWith('\\quad', at) ||
          line.startsWith('\\end', at)
        )
          break;
        else at++;
      }
    const rest = line.slice(at).trimStart();
    if (rest !== '' && !/^(=|,|&|\)|\\right|\\\\|\\quad|\\end)/.test(rest)) open.push(line.slice(colon, at + 12));
  }
  return open;
}
afterEach(() => setAppLocale('ru'));
function solve(id: string) {
  const loaded = loadLibraryTask(findLibraryTask(id)!);
  if (!loaded.ok) throw Error(loaded.error);
  const input = {
    ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots }),
    method: 'traces' as const,
    chapter: 'polyhedra' as const,
  };
  return solveSection(input, 'section', {});
}
describe('complete retained trace area teaching', () => {
  it.each([
    { locale: 'ru' as const, id: 'supplement1-prism-parallel-a1n-mb', n: 243, d: 2 },
    { locale: 'en' as const, id: 'supplement1-prism-parallel-a1n-mb', n: 243, d: 2 },
  ])('presents $id in $locale with an exact area and a replayed proof', ({ locale, id, n, d }) => {
    setAppLocale(locale);
    const result = solve(id);
    expect(result.status, 'error' in result ? result.error : '').toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(radEq(result.squaredArea, radFromRat(rat(n, d)))).toBe(true);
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
    for (const step of result.solution.steps) {
      expect(step.lines.length).toBeLessThanOrEqual(9);
      expect(step.note!.length).toBeLessThanOrEqual(340);
      expect(step.cues.length).toBeGreaterThan(0);
      for (const line of step.lines) {
        expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
        expect(line).not.toContain('\\dfrac{\\dfrac');
        expect(openDivisors(line), line).toEqual([]);
      }
    }
    if (locale === 'en') expect(result.solution.steps.flatMap((s) => [s.title, s.note]).join('\n')).not.toMatch(/[А-Яа-я]/);
  });
  it('rejects missing, foreign and forged theorem applications on fresh original replay', () => {
    const result = solve('supplement1-prism-parallel-a1n-mb');
    if (result.status !== 'proved') throw Error(result.status);
    const source = result.proof.applications.find((a) => a.rule === 'parallel.midpoint-transfer')!;
    expect(source).toBeDefined();
    const check = (applications: typeof result.proof.applications) =>
      replay(
        result.snapshot,
        { ...result.candidate, applications: applications.map((app) => app.id) },
        Object.fromEntries(applications.map((app) => [app.id, app])),
        SECTION_RULES,
        result.attempts[0].allocatedLimits,
        SECTION_AUTHORITY,
        { context: result.proof.context, goalPolicy: sectionGoalPolicy(result.snapshot, result.proof.context) },
      );
    expect(check(result.proof.applications.filter((a) => a !== source)).ok).toBe(false);
    expect(check([...result.proof.applications, { ...source, id: 'foreign' }]).ok).toBe(false);
    expect(
      check(
        result.proof.applications.map((a) =>
          a === source
            ? { ...a, rule: 'metric.pythagoras-converse', binding: { kind: 'metric.pythagoras-converse', at: 'A', a: 'B', b: 'C' } }
            : a,
        ),
      ).ok,
    ).toBe(false);
  });
});
