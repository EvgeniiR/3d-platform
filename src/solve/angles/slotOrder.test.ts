import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';

// A question is the same question however its slots are written (D-101): the points of a plane and the ends of a line may
// be listed in any order, and the geometric method must find the same argument for each spelling.
const orders: readonly (readonly [string, string, string])[] = [
  ['M', 'D', 'D1'],
  ['M', 'D1', 'D'],
  ['D', 'M', 'D1'],
  ['D', 'D1', 'M'],
  ['D1', 'M', 'D'],
  ['D1', 'D', 'M'],
];

function argument(line: readonly [string, string], plane: readonly [string, string, string]) {
  const scene = templateScene('cube', { a: '6' });
  scene.points.push(
    { id: 'K', name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'B1' } },
    { id: 'N', name: 'N', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'A1' } },
    { id: 'M', name: 'M', role: 'aux', def: { kind: 'ratio', a: 'B', b: 'C', m: '1', n: '2' } },
  );
  const input = assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: [...line], plane: [...plane] } });
  const outcome = solve('angle-line-plane', { ...input, method: 'synthetic' });
  if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof') return { error: outcome.ok ? 'no proof' : outcome.error };
  return {
    answer: outcome.solution.answerTex,
    steps: outcome.solution.steps.length,
    rules: outcome.diagnostics.proof.applications.map((application) => application.rule).sort(),
  };
}

describe('slot order of an angle between a line and a plane', () => {
  it('finds one argument for every order of the plane points and both directions of the line', () => {
    const reference = argument(['K', 'N'], orders[0]);
    expect(reference).not.toHaveProperty('error');
    for (const line of [
      ['K', 'N'],
      ['N', 'K'],
    ] as const)
      for (const plane of orders) expect(argument(line, plane), `${line.join('')} with ${plane.join('')}`).toEqual(reference);
  });
});
