import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { radAdd, radDiv, radMul, radSquare } from '../../math/rad';
import { auxiliaryId } from '../claim/identity';
import { replay } from '../claim/replay';
import { stepDefinedLabels } from '../solutionLabels';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { prepareOrdinarySection } from './ordinary';
import { SECTION_RULES } from './registry';
import { solvePreparedSection } from './solve';
import { sectionGoalPolicy } from './goalPolicy';
afterEach(() => setAppLocale('ru'));
it.each([
  ['2', '3', '5', ['B', 'D', 'A1']],
  ['7/3', '5/2', '2', ['A1', 'D', 'B']],
  ['sqrt(2)', '3/2', 'sqrt(3)', ['D', 'B', 'A1']],
] as const)('publishes the exact corner triangle at %s/%s/%s through the shared graph', (a, b, c, plane) => {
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
      const graph = prepareOrdinarySection(input, 'section');
      if (graph.status !== 'ready') throw Error('Missing exact section source');
      const next = solvePreparedSection(graph);
      if (next.status !== 'proved' || next.kind !== 'section') throw Error('Missing checked section publication');
      expect(next.squaredArea).toEqual(expected);
      for (const result of [next]) {
        expect(result.derivation.gaps).toEqual([]);
        expect(result.solution.steps.length).toBeLessThanOrEqual(12);
        expect(result.solution.steps.every((step) => step.lines.length <= 9 && (step.note?.length ?? 0) <= 340)).toBe(true);
        const definition = { kind: 'foot-line', point: 'A', line: ['B', 'D'] } as const;
        const foot = auxiliaryId(definition);
        expect(result.proof.applications.flatMap((app) => app.introduces)).toEqual([foot]);
        expect(result.snapshot.points[foot].definition).toEqual(definition);
        expect(result.proof.applications.some(({ binding }) => binding.kind === 'perpendicular.three' && binding.foot === foot)).toBe(true);
        const label = result.rendered.names[foot];
        const construction = result.solution.steps.find((step) => stepDefinedLabels(step).includes(label));
        expect(construction?.cues.some((cue) => cue.kind === 'point' && cue.label === label)).toBe(true);
        expect(
          replay(result.snapshot, result.candidate, result.store, SECTION_RULES, { goalCorners: 0, auxiliaries: 8 }, SECTION_AUTHORITY, {
            context: graph.context,
            goalPolicy: sectionGoalPolicy(result.snapshot, graph.context),
          }).ok,
        ).toBe(true);
      }
    }
});

it('retains method and explicit curriculum refusals for the replacement', () => {
  const original = assembleSolveInput({
    scene: templateScene('box', { a: '2', b: '3', c: '5' }),
    taskKind: 'section',
    slots: { plane: ['B', 'D', 'A1'] },
  });
  expect(prepareOrdinarySection({ ...original, method: 'volume' }, 'section')).toMatchObject({
    status: 'outside-framework',
    reason: 'method',
  });
  const task = prepareOrdinarySection({ ...original, curriculum: { provenance: 'explicit', chapters: [] } }, 'section');
  if (task.status !== 'ready') throw Error('Missing restricted task');
  expect(solvePreparedSection(task).status).not.toBe('proved');
});
