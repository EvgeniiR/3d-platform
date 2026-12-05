import { describe, expect, it } from 'vitest';
import { footOnPlane } from '../../geometry/section';
import { parseExact } from '../../math/parse';
import { vEq } from '../../math/vec3';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { replay } from '../claim/replay';
import { resolvePlane } from '../claim/truth';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { preparePointPlane } from './prepare';
import { solvePreparedPointPlane } from './solve';

interface FaceDistanceCase {
  readonly side: string;
  readonly height: string;
  readonly point: { readonly a: string; readonly b: string; readonly m: string; readonly n: string };
  readonly plane: readonly [string, string, string];
  readonly squared: string;
  readonly endpoint?: string;
  readonly renamed?: true;
}

const cases: readonly FaceDistanceCase[] = [
  { side: '6', height: '4', point: { a: 'A', b: 'C', m: '1', n: '2' }, plane: ['S', 'A', 'B'], squared: '64/25', endpoint: 'A' },
  {
    side: '16',
    height: '15',
    point: { a: 'C', b: 'A', m: '2', n: '1' },
    plane: ['B', 'A', 'S'],
    squared: '6400/289',
    endpoint: 'A',
    renamed: true,
  },
  { side: '6', height: '4', point: { a: 'A', b: 'C', m: '1', n: '2' }, plane: ['S', 'B', 'C'], squared: '256/25', endpoint: 'C' },
  { side: '6', height: '4', point: { a: 'A', b: 'C', m: '1', n: '2' }, plane: ['S', 'B', 'D'], squared: '2' },
];

describe('the distance from an authored share of a base diagonal', () => {
  it.each(cases)(
    'replays the exact distance for face $plane and side $side',
    ({ side, height, point, plane, squared, endpoint, renamed }) => {
      const scene = addPoint(templateScene('pyramid', { n: '4', a: side, h: height, origin: 'center' }), {
        name: 'O',
        role: 'aux',
        def: { kind: 'ratio', ...point },
      }).scene;
      if (renamed)
        scene.points.forEach((entry, index) => {
          entry.name = `Point${index}`;
        });
      const task = preparePointPlane({
        ...assembleSolveInput({ scene, taskKind: 'distance-point-plane', slots: { point: ['O'], plane: [...plane] } }),
        method: 'synthetic',
      });
      expect(task.status).toBe('ready');
      if (task.status !== 'ready') throw Error(task.status);

      const outcome = solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES });
      expect(outcome.status).toBe('proved');
      if (outcome.status !== 'proved') throw Error(outcome.status);
      expect(outcome.squared).toEqual(parseExact(squared));
      expect(outcome.argumentPlan).toBe('geometry');
      expect(outcome.derivation.gaps).toEqual([]);
      expect(outcome.solution.steps.length).toBeLessThanOrEqual(renamed ? 8 : 7);
      const applications = outcome.checkedProof.applications;
      const scale = applications.find(({ binding }) => binding.kind === 'distance.share-scale' && binding.point === 'O');
      if (endpoint) {
        expect(scale?.binding).toMatchObject({ kind: 'distance.share-scale', a: endpoint });
        expect(applications.some(({ rule }) => rule === 'section.division-solve')).toBe(true);
        expect(applications.some(({ rule }) => rule === 'metric.right-triangle-altitude')).toBe(true);
        const finalStep = outcome.solution.steps.at(-1)!;
        const plane = resolvePlane(outcome.snapshot, task.question.plane)!;
        const foot = footOnPlane(outcome.checkedProof.points.O, plane)!;
        expect(finalStep.note).toContain('Отмеченный катет d');
        if (applications.some(({ binding }) => binding.kind === 'regular.radius' && binding.sideMidpoint)) {
          const notes = outcome.solution.steps.map(({ note }) => note).join(' ');
          expect(notes).toContain('средняя линия треугольника');
          expect(notes).toContain('Стороны квадрата');
        }
        expect(
          finalStep.cues.some(
            (cue) => cue.kind === 'segment' && cue.label === 'd' && vEq(cue.from, outcome.checkedProof.points.O) && vEq(cue.to, foot),
          ),
        ).toBe(true);
        if (endpoint === 'A' && !renamed) {
          const shows = (label: string, steps: typeof outcome.solution.steps) =>
            steps.some(({ cues }) => cues.some((cue) => cue.kind === 'segment' && cue.label === label));
          expect(shows('SM', outcome.solution.steps.slice(0, -1))).toBe(true);
          expect(shows('SM', [finalStep])).toBe(false);
        }
      } else {
        expect(scale).toBeUndefined();
      }
      expect(
        replay(outcome.snapshot, outcome.proof, outcome.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
          context: task.context,
          goalPolicy: pointPlaneMethodPolicy(outcome.snapshot, task.question, 'geometry'),
        }).ok,
      ).toBe(true);
    },
  );
});
