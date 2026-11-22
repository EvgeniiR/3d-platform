import { describe, expect, it } from 'vitest';
import { project } from '../../geometry/project';
import { dist } from '../../geometry/vec';
import { radIsZero } from '../../math/rad';
import { vApprox, vDot, vSub } from '../../math/vec3';
import { emptyTeacherStep } from '../../model/teacherSolution';
import { run } from '../../test/storeHarness';
import { objectActions } from '../objectActions';
import { parseDocument } from '../persist';
import { applyDocumentState, createInitialState, reducer, toDocumentState, type AppState } from '../store';
import { teacherSolutionView } from '../teacherSolutionView';
import { modelOf } from './model.testSupport';
import { buildBaseOptions, layoutBaseOf, parseBaseKey, standingProjectionBase, stepPlaneOf } from './projectionView';
import { buildStepFigure } from './stepFigure';
import { buildTrueShapeFigure, frameTrueShape, trueShapeSubjects, type TrueShapeSubject } from './trueShape';

function trueShapeView(state: AppState, choose: (subject: TrueShapeSubject) => boolean) {
  const model = modelOf(state);
  const subjects = trueShapeSubjects(state.scene, model.resolved, model.sections, model.polygons, model.figure);
  const subject = subjects.find(choose);
  if (!subject) throw new Error('The scene has no true-shape subject for this test');
  const drawingBase = layoutBaseOf(subject.base, model.sections, subject)!;
  const planar = buildTrueShapeFigure(model.figure, state.scene, model.resolved, subject);
  return { model, subjects, subject, planar, projection: frameTrueShape(project(planar.figure, drawingBase), subject) };
}

