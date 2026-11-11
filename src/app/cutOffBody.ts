/**
 * "Построить отсечённое тело": the part of a cone or a pyramid cut off by a section parallel to its base.
 *
 * It is an ordinary new body, not a stored factor. A cone gets the same apex, the base at the
 * section's centre (the point where the plane meets the axis, as «Построить центр») and a radius that
 * is the distance from that centre to the point where the plane meets one generator, so the body
 * follows the plane. A pyramid gets the side polyhedron that holds the apex (the two-polyhedra plan).
 * That the part is similar to the whole is read from the geometry every time (`similarities`), never stored (D-013).
 * One planner behind the button and the reducer (D-072), one history step.
 */

import { tr } from '../i18n/messages';
import type { FigureFace } from '../model/figure';
import { figureHull, pyramidApex } from '../model/bodyRelations';
import { resolveSections, sectionBasePlane } from '../model/sections';
import { addPoint, findPointByDefinition, suggestAuxName, withBody } from '../model/sceneObjects';
import { pointName } from '../model/sceneNames';
import type { PointDef, ResolvedScene, Scene, SceneBody } from '../model/types';
import { vCross, vIsZero, vSub, type V3 } from '../math/vec3';
import { planSectionCenter } from './sectionConstructions';
import { planCutOffPyramid } from './sectionPolyhedra';
import type { SceneObjectSelection } from './selection';

export type CutOffPlan =
  | { ok: false; reason: string; applicable: boolean }
  | { ok: true; scene: Scene; selection: SceneObjectSelection; done: boolean; message: string };

/** Whether the section is one a cut-off body can be asked of: across a cone's axis, or parallel to a pyramid's base. */
export function planCutOff(scene: Scene, resolved: ResolvedScene, faces: readonly FigureFace[], id: string): CutOffPlan {
  const section = scene.sections.find((candidate) => candidate.id === id);
  if (!section) return { ok: false, reason: tr('Сечение удалено'), applicable: false };
  if (section.target === undefined) {
    const plan = planCutOffPyramid(scene, resolved, faces, id);
    if (plan.ok)
      return { ok: true, scene: plan.scene, selection: { kind: 'polyhedron', id: plan.id }, done: plan.done, message: plan.message };
    return { ...plan, applicable: isParallelToPyramidBase(scene, resolved, id) };
  }
  const body = scene.bodies.find((candidate) => candidate.id === section.target);
  if (!body || body.kind !== 'cone') return { ok: false, reason: tr('Отсечённое тело есть у конуса и пирамиды'), applicable: false };

  const found = resolveSections(scene, resolved, faces).find((candidate) => candidate.id === id);
  if (found?.geometry?.kind !== 'circle') {
    return {
      ok: false,
      reason: found?.contact?.text ?? found?.error ?? tr('Отсечённый конус строится только у сечения, перпендикулярного оси'),
      applicable: false,
    };
  }
  const centre = planSectionCenter(scene, resolved, faces, id);
  if (centre === null) return { ok: false, reason: tr('Сечение не построено'), applicable: false };
  if (!centre.ok) return { ok: false, reason: centre.reason, applicable: true };
  if (centre.pointId === body.base) {
    return { ok: false, reason: tr('Сечение совпадает с основанием: отсечённое тело — сам конус'), applicable: true };
  }

  const sized = coneSectionRadius(centre.scene, body, centre.pointId);
  const { radius } = sized;
  let next = sized.scene;
  const cross = radius.to;
  const part = { kind: 'cone' as const, base: centre.pointId, apex: body.apex, radius };
  const existing = next.bodies.find(
    (candidate) =>
      candidate.kind === 'cone' &&
      candidate.base === part.base &&
      candidate.apex === part.apex &&
      candidate.radius.kind === 'to-point' &&
      candidate.radius.to === cross,
  );
  if (existing) {
    return {
      ok: true,
      scene: next,
      selection: { kind: 'body', id: existing.id },
      done: true,
      message: tr('Отсечённый конус уже построен'),
    };
  }
  next = withBody(next, part);
  const created = next.bodies[next.bodies.length - 1];
  return {
    ok: true,
    scene: next,
    selection: { kind: 'body', id: created.id },
    done: false,
    message: tr('Построен отсечённый конус: вершина {{0}}, центр основания {{1}}', [
      pointName(next, body.apex),
      pointName(next, centre.pointId),
    ]),
  };
}

/**
 * The radius of the circle a plane across a cone's axis cuts, as the distance from the plane's centre on the axis to
 * the point where the plane meets one generator. The plane is written as the one through the centre perpendicular to
 * the axis: it is the section's own plane wherever the slider puts it, because the centre goes with it
 * (`withAxisPointsAt`). Used by the part cut off and by the liquid level.
 */
export function coneSectionRadius(
  scene: Scene,
  body: Extract<SceneBody, { kind: 'cone' }>,
  centreId: string,
): { scene: Scene; radius: { kind: 'to-point'; from: string; to: string } } {
  let next = scene;
  const ensure = (def: PointDef): string => {
    const known = findPointByDefinition(next, def);
    if (known) return known.id;
    const added = addPoint(next, { name: suggestAuxName(next), role: 'aux', def, origin: 'segment' });
    next = added.scene;
    return added.id;
  };
  // A generator of the cone: from the apex to the rim point at angle 0.
  const rim = ensure({ kind: 'rim-angle', bodyId: body.id, cap: 'base', angle: '0' });
  const cross = ensure({ kind: 'cross-plane', a: rim, b: body.apex, refs: [centreId, body.base, body.apex], form: 'perpendicular-line' });
  return { scene: next, radius: { kind: 'to-point', from: centreId, to: cross } };
}

/** The figure is a pyramid and the section's plane is parallel to its base. */
function isParallelToPyramidBase(scene: Scene, resolved: ResolvedScene, id: string): boolean {
  const section = scene.sections.find((candidate) => candidate.id === id);
  const hull = figureHull(scene);
  if (!section || !hull) return false;
  const plane = sectionBasePlane(scene, resolved, section);
  if (typeof plane === 'string') return false;
  const normalOf = (positions: readonly V3[]): V3 => vCross(vSub(positions[1], positions[0]), vSub(positions[2], positions[0]));
  return hull.faces.some((face) => pyramidApex(hull, face.ids) !== null && vIsZero(vCross(normalOf(face.positions), plane.normal)));
}
