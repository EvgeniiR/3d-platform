import { describe, expect, it } from 'vitest';
import { radToPlain } from '../../math/format';
import { parseExact } from '../../math/parse';
import { resolveScene } from '../../model/resolveScene';
import type { Scene } from '../../model/types';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { templateScene } from '../../test/scenes';
import { factKey, isImmutableData, stableKey } from '../claim/identity';
import type { ProofContext, ProofSnapshot, RuleBinding } from '../claim/types';
import type { DistanceRecipe } from '../planning/distanceTypes';
import { createFigureSnapshot } from '../rules/figureSources';
import { planPositionConcurrency } from './concurrencyRecipes';

type Segments = Extract<RuleBinding, { kind: 'position.concurrent' }>['segments'];
const context: ProofContext = { method: 'synthetic', chapter: 'parallelism', allowBeyondSyllabus: false };
const bookSegments: Segments = [
  ['K', 'L'],
  ['M', 'N'],
  ['P', 'Q'],
];
const edges = [
  ['K', 'A', 'B'],
  ['L', 'C', 'D'],
  ['M', 'A', 'C'],
  ['N', 'B', 'D'],
  ['P', 'A', 'D'],
  ['Q', 'B', 'C'],
] as const;

function fixture(scale = '6', reversed = false, renamed = false) {
  const scene = templateScene('tetrahedron', { a: scale });
  for (const [id, a, b] of edges)
    scene.points.push({
      id: renamed ? `authored-${id}` : id,
      name: `Teacher${id}`,
      role: 'aux',
      def: reversed ? { kind: 'on-line', a: b, b: a, t: '1/2' } : { kind: 'midpoint', a, b },
    });
  const segments = bookSegments.map((line) => line.map((id) => (renamed ? `authored-${id}` : id))) as unknown as Segments;
  return { scene, segments };
}
function snapshot(scene: Scene, segments: Segments, extra: readonly string[] = []) {
  const base = createFigureSnapshot(scene, [...segments.flat(), ...extra], {}, {});
  if (!base) throw new Error('Expected an admitted native source');
  return base;
}
function inspect(base: ProofSnapshot, segments: Segments): DistanceRecipe {
  const before = stableKey({ base, segments, context }),
    recipes = planPositionConcurrency({ base, segments, context });
  expect(recipes).toHaveLength(1);
  expect(stableKey({ base, segments, context })).toBe(before);
  expect(isImmutableData(recipes)).toBe(true);
  const [recipe] = recipes;
  expect(recipe.id).toBe('position.tetrahedron-bimedians');
  expect(recipe.argument).toBe('geometry');
  expect(recipe.witnesses).toHaveLength(1);
  expect(recipe.auxiliaryAllowance).toBeUndefined();
  expect(recipe.ruleIds).not.toContain('definition.regular-base');
  expect(recipe.ruleIds.some((id) => id.startsWith('metric.') || id.startsWith('volume.'))).toBe(false);
  const roots = recipe.demands.filter(({ binding }) => binding.kind === 'position.concurrent');
  expect(roots).toHaveLength(1);
  const root = roots[0];
  expect(root.binding).toEqual({ kind: 'position.concurrent', segments, point: recipe.witnesses[0] });
  expect(root.facts).toEqual([
    ...segments.map(([a, b]) => ({ kind: 'division', point: recipe.witnesses[0], a, b, t: parseExact('1/2') })),
    { kind: 'not-parallel-directions', first: segments[0], second: segments[1] },
  ]);
  const diagonals = recipe.demands.filter(({ binding }) => binding.kind === 'section.diagonal-midpoints');
  expect(diagonals).toHaveLength(2);
  for (const demand of diagonals) {
    if (demand.binding.kind !== 'section.diagonal-midpoints') throw new Error('Expected diagonal theorem');
    expect(demand.binding.point).toBe(recipe.witnesses[0]);
    expect(demand.facts).toContainEqual(root.facts[0]);
  }
  for (const demand of recipe.demands.filter(({ binding }) => binding.kind === 'section.parallelogram'))
    expect(demand.facts).toEqual([expect.objectContaining({ kind: 'directed-scale', scale: parseExact('1') })]);
  expect(recipe.demands.filter(({ binding }) => binding.kind === 'section.thales-converse')).toHaveLength(4);
  expect(recipe.demands.filter(({ binding }) => binding.kind === 'section.scale-compose')).toHaveLength(2);
  for (const point of segments.flat()) {
    const source = Object.entries(base.sources).find(
      ([, entry]) => entry.origin.kind === 'point-definition' && entry.origin.point === point,
    )!;
    expect(recipe.demands).toContainEqual({ binding: { kind: 'source.admit', source: source[0] }, facts: [] });
    expect(base.points[point].name).toBeDefined();
  }
  return recipe;
}

