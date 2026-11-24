import { add, centroid, dot, scale, sub, unit, type Vec } from '../../../geometry/vec';
import { clamp01, mix } from '../../fx/geo';

export const HEIGHT = 2.45;
export const BASE_HALF = 1.22;
export const SHEAR_LIMIT = 1.86;
export const HALF_VOLUME = Math.cbrt(0.5);
export const QUARTER_VOLUME = Math.cbrt(0.25);

export const SQUARE: readonly Vec[] = [
  [-BASE_HALF, -BASE_HALF, 0],
  [BASE_HALF, -BASE_HALF, 0],
  [BASE_HALF, BASE_HALF, 0],
  [-BASE_HALF, BASE_HALF, 0],
];

export const PYRAMID_FACES = [
  [0, 3, 2, 1],
  [0, 1, 4],
  [1, 2, 4],
  [2, 3, 4],
  [3, 0, 4],
];
export const FRUSTUM_FACES = [
  [0, 3, 2, 1],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [1, 2, 6, 5],
  [2, 3, 7, 6],
  [3, 0, 4, 7],
];
export const TETRA_FACES = [
  [0, 1, 2],
  [0, 3, 1],
  [1, 3, 2],
  [2, 3, 0],
];

/** The section is the image of the base by a homothety with centre the apex and ratio k. */
export function pyramid(k: number, shift: number) {
  const apex: Vec = [shift, 0, HEIGHT];
  const foot: Vec = [shift, 0, 0];
  const level = clamp01(k);
  const section = SQUARE.map((point) => mix(apex, point, level));
  return { apex, foot, section, sectionCentre: mix(apex, [0, 0, 0], level) };
}

export const LAYER_COUNTS = [3, 6, 12] as const;

export interface LayeredPyramid {
  readonly base: readonly Vec[];
  readonly apex: Vec;
}

export function squarePyramid(shift: number, factor = 1): LayeredPyramid {
  return { base: SQUARE.map((p) => scale(p, factor)), apex: [shift * factor, 0, HEIGHT * factor] };
}

/** At both ends of a band, project the chosen end section along the apex-to-centre line.
 * The resulting (possibly oblique) prism fits inside the band for the smaller end,
 * and encloses it for the larger end. */
export function pyramidBand({ base, apex }: LayeredPyramid, index: number, layers: number, larger: boolean) {
  const from = index / layers;
  const to = (index + 1) / layers;
  const ratio = larger ? to : from;
  const centre = centroid(base);
  const ring = base.map((p) => scale(sub(p, centre), ratio));
  return [to, from].flatMap((level) => {
    const at = mix(apex, centre, level);
    return ring.map((p) => add(at, p));
  });
}

export function shares(k: number) {
  const area = k * k;
  const upper = area * k;
  return { height: k, area, upper, lower: 1 - upper };
}

/** Land on exact classroom examples only when the teacher releases the hand. */
export function snapCut(k: number) {
  const value = clamp01(k);
  const stops = [0, 0.25, 0.5, 0.75, HALF_VOLUME, 1];
  return stops.find((stop) => Math.abs(value - stop) <= 0.013) ?? value;
}

export function snapShear(x: number) {
  const value = Math.min(SHEAR_LIMIT, Math.max(-SHEAR_LIMIT, x));
  return [-BASE_HALF, 0, BASE_HALF].find((stop) => Math.abs(value - stop) <= 0.05) ?? value;
}

export const PRISM_HEIGHT = 1.92;
const triangle: readonly Vec[] = [
  [-1.25, -0.72, 0],
  [1.12, -0.72, 0],
  [0.22, 0.92, 0],
];
export const PRISM = [...triangle, ...triangle.map((point) => add(point, [0, 0, PRISM_HEIGHT]))];
export const PRISM_FACES = [
  [0, 2, 1],
  [3, 4, 5],
  [0, 1, 4, 3],
  [1, 2, 5, 4],
  [2, 0, 3, 5],
];
// The intermediate cuts are ABC′ and AB′C′. Each cell is identified by its four original vertices.
export const CELLS = [
  [0, 1, 2, 5],
  [0, 1, 4, 5],
  [0, 3, 4, 5],
] as const;

/** Increasing distance along this direction increases signed height over both cutting planes. */
export const UNPACK: Vec = [-0.75, -2.75, 0.52];
export function prismCell(index: number, spread: number): Vec[] {
  const delta = scale(UNPACK, (index - 1) * clamp01(spread));
  return CELLS[index].map((vertex) => add(PRISM[vertex], delta));
}

/** Correct foot in the selected vertical side plane, including the apex's unchanged z-coordinate. */
export function sideFoot(apex: Vec, first: Vec, second: Vec): Vec {
  const direction = sub(second, first);
  const horizontal: Vec = [direction[0], direction[1], 0];
  const t = dot(sub(apex, first), horizontal) / dot(horizontal, horizontal);
  const point = add(first, scale(horizontal, t));
  return [point[0], point[1], apex[2]];
}

// Prism vertices 0–2 are ABC and 3–5 are their upper translates.
export const FIRST_PAIR = { apex: 0, side: [1, 2, 5, 4], left: 0, right: 1 };

/** Reorient either tetrahedron with their common supporting plane horizontal and apex above it. */
export function firstPairPyramid(member: 0 | 1): LayeredPyramid {
  const [b, c, upperC, upperB] = FIRST_PAIR.side.map((index) => PRISM[index]);
  const apex = PRISM[FIRST_PAIR.apex];
  const origin = centroid([b, c, upperC]);
  const along = unit(sub(b, c))!;
  const vertical = unit(sub(upperC, c))!;
  const normal = unit(sub(apex, sideFoot(apex, b, c)))!;
  const coordinates = (p: Vec): Vec => {
    const delta = sub(p, origin);
    return [dot(delta, along), dot(delta, vertical), dot(delta, normal)];
  };
  return {
    base: (member === 0 ? [b, c, upperC] : [b, upperC, upperB]).map((p) => {
      const [x, y] = coordinates(p);
      return [x, y, 0];
    }),
    apex: coordinates(apex),
  };
}
