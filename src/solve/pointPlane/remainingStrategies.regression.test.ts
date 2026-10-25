import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import type { Scene } from '../../model/types';
import { resolveScene } from '../../model/resolveScene';
import type { SolveInput } from '../types';
import { search } from '../claim/search';
import { replay } from '../claim/replay';
import { matchPointPlaneStrategy } from './strategies';
import { checkedFigureSource, FIGURE_AUTHORITY } from '../rules/figureSources';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { focusRules } from '../planning/focus';
import { preparePointPlane } from './prepare';

function input(scene: Scene, point: string, plane: readonly string[]): SolveInput {
  const resolved = resolveScene(scene);
  const named = (id: string) => ({ id, name: scene.points.find((p) => p.id === id)!.name, position: resolved.byId.get(id)!.position! });
  return { scene, points: resolved.points, slots: { point: [named(point)], plane: plane.map(named) }, method: 'synthetic' } as SolveInput;
}
function ready(scene: Scene, point: string, plane: readonly string[]) {
  const prepared = preparePointPlane(input(scene, point, plane));
  expect(prepared.status).toBe('ready');
  if (prepared.status !== 'ready') throw new Error(`${prepared.status}:${prepared.reason}`);
  return prepared;
}

/** A refusal before search still reports that goal generation found no construction (`prepare.ts`). */
const OUTSIDE_WITH_EMPTY_GENERATION = {
  status: 'outside-framework',
  reason: 'configuration',
  generation: [
    { id: 'goal-constructions', examined: 1, generated: 0, capHit: false, limits: { candidates: 8, auxiliaries: 3 } },
    { id: 'construction-sources', examined: 0, generated: 0, capHit: false, limits: { auxiliaries: 3 } },
    {
      id: 'techniques',
      examined: 1,
      generated: 0,
      capHit: false,
      limits: { constructions: 3, plans: 12, plansPerTechnique: 2, rolesExamined: 8 },
      reasons: { 'not-derivable': 1 },
    },
  ],
};

describe('remaining direct point-plane recipes', () => {
  it('declares native normal reuse across the admitted prism cycles without new auxiliaries', () => {
    for (const n of ['3', '4', '6', '8', '12']) {
      const task = ready(templateScene('prism', { n, a: '2', h: '3' }), 'A1', ['A', 'B', 'C']);
      // The goal-driven native normal is an independent alternative of the declared reuse recipe.
      expect(task.plans.map((p) => p.recipe?.id)).toEqual(['goal.point-plane-native-normal', 'point-plane.reuse-perpendicular', 'technique.distance.point-plane#["A1"]']);
      const plan = task.plans.find((p) => p.recipe?.id === 'point-plane.reuse-perpendicular')!;
      expect(Object.keys(plan.recipe!.auxiliaries)).toHaveLength(0);
      expect(plan.recipe!.demands.some((d) => d.binding.kind === 'projection.foot-plane')).toBe(true);
    }
  });
  it('declares unequal-box corner volume from three independent native edge metrics', () => {
    const task = ready(templateScene('box', { a: '2', b: '3', c: '5' }), 'A', ['C', 'B1', 'D1']);
    const volume = task.plans.find((p) => p.argumentPlan === 'volume')!;
    expect(volume.recipe?.id).toBe('point-plane.box-corners');
    const root = volume.recipe!.demands.find((d) => d.binding.kind === 'volume.box-corners')!;
    expect(root.facts.filter((f) => f.kind === 'length-sq')).toHaveLength(3);
    expect(root.facts.filter((f) => f.kind === 'orthogonal-directions')).toHaveLength(3);
    expect(Object.keys(volume.recipe!.auxiliaries)).toHaveLength(0);
  });
  it('retains signed authored height transfers and rejects unproved coordinate aliases', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B1', t: '-2' } });
    const plan = ready(scene, 'P', ['A', 'B', 'C']).plans[0];
    expect(plan.recipe?.id).toBe('point-plane.reuse-perpendicular');
    expect(plan.recipe!.demands.some((d) => d.binding.kind === 'distance.share-scale')).toBe(true);
    const source = plan.snapshot.sources['definition.P'];
    expect(source.claim.kind).toBe('division');
    const wrong = structuredClone(scene);
    wrong.points.find((p) => p.id === 'P')!.def = { kind: 'coords', x: '0', y: '0', z: '-10' };
    expect(preparePointPlane(input(wrong, 'P', ['A', 'B', 'C'])).status).toBe('outside-framework');
  });
  it('keeps a general authored ratio plane outside capability before search', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    for (const [id, a, b, t] of [
      ['M', 'A', 'B1', '1/3'],
      ['N', 'B', 'C1', '2/5'],
      ['R', 'D', 'A1', '3/7'],
    ])
      scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a, b, t } });
    expect(preparePointPlane(input(scene, 'C', ['M', 'N', 'R']))).toEqual(OUTSIDE_WITH_EMPTY_GENERATION);
  });
  it('declares the independent box volume of a native four-vertex plane', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    const task = ready(scene, 'A', ['C', 'B1', 'D1']);
    expect(task.plans.find((p) => p.argumentPlan === 'volume')?.recipe?.id).toBe('point-plane.box-corners');
    expect(task.plans.some((p) => p.recipe?.id.startsWith('point-plane.generic-projection'))).toBe(false);
  });
});

