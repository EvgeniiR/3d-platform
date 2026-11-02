import { expect, it } from 'vitest';
import { radEq } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { auxiliaryId, factKey, planeId } from '../claim/identity';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import type { InferenceSupportRef } from '../claim/inferenceExtraction';
import { liveFixtureSupports } from '../claim/ordinaryFixture.testSupport';
import { proofContext } from '../claim/policy';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import type { ClaimPattern, PlaneRecord, RuleRegistry, Triple } from '../claim/types';
import { createIncrementalSearch } from '../planning/incrementalSearch';
import { ordinaryConstructorFrame } from '../planning/ordinaryConstructorFrame';
import { declareMetricSourcePlanes } from '../planning/structure/metricSourceCapabilities';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { refreshFigureDefinitions } from '../rules/figureDefinitionArena';
import { ordinaryDiscovery } from '../planning/ordinaryDiscovery';
import { POSITION_ADAPTER_RULES } from './registry';
import type { Scene } from '../../model/types';

const context = proofContext({ chapter: 'parallelism', method: 'synthetic', allowBeyondSyllabus: false });
function search(
  scene: Scene,
  goal: ClaimPattern,
  selected: readonly string[],
  triples: readonly Triple[] = [],
  rules: RuleRegistry = POSITION_ADAPTER_RULES,
) {
  const planes: Record<string, PlaneRecord> = Object.fromEntries(triples.map((triple) => [planeId(triple), { triple }]));
  const base = ordinaryConstructorFrame(
    declareMetricSourcePlanes(createFigureSnapshot(scene, selected, planes, {}, 'definition-arena-v1')!),
  )!;
  const stable = new Set([
    'source.admit',
    'definition.box',
    'definition.prism',
    'definition.regular-base',
    'position.native-outside',
    'section.native-face',
  ]);
  const workspace = createExtensibleInferenceWorkspace(
    base,
    context,
    rules,
    FIGURE_AUTHORITY,
    undefined,
    rules.filter((rule) => stable.has(rule.id)).map((rule) => rule.check),
  );
  const agenda = createIncrementalSearch({
    workspace,
    context,
    registry: rules,
    authority: FIGURE_AUTHORITY,
    roots: [goal],
    discover: (view) => ordinaryDiscovery({ ...view, rules }),
  });
  const roots = () =>
    goal.kind !== 'segments-concurrent' && !(goal.kind === 'line-position' && goal.value === 'intersecting')
      ? agenda.roots()
      : workspace.facts.flatMap((claim, id) =>
          ((goal.kind === 'segments-concurrent' && claim.kind === 'segments-concurrent') ||
            (goal.kind === 'line-position' && claim.kind === 'line-position' && claim.value === 'intersecting')) &&
          factKey({ ...claim, point: goal.point }) === factKey(goal)
            ? [id]
            : [],
        );
  while (agenda.diagnostics().state === 'running' && !roots().length) agenda.resume(64);
  return { workspace, agenda, goal, rules, roots };
}
function checked(found: ReturnType<typeof search>) {
  expect(
    found.roots().length,
    JSON.stringify(found.agenda.diagnostics(), (_key, value) => (typeof value === 'bigint' ? String(value) : value)),
  ).toBeGreaterThan(0);
  let support: InferenceSupportRef | undefined;
  for (const item of liveFixtureSupports(found.workspace, found.roots(), {
    depth: 32,
  }))
    if (item) {
      support = item;
      break;
    }
  if (!support) throw Error('No extracted original proof');
  const materialized = found.workspace.materialize(support);
  const result = replay(found.workspace.snapshot, materialized.candidate, materialized.store, found.rules, undefined, FIGURE_AUTHORITY, {
    context,
  });
  expect(result.ok).toBe(true);
  return materialized;
}

it.each([
  { kind: 'line-position', first: ['A', 'B'], second: ['C1', 'D1'], value: 'parallel' },
  { kind: 'line-position', first: ['A', 'B'], second: ['C', 'C1'], value: 'skew' },
  { kind: 'line-position', first: ['A', 'B'], second: ['A', 'D'], value: 'intersecting', point: 'A' },
] satisfies ClaimPattern[])('discovers the original $value theorem without a prepared plan', (goal) => {
  checked(search(templateScene('cube', { a: '4' }), goal, [...goal.first, ...goal.second]));
});

