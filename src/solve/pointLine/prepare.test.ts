import * as goalConstructions from '../planning/goalConstructions';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { auxiliaryId } from '../claim/identity';
import type { SolveInput } from '../types';
import { preparePointLine } from './prepare';
import * as strategies from './strategies';

afterEach(() => vi.restoreAllMocks());

function bookInput(id: string): SolveInput {
  const task = findLibraryTask(id)!;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error(loaded.error);
  return { ...assembleSolveInput({ scene: loaded.loaded.scene, slots: loaded.loaded.slots }), method: 'synthetic' };
}
function cubeInput(): SolveInput {
  return assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots: { point: ['A1'], line: ['B', 'C'] } });
}
function ready(input: SolveInput) {
  const result = preparePointLine(input);
  expect(result.status).toBe('ready');
  if (result.status !== 'ready') throw new Error(JSON.stringify(result));
  return result;
}

describe('point-line preparation from the original scene', () => {
  it('declares real book recipes before search and freezes their source-checked plans', () => {
    for (const id of [
      'cube-distance-point-line',
      'school-box-vertex-base-line',
      'school-box-altitude-space-triangle',
      'school-prism3-upper-point-base-edge',
      'school-prism3-point-face-diagonal',
      'school-prism6-triangle-altitude',
      'school-pyramid4-apothem-distance',
    ]) {
      const task = ready(bookInput(id));
      expect(Object.isFrozen(task)).toBe(true);
      expect(Object.isFrozen(task.capability)).toBe(true);
      expect(Object.isFrozen(task.context)).toBe(true);
      expect(task.context.method).toBe('synthetic');
      expect(task.plans.length).toBeGreaterThan(0);
      expect(new Set(task.plans.map((plan) => plan.recipe.id)).size).toBe(task.plans.length);
      expect(new Set(task.plans.map(({ recipe }) => recipe.id)).size).toBe(task.plans.length);
      expect(task.capability.recipeIds).toEqual(task.plans.map(({ recipe }) => recipe.id).sort());
      for (const { snapshot, recipe } of task.plans) {
        expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
        expect(Object.isFrozen(snapshot)).toBe(true);
        expect(Object.isFrozen(recipe.demands)).toBe(true);
        expect(recipe.argument).toBe('geometry');
        expect(recipe.auxiliaryAllowance).toBeUndefined();
        expect(Object.values(snapshot.points).filter((point) => point.origin === 'auxiliary').length).toBeLessThanOrEqual(3);
      }
    }
  });

  it('admits authored signed and endpoint shares with their semantic IDs and reverses the target carrier canonically', () => {
    for (const t of ['-2', '0', '1/3', '1', '5/2']) {
      let scene = templateScene('cube', { a: '3/2' });
      scene = addPoint(scene, { name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t } }).scene;
      const input = assembleSolveInput({ scene, slots: { point: ['P'], line: ['A', 'B'] } });
      const task = ready(input);
      const reverse = ready({ ...input, slots: { ...input.slots, line: [...input.slots.line].reverse() } });
      expect(reverse.question).toEqual(task.question);
      expect(reverse.capability).toEqual(task.capability);
      expect(task.question.point).toBe('P');
      expect(task.plans.every(({ snapshot }) => snapshot.points.P.origin === 'given')).toBe(true);
      expect(task.capability.closureKinds).toContain('division');
    }
  });

  it('keeps malformed fields and geometry separate from source, method and route scope', () => {
    const input = cubeInput();
    expect(preparePointLine({ ...input, slots: { ...input.slots, point: [] } })).toEqual({ status: 'invalid-input', reason: 'fields' });
    expect(preparePointLine({ ...input, unresolved: { point: 'missing' } })).toEqual({ status: 'invalid-input', reason: 'fields' });
    expect(preparePointLine({ ...input, slots: { ...input.slots, line: [input.slots.line[0], input.slots.line[0]] } })).toEqual({
      status: 'invalid-input',
      reason: 'geometry',
    });
    expect(preparePointLine({ ...input, method: 'volume' })).toEqual({ status: 'outside-framework', reason: 'method' });
    expect(preparePointLine({ ...input, method: 'coordinate' })).toEqual({ status: 'outside-framework', reason: 'method' });
    expect(preparePointLine({ ...input, route: { kind: 'traces', sections: [] } })).toEqual({
      status: 'outside-framework',
      reason: 'route',
    });
    expect(preparePointLine({ ...input, scene: undefined })).toEqual({ status: 'outside-framework', reason: 'source-mode' });
    const moved = structuredClone(input.scene!);
    const vertex = moved.points.find((point) => point.id === 'A')!;
    if (vertex.def.kind !== 'coords') throw new Error('Expected a native coordinate definition');
    vertex.def.x = '999';
    expect(preparePointLine({ ...input, scene: moved })).toEqual({ status: 'outside-framework', reason: 'source-mode' });
  });

  it('rejects forged selected positions and broken definitions before capability selection', () => {
    const input = cubeInput();
    expect(
      preparePointLine({
        ...input,
        slots: { ...input.slots, point: [{ ...input.slots.point[0], position: input.slots.line[0].position }] },
      }),
    ).toEqual({ status: 'invalid-input', reason: 'point-mismatch' });
    const scene = addPoint(input.scene!, { name: 'P', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } }).scene;
    const selected = assembleSolveInput({ scene, slots: { point: ['P'], line: ['B', 'C'] } });
    scene.points.find((point) => point.id === 'P')!.def = { kind: 'midpoint', a: 'P', b: 'B' };
    expect(preparePointLine({ ...selected, scene })).toEqual({ status: 'invalid-input', reason: 'definitions' });
  });

  it('distinguishes valid unsupported constructions from invalid constructions', () => {
    const input = cubeInput();
    const scene = addPoint(input.scene!, { name: 'P', role: 'aux', def: { kind: 'foot-line', point: 'A1', a: 'B', b: 'C' } }).scene;
    const selected = assembleSolveInput({ scene, slots: { point: ['P'], line: ['A', 'D'] } });
    expect(preparePointLine(selected)).toEqual({ status: 'outside-framework', reason: 'closure' });
    scene.points.find((point) => point.id === 'P')!.def = { kind: 'foot-line', point: 'A1', a: 'B', b: 'B' };
    expect(preparePointLine({ ...selected, scene })).toEqual({ status: 'invalid-input', reason: 'definitions' });
  });

  it('admits only the requested closure while reserving all authored names and isolating scene mutation', () => {
    const input = cubeInput();
    const scene = addPoint(input.scene!, { name: 'H', role: 'aux', def: { kind: 'midpoint', a: 'C', b: 'D' } }).scene;
    const task = ready({ ...input, scene });
    for (const { snapshot } of task.plans) {
      expect(snapshot.points.H).toBeUndefined();
      expect(snapshot.reservedNames).toContain('H');
    }
    scene.points.find((point) => point.id === 'A1')!.name = 'Changed after preparation';
    expect(task.plans[0].snapshot.points.A1.name).toBe('A1');
  });

  it('rejects a planner contract violation before constructing or searching a snapshot', () => {
    const input = cubeInput(),
      recipe = ready(input).plans[0].recipe;
    const planner = vi.spyOn(strategies, 'planPointLine');
    planner.mockReturnValue([recipe, recipe, recipe]);
    expect(() => preparePointLine(input)).toThrow('uniquely named recipes');
    for (const invalid of [
      { ...recipe, auxiliaryAllowance: 4 as const },
      { ...recipe, argument: 'volume' as const },
    ]) {
      planner.mockReturnValue([invalid]);
      expect(() => preparePointLine(input)).toThrow('Invalid bounded point-line recipe');
    }
    const auxiliaries = Object.fromEntries(
      [
        ['A', 'B'],
        ['B', 'C'],
        ['C', 'D'],
        ['A', 'D'],
      ].map(([a, b]) => {
        const definition = { kind: 'midpoint' as const, a, b };
        return [auxiliaryId(definition), { origin: 'auxiliary' as const, definition }];
      }),
    );
    planner.mockReturnValue([{ ...recipe, auxiliaries }]);
    const bounded = preparePointLine(input);
    expect(bounded.status).toBe('ready');
    if (bounded.status === 'ready') {
      expect(bounded.capability.generation?.sourceBudget).toMatchObject({ unsearched: 1, auxiliaries: 3 });
      expect(bounded.plans.every((plan) => Object.keys(plan.recipe.auxiliaries).length <= 3)).toBe(true);
    }
    vi.spyOn(goalConstructions, 'constructPointLineGoals').mockReturnValue({
      plans: [],
      diagnostics: { attempted: 1, emitted: 0, unsupported: 1, unsearched: 0, boundary: 'school-construction' },
    });
    const omittedOnly = preparePointLine(input);
    expect(omittedOnly).toMatchObject({
      status: 'outside-framework',
      reason: 'generation-budget',
      generation: [
        { id: 'goal-constructions', capHit: true },
        { id: 'construction-sources', examined: 1, generated: 0, capHit: true, limits: { auxiliaries: 3 } },
        { id: 'techniques', capHit: false },
      ],
    });
  });
});
