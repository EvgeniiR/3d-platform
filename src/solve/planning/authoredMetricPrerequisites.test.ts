import { expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { factShape } from '../claim/factShape';
import { stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { solveMeasure, solvePreparedMeasure } from '../measures/solve';
import { prepareMeasure } from '../measures/prepare';
import { MEASURE_RULES } from '../measures/registry';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { nativeMetricPrerequisites } from './metricPrerequisites';
import * as metricPrograms from './metricGoalGraph';

it.each([
  ['6', '1/3', '2/3', '1/4', '1/2', '25/16'],
  ['3/2', '1/4', '3/4', '1/3', '2/3', '25/576'],
  ['2sqrt(3)', '1/4', '3/4', '1/3', '2/3', '25/108'],
])('replays demanded collinear ancestry with two authored parents at scale %s', (a, first, second, child, last, squared) => {
  const scene = templateScene('box', { a, b: '5', c: '7' });
  scene.points.push(
    { id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: first } },
    { id: 'Q', name: 'Q', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: second } },
    { id: 'R', name: 'R', role: 'aux', def: { kind: 'on-line', a: 'P', b: 'Q', t: child } },
    { id: 'S', name: 'S', role: 'aux', def: { kind: 'on-line', a: 'R', b: 'A', t: last } },
  );
  const result = solveMeasure('segment-length', {
    ...assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: ['A', 'S'] } }),
    method: 'synthetic',
  });
  expect(result.status, stableKey(result.status === 'proved' ? result.stats : result)).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.value.squared).toEqual(parseExact(squared));
  expect(result.proof.applications.some(({ rule }) => rule === 'section.division-solve')).toBe(true);
  expect(result.derivation.gaps).toEqual([]);
  expect(new Set(result.solution.steps.map(({ title }) => title)).size).toBe(result.solution.steps.length);
  expect(
    replay(result.snapshot, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
      context: result.proof.context,
    }).ok,
  ).toBe(true);
  const withoutComposition = MEASURE_RULES.map((rule) => (rule.id === 'section.division-solve' ? { ...rule, check: () => null } : rule));
  expect(
    replay(result.snapshot, result.candidate, result.store, withoutComposition, undefined, FIGURE_AUTHORITY, {
      context: result.proof.context,
    }).ok,
  ).toBe(false);
  // The checked equations retain every authored intermediate, rather than admitting a normalized coordinate share.
  const definitions = result.proof.applications.flatMap(({ outputs }) => outputs.filter(({ kind }) => kind === 'division'));
  for (const point of ['P', 'Q', 'R', 'S'])
    expect(definitions.some((claim) => claim.kind === 'division' && claim.point === point)).toBe(true);
  const target = factShape({ kind: 'length-sq', segment: ['A', 'S'] });
  expect(result.proof.applications.flatMap(({ outputs }) => outputs).some((claim) => factShape(claim) === target)).toBe(true);
});

it('retains every checked authored share through a deep DAG with reversed carriers', () => {
  const scene = templateScene('box', { a: '8', b: '5', c: '7' });
  scene.points.push(
    { id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'A', t: '3/4' } },
    { id: 'Q', name: 'Q', role: 'aux', def: { kind: 'on-line', a: 'B', b: 'A', t: '1/4' } },
  );
  for (const [id, a, b] of [
    ['R', 'Q', 'P'],
    ['S', 'R', 'P'],
    ['T', 'S', 'R'],
    ['U', 'T', 'S'],
    ['V', 'U', 'T'],
    ['W', 'V', 'U'],
  ])
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'midpoint', a, b } });
  const result = solveMeasure('segment-length', {
    ...assembleSolveInput({ scene, taskKind: 'segment-length', slots: { segment: ['W', 'A'] } }),
    method: 'synthetic',
  });
  expect(result.status, stableKey(result.status === 'proved' ? result.stats : result)).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.value.squared).toEqual(parseExact('2809/256'));
  expect(result.derivation.gaps).toEqual([]);
  expect(new Set(result.solution.steps.map(({ title }) => title)).size).toBe(result.solution.steps.length);
  for (const point of ['P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W']) {
    const definition = result.proof.applications.find(({ outputs }) =>
      outputs.some((claim) => claim.kind === 'division' && claim.point === point),
    );
    expect(definition, point).toBeDefined();
    const incomplete = { ...result.store };
    delete incomplete[definition!.id];
    expect(
      replay(result.snapshot, result.candidate, incomplete, MEASURE_RULES, undefined, FIGURE_AUTHORITY, { context: result.proof.context })
        .ok,
      point,
    ).toBe(false);
  }
  expect(
    replay(result.snapshot, result.candidate, result.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
      context: result.proof.context,
    }).ok,
  ).toBe(true);
  const ratio = solveMeasure('segment-ratio', {
    ...assembleSolveInput({ scene, taskKind: 'segment-ratio', slots: { s1: ['W', 'A'], s2: ['B', 'A'] } }),
    method: 'synthetic',
  });
  expect(ratio.status, stableKey(ratio.status === 'proved' ? ratio.stats : ratio)).toBe('proved');
  if (ratio.status !== 'proved') throw Error(ratio.status);
  expect(ratio.value.squared).toEqual(parseExact('2809/16384'));
  expect(ratio.derivation.gaps).toEqual([]);
});

