import { describe, expect, it } from 'vitest';
import { project } from '../geometry/project';
import { vApprox } from '../math/vec3';
import { faceMeasures } from '../model/measures';
import { polygonId, resolvePolygons, scenePolygons } from '../model/polygons';
import { resolveScene } from '../model/resolveScene';
import { emptyScene, segmentId } from '../model/sceneObjects';
import { emptyTeacherStep } from '../model/teacherSolution';
import type { TeacherStepObject } from '../model/teacherSolution';
import { run } from '../test/storeHarness';
import { objectActions } from './objectActions';
import { triangleAltitudeSupports } from './polygonConstructions';
import { createInitialState, toDocumentState } from './store';
import { canonicalDocument, parseDocument } from './persist';
import { teacherSolutionView } from './teacherSolutionView';
import { modelOf } from './workspaceView/model.testSupport';

const insideRefs = ['A', 'C', 'B1'];

describe('stored polygon constructions', () => {
  it('constructs the circumcircle of the selected triangle and selects it on a repeat', () => {
    const built = run(createInitialState(), { type: 'add-polygon', refs: insideRefs, name: 'Inside' });
    const selection = { kind: 'polygon' as const, id: polygonId(insideRefs) };
    const actionOf = (state: typeof built) =>
      objectActions({ state, faces: modelOf(state).geometry.faces, projectionBase: null }, selection).find(
        (action) => action.id === 'polygon-circumcircle',
      );
    const create = actionOf(built);
    expect(create?.disabled).toBe(false);
    if (create?.effect.kind !== 'dispatch') throw new Error('Expected to construct a circumcircle');
    const next = run(built, ...create.effect.actions);
    expect(next.scene.circles).toMatchObject([{ kind: 'three-point', refs: insideRefs }]);
    const circle = { kind: 'circle', id: next.scene.circles[0].id };
    expect(next.created).toEqual(circle);
    expect(actionOf(next)?.effect).toEqual({ kind: 'select', selection: circle });
    expect(run(next, { type: 'undo' }).scene).toEqual(built.scene);
  });

  it('preserves the exact dependent interior triangle as the cube resizes, and keeps the same selection after a document round trip', () => {
    const start = createInitialState();
    const built = run(start, { type: 'add-polygon', refs: insideRefs, name: 'Inner triangle' });
    const id = polygonId(insideRefs);
    expect(built.created).toEqual({ kind: 'polygon', id });
    const first = resolvePolygons(built.scene, resolveScene(built.scene))[0];
    expect(first.positions && faceMeasures(first.positions, built.scale)[0].value).toContain('8√3');

    const resized = run(built, { type: 'set-template-param', key: 'a', value: '6' });
    const restored = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(toDocumentState(resized)))));
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    const { scene, scale } = restored.document;
    expect(scenePolygons(scene)).toEqual([{ id, refs: insideRefs, name: 'Inner triangle' }]);
    const after = resolvePolygons(scene, resolveScene(scene))[0];
    expect(after.positions && faceMeasures(after.positions, scale)[0].value).toContain('18√3');
  });

  it('removes a polygon along with its defining point and names it in the deletion confirmation', () => {
    const built = run(
      createInitialState(),
      { type: 'add-derived-point', name: 'M', def: { kind: 'midpoint', a: 'C', b: 'D' } },
      { type: 'add-polygon', refs: ['A', 'B1', 'M'], name: 'Inside' },
    );
    const model = modelOf(built);
    const actions = objectActions({ state: built, faces: model.geometry.faces, projectionBase: null }, { kind: 'point', id: 'M' });
    expect(actions.find((action) => action.id === 'remove-point')?.confirm?.consequence).toContain('Inside');
    const deleted = run(built, { type: 'remove-point', id: 'M' });
    expect(scenePolygons(deleted.scene)).toHaveLength(0);
    const reverted = run(deleted, { type: 'undo' });
    expect(scenePolygons(reverted.scene)).toHaveLength(1);
  });

  it('keeps a named polygon in the document while withholding its drawing and highlight until the authored step', () => {
    const built = run(createInitialState(), { type: 'add-polygon', refs: insideRefs, name: 'Crossing' });
    const ref: TeacherStepObject = { kind: 'polygon', id: polygonId(insideRefs) };
    const solution = {
      steps: [
        { ...emptyTeacherStep('s1'), show: [ref] },
        { ...emptyTeacherStep('s2'), show: [ref], appears: [ref] },
      ],
      answer: '',
      answerText: '',
    };
    const staged = {
      ...built,
      scene: { ...built.scene, teacherSolution: solution },
      walkthrough: 'card' as const,
      walkthroughSource: 'teacher' as const,
    };

    const drawingAt = (revealed: number) => {
      const model = modelOf({ ...staged, revealed });
      const polygons = resolvePolygons(staged.scene, model.resolved);
      const view = teacherSolutionView(solution, { scene: staged.scene, ...model, polygons, hiddenPolygons: model.hidden.polygons });
      const projection = project(model.figure, { kind: 'face', ids: ['A', 'B', 'C', 'D'] });
      const actions = objectActions({ state: { ...staged, revealed }, faces: model.geometry.faces, projectionBase: null }, ref);
      return { cues: view.steps[0].cues, drawings: projection.sections.filter((section) => section.kind === 'polygon'), actions };
    };
    expect(drawingAt(1)).toEqual({ cues: [], drawings: [], actions: [] });
    const open = drawingAt(2);
    expect(open.cues).toMatchObject([{ kind: 'polygon', filled: true }]);
    expect(open.drawings).toMatchObject([{ kind: 'polygon', id: ref.id }]);
    expect(drawingAt(0)).toEqual({ cues: [], drawings: [], actions: [] });
  });
});

