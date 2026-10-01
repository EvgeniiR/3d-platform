import { describe, expect, it } from 'vitest';
import { computeFigure } from '../model/figure';
import { faceRefsForDisplay, resolveScene } from '../model/scene';
import { TASK_SPECS, slotFilled, slotHasValue, slotTakes } from '../solve/types';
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

describe('чем объект становится для поля задачи', () => {
  it('параметр заготовки и само поле задачи объектами не являются', () => {
    expect(referenceRole({ kind: 'parameter', key: 'a' })).toBeNull();
    expect(referenceRole({ kind: 'taskField', key: 'l1' })).toBeNull();
    const line = TASK_SPECS.find((spec) => spec.kind === 'angle-lines')!.slots[0];
    expect(slotAcceptsReference(line, { kind: 'taskField', key: 'l2' })).toBe(false);
    expect(fillSlotActions(line, { kind: 'parameter', key: 'a' })).toBeNull();
  });

  it('приём объекта полем — то же правило, что у щелчка по чертежу', () => {
    const cases: { reference: StatementReference; role: 'point' | 'line' | 'plane' | 'body' }[] = [
      { reference: { kind: 'point', pointId: 'p' }, role: 'point' },
      { reference: { kind: 'line', a: 'p', b: 'q' }, role: 'line' },
      { reference: { kind: 'face', refs: ['p', 'q', 'r'] }, role: 'plane' },
      { reference: { kind: 'body', bodyId: 'b' }, role: 'body' },
    ];
    for (const spec of TASK_SPECS) {
      for (const slot of spec.slots) {
        for (const { reference, role } of cases) {
          expect(slotAcceptsReference(slot, reference)).toBe(slotTakes(slot, role));
        }
      }
    }
  });

  it('многогранник идёт только в поле, которое предлагает выбор между ним и телом', () => {
    for (const spec of TASK_SPECS) {
      for (const slot of spec.slots) {
        expect(slotAcceptsReference(slot, { kind: 'figure' })).toBe(slot.target === 'figure-or-body');
      }
    }
  });

  it('заполнение из списка кладёт в поле ровно то же, что щелчок по чертежу', () => {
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

  it('прямая заполняет поле обоими концами, а точка — по одной', () => {
    const state = createInitialState();
    const [a, b] = state.scene.points.map((point) => point.id);
    const line = TASK_SPECS.find((spec) => spec.kind === 'angle-lines')!.slots[0];

    expect(run(state, ...fillSlotActions(line, { kind: 'line', a, b })!).slots[line.key]).toEqual([a, b]);
    expect(run(state, ...fillSlotActions(line, { kind: 'point', pointId: a })!).slots[line.key]).toEqual([a]);
  });

  it('поле ждёт объект после заполнения из списка ровно как после щелчка', () => {
    const state = createInitialState();
    const [a] = state.scene.points.map((point) => point.id);
    const line = TASK_SPECS.find((spec) => spec.kind === 'angle-lines')!.slots[0];
    const next = run(state, ...fillSlotActions(line, { kind: 'point', pointId: a })!);
    // Неполное поле остаётся ожидающим — иначе следующий объект пришлось бы просить заново.
    expect(next.activeSlot).toBe(line.key);
    expect(next.mode).toBe('select');
  });

  it('значение поля — не то же, что его заполненность', () => {
    const line = TASK_SPECS.find((spec) => spec.kind === 'angle-lines')!.slots[0];
    expect(slotHasValue(undefined)).toBe(false);
    expect(slotHasValue([])).toBe(false);
    expect(slotHasValue(['a'])).toBe(true);
    expect(slotFilled(line, ['a'])).toBe(false);
  });
});