it('discovers strict line-plane and diagonal plane parallelism through open exclusion evidence', () => {
  const scene = templateScene('box', { a: '2', b: '3', c: '5' }),
    face: Triple = ['D', 'D1', 'C1'],
    first: Triple = ['A', 'B1', 'D1'],
    second: Triple = ['C1', 'B', 'D'];
  checked(search(scene, { kind: 'line-plane-parallel', line: ['A', 'A1'], plane: planeId(face) }, ['A', 'A1', ...face], [face]));
  checked(
    search(scene, { kind: 'planes-parallel', first: planeId(first), second: planeId(second) }, [...first, ...second], [first, second]),
  );
});

it('constructs a demanded diagonal midpoint and proves its alternate carrier without an intersection oracle', () => {
  const scene = templateScene('box', { a: '2/3', b: '7', c: 'sqrt(2)' }),
    first = ['A', 'C1'] as const,
    second = ['B', 'D1'] as const,
    point = auxiliaryId({ kind: 'midpoint', a: first[0], b: first[1] });
  const found = search(scene, { kind: 'line-position', first, second, value: 'intersecting', point }, [...first, ...second]);
  const result = checked(found);
  expect(Object.values(result.store).filter((app) => app.rule === 'construction.midpoint')).toHaveLength(1);
  expect(Object.values(result.store).some((app) => app.rule === 'section.diagonal-midpoints')).toBe(true);
  expect(Object.values(result.store).some((app) => app.rule === 'construction.line-intersection')).toBe(false);
});

it('derives an authored equal-share midline instead of declaring its parallelism from coordinates', () => {
  const scene = templateScene('pyramid', { n: '4', a: '6', h: '4' });
  scene.points.push(
    { id: 'M', name: 'M', role: 'aux', def: { kind: 'on-line', a: 'S', b: 'A', t: '2/3' } },
    { id: 'N', name: 'N', role: 'aux', def: { kind: 'on-line', a: 'S', b: 'B', t: '2/3' } },
  );
  const found = search(scene, { kind: 'line-position', first: ['M', 'N'], second: ['C', 'D'], value: 'parallel' }, ['M', 'N', 'C', 'D']);
  const result = checked(found);
  expect(Object.values(result.store).some((app) => app.rule === 'section.thales-converse')).toBe(true);
  const without = found.rules.map((rule) => (rule.id === 'section.thales-converse' ? { ...rule, check: () => null } : rule));
  expect(replay(found.workspace.snapshot, result.candidate, result.store, without, undefined, FIGURE_AUTHORITY, { context }).ok).toBe(
    false,
  );
});

it('acquires a common midpoint only for an open concurrency demand and proves its alternate carriers', () => {
  const scene = templateScene('tetrahedron', { a: '4' });
  const edges = [
    ['A', 'B'],
    ['C', 'D'],
    ['A', 'C'],
    ['B', 'D'],
    ['A', 'D'],
    ['B', 'C'],
  ] as const;
  edges.forEach(([a, b], at) => scene.points.push({ id: `M${at}`, name: `M${at}`, role: 'aux', def: { kind: 'midpoint', a, b } }));
  const segments = [
      ['M0', 'M1'],
      ['M2', 'M3'],
      ['M4', 'M5'],
    ] as const,
    point = auxiliaryId({ kind: 'midpoint', a: segments[0][0], b: segments[0][1] });
  const found = search(scene, { kind: 'segments-concurrent', segments, point }, segments.flat());
  const result = checked(found);
  expect(Object.values(result.store).some((app) => app.rule === 'position.concurrent')).toBe(true);
  expect(Object.values(result.store).filter((app) => app.rule === 'construction.midpoint')).toHaveLength(1);
  expect(found.workspace.snapshot.points[point].definition).toEqual({ kind: 'midpoint', a: 'M0', b: 'M1' });
  expect(
    Object.values(result.store).some((app) =>
      app.outputs.some(
        (claim) =>
          claim.kind === 'division' &&
          claim.point === point &&
          ((claim.a === 'M2' && claim.b === 'M3') || (claim.a === 'M3' && claim.b === 'M2')) &&
          radEq(claim.t, parseExact('1/2')),
      ),
    ),
  ).toBe(true);
});

