import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { activateFigureDefinition, figureDefinitionArena, refreshFigureDefinitions } from '../rules/figureDefinitionArena';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { proofContext } from '../claim/policy';
import { createIncrementalSearch } from './incrementalSearch';
import { ordinaryConstructorFrame } from './ordinaryConstructorFrame';
import { declareMetricSourcePlanes } from './structure/metricSourceCapabilities';
import { MEASURE_RULES } from '../measures/registry';
import { incrementalGeometry, type IncrementalGeometryView } from '../rules/incrementalGeometry';
import type { Scene } from '../../model/types';
import type { ProofSnapshot } from '../claim/types';
import { parseExact } from '../../math/parse';

const context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
function source(scene: Scene) {
  return ordinaryConstructorFrame(declareMetricSourcePlanes(createFigureSnapshot(scene, [], {}, {}, 'definition-arena-v1')!))!;
}
function drain(search: ReturnType<typeof createIncrementalSearch>) {
  while (search.diagnostics().state === 'running') search.resume(64);
}
function arena(snapshot: ProofSnapshot, registry = MEASURE_RULES) {
  return createExtensibleInferenceWorkspace(
    snapshot,
    context,
    registry,
    FIGURE_AUTHORITY,
    undefined,
    registry.filter((rule) => ['source.admit', 'definition.box'].includes(rule.id)).map((rule) => rule.check),
  );
}

it('retries a failed acquisition after an independent eligible helper is offered to its exhausted consumer', () => {
  const scene = templateScene('cube', { a: '6' }),
    workspace = arena(source(scene));
  const search = createIncrementalSearch({
    workspace,
    authority: FIGURE_AUTHORITY,
    context,
    registry: MEASURE_RULES,
    roots: [{ kind: 'on-line', point: 'K', line: ['A', 'C'] }],
    *discover(view: IncrementalGeometryView) {
      if (view.goal.kind === 'on-line' && view.goal.point === 'K')
        yield { kind: 'acquire' as const, request: { kind: 'authored-point' as const, point: 'K' } };
      yield* incrementalGeometry(view);
    },
  });
  const originalSource = Object.keys(workspace.snapshot.sources)[0];
  workspace.intern({ kind: 'source.admit', source: originalSource }, []);
  drain(search);
  expect(search.diagnostics().state).toBe('closed');
  expect(search.roots()).toEqual([]);
  expect(search.diagnostics().acquisitions.some((event) => event.point === null)).toBe(true);
  const oldEdges = [...workspace.edges],
    before = search.diagnostics();
  const offered = structuredClone(scene);
  offered.points.push({ id: 'K', name: 'Teacher', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
  const refreshed = refreshFigureDefinitions(workspace.snapshot, source(offered))!;
  expect(refreshed.points.K).toBeUndefined();
  expect(figureDefinitionArena(refreshed).entries.K.name).toBe('Teacher');
  expect(search.admitSnapshot(refreshed).ok).toBe(true);
  drain(search);
  expect(search.roots().length).toBeGreaterThan(0);
  expect(workspace.snapshot.points.K).toMatchObject({ origin: 'given', name: 'Teacher' });
  oldEdges.forEach((edge) => expect(workspace.edges[edge.id]).toBe(edge));
  expect(search.diagnostics().work).toBeGreaterThan(before.work);
  expect(search.diagnostics().acquisitions.filter((event) => event.request.kind === 'authored-point' && event.point === 'K')).toHaveLength(
    1,
  );
});

it('keeps an invalid independent definition outside the eligible and active domains', () => {
  const scene = templateScene('cube', { a: '6' });
  scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'Missing', b: 'C' } });
  const snapshot = source(scene);
  expect(figureDefinitionArena(snapshot).rejected).toContain('K');
  expect(activateFigureDefinition(snapshot, 'K')).toBeNull();
  const workspace = arena(snapshot),
    search = createIncrementalSearch({
      workspace,
      context,
      authority: FIGURE_AUTHORITY,
      registry: MEASURE_RULES,
      roots: [{ kind: 'on-line', point: 'K', line: ['A', 'C'] }],
    });
  drain(search);
  expect(search.roots()).toEqual([]);
  expect(workspace.snapshot.points.K).toBeUndefined();
});

it.each(['depth', 'rows', 'facts'] as const)(
  'continues complete package obligations after widening %s without a new object',
  (boundary) => {
    const registry = MEASURE_RULES.filter((rule) => ['source.admit', 'definition.box', 'metric.pythagoras'].includes(rule.id));
    expect(registry.find((rule) => rule.id === 'metric.pythagoras')!.theorem?.dependencies).toBeDefined();
    const workspace = arena(source(templateScene('box', { a: '6', b: '4', c: '3' })), registry);
    const points = workspace.snapshot.points,
      namespace = workspace.namespace;
    const search = createIncrementalSearch({
      workspace,
      context,
      authority: FIGURE_AUTHORITY,
      registry,
      roots: [{ kind: 'length-sq', segment: ['A', 'C'] }],
      limits: boundary === 'depth' ? { depth: 1 } : boundary === 'rows' ? { rows: 1 } : { facts: 1 },
      *discover() {},
    });
    drain(search);
    expect(search.roots()).toEqual([]);
    const before = search.diagnostics(),
      old = [...workspace.edges];
    search.widenLimits({ depth: 5, rows: 2048, facts: 512 });
    drain(search);
    expect(search.roots().length).toBeGreaterThan(0);
    expect(workspace.facts[search.roots()[0]]).toMatchObject({ kind: 'length-sq', value: parseExact('52') });
    expect(workspace.namespace).toBe(namespace);
    expect(workspace.snapshot.points).toBe(points);
    old.forEach((edge) => expect(workspace.edges[edge.id]).toBe(edge));
    expect(search.diagnostics().work).toBeGreaterThan(before.work);
  },
);

it('retries rejected checker tuples after domain growth while reusing successful tuples', () => {
  const original = MEASURE_RULES.find((rule) => rule.id === 'metric.pythagoras')!;
  const registry = MEASURE_RULES.filter((rule) => ['source.admit', 'definition.box', 'metric.pythagoras'].includes(rule.id)).map((rule) =>
    rule.id === original.id
      ? {
          ...rule,
          check: (
            snapshot: Parameters<typeof rule.check>[0],
            binding: Parameters<typeof rule.check>[1],
            premises: Parameters<typeof rule.check>[2],
          ) => (snapshot.points.K ? original.check(snapshot, binding, premises) : null),
        }
      : rule,
  );
  const scene = templateScene('box', { a: '6', b: '4', c: '3' });
  scene.points.push({ id: 'K', name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
  const workspace = arena(source(scene), registry);
  const search = createIncrementalSearch({
    workspace,
    context,
    authority: FIGURE_AUTHORITY,
    registry,
    roots: [{ kind: 'length-sq', segment: ['A', 'C'] }],
    *discover() {},
  });
  drain(search);
  expect(search.roots()).toEqual([]);
  const before = search.diagnostics(),
    old = [...workspace.edges];
  const activated = activateFigureDefinition(workspace.snapshot, 'K')!;
  expect(search.admitSnapshot(activated).ok).toBe(true);
  drain(search);
  expect(search.roots().length).toBeGreaterThan(0);
  old.forEach((edge) => expect(workspace.edges[edge.id]).toBe(edge));
  expect(search.diagnostics().checkedTuples).toBeGreaterThan(before.checkedTuples);
  expect(workspace.edges.filter((edge) => old.some((previous) => previous.key === edge.key))).toHaveLength(old.length);
});
