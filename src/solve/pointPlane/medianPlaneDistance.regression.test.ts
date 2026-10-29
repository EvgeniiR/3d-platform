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
import { medianPlaneDistance } from '../planning/techniques/medianPlaneDistance';
import { distanceBlockProfile, renderDistanceSolution } from '../templates/distanceMath';
import { NOTE_BUDGET } from '../types';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { preparePointPlane } from './prepare';
import { solvePreparedPointPlane } from './solve';
import { renderPointPlaneSolution } from './templates';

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
    expect(solved.solution.steps).toHaveLength(1);
    expect(solved.derivation.gaps).toEqual([]);
    const expected = radMul(parseExact('3/4'), radMul(parseExact(side), parseExact(side)));
    expect(radEq(solved.squared, expected)).toBe(true);
    const motif = medianPlaneDistance(solved.checkedProof);
    expect(motif).not.toBeNull();
    if (!motif) throw Error('The chosen altitude must retain its concrete producers');
    expect(
      replay(solved.snapshot, solved.proof, solved.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
        context: solved.checkedProof.context,
        goalPolicy: pointPlaneMethodPolicy(solved.snapshot, { point, plane: motif.plane }, solved.argumentPlan),
      }).ok,
    ).toBe(true);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const generic = renderDistanceSolution(solved.snapshot, solved.checkedProof, POINT_PLANE_RULES, {
        kind: 'distance-point-plane',
        point,
        plane: motif.plane,
      });
      const native = renderPointPlaneSolution(solved.snapshot, solved.checkedProof, POINT_PLANE_RULES, {
        target: task.question.point,
        targetPlane: task.question.plane,
      });
      for (const rendered of [generic, native]) {
        expect(rendered.solution.steps).toHaveLength(1);
        expect(checkPrintedProof(solved.checkedProof, rendered, solved.snapshot).gaps).toEqual([]);
        expect(rendered.plan.cost).toBe(solved.checkedProof.cost);
        expect(new Set(rendered.plan.blocks.flatMap((block) => block.applications))).toEqual(new Set(solved.checkedProof.applications));
        const step = rendered.solution.steps[0];
        expect(step.note?.length).toBeLessThanOrEqual(NOTE_BUDGET);
        expect(step.note?.trim()).toBeTruthy();
        const physicalRows = step.lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0);
        expect(physicalRows).toBeLessThanOrEqual(9);
        for (const line of step.lines) expect(() => katex.renderToString(line, { throwOnError: true })).not.toThrow();
        expect(rendered.solution.answerTex.split('\\approx')[0].trim()).toBe(solved.solution.answerTex.split('\\approx')[0].trim());
        if (renamed) {
          expect(rendered.rendered.names.A).toBe(scene.points.find((point) => point.id === 'A')!.name);
          expect(step.lines.join(' ')).toContain('Point');
          expect(step.note).not.toContain('Point');
        }
        expect(physicalRows).toBeLessThanOrEqual(distanceBlockProfile(solved.checkedProof.applications, solved.checkedProof));
        expect(step.cues.length).toBeGreaterThan(0);
        // The perpendicular criterion, membership of its foot and the final numerical reading remain visible.
        expect(step.lines.some((line) => line.includes('\\perp') && line.includes('('))).toBe(true);
        expect(step.lines.some((line) => line.includes('\\in') && line.includes('\\perp'))).toBe(true);
        expect(step.lines.some((line) => line.startsWith('d='))).toBe(true);
      }
    }
    // A matching rule inventory alone cannot claim the paragraph: its actual consumed normal must belong to this height.
    const altered = {
      ...motif.criterion,
      premises: motif.criterion.premises.map((ref, at) => (at === 0 ? motif.reading.premises.at(-1)! : ref)),
    };
    const disconnected = {
      ...solved.checkedProof,
      applications: solved.checkedProof.applications.map((app) => (app === motif.criterion ? altered : app)),
    };
    expect(medianPlaneDistance(disconnected)).toBeNull();
    expect(
      replay(
        solved.snapshot,
        solved.proof,
        { ...solved.applications, [altered.id]: altered },
        POINT_PLANE_RULES,
        undefined,
        FIGURE_AUTHORITY,
        { context: solved.checkedProof.context },
      ).ok,
    ).toBe(false);
  });
});
