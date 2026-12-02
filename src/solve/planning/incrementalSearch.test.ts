import { expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { auxiliaryId, planeId } from '../claim/identity';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { proofContext } from '../claim/policy';
import type { ClaimPattern, PlaneRecord, Square, Triple } from '../claim/types';
import { ANGLE_RULES } from '../angles/registry';
import { FIGURE_AUTHORITY, createFigureSnapshot } from '../rules/figureSources';
import { incrementalGeometryFixtures } from './incrementalGeometryFixtures.testSupport';
import { declareMetricSourcePlanes } from './structure/metricSourceCapabilities';
import { ordinaryConstructorFrame } from './ordinaryConstructorFrame';
import type { IncrementalGeometryCursor, IncrementalGeometryView } from '../rules/incrementalGeometry';
import { createIncrementalSearch, INCREMENTAL_SEARCH_LIMITS, type IncrementalSearchLimits } from './incrementalSearch';
import { admitConstructionWorld } from './constructionRequests';

/**
 * The forward closure derives a rule's conclusion from its checked facts without a goal consumer. A test of the retained
 * consumer's wake removes that second route, so the conclusion can arrive only through the consumer's own rows.
 */
function withoutForward<T extends { readonly theorem?: object }>(rule: T): T {
  return (rule.theorem ? { ...rule, theorem: { ...rule.theorem, forwardFacts: undefined } } : rule) as T;
}

function session(fixture: (typeof incrementalGeometryFixtures)[number], limits: Partial<IncrementalSearchLimits> = {}, shared = false) {
  const input = fixture.input();
  const first = input.slots.plane1.map(({ id }) => id) as unknown as Triple;
  const second = input.slots.plane2.map(({ id }) => id) as unknown as Triple;
  const planes: Record<string, PlaneRecord> = { [planeId(first)]: { triple: first }, [planeId(second)]: { triple: second } };
  const roots: ClaimPattern[] = [{ kind: 'angle', target: { kind: 'planes', first: planeId(first), second: planeId(second) } }];
  if (shared) {
    const third: Triple = ['S', 'A', 'D'];
    planes[planeId(third)] = { triple: third };
    roots.push({ kind: 'angle', target: { kind: 'planes', first: planeId(third), second: planeId(second) } });
  }
  const snapshot = ordinaryConstructorFrame(
    declareMetricSourcePlanes(createFigureSnapshot(input.scene!, [...first, ...second], planes, {})!),
  )!;
  const context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
  // Only these original source validators read the whole point domain during source authentication.
  const stable = new Set([
    'source.admit',
    'definition.box',
    'definition.regular-base',
    'pyramid.height-direction',
    'pyramid.stated-height',
  ]);
  const workspace = createExtensibleInferenceWorkspace(
    snapshot,
    context,
    ANGLE_RULES,
    FIGURE_AUTHORITY,
    undefined,
    ANGLE_RULES.filter((rule) => stable.has(rule.id)).map((rule) => rule.check),
  );
  const search = createIncrementalSearch({
    workspace,
    authority: FIGURE_AUTHORITY,
    context,
    registry: ANGLE_RULES,
    limits: { auxiliaries: 8, ...limits },
    roots,
  });
  return { search, workspace };
}

it.each(incrementalGeometryFixtures)('retains pending consumers across recursively acquired definitions for $id', (fixture) => {
  const { search, workspace } = session(fixture);
  let diagnostic = search.diagnostics();
  while (diagnostic.state === 'running') diagnostic = search.resume(64);
  expect(search.roots().length).toBeGreaterThan(0);
  for (const fact of search.roots())
    expect(workspace.facts[fact]).toMatchObject({ kind: 'angle', value: { cosSquared: fixture.cosineSquared } });
  expect(diagnostic.reopenedConsumers).toBeGreaterThan(0);
  expect(diagnostic.sourceIndexes).toBeGreaterThan(0);
  expect(diagnostic.sourceWork).toBeGreaterThan(0);
  expect(diagnostic.suspended).toBeGreaterThanOrEqual(2);
  expect(diagnostic.wakeups + diagnostic.pending.length).toBe(diagnostic.suspended);
  expect(diagnostic.acquisitions[0].request).toMatchObject({ kind: 'definition', definition: { kind: 'midpoint' } });
  expect(diagnostic.acquisitions.some(({ request }) => request.kind === 'foot-line')).toBe(true);
  expect(diagnostic.acquisitions.every((event) => event.checkedBefore === event.checkedAfter)).toBe(true);
  expect(workspace.extensionStatistics().invalidations).toBe(0);
  expect(workspace.extensionStatistics().retainedTemplates).toBeGreaterThan(0);
});

it('keeps the same suspended theorem consumer and checked prerequisite through small resumable work slices', () => {
  const { search, workspace } = session(incrementalGeometryFixtures[0]);
  const namespace = workspace.namespace;
  while (!search.diagnostics().pending.length) search.resume(1);
  const first = search.diagnostics().pending[0];
  expect(first.request).toMatchObject({ kind: 'definition', definition: { kind: 'midpoint' } });
  expect(first.consumer).toBe(0);
  while (search.diagnostics().wakeups < 1) search.resume(1);
  while (!search.diagnostics().pending.length) search.resume(1);
  const second = search.diagnostics().pending[0];
  expect(second.consumer).not.toBe(first.consumer);
  expect(second.goal).toMatchObject({ kind: 'angle', target: { kind: 'dihedral' } });
  expect(second.request.kind).toBe('foot-line');
  // The request for the foot names the midpoint before its construction is a checked application: the consumer asks
  // for the point, and the midpoint edge is checked when the agenda reaches it.
  while (!workspace.edges.some((edge) => edge.rule === 'construction.midpoint') && search.diagnostics().state === 'running')
    search.resume(1);
  const midpoint = workspace.edges.find((edge) => edge.rule === 'construction.midpoint')!;
  expect(midpoint).toBeDefined();
  const before = search.diagnostics();
  expect(search.diagnostics()).toEqual(before);
  while (search.diagnostics().wakeups < 2) search.resume(1);
  expect(workspace.namespace).toBe(namespace);
  expect(workspace.edges[midpoint.id]).toBe(midpoint);
  expect(search.diagnostics().acquisitions[1].consumer).toBe(second.consumer);
  while (search.diagnostics().state === 'running') search.resume(1);
  const other = session(incrementalGeometryFixtures[0]);
  while (other.search.diagnostics().state === 'running') other.search.resume(64);
  expect(search.diagnostics()).toEqual(other.search.diagnostics());
  expect(workspace.edges).toEqual(other.workspace.edges);
});

it('lets two independently pending linear angles share one checked centre while acquiring different edge feet', () => {
  const { search, workspace } = session(incrementalGeometryFixtures[0], {}, true);
  while (search.diagnostics().state === 'running') search.resume(64);
  expect(search.roots()).toHaveLength(2);
  expect(search.roots().map((fact) => workspace.facts[fact])).toEqual([
    expect.objectContaining({ value: expect.objectContaining({ cosSquared: parseExact('8/25') }) }),
    expect.objectContaining({ value: expect.objectContaining({ cosSquared: parseExact('8/25') }) }),
  ]);
  const midpoints = workspace.edges.filter((edge) => edge.rule === 'construction.midpoint');
  expect(midpoints).toHaveLength(1);
  const feet = workspace.edges.filter((edge) => edge.rule === 'construction.foot-line');
  expect(feet).toHaveLength(2);
  for (const foot of feet) expect(foot.premises).toContain(midpoints[0].outputs[0]);
  expect(new Set(feet.map((edge) => edge.binding.kind === 'construction.foot-line' && edge.binding.line.join(','))).size).toBe(2);
  expect(workspace.extensionStatistics().extensions).toBe(3);
});

it('reports cumulative resource exhaustion without resetting its frontier on another resume', () => {
  const { search } = session(incrementalGeometryFixtures[0], { work: 64 });
  while (search.diagnostics().state === 'running') search.resume(1);
  const stopped = search.diagnostics();
  expect(stopped.state).toBe('bounded');
  expect(stopped.caps).toContain('work');
  expect(stopped.unresolved.length).toBeGreaterThan(0);
  expect(stopped.work).toBeLessThanOrEqual(64);
  expect(search.resume(4096)).toEqual(stopped);
});

it('wakes an exhausted theorem row when a checked partial continuation supplies only an existing-object premise', () => {
  const input = incrementalGeometryFixtures[1].input();
  const initial = ordinaryConstructorFrame(createFigureSnapshot(input.scene!, ['A', 'B', 'C', 'D'], {}, {})!)!;
  const definition = { kind: 'midpoint' as const, a: 'A', b: 'C' },
    centre = auxiliaryId(definition),
    square: Square = ['A', 'B', 'C', 'D'];
  const admitted = admitConstructionWorld(
    initial,
    { [centre]: { origin: 'auxiliary', definition, preferredName: 'O' } },
    initial.constructors!.limits,
  );
  if (!admitted.ok) throw Error(admitted.reason);
  const context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
  const registry = ANGLE_RULES.filter((rule) =>
    ['definition.box', 'construction.midpoint', 'square.centre', 'square.diagonals'].includes(rule.id),
  ).map(withoutForward);
  const workspace = createExtensibleInferenceWorkspace(
    admitted.snapshot,
    context,
    registry,
    FIGURE_AUTHORITY,
    undefined,
    registry.filter((rule) => rule.id === 'definition.box').map((rule) => rule.check),
  );
  const box = workspace.intern({ kind: 'definition.box', source: 'figure' }, [])!;
  const division = workspace.intern({ kind: 'construction.midpoint', point: centre, a: 'A', b: 'C' }, [])!;
  const squareFact = box.edge.outputs.find(
    (fact) =>
      workspace.facts[fact].kind === 'square' &&
      (workspace.facts[fact] as { cycle: readonly string[] }).cycle.join(',') === square.join(','),
  )!;
  const root: ClaimPattern = { kind: 'orthogonal-directions', first: ['A', 'C'], second: ['B', 'D'] };
  function* discover({ goal }: IncrementalGeometryView): IncrementalGeometryCursor {
    if (goal.kind === 'orthogonal-directions')
      yield {
        kind: 'row',
        obligation: {
          binding: { kind: 'square.diagonals', square, centre },
          premises: [
            { kind: 'square', cycle: square },
            { kind: 'centre', square, point: centre },
          ],
          conditions: [],
        },
      };
  }
  const search = createIncrementalSearch({
    workspace,
    roots: [root],
    context,
    registry,
    authority: FIGURE_AUTHORITY,
    discover,
    inheritedDiscovery: false,
  });
  while (search.diagnostics().state === 'running') search.resume(16);
  expect(search.diagnostics().state).toBe('closed');
  expect(search.roots()).toEqual([]);
  const before = search.diagnostics(),
    snapshot = workspace.snapshot,
    templates = [...workspace.edges];
  // This imports the centre only. The requested perpendicularity must still be
  // derived by the already retained square-diagonals consumer.
  expect(workspace.intern({ kind: 'square.centre', square, centre }, [squareFact, division.edge.outputs[0]])).not.toBeNull();
  search.observeCheckedFacts();
  expect(search.diagnostics().state).toBe('running');
  expect(workspace.snapshot).toBe(snapshot);
  expect(search.roots()).toEqual([]);
  while (search.diagnostics().state === 'running') search.resume(16);
  expect(search.roots()).toHaveLength(1);
  expect(search.diagnostics().checkedTuples).toBeGreaterThan(before.checkedTuples);
  templates.forEach((template) => expect(workspace.edges[template.id]).toBe(template));
});

it.each(['package', 'source-provider'] as const)(
  'wakes an already exhausted %s consumer when an independently demanded helper arrives late',
  (kind) => {
    const input = incrementalGeometryFixtures[kind === 'package' ? 1 : 0].input();
    const snapshot = ordinaryConstructorFrame(
      declareMetricSourcePlanes(createFigureSnapshot(input.scene!, ['A', 'B', 'C', 'D'], {}, {})!),
    )!;
    const context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
    const square: Square = ['A', 'B', 'C', 'D'];
    const definition = { kind: 'midpoint' as const, a: 'A', b: 'C' };
    const helper = auxiliaryId(definition);
    const root: ClaimPattern =
      kind === 'package'
        ? { kind: 'orthogonal-directions', first: ['A', 'C'], second: ['B', 'D'] }
        : { kind: 'centre', square, point: helper };
    // The diagonal is no given: the search opens the goals of a given fact no further, so a given side would never demand the helper.
    const trigger: ClaimPattern = { kind: 'length-sq', segment: ['A', 'C'] };
    const registry = ANGLE_RULES.filter((rule) =>
      ['source.admit', 'definition.box', 'definition.regular-base', 'construction.midpoint', 'square.centre', 'square.diagonals'].includes(
        rule.id,
      ),
    );
    const workspace = createExtensibleInferenceWorkspace(
      snapshot,
      context,
      registry,
      FIGURE_AUTHORITY,
      undefined,
      registry.filter((rule) => ['source.admit', 'definition.box', 'definition.regular-base'].includes(rule.id)).map((rule) => rule.check),
    );
    let exhaustedRootVisits = 0;
    function* discover(view: IncrementalGeometryView): IncrementalGeometryCursor {
      const goal = view.goal,
        present = !!view.snapshot().points[helper];
      if (goal.kind === 'length-sq' && !present) {
        yield { kind: 'acquire', request: { kind: 'definition', definition } };
        return;
      }
      if (kind !== 'package') return;
      if (goal.kind === 'orthogonal-directions') {
        if (!present) {
          exhaustedRootVisits++;
          return;
        }
        yield {
          kind: 'row',
          obligation: {
            binding: { kind: 'square.diagonals', square, centre: helper },
            premises: [
              { kind: 'square', cycle: square },
              { kind: 'centre', square, point: helper },
            ],
            conditions: [],
          },
        };
      } else if (goal.kind === 'square') {
        yield { kind: 'row', obligation: { binding: { kind: 'definition.box', source: 'figure' }, premises: [], conditions: [] } };
      } else if (goal.kind === 'centre') {
        yield {
          kind: 'row',
          obligation: {
            binding: { kind: 'square.centre', square, centre: helper },
            premises: [
              { kind: 'square', cycle: square },
              { kind: 'division', point: helper, a: 'A', b: 'C', t: parseExact('1/2') },
            ],
            conditions: [],
          },
        };
      }
    }
    const search = createIncrementalSearch({
      workspace,
      roots: [root, trigger],
      context,
      authority: FIGURE_AUTHORITY,
      registry,
      discover,
      ...(kind === 'package' ? { inheritedDiscovery: false as const } : {}),
    });
    while (!search.diagnostics().pending.length && search.diagnostics().state === 'running') search.resume(1);
    expect(search.diagnostics().pending.length).toBeGreaterThan(0);
    expect(workspace.snapshot.points[helper]).toBeUndefined();
    expect(search.roots().some((fact) => workspace.facts[fact].kind === root.kind)).toBe(false);
    expect(search.diagnostics().exhaustedConsumers).toBeGreaterThan(0);
    const namespace = workspace.namespace;
    while (search.diagnostics().state === 'running') search.resume(1);
    expect(workspace.namespace).toBe(namespace);
    expect(search.diagnostics().reopenedConsumers).toBeGreaterThan(0);
    // The package consumer receives the late helper as a counted row; the source-provider one, as the forward closure
    // of the checked square-centre theorem that reads the same helper.
    const diagnostics = search.diagnostics();
    expect(kind === 'package' ? diagnostics.deltaRows : diagnostics.deltaRows + diagnostics.forwardDispatches).toBeGreaterThan(0);
    expect(search.roots().some((fact) => workspace.facts[fact].kind === root.kind)).toBe(true);
    if (kind === 'package') expect(exhaustedRootVisits).toBe(1);
    else expect(search.diagnostics().sourceIndexes).toBe(2);
  },
);

it('resumes a frontier stopped at its work limit although a source producer ended at its own cap', () => {
  const { search, workspace } = session(incrementalGeometryFixtures[0], { work: 512 });
  search.addProducer(
    'capped-walk',
    function* (): IncrementalGeometryCursor {},
    () => ({ state: 'resource', caps: ['states'] }),
  );
  let diagnostic = search.diagnostics();
  while (diagnostic.state === 'running') diagnostic = search.resume(64);
  expect(diagnostic.caps).toContain('work');
  expect(diagnostic.providerCaps).toEqual(['capped-walk:states']);
  const stopped = diagnostic.work;
  search.widenLimits({ work: INCREMENTAL_SEARCH_LIMITS.work });
  expect(search.state()).toBe('running');
  while (search.state() === 'running') diagnostic = search.resume(64);
  // The producer's cap still stands: the drained agenda ends bounded, with what the frontier held proved.
  expect(diagnostic.state).toBe('bounded');
  expect(diagnostic.work).toBeGreaterThan(stopped);
  expect(search.roots().length).toBeGreaterThan(0);
  for (const fact of search.roots()) expect(workspace.facts[fact]).toMatchObject({ kind: 'angle' });
});

it('runs a structural quantity join before a general fact-driven enumerator', async () => {
  const { metricPythagoras, metricPythagorasLeg } = await import('../rules/pilotMetric');
  const { templateScene } = await import('../../test/scenes');
  const visits: string[] = [];
  const registry = [
    {
      ...metricPythagoras,
      backward: undefined,
      theorem: {
        ...metricPythagoras.theorem!,
        *inverse() {
          visits.push('structural');
        },
      },
    },
    {
      ...metricPythagorasLeg,
      theorem: {
        ...metricPythagorasLeg.theorem!,
        backwardEarly: undefined,
        inverse: undefined,
        reads: undefined,
        backwardFacts: true as const,
      },
      *backward(view: Parameters<NonNullable<typeof metricPythagorasLeg.backward>>[0]) {
        visits.push('general');
        while (view.spend()) {
          /* A large original role enumeration consumes this slice. */
        }
      },
    },
  ];
  const snapshot = ordinaryConstructorFrame(createFigureSnapshot(templateScene('cube', { a: '4' }), [], {}, {}, 'definition-arena-v1')!)!;
  const context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
  const workspace = createExtensibleInferenceWorkspace(snapshot, context, registry, FIGURE_AUTHORITY);
  const search = createIncrementalSearch({
    workspace,
    context,
    registry,
    authority: FIGURE_AUTHORITY,
    roots: [{ kind: 'length-sq', segment: ['B', 'C1'] }],
    limits: { work: 128 },
  });
  while (search.diagnostics().state === 'running') search.resume(16);
  expect(visits[0]).toBe('structural');
});

it('offers original relational roles before generic geometry and preserves the requested target hint', async () => {
  const { metricPythagoras } = await import('../rules/pilotMetric');
  const { templateScene } = await import('../../test/scenes');
  const visits: string[] = [];
  const root: ClaimPattern = { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'D'] };
  const registry = [
    {
      ...metricPythagoras,
      theorem: undefined,
      backwardKinds: ['orthogonal-directions' as const],
      *backward() {
        visits.push('original-role');
      },
    },
  ];
  const snapshot = ordinaryConstructorFrame(createFigureSnapshot(templateScene('cube', { a: '4' }), [], {}, {}, 'definition-arena-v1')!)!;
  const context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
  const workspace = createExtensibleInferenceWorkspace(snapshot, context, registry, FIGURE_AUTHORITY);
  function* discover(view: IncrementalGeometryView): IncrementalGeometryCursor {
    expect(view.requestedGoals?.()).toEqual([root]);
    visits.push('generic');
    while (!view.spend()) yield { kind: 'checkpoint' };
  }
  const search = createIncrementalSearch({
    workspace,
    context,
    registry,
    authority: FIGURE_AUTHORITY,
    roots: [root],
    discover,
    limits: { work: 128 },
  });
  while (search.diagnostics().state === 'running') search.resume(16);
  expect(visits.slice(0, 2)).toEqual(['original-role', 'generic']);
});

