/**
 * «Налить до уровня»: a horizontal section of a standing solid and the part below it, drawn as water.
 *
 * The level is the section's own plane, moved by its «Параллельный перенос» slider with the exact stops; the
 * slider is on the section and on the water. A cylinder or a cone gets the part below as an ordinary body on
 * the section's centre, so the water follows the slider (`withAxisPointsAt`): a cylinder below the level, a
 * frustum of a cone standing on its base, the similar cone when the apex is down. A prism or a pyramid gets
 * the polyhedron below the plane on the section's corners; while the plane crosses the same edges the corners
 * slide along them with the plane and the water follows (`followLiquidLevel`), and when the plane passes a
 * vertex the water is poured again at the new level, the previous pour's corners and sides removed.
 * No new body kind and no stored fill: the filled share is read from the geometry (`filledShare`).
 * One planner behind the button and the reducer (D-072), one history step.
 */

import { tr } from '../i18n/messages';
import { RAD_ONE, RAD_ZERO, radAdd, radAsRat, radDiv, radFromInt, radSign } from '../math/rad';
import { vCross, vIsZero, vSub, type V3 } from '../math/vec3';
import { planeShare, shareText } from '../model/definitions';
import { computeFigure, type FigureFace } from '../model/figure';
import { figureHull } from '../model/bodyRelations';
import { bodyRefs, resolveBodies } from '../model/bodies';
import { updatePolyhedron, withoutPolyhedron } from '../model/polyhedra';
import { resolveScene } from '../model/resolveScene';
import { sectionOnPlane, withBody, withSection } from '../model/sceneObjects';
import { resolveSections, sectionShiftRange } from '../model/sections';
import type { NewBody, ResolvedScene, Scene, SceneBody, SceneSection } from '../model/types';
import { coneSectionRadius } from './cutOffBody';
import {
  isCornerNow,
  ownedCorner,
  planSectionCenter,
  planTransverseSection,
  sectionCorners,
  staleSectionParts,
  withCornersAt,
} from './sectionConstructions';
import { planLowerPolyhedron } from './sectionPolyhedra';
import type { SceneObjectSelection } from './selection';

export type LiquidTarget = { kind: 'body'; id: string } | { kind: 'figure' };

/** The corners and sides of a previous pour that nothing needs now; the reducer removes the ones nobody else holds. */
export interface LiquidLeftovers {
  points: string[];
  segments: string[];
}

export type LiquidPlan =
  | { ok: false; reason: string }
  | { ok: true; scene: Scene; selection: SceneObjectSelection; done: boolean; message: string; leftovers?: LiquidLeftovers };

const UP: V3 = { x: RAD_ZERO, y: RAD_ZERO, z: RAD_ONE };

/** The text the button hint carries when a solid cannot hold a liquid level. */
const NOT_STANDING = tr('Жидкость наливают в тело с вертикальной осью (у многогранника — с горизонтальной гранью)');

function samePart(a: SceneBody, b: NewBody): boolean {
  const key = (body: SceneBody | NewBody): string =>
    JSON.stringify([
      body.kind,
      body.kind === 'sphere' ? body.center : body.base,
      'top' in body ? body.top : 'apex' in body ? body.apex : null,
      body.radius,
      body.kind === 'frustum' ? body.topRadius : null,
    ]);
  return key(a) === key(b);
}

