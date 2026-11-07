import { describe, expect, it } from 'vitest';
import { PLAIN_SCALE, SYMBOL_SCALE, unitScale } from '../math/dimension';
import { v3int, type V3 } from '../math/vec3';
import { faceBoundaryEdges, type FigureFace } from '../model/figure';
import { faceMeasures, segmentMeasures } from '../model/measures';
import { faceRefsForDisplay } from '../model/sceneNames';
import { canonicalEdgeKey } from '../model/sceneObjects';
import { getTaskSpec } from '../solve/types';
import { parseDocument } from './persist';
import { createInitialState, reducer, toDocumentState } from './store';
import {
  liveSelection,
  liveSelections,
  MAX_SELECTED_OBJECTS,
  MAX_SELECTED_POINTS,
  operandKind,
  relationObject,
  pairTask,
  sameSelection,
  selectionKey,
  selectionLimit,
  selectionMeasure,
  updateSelections,
  withoutHiddenAxes,
  type SceneObjectSelection,
} from './selection';
import { slotIds } from '../solve/types';
import { cubeScene, facesOf, templateScene } from '../test/scenes';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { resolveSections } from '../model/sections';
import type { PointDef, Scene, ScenePoint } from '../model/types';

import { withSection } from '../model/sceneObjects';
import { objectRelation } from '../model/relations';
import { vDot, vSub } from '../math/vec3';
import { radIsZero } from '../math/rad';

/** A non-breaking space stands between the number and the unit: “4 cm” never wraps. */
const NBSP = '\u00a0';

describe('selecting a drawing object', () => {
  it('a face stays selected while the figure has it', () => {
    const state = createInitialState();
    const face = facesOf(state.scene)[0];
    const selection = { kind: 'face' as const, ids: [...face.ids] };
    expect(liveSelection(selection, state.scene, facesOf(state.scene))).toBe(selection);

    // Another template has other vertices, and no face with such corners.
    const rebuilt = reducer(state, { type: 'set-template', id: 'tetrahedron' });
    expect(liveSelection(selection, rebuilt.scene, facesOf(rebuilt.scene))).toBeNull();
  });

  it('a polyhedron edge answers for itself by its key, not by a scene segment', () => {
    const state = createInitialState();
    const nameToId = new Map(state.scene.points.map((point) => [point.name, point.id]));
    const a = nameToId.get('A') as string;
    const b = nameToId.get('B') as string;
    const selection = { kind: 'edge' as const, key: canonicalEdgeKey(a, b), pointIds: [a, b] as [string, string] };
    expect(liveSelection(selection, state.scene, facesOf(state.scene))).toBe(selection);

    // The vertex is gone — the shell no longer has the edge that rested on it.
    const shrunk = reducer(state, { type: 'remove-point', id: b });
    expect(liveSelection(selection, shrunk.scene, facesOf(shrunk.scene))).toBeNull();
  });

  it('a point and a body are checked against the scene', () => {
    const state = createInitialState();
    const point = state.scene.points[0];
    expect(liveSelection({ kind: 'point', id: point.id }, state.scene, [])).not.toBeNull();
    expect(liveSelection({ kind: 'point', id: 'нет такой' }, state.scene, [])).toBeNull();
    expect(liveSelection({ kind: 'body', id: 'нет такого' }, state.scene, [])).toBeNull();
  });
});

