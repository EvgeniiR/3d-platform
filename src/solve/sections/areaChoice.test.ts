/** Area arguments are inferred from proved geometry rather than a chosen area-binding list. */
import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { crossSection, polygonArea } from '../../geometry/section';
import { radEq } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { planeOfSlot } from '../givenPlane';
import { prepareSection } from './prepare';
import { SECTION_AREA_PLANNERS } from './registry';
import { solvePreparedSection } from './solve';
import { sectionInput } from './prepare.testSupport';

it.each(['projection', 'trapezoid'] as const)('infers the %s argument after its handwritten area binding is removed', (technique) => {
  let input = sectionInput('cube', '1/3', '6');
  if (technique === 'trapezoid') {
    const scene = addPoint(templateScene('pyramid', { n: '4', a: '6', h: '4' }), {
      name: 'M',
      role: 'aux',
      def: { kind: 'midpoint', a: 'S', b: 'C' },
    }).scene;
    input = assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['A', 'B', 'M'] } });
  }
  const prepared = prepareSection({ ...input, method: 'synthetic', chapter: 'perpendicularity' }, 'section', SECTION_AREA_PLANNERS);
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const method = technique === 'projection' ? 'section.area-projection' : 'section.area-parallel-bases';
  const independent = {
    ...prepared,
    // The plans that carried the handwritten binding are the ones asked to infer it; the competition among the
    // other area techniques (the objective prefers the fan of the section here) is not what this test is about.
    plans: prepared.plans
      .filter((plan) => plan.recipe.ruleIds.includes(method))
      .map((plan) => ({
        ...plan,
        recipe: {
          ...plan.recipe,
          demands: plan.recipe.demands.filter((d) => d.binding.kind !== method),
          ruleIds: plan.recipe.ruleIds.filter((id) => id !== method),
        },
      })),
  };
  const outcome = solvePreparedSection(independent);
  if (outcome.status !== 'proved' || outcome.kind !== 'section')
    throw Error(`${outcome.status}:${'reason' in outcome ? outcome.reason : ''}`);
  expect(outcome.proof.applications.some((app) => app.rule === method)).toBe(true);
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') throw Error(given);
  const cut = crossSection(input.faces!, given.plane);
  if (!cut.ok || cut.section.kind !== 'polygon') throw Error('Expected complete cut');
  expect(radEq(outcome.squaredArea, polygonArea(cut.section.polygon).underRoot)).toBe(true);
  // Independent school baseline: bases 6 and 3, altitude²=(9/2)²+2²=97/4.
  if (technique === 'trapezoid') expect(radEq(outcome.squaredArea, parseExact('7857/16'))).toBe(true);
  expect(outcome.proof.applications.every((app) => !app.rule.includes('coordinate'))).toBe(true);
});

it('compares a trapezoid and triangulation on the same independently proved metric closure', () => {
  const scene = addPoint(templateScene('pyramid', { n: '4', a: '6', h: '4' }), {
    name: 'M',
    role: 'aux',
    def: { kind: 'midpoint', a: 'S', b: 'C' },
  }).scene;
  const input = {
    ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: ['A', 'B', 'M'] } }),
    method: 'synthetic' as const,
    chapter: 'perpendicularity' as const,
  };
  const prepared = prepareSection(input, 'section', (args) =>
    SECTION_AREA_PLANNERS.flatMap((planner) => planner(args)).map((recipe) => {
      return {
        ...recipe,
        demands: recipe.demands.filter(
          (demand) =>
            !['section.area-fan', 'section.area-parallel-bases', 'area.heron', 'area.right-triangle', 'area.equilateral'].includes(
              demand.binding.kind,
            ),
        ),
        ruleIds: recipe.ruleIds.filter(
          (rule) =>
            !['section.area-fan', 'section.area-parallel-bases', 'area.heron', 'area.right-triangle', 'area.equilateral'].includes(rule),
        ),
      };
    }),
  );
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const outcome = solvePreparedSection(prepared);
  if (outcome.status !== 'proved') throw Error(`${outcome.status}:${'reason' in outcome ? outcome.reason : ''}`);
  const store = outcome.attempts.flatMap((attempt) => ('store' in attempt.found ? Object.values(attempt.found.store) : []));
  expect(store.some((app) => app.rule === 'section.area-fan')).toBe(true);
  expect(store.some((app) => app.rule === 'section.area-parallel-bases')).toBe(true);
  expect(outcome.proof.applications.some((app) => app.rule === 'section.area-fan' || app.rule === 'section.area-parallel-bases')).toBe(
    true,
  );
});