it('does not wake an inverse which has not inspected checked facts', async () => {
  const { metricPythagoras, metricPythagorasLeg } = await import('../rules/pilotMetric');
  const { templateScene } = await import('../../test/scenes');
  const snapshot = ordinaryConstructorFrame(createFigureSnapshot(templateScene('cube', { a: '4' }), [], {}, {}, 'definition-arena-v1')!)!;
  const source = Object.entries(snapshot.sources).find(([, item]) => item.claim.kind === 'length-sq')![0];
  let unrelatedVisits = 0;
  function* reading(view: IncrementalGeometryView): IncrementalGeometryCursor {
    view.factsOfKinds?.('length-sq');
    for (let i = 0; i < 1000; i++) {
      while (!view.spend()) yield { kind: 'checkpoint' };
      yield { kind: 'row', obligation: { binding: { kind: 'source.admit', source }, premises: [], conditions: [] } };
    }
  }
  function* unread(): IncrementalGeometryCursor {
    unrelatedVisits++;
  }
  const registry = [
    ANGLE_RULES.find((rule) => rule.id === 'source.admit')!,
    {
      ...metricPythagoras,
      backward: undefined,
      theorem: { ...metricPythagoras.theorem!, inverse: reading, reads: ['length-sq'] as const },
    },
    {
      ...metricPythagorasLeg,
      backward: undefined,
      theorem: { ...metricPythagorasLeg.theorem!, inverse: unread, reads: ['length-sq'] as const },
    },
  ];
  const context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
  const workspace = createExtensibleInferenceWorkspace(snapshot, context, registry, FIGURE_AUTHORITY);
  const search = createIncrementalSearch({
    workspace,
    context,
    registry,
    authority: FIGURE_AUTHORITY,
    roots: [{ kind: 'length-sq', segment: ['B', 'C1'] }],
    limits: { work: 256 },
  });
  while (search.diagnostics().state === 'running') search.resume(16);
  expect(workspace.facts.some((claim) => claim.kind === 'length-sq')).toBe(true);
  expect(search.diagnostics().factDispatches).toBeGreaterThan(0);
  expect(unrelatedVisits).toBe(0);
});
