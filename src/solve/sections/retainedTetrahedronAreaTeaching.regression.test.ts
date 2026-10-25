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
import type { CompetitionPool } from '../claim/competition';
import type { Solution } from '../types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { retainedTetrahedronAreaTeachingModel } from './retainedTetrahedronAreaTeaching';
afterEach(() => setAppLocale('ru'));
describe('complete original tetrahedron section argument', () => {
  it.each(['ru', 'en'] as const)('presents the entire source proof in %s with separate auxiliary, metric and area stages', (locale) => {
    setAppLocale(locale);
    const source = loadLibraryTask(GENERAL_BOOK_FIXTURES[3]);
    if (!source.ok) throw Error(source.error);
    // Discovery, selection and presentation are separate questions: the control objective may legitimately
    // prefer another valid proof, so this file inspects the retained plan's own candidates in the pool.
    let retained: CompetitionPool['candidates'] = [];
    const result = solveSection(
      {
        ...assembleSolveInput({ scene: source.loaded.scene, taskKind: 'section', slots: source.loaded.slots }),
        method: 'synthetic',
        chapter: 'polyhedra',
      },
      'section',
      {
        planners: retainedTraceSectionAreaPlanner,
        observeCandidates: (pool) => {
          retained = pool.candidates.filter((c) => c.plan.id.startsWith('section.trace.tetrahedron-three-edge-menelaus.'));
        },
      },
    );
    expect(result.status, 'error' in result ? result.error : result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(radEq(result.squaredArea, parseExact('369/4'))).toBe(true);
    expect(retained.length, 'the retained plan is discovered under ordinary budgets').toBeGreaterThan(0);
    const picked = retained.find((c) => retainedTetrahedronAreaTeachingModel(c.plan.snapshot, c.proof) !== null);
    expect(picked, 'a discovered retained candidate carries the reviewed teaching schema').toBeDefined();
    const { plan, proof, store, candidate } = picked!;
    const fresh = replay(plan.snapshot, candidate, store, SECTION_RULES, { auxiliaries: 3, goalCorners: 1 }, SECTION_AUTHORITY, {
      context: proof.context,
      goalPolicy: sectionGoalPolicy(plan.snapshot, proof.context),
    });
    expect(fresh.ok, !fresh.ok ? fresh.error : '').toBe(true);
    const finalized = picked!.finalize!() as { readonly solution: Solution };
    expect(finalized.solution.steps.length).toBeLessThanOrEqual(18);
    const model = retainedTetrahedronAreaTeachingModel(plan.snapshot, proof)!;
    const areaStages = model.stages.filter((stage) =>
      stage.applications.some((id) => proof.applications.find((a) => a.id === id)?.rule === 'area.heron'),
    );
    expect(areaStages).toHaveLength(2);
    expect(areaStages.every((stage) => stage.rows.length <= 5)).toBe(true);
    for (const id of ['tetrahedron-base-foot', 'tetrahedron-section-sides']) {
      const stage = model.stages.find((s) => s.id === id)!;
      expect(stage.applications.some((id) => proof.applications.find((a) => a.id === id)?.rule.startsWith('metric.'))).toBe(false);
    }
    const offset = proof.applications.find((a) => a.rule === 'metric.perpendicular-offset-length')!;
    expect(
      retainedTetrahedronAreaTeachingModel(plan.snapshot, {
        ...proof,
        applications: proof.applications.filter((a) => a !== offset),
      }),
    ).toBeNull();
    for (const step of finalized.solution.steps) {
      expect(step.lines.length).toBeLessThanOrEqual(9);
      expect(step.note!.length).toBeLessThanOrEqual(340);
      expect(step.cues.length).toBeGreaterThan(0);
      for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
    }
    if (locale === 'en') expect(finalized.solution.steps.flatMap((s) => [s.title, s.note]).join('\n')).not.toMatch(/[А-Яа-я]/);
  });
});
