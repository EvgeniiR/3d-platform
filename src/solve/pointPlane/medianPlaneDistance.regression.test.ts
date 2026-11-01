import { afterEach, describe, expect, it } from 'vitest';
import katex from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { radEq, radMul } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { checkPrintedProof } from '../claim/presentationFinalize';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { distanceBlockProfile, renderDistanceSolution } from '../templates/distanceMath';
import { NOTE_BUDGET } from '../types';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { preparePointPlane } from './prepare';
import { solvePreparedPointPlane } from './solve';
import { renderPointPlaneSolution } from './templates';
import { STEP_ROW_LIMIT, physicalRows } from '../claim/stepRows';

afterEach(() => setAppLocale('ru'));

describe('one checked median as the distance to a plane', () => {
  it.each([
    ['6', '8', 'C', ['A', 'B', 'B1']],
    ['17/23', '9', 'C', ['B1', 'B', 'A']],
    ['5', '1/2', 'A', ['B', 'C', 'C1']],
  ] as const)('keeps the ordinary altitude proof compact for side %s and height %s', (side, height, point, plane) => {
    const scene = templateScene('prism', { n: '3', a: side, h: height });
    const renamed = point === 'A';
    if (renamed)
      scene.points.forEach((point, at) => {
        point.name = `Point${at}`;
      });
    const input = { ...assembleSolveInput({ scene, slots: { point: [point], plane: [...plane] } }), method: 'synthetic' as const };
    const task = preparePointPlane(input);
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw Error('The native prism question must prepare');
    const solved = solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES });
    expect(solved.status).toBe('proved');
    if (solved.status !== 'proved') throw Error('The ordinary prism question must prove');
    expect(solved.solution.steps.length).toBeGreaterThan(0);
    expect(solved.derivation.gaps).toEqual([]);
    const expected = radMul(parseExact('3/4'), radMul(parseExact(side), parseExact(side)));
    expect(radEq(solved.squared, expected)).toBe(true);
    expect(
      replay(solved.snapshot, solved.proof, solved.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
        context: solved.checkedProof.context,
        goalPolicy: pointPlaneMethodPolicy(solved.snapshot, { point, plane: task.question.plane }, solved.argumentPlan),
      }).ok,
    ).toBe(true);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const generic = renderDistanceSolution(solved.snapshot, solved.checkedProof, POINT_PLANE_RULES, {
        kind: 'distance-point-plane',
        point,
        plane: task.question.plane,
      });
      const native = renderPointPlaneSolution(solved.snapshot, solved.checkedProof, POINT_PLANE_RULES, {
        target: task.question.point,
        targetPlane: task.question.plane,
      });
      for (const rendered of [generic, native]) {
        expect(rendered.solution.steps.length).toBeGreaterThan(0);
        expect(checkPrintedProof(solved.checkedProof, rendered, solved.snapshot).gaps).toEqual([]);
        expect(rendered.plan.cost).toBe(solved.checkedProof.cost);
        expect(new Set(rendered.plan.blocks.flatMap((block) => block.applications))).toEqual(new Set(solved.checkedProof.applications));
        const step = rendered.solution.steps[0];
        expect(step.note?.length).toBeLessThanOrEqual(NOTE_BUDGET);
        expect(step.note?.trim()).toBeTruthy();
        const rows = physicalRows(step.lines);
        expect(rows).toBeLessThanOrEqual(STEP_ROW_LIMIT);
        for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
        expect(rendered.solution.answerTex.split('\\approx')[0].trim()).toBe(solved.solution.answerTex.split('\\approx')[0].trim());
        if (renamed) {
          expect(rendered.rendered.names.A).toBe(scene.points.find((point) => point.id === 'A')!.name);
          expect(step.lines.join(' ')).toContain('Point');
        }
        expect(rows).toBeLessThanOrEqual(distanceBlockProfile(solved.checkedProof.applications, solved.checkedProof));
      }
    }
  });
});
