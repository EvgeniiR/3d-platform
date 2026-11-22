import { describe, expect, it } from 'vitest';
import { polygonArea } from '../geometry/section';
import { parseExact } from '../math/parse';
import { radToPlain } from '../math/format';
import { radEq, radMul } from '../math/rad';
import { vEq, vLenSq, vSub } from '../math/vec3';
import { planPolygon, replaceScenePolygons } from '../model/polygons';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { resolvePolyhedra } from '../model/polyhedra';
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import { resolveSections } from '../model/sections';
import type { PointDef, Scene } from '../model/types';
import { facesOf } from '../test/scenes';
import { objectContext, run } from '../test/storeHarness';
import { multiObjectActions } from './multiObjectActions';
import { acceptsOperand, objectActions } from './objectActions';
import { canonicalDocument, parseDocument } from './persist';
import { altitudeBase } from './polyhedronFaces';
import { pyramidBaseNotice } from './pyramidActions';
import { polyhedronTitle } from './polyhedronConstructions';
import { planPyramidAltitude } from './pyramidConstructions';
import type { SceneObjectSelection } from './selection';
import { createInitialState, reducer, toDocumentState, type AppState } from './store';
import { modelOf } from './workspaceView/model.testSupport';

const point = (scene: Scene, name: string, def: PointDef): Scene => addPoint(scene, { name, role: 'aux', def }).scene;
function reopen(state: AppState): Scene {
  const opened = parseDocument(JSON.parse(JSON.stringify(canonicalDocument(toDocumentState(state)))));
  if (!opened.ok) throw new Error(JSON.stringify(opened.errors));
  return opened.document.scene;
}

