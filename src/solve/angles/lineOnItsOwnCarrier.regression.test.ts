import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';

// The angle between a line and a plane, where the line is the segment from its point in the plane to the far point:
// the incremental producer must state the same endpoint memberships as the theorem's own hypotheses, or every
// proposed row fails the independent check and the search refuses a question it can answer.
function answer(method: 'synthetic' | 'coordinate', ratio: string, plane: [string, string, string]) {
  const scene = templateScene('box', { a: '3', b: '4', c: '12' });
  scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'B1', t: ratio } });
  const input = assembleSolveInput({ scene, slots: { line: ['A', 'M'], plane } });
  const outcome = solve('angle-line-plane', { ...input, method });
  if (!outcome.ok) return null;
  return outcome.solution.answerTex;
}

it.each(['1/4', '1/3', '1/2', '2/3', '3/4'])(
  'proves the angle of AM with the lateral face and the base for M at %s of BB1 as the coordinate method answers it',
  (ratio) => {
    for (const plane of [
      ['B', 'C', 'C1'],
      ['A', 'B', 'C'],
    ] as [string, string, string][]) {
      const synthetic = answer('synthetic', ratio, plane);
      expect(synthetic, `${ratio} ${plane}`).not.toBeNull();
      expect(synthetic).toBe(answer('coordinate', ratio, plane));
    }
  },
);

// The angle between two lines needs no premise for a carrier that is the segment itself; the producer shared with the
// line-plane theorems must not state the memberships there, or the face-diagonal problem is refused.
it('proves the angle between two face diagonals of a box as the coordinate method answers it', () => {
  const input = assembleSolveInput({
    scene: templateScene('box', { a: '3', b: '4', c: '12' }),
    slots: { l1: ['A', 'B1'], l2: ['B', 'C1'] },
  });
  const synthetic = solve('angle-lines', { ...input, method: 'synthetic' });
  expect(synthetic.ok).toBe(true);
  const coordinate = solve('angle-lines', { ...input, method: 'coordinate' });
  expect(synthetic.ok && coordinate.ok && synthetic.solution.answerTex).toBe(coordinate.ok ? coordinate.solution.answerTex : null);
});
