import { describe, expect, it } from 'vitest';
import { v3int } from '../math/vec3';
import { project, spaceToFlat, type ProjectionInput } from './project';
import {
  edgeSpans,
  faceCirclePieces,
  lineSpans,
  runsOf,
  sceneVisibility,
  solidOutline,
  surfaceCirclePieces,
  type Span,
} from './sceneVisibility';
import type { Solid } from './quadric';
import { add, centroid, dot, length, scale, sub, unit, type Eye, type Pt2, type Vec } from './vec';

/**
 * One rule, two drawings (D-005): the orthographic projection must say about every circle, solid
 * and edge what the shared visibility module says about it in space, from every direction of a
 * grid; and the stated exceptions (a sphere's outline inside a polyhedron) hold in both eyes.
 */

const CUBE: Record<string, Vec> = {
  A: [0, 0, 0],
  B: [2, 0, 0],
  C: [2, 2, 0],
  D: [0, 2, 0],
  E: [0, 0, 2],
  F: [2, 0, 2],
  G: [2, 2, 2],
  H: [0, 2, 2],
};
const FACES = [
  ['A', 'B', 'C', 'D'],
  ['E', 'F', 'G', 'H'],
  ['A', 'B', 'F', 'E'],
  ['B', 'C', 'G', 'F'],
  ['C', 'D', 'H', 'G'],
  ['D', 'A', 'E', 'H'],
];
const EDGES = [
  ['A', 'B'],
  ['B', 'C'],
  ['C', 'D'],
  ['D', 'A'],
  ['E', 'F'],
  ['F', 'G'],
  ['G', 'H'],
  ['H', 'E'],
  ['A', 'E'],
  ['B', 'F'],
  ['C', 'G'],
  ['D', 'H'],
];

const CYLINDER: Solid = { kind: 'cylinder', base: [3.6, 1, 0], top: [3.6, 1, 2], radius: 0.7 };
const OUTER_SPHERE: Solid = { kind: 'sphere', center: [1, -2.4, 1], radius: 0.8 };
const INNER_SPHERE: Solid = { kind: 'sphere', center: [1, 1, 1], radius: 0.6 };

function figure(solids: readonly Solid[]): ProjectionInput {
  return {
    points: Object.entries(CUBE).map(([id, xyz]) => ({ id, name: id, role: 'vertex' as const, xyz })),
    segments: [
      ...EDGES.map(([a, b]) => ({ id: `edge-${a}${b}`, aId: a, bId: b, kind: 'edge' as const, a: CUBE[a], b: CUBE[b] })),
      { id: 'diagonal', aId: 'A', bId: 'G', kind: 'drawn' as const, a: CUBE.A, b: CUBE.G },
      // Past the cube, toward the cylinder: a round solid may stand in front of it.
      { id: 'reach', aId: 'B', bId: 'X', kind: 'drawn' as const, a: CUBE.B, b: [3.6, 1, 1] as Vec },
    ],
    faces: FACES.map((ids) => ({ ids, corners: ids.map((id) => CUBE[id]) })),
    circles: [
      { id: 'floor', faceIds: FACES[0], center: [1, 1, 0], normal: [0, 0, 1], radius: 0.8 },
      { id: 'roof', faceIds: FACES[1], center: [1, 1, 2], normal: [0, 0, 1], radius: 0.8 },
      { id: 'front', faceIds: FACES[2], center: [1, 0, 1], normal: [0, 1, 0], radius: 0.8 },
    ],
    sections: [
      {
        id: 'round-cut',
        corners: [],
        sides: [],
        circle: { solid: CYLINDER, center: [3.6, 1, 1], normal: [0, 0, 1], radius: 0.7 },
      },
    ],
    bodies: solids.map((solid, index) => ({ id: `body-${index}`, solid })),
  };
}

/** Integer directions whose components differ in size: no two cube edges or faces land on one place. */
function directions(): [number, number, number][] {
  const found: [number, number, number][] = [];
  for (let x = -4; x <= 4; x += 1)
    for (let y = -4; y <= 4; y += 1)
      for (let z = -4; z <= 4; z += 1) {
        const sizes = [Math.abs(x), Math.abs(y), Math.abs(z)];
        if (sizes.includes(0) || new Set(sizes).size < 3) continue;
        found.push([x, y, z]);
      }
  return found;
}

const flatLength = (path: readonly Pt2[]): number => {
  let total = 0;
  for (let i = 1; i < path.length; i += 1) total += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  return total;
};

function hiddenLength(pieces: readonly Span[], flat: (at: Vec) => Pt2): number {
  return pieces.filter((piece) => piece.hidden).reduce((sum, piece) => sum + flatLength([flat(piece.from), flat(piece.to)]), 0);
}

