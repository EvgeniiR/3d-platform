import { expect, it } from 'vitest';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { solve } from '../solvers';
import { publishedResult } from './derivationContract.testSupport';
import { equalIsoscelesAltitudes } from './equalIsoscelesAltitudes';

it('keeps separate heights when two isosceles faces on one edge have different lateral sides', () => {
  const scene = templateScene('general-tetrahedron', {
    baseMode: 'six-edges',
    a: '6',
    b: '5',
    c: '5',
    d: 'sqrt(34)',
    e: 'sqrt(34)',
    f: 'sqrt(17)',
  });
  const taskKind = 'dihedral-edge';
  const input = assembleSolveInput({ scene, taskKind, slots: { edge: ['A', 'B'], p1: ['C'], p2: ['D'] } });
  const { diagnostics, solution } = publishedResult(
    'dihedral angle between unequal isosceles faces',
    solve(taskKind, { ...input, method: 'synthetic' }),
  );
  const heights =
    diagnostics.semanticExplanation?.nodes
      .flatMap((node) => node.inferences)
      .filter((inference) => inference.rule === 'metric.isosceles-altitude') ?? [];
  expect(heights).toHaveLength(2);
  expect(equalIsoscelesAltitudes(heights[0], heights[1])).toBe(false);
  expect(equalIsoscelesAltitudes(heights[1], heights[0])).toBe(false);
  const lines = solution.steps.flatMap((step) => step.lines).join('\n');
  expect(lines).toContain('CH=4');
  expect(lines).toContain('DH=5');
});
