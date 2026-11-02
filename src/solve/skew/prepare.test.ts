import { afterEach, describe, expect, it, vi } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { replay } from '../claim/replay';
import { parseExact } from '../../math/parse';
import { application, ref } from '../claim/core.testSupport';
import type { SolveInput } from '../types';
import { prepareSkew } from './prepare';
import * as ordinary from '../claim/ordinaryFamily';
import { solvePreparedSkew } from './solve';
import { SKEW_RULES } from './registry';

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
              expect(task.ordinary.goal).toEqual(initial.ordinary.goal);
              expect(task.source.figure).toEqual(initial.source.figure);
              expect(FIGURE_AUTHORITY.validate(task.source)).toBe(true);
              expect(Object.isFrozen(task.source)).toBe(true);
              expect(task.ordinary.source).toBe(task.source);
              expect(task.ordinary.context).toBe(task.context);
              expect(task.ordinary.owner).toBe('ordinary.skew.v1');
              expect(Object.values(task.source.points).filter((point) => point.origin === 'auxiliary')).toHaveLength(0);
            }
      }
  });

  it('separates invalid fields and source mismatch from unsupported configurations before planning', () => {
    const input = cube(),
      planner = vi.spyOn(ordinary, 'solveOrdinaryFamily');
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
    expect(task.source.points.M).toBeUndefined();
    expect(task.source.reservedNames).toContain('M');
    const selected = assembleSolveInput({ scene, slots: { l1: ['M', 'B1'], l2: ['B', 'C1'] } });
    const admitted = ready(selected);
    expect(Object.values(admitted.source.points).map((point) => point.definition.kind)).toContain('division');
    expect(FIGURE_AUTHORITY.validate(admitted.source)).toBe(true);
    expect(admitted.source.points.M).toMatchObject({
      origin: 'given',
      definition: { kind: 'division', a: 'A', b: 'B', t: parseExact('1/2') },
    });
    const sourceRule = SKEW_RULES.find((rule) => rule.id === 'source.admit')!;
    const snapshot = admitted.source;
    const source = Object.entries(snapshot.sources).find(([, entry]) => entry.claim.kind === 'division' && entry.claim.point === 'M')!;
    expect(source).toBeDefined();
    expect(source[1]).toMatchObject({ origin: { kind: 'point-definition', point: 'M' } });
    const binding = { kind: 'source.admit' as const, source: source[0] };
    const checked = sourceRule.check(snapshot, binding, []);
    expect(checked).not.toBeNull();
    if (!checked) throw Error('Missing authored definition declaration');
    const declaration = application(snapshot, binding, [], checked.outputs, checked.introduces);
    const replayed = replay(
      snapshot,
      { root: ref(declaration), applications: [declaration.id] },
      { [declaration.id]: declaration },
      SKEW_RULES,
      undefined,
      FIGURE_AUTHORITY,
      { context: admitted.context },
    );
    expect(replayed.ok).toBe(true);
    if (!replayed.ok) throw Error(replayed.error);
    expect(replayed.proof.applications[0].outputs[0]).toEqual(source[1].claim);
    scene.points.find((p) => p.id === 'M')!.def = { kind: 'midpoint', a: 'M', b: 'B' };
    expect(prepareSkew({ ...selected, scene })).toEqual({ status: 'invalid-input', reason: 'definitions' });
  });

  it('refuses a source-only task relabelled as another public method', () => {
    const task = ready(cube());
    const relabelled = { ...task, context: { ...task.context, method: 'volume' as const } };
    expect(solvePreparedSkew(relabelled, { rules: SKEW_RULES })).toMatchObject({ status: 'invalid-input', reason: 'definitions' });
  });
});
