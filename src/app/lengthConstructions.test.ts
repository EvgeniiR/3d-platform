import { describe, expect, it } from 'vitest';
import { radEq, radFromInt } from '../math/rad';
import { v3int, vEq, vLenSq, vSub, type V3 } from '../math/vec3';
import { definitionRefs, mapDefinitionRefs, sameDefinition } from '../model/definitions';
import { solverFrameView } from '../model/frameView';
import { scenePolygons } from '../model/polygons';
import { resolveScene } from '../model/resolveScene';
import { addPoint, sectionId, withSection } from '../model/sceneObjects';
import { describeDefinition } from '../model/sceneWording';
import { SPACE_TARGET, type Scene } from '../model/types';
import { objectContext, run } from '../test/storeHarness';
import { excludedLessonAdditions } from './lessonAdditions';
import { formOperandValue } from './formOperand';
import {
  planRayLength,
  planTriangleByLengths,
  previewLengthPoints,
  type RayLength,
  type TriangleVertexByLengths,
} from './lengthConstructions';
import { objectActions } from './objectActions';
import { canonicalDocument, parseDocument } from './persist';
import { createInitialState, toDocumentState } from './store';
import { modelOf } from './workspaceView/model.testSupport';

const typed = (value: string) => ({ kind: 'expr' as const, value });
const ray: RayLength = { kind: 'ray-length', a: 'A', b: 'B', length: typed('6') };
const triangle: TriangleVertexByLengths = {
  kind: 'sss-point',
  a: 'A',
  b: 'B',
  plane: { kind: 'coordinate', plane: 'xy' },
  fromA: typed('3'),
  fromB: typed('5'),
  side: 1,
};

function addCoordinates(scene: Scene, name: string, x: string, y: string, z: string): Scene {
  return addPoint(scene, { name, role: 'aux', def: { kind: 'coords', x, y, z } }).scene;
}

function at(scene: Scene, id: string): V3 {
  const point = resolveScene(scene).byId.get(id);
  if (!point?.position) throw new Error(point?.error ?? id);
  return point.position;
}

