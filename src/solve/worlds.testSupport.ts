/**
 * The figures the sweeps of `src/solve` ask about, and the plain float algebra they check
 * against — shared by every test that walks the whole space of a figure's points instead of
 * the handful a task book happens to ask.
 */
import { resolveScene } from '../model/resolveScene';
import { addPoint } from '../model/sceneObjects';
import { computeFigure, toSolvePoints } from '../model/figure';
import { resolveBodies } from '../model/bodies';
import { radToNumber } from '../math/rad';
import type { PlaneRef } from '../model/planeRef';
import { givenPlane } from './givenPlane';

import type { GivenPlane, Pt, SolveInput } from './types';
import { budgetFor } from '../test/tier';
import { templateScene } from '../test/scenes';

export type Vec = [number, number, number];
export const at = (point: Pt): Vec => [radToNumber(point.position.x), radToNumber(point.position.y), radToNumber(point.position.z)];
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: Vec): number => Math.sqrt(dot(a, a));
export const degrees = (radians: number): number => (radians * 180) / Math.PI;

export interface World {
  label: string;
  points: Pt[];
  input: SolveInput;
}
export interface Extra {
  name: string;
  a: string;
  b: string;
  m?: string;
  n?: string;
}

/**
 * A figure with auxiliary points of the kinds the solvers treat specially: a midpoint,
 * which the median-length formula is written for, and a point dividing a segment 1 : 2,
 * whose lengths come out as thirds — so a substitution somewhere in the chain is a
 * fraction, in whichever role that chain's own division happens to need one.
 */
export function world(template: string, params: Record<string, string>, extras: Extra[]): World {
  let scene = templateScene(template, params);
  const idOf = (name: string): string => scene.points.find((point) => point.name === name)!.id;
  for (const extra of extras) {
    const def =
      extra.m !== undefined && extra.n !== undefined
        ? { kind: 'ratio' as const, a: idOf(extra.a), b: idOf(extra.b), m: extra.m, n: extra.n }
        : { kind: 'midpoint' as const, a: idOf(extra.a), b: idOf(extra.b) };
    scene = addPoint(scene, { name: extra.name, role: 'aux', def }).scene;
  }
  const resolved = resolveScene(scene);
  const figure = computeFigure(scene, resolved);
  const points = toSolvePoints(figure);
  return {
    label: `${template} ${JSON.stringify(params)}`,
    points,
    input: {
      scene,
      allPoints: points,
      faces: figure.faces.map((face) => face.positions),
      bodies: resolveBodies(scene, resolved).flatMap((body) =>
        body.geometry ? [{ id: body.id, label: body.kind, geometry: body.geometry }] : [],
      ),
      slots: {},
    },
  };
}

export function combos<T>(list: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  const walk = (from: number, current: T[]): void => {
    if (current.length === size) {
      out.push([...current]);
      return;
    }
    for (let i = from; i < list.length; i += 1) walk(i + 1, [...current, list[i]]);
  };
  walk(0, []);
  return out;
}

/**
 * How many configurations of one kind on one figure the sweep may run.
 *
 * It is a time budget, not a claim about the domain: the whole space of a hexagonal prism's
 * plane pairs is forty thousand configurations and this file has about a minute. What the
 * cap must not do is decide *which* region goes unasked. Truncating the list — `slice(0, n)`
 * over tuples in lexicographic order — keeps every configuration that starts at `A` and
 * drops everything past the middle of the alphabet, so a defect living in the far vertices
 * of a figure is structurally invisible. The sample below is spread over the whole space
 * instead, by a fixed seed, so raising the cap only ever adds configurations and a failure
 * always reproduces.
 *
 * The cap is where the sweep runs out of time, not where it runs out of findings: the same
 * grid was swept once by hand at a cap of 2000 — 106 154 solutions, 57 236 of the 163 436
 * configurations these nine figures hold — and reported the same three zeros. Raising it is
 * how to audit deeper after a change to the machinery; a minute of `npm test` buys the
 * number below.
 */
export const CAP = budgetFor(120, 10);
const SEED = 20260917;

export function spread<T>(list: readonly T[], cap: number): T[] {
  if (list.length <= cap) return [...list];
  const index = list.map((_, i) => i);
  let state = SEED >>> 0;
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

/** Every plane this figure can name, as the field would hold it: three points or a construction. */
export function planesOf(w: World): { label: string; given: GivenPlane }[] {
  const byId = new Map(w.points.map((point) => [point.id, point]));
  const out: { label: string; given: GivenPlane }[] = [];
  const push = (label: string, ref: PlaneRef): void => {
    const given = givenPlane(ref, byId);
    if (typeof given !== 'string') out.push({ label: `${w.label} ${label}`, given });
  };
  for (const triple of spread(combos(w.points, 3), 300)) {
    push(triple.map((point) => point.name).join(''), { refs: triple.map((point) => point.id) });
  }
  const pairs = combos(w.points, 2);
  const forms = combos(pairs, 2).map(([through, direction]) => [...through, ...direction]);
  for (const refs of spread(forms, 200))
    push(`∥line ${refs.map((point) => point.name).join(',')}`, { refs: refs.map((point) => point.id), form: 'parallel-line' });
  // A point and two directions.
  const doubles = combos(pairs, 2).flatMap(([first, second]) => w.points.slice(0, 6).map((point) => [point, ...first, ...second]));
  for (const refs of spread(doubles, 100))
    push(`∥lines ${refs.map((point) => point.name).join(',')}`, { refs: refs.map((point) => point.id), form: 'parallel-lines' });
  // A point through which the plane parallel to a plane of three points is drawn.
  const shifted = combos(w.points, 3).flatMap((face) => w.points.map((point) => [point, ...face]));
  for (const refs of spread(shifted, 100))
    push(`∥plane ${refs.map((point) => point.name).join(',')}`, { refs: refs.map((point) => point.id), form: 'parallel-plane' });
  return out;
}
