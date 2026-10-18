import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { GENERAL_BOOK_FIXTURES } from '../bench/references.general-source-fixtures';
import { radEq } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { solveSection } from './solve';
import { retainedTraceSectionAreaPlanner, SECTION_RULES } from './registry';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { retainedTetrahedronAreaTeachingModel } from './retainedTetrahedronAreaTeaching';
afterEach(() => setAppLocale('ru'));
describe('complete original tetrahedron section argument', () => {
  it.each(['ru', 'en'] as const)('presents the entire source proof in %s within six steps', (locale) => {
    setAppLocale(locale);
    const source = loadLibraryTask(GENERAL_BOOK_FIXTURES[3]);
    if (!source.ok) throw Error(source.error);
    const result = solveSection(
      {
        ...assembleSolveInput({ scene: source.loaded.scene, taskKind: 'section', slots: source.loaded.slots }),
        method: 'synthetic',
        chapter: 'polyhedra',
      },
      'section',
      { planners: retainedTraceSectionAreaPlanner },
    );
    expect(result.status, 'error' in result ? result.error : result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(radEq(result.squaredArea, parseExact('369/4'))).toBe(true);
    const fresh = replay(
      result.snapshot,
      result.candidate,
      result.store,
      SECTION_RULES,
      { auxiliaries: 3, goalCorners: 1 },
      SECTION_AUTHORITY,
      {
        context: result.proof.context,
        goalPolicy: sectionGoalPolicy(result.snapshot, result.proof.context),
      },
    );
    expect(fresh.ok, !fresh.ok ? fresh.error : '').toBe(true);
    expect(retainedTetrahedronAreaTeachingModel(result.snapshot, result.proof)).not.toBeNull();
    expect(result.visibleSteps).toBeLessThanOrEqual(6);
    const offset = result.proof.applications.find((a) => a.rule === 'metric.perpendicular-offset-length')!;
    expect(
      retainedTetrahedronAreaTeachingModel(result.snapshot, {
        ...result.proof,
        applications: result.proof.applications.filter((a) => a !== offset),
      }),
    ).toBeNull();
    for (const step of result.solution.steps) {
      expect(step.lines.length).toBeLessThanOrEqual(9);
      expect(step.note!.length).toBeLessThanOrEqual(340);
      expect(step.cues.length).toBeGreaterThan(0);
      for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
    }
    if (locale === 'en') expect(result.solution.steps.flatMap((s) => [s.title, s.note]).join('\n')).not.toMatch(/[А-Яа-я]/);
  });
});
