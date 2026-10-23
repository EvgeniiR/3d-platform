import { describe, expect, it } from 'vitest';
import { radFromInt } from '../../math/rad';
import { auxiliaryId, freezeSnapshot, immutable, semanticPlaneId, stableKey } from '../claim/identity';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { centralBoxSectionAreaPlanner } from './centralBoxAreaStrategies';
import { centralBoxDeclaredSnapshot, centralBoxInput, centralBoxMetricFanRecipes } from './centralBoxAreaStrategies.testSupport';
import { checkNativeMidpointSectionTaskSource, NATIVE_MIDPOINT_SECTION_SOURCE_PROFILE } from './nativeMidpointSectionFrame';
import { prepareSectionSource } from './prepare';
import type { SectionPlanRecipe } from './types';

function fromRecipe(input: ReturnType<typeof centralBoxInput>, recipe: SectionPlanRecipe) {
  const source = prepareSectionSource(input, 'section');
  if (source.status !== 'ready') throw Error(source.reason);
  const { snapshot, context } = centralBoxDeclaredSnapshot(input, recipe);
  return immutable({
    status: 'ready' as const,
    input,
    question: source.question,
    context,
    capability: source.capability,
    plans: [{ recipe, snapshot, limits: { goalCorners: 3, auxiliaries: 1 } }],
  });
}
function fixture(input = centralBoxInput()) {
  const source = prepareSectionSource(input, 'section');
  if (source.status !== 'ready') throw Error(source.reason);
  const [recipe] = centralBoxSectionAreaPlanner(source);
  return fromRecipe(input, recipe);
}
function replacePoint<T>(value: T, from: string, to: string): T {
  if (value === from) return to as T;
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((child) => replacePoint(child, from, to)) as T;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key === from ? to : key, replacePoint(child, from, to)])) as T;
}

