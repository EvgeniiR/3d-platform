import { describe, expect, it } from 'vitest';
import { intersectConvexFace } from '../geometry/section';
import { parseExact } from '../math/parse';
import { radEq } from '../math/rad';
import { v3int, vLenSq, vSub } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { solverFrameView } from '../model/frameView';
import { resolveScene } from '../model/resolveScene';
import { addPoint, withSection } from '../model/sceneObjects';
import { SPACE_TARGET, type Scene } from '../model/types';
import { resolvePolyhedra, withPolyhedron } from '../model/polyhedra';
import { cubeScene, facesOf } from '../test/scenes';
import { objectContext, run } from '../test/storeHarness';
import { fipiFaceTrace } from './faceTrace.testSupport';
import { planFaceTrace, type TraceFace } from './faceTraceConstructions';
import { multiObjectActions } from './multiObjectActions';
import { acceptsOperand, objectActions, type ObjectAction } from './objectActions';
import { parseDocument } from './persist';
import { createInitialState, toDocumentState, type AppState } from './store';

const traceId = 'face-plane-trace';

function faceOn(scene: Scene, ids: readonly string[]): TraceFace {
  const face = facesOf(scene).find((face) => face.ids.length === ids.length && ids.every((id) => face.ids.includes(id)));
  if (!face) throw new Error(`No face through ${ids.join(', ')}`);
  return { kind: 'face', ids: face.ids };
}

function actionWithTrace(state: AppState, face: TraceFace): ObjectAction {
  const plane = state.scene.sections.find((section) => section.target === SPACE_TARGET)!;
  const picked = { kind: 'section' as const, id: plane.id };
  for (const [anchor, other] of [
    [face, picked],
    [picked, face],
  ]) {
    const action = objectActions(objectContext(state), anchor).find((action) => action.id === traceId);
    expect(action?.effect.kind).toBe('collect');
    if (action?.effect.kind === 'collect') expect(acceptsOperand(action.effect.request, other, state.scene)).toBe(true);
  }
  const fromFace = multiObjectActions(objectContext(state), [face, picked]).find((action) => action.id === traceId);
  const fromPlane = multiObjectActions(objectContext(state), [picked, face]).find((action) => action.id === traceId);
  expect(fromFace).toEqual(fromPlane);
  if (!fromFace) throw new Error('The face trace action is missing');
  return fromFace;
}

function builtTrace(state: AppState, face: TraceFace): AppState {
  const { effect, disabled } = actionWithTrace(state, face);
  expect(disabled).toBe(false);
  if (effect.kind !== 'dispatch') throw new Error('The trace cannot be built');
  return run(state, ...effect.actions);
}

function traceLengthIs(scene: Scene, square: string): void {
  const resolved = resolveScene(scene);
  const segment = scene.segments.at(-1)!;
  const a = resolved.byId.get(segment.a)?.position;
  const b = resolved.byId.get(segment.b)?.position;
  expect(a && b && radEq(vLenSq(vSub(b, a)), parseExact(square))).toBe(true);
}

function plan(scene: Scene, face: TraceFace, planeId = scene.sections.at(-1)!.id) {
  return planFaceTrace(scene, resolveScene(scene), facesOf(scene), face, planeId);
}

function levelOfCube(coords: readonly [string, string, string]): Scene {
  const [x, y, z] = coords;
  const scene = addPoint(cubeScene('4'), { name: 'P', role: 'aux', def: { kind: 'coords', x, y, z } }).scene;
  return withSection(scene, { refs: ['P'], form: 'axis-perpendicular-z' }, SPACE_TARGET);
}

