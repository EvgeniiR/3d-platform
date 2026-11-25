import { add, centroid, cross, dot, scale, sub, unit, type Vec } from '../../../geometry/vec';
import { mix, seg, smooth } from '../../fx/geo';

export const CUBE: readonly Vec[] = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [1, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [0, 1, 1],
  [1, 1, 1],
];
export const FACES = [
  [0, 2, 3, 1],
  [4, 5, 7, 6],
  [0, 1, 5, 4],
  [2, 6, 7, 3],
  [0, 4, 6, 2],
  [1, 3, 7, 5],
] as const;
const EDGES = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
] as const;
export const CENTRE: Vec = [0.5, 0.5, 0.5];
export const DIAGONAL: Vec = [1, 1, 1];
export const SWEEP_NORMAL: Vec = [2, 3, 4];
export const SWEEP_LEVELS = [0, 2, 3, 4, 5, 6, 7, 9] as const;
export const SWEEP_EXTENT = dot(SWEEP_NORMAL, CUBE[7]);
export const SWEEP_EXAMPLES = [
  { sides: 3, share: 1.55 / SWEEP_EXTENT },
  { sides: 4, share: 2.72 / SWEEP_EXTENT },
  { sides: 5, share: 3.74 / SWEEP_EXTENT },
  { sides: 6, share: 0.5 },
] as const;

export const EVENT_VERTEX = CUBE[2];
export const EVENT_FACE = FACES[3];
export const EVENT_LEVEL = dot(SWEEP_NORMAL, EVENT_VERTEX);
export const EVENT_SHARE = EVENT_LEVEL / SWEEP_EXTENT;
export const EVENT_STOPS = [
  { id: 'before', label: 'До вершины D', share: (EVENT_LEVEL - 0.38) / SWEEP_EXTENT },
  { id: 'at', label: 'Через вершину D', share: EVENT_SHARE },
  { id: 'after', label: 'За вершиной D', share: (EVENT_LEVEL + 0.67) / SWEEP_EXTENT },
] as const;

// The letters name the walk around the hexagon. P, Q and R are the only given points.
export const P: Vec = [1, 0.5, 0];
export const U: Vec = [0.5, 1, 0];
export const Q: Vec = [0, 1, 0.5];
export const V: Vec = [0, 0.5, 1];
export const R: Vec = [0.5, 0, 1];
export const W: Vec = [1, 0, 0.5];
export const HEX = [P, U, Q, V, R, W] as const;
export const Q0: Vec = [0, 1, 0];
export const R0: Vec = [0.5, 0, 0];
export const X: Vec = [-0.5, 2, 0];

/** True cross section of the displayed cube. At a vertex event three incident edges contribute one point. */
export function cubeSection(normal: Vec, level: number): Vec[] {
  const sides = CUBE.map((p) => dot(normal, p) - level);
  const cut = CUBE.filter((_, i) => sides[i] === 0);
  for (const [a, b] of EDGES) {
    if (sides[a] * sides[b] < 0) cut.push(mix(CUBE[a], CUBE[b], sides[a] / (sides[a] - sides[b])));
  }
  if (cut.length < 3) return cut;
  const base = centroid(cut);
  const axis = unit(cross(normal, Math.abs(normal[0]) < Math.abs(normal[2]) ? [1, 0, 0] : [0, 0, 1]))!;
  const other = unit(cross(normal, axis))!;
  const angle = (p: Vec) => {
    const d = sub(p, base);
    return Math.atan2(dot(d, other), dot(d, axis));
  };
  return cut.sort((a, b) => angle(a) - angle(b));
}

/** Intersect a cube face with an already clipped section, keeping the section's actual vertices. */
export function cubeFaceContact(contour: readonly Vec[], face: readonly number[]): Vec[] {
  const corner = CUBE[face[0]];
  const axis = corner.findIndex((coordinate, i) => face.every((index) => CUBE[index][i] === coordinate));
  return contour.filter((point) => point[axis] === corner[axis]);
}

