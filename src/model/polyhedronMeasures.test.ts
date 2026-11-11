/**
 * Volume and total surface of a polyhedron, swept rather than sampled.
 *
 * The defect this guards against lives in a parameter, not in a case: an orientation
 * convention that happens to hold for the cube, a face fan that happens to close for a
 * quadrilateral, a sign that happens to cancel. So every template is measured over a grid
 * of its sizes, then again translated, reflected and rescaled, and each exact result is
 * checked against an oracle that does not share a line of code with it:
 *
 *  - the school closed form of the template itself (a³, S·h, ⅓S·h, a³/(6√2), …);
 *  - a numeric decomposition into pyramids over the faces, ⅓·S·h summed from the centroid,
 *    whose face areas come from Heron's formula — no cross products, no triple products.
 *
 * The exact core sums signed triple products instead, so agreeing with both means the
 * agreement is about the geometry and not about a shared mistake.
 */

import { describe, expect, it } from 'vitest';
import { convexHullFaces } from '../geometry/hull';
import { radAdd, radMul, radSign, radToNumber, type Rad } from '../math/rad';
import { parseExact } from '../math/parse';
import { v3, vApprox, type V3 } from '../math/vec3';
import { computeFigure } from './figure';
import { resolveScene } from './resolveScene';
import { sceneFromTemplate } from './sceneTemplate';
import { SUPPORTED_NGONS } from './templates';
import { measuresOfPolyhedron } from './polyhedronMeasures';
import { figureMeasures } from './measures';
import { PLAIN_SCALE } from '../math/dimension';

type Vec = [number, number, number];

const exact = (value: string): Rad => parseExact(value);
const point = (x: string, y: string, z: string): V3 => v3(exact(x), exact(y), exact(z));

function hullFaces(points: readonly V3[]): V3[][] {
  const hull = convexHullFaces(points.map((position, index) => ({ id: String(index), position })));
  return hull.faces.map((ids) => ids.map((id) => points[Number(id)]));
}

function templateFaces(id: string, params: Record<string, string>): { vertices: V3[]; faces: V3[][] } {
  const built = sceneFromTemplate(id, params);
  if (!built.ok) throw new Error(`${id}: ${built.error}`);
  const geometry = computeFigure(built.scene, resolveScene(built.scene));
  return {
    vertices: geometry.points.filter((candidate) => candidate.role === 'vertex').map((candidate) => candidate.position),
    faces: geometry.faces.map((face) => face.positions),
  };
}

/* ───────────────────────── the independent numeric oracle ───────────────────────── */

const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec): number => Math.sqrt(dot(a, a));
const distance = (a: Vec, b: Vec): number => norm(sub(a, b));

/** Heron's formula: side lengths only, no vector algebra at all. */
function heron(a: Vec, b: Vec, c: Vec): number {
  const [x, y, z] = [distance(a, b), distance(b, c), distance(c, a)];
  const s = (x + y + z) / 2;
  return Math.sqrt(Math.max(0, s * (s - x) * (s - y) * (s - z)));
}

/** Area of a convex planar polygon as the sum of its fan triangles, each by Heron. */
function oracleFaceArea(face: readonly Vec[]): number {
  let area = 0;
  for (let i = 1; i + 1 < face.length; i += 1) area += heron(face[0], face[i], face[i + 1]);
  return area;
}

function oracleSurface(faces: readonly Vec[][]): number {
  return faces.reduce((sum, face) => sum + oracleFaceArea(face), 0);
}

/**
 * The volume as a school lesson computes it: the solid split into pyramids standing on
 * its faces, each contributing ⅓·S·h from the interior point they share.
 */
function oracleVolume(faces: readonly Vec[][]): number {
  const corners = faces.flat();
  const inside: Vec = [0, 1, 2].map((axis) => corners.reduce((sum, corner) => sum + corner[axis], 0) / corners.length) as Vec;
  let volume = 0;
  for (const face of faces) {
    const raw = cross(sub(face[1], face[0]), sub(face[2], face[0]));
    const length = norm(raw);
    if (length === 0) continue;
    const unit: Vec = [raw[0] / length, raw[1] / length, raw[2] / length];
    volume += (oracleFaceArea(face) * Math.abs(dot(sub(face[0], inside), unit))) / 3;
  }
  return volume;
}