describe('transfer length onto a directed ray', () => {
  it('moves beyond the direction point, follows a copied length and can be built in reverse', () => {
    const initial = createInitialState();
    const scene = addCoordinates(addCoordinates(initial.scene, 'P', '1', '1', '1'), 'Q', '1', '1', '7');
    const length = { kind: 'to-point' as const, from: 'P', to: 'Q' };
    const built = run({ ...initial, scene }, { type: 'transfer-length', def: { ...ray, length } });
    if (built.created?.kind !== 'point') throw new Error('No ray point');
    const id = built.created.id;
    expect(vEq(at(built.scene, id), v3int(6, 0, 0))).toBe(true);
    expect(built.scene.segments.find((line) => line.a === 'A' && line.b === id)).toBeDefined();
    const moved = run(built, { type: 'set-point-coord', id: 'Q', axis: 'z', value: '9' });
    expect(vEq(at(moved.scene, id), v3int(8, 0, 0))).toBe(true);

    const reversed = run(moved, { type: 'transfer-length', def: { ...ray, a: 'B', b: 'A', length } });
    if (reversed.created?.kind !== 'point') throw new Error('No reversed ray point');
    expect(vEq(at(reversed.scene, reversed.created.id), v3int(-4, 0, 0))).toBe(true);
    const undone = run(reversed, { type: 'undo' });
    expect(undone.scene).toEqual(moved.scene);
    expect(run(built, { type: 'undo' }).scene).toEqual(scene);
  });

  it('keeps typed lengths with several radicals and distinguishes unsupported roots from a zero ray', () => {
    const scene = createInitialState().scene;
    expect(previewLengthPoints(scene, [{ ...ray, b: 'A' }])).toHaveProperty('reason', expect.stringContaining('направление не определено'));
    expect(previewLengthPoints(scene, [{ ...ray, length: typed('-1') }])).toHaveProperty(
      'reason',
      expect.stringContaining('отрицательной'),
    );
    expect(previewLengthPoints(scene, [{ ...ray, length: typed('1+sqrt(2)+sqrt(3)') }])).toHaveProperty('points');

    const withPoints = addCoordinates(addCoordinates(scene, 'P', '0', '0', '1'), 'Q', '1+sqrt(2)', '1', '1');
    expect(previewLengthPoints(withPoints, [{ ...ray, length: { kind: 'to-point', from: 'P', to: 'Q' } }])).toHaveProperty(
      'reason',
      expect.stringContaining('не выражается точно'),
    );
  });

  it('selects the start for a typed zero as long as the ray has a direction', () => {
    const before = createInitialState();
    const def = { ...ray, length: typed('3-3') };
    const built = run(before, { type: 'transfer-length', def });
    expect(built.scene).toBe(before.scene);
    expect(built.created).toEqual({ kind: 'point', id: 'A' });
    expect(previewLengthPoints(before.scene, [def])).toEqual({ points: [at(before.scene, 'A')] });
    expect(planRayLength(before.scene, new Set(), { ...def, b: 'A' })).toMatchObject({
      ok: false,
      reason: expect.stringContaining('направление не определено'),
    });

    const added = addPoint(before.scene, { name: 'X', role: 'aux', def });
    const saved = canonicalDocument(toDocumentState({ ...before, scene: added.scene }));
    const loaded = parseDocument(saved);
    if (!loaded.ok) throw new Error(JSON.stringify(loaded.errors));
    expect(vEq(at(loaded.document.scene, added.id), at(loaded.document.scene, 'A'))).toBe(true);
  });

  it('selects the start when the copied segment is already collapsed', () => {
    const initial = createInitialState();
    const scene = addCoordinates(addCoordinates(initial.scene, 'P', '1', '1', '1'), 'Q', '1', '1', '7');
    const drawn = run({ ...initial, scene }, { type: 'add-segment', a: 'P', b: 'Q' });
    const atZero = run(drawn, { type: 'set-point-coord', id: 'Q', axis: 'z', value: '1' });
    const def: RayLength = { ...ray, length: { kind: 'to-point', from: 'P', to: 'Q' } };
    expect(atZero.scene.segments).toHaveLength(1);
    const result = run(atZero, { type: 'transfer-length', def });
    expect(result.scene).toBe(atZero.scene);
    expect(result.created).toEqual({ kind: 'point', id: 'A' });
  });

  it('preserves the dependent endpoint when its source collapses and expands again', () => {
    const initial = createInitialState();
    const scene = addCoordinates(addCoordinates(initial.scene, 'P', '1', '1', '1'), 'Q', '1', '1', '7');
    const def: RayLength = { ...ray, length: { kind: 'to-point', from: 'P', to: 'Q' } };
    const built = run({ ...initial, scene }, { type: 'transfer-length', def });
    if (built.created?.kind !== 'point') throw new Error('No ray point');
    const { id } = built.created;
    const segment = built.scene.segments[0];
    const collapsed = run(built, { type: 'set-point-coord', id: 'Q', axis: 'z', value: '1' });
    expect(vEq(at(collapsed.scene, id), at(collapsed.scene, 'A'))).toBe(true);
    expect(collapsed.scene.segments).toContainEqual(segment);
    expect(modelOf(collapsed).figure.segments.some((line) => line.id === segment.id)).toBe(false);
    expect(planRayLength(collapsed.scene, new Set(), def)).toMatchObject({ ok: true, done: true, select: { kind: 'point', id } });

    const restored = parseDocument(canonicalDocument(toDocumentState(collapsed)));
    if (!restored.ok) throw new Error(JSON.stringify(restored.errors));
    const expanded = run({ ...collapsed, scene: restored.document.scene }, { type: 'set-point-coord', id: 'Q', axis: 'z', value: '9' });
    expect(vEq(at(expanded.scene, id), v3int(8, 0, 0))).toBe(true);
    expect(modelOf(expanded).figure.segments.some((line) => line.id === segment.id)).toBe(true);
  });

  it('uses the existing endpoint when the ray itself supplies the length', () => {
    const initial = createInitialState();
    const def: RayLength = { ...ray, length: { kind: 'to-point', from: 'B', to: 'A' } };
    const built = run(initial, { type: 'transfer-length', def });
    expect(built.scene).toBe(initial.scene);
    expect(built.created).toEqual({ kind: 'point', id: 'B' });
  });

  it('keeps distinct dependencies through a temporary coincidence and reuses the same definition', () => {
    const initial = createInitialState();
    const def = { ...ray, length: typed('4') };
    const built = run(initial, { type: 'transfer-length', def });
    if (built.created?.kind !== 'point') throw new Error('No ray point');
    const id = built.created.id;
    expect(id).not.toBe('B');
    expect(vEq(at(built.scene, id), at(built.scene, 'B'))).toBe(true);
    const resized = run(built, { type: 'set-template-param', key: 'a', value: '7' });
    expect(vEq(at(resized.scene, id), v3int(4, 0, 0))).toBe(true);
    expect(vEq(at(resized.scene, 'B'), v3int(7, 0, 0))).toBe(true);
    expect(planRayLength(resized.scene, new Set(['A|B']), def)).toMatchObject({ ok: true, done: true });
  });
});