describe('finite concurrency preparation without proof search', () => {
  it('prepares the actual bimedian book source with one shared midpoint and two retained diagonal demands', () => {
    const task = findLibraryTask('supplement1-tetrahedron-proof-bimedians')!,
      loaded = loadLibraryTask(task);
    if (!loaded.ok) throw new Error(loaded.error);
    const segments = ['s1', 's2', 's3'].map((field) => loaded.loaded.slots[field]) as unknown as Segments;
    const base = snapshot(loaded.loaded.scene, segments),
      recipe = inspect(base, segments),
      point = recipe.witnesses[0];
    expect(Object.keys(recipe.auxiliaries)).toEqual([point]);
    expect(recipe.auxiliaries[point]).toMatchObject({ origin: 'auxiliary', definition: { kind: 'midpoint', a: 'K', b: 'L' } });
    expect(planPositionConcurrency({ base, segments, context })).toEqual([recipe]);
  });

  it('preserves all ordered segment and endpoint roles across positive scales and reversed authored definitions', () => {
    const permutations = [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ];
    for (const scale of ['2/3', '6', '7*sqrt(2)']) {
      const { scene, segments } = fixture(scale, true, true),
        base = snapshot(scene, segments);
      for (const order of permutations)
        for (let mask = 0; mask < 8; mask++) {
          const ordered = order.map((at, i) => (mask & (1 << i) ? [...segments[at]].reverse() : segments[at])) as unknown as Segments;
          const recipe = inspect(base, ordered);
          expect(Object.keys(recipe.auxiliaries)).toHaveLength(1);
          for (const [id, a, b] of edges) {
            expect(base.points[`authored-${id}`].name).toBe(`Teacher${id}`);
            expect(base.sources[`definition.authored-${id}`].claim).toMatchObject({ kind: 'division', a: b, b: a });
          }
          const otherChapter = planPositionConcurrency({ base, segments: ordered, context: { ...context, chapter: 'perpendicularity' } });
          expect(otherChapter).toEqual([recipe]);
        }
    }
  });

  it('reuses a selected semantic midpoint and reserves unrelated authored names without using a coordinate alias', () => {
    const { scene, segments } = fixture();
    scene.points.push({ id: 'meeting', name: 'TeacherMeeting', role: 'aux', def: { kind: 'midpoint', a: 'L', b: 'K' } });
    const base = snapshot(scene, segments, ['meeting']),
      recipe = inspect(base, segments);
    expect(recipe.witnesses).toEqual(['meeting']);
    expect(recipe.auxiliaries).toEqual({});
    expect(recipe.demands).toContainEqual({ binding: { kind: 'source.admit', source: 'definition.meeting' }, facts: [] });
    expect(base.points.meeting.name).toBe('TeacherMeeting');

    const position = resolveScene(scene).byId.get('meeting')!.position!;
    scene.points = scene.points.filter((point) => point.id !== 'meeting');
    scene.points.push({
      id: 'alias',
      name: 'T',
      role: 'aux',
      def: { kind: 'coords', x: radToPlain(position.x), y: radToPlain(position.y), z: radToPlain(position.z) },
    });
    const aliasBase = snapshot(scene, segments, ['alias']),
      aliasRecipe = inspect(aliasBase, segments);
    expect(aliasRecipe.witnesses).not.toContain('alias');
    expect(Object.keys(aliasRecipe.auxiliaries)).toHaveLength(1);
    expect(aliasBase.reservedNames).toContain('T');
  });

  it('refuses missing or incorrect source halves and unsupported role patterns before search', () => {
    for (const t of ['0', '1', '1/3', '-1']) {
      const { scene, segments } = fixture();
      scene.points.find((point) => point.id === 'K')!.def = { kind: 'on-line', a: 'A', b: 'B', t };
      expect(planPositionConcurrency({ base: snapshot(scene, segments), segments, context })).toEqual([]);
    }
    const { scene, segments } = fixture(),
      base = snapshot(scene, segments);
    for (const point of segments.flat()) {
      const changed = structuredClone(base);
      delete (changed.sources as Record<string, unknown>)[`definition.${point}`];
      expect(planPositionConcurrency({ base: changed, segments, context })).toEqual([]);
    }
    for (const invalid of [
      [segments[0], segments[0], segments[2]],
      [segments[0], segments[1], segments[0]],
      [['K', 'M'], ['L', 'N'], segments[2]],
      [['A', 'L'], segments[1], segments[2]],
    ] as Segments[])
      expect(planPositionConcurrency({ base, segments: invalid, context })).toEqual([]);
    expect(planPositionConcurrency({ base, segments, context: { ...context, method: 'volume' } })).toEqual([]);
    expect(planPositionConcurrency({ base, segments, context, route: { kind: 'plane', points: ['A', 'B', 'C'] } })).toEqual([]);

    const position = resolveScene(scene).byId.get('K')!.position!;
    scene.points.find((point) => point.id === 'K')!.def = {
      kind: 'coords',
      x: radToPlain(position.x),
      y: radToPlain(position.y),
      z: radToPlain(position.z),
    };
    expect(planPositionConcurrency({ base: snapshot(scene, segments), segments, context })).toEqual([]);
  });

  it('keeps the first-two nonparallel proof demands connected to the two actual midpoint divisions', () => {
    const { scene, segments } = fixture(),
      base = snapshot(scene, segments),
      recipe = inspect(base, segments),
      point = recipe.witnesses[0];
    const incidence = recipe.demands.filter(({ binding }) => binding.kind === 'incidence.affine');
    for (const segment of segments.slice(0, 2))
      expect(
        incidence.some((demand) =>
          demand.facts.some(
            (fact) =>
              fact.kind === 'division' &&
              factKey(fact) === factKey({ kind: 'division', point, a: segment[0], b: segment[1], t: parseExact('1/2') }),
          ),
        ),
      ).toBe(true);
    expect(recipe.demands.some(({ binding }) => binding.kind === 'section.noncollinear-transfer')).toBe(true);
    expect(recipe.demands.some(({ binding }) => binding.kind === 'section.nonparallel-transfer')).toBe(true);
    expect(recipe.demands.some(({ binding }) => binding.kind === 'construction.line-intersection')).toBe(false);
  });
});