const numeric = (faces: readonly (readonly V3[])[]): Vec[][] => faces.map((face) => face.map((corner) => vApprox(corner)));

/* ───────────────────────────── the sweep of figures ───────────────────────────── */

const EDGES = ['1', '2', '3', '4', '5', '7', '1/2', '3/2', '10'];

/** Every template that has a volume, over a grid of its own parameters. */
function sweep(): { name: string; faces: V3[][]; vertices: V3[]; volume: number | null; surface: number | null }[] {
  const cases: ReturnType<typeof sweep> = [];
  const add = (name: string, id: string, params: Record<string, string>, volume: number | null, surface: number | null) => {
    const { faces, vertices } = templateFaces(id, params);
    cases.push({ name, faces, vertices, volume, surface });
  };

  for (const a of EDGES) {
    const edge = Number(parseExactNumber(a));
    add(`cube a=${a}`, 'cube', { a }, edge ** 3, 6 * edge ** 2);
    // A regular tetrahedron: V = a³/(6√2), S = √3·a².
    add(`tetrahedron a=${a}`, 'tetrahedron', { a }, edge ** 3 / (6 * Math.SQRT2), Math.sqrt(3) * edge ** 2);
    // A regular octahedron: V = √2·a³/3, S = 2√3·a².
    add(`octahedron a=${a}`, 'octahedron', { a }, (Math.SQRT2 * edge ** 3) / 3, 2 * Math.sqrt(3) * edge ** 2);
  }

  for (const a of ['1', '2', '5', '3/2']) {
    for (const b of ['1', '3', '7']) {
      for (const c of ['2', '4', '1/2']) {
        const [x, y, z] = [a, b, c].map(parseExactNumber);
        add(`box ${a}×${b}×${c}`, 'box', { a, b, c }, x * y * z, 2 * (x * y + y * z + z * x));
      }
    }
  }

  // Every n-gon base the templates can place exactly (`SUPPORTED_NGONS`).
  for (const n of SUPPORTED_NGONS.map(String)) {
    const sides = Number(n);
    for (const a of ['1', '2', '3', '5/2']) {
      for (const h of ['1', '4', '7', '1/2']) {
        const [side, height] = [a, h].map(parseExactNumber);
        // A regular n-gon of side `a` has area n·a²/(4·tan(π/n)).
        const base = (sides * side ** 2) / (4 * Math.tan(Math.PI / sides));
        add(`prism n=${n} a=${a} h=${h}`, 'prism', { n, a, h }, base * height, 2 * base + sides * side * height);
        // The apothem gives the slant height of a regular pyramid's lateral face.
        const apothem = side / (2 * Math.tan(Math.PI / sides));
        const slant = Math.hypot(apothem, height);
        add(`pyramid n=${n} a=${a} h=${h}`, 'pyramid', { n, a, h }, (base * height) / 3, base + (sides * side * slant) / 2);
      }
    }
  }
  return cases;
}

function parseExactNumber(value: string): number {
  return radToNumber(parseExact(value));
}

const FIGURES = sweep();

/* ─────────────────────────────────── the checks ─────────────────────────────────── */