describe('construct a triangle from lengths in its plane', () => {
  it('previews and builds either exact mirror vertex and treats one construction as one undo', () => {
    const before = createInitialState();
    const mirror = { ...triangle, side: -1 as const };
    const preview = previewLengthPoints(before.scene, [triangle, mirror]);
    if ('reason' in preview) throw new Error(preview.reason);
    expect(vEq(preview.points[0], v3int(0, 3, 0))).toBe(true);
    expect(vEq(preview.points[1], v3int(0, -3, 0))).toBe(true);
    for (const def of [triangle, mirror]) {
      const next = run(before, { type: 'add-triangle-by-lengths', def });
      expect(next.created?.kind).toBe('polygon');
      const polygon = scenePolygons(next.scene)[0];
      expect(polygon.refs.slice(0, 2)).toEqual(['A', 'B']);
      const point = at(next.scene, polygon.refs[2]);
      expect(radEq(vLenSq(vSub(point, at(next.scene, 'A'))), radFromInt(9))).toBe(true);
      expect(radEq(vLenSq(vSub(point, at(next.scene, 'B'))), radFromInt(25))).toBe(true);
      expect(vEq(point, preview.points[def.side === 1 ? 0 : 1])).toBe(true);
      expect(run(next, { type: 'undo' }).scene).toEqual(before.scene);
    }
    const reversed = { ...triangle, a: 'B', b: 'A', fromA: triangle.fromB, fromB: triangle.fromA, side: -1 as const };
    expect(sameDefinition(triangle, reversed)).toBe(true);
    const built = run(before, { type: 'add-triangle-by-lengths', def: triangle });
    expect(planTriangleByLengths(built.scene, reversed)).toMatchObject({ ok: true, done: true });
  });

  it('reuses the same oriented face side across rotated and reversed imports', () => {
    const initial = createInitialState();
    const forward: TriangleVertexByLengths = { ...triangle, plane: { kind: 'face', refs: ['A', 'B', 'C', 'D'] } };
    const built = run(initial, { type: 'add-triangle-by-lengths', def: forward });
    const corner = scenePolygons(built.scene)[0].refs[2];
    const saved = canonicalDocument(toDocumentState(built));
    const boundary = ['A', 'B', 'C', 'D'];

    for (const reversed of [false, true]) {
      const order = reversed ? [...boundary].reverse() : boundary;
      for (let start = 0; start < order.length; start += 1) {
        const refs = [...order.slice(start), ...order.slice(0, start)];
        const def: TriangleVertexByLengths = { ...forward, plane: { kind: 'face', refs }, side: reversed ? -1 : 1 };
        expect(sameDefinition(forward, def)).toBe(true);
        expect(planTriangleByLengths(built.scene, def)).toMatchObject({ ok: true, done: true });

        const points = saved.scene.points.map((point) => (point.id === corner ? { ...point, def } : point));
        const imported = parseDocument({ ...saved, scene: { ...saved.scene, points } });
        if (!imported.ok) throw new Error(JSON.stringify(imported.errors));
        const normalized = imported.document.scene.points.find((point) => point.id === corner)?.def;
        expect(normalized).toEqual(forward);
        expect(vEq(at(imported.document.scene, corner), v3int(0, 3, 0))).toBe(true);
        expect(describeDefinition(initial.scene, new Set(), def)).toContain('на стороне 1 от основания A → B');

        const opposite: TriangleVertexByLengths = { ...def, side: def.side === 1 ? -1 : 1 };
        expect(sameDefinition(forward, opposite)).toBe(false);
        expect(describeDefinition(initial.scene, new Set(), opposite)).toContain('на стороне 2 от основания A → B');
      }
    }
  });

  it('checks all the points of an imported supporting face for coplanarity', () => {
    const scene = createInitialState().scene;
    expect(planTriangleByLengths(scene, { ...triangle, plane: { kind: 'face', refs: ['A', 'B', 'C', 'D1'] } })).toMatchObject({
      ok: false,
      reason: expect.stringContaining('грани не лежат в одной плоскости'),
    });
  });

  it.each([
    [{ fromA: typed('2'), fromB: typed('2') }, 'касаются'],
    [{ fromA: typed('1'), fromB: typed('1') }, 'не пересекаются'],
    [{ b: 'A', fromB: typed('3') }, 'совпадают'],
    [{ b: 'A' }, 'с одним центром'],
    [{ b: 'B1' }, 'должны лежать'],
  ])('refuses degenerate or impossible data %j without an undo step', (change, reason) => {
    const before = createInitialState();
    const def = { ...triangle, ...change };
    expect(planTriangleByLengths(before.scene, def)).toMatchObject({ ok: false, reason: expect.stringContaining(reason) });
    const next = run(before, { type: 'add-triangle-by-lengths', def });
    expect(next.scene).toBe(before.scene);
  });

  it('keeps the named plane and dependent lengths through resize and round-trip, then removes dependants with the plane', () => {
    const initial = createInitialState();
    const scene = withSection(initial.scene, ['A', 'B', 'C'], SPACE_TARGET);
    const plane = scene.sections[0];
    const def: TriangleVertexByLengths = {
      ...triangle,
      plane: { kind: 'section', id: plane.id },
      fromA: { kind: 'to-point', from: 'A', to: 'B' },
    };
    const built = run({ ...initial, scene }, { type: 'add-triangle-by-lengths', def });
    const corner = scenePolygons(built.scene)[0].refs[2];
    const resized = run(built, { type: 'set-template-param', key: 'a', value: '6' });
    const position = at(resized.scene, corner);
    expect(definitionRefs(def)).toEqual(['A', 'B', 'A', 'B']);
    expect(mapDefinitionRefs(def, (ref) => 'x' + ref)).toMatchObject({
      a: 'xA',
      b: 'xB',
      fromA: { kind: 'to-point', from: 'xA', to: 'xB' },
      plane: def.plane,
    });
    expect(radEq(vLenSq(vSub(position, at(resized.scene, 'A'))), radFromInt(36))).toBe(true);
    expect(radEq(vLenSq(vSub(position, at(resized.scene, 'B'))), radFromInt(25))).toBe(true);
    const document = canonicalDocument(toDocumentState(resized));
    const loaded = parseDocument(JSON.parse(JSON.stringify(document)));
    if (!loaded.ok) throw new Error(JSON.stringify(loaded.errors));
    expect(loaded.document.scene.points.find((point) => point.id === corner)?.def).toEqual(def);
    expect(vEq(at(loaded.document.scene, corner), position)).toBe(true);
    expect(solverFrameView(loaded.document.scene).excluded.has(corner)).toBe(true);

    const selection = { kind: 'section' as const, id: plane.id };
    expect(
      objectActions(objectContext(resized), selection).find((action) => action.id === 'remove-section')?.confirm?.consequence,
    ).toContain(corner);
    const removed = run(resized, { type: 'remove-section', id: plane.id });
    expect(removed.scene.points.some((point) => point.id === corner)).toBe(false);
    expect(scenePolygons(removed.scene)).toHaveLength(0);
    expect(run(removed, { type: 'undo' }).scene).toEqual(resized.scene);
  });

  it('keeps a named supporting plane in a walkthrough source and rejects a cycle on import', () => {
    const start = createInitialState();
    const plane = withSection(start.scene, ['A', 'B', 'C'], SPACE_TARGET).sections[0];
    const def: TriangleVertexByLengths = { ...triangle, plane: { kind: 'section', id: plane.id } };
    const built = run({ ...start, scene: { ...start.scene, sections: [plane] } }, { type: 'add-triangle-by-lengths', def });
    const id = scenePolygons(built.scene)[0].refs[2];
    const additions = excludedLessonAdditions(built.scene, start.scene, 'angle-lines', { l1: ['A', id] }, start.statement);
    expect(additions.sections.has(plane.id)).toBe(false);

    const planeRefs = ['A', 'B', id];
    const badId = sectionId(planeRefs, SPACE_TARGET);
    const document = toDocumentState(built);
    const outcome = parseDocument({
      ...document,
      scene: {
        ...document.scene,
        sections: [{ ...plane, id: badId, plane: planeRefs }],
        points: document.scene.points.map((point) =>
          point.id === id ? { ...point, def: { ...def, plane: { kind: 'section', id: badId } } } : point,
        ),
      },
    });
    expect(outcome).toMatchObject({ ok: false, errors: [expect.objectContaining({ message: expect.stringContaining('по кругу') })] });
  });

  it('matches picked edges and segments to their offered length source', () => {
    expect(formOperandValue('line', { kind: 'edge', key: 'A|B', pointIds: ['B', 'A'] }, ['A|B'])).toBe('A|B');
    expect(formOperandValue('line', { kind: 'segment', id: 's:A|C', pointIds: ['C', 'A'] }, ['A|B'])).toBeNull();
    expect(formOperandValue('line', { kind: 'segment', id: 's:A|C', pointIds: ['C', 'A'] }, ['A|C'])).toBe('A|C');
  });
});
