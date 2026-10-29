import { afterEach, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { RAD_ONE, radAdd, radDiv, radEq, radMul, radSquare, radSub } from '../../math/rad';
import { setAppLocale } from '../../i18n/locale';
import { openSession, walkToCompletion, expectOk } from '../exploration/schoolProofExploration.testSupport';
import { solve } from '../solvers';
import { getMethodOptions } from '../methods';
import { prepareAngle } from '../angles/prepare';
import { solvePreparedAngle } from '../angles/solve';
import { ANGLE_RULES } from '../angles/registry';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { withTechniques } from './techniques/registry';
import { footProjection } from './techniques/footProjection';
import { withMetricFamilyLegacy } from './metricFamilyGoals';
import { retainedOrdinaryWitness } from './ordinaryWitness.testSupport';

function input(a = '4', b = '4', c = '4', share = '1/2', edgeShare = '1/2', nested = false, reverse = false) {
  const scene = templateScene('box', { a, b, c });
  const point = (id: string, first: string, second: string, t: string) =>
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: first, b: second, t } });
  if (nested) {
    point('T', 'A', 'A1', share);
    point('U', 'B', 'B1', share);
    point('T2', 'A', 'T', '2/3');
    point('U2', 'B', 'U', '2/3');
    point('M', 'T', 'T2', '1/2');
    point('N', 'U', 'U2', '1/2');
  } else {
    point('M', 'A', 'A1', share);
    point('N', 'B', 'B1', share);
  }
  point('K', 'B', 'C', edgeShare);
  return {
    ...assembleSolveInput({
      scene,
      taskKind: 'angle-line-plane',
      slots: { line: reverse ? ['N', 'M'] : ['M', 'N'], plane: reverse ? ['D1', 'D', 'K'] : ['K', 'D', 'D1'] },
    }),
    method: 'synthetic' as const,
  };
}
function prepare(request: ReturnType<typeof input>) {
  const task = withTechniques([footProjection], () => withMetricFamilyLegacy(false, () => prepareAngle('angle-line-plane', request)));
  if (task.status !== 'ready') throw Error(task.status);
  return task;
}
afterEach(() => setAppLocale('ru'));

it.each(['ru', 'en'] as const)('publishes the authored angle through demanded projection worlds in %s', (locale) => {
  setAppLocale(locale);
  const request = input();
  const task = prepare(request);
  const outcome = solvePreparedAngle(task, { rules: ANGLE_RULES });
  expect(outcome.status).toBe('proved');
  if (outcome.status !== 'proved') throw Error(outcome.status);
  expect(outcome.value.cosSquared).toEqual(parseExact('4/5'));
  expect(outcome.solution.answerTex).toContain('arctg');
  expect(outcome.solution.answerTex).toContain('\\dfrac{1}{2}');
  expect(outcome.derivation.gaps).toEqual([]);
  expect(new Set(outcome.solution.steps.map(({ title }) => title)).size).toBe(outcome.solution.steps.length);
  const applications = outcome.proof.applications;
  expect(applications.some(({ rule }) => rule === 'construction.foot-line')).toBe(true);
  expect(applications.some(({ rule }) => rule === 'parallel.midpoint-transfer' || rule === 'section.parallel-division-transfer')).toBe(
    true,
  );
  expect(applications.some(({ rule }) => rule === 'perpendicular.two-directions')).toBe(true);
  expect(applications.some(({ rule }) => rule === 'angle.line-plane-projection' || rule === 'angle.line-plane-distance')).toBe(true);
  expect(
    replay(outcome.snapshot, outcome.candidate, outcome.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, { context: task.context }).ok,
  ).toBe(true);
  for (const omitted of ['construction.foot-line', 'perpendicular.two-directions', 'source.admit']) {
    const absent = solvePreparedAngle(task, { rules: ANGLE_RULES.filter(({ id }) => id !== omitted) });
    expect(absent.status).toBe('not-found');
  }
  const noTransfer = solvePreparedAngle(task, {
    rules: ANGLE_RULES.filter(({ id }) => !['parallel.midpoint-transfer', 'section.parallel-division-transfer'].includes(id)),
  });
  expect(noTransfer.status).toBe('not-found');
});

it('enters through ordinary solving and method availability with all authored scene objects retained', () => {
  const request = input();
  const original = structuredClone(request.scene);
  const result = solve('angle-line-plane', request);
  expect(result.ok).toBe(true);
  const options = getMethodOptions('angle-line-plane', request);
  expect(options.find((option) => option.method === 'synthetic')?.available).toBe(true);
  expect(request.scene).toEqual(original);
});

