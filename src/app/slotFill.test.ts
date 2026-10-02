import { describe, expect, it } from 'vitest';
import { computeFigure } from '../model/figure';
import { faceRefsForDisplay, resolveScene } from '../model/scene';
import { TASK_SPECS, slotFilled, slotHasValue, slotTakes, targetTakes } from '../solve/types';
import type { StatementReference } from './document';
import { fillSlotActions, referenceRole, slotAcceptsReference } from './slotFill';
import { createInitialState, reducer, type Action, type AppState } from './store';

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

function faceOf(state: AppState): string[] {
  const face = computeFigure(state.scene, resolveScene(state.scene)).faces[0];
  return faceRefsForDisplay(state.scene, face.ids);
}

describe('what an object becomes for a task field', () => {
  it('a template parameter and the task field itself are not objects', () => {
    expect(referenceRole({ kind: 'parameter', key: 'a' })).toBeNull();
    expect(referenceRole({ kind: 'taskField', key: 'l1' })).toBeNull();
    const line = TASK_SPECS.find((spec) => spec.kind === 'angle-lines')!.slots[0];
    expect(slotAcceptsReference(line, { kind: 'taskField', key: 'l2' })).toBe(false);
    expect(fillSlotActions(line, { kind: 'parameter', key: 'a' })).toBeNull();
  });

  it('a field accepting an object follows the same rule as a click on the drawing', () => {
    const cases: { reference: StatementReference; role: 'point' | 'line' | 'plane' | 'body' | 'polyhedron' }[] = [
      { reference: { kind: 'point', pointId: 'p' }, role: 'point' },
      { reference: { kind: 'line', a: 'p', b: 'q' }, role: 'line' },
      { reference: { kind: 'face', refs: ['p', 'q', 'r'] }, role: 'plane' },
      { reference: { kind: 'body', bodyId: 'b' }, role: 'body' },
      { reference: { kind: 'polyhedron', polyhedronId: 'polyhedron-a+b+c+d' }, role: 'polyhedron' },
    ];
    for (const spec of TASK_SPECS) {
      for (const slot of spec.slots) {
        for (const { reference, role } of cases) {
          expect(slotAcceptsReference(slot, reference)).toBe(slotTakes(slot, role));
        }
      }
    }
  });

  it('a figure goes only into a field that offers it, and a polyhedron on points into a field that accepts it', () => {
    for (const spec of TASK_SPECS) {
      for (const slot of spec.slots) {
        expect(slotAcceptsReference(slot, { kind: 'figure' })).toBe(targetTakes(slot.target, 'figure'));
        expect(slotAcceptsReference(slot, { kind: 'polyhedron', polyhedronId: 'polyhedron-a+b+c+d' }))
          .toBe(targetTakes(slot.target, 'polyhedron'));
      }
    }
  });

  it('what each body field takes: the section never takes a polyhedron on points', () => {
    const taken = (kind: string) => {
      const slot = TASK_SPECS.find((spec) => spec.kind === kind)!.slots.find((field) => field.target)!;
      return (['figure', 'body', 'polyhedron'] as const).filter((object) => targetTakes(slot.target, object));
    };
    expect(taken('section')).toEqual(['figure', 'body']);
    expect(taken('solid-volume')).toEqual(['figure', 'body', 'polyhedron']);
    expect(taken('solid-surface-area')).toEqual(['figure', 'body', 'polyhedron']);
    expect(taken('polyhedron-kind')).toEqual(['figure', 'polyhedron']);
    expect(targetTakes('body', 'figure')).toBe(false);
    expect(targetTakes(undefined, 'figure')).toBe(false);
  });

  it('filling from the list puts exactly the same into the field as a click on the drawing', () => {
    const state = createInitialState();
    const face = faceOf(state);
    const plane = TASK_SPECS.find((spec) => spec.kind === 'plane-equation')!.slots[0];

    const byList = run(
      run(state, { type: 'set-task-kind', kind: 'plane-equation' }),
      ...fillSlotActions(plane, { kind: 'face', refs: face })!,
    );
    const byDrawing = run(
      run(state, { type: 'set-task-kind', kind: 'plane-equation' }),
      { type: 'set-active-slot', key: plane.key },
      { type: 'pick-face', ids: face },
    );
    expect(byList.slots[plane.key]).toEqual(byDrawing.slots[plane.key]);
    expect(slotFilled(plane, byList.slots[plane.key])).toBe(true);
  });

  it('a line fills the field with both ends, while a point fills one at a time', () => {
    const state = createInitialState();
    const [a, b] = state.scene.points.map((point) => point.id);
    const line = TASK_SPECS.find((spec) => spec.kind === 'angle-lines')!.slots[0];

    expect(run(state, ...fillSlotActions(line, { kind: 'line', a, b })!).slots[line.key]).toEqual([a, b]);
    expect(run(state, ...fillSlotActions(line, { kind: 'point', pointId: a })!).slots[line.key]).toEqual([a]);
  });

  it('the field keeps waiting for an object after filling from the list exactly as after a click', () => {
    const state = createInitialState();
    const [a] = state.scene.points.map((point) => point.id);
    const line = TASK_SPECS.find((spec) => spec.kind === 'angle-lines')!.slots[0];
    const next = run(state, ...fillSlotActions(line, { kind: 'point', pointId: a })!);
    // An incomplete field stays waiting — otherwise the next object would have to be requested again.
    expect(next.activeSlot).toBe(line.key);
    expect(next.mode).toBe('select');
  });

  it('the value of a field is not the same as its being filled', () => {
    const line = TASK_SPECS.find((spec) => spec.kind === 'angle-lines')!.slots[0];
    expect(slotHasValue(undefined)).toBe(false);
    expect(slotHasValue([])).toBe(false);
    expect(slotHasValue(['a'])).toBe(true);
    expect(slotFilled(line, ['a'])).toBe(false);
  });
});
