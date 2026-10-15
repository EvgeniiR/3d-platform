/**
 * Constructed polyhedra in exact coordinates — one or more of every kind of the classifier —
 * with the placements and vertex orders the classifier is swept over. Shared by the tests of
 * the classifier and of the solution that argues its name.
 */
import { parseExact } from '../math/parse';
import { radAdd, radMulRat, radSqrtRat, RAD_ONE } from '../math/rad';
import { rat, type Rat } from '../math/rational';
import { type V3, v3, v3int, vAdd } from '../math/vec3';
import type { PolyhedronKindCode } from './polyhedronKind';

const sqrt3 = radSqrtRat(rat(3, 1));
/** The point (x, y*sqrt(3), z). */
const rt = (x: number, y: number, z: number): V3 =>
  v3(radMulRat(RAD_ONE, rat(x, 1)), radMulRat(sqrt3, rat(y, 1)), radMulRat(RAD_ONE, rat(z, 1)));

export const ring = (points: [number, number][], z: number): V3[] => points.map(([x, y]) => v3int(x, y, z));
const shifted = (points: V3[], by: V3): V3[] => points.map((p) => vAdd(p, by));
const hexagon = (z: number): V3[] => [rt(2, 0, z), rt(1, 1, z), rt(-1, 1, z), rt(-2, 0, z), rt(-1, -1, z), rt(1, -1, z)];
const pentagon: [number, number][] = [
  [0, 0],
  [4, 0],
  [5, 2],
  [2, 4],
  [-1, 2],
];
const irregularHexagon: [number, number][] = [
  [0, 0],
  [4, 0],
  [6, 2],
  [5, 4],
  [2, 5],
  [-1, 3],
];

