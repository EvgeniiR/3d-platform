import { resolvePoint } from '../claim/truth';
import { afterEach, expect, it, vi } from 'vitest';
import { addPoint } from '../../model/sceneObjects';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { application, q, ref } from '../claim/core.testSupport';
import { buildGraphRenderPlan } from '../claim/renderGraph';
import type { RenderGraph } from '../claim/renderGraphTypes';
import type { Application, ProofSnapshot, RenderPolicy, ReplayedProof } from '../claim/types';
import * as midpointTeaching from './midpointSectionTeaching';
import * as teaching from './teachingModel';
import type { SectionTeachingModel } from './teachingModel';
import { genericSectionPriority } from './genericPresentation';
import { rebuild, sectionBase } from './prepare.testSupport';
import { createSectionRenderPolicy } from './renderPolicy';

afterEach(() => vi.restoreAllMocks());

/** Scheduling fixtures carry no theorem authority and are never independently replayed. */
function source(snapshot: ProofSnapshot, name: string, parents: readonly Application[] = []): Application {
  return application(
    snapshot,
    { kind: 'source.admit', source: name },
    parents.map((app) => ref(app)),
    [{ kind: 'length-sq', segment: ['A', 'B'], value: q('1') }],
  );
}
function proofOf(snapshot: ProofSnapshot, apps: readonly Application[]): ReplayedProof {
  return {
    snapshot: snapshot.id,
    context: { method: 'synthetic', chapter: 'polyhedra', allowBeyondSyllabus: false },
    applications: apps,
    root: ref(apps.at(-1)!),
    cost: 0,
    points: Object.fromEntries(
      Object.keys(snapshot.points).flatMap((point) => {
        const value = resolvePoint(snapshot, point);
        return value ? [[point, value]] : [];
      }),
    ),
  };
}
function model(groups: readonly (readonly Application[])[]): SectionTeachingModel {
  return {
    stages: groups.map((apps, index) => ({
      id: `phase-${index}`,
      title: `Phase ${index}`,
      note: 'Scheduling fixture.',
      noteBound: 20,
      rows: [],
      applications: apps.map((app) => app.id),
    })),
    stageOf: new Map(groups.flatMap((apps, index) => apps.map((app) => [app.id, index] as const))),
  };
}
function plan(policy: RenderPolicy, proof: ReplayedProof) {
  const graph: RenderGraph<Application> = {
    applications: new Map(proof.applications.map((app) => [app.id, app])),
    dependencies: new Map(proof.applications.map((app) => [app.id, new Set(app.premises.map((premise) => premise.app))])),
    // Reverse the incidental signature preference, so it cannot masquerade as phase order.
    signatures: new Map(proof.applications.map((app, index) => [app.id, String(proof.applications.length - index)])),
    order: proof.applications.map((app) => app.id),
    introductions: new Map(),
    ancestry: new Map(),
    cost: 0,
    checkIntroductions: () => {},
  };
  return buildGraphRenderPlan(graph, {
    anchors: new Set(graph.order),
    policy: {
      id: policy.id,
      partition: () => policy.partition!(proof),
      group: (blocks) => policy.group!(blocks, proof),
      split: (block) => policy.split(block, proof),
      priority: (apps) => policy.priority!(apps, proof),
    },
  });
}
function selectModel(selected: SectionTeachingModel, midpoint = false) {
  vi.spyOn(midpointTeaching, 'midpointSectionTeachingModel').mockReturnValue(midpoint ? selected : null);
  vi.spyOn(teaching, 'sectionTeachingModel').mockReturnValue(selected);
}

it('orders dependency-ready contour, projection, metric and area blocks by their selected model stages', () => {
  const snapshot = sectionBase(),
    contour = source(snapshot, 'contour'),
    projection = source(snapshot, 'projection'),
    metric = source(snapshot, 'metric'),
    area = source(snapshot, 'area', [projection, metric]);
  const proof = proofOf(snapshot, [contour, projection, metric, area]),
    selected = model([[contour], [projection], [metric], [area]]);
  selectModel(selected);
  const policy = createSectionRenderPolicy([snapshot]);
  expect(policy.partition!(proof)).toEqual(selected.stages.map((stage) => stage.applications));
  expect(plan(policy, proof).blocks.map((block) => block.applications.map((app) => app.id))).toEqual(
    selected.stages.map((stage) => stage.applications),
  );
  expect(policy.priority!([projection, metric], proof)).toBe(1);
  expect(() => policy.priority!([source(snapshot, 'unowned')], proof)).toThrow('no owned stage');
});

