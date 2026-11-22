import { describe, expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { radEq } from '../math/rad';
import { v3int, vEq, vLenSq, vSub } from '../math/vec3';
import { circleGeometryLookup, resolveCircles, resolvedCirclePositions } from '../model/circles';
import { circleDefinitionId } from '../model/definitions';
import { solverFrameView } from '../model/frameView';
import { resolveScene } from '../model/resolveScene';
import {
  addPoint,
  emptyScene,
  updatePoint,
  updateSection,
  withBody,
  withSection,
  withoutBody,
  withoutPoint,
  withoutSection,
} from '../model/sceneObjects';
import { rebuildFromTemplate } from '../model/sceneTemplate';
import { resolveSections } from '../model/sections';
import { SPACE_TARGET, type CircleDefinition, type Scene } from '../model/types';
import { templateScene } from '../test/scenes';
import { auxiliaryCircleOffer, constructAuxiliaryCircle, pointBelongsToCircle } from './circleConstructions';
import { constructCircleIntersections } from './circleIntersections';
import { circlePlacement } from './circlePlacement';
import { excludedLessonAdditions } from './lessonAdditions';
import { objectActions } from './objectActions';
import { parseDocument } from './persist';
import { questionScene, questionShape } from './questionScene';
import { createInitialState, reducer, toDocumentState } from './store';

type Coordinates = [name: string, x: number, y: number, z: number];
function withCoordinates(scene: Scene, points: Coordinates[]): Scene {
  return points.reduce(
    (next, [name, x, y, z]) =>
      addPoint(next, {
        name,
        role: 'aux',
        def: { kind: 'coords', x: String(x), y: String(y), z: String(z) },
      }).scene,
    scene,
  );
}

function requireCircle(scene: Scene, id: string) {
  const resolved = resolveScene(scene);
  const geometry = circleGeometryLookup(scene, resolvedCirclePositions(resolved))(id);
  if (typeof geometry === 'string') throw new Error(geometry);
  return geometry;
}

function roundTrip(scene: Scene): Scene {
  const document = toDocumentState({ ...createInitialState(), scene });
  const parsed = parseDocument(JSON.parse(JSON.stringify(document)));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return parsed.document.scene;
}

function circleFixture() {
  const scene = withCoordinates(emptyScene(), [
    ['K', 2, 0, 3],
    ['L', 0, 2, 3],
    ['M', -2, 0, 3],
    ['P', -3, 1, 3],
    ['Q', 3, 1, 3],
    ['R', -3, -2, 3],
    ['S', 3, -2, 3],
    ['J', -3, 3, 3],
    ['T', 3, 3, 3],
  ]);
  const built = constructAuxiliaryCircle(scene, { kind: 'three-point', refs: ['K', 'L', 'M'] });
  if (!built.ok) throw new Error(built.reason);
  return built;
}

function sectionFixture(scene = templateScene('sphere', { r: '5' })) {
  scene = withCoordinates(scene, [
    ['K', 0, 0, 0],
    ['L', 1, 0, 0],
    ['M', 0, 1, 0],
    ['P', -6, 0, 3],
    ['Q', 6, 0, 3],
    ['R', -6, 3, 3],
    ['S', 6, 3, 3],
    ['T', -6, 4, 3],
    ['U', 6, 4, 3],
  ]);
  const body = scene.bodies[0].id;
  scene = withSection(scene, ['K', 'L', 'M'], body);
  const id = scene.sections[0].id;
  return { scene: updateSection(scene, id, { shift: '3/10' }), id, body };
}

describe('auxiliary circles', () => {
  it('constructs the circumcircle of three auxiliary points and resolves secant, tangent, and miss', () => {
    const { scene, id } = circleFixture();
    const circle = requireCircle(scene, id);
    expect(vEq(circle.center, v3int(0, 0, 3))).toBe(true);
    expect(radEq(circle.radiusSq, parseExact('4'))).toBe(true);
    expect(resolveCircles(scene, resolveScene(scene))[0].faceIds).toBeUndefined();
    for (const point of ['K', 'L', 'M']) expect(pointBelongsToCircle(scene, id, point)).toBe(true);
    const secant = constructCircleIntersections(scene, id, 'Q', 'P');
    if (!secant.ok) throw new Error(secant.reason);
    const [first, second] = secant.pointIds;
    expect(secant.scene.points.find((point) => point.id === first)?.def).toMatchObject({
      kind: 'cross-circle',
      a: 'P',
      b: 'Q',
      branch: 'first',
    });
    expect(secant.scene.points.find((point) => point.id === second)?.def).toMatchObject({ kind: 'cross-circle', branch: 'second' });
    expect(pointBelongsToCircle(secant.scene, id, first)).toBe(true);
    expect(pointBelongsToCircle(secant.scene, id, second)).toBe(true);
    const tangent = constructCircleIntersections(scene, id, 'R', 'S');
    if (!tangent.ok) throw new Error(tangent.reason);
    expect(tangent.pointIds).toHaveLength(1);
    expect(resolveScene(tangent.scene).byId.get(tangent.pointIds[0])?.position).toEqual(v3int(0, -2, 3));
    expect(constructCircleIntersections(scene, id, 'J', 'T')).toMatchObject({ ok: false, reason: 'Прямая не пересекает окружность' });
    expect(constructCircleIntersections(secant.scene, id, 'P', 'Q')).toMatchObject({ ok: true, pointIds: [first, second] });
    const parsed = roundTrip(secant.scene);
    expect(resolveScene(parsed).byId.get(second)?.position).toEqual(resolveScene(secant.scene).byId.get(second)?.position);
    const solver = solverFrameView(secant.scene);
    expect(solver.excluded.has(first)).toBe(true);
    expect(solver.scene.circles).toEqual([]);
  });

  it('keeps branch definitions as the plane and points move', () => {
    const { scene, id } = circleFixture();
    const secant = constructCircleIntersections(scene, id, 'P', 'Q');
    if (!secant.ok) throw new Error(secant.reason);
    const [first, second] = secant.pointIds;
    const moved = ['K', 'L', 'M', 'P', 'Q'].reduce((current, name) => {
      const point = current.points.find((entry) => entry.id === name);
      if (point?.def.kind !== 'coords') throw new Error('Expected a coordinate point');
      return updatePoint(current, name, { def: { ...point.def, z: '4' } });
    }, secant.scene);
    expect(vEq(requireCircle(moved, id).center, v3int(0, 0, 4))).toBe(true);
    for (const point of [first, second]) expect(pointBelongsToCircle(moved, id, point)).toBe(true);
    const after = resolveScene(moved);
    for (const point of [first, second]) {
      expect(moved.points.find((candidate) => candidate.id === point)?.def).toEqual(
        secant.scene.points.find((candidate) => candidate.id === point)?.def,
      );
      expect(after.byId.get(point)?.position?.z).toEqual(parseExact('4'));
    }
  });

  it('reuses the defining radius endpoint when its point definition keeps it in the circle plane', () => {
    const refs = ['P', 'Q', 'R'];
    const points = withCoordinates(emptyScene(), [
      ['P', 0, 0, 0],
      ['Q', 2, 0, 0],
      ['R', 0, 2, 0],
      ['K', 1, 1, 0],
    ]);
    const plane = withSection(points, refs, SPACE_TARGET);
    const placed = addPoint(plane, {
      name: 'L',
      role: 'aux',
      def: { kind: 'on-plane', refs, solve: 'z', first: '3', second: '1' },
    });
    const built = constructAuxiliaryCircle(placed.scene, {
      kind: 'center-radius',
      center: 'K',
      planeId: plane.sections[0].id,
      radius: { kind: 'to-point', from: placed.id, to: 'K' },
    });
    if (!built.ok) throw new Error(built.reason);
    const diameter = constructCircleIntersections(built.scene, built.id, 'K', placed.id);
    if (!diameter.ok) throw new Error(diameter.reason);
    expect(diameter.pointIds).toHaveLength(2);
    expect(diameter.pointIds[1]).toBe(placed.id);
    expect(resolveScene(diameter.scene).byId.get(diameter.pointIds[0])?.position).toEqual(v3int(-1, 1, 0));

    const free = updatePoint(built.scene, placed.id, { def: { kind: 'coords', x: '3', y: '1', z: '0' } });
    expect(constructCircleIntersections(free, built.id, 'K', placed.id)).toMatchObject({
      ok: false,
      reason: expect.stringContaining('заданная другим способом'),
    });
  });

  it('refuses collinear points, an off-plane center and a nonpositive radius, and follows a named plane and radius segment', () => {
    const coordinates = withCoordinates(emptyScene(), [
      ['K', 0, 0, 3],
      ['L', 1, 0, 3],
      ['M', 0, 1, 3],
      ['N', 2, 0, 3],
      ['P', 2, 0, 4],
    ]);
    const scene = withSection(coordinates, ['K', 'L', 'M'], SPACE_TARGET);
    const planeId = scene.sections[0].id;
    const resolved = resolveScene(scene);
    expect(auxiliaryCircleOffer(scene, resolved, { kind: 'three-point', refs: ['K', 'L', 'N'] })).toMatchObject({
      ok: false,
      reason: 'Три точки лежат на одной прямой: окружность не существует',
    });
    const circle: Extract<CircleDefinition, { kind: 'center-radius' }> = {
      kind: 'center-radius',
      center: 'K',
      planeId,
      radius: { kind: 'to-point', from: 'K', to: 'N' },
    };
    expect(auxiliaryCircleOffer(scene, resolved, { ...circle, center: 'P' })).toMatchObject({
      ok: false,
      reason: 'Центр окружности должен лежать в выбранной плоскости',
    });
    expect(auxiliaryCircleOffer(scene, resolved, { ...circle, radius: { kind: 'expr', value: '-2' } })).toMatchObject({
      ok: false,
      reason: 'Радиус окружности должен быть положительным',
    });
    expect(circleDefinitionId(circle)).toBe(circleDefinitionId({ ...circle, radius: { kind: 'to-point', from: 'N', to: 'K' } }));
    const built = constructAuxiliaryCircle(scene, circle);
    if (!built.ok) throw new Error(built.reason);
    expect(roundTrip(built.scene).circles).toEqual(built.scene.circles);
    expect(radEq(requireCircle(built.scene, built.id).radiusSq, parseExact('4'))).toBe(true);
    const at = circlePlacement(built.scene, built.id, [-2, 0, 3], { snap: true }, new Set());
    if (at?.spot.kind !== 'new') throw new Error('Expected an exactly placed circle point');
    const placed = addPoint(built.scene, { name: 'V', role: 'aux', def: at.spot.def }).scene;
    const resized = updatePoint(placed, 'N', { def: { kind: 'coords', x: '4', y: '0', z: '3' } });
    expect(radEq(requireCircle(resized, built.id).radiusSq, parseExact('16'))).toBe(true);
    expect(pointBelongsToCircle(resized, built.id, 'V')).toBe(true);
    const afterDeletion = withoutSection(placed, planeId);
    expect(afterDeletion.circles).toEqual([]);
    expect(afterDeletion.points.map((point) => point.id)).toEqual(scene.points.map((point) => point.id));
  });
});

describe('live circular section boundary', () => {
  it('builds a diameter and the noncentral chord in the translated circle', () => {
    const { scene, id } = sectionFixture();
    const [section] = resolveSections(scene, resolveScene(scene), []);
    expect(section.geometry).toMatchObject({ kind: 'circle', center: v3int(0, 0, 3), radiusSq: parseExact('16') });
    expect(requireCircle(scene, id)).toMatchObject({ center: v3int(0, 0, 3), radiusSq: parseExact('16') });
    const state = { ...createInitialState(), scene };
    const built = reducer(state, { type: 'intersect-circle', id, a: 'P', b: 'Q', chord: true });
    expect(built.scene.circles).toEqual([]);
    expect(built.scene.sections).toEqual(scene.sections);
    expect(built.scene.segments).toHaveLength(1);
    const chord = built.scene.segments[0];
    const next = roundTrip(built.scene);
    const resolved = resolveScene(next);
    expect(radEq(vLenSq(vSub(resolved.byId.get(chord.a)!.position!, resolved.byId.get(chord.b)!.position!)), parseExact('64'))).toBe(true);
    expect(solverFrameView(next).excluded.has(chord.a)).toBe(true);
    expect(reducer(built, { type: 'undo' }).scene).toEqual(scene);

    const offset = constructCircleIntersections(scene, id, 'R', 'S', true);
    if (!offset.ok) throw new Error(offset.reason);
    const [a, b] = offset.pointIds;
    const positions = resolveScene(offset.scene);
    expect(radEq(vLenSq(vSub(positions.byId.get(a)!.position!, positions.byId.get(b)!.position!)), parseExact('28'))).toBe(true);
    const tangent = constructCircleIntersections(scene, id, 'T', 'U');
    if (!tangent.ok) throw new Error(tangent.reason);
    expect(tangent.pointIds).toHaveLength(1);
    expect(resolveScene(tangent.scene).byId.get(tangent.pointIds[0])?.position).toEqual(v3int(0, 4, 3));
    expect(constructCircleIntersections(scene, id, 'T', 'U', true)).toMatchObject({
      ok: false,
      reason: 'Для хорды нужны две разные точки пересечения',
    });
  });

  it('updates dependent geometry with the disk and cascades removal from both section and sphere', () => {
    const { scene, id, body } = sectionFixture();
    const chord = constructCircleIntersections(scene, id, 'P', 'Q', true);
    if (!chord.ok) throw new Error(chord.reason);
    const shifted = updateSection(chord.scene, id, { shift: '1/2' });
    expect(resolveSections(shifted, resolveScene(shifted), [])[0].contact).not.toBeNull();
    for (const point of chord.pointIds) expect(resolveScene(shifted).byId.get(point)?.position).toBeNull();
    expect(questionScene(shifted)).not.toBe(questionScene(chord.scene));
    expect(questionShape(shifted)).toBe(questionShape(chord.scene));
    const rebuilt = rebuildFromTemplate(chord.scene, 'sphere', { r: '5' }, { keepWork: true });
    if (!rebuilt.ok) throw new Error(rebuilt.error);
    expect(rebuilt.rebuilt.scene.sections).toEqual(chord.scene.sections);
    for (const point of chord.pointIds) expect(pointBelongsToCircle(rebuilt.rebuilt.scene, id, point)).toBe(true);

    for (const removed of [withoutSection(chord.scene, id), withoutBody(chord.scene, body), withoutPoint(chord.scene, 'L')]) {
      expect(removed.segments).toEqual([]);
      expect(removed.sections).toEqual([]);
      for (const point of chord.pointIds) expect(removed.points.find((candidate) => candidate.id === point)).toBeUndefined();
    }
    const state = { ...createInitialState(), scene: chord.scene };
    const remove = objectActions({ state, faces: [] }, { kind: 'section', id }).find((action) => action.id === 'remove-section');
    expect(remove?.confirm?.consequence).toContain('отрез');
  });

  it('keeps question reachability through the section and through the body radius', () => {
    let scene = withCoordinates(emptyScene(), [
      ['O', 0, 0, 0],
      ['W', 5, 0, 0],
    ]);
    scene = withBody(scene, { kind: 'sphere', center: 'O', radius: { kind: 'to-point', from: 'O', to: 'W' } });
    const fixture = sectionFixture(scene);
    const chord = constructCircleIntersections(fixture.scene, fixture.id, 'P', 'Q', true);
    if (!chord.ok) throw new Error(chord.reason);
    const checkpoint = { ...emptyScene(), points: chord.scene.points.filter((point) => point.id === chord.pointIds[0]) };
    const state = { ...createInitialState(), scene: chord.scene };
    const excluded = excludedLessonAdditions(chord.scene, checkpoint, state.taskKind, state.slots, state.statement);
    expect(excluded.sections.has(fixture.id)).toBe(false);
    expect(excluded.bodies.has(fixture.body)).toBe(false);
    for (const point of ['K', 'L', 'M', 'O', 'W', 'P', 'Q']) expect(excluded.points.has(point)).toBe(false);
    const removed = withoutPoint(chord.scene, 'W');
    expect(removed.bodies).toEqual([]);
    expect(removed.sections).toEqual([]);
    expect(removed.segments).toEqual([]);
  });

  it('refuses a circular section that depends on a point of its own boundary', () => {
    const { scene, id } = sectionFixture();
    const cyclic = updatePoint(scene, 'L', { def: { kind: 'on-circle', circleId: id, chart: 'positive', u: '0' } });
    expect(resolveScene(cyclic).byId.get('L')).toMatchObject({ position: null, error: expect.any(String) });
    const document = toDocumentState({ ...createInitialState(), scene: cyclic });
    expect(parseDocument(JSON.parse(JSON.stringify(document)))).toMatchObject({
      ok: false,
      errors: [expect.objectContaining({ message: 'Окружность и её опорные построения ссылаются друг на друга по кругу' })],
    });
    expect(resolveSections(cyclic, resolveScene(cyclic), [])[0].geometry).toBeNull();
    const rebuilt = rebuildFromTemplate(cyclic, 'sphere', { r: '6' }, { keepWork: true });
    if (!rebuilt.ok) throw new Error(rebuilt.error);
    expect(rebuilt.rebuilt.scene.sections).toEqual([]);
    expect(rebuilt.rebuilt.scene.points.find((point) => point.id === 'L')).toBeUndefined();
  });
});
