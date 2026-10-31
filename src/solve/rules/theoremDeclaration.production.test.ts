import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { auxiliaryId, planeId } from '../claim/identity';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { extractInference, extractionStats, type InferenceSupportRef } from '../claim/inferenceExtraction';
import { proofContext } from '../claim/policy';
import { replay } from '../claim/replay';
import { finalizePresentation } from '../claim/presentationFinalize';
import type { ClaimPattern, Triple } from '../claim/types';
import { admitConstructionWorld } from '../planning/constructionRequests';
import { createIncrementalSearch } from '../planning/incrementalSearch';
import { ordinaryConstructorFrame } from '../planning/ordinaryConstructorFrame';
import { declareMetricSourcePlanes } from '../planning/structure/metricSourceCapabilities';
import { FIGURE_AUTHORITY, createFigureSnapshot } from './figureSources';
import { MEASURE_RULES } from '../measures/registry';
import { measureGoalPolicy } from '../measures/solve';
import { renderMeasureSolution } from '../measures/templates';

it('publishes a real non-angle area chain discovered only after a checked late foot enters its authenticated domain', () => {
  const scene = templateScene('box', { a: '6', b: '4', c: '3' }),
    triangle: Triple = ['A', 'C', 'B1'],
    goal: ClaimPattern = { kind: 'triangle-area-sq', triangle },
    question = { kind: 'triangle-area' as const, triangle };
  const base = ordinaryConstructorFrame(
    declareMetricSourcePlanes(
      createFigureSnapshot(
        scene,
        triangle,
        {
          [planeId(triangle)]: { triple: triangle },
        },
        {},
      )!,
    ),
  )!;
  expect(FIGURE_AUTHORITY.validate(base)).toBe(true);
  // This declared finite language deliberately leaves the altitude as the open geometric move.
  // It supplies no family prerequisite/output entry or theorem implementation.
  const ids = new Set([
    'source.admit',
    'definition.box',
    'construction.foot-line',
    'area.base-altitude',
    'metric.pythagoras',
    'metric.pythagoras-leg',
    'metric.foot-line-lengths',
  ]);
  const registry = MEASURE_RULES.filter((rule) => ids.has(rule.id));
  expect(registry).toHaveLength(ids.size);
  const context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
  const workspace = createExtensibleInferenceWorkspace(
    base,
    context,
    registry,
    FIGURE_AUTHORITY,
    undefined,
    registry.filter((rule) => rule.id === 'source.admit' || rule.id === 'definition.box').map((rule) => rule.check),
  );
  const search = createIncrementalSearch({ workspace, authority: FIGURE_AUTHORITY, context, registry, roots: [goal], acquire: false });
  while (search.diagnostics().state === 'running') search.resume(64);
  expect(search.diagnostics().state).toBe('closed');
  expect(search.roots()).toEqual([]);
  const oldEdges = [...workspace.edges],
    definition = { kind: 'foot-line' as const, point: 'B1', line: ['A', 'C'] as const },
    foot = auxiliaryId(definition),
    admitted = admitConstructionWorld(
      workspace.snapshot,
      {
        [foot]: { origin: 'auxiliary', definition, preferredName: 'H' },
      },
      workspace.snapshot.constructors!.limits,
    );
  if (!admitted.ok) throw Error(admitted.reason);
  expect(FIGURE_AUTHORITY.validate(admitted.snapshot)).toBe(true);
  expect(search.admitSnapshot(admitted.snapshot).ok).toBe(true);
  while (search.diagnostics().state === 'running') search.resume(64);
  expect(search.roots()).not.toHaveLength(0);
  for (const edge of oldEdges) expect(workspace.edges[edge.id]).toBe(edge);
  const root = search.roots()[0];
  expect(workspace.facts[root]).toEqual({ kind: 'triangle-area-sq', triangle, value: parseExact('261') });
  const supports = [
    ...extractInference(workspace, [root], {
      depth: 12,
      queueLimit: 1024,
      stats: extractionStats(),
      spend: () => true,
    }),
  ].filter((support): support is InferenceSupportRef => !!support);
  expect(supports.length).toBeGreaterThan(0);
  const materialized = workspace.materialize(supports[0]);
  const policy = measureGoalPolicy(workspace.snapshot, question);
  const checked = replay(workspace.snapshot, materialized.candidate, materialized.store, registry, {}, FIGURE_AUTHORITY, {
    context,
    goalPolicy: policy,
  });
  expect(checked.ok).toBe(true);
  if (!checked.ok) throw Error(checked.error);
  expect(checked.proof.applications.map((app) => app.rule)).toContain('construction.foot-line');
  expect(checked.proof.applications.map((app) => app.rule)).toContain('area.base-altitude');
  const published = finalizePresentation(
    renderMeasureSolution(workspace.snapshot, checked.proof, registry, question),
    checked.proof,
    workspace.snapshot,
  );
  expect(published.solution.answerTex).toContain('29');
  // The foot and the area now print as one step; the checked proof above still holds both applications.
  expect(published.solution.steps.length).toBeGreaterThan(0);
  expect(published.derivation.gaps).toEqual([]);
  const withoutAltitude = registry.map((rule) => (rule.id === 'area.base-altitude' ? { ...rule, check: () => null } : rule));
  expect(
    replay(workspace.snapshot, materialized.candidate, materialized.store, withoutAltitude, {}, FIGURE_AUTHORITY, {
      context,
      goalPolicy: policy,
    }).ok,
  ).toBe(false);
  const withoutConstructor = registry.map((rule) => (rule.id === 'construction.foot-line' ? { ...rule, check: () => null } : rule));
  expect(
    replay(workspace.snapshot, materialized.candidate, materialized.store, withoutConstructor, {}, FIGURE_AUTHORITY, {
      context,
      goalPolicy: policy,
    }).ok,
  ).toBe(false);
});
