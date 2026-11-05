import { describe, expect, it } from 'vitest';
import { createInitialState } from '../app/store';
import { radEq, radToNumber } from '../math/rad';
import { parseExact } from '../math/parse';
import { v3, vEq } from '../math/vec3';
import { run } from '../test/storeHarness';
import { computeFigure, topologyEdgeKeys } from './figure';
import { resolveScene } from './resolveScene';
import { edgeName, faceName, faceRefsForDisplay, pointName, storedPointName } from './sceneNames';
import { addPoint, allocateId, isSceneEmpty, idFromName, segmentId, withSegment, withoutBody, withoutPoint } from './sceneObjects';
import { sceneFromTemplate } from './sceneTemplate';
import { describeBody, describeDefinition } from './sceneWording';
import { addSketchPoint } from './sketch';
import type { Scene } from './types';
import { facesOf } from '../test/scenes';
import { cubeScene, templateScene } from '../test/scenes';

/** A cube with edge 2: vertices A…H, faces derived from the coordinates. */
function edgesOf(scene: Scene): Set<string> {
  return topologyEdgeKeys(facesOf(scene));
}

/** The vertices of the figure's first face in traversal order. */
function faceIds(scene: Scene): string[] {
  const faces = facesOf(scene);
  if (faces.length === 0) throw new Error('the cube must have faces');
  return faces[0].ids;
}

