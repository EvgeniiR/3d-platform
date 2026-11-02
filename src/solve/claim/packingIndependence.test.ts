/** The paragraphs of a proof depend on its mathematics, never on how a line or a plane of the question was written (D-101). */
import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';

const planes = [
  ['M', 'D', 'D1'],
  ['M', 'D1', 'D'],
  ['D', 'M', 'D1'],
  ['D', 'D1', 'M'],
  ['D1', 'M', 'D'],
  ['D1', 'D', 'M'],
] as const;

/** The paragraphs as multisets of the theorems they hold; application ids and titles carry the spelling. */
function paragraphs(line: readonly [string, string], plane: readonly [string, string, string]) {
  const scene = templateScene('cube', { a: '6' });
  scene.points.push(
    { id: 'K', name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'B1' } },
    { id: 'N', name: 'N', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'A1' } },
    { id: 'M', name: 'M', role: 'aux', def: { kind: 'ratio', a: 'B', b: 'C', m: '1', n: '2' } },
  );
  const input = assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: [...line], plane: [...plane] } });
  const outcome = solve('angle-line-plane', { ...input, method: 'synthetic' });
  if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof') throw Error(outcome.ok ? 'no proof' : outcome.error);
  const { proof, semanticExplanation } = outcome.diagnostics;
  if (!semanticExplanation) throw Error('no semantic explanation');
  const rule = new Map(proof.applications.map((app) => [app.id, app.rule]));
  return semanticExplanation.nodes
    .map((node) =>
      node.owners
        .map((owner) => rule.get(owner))
        .sort()
        .join(' '),
    )
    .sort();
}

it('packs the same paragraphs for every spelling of a line and of the points of a plane', () => {
  const reference = paragraphs(['K', 'N'], planes[0]);
  for (const line of [
    ['K', 'N'],
    ['N', 'K'],
  ] as const)
    for (const plane of planes) expect(paragraphs(line, plane), `${line.join('')} with ${plane.join('')}`).toEqual(reference);
});
