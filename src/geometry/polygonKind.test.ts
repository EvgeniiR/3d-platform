import { describe, expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { radAdd, radMulRat } from '../math/rad';
import { type Rat, rat } from '../math/rational';
import { type V3, v3, v3int, vAdd, vApprox } from '../math/vec3';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { classifyPolygon, polygonKindLabel, polygonName, type PolygonKind, type PolygonKindCode } from './polygonKind';
import { crossSection, planeFromPoints } from './section';

/** Shapes in exact coordinates: [code, corners in traversal order]. */
const shapes: [PolygonKindCode, V3[]][] = [
  ['equilateral-triangle', [v3int(1, 0, 0), v3int(0, 1, 0), v3int(0, 0, 1)]],
  ['isosceles-right-triangle', [v3int(0, 0, 0), v3int(2, 0, 0), v3int(0, 2, 0)]],
  ['isosceles-triangle', [v3int(0, 0, 0), v3int(4, 0, 0), v3int(2, 3, 0)]],
  ['right-triangle', [v3int(0, 0, 0), v3int(4, 0, 0), v3int(0, 3, 0)]],
  ['scalene-triangle', [v3int(0, 0, 0), v3int(4, 0, 0), v3int(1, 3, 0)]],
  ['square', [v3int(0, 0, 0), v3int(3, 0, 0), v3int(3, 3, 0), v3int(0, 3, 0)]],
  ['rectangle', [v3int(0, 0, 0), v3int(4, 0, 0), v3int(4, 3, 0), v3int(0, 3, 0)]],
  ['rhombus', [v3int(3, 0, 0), v3int(0, 4, 0), v3int(-3, 0, 0), v3int(0, -4, 0)]],
  ['parallelogram', [v3int(0, 0, 0), v3int(4, 0, 0), v3int(5, 2, 0), v3int(1, 2, 0)]],
  ['isosceles-trapezoid', [v3int(0, 0, 0), v3int(6, 0, 0), v3int(4, 2, 0), v3int(2, 2, 0)]],
  ['right-trapezoid', [v3int(0, 0, 0), v3int(6, 0, 0), v3int(4, 2, 0), v3int(0, 2, 0)]],
  ['trapezoid', [v3int(0, 0, 0), v3int(6, 0, 0), v3int(4, 2, 0), v3int(1, 2, 0)]],
  // A kite (adjacent sides equal in pairs) has no school name.
  ['quadrilateral', [v3int(-1, 0, 0), v3int(0, -1, 0), v3int(3, 0, 0), v3int(0, 1, 0)]],
  ['quadrilateral', [v3int(0, 0, 0), v3int(4, 0, 0), v3int(5, 3, 0), v3int(1, 2, 0)]],
  ['regular-polygon', [v3int(1, -1, 0), v3int(1, 0, -1), v3int(0, 1, -1), v3int(-1, 1, 0), v3int(-1, 0, 1), v3int(0, -1, 1)]],
  ['polygon', [v3int(0, 0, 0), v3int(4, 0, 0), v3int(5, 2, 0), v3int(2, 4, 0), v3int(-1, 2, 0)]],
  ['polygon', [v3int(0, 0, 0), v3int(4, 0, 0), v3int(6, 2, 0), v3int(5, 4, 0), v3int(2, 5, 0), v3int(-1, 3, 0)]],
];

type Matrix = Rat[][];
const r = (n: number, d = 1): Rat => rat(n, d);
const apply = (m: Matrix, p: V3): V3 => {
  const row = (k: number) => radAdd(radAdd(radMulRat(p.x, m[k][0]), radMulRat(p.y, m[k][1])), radMulRat(p.z, m[k][2]));
  return v3(row(0), row(1), row(2));
};

function placements(): { name: string; matrix: Matrix; shift: V3 }[] {
  const zero = v3int(0, 0, 0);
  const list: { name: string; matrix: Matrix; shift: V3 }[] = [];
  const perms = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ];
  for (const perm of perms) {
    for (let mask = 0; mask < 8; mask += 1) {
      const matrix: Matrix = [0, 1, 2].map((row) => [0, 1, 2].map((col) => (perm[row] === col ? r(mask & (1 << row) ? -1 : 1) : r(0))));
      list.push({ name: `perm ${perm.join('')} signs ${mask}`, matrix, shift: zero });
    }
  }
  const c = r(3, 5),
    s = r(4, 5),
    o = r(0),
    one = r(1);
  list.push({
    name: 'rotate x',
    matrix: [
      [one, o, o],
      [o, c, rat(-4, 5)],
      [o, s, c],
    ],
    shift: zero,
  });
  list.push({
    name: 'rotate y',
    matrix: [
      [c, o, s],
      [o, one, o],
      [rat(-4, 5), o, c],
    ],
    shift: zero,
  });
  list.push({
    name: 'rotate z',
    matrix: [
      [c, rat(-4, 5), o],
      [s, c, o],
      [o, o, one],
    ],
    shift: zero,
  });
  const identity: Matrix = [
    [one, o, o],
    [o, one, o],
    [o, o, one],
  ];
  list.push({ name: 'translate', matrix: identity, shift: v3int(7, -3, 11) });
  list.push({
    name: 'rotate z and translate',
    matrix: [
      [c, rat(-4, 5), o],
      [s, c, o],
      [o, o, one],
    ],
    shift: v3(parseExact('1/3'), parseExact('-5/2'), parseExact('4')),
  });
  return list;
}

