import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { retainedOrdinaryWitness, publishOrdinaryWitness } from './ordinaryWitness.testSupport';
import { preparePointLine } from '../pointLine/prepare';
import { solvePreparedPointLine } from '../pointLine/solve';
import { POINT_LINE_RULES } from '../pointLine/registry';
import { preparePointPlane } from '../pointPlane/prepare';
import { solvePreparedPointPlane } from '../pointPlane/solve';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { prepareSkew } from '../skew/prepare';
import { solvePreparedSkew } from '../skew/solve';
import { SKEW_RULES } from '../skew/registry';

it('retains a point-line construction across checked search slices and publishes through its actual general path', () => {
  const input = {
    ...assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots: { point: ['A'], line: ['B', 'D'] } }),
    method: 'synthetic' as const,
  };
  const task = preparePointLine(input);
  if (task.status !== 'ready') throw Error(task.status);
  const witness = retainedOrdinaryWitness(task.ordinary, POINT_LINE_RULES, (proof) =>
    proof.applications.some(({ rule }) => rule === 'construction.foot-line'),
  );
  const result = publishOrdinaryWitness(task.ordinary, witness, () => solvePreparedPointLine(task, { rules: POINT_LINE_RULES }));
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.squared).toEqual(parseExact('8'));
  expect(result.proof.applications.some(({ rule }) => rule === 'construction.foot-line')).toBe(true);
  expect(result.derivation.gaps).toEqual([]);
});

it('keeps native point-plane ownership across independent retained search slices', () => {
  const input = {
    ...assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots: { point: ['C1'], plane: ['A', 'B', 'C'] } }),
    method: 'synthetic' as const,
  };
  const task = preparePointPlane(input);
  if (task.status !== 'ready') throw Error(task.status);
  const witness = retainedOrdinaryWitness(task.ordinary, POINT_PLANE_RULES);
  const result = publishOrdinaryWitness(task.ordinary, witness, () => solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES }));
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.squared).toEqual(parseExact('16'));
  expect(result.derivation.gaps).toEqual([]);
});

it('retains a skew endpoint foot across search slices without a family-specific proposal', () => {
  const input = {
    ...assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots: { l1: ['A', 'A1'], l2: ['B', 'D'] } }),
    method: 'synthetic' as const,
  };
  const task = prepareSkew(input);
  if (task.status !== 'ready') throw Error(task.status);
  const rules = SKEW_RULES.filter(({ id }) => id !== 'distance.lines-volume');
  const witness = retainedOrdinaryWitness(task.ordinary, rules, (proof) =>
    proof.applications.some(({ rule }) => rule === 'construction.foot-line'),
  );
  const result = publishOrdinaryWitness(task.ordinary, witness, () => solvePreparedSkew(task, { rules }));
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.squared).toEqual(parseExact('8'));
  expect(result.proof.applications.some(({ rule }) => rule === 'construction.foot-line')).toBe(true);
  expect(result.derivation.gaps).toEqual([]);
});
