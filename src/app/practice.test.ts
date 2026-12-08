import { describe, expect, it } from 'vitest';
import { canonicalEdgeKey } from '../model/sceneObjects';
import { LIBRARY } from '../tasks/library';
import { multiObjectActions } from './multiObjectActions';
import { objectActions, type ObjectAction } from './objectActions';
import {
  practiceAllows,
  practiceCut,
  practiceTraceLine,
  practiceDiagonal,
  practiceEndpointAllowed,
  practiceMidpoint,
  practiceNames,
  practiceNamedChoice,
  practicePickAllowed,
  practiceSection,
  practiceStep,
  practiceTargetKey,
  practiceTrace,
  practiceWait,
  PRACTICE_CLEAN,
  PRACTICE_DEFAULT,
  PRACTICE_FIRST_STEP_REVEALED,
  PRACTICE_SECTION_BUILT,
  PRACTICE_SOLVE,
  PRACTICE_STEPS,
  PRACTICE_WIREFRAME,
} from './practice';
import type { SceneObjectSelection, SceneObjectSelections } from './selection';
import { createInitialState, reducer, type Action, type AppState } from './store';
import { facesOf } from '../test/scenes';
import { objectContext } from '../test/storeHarness';

const edge = (a: string, b: string): SceneObjectSelection => ({ kind: 'edge', key: canonicalEdgeKey(a, b), pointIds: [a, b] });
const lineOf = (state: AppState, a: string, b: string): SceneObjectSelection => {
  const segment = state.scene.segments.find((one) => (one.a === a && one.b === b) || (one.a === b && one.b === a));
  return segment ? { kind: 'segment', id: segment.id, pointIds: [segment.a, segment.b] } : edge(a, b);
};

/**
 * The lesson played the way the interface plays it.
 *
 * Every command goes through the gate first, and a command the gate refuses never reaches
 * the reducer — so a route that finishes here is a route a teacher can actually walk. The
 * constructions are taken from the buttons themselves rather than written out a second
 * time: that is what ties the gate to what the panel really dispatches, and a renamed or
 * re-planned action fails this test instead of quietly locking the lesson.
 */
class Lesson {
  state: AppState = createInitialState();
  observed = 0;
  chosen: SceneObjectSelections = [];
  collecting: string | null = null;

  /** The workspace remembers the milestone it has seen, so reading the step records it. */
  get step(): number {
    this.observed = practiceStep(this.state, this.observed, { taskbook: this.taskbookOpen, folded: this.folded });
    return this.observed;
  }
  /** The two facts the document cannot report: the open window and the unfolded figure. */
  taskbookOpen = false;
  folded = false;

  /** One command, refused unless this step allows it. */
  run(...actions: Action[]): this {
    for (const action of actions) {
      expect(practiceAllows(this.state, this.step, action), `${action.type} at step ${this.step}`).toBe(true);
      this.state = reducer(this.state, action);
    }
    return this;
  }
  /** Choose objects on the drawing, as a press on them does. */
  choose(...selections: SceneObjectSelection[]): this {
    this.chosen = selections;
    return this;
  }
  /** The action of that name, over whatever is chosen. */
  action(id: string): ObjectAction {
    const found =
      this.chosen.length === 1
        ? objectActions(objectContext(this.state), this.chosen[0]).find((one) => one.id === id)
        : multiObjectActions(objectContext(this.state), this.chosen).find((one) => one.id === id);
    expect(found, `action ${id} is offered`).toBeTruthy();
    return found!;
  }
  /** Press it: what the panel would dispatch, through the gate. */
  press(id: string): this {
    const action = this.action(id);
    expect(action.disabled ?? false, `${id} is available`).toBe(false);
    if (action.effect.kind === 'dispatch') this.run(...action.effect.actions);
    return this;
  }
  get wait() {
    return practiceWait(this.state, this.step, { chosen: this.chosen, collecting: this.collecting });
  }
  get target(): string | null {
    return practiceTargetKey(this.wait);
  }
  takes(hit: { kind: string; id?: string; pointIds?: readonly string[] }): boolean {
    return practicePickAllowed(this.state, this.step, { chosen: this.chosen, collecting: this.collecting }, hit);
  }
}

