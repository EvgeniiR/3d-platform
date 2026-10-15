import { describe, expect, it } from 'vitest';
import {
  practiceNames,
  practiceWait,
  practiceTargetKey,
  practiceMidpoint,
  PRACTICE_SOLVE,
  PRACTICE_STEPS,
  PRACTICE_TASKBOOK,
} from '../../app/practice';
import type { SceneObjectSelection } from '../../app/selection';
import { createInitialState, reducer, type AppState } from '../../app/store';
import { guidanceCopy, guidanceMiss } from './practiceGuidance';

/** The lesson's board just before the chapter that builds a section finishes. */
function board(): AppState {
  let state = reducer(createInitialState(), { type: 'set-template', id: 'box' });
  state = reducer(state, { type: 'set-mode', mode: 'draw' });
  state = reducer(state, { type: 'pick-point', id: 'A' });
  state = reducer(state, { type: 'pick-point', id: 'B1' });
  state = reducer(state, { type: 'set-mode', mode: 'select' });
  state = reducer(state, { type: 'add-derived-point', def: { kind: 'midpoint', a: 'B', b: 'B1' } });
  const midpoint = practiceMidpoint(state)!;
  state = reducer(state, { type: 'set-mode', mode: 'draw' });
  state = reducer(state, { type: 'pick-point', id: 'A' });
  state = reducer(state, { type: 'pick-point', id: midpoint.id });
  return reducer(state, { type: 'set-mode', mode: 'select' });
}

/** Every target the panel can light, whichever step it is on. */
const TARGETS = [
  'template',
  'figure-editor',
  'draw-tool',
  'select-tool',
  'endpoint',
  'object',
  'operand',
  'midpoint',
  'intersect-lines',
  'section-pair',
  'appearance',
  'wireframe',
  'normal',
  'net-tab',
  'projection-tab',
  'projection-base',
  'figure-tab',
];

describe('the words of the fixed lesson', () => {
  it('gives every step outside the taskbook chapter its own sentences', () => {
    const taskbook = guidanceCopy(PRACTICE_TASKBOOK, 'library-list', null);
    // Everything but the two steps the collection window owns: a step with no words of its
    // own falls through to that window's copy, which is how a new one would arrive unexplained.
    const steps = [...Array(PRACTICE_STEPS).keys()].filter((step) => step < PRACTICE_TASKBOOK || step >= PRACTICE_SOLVE);
    for (const step of steps) {
      for (const target of TARGETS) {
        const copy = guidanceCopy(step, target, null);
        // The closing chapter's copy is the end of the chain: a step that reached it has
        // no words of its own, which is how a new step would silently arrive unexplained.
        expect(copy.title, `step ${step} · ${target}`).not.toBe(taskbook.title);
        expect(copy.title.length, `step ${step} · ${target}`).toBeGreaterThan(0);
        expect(copy.instruction.length, `step ${step} · ${target}`).toBeGreaterThan(0);
        expect(copy.purpose.length, `step ${step} · ${target}`).toBeGreaterThan(0);
      }
    }
  });

  it('calls the two built points by the letters the drawing gives them', () => {
    const state = board();
    const names = practiceNames(state);
    const midpoint = practiceMidpoint(state)!;
    expect(names.midpoint).toBe(midpoint.name);
    for (const step of [4, 5, 6, 7, 8, 9]) {
      for (const target of ['object', 'operand', 'intersect-lines', 'section-pair', 'endpoint']) {
        const copy = guidanceCopy(step, target, 'A', names);
        const said = `${copy.title} ${copy.instruction} ${copy.purpose} ${copy.tip ?? ''}`;
        // No sentence may promise a letter the drawing does not use for these two points.
        for (const letter of ['M', 'N']) {
          if (names.midpoint !== letter && names.trace !== letter) {
            expect(said.includes(` ${letter}`), `step ${step} · ${target}`).toBe(false);
          }
        }
      }
    }
  });

  it('answers a wrong press by naming the object in the words the interface uses', () => {
    const state = board();
    const midpoint = practiceMidpoint(state)!;
    const wait = (step: number, chosen: Parameters<typeof practiceWait>[2]['chosen'], collecting: string | null = null) =>
      practiceWait(state, step, { chosen, collecting });
    // The edge of the polyhedron is an «ребро», the teacher's own line an «отрезок».
    expect(guidanceMiss(state, 3, wait(3, []))).toBe('Это другой объект. Нажмите ребро BB₁ на чертеже.');
    const cut = wait(7, []);
    expect(practiceTargetKey(cut)).toBe('object');
    expect(guidanceMiss(state, 7, cut)).toBe(`Это другой объект. Нажмите отрезок A${midpoint.name} на чертеже.`);
    const line: SceneObjectSelection = { kind: 'segment', id: state.scene.segments[1].id, pointIds: ['A', midpoint.id] };
    expect(guidanceMiss(state, 7, wait(7, [line], 'intersect-lines'))).toBe('Это другой объект. Нажмите ребро A₁B₁ на чертеже.');
    expect(guidanceMiss(state, 9, wait(9, [line], 'section-pair'))).toBe('Это другой объект. Нажмите вершину D₁ на чертеже.');
    // A step answered by a button says so instead of naming an object on the drawing.
    expect(guidanceMiss(state, 3, wait(3, [{ kind: 'edge', key: 'B|B1', pointIds: ['B', 'B1'] }]))).toContain('выделенная кнопка');
  });
});