/** A ray from `at` toward the eye meets the sphere — written out directly, apart from the module under test. */
function sphereInFront(sphere: Extract<Solid, { kind: 'sphere' }>, eye: Eye, at: Vec): boolean {
  const toEye = eye.kind === 'point' ? unit(sub(eye.at, at)) : unit(scale(eye.direction, -1));
  if (!toEye) return false;
  const offset = sub(at, sphere.center);
  const b = dot(offset, toEye);
  const c = dot(offset, offset) - sphere.radius ** 2;
  const discriminant = b * b - c;
  if (discriminant <= 1e-9) return false;
  const far = -b + Math.sqrt(discriminant);
  return far > 1e-7;
}

describe('the projection says what the shared visibility says', () => {
  const input = figure([CYLINDER, OUTER_SPHERE, INNER_SPHERE]);
  const solids = input.bodies.map((body) => body.solid);

  it('agrees on edges, circles, round outlines and round sections from every direction of the grid', () => {
    let compared = 0;
    for (const [x, y, z] of directions()) {
      const where = `direction (${x}, ${y}, ${z})`;
      const projection = project(input, { kind: 'direction', direction: v3int(x, y, z), through: v3int(1, 1, 1) });
      expect(projection.warning, where).toBeNull();
      const flat = (at: Vec) => spaceToFlat(projection, at);
      const visibility = sceneVisibility(
        { faces: input.faces, centre: projection.centre, solids },
        { kind: 'parallel', direction: projection.view },
      );

      for (const circle of input.circles) {
        const expected = hiddenLength(faceCirclePieces(visibility, circle), flat);
        const drawn = projection.circles.find((candidate) => candidate.id === circle.id)!;
        const got = drawn.arcs
          ? drawn.arcs.filter((arc) => arc.hidden).reduce((sum, arc) => sum + flatLength(arc.at), 0)
          : drawn.hidden
            ? hiddenLength(faceCirclePieces(visibility, circle), flat)
            : 0;
        expect(got, `${where} circle ${circle.id}`).toBeCloseTo(expected, 6);
      }

      input.bodies.forEach((body, index) => {
        const outline = solidOutline(visibility, body.solid);
        const expected = outline.rings.reduce((sum, ring) => sum + hiddenLength(ring, flat), 0);
        const got = projection.bodies[index].arcs.filter((arc) => arc.hidden).reduce((sum, arc) => sum + flatLength(arc.at), 0);
        expect(got, `${where} body ${body.id}`).toBeCloseTo(expected, 6);
      });

      const cut = input.sections[0];
      const expectedCut = hiddenLength(surfaceCirclePieces(visibility, cut.circle!.solid, cut.circle!), flat);
      const gotCut = projection.sections[0].arcs.filter((arc) => arc.hidden).reduce((sum, arc) => sum + flatLength(arc.at), 0);
      expect(gotCut, `${where} round section`).toBeCloseTo(expectedCut, 6);

      for (const segment of input.segments) {
        const spans = segment.kind === 'edge' ? edgeSpansOf(visibility, segment) : lineSpans(visibility, segment.a, segment.b);
        const expectedHidden = hiddenLength(spans, flat);
        const got = projection.edges
          .filter((edge) => edge.sourceId === segment.id && edge.hidden)
          .reduce((sum, edge) => sum + flatLength([edge.a, edge.b]), 0);
        expect(got, `${where} line ${segment.id}`).toBeCloseTo(expectedHidden, 6);
      }
      compared += 1;
    }
    expect(compared).toBeGreaterThan(100);
  });

  it('dashes a polyhedron edge that a round solid stands in front of, not by facing alone', () => {
    const spaceLength = (spans: readonly Span[]) =>
      spans.filter((span) => span.hidden).reduce((sum, span) => sum + length(sub(span.to, span.from)), 0);
    const hit = directions().some(([x, y, z]) => {
      const eye: Eye = { kind: 'parallel', direction: [x, y, z] };
      const centre = centroid(Object.values(CUBE));
      const withSolids = sceneVisibility({ faces: input.faces, centre, solids }, eye);
      const facingOnly = sceneVisibility({ faces: input.faces, centre, solids: [] }, eye);
      return input.segments
        .filter((segment) => segment.kind === 'edge')
        .some((segment) => spaceLength(edgeSpansOf(withSolids, segment)) > spaceLength(edgeSpansOf(facingOnly, segment)) + 1e-6);
    });
    expect(hit).toBe(true);
  });
});

function edgeSpansOf(visibility: ReturnType<typeof sceneVisibility>, segment: ProjectionInput['segments'][number]): Span[] {
  return edgeSpans(visibility, segment.aId, segment.bId, segment.a, segment.b);
}

