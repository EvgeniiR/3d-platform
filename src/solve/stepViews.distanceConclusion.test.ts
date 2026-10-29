import { expect, it } from 'vitest';
import { radIsZero } from '../math/rad';
import { v3int, vCross, vDot, vEq, vIsZero, vSub, type V3 } from '../math/vec3';
import { withStepViews } from './stepViews';
import type { Pt, Solution, StepView } from './types';

const point = (id: string, position: V3): Pt => ({ id, name: id, position });
const requested = point('P', v3int(3, 4, 5));
const carriers = [
  [v3int(0, 0, 0), v3int(4, 0, 0), v3int(0, 4, 0)],
  [v3int(0, 0, 0), v3int(0, 4, 0), v3int(0, 0, 4)],
  [v3int(0, 0, 0), v3int(4, 0, 4), v3int(0, 4, 4)],
];

function solution(plane: readonly Pt[], explicit?: StepView): Solution {
  return {
    method: 'synthetic',
    question: 'Distance from P to plane ABC',
    steps: [
      {
        id: 'conclusion',
        title: 'Equal distances to the plane',
        note: 'The established distance is transferred to P.',
        lines: ['d(P,(ABC))=d(Q,(ABC))'],
        // A transfer can show the requested plane without drawing its new perpendicular.
        cues: [{ kind: 'polygon', points: plane.map((entry) => entry.position), color: 'result' }],
        ...(explicit ? { view: explicit } : {}),
      },
    ],
    answerTex: 'd=1',
    cues: [],
    warnings: [],
  };
}

it.each(carriers)('reads a transferred final distance from its visible requested plane %#', (...positions) => {
  const plane = positions.map((position, index) => point('ABC'[index], position)),
    original = solution(plane),
    result = withStepViews('distance-point-plane', { point: [requested], plane }, {}, original),
    final = result.steps[0],
    normal = vCross(vSub(plane[1].position, plane[0].position), vSub(plane[2].position, plane[0].position));
  expect(final.cues).toBe(original.steps[0].cues);
  expect(final.cues.some((cue) => cue.kind === 'polygon' && cue.points.every((entry, index) => vEq(entry, plane[index].position)))).toBe(
    true,
  );
  expect(final.view).toBeDefined();
  expect(vIsZero(final.view!.direction)).toBe(false);
  expect(radIsZero(vDot(final.view!.direction, normal))).toBe(true);
  const aim = final.view!.aim!;
  expect(radIsZero(vDot(vSub(aim, plane[0].position), normal))).toBe(true);
  expect(vIsZero(vCross(vSub(requested.position, aim), normal))).toBe(true);
});

it('preserves an explicitly supplied concluding view', () => {
  const plane = carriers[0].map((position, index) => point('ABC'[index], position)),
    explicit: StepView = { direction: v3int(1, 0, 0), along: 'the established section', trueShape: false },
    original = solution(plane, explicit);
  expect(withStepViews('distance-point-plane', { point: [requested], plane }, {}, original).steps[0].view).toBe(explicit);
});
