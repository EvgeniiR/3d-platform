import { expect, it } from 'vitest';
import { stableKey } from '../claim/identity';
import { templateScene } from '../../test/scenes';
import type { InferenceSupportRef } from '../claim/inferenceExtraction';
import { liveFixtureSupports } from '../claim/ordinaryFixture.testSupport';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { createIncrementalSearch } from '../planning/incrementalSearch';
import { ordinaryDiscovery } from '../planning/ordinaryDiscovery';
import { ordinaryConstructorFrame } from '../planning/ordinaryConstructorFrame';
import { declareMetricSourcePlanes } from '../planning/structure/metricSourceCapabilities';
import { proofContext } from '../claim/policy';
import { FIGURE_AUTHORITY, createFigureSnapshot } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { ordinarySourceChecks } from '../rules/ordinarySourceChecks';

it('opens a normal-section carrier from declared operands without a prepared proof chain', () => {
  const scene = templateScene('cube', { a: '6' });
  scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
  scene.points.push({ id: 'H', name: 'H', role: 'aux', def: { kind: 'foot-line', point: 'A', a: 'C1', b: 'O' } });
  const source = ordinaryConstructorFrame(
    declareMetricSourcePlanes(createFigureSnapshot(scene, ['A', 'H', 'B', 'D'], {}, {}, 'definition-arena-v1')!),
  )!;
  const context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
  const workspace = createExtensibleInferenceWorkspace(
    source,
    context,
    POINT_PLANE_RULES,
    FIGURE_AUTHORITY,
    undefined,
    ordinarySourceChecks(POINT_PLANE_RULES),
  );
  const search = createIncrementalSearch({
    workspace,
    context,
    registry: POINT_PLANE_RULES,
    authority: FIGURE_AUTHORITY,
    roots: [{ kind: 'orthogonal-directions', first: ['A', 'H'], second: ['B', 'D'] }],
    discover: ordinaryDiscovery,
    limits: { work: 12288, depth: 32, auxiliaries: 8 },
  });
  while (search.diagnostics().state === 'running' && !search.roots().length) search.resume(64);
  expect(search.roots().length, stableKey(search.diagnostics())).toBeGreaterThan(0);
  expect(search.diagnostics().acquisitions[0].request).toEqual({ kind: 'plane', triple: ['A', 'C', 'C1'] });
  let support: InferenceSupportRef | undefined;
  for (const candidate of liveFixtureSupports(workspace, search.roots(), {
    depth: 32,
  }))
    if (candidate) {
      support = candidate;
      break;
    }
  expect(support).toBeDefined();
  const concrete = workspace.materialize(support!);
  const checked = replay(workspace.snapshot, concrete.candidate, concrete.store, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
    context,
  });
  expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
  expect(
    replay(
      workspace.snapshot,
      concrete.candidate,
      concrete.store,
      POINT_PLANE_RULES.filter((rule) => rule.id !== 'perpendicular.two-directions'),
      undefined,
      FIGURE_AUTHORITY,
      { context },
    ).ok,
  ).toBe(false);
});