const sorted = (list: number[][]): number[][] => list.map((g) => [...g].sort((a, b) => a - b)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);

/** The evidence of the original polygon expressed in the indices of p'_i = p_{perm[i]}. */
function remap(kind: PolygonKind, perm: number[]): Pick<PolygonKind, 'parallelSides' | 'equalSides' | 'rightAngles'> {
  const n = perm.length;
  const corner = (j: number): number => perm.indexOf(j);
  const side = (j: number): number => {
    for (let i = 0; i < n; i += 1) {
      const a = perm[i],
        b = perm[(i + 1) % n];
      if ((a === j && b === (j + 1) % n) || (b === j && a === (j + 1) % n)) return i;
    }
    throw new Error('no side');
  };
  return {
    parallelSides: sorted(kind.parallelSides.map(([i, j]) => [side(i), side(j)])) as [number, number][],
    equalSides: sorted(kind.equalSides.map((g) => g.map(side))),
    rightAngles: kind.rightAngles.map(corner).sort((a, b) => a - b),
  };
}

describe('classifyPolygon on constructed shapes', () => {
  const places = placements();
  it.each(shapes.map((shape, index) => [index, shape[0]] as const))(
    'shape %i (%s) keeps its code and evidence under every placement, start corner and orientation',
    (index) => {
      const [code, corners] = shapes[index];
      const base = classifyPolygon(corners);
      expect(base.code).toBe(code);
      expect(base.corners).toBe(corners.length);
      const n = corners.length;
      for (const place of places) {
        const moved = corners.map((p) => vAdd(apply(place.matrix, p), place.shift));
        for (const reverse of [false, true]) {
          for (let start = 0; start < n; start += 1) {
            const perm = Array.from({ length: n }, (_, i) => (reverse ? (start - i + n * 2) % n : (start + i) % n));
            const kind = classifyPolygon(perm.map((k) => moved[k]));
            const context = `${place.name} reverse=${reverse} start=${start}`;
            expect(kind.code, context).toBe(code);
            const expected = remap(base, perm);
            expect(sorted(kind.parallelSides), context).toEqual(expected.parallelSides);
            expect(sorted(kind.equalSides), context).toEqual(expected.equalSides);
            expect(
              [...kind.rightAngles].sort((a, b) => a - b),
              context,
            ).toEqual(expected.rightAngles);
          }
        }
      }
    },
  );

  it('every code of the type is built by some shape', () => {
    const built = new Set(shapes.map(([code]) => code));
    for (const code of [
      'equilateral-triangle',
      'isosceles-right-triangle',
      'isosceles-triangle',
      'right-triangle',
      'scalene-triangle',
      'square',
      'rectangle',
      'rhombus',
      'parallelogram',
      'isosceles-trapezoid',
      'right-trapezoid',
      'trapezoid',
      'quadrilateral',
      'regular-polygon',
      'polygon',
    ]) {
      expect(built.has(code as PolygonKindCode), code).toBe(true);
    }
  });

  it('records the deciding facts', () => {
    expect(classifyPolygon(shapes[5][1])).toMatchObject({
      parallelSides: [
        [0, 2],
        [1, 3],
      ],
      equalSides: [[0, 1, 2, 3]],
      rightAngles: [0, 1, 2, 3],
    });
    expect(classifyPolygon(shapes[9][1])).toMatchObject({ parallelSides: [[0, 2]], equalSides: [[1, 3]], rightAngles: [] });
  });

  it('does not let a near miss decide a name', () => {
    // Legs differ by one part in a million: an ordinary trapezoid, not an isosceles one.
    const base = [v3int(0, 0, 0), v3int(1000000, 0, 0), v3int(999999, 1000000, 0), v3int(1, 1000000, 0)];
    expect(classifyPolygon(base).code).toBe('isosceles-trapezoid');
    const shifted = [base[0], base[1], v3int(999999, 1000000, 0), v3int(2, 1000000, 0)];
    expect(classifyPolygon(shifted).code).toBe('trapezoid');
  });
});