/** [expected code, expected n, vertices, apex when the kind has a single one]. */
export const bodies: { name: string; code: PolyhedronKindCode; n: number; points: V3[]; apex?: V3 }[] = [
  {
    name: 'regular tetrahedron',
    code: 'regular-tetrahedron',
    n: 0,
    points: [v3int(1, 1, 1), v3int(1, -1, -1), v3int(-1, 1, -1), v3int(-1, -1, 1)],
  },
  { name: 'tetrahedron 4-3-5', code: 'tetrahedron', n: 0, points: [v3int(0, 0, 0), v3int(4, 0, 0), v3int(0, 3, 0), v3int(0, 0, 5)] },
  { name: 'tetrahedron skew', code: 'tetrahedron', n: 0, points: [v3int(0, 0, 0), v3int(1, 0, 0), v3int(0, 2, 0), v3int(1, 1, 3)] },
  {
    name: 'regular triangular pyramid',
    code: 'regular-triangular-pyramid',
    n: 3,
    points: [v3int(3, 0, 0), v3int(0, 3, 0), v3int(0, 0, 3), v3int(4, 4, 4)],
    apex: v3int(4, 4, 4),
  },
  {
    name: 'equilateral base, apex off-centre',
    code: 'tetrahedron',
    n: 0,
    points: [v3int(3, 0, 0), v3int(0, 3, 0), v3int(0, 0, 3), v3int(5, 5, 0)],
  },
  {
    name: 'regular quadrangular pyramid',
    code: 'regular-pyramid',
    n: 4,
    points: [
      ...ring(
        [
          [2, 2],
          [-2, 2],
          [-2, -2],
          [2, -2],
        ],
        0,
      ),
      v3int(0, 0, 3),
    ],
    apex: v3int(0, 0, 3),
  },
  {
    name: 'square pyramid over a base vertex',
    code: 'pyramid',
    n: 4,
    points: [
      ...ring(
        [
          [2, 2],
          [-2, 2],
          [-2, -2],
          [2, -2],
        ],
        0,
      ),
      v3int(2, 2, 3),
    ],
    apex: v3int(2, 2, 3),
  },
  {
    name: 'rectangle pyramid',
    code: 'pyramid',
    n: 4,
    points: [
      ...ring(
        [
          [0, 0],
          [6, 0],
          [6, 4],
          [0, 4],
        ],
        0,
      ),
      v3int(3, 2, 5),
    ],
    apex: v3int(3, 2, 5),
  },
  { name: 'pentagonal pyramid', code: 'pyramid', n: 5, points: [...ring(pentagon, 0), v3int(1, 1, 3)], apex: v3int(1, 1, 3) },
  { name: 'regular hexagonal pyramid', code: 'regular-pyramid', n: 6, points: [...hexagon(0), rt(0, 0, 3)], apex: rt(0, 0, 3) },
  { name: 'hexagonal pyramid over a base vertex', code: 'pyramid', n: 6, points: [...hexagon(0), rt(2, 0, 3)], apex: rt(2, 0, 3) },
  {
    name: 'cube',
    code: 'cube',
    n: 4,
    points: [
      ...ring(
        [
          [0, 0],
          [2, 0],
          [2, 2],
          [0, 2],
        ],
        0,
      ),
      ...ring(
        [
          [0, 0],
          [2, 0],
          [2, 2],
          [0, 2],
        ],
        2,
      ),
    ],
  },
  {
    name: 'square prism 4x4x7',
    code: 'regular-prism',
    n: 4,
    points: [
      ...ring(
        [
          [0, 0],
          [4, 0],
          [4, 4],
          [0, 4],
        ],
        0,
      ),
      ...ring(
        [
          [0, 0],
          [4, 0],
          [4, 4],
          [0, 4],
        ],
        7,
      ),
    ],
  },
  {
    name: 'box 2x3x5',
    code: 'rectangular-parallelepiped',
    n: 4,
    points: [
      ...ring(
        [
          [0, 0],
          [2, 0],
          [2, 3],
          [0, 3],
        ],
        0,
      ),
      ...ring(
        [
          [0, 0],
          [2, 0],
          [2, 3],
          [0, 3],
        ],
        5,
      ),
    ],
  },
  {
    name: 'right parallelepiped, parallelogram base',
    code: 'right-parallelepiped',
    n: 4,
    points: [
      ...ring(
        [
          [0, 0],
          [4, 0],
          [5, 2],
          [1, 2],
        ],
        0,
      ),
      ...ring(
        [
          [0, 0],
          [4, 0],
          [5, 2],
          [1, 2],
        ],
        3,
      ),
    ],
  },
  {
    name: 'right parallelepiped, rhombus base',
    code: 'right-parallelepiped',
    n: 4,
    points: [
      ...ring(
        [
          [3, 0],
          [0, 4],
          [-3, 0],
          [0, -4],
        ],
        0,
      ),
      ...ring(
        [
          [3, 0],
          [0, 4],
          [-3, 0],
          [0, -4],
        ],
        2,
      ),
    ],
  },
  {
    name: 'oblique parallelepiped',
    code: 'parallelepiped',
    n: 4,
    points: [
      ...ring(
        [
          [0, 0],
          [4, 0],
          [5, 2],
          [1, 2],
        ],
        0,
      ),
      ...shifted(
        ring(
          [
            [0, 0],
            [4, 0],
            [5, 2],
            [1, 2],
          ],
          3,
        ),
        v3int(1, 1, 0),
      ),
    ],
  },
  {
    name: 'sheared box (integer shear)',
    code: 'parallelepiped',
    n: 4,
    points: [
      ...ring(
        [
          [0, 0],
          [4, 0],
          [4, 3],
          [0, 3],
        ],
        0,
      ),
      ...shifted(
        ring(
          [
            [0, 0],
            [4, 0],
            [4, 3],
            [0, 3],
          ],
          3,
        ),
        v3(parseExact('1'), parseExact('1'), parseExact('0')),
      ),
    ],
  },
  {
    name: 'sheared box, half-integer shear',
    code: 'parallelepiped',
    n: 4,
    points: [
      ...ring(
        [
          [0, 0],
          [4, 0],
          [4, 3],
          [0, 3],
        ],
        0,
      ),
      ...shifted(
        ring(
          [
            [0, 0],
            [4, 0],
            [4, 3],
            [0, 3],
          ],
          2,
        ),
        v3(parseExact('1/2'), parseExact('-3/2'), parseExact('0')),
      ),
    ],
  },
  {
    name: 'right triangular prism',
    code: 'right-prism',
    n: 3,
    points: [
      ...ring(
        [
          [0, 0],
          [4, 0],
          [0, 3],
        ],
        0,
      ),
      ...ring(
        [
          [0, 0],
          [4, 0],
          [0, 3],
        ],
        5,
      ),
    ],
  },
  {
    name: 'oblique triangular prism',
    code: 'prism',
    n: 3,
    points: [
      ...ring(
        [
          [0, 0],
          [4, 0],
          [0, 3],
        ],
        0,
      ),
      ...shifted(
        ring(
          [
            [0, 0],
            [4, 0],
            [0, 3],
          ],
          4,
        ),
        v3int(1, 1, 0),
      ),
    ],
  },
  {
    name: 'regular triangular prism',
    code: 'regular-prism',
    n: 3,
    points: [v3int(3, 0, 0), v3int(0, 3, 0), v3int(0, 0, 3), v3int(4, 1, 1), v3int(1, 4, 1), v3int(1, 1, 4)],
  },
  {
    name: 'trapezoid prism',
    code: 'right-prism',
    n: 4,
    points: [
      ...ring(
        [
          [0, 0],
          [6, 0],
          [4, 2],
          [1, 2],
        ],
        0,
      ),
      ...ring(
        [
          [0, 0],
          [6, 0],
          [4, 2],
          [1, 2],
        ],
        3,
      ),
    ],
  },
  { name: 'regular hexagonal prism', code: 'regular-prism', n: 6, points: [...hexagon(0), ...hexagon(3)] },
  {
    name: 'right hexagonal prism, irregular base',
    code: 'right-prism',
    n: 6,
    points: [...ring(irregularHexagon, 0), ...ring(irregularHexagon, 2)],
  },
  { name: 'oblique hexagonal prism', code: 'prism', n: 6, points: [...hexagon(0), ...shifted(hexagon(0), v3int(1, 0, 3))] },
  {
    name: 'oblique regular-base hexagonal prism',
    code: 'prism',
    n: 6,
    points: [...ring(irregularHexagon, 0), ...shifted(ring(irregularHexagon, 0), v3int(1, 2, 3))],
  },
  {
    name: 'regular octahedron',
    code: 'regular-octahedron',
    n: 0,
    points: [v3int(1, 0, 0), v3int(-1, 0, 0), v3int(0, 1, 0), v3int(0, -1, 0), v3int(0, 0, 1), v3int(0, 0, -1)],
  },
  {
    name: 'octahedron 2-3-4',
    code: 'octahedron',
    n: 0,
    points: [v3int(2, 0, 0), v3int(-2, 0, 0), v3int(0, 3, 0), v3int(0, -3, 0), v3int(0, 0, 4), v3int(0, 0, -4)],
  },
  {
    name: 'triangular antiprism',
    code: 'octahedron',
    n: 0,
    points: [rt(2, 0, 0), rt(-1, 1, 0), rt(-1, -1, 0), rt(-2, 0, 1), rt(1, 1, 1), rt(1, -1, 1)],
  },
  { name: 'pentagonal bipyramid', code: 'polyhedron', n: 0, points: [...ring(pentagon, 0), v3int(1, 1, 3), v3int(1, 1, -3)] },
  {
    name: 'cube with a corner cut off',
    code: 'polyhedron',
    n: 0,
    points: [
      v3int(0, 0, 0),
      v3int(2, 0, 0),
      v3int(2, 2, 0),
      v3int(0, 2, 0),
      v3int(0, 0, 2),
      v3int(2, 0, 2),
      v3int(0, 2, 2),
      v3int(1, 2, 2),
      v3int(2, 2, 1),
      v3int(2, 1, 2),
    ],
  },
  {
    name: 'square bipyramid',
    code: 'octahedron',
    n: 0,
    points: [
      ...ring(
        [
          [2, 2],
          [-2, 2],
          [-2, -2],
          [2, -2],
        ],
        0,
      ),
      v3int(0, 0, 3),
      v3int(0, 0, -1),
    ],
  },
];

export type Matrix = Rat[][];
const r = (n: number, d = 1): Rat => rat(n, d);
export const apply = (m: Matrix, p: V3): V3 => {
  const row = (k: number) => radAdd(radAdd(radMulRat(p.x, m[k][0]), radMulRat(p.y, m[k][1])), radMulRat(p.z, m[k][2]));
  return v3(row(0), row(1), row(2));
};

export function placements(): { name: string; matrix: Matrix; shift: V3 }[] {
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

/** Orders of the vertex list: as given, reversed, rotated, and two pseudo-random shuffles. */
export function orders(n: number): number[][] {
  const identity = Array.from({ length: n }, (_, i) => i);
  const shuffle = (seed: number): number[] => {
    const list = [...identity];
    let state = seed;
    const next = (): number => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
    for (let i = n - 1; i > 0; i -= 1) {
      const j = Math.floor(next() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  return [identity, [...identity].reverse(), identity.map((i) => (i + 3) % n), shuffle(1), shuffle(2)];
}
