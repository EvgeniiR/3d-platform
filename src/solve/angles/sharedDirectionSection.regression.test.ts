import { expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';

it.each<{
  name: string;
  givens: Record<string, string>;
  slots: Record<string, string[]>;
  midpoints?: Record<string, [string, string]>;
  expected: string;
}>([
  {
    name: 'height',
    givens: { h: '4' },
    slots: { plane1: ['S', 'A', 'B'], plane2: ['S', 'C', 'D'] },
    expected: '49/625',
  },
  {
    name: 'lateral edge and reversed plane order',
    givens: { heightMode: 'lateral-edge', lateralEdge: '√22' },
    slots: { plane1: ['C', 'D', 'S'], plane2: ['B', 'S', 'A'] },
    expected: '25/169',
  },
  {
    name: 'one face through an authored midpoint',
    givens: { h: '4' },
    slots: { plane1: ['S', 'A', 'M'], plane2: ['S', 'C', 'D'] },
    midpoints: { M: ['A', 'B'] },
    expected: '49/625',
  },
  {
    name: 'both faces through authored midpoints',
    givens: { heightMode: 'lateral-edge', lateralEdge: '√22' },
    slots: { plane1: ['N', 'C', 'S'], plane2: ['B', 'S', 'M'] },
    midpoints: { M: ['A', 'B'], N: ['C', 'D'] },
    expected: '25/169',
  },
])('measures opposing face planes in a checked normal section ($name)', ({ givens, slots, midpoints, expected }) => {
  const scene = templateScene('pyramid', { n: '4', a: '6', origin: 'center', ...givens });
  for (const [id, [a, b]] of Object.entries(midpoints ?? {}))
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'midpoint', a, b } });
  const result = solve('angle-planes', {
    ...assembleSolveInput({ scene, taskKind: 'angle-planes', slots }),
    method: 'synthetic',
  });
  if (!result.ok) throw Error(result.error);
  const evidence = result.diagnostics;
  if (evidence?.kind !== 'semantic-proof') throw Error('Expected a checked plane-angle proof');
  const { proof } = evidence;
  const terminal = proof.applications.find(({ id }) => id === proof.root.app);
  const conclusion = terminal?.outputs[proof.root.output];
  if (conclusion?.kind !== 'angle') throw Error('Expected an exact angle');
  // In the normal section the acute cosine is |h² − (a/2)²| / (h² + (a/2)²).
  expect(radEq(conclusion.value.cosSquared, parseExact(expected))).toBe(true);
  expect(conclusion.value.cosSign).toBe(1);
  expect(proof.applications.map(({ rule }) => rule)).toEqual(expect.arrayContaining(['construction.translation', 'angle.planes']));
  expect(evidence.derivation?.gaps).toEqual([]);
});

it.each([
  { plane1: ['A', 'B', 'D1'], plane2: ['A', 'F', 'C1'], expected: '121/196' },
  { plane1: ['A', 'C', 'D1'], plane2: ['A', 'E', 'B1'], expected: '1/676' },
  { plane1: ['A', 'E', 'F1'], plane2: ['A', 'B1', 'F1'], expected: '49/400' },
])('preserves the checked angle of $plane1 and $plane2 in a hexagonal prism', ({ plane1, plane2, expected }) => {
  const scene = templateScene('prism', { n: '6', a: '2', h: '3', origin: 'vertex' });
  const result = solve('angle-planes', {
    ...assembleSolveInput({ scene, taskKind: 'angle-planes', slots: { plane1, plane2 } }),
    method: 'synthetic',
  });
  if (!result.ok) throw Error(result.error);
  if (result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked plane-angle proof');
  const { proof } = result.diagnostics;
  const root = proof.applications.find(({ id }) => id === proof.root.app)?.outputs[proof.root.output];
  if (root?.kind !== 'angle') throw Error('Expected an exact angle');
  expect(root.value.cosSquared).toEqual(parseExact(expected));
});
