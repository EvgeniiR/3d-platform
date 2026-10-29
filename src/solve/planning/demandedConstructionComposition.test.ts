import { afterEach, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { parseExact } from '../../math/parse';
import { prepareAngle } from '../angles/prepare';
import { solvePreparedAngle } from '../angles/solve';
import { angleMethodPolicy } from '../angles/methodPolicy';
import { ANGLE_RULES } from '../angles/registry';
import { preparePointLine } from '../pointLine/prepare';
import { pointLineGoalPolicy, solvePreparedPointLine } from '../pointLine/solve';
import { POINT_LINE_RULES } from '../pointLine/registry';
import { withPointLineSchemes } from '../pointLine/goals';
import { withCompetitionScope } from '../claim/competitionScope';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { auxiliaryId, stableKey } from '../claim/identity';
import { MetricSpine } from './metricDemands';
import { withMetricFamilyLegacy } from './metricFamilyGoals';
import { withTechniques } from './techniques/registry';
import { footPerpendicular } from './techniques/footPerpendicular';
import * as requests from './constructionRequests';
import { createOrdinaryFamilySession } from '../claim/ordinaryFamily';
import { factShape } from '../claim/factShape';
import { ordinarySourceChecks } from '../rules/ordinarySourceChecks';

afterEach(() => vi.restoreAllMocks());

function forbidImperativeMetricBuilders() {
  for (const method of ['ensureLength', 'normal', 'orthogonal', 'membership'] as const)
    vi.spyOn(MetricSpine.prototype, method).mockImplementation(() => {
      throw Error('An open construction must retain metric prerequisites');
    });
}

it.each([
  ['6', '4', '8/25'],
  ['4', '3', '9/26'],
] as const)(
  'composes a centre construction with its demanded altitude in the ordinary plane-angle pipeline at %s/%s',
  (a, h, cosineSquared) => {
    const scene = templateScene('pyramid', { n: '4', a, h, origin: 'center' });
    const original = structuredClone(scene);
    const candidates = vi.spyOn(requests, 'constructionCandidates');
    forbidImperativeMetricBuilders();
    // The symmetry section contains the base centre; the lateral face shares its slanted edge.
    // Source preparation supplies no completed theorem chain; the retained declarations discover each dependency.
    const task = withCompetitionScope({ id: 'declared-construction-composition', guidance: false }, () =>
      withTechniques([footPerpendicular], () =>
        withMetricFamilyLegacy(false, () =>
          prepareAngle('angle-planes', {
            ...assembleSolveInput({ scene, slots: { plane1: ['S', 'A', 'B'], plane2: ['S', 'B', 'D'] } }),
            method: 'synthetic',
          }),
        ),
      ),
    );
    if (task.status !== 'ready') throw Error(task.reason);
    expect(Object.values(task.incremental!.source.points).every(({ origin }) => origin === 'given')).toBe(true);
    const result = solvePreparedAngle(task, { rules: ANGLE_RULES });
    expect(result.status, result.status === 'proved' ? undefined : stableKey(result)).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.value.cosSquared).toEqual(parseExact(cosineSquared));
    expect(result.derivation.gaps).toEqual([]);
    const midpoint = result.proof.applications.find(({ binding }) => binding.kind === 'construction.midpoint')!;
    if (midpoint.binding.kind !== 'construction.midpoint') throw Error('Missing centre introduction');
    const centre = midpoint.binding.point;
    const foot = result.proof.applications.find(({ binding }) => binding.kind === 'construction.foot-line' && binding.point === centre)!;
    if (foot.binding.kind !== 'construction.foot-line') throw Error('Missing dependent altitude introduction');
    expect(foot.binding.line).toEqual(['B', 'S']);
    expect(foot.premises.some(({ app }) => app === midpoint.id)).toBe(true);
    expect(result.proof.applications.indexOf(midpoint)).toBeLessThan(result.proof.applications.indexOf(foot));
    expect(result.snapshot.points[foot.binding.foot].definition).toMatchObject({ kind: 'foot-line', point: centre });
    expect(result.solution.steps.findIndex(({ defines }) => defines === 'O')).toBeGreaterThanOrEqual(0);
    expect(result.solution.steps.findIndex(({ defines }) => defines === 'H')).toBeGreaterThan(
      result.solution.steps.findIndex(({ defines }) => defines === 'O'),
    );
    expect(candidates.mock.calls.some(([, request]) => request.kind === 'definition' && request.definition.kind === 'midpoint')).toBe(true);
    expect(
      candidates.mock.calls.some(
        ([, request]) =>
          (request.kind === 'foot-line' && request.point === centre) ||
          (request.kind === 'definition' && request.definition.kind === 'foot-line' && request.definition.point === centre),
      ),
    ).toBe(true);
    expect(
      replay(result.snapshot, result.candidate, result.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, {
        context: task.context,
        goalPolicy: angleMethodPolicy(result.snapshot, task.question, 'geometry'),
      }).ok,
    ).toBe(true);
    for (const removed of ['construction.midpoint', 'construction.foot-line']) {
      const rules = ANGLE_RULES.filter(({ id }) => id !== removed);
      expect(
        replay(result.snapshot, result.candidate, result.store, rules, undefined, FIGURE_AUTHORITY, { context: task.context }).ok,
      ).toBe(false);
      expect(solvePreparedAngle(task, { rules }).status).toBe('not-found');
    }
    expect(scene).toEqual(original);
  },
);

