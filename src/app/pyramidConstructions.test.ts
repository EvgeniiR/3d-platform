import { describe, expect, it } from 'vitest';
import { polygonArea } from '../geometry/section';
import { parseExact } from '../math/parse';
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

  it('uses the existing base vertex and main edge and rejects a face with more than one possible apex', () => {
    const start = createInitialState();
    const scene = {
      ...start.scene,
      template: undefined,
      points: start.scene.points.filter((corner) => ['A', 'B', 'D', 'A1'].includes(corner.id)),
    };
    const main = { ...start, scene };
    const base = { kind: 'face', ids: ['A', 'B', 'D'] } as const;
    const plan = planPyramidAltitude(main.scene, resolveScene(main.scene), facesOf(main), base);
    expect(plan).toMatchObject({ ok: true, done: true, select: { kind: 'edge', key: 'A|A1' } });
    expect(
      planPyramidAltitude(start.scene, resolveScene(start.scene), facesOf(start), { kind: 'face', ids: ['A', 'B', 'C', 'D'] }).ok,
    ).toBe(false);
  });
});
