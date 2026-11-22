import { describe, expect, it } from 'vitest';
import { polygonAreaVector } from '../geometry/section';
import { radFromInt } from '../math/rad';
import { vEq, vScale, vSub } from '../math/vec3';
import { isDraggable } from '../model/drag';
import { solverFrameView } from '../model/frameView';
import { planPolygon, resolvePolygons, scenePolygons } from '../model/polygons';
import { resolveScene } from '../model/resolveScene';
import { addPoint, updatePoint } from '../model/sceneObjects';
import { rebuildFromTemplate } from '../model/sceneTemplate';
import type { Scene } from '../model/types';
import { objectActions, objectMenuActions } from './objectActions';
import { parseDocument } from './persist';
import { planPolygonTransform } from './polygonTransforms';
import { createInitialState, reducer, toDocumentState } from './store';

function withPolygon(refs: string[] = ['A', 'B', 'C']) {
  const initial = createInitialState();
  const plan = planPolygon(initial.scene, resolveScene(initial.scene), refs);
  if (!plan.ok) throw new Error(plan.error);
  return { state: { ...initial, scene: plan.scene }, id: plan.id };
}

function geometry(scene: Scene, id: string) {
  const polygon = resolvePolygons(scene, resolveScene(scene)).find((candidate) => candidate.id === id);
  if (!polygon?.positions) throw new Error(polygon?.error ?? 'missing polygon');
  return { refs: polygon.refs, positions: polygon.positions };
}