it.each([
  ['3', '5', '7', '1/3', '2/3', false, false],
  ['2/3', '5/4', '9/2', '3/4', '1/4', false, true],
  ['2sqrt(3)', '3sqrt(2)', 'sqrt(5)', '1/2', '2/5', true, false],
  ['5', '2', '3', '2/3', '3/4', true, true],
] as const)('composes carrier transfer and construction over exact box proportions %s/%s', (a, b, c, share, edgeShare, nested, reverse) => {
  const task = prepare(input(a, b, c, share, edgeShare, nested, reverse));
  const outcome = solvePreparedAngle(task, { rules: ANGLE_RULES });
  expect(outcome.status).toBe('proved');
  if (outcome.status !== 'proved') throw Error(outcome.status);
  const squared = radSquare(parseExact(a)),
    opposite = radMul(parseExact(b), radSub(RAD_ONE, parseExact(edgeShare)));
  expect(radEq(outcome.value.cosSquared, radDiv(squared, radAdd(squared, radSquare(opposite)))!)).toBe(true);
  expect(outcome.derivation.gaps).toEqual([]);
});

it('resumes demanded worlds without changing their canonical construction ownership', () => {
  const task = prepare(input());
  const source = task.incremental!.source;
  const witness = retainedOrdinaryWitness(
    { owner: 'ordinary.angle.acyclic-v1', source, context: task.context, goal: { kind: 'angle', target: task.question.target } },
    ANGLE_RULES,
  );
  expect(witness.owner.workspace.edges.length).toBeGreaterThan(0);
  const result = solvePreparedAngle(task, { rules: ANGLE_RULES });
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.value.cosSquared).toEqual(parseExact('4/5'));
  const constructors = result.proof.applications.filter(({ introduces }) => introduces?.length);
  expect(constructors).toHaveLength(1);
  expect(constructors[0].rule).toBe('construction.foot-line');
});

it('keeps unused authored objects outside the demanded world and support', () => {
  const request = input(),
    baseline = prepare(request);
  const scene = structuredClone(request.scene!);
  for (let index = 0; index < 60; index++)
    scene.points.push({
      id: `unused-${index}`,
      name: `Unused${index}`,
      role: 'aux',
      def: { kind: 'on-line', a: 'A', b: 'B', t: `${index + 1}/100` },
    });
  const extended = prepare({
    ...assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: ['M', 'N'], plane: ['K', 'D', 'D1'] } }),
    method: 'synthetic',
  });
  expect(extended.incremental!.source.points).toEqual(baseline.incremental!.source.points);
  expect(Object.keys(extended.incremental!.source.points).some((id) => id.startsWith('unused-'))).toBe(false);
});

it('keeps renamed source identities and carrier reversal independent of point spelling', () => {
  const scene = input().scene!;
  const renamed = new Map(scene.points.map((point, at) => [point.id, `point-${scene.points.length - at}`]));
  for (const [at, point] of scene.points.entries()) {
    point.id = renamed.get(point.id)!;
    point.name = `X${at}`;
    if (point.def.kind === 'on-line') {
      point.def.a = renamed.get(point.def.a)!;
      point.def.b = renamed.get(point.def.b)!;
    }
  }
  scene.points.reverse();
  const ids = (points: string[]) => points.map((point) => renamed.get(point)!);
  const task = prepare({
    ...assembleSolveInput({ scene, taskKind: 'angle-line-plane', slots: { line: ids(['N', 'M']), plane: ids(['D1', 'K', 'D']) } }),
    method: 'synthetic',
  });
  const outcome = solvePreparedAngle(task, { rules: ANGLE_RULES });
  expect(outcome.status).toBe('proved');
  if (outcome.status !== 'proved') throw Error(outcome.status);
  expect(outcome.value.cosSquared).toEqual(parseExact('4/5'));
  expect(outcome.derivation.gaps).toEqual([]);
});

it('completes the demanded angle through performed public choices and fresh family publication', () => {
  const request = input();
  const { session, view } = openSession({ kind: 'angle-line-plane', input: request, constraints: { method: 'synthetic' } });
  const done = walkToCompletion(session, view);
  expect(done.status).toBe('complete');
  const completed = expectOk(session.complete(done.state));
  expect(completed.solution.answerTex).toContain('\\dfrac{1}{2}');
  expect(completed.evidence.derivation?.gaps).toEqual([]);
  expect(completed.evidence.proof.applications.some(({ rule }) => rule === 'construction.foot-line')).toBe(true);
});