describe('point on a face', () => {
  it('uses one face name for every rotation and traversal direction', () => {
    const scene = cubeScene('2');
    const face = facesOf(scene).find(
      (candidate) =>
        candidate.ids
          .map((id) => scene.points.find((point) => point.id === id)?.name)
          .sort()
          .join('') === 'ABCD',
    );
    if (!face) throw new Error('the cube must have face ABCD');
    const canonical = faceRefsForDisplay(scene, face.ids);
    const rotated = [...face.ids.slice(2), ...face.ids.slice(0, 2)];
    const reversed = [...face.ids].reverse();

    expect(canonical.map((id) => scene.points.find((point) => point.id === id)?.name).join('')).toBe('ABCD');
    expect(faceRefsForDisplay(scene, rotated)).toEqual(canonical);
    expect(faceRefsForDisplay(scene, reversed)).toEqual(canonical);
  });

  it('re-expresses face-point fractions in the canonical display traversal', () => {
    const scene = cubeScene('2');
    const face = facesOf(scene).find(
      (candidate) =>
        candidate.ids
          .map((id) => scene.points.find((point) => point.id === id)?.name)
          .sort()
          .join('') === 'ABCD',
    );
    if (!face) throw new Error('the cube must have face ABCD');
    const [a, b, c, d] = faceRefsForDisplay(scene, face.ids);
    const text = describeDefinition(scene, edgesOf(scene), {
      kind: 'on-face',
      refs: [a, d, c, b],
      u: '1/4',
      v: '1/2',
    });

    expect(text).toBe('на грани ABCD: 1/2 по AB, 1/4 по AD');
  });

  it('decomposes along the two edges of the first corner', () => {
    const base = cubeScene('2');
    const face = faceIds(base);
    const { scene, id } = addPoint(base, {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-face', refs: face, u: '1/4', v: '1/2' },
    });

    const resolved = resolveScene(scene);
    expect(resolved.errors).toEqual([]);

    const corner = resolved.byId.get(face[0])?.position;
    const along = resolved.byId.get(face[1])?.position;
    const across = resolved.byId.get(face[face.length - 1])?.position;
    const point = resolved.byId.get(id)?.position;
    if (!corner || !along || !across || !point) throw new Error('the points were not computed');

    for (const axis of ['x', 'y', 'z'] as const) {
      const expected =
        radToNumber(corner[axis]) +
        0.25 * (radToNumber(along[axis]) - radToNumber(corner[axis])) +
        0.5 * (radToNumber(across[axis]) - radToNumber(corner[axis]));
      expect(radToNumber(point[axis])).toBeCloseTo(expected, 12);
    }
  });

  it('stays exact: the face center comes out exactly from quarters', () => {
    const base = cubeScene('2');
    const face = faceIds(base);
    const { scene, id } = addPoint(base, {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-face', refs: face, u: '1/2', v: '1/2' },
    });
    const { scene: withCentre, id: centreId } = addPoint(scene, {
      name: 'N',
      role: 'aux',
      def: { kind: 'face-center', refs: face, definition: 'parallelogram-diagonals' },
    });

    const resolved = resolveScene(withCentre);
    const a = resolved.byId.get(id)?.position;
    const b = resolved.byId.get(centreId)?.position;
    if (!a || !b) throw new Error('the points were not computed');
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(radToNumber(a[axis])).toBeCloseTo(radToNumber(b[axis]), 12);
    }
  });

  it('resolves the centres of both circles of a square face', () => {
    // On a square all three centres coincide, so the check is that they are computed
    // at all and land where the centre of the face is.
    const base = cubeScene('2');
    const face = faceIds(base);
    const { scene, id: inId } = addPoint(base, {
      name: 'M',
      role: 'aux',
      def: { kind: 'face-incenter', refs: face },
    });
    const { scene: both, id: outId } = addPoint(scene, {
      name: 'N',
      role: 'aux',
      def: { kind: 'face-circumcenter', refs: face },
    });

    const resolved = resolveScene(both);
    expect(resolved.errors).toHaveLength(0);
    const inside = resolved.byId.get(inId)?.position;
    const around = resolved.byId.get(outId)?.position;
    if (!inside || !around) throw new Error('the points were not computed');
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(radToNumber(inside[axis])).toBeCloseTo(radToNumber(around[axis]), 12);
    }
    expect(describeDefinition(both, new Set(), both.points[both.points.length - 1].def)).toContain('центр описанной окружности грани');
  });

  it('says which circle a face does not have', () => {
    // A face of a 2×2×4 box is a rectangle: it has a circumcircle and no incircle.
    const built = sceneFromTemplate('box', { a: '2', b: '2', c: '4' });
    if (!built.ok) throw new Error(built.error);
    const side = facesOf(built.scene).find((face) => {
      const heights = face.ids.map((id) => radToNumber(resolveScene(built.scene).byId.get(id)?.position?.z ?? { terms: [] }));
      return Math.max(...heights) !== Math.min(...heights);
    });
    if (!side) throw new Error('the box must have a lateral face');

    const { scene } = addPoint(built.scene, {
      name: 'M',
      role: 'aux',
      def: { kind: 'face-incenter', refs: side.ids },
    });
    const resolved = resolveScene(scene);
    expect(resolved.errors).toHaveLength(1);
    expect(resolved.errors[0].message).toContain('Вписанная окружность не построена');
  });

  it('complains when the face has fewer than three vertices', () => {
    const base = cubeScene('2');
    const { scene } = addPoint(base, {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-face', refs: faceIds(base).slice(0, 2), u: '0', v: '0' },
    });
    const resolved = resolveScene(scene);
    expect(resolved.errors).toHaveLength(1);
    expect(resolved.errors[0].message).toContain('три вершины');
  });

  it('disappears together with a vertex of the face', () => {
    const base = cubeScene('2');
    const face = faceIds(base);
    const { scene, id } = addPoint(base, {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-face', refs: face, u: '1/4', v: '1/4' },
    });
    const trimmed = withoutPoint(scene, face[2]);
    expect(trimmed.points.find((p) => p.id === id)).toBeUndefined();
  });

  it('is described in Russian', () => {
    const base = cubeScene('2');
    const face = faceIds(base);
    const text = describeDefinition(base, edgesOf(base), { kind: 'on-face', refs: face, u: '1/4', v: '1/2' });
    expect(text).toBe('на грани ABCD: 1/4 по AB, 1/2 по AD');
  });

  it('a point of a solid names itself for what it is', () => {
    const scene = sceneFromTemplate('cylinder', { r: '2', h: '5' });
    if (!scene.ok) throw new Error(scene.error);
    const body = scene.scene.bodies[0];
    const describe = (def: Parameters<typeof describeDefinition>[2]) => describeDefinition(scene.scene, new Set(), def);

    // u² + v² = 1 is the base circle, not "somewhere in the base".
    expect(describe({ kind: 'on-body', bodyId: body.id, surface: 'base', u: '1', v: '0' })).toContain('на окружности нижнего основания');
    expect(describe({ kind: 'on-body', bodyId: body.id, surface: 'base', u: '1/2', v: '0' })).toContain('на нижнем основании');
    expect(describe({ kind: 'on-body', bodyId: body.id, surface: 'base', u: '-1', v: '0' })).toContain('на окружности нижнего основания');
  });

  it('a sphere pole is called a pole, not a point on the sphere', () => {
    const scene = sceneFromTemplate('sphere', { r: '3' });
    if (!scene.ok) throw new Error(scene.error);
    const body = scene.scene.bodies[0];
    const describe = (chart: 'positive' | 'negative') =>
      describeDefinition(scene.scene, new Set(), {
        kind: 'on-body',
        bodyId: body.id,
        surface: 'sphere',
        chart,
        u: '0',
        v: '0',
      });
    expect(describe('positive')).toContain('верхняя точка');
    expect(describe('negative')).toContain('нижняя точка');
    // Not a pole — an ordinary point of the sphere.
    expect(
      describeDefinition(scene.scene, new Set(), {
        kind: 'on-body',
        bodyId: body.id,
        surface: 'sphere',
        chart: 'positive',
        u: '1/2',
        v: '0',
      }),
    ).toContain('на сфере');
  });

  it('names sphere latitude and states longitude against the coordinate frame', () => {
    const scene = sceneFromTemplate('sphere', { r: '3' });
    if (!scene.ok) throw new Error(scene.error);
    const bodyId = scene.scene.bodies[0].id;
    const describe = (latitude: string, longitude: string) =>
      describeDefinition(scene.scene, new Set(), { kind: 'sphere-angle', bodyId, latitude, longitude });

    // Latitude is verifiable against the drawn equator and poles, so it is always named.
    expect(describe('90', '0')).toContain('верхняя точка');
    expect(describe('-90', '0')).toContain('нижняя точка');
    expect(describe('0', '30')).toContain('на экваторе');
    expect(describe('45', '30')).toContain('на широте 45°');
    // No meridian is distinguished (D-083). Longitude is measured from Ox, with the four
    // cardinal longitudes named by the coordinate plane containing the point.
    expect(describe('45', '30')).toContain('долгота 30° от оси Ox');
    expect(describe('45', '0')).toContain('в плоскости Ozx');
    expect(describe('45', '270')).toContain('в плоскости Oyz');
  });

  it('names a lateral point by its angle and generatrix ratio', () => {
    const scene = sceneFromTemplate('cone', { r: '2', h: '6' });
    if (!scene.ok) throw new Error(scene.error);
    const bodyId = scene.scene.bodies[0].id;
    const text = describeDefinition(scene.scene, new Set(), {
      kind: 'side-angle',
      bodyId,
      angle: '30',
      t: '1/3',
    });
    expect(text).toContain('на боковой поверхности');
    expect(text).toContain('угол 30°');
    expect(text).toContain('1 : 2 по образующей');
  });

  it('a point on an edge is described by a ratio and says from which endpoint', () => {
    const base = cubeScene('2');
    const [a, b] = base.points;
    const text = describeDefinition(base, edgesOf(base), { kind: 'ratio', a: a.id, b: b.id, m: '1', n: '3' });
    expect(text).toBe(`на ребре ${a.name}${b.name}, 1 : 3 от ${a.name}`);
  });
});

