/** A line is the same line whichever endpoint is written first: the proof is one, the statement keeps the teacher's spelling. */
import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';

function solved(line: readonly [string, string]) {
  const scene = templateScene('cube', { a: '6' });
  scene.points.push(
    { id: 'K', name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'B1' } },
    { id: 'N', name: 'N', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'A1' } },
    { id: 'M', name: 'M', role: 'aux', def: { kind: 'ratio', a: 'B', b: 'C', m: '1', n: '2' } },
  );
  const input = assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: [...line], plane: ['M', 'D', 'D1'] } });
  const outcome = solve('angle-line-plane', { ...input, method: 'synthetic' });
  if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof') throw Error(outcome.ok ? 'no proof' : outcome.error);
  return {
    rules: outcome.diagnostics.proof.applications.map((app) => app.rule).sort(),
    question: outcome.solution.question,
    answer: outcome.solution.answerTex,
  };
}

it('selects one proof for both directions of the line of an angle with a plane and prints the written one', () => {
  const forward = solved(['K', 'N']);
  const backward = solved(['N', 'K']);
  expect(backward.rules).toEqual(forward.rules);
  expect(backward.answer).toBe(forward.answer);
  expect(forward.question).toContain('прямой KN');
  expect(backward.question).toContain('прямой NK');
});
