import { describe, expect, it } from 'vitest';
import { getTaskSpec, slotFilled, threePointPlaneOnly } from '../solve/types';
import { planSectionFromTask, sectionOfTaskField, taskFieldOfSection } from './sectionConstructions';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/scene';
import { createInitialState, reducer, SHIFTED_SECTION_TASK, type Action, type AppState } from './store';

/**
 * The plane field of the “Plane section” task holding a plane given by parallelism
 * (D-097). Such a plane enters the field only from a section — a click on it while the field
 * waits, or “Find the area of this section” — and every other road into the field keeps its
 * meaning: points and faces make a plane through points afresh.
 */

function run(state: AppState, ...actions: Action[]): AppState {
  return actions.reduce(reducer, state);
}

const idOf = (state: AppState, name: string): string =>
  state.scene.points.find((point) => point.name === name)?.id ?? '';

/**
 * A cube with K the midpoint of AB, L the midpoint of BC, and two sections: the vertical cut
 * through K and L parallel to BB₁, and the plane through A, B, C₁.
 */
function board() {
  const start = createInitialState();
  const mid = (a: string, b: string): Action => ({
    type: 'add-derived-point',
    def: { kind: 'midpoint', a: idOf(start, a), b: idOf(start, b) },
  });
  const withPoints = run(start, mid('A', 'B'), mid('B', 'C'));
  const [k, l] = withPoints.scene.points.slice(-2).map((point) => point.id);
  const refs = [k, l, idOf(start, 'B'), idOf(start, 'B1')];
  const through = [idOf(start, 'A'), idOf(start, 'B'), idOf(start, 'C1')];
  const state = run(
    withPoints,
    { type: 'add-section', plane: { refs, form: 'parallel-line' } },
    { type: 'add-section', plane: { refs: through } },
  );
  const [parallel, points] = state.scene.sections.map((section) => section.id);
  return { state, k, l, refs, through, parallel, points };
}

/** The same board with the section task chosen and its plane field waiting. */
function waiting(kind: 'section' | 'angle-line-plane' | 'angle-lines' = 'section') {
  const fixture = board();
  const key = kind === 'angle-lines' ? 'l1' : 'plane';
  const state = run(fixture.state, { type: 'set-task-kind', kind }, { type: 'set-active-slot', key });
  return { ...fixture, state };
}

describe('the plane field takes a plane given by parallelism from a section', () => {
  it('“Find the area of this section” copies the construction, and the field names that section', () => {
    const { state, refs, parallel } = board();
    const asked = run(state, { type: 'set-task-from-section', id: parallel });
    expect(asked.taskKind).toBe('section');
    expect(asked.slots.plane).toEqual({ refs, form: 'parallel-line' });
    expect(asked.message).toBeNull();
    expect(sectionOfTaskField(asked.scene, 'section', asked.slots, 'plane')?.id).toBe(parallel);
    expect(taskFieldOfSection(asked.scene, 'section', asked.slots, parallel)?.key).toBe('plane');
    expect(slotFilled(getTaskSpec('section').slots[1], asked.slots.plane)).toBe(true);
    // One undo step back to the task that was there.
    expect(reducer(asked, { type: 'undo' }).taskKind).toBe(state.taskKind);
  });

  it('a click on the section while the field waits fills it — either form', () => {
    const { state, refs, through, parallel, points } = waiting();
    const picked = run(state, { type: 'pick-section', id: parallel });
    expect(picked.slots.plane).toEqual({ refs, form: 'parallel-line' });
    // The field is full, so nothing waits any more.
    expect(picked.activeSlot).toBeNull();
    expect(sectionOfTaskField(picked.scene, 'section', picked.slots, 'plane')?.id).toBe(parallel);

    const again = run(picked, { type: 'set-active-slot', key: 'plane' }, { type: 'pick-section', id: points });
    expect(again.slots.plane).toEqual(through);
    expect(reducer(again, { type: 'undo' }).slots.plane).toEqual({ refs, form: 'parallel-line' });
  });

  it('a three-point section fills any plane field; a parallel one only the field that accepts it', () => {
    const { state, through, parallel, points } = waiting('angle-line-plane');
    expect(run(state, { type: 'pick-section', id: points }).slots.plane).toEqual(through);
    const refused = run(state, { type: 'pick-section', id: parallel });
    expect(refused.slots.plane).toEqual([]);
    expect(refused.message?.text).toBe(threePointPlaneOnly({ label: 'Плоскость' }));
  });

  it('a field of points refuses a section in words', () => {
    const { state, points } = waiting('angle-lines');
    const refused = run(state, { type: 'pick-section', id: points });
    expect(refused.slots.l1).toEqual([]);
    expect(refused.message?.text).toContain('Здесь нужно указывать точки');
  });

  it('a moved section is refused on both roads, in the button\'s words', () => {
    const { state, parallel } = waiting();
    const moved = run(state, { type: 'set-section-shift', id: parallel, shift: '1/6' });
    for (const action of [{ type: 'pick-section', id: parallel }, { type: 'set-task-from-section', id: parallel }] as Action[]) {
      const refused = run(moved, action);
      expect(refused.slots.plane).toEqual([]);
      expect(refused.message?.text).toBe(SHIFTED_SECTION_TASK);
    }
  });
});

