/** A plane through a point parallel to a plane: its trace on a carrier through the point is the parallel to the reference plane's trace there. */
import { describe, expect, it } from 'vitest';
import { addPoint } from '../model/sceneObjects';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { solve } from './solvers';

function cube(template: 'cube' | 'box', e: string, k: string) {
  let scene = templateScene(template, template === 'cube' ? { a: '4' } : { a: '4', b: '3', c: '5' });
  scene = addPoint(scene, { name: 'E', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: e } }).scene;
  scene = addPoint(scene, { name: 'K', role: 'aux', def: { kind: 'on-line', a: 'D', b: 'D1', t: k } }).scene;
  return assembleSolveInput({
    scene,
    taskKind: 'segment-plane-ratio',
    slots: { plane: { refs: ['D1', 'C', 'E', 'K'], form: 'parallel-plane' }, from: ['D'], to: ['B1'] },
  });
}
function prism(m: string) {
  const scene = addPoint(templateScene('prism', { n: '3', a: '6', h: '6', origin: 'vertex' }), {
    name: 'M',
    role: 'aux',
    def: { kind: 'on-line', a: 'A', b: 'A1', t: m },
  }).scene;
  return assembleSolveInput({
    scene,
    taskKind: 'segment-plane-ratio',
    slots: { plane: { refs: ['A1', 'B', 'C', 'M'], form: 'parallel-plane' }, from: ['A'], to: ['C1'] },
  });
}
const cases = [
  ...(
    [
      ['1/2', '1/2'],
      ['1/3', '1/2'],
      ['2/3', '1/2'],
      ['1/2', '1/3'],
      ['1/4', '3/4'],
    ] as const
  ).map(([e, k]) => ({ label: `cube, E at ${e}, K at ${k}`, input: cube('cube', e, k), crossed: true })),
  { label: 'box, E at 1/3, K at 1/4', input: cube('box', '1/3', '1/4'), crossed: true },
  ...['1/2', '1/3', '2/3', '3/4'].map((m) => ({ label: `prism, M at ${m}`, input: prism(m), crossed: false })),
];

describe('a segment cut by a plane given through a point parallel to a plane', () => {
  it.each(cases)('states the coordinate ratio with a school argument: $label', ({ input, crossed }) => {
    const school = solve('segment-plane-ratio', { ...input, method: 'synthetic' });
    const exact = solve('segment-plane-ratio', { ...input, method: 'coordinate' });
    if (!school.ok) throw Error(school.error);
    if (!exact.ok) throw Error(exact.error);
    expect(school.solution.answerTex).toBe(exact.solution.answerTex);
    expect(school.solution.argument).toBe('school');
    expect(school.diagnostics?.kind).toBe('semantic-proof');
    expect(school.solution.steps.length).toBeLessThanOrEqual(8);
    // A reference trace that is not a side of the reference triangle reaches the carrier by the theorem on parallel planes.
    const rules = school.diagnostics?.kind === 'semantic-proof' ? school.diagnostics.proof.applications.map((app) => app.rule) : [];
    expect(rules.includes('section.plane-direction-transfer')).toBe(crossed);
  });
});