describe('a named plane meets one bounded face', () => {
  it('builds exactly the length-3 F2 trace from either inspector, with one undo and exact resize and reload', () => {
    const initial = fipiFaceTrace();
    const input = { ...initial, scene: withSection(initial.scene, { refs: ['O', 'M', 'K'] }) };
    input.scene.sections[1] = { ...input.scene.sections[1], hidden: true };
    const face = faceOn(input.scene, ['A', 'D', 'S']);
    const plane = { kind: 'section' as const, id: input.scene.sections[0].id };
    const bodySection = { kind: 'section' as const, id: input.scene.sections[1].id };
    const request = objectActions(objectContext(input), face).find(({ id }) => id === traceId)?.effect;
    expect(request?.kind).toBe('collect');
    if (request?.kind === 'collect') {
      expect(acceptsOperand(request.request, plane, input.scene)).toBe(true);
      expect(acceptsOperand(request.request, bodySection, input.scene)).toBe(false);
    }
    const built = builtTrace(input, face);
    expect(built.scene.segments).toHaveLength(1);
    expect(built.scene.points).toHaveLength(input.scene.points.length + 2);
    expect(built.scene.sections).toEqual(input.scene.sections);
    expect(built.created?.kind).toBe('segment');
    traceLengthIs(built.scene, '9');
    const solverView = solverFrameView(built.scene);
    expect(solverView.excluded.get(built.scene.segments[0].a)).toMatch(/пересечения плоскости с гранью|face–plane intersection/);
    const undo = run(built, { type: 'undo' });
    expect(undo.scene).toEqual(input.scene);
    const redo = run(undo, { type: 'redo' });
    expect(redo.scene).toEqual(built.scene);

    const repeated = builtTrace(redo, face);
    expect(repeated.scene).toBe(redo.scene);
    const resized = run(
      repeated,
      { type: 'set-template-param', key: 'a', value: '4' },
      { type: 'set-template-param', key: 'h', value: '2√14' },
    );
    traceLengthIs(resized.scene, '36');
    const reopened = parseDocument(JSON.parse(JSON.stringify(toDocumentState(resized))));
    if (!reopened.ok) throw new Error(JSON.stringify(reopened.errors));
    expect(reopened.document.scene.points.filter(({ role }) => role === 'aux')).toEqual(
      resized.scene.points.filter(({ role }) => role === 'aux'),
    );
    traceLengthIs(reopened.document.scene, '36');
    const removed = run(resized, { type: 'remove-point', id: 'K' });
    expect(removed.scene.segments).toHaveLength(0);
    expect(removed.scene.points).toHaveLength(input.scene.points.length - 1);
  });

  it('explains a face, a pre-existing edge, a unique vertex or a miss without adding constructions', () => {
    const cube = cubeScene('4');
    const face = faceOn(cube, ['A', 'B', 'C', 'D']);
    const coplanar = withSection(cube, { refs: ['A', 'B', 'C'] }, SPACE_TARGET);
    expect(plan(coplanar, face)).toMatchObject({
      ok: true,
      scene: coplanar,
      done: true,
      select: face,
      message: expect.stringMatching(/многоугольник|polygon/i),
    });
    const edge = withSection(cube, { refs: ['A', 'B', 'A1'] }, SPACE_TARGET);
    expect(plan(edge, face)).toMatchObject({ ok: true, scene: edge, done: true, select: { kind: 'edge', key: 'A|B' } });
    const vertex = withSection(cube, { refs: ['A', 'B1', 'D1'] }, SPACE_TARGET);
    expect(plan(vertex, face)).toMatchObject({ ok: true, scene: vertex, done: true, select: { kind: 'point', id: 'A' } });
    const miss = withSection(cube, { refs: ['A1', 'B1', 'C1'] }, SPACE_TARGET);
    expect(plan(miss, face)).toMatchObject({ ok: false, reason: expect.stringMatching(/нет общих точек|no points in common/i) });
  });

  it('recognizes an existing side split by an intermediate hull vertex', () => {
    const cube = cubeScene('4');
    const split = addPoint(cube, { name: 'T', role: 'vertex', def: { kind: 'midpoint', a: 'A', b: 'B' } }).scene;
    const scene = withSection(split, { refs: ['A', 'B', 'A1'] }, SPACE_TARGET);
    const face = faceOn(scene, ['A', 'T', 'B', 'C', 'D']);
    expect(plan(scene, face)).toMatchObject({
      ok: true,
      scene,
      done: true,
      select: face,
      message: expect.stringMatching(/существующим рёбрам|existing edges/i),
    });
  });

  it('uses the existing vertices of a diagonal defined by the plane', () => {
    const cube = cubeScene('4');
    const scene = withSection(cube, { refs: ['A', 'C', 'B1'] }, SPACE_TARGET);
    const face = faceOn(scene, ['A', 'B', 'C', 'D']);
    const built = builtTrace({ ...createInitialState(), scene }, face);
    expect(built.scene.points).toEqual(scene.points);
    expect(built.scene.segments).toHaveLength(1);
    expect([built.scene.segments[0].a, built.scene.segments[0].b].sort()).toEqual(['A', 'C']);
    traceLengthIs(built.scene, '32');
  });

  it('uses the bounded face of its selected derived polyhedron', () => {
    const scene = withPolyhedron(levelOfCube(['0', '0', '2']), ['A', 'B', 'D', 'A1']);
    const owner = resolvePolyhedra(scene, resolveScene(scene))[0];
    const face = owner.faces.find((candidate) => !candidate.ids.includes('A'))!;
    const input = { ...createInitialState(), scene };
    const built = builtTrace(input, { kind: 'polyhedron-face', polyhedronId: owner.id, ids: face.ids });
    expect(built.scene.segments).toHaveLength(1);
    expect(built.scene.sections).toEqual(input.scene.sections);
    traceLengthIs(built.scene, '8');
  });

  it('reuses shared bounded endpoints when a teacher builds adjacent traces', () => {
    const scene = levelOfCube(['0', '0', '2']);
    const input = { ...createInitialState(), scene };
    const one = builtTrace(input, faceOn(scene, ['A', 'B', 'B1', 'A1']));
    const two = builtTrace(one, faceOn(scene, ['B', 'C', 'C1', 'B1']));
    expect(two.scene.points).toHaveLength(scene.points.length + 3);
    expect(two.scene.segments).toHaveLength(2);
    expect(
      [two.scene.segments[0].a, two.scene.segments[0].b].filter((id) => [two.scene.segments[1].a, two.scene.segments[1].b].includes(id)),
    ).toHaveLength(1);
  });

  it('ceases to draw the old trace when the plane moves through vertices onto different edges', () => {
    let scene = cubeScene('4');
    for (const [name, x, y, z] of [
      ['P', '1', '0', '0'],
      ['X', '0', '0', '0'],
      ['Y', '1', '-1', '0'],
      ['Z', '0', '0', '1'],
    ]) {
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'coords', x, y, z } }).scene;
    }
    scene = withSection(scene, { refs: ['P', 'X', 'Y', 'Z'], form: 'parallel-plane' }, SPACE_TARGET);
    const input = { ...createInitialState(), scene };
    const face = faceOn(scene, ['A', 'B', 'C', 'D']);
    const built = builtTrace(input, face);
    const [segment] = built.scene.segments;
    traceLengthIs(built.scene, '2');

    for (const x of ['4', '5']) {
      const moved = run(built, { type: 'set-point-coord', id: 'P', axis: 'x', value: x });
      const resolved = resolveScene(moved.scene);
      const drawable = new Set(computeFigure(moved.scene, resolved).points.map((point) => point.id));
      for (const id of [segment.a, segment.b]) {
        expect(resolved.byId.get(id)).toMatchObject({ position: null, error: expect.stringMatching(/заново|again/i) });
        expect(drawable.has(id)).toBe(false);
      }
      const replacement = builtTrace(moved, face);
      expect(replacement.scene.segments).toHaveLength(2);
      traceLengthIs(replacement.scene, x === '4' ? '32' : '18');
    }
  });

  it.each(['main', 'derived'] as const)('stops showing a trace when an off-face vertex passes through the %s hull face plane', (owner) => {
    let scene: Scene = { ...cubeScene('4'), template: null, points: [] };
    for (const [name, x, y, z] of [
      ['A', '0', '0', '0'],
      ['B', '2', '0', '0'],
      ['C', '0', '2', '0'],
      ['D', '0', '0', '2'],
      ['E', '2', '2', '1'],
    ]) {
      scene = addPoint(scene, { name, role: owner === 'main' ? 'vertex' : 'aux', def: { kind: 'coords', x, y, z } }).scene;
    }
    let face: TraceFace;
    if (owner === 'main') {
      face = faceOn(scene, ['A', 'B', 'C']);
      scene = addPoint(scene, { name: 'P', role: 'aux', def: { kind: 'coords', x: '1', y: '0', z: '1' } }).scene;
      scene = withSection(scene, { refs: ['P'], form: 'axis-perpendicular-x' }, SPACE_TARGET);
    } else {
      scene = withPolyhedron(scene, ['A', 'B', 'C', 'D', 'E']);
      const body = resolvePolyhedra(scene, resolveScene(scene))[0];
      const facet = body.faces.find(({ ids }) => ids.length === 3 && ['A', 'B', 'C'].every((id) => ids.includes(id)))!;
      face = { kind: 'polyhedron-face', polyhedronId: body.id, ids: facet.ids };
      // This construction can use two existing endpoints. The segment still holds its source face.
      scene = addPoint(scene, { name: 'K', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } }).scene;
      scene = addPoint(scene, { name: 'L', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } }).scene;
      scene = withSection(scene, { refs: ['K', 'L', 'D'] }, SPACE_TARGET);
    }
    const built = builtTrace({ ...createInitialState(), scene }, face);
    const [segment] = built.scene.segments;
    expect(resolveScene(built.scene).faceTraceErrors.has(segment.id)).toBe(false);

    const edited = run(built, { type: 'set-point-coord', id: 'E', axis: 'z', value: '-1' });
    expect(resolveScene(edited.scene).faceTraceErrors.get(segment.id)).toMatch(
      /постройте пересечение заново|construct the intersection again/,
    );
    const reopened = parseDocument(JSON.parse(JSON.stringify(toDocumentState(edited))));
    if (!reopened.ok) throw new Error(JSON.stringify(reopened.errors));
    const resolved = resolveScene(reopened.document.scene);
    if (owner === 'main') {
      expect(resolved.byId.get(segment.a)?.position).toBeNull();
      expect(resolved.byId.get(segment.b)?.position).toBeNull();
    } else {
      expect([segment.a, segment.b].sort()).toEqual(['K', 'L']);
      expect(resolved.byId.get('K')?.position).not.toBeNull();
      expect(resolved.byId.get('L')?.position).not.toBeNull();
      expect(reopened.document.scene.segments[0].faceTrace?.owner).toBe(scene.polyhedra[0].id);
    }
    expect(resolved.faceTraceErrors.has(segment.id)).toBe(true);
  });

  it('clips the complete incidence range of an oblique family across a square using exact fractions', () => {
    const square = [v3int(0, 0, 0), v3int(4, 0, 0), v3int(4, 4, 0), v3int(0, 4, 0)];
    for (let numerator = -9; numerator <= 120; numerator += 1) {
      const result = intersectConvexFace(square, {
        point: { ...v3int(0, 0, 0), x: parseExact(`${numerator}/9`) },
        normal: v3int(1, 2, 0),
      });
      if (numerator === 0 || numerator === 108) {
        expect(result.kind).toBe('point');
      } else if (numerator > 0 && numerator < 108) {
        if (result.kind !== 'segment') throw new Error(`A segment is expected at ${numerator}/9`);
        const [a, b] = result.endpoints.map(({ point }) => point);
        const horizontal = Math.min(numerator, 36, 108 - numerator);
        expect(radEq(vLenSq(vSub(b, a)), parseExact(`${5 * horizontal ** 2}/324`))).toBe(true);
      } else {
        expect(result.kind).toBe('miss');
      }
    }
  });
});
