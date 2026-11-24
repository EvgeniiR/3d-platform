import { add, dist, dot, scale, sub, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';

export const HEIGHT = 3;
export const TILTED_PLANE = 0.48;
const COS = 3 / 5;
const SIN = 4 / 5;
export const LOWER: Vec = [1, 0, 0];
export const UPPER: Vec = [COS, SIN, 0];
export const M: Vec = [0, 0, 0];
export const N: Vec = [0, 0, HEIGHT];
export const lower = (s: number): Vec => scale(LOWER, s);
export const upper = (t: number): Vec => add(N, scale(UPPER, t));
export const project = ([x, y]: Vec): Vec => [x, y, 0];
export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Snapping changes the model position. A square angle mark then asserts a geometric fact. */
export function snap(value: number, stops: readonly number[], radius = 0.15): number {
  const closest = stops.reduce((best, stop) => (Math.abs(stop - value) < Math.abs(best - value) ? stop : best), Infinity);
  return Math.abs(closest - value) <= radius ? closest : value;
}

export function trackPair(state: State) {
  const t = state.t;
  const s = state.s + state.lockP * (t * COS - state.s);
  const p = lower(s);
  const q = upper(t);
  const foot = project(q);
  const direction = sub(q, p);
  return {
    s,
    t,
    p,
    q,
    foot,
    length: dist(p, q),
    shadow: dist(p, foot),
    squareP: Math.abs(dot(direction, LOWER)) < 1e-10,
    squareQ: Math.abs(dot(direction, UPPER)) < 1e-10,
  };
}

/** The plane hinges about a. Its normal stays unit length, so the signed gap is a dot product. */
export function auxiliaryPlane(angle: number) {
  const normal: Vec = [0, -Math.sin(angle), Math.cos(angle)];
  const across: Vec = [0, Math.cos(angle), Math.sin(angle)];
  const onPlane = (x: number, y: number): Vec => add(lower(x), scale(across, y));
  const foot = (point: Vec): Vec => sub(point, scale(normal, dot(point, normal)));
  return { normal, onPlane, foot };
}

export function projectedWitness(angle: number) {
  const plane = auxiliaryPlane(angle);
  const c = upper(-3.4);
  const d = upper(3.4);
  return { ...plane, c, d, cFoot: plane.foot(c), dFoot: plane.foot(d) };
}

export function segmentPair(s: number): State {
  const position = snap(clamp(s, 2, 5), [2, 5]);
  return { s: position, t: COS * position };
}

export function dragLower(s: number, t: number): number {
  return snap(
    clamp(s, -5.5, 5.5),
    [0, t * COS, t / COS].filter((stop) => Math.abs(stop) <= 5.5),
  );
}

export function dragUpper(t: number, s: number, locked: boolean): number {
  const stops = locked ? [0, 5] : [0, s * COS, s / COS];
  return snap(
    clamp(t, -5.5, 5.5),
    stops.filter((stop) => Math.abs(stop) <= 5.5),
  );
}

export const FACE_HALF = 2;
export function faceModel(x: number) {
  const s: Vec = [x, 0, HEIGHT];
  const h: Vec = [x, 0, 0];
  const e: Vec = [clamp(x, -FACE_HALF, FACE_HALF), 0, 0];
  return { s, h, e, planeLength: dist(s, h), faceLength: dist(s, e), outside: x < -FACE_HALF || x > FACE_HALF };
}

export function pointModel(x: number, y: number) {
  const s: Vec = [0, 0, HEIGHT];
  const contact: Vec = [x, y, 0];
  return { s, h: M, contact, length: dist(s, contact), shadow: dist(M, contact) };
}

/** AB is normal to the side face ADD₁A₁. The foot on DA₁ also gives the common perpendicular. */
export function boxModel(width: number) {
  const a: Vec = [0, 0, 0];
  const b: Vec = [HEIGHT, 0, 0];
  const d: Vec = [0, width, 0];
  const a1: Vec = [0, 0, HEIGHT];
  const d1: Vec = [0, width, HEIGHT];
  const diagonal = sub(a1, d);
  const t = dot(sub(a, d), diagonal) / dot(diagonal, diagonal);
  const foot = add(d, scale(diagonal, t));
  const centre = scale(d1, 0.5);
  const vertices = [a, b, add(b, d), d, a1, add(b, a1), add(b, d1), d1] as const;
  return { a, b, d, a1, d1, foot, centre, vertices, length: dist(a, foot), diagonal: dist(d, a1) };
}