describe('labels', () => {
  it('names every kind in Russian', () => {
    const labels = shapes.map(([, corners]) => polygonKindLabel(classifyPolygon(corners)));
    expect(labels).toEqual([
      'равносторонний треугольник',
      'равнобедренный прямоугольный треугольник',
      'равнобедренный треугольник',
      'прямоугольный треугольник',
      'разносторонний треугольник',
      'квадрат',
      'прямоугольник',
      'ромб',
      'параллелограмм',
      'равнобедренная трапеция',
      'прямоугольная трапеция',
      'трапеция',
      'четырёхугольник',
      'четырёхугольник',
      'правильный шестиугольник',
      'пятиугольник',
      'шестиугольник',
    ]);
    expect(polygonName(9)).toBe('9-угольник');
  });
});

// ---------------------------------------------------------------- the sweep over sections

type P = [number, number, number];
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: P, b: P): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: P, b: P): P => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The float reference: the same school rules, decided with a tolerance written here. */
function floatCode(polygon: P[]): PolygonKindCode {
  const n = polygon.length;
  const side = polygon.map((p, i) => sub(polygon[(i + 1) % n], p));
  const scale = Math.max(...side.map((s) => Math.sqrt(dot(s, s))));
  const eps = 1e-9;
  const eqLen = (i: number, j: number) => Math.abs(dot(side[i], side[i]) - dot(side[j], side[j])) < eps * scale * scale;
  const par = (i: number, j: number) => {
    const c = cross(side[i], side[j]);
    return Math.sqrt(dot(c, c)) < eps * scale * scale;
  };
  const perp = (a: P, b: P) => Math.abs(dot(a, b)) < eps * scale * scale;
  const right = side.some((s, i) => perp(side[(i + n - 1) % n], s));
  if (n === 3) {
    const two = eqLen(0, 1) || eqLen(1, 2) || eqLen(0, 2);
    if (eqLen(0, 1) && eqLen(1, 2)) return 'equilateral-triangle';
    if (two && right) return 'isosceles-right-triangle';
    if (two) return 'isosceles-triangle';
    return right ? 'right-triangle' : 'scalene-triangle';
  }
  if (n === 4) {
    const a = par(0, 2),
      b = par(1, 3);
    if (a && b) return right && eqLen(0, 1) ? 'square' : right ? 'rectangle' : eqLen(0, 1) ? 'rhombus' : 'parallelogram';
    if (a || b) {
      const [l0, l1, base] = a ? [1, 3, 0] : [0, 2, 1];
      if (eqLen(l0, l1)) return 'isosceles-trapezoid';
      return perp(side[l0], side[base]) || perp(side[l1], side[base]) ? 'right-trapezoid' : 'trapezoid';
    }
    return 'quadrilateral';
  }
  const diag = polygon.map((p, i) => {
    const d = sub(polygon[(i + 2) % n], p);
    return dot(d, d);
  });
  const regular = side.every((_, i) => eqLen(0, i)) && diag.every((d) => Math.abs(d - diag[0]) < eps * scale * scale);
  return regular ? 'regular-polygon' : 'polygon';
}

