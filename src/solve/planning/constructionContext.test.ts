import { expect, it, vi } from 'vitest';
import * as sourcePrerequisites from './metricSourcePrerequisites';
import { templateScene } from '../../test/scenes';
import { auxiliaryId, planeId } from '../claim/identity';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { proofContext } from '../claim/policy';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
import { metricDivisionLength } from '../rules/elementaryMetric';
import { admitConstructionContext } from './constructionRequests';
import { createIncrementalSearch } from './incrementalSearch';
import type { IncrementalGeometryCursor } from '../rules/incrementalGeometry';

const limits = { auxiliaries: 3, depth: 3, enumeration: 4096 };
const source = () => createFigureSnapshot(templateScene('cube', { a: '6' }), [], {}, {}, 'definition-arena-v1')!;
const definition = { kind: 'midpoint' as const, a: 'A', b: 'B' };
const point = auxiliaryId(definition);
const triple = [point, 'C', 'D'] as const;
const plane = planeId(triple);

it('admits interdependent definitions and their semantic planes as one private union', () => {
  const before = source();
  const admitted = admitConstructionContext(
    before,
    {
      points: { [point]: { origin: 'auxiliary', definition } },
      planes: { [plane]: { triple } },
    },
    limits,
  );
  expect(admitted.ok).toBe(true);
  if (!admitted.ok) return;
  expect(FIGURE_AUTHORITY.validate(admitted.snapshot)).toBe(true);
  expect(admitted.snapshot.points[point].definition).toEqual(definition);
  expect(admitted.snapshot.planes[plane]).toEqual({ triple });
  expect(before.points[point]).toBeUndefined();
  expect(before.planes[plane]).toBeUndefined();
});

it('rejects conflicting or over-budget context unions without partial admission', () => {
  const before = source();
  expect(admitConstructionContext(before, { points: { A: { origin: 'auxiliary', definition } }, planes: {} }, limits).ok).toBe(false);
  expect(
    admitConstructionContext(
      before,
      {
        points: { [point]: { origin: 'auxiliary', definition } },
        planes: { [plane]: { triple } },
      },
      { ...limits, auxiliaries: 0 },
    ).ok,
  ).toBe(false);
  expect(before.points[point]).toBeUndefined();
  expect(before.planes[plane]).toBeUndefined();
});

it('runs source row and atomic acquisition events through the same checked agenda before roots exist', () => {
  const snapshot = source(),
    context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
  const registry = [sourceAdmit];
  const workspace = createExtensibleInferenceWorkspace(snapshot, context, registry, FIGURE_AUTHORITY);
  const search = createIncrementalSearch({
    workspace,
    context,
    registry,
    authority: FIGURE_AUTHORITY,
    roots: [],
    inheritedDiscovery: false,
  });
  const original = Object.keys(snapshot.sources)[0];
  let receipt: string | null = null;
  search.addProducer('boundary', function* (): IncrementalGeometryCursor {
    receipt = yield {
      kind: 'acquire',
      request: {
        kind: 'definition-context',
        points: { [point]: { origin: 'auxiliary', definition } },
        planes: { [plane]: { triple } },
      },
    };
    yield { kind: 'row', obligation: { binding: { kind: 'source.admit', source: original }, premises: [], conditions: [] } };
  });
  while (search.state() === 'running') search.resume(8);
  expect(receipt).toBe('admitted');
  expect(workspace.snapshot.points[point]).toBeDefined();
  expect(workspace.snapshot.planes[plane]).toBeDefined();
  expect(workspace.edges.some((edge) => edge.rule === 'source.admit')).toBe(true);
  expect(search.state()).toBe('closed');
});

