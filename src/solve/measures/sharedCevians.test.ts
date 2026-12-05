import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact } from '../../math/parse';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { templateScene } from '../../test/scenes';
import { areaIsosceles } from '../rules/triangleArea';
import { metricEquilateralCevians } from '../rules/equilateralCevians';
import { solveMeasure } from './solve';

afterEach(() => setAppLocale('ru'));

function tetrahedronWithCut(share: string) {
  let scene = templateScene('tetrahedron', { a: '6' });
  const cut = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: share } });
  scene = cut.scene;
  const midpoint = addPoint(scene, { name: 'N', role: 'aux', def: { kind: 'midpoint', a: 'C', b: 'D' } });
  return { scene: midpoint.scene, cut: cut.id, midpoint: midpoint.id };
}

it.each([
  ['1/5', '531/25'],
  ['1/3', '19'],
  ['4/5', '531/25'],
] as const)('measures the isosceles altitude after one shared cevian computation at share %s', (share, squared) => {
  setAppLocale('en');
  const { scene, cut, midpoint } = tetrahedronWithCut(share);
  const result = solveMeasure('segment-length', {
    ...assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: [cut, midpoint] } }),
    method: 'synthetic',
  });
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.value.squared).toEqual(parseExact(squared));
  const rule = result.proof.applications.find(({ rule }) => rule === metricEquilateralCevians.id);
  expect(rule).toBeDefined();
  if (!rule) throw Error('Missing checked corresponding cevians');
  expect(result.proof.applications.at(-1)?.rule).toBe('metric.isosceles-altitude');
  expect(result.solution.steps.flatMap(({ lines }) => lines).filter((line) => line.includes('\\cos 60^\\circ'))).toHaveLength(1);
  expect(result.solution.steps.some(({ note }) => note?.includes('congruent by side–angle–side'))).toBe(true);
  const facts = rule.premises.map(({ app, output }) => result.store[app].outputs[output]);
  for (const omitted of facts)
    expect(
      metricEquilateralCevians.check(
        result.snapshot,
        rule.binding,
        facts.filter((fact) => fact !== omitted),
      ),
    ).toBeNull();
});

it('uses the checked isosceles height to find the triangle area and displays both legs', () => {
  const { scene, cut } = tetrahedronWithCut('1/3');
  const result = solveMeasure('triangle-area', {
    ...assembleSolveInput({ scene, taskKind: 'triangle-area', slots: { tri: ['C', cut, 'D'] } }),
    method: 'synthetic',
  });
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.value.squared).toEqual(parseExact('171'));
  const rule = result.proof.applications.at(-1)!;
  expect(rule.rule).toBe(areaIsosceles.id);
  expect(result.solution.steps.flatMap(({ lines }) => lines)).toContainEqual(expect.stringContaining('h^2='));
  const labels = result.solution.steps.at(-1)?.cues.flatMap((cue) => (cue.kind === 'segment' ? [cue.label ?? ''] : []));
  expect(labels).toContainEqual(expect.stringMatching(/^(?:CM|MC)(?: = |$)/));
  expect(labels).toContainEqual(expect.stringMatching(/^(?:DM|MD)(?: = |$)/));
  expect(labels).toContain('h');
  const facts = rule.premises.map(({ app, output }) => result.store[app].outputs[output]);
  expect(areaIsosceles.check(result.snapshot, rule.binding, facts.slice(0, 2))).toBeNull();
});