describe('exact volume and surface of a polyhedron over the whole sweep', () => {
  it('matches the school closed form of every template at every size', () => {
    for (const figure of FIGURES) {
      const measures = measuresOfPolyhedron(figure.faces);
      expect(measures, figure.name).not.toBeNull();
      if (!measures) continue;
      expect(radToNumber(measures.volume) / (figure.volume as number), figure.name).toBeCloseTo(1, 9);
      expect(measures.surface.approx / (figure.surface as number), figure.name).toBeCloseTo(1, 9);
    }
  });

  it('matches an independent numeric decomposition into pyramids over the faces', () => {
    for (const figure of FIGURES) {
      const measures = measuresOfPolyhedron(figure.faces);
      if (!measures) throw new Error(figure.name);
      const flat = numeric(figure.faces);
      expect(radToNumber(measures.volume) / oracleVolume(flat), figure.name).toBeCloseTo(1, 9);
      expect(measures.surface.approx / oracleSurface(flat), figure.name).toBeCloseTo(1, 9);
    }
  });

  it('measures every single face against Heron, not only their total', () => {
    for (const figure of FIGURES) {
      const measures = measuresOfPolyhedron(figure.faces);
      if (!measures) throw new Error(figure.name);
      for (const face of measures.faces) {
        expect(face.area.approx / oracleFaceArea(face.polygon.map((corner) => vApprox(corner))), figure.name).toBeCloseTo(1, 9);
      }
    }
  });

  it('sums genuine volumes: every tetrahedron of the decomposition is positive and they add to the whole', () => {
    for (const figure of FIGURES) {
      const measures = measuresOfPolyhedron(figure.faces);
      if (!measures) throw new Error(figure.name);
      // A cancellation of larger signed pieces would still give the right total; the
      // displayed argument would then be a fiction. Each listed piece must be a volume,
      // both the pyramid over a face and every tetrahedron it is measured by.
      for (const piece of measures.pyramids) {
        expect(radSign(piece.volume), figure.name).toBe(1);
        for (const part of piece.tetrahedra) expect(radSign(part.volume), figure.name).toBe(1);
        const fan = piece.tetrahedra.reduce((sum, part) => sum + radToNumber(part.volume), 0);
        expect(fan / radToNumber(piece.volume), figure.name).toBeCloseTo(1, 12);
      }
      // A pyramid stands on a face the apex misses, so no face is counted twice over.
      expect(new Set(measures.pyramids.map((piece) => piece.face)).size).toBe(measures.pyramids.length);
      const parts = measures.pyramids.reduce((sum, piece) => sum + radToNumber(piece.volume), 0);
      expect(parts / radToNumber(measures.volume), figure.name).toBeCloseTo(1, 12);
      // The apex belongs to the figure, and the faces it lies on are left out.
      expect(
        measures.faces.some((face) =>
          face.polygon.some((corner) => vApprox(corner).every((value, axis) => value === vApprox(measures.apex)[axis])),
        ),
        figure.name,
      ).toBe(true);
    }
  });
});

/**
 * A smaller selection for the tests that rebuild the hull three more times per figure.
 * One entry per shape the templates can make, at two sizes: the property under test is
 * about the transform, and a third cube adds hull work rather than coverage.
 */
const TRANSFORMED: { name: string; vertices: V3[] }[] = [
  ['cube', { a: '2' }],
  ['cube', { a: '3/2' }],
  ['tetrahedron', { a: '4' }],
  ['octahedron', { a: '2' }],
  ['box', { a: '2', b: '3', c: '5' }],
  ['box', { a: '1/2', b: '7', c: '1' }],
  ...SUPPORTED_NGONS.flatMap((n) => [
    ['prism', { n: String(n), a: '2', h: '3' }] as const,
    ['pyramid', { n: String(n), a: '2', h: '5/2' }] as const,
  ]),
].map(([id, params]) => ({
  name: `${id} ${Object.entries(params)
    .map(([key, value]) => `${key}=${value}`)
    .join(' ')}`,
  vertices: templateFaces(id as string, params as Record<string, string>).vertices,
}));

describe('the measurements do not depend on where the figure stands', () => {
  const move = (points: readonly V3[], by: V3): V3[] => points.map((p) => v3(radAdd(p.x, by.x), radAdd(p.y, by.y), radAdd(p.z, by.z)));
  const mirror = (points: readonly V3[]): V3[] => points.map((p) => v3(p.y, p.x, p.z));
  const scaleBy = (points: readonly V3[], factor: Rad): V3[] =>
    points.map((p) => v3(radMul(p.x, factor), radMul(p.y, factor), radMul(p.z, factor)));

  it('is unchanged by translation and by a reflection, and follows a rescaling exactly', () => {
    for (const figure of TRANSFORMED) {
      const base = measuresOfPolyhedron(hullFaces(figure.vertices));
      if (!base) throw new Error(figure.name);

      const moved = measuresOfPolyhedron(hullFaces(move(figure.vertices, point('7', '-3', '11/2'))));
      expect(moved, figure.name).not.toBeNull();
      expect(radToNumber(moved!.volume) / radToNumber(base.volume), `translation ${figure.name}`).toBeCloseTo(1, 12);
      expect(moved!.surface.approx / base.surface.approx, `translation ${figure.name}`).toBeCloseTo(1, 12);

      // Swapping two axes reverses orientation: an unguarded signed sum would answer
      // with a negative volume here.
      const reflected = measuresOfPolyhedron(hullFaces(mirror(figure.vertices)));
      expect(radSign(reflected!.volume), `reflection ${figure.name}`).toBe(1);
      expect(radToNumber(reflected!.volume) / radToNumber(base.volume), `reflection ${figure.name}`).toBeCloseTo(1, 12);
      expect(reflected!.surface.approx / base.surface.approx, `reflection ${figure.name}`).toBeCloseTo(1, 12);

      const bigger = measuresOfPolyhedron(hullFaces(scaleBy(figure.vertices, exact('3/2'))));
      expect(radToNumber(bigger!.volume) / (radToNumber(base.volume) * 3.375), `similarity ${figure.name}`).toBeCloseTo(1, 12);
      expect(bigger!.surface.approx / (base.surface.approx * 2.25), `similarity ${figure.name}`).toBeCloseTo(1, 12);
    }
  });
});

