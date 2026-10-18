import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { factKey, freezeSnapshot, semanticPlaneId } from '../claim/identity';
import type { Claim } from '../claim/types';
import { proofContext } from '../claim/policy';
import { resolvePoint, holds } from '../claim/truth';
import { createFigureSnapshot } from '../rules/figureSources';
import { sourceTraceSectionBoundaries } from './sourceTraceSectionStrategies';
import { radEq } from '../../math/rad';
import { parseExact } from '../../math/parse';

it.each(['2', 'sqrt(2)', '7/3'])('constructs a complete uncatalogued native-edge boundary on a regular prism of side %s', (a) => {
  const scene = templateScene('prism', { n: '6', a, h: '3' });
  const record = { triple: ['A1', 'B1', 'D'] as const };
  const plane = semanticPlaneId(record);
  const original = createFigureSnapshot(scene, ['A1', 'B1', 'D'], { [plane]: record }, {})!;
  const { id: _, ...data } = original;
  const base = freezeSnapshot({
    ...data,
    admission: { ...original.admission!, question: { kind: 'section' as const, plane: { refs: ['A1', 'B1', 'D'] } } },
    section: { kind: 'section' as const, plane, goalCorners: [] },
  });
  const generated = sourceTraceSectionBoundaries({
    base,
    question: { kind: 'section', plane },
    context: proofContext({ method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false }),
  });
  const plans = generated.plans;
  expect(plans.length).toBeGreaterThan(0);
  expect(generated.stats.visited).toBeGreaterThan(0);
  expect(generated.stats.generated).toBeGreaterThanOrEqual(plans.length);
  expect(generated.stats.limits.auxiliaries).toBe(8);
  expect(generated.stats.capHit).toBe(true);
  const plan = plans[0];
  expect(plan.cycle).toHaveLength(6);
  expect(plan.cycle).toEqual(expect.arrayContaining(['A1', 'B1', 'D', 'E']));
  expect(plan.goalCorners).toHaveLength(2);
  const snapshot = {
    ...base,
    planes: plan.planes,
    points: { ...base.points, ...plan.auxiliaries },
    section: { ...base.section!, goalCorners: plan.goalCorners },
  };
  for (const edge of [
    ['C', 'C1'],
    ['F', 'F1'],
  ]) {
    const goal = plan.goalCorners.find((c) => edge.every((p) => c.edge.includes(p)))!;
    expect(goal).toBeDefined();
    expect(resolvePoint(snapshot, goal.point)).not.toBeNull();
    const division = plan.demands.flatMap((d) => d.facts).find((f) => f.kind === 'division' && f.point === goal.point);
    expect(division?.kind).toBe('division');
    if (division?.kind === 'division') expect(radEq(division.t, parseExact('1/2'))).toBe(true);
  }
  expect(Object.keys(plan.auxiliaries).length - plan.goalCorners.length).toBeLessThanOrEqual(3);
  for (const demand of plan.demands)
    for (const claim of demand.facts)
      if (!['triangle-area-sq', 'length-sq'].includes(claim.kind))
        expect(holds(snapshot, claim as Claim), factKey(claim as Claim)).toBe(true);
  expect(plan.demands.some((d) => d.binding.kind === 'section.area-goal')).toBe(false);
  expect(plan.demands.some((d) => d.binding.kind === 'regular.hexagon-directions')).toBe(false);
});

it('extends authored side shares across a diagonal of a convex polygon face with checked Menelaus', async () => {
  const { addPoint } = await import('../../model/sceneObjects');
  const { TraceBoundaryBuilder } = await import('./traceBoundaryBuilder');
  const { extendTriangleTrace } = await import('./sourceTriangleTraceClosure');
  const { sectionBoundaryInventory } = await import('../rules/sectionBoundaryInventory');
  let scene = templateScene('prism', { n: '6', a: '2', h: '3' });
  for (const [name, a, b, t] of [
    ['M', 'A', 'B', '1/3'],
    ['N', 'B', 'C', '1/4'],
    ['K', 'D', 'D1', '1/2'],
  ])
    scene = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', a, b, t } }).scene;
  const record = { triple: ['M', 'N', 'K'] as const },
    plane = semanticPlaneId(record);
  const original = createFigureSnapshot(scene, ['M', 'N', 'K'], { [plane]: record }, {})!;
  const snapshot = { ...original, section: { kind: 'section' as const, plane, goalCorners: [] } };
  const inventory = sectionBoundaryInventory(snapshot)!;
  const g = new TraceBoundaryBuilder(snapshot, { kind: 'section', plane });
  const point = extendTriangleTrace(g, new Set(['M', 'N', 'K']), inventory, 0, true);
  expect(point).not.toBeNull();
  const division = g.shares.get(point!)!;
  expect([division.a, division.b].sort()).toEqual(['A', 'C']);
  expect(holds(g.s.snapshot, division)).toBe(true);
  expect(g.s.demands.some((d) => d.binding.kind === 'section.menelaus')).toBe(true);
  expect(g.goals).toHaveLength(0);
});