describe('several-object selection operations', () => {
  const point = (id: string): SceneObjectSelection => ({ kind: 'point', id });

  it('replaces normally, appends while there is room, and then replaces the last member', () => {
    expect(updateSelections([point('A')], point('B'), false)).toEqual([point('B')]);
    expect(updateSelections([point('A')], point('B'), true)).toEqual([point('A'), point('B')]);
    // Three objects of mixed kinds, because a cutting plane is named by three points.
    const face: SceneObjectSelection = { kind: 'face', ids: ['A', 'B', 'C'] };
    expect(updateSelections([point('A'), point('B')], face, true)).toEqual([point('A'), point('B'), face]);
    // Full: the object an action was started from stays, the one added last gives way.
    expect(updateSelections([point('A'), point('B'), face], point('D'), true)).toEqual([point('A'), point('B'), point('D')]);
  });

  it('lets a set of points alone grow to the limit of a polyhedron, and no further', () => {
    const points = Array.from({ length: MAX_SELECTED_POINTS }, (_, index) => point(`P${index}`));
    let chosen: SceneObjectSelection[] = [];
    for (const one of points) chosen = [...updateSelections(chosen, one, true)];
    expect(chosen).toEqual(points);
    // The set is full: the point added last gives way, the first stays.
    expect(updateSelections(chosen, point('extra'), true)).toEqual([...points.slice(0, -1), point('extra')]);
    // A set with anything else in it is back at three.
    const face: SceneObjectSelection = { kind: 'face', ids: ['A', 'B', 'C'] };
    expect(updateSelections(points.slice(0, 5), face, true)).toEqual([points[0], points[1], face]);
    expect(selectionLimit(points)).toBe(MAX_SELECTED_POINTS);
    expect(selectionLimit([point('A'), face])).toBe(MAX_SELECTED_OBJECTS);
  });

  it('toggles any selected member and compacts the rest', () => {
    expect(updateSelections([point('A'), point('B')], point('A'), true)).toEqual([point('B')]);
    expect(updateSelections([point('A'), point('B')], point('B'), true)).toEqual([point('A')]);
    expect(updateSelections([point('A'), point('B'), point('C')], point('B'), true)).toEqual([point('A'), point('C')]);
  });

  it('compacts stale members through the same liveness rule', () => {
    const state = createInitialState();
    const existing = point(state.scene.points[0].id);
    expect(liveSelections([existing, point('missing')], state.scene, facesOf(state.scene))).toEqual([existing]);
    expect(liveSelections([point('missing'), existing], state.scene, facesOf(state.scene))).toEqual([existing]);

    const built = reducer(state, {
      type: 'add-segment',
      a: state.scene.points[0].id,
      b: state.scene.points[2].id,
    });
    const segment = built.scene.segments.find((candidate) => candidate.kind === 'drawn');
    if (!segment) throw new Error('Expected the test segment to be built');
    const selectedSegment: SceneObjectSelection = {
      kind: 'segment',
      id: segment.id,
      pointIds: [segment.a, segment.b],
    };
    const removed = reducer(built, { type: 'remove-segment', id: segment.id });
    expect(liveSelections([existing, selectedSegment], removed.scene, facesOf(removed.scene))).toEqual([existing]);
  });

  it('maps two line-like objects to angle slots, each named in its own canonical traversal and in the order chosen', () => {
    const state = createInitialState();
    const byName = new Map(state.scene.points.map((candidate) => [candidate.name, candidate.id]));
    const ab: SceneObjectSelection = {
      kind: 'edge',
      key: canonicalEdgeKey(byName.get('A')!, byName.get('B')!),
      pointIds: [byName.get('B')!, byName.get('A')!],
    };
    const cd: SceneObjectSelection = {
      kind: 'segment',
      id: 'synthetic',
      pointIds: [byName.get('D')!, byName.get('C')!],
    };
    const direct = pairTask([ab, cd], state.scene);
    const reversed = pairTask([cd, ab], state.scene);
    expect(direct).toMatchObject({
      kind: 'angle-lines',
      label: 'Найти угол между прямыми',
      slots: { l1: [byName.get('A'), byName.get('B')], l2: [byName.get('C'), byName.get('D')] },
    });
    // The statement follows the selection: the line picked first is the first one named.
    expect(reversed).toMatchObject({
      slots: { l1: [byName.get('C'), byName.get('D')], l2: [byName.get('A'), byName.get('B')] },
    });
  });

  it('maps point and face to canonical distance slots in either order', () => {
    const state = createInitialState();
    const face = facesOf(state.scene)[0];
    const chosenPoint = point(state.scene.points[0].id);
    const chosenFace: SceneObjectSelection = { kind: 'face', ids: [...face.ids].reverse() };
    const direct = pairTask([chosenPoint, chosenFace], state.scene);
    const reversed = pairTask([chosenFace, chosenPoint], state.scene);
    expect(direct).toEqual(reversed);
    expect(direct).toMatchObject({
      kind: 'distance-point-plane',
      label: 'Найти расстояние до плоскости',
      slots: { point: [state.scene.points[0].id] },
    });
    /*
     * Three points, whatever the face has: the plane field of the document holds three
     * (D-092), and the four a quadrilateral face would have produced a task the parser
     * refused on the next load. They are the face's own first three, in the traversal
     * that names it, so «плоскость ABC» reads as the plane of face ABCD.
     */
    expect(direct?.slots.plane).toEqual(faceRefsForDisplay(state.scene, face.ids).slice(0, 3));
  });

  it('offers no task for unsupported pairs', () => {
    const state = createInitialState();
    expect(pairTask([point('A'), point('B')], state.scene)).toBeNull();
  });
});

