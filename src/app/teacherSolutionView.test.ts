import { describe, expect, it } from 'vitest';
import { vEq, type V3 } from '../math/vec3';
import type { Cue } from '../solve/types';
import { emptyTeacherStep, type TeacherSolution, type TeacherStep, type TeacherStepObject } from '../model/teacherSolution';
import { run } from '../test/storeHarness';
import { createInitialState, type AppState } from './store';
import { teacherSolutionView, teacherStepCues } from './teacherSolutionView';
import { activeCuesOf, revealedCuesOf } from './workspaceView/cues';
import { cubeWithCylinder, modelOf } from './workspaceView/model.testSupport';

const stepOf = (show: TeacherStepObject[], patch: Partial<TeacherStep> = {}): TeacherStep => ({
  ...emptyTeacherStep('s1'),
  show,
  ...patch,
});
const viewOf = (state: AppState, steps: TeacherStep[]) => {
  const model = modelOf(state);
  const solution: TeacherSolution = { steps, answer: '', answerText: '' };
  return teacherSolutionView(solution, { scene: state.scene, ...model });
};
const endOf = (cue: Cue): V3 => {
  if (cue.kind !== 'segment') throw new Error('a segment was expected');
  return cue.to;
};
const cuesOf = (state: AppState, show: TeacherStepObject[]) => teacherStepCues(stepOf(show), { scene: state.scene, ...modelOf(state) });

describe('the teacher solution as a solution record', () => {
  it('turns steps into ordinary steps, with the authored text verbatim and a numbered title when none is written', () => {
    const view = viewOf(createInitialState(), [
      stepOf([], { title: 'Проведём  AC', text: 'потому что  ∠ABC = 90°', lines: ['AC=a\\sqrt2'] }),
      { ...emptyTeacherStep('s2') },
    ]);
    expect(view.steps[0]).toMatchObject({
      id: 's1',
      title: 'Проведём  AC',
      note: 'потому что  ∠ABC = 90°',
      lines: ['AC=a\\sqrt2'],
      cues: [],
    });
    expect(view.steps[1].title).toMatch(/2/);
    expect(view.steps[1].note).toBeUndefined();
    expect(view).toMatchObject({ warnings: [], cues: [], answerTex: '' });
    expect(view.method).toBeUndefined();
    expect(view.answerText).toBeUndefined();
  });

  it('carries the answer and the words of it', () => {
    const state = createInitialState();
    const view = teacherSolutionView(
      { steps: [], answer: '60^\\circ', answerText: 'шестьдесят' },
      { scene: state.scene, ...modelOf(state) },
    );
    expect(view).toMatchObject({ answerTex: '60^\\circ', answerText: 'шестьдесят' });
  });

  it('accepts a step with no objects: the card and the drawing show the figure alone', () => {
    const view = viewOf(createInitialState(), [stepOf([])]);
    expect(activeCuesOf(view, 1, 's1')).toEqual([]);
    expect(activeCuesOf(view, 1, null)).toEqual([]);
    expect(revealedCuesOf(view, 1)).toEqual([]);
  });
});

describe('the cues of a step', () => {
  const state = createInitialState();
  const at = (id: string) => modelOf(state).geometry.points.find((point) => point.id === id)!.position;

  it('lights a point, an edge and a face of the figure from the resolved positions', () => {
    const [point, edge, face] = cuesOf(state, [
      { kind: 'point', id: 'A' },
      { kind: 'edge', a: 'A', b: 'B' },
      { kind: 'face', refs: ['D', 'C', 'B', 'A'] },
    ]);
    expect(point).toMatchObject({ kind: 'point' });
    expect(point.kind === 'point' && vEq(point.at, at('A'))).toBe(true);
    expect(edge).toMatchObject({ kind: 'segment' });
    expect(face).toMatchObject({ kind: 'polygon', filled: true });
    expect((face as { points: unknown[] }).points).toHaveLength(4);
  });

  it('takes the colour roles in turn and never the muted one', () => {
    const objects: TeacherStepObject[] = ['A', 'B', 'C', 'D', 'A1', 'B1'].map((id) => ({ kind: 'point', id }));
    const colors = cuesOf(state, objects).map((cue) => cue.color);
    expect(colors).toEqual(['a', 'b', 'result', 'a', 'b', 'result']);
    expect(colors).not.toContain('aux');
  });

  it('lights a drawn segment, a round body and nothing for a mark', () => {
    const drawn = run(cubeWithCylinder(), { type: 'add-segment', a: 'A', b: 'C1' });
    const segment = drawn.scene.segments.find((item) => item.kind === 'drawn')!;
    const cues = cuesOf(drawn, [
      { kind: 'segment', id: segment.id },
      { kind: 'body', id: drawn.scene.bodies[0].id },
      { kind: 'mark', id: 'm:right-angle:A|B|D' },
    ]);
    expect(cues.map((cue) => cue.kind)).toEqual(['segment', 'body']);
  });

  it('lights the polygon of a section', () => {
    const cut = run(state, { type: 'add-section', plane: { refs: ['A', 'C', 'C1'] } });
    const section = cut.scene.sections[0];
    const [cue] = cuesOf(cut, [{ kind: 'section', id: section.id }]);
    expect(cue).toMatchObject({ kind: 'polygon', filled: true });
  });

  it('ignores a reference to an object that is no longer there, whatever its kind', () => {
    const gone: TeacherStepObject[] = [
      { kind: 'point', id: 'nope' },
      { kind: 'segment', id: 'nope' },
      { kind: 'edge', a: 'A', b: 'nope' },
      { kind: 'face', refs: ['A', 'B', 'nope'] },
      { kind: 'circle', id: 'nope' },
      { kind: 'section', id: 'nope' },
      { kind: 'polyhedron', id: 'nope' },
      { kind: 'body', id: 'nope' },
      { kind: 'mark', id: 'nope' },
    ];
    expect(cuesOf(state, gone)).toEqual([]);
  });

  it('follows the figure: a moved point and a retyped dimension move the cue', () => {
    const edge: TeacherStepObject = { kind: 'edge', a: 'A', b: 'B' };
    const [before] = cuesOf(state, [edge]);
    const resized = run(state, { type: 'set-template-param', key: 'a', value: '9' });
    const [after] = cuesOf(resized, [edge]);
    expect(vEq(endOf(before), endOf(after))).toBe(false);
    const moved = run(state, { type: 'set-point-coord', id: 'B', axis: 'x', value: '1/3' });
    const [dragged] = cuesOf(moved, [edge]);
    expect(vEq(endOf(before), endOf(dragged))).toBe(false);
  });
});