it('starts a source-parallel plane from one anchor and its retained directions with every special planner disabled', async () => {
  const { sectionInput } = await import('./prepare.testSupport');
  const { prepareSection } = await import('./prepare');
  const prepared = prepareSection(sectionInput(), 'section', []);
  expect(prepared.status).toBe('ready');
  if (prepared.status !== 'ready') return;
  expect(prepared.plans.length).toBeGreaterThan(0);
  expect(prepared.plans.every((plan) => plan.recipe.id.startsWith('section.source.face-trace-closure'))).toBe(true);
  const first = prepared.plans[0];
  expect(first.recipe.demands.some((d) => d.binding.kind === 'construction.parallel-intersection')).toBe(true);
  const boundary = first.recipe.demands.find((d) => d.binding.kind === 'section.boundary');
  expect(boundary).toBeDefined();
  if (boundary?.binding.kind === 'section.boundary')
    for (const point of boundary.binding.cycle)
      expect(holds(first.snapshot, { kind: 'in-plane', point, plane: prepared.question.plane })).toBe(true);
});

const generationBudgetFixture = async () => {
  const { sectionBase } = await import('./prepare.testSupport');
  const base = sectionBase();
  return {
    base,
    question: { kind: 'section' as const, plane: base.section!.plane },
    context: proofContext({ method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false }),
  };
};
it.each(['maxStates', 'maxPlans', 'maxTransitionAlternatives', 'maxAuxiliaries'] as const)(
  'rejects nonfinite, negative and oversized %s limits before generation',
  async (key) => {
    const input = await generationBudgetFixture();
    for (const value of [NaN, Infinity, -1, 0.5, 1_000_001])
      expect(() => sourceTraceSectionBoundaries(input, { [key]: value })).toThrow('Invalid source-boundary generation limits');
  },
);
it.each(['maxStates', 'maxPlans', 'maxTransitionAlternatives'] as const)(
  'retains a zero %s limit as an omitted search rather than exhaustion',
  async (key) => {
    const result = sourceTraceSectionBoundaries(await generationBudgetFixture(), { [key]: 0 });
    expect(result.plans).toEqual([]);
    expect(result.stats.capHit).toBe(true);
    expect(result.stats.limits).toEqual(expect.objectContaining({ [key.slice(3, 4).toLowerCase() + key.slice(4)]: 0 }));
  },
);

it('reports the ordinary auxiliary limit when a checked boundary construction is omitted', () => {
  const scene = templateScene('prism', { n: '6', a: '2', h: '3' });
  const record = { triple: ['A1', 'B1', 'D'] as const },
    plane = semanticPlaneId(record);
  const original = createFigureSnapshot(scene, ['A1', 'B1', 'D'], { [plane]: record }, {})!;
  const { id: _, ...data } = original;
  const base = freezeSnapshot({
    ...data,
    admission: { ...original.admission!, question: { kind: 'section' as const, plane: { refs: ['A1', 'B1', 'D'] } } },
    section: { kind: 'section' as const, plane, goalCorners: [] },
  });
  const result = sourceTraceSectionBoundaries(
    {
      base,
      question: { kind: 'section', plane },
      context: proofContext({ method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false }),
    },
    { maxStates: 8, maxPlans: 1, maxAuxiliaries: 0 },
  );
  expect(result.plans).toEqual([]);
  expect(result.stats.auxiliaryLimitApplied).toBe(true);
  expect(result.stats.capHit).toBe(true);
});
