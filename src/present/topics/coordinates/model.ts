import { add, dot, length, scale, sub, type Vec } from '../../../geometry/vec';

export const ALTITUDE = 2 * Math.sqrt(3);
export const HEIGHT = 2;
export const TRANSFER_HEIGHT = 6;
export const HEIGHT_RANGE = [0.75, 6.18] as const;
export const A: Vec = [-2, 0, 0];
export const B: Vec = [2, 0, 0];
export const C: Vec = [0, ALTITUDE, 0];
export const M: Vec = [0, 0, 0];
export const UP: Vec = [0, 0, 1];
export const PRISM_EYE: Vec = [7, -4, 5.1];

export const top = (p: Vec, height: number): Vec => [p[0], p[1], height];
export const prismVertices = (height: number): readonly Vec[] => [A, B, C, top(A, height), top(B, height), top(C, height)];
export const prismFaces = [
  [0, 2, 1],
  [3, 4, 5],
  [0, 1, 4, 3],
  [1, 2, 5, 4],
  [2, 0, 3, 5],
];
export const cubeVertices: readonly Vec[] = [A, B, [2, 4, 0], [-2, 4, 0], top(A, 4), top(B, 4), [2, 4, 4], [-2, 4, 4]];
export const cubeFaces = [
  [0, 3, 2, 1],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [1, 2, 6, 5],
  [2, 3, 7, 6],
  [3, 0, 4, 7],
];

const radians = (degrees: number): number => (degrees * Math.PI) / 180;
export const clamp = (value: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, value));
export const onRay = (origin: Vec, unit: Vec, distance: number): Vec => add(origin, scale(unit, distance));

/** Use the exact axial directions at the canonical ruler positions. */
export function bearing(degrees: number): Vec {
  if (degrees === 0) return [1, 0, 0];
  if (degrees === 90) return [0, 1, 0];
  if (degrees === -90) return [0, -1, 0];
  if (degrees === 60) return [0.5, Math.sqrt(3) / 2, 0];
  return [Math.cos(radians(degrees)), Math.sin(radians(degrees)), 0];
}

export function detent(value: number, stops: readonly number[], tolerance: number): number {
  return stops.find((stop) => Math.abs(value - stop) <= tolerance) ?? value;
}

export function bearingAt(p: Vec, origin: Vec, minimum: number, maximum: number, stops: readonly number[]): number {
  const raw = (Math.atan2(p[1] - origin[1], p[0] - origin[0]) * 180) / Math.PI;
  return detent(clamp(raw, minimum, maximum), stops, 2.5);
}

export interface CartesianFrame {
  origin: Vec;
  x: Vec;
  y: Vec;
}
export function cartesianFrame(origin: Vec, turn: number): CartesianFrame {
  const x = bearing(turn);
  return { origin, x, y: [-x[1], x[0], 0] };
}

export function vectorComponents(vector: Vec, frame: CartesianFrame): Vec {
  return [dot(vector, frame.x), dot(vector, frame.y), vector[2]];
}

export function pointCoordinates(point: Vec, frame: CartesianFrame): Vec {
  return vectorComponents(sub(point, frame.origin), frame);
}

export const IN_PLANE_DIRECTIONS = [
  { id: 'edge', label: 'Вдоль AB', x: 1.25, t: 0 },
  { id: 'trace', label: 'Вдоль MC′', x: 0, t: 0.75 },
  { id: 'mixed', label: 'Наискось', x: 0.5, t: 0.5 },
] as const;

/** A point in the triangular patch ABC′. Its x-abscissa and fraction along the trace are independent. */
export function sampleInPlane(x: number, t: number, height: number): Vec {
  return [x, ALTITUDE * t, height * t];
}

export function constrainInPlane(point: Vec, height: number): { planeX: number; planeT: number } {
  const t = clamp(point[2] / height, 0, 1);
  const bound = B[0] * (1 - t);
  return { planeX: clamp(point[0], -bound, bound), planeT: t };
}

/** The tilted plane contains AB and the point vertically above C at the given height. */
export function planeSection(height: number) {
  const peak = top(C, height);
  const diagonal = length(peak);
  // The nearest point in the vertical section MCC′ is the orthogonal projection onto MC′.
  const foot = scale(peak, dot(C, peak) / dot(peak, peak));
  const coefficients: Vec = [0, height, -ALTITUDE];
  const normal = scale(coefficients, 1 / diagonal);
  return {
    peak,
    foot,
    normal,
    coefficients,
    diagonal,
    byNormal: Math.abs(dot(C, normal)),
    byArea: (ALTITUDE * height) / diagonal,
  };
}