describe('a pyramid on a polygonal section', () => {
  it('constructs the F5 pyramid with its exact volume, selection, resize, reload and repeat', () => {
    let state = run(
      createInitialState(),
      { type: 'set-template', id: 'prism' },
      { type: 'set-template-param', key: 'n', value: '3' },
      { type: 'set-template-param', key: 'a', value: '6' },
      { type: 'set-template-param', key: 'h', value: '3' },
    );
    let scene = point(state.scene, 'K', { kind: 'ratio', a: 'A', b: 'B', m: '1', n: '2' });
    scene = point(scene, 'L', { kind: 'ratio', a: 'B1', b: 'C1', m: '1', n: '2' });
    scene = point(scene, 'M', { kind: 'midpoint', a: 'A1', b: 'C1' });
    state = run({ ...state, scene }, { type: 'add-section', plane: { refs: ['K', 'L', 'A', 'C'], form: 'parallel-line' } });
    const id = state.scene.sections[0].id;
    const base = { kind: 'section', id, apex: 'M' } as const;
    const action = { type: 'add-pyramid-on-base', base } as const;
    const built = run(state, action);
    expect(built.scene.segments).toEqual(state.scene.segments);
    expect(built.scene.polyhedra).toHaveLength(1);
    expect(built.scene.polyhedra[0]).toMatchObject({ pyramidBase: base });
    expect(built.scene.polyhedra[0].refs).toHaveLength(5);
    expect(built.scene.polyhedra[0].refs).toEqual(expect.arrayContaining(['K', 'L']));
    expect(built.created).toEqual({ kind: 'polyhedron', id: built.scene.polyhedra[0].id });
    expect(reducer(built, { type: 'undo' }).scene).toEqual(state.scene);
    expect(run(built, action).scene).toBe(built.scene);

    const assertVolume = (geometry: Scene, expected: string) => {
      const [body] = resolvePolyhedra(geometry, resolveScene(geometry));
      expect(body).toMatchObject({ error: null, pyramidBase: 'current' });
      const v = measuresOfPolyhedron(body.faces.map((face) => face.positions))?.volume;
      expect(v && radEq(v, parseExact(expected))).toBe(true);
    };
    assertVolume(reopen(built), '6√3');
    const scaled = run(built, { type: 'set-template-param', key: 'a', value: '12' }, { type: 'set-template-param', key: 'h', value: '6' });
    assertVolume(reopen(scaled), '48√3');

    const section = { kind: 'section', id } as const;
    const coplanar = { kind: 'point', id: 'K' } as const;
    for (const pair of [
      [section, coplanar],
      [coplanar, section],
    ]) {
      expect(objectActions(objectContext(state), pair[0]).find((candidate) => candidate.id === 'pyramid-on-base')?.effect.kind).toBe(
        'collect',
      );
      expect(multiObjectActions(objectContext(state), pair).find((candidate) => candidate.id === 'pyramid-on-base')).toMatchObject({
        disabled: true,
        refusesOperands: true,
      });
    }
  });

  it('checks a moved section against the complete saved base and restores the relation on undo', () => {
    let state = run(createInitialState(), { type: 'add-section', plane: { refs: ['B', 'D', 'A1'] } });
    const id = state.scene.sections[0].id;
    state = run(state, { type: 'set-section-shift', id, shift: '1/6' });
    const base = { kind: 'section', id, apex: 'A' } as const;
    const built = run(state, { type: 'add-pyramid-on-base', base });
    const status = (current: AppState) => resolvePolyhedra(current.scene, resolveScene(current.scene))[0];
    expect(status(built)).toMatchObject({ error: null, pyramidBase: 'current' });
    for (const shift of ['1/5', '1/4', '1/3', '5/12']) {
      const moved = run(built, { type: 'set-section-shift', id, shift });
      expect(moved.scene).not.toBe(built.scene);
      expect(status(moved)).toMatchObject({ error: null, pyramidBase: 'stale' });
      const [stored] = moved.scene.polyhedra;
      expect(pyramidBaseNotice(moved.scene, stored, status(moved))).toBeTruthy();
      expect(polyhedronTitle(moved.scene, stored, moved)).toEqual(polyhedronTitle(moved.scene, stored));
      const reopened = reopen(moved);
      expect(resolvePolyhedra(reopened, resolveScene(reopened))[0].pyramidBase).toBe('stale');
      expect(status(reducer(moved, { type: 'undo' })).pyramidBase).toBe('current');

      const cut = resolveSections(moved.scene, resolveScene(moved.scene), facesOf(moved))[0].geometry;
      expect(cut?.kind).toBe('polygon');
      if (shift === '1/3' || shift === '5/12') {
        expect(cut?.kind === 'polygon' && cut.polygon).toHaveLength(3);
        const rebuild = objectActions(objectContext(moved), { kind: 'polyhedron', id: stored.id }).find(
          (candidate) => candidate.id === 'pyramid-rebuild',
        );
        expect(rebuild?.disabled).toBeUndefined();
        if (rebuild?.effect.kind !== 'dispatch') throw new Error('Expected a rebuild command');
        const rebuilt = run(moved, ...rebuild.effect.actions);
        expect(resolvePolyhedra(rebuilt.scene, resolveScene(rebuilt.scene)).map((body) => body.pyramidBase)).toEqual(['stale', 'current']);
      }
    }
    const removed = run(built, { type: 'remove-section', id });
    expect(removed.scene.polyhedra[0].refs).toEqual(built.scene.polyhedra[0].refs);
    expect(removed.scene.polyhedra[0].pyramidBase).toBeUndefined();
  });
  it('keeps a section corner dependent if an independent point first occupies the same position', () => {
    let state = run(createInitialState(), { type: 'add-section', plane: { refs: ['B', 'D', 'A1'] } });
    const id = state.scene.sections[0].id;
    state = run(state, { type: 'set-section-shift', id, shift: '1/6' });
    const cut = resolveSections(state.scene, resolveScene(state.scene), facesOf(state))[0].geometry;
    if (cut?.kind !== 'polygon') throw new Error('Expected a hexagonal section');
    const index = cut.supports.findIndex((support) => support?.kind === 'edge');
    const at = cut.polygon[index];
    const scene = point(state.scene, 'G', { kind: 'coords', x: radToPlain(at.x), y: radToPlain(at.y), z: radToPlain(at.z) });
    const built = run({ ...state, scene }, { type: 'add-pyramid-on-base', base: { kind: 'section', id, apex: 'A' } });
    const [body] = built.scene.polyhedra;
    expect(body.refs).not.toContain('G');
    const moved = run(built, { type: 'set-point-coord', id: 'G', axis: 'z', value: '10' });
    const after = reopen(moved);
    expect(resolvePolyhedra(after, resolveScene(after))[0]).toMatchObject({ error: null, pyramidBase: 'current' });
  });
});