describe('true-shape scene drawings', () => {
  it('follows the exact polygon of a shifted section across topology changes, resize and reload', () => {
    const start = run(
      createInitialState(),
      { type: 'set-presentation', key: 'withFigure', value: false },
      { type: 'add-section', plane: { refs: ['B', 'D', 'A1'] } },
    );
    const id = start.scene.sections[0].id;
    const forCut = (item: TrueShapeSubject) => item.base.kind === 'section' && item.base.id === id;
    const initial = trueShapeView(start, forCut);
    expect(initial.projection.points.map((point) => point.id).sort()).toEqual(['A1', 'B', 'D']);
    expect(initial.projection.sections[0].at).toHaveLength(3);
    const view = objectActions({ state: start, faces: initial.model.geometry.faces }, { kind: 'section', id }).find(
      (action) => action.id === 'view-from-here',
    );
    expect(view?.menu).toBe(true);
    if (view?.effect.kind !== 'dispatch') throw new Error('Opening a section drawing should change its preparation settings');
    const prepared = view.effect.actions.reduce(reducer, start);
    expect(prepared.presentation).toMatchObject({ centerView: 'projection', withFigure: true, projectionBase: { kind: 'section', id } });
    expect(prepared.history).toBe(start.history);
    const moved = run(prepared, { type: 'set-section-shift', id, shift: '1/6' }, { type: 'set-template-param', key: 'a', value: '6' });
    const parsed = parseDocument(JSON.parse(JSON.stringify(toDocumentState(moved))));
    if (!parsed.ok) throw new Error('The prepared projection failed to reload');
    const reloaded = applyDocumentState(createInitialState(), parsed.document);
    const { model, subject, subjects, projection } = trueShapeView(reloaded, forCut);
    const choice = reloaded.presentation.projectionBase;
    expect(standingProjectionBase(model.figure, choice, subject)).toEqual(subject.base);
    const bases = buildBaseOptions({
      ...model,
      bodies: [],
      scene: reloaded.scene,
      stepPlane: null,
      stepPlaneId: null,
      projectionBase: choice,
      axes: false,
      trueShapes: subjects,
    });
    expect(bases.some((option) => JSON.stringify(parseBaseKey(option.value)) === JSON.stringify(choice))).toBe(true);
    const section = projection.sections[0];
    expect(section.at).toHaveLength(6);
    expect(section.sides).toHaveLength(6);
    expect(section.sides.every((side) => !side.hidden)).toBe(true);
    expect(projection.points).toEqual([]);
    for (const old of initial.subject.points) {
      expect(radIsZero(vDot(vSub(old, subject.plane.point), subject.plane.normal))).toBe(false);
    }
    for (let i = 0; i < subject.points.length; i += 1) {
      for (let j = i + 1; j < subject.points.length; j += 1) {
        const a = section.at[i];
        const b = section.at[j];
        expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeCloseTo(dist(vApprox(subject.points[i]), vApprox(subject.points[j])), 9);
      }
    }
  });

  it('leaves an unavailable cut off the drawing and returns to it when it has an area again', () => {
    const start = run(createInitialState(), { type: 'add-section', plane: { refs: ['B', 'D', 'A1'] } });
    const id = start.scene.sections[0].id;
    const base = { kind: 'section' as const, id };
    const atContact = run(start, { type: 'set-section-shift', id, shift: '2/3' });
    const model = modelOf(atContact);
    expect(model.sections[0].contact).not.toBeNull();
    const subjects = trueShapeSubjects(atContact.scene, model.resolved, model.sections, model.polygons, model.figure);
    expect(subjects).toEqual([]);
    expect(standingProjectionBase(model.figure, base)?.kind).toBe('face');
    const back = run(atContact, { type: 'set-section-shift', id, shift: '0' });
    expect(trueShapeView(back, (subject) => subject.base.id === id).subject.base).toEqual(base);
  });

  it('uses the exact arms and keeps the marked angle readable without inventing lines to pick', () => {
    const state = run(createInitialState(), {
      type: 'add-mark',
      mark: { kind: 'angle', at: 'A', a: 'C', b: 'C1', arcs: 1 },
    });
    const { projection, planar, model, subject } = trueShapeView(state, (item) => item.base.kind === 'mark');
    expect(projection.points.map((point) => point.id).sort()).toEqual(['A', 'C', 'C1']);
    expect(projection.faces).toEqual([]);
    expect(projection.edges).toEqual([]);
    expect(planar.cues).toHaveLength(2);
    expect(projection.marks.map((mark) => mark.id)).toEqual([subject.base.id]);
    expect(projection.marks[0].pieces.every((piece) => !piece.hidden)).toBe(true);
    const view = objectActions({ state, faces: model.geometry.faces }, { kind: 'mark', id: subject.base.id });
    expect(view.some((action) => action.id === 'view-from-here' && action.menu)).toBe(true);
  });

  it('keeps polygon point identities and redraws a visible equality tick in the plane of the triangle', () => {
    const state = run(
      createInitialState(),
      {
        type: 'add-mark',
        mark: {
          kind: 'equal',
          lines: [
            ['A', 'B'],
            ['C', 'D'],
          ],
          ticks: 1,
        },
      },
      { type: 'add-polygon', refs: ['A', 'B', 'A1'] },
    );
    const polygon = state.scene.polygons?.[0];
    if (!polygon) throw new Error('The reference triangle failed to build');
    const { model, planar, projection } = trueShapeView(state, (item) => item.base.id === polygon.id);
    const view = objectActions({ state, faces: model.geometry.faces }, { kind: 'polygon', id: polygon.id });
    expect(view.some((action) => action.id === 'view-from-here' && action.menu)).toBe(true);
    expect(projection.points.map((point) => point.id).sort()).toEqual(['A', 'A1', 'B']);
    expect(projection.sections[0]).toMatchObject({ kind: 'polygon', id: polygon.id });
    expect(projection.sections[0].at).toHaveLength(3);
    expect(planar.figure.marks[0].parts).toHaveLength(1);
    const [tick] = projection.marks[0].pieces;
    expect(Math.hypot(tick.a[0] - tick.b[0], tick.a[1] - tick.b[1])).toBeGreaterThan(0.01);

    const step = { ...emptyTeacherStep('step-id'), show: [{ kind: 'polygon' as const, id: polygon.id }] };
    const solution = teacherSolutionView({ steps: [step], answer: '', answerText: '' }, { scene: state.scene, ...model });
    const plane = stepPlaneOf(solution, step.id, 1);
    expect(plane).not.toBeNull();
    const witness = buildStepFigure(model.figure, model.resolved, model.sections, plane!, state.scene);
    expect(witness?.figure.points.map((point) => point.id).sort()).toEqual(['A', 'A1', 'B']);
    expect(witness?.figure.polygons?.map((polygon) => polygon.id)).toEqual([polygon.id]);
    expect(witness?.figure.marks[0].parts).toHaveLength(1);
  });
});
