/** A plane through a point parallel to a plane: its trace on a carrier through the point is the parallel to the reference plane's trace there. */
import { describe, expect, it } from 'vitest';
import { addPoint } from '../model/sceneObjects';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import type { RouteCode } from './routes';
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

function cutAcrossParallelSides(template: 'cube' | 'box', k: string, l: string, m: string) {
  let scene = templateScene(template, template === 'cube' ? { a: '4' } : { a: '4', b: '3', c: '5' });
  for (const [name, a, b, t] of [
    ['U', 'A', 'D', k],
    ['V', 'C', 'C1', l],
    ['W', 'A', 'A1', m],
  ]) {
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', a, b, t } }).scene;
  }
  return assembleSolveInput({
    scene,
    taskKind: 'segment-plane-ratio',
    slots: { plane: { refs: ['C1', 'B', 'V', 'U'], form: 'parallel-plane' }, from: ['C'], to: ['W'] },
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

  it.each([
    ['synthetic', 'cube', '1/2', '4:3'],
    ['traces', 'cube', '1/2', '4:3'],
    ['traces', 'box', '1/3', '1:2'],
  ] as const)('reuses the base intercept before transferring the reference trace in %s on a %s', (method, template, share, answer) => {
    const source = cube(template, '1/2', share);
    const slots = template === 'box' ? { ...source.slots, from: source.slots.to, to: source.slots.from } : source.slots;
    const result = solve('segment-plane-ratio', { ...source, method, slots });
    if (!result.ok) throw Error(`${result.error} (${result.search?.reason})`);
    if (result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected checked similarity in the base');
    const { proof, derivation } = result.diagnostics;
    const intersection = proof.applications.find(({ binding }) => {
      if (binding.kind !== 'construction.line-intersection') return false;
      const lines = [binding.first, binding.second];
      return (
        lines.some((line) => line.includes('C') && line.includes('E')) && lines.some((line) => line.includes('D') && line.includes('B'))
      );
    });
    if (intersection?.binding.kind !== 'construction.line-intersection') throw Error('Missing the original intersection of CE and BD');
    const point = intersection.binding.point;
    expect(
      proof.applications.some(
        ({ binding }) => binding.kind === 'section.triangle-scale' && binding.first[0] === point && binding.second[0] === point,
      ),
    ).toBe(true);
    expect(proof.applications.some(({ binding }) => binding.kind === 'section.plane-direction-transfer')).toBe(true);
    expect(proof.applications.flatMap(({ introduces }) => introduces)).toHaveLength(3);
    expect(derivation?.gaps).toEqual([]);
    expect(result.solution.method).toBe(method);
    expect(result.solution.answerTex.endsWith(`= ${answer}`)).toBe(true);
  });

  it.each([
    ['cube', '3/5', '2/3', '1/2'],
    ['box', '1/3', '4/5', '2/3'],
    ['box', '2/3', '1/2', '3/4'],
  ] as const)('uses the opposite side of a carrier in a %s with shares %s, %s and %s', (template, k, l, m) => {
    const input = cutAcrossParallelSides(template, k, l, m);
    const exact = solve('segment-plane-ratio', { ...input, method: 'coordinate' });
    if (!exact.ok) throw Error(exact.error);
    for (const method of ['synthetic', 'traces'] as const) {
      const school = solve('segment-plane-ratio', { ...input, method });
      if (!school.ok) throw Error(school.error);
      expect(school.solution.answerTex).toBe(exact.solution.answerTex);
      expect(school.solution.argument).toBe('school');
      if (school.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a replayed proof on the auxiliary plane');
      expect(
        school.diagnostics.proof.applications.some(
          ({ binding }) =>
            binding.kind === 'construction.parallel-intersection' &&
            binding.through === 'C1' &&
            ['A', 'A1'].every((endpoint) => binding.carrier.includes(endpoint)),
        ),
      ).toBe(true);
      const route: RouteCode = { kind: 'traces', sections: [['A', 'C', 'C1', 'A1']] };
      const onCarrier = solve('segment-plane-ratio', { ...input, method, route });
      if (!onCarrier.ok) throw Error(onCarrier.error);
      expect(onCarrier.solution.answerTex).toBe(exact.solution.answerTex);
    }
  });
});
