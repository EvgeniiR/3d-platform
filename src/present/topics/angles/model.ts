import { add, cross, dot, length, unit, type Vec } from '../../../geometry/vec';
import { angleAt, mix } from '../../fx/geo';

export const radians = (degrees: number) => (degrees * Math.PI) / 180;
export const degrees = (radians: number) => (radians * 180) / Math.PI;
export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
export const PAGE_WIDTH = 2.15;
export const HALF_SPINE = 2.18;
export const CUT_STATION = -0.7;
/** y = station + shear*z. At a 120° opening the traces of this oblique section are perpendicular for shear = √2. */
export const SQUARE_CUT = Math.SQRT2;

export function book(opening: number, shear: number, station: number) {
  const half = radians(opening / 2);
  const x = PAGE_WIDTH * Math.sin(half);
  const z = PAGE_WIDTH * Math.cos(half);
  const o: Vec = [0, station, 0];
  const a: Vec = [-x, station + shear * z, z];
  const b: Vec = [x, station + shear * z, z];
  const left: Vec = [-x, station, z];
  const right: Vec = [x, station, z];
  const slicePoint = (across: number, height: number): Vec => [across, station + shear * height, height];
  // The in-plane vertical unit vector is (0,shear,1) normalized. This is an isometry of the section.
  const unfoldedY = z * Math.hypot(1, shear);
  const faceOnA: Vec = [-x, unfoldedY, 0];
  const faceOnB: Vec = [x, unfoldedY, 0];
  return {
    o,
    a,
    b,
    left,
    right,
    x,
    z,
    faceOnA,
    faceOnB,
    slicePoint,
    traceAngle: angleAt(o, a, b)!,
    planeAngle: Math.min(opening, 180 - opening),
  };
}

const s = 1.13;
const z = 2 * s;
export const CUBE = {
  A: [-s, -s, 0],
  B: [s, -s, 0],
  C: [s, s, 0],
  D: [-s, s, 0],
  E: [-s, -s, z],
  F: [s, -s, z],
  G: [s, s, z],
  H: [-s, s, z],
} as const;
export const CUBE_VERTICES = Object.values(CUBE);
export const CUBE_FACES = [
  [0, 3, 2, 1],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [1, 2, 6, 5],
  [2, 3, 7, 6],
  [3, 0, 4, 7],
] as const;

/** Lay the left face beside the front face, rotating about the shared vertical edge AE. */
export function unfoldLeft(amount: number) {
  const angle = (amount * Math.PI) / 2;
  const turn = (point: Vec): Vec => {
    const y = point[1] - CUBE.E[1];
    return [CUBE.E[0] - y * Math.sin(angle), CUBE.E[1] + y * Math.cos(angle), point[2]];
  };
  const d = turn(CUBE.D);
  return { d, h: turn(CUBE.H), angle: angleAt(CUBE.E, CUBE.B, d)! };
}

/** The copy of DC passes through any point of EB at the end of the parallel translation. */
export function lineCopy(fraction: number, travel: number) {
  const at = mix(CUBE.E, CUBE.B, fraction);
  // First superpose DC on AB. Then translate the same segment to P in the front face.
  const left = travel <= 0.5 ? mix(CUBE.D, CUBE.A, 2 * travel) : mix(CUBE.A, add(at, [-s, 0, 0]), 2 * travel - 1);
  const right = travel <= 0.5 ? mix(CUBE.C, CUBE.B, 2 * travel) : mix(CUBE.B, add(at, [s, 0, 0]), 2 * travel - 1);
  return { at, left, right };
}

export const O: Vec = [0, 0, 0];
export const ROD_LENGTH = 2.24;
export function inclination(elevation: number, bearing: number) {
  const elevationRad = radians(elevation);
  const bearingRad = radians(bearing);
  const r = elevation === 90 ? 0 : ROD_LENGTH * Math.cos(elevationRad);
  const h = ROD_LENGTH * Math.sin(elevationRad);
  const a: Vec = [r, 0, h];
  const foot: Vec = [r, 0, 0];
  const q: Vec = [1.86 * Math.cos(bearingRad), 1.86 * Math.sin(bearingRad), 0];
  return { a, foot, q, projected: r, comparison: angleAt(O, a, q)! };
}

export const PYRAMID_HALF_SIDE = 1.18;
export const TRANSFER_WIDE = 1.5;
export const TRANSFER_NARROW = 1 / TRANSFER_WIDE;

export function pyramid(height: number, stretch = 1) {
  const y = PYRAMID_HALF_SIDE;
  const x = y * stretch;
  const A: Vec = [-x, -y, 0],
    B: Vec = [x, -y, 0],
    C: Vec = [x, y, 0],
    D: Vec = [-x, y, 0];
  const M: Vec = [0, -y, 0],
    N: Vec = [x, 0, 0],
    S: Vec = [0, 0, height];
  return { A, B, C, D, M, N, S, edgeAngle: angleAt(A, O, S)!, faceAngle: angleAt(M, O, S)!, adjacentAngle: angleAt(N, O, S)! };
}

export function snap(v: number, stops: readonly number[], radius: number) {
  return stops.find((stop) => Math.abs(v - stop) <= radius) ?? v;
}

/** An isometry of each plane through OA onto one drawing, with OA horizontal and the chosen ray above it. */
export function onCommonSide(a: Vec, p: Vec): Vec {
  const axis = unit(a)!;
  return [dot(p, axis), length(cross(axis, p)), 0];
}
