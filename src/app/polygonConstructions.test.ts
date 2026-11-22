import { describe, expect, it } from 'vitest';
import { project } from '../geometry/project';
import { vApprox } from '../math/vec3';
import { faceMeasures } from '../model/measures';
import { polygonId, resolvePolygons, scenePolygons } from '../model/polygons';
import { resolveScene } from '../model/resolveScene';
import { emptyScene } from '../model/sceneObjects';
import { emptyTeacherStep } from '../model/teacherSolution';
import type { TeacherStepObject } from '../model/teacherSolution';
import { run } from '../test/storeHarness';
import { objectActions } from './objectActions';
import { createInitialState, toDocumentState } from './store';
import { canonicalDocument, parseDocument } from './persist';
import { teacherSolutionView } from './teacherSolutionView';
import { modelOf } from './workspaceView/model.testSupport';

const insideRefs = ['A', 'C', 'B1'];

describe('stored polygon constructions', () => {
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

describe('triangle altitude', () => {
  it('constructs the exact foot outside the base and a dashed extension as one undoable action', () => {
    const start = { ...createInitialState(), scene: emptyScene() };
    const built = run(
      start,
      { type: 'add-derived-point', name: 'A', def: { kind: 'coords', x: '0', y: '0', z: '0' } },
      { type: 'add-derived-point', name: 'B', def: { kind: 'coords', x: '4', y: '0', z: '0' } },
      { type: 'add-derived-point', name: 'C', def: { kind: 'coords', x: '-2', y: '2', z: '0' } },
      { type: 'add-polygon', refs: ['A', 'B', 'C'] },
    );
    const id = polygonId(['A', 'B', 'C']);
    const action = { type: 'add-triangle-altitude', id, vertex: 'C' } as const;
    const withAltitude = run(built, action);
    const foot = withAltitude.scene.points.find((point) => point.def.kind === 'foot-line');
    expect(foot?.def).toEqual({ kind: 'foot-line', point: 'C', a: 'A', b: 'B' });
    if (!foot) return;
    const position = resolveScene(withAltitude.scene).byId.get(foot.id)?.position;
    expect(position && vApprox(position)).toEqual([-2, 0, 0]);
    expect(withAltitude.scene.segments).toMatchObject([
      { a: 'C', b: foot.id },
      { a: 'A', b: foot.id, dashed: true },
    ]);
    expect(run(withAltitude, action).scene).toBe(withAltitude.scene);
    expect(run(withAltitude, { type: 'undo' }).scene).toEqual(built.scene);
  });
});
