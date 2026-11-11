/**
 * Completing a tetrahedron to the parallelepiped whose faces carry its edges as diagonals.
 *
 * Four new vertices, each (x + y + z − w) / 2 over the tetrahedron's vertices (`tetrahedron-box`),
 * and the polyhedron on the eight points: one planner behind the button, the several-object
 * request and the reducer (D-072). Four coplanar points are refused in words (D-069). The solvers
 * have not learned the construction, so `solverFrameView` keeps it out of their sight.
 */

import { tr } from '../i18n/messages';
import { radSign } from '../math/rad';
import { vCross, vDot, vSub } from '../math/vec3';
import { addPoint, findPointByDefinition, suggestAuxName } from '../model/sceneObjects';
import { pointName } from '../model/sceneNames';
import { polyhedronId, polyhedronOnPoints, resolvePolyhedra, withPolyhedron } from '../model/polyhedra';
import { resolveScene } from '../model/resolveScene';
import type { PointDef, ResolvedScene, Scene } from '../model/types';
import { polyhedronKindLabel } from './polyhedronConstructions';

export type TetrahedronBoxPlan =
  | { ok: true; scene: Scene; id: string; title: string; existing: boolean }
  | { ok: false; reason: string };

export function planTetrahedronBox(scene: Scene, resolved: ResolvedScene, vertices: readonly string[]): TetrahedronBoxPlan {
  const refuse = (reason: string): TetrahedronBoxPlan => ({ ok: false, reason });
  if (vertices.length !== 4) return refuse(tr('Параллелепипед достраивают от четырёх точек'));
  if (new Set(vertices).size !== 4) return refuse(tr('Каждую точку можно указать только один раз'));
  const corners = [];
  for (const id of vertices) {
    const position = resolved.byId.get(id)?.position;
    if (!scene.points.some((point) => point.id === id) || !position) return refuse(tr('Одной из точек в сцене больше нет'));
    corners.push(position);
  }
  const letters = vertices.map((id) => pointName(scene, id)).join('');
  const volume = vDot(vSub(corners[1], corners[0]), vCross(vSub(corners[2], corners[0]), vSub(corners[3], corners[0])));
  if (radSign(volume) === 0) {
    return refuse(tr('Точки {{0}} лежат в одной плоскости: тетраэдра нет, достраивать до параллелепипеда нечего', [letters]));
  }

  let built = scene;
  const fresh: string[] = [];
  let created = 0;
  for (const [index, minus] of vertices.entries()) {
    const plus = vertices.filter((_, other) => other !== index) as [string, string, string];
    const def: PointDef = { kind: 'tetrahedron-box', plus, minus };
    const known = findPointByDefinition(built, def);
    if (known) {
      fresh.push(known.id);
      continue;
    }
    const added = addPoint(built, { name: suggestAuxName(built), role: 'aux', def });
    built = added.scene;
    fresh.push(added.id);
    created += 1;
  }

  const refs = [...vertices, ...fresh];
  const existing = created === 0 && polyhedronOnPoints(built, refs) !== null;
  const trial = withPolyhedron(built, refs);
  const trialResolved = resolveScene(trial);
  for (const id of fresh) {
    const error = trialResolved.byId.get(id)?.error;
    if (error) return refuse(error);
  }
  const id = polyhedronId(refs);
  const outcome = resolvePolyhedra(trial, trialResolved).find((candidate) => candidate.id === id);
  if (outcome?.error) return refuse(outcome.error);
  const polyhedron = trial.polyhedra.find((candidate) => candidate.id === id)!;
  return { ok: true, scene: trial, id, title: polyhedronKindLabel(trial, polyhedron), existing };
}
