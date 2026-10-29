import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { auxiliaryId, factKey, planeId, stableKey } from '../claim/identity';
import { factShape } from '../claim/factShape';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { extractInference, extractionStats } from '../claim/inferenceExtraction';
import { replay } from '../claim/replay';
import { proofContext } from '../claim/policy';
import type { ClaimPattern, RuleBinding, RuleRegistry, Triple } from '../claim/types';
import { definitionBox, sourceDeclarationPlanes } from '../rules/definitionBoxPrism';
import { FIGURE_AUTHORITY, createFigureSnapshot } from '../rules/figureSources';
import { incidenceAffine, incidenceDefinition } from '../rules/pilotIncidence';
import { PARALLEL_PROJECTION_RULES, projectionParallelDivision } from '../rules/parallelProjection';
import { positionNativeOutside } from '../rules/positions';
import { ordinarySourceChecks } from '../rules/ordinarySourceChecks';
import { sourceAdmit } from '../rules/pilotSources';
import { ordinaryConstructorFrame } from './ordinaryConstructorFrame';
import { createIncrementalSearch } from './incrementalSearch';

const context = proofContext({ chapter: 'parallelism', method: 'synthetic', allowBeyondSyllabus: false });
function fixture(share: '1' | '1/2', missingChecker = false) {
  const scene = templateScene('cube', { a: '6' });
  scene.points.push({ id: 'P', name: 'Teacher P', role: 'aux', def: { kind: 'on-line', a: 'A1', b: 'B1', t: share } });
  const triple: Triple = ['A', 'B', 'C'],
    base = planeId(triple),
    frontTriple: Triple = ['A', 'B', 'B1'],
    front = planeId(frontTriple),
    definition = { kind: 'parallel-plane-intersection' as const, through: 'P', direction: ['A', 'A1'] as const, plane: triple },
    point = auxiliaryId(definition),
    snapshot = ordinaryConstructorFrame(
      createFigureSnapshot(
        scene,
        ['P'],
        {
          [base]: { triple },
          [front]: { triple: frontTriple },
        },
        { [point]: { origin: 'auxiliary', definition } },
        'definition-arena-v1',
      )!,
    )!;
  const registry: RuleRegistry = [
    sourceAdmit,
    definitionBox,
    incidenceDefinition,
    positionNativeOutside,
    ...PARALLEL_PROJECTION_RULES,
    missingChecker ? { ...incidenceAffine, check: () => null } : incidenceAffine,
  ];
  const workspace = createExtensibleInferenceWorkspace(
    snapshot,
    context,
    registry,
    FIGURE_AUTHORITY,
    undefined,
    ordinarySourceChecks(registry),
  );
  const intern = (binding: RuleBinding) => {
    const rule = registry.find((candidate) => candidate.id === binding.kind)!;
    const proposal = [
      ...rule.propose({
        snapshot: workspace.snapshot,
        facts: workspace.facts.map((claim) => ({ claim, key: factKey(claim) })),
        requestedBindings: [binding],
        spend: () => true,
      }),
    ].find((candidate) => stableKey(candidate.binding) === stableKey(binding));
    if (!proposal) throw Error(`No original proposal for ${binding.kind}`);
    const result = workspace.intern(
      binding,
      proposal.premises.map((key) => workspace.fact(key)!),
    );
    if (!result) throw Error(`Original check rejected ${binding.kind}`);
    return result;
  };
  intern({ kind: 'source.admit', source: 'definition.P' });
  intern({ kind: 'definition.box', source: 'figure', planes: sourceDeclarationPlanes(snapshot) });
  for (const carrier of [base, front])
    for (const member of ['A', 'B']) intern({ kind: 'incidence.definition', point: member, carrier: { kind: 'plane', plane: carrier } });
  intern({ kind: 'incidence.definition', point: 'A1', carrier: { kind: 'line', line: ['A', 'A1'] } });
  intern({ kind: 'incidence.definition', point: 'B', carrier: { kind: 'line', line: ['B', 'C'] } });
  intern({ kind: 'position.native-outside', point: 'A1', plane: base, face: ['A', 'B', 'C', 'D'] });
  intern({ kind: 'construction.parallel-plane-intersection', point, through: 'P', direction: ['A', 'A1'], plane: base });
  const goal: ClaimPattern = share === '1' ? { kind: 'on-line', point, line: ['B', 'C'] } : { kind: 'in-plane', point, plane: front };
  const search = createIncrementalSearch({
    workspace,
    context,
    registry,
    authority: FIGURE_AUTHORITY,
    roots: [goal],
    inheritedDiscovery: false,
    *discover() {},
  });
  const late = () =>
    intern({
      kind: 'projection.parallel-division',
      point: 'P',
      a: 'A1',
      b: 'B1',
      foot: point,
      firstFoot: 'A',
      secondFoot: 'B',
      direction: ['A', 'A1'],
      plane: base,
    });
  return { workspace, registry, search, late, goal, point };
}
function drain(search: ReturnType<typeof createIncrementalSearch>) {
  while (search.diagnostics().state === 'running') search.resume(32);
}

it.each(['1', '1/2'] as const)(
  'uses a late original projected division at share %s independently of the point definition to derive another carrier membership',
  (share) => {
    const { workspace, registry, search, late, goal, point } = fixture(share);
    expect(workspace.snapshot.points[point].definition.kind).toBe('parallel-plane-intersection');
    drain(search);
    expect(search.diagnostics().state).toBe('closed');
    expect(search.roots()).toEqual([]);
    const prior = [...workspace.edges],
      snapshot = workspace.snapshot,
      namespace = workspace.namespace,
      before = search.diagnostics();
    const projected = late();
    expect(projected.edge.outputs.some((fact) => workspace.facts[fact].kind === 'division')).toBe(true);
    expect(projected.edge.outputs.some((fact) => factShape(workspace.facts[fact]) === factShape(goal))).toBe(false);
    search.observeCheckedFacts();
    drain(search);
    expect(search.roots()).toHaveLength(1);
    expect(factShape(workspace.facts[search.roots()[0]])).toBe(factShape(goal));
    expect(workspace.snapshot).toBe(snapshot);
    expect(workspace.namespace).toBe(namespace);
    prior.forEach((edge) => expect(workspace.edges[edge.id]).toBe(edge));
    expect(search.diagnostics().work).toBeGreaterThan(before.work);
    const support = [
      ...extractInference(workspace, search.roots(), { depth: 16, queueLimit: 128, stats: extractionStats(), spend: () => true }),
    ].find(Boolean)!;
    const concrete = workspace.materialize(support);
    expect(replay(snapshot, concrete.candidate, concrete.store, registry, {}, FIGURE_AUTHORITY, { context }).ok).toBe(true);
    expect(
      replay(
        snapshot,
        concrete.candidate,
        concrete.store,
        registry.filter((rule) => rule.id !== incidenceAffine.id),
        {},
        FIGURE_AUTHORITY,
        { context },
      ).ok,
    ).toBe(false);
  },
);

it('keeps a projected division insufficient when the original affine incidence checker refuses', () => {
  const { workspace, search, late } = fixture('1/2', true);
  drain(search);
  late();
  search.observeCheckedFacts();
  drain(search);
  expect(search.roots()).toEqual([]);
  expect(workspace.edges.some((edge) => edge.rule === projectionParallelDivision.id)).toBe(true);
  expect(workspace.edges.some((edge) => edge.rule === incidenceAffine.id)).toBe(false);
});