it('retains dependency precedence and completes partial stage ownership before using semantic priorities', () => {
  const snapshot = sectionBase(),
    metric = source(snapshot, 'metric'),
    contour = source(snapshot, 'contour', [metric]),
    area = source(snapshot, 'area', [contour]);
  const proof = proofOf(snapshot, [metric, contour, area]),
    selected = model([[contour], [metric], [area]]);
  selectModel(selected, true);
  const policy = createSectionRenderPolicy([snapshot]);
  expect(plan(policy, proof).blocks.map((block) => block.applications[0].id)).toEqual([metric.id, contour.id, area.id]);
  vi.mocked(midpointTeaching.midpointSectionTeachingModel).mockReturnValue(model([[contour], [area]]));
  // Partial teaching models acquire generic stages for every uncovered application.
  const completed = plan(policy, { ...proof, applications: [...proof.applications] });
  const owners = completed.blocks.flatMap((block) => block.applications.map((app) => app.id));
  expect(owners).toEqual([metric.id, contour.id, area.id]);
  expect(new Set(owners).size).toBe(proof.applications.length);
});

function nativeEdgeFixture(kind: 'section' | 'section-kind' = 'section') {
  const added = addPoint(templateScene('cube', { a: '4' }), { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'A1' } });
  let snapshot = sectionBase(assembleSolveInput({ scene: added.scene, taskKind: 'section', slots: { plane: ['B', 'D', added.id] } }));
  if (kind === 'section-kind') snapshot = rebuild(snapshot, { section: { ...snapshot.section!, kind } });
  const cycle = ['B', 'D', added.id],
    plane = snapshot.section!.plane;
  const boundary = application(
    snapshot,
    { kind: 'section.boundary', plane, cycle, placements: [], faces: [] },
    [],
    [{ kind: 'section-boundary', plane, cycle }],
  );
  const metric = source(snapshot, 'metric');
  const area = application(
    snapshot,
    { kind: 'area.equilateral', triangle: ['B', 'D', added.id] },
    [ref(metric)],
    [{ kind: 'triangle-area-sq', triangle: ['B', 'D', added.id], value: q('1') }],
  );
  const goal = application(
    snapshot,
    { kind: 'section.area-goal', plane, cycle },
    [ref(boundary), ref(area)],
    [{ kind: 'section-area-sq', plane, cycle, value: q('1') }],
  );
  return { snapshot, boundary, metric, area, goal, proof: proofOf(snapshot, [boundary, metric, area, goal]) };
}

it('uses the selected native partition instead of a competing area teaching model in every policy operation', () => {
  const f = nativeEdgeFixture(),
    competing = model([[f.metric, f.boundary, f.area, f.goal]]);
  selectModel(competing);
  const policy = createSectionRenderPolicy([f.snapshot]),
    groups = policy.partition!(f.proof)!;
  expect(groups).toEqual([[f.boundary.id], [f.metric.id], [f.area.id, f.goal.id]]);
  expect(
    groups.map((group) =>
      policy.priority!(
        group.map((id) => f.proof.applications.find((app) => app.id === id)!),
        f.proof,
      ),
    ),
  ).toEqual([0, 1, 2]);
  const blocks = groups.map((group, index) => ({
    id: `native-${index}`,
    applications: group.map((id) => f.proof.applications.find((app) => app.id === id)!),
    dependsOn: [],
  }));
  expect(policy.group!(blocks, f.proof)).toEqual(groups);
  expect(policy.split({ id: 'union', applications: f.proof.applications, dependsOn: [] }, f.proof)).toEqual(groups);
  expect(plan(policy, f.proof).blocks.map((block) => block.applications.map((app) => app.id))).toEqual(groups);
});

it('preserves classification model precedence and leaves the generic section priority unchanged', () => {
  const f = nativeEdgeFixture('section-kind'),
    selected = model([[f.metric], [f.boundary], [f.area, f.goal]]);
  selectModel(selected);
  const policy = createSectionRenderPolicy([f.snapshot]);
  expect(policy.partition!(f.proof)).toEqual(selected.stages.map((stage) => stage.applications));
  expect(policy.priority!([f.metric], f.proof)).toBe(0);
  expect(policy.priority!([f.boundary], f.proof)).toBe(1);
  vi.mocked(teaching.sectionTeachingModel).mockReturnValue(null);
  const snapshot = sectionBase(),
    metric = source(snapshot, 'generic metric'),
    proof = proofOf(snapshot, [metric]);
  expect(createSectionRenderPolicy([snapshot]).priority!([metric], proof)).toBe(genericSectionPriority([metric], proof));
});