function pourIntoBody(scene: Scene, resolved: ResolvedScene, faces: readonly FigureFace[], bodyId: string): LiquidPlan {
  const body = scene.bodies.find((candidate) => candidate.id === bodyId);
  if (!body || (body.kind !== 'cylinder' && body.kind !== 'cone')) {
    return { ok: false, reason: tr('Налить жидкость можно только в цилиндр, конус, призму или пирамиду') };
  }
  const endId = body.kind === 'cone' ? body.apex : body.top;
  const base = resolved.byId.get(body.base)?.position;
  const end = resolved.byId.get(endId)?.position;
  if (!base || !end) return { ok: false, reason: tr('Точки оси тела не вычислены') };
  if (vIsZero(vSub(end, base)) || !vIsZero(vCross(vSub(end, base), UP))) return { ok: false, reason: NOT_STANDING };

  const plan = planTransverseSection(scene, body.id);
  if (!plan.ok) return plan;
  let next = withSection(plan.scene, plan.plane, plan.target);
  const section = sectionOnPlane(next, plan.plane, body.id);
  if (!section) return { ok: false, reason: tr('Сечение не построено') };
  const centre = planSectionCenter(next, resolveScene(next), faces, section.id);
  if (centre === null) {
    return {
      ok: false,
      reason: tr('Плоскость уровня не пересекает тело перпендикулярно оси: передвиньте её ползунком «Параллельный перенос»'),
    };
  }
  if (!centre.ok) return centre;
  next = centre.scene;

  const baseIsLower = radSign(vSub(end, base).z) > 0;
  let part: NewBody;
  if (body.kind === 'cylinder') {
    part = { kind: 'cylinder', base: baseIsLower ? body.base : body.top, top: centre.pointId, radius: body.radius, color: 'water' };
  } else {
    const sized = coneSectionRadius(next, body, centre.pointId);
    next = sized.scene;
    part = baseIsLower
      ? { kind: 'frustum', base: body.base, top: centre.pointId, radius: body.radius, topRadius: sized.radius, color: 'water' }
      : { kind: 'cone', base: centre.pointId, apex: body.apex, radius: sized.radius, color: 'water' };
  }
  const existing = next.bodies.find((candidate) => samePart(candidate, part));
  if (existing) {
    return {
      ok: true,
      scene: next,
      selection: { kind: 'body', id: existing.id },
      done: next === scene,
      message: tr('Жидкость уже налита до этого уровня'),
    };
  }
  next = withBody(next, part);
  const created = next.bodies[next.bodies.length - 1];
  const made = resolveBodies(next, resolveScene(next)).find((candidate) => candidate.id === created.id);
  if (!made?.geometry) {
    return {
      ok: false,
      reason: made?.error ?? tr('Плоскость уровня совпадает с основанием или проходит через вершину: жидкости нет или налито доверху'),
    };
  }
  return {
    ok: true,
    scene: next,
    selection: { kind: 'body', id: created.id },
    done: false,
    message: tr('Налито до середины высоты. Уровень двигает ползунок «Параллельный перенос» у сечения и у воды.'),
  };
}

/** The horizontal face the polyhedron stands on or hangs from, lowest first, with three of its corners not on one line. */
function horizontalFace(faces: readonly FigureFace[], resolved: ResolvedScene): string[] | null {
  const candidates = faces
    .filter((face) => face.positions.length >= 3)
    .filter((face) => vIsZero(vCross(vCross(vSub(face.positions[1], face.positions[0]), vSub(face.positions[2], face.positions[0])), UP)))
    .sort((a, b) => radSign(vSub(a.positions[0], b.positions[0]).z));
  const face = candidates[0];
  if (!face) return null;
  for (let i = 2; i < face.ids.length; i += 1) {
    const [a, b, c] = [face.positions[0], face.positions[1], face.positions[i]];
    if (!vIsZero(vCross(vSub(b, a), vSub(c, a))) && resolved.byId.has(face.ids[i])) return [face.ids[0], face.ids[1], face.ids[i]];
  }
  return null;
}

/** `keepLevel`: the plane stands where the slider put it, even at its own place; otherwise a plane at the start of its range is taken to the middle. */
function pourIntoFigure(scene: Scene, resolved: ResolvedScene, faces: readonly FigureFace[], keepLevel = false): LiquidPlan {
  if (!figureHull(scene) || faces.length === 0) return { ok: false, reason: tr('В сцене нет многогранника') };
  const refs = horizontalFace(faces, resolved);
  if (!refs) return { ok: false, reason: NOT_STANDING };
  let next = withSection(scene, { refs });
  const section = sectionOnPlane(next, { refs });
  if (!section) return { ok: false, reason: tr('Сечение не построено') };

  // The level stays where the teacher left the slider; a section new to the scene starts at the middle of the height.
  let shift = section.shift;
  if (!keepLevel && (shift === undefined || planeShare(shift)?.n === 0n)) {
    const range = sectionShiftRange(next, resolveScene(next), figureFacesOf(next), section);
    if (typeof range === 'string') return { ok: false, reason: range };
    const middle = radDiv(radAdd(range.min, range.max), radFromInt(2));
    const share = middle === null ? null : radAsRat(middle);
    if (!share) return { ok: false, reason: tr('Середина высоты не выражается дробью: задайте уровень ползунком «Параллельный перенос»') };
    shift = shareText(share);
    next = {
      ...next,
      sections: next.sections.map((item) => (item.id === section.id ? { ...item, ...(shift === undefined ? {} : { shift }) } : item)),
    };
  }

  // Water already standing at this level: nothing to pour.
  const level = planLowerPolyhedron(next, resolveScene(next), figureFacesOf(next), section.id);
  if (!level.ok) return level;
  const standing = next.polyhedra.filter((polyhedron) => polyhedron.color === 'water');
  if (level.done && standing.length === 1 && standing[0].id === level.id) {
    return {
      ok: true,
      scene: next,
      selection: { kind: 'polyhedron', id: level.id },
      done: next === scene,
      message: tr('Жидкость уже налита до этого уровня'),
    };
  }

  // The water poured at another level is replaced, not kept beside the new one.
  for (const old of standing) next = withoutPolyhedron(next, old.id);
  const part = planLowerPolyhedron(next, resolveScene(next), figureFacesOf(next), section.id);
  if (!part.ok) return part;
  const poured = updatePolyhedron(part.scene, part.id, { color: 'water' });
  return {
    ok: true,
    scene: poured,
    selection: { kind: 'polyhedron', id: part.id },
    done: false,
    message: tr('Налито до уровня сечения. Уровень двигает ползунок «Параллельный перенос» у сечения и у воды.'),
    leftovers: staleSectionParts(poured, resolveScene(poured), figureFacesOf(poured), section.id),
  };
}