describe('faces after editing the figure', () => {
  it('removing a vertex leaves a whole figure, not a stump of a cube', () => {
    const base = cubeScene('2');
    expect(facesOf(base)).toHaveLength(6);

    const trimmed = withoutPoint(base, base.points[0].id);
    const geometry = computeFigure(trimmed, resolveScene(trimmed));
    // Seven cube vertices without a corner make a prism with a cut-off corner: five faces from the cube
    // and a triangle where the cut was.
    expect(geometry.analysis.status).toBe('valid');
    expect(geometry.faces).toHaveLength(7);
  });

  it('removing an auxiliary point does not touch the faces', () => {
    const base = cubeScene('2');
    const { scene, id } = addPoint(base, {
      name: 'M',
      role: 'aux',
      def: { kind: 'midpoint', a: base.points[0].id, b: base.points[1].id },
    });
    const trimmed = withoutPoint(scene, id);
    expect(facesOf(trimmed).map((face) => face.ids)).toEqual(facesOf(base).map((face) => face.ids));
  });
});

describe('point identifiers', () => {
  it('are derived from the name and readable in the document', () => {
    const built = sceneFromTemplate('cube', { a: '4' });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.scene.points.map((point) => point.id)).toEqual(['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1']);
  });

  /**
   * The former session-wide counter issued `p1`, `p2`, … and knew nothing about the open
   * document: after loading a scene with more points than it had handed out,
   * the next point received an id already taken — and everything that referred to it shifted.
   */
  it('do not collide with the identifiers of the open document', () => {
    const built = sceneFromTemplate('cube', { a: '4' });
    if (!built.ok) return;
    let scene = built.scene;
    for (let index = 0; index < 12; index += 1) {
      scene = addPoint(scene, { name: `M${index}`, role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } }).scene;
    }
    const ids = scene.points.map((point) => point.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('a taken name gets a suffix and invalid characters are dropped', () => {
    expect(allocateId('A', new Set(['A']))).toBe('A_2');
    expect(allocateId('A', new Set(['A', 'A_2']))).toBe('A_3');
    // The vertical bar separates the endpoints in an edge key — it has no place in an id.
    expect(idFromName('A|B')).toBe('AB');
    expect(idFromName('   ')).toBe('p');
  });

  it('a segment id does not depend on the order of its endpoints', () => {
    const built = sceneFromTemplate('cube', { a: '4' });
    if (!built.ok) return;
    const scene = withSegment(built.scene, edgesOf(built.scene), 'C1', 'A');
    expect(scene.segments[0].id).toBe(segmentId('A', 'C1'));
    expect(segmentId('A', 'C1')).toBe(segmentId('C1', 'A'));
  });
});

describe('projections, symmetry and a point of the base circle', () => {
  /** A cube with edge 2 and a free point above it. */
  function cubeWithPoint(x: string, y: string, z: string) {
    const base = cubeScene('2');
    const added = addPoint(base, { name: 'P', role: 'aux', def: { kind: 'coords', x, y, z } });
    return { scene: added.scene, id: added.id };
  }

  const positionOf = (scene: Scene, id: string) => {
    const at = resolveScene(scene).byId.get(id);
    if (!at?.position) throw new Error(at?.error ?? 'the point was not computed');
    return [at.position.x, at.position.y, at.position.z].map(radToNumber);
  };

  /** The cube face in the plane z = 0 — projection and symmetry are checked against it. */
  function bottomFace(scene: Scene): string[] {
    const face = facesOf(scene).find((candidate) => candidate.positions.every((at) => radToNumber(at.z) === 0));
    if (!face) throw new Error('the cube has a face z = 0');
    return face.ids;
  }

  it('the projection of a point onto a face plane is the foot of the perpendicular', () => {
    const { scene, id } = cubeWithPoint('1/2', '3/2', '5');
    const refs = bottomFace(scene);
    const added = addPoint(scene, { name: 'H', role: 'aux', def: { kind: 'foot-plane', point: id, refs } });
    expect(positionOf(added.scene, added.id)).toEqual([0.5, 1.5, 0]);
    expect(describeDefinition(added.scene, new Set(), added.scene.points.at(-1)!.def)).toMatch(/^проекция P на плоскость [A-Z0-9]+$/);
  });

  it('reflection in a plane takes the point as far beyond it', () => {
    const { scene, id } = cubeWithPoint('1/2', '3/2', '5');
    const refs = bottomFace(scene);
    const added = addPoint(scene, { name: 'P1', role: 'aux', def: { kind: 'reflect-plane', point: id, refs } });
    expect(positionOf(added.scene, added.id)).toEqual([0.5, 1.5, -5]);
  });

  it('the projection of a point onto a line is the foot of the perpendicular to it', () => {
    const { scene, id } = cubeWithPoint('1', '1', '3');
    const [a, b] = scene.points.filter((point) => point.role === 'vertex').slice(0, 2);
    const added = addPoint(scene, { name: 'H', role: 'aux', def: { kind: 'foot-line', point: id, a: a.id, b: b.id } });
    const foot = positionOf(added.scene, added.id);
    const from = positionOf(added.scene, a.id);
    const to = positionOf(added.scene, b.id);
    // The foot lies on the line AB, and the perpendicular to it really is perpendicular.
    const along = to.map((value, axis) => value - from[axis]);
    const leg = foot.map((value, axis) => value - positionOf(added.scene, id)[axis]);
    expect(along.reduce((sum, value, axis) => sum + value * leg[axis], 0)).toBeCloseTo(0, 12);
  });

  it('reflection in a point gives the diametrically opposite one', () => {
    const { scene, id } = cubeWithPoint('0', '0', '3');
    const center = addPoint(scene, { name: 'O', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '1' } });
    const added = addPoint(center.scene, {
      name: 'P1',
      role: 'aux',
      def: { kind: 'reflect-point', point: id, center: center.id },
    });
    expect(positionOf(added.scene, added.id)).toEqual([0, 0, -1]);
    expect(describeDefinition(added.scene, new Set(), added.scene.points.at(-1)!.def)).toBe('симметрична P относительно O');
  });

  it('a point of the base circle: the angle is a multiple of 15°, otherwise the platform refuses', () => {
    const scene = templateScene('cylinder', { r: '2', h: '5' });
    const bodyId = scene.bodies[0].id;

    const zero = addPoint(scene, { name: 'K', role: 'aux', def: { kind: 'rim-angle', bodyId, cap: 'base', angle: '0' } });
    const half = addPoint(zero.scene, { name: 'L', role: 'aux', def: { kind: 'rim-angle', bodyId, cap: 'base', angle: '180' } });
    const at = positionOf(half.scene, zero.id);
    const opposite = positionOf(half.scene, half.id);
    // Both points lie on the circle of radius 2 in the base plane and are diametrically opposite.
    expect(Math.hypot(at[0], at[1])).toBeCloseTo(2, 12);
    expect(at[2]).toBe(0);
    expect(opposite.map((value, axis) => value + at[axis])).toEqual([0, 0, 0]);

    const top = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'rim-angle', bodyId, cap: 'top', angle: '90' } });
    expect(positionOf(top.scene, top.id)[2]).toBe(5);

    // 20° has no exact cosine expression — the platform says so rather than approximating.
    const rough = addPoint(scene, { name: 'N', role: 'aux', def: { kind: 'rim-angle', bodyId, cap: 'base', angle: '20' } });
    expect(resolveScene(rough.scene).byId.get(rough.id)?.error).toMatch(/поддерживаются углы, кратные 15/);
  });

  it('removes every surface definition with its supporting solid', () => {
    const built = sceneFromTemplate('cylinder', { r: '2', h: '5' });
    if (!built.ok) throw new Error(built.error);
    const bodyId = built.scene.bodies[0].id;
    const base = built.scene.bodies[0].kind === 'cylinder' ? built.scene.bodies[0].base : '';
    const withPoints = [
      { name: 'K', def: { kind: 'rim-angle' as const, bodyId, cap: 'base' as const, angle: '0' } },
      { name: 'L', def: { kind: 'side-angle' as const, bodyId, angle: '30', t: '1/3' } },
      { name: 'M', def: { kind: 'on-body' as const, bodyId, surface: 'base' as const, u: '0', v: '0' } },
    ].reduce((scene, point) => addPoint(scene, { ...point, role: 'aux' as const }).scene, built.scene);

    const direct = withoutBody(withPoints, bodyId);
    expect(direct.bodies).toHaveLength(0);
    expect(direct.points.some((point) => ['K', 'L', 'M'].includes(point.name))).toBe(false);

    // Removing a body anchor reaches the same central cascade through `withoutPoint`.
    const after = withoutPoint(withPoints, base);
    expect(after.bodies).toHaveLength(0);
    expect(after.points.some((point) => ['K', 'L', 'M'].includes(point.name))).toBe(false);

    const sphere = sceneFromTemplate('sphere', { r: '3' });
    if (!sphere.ok) throw new Error(sphere.error);
    const sphereBody = sphere.scene.bodies[0];
    const withSpherePoint = addPoint(sphere.scene, {
      name: 'P',
      role: 'aux',
      def: { kind: 'sphere-angle', bodyId: sphereBody.id, latitude: '45', longitude: '30' },
    }).scene;
    expect(withoutBody(withSpherePoint, sphereBody.id).points.some((point) => point.name === 'P')).toBe(false);
    const center = sphereBody.kind === 'sphere' ? sphereBody.center : '';
    expect(withoutPoint(withSpherePoint, center).points.some((point) => point.name === 'P')).toBe(false);
  });

  it('a sphere has no base circle, and the platform says so', () => {
    const built = sceneFromTemplate('sphere', { r: '3' });
    if (!built.ok) throw new Error(built.error);
    const bodyId = built.scene.bodies[0].id;
    const added = addPoint(built.scene, {
      name: 'K',
      role: 'aux',
      def: { kind: 'rim-angle', bodyId, cap: 'base', angle: '0' },
    });
    expect(resolveScene(added.scene).byId.get(added.id)?.error).toBe('У шара нет основания');
  });
});

