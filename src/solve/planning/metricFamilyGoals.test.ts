import { createOrdinaryFamilySession } from '../claim/ordinaryFamily';
import { ordinarySourceChecks } from '../rules/ordinarySourceChecks';
import { withWitnessRules } from './ordinaryWitness.testSupport';
import { angleMethodPolicy } from '../angles/methodPolicy';
import { afterEach, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { withTechniques } from './techniques/registry';
import { withMetricFamilyLegacy } from './metricFamilyGoals';
import { MetricSpine } from './metricDemands';
import { withPointLineSchemes } from '../pointLine/goals';
import { preparePointLine } from '../pointLine/prepare';
import { solvePreparedPointLine } from '../pointLine/solve';
import { POINT_LINE_RULES } from '../pointLine/registry';
import { preparePointPlane } from '../pointPlane/prepare';
import { solvePreparedPointPlane } from '../pointPlane/solve';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { prepareAngle } from '../angles/prepare';
import { solvePreparedAngle } from '../angles/solve';
import { ANGLE_RULES } from '../angles/registry';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';

function onlyGraph<T>(run: () => T) {
  for (const method of ['ensureLength', 'normal', 'orthogonal', 'membership'] as const)
    vi.spyOn(MetricSpine.prototype, method).mockImplementation(() => {
      throw Error('Legacy leaf');
    });
  return withMetricFamilyLegacy(false, () => withTechniques([], () => withPointLineSchemes([], run)));
}
afterEach(() => vi.restoreAllMocks());
it('retains ordinary refusal when the admitted source loses its original checker', () => {
  const scene = templateScene('box', { a: '2', b: '3', c: '5' });
  const task = onlyGraph(() =>
    preparePointPlane({ ...assembleSolveInput({ scene, slots: { point: ['C1'], plane: ['A', 'B', 'C'] } }), method: 'synthetic' }),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  const result = solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES.filter((rule) => rule.id !== 'definition.box') });
  expect(result.status).toBe('not-found');
  if (result.status !== 'not-found') throw Error(result.status);
  expect(result.reason).toBeDefined();
  expect(result.stats.goals).toBe(0);
  expect('solution' in result).toBe(false);
});
it.each([
  ['2', '3', '5', '25'],
  ['3', '4', '7', '49'],
])('publishes native distance and line-plane angle %s/%s/%s', (a, b, c, squared) => {
  const scene = templateScene('box', { a, b, c }),
    original = structuredClone(scene);
  const task = onlyGraph(() =>
    preparePointPlane({ ...assembleSolveInput({ scene, slots: { point: ['C1'], plane: ['A', 'B', 'C'] } }), method: 'synthetic' }),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  expect(FIGURE_AUTHORITY.validate(task.source)).toBe(true);
  const distance = solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES });
  expect(distance.status, JSON.stringify('reason' in distance ? distance.reason : '')).toBe('proved');
  if (distance.status !== 'proved') throw Error(distance.status);
  expect(distance.squared).toEqual(parseExact(squared));
  expect(
    replay(distance.snapshot, distance.proof, distance.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
      context: task.context,
    }).ok,
  ).toBe(true);
  const angleTask = onlyGraph(() =>
    prepareAngle('angle-line-plane', {
      ...assembleSolveInput({ scene, slots: { line: ['A', 'C1'], plane: ['A', 'B', 'C'] } }),
      method: 'synthetic',
    }),
  );
  if (angleTask.status !== 'ready') throw Error(angleTask.reason);
  expect(FIGURE_AUTHORITY.validate(angleTask.incremental!.source)).toBe(true);
  const angle = withWitnessRules('native-distance-angle-reading', ['distance.perpendicular', 'angle.line-plane-distance'], () =>
    solvePreparedAngle(angleTask, { rules: ANGLE_RULES }),
  );
  expect(angle.status, JSON.stringify('reason' in angle ? angle.reason : '')).toBe('proved');
  if (angle.status !== 'proved') throw Error(angle.status);
  // The exact squared sine is h²/(a²+b²+h²).
  const expectedCos = a === '2' ? '13/38' : '25/74';
  expect(angle.value.cosSquared).toEqual(parseExact(expectedCos));
  expect(angle.proof.applications.some((app) => app.rule === 'distance.perpendicular')).toBe(true);
  expect(angle.proof.applications.some((app) => app.rule === 'angle.line-plane-distance')).toBe(true);
  expect(
    replay(angle.snapshot, angle.candidate, angle.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, {
      context: angleTask.context,
      goalPolicy: angleMethodPolicy(angle.snapshot, angleTask.question, 'geometry'),
    }).ok,
  ).toBe(true);
  expect(angle.derivation.gaps).toEqual([]);
  expect(scene).toEqual(original);
});
it.each([
  ['A1', 'B', 'D'],
  ['B', 'D', 'A1'],
])('derives point-plane distance through independent volume for carrier %j', (...plane) => {
  const scene = templateScene('box', { a: '2', b: '3', c: '5' });
  const task = onlyGraph(() => preparePointPlane({ ...assembleSolveInput({ scene, slots: { point: ['A'], plane } }), method: 'volume' }));
  if (task.status !== 'ready') throw Error(task.reason);
  const result = solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES });
  expect(result.status, JSON.stringify('reason' in result ? result.reason : '')).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.squared).toEqual(parseExact('900/361'));
  for (const rule of ['volume.trirectangular', 'distance.from-volume'])
    expect(result.checkedProof.applications.some((app) => app.rule === rule)).toBe(true);
  expect(result.checkedProof.applications.some((app) => app.outputs.some((claim) => claim.kind === 'triangle-area-sq'))).toBe(true);
  expect(result.derivation.gaps).toEqual([]);
});
it('preserves ordinary intercept-distance publication when native and graph plans share the default budget', () => {
  const scene = templateScene('box', { a: '3', b: '4', c: '12' });
  const task = preparePointPlane({
    ...assembleSolveInput({ scene, slots: { point: ['A'], plane: ['B', 'D', 'A1'] } }),
    method: 'volume',
  });
  if (task.status !== 'ready') throw Error(task.reason);
  expect(task.ordinary.goal?.kind).toBe('distance-sq');
  expect(Object.values(task.source.points).every(({ origin }) => origin === 'given')).toBe(true);
  const result = solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES });
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.squared).toEqual(parseExact('72/13'));
  expect(result.derivation.gaps).toEqual([]);
});
it('constructs and measures a point-line foot without a closed distance recipe', () => {
  const scene = templateScene('tetrahedron', { a: '4' }),
    original = structuredClone(scene);
  const task = onlyGraph(() =>
    preparePointLine({ ...assembleSolveInput({ scene, slots: { point: ['A'], line: ['B', 'C'] } }), method: 'synthetic' }),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  const result = withWitnessRules(
    'declared-tetrahedron-foot',
    ['construction.foot-line', 'metric.foot-line-lengths', 'distance.to-line'],
    () => solvePreparedPointLine(task, { rules: POINT_LINE_RULES }),
  );
  expect(result.status, JSON.stringify('reason' in result ? result.reason : '')).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.value).toEqual(parseExact('12'));
  for (const rule of ['construction.foot-line', 'metric.foot-line-lengths', 'distance.to-line'])
    expect(result.proof.applications.some((app) => app.rule === rule)).toBe(true);
  expect(result.derivation.gaps).toEqual([]);
  expect(scene).toEqual(original);
});
it('retains a checked constructed foot when the native foot producer is unavailable', () => {
  const scene = templateScene('prism', { n: '3', a: '4', h: '6' });
  const task = onlyGraph(() =>
    preparePointLine({ ...assembleSolveInput({ scene, slots: { point: ['A'], line: ['B', 'B1'] } }), method: 'synthetic' }),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  const direct = solvePreparedPointLine(task, { rules: POINT_LINE_RULES });
  expect(direct.status).toBe('proved');
  const rules = POINT_LINE_RULES.map((rule) => (rule.id === 'projection.foot-line' ? { ...rule, check: () => null } : rule));
  const constructed = withWitnessRules('constructed-native-foot-alternative', ['construction.foot-line'], () =>
    solvePreparedPointLine(task, { rules }),
  );
  expect(
    constructed.status,
    JSON.stringify(
      'reason' in constructed ? { reason: constructed.reason, stats: 'stats' in constructed ? constructed.stats : null } : null,
    ),
  ).toBe('proved');
  if (constructed.status !== 'proved') throw Error(constructed.status);
  expect(constructed.value).toEqual(parseExact('16'));
  expect(constructed.proof.applications.some((app) => app.rule === 'construction.foot-line')).toBe(true);
  expect(
    replay(constructed.snapshot, constructed.candidate, constructed.store, rules, undefined, FIGURE_AUTHORITY, { context: task.context })
      .ok,
  ).toBe(true);
});
it.each([
  [['C', 'C1'], '0'],
  [['A', 'B'], '1'],
] as [string[], string][])('preserves the unoriented right/parallel boundary %j', (line, cosine) => {
  const scene = templateScene('box', { a: '2', b: '3', c: '5' });
  const task = onlyGraph(() =>
    prepareAngle('angle-line-plane', { ...assembleSolveInput({ scene, slots: { line, plane: ['A', 'B', 'C'] } }), method: 'synthetic' }),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  const result = solvePreparedAngle(task, { rules: ANGLE_RULES });
  expect(result.status, JSON.stringify('reason' in result ? result.reason : null)).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.value.cosSquared).toEqual(parseExact(cosine));
  expect(result.derivation.gaps).toEqual([]);
});
it('cannot replace missing native normal evidence and refuses foreign source evidence', () => {
  const scene = templateScene('box', { a: '2', b: '3', c: '5' });
  const task = onlyGraph(() =>
    prepareAngle('angle-line-plane', {
      ...assembleSolveInput({ scene, slots: { line: ['A', 'C1'], plane: ['A', 'B', 'C'] } }),
      method: 'synthetic',
    }),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  const result = solvePreparedAngle(task, {
    rules: ANGLE_RULES.map((rule) => (rule.id === 'definition.box' ? { ...rule, check: () => null } : rule)),
  });
  expect(result.status).toBe('not-found');
  expect('solution' in result).toBe(false);
  const limited = createOrdinaryFamilySession({
    task: {
      owner: 'ordinary.zero-work-angle-test',
      source: task.incremental!.source,
      context: task.context,
      goal: { kind: 'angle', target: task.question.target },
    },
    rules: ANGLE_RULES,
    authority: FIGURE_AUTHORITY,
    stableChecks: ordinarySourceChecks(ANGLE_RULES),
    limits: { proposals: 0 },
  });
  limited.advance(1);
  expect(limited.diagnostics().agenda).toMatchObject({ state: 'bounded', work: 0 });
  expect(limited.supports).toEqual([]);
  const otherScene = templateScene('box', { a: '3', b: '4', c: '7' });
  const other = onlyGraph(() =>
    prepareAngle('angle-line-plane', {
      ...assembleSolveInput({ scene: otherScene, slots: { line: ['A', 'C1'], plane: ['A', 'B', 'C'] } }),
      method: 'synthetic',
    }),
  );
  if (other.status !== 'ready') throw Error(other.reason);
  const valid = solvePreparedAngle(task, { rules: ANGLE_RULES });
  expect(valid.status).toBe('proved');
  if (valid.status !== 'proved') throw Error(valid.status);
  expect(
    replay(other.incremental!.source, valid.candidate, valid.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, { context: other.context })
      .ok,
  ).toBe(false);
});
it('composes a reversed authored height share into a checked line-plane angle', () => {
  const scene = templateScene('prism', { n: '3', a: '4', h: '6' });
  scene.points.push({ id: 'HeightShare', name: 'TeacherH', role: 'aux', def: { kind: 'ratio', a: 'A1', b: 'A', m: '2', n: '1' } });
  const task = onlyGraph(() =>
    prepareAngle('angle-line-plane', {
      ...assembleSolveInput({ scene, slots: { line: ['HeightShare', 'B'], plane: ['A', 'B', 'C'] } }),
      method: 'synthetic',
    }),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  const result = withWitnessRules('authored-normal-transfer', ['perpendicular.parallel-normal'], () =>
    solvePreparedAngle(task, { rules: ANGLE_RULES }),
  );
  expect(result.status, JSON.stringify('reason' in result ? result.reason : null)).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.value.cosSquared).toEqual(parseExact('4/5'));
  expect(result.proof.applications.some((app) => app.rule === 'perpendicular.parallel-normal')).toBe(true);
  expect(
    result.proof.applications.some((app) => app.outputs.some((claim) => claim.kind === 'division' && claim.point === 'HeightShare')),
  ).toBe(true);
  expect(result.derivation.gaps).toEqual([]);
});