/** The lesson up to the end of the chapter that builds the section. */
function throughTheSection(): Lesson {
  const lesson = new Lesson();
  lesson.run({ type: 'set-template', id: 'box' });
  lesson.run({ type: 'set-mode', mode: 'draw' }, { type: 'pick-point', id: 'A' }, { type: 'pick-point', id: 'B1' });
  lesson.run({ type: 'set-mode', mode: 'select' });
  lesson.choose(edge('B', 'B1')).press('midpoint');
  const midpoint = practiceMidpoint(lesson.state)!;
  lesson.run({ type: 'set-mode', mode: 'draw' }, { type: 'pick-point', id: 'A' }, { type: 'pick-point', id: midpoint.id });
  lesson.folded = true;
  expect(lesson.step).toBe(6);
  lesson.folded = false;
  lesson.run({ type: 'set-mode', mode: 'select' });
  lesson.choose(lineOf(lesson.state, 'A', midpoint.id), edge('A1', 'B1')).press('intersect-lines');
  const trace = practiceTrace(lesson.state)!;
  lesson.run({ type: 'set-mode', mode: 'draw' }, { type: 'pick-point', id: 'D1' }, { type: 'pick-point', id: trace.id });
  lesson.run({ type: 'set-mode', mode: 'select' });
  lesson.choose(lineOf(lesson.state, 'A', midpoint.id), { kind: 'point', id: 'D1' }).press('section-pair');
  return lesson;
}