const figureFacesOf = (scene: Scene): FigureFace[] => computeFigure(scene, resolveScene(scene)).faces;

export function planLiquid(scene: Scene, resolved: ResolvedScene, faces: readonly FigureFace[], target: LiquidTarget): LiquidPlan {
  return target.kind === 'body' ? pourIntoBody(scene, resolved, faces, target.id) : pourIntoFigure(scene, resolved, faces);
}

/** The section whose plane a water part stands on: the one its centre or its corners are written against. */
function levelSectionOfRefs(scene: Scene, refs: readonly string[]): SceneSection | null {
  for (const id of refs) {
    const def = scene.points.find((point) => point.id === id)?.def;
    if (def?.kind !== 'cross-plane') continue;
    const section = scene.sections.find((candidate) => ownedCorner(candidate, def));
    if (section) return section;
  }
  return null;
}

/** The section whose level this water body or water polyhedron is, or null for anything else. */
export function levelSectionOf(scene: Scene, host: { kind: 'body' | 'polyhedron'; id: string }): SceneSection | null {
  if (host.kind === 'body') {
    const body = scene.bodies.find((candidate) => candidate.id === host.id);
    return body?.color === 'water' ? levelSectionOfRefs(scene, bodyRefs(body)) : null;
  }
  const polyhedron = scene.polyhedra.find((candidate) => candidate.id === host.id);
  return polyhedron?.color === 'water' ? levelSectionOfRefs(scene, polyhedron.refs) : null;
}

/** Whether a liquid stands on this section: its plane is a level, not three points the teacher named. */
export function isLevelSection(scene: Scene, section: SceneSection): boolean {
  return (
    scene.bodies.some((body) => levelSectionOf(scene, { kind: 'body', id: body.id })?.id === section.id) ||
    scene.polyhedra.some((polyhedron) => levelSectionOf(scene, { kind: 'polyhedron', id: polyhedron.id })?.id === section.id)
  );
}

/**
 * The scene after the plane of `before` is moved to `shift` (`moved` already holds the new share), with the water
 * that stands on its corners following it. The corners are points on the edges of the figure: while the moved
 * plane crosses the same edges they are rewritten against the new share and the polyhedron on them, the sides
 * between them and the selection all stay; a plane that passes a vertex crosses other edges, and the water is
 * poured again at the new level. At the ends of the range, where the plane only touches the figure, the corners
 * slide onto its vertices and the water is the empty or the full figure.
 */
export function followLiquidLevel(
  moved: Scene,
  before: SceneSection,
  shift: string | undefined,
): { scene: Scene; leftovers?: LiquidLeftovers } {
  const water = new Set(moved.polyhedra.filter((polyhedron) => polyhedron.color === 'water').flatMap((polyhedron) => polyhedron.refs));
  const corners = new Set(moved.points.filter((point) => water.has(point.id) && isCornerNow(before, point.def)).map((point) => point.id));
  if (corners.size === 0) return { scene: moved };
  const candidate = withCornersAt(moved, before, shift, corners);
  const resolved = resolveScene(candidate);
  const faces = computeFigure(candidate, resolved).faces;
  const after = candidate.sections.find((section) => section.id === before.id);
  const found = after ? resolveSections(candidate, resolved, faces).find((item) => item.id === before.id) : undefined;
  // A plane that touches the figure or lies in a face crosses no edge: the corners are on its vertices, and that is the level.
  if (!after || found?.geometry?.kind !== 'polygon' || found.geometry.coincidesWithFace) return { scene: candidate };
  const places = sectionCorners(candidate, after, found.geometry, resolved);
  const standing = new Set(places.map((place) => place.pointId));
  if (places.every((place) => place.pointId !== null) && [...corners].every((id) => standing.has(id))) return { scene: candidate };
  const poured = pourIntoFigure(moved, resolveScene(moved), faces, true);
  return poured.ok ? { scene: poured.scene, leftovers: poured.leftovers } : { scene: moved };
}