it('keeps the authored identity returned by concurrency acquisition instead of imposing its auxiliary birth spelling', () => {
  const scene = templateScene('tetrahedron', { a: '4' });
  const edges = [
    ['A', 'B'],
    ['C', 'D'],
    ['A', 'C'],
    ['B', 'D'],
    ['A', 'D'],
    ['B', 'C'],
  ] as const;
  edges.forEach(([a, b], at) => scene.points.push({ id: `M${at}`, name: `M${at}`, role: 'aux', def: { kind: 'midpoint', a, b } }));
  scene.points.push({ id: 'Teacher', name: 'Teacher', role: 'aux', def: { kind: 'midpoint', a: 'M0', b: 'M1' } });
  const segments = [
      ['M0', 'M1'],
      ['M2', 'M3'],
      ['M4', 'M5'],
    ] as const,
    canonical = auxiliaryId({ kind: 'midpoint', a: 'M0', b: 'M1' });
  const found = search(scene, { kind: 'segments-concurrent', segments, point: canonical }, segments.flat());
  const result = checked(found),
    claim = result.store[result.candidate.root.app].outputs[result.candidate.root.output];
  expect(claim).toMatchObject({ kind: 'segments-concurrent', point: 'Teacher' });
  expect(found.workspace.snapshot.points.Teacher.origin).toBe('given');
  expect(found.workspace.snapshot.points[canonical]).toBeUndefined();
});

it('reopens an exhausted qualitative consumer for an independently offered definition without resetting checked work', () => {
  const scene = templateScene('cube', { a: '4' }),
    goal: ClaimPattern = { kind: 'parallel-directions', first: ['M', 'N'], second: ['B', 'D'] },
    found = search(scene, goal, []);
  expect(found.agenda.roots()).toEqual([]);
  expect(found.agenda.diagnostics().state).toBe('closed');
  const source = Object.keys(found.workspace.snapshot.sources)[0];
  found.workspace.intern({ kind: 'source.admit', source }, []);
  const before = found.agenda.diagnostics(),
    previous = [...found.workspace.edges],
    namespace = found.workspace.namespace;
  const offered = structuredClone(scene);
  offered.points.push(
    { id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } },
    { id: 'N', name: 'N', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'D' } },
  );
  const admitted = ordinaryConstructorFrame(declareMetricSourcePlanes(createFigureSnapshot(offered, [], {}, {}, 'definition-arena-v1')!))!;
  expect(found.agenda.admitSnapshot(refreshFigureDefinitions(found.workspace.snapshot, admitted)!).ok).toBe(true);
  while (found.agenda.diagnostics().state === 'running' && !found.agenda.roots().length) found.agenda.resume(64);
  checked(found);
  expect(found.workspace.namespace).toBe(namespace);
  previous.forEach((edge) => expect(found.workspace.edges[edge.id]).toBe(edge));
  expect(found.agenda.diagnostics().work).toBeGreaterThan(before.work);
  expect(found.workspace.snapshot.points.M.origin).toBe('given');
  expect(found.workspace.snapshot.points.N.origin).toBe('given');
});

it.each([
  ['1/2', '1/2'],
  ['1/3', '2/3'],
  ['3/2', '-1/2'],
] as const)('retains oriented equal-share transfer at %s even when the second authored carrier is reversed', (t, reversed) => {
  const scene = templateScene('box', { a: '2', b: '3', c: '5' });
  scene.points.push(
    { id: 'M', name: 'M', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t } },
    { id: 'N', name: 'N', role: 'aux', def: { kind: 'on-line', a: 'B1', b: 'B', t: reversed } },
  );
  const rules = POSITION_ADAPTER_RULES;
  const found = search(scene, { kind: 'equal-directed-segments', first: ['M', 'N'], second: ['A', 'B'] }, ['M', 'N'], [], rules);
  const result = checked(found),
    ruleId = t === '1/2' ? 'parallel.midpoint-transfer' : 'section.parallel-division-transfer';
  expect(Object.values(result.store).some((app) => app.rule === ruleId)).toBe(true);
  expect(
    replay(
      found.workspace.snapshot,
      result.candidate,
      result.store,
      rules.map((rule) => (rule.id === ruleId ? { ...rule, check: () => null } : rule)),
      undefined,
      FIGURE_AUTHORITY,
      { context },
    ).ok,
  ).toBe(false);
});
