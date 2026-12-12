import { describe, expect, it } from 'vitest';
import { radEq, radFromInt } from '../math/rad';
import { addPoint } from '../model/sceneObjects';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import { solve } from './solvers';

function input(kind: 'segment-plane-ratio' | 'section') {
  let scene = templateScene('tetrahedron', { a: '10' });
  scene = addPoint(scene, { name: 'U', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'D', t: '2/3' } }).scene;
  scene = addPoint(scene, { name: 'V', role: 'aux', def: { kind: 'on-line', a: 'C', b: 'D', t: '2/5' } }).scene;
  return {
    ...assembleSolveInput({
      scene,
      taskKind: kind,
      slots: {
        plane: { form: 'parallel-lines', refs: ['V', 'B', 'U', 'C', 'A'] },
        ...(kind === 'segment-plane-ratio' ? { from: ['B'], to: ['C'] } : {}),
      },
    }),
    method: 'traces' as const,
  };
}

function checked(kind: 'segment-plane-ratio' | 'section') {
  const result = solve(kind, input(kind));
  if (!result.ok) throw Error(result.error);
  if (result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a replayed trace');
  const { proof, blocks, names, derivation } = result.diagnostics;
  expect(derivation?.gaps).toEqual([]);
  const { steps } = result.solution;
  const stageRules = steps.map(({ id, title }) => [
    title,
    proof.applications.filter(({ id: app }) => blocks[id]?.includes(app)).map(({ rule }) => rule),
  ]);
  const cuts = steps.slice(0, 3).map(({ id }) => {
    const apps = proof.applications.filter((app) => blocks[id]?.includes(app.id));
    const draw = apps.find(({ binding }) => binding.kind === 'construction.parallel-intersection')?.binding;
    if (draw?.kind !== 'construction.parallel-intersection') throw Error('Expected a drawn trace in its own placement card');
    expect(
      apps.some(({ binding }) => binding.kind === 'section.thales' && binding.second[1] === draw.point),
      JSON.stringify(stageRules),
    ).toBe(true);
    expect(
      apps.some(({ binding }) => binding.kind === 'section.parallel-membership' && binding.point === draw.point),
      JSON.stringify(stageRules),
    ).toBe(true);
    return draw;
  });
  expect(cuts.map(({ carrier }) => [...carrier].sort().join(''))).toEqual(['AD', 'AB', 'BC']);
  expect(cuts.map(({ through }) => through)).toEqual(['V', cuts[0].point, cuts[1].point]);
  return { solution: result.solution, proof, blocks, names, cuts };
}

describe('serial native face traces with an authored reference chord', () => {
  it('introduces and places the corners in walk order before giving the requested ratio', () => {
    const { solution, names, cuts } = checked('segment-plane-ratio');
    expect(solution.steps).toHaveLength(4);
    expect(cuts.slice(0, 2).map(({ point }) => names?.[point])).toEqual(['P1', 'P2']);
    expect(solution.answerTex).toContain('2:3');
    expect(solution.steps[1].lines.join(' ')).toContain('\\dfrac{2}{5}:\\dfrac{2}{3}=\\dfrac{3}{5}');
  });

  it('closes the section before measuring the altitude and area', () => {
    const { solution, proof, blocks } = checked('section');
    const boundary = proof.applications.find(({ binding }) => binding.kind === 'section.boundary');
    const altitude = proof.applications.find(({ binding }) => binding.kind === 'metric.isosceles-trapezoid-altitude');
    const stage = (app: typeof boundary) => solution.steps.findIndex(({ id }) => app && blocks[id]?.includes(app.id));
    expect(stage(boundary)).toBe(3);
    const heightStep = stage(altitude);
    expect(heightStep).toBeGreaterThan(3);
    expect(solution.steps[heightStep]?.lines.some((line) => line.endsWith('=3\\sqrt{3}'))).toBe(true);
    const area = proof.applications.find(({ id }) => id === proof.root.app)?.outputs[proof.root.output];
    expect(area?.kind === 'section-area-sq' && radEq(area.value, radFromInt(675))).toBe(true);
  });
});