it('acquires a checked point-line foot whose requested carrier includes an authored division', () => {
  const scene = templateScene('cube', { a: '4' });
  scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'C', t: '1/3' } });
  const original = structuredClone(scene);
  const candidates = vi.spyOn(requests, 'constructionCandidates');
  forbidImperativeMetricBuilders();
  const task = withMetricFamilyLegacy(false, () =>
    withTechniques([], () =>
      withPointLineSchemes([], () =>
        preparePointLine({
          ...assembleSolveInput({ scene, slots: { point: ['B'], line: ['A', 'M'] } }),
          method: 'synthetic',
        }),
      ),
    ),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  expect(Object.values(task.source.points).every(({ origin }) => origin === 'given')).toBe(true);
  const result = solvePreparedPointLine(task, { rules: POINT_LINE_RULES });
  expect(result.status, result.status === 'proved' ? undefined : stableKey(result)).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.squared).toEqual(parseExact('8'));
  expect(result.derivation.gaps).toEqual([]);
  const foot = result.proof.applications.find(({ binding }) => binding.kind === 'construction.foot-line')!;
  if (foot.binding.kind !== 'construction.foot-line') throw Error('Missing demanded foot');
  expect(foot.binding).toMatchObject({ point: 'B', line: ['A', 'M'] });
  expect(
    result.proof.applications.some(
      ({ rule, outputs, introduces }) =>
        ['source.admit', 'construction.division', 'construction.midpoint'].includes(rule) &&
        outputs.some((output) => output.kind === 'division' && output.point === 'M') &&
        !introduces.includes('M'),
    ),
  ).toBe(true);
  expect(
    candidates.mock.calls.some(([, request]) => request.kind === 'foot-line' && request.point === 'B' && request.line.includes('M')),
  ).toBe(true);
  expect(
    replay(result.snapshot, result.candidate, result.store, POINT_LINE_RULES, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: pointLineGoalPolicy(result.snapshot, task.question),
    }).ok,
  ).toBe(true);
  const rules = POINT_LINE_RULES.filter(({ id }) => id !== 'construction.foot-line');
  expect(replay(result.snapshot, result.candidate, result.store, rules, undefined, FIGURE_AUTHORITY, { context: task.context }).ok).toBe(
    false,
  );
  expect(solvePreparedPointLine(task, { rules }).status).toBe('not-found');
  expect(scene).toEqual(original);
});

it('re-enters a retained midpoint for a subsequent point-line demand under the same constructor arena', () => {
  const scene = templateScene('pyramid', { n: '4', a: '6', h: '4', origin: 'center' });
  const original = structuredClone(scene);
  const task = prepareAngle('angle-planes', {
    ...assembleSolveInput({ scene, slots: { plane1: ['S', 'A', 'B'], plane2: ['S', 'B', 'D'] } }),
    method: 'synthetic',
  });
  if (task.status !== 'ready') throw Error(task.status);
  const source = task.incremental!.source;
  const owner = createOrdinaryFamilySession({
    task: {
      owner: 'ordinary.dependent-constructor-test',
      source,
      context: task.context,
      goal: { kind: 'angle', target: task.question.target },
    },
    rules: ANGLE_RULES,
    authority: FIGURE_AUTHORITY,
    stableChecks: ordinarySourceChecks(ANGLE_RULES),
  });
  const centre = auxiliaryId({ kind: 'midpoint', a: 'A', b: 'C' });
  for (let slice = 0; slice < 2048 && !owner.workspace.snapshot.points[centre]; slice++) owner.advance(1);
  expect(owner.workspace.snapshot.points[centre]?.definition).toEqual({ kind: 'midpoint', a: 'A', b: 'C' });
  const retained = owner.workspace.snapshot.points[centre],
    before = [...owner.workspace.edges];
  const goal = { kind: 'distance-to-line-sq' as const, point: centre, line: ['B', 'S'] as const };
  expect(owner.agenda.addRoot(goal)).toBe(true);
  for (let slice = 0; slice < 2048 && !owner.workspace.facts.some((claim) => factShape(claim) === factShape(goal)); slice++) {
    owner.advance(16);
    if (owner.diagnostics().agenda.state !== 'running' && owner.diagnostics().extraction.status !== 'running') break;
  }
  expect(
    owner.workspace.facts.some((claim) => factShape(claim) === factShape(goal)),
    stableKey(owner.diagnostics()),
  ).toBe(true);
  expect(owner.workspace.snapshot.points[centre]).toEqual(retained);
  expect(owner.workspace.edges.slice(0, before.length)).toEqual(before);
  const feet = Object.entries(owner.workspace.snapshot.points).filter(
    ([, { definition }]) => definition.kind === 'foot-line' && definition.point === centre,
  );
  expect(feet).toHaveLength(1);
  expect(owner.workspace.snapshot.constructors?.entries).toContain(centre);
  expect(owner.workspace.snapshot.constructors?.entries).toContain(feet[0][0]);
  expect(owner.workspace.snapshot.sources).toEqual(source.sources);
  expect(Object.values(source.points).every(({ origin }) => origin === 'given')).toBe(true);
  expect(scene).toEqual(original);
});