describe('the sphere inside a polyhedron keeps its outline (the stated exception)', () => {
  const solids: Solid[] = [INNER_SPHERE];
  const eyes: Eye[] = [];
  for (const [x, y, z] of directions()) {
    eyes.push({ kind: 'parallel', direction: [x, y, z] });
    eyes.push({ kind: 'point', at: [1 - 7 * x, 1 - 7 * y, 1 - 7 * z] });
  }

  it('is not dashed by the faces around it, from any eye of the grid', () => {
    for (const eye of eyes) {
      const centre = centroid(Object.values(CUBE));
      const visibility = sceneVisibility({ faces: figure(solids).faces, centre, solids }, eye);
      // The last ring is the silhouette circle.
      const silhouette = solidOutline(visibility, INNER_SPHERE).rings.at(-1)!;
      expect(silhouette.length).toBeGreaterThan(0);
      expect(silhouette.filter((piece) => piece.hidden).length, JSON.stringify(eye)).toBe(0);
    }
  });

  it('is still covered by another round solid standing in front of it', () => {
    const centre = centroid(Object.values(CUBE));
    const blocker: Solid = { kind: 'sphere', center: [1, 1, 5], radius: 2 };
    const visibility = sceneVisibility(
      { faces: figure(solids).faces, centre, solids: [INNER_SPHERE, blocker] },
      { kind: 'parallel', direction: [0, 0, -1] },
    );
    const silhouette = solidOutline(visibility, INNER_SPHERE).rings.at(-1)!;
    expect(silhouette.every((piece) => piece.hidden)).toBe(true);
  });
});

/**
 * The faces of a polyhedron around a round solid never dash a curve on it. Written out apart from
 * the module under test: a point of the solid's surface is hidden by the solid itself when every
 * surface it lies on is turned from the eye, and by nothing else, whatever stands around it.
 */
describe('circles on a round solid nested in a polyhedron', () => {
  const NESTED: Record<string, Solid> = {
    sphere: INNER_SPHERE,
    cylinder: { kind: 'cylinder', base: [1, 1, 0.3], top: [1, 1, 1.7], radius: 0.6 },
    cone: { kind: 'cone', base: [1, 1, 0.3], apex: [1, 1, 1.7], radius: 0.6 },
  };

  /** Outward normals of the surfaces of `solid` that the point `at` of one of its circles lies on. */
  function surfaceNormals(solid: Solid, at: Vec): Vec[] {
    if (solid.kind === 'sphere') return [sub(at, solid.center)];
    const radial = unit([at[0] - solid.base[0], at[1] - solid.base[1], 0])!;
    if (solid.kind === 'cylinder') {
      const normals: Vec[] = [radial];
      if (Math.abs(at[2] - solid.base[2]) < 1e-9) normals.push([0, 0, -1]);
      if (Math.abs(at[2] - solid.top[2]) < 1e-9) normals.push([0, 0, 1]);
      return normals;
    }
    // A cone's base rim: the lateral normal is h·u + r·a, perpendicular to the generatrix.
    const height = solid.apex[2] - solid.base[2];
    return [add(scale(radial, height), [0, 0, solid.radius]), [0, 0, -1]];
  }

  function hiddenByItself(solid: Solid, eye: Eye, at: Vec): boolean {
    const toEye = eye.kind === 'point' ? unit(sub(eye.at, at))! : unit(scale(eye.direction, -1))!;
    return surfaceNormals(solid, at).every((normal) => dot(unit(normal)!, toEye) <= -1e-6);
  }

  const middleOf = (circle: { center: Vec; radius: number }, piece: Span): Vec => {
    const chord = sub(add(piece.from, piece.to), scale(circle.center, 2));
    return add(circle.center, scale(unit(chord)!, circle.radius));
  };

  for (const [name, solid] of Object.entries(NESTED)) {
    it(`a ${name}'s circles are dashed by its own far half only in the scene, from every eye of the grid`, () => {
      const input = figure([solid]);
      const centre = centroid(Object.values(CUBE));
      let front = 0;
      let back = 0;
      for (const [x, y, z] of directions()) {
        const eyes: Eye[] = [
          { kind: 'parallel', direction: [x, y, z] },
          { kind: 'point', at: [1 - 7 * x, 1 - 7 * y, 1 - 7 * z] },
        ];
        for (const eye of eyes) {
          const visibility = sceneVisibility({ faces: input.faces, centre, solids: [solid] }, eye);
          const outline = solidOutline(visibility, solid);
          outline.circles.forEach((circle, index) => {
            for (const piece of outline.rings[index]) {
              const expected = hiddenByItself(solid, eye, middleOf(circle, piece));
              expect(piece.hidden, `${name} ${JSON.stringify(eye)} ring ${index}`).toBe(expected);
              if (expected) back += 1;
              else front += 1;
            }
          });
        }
      }
      expect(front).toBeGreaterThan(1000);
      expect(back).toBeGreaterThan(1000);
    });

    it(`a ${name}'s circles are dashed by its own far half only in the projection, from every direction of the grid`, () => {
      const input = figure([solid]);
      for (const [x, y, z] of directions()) {
        const projection = project(input, { kind: 'direction', direction: v3int(x, y, z), through: v3int(1, 1, 1) });
        const flat = (at: Vec) => spaceToFlat(projection, at);
        const eye: Eye = { kind: 'parallel', direction: projection.view };
        const visibility = sceneVisibility({ faces: input.faces, centre: projection.centre, solids: [solid] }, eye);
        const outline = solidOutline(visibility, solid);
        let expected = 0;
        outline.circles.forEach((circle, index) => {
          for (const piece of outline.rings[index]) {
            if (hiddenByItself(solid, eye, middleOf(circle, piece))) expected += flatLength([flat(piece.from), flat(piece.to)]);
          }
        });
        const got = projection.bodies[0].arcs.filter((arc) => arc.hidden).reduce((sum, arc) => sum + flatLength(arc.at), 0);
        expect(got, `${name} from (${x}, ${y}, ${z})`).toBeCloseTo(expected, 6);
      }
    });
  }

  it('a round section on the solid is not dashed by the faces around it either', () => {
    const cut = { solid: INNER_SPHERE, center: [1, 1, 1.2] as Vec, normal: [0, 0, 1] as Vec, radius: Math.sqrt(0.6 ** 2 - 0.2 ** 2) };
    const input = figure([INNER_SPHERE]);
    const centre = centroid(Object.values(CUBE));
    for (const [x, y, z] of directions()) {
      const eye: Eye = { kind: 'parallel', direction: [x, y, z] };
      const visibility = sceneVisibility({ faces: input.faces, centre, solids: [INNER_SPHERE] }, eye);
      for (const piece of surfaceCirclePieces(visibility, INNER_SPHERE, cut)) {
        expect(piece.hidden, `from (${x}, ${y}, ${z})`).toBe(hiddenByItself(INNER_SPHERE, eye, middleOf(cut, piece)));
      }
    }
  });
});

