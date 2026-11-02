import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';

// A teacher who recomputes must see the same argument: a retained session may be faster, never different.
function argument() {
  const scene = templateScene('cube', { a: '7' });
  scene.points.push(
    { id: 'K', name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'B1' } },
    { id: 'N', name: 'N', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'A1' } },
    { id: 'M', name: 'M', role: 'aux', def: { kind: 'ratio', a: 'B', b: 'C', m: '1', n: '2' } },
  );
  const input = assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: ['K', 'N'], plane: ['M', 'D', 'D1'] } });
  const outcome = solve('angle-line-plane', { ...input, method: 'synthetic' });
  if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a semantic proof');
  return {
    answer: outcome.solution.answerTex,
    titles: outcome.solution.steps.map((step) => step.title),
    rules: outcome.diagnostics.proof.applications.map((application) => application.rule).sort(),
  };
}

it('selects the same proof when the same input is solved cold and again with its sessions retained', () => {
  const cold = argument();
  for (let again = 0; again < 3; again++) expect(argument(), `solve ${again + 2}`).toEqual(cold);
});