describe('exact auxiliary polygon transforms', () => {
  it('opens the same form from the polygon inspector and the context menu', () => {
    const { state, id } = withPolygon();
    const selection = { kind: 'polygon', id } as const;
    const context = { state, faces: [] };
    const fromInspector = objectActions(context, selection).find((action) => action.id === 'transform-polygon');
    expect(fromInspector).toMatchObject({
      label: 'Построить образ…',
      effect: { kind: 'command', command: 'transform-polygon' },
      disabled: false,
    });
    expect(objectMenuActions(context, selection).find((action) => action.id === 'transform-polygon')).toEqual(fromInspector);
  });

  it('reverses the rays at factor −2, preserves the corner traversal, and quadruples the area', () => {
    const { state, id } = withPolygon(['A', 'B', 'C', 'D']);
    const result = planPolygonTransform(state.scene, resolveScene(state.scene), id, { kind: 'homothety', center: 'A', factor: '−2' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const original = geometry(state.scene, id);
    const image = geometry(result.scene, result.id);
    expect(image.refs[0]).toBe('A');
    expect(result.scene.points.length - state.scene.points.length).toBe(3);
    for (let i = 1; i < image.refs.length; i += 1) {
      const point = result.scene.points.find((candidate) => candidate.id === image.refs[i]);
      expect(point?.def).toEqual({ kind: 'homothety', center: 'A', point: original.refs[i], factor: '-2' });
      expect(point && isDraggable(point.def)).toBe(false);
      expect(
        vEq(vSub(image.positions[i], image.positions[0]), vScale(vSub(original.positions[i], original.positions[0]), radFromInt(-2))),
      ).toBe(true);
    }
    expect(vEq(polygonAreaVector(image.positions), vScale(polygonAreaVector(original.positions), radFromInt(4)))).toBe(true);

    const same = planPolygonTransform(result.scene, resolveScene(result.scene), id, { kind: 'homothety', center: 'A', factor: '-6/3' });
    expect(same).toEqual(result);
  });

  it('reuses the translation endpoint when the start is a source vertex and preserves every directed side', () => {
    const { state, id } = withPolygon();
    const result = planPolygonTransform(state.scene, resolveScene(state.scene), id, { kind: 'translation', from: 'A', to: 'A1' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const image = geometry(result.scene, result.id);
    expect(image.refs[0]).toBe('A1');
    expect(result.scene.points.length - state.scene.points.length).toBe(2);
    const source = geometry(state.scene, id);
    for (let i = 0; i < source.refs.length; i += 1) {
      const next = (i + 1) % source.refs.length;
      expect(vEq(vSub(image.positions[next], image.positions[i]), vSub(source.positions[next], source.positions[i]))).toBe(true);
    }
    expect(result.scene.points.find((point) => point.id === image.refs[1])?.def).toEqual({
      kind: 'translate',
      point: 'B',
      a: 'A',
      b: 'A1',
    });
  });

  it('uses the same image for central symmetry and homothety of factor −1', () => {
    const { state, id } = withPolygon();
    const symmetry = planPolygonTransform(state.scene, resolveScene(state.scene), id, { kind: 'symmetry', center: 'B' });
    expect(symmetry.ok).toBe(true);
    if (!symmetry.ok) return;
    const image = geometry(symmetry.scene, symmetry.id);
    expect(image.refs[1]).toBe('B');
    expect(symmetry.scene.points.find((point) => point.id === image.refs[0])?.def).toEqual({
      kind: 'reflect-point',
      center: 'B',
      point: 'A',
    });
    expect(
      planPolygonTransform(symmetry.scene, resolveScene(symmetry.scene), id, { kind: 'homothety', center: 'B', factor: '-4/4' }),
    ).toEqual(symmetry);
  });

  it('reaches the same triangle by central symmetry followed by a positive homothety', () => {
    const { state, id } = withPolygon();
    const source = resolveScene(state.scene);
    const symmetry = planPolygonTransform(state.scene, source, id, { kind: 'symmetry', center: 'B' });
    const direct = planPolygonTransform(state.scene, source, id, { kind: 'homothety', center: 'B', factor: '-2' });
    if (!symmetry.ok || !direct.ok) throw new Error('the triangle has no image');

    const combined = planPolygonTransform(symmetry.scene, resolveScene(symmetry.scene), symmetry.id, {
      kind: 'homothety',
      center: 'B',
      factor: '2',
    });
    expect(combined.ok).toBe(true);
    if (!combined.ok) return;
    expect(geometry(combined.scene, combined.id).positions).toEqual(geometry(direct.scene, direct.id).positions);
  });

  it('keeps a dependent vertex when an independently defined center merely coincides with it', () => {
    const { state, id } = withPolygon();
    const a = state.scene.points.find((point) => point.id === 'A');
    if (!a || a.def.kind !== 'coords') throw new Error('missing A');
    const center = addPoint(state.scene, { role: 'aux', name: 'O', def: a.def });
    const result = planPolygonTransform(center.scene, resolveScene(center.scene), id, {
      kind: 'homothety',
      center: center.id,
      factor: 'sqrt(2)',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const image = geometry(result.scene, result.id);
    expect(image.refs[0]).not.toBe('A');
    expect(image.refs[0]).not.toBe(center.id);
    expect(vEq(image.positions[0], geometry(state.scene, id).positions[0])).toBe(true);

    const moved = updatePoint(result.scene, center.id, { def: { ...a.def, z: '7' } });
    expect(vEq(image.positions[0], geometry(moved, result.id).positions[0])).toBe(false);
    expect(solverFrameView(moved).excluded.has(image.refs[0])).toBe(true);
  });

  it('refuses collapse and identity transformations without adding points or writing history', () => {
    const { state, id } = withPolygon();
    for (const [request, reason] of [
      [{ kind: 'homothety', center: 'A', factor: '0' }, 'все вершины совпадут с центром'],
      [{ kind: 'homothety', center: 'A', factor: '2/2' }, 'образ совпадает с исходной фигурой'],
      [{ kind: 'translation', from: 'A', to: 'A' }, 'Вектор переноса нулевой'],
    ] as const) {
      const refused = reducer(state, { type: 'transform-polygon', id, request });
      expect(refused.scene).toBe(state.scene);
      expect(refused.history).toBe(state.history);
      expect(refused.message?.text).toContain(reason);
    }
  });

  it('commits and undoes one construction and keeps its point dependencies across reload and resize', () => {
    const { state, id } = withPolygon();
    const transformed = reducer(state, { type: 'transform-polygon', id, request: { kind: 'homothety', center: 'A', factor: '−2' } });
    expect(transformed.created?.kind).toBe('polygon');
    if (transformed.created?.kind !== 'polygon' || !state.scene.template) throw new Error('missing polygon or template');
    const image = transformed.created.id;
    expect(scenePolygons(transformed.scene)).toHaveLength(2);
    expect(transformed.history.past).toHaveLength(state.history.past.length + 1);
    expect(reducer(transformed, { type: 'undo' }).scene).toEqual(state.scene);

    const parsed = parseDocument(JSON.parse(JSON.stringify(toDocumentState(transformed))));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(geometry(parsed.document.scene, image)).toEqual(geometry(transformed.scene, image));
    const { id: templateId, params } = state.scene.template;
    const rebuilt = rebuildFromTemplate(parsed.document.scene, templateId, { ...params, a: '7' }, { keepWork: true });
    expect(rebuilt.ok).toBe(true);
    if (!rebuilt.ok) return;

    const original = geometry(rebuilt.rebuilt.scene, id);
    const resized = geometry(rebuilt.rebuilt.scene, image);
    expect(resized.refs).toEqual(geometry(transformed.scene, image).refs);
    expect(resized.positions).not.toEqual(geometry(transformed.scene, image).positions);
    expect(vEq(polygonAreaVector(resized.positions), vScale(polygonAreaVector(original.positions), radFromInt(4)))).toBe(true);

    const removed = reducer({ ...transformed, scene: rebuilt.rebuilt.scene }, { type: 'remove-point', id: 'B' });
    expect(scenePolygons(removed.scene)).toHaveLength(0);
    expect(removed.scene.points.some((point) => point.def.kind === 'homothety' && point.def.point === 'B')).toBe(false);
  });
});
