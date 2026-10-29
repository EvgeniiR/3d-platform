import { expect, it } from 'vitest';
import { planeFromPoints } from '../../geometry/section';
import { radDiv, radEq, radSquare } from '../../math/rad';
import { vDot, vSub } from '../../math/vec3';
import { libraryRequest } from '../exploration/schoolProofExploration.testSupport';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { preparePointPlane } from './prepare';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { solvePreparedPointPlane } from './solve';

const input = () => libraryRequest('school-pyramid4-far-vertex-face-distance').input;

it('admits an authentic source independently of a caller theorem registry', () => {
  const task = preparePointPlane(input());
  if (task.status !== 'ready') throw Error(task.status);
  expect(FIGURE_AUTHORITY.validate(task.source)).toBe(true);
  expect(task.ordinary.source).toBe(task.source);
  expect(Object.values(task.source.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(0);
  expect(solvePreparedPointPlane(task, { rules: [] })).toMatchObject({ status: 'not-found', reason: 'closure-exhausted' });
});
it('reports the retained ordinary owner when no original theorem checker is available', () => {
  const task = preparePointPlane(input());
  if (task.status !== 'ready') throw Error(task.status);
  const result = solvePreparedPointPlane(task, { rules: [] });
  if (result.status !== 'not-found') throw Error(result.status);
  expect(result.reason).toBe('closure-exhausted');
  expect(result.planDiagnostics.map((attempt) => attempt.planId)).toEqual([task.ordinary.owner]);
  expect(result.planDiagnostics.every((attempt) => attempt.outcome === 'not-found' && Object.keys(attempt.applications).length === 0)).toBe(
    true,
  );
});

it('keeps an independent volume proof available when a competing foot construction is absent', () => {
  const request = input(),
    prepared = preparePointPlane(request),
    rules = POINT_PLANE_RULES.filter((rule) => rule.id !== 'construction.foot-line');
  if (prepared.status !== 'ready') throw Error(prepared.status);
  const result = solvePreparedPointPlane(prepared, { rules });
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.checkedProof.applications.some((app) => app.rule === 'distance.from-volume')).toBe(true);
  expect(result.checkedProof.applications.some((app) => app.rule === 'construction.foot-line')).toBe(false);
  const point = request.slots.point[0].position,
    plane = planeFromPoints(...(request.slots.plane.map((entry) => entry.position) as Parameters<typeof planeFromPoints>))!,
    independent = radDiv(radSquare(vDot(plane.normal, vSub(point, plane.point))), vDot(plane.normal, plane.normal))!;
  expect(radEq(result.squared, independent)).toBe(true);
  expect(
    replay(result.snapshot, result.proof, result.applications, rules, undefined, FIGURE_AUTHORITY, {
      context: result.checkedProof.context,
      goalPolicy: pointPlaneMethodPolicy(
        result.snapshot,
        { point: request.slots.point[0].id, plane: prepared.question.plane },
        result.argumentPlan,
      ),
    }).ok,
  ).toBe(true);
});