describe('the other roads into a field that holds a parallel plane', () => {
  const filled = () => {
    const fixture = waiting();
    return { ...fixture, state: run(fixture.state, { type: 'pick-section', id: fixture.parallel }) };
  };

  it('a point starts a plane through points afresh', () => {
    const { state, k } = filled();
    const next = run(state, { type: 'set-active-slot', key: 'plane' }, { type: 'pick-point', id: k });
    expect(next.slots.plane).toEqual([k]);
  });

  it('a face replaces the plane with its own', () => {
    const { state } = filled();
    const ids = ['A', 'B', 'C', 'D'].map((name) => idOf(state, name));
    const next = run(state, { type: 'set-active-slot', key: 'plane' }, { type: 'pick-face', ids });
    expect(next.slots.plane).toEqual(ids.slice(0, 3));
  });

  it('the cross on its one chip and the field\'s own cross both clear it', () => {
    const { state } = filled();
    expect(run(state, { type: 'slot-remove-point', key: 'plane', index: 0 }).slots.plane).toEqual([]);
    expect(run(state, { type: 'restart-slot', key: 'plane' }).slots.plane).toEqual([]);
    expect(run(state, { type: 'clear-slots' }).slots.plane).toEqual([]);
  });

  it('deleting one of its points clears the whole field, and undo brings it back', () => {
    const { state, k, refs } = filled();
    const removed = run(state, { type: 'remove-point', id: k });
    expect(removed.slots.plane).toEqual([]);
    expect(removed.scene.sections.some((section) => section.plane.includes(k))).toBe(false);
    expect(reducer(removed, { type: 'undo' }).slots.plane).toEqual({ refs, form: 'parallel-line' });
  });

  it('deleting an unrelated point keeps it', () => {
    const { state, refs } = filled();
    const extra = run(state, {
      type: 'add-derived-point',
      def: { kind: 'midpoint', a: idOf(state, 'C'), b: idOf(state, 'D') },
    });
    const id = extra.scene.points[extra.scene.points.length - 1].id;
    expect(run(extra, { type: 'remove-point', id }).slots.plane).toEqual({ refs, form: 'parallel-line' });
  });
});

describe('“Construct a section in the drawing” for a plane given by parallelism', () => {
  it('builds the section the field names, and knows when it stands already', () => {
    const { state, parallel } = board();
    const asked = run(state, { type: 'set-task-from-section', id: parallel });
    const resolved = resolveScene(asked.scene);
    const faces = computeFigure(asked.scene, resolved).faces;
    expect(planSectionFromTask(asked.scene, resolved, faces, 'section', asked.slots)).toMatchObject({ ok: true, existing: true });
    expect(run(asked, { type: 'add-section-from-task' }).message?.text).toContain('Такое сечение уже построено');

    const removed = run(asked, { type: 'remove-section', id: parallel });
    expect(removed.slots.plane).toEqual(asked.slots.plane);
    const rebuilt = run(removed, { type: 'add-section-from-task' });
    expect(rebuilt.scene.sections.map((section) => section.id)).toContain(parallel);
    expect(rebuilt.scene.sections.find((section) => section.id === parallel)?.form).toBe('parallel-line');
  });
});