describe('the size written next to the selected object', () => {
  const A = v3int(0, 0, 0);
  const B = v3int(4, 0, 0);
  const C = v3int(4, 4, 0);
  const D = v3int(0, 4, 0);
  const positions = new Map([
    ['A', A],
    ['B', B],
    ['C', C],
    ['D', D],
  ]);
  const positionOf = (id: string): V3 | null => positions.get(id) ?? null;
  const faces: FigureFace[] = [{ ids: ['A', 'B', 'C', 'D'], positions: [A, B, C, D] }];
  const cm = unitScale('cm');

  it('is the very string the inspector shows, for every scale', () => {
    for (const scale of [PLAIN_SCALE, SYMBOL_SCALE, cm]) {
      const edge = selectionMeasure({ kind: 'edge', key: 'A|B', pointIds: ['A', 'B'] }, faces, positionOf, scale);
      expect(edge).toEqual(segmentMeasures(A, B, scale)[0]);

      const diagonal = selectionMeasure({ kind: 'segment', id: 'seg', pointIds: ['A', 'C'] }, faces, positionOf, scale);
      expect(diagonal).toEqual(segmentMeasures(A, C, scale)[0]);

      const face = selectionMeasure({ kind: 'face', ids: ['C', 'A', 'B', 'D'] }, faces, positionOf, scale);
      expect(face).toEqual(faceMeasures([A, B, C, D], scale)[0]);
      expect(face?.label).toBe('Площадь');
    }
  });

  it('keeps an exact value exact and carries the unit of length', () => {
    const diagonal: SceneObjectSelection = { kind: 'segment', id: 'seg', pointIds: ['A', 'C'] };
    expect(selectionMeasure(diagonal, faces, positionOf, PLAIN_SCALE)?.value).toBe('4√2 ≈ 5,6569');
    expect(selectionMeasure(diagonal, faces, positionOf, SYMBOL_SCALE)?.value).toBe('4√2a ≈ 5,6569a');
    expect(selectionMeasure(diagonal, faces, positionOf, cm)?.value).toBe(`4√2${NBSP}см ≈ 5,6569${NBSP}см`);
    expect(selectionMeasure({ kind: 'face', ids: ['A', 'B', 'C', 'D'] }, faces, positionOf, cm)?.value).toBe(`16${NBSP}см²`);
  });

  it('measures nothing where a drawing has no single leading size', () => {
    expect(selectionMeasure(null, faces, positionOf, PLAIN_SCALE)).toBeNull();
    expect(selectionMeasure({ kind: 'point', id: 'A' }, faces, positionOf, PLAIN_SCALE)).toBeNull();
    expect(selectionMeasure({ kind: 'circle', id: 'c' }, faces, positionOf, PLAIN_SCALE)).toBeNull();
    expect(selectionMeasure({ kind: 'body', id: 'b' }, faces, positionOf, PLAIN_SCALE)).toBeNull();
    // A face of another figure and a segment whose end has no position: nothing to write.
    expect(selectionMeasure({ kind: 'face', ids: ['A', 'B'] }, faces, positionOf, PLAIN_SCALE)).toBeNull();
    expect(selectionMeasure({ kind: 'segment', id: 'seg', pointIds: ['A', 'Z'] }, faces, positionOf, PLAIN_SCALE)).toBeNull();
    // The ends coincide: there is nothing to measure, and no label for such a segment.
    expect(selectionMeasure({ kind: 'segment', id: 'seg', pointIds: ['A', 'A'] }, faces, positionOf, PLAIN_SCALE)).toBeNull();
  });
});