describe('the name shown to a person', () => {
  it('writes the index as a subscript while leaving the document as is', () => {
    const scene = cubeScene('2');
    expect(pointName(scene, 'A1')).toBe('A₁');
    expect(storedPointName(scene, 'A1')).toBe('A1');
    expect(scene.points.map((point) => point.id)).toContain('A1');
    expect(scene.points.every((point) => /^[A-Za-z0-9]*$/.test(point.name))).toBe(true);
  });

  it('writes an edge, a face and a point definition alike', () => {
    const scene = cubeScene('2');
    expect(edgeName(scene, 'A', 'A1')).toBe('AA₁');
    expect(faceName(scene, ['A', 'A1', 'B1', 'B'])).toBe('AA₁B₁B');
    const withMid = addPoint(scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C1' } });
    expect(describeDefinition(withMid.scene, edgesOf(withMid.scene), withMid.scene.points.at(-1)!.def)).toBe('середина AC₁');
  });

  it('the face traversal is chosen by the name in the document, not by its glyphs', () => {
    // Subscript characters are sorted by the collator under its own rules; if the traversal depended
    // on them, «Грань AA₁B₁B» would have to be looked up in the catalogue under another name.
    const scene = cubeScene('2');
    expect(faceRefsForDisplay(scene, ['B', 'B1', 'A1', 'A'])).toEqual(['A', 'A1', 'B1', 'B']);
  });

  it('carries the index through to the description of a round solid', () => {
    const built = sceneFromTemplate('cylinder', { r: '2', h: '5' });
    if (!built.ok) return;
    const body = built.scene.bodies[0];
    expect(describeBody(built.scene, body)).toContain('O₁');
  });
});

/** A document without a figure — the very «Пустая сцена» (empty scene) of the template list. */
describe('isSceneEmpty', () => {
  it('is true only when there is nothing the 3D stage could show', () => {
    const empty = templateScene('empty');
    expect(isSceneEmpty(empty)).toBe(true);
    expect(isSceneEmpty(cubeScene('2'))).toBe(false);

    // One hand-built vertex is already a figure, next to which there is something to place.
    const withOne = addPoint(empty, { name: 'A', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } });
    expect(isSceneEmpty(withOne.scene)).toBe(false);
  });

  it('does not confuse a drawn sketch with a figure — they are counted apart', () => {
    const empty = templateScene('empty');
    const drawn = addSketchPoint(empty.sketch, 1, 2);
    expect(isSceneEmpty({ ...empty, sketch: drawn.sketch })).toBe(true);
  });
});

