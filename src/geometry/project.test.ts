import { describe, expect, it } from 'vitest';
import { radFromInt } from '../math/rad';
import { v3int, vApprox } from '../math/vec3';
import { computeFigure, faceBoundaryEdges } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { defaultParams, getTemplate } from '../model/templates';
import {
  baseExists,
  bodyHitAt,
  polyhedronFaceHitAt,
  defaultBase,
  flatToSpace,
  hitAt,
  project,
  sameProjectionBase,
  spaceToFlat,
  type DrawingBase,
  type FigureBase,
  type ProjectionInput,
} from './project';
import type { Pt2, Vec } from './vec';

/** A template's figure as the drawing sees it: numbers, not exact values. */
function templateFigure(id: string, params: Record<string, string> = {}): ProjectionInput {
  const template = getTemplate(id);
  if (!template) throw new Error(`No template ${id}`);
  const built = sceneFromTemplate(id, { ...defaultParams(template), ...params });
  if (!built.ok) throw new Error(built.error);

  const geometry = computeFigure(built.scene, resolveScene(built.scene));
  const at = new Map(geometry.points.map((point) => [point.id, vApprox(point.position) as Vec]));

  return {
    points: geometry.points.map((point) => ({
      id: point.id,
      name: point.name,
      role: point.role,
      xyz: at.get(point.id) as Vec,
    })),
    segments: faceBoundaryEdges(geometry.faces).map(([a, b]) => ({
      id: `topology-${a}|${b}`,
      aId: a,
      bId: b,
      kind: 'edge' as const,
      a: at.get(a) as Vec,
      b: at.get(b) as Vec,
    })),
    faces: geometry.faces.map((face) => ({
      ids: [...face.ids],
      corners: face.positions.map((position) => vApprox(position) as Vec),
    })),
    circles: [],
    sections: [],
    bodies: [],
  };
}

function idOf(input: ProjectionInput, name: string): string {
  const point = input.points.find((candidate) => candidate.name === name);
  if (!point) throw new Error(`No vertex ${name}`);
  return point.id;
}

/** A face by the names of its vertices — the order does not matter. */
function faceOf(input: ProjectionInput, names: string[]): string[] {
  const wanted = names
    .map((name) => idOf(input, name))
    .sort()
    .join('|');
  const face = input.faces.find((candidate) => [...candidate.ids].sort().join('|') === wanted);
  if (!face) throw new Error(`No face ${names.join('')}`);
  return [...face.ids];
}