it('uses the original bound selector to order incomplete source demand hints after late facts arrive', () => {
  const scene = templateScene('cube', { a: '6' });
  scene.points.push({ id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
  const snapshot = createFigureSnapshot(scene, ['M'], {}, {}, 'definition-arena-v1')!;
  const context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
  const registry = [sourceAdmit, metricDivisionLength];
  const workspace = createExtensibleInferenceWorkspace(snapshot, context, registry, FIGURE_AUTHORITY);
  const search = createIncrementalSearch({
    workspace,
    context,
    registry,
    authority: FIGURE_AUTHORITY,
    roots: [],
    inheritedDiscovery: false,
    *discover() {},
  });
  const sources = Object.entries(snapshot.sources).filter(
    ([, source]) =>
      (source.claim.kind === 'division' && source.claim.point === 'M') ||
      (source.claim.kind === 'length-sq' && source.claim.segment.includes('A') && source.claim.segment.includes('B')),
  );
  search.addProducer('metric-hints', function* () {
    yield {
      kind: 'binding' as const,
      binding: { kind: 'metric.division-length' as const, point: 'M', a: 'A', b: 'B' },
      prerequisites: [{ kind: 'length-sq' as const, segment: ['A', 'B'] as const }],
    };
    for (const [source] of sources)
      yield { kind: 'row' as const, obligation: { binding: { kind: 'source.admit' as const, source }, premises: [], conditions: [] } };
  });
  while (search.state() === 'running') search.resume(8);
  const edge = workspace.edges.find((edge) => edge.rule === 'metric.division-length')!;
  expect(edge).toBeDefined();
  expect(edge.premises.map((fact) => workspace.facts[fact].kind)).toEqual(['division', 'length-sq']);
  expect(edge.outputs).toHaveLength(2);
});

it('finishes queued checked rows after a finite source proposer reaches its catalogue cap', () => {
  const snapshot = source(),
    context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
  const registry = [sourceAdmit],
    workspace = createExtensibleInferenceWorkspace(snapshot, context, registry, FIGURE_AUTHORITY);
  const search = createIncrementalSearch({
    workspace,
    context,
    registry,
    authority: FIGURE_AUTHORITY,
    roots: [],
    inheritedDiscovery: false,
  });
  search.addProducer(
    'finite-source',
    function* () {
      yield {
        kind: 'row',
        obligation: { binding: { kind: 'source.admit', source: Object.keys(snapshot.sources)[0] }, premises: [], conditions: [] },
      };
    },
    () => ({ state: 'resource', caps: ['catalogue'] }),
  );
  while (search.state() === 'running') search.resume(8);
  expect(workspace.edges).toHaveLength(1);
  expect(search.state()).toBe('bounded');
  expect(search.diagnostics().providerCaps).toContain('finite-source:catalogue');
});

it.each([
  ['A', 'B', 'C'],
  ['B', 'C', 'A'],
  ['C', 'B', 'A'],
] as const)('keeps a source plane writing order when a constructor names the same carrier as %s%s%s', (a, b, c) => {
  const triple = [a, b, c] as const,
    id = planeId(triple);
  const base = createFigureSnapshot(templateScene('cube', { a: '6' }), [], { [id]: { triple } }, {}, 'definition-arena-v1')!;
  const definition = { kind: 'foot-plane' as const, point: 'A1', plane: ['A', 'B', 'C'] as const };
  const point = auxiliaryId(definition);
  const admitted = admitConstructionContext(
    base,
    {
      points: { [point]: { origin: 'auxiliary', definition } },
      planes: { [id]: { triple: ['C', 'A', 'B'] } },
    },
    limits,
  );
  expect(admitted.ok).toBe(true);
  if (!admitted.ok) return;
  expect(admitted.snapshot.planes[id]).toEqual(base.planes[id]);
  expect(FIGURE_AUTHORITY.validate(admitted.snapshot)).toBe(true);
});

it('drains ready original rows after the optional metric catalogue reports a local cap', () => {
  const snapshot = source(),
    context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
  const registry = [sourceAdmit],
    workspace = createExtensibleInferenceWorkspace(snapshot, context, registry, FIGURE_AUTHORITY);
  const original = sourcePrerequisites.metricSourcePrerequisites;
  const indexed = vi.spyOn(sourcePrerequisites, 'metricSourcePrerequisites').mockImplementation((...args) => {
    const result = original(...args);
    return { ...result, generation: { ...result.generation, id: 'optional-metric-catalogue', capHit: true } };
  });
  try {
    const sourceId = Object.keys(snapshot.sources)[0];
    const search = createIncrementalSearch({
      workspace,
      context,
      registry,
      authority: FIGURE_AUTHORITY,
      roots: [{ kind: 'length-sq', segment: ['A', 'C'] }],
    });
    search.addProducer('ready-original-row', function* () {
      yield { kind: 'row', obligation: { binding: { kind: 'source.admit', source: sourceId }, premises: [], conditions: [] } };
    });
    while (search.state() === 'running') search.resume(8);
    expect(indexed).toHaveBeenCalled();
    expect(workspace.edges.some((edge) => edge.rule === 'source.admit')).toBe(true);
    expect(search.diagnostics().checkedTuples).toBeGreaterThan(0);
    expect(search.diagnostics().providerCaps).toContain('optional-metric-catalogue');
    expect(search.state()).toBe('bounded');
  } finally {
    indexed.mockRestore();
  }
});