describe('the centres of the spheres of a polyhedron and of a cone', () => {
  const vertexIds = (scene: Scene) => scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
  const center = (x: string, y: string, z: string) => v3(parseExact(x), parseExact(y), parseExact(z));

  it('stands at the centre of a cube and follows its resize', () => {
    const cube = cubeScene('4');
    const added = addPoint(cube, {
      name: 'M',
      role: 'aux',
      def: { kind: 'polyhedron-sphere-center', sphere: 'inscribed', refs: vertexIds(cube) },
    });
    const at = resolveScene(added.scene).byId.get(added.id)?.position;
    expect(at && vEq(at, center('2', '2', '2'))).toBe(true);

    const state = { ...createInitialState(), scene: added.scene };
    const resized = run(state, { type: 'set-template-param', key: 'a', value: '6' });
    const moved = resolveScene(resized.scene).byId.get(added.id)?.position;
    expect(moved && vEq(moved, center('3', '3', '3'))).toBe(true);
  });

  it('carries the sentence "does not exist" when the polyhedron has no insphere', () => {
    const box = templateScene('box', { a: '2', b: '3', c: '4' });
    const added = addPoint(box, {
      name: 'M',
      role: 'aux',
      def: { kind: 'polyhedron-sphere-center', sphere: 'inscribed', refs: vertexIds(box) },
    });
    const point = resolveScene(added.scene).byId.get(added.id);
    expect(point?.position).toBeNull();
    expect(point?.error).toBe('В этот многогранник нельзя вписать шар: нет точки, равноудалённой от плоскостей всех граней.');
  });

  it('finds the centre of the sphere inscribed in a cone', () => {
    const cone = templateScene('cone', { r: '3', h: '4' });
    const body = cone.bodies[0];
    const added = addPoint(cone, { name: 'M', role: 'aux', def: { kind: 'cone-sphere-center', sphere: 'inscribed', bodyId: body.id } });
    const at = resolveScene(added.scene).byId.get(added.id)?.position;
    expect(at && vEq(at, center('0', '0', '3/2'))).toBe(true);
    expect(at && radEq(at.z, parseExact('3/2'))).toBe(true);
  });

  it('refuses a body that is not a cone', () => {
    const cylinder = templateScene('cylinder', { r: '2', h: '4' });
    const added = addPoint(cylinder, {
      name: 'M',
      role: 'aux',
      def: { kind: 'cone-sphere-center', sphere: 'inscribed', bodyId: cylinder.bodies[0].id },
    });
    const point = resolveScene(added.scene).byId.get(added.id);
    expect(point?.position).toBeNull();
    expect(point?.error).toBe('Центр такого шара строится только для конуса');
  });

  it('names its host in the description', () => {
    const cube = cubeScene('4');
    const refs = vertexIds(cube);
    const edges = new Set<string>();
    expect(describeDefinition(cube, edges, { kind: 'polyhedron-sphere-center', sphere: 'inscribed', refs })).toBe(
      'центр шара, вписанного в куб ABCDA₁B₁C₁D₁',
    );
    expect(describeDefinition(cube, edges, { kind: 'polyhedron-sphere-center', sphere: 'circumscribed', refs })).toBe(
      'центр шара, описанного около куба ABCDA₁B₁C₁D₁',
    );
  });
});
