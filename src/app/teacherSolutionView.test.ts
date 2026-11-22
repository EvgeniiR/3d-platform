import { describe, expect, it } from 'vitest';
import { vEq, type V3 } from '../math/vec3';
import { sceneMarks } from '../model/markDefinition';
import type { Cue } from '../solve/types';
import { emptyTeacherStep, type TeacherSolution, type TeacherStep, type TeacherStepObject } from '../model/teacherSolution';
import { run } from '../test/storeHarness';
import { objectActions } from './objectActions';
import { createInitialState, type AppState } from './store';
import { notYetAppeared } from './visibility';
import { teacherSolutionView, teacherStepCues } from './teacherSolutionView';
import { activeCuesOf, revealedCuesOf } from './workspaceView/cues';
import { cubeWithCylinder, modelOf } from './workspaceView/model.testSupport';
import { standingProjectionBase, stepPlaneOf } from './workspaceView/projectionView';
import { trueShapeSubjects } from './workspaceView/trueShape';

const stepOf = (show: TeacherStepObject[], patch: Partial<TeacherStep> = {}): TeacherStep => ({
  ...emptyTeacherStep('s1'),
  show,
  ...patch,
});
const viewOf = (state: AppState, steps: TeacherStep[]) => {
  const model = modelOf(state);
  const solution: TeacherSolution = { steps, answer: '', answerText: '' };
  return teacherSolutionView(solution, {
    scene: state.scene,
    ...model,
    hiddenPolygons: model.hidden.polygons,
    staged: notYetAppeared(state),
  });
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

describe('staged planar objects in authored steps', () => {
  const stepIds = ['s1', 's2'];
  const openFirst = (state: AppState) =>
    run(state, { type: 'enter-walkthrough', solve: false, source: 'teacher' }, { type: 'reveal-next', stepIds });
  const viewFor = (state: AppState) => viewOf(state, state.scene.teacherSolution!.steps);

  it('makes a later appearance control early highlights, true-shape views, and rewinding', () => {
    const initial = run(
      createInitialState(),
      { type: 'add-section', plane: { refs: ['A', 'B', 'C'] } },
      { type: 'add-face-circle', kind: 'face-circumcircle', refs: ['A', 'B', 'C', 'D'] },
      { type: 'add-mark', mark: { kind: 'right-angle', at: 'A', a: 'B', b: 'D' } },
      { type: 'teacher-step-add' },
      { type: 'teacher-step-add' },
    );
    const section = { kind: 'section', id: initial.scene.sections[0].id } as const;
    const circle = { kind: 'circle', id: initial.scene.circles[0].id } as const;
    const mark = { kind: 'mark', id: sceneMarks(initial.scene)[0].id } as const;
    const prepared = [section, circle, mark].reduce(
      (state, object) =>
        run(
          state,
          { type: 'teacher-step-object-add', id: 's1', list: 'show', object },
          { type: 'teacher-step-object-add', id: 's2', list: 'appears', object },
        ),
      run(initial, { type: 'set-presentation', key: 'projectionBase', value: section }),
    );
    const inspect = (state: AppState) => {
      const model = modelOf(state);
      const subjects = trueShapeSubjects(state.scene, model.resolved, model.sections, model.polygons, model.figure);
      const subject = subjects.find((item) => item.base.id === section.id);
      const view = viewFor(state);
      const offered = (object: typeof mark | typeof section) =>
        objectActions({ state, faces: model.geometry.faces }, object).some((action) => action.id === 'view-from-here');
      return {
        cues: view.steps[0].cues,
        plane: stepPlaneOf(view, 's1', state.revealed, state.revealedStage),
        bases: subjects.map((item) => item.base),
        standing: standingProjectionBase(model.figure, state.presentation.projectionBase, subject),
        markAction: offered(mark),
        sectionAction: offered(section),
      };
    };

    const before = openFirst(prepared);
    expect(inspect(before)).toMatchObject({
      cues: [],
      plane: null,
      bases: [],
      standing: { kind: 'face' },
      markAction: false,
      sectionAction: false,
    });
    expect(viewFor(before).steps[0].view).toBeUndefined();

    const after = run(before, { type: 'reveal-next', stepIds }, { type: 'show-step-plane', stepId: 's1' });
    expect(after.activeStepId).toBe('s1');
    expect(inspect(after)).toMatchObject({
      cues: [{ kind: 'polygon' }, { kind: 'circle' }],
      plane: { number: 1 },
      bases: [section, mark],
      standing: section,
      markAction: true,
      sectionAction: true,
    });

    const returned = run(after, { type: 'set-presentation', key: 'projectionBase', value: section });
    expect(returned.stepPlaneId).toBeNull();
    expect(inspect(run(returned, { type: 'reveal-prev', stepIds }))).toMatchObject({
      cues: [],
      plane: null,
      bases: [],
      standing: { kind: 'face' },
      markAction: false,
      sectionAction: false,
    });
    expect(inspect(run(after, { type: 'reveal-prev', stepIds })).plane).toBeNull();
  });

  it('never uses another face’s cue as the plane of a staged section', () => {
    const initial = run(
      createInitialState(),
      { type: 'add-section', plane: { refs: ['A', 'C', 'C1'] } },
      { type: 'teacher-step-add' },
      { type: 'teacher-step-add' },
    );
    const section = { kind: 'section', id: initial.scene.sections[0].id } as const;
    const prepared = run(
      initial,
      { type: 'teacher-step-object-add', id: 's1', list: 'show', object: section },
      { type: 'teacher-step-object-add', id: 's1', list: 'show', object: { kind: 'face', refs: ['A', 'B', 'C', 'D'] } },
      { type: 'teacher-step-object-add', id: 's2', list: 'appears', object: section },
    );
    const [step] = viewFor(openFirst(prepared)).steps;
    expect(step.cues).toEqual([expect.objectContaining({ kind: 'polygon', color: 'b' })]);
    expect(step.view).toBeUndefined();
  });
});
