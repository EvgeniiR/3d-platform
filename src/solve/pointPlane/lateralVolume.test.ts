import { describe, expect, it } from 'vitest';
import { radDiv, radEq, radMul } from '../../math/rad';
import { vCross, vDot, vLenSq, vSub } from '../../math/vec3';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { preparePointPlane } from './prepare';
import { solvePreparedPointPlane } from './solve';

const dimensions = [
  { a: '1/3', h: '7' },
  { a: '6', h: '4' },
  { a: '9', h: '1/4' },
] as const;

describe('direct lateral-face altitude volume arguments', () => {
  it.each([3, 4] as const)('retains independent source geometry for regular %s-gonal pyramids', (n) => {
    for (const [index, sizes] of dimensions.entries()) {
      const scene = templateScene('pyramid', { n: String(n), ...sizes, origin: index % 2 ? 'vertex' : 'center' });
      const ring = ['A', 'B', 'C', 'D'].slice(0, n);
      const cycle = ring.map((_, at) => ring[(index + at) % n]);
      for (const plane of [
        ['S', cycle[0], cycle[1]],
        [cycle[1], 'S', cycle[0]],
      ]) {
        const input = {
          ...assembleSolveInput({ scene, taskKind: 'distance-point-plane', slots: { point: [cycle[2]], plane } }),
          method: 'volume' as const,
        };
        const task = preparePointPlane(input);
        expect(task.status).toBe('ready');
        if (task.status !== 'ready') throw Error(task.reason);
        const outcome = solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES });
        expect(
          outcome.status,
          JSON.stringify({
            sizes,
            plane,
            reason: 'reason' in outcome ? outcome.reason : '',
            diagnostics:
              'planDiagnostics' in outcome
                ? outcome.planDiagnostics.map(({ outcome, reason, renderRejected }) => ({ outcome, reason, renderRejected }))
                : [],
          }),
        ).toBe('proved');
        if (outcome.status !== 'proved') throw Error(outcome.status);
        const { snapshot, checkedProof: proof } = outcome;
        const { point: target, plane: targetPlane } = task.question;
        const goalPolicy = pointPlaneMethodPolicy(snapshot, { point: target, plane: targetPlane }, 'volume');
        expect(
          replay(snapshot, outcome.proof, outcome.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
            context: task.context,
            goalPolicy,
          }).ok,
        ).toBe(true);
        const [p, q, r] = input.slots.plane.map((point) => point.position);
        const normal = vCross(vSub(q, p), vSub(r, p));
        const product = vDot(vSub(input.slots.point[0].position, p), normal);
        const squared = radDiv(radMul(product, product), vLenSq(normal));
        if (!squared) throw Error('Source plane has no exact distance');
        expect(radEq(outcome.squared, squared)).toBe(true);
        expect(proof.applications.some((app) => app.rule === 'area.heron')).toBe(false);
        // The base may also use an altitude; identify the lateral area by its actual apex.
        const faceArea = proof.applications.find((app) => app.binding.kind === 'area.base-altitude' && app.binding.vertex === 'S')!;
        expect(faceArea.binding).toMatchObject({ kind: 'area.base-altitude', vertex: 'S' });
        const volume = proof.applications.find((app) => app.binding.kind === 'volume.base-height')!;
        expect(volume.binding).toMatchObject({ kind: 'volume.base-height', apex: 'S' });
        if (volume.binding.kind !== 'volume.base-height') throw Error('Missing independent volume');
        expect(volume.binding.base.every((point) => ring.includes(point))).toBe(true);
        expect(volume.binding.basePlane).not.toBe(targetPlane);
        expect(proof.applications.filter((app) => app.rule === 'metric.pythagoras')).toHaveLength(1);
        expect(proof.applications.some((app) => app.rule === 'perpendicular.two-directions')).toBe(true);
        expect(proof.applications.flatMap((app) => app.introduces)).toHaveLength(2);
        const missingArea = { ...outcome.applications };
        delete missingArea[faceArea.id];
        expect(
          replay(snapshot, outcome.proof, missingArea, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
            context: task.context,
            goalPolicy,
          }).ok,
        ).toBe(false);
      }
    }
  });
});