it('uses the auxiliary polygon as the named base and retains the exact hull if the polygon is removed', () => {
  const state = createInitialState();
  const polygon = planPolygon(state.scene, resolveScene(state.scene), ['A', 'B', 'C', 'D'], 'Base');
  if (!polygon.ok) throw new Error('Expected a square');
  const withPolygon = { ...state, scene: polygon.scene };
  const base = { kind: 'polygon', id: polygon.id } as const;
  const apex = { kind: 'point', id: 'A1' } as const;
  for (const pair of [
    [base, apex],
    [apex, base],
  ]) {
    expect(objectActions(objectContext(withPolygon), pair[0]).find((action) => action.id === 'pyramid-on-base')?.effect.kind).toBe(
      'collect',
    );
    const action = multiObjectActions(objectContext(withPolygon), pair).find((candidate) => candidate.id === 'pyramid-on-base');
    if (action?.effect.kind !== 'dispatch') throw new Error('Expected a pyramid plan');
    const built = run(withPolygon, ...action.effect.actions);
    const reopened = reopen(built);
    expect(reopened.polyhedra[0].pyramidBase).toEqual({ ...base, apex: apex.id });
    expect(resolvePolyhedra(reopened, resolveScene(reopened))[0]).toMatchObject({ error: null, pyramidBase: 'current' });
    const removed = replaceScenePolygons(reopened, []);
    expect(removed.polyhedra[0].refs).toEqual(reopened.polyhedra[0].refs);
    expect(removed.polyhedra[0].pyramidBase).toBeUndefined();
  }
});

it('retains the first chosen base when a different base yields the same hull', () => {
  const start = createInitialState();
  const polygon = planPolygon(start.scene, resolveScene(start.scene), ['A', 'B', 'C', 'D']);
  if (!polygon.ok) throw new Error('Expected a square');
  const state = run({ ...start, scene: polygon.scene }, { type: 'add-section', plane: { refs: ['A', 'B', 'C'] } });
  const original = { kind: 'polygon', id: polygon.id, apex: 'A1' } as const;
  const first = run(state, { type: 'add-pyramid-on-base', base: original });
  const again = run(first, { type: 'add-pyramid-on-base', base: { kind: 'section', id: state.scene.sections[0].id, apex: 'A1' } });
  expect(again.created).toEqual(first.created);
  expect(again.scene).toBe(first.scene);
  expect(again.scene.polyhedra[0].pyramidBase).toEqual(original);
  expect(again.message?.text).toContain('ранее выбранное основание');
});

