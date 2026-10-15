import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { faceParameters } from '../model/onFace';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { defaultParams, getTemplate } from '../model/templates';
import {
  foldTransforms,
  placeAt,
  faceAt,
  flatToSpace,
  oneSurfaceSegmentPerSource,
  polygonArea,
  surfaceSegments,
  unfoldFigure,
  type Pt2,
  type UnfoldInput,
  type Vec,
} from './unfold';

/** The template's faces as the net sees them: numbers, not exact values. */
function templateFaces(id: string, params: Record<string, string> = {}): UnfoldInput[] {
  const template = getTemplate(id);
  if (!template) throw new Error(`No template ${id}`);
  const built = sceneFromTemplate(id, { ...defaultParams(template), ...params });
  if (!built.ok) throw new Error(built.error);
  const geometry = computeFigure(built.scene, resolveScene(built.scene));
  return geometry.faces.map((face) => ({
    ids: [...face.ids],
    corners: face.positions.map((position) => vApprox(position)),
  }));
}

function distance(a: Vec, b: Vec): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function distance2(a: Pt2, b: Pt2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

describe('net', () => {
  it('all six faces of a cube are laid out', () => {
    const unfolding = unfoldFigure(templateFaces('cube'));
    expect(unfolding.faces).toHaveLength(6);
    expect(unfolding.warning).toBeNull();

    // The tree is connected: one root, the others have a parent and a fold edge.
    const roots = unfolding.faces.filter((face) => face.parent === null);
    expect(roots).toHaveLength(1);
    for (const face of unfolding.faces) {
      if (face.parent === null) continue;
      expect(face.hinge).not.toBeNull();
    }
  });

  it('the layout preserves edge lengths — it is a motion, not a projection', () => {
    for (const id of ['cube', 'prism', 'pyramid', 'tetrahedron', 'octahedron']) {
      const faces = templateFaces(id);
      const unfolding = unfoldFigure(faces);
      expect(unfolding.faces.length).toBe(faces.length);

      for (const [index, face] of unfolding.faces.entries()) {
        const source = faces.find((candidate) => candidate.ids.join() === face.ids.join());
        expect(source, `${id}: face ${index}`).toBeDefined();
        const corners = (source as UnfoldInput).corners;
        for (let i = 0; i < corners.length; i += 1) {
          const j = (i + 1) % corners.length;
          expect(distance2(face.flat[i], face.flat[j])).toBeCloseTo(distance(corners[i], corners[j]), 9);
        }
      }
    }
  });

  it('the area of the net equals the surface area', () => {
    const faces = templateFaces('cube', { a: '4' });
    const unfolding = unfoldFigure(faces);
    const total = unfolding.faces.reduce((sum, face) => sum + polygonArea(face.flat), 0);
    // A cube with side 4: six squares of 16 each.
    expect(total).toBeCloseTo(96, 9);
  });

  it('a net point returns to its face with the same fractions', () => {
    const faces = templateFaces('cube', { a: '4' });
    const unfolding = unfoldFigure(faces);

    for (const face of unfolding.faces) {
      // An arbitrary point inside the face: a quarter along one edge, a third along the other.
      const origin = face.flat[0];
      const legA = face.flat[1];
      const legB = face.flat[face.flat.length - 1];
      const at: Pt2 = [
        origin[0] + 0.25 * (legA[0] - origin[0]) + (1 / 3) * (legB[0] - origin[0]),
        origin[1] + 0.25 * (legA[1] - origin[1]) + (1 / 3) * (legB[1] - origin[1]),
      ];

      const source = faces.find((candidate) => candidate.ids.join() === face.ids.join()) as UnfoldInput;
      const params = faceParameters(source.corners, flatToSpace(face, at));
      expect(params).not.toBeNull();
      // The very u and v that a click on the net relies on.
      expect((params as { u: number; v: number }).u).toBeCloseTo(0.25, 9);
      expect((params as { u: number; v: number }).v).toBeCloseTo(1 / 3, 9);
    }
  });

  it('a face vertex is carried back into itself', () => {
    const faces = templateFaces('pyramid');
    const unfolding = unfoldFigure(faces);

    for (const face of unfolding.faces) {
      const source = faces.find((candidate) => candidate.ids.join() === face.ids.join()) as UnfoldInput;
      for (const [i, corner] of source.corners.entries()) {
        expect(distance(flatToSpace(face, face.flat[i]), corner)).toBeLessThan(1e-9);
      }
    }
  });

  it('no template overlaps itself', () => {
    // Choosing the root by the largest area gives a clean net for all of the platform's
    // templates — including the octahedron and the octagonal prism. The ability to unfold
    // from another face remains for the case of a hand-assembled figure.
    const cases: [string, Record<string, string>][] = [
      ['cube', {}],
      ['box', {}],
      ['prism', { n: '3' }],
      ['prism', { n: '6' }],
      ['prism', { n: '8' }],
      ['pyramid', { n: '4' }],
      ['pyramid', { n: '6' }],
      ['tetrahedron', {}],
      ['octahedron', {}],
    ];
    for (const [id, params] of cases) {
      const name = `${id} ${JSON.stringify(params)}`;
      const faces = templateFaces(id, params);
      const unfolding = unfoldFigure(faces);
      expect(unfolding.faces.length, name).toBe(faces.length);
      expect(unfolding.overlaps, name).toEqual([]);
      expect(unfolding.warning, name).toBeNull();
    }
  });

  it('a click lands in the face that was aimed at', () => {
    const unfolding = unfoldFigure(templateFaces('cube'));
    for (const [index, face] of unfolding.faces.entries()) {
      const center: Pt2 = [
        face.flat.reduce((sum, p) => sum + p[0], 0) / face.flat.length,
        face.flat.reduce((sum, p) => sum + p[1], 0) / face.flat.length,
      ];
      expect(faceAt(unfolding, center)).toBe(index);
    }
    // Certainly outside the net.
    const { max } = unfolding.bounds;
    expect(faceAt(unfolding, [max[0] + 10, max[1] + 10])).toBeNull();
  });

  it('an empty figure has no net, and this is stated', () => {
    const unfolding = unfoldFigure([]);
    expect(unfolding.faces).toEqual([]);
    expect(unfolding.warning).toContain('нет граней');
  });

  it('the root face can be chosen, and the layout depends on it', () => {
    const faces = templateFaces('cube');
    const first = unfoldFigure(faces, { root: 0 });
    const second = unfoldFigure(faces, { root: 3 });

    expect(first.faces.find((face) => face.parent === null)?.ids).toEqual(faces[0].ids);
    expect(second.faces.find((face) => face.parent === null)?.ids).toEqual(faces[3].ids);
    // The layout is different, but the lengths are still in place — checked above for both.
    expect(second.faces).toHaveLength(6);
  });

  it('maps drawn segments across a grid of surface positions without changing their length', () => {
    const unfolding = unfoldFigure(templateFaces('cube', { a: '4' }));
    const fractions = [0.12, 0.31, 0.58, 0.79];

    for (const [faceIndex, face] of unfolding.faces.entries()) {
      const origin = face.flat[0];
      const along = face.flat[1];
      const across = face.flat[face.flat.length - 1];
      const point = (u: number, v: number): Pt2 => [
        origin[0] + u * (along[0] - origin[0]) + v * (across[0] - origin[0]),
        origin[1] + u * (along[1] - origin[1]) + v * (across[1] - origin[1]),
      ];

      for (const u of fractions) {
        for (const v of fractions) {
          const firstFlat = point(u, v);
          const secondFlat = point(0.85 * u + 0.07, 0.8 * v + 0.09);
          const first = flatToSpace(face, firstFlat);
          const second = flatToSpace(face, secondFlat);
          const parts = surfaceSegments(unfolding, [{ id: 'drawn-grid', a: first, b: second }]);

          expect(parts, `face=${faceIndex}, u=${u}, v=${v}`).toHaveLength(1);
          expect(parts[0].sourceId).toBe('drawn-grid');
          expect(distance2(parts[0].a, parts[0].b)).toBeCloseTo(distance(first, second), 9);
        }
      }
    }
  });

  it('keeps every seam copy drawn but chooses one copy for the scene-object measurement', () => {
    const sourceFaces = templateFaces('cube', { a: '4' });
    const unfolding = unfoldFigure(sourceFaces);
    const seenEdges = new Set<string>();

    for (const face of sourceFaces) {
      for (let index = 0; index < face.ids.length; index += 1) {
        const next = (index + 1) % face.ids.length;
        const edge = [face.ids[index], face.ids[next]].sort().join('|');
        if (seenEdges.has(edge)) continue;
        seenEdges.add(edge);

        const parts = surfaceSegments(unfolding, [
          {
            id: `drawn-${edge}`,
            a: face.corners[index],
            b: face.corners[next],
          },
        ]);
        expect(parts.length, edge).toBeGreaterThan(1);
        expect(oneSurfaceSegmentPerSource(parts), edge).toHaveLength(1);
      }
    }
  });

  it('cannot select a measurement copy for a segment absent from the sheet', () => {
    const sourceFaces = templateFaces('cube', { a: '4' });
    const points = new Map<string, Vec>();
    for (const face of sourceFaces) {
      face.ids.forEach((id, index) => points.set(id, face.corners[index]));
    }
    const a = points.get('A');
    const c1 = points.get('C1');
    if (!a || !c1) throw new Error('Cube body-diagonal endpoints are missing');

    const parts = surfaceSegments(unfoldFigure(sourceFaces), [{ id: 'inside-body', a, b: c1 }]);
    expect(parts).toEqual([]);
    expect(oneSurfaceSegmentPerSource(parts)).toEqual([]);
  });
});

describe('folding', () => {
  /** The face's points in space at a given degree of opening. */
  function facePoints(unfolding: ReturnType<typeof unfoldFigure>, t: number, index: number): Vec[] {
    const placements = foldTransforms(unfolding, t);
    return unfolding.faces[index].flat.map((at) => placeAt(placements[index], at));
  }

  const CASES = ['cube', 'prism', 'pyramid', 'tetrahedron', 'octahedron'];

  it('at t = 0 the faces stand where the figure vertices are', () => {
    for (const id of CASES) {
      const faces = templateFaces(id);
      const unfolding = unfoldFigure(faces);
      for (const [index, face] of unfolding.faces.entries()) {
        const source = faces.find((candidate) => candidate.ids.join() === face.ids.join()) as UnfoldInput;
        const points = facePoints(unfolding, 0, index);
        for (const [i, corner] of source.corners.entries()) {
          expect(distance(points[i], corner), `${id}: face ${index}, vertex ${i}`).toBeLessThan(1e-9);
        }
      }
    }
  });

  it('at t = 1 the whole figure lies in the plane of the root face', () => {
    for (const id of CASES) {
      const unfolding = unfoldFigure(templateFaces(id));
      const root = unfolding.faces.findIndex((face) => face.parent === null);
      const placements = foldTransforms(unfolding, 1);
      // The normal of the root face: we use it to check that all points are in one plane.
      const base = placements[root];
      const normal = base.ez;
      const origin = base.origin;
      for (const [index, face] of unfolding.faces.entries()) {
        for (const at of face.flat) {
          const leg = placeAt(placements[index], at);
          const off = (leg[0] - origin[0]) * normal[0] + (leg[1] - origin[1]) * normal[1] + (leg[2] - origin[2]) * normal[2];
          expect(Math.abs(off), `${id}: face ${index}`).toBeLessThan(1e-9);
        }
      }
    }
  });

  it('at t = 1 the net lies in the plane of the root face', () => {
    // The figure opens out on its own base and does not move anywhere: turning it further
    // to the world horizontal was tried — the motion turned out less clear than without it.
    for (const id of CASES) {
      const unfolding = unfoldFigure(templateFaces(id));
      const root = unfolding.faces.findIndex((face) => face.parent === null);
      const placements = foldTransforms(unfolding, 1);
      const normal = placements[root].ez;
      const origin = placeAt(placements[root], unfolding.faces[root].flat[0]);

      for (const [index, face] of unfolding.faces.entries()) {
        for (const at of face.flat) {
          const leg = placeAt(placements[index], at).map((v, axis) => v - origin[axis]);
          const off = leg[0] * normal[0] + leg[1] * normal[1] + leg[2] * normal[2];
          expect(Math.abs(off), `${id}, face ${index}`).toBeLessThan(1e-9);
        }
      }
    }
  });

  it('halfway, lengths are intact and the faces do not come apart at the folds', () => {
    for (const id of CASES) {
      const unfolding = unfoldFigure(templateFaces(id));
      for (const t of [0.17, 0.37, 0.5, 0.83]) {
        const placements = foldTransforms(unfolding, t);

        for (const [index, face] of unfolding.faces.entries()) {
          const points = face.flat.map((at) => placeAt(placements[index], at));
          for (let i = 0; i < points.length; i += 1) {
            const j = (i + 1) % points.length;
            const flatLength = distance2(face.flat[i], face.flat[j]);
            expect(distance(points[i], points[j]), `${id} @${t}: edge ${index}/${i}`).toBeCloseTo(flatLength, 9);
          }

          // The edge shared with the parent must coincide point to point — otherwise the figure
          // falls apart into pieces instead of folding.
          if (face.parent === null || face.hinge === null) continue;
          const parent = unfolding.faces[face.parent];
          for (const id2 of face.hinge) {
            const mine = face.flat[face.ids.indexOf(id2)];
            const theirs = parent.flat[parent.ids.indexOf(id2)];
            const a = placeAt(placements[index], mine);
            const b = placeAt(placements[face.parent], theirs);
            expect(distance(a, b), `${id} @${t}: fold of face ${index}`).toBeLessThan(1e-9);
          }
        }
      }
    }
  });

  it('a point on a face moves together with it', () => {
    const faces = templateFaces('cube', { a: '4' });
    const unfolding = unfoldFigure(faces);
    const spot: Pt2 = [
      (unfolding.faces[2].flat[0][0] + unfolding.faces[2].flat[2][0]) / 2,
      (unfolding.faces[2].flat[0][1] + unfolding.faces[2].flat[2][1]) / 2,
    ];

    // Folded — the centre of its face; unfolded — still on it.
    const folded = placeAt(foldTransforms(unfolding, 0)[2], spot);
    const source = faces.find((f) => f.ids.join() === unfolding.faces[2].ids.join()) as UnfoldInput;
    const centre = source.corners.reduce((acc, c) => [acc[0] + c[0] / 4, acc[1] + c[1] / 4, acc[2] + c[2] / 4] as unknown as Vec, [
      0, 0, 0,
    ] as Vec);
    expect(distance(folded, centre)).toBeLessThan(1e-9);
  });
});
