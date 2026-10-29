import { afterEach, expect, it, vi } from 'vitest';
import { templateScene } from '../../../test/scenes';
import { assembleSolveInput } from '../../../tasks/taskSolveInput';
import { parseExact } from '../../../math/parse';
import { withWitnessRules } from '../ordinaryWitness.testSupport';
import { MetricSpine } from '../metricDemands';
import { withMetricFamilyLegacy } from '../metricFamilyGoals';
import { withTechniques } from './registry';
import { pointLine } from './pointLine';
import { pointPlane } from './pointPlane';
import { skew } from './skew';
import { preparePointLine } from '../../pointLine/prepare';
import { solvePreparedPointLine } from '../../pointLine/solve';
import { POINT_LINE_RULES } from '../../pointLine/registry';
import { preparePointPlane } from '../../pointPlane/prepare';
import { solvePreparedPointPlane } from '../../pointPlane/solve';
import { POINT_PLANE_RULES } from '../../rules/pointPlaneRegistry';
import { prepareSkew } from '../../skew/prepare';
import { solvePreparedSkew } from '../../skew/solve';
import { SKEW_RULES } from '../../skew/registry';
import { replay } from '../../claim/replay';
import { FIGURE_AUTHORITY } from '../../rules/figureSources';
afterEach(() => vi.restoreAllMocks());
function forbid() {
  for (const method of ['ensureLength', 'normal', 'orthogonal', 'membership', 'probe'] as const)
    vi.spyOn(MetricSpine.prototype, method).mockImplementation(() => {
      throw Error('Imperative distance proof');
    });
}
it('publishes a right-triangle point-line altitude from an open world', () => {
  const scene = templateScene('cube', { a: '2' }),
    before = structuredClone(scene);
  forbid();
  const task = withTechniques([pointLine], () =>
    withMetricFamilyLegacy(false, () => preparePointLine(assembleSolveInput({ scene, slots: { point: ['A'], line: ['B', 'D'] } }))),
  );
  if (task.status !== 'ready') throw Error(task.status);
  expect(Object.values(task.source.points).every(({ origin }) => origin === 'given')).toBe(true);
  const result = solvePreparedPointLine(task, { rules: POINT_LINE_RULES });
  expect(result.status, result.status).toBe('proved');
  if (result.status !== 'proved') return;
  expect(result.value).toEqual(parseExact('2'));
  expect(result.derivation.gaps).toEqual([]);
  expect(scene).toEqual(before);
  expect(
    replay(result.snapshot, result.candidate, result.store, POINT_LINE_RULES, undefined, FIGURE_AUTHORITY, { context: task.context }).ok,
  ).toBe(true);
});
it('retains a native plane foot as an open distance', () => {
  const scene = templateScene('cube', { a: '2' });
  forbid();
  const task = withTechniques([pointPlane], () =>
    withMetricFamilyLegacy(false, () => preparePointPlane(assembleSolveInput({ scene, slots: { point: ['C1'], plane: ['A', 'B', 'C'] } }))),
  );
  if (task.status !== 'ready') throw Error(task.status);
  expect(Object.values(task.source.points).every(({ origin }) => origin === 'given')).toBe(true);
  const result = withWitnessRules('native-distance-reading', ['distance.from-foot'], () =>
    solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES }),
  );
  expect(result.status, result.status).toBe('proved');
  if (result.status !== 'proved') return;
  expect(result.squared).toEqual(parseExact('4'));
  expect(result.derivation.gaps).toEqual([]);
  expect(
    replay(result.snapshot, result.proof, result.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, { context: task.context })
      .ok,
  ).toBe(true);
  const rejected = withWitnessRules('missing-native-distance-reading', ['distance.from-foot'], () =>
    solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES.filter((rule) => rule.id !== 'distance.from-foot') }),
  );
  expect(rejected.status).not.toBe('proved');
});
it('composes an open common perpendicular of skew cube edges', () => {
  const scene = templateScene('cube', { a: '2' });
  const task = withTechniques([skew], () => prepareSkew(assembleSolveInput({ scene, slots: { l1: ['A', 'B'], l2: ['C', 'C1'] } })));
  if (task.status !== 'ready') throw Error(task.status);
  expect(Object.values(task.source.points).every(({ origin }) => origin === 'given')).toBe(true);
  forbid();
  const result = solvePreparedSkew(task, { rules: SKEW_RULES });
  expect(result.status, result.status).toBe('proved');
  if (result.status !== 'proved') return;
  expect(result.value).toEqual(parseExact('4'));
  expect(result.derivation.gaps).toEqual([]);
  expect(
    replay(result.snapshot, result.candidate, result.store, SKEW_RULES, undefined, FIGURE_AUTHORITY, { context: task.context }).ok,
  ).toBe(true);
});