function spread<T>(list: readonly T[], cap: number): T[] {
  if (list.length <= cap) return [...list];
  const index = list.map((_, i) => i);
  let state = 20260930;
  const next = (): number => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let i = index.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    [index[i], index[j]] = [index[j], index[i]];
  }
  return index
    .slice(0, cap)
    .sort((a, b) => a - b)
    .map((i) => list[i]);
}

const bodies: [string, string, Record<string, string>][] = [
  ['cube a=6', 'cube', { a: '6' }],
  ['box 4x3x5', 'box', { a: '4', b: '3', c: '5' }],
  ['prism n=3', 'prism', { n: '3', a: '2', h: '5' }],
  ['prism n=6', 'prism', { n: '6', a: '2', h: '5' }],
  ['pyramid n=3', 'pyramid', { n: '3', a: '6', h: '4' }],
  ['pyramid n=4', 'pyramid', { n: '4', a: '6', h: '6' }],
  ['tetrahedron', 'tetrahedron', { a: '4' }],
];

describe('every section polygon agrees with the float classification', () => {
  it.each(bodies)('%s', (_name, template, params) => {
    const built = sceneFromTemplate(template, params);
    if (!built.ok) throw new Error(built.error);
    const figure = computeFigure(built.scene, resolveScene(built.scene));
    const faces = figure.faces.map((face) => [...face.positions]);
    const vertices: V3[] = [];
    const known = (p: V3) => vertices.some((q) => vApprox(q).every((c, i) => Math.abs(c - vApprox(p)[i]) < 1e-9));
    for (const face of faces) for (const p of face) if (!known(p)) vertices.push(p);
    const mids: V3[] = [];
    for (const face of faces) {
      face.forEach((p, i) => {
        const q = face[(i + 1) % face.length];
        const mid = v3(
          radMulRat(radAdd(p.x, q.x), rat(1, 2)),
          radMulRat(radAdd(p.y, q.y), rat(1, 2)),
          radMulRat(radAdd(p.z, q.z), rat(1, 2)),
        );
        if (!known(mid) && !mids.some((m) => vApprox(m).every((c, k) => Math.abs(c - vApprox(mid)[k]) < 1e-9))) mids.push(mid);
      });
    }
    const points = [...vertices, ...mids];
    const triples: [V3, V3, V3][] = [];
    for (let i = 0; i < points.length; i += 1)
      for (let j = i + 1; j < points.length; j += 1)
        for (let k = j + 1; k < points.length; k += 1) triples.push([points[i], points[j], points[k]]);
    const seen = new Map<PolygonKindCode, number>();
    let checked = 0;
    for (const [a, b, c] of spread(triples, 500)) {
      const plane = planeFromPoints(a, b, c);
      if (!plane) continue;
      const cut = crossSection(faces, plane);
      if (!cut.ok || cut.section.kind !== 'polygon') continue;
      const polygon = cut.section.polygon;
      const kind = classifyPolygon(polygon);
      expect(kind.code).toBe(floatCode(polygon.map((p) => vApprox(p))));
      seen.set(kind.code, (seen.get(kind.code) ?? 0) + 1);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(50);
  });
});