function distance2(a: Pt2, b: Pt2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** The signed area: it shows in which direction the contour is traversed. */
function signedArea(polygon: readonly Pt2[]): number {
  let sum = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

/** The normal by the recorded vertex order — before any turning outward. */
function storedNormal(corners: readonly Vec[]): Vec {
  const [o, a, b] = corners;
  const u: Vec = [a[0] - o[0], a[1] - o[1], a[2] - o[2]];
  const v: Vec = [b[0] - o[0], b[1] - o[1], b[2] - o[2]];
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
}

function flatOf(projection: ReturnType<typeof project>, input: ProjectionInput, name: string): Pt2 {
  const id = idOf(input, name);
  const point = projection.points.find((candidate) => candidate.id === id);
  if (!point) throw new Error(`Point ${name} did not land on the drawing`);
  return point.at;
}

describe('detached drawing relative to a face', () => {
  const cube = templateFigure('cube');
  const bottom = faceOf(cube, ['A', 'B', 'C', 'D']);

  it('the face is seen in true size', () => {
    const projection = project(cube, { kind: 'face', ids: bottom });
    expect(projection.warning).toBeNull();

    const face = projection.faces[projection.baseFace as number];
    expect(face.trueShape).toBe(true);
    expect(face.front).toBe(true);

    // A cube with side 4: a square stays a square with side 4.
    for (let i = 0; i < face.at.length; i += 1) {
      expect(distance2(face.at[i], face.at[(i + 1) % face.at.length])).toBeCloseTo(4, 9);
    }
    expect(Math.abs(signedArea(face.at))).toBeCloseTo(16, 9);
  });

  it('the drawing is not mirrored', () => {
    const projection = project(cube, { kind: 'face', ids: bottom });

    // The contour traversal looks counter-clockwise exactly when the recorded face normal
    // looks at the viewer. A mirrored drawing would flip this sign for all faces at once —
    // and would still look plausible.
    for (const face of projection.faces) {
      const normal = storedNormal(face.corners);
      const facing = normal[0] * projection.view[0] + normal[1] * projection.view[1] + normal[2] * projection.view[2];
      if (Math.abs(facing) < 1e-9) continue;
      expect(Math.sign(signedArea(face.at))).toBe(-Math.sign(facing));
    }
  });

  it('edges along the line of sight vanish, and the back face does not remain dashed under the front one', () => {
    const projection = project(cube, { kind: 'face', ids: bottom });

    // Of the twelve edges, four lateral ones converged into points, and the four upper ones lay
    // exactly on the lower ones — a square of four solid lines remains on the drawing.
    expect(projection.edges).toHaveLength(4);
    expect(projection.edges.every((edge) => !edge.hidden)).toBe(true);
  });

  it('a drawn segment is cut along the silhouette by the same rule as in the 3D scene', () => {
    const drawn: ProjectionInput = {
      ...cube,
      segments: [
        ...cube.segments,
        {
          id: 'crossing',
          aId: 'outside-a',
          bId: 'outside-b',
          kind: 'drawn',
          a: [-1, 2, 5],
          b: [5, 2, 5],
        },
      ],
    };
    const projection = project(drawn, { kind: 'face', ids: bottom });
    const pieces = projection.edges.filter((edge) => edge.sourceId === 'crossing');

    expect(pieces).toHaveLength(3);
    expect(pieces.map((edge) => edge.hidden)).toEqual([false, true, false]);
    expect(pieces.filter((edge) => edge.labelAt !== null)).toHaveLength(1);
    expect(pieces.filter((edge) => edge.terminal)).toHaveLength(1);
  });

  it('a side view makes a vertical edge vertical', () => {
    const prism = templateFigure('prism', { n: '6', a: '2', h: '5' });
    const side = faceOf(prism, ['A', 'B', 'B1', 'A1']);
    const projection = project(prism, { kind: 'face', ids: side });
    expect(projection.warning).toBeNull();

    // The top of the drawing is the world vertical, so a lateral edge goes straight up
    // for its whole length, as it is drawn in a textbook.
    const a = flatOf(projection, prism, 'A');
    const a1 = flatOf(projection, prism, 'A1');
    expect(a1[0] - a[0]).toBeCloseTo(0, 9);
    expect(a1[1] - a[1]).toBeCloseTo(5, 9);
  });

  it('for a pyramid the apex falls at the centre of the base, and the lateral edges become dashed', () => {
    const pyramid = templateFigure('pyramid', { n: '4', a: '2', h: '4' });
    const base = faceOf(pyramid, ['A', 'B', 'C', 'D']);
    const projection = project(pyramid, { kind: 'face', ids: base });
    expect(projection.warning).toBeNull();

    // The base is seen in true size, and the apex exactly at its centre:
    // the very drawing a problem about the pyramid's height starts with.
    const corners = ['A', 'B', 'C', 'D'].map((name) => flatOf(projection, pyramid, name));
    const middle: Pt2 = [corners.reduce((sum, at) => sum + at[0], 0) / 4, corners.reduce((sum, at) => sum + at[1], 0) / 4];
    expect(distance2(flatOf(projection, pyramid, 'S'), middle)).toBeCloseTo(0, 9);

    // The lateral edges are hidden by the solid: both of their faces are turned away from the viewer.
    const apex = idOf(pyramid, 'S');
    const lateral = projection.edges.filter((edge) => edge.aId === apex || edge.bId === apex);
    expect(lateral).toHaveLength(4);
    expect(lateral.every((edge) => edge.hidden)).toBe(true);
    expect(projection.edges.filter((edge) => !edge.hidden)).toHaveLength(4);
  });
});

describe('detached drawing relative to a vertex', () => {
  const cube = templateFigure('cube');

  it('a view from A along a cube diagonal gives a regular hexagon', () => {
    const projection = project(cube, { kind: 'vertex', id: idOf(cube, 'A') });
    expect(projection.warning).toBeNull();

    // The near and far vertices of the diagonal hide each other — both are at the centre.
    expect(distance2(flatOf(projection, cube, 'A'), [0, 0])).toBeCloseTo(0, 9);
    expect(distance2(flatOf(projection, cube, 'C1'), [0, 0])).toBeCloseTo(0, 9);

    const outer = ['B', 'C', 'D', 'A1', 'B1', 'D1'].map((name) => flatOf(projection, cube, name));
    const radius = outer.map((at) => distance2(at, [0, 0]));
    for (const value of radius) expect(value).toBeCloseTo(radius[0], 9);

    // Six vertices at 60° intervals — that is a regular hexagon.
    const angles = outer
      .map((at) => (Math.atan2(at[1], at[0]) * 180) / Math.PI)
      .map((degrees) => (degrees + 360) % 360)
      .sort((x, y) => x - y);
    for (let i = 0; i < angles.length; i += 1) {
      expect(angles[i] - angles[0]).toBeCloseTo(60 * i, 6);
    }
  });

  it('the three edges of the far vertex are hidden by the solid', () => {
    const projection = project(cube, { kind: 'vertex', id: idOf(cube, 'A') });
    expect(projection.edges).toHaveLength(12);

    const hidden = projection.edges.filter((edge) => edge.hidden);
    expect(hidden).toHaveLength(3);

    // Exactly the edges of the far vertex are hidden: all of them leave the centre of the drawing.
    const c1 = idOf(cube, 'C1');
    expect(hidden.every((edge) => edge.aId === c1 || edge.bId === c1)).toBe(true);
  });
});

describe('drawing and space', () => {
  const cube = templateFigure('cube');
  const bottom = faceOf(cube, ['A', 'B', 'C', 'D']);

  it('a round trip loses nothing', () => {
    const projection = project(cube, { kind: 'face', ids: bottom });
    for (const at of [
      [0, 0],
      [1.5, -2.25],
      [-3, 4],
    ] as Pt2[]) {
      const back = spaceToFlat(projection, flatToSpace(projection, at));
      expect(distance2(back, at)).toBeCloseTo(0, 9);
    }
  });

  it('a click lands in the near face, not the far one', () => {
    const projection = project(cube, { kind: 'face', ids: bottom });
    const middle: Pt2 = [
      (projection.bounds.min[0] + projection.bounds.max[0]) / 2,
      (projection.bounds.min[1] + projection.bounds.max[1]) / 2,
    ];

    const hit = hitAt(projection, middle);
    expect(hit).not.toBeNull();
    expect([...(hit as { ids: string[] }).ids].sort()).toEqual([...bottom].sort());
    // The base lies in the drawing plane: the hit did not go to the top face.
    expect((hit as { at: Vec }).at[2]).toBeCloseTo(0, 9);
  });

  it('a click past the figure touches nothing', () => {
    const projection = project(cube, { kind: 'face', ids: bottom });
    expect(hitAt(projection, [100, 100])).toBeNull();
  });
});

describe('choice of the basis', () => {
  const cube = templateFigure('cube');

  it('the figure base is taken by default', () => {
    const base = defaultBase(cube);
    expect(base).not.toBeNull();
    expect(baseExists(cube, base as NonNullable<typeof base>)).toBe(true);
    // The lower face of a cube, not a random lateral one: analysis starts from the base.
    expect(base?.kind).toBe('face');
    expect([...(base as { kind: 'face'; ids: readonly string[] }).ids].sort()).toEqual([...faceOf(cube, ['A', 'B', 'C', 'D'])].sort());
  });

  it('a vanished basis is recognized and does not crash the drawing', () => {
    expect(baseExists(cube, { kind: 'vertex', id: 'no-such' })).toBe(false);
    expect(baseExists(cube, { kind: 'face', ids: ['no', 'such'] })).toBe(false);

    const projection = project(cube, { kind: 'vertex', id: 'no-such' });
    expect(projection.warning).not.toBeNull();
    expect(projection.edges).toHaveLength(0);
  });

  it('without faces the drawing honestly says there is nothing to draw', () => {
    const projection = project({ points: [], segments: [], faces: [], circles: [], sections: [], bodies: [] }, { kind: 'vertex', id: 'x' });
    expect(projection.warning).toBe('Чертёж появится, когда у фигуры будут грани');
  });
});

describe('round-solid projection', () => {
  const cylinder: ProjectionInput = {
    points: [
      { id: 'O', name: 'O', role: 'aux', xyz: [0, 0, 0] },
      { id: 'O1', name: 'O1', role: 'aux', xyz: [4, 0, 0] },
    ],
    segments: [],
    faces: [],
    circles: [],
    sections: [],
    bodies: [{ id: 'body-1', solid: { kind: 'cylinder', base: [0, 0, 0], top: [4, 0, 0], radius: 2 } }],
  };

  it('chooses a radius that remains visible in a side view', () => {
    const projection = project(cylinder, { kind: 'body-side', id: 'body-1' });
    const radius = projection.bodies[0].measures.find((measure) => measure.kind === 'radius');
    expect(radius).toBeDefined();
    expect(radius && distance2(radius.a, radius.b)).toBeCloseTo(2, 9);
  });

  it('returns the front analytic surface hit', () => {
    const projection = project(cylinder, { kind: 'body-side', id: 'body-1' });
    const hit = bodyHitAt(projection, [2, 0]);
    expect(hit?.id).toBe('body-1');
    expect(hit?.at[2]).toBeCloseTo(-2, 9);
  });
});

/**
 * A line the teacher continued past its ends is drawn continued here too.
 *
 * A parallel projection of the continued line is the continuation of the projected line,
 * so the drawing stays exact; what it buys is that a point built beyond an end — the
 * first move of the school trace method — no longer stands on this drawing alone.
 */
describe('a continued line on the orthographic drawing', () => {
  const cube = templateFigure('cube');

  /** The same figure with one drawn line between two of its vertices. */
  function withLine(input: ProjectionInput, from: string, to: string, extend: boolean): ProjectionInput {
    const a = idOf(input, from);
    const b = idOf(input, to);
    const at = (id: string): Vec => {
      const point = input.points.find((candidate) => candidate.id === id);
      if (!point) throw new Error(`No point ${id}`);
      return point.xyz;
    };
    return {
      ...input,
      segments: [...input.segments, { id: 'drawn', aId: a, bId: b, kind: 'drawn', a: at(a), b: at(b), ...(extend ? { extend } : {}) }],
    };
  }

  /** Every base a cube offers: each of its faces and each of its vertices. */
  function bases(input: ProjectionInput): FigureBase[] {
    return [
      ...input.faces.map((face): FigureBase => ({ kind: 'face', ids: [...face.ids] })),
      ...input.points.map((point): FigureBase => ({ kind: 'vertex', id: point.id })),
    ];
  }

  it('leaves a plain segment alone', () => {
    const projection = project(withLine(cube, 'A', 'C', false), { kind: 'face', ids: faceOf(cube, ['A', 'B', 'C', 'D']) });
    expect(projection.continuations).toHaveLength(0);
  });

  /*
   * A property over every base rather than one lucky view: the defect this guards against
   * lives in a direction — a line that is edge-on, or one that points at the viewer —
   * and a single camera would have proved nothing about the rest.
   */
  /**
   * The point a trace construction builds stands past the end of the line, and the dashes
   * have to reach it. A drawing where they stop short says the point is not on the line —
   * and that is the one thing this step of the school method is about.
   */
  it('reaches a point standing past an end, from every base', () => {
    const drawn = withLine(cube, 'A', 'C1', true);
    const spaceOf = (name: string): Vec => {
      const point = drawn.points.find((candidate) => candidate.id === idOf(drawn, name));
      if (!point) throw new Error(`No vertex ${name}`);
      return point.xyz;
    };
    const a = spaceOf('A');
    const b = spaceOf('C1');
    const beyond: Vec = [a[0] + (b[0] - a[0]) * 2, a[1] + (b[1] - a[1]) * 2, a[2] + (b[2] - a[2]) * 2];
    const withTrace: ProjectionInput = {
      ...drawn,
      points: [...drawn.points, { id: 'trace', name: 'N', role: 'aux', xyz: beyond }],
    };
    for (const base of bases(withTrace)) {
      const projection = project(withTrace, base);
      const continuation = projection.continuations.find((item) => item.sourceId === 'drawn');
      if (!projection.edges.some((edge) => edge.sourceId === 'drawn')) continue;
      if (!continuation) throw new Error('The continuation did not land on the drawing');
      const flatA = flatOf(projection, withTrace, 'A');
      const trace = projection.points.find((point) => point.id === 'trace');
      if (!trace) throw new Error('The trace point did not land on the drawing');
      expect(distance2(continuation.after[1], flatA)).toBeGreaterThanOrEqual(distance2(trace.at, flatA) - 1e-9);
    }
  });

  it('runs past both ends along the line itself, from every base', () => {
    const drawn = withLine(cube, 'A', 'C1', true);
    for (const base of bases(drawn)) {
      const projection = project(drawn, base);
      const line = projection.edges.find((edge) => edge.sourceId === 'drawn');
      const continuation = projection.continuations.find((item) => item.sourceId === 'drawn');
      // A line looked at end-on projects to a point: there is nothing to continue, and
      // the drawing says so by having neither the line nor its dashes.
      if (!line) {
        expect(continuation).toBeUndefined();
        continue;
      }
      if (!continuation) throw new Error('The continuation did not land on the drawing');

      const a = flatOf(projection, drawn, 'A');
      const b = flatOf(projection, drawn, 'C1');
      expect(distance2(continuation.before[1], a)).toBeCloseTo(0, 9);
      expect(distance2(continuation.after[0], b)).toBeCloseTo(0, 9);

      // Both dashes lie on the line and point away from it, each at least half its length.
      const length = distance2(a, b);
      for (const [dash, end] of [
        [continuation.before[0], a],
        [continuation.after[1], b],
      ] as const) {
        const cross = (dash[0] - a[0]) * (b[1] - a[1]) - (dash[1] - a[1]) * (b[0] - a[0]);
        expect(cross).toBeCloseTo(0, 6);
        expect(distance2(dash, end)).toBeGreaterThanOrEqual(length * 0.5 - 1e-9);
      }
      const outward = (dash: Pt2, end: Pt2, other: Pt2): number =>
        (dash[0] - end[0]) * (end[0] - other[0]) + (dash[1] - end[1]) * (end[1] - other[1]);
      expect(outward(continuation.before[0], a, b)).toBeGreaterThan(0);
      expect(outward(continuation.after[1], b, a)).toBeGreaterThan(0);
    }
  });

  /*
   * The ends that are drawn are the ends a press is located along. Rendering and picking
   * take one record — the sketch page's own rule — so a visible dash can never become a
   * dead zone, and a point placed on it lands where the dash actually is.
   */
  it('carries the drawn ends and the ends in space as one and the same line', () => {
    const drawn = withLine(cube, 'A', 'C', true);
    for (const base of bases(drawn)) {
      const projection = project(drawn, base);
      const continuation = projection.continuations.find((item) => item.sourceId === 'drawn');
      if (!continuation) continue;
      expect(distance2(spaceToFlat(projection, continuation.spaceA), continuation.before[0])).toBeCloseTo(0, 9);
      expect(distance2(spaceToFlat(projection, continuation.spaceB), continuation.after[1])).toBeCloseTo(0, 9);
    }
  });
});

/**
 * Two lines landing on one place of the drawing.
 *
 * The place keeps the visibility of the best line there — a solid edge does not turn
 * dashed because something behind it is hidden — while the line that stays is the
 * teacher's own, because its colour, thickness and arrow are a statement nothing else
 * makes. Looking at a cube along its base, the diagonal AB₁ lands exactly on the edge AB,
 * and the drawn line used to disappear from the drawing while the catalogue listed it.
 */
describe('lines that coincide on the drawing', () => {
  const cube = templateFigure('cube');
  const bottom = faceOf(cube, ['A', 'B', 'C', 'D']);

  function withDiagonal(): ProjectionInput {
    const a = idOf(cube, 'A');
    const b1 = idOf(cube, 'B1');
    const at = (id: string): Vec => cube.points.find((point) => point.id === id)?.xyz as Vec;
    return {
      ...cube,
      segments: [...cube.segments, { id: 'drawn', aId: a, bId: b1, kind: 'drawn', a: at(a), b: at(b1) }],
    };
  }

  it('keeps the drawn line and the visibility of the place', () => {
    const projection = project(withDiagonal(), { kind: 'face', ids: bottom });
    const a = flatOf(projection, cube, 'A');
    const b = flatOf(projection, cube, 'B');

    const there = projection.edges.filter(
      (edge) =>
        (distance2(edge.a, a) < 1e-9 && distance2(edge.b, b) < 1e-9) || (distance2(edge.a, b) < 1e-9 && distance2(edge.b, a) < 1e-9),
    );
    expect(there).toHaveLength(1);
    expect(there[0].sourceId).toBe('drawn');
    // The edge AB is visible, so the place stays a solid line whatever the drawn line's
    // own visibility came out as in a view that looks along its face.
    expect(there[0].hidden).toBe(false);
  });

  it('still drops the back edge that lies under a front one', () => {
    // The four upper edges lie exactly on the lower ones: a square remains, as before.
    const projection = project(cube, { kind: 'face', ids: bottom });
    expect(projection.edges).toHaveLength(4);
    expect(projection.edges.every((edge) => !edge.hidden)).toBe(true);
  });
});

describe('the sides of a polyhedron on points in the projection', () => {
  /** The cube with the octahedron on its face centres: sides are edges of the inner body (D-070). */
  function withOctahedron(): ProjectionInput {
    const cube = templateFigure('cube', { a: '6' });
    const centres = cube.faces.map((face, index) => {
      const sum = face.corners.reduce<Vec>((acc, corner) => [acc[0] + corner[0], acc[1] + corner[1], acc[2] + corner[2]], [0, 0, 0]);
      return { id: `O${index}`, xyz: sum.map((value) => value / face.corners.length) as unknown as Vec, ids: face.ids };
    });
    // The octahedron's faces: one centre of each pair of opposite faces per axis, three per corner of the cube.
    const octahedronFaces = cube.points
      .filter((point) => point.role === 'vertex')
      .map((vertex) => centres.filter((centre) => centre.ids.includes(vertex.id)).map((centre) => centre.id));
    const sides: [string, string][] = [];
    for (const ids of octahedronFaces) {
      ids.forEach((id, index) => {
        const next = ids[(index + 1) % ids.length];
        if (!sides.some(([a, b]) => (a === id && b === next) || (a === next && b === id))) sides.push([id, next]);
      });
    }
    const at = (id: string) => centres.find((centre) => centre.id === id)!.xyz;
    return {
      ...cube,
      points: [...cube.points, ...centres.map((centre) => ({ id: centre.id, name: centre.id, role: 'aux' as const, xyz: centre.xyz }))],
      segments: [
        ...cube.segments,
        ...sides.map(([a, b]) => ({ id: `side-${a}-${b}`, aId: a, bId: b, kind: 'drawn' as const, a: at(a), b: at(b), polyhedron: 'oct' })),
      ],
      polyhedra: [
        {
          id: 'oct',
          faces: octahedronFaces.map((ids) => ({ ids, corners: ids.map(at) })),
          centre: [3, 3, 3],
        },
      ],
      containment: { containers: { 'polyhedron:oct': ['figure'] }, tolerance: 1e-7 },
    };
  }

  it('picks the owning inner face by ray depth across viewing directions and interior points', () => {
    const input = withOctahedron();
    for (const direction of [v3int(3, 2, 1), v3int(-2, 1, 4), v3int(1, -3, 2), v3int(-3, -2, 1)]) {
      const drawing = project(input, { kind: 'direction', direction, through: v3int(3, 3, 3) });
      for (const face of drawing.polyhedra[0].faces.filter((face) => face.front)) {
        for (const weights of [
          [1 / 3, 1 / 3, 1 / 3],
          [0.2, 0.3, 0.5],
          [0.6, 0.2, 0.2],
          [0.1, 0.7, 0.2],
        ]) {
          const at: [number, number] = [0, 0];
          face.at.forEach((point, i) => {
            at[0] += weights[i] * point[0];
            at[1] += weights[i] * point[1];
          });
          const picked = polyhedronFaceHitAt(drawing, at);
          expect(picked?.id).toBe('oct');
          expect(picked?.ids.slice().sort()).toEqual(face.ids.slice().sort());
        }
      }
    }
  });

  it('flattens every face of the polyhedron into the drawing frame, with its fill', () => {
    const input = withOctahedron();
    const filled: ProjectionInput = { ...input, polyhedra: input.polyhedra?.map((shell) => ({ ...shell, fill: 0x123456 })) };
    const projection = project(filled, { kind: 'direction', direction: v3int(3, 2, 1), through: v3int(3, 3, 3) });
    expect(projection.polyhedra).toHaveLength(1);
    const [flat] = projection.polyhedra;
    expect(flat.id).toBe('oct');
    expect(flat.fill).toBe(0x123456);
    expect(flat.faces).toHaveLength(8);
    filled.polyhedra?.[0].faces.forEach((face, index) => {
      expect(flat.faces[index].ids).toEqual(face.ids);
      expect(Number.isFinite(flat.faces[index].depth)).toBe(true);
      face.corners.forEach((corner, place) => expect(flat.faces[index].at[place]).toEqual(spaceToFlat(projection, corner)));
    });
    expect(project(input, { kind: 'direction', direction: v3int(3, 2, 1), through: v3int(3, 3, 3) }).polyhedra[0].fill).toBeUndefined();
    expect(
      project({ ...input, polyhedra: undefined }, { kind: 'direction', direction: v3int(3, 2, 1), through: v3int(3, 3, 3) }).polyhedra,
    ).toEqual([]);
  });

  it('splits visible from hidden by its own faces and keeps the figure edges as they were', () => {
    const input = withOctahedron();
    const bare = { ...input, polyhedra: undefined };
    let hidden = 0;
    let shown = 0;
    for (const direction of [v3int(3, 2, 1), v3int(-2, 3, 1), v3int(1, -3, -2), v3int(2, 1, -3), v3int(-1, -2, 3), v3int(-3, 1, 2)]) {
      const base: DrawingBase = { kind: 'direction', direction, through: v3int(3, 3, 3) };
      const projection = project(input, base);
      expect(projection.warning).toBeNull();
      const sides = projection.edges.filter((edge) => edge.polyhedron === 'oct');
      expect(sides.length).toBeGreaterThan(0);
      // Both kinds of side occur: a side is dashed only where its own faces turn away.
      for (const side of sides) side.hidden ? (hidden += 1) : (shown += 1);
      const edgesOf = (drawing: typeof projection) =>
        drawing.edges.filter((edge) => edge.polyhedron === undefined).map((edge) => [edge.id, edge.hidden]);
      expect(edgesOf(projection)).toEqual(edgesOf(project(bare, base)));
    }
    expect(hidden).toBeGreaterThan(0);
    expect(shown).toBeGreaterThan(0);
  });
});

describe('the saved bases that name a plane of space', () => {
  it('tells a coordinate plane from another one, and a plane of space by its section id', () => {
    expect(sameProjectionBase({ kind: 'coordinate-plane', plane: 'xy' }, { kind: 'coordinate-plane', plane: 'xy' })).toBe(true);
    expect(sameProjectionBase({ kind: 'coordinate-plane', plane: 'xy' }, { kind: 'coordinate-plane', plane: 'yz' })).toBe(false);
    expect(sameProjectionBase({ kind: 'plane', id: 'p' }, { kind: 'plane', id: 'p' })).toBe(true);
    expect(sameProjectionBase({ kind: 'plane', id: 'p' }, { kind: 'plane', id: 'q' })).toBe(false);
    // Nothing else is equal to a plane, whatever its id.
    expect(sameProjectionBase({ kind: 'plane', id: 'p' }, { kind: 'vertex', id: 'p' })).toBe(false);
    expect(sameProjectionBase({ kind: 'coordinate-plane', plane: 'xy' }, { kind: 'face', ids: ['A', 'B', 'C'] })).toBe(false);
    expect(sameProjectionBase({ kind: 'coordinate-plane', plane: 'zx' }, { kind: 'plane', id: 'zx' })).toBe(false);
  });

  it('draws the window of a plane inside the bounds even when it reaches past every point', () => {
    const input: ProjectionInput = {
      points: [{ id: 'a', name: 'A', role: 'aux', xyz: [0, 0, 0] }],
      segments: [],
      faces: [],
      circles: [],
      sections: [
        {
          id: 'plane',
          label: 'α',
          corners: [
            [-5, -5, 0],
            [5, -5, 0],
            [5, 5, 0],
            [-5, 5, 0],
          ],
          sides: [],
        },
      ],
      bodies: [],
    };
    const projection = project(input, {
      kind: 'direction',
      direction: { x: radFromInt(0), y: radFromInt(0), z: radFromInt(-1) },
      through: { x: radFromInt(0), y: radFromInt(0), z: radFromInt(0) },
    });
    expect(projection.bounds.min[0]).toBeCloseTo(-5, 9);
    expect(projection.bounds.max[1]).toBeCloseTo(5, 9);
    expect(projection.sections[0].label).toBe('α');
  });
});
