import { afterEach, describe, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { stableKey } from '../claim/identity';
import type { SolveInput } from '../types';
import { prepareSkew } from './prepare';
import * as strategies from './strategies';

const cube = () => assembleSolveInput({ scene: templateScene('cube', { a: '4' }), slots: { l1: ['A', 'B1'], l2: ['B', 'C1'] } });
function ready(input: SolveInput) {
  const task = prepareSkew(input);
  if (task.status !== 'ready') throw new Error(JSON.stringify(task));
  return task;
}
afterEach(() => vi.restoreAllMocks());

describe('skew source preparation without search', () => {
  it('preserves original carriers and context across all eight equivalent orientations of the three native orbits', () => {
    const inputs = [
      cube(),
      assembleSolveInput({ scene: templateScene('pyramid', { n: '3', a: '6', h: '6' }), slots: { l1: ['A', 'B'], l2: ['C', 'S'] } }),
      assembleSolveInput({ scene: templateScene('tetrahedron', { a: '6' }), slots: { l1: ['A', 'B'], l2: ['C', 'D'] } }),
    ];
    for (const input of inputs)
      for (const method of ['synthetic', 'volume'] as const) {
        const initial = ready({ ...input, method, chapter: 'volumes' });
        for (const reverseFirst of [false, true])
          for (const reverseSecond of [false, true])
            for (const exchange of [false, true]) {
              const first = reverseFirst ? [...input.slots.l1].reverse() : input.slots.l1;
              const second = reverseSecond ? [...input.slots.l2].reverse() : input.slots.l2;
              const slots = { l1: exchange ? second : first, l2: exchange ? first : second };
              const task = ready({ ...input, slots, method, chapter: 'volumes' });
              expect(task.originalSkewQuestion).toEqual({
                kind: 'distance-skew-lines',
                first: slots.l1.map((p) => p.id),
                second: slots.l2.map((p) => p.id),
              });
              expect(task.question).toBe(task.originalSkewQuestion);
              expect(task.context).toMatchObject({ method, chapter: 'volumes', allowBeyondSyllabus: false });
              expect(task.capability).toEqual(initial.capability);
              expect(stableKey(task.plans)).toBe(stableKey(initial.plans));
              expect(task.plans.length).toBeGreaterThan(0);
              expect(new Set(task.plans.map((plan) => plan.recipe.id)).size).toBe(task.plans.length);
              for (const { recipe, snapshot } of task.plans) {
                expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
                expect(Object.isFrozen(snapshot)).toBe(true);
                expect(Object.isFrozen(recipe)).toBe(true);
                expect(recipe.auxiliaryAllowance).toBeUndefined();
                expect(Object.keys(recipe.auxiliaries).length).toBeLessThanOrEqual(3);
                if (method === 'volume') expect(recipe.argument).toBe('volume');
              }
            }
      }
  });

  it('separates invalid fields and source mismatch from unsupported configurations before planning', () => {
    const input = cube(),
      planner = vi.spyOn(strategies, 'planSkew');
    for (const value of [
      { ...input, slots: { ...input.slots, l1: [] } },
      { ...input, unresolved: { l1: 'missing' } },
      { ...input, slots: { ...input.slots, l1: [input.slots.l1[0], input.slots.l1[0]] } },
      {
        ...input,
        slots: { ...input.slots, l1: [{ ...input.slots.l1[0], position: input.slots.l2[0].position }, input.slots.l1[1]] },
      },
    ])
      expect(prepareSkew(value).status).toBe('invalid-input');
    expect(planner).not.toHaveBeenCalled();
    expect(prepareSkew({ ...input, method: 'coordinate' })).toEqual({ status: 'outside-framework', reason: 'method' });
    expect(prepareSkew({ ...input, scene: undefined })).toEqual({ status: 'outside-framework', reason: 'source-mode' });
    expect(prepareSkew({ ...input, route: { kind: 'traces', sections: [] } })).toEqual({ status: 'outside-framework', reason: 'route' });
    for (const l2 of [
      ['A', 'B'],
      ['A1', 'B1'],
    ]) {
      const value = assembleSolveInput({ scene: input.scene!, slots: { l1: ['A', 'B'], l2 } });
      expect(prepareSkew(value)).toEqual({ status: 'outside-framework', reason: 'configuration' });
    }
    const moved = structuredClone(input.scene!);
    const vertex = moved.points.find((p) => p.id === 'A')!;
    if (vertex.def.kind !== 'coords') throw new Error('Expected native vertex');
    vertex.def.x = '999';
    expect(prepareSkew({ ...input, scene: moved })).toEqual({ status: 'outside-framework', reason: 'source-mode' });
  });

  it('keeps authored semantic identity and reserves unrelated names without importing their premises', () => {
    const input = cube();
    const scene = addPoint(input.scene!, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } }).scene;
    const task = ready({ ...input, scene });
    expect(task.plans.every((p) => !p.snapshot.points.M && p.snapshot.reservedNames.includes('M'))).toBe(true);
    const selected = assembleSolveInput({ scene, slots: { l1: ['M', 'B1'], l2: ['B', 'C1'] } });
    expect(prepareSkew(selected)).toMatchObject({
      status: 'outside-framework',
      reason: 'configuration',
      generation: [
        { id: 'goal-constructions', examined: 6, generated: 0, capHit: false },
        { id: 'construction-sources', capHit: false },
        { id: 'techniques', examined: 1, generated: 0, capHit: false, reasons: { 'not-derivable': 1 } },
      ],
    });
    scene.points.find((p) => p.id === 'M')!.def = { kind: 'midpoint', a: 'M', b: 'B' };
    expect(prepareSkew({ ...selected, scene })).toEqual({ status: 'invalid-input', reason: 'definitions' });
  });

  it('refuses unauthorized recipe widening and a geometry recipe relabelled as public volume', () => {
    const input = cube(),
      recipe = ready(input).plans.find((p) => p.recipe.argument === 'geometry')!.recipe;
    const planner = vi.spyOn(strategies, 'planSkew');
    planner.mockReturnValue([recipe, recipe, recipe]);
    expect(() => prepareSkew(input)).toThrow('uniquely named recipes');
    for (const invalid of [
      { ...recipe, argument: 'volume' as const },
      { ...recipe, auxiliaryAllowance: 4 as const },
    ]) {
      planner.mockReturnValue([invalid]);
      expect(() => prepareSkew(input)).toThrow('Invalid bounded skew recipe');
    }
    planner.mockReturnValue([{ ...recipe, id: 'another-valid-school-construction' }]);
    expect(prepareSkew(input).status).toBe('ready');
    planner.mockReturnValue([recipe]);
    expect(() => prepareSkew({ ...input, method: 'volume' })).toThrow('Invalid bounded skew recipe');
  });
});