describe('a circle on a face', () => {
  const input = figure([OUTER_SPHERE]);
  const centre = centroid(Object.values(CUBE));

  it('is hidden by a face turned away and by a round solid in front of a piece, and by nothing else', () => {
    const outer = OUTER_SPHERE as Extract<Solid, { kind: 'sphere' }>;
    let covered = 0;
    const eyes: { eye: Eye; name: string }[] = directions().flatMap(([x, y, z]) => [
      { eye: { kind: 'parallel', direction: [x, y, z] }, name: `parallel (${x}, ${y}, ${z})` },
      { eye: { kind: 'point', at: [1 - 6 * x, 1 - 6 * y, 1 - 6 * z] }, name: `point from (${-x}, ${-y}, ${-z})` },
    ]);
    for (const { eye, name } of eyes) {
      const visibility = sceneVisibility({ faces: input.faces, centre, solids: [OUTER_SPHERE] }, eye);
      for (const circle of input.circles) {
        const outward = unit(sub(circle.center, centre))!;
        // Which side of the face's plane the eye is on: the same number for a parallel and a point eye.
        const side = eye.kind === 'parallel' ? -dot(outward, unit(eye.direction)!) : dot(outward, sub(eye.at, circle.center));
        // Edge-on faces are decided by the module's own tolerance.
        if (Math.abs(side) < 1e-6) continue;
        for (const piece of faceCirclePieces(visibility, circle)) {
          const middle = add(circle.center, scale(unit(sub(add(piece.from, piece.to), scale(circle.center, 2)))!, circle.radius));
          const expected = side < 0 || sphereInFront(outer, eye, middle);
          expect(piece.hidden, `${circle.id} from ${name}`).toBe(expected);
          if (side > 0 && piece.hidden) covered += 1;
        }
      }
    }
    expect(covered).toBeGreaterThan(0);
  });

  it('is cut into runs of one visibility', () => {
    const visibility = sceneVisibility(
      { faces: input.faces, centre, solids: [OUTER_SPHERE] },
      { kind: 'parallel', direction: [0, 0.2, 1] },
    );
    const pieces = faceCirclePieces(visibility, input.circles[2]);
    const runs = runsOf(pieces);
    expect(runs.reduce((sum, run) => sum + run.points.length - 1, 0)).toBe(pieces.length);
    expect(length(sub(runs[0].points[0], pieces[0].from))).toBe(0);
  });
});