describe('what has no volume, and what does not change one', () => {
  const cube = [
    point('0', '0', '0'),
    point('2', '0', '0'),
    point('2', '2', '0'),
    point('0', '2', '0'),
    point('0', '0', '2'),
    point('2', '0', '2'),
    point('2', '2', '2'),
    point('0', '2', '2'),
  ];

  it('refuses a figure whose hull could not be built', () => {
    // Four points in one plane: the hull reports the failure and hands over no faces.
    const flat = convexHullFaces(
      [point('0', '0', '0'), point('1', '0', '0'), point('0', '1', '0'), point('1', '1', '0')].map((position, index) => ({
        id: String(index),
        position,
      })),
    );
    expect(flat.warning).not.toBeNull();
    expect(measuresOfPolyhedron([])).toBeNull();
    expect(figureMeasures([], PLAIN_SCALE)).toEqual([]);
  });

  it('ignores a vertex that lies inside a face', () => {
    const hull = convexHullFaces([...cube, point('1', '1', '0')].map((position, index) => ({ id: String(index), position })));
    expect(hull.onFace).toEqual(['8']);
    const measures = measuresOfPolyhedron(hullFaces([...cube, point('1', '1', '0')]));
    expect(radToNumber(measures!.volume)).toBeCloseTo(8, 12);
    expect(measures!.surface.approx).toBeCloseTo(24, 12);
  });

  it('ignores a vertex strictly inside the body', () => {
    const measures = measuresOfPolyhedron(hullFaces([...cube, point('1', '1', '1')]));
    expect(radToNumber(measures!.volume)).toBeCloseTo(8, 12);
    expect(measures!.surface.approx).toBeCloseTo(24, 12);
  });

  it('keeps a nearly flat tetrahedron exactly, without rounding it away', () => {
    for (const thickness of ['1/1000', '1/100000', '1/1000000000']) {
      const measures = measuresOfPolyhedron(
        hullFaces([point('0', '0', '0'), point('6', '0', '0'), point('0', '6', '0'), point('0', '0', thickness)]),
      );
      // V = ⅙·6·6·t = 6t, and it is a rational number rather than a rounded zero.
      const expected = 6 * parseExactNumber(thickness);
      expect(radSign(measures!.volume)).toBe(1);
      expect(radToNumber(measures!.volume) / expected).toBeCloseTo(1, 12);
    }
  });
});

describe('the panel and the exact core write down the same figure', () => {
  it('reports the volume and the total surface of the figure, both exact', () => {
    const { faces } = templateFaces('cube', { a: '4' });
    expect(figureMeasures(faces, PLAIN_SCALE)).toEqual([
      { label: 'Объём', value: '64' },
      { label: 'Площадь полной поверхности', value: '96' },
    ]);
  });

  it('writes an irrational surface exactly, with its decimal behind ≈', () => {
    const { faces } = templateFaces('tetrahedron', { a: '2' });
    const [volume, surface] = figureMeasures(faces, PLAIN_SCALE);
    expect(volume.value).toBe('2√2/3 ≈ 0,9428');
    expect(surface.value).toBe('4√3 ≈ 6,9282');
  });
});