it('keeps recursive carrier memberships open and uses only the applicable endpoint of a zero share', () => {
  const scene = templateScene('box', { a: '4', b: '5', c: '6' });
  scene.points.push(
    { id: 'P', name: 'P', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'A1' } },
    { id: 'Q', name: 'Q', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'P' } },
    { id: 'S', name: 'S', role: 'aux', def: { kind: 'midpoint', a: 'Q', b: 'P' } },
    { id: 'Z', name: 'Z', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '0' } },
  );
  const snapshot = createFigureSnapshot(scene, ['P', 'S', 'Z'], { base: { triple: ['A', 'B', 'C'] } }, {})!;
  const program = nativeMetricPrerequisites(snapshot, PILOT_PROOF_CONTEXT, MEASURE_RULES)!;
  const view = { snapshot, points: Object.keys(snapshot.points), spend: () => true };
  const parallel = [...program.expand({ ...view, goal: { kind: 'parallel-directions', first: ['P', 'S'], second: ['A', 'A1'] } })];
  expect(
    parallel.some(
      ({ binding, premises }) =>
        binding.kind === 'section.collinear-directions' &&
        stableKey(binding.carrier) === stableKey(['A', 'A1']) &&
        premises.every(({ kind }) => kind === 'on-line'),
    ),
  ).toBe(true);
  const normals = [...program.expand({ ...view, goal: { kind: 'line-perp-plane', line: ['P', 'S'], plane: 'base' } })];
  expect(
    normals.some(({ binding }) => binding.kind === 'perpendicular.parallel-normal' && stableKey(binding.normal) === stableKey(['A', 'A1'])),
  ).toBe(true);
  const membership = [...program.expand({ ...view, goal: { kind: 'on-line', point: 'Z', line: ['A', 'D'] } })].find(
    ({ binding }) => binding.kind === 'incidence.affine',
  )!;
  expect(membership.premises).toEqual([
    { kind: 'division', point: 'Z', a: 'A', b: 'B', t: parseExact('0') },
    { kind: 'on-line', point: 'A', line: ['A', 'D'] },
  ]);
  expect(
    MEASURE_RULES.find(({ id }) => id === 'incidence.affine')!.check(
      snapshot,
      membership.binding,
      membership.premises as import('../claim/types').Claim[],
    ),
  ).not.toBeNull();
});

it('admits the original authored measure source without completed scalar programs', () => {
  const source = findLibraryTask('school-pyramid4-unequal-edge-ratios')!;
  const loaded = loadLibraryTask(source);
  if (!loaded.ok) throw Error(loaded.error);
  const task = prepareMeasure(
    'tetrahedron-volume',
    assembleSolveInput({
      scene: loaded.loaded.scene,
      slots: loaded.loaded.slots,
      taskKind: 'tetrahedron-volume',
    }),
  );
  expect(task.status).toBe('ready');
  if (task.status !== 'ready') throw Error(task.reason);
  expect(task.source).toBeDefined();
  expect(FIGURE_AUTHORITY.validate(task.source!)).toBe(true);
  expect(Object.values(task.source!.points).every(({ origin }) => origin === 'given')).toBe(true);
  expect(task.question.kind).toBe('tetrahedron-volume');
});

it('keeps source capability independent of an exhausted optional scalar compiler', () => {
  const scene = templateScene('box', { a: '4', b: '5', c: '6' });
  scene.points.push(
    { id: 'P', name: 'P', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } },
    { id: 'Q', name: 'Q', role: 'aux', def: { kind: 'midpoint', a: 'P', b: 'B' } },
  );
  const compile = metricPrograms.compileMetricGoalGraph;
  const stop = vi
    .spyOn(metricPrograms, 'compileMetricGoalGraph')
    .mockImplementation((snapshot, context, program, registry, seeds, limits) =>
      compile(snapshot, context, program, registry, seeds, { ...limits, work: 0 }),
    );
  try {
    const task = prepareMeasure(
      'segment-length',
      assembleSolveInput({
        scene,
        taskKind: 'segment-length',
        slots: { segment: ['A', 'Q'] },
      }),
    );
    expect(task.status).toBe('ready');
    if (task.status !== 'ready') throw Error(task.status);
    expect(stop).not.toHaveBeenCalled();
    expect(FIGURE_AUTHORITY.validate(task.source!)).toBe(true);
    const limited = solvePreparedMeasure(task, { limits: { proposals: 0 } });
    expect(limited.status).toBe('not-found');
    expect('solution' in limited).toBe(false);
  } finally {
    stop.mockRestore();
  }
});