// Vertex order and face winding stay fixed as the two solid halves move apart. Both carry the true cut face.
function clippedHalf(sign: number) {
  const vertices: Vec[] = [];
  const index = (p: Vec) => {
    const found = vertices.findIndex((v) => v.every((n, i) => n === p[i]));
    if (found !== -1) return found;
    vertices.push(p);
    return vertices.length - 1;
  };
  const faces: number[][] = [];
  for (const face of FACES) {
    const polygon: number[] = [];
    for (let i = 0; i < face.length; i++) {
      const a = CUBE[face[i]],
        b = CUBE[face[(i + 1) % face.length]];
      const sa = dot(DIAGONAL, a) - 1.5,
        sb = dot(DIAGONAL, b) - 1.5;
      if (sa * sign > 0) polygon.push(index(a));
      if (sa * sb < 0) polygon.push(index(mix(a, b, sa / (sa - sb))));
    }
    if (polygon.length >= 3) faces.push(polygon);
  }
  const cap = HEX.map(index);
  faces.push(sign < 0 ? cap : cap.reverse());
  return { vertices, faces };
}
export const LOWER = clippedHalf(-1);
export const UPPER = clippedHalf(1);

const CUT_NORMAL = unit(DIAGONAL)!;
const OPEN_AXIS = unit(sub(P, V))!;

/** First lift the halves clear of one another, then turn each about a diameter of its own cap. */
export function openedHalf(sign: -1 | 1, split: number, flat = 0) {
  const turn = smooth(seg(split, 0.18, 0.88));
  const angle = turn * (sign < 0 ? 0.67 * (1 - flat) : -1.52);
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const rotated = (v: Vec) => add(add(scale(v, cos), scale(cross(OPEN_AXIS, v), sin)), scale(OPEN_AXIS, dot(OPEN_AXIS, v) * (1 - cos)));
  const centre = add(CENTRE, scale(CUT_NORMAL, sign * 1.12 * split));
  return {
    centre,
    normal: rotated(scale(CUT_NORMAL, -sign)),
    place: (point: Vec) => add(centre, rotated(sub(point, CENTRE))),
  };
}

export function sectionCentre(normal: Vec, level: number): Vec {
  return add(CENTRE, scale(normal, (level - dot(normal, CENTRE)) / dot(normal, normal)));
}

/** The cutting sheet is cropped by the frame visually, never by the cube mathematics. */
export function cuttingSheet(normal: Vec, level: number): Vec[] {
  const centre = sectionCentre(normal, level);
  const along = scale(unit(cross(normal, [1, 0, 0]))!, 0.91);
  const up = scale(unit(cross(normal, along))!, 0.91);
  return [add(add(centre, along), up), add(sub(centre, along), up), sub(sub(centre, along), up), sub(add(centre, along), up)];
}

export const A: Vec = [-0.8, -0.56, 0],
  B: Vec = [0.94, -0.56, 0],
  C: Vec = [-0.17, 0.87, 0],
  D: Vec = [-0.17, -0.05, 1.43];
export const TETRA = {
  vertices: [A, B, C, D],
  faces: [
    [0, 2, 1],
    [0, 1, 3],
    [0, 3, 2],
    [1, 2, 3],
  ],
};
export const TETRA_P = mix(A, B, 0.5);

/** In barycentric coordinates of ABC, X=PQ∩BC and T=XR∩CD. The quotient for CT/CD stays finite even at PQ ∥ BC. */
export function tetraSection(r: number, q: number) {
  const p = 0.5;
  const fraction = (p * (1 - q) * r) / (q * (1 - p) + (p - q) * r);
  return {
    q: mix(A, C, q),
    r: mix(B, D, r),
    t: mix(C, D, fraction),
    x: q === p ? null : mix(C, B, (p * (1 - q)) / (p - q)),
    fraction,
  };
}