describe('remaining point-plane checked proofs', () => {
  it('replays a native normal and an external affine height with exact original source authority', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '5' });
    scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B1', t: '-2' } });
    const rules = POINT_PLANE_RULES;
    for (const point of ['A1', 'P']) {
      const task = ready(scene, point, ['A', 'B', 'C']),
        plan = task.plans[0];
      const found = search({
        snapshot: plan.snapshot,
        context: task.context,
        authority: FIGURE_AUTHORITY,
        rules: focusRules(plan.snapshot, plan.recipe!.demands, rules, plan.recipe!.ruleIds),
        goal: (claim) => claim.kind === 'distance-sq' && claim.point === point && claim.plane === plan.roles.targetPlane,
      });
      expect(found.status, JSON.stringify(found.stats)).toBe('proved');
      if (found.status !== 'proved') throw new Error(found.reason);
      expect(replay(plan.snapshot, found.candidate, found.store, rules, undefined, FIGURE_AUTHORITY, { context: task.context }).ok).toBe(
        true,
      );
      expect(
        replay(plan.snapshot, found.candidate, found.store, rules, undefined, { validate: () => false }, { context: task.context }).ok,
      ).toBe(false);
    }
  });
});

it('selects the independent box volume of a native four-vertex plane and replays it', async () => {
  const { solvePreparedPointPlane } = await import('./solve');
  const task = ready(templateScene('box', { a: '2', b: '3', c: '5' }), 'A', ['C', 'B1', 'D1']);
  const result = solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES });
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw new Error(result.status);
  expect(result.argumentPlan).toBe('volume');
  expect(result.proofBlocks).toBe(5);
  expect(result.checkedProof.applications.some((app) => app.rule === 'volume.box-corners')).toBe(true);
  expect(
    replay(result.snapshot, result.proof, result.applications, POINT_PLANE_RULES, undefined, FIGURE_AUTHORITY, {
      context: task.context,
    }).ok,
  ).toBe(true);
});

it('leaves the authored regular-source projection outside capability', () => {
  const scene = templateScene('pyramid', { n: '8', a: '2', h: '3' });
  for (const [id, a, b, t] of [
    ['M', 'A', 'S', '1/3'],
    ['N', 'B', 'S', '2/5'],
    ['R', 'D', 'E', '3/7'],
  ])
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a, b, t } });
  expect(preparePointPlane(input(scene, 'C', ['M', 'N', 'R']))).toEqual(OUTSIDE_WITH_EMPTY_GENERATION);
});

it('keeps the independent box-corner role disjoint from every existing box strategy', () => {
  const scene = templateScene('cube', { a: '2' }),
    source = checkedFigureSource(scene)!;
  for (const tetra of [
    ['A', 'C', 'B1', 'D1'],
    ['B', 'D', 'A1', 'C1'],
  ])
    for (const point of tetra)
      expect(
        matchPointPlaneStrategy(source, scene, new Set(tetra), point, tetra.filter((id) => id !== point) as [string, string, string]),
      ).toBeNull();
});