describe('authenticated-source frame of a constructed native midpoint section', () => {
  it('binds the actual eleven source points and four native midpoint introductions to a fresh exact snapshot', () => {
    const task = fixture(),
      frame = checkNativeMidpointSectionTaskSource(task);
    expect(frame.sourceProfile).toBe(NATIVE_MIDPOINT_SECTION_SOURCE_PROFILE);
    expect(frame.limits).toEqual({ goalCorners: 3, auxiliaries: 1 });
    expect(frame.input.allPoints).toHaveLength(11);
    expect(Object.keys(frame.snapshot.points)).toHaveLength(15);
    expect(frame.snapshot.constructors?.entries).toHaveLength(4);
    expect(frame.recipe.goalCorners).toHaveLength(3);
    expect(stableKey(frame.snapshot)).toBe(stableKey(task.plans[0].snapshot));
    expect(Object.isFrozen(frame)).toBe(true);
    expect(Object.isFrozen(frame.input.scene)).toBe(true);
  });

  it('recognizes the source family across dimensions, cube specialization and renamed reversed or upper anchors', () => {
    for (const input of [
      centralBoxInput(['2', '3', '5']),
      centralBoxInput(['6', '6', '6']),
      centralBoxInput(['1/2', '2/3', '2']),
      centralBoxInput(['3', '4', '12'], { reverse: true, names: ['X', 'Y', 'Z'], anchors: ['Z', 'Y', 'X'] }),
      centralBoxInput(['3', '4', '12'], {
        edges: [
          ['A1', 'B1'],
          ['B1', 'C1'],
          ['C1', 'C'],
        ],
      }),
    ]) {
      const frame = checkNativeMidpointSectionTaskSource(fixture(input));
      expect(frame.input.allPoints?.map((point) => point.name)).toEqual(input.allPoints?.map((point) => point.name));
    }
  });

  it('validates additional native face declarations used by the same-boundary old-rule comparator', () => {
    const input = centralBoxInput(),
      [fan] = centralBoxMetricFanRecipes(input),
      task = fromRecipe(input, fan),
      frame = checkNativeMidpointSectionTaskSource(task);
    expect(frame.recipe.ruleIds).not.toContain('area.triangle-homothety');
    expect(frame.recipe.demands.filter((demand) => demand.binding.kind === 'area.heron')).toHaveLength(4);
    expect(frame.snapshot.id).not.toBe(fixture(input).plans[0].snapshot.id);
  });

  it('binds source declarations without relying on a measured value or theorem histogram', () => {
    const task = fixture(),
      recipe = task.plans[0].recipe,
      goal = recipe.demands.find((demand) => demand.binding.kind === 'section.area-goal')!;
    const sourceOnly = fromRecipe(task.input!, { ...recipe, demands: [goal], ruleIds: ['section.area-goal'] });
    expect(checkNativeMidpointSectionTaskSource(sourceOnly).recipe.demands).toHaveLength(1);
  });

  it('rejects a changed actual figure, source share, curriculum or selected question', () => {
    const task = fixture();
    expect(() => checkNativeMidpointSectionTaskSource({ ...task, input: centralBoxInput(['5', '4', '12']) })).toThrow();
    expect(() => checkNativeMidpointSectionTaskSource({ ...task, input: centralBoxInput(['3', '4', '12'], { share: '1/3' }) })).toThrow();
    expect(() => checkNativeMidpointSectionTaskSource({ ...task, context: { ...task.context, chapter: 'planimetry' } })).toThrow();
    expect(() => checkNativeMidpointSectionTaskSource({ ...task, question: { ...task.question, plane: 'foreign-plane' } })).toThrow();
    expect(() => checkNativeMidpointSectionTaskSource({ ...task, plans: [...task.plans, ...task.plans] })).toThrow();
  });

  it('rejects changed original names, positions and undeclared source points', () => {
    const task = fixture(),
      input = task.input!,
      original = input.allPoints![0];
    for (const changed of [
      { ...original, name: 'Changed authored name' },
      { ...original, position: { ...original.position, x: radFromInt(999) } },
      { ...original, id: 'foreign-original' },
    ])
      expect(() =>
        checkNativeMidpointSectionTaskSource({ ...task, input: { ...input, allPoints: [changed, ...input.allPoints!.slice(1)] } }),
      ).toThrow();
    expect(() =>
      checkNativeMidpointSectionTaskSource({
        ...task,
        input: { ...input, allPoints: [...input.allPoints!, { ...original, id: 'extra-original' }] },
      }),
    ).toThrow();
  });

  it('rejects a replaced or additional coincident centre even when original source authority admits the snapshot', () => {
    const task = fixture(),
      recipe = task.plans[0].recipe;
    if (task.capability.family !== 'midpoint-section' || task.capability.orbit !== 'box-midpoint-hexagon') throw Error('Missing box roles');
    const { A, C1, B, D1 } = task.capability.roles,
      centre = auxiliaryId({ kind: 'midpoint', a: A, b: C1 }),
      definition = { kind: 'midpoint', a: B, b: D1 } as const,
      alias = auxiliaryId(definition),
      record = { origin: 'auxiliary', definition, preferredName: 'O' } as const;
    const extra = fromRecipe(task.input!, { ...recipe, auxiliaries: { ...recipe.auxiliaries, [alias]: record } });
    expect(SECTION_AUTHORITY.validate(extra.plans[0].snapshot)).toBe(true);
    expect(() => checkNativeMidpointSectionTaskSource(extra)).toThrow(/owned midpoint/);
    const renamed = replacePoint(recipe, centre, alias),
      replaced = fromRecipe(task.input!, { ...renamed, auxiliaries: { ...renamed.auxiliaries, [alias]: record } });
    expect(SECTION_AUTHORITY.validate(replaced.plans[0].snapshot)).toBe(true);
    expect(() => checkNativeMidpointSectionTaskSource(replaced)).toThrow(/owned midpoint/);
  });

  it('checks the exact constructor catalogue and all original raw source records', () => {
    const task = fixture(),
      plan = task.plans[0],
      { id: _id, ...data } = plan.snapshot;
    const changedCatalogue = freezeSnapshot({
      ...data,
      constructors: { ...data.constructors!, entries: data.constructors!.entries.slice(1) },
    });
    expect(SECTION_AUTHORITY.validate(changedCatalogue)).toBe(true);
    expect(() => checkNativeMidpointSectionTaskSource({ ...task, plans: [{ ...plan, snapshot: changedCatalogue }] })).toThrow(
      /reconstructed source/,
    );
    const source = Object.keys(data.sources)[0],
      changedSources = freezeSnapshot({
        ...data,
        sources: Object.fromEntries(Object.entries(data.sources).filter(([id]) => id !== source)),
      });
    expect(() => checkNativeMidpointSectionTaskSource({ ...task, plans: [{ ...plan, snapshot: changedSources }] })).toThrow();
  });

  it('rejects a geometrically valid support plane outside the original native faces', () => {
    const task = fixture(),
      record = { triple: ['A', 'C', 'C1'] as const },
      recipe = { ...task.plans[0].recipe, planes: { ...task.plans[0].recipe.planes, [semanticPlaneId(record)]: record } },
      foreign = fromRecipe(task.input!, recipe);
    expect(SECTION_AUTHORITY.validate(foreign.plans[0].snapshot)).toBe(true);
    expect(() => checkNativeMidpointSectionTaskSource(foreign)).toThrow(/actual native face/);
  });

  it('rejects changed or omitted drawing roles, noncanonical faces and route or method changes', () => {
    const task = fixture(),
      plan = task.plans[0],
      event = plan.recipe.traceEvents[0];
    const altered = { ...plan.recipe, traceEvents: [{ ...event, target: plan.recipe.cycle[0] }, ...plan.recipe.traceEvents.slice(1)] };
    expect(() => checkNativeMidpointSectionTaskSource({ ...task, plans: [{ ...plan, recipe: altered }] })).toThrow(/drawing declaration/);
    expect(() =>
      checkNativeMidpointSectionTaskSource({ ...task, plans: [{ ...plan, recipe: { ...plan.recipe, traceEvents: [] } }] }),
    ).toThrow(/drawing declaration/);
    expect(() =>
      checkNativeMidpointSectionTaskSource({ ...task, input: { ...task.input!, faces: [...task.input!.faces!].reverse() } }),
    ).toThrow(/canonical traversal/);
    expect(() =>
      checkNativeMidpointSectionTaskSource({ ...task, input: { ...task.input!, route: { kind: 'traces', sections: [] } } }),
    ).toThrow(/without a route/);
    expect(() => checkNativeMidpointSectionTaskSource({ ...task, input: { ...task.input!, method: 'traces' } })).toThrow(/synthetic input/);
  });
});