/**
 * A question asked from the drawing has to survive the save it triggers.
 *
 * `pairTask` used to write every vertex of a face into the plane field, which holds three
 * points: the application accepted the task, its own parser refused the document, and the
 * next load answered «в поле „Плоскость" нужно 3 точек, указано 4» and handed the teacher
 * the default cube. The sweep is over every supported pair of every object of the scene,
 * not over the pair that happened to be tried.
 */
describe('a task set from the drawing round-trips through the document', () => {
  it('every pair that fills a task fills it with what the fields hold', () => {
    const state = reducer(createInitialState(), { type: 'set-template', id: 'cube' });
    const faces = facesOf(state.scene);
    const objects: SceneObjectSelection[] = [
      ...state.scene.points.map((point): SceneObjectSelection => ({ kind: 'point', id: point.id })),
      ...faceBoundaryEdges(faces).map(([a, b]): SceneObjectSelection => ({
        kind: 'edge',
        key: a < b ? `${a}|${b}` : `${b}|${a}`,
        pointIds: [a, b],
      })),
      ...faces.map((face): SceneObjectSelection => ({ kind: 'face', ids: [...face.ids] })),
    ];
    let checked = 0;
    for (const first of objects) {
      for (const second of objects) {
        const task = pairTask([first, second], state.scene);
        if (!task) continue;
        checked += 1;
        for (const slot of getTaskSpec(task.kind).slots) {
          const filled = task.slots[slot.key];
          if (!filled) continue;
          expect(slotIds(filled).length, `${task.kind}.${slot.key}`).toBe(slot.count);
        }
        const after = reducer(state, { type: 'set-task-from-selection', selections: [first, second] });
        const document = JSON.parse(JSON.stringify(toDocumentState(after))) as unknown;
        const parsed = parseDocument(document);
        expect(parsed.ok, `${task.kind}: ${parsed.ok ? '' : JSON.stringify(parsed.errors)}`).toBe(true);
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('an axis of the coordinate frame as a selection', () => {
  const axis = { kind: 'axis', axis: 'x' } as const;

  it('is an operand, keyed and compared by its axis', () => {
    expect(operandKind(axis)).toBe('axis');
    expect(selectionKey(axis)).toBe('axis:x');
    expect(sameSelection(axis, { kind: 'axis', axis: 'x' })).toBe(true);
    expect(sameSelection(axis, { kind: 'axis', axis: 'y' })).toBe(false);
    expect(liveSelection(axis, createInitialState().scene, [])).toEqual(axis);
  });

  it('is dropped when the axes are hidden and kept, with the rest, while they are shown', () => {
    const point = { kind: 'point', id: 'A' } as const;
    expect(withoutHiddenAxes([point, axis], true)).toEqual([point, axis]);
    expect(withoutHiddenAxes([point, axis], false)).toEqual([point]);
    expect(withoutHiddenAxes([axis], false)).toEqual([]);
    const list = [point];
    expect(withoutHiddenAxes(list, false)).toBe(list);
  });
});

describe('the plane operands of a relation', () => {
  const cube = cubeScene('2');
  const resolved = resolveScene(cube);
  const faces = computeFigure(cube, resolved).faces;

  it('is the plane of a face, and no operand for a face that is not there', () => {
    const face = faces[0];
    const operand = relationObject(cube, resolved, faces, { kind: 'face', ids: [...face.ids] });
    expect(operand?.kind).toBe('plane');
    if (operand?.kind === 'plane')
      for (const p of face.positions) expect(radIsZero(vDot(operand.plane.normal, vSub(p, operand.plane.point)))).toBe(true);
    expect(relationObject(cube, resolved, faces, { kind: 'face', ids: ['X', 'Y', 'Z'] })).toBeNull();
  });

  it('is the plane a moved section stands on, for every share', () => {
    const base = withSection(cube, { refs: ['B', 'D', 'A1'] });
    for (let stop = -17; stop <= 33; stop += 1) {
      const scene = { ...base, sections: [{ ...base.sections[0], shift: `${stop}/48` }] };
      const res = resolveScene(scene);
      const figure = computeFigure(scene, res).faces;
      const cut = resolveSections(scene, res, figure)[0];
      const operand = relationObject(scene, res, figure, { kind: 'section', id: scene.sections[0].id });
      if (cut.geometry?.kind !== 'polygon') {
        expect(operand).toBeNull();
        continue;
      }
      expect(operand?.kind).toBe('plane');
      if (operand?.kind !== 'plane') continue;
      for (const p of cut.geometry.polygon) expect(radIsZero(vDot(operand.plane.normal, vSub(p, operand.plane.point)))).toBe(true);
    }
  });

  it('lets an axis and a face be compared', () => {
    const face = faces[0];
    const plane = relationObject(cube, resolved, faces, { kind: 'face', ids: [...face.ids] });
    const line = relationObject(cube, resolved, faces, { kind: 'axis', axis: 'z' });
    expect(plane && line && objectRelation(line, plane, PLAIN_SCALE).length).toBeGreaterThan(0);
  });
});

describe('the plane operand of a section of a round solid', () => {
  const withAux = (scene: Scene, id: string, def: PointDef): Scene => ({
    ...scene,
    points: [...scene.points, { id, name: id, role: 'aux', def } satisfies ScenePoint],
  });
  const anchors: [string, [string, string, string]][] = [
    // z = 2 (cross-axis), y = 0 and x = 0 (axial).
    ['p0', ['0', '0', '2']],
    ['p1', ['1', '0', '2']],
    ['p2', ['0', '1', '2']],
    ['a0', ['0', '0', '0']],
    ['a1', ['1', '0', '0']],
    ['a2', ['0', '0', '1']],
    ['b1', ['0', '1', '0']],
    ['b2', ['0', '0', '1']],
  ];
  const planes: [string, [string, string, string]][] = [
    ['cross-axis', ['p0', 'p1', 'p2']],
    ['axial y = 0', ['a0', 'a1', 'a2']],
    ['axial x = 0', ['a0', 'b1', 'b2']],
  ];
  for (const template of ['cylinder', 'cone'])
    for (const [name, refs] of planes)
      it(`is a plane through the cut itself: ${template}, ${name}`, () => {
        const base = anchors.reduce(
          (scene, [id, [x, y, z]]) => withAux(scene, id, { kind: 'coords', x, y, z }),
          templateScene(template, { r: '3', h: '6' }),
        );
        const scene = withSection(base, refs, base.bodies[0].id);
        const res = resolveScene(scene);
        const faces = computeFigure(scene, res).faces;
        const cut = resolveSections(scene, res, faces)[0];
        expect(cut.geometry).not.toBeNull();
        const operand = relationObject(scene, res, faces, { kind: 'section', id: scene.sections[0].id });
        expect(operand?.kind).toBe('plane');
        if (operand?.kind !== 'plane') return;
        // The three defining points lie on it, so it is the plane of the section.
        for (const id of refs) {
          const position = res.byId.get(id)?.position;
          expect(position && radIsZero(vDot(operand.plane.normal, vSub(position, operand.plane.point)))).toBe(true);
        }
      });
});
