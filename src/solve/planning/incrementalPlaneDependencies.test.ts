import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { planeId } from '../claim/identity';
import { factShape } from '../claim/factShape';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { extractionStats, extractInference } from '../claim/inferenceExtraction';
import { obligationDependencies } from '../claim/objectDependencies';
import { PILOT_PROOF_CONTEXT as context } from '../claim/policy';
import { replay } from '../claim/replay';
import type { BackwardObligation, ClaimPattern, RuleRegistry, Triple } from '../claim/types';
import { definitionBox } from '../rules/definitionBoxPrism';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import type { IncrementalGeometryCursor, IncrementalGeometryView } from '../rules/incrementalGeometry';
import { ordinarySourceChecks } from '../rules/ordinarySourceChecks';
import { sourceAdmit } from '../rules/pilotSources';
import { createIncrementalSearch } from './incrementalSearch';
import { ordinaryConstructorFrame } from './ordinaryConstructorFrame';

const triple: Triple = ['A', 'B', 'C'],
  plane = planeId(triple),
  target: ClaimPattern = { kind: 'orthogonal-directions', first: ['A', 'A1'], second: ['A', 'B'] },
  obligation: BackwardObligation = {
    binding: { kind: 'definition.box', source: 'figure', planes: [plane] },
    premises: [],
    conditions: [],
  };
function session(missingChecker = false) {
  const snapshot = ordinaryConstructorFrame(createFigureSnapshot(templateScene('cube', { a: '6' }), [], {}, {}, 'definition-arena-v1')!)!;
  const registry: RuleRegistry = [sourceAdmit, missingChecker ? { ...definitionBox, check: () => null } : definitionBox];
  const workspace = createExtensibleInferenceWorkspace(
    snapshot,
    context,
    registry,
    FIGURE_AUTHORITY,
    undefined,
    ordinarySourceChecks(registry),
  );
  const source = Object.keys(snapshot.sources)[0];
  workspace.intern({ kind: 'source.admit', source }, []);
  let visits = 0;
  function* discover(view: IncrementalGeometryView): IncrementalGeometryCursor {
    if (view.goal.kind === 'orthogonal-directions') {
      visits++;
      yield { kind: 'row', obligation };
    } else if (view.goal.kind === 'noncollinear') {
      // Independent ordinary work lets the already offered source consumer exhaust before the carrier request.
      for (let at = 0; at < 3; at++) {
        if (!view.spend()) return;
        yield { kind: 'row', obligation: { binding: { kind: 'source.admit', source }, premises: [], conditions: [] } };
      }
      yield { kind: 'acquire', request: { kind: 'plane', triple } };
    }
  }
  const search = createIncrementalSearch({
    workspace,
    context,
    registry,
    authority: FIGURE_AUTHORITY,
    roots: [target, { kind: 'noncollinear', triangle: ['A', 'B', 'D'] }],
    discover,
    inheritedDiscovery: false,
  });
  return { workspace, search, registry, visits: () => visits };
}
function drain(search: ReturnType<typeof createIncrementalSearch>) {
  while (search.diagnostics().state === 'running') search.resume(32);
}

it('wakes an exhausted original consumer through a typed late plane footprint without adding any point or restarting its source owner', () => {
  const { workspace, search, registry, visits } = session();
  while (!search.diagnostics().pending.length) search.resume(1);
  expect(search.diagnostics().exhaustedConsumers).toBeGreaterThan(0);
  expect(search.roots()).toEqual([]);
  expect(workspace.snapshot.planes[plane]).toBeUndefined();
  const before = search.diagnostics(),
    old = [...workspace.edges],
    points = workspace.snapshot.points,
    source = workspace.source,
    namespace = workspace.namespace;
  drain(search);
  expect(search.diagnostics().state).toBe('closed');
  expect(search.roots()).toHaveLength(1);
  expect(factShape(workspace.facts[search.roots()[0]])).toBe(factShape(target));
  expect(workspace.snapshot.points).toBe(points);
  expect(workspace.source).toBe(source);
  expect(workspace.namespace).toBe(namespace);
  expect(workspace.snapshot.planes[plane]).toEqual({ triple });
  expect(obligationDependencies(workspace.snapshot, obligation, registry)).toMatchObject({ complete: true, planes: [plane] });
  old.forEach((edge) => expect(workspace.edges[edge.id]).toBe(edge));
  // The reopened consumer proves the relation, and a relation goal that holds a fact opens no further derivation.
  expect(visits()).toBeGreaterThan(0);
  expect(search.diagnostics().reopenedConsumers).toBeGreaterThan(before.reopenedConsumers);
  expect(search.diagnostics().deltaRows).toBeGreaterThan(0);
  expect(search.diagnostics().work).toBeGreaterThan(before.work);
  expect(search.diagnostics().acquisitions).toContainEqual(expect.objectContaining({ request: { kind: 'plane', triple }, point: plane }));
  expect(workspace.extensionStatistics().invalidations).toBe(0);
  const support = [
    ...extractInference(workspace, search.roots(), { depth: 8, queueLimit: 64, stats: extractionStats(), spend: () => true }),
  ].find(Boolean)!;
  const concrete = workspace.materialize(support);
  expect(replay(workspace.snapshot, concrete.candidate, concrete.store, registry, {}, FIGURE_AUTHORITY, { context }).ok).toBe(true);
  expect(
    replay(
      workspace.snapshot,
      concrete.candidate,
      concrete.store,
      registry.filter((rule) => rule.id !== definitionBox.id),
      {},
      FIGURE_AUTHORITY,
      { context },
    ).ok,
  ).toBe(false);
});

it('keeps the late carrier result unproved when its original checker refuses the discovery proposal', () => {
  const { workspace, search } = session(true);
  drain(search);
  expect(workspace.snapshot.planes[plane]).toEqual({ triple });
  expect(search.diagnostics().reopenedConsumers).toBeGreaterThan(0);
  expect(search.diagnostics().deltaRows).toBeGreaterThan(0);
  expect(search.roots()).toEqual([]);
  expect(workspace.edges.every((edge) => edge.rule !== definitionBox.id)).toBe(true);
});