describe('the altitude to a chosen hull face', () => {
  it('uses a true supporting plane, allows an exterior foot and yields equal area-height products', () => {
    const start = createInitialState();
    let scene = point(start.scene, 'P', { kind: 'coords', x: '0', y: '0', z: '1' });
    scene = point(scene, 'Q', { kind: 'coords', x: '4', y: '0', z: '1' });
    scene = point(scene, 'R', { kind: 'coords', x: '0', y: '3', z: '1' });
    scene = point(scene, 'S', { kind: 'coords', x: '5', y: '1', z: '3' });
    const state = run({ ...start, scene }, { type: 'add-polyhedron', refs: ['P', 'Q', 'R', 'S'] });
    const resolved = resolveScene(state.scene);
    const [tetrahedron] = resolvePolyhedra(state.scene, resolved);
    const owner = { kind: 'polyhedron', id: tetrahedron.id } as const;
    const action = objectActions(objectContext(state), owner).find((candidate) => candidate.id === 'pyramid-altitude');
    expect(action?.effect.kind).toBe('collect');
    if (action?.effect.kind !== 'collect') return;
    for (const ids of [
      ['P', 'Q', 'R'],
      ['P', 'Q', 'S'],
    ]) {
      const face = { kind: 'polyhedron-face', polyhedronId: tetrahedron.id, ids } as const;
      const chosen = altitudeBase(tetrahedron.faces, ids)!;
      expect(acceptsOperand(action.effect.request, face)).toBe(true);
      expect(acceptsOperand(action.effect.request, { ...face, polyhedronId: 'another-body' })).toBe(false);
      const result = run(state, { type: 'add-pyramid-altitude', face });
      const height = result.created as Extract<SceneObjectSelection, { kind: 'segment' }>;
      expect(height.kind).toBe('segment');
      expect(reducer(result, { type: 'undo' }).scene).toEqual(state.scene);
      const after = resolveScene(reopen(result));
      const apex = after.byId.get(chosen.apex)!.position!;
      const footId = height.pointIds.find((id) => id !== chosen.apex)!;
      const foot = after.byId.get(footId)!.position!;
      const squaredProduct = radMul(polygonArea(chosen.face.positions).underRoot, vLenSq(vSub(apex, foot)));
      expect(radEq(squaredProduct, parseExact('144'))).toBe(true);
      if (chosen.apex === 'S') expect(vEq(foot, { ...apex, z: parseExact('1') })).toBe(true);
    }
  });

  it('draws the existing leg at a coincident foot and retains the dependent altitude when the apex moves', () => {
    const start = createInitialState();
    const scene: Scene = {
      ...start.scene,
      template: null,
      points: [
        ['A', '0', '0', '0'],
        ['B', '2', '0', '0'],
        ['C', '0', '2', '0'],
        ['P', '0', '0', '2'],
      ].map(([id, x, y, z]) => ({ id, name: id, role: 'vertex', def: { kind: 'coords', x, y, z } })),
    };
    const main = { ...start, scene };
    const face: Extract<SceneObjectSelection, { kind: 'face' }> = { kind: 'face', ids: ['A', 'B', 'C'] };
    const built = run(main, { type: 'add-pyramid-altitude', face });
    expect(built.created).toMatchObject({ kind: 'edge', key: 'A|P' });
    const foot = built.scene.points.find((point) => point.def.kind === 'foot-plane')!;
    expect(foot.def).toEqual({ kind: 'foot-plane', point: 'P', refs: ['A', 'B', 'C'] });
    const [altitude] = built.scene.segments;
    expect([altitude.a, altitude.b]).toEqual(['P', foot.id]);
    const initialDrawing = modelOf(built).figure;
    expect(initialDrawing.points.map((point) => point.id)).not.toContain(foot.id);
    expect(initialDrawing.segments.filter((segment) => segment.id === 'topology-A|P' || segment.id === altitude.id)).toMatchObject([
      { id: 'topology-A|P' },
    ]);
    expect(reducer(built, { type: 'undo' }).scene).toEqual(main.scene);

    const moved = run(built, { type: 'set-point-coord', id: 'P', axis: 'x', value: '1' });
    const after = reopen(moved);
    const position = resolveScene(after).byId.get(foot.id)?.position;
    expect(position && vEq(position, { x: parseExact('1'), y: parseExact('0'), z: parseExact('0') })).toBe(true);
    const drawn = modelOf({ ...moved, scene: after }).figure;
    expect(drawn.points.map((point) => point.id)).toContain(foot.id);
    expect(drawn.segments.find((segment) => segment.id === altitude.id)).toMatchObject({
      a: [1, 0, 2],
      b: [1, 0, 0],
    });
    expect(run(moved, { type: 'add-pyramid-altitude', face }).scene).toBe(moved.scene);
  });

  it('rejects a face with more than one possible apex', () => {
    const state = createInitialState();
    expect(
      planPyramidAltitude(state.scene, resolveScene(state.scene), facesOf(state), { kind: 'face', ids: ['A', 'B', 'C', 'D'] }).ok,
    ).toBe(false);
  });
});