describe('fixed interface practice', () => {
  it('offers the current canvas target by name at each construction step', () => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'box' });
    const empty = { chosen: [], collecting: null };
    state = reducer(state, { type: 'set-mode', mode: 'draw' });
    expect(practiceNamedChoice(state, 1, empty)).toEqual({ name: 'A', selection: { kind: 'point', id: 'A' } });
    state = reducer(state, { type: 'pick-point', id: 'A' });
    expect(practiceNamedChoice(state, 1, empty)).toEqual({ name: 'B₁', selection: { kind: 'point', id: 'B1' } });
    state = reducer(state, { type: 'pick-point', id: 'B1' });
    state = reducer(state, { type: 'set-mode', mode: 'select' });
    expect(practiceNamedChoice(state, 3, empty)?.selection).toEqual(edge('B', 'B1'));
    state = reducer(state, { type: 'add-derived-point', def: { kind: 'midpoint', a: 'B', b: 'B1' } });
    const midpoint = practiceMidpoint(state)!;
    state = reducer(state, { type: 'set-mode', mode: 'draw' });
    state = reducer(state, { type: 'pick-point', id: 'A' });
    state = reducer(state, { type: 'pick-point', id: midpoint.id });
    state = reducer(state, { type: 'set-mode', mode: 'select' });
    const before = JSON.stringify(state);
    for (const step of [7, 9]) {
      const choice = practiceNamedChoice(state, step, empty)!;
      expect(choice.selection).toEqual(lineOf(state, 'A', midpoint.id));
      expect(practicePickAllowed(state, step, empty, choice.selection)).toBe(true);
      const action = step === 7 ? 'intersect-lines' : 'section-pair';
      const chosen = { chosen: [choice.selection], collecting: null };
      expect(practiceWait(state, step, chosen)).toEqual({ kind: 'action', id: action });
      expect(practiceNamedChoice(state, step, chosen)).toBeNull();
      const collecting = { ...chosen, collecting: action };
      const operand = practiceNamedChoice(state, step, collecting)!;
      expect(operand.selection).toEqual(step === 7 ? edge('A1', 'B1') : { kind: 'point', id: 'D1' });
      expect(practicePickAllowed(state, step, collecting, operand.selection)).toBe(true);
    }
    for (const step of [0, 1, 2, 4, 5, 6, 8, 10, 11]) expect(practiceNamedChoice(state, step, empty)).toBeNull();
    expect(JSON.stringify(state)).toBe(before);
  });
  it('walks its whole route, one milestone per construction', () => {
    const lesson = new Lesson();
    expect(lesson.step).toBe(0);
    lesson.run({ type: 'set-template', id: 'box' });
    expect(lesson.step).toBe(1);
    lesson.run({ type: 'set-mode', mode: 'draw' });
    expect(lesson.step).toBe(1);
    lesson.run({ type: 'pick-point', id: 'B1' }, { type: 'pick-point', id: 'A' });
    expect(practiceDiagonal(lesson.state)).toBeDefined();
    expect(lesson.step).toBe(2);
    lesson.run({ type: 'set-mode', mode: 'select' });
    expect(lesson.step).toBe(3);

    lesson.choose(edge('B', 'B1')).press('midpoint');
    const midpoint = practiceMidpoint(lesson.state);
    expect(midpoint).toBeTruthy();
    expect(lesson.step).toBe(4);

    lesson.run({ type: 'set-mode', mode: 'draw' }, { type: 'pick-point', id: 'A' }, { type: 'pick-point', id: midpoint!.id });
    expect(practiceCut(lesson.state)).toBeDefined();
    expect(lesson.step).toBe(5);

    // Laying the figure out and folding it back are the viewport's own state, so the
    // workspace reports them; folding back counts only once it has been unfolded. Both
    // segments drawn so far travel with their faces.
    expect(lesson.folded).toBe(false);
    expect(lesson.step).toBe(5);
    lesson.folded = true;
    expect(lesson.step).toBe(6);
    lesson.folded = false;
    expect(lesson.step).toBe(7);
    lesson.run({ type: 'set-mode', mode: 'select' });
    expect(lesson.step).toBe(7);

    // The cut and the edge meet beyond both of them, so the one press continues the two
    // lines and builds the point: the trace of the cutting plane on the plane of the top face.
    lesson.choose(lineOf(lesson.state, 'A', midpoint!.id), edge('A1', 'B1'));
    expect(lesson.action('intersect-lines').label).toContain('Продолжить');
    lesson.press('intersect-lines');
    const trace = practiceTrace(lesson.state);
    expect(trace).toBeTruthy();
    expect(lesson.step).toBe(8);

    // The trace line is drawn rather than asserted: the section then lands on it.
    lesson.run({ type: 'set-mode', mode: 'draw' }, { type: 'pick-point', id: 'D1' }, { type: 'pick-point', id: trace!.id });
    expect(practiceTraceLine(lesson.state)).toBeDefined();
    expect(lesson.step).toBe(9);
    lesson.run({ type: 'set-mode', mode: 'select' });

    lesson.choose(lineOf(lesson.state, 'A', midpoint!.id), { kind: 'point', id: 'D1' }).press('section-pair');
    expect(practiceSection(lesson.state)).toBeDefined();
    expect(lesson.step).toBe(PRACTICE_SECTION_BUILT);

    lesson.run({ type: 'set-presentation', key: 'centerView', value: 'net' });
    expect(lesson.step).toBe(11);
    lesson.run({ type: 'set-presentation', key: 'centerView', value: 'projection' });
    expect(lesson.step).toBe(12);
    lesson.run({ type: 'set-presentation', key: 'projectionBase', value: { kind: 'vertex', id: 'A' } });
    expect(lesson.step).toBe(13);
    lesson.run({ type: 'set-presentation', key: 'projectionBase', value: { kind: 'face', ids: ['A', 'B', 'B1', 'A1'] } });
    expect(lesson.step).toBe(14);
    lesson.run({ type: 'set-presentation', key: 'centerView', value: 'figure' });
    expect(lesson.step).toBe(15);
    lesson.run({ type: 'set-presentation', key: 'flags', value: PRACTICE_WIREFRAME });
    expect(lesson.step).toBe(16);
    lesson.run({ type: 'set-presentation', key: 'flags', value: PRACTICE_DEFAULT });
    expect(lesson.step).toBe(17);
    lesson.taskbookOpen = true;
    expect(lesson.step).toBe(18);
    // A window closed without a choice returns the chapter to its opening action, not further.
    lesson.taskbookOpen = false;
    expect(lesson.step).toBe(18);
    lesson.taskbookOpen = true;
    lesson.run({ type: 'load-library-task', task: LIBRARY[0] });
    expect(lesson.step).toBe(PRACTICE_SOLVE);
    expect(practiceAllows(lesson.state, PRACTICE_SOLVE, { type: 'load-library-task', task: LIBRARY[1] })).toBe(false);

    // The closing chapter: the exercise is solved, its first step opened, the answer shown.
    lesson.run({ type: 'solve' });
    expect(lesson.step).toBe(PRACTICE_SOLVE + 1);
    lesson.run({ type: 'reveal-next', stepIds: ['one', 'two'] });
    expect(lesson.step).toBe(PRACTICE_FIRST_STEP_REVEALED);
    expect(lesson.state.hideAnswer).toBe(true);
    lesson.run({ type: 'toggle-hide-answer' });
    expect(lesson.step).toBe(PRACTICE_STEPS);
    expect(lesson.state.hideAnswer).toBe(false);
  });

  it('accepts unfolding only where the lesson folds the figure, and the trace only after it is folded back', () => {
    const lesson = new Lesson();
    lesson.run({ type: 'set-template', id: 'box' });
    lesson.run({ type: 'set-mode', mode: 'draw' }, { type: 'pick-point', id: 'A' }, { type: 'pick-point', id: 'B1' });
    lesson.run({ type: 'set-mode', mode: 'select' });
    lesson.choose(edge('B', 'B1')).press('midpoint');
    const midpoint = practiceMidpoint(lesson.state)!;
    lesson.run({ type: 'set-mode', mode: 'draw' }, { type: 'pick-point', id: 'A' }, { type: 'pick-point', id: midpoint.id });
    const cut = lineOf(lesson.state, 'A', midpoint.id);
    const intersect: Action = { type: 'intersect-lines', selections: [cut, edge('A1', 'B1')] };
    // The unfold button is the viewport's own and no command, so the lesson reads it back as
    // the stage: it is a milestone exactly once, at step 5, and the figure must be folded again.
    const stage = (folded: boolean) => ({ taskbook: false, folded });
    expect(practiceStep(lesson.state, 4, stage(true))).toBe(6);
    expect(practiceStep(lesson.state, 4, stage(false))).toBe(5);
    expect(practiceStep(lesson.state, 5, stage(true))).toBe(6);
    expect(practiceStep(lesson.state, 5, stage(false))).toBe(5);
    // Before the figure is folded back the intersection is refused, and a segment tool
    // that is not part of the step is not offered either.
    for (const step of [5, 6]) {
      expect(practiceAllows(lesson.state, step, intersect), `step ${step}`).toBe(false);
      expect(practiceAllows(lesson.state, step, { type: 'set-mode', mode: 'draw' })).toBe(false);
    }
    lesson.state = reducer(lesson.state, { type: 'set-mode', mode: 'select' });
    expect(practiceAllows(lesson.state, 7, intersect)).toBe(true);
    expect(practiceTargetKey(practiceWait(lesson.state, 7, { chosen: [], collecting: null }))).toBe('object');
    // The unfold steps ask nothing of the drawing: no tool, no object.
    expect(practiceWait(lesson.state, 5, { chosen: [], collecting: null })).toBeNull();
    expect(practiceWait(lesson.state, 6, { chosen: [], collecting: null })).toBeNull();
  });

  it('leaves the solution walkthrough free from its first step on, and after the lesson', () => {
    const lesson = new Lesson();
    const state = lesson.state;
    const ids = ['one', 'two'];
    const navigation: Action[] = [
      { type: 'reveal-next', stepIds: ids },
      { type: 'reveal-prev', stepIds: ids },
      { type: 'reveal-all', stepIds: ids },
      { type: 'toggle-hide-answer' },
      { type: 'collapse-steps' },
      { type: 'set-active-step', id: 'one' },
      { type: 'set-walkthrough-view', view: 'collapsed' },
      { type: 'set-walkthrough-view', view: 'card' },
    ];
    for (const action of navigation) {
      for (let step = 0; step <= PRACTICE_STEPS; step++) {
        const expected =
          action.type === 'collapse-steps' || action.type === 'set-active-step' || action.type === 'set-walkthrough-view'
            ? step >= PRACTICE_SOLVE
            : step >= PRACTICE_SOLVE + 1;
        expect(practiceAllows(state, step, action), `${action.type} at ${step}`).toBe(expected);
      }
    }
    // The figure and the exercise stay as they were: editing is not part of reading.
    const editing: Action[] = [
      { type: 'set-template', id: 'cube' },
      { type: 'set-mode', mode: 'draw' },
      { type: 'undo' },
      { type: 'set-presentation', key: 'centerView', value: 'net' },
      { type: 'load-library-task', task: LIBRARY[1] },
      { type: 'set-presentation', key: 'flags', value: PRACTICE_WIREFRAME },
    ];
    for (const action of editing) {
      for (const step of [PRACTICE_SOLVE + 1, PRACTICE_SOLVE + 2, PRACTICE_STEPS]) {
        expect(practiceAllows(state, step, action), `${action.type} at ${step}`).toBe(false);
      }
    }
    // The card can be left only when the lesson is over, and opened again afterwards.
    expect(practiceAllows(state, PRACTICE_SOLVE + 2, { type: 'exit-walkthrough' })).toBe(false);
    expect(practiceAllows(state, PRACTICE_STEPS, { type: 'exit-walkthrough' })).toBe(true);
    expect(practiceAllows(state, PRACTICE_STEPS, { type: 'enter-walkthrough', solve: false })).toBe(true);
    expect(practiceAllows(state, PRACTICE_STEPS, { type: 'solve' })).toBe(true);
  });

  it('observes a display the lesson did not ask for as no progress at all', () => {
    const lesson = throughTheSection();
    const state = lesson.state;
    const stage = { taskbook: false, folded: false };
    expect(practiceStep({ ...state, presentation: { ...state.presentation, flags: PRACTICE_CLEAN } }, 15, stage)).toBe(15);
    expect(practiceStep({ ...state, presentation: { ...state.presentation, flags: PRACTICE_WIREFRAME } }, 15, stage)).toBe(16);
    expect(practiceStep({ ...state, presentation: { ...state.presentation, flags: PRACTICE_DEFAULT } }, 15, stage)).toBe(15);
    expect(practiceStep({ ...state, presentation: { ...state.presentation, flags: PRACTICE_CLEAN } }, 16, stage)).toBe(16);
    expect(practiceStep({ ...state, presentation: { ...state.presentation, flags: PRACTICE_DEFAULT } }, 16, stage)).toBe(17);
  });

  it('shares endpoint restrictions for every vertex of both segments it draws', () => {
    const lesson = new Lesson();
    lesson.run({ type: 'set-template', id: 'box' });
    lesson.run({ type: 'set-mode', mode: 'draw' });
    for (const pending of [null, 'A', 'B1']) {
      const current = { ...lesson.state, pendingSegmentStart: pending };
      for (const point of current.scene.points) {
        const allowed = ['A', 'B1'].includes(point.id) && point.id !== pending;
        expect(practiceEndpointAllowed(current, 1, point.id)).toBe(allowed);
        expect(practiceAllows(current, 1, { type: 'pick-point', id: point.id })).toBe(allowed);
        expect(practiceEndpointAllowed(current, 3, point.id)).toBe(false);
      }
    }
    // The second segment runs from A to the midpoint, and only those two answer.
    const drawing = throughTheSection();
    const midpoint = practiceMidpoint(drawing.state)!;
    const cutting = { ...drawing.state, mode: 'draw' as const, pendingSegmentStart: null };
    for (const point of cutting.scene.points) {
      const allowed = ['A', midpoint.id].includes(point.id);
      expect(practiceEndpointAllowed(cutting, 4, point.id)).toBe(allowed);
      expect(practiceEndpointAllowed({ ...cutting, pendingSegmentStart: 'A' }, 4, point.id)).toBe(allowed && point.id !== 'A');
      expect(practiceEndpointAllowed(cutting, 5, point.id)).toBe(false);
    }
    // A tool the step does not teach takes no taps at all.
    expect(practiceEndpointAllowed({ ...cutting, mode: 'select' }, 4, 'A')).toBe(false);
  });

  it('rejects off-step mutations and constructions of the wrong objects', () => {
    const lesson = throughTheSection();
    const midpoint = practiceMidpoint(lesson.state)!;
    const forbidden: Action[] = [
      { type: 'undo' },
      { type: 'redo' },
      { type: 'set-template', id: 'cube' },
      { type: 'set-task-kind', kind: 'angle-lines' },
      { type: 'finish-segment-at', x: '1', y: '2', z: '3' },
    ];
    for (let step = 0; step <= PRACTICE_STEPS; step++) {
      for (const action of forbidden) expect(practiceAllows(lesson.state, step, action)).toBe(false);
    }
    const cut = lineOf(lesson.state, 'A', midpoint.id);
    const taught: { action: Action; step: number }[] = [
      { action: { type: 'add-derived-point', def: { kind: 'midpoint', a: 'B', b: 'B1' } }, step: 3 },
      { action: { type: 'intersect-lines', selections: [cut, edge('A1', 'B1')] }, step: 7 },
      { action: { type: 'add-section-from-pair', selections: [cut, { kind: 'point', id: 'D1' }] }, step: 9 },
      { action: { type: 'set-presentation', key: 'projectionBase', value: { kind: 'vertex', id: 'A' } }, step: 12 },
      { action: { type: 'set-presentation', key: 'projectionBase', value: { kind: 'face', ids: ['B1', 'A1', 'A', 'B'] } }, step: 13 },
    ];
    for (const { action, step } of taught) {
      for (let at = 0; at <= PRACTICE_STEPS; at++) {
        expect(practiceAllows(lesson.state, at, action), `${action.type} at ${at}`).toBe(at === step);
      }
    }
    // The same construction over other objects is another construction, and no step wants it.
    const strays: Action[] = [
      { type: 'add-derived-point', def: { kind: 'midpoint', a: 'A', b: 'B' } },
      { type: 'intersect-lines', selections: [cut, edge('A', 'B')] },
      { type: 'intersect-lines', selections: [edge('A', 'B'), edge('A1', 'B1')] },
      { type: 'add-section-from-pair', selections: [cut, { kind: 'point', id: 'C1' }] },
      { type: 'add-section-from-pair', selections: [edge('A', 'B'), { kind: 'point', id: 'D1' }] },
    ];
    for (let step = 0; step <= PRACTICE_STEPS; step++) {
      for (const action of strays) expect(practiceAllows(lesson.state, step, action)).toBe(false);
    }
  });

  it('marks one object at a time and takes a press on that object only', () => {
    const lesson = new Lesson();
    lesson.run({ type: 'set-template', id: 'box' });
    lesson.run({ type: 'set-mode', mode: 'draw' }, { type: 'pick-point', id: 'A' }, { type: 'pick-point', id: 'B1' });
    lesson.run({ type: 'set-mode', mode: 'select' });

    /** Every point and every edge of the box, and what the step does with a press on it. */
    const sweep = (lesson: Lesson, expected: { kind: string; id?: string; pointIds?: [string, string] }[]) => {
      const takes = (hit: { kind: string; id?: string; pointIds?: readonly string[] }) =>
        expected.some(
          (one) =>
            one.kind === hit.kind && (one.id ?? '') === (hit.id ?? '') && (one.pointIds ?? []).join('|') === (hit.pointIds ?? []).join('|'),
        );
      for (const point of lesson.state.scene.points) {
        const hit = { kind: 'point', id: point.id };
        expect(lesson.takes(hit), `point ${point.name}`).toBe(takes(hit));
      }
      for (const face of facesOf(lesson.state)) {
        for (let index = 0; index < face.ids.length; index++) {
          const pointIds: [string, string] = [face.ids[index], face.ids[(index + 1) % face.ids.length]];
          const hit = { kind: 'segment', pointIds };
          expect(lesson.takes(hit), `edge ${pointIds.join('')}`).toBe(takes(hit));
        }
        expect(lesson.takes({ kind: 'face', pointIds: [...face.ids] }), `face ${face.ids.join('')}`).toBe(false);
      }
    };

    expect(lesson.target).toBe('object');
    sweep(lesson, [
      { kind: 'segment', pointIds: ['B', 'B1'] },
      { kind: 'segment', pointIds: ['B1', 'B'] },
    ]);
    lesson.choose(edge('B', 'B1'));
    expect(lesson.target).toBe('midpoint');
    sweep(lesson, []);
    lesson.press('midpoint').choose();
    const midpoint = practiceMidpoint(lesson.state)!;

    expect(lesson.target).toBe('draw-tool');
    lesson.run({ type: 'set-mode', mode: 'draw' });
    expect(lesson.target).toBe('endpoint');
    sweep(lesson, [
      { kind: 'point', id: 'A' },
      { kind: 'point', id: midpoint.id },
    ]);
    lesson.run({ type: 'pick-point', id: 'A' });
    sweep(lesson, [{ kind: 'point', id: midpoint.id }]);
    lesson.run({ type: 'pick-point', id: midpoint.id });
    // The figure is laid out and folded back before the construction goes on.
    lesson.folded = true;
    expect(lesson.step).toBe(6);
    lesson.folded = false;
    expect(lesson.target).toBe('select-tool');
    lesson.run({ type: 'set-mode', mode: 'select' });

    expect(lesson.target).toBe('object');
    sweep(lesson, [
      { kind: 'segment', pointIds: ['A', midpoint.id] },
      { kind: 'segment', pointIds: [midpoint.id, 'A'] },
    ]);
    lesson.choose(lineOf(lesson.state, 'A', midpoint.id));
    expect(lesson.target).toBe('intersect-lines');
    lesson.collecting = 'intersect-lines';
    expect(lesson.target).toBe('operand');
    sweep(lesson, [
      { kind: 'segment', pointIds: ['A1', 'B1'] },
      { kind: 'segment', pointIds: ['B1', 'A1'] },
    ]);
    lesson.choose(lineOf(lesson.state, 'A', midpoint.id), edge('A1', 'B1')).press('intersect-lines');
    lesson.collecting = null;
    const trace = practiceTrace(lesson.state)!;

    // The trace line is drawn from the vertex to the point just built, and both ends answer.
    expect(lesson.target).toBe('draw-tool');
    lesson.run({ type: 'set-mode', mode: 'draw' });
    expect(lesson.target).toBe('endpoint');
    sweep(lesson, [
      { kind: 'point', id: 'D1' },
      { kind: 'point', id: trace.id },
    ]);
    lesson.run({ type: 'pick-point', id: 'D1' });
    sweep(lesson, [{ kind: 'point', id: trace.id }]);
    lesson.run({ type: 'pick-point', id: trace.id });
    lesson.run({ type: 'set-mode', mode: 'select' });

    // A finished construction hands the column what it built, so the trace line is what
    // stands chosen — and the next step asks for the cut rather than for whatever is chosen.
    lesson.choose(lineOf(lesson.state, 'D1', trace.id));
    expect(lesson.target).toBe('object');
    lesson.choose(lineOf(lesson.state, 'A', midpoint.id));
    expect(lesson.target).toBe('section-pair');
    lesson.collecting = 'section-pair';
    expect(lesson.target).toBe('operand');
    sweep(lesson, [{ kind: 'point', id: 'D1' }]);
  });

  it('names the two built points the way the drawing will name them', () => {
    const lesson = new Lesson();
    lesson.run({ type: 'set-template', id: 'box' });
    lesson.run({ type: 'set-mode', mode: 'draw' }, { type: 'pick-point', id: 'A' }, { type: 'pick-point', id: 'B1' });
    lesson.run({ type: 'set-mode', mode: 'select' });
    const promised = practiceNames(lesson.state);
    const walked = throughTheSection();
    const built = practiceNames(walked.state);
    expect(built.midpoint).toBe(promised.midpoint);
    expect(built.trace).toBe(promised.trace);
    // The cut is called what the drawing calls it, and the trace renames it: continuing a
    // segment past its ends makes it a line, and the step that asks for it again says so.
    expect(promised.cut).toBe(`отрезок A${promised.midpoint}`);
    expect(built.cut).toBe(`прямую A${built.midpoint}`);
    expect(walked.state.scene.points.find((point) => point.id === practiceMidpoint(walked.state)!.id)!.name).toBe(promised.midpoint);
    expect(walked.state.scene.points.find((point) => point.id === practiceTrace(walked.state)!.id)!.name).toBe(promised.trace);
  });
});
