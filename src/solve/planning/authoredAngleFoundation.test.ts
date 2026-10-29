import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';
import { prepareAngle } from '../angles/prepare';
import { createFigureSnapshot } from '../rules/figureSources';
import { inspectMetricGoalCapability } from './structure/metricGoalCapabilities';

it('composes admitted authored carriers with a demanded checked projection', () => {
  const scene = templateScene('cube', { a: '4' });
  for (const [id, a, b] of [
    ['M', 'A', 'A1'],
    ['N', 'B', 'B1'],
    ['K', 'B', 'C'],
  ])
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'midpoint', a, b } });
  const source = createFigureSnapshot(scene, ['M', 'N', 'K', 'D', 'D1'], {}, {})!;
  const domain = inspectMetricGoalCapability(source);
  expect(domain.capability?.divisions).toHaveLength(3);
  expect(domain.capability?.carrierGroups).toHaveLength(3);
  expect(domain.generation.capHit).toBe(false);
  const original = assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: ['M', 'N'], plane: ['K', 'D', 'D1'] } });
  const prepared = prepareAngle('angle-line-plane', { ...original, method: 'synthetic' });
  expect(Object.values(source.points).every(({ origin }) => origin === 'given')).toBe(true);
  expect(prepared.status).toBe('ready');
  if (prepared.status !== 'ready') throw Error(prepared.status);
  expect(prepared.generation?.filter(({ id, capHit }) => id === 'metric-definition-domain' && capHit)).toEqual([]);
  const synthetic = solve('angle-line-plane', { ...original, method: 'synthetic' });
  expect(synthetic.ok).toBe(true);
  if (!synthetic.ok) throw Error(synthetic.error);
  if (synthetic.diagnostics?.kind !== 'semantic-proof') throw Error('Missing original checked argument');
  expect(synthetic.diagnostics.proof.applications.some(({ rule }) => rule === 'construction.foot-line')).toBe(true);
  const coordinate = solve('angle-line-plane', { ...original, method: 'coordinate' });
  expect(coordinate.ok).toBe(true);
  if (!coordinate.ok) throw Error(coordinate.error);
  expect(coordinate.solution.answerTex).toContain('\\operatorname{arctg}\\left(\\dfrac{1}{2}\\right)');
  expect(synthetic.solution.answerTex).toBe(coordinate.solution.answerTex);
  const nativeCarrier = solve('angle-line-plane', {
    ...assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: ['D', 'C'], plane: ['K', 'D', 'D1'] } }),
    method: 'synthetic',
  });
  expect(nativeCarrier.ok).toBe(true);
  if (!nativeCarrier.ok) throw Error(nativeCarrier.error);
  expect(nativeCarrier.solution.answerTex).toBe(coordinate.solution.answerTex);
});
