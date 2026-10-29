import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { radAdd, radDiv, radMul, radSquare } from '../../math/rad';
import { replay } from '../claim/replay';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { prepareSection } from './prepare';
import { nativeSectionAreaPlanner, SECTION_RULES } from './registry';
import { solvePreparedSection } from './solve';
import { sectionGoalPolicy } from './goalPolicy';
import { withLegacySectionArea } from './metricAreaGoalGraph';
afterEach(() => setAppLocale('ru'));
it.each([
  ['2', '3', '5', ['B', 'D', 'A1']],
  ['7/3', '5/2', '2', ['A1', 'D', 'B']],
  ['sqrt(2)', '3/2', 'sqrt(3)', ['D', 'B', 'A1']],
] as const)('compares the retained corner tail with open graph publication at %s/%s/%s', (a, b, c, plane) => {
  const scene = templateScene('box', { a, b, c });
  scene.points.forEach((point, at) => {
    point.name = `Teacher${at}`;
  });
  const [x, y, z] = [a, b, c].map((value) => radSquare(parseExact(value)));
  const expected = radDiv(radAdd(radAdd(radMul(x, y), radMul(x, z)), radMul(y, z)), parseExact('4'))!;
  for (const method of ['synthetic', 'traces'] as const)
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const input = { ...assembleSolveInput({ scene, taskKind: 'section', slots: { plane: [...plane] } }), method };
      const legacy = prepareSection(input, 'section', (planning) =>
        nativeSectionAreaPlanner({ ...planning, openMetricAreaCycles: undefined }),
      );
      const graph = withLegacySectionArea(false, () => prepareSection(input, 'section', []));
      if (legacy.status !== 'ready' || graph.status !== 'ready') throw Error('Missing area comparison');
      const ordinary = prepareSection(input, 'section', nativeSectionAreaPlanner);
      if (ordinary.status !== 'ready') throw Error('Missing ordinary replacement');
      expect(ordinary.plans.every((plan) => plan.goalGraph || plan.origin !== 'declared')).toBe(true);
      const old = solvePreparedSection({ ...legacy, plans: legacy.plans.filter((plan) => !plan.goalGraph && plan.origin === 'declared') });
      const next = solvePreparedSection(graph);
      if (old.status !== 'proved' || next.status !== 'proved' || old.kind !== 'section' || next.kind !== 'section')
        throw Error('Missing ordinary publication');
      expect(next.squaredArea).toEqual(expected);
      expect(old.squaredArea).toEqual(expected);
      for (const result of [old, next]) {
        expect(result.derivation.gaps).toEqual([]);
        expect(result.solution.steps.length).toBeLessThanOrEqual(12);
        expect(result.solution.steps.every((step) => step.lines.length <= 9 && (step.note?.length ?? 0) <= 340)).toBe(true);
        expect(result.proof.applications.flatMap((app) => app.introduces)).toEqual([]);
        expect(
          replay(result.snapshot, result.candidate, result.store, SECTION_RULES, { goalCorners: 0, auxiliaries: 8 }, SECTION_AUTHORITY, {
            context: graph.context,
            goalPolicy: sectionGoalPolicy(result.snapshot, graph.context),
          }).ok,
        ).toBe(true);
      }
      expect(next.solution.steps.length).toBeLessThanOrEqual(old.solution.steps.length);
      expect(next.proof.cost).toBeLessThanOrEqual(old.proof.cost);
    }
});

it('retains method and explicit curriculum refusals for the replacement', () => {
  const original = assembleSolveInput({
    scene: templateScene('box', { a: '2', b: '3', c: '5' }),
    taskKind: 'section',
    slots: { plane: ['B', 'D', 'A1'] },
  });
  expect(prepareSection({ ...original, method: 'volume' }, 'section', nativeSectionAreaPlanner)).toMatchObject({
    status: 'outside-framework',
    reason: 'method',
  });
  const task = prepareSection({ ...original, curriculum: { provenance: 'explicit', chapters: [] } }, 'section', nativeSectionAreaPlanner);
  if (task.status !== 'ready') throw Error('Missing restricted task');
  expect(solvePreparedSection(task).status).not.toBe('proved');
});