function triangleWith(vertexX: string) {
  const start = { ...createInitialState(), scene: emptyScene() };
  return run(
    start,
    { type: 'add-derived-point', name: 'A', def: { kind: 'coords', x: '0', y: '0', z: '0' } },
    { type: 'add-derived-point', name: 'B', def: { kind: 'coords', x: '4', y: '0', z: '0' } },
    { type: 'add-derived-point', name: 'C', def: { kind: 'coords', x: vertexX, y: '2', z: '0' } },
    { type: 'add-polygon', refs: ['A', 'B', 'C'] },
  );
}

const id = polygonId(['A', 'B', 'C']);
const altitude = { type: 'add-triangle-altitude', id, vertex: 'C' } as const;

describe('triangle altitude', () => {
  it('uses the dependent foot at a coinciding base vertex and keeps it perpendicular after the vertex moves', () => {
    const right = run(triangleWith('0'), altitude);
    const foot = right.scene.points.find((point) => point.def.kind === 'foot-line')!;
    const altitudeId = segmentId('C', foot.id);
    expect(foot.def).toEqual({ kind: 'foot-line', point: 'C', a: 'A', b: 'B' });
    expect(foot.id).not.toBe('A');
    expect(foot.origin).toBe('segment');
    expect(right.scene.segments).toMatchObject([{ id: altitudeId, a: 'C', b: foot.id }]);
    expect(vApprox(resolveScene(right.scene).byId.get(foot.id)!.position!)).toEqual([0, 0, 0]);

    const edited = run(right, { type: 'set-point-coord', id: 'C', axis: 'x', value: '1' });
    expect(vApprox(resolveScene(edited.scene).byId.get(foot.id)!.position!)).toEqual([1, 0, 0]);
    expect(run(edited, altitude).scene).toBe(edited.scene);
    const document = parseDocument(canonicalDocument(toDocumentState(edited)));
    expect(document.ok && document.document.scene.points.find((point) => point.id === foot.id)?.def).toEqual(foot.def);
  });

  it('updates the dashed support as the foot crosses either endpoint and keeps the base vector intact', () => {
    const baseId = segmentId('A', 'B');
    const built = run(triangleWith('-2'), { type: 'add-segment', a: 'A', b: 'B' }, { type: 'toggle-segment-arrow', id: baseId });
    const withAltitude = run(built, altitude);
    const foot = withAltitude.scene.points.find((point) => point.def.kind === 'foot-line')!;
    expect(withAltitude.scene.segments).toMatchObject([
      { id: baseId, arrow: true },
      { a: 'C', b: foot.id },
    ]);
    expect(vApprox(resolveScene(withAltitude.scene).byId.get(foot.id)!.position!)).toEqual([-2, 0, 0]);

    const supports = (state: ReturnType<typeof triangleWith>) => {
      const { geometry, figure } = modelOf(state);
      return triangleAltitudeSupports(state.scene, geometry.points, figure.segments).flatMap((cue) =>
        cue.kind === 'segment' && cue.dashed ? [[vApprox(cue.from), vApprox(cue.to)]] : [],
      );
    };
    const reaim = (x: string) => run(withAltitude, { type: 'set-point-coord', id: 'C', axis: 'x', value: x });
    expect(supports(withAltitude)).toEqual([
      [
        [0, 0, 0],
        [-2, 0, 0],
      ],
    ]);
    for (const x of ['0', '1', '4']) expect(supports(reaim(x))).toEqual([]);
    expect(supports(reaim('5'))).toEqual([
      [
        [4, 0, 0],
        [5, 0, 0],
      ],
    ]);
    const hidden = run(withAltitude, {
      type: 'set-object-hidden',
      object: { kind: 'segment', id: segmentId('C', foot.id) },
      hidden: true,
    });
    expect(supports(hidden)).toEqual([]);
    expect(run(withAltitude, altitude).scene).toBe(withAltitude.scene);
    expect(run(withAltitude, { type: 'undo' }).scene).toEqual(built.scene);
  });

  it('keeps a polygon orthocentre and side independent when they coincide with other constructions', () => {
    const right = run(triangleWith('0'), altitude);
    const { geometry } = modelOf(right);
    const actions = objectActions({ state: right, faces: geometry.faces, projectionBase: null }, { kind: 'polygon', id });
    const orthocentre = actions.find((action) => action.id === 'polygon-orthocentre');
    expect(orthocentre?.disabled).toBe(false);
    expect(orthocentre?.effect.kind).toBe('dispatch');
    if (orthocentre?.effect.kind !== 'dispatch') return;
    const built = run(right, ...orthocentre.effect.actions, { type: 'draw-triangle-side', id, a: 'A', b: 'C' });
    const centre = built.scene.points.find((point) => point.def.kind === 'triangle-point')!;
    expect(centre.id).not.toBe('A');
    expect(vApprox(resolveScene(built.scene).byId.get(centre.id)!.position!)).toEqual([0, 0, 0]);
    expect(built.created).toMatchObject({ kind: 'segment', id: segmentId('A', 'C') });
    const edited = run(built, { type: 'set-point-coord', id: 'C', axis: 'x', value: '1' });
    expect(vApprox(resolveScene(edited.scene).byId.get(centre.id)!.position!)).toEqual([1, 1.5, 0]);
    const next = run(edited, { type: 'add-polygon-centre', id, centre: 'orthocentre' });
    expect(next.scene).toBe(edited.scene);
    expect(next.created).toEqual({ kind: 'point', id: centre.id });
  });
});
