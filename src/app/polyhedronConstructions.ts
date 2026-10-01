/**
 * Building a polyhedron on chosen points: the one planner behind the button, the several-object
 * request and the reducer (D-072).
 *
 * The object stores the points and nothing else (D-030), so what can be refused is decided by
 * the same `resolvePolyhedra` the drawing reads — a set that is flat, has a point inside, or
 * names one twice is answered in a sentence before anything is built (D-069), and the same
 * sentence stands in the catalogue beside an object that has stopped being buildable.
 */

import { pointName } from '../model/scene';
import { polyhedronId, polyhedronOnPoints, resolvePolyhedra, withPolyhedron } from '../model/polyhedra';
import type { ResolvedScene, Scene } from '../model/types';

/** The most points one polyhedron can stand on: the platform's own limit on a figure. */
export const MOST_POLYHEDRON_POINTS = 40;

/** How few make a body at all: three points span a triangle, not a volume. */
export const LEAST_POLYHEDRON_POINTS = 4;

/**
 * «5 точек (нужно не меньше 4)» — how far the open-ended request has come. The noun follows
 * the number the way Russian does: одна точка, две точки, пять точек.
 */
export function pointsProgress(named: number, atLeast: number): string {
  const lastTwo = named % 100;
  const last = named % 10;
  const noun = lastTwo >= 11 && lastTwo <= 14 ? 'точек' : last === 1 ? 'точка' : last >= 2 && last <= 4 ? 'точки' : 'точек';
  return `${named} ${noun} (нужно не меньше ${atLeast})`;
}

export type PolyhedronPlan =
  | {
      ok: true;
      /** The points in the order the teacher named them: the order the object is called by. */
      refs: string[];
      id: string;
      /** «MNKPQR», the letters the object will be named with. */
      letters: string;
      /** The same set is already an object: pressing selects it and builds nothing. */
      existing: boolean;
    }
  | { ok: false; reason: string };

export function planPolyhedron(
  scene: Scene,
  resolved: ResolvedScene,
  refs: readonly string[],
): PolyhedronPlan {
  if (refs.length < LEAST_POLYHEDRON_POINTS) {
    return { ok: false, reason: 'Для многогранника нужно не меньше четырёх точек' };
  }
  if (refs.length > MOST_POLYHEDRON_POINTS) {
    return { ok: false, reason: `Многогранник строится не больше чем на ${MOST_POLYHEDRON_POINTS} точках` };
  }
  if (new Set(refs).size !== refs.length) {
    return { ok: false, reason: 'Каждая точка называется один раз' };
  }
  const missing = refs.find((ref) => !scene.points.some((point) => point.id === ref));
  if (missing !== undefined) return { ok: false, reason: 'Одной из точек в сцене больше нет' };

  const existing = polyhedronOnPoints(scene, refs) !== null;
  const trial = existing ? scene : withPolyhedron(scene, refs);
  const id = polyhedronId(refs);
  const outcome = resolvePolyhedra(trial, resolved).find((candidate) => candidate.id === id);
  if (outcome?.error) return { ok: false, reason: outcome.error };
  return {
    ok: true,
    refs: [...refs],
    id,
    letters: refs.map((ref) => pointName(scene, ref)).join(''),
    existing,
  };
}
