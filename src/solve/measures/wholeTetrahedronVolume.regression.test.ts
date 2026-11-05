import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';

const permutations = <T>(items: readonly T[]): T[][] =>
  items.length < 2
    ? [[...items]]
    : items.flatMap((item, at) => permutations([...items.slice(0, at), ...items.slice(at + 1)]).map((rest) => [item, ...rest]));
const answer = (scene: ReturnType<typeof templateScene>, tetra: string[], method: 'synthetic' | 'coordinate') => {
  const result = solve('tetrahedron-volume', {
    ...assembleSolveInput({ scene, taskKind: 'tetrahedron-volume', slots: { tetra } }),
    method,
    chapter: 'polyhedra',
  });
  expect(result.ok, `${method} ${tetra.join('')}`).toBe(true);
  if (!result.ok) throw Error(result.error);
  return result.solution;
};

describe('the volume of the whole figure as a tetrahedron', () => {
  it('answers a regular tetrahedron in six vertex orders through its solid-volume argument, equal to the coordinate answer', () => {
    for (const a of ['6', '5/2', 'sqrt(2)']) {
      const scene = templateScene('tetrahedron', { a });
      const reference = answer(scene, ['A', 'B', 'C', 'D'], 'coordinate').answerTex;
      for (const order of ['ABCD', 'DCBA', 'BACD', 'CDAB', 'ADBC', 'BDCA']) {
        const tetra = [...order];
        const solution = answer(scene, tetra, 'synthetic');
        expect(solution.answerTex, `${a} ${tetra.join('')}`).toBe(reference);
        // Five cards: the midpoint of an edge of the base and the centroid on its median each take a card. The proof without a
        // construction takes four cards but costs 27 (30 operations, 6 computations) against 19 (11 operations, 4).
        expect(solution.steps.length, `${a} ${tetra.join('')}`).toBeLessThanOrEqual(5);
      }
    }
  }, 240_000);
  it('answers the whole regular triangular pyramid as the tetrahedron SABC in every base order', () => {
    for (const [a, h] of [
      ['6', '4'],
      ['5/2', '3'],
      ['sqrt(3)', '7/3'],
    ])
      for (const base of permutations(['A', 'B', 'C'])) {
        const scene = templateScene('pyramid', { n: '3', a, h });
        const tetra = ['S', ...base];
        const solution = answer(scene, tetra, 'synthetic');
        expect(solution.answerTex, `${a} ${h} ${tetra.join('')}`).toBe(answer(scene, ['S', 'A', 'B', 'C'], 'coordinate').answerTex);
        expect(solution.steps.length, `${a} ${h} ${tetra.join('')}`).toBeLessThanOrEqual(4);
      }
  });
});
