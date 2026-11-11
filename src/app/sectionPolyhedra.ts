/** The two convex polyhedra separated by the current section plane, as ordinary point-defined bodies. */
import { tr } from '../i18n/messages';
import { RAD_ONE, RAD_ZERO, radSign, radSub, type Rad } from '../math/rad';
import { type V3, vCross, vDot, vIsZero, vSub } from '../math/vec3';
import type { FigureFace } from '../model/figure';
import { figureHull, pyramidApex } from '../model/bodyRelations';
import { polyhedronCornerIds, withPolyhedron } from '../model/polyhedra';
import { resolveScene } from '../model/resolveScene';
import { resolveSections, sectionBasePlane } from '../model/sections';
import { SPACE_TARGET, type ResolvedScene, type Scene } from '../model/types';
import { planPolyhedron } from './polyhedronConstructions';
import { planSectionParts } from './sectionConstructions';

export type SectionPolyhedraPlan =
  | { ok: false; reason: string }
  | {
      ok: true;
      scene: Scene;
      /** Negative and positive half-spaces of the section's own normal, respectively. */
      bodies: readonly [string, string];
      fresh: string[];
      done: boolean;
      message: string;
    };

/** The vertices of the figure on each side of the section plane, and the section's own corners. */
type SectionSides =
  | { ok: false; reason: string }
  | { ok: true; sides: [string[], string[]]; corners: Extract<ReturnType<typeof planSectionParts>, { ok: true }> };

function sectionSides(scene: Scene, resolved: ResolvedScene, faces: readonly FigureFace[], id: string): SectionSides {
  const section = scene.sections.find((candidate) => candidate.id === id);
  if (!section) return { ok: false, reason: tr('Сечение удалено') };
  if (section.target === SPACE_TARGET) return { ok: false, reason: tr('Плоскость в пространстве ничего не рассекает: частей у неё нет') };
  if (section.target !== undefined)
    return {
      ok: false,
      reason: tr('Два многогранника строятся только при рассечении многогранника: части круглого тела не являются многогранниками.'),
    };
  const cut = resolveSections(scene, resolved, faces).find((candidate) => candidate.id === id);
  if (!cut?.geometry) return { ok: false, reason: cut?.contact?.text ?? cut?.error ?? tr('Сечение не построено') };
  if (cut.geometry.kind !== 'polygon') return { ok: false, reason: tr('Это сечение — не многоугольник') };
  const base = sectionBasePlane(scene, resolved, section);
  if (typeof base === 'string') return { ok: false, reason: base };
  // A moved section keeps the base normal, but its polygon lies in the translated plane.
  // Reading a point of that polygon avoids duplicating the model's exact shift calculation.
  const point = cut.geometry.polygon[0];
  const vertices = polyhedronCornerIds(faces);
  const sides: [string[], string[]] = [[], []];
  let negative = false,
    positive = false;
  try {
    for (const vertex of vertices) {
      const position = resolved.byId.get(vertex)?.position;
      if (!position) return { ok: false, reason: tr('Вершину сечения не удалось связать с фигурой') };
      const sign = radSign(vDot(base.normal, vSub(position, point)));
      negative ||= sign < 0;
      positive ||= sign > 0;
      if (sign <= 0) sides[0].push(vertex);
      if (sign >= 0) sides[1].push(vertex);
    }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : tr('Не удалось определить знак точного числа') };
  }
  if (!negative || !positive)
    return {
      ok: false,
      reason: tr('Плоскость не разделяет многогранник на две объёмные части: все его вершины лежат по одну сторону от неё или на ней.'),
    };
  const corners = planSectionParts(scene, resolved, faces, id);
  if (!corners.ok) return corners;
  return { ok: true, sides, corners };
}

/** No saved half-space or face list: exact corner definitions and the existing polyhedron model suffice. */
export function planSectionPolyhedra(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  id: string,
): SectionPolyhedraPlan {
  const cut = sectionSides(scene, resolved, faces, id);
  if (!cut.ok) return cut;
  const { sides, corners } = cut;
  let next = corners.scene;
  const nextResolved = resolveScene(next);
  const bodies: string[] = [],
    fresh: string[] = [];
  for (const side of sides) {
    const refs = [...new Set([...side, ...corners.corners])];
    const body = planPolyhedron(next, nextResolved, refs);
    if (!body.ok) return body;
    bodies.push(body.id);
    if (!body.existing) fresh.push(body.id);
    next = withPolyhedron(next, refs);
  }
  const done = fresh.length === 0 && corners.done;
  return {
    ok: true,
    scene: next,
    bodies: [bodies[0], bodies[1]],
    fresh,
    done,
    message: done
      ? tr('Оба многогранника по разные стороны от секущей плоскости уже построены')
      : tr('Построены два многогранника по разные стороны от секущей плоскости. Объём каждого можно найти в его действиях.'),
  };
}

export type CutOffPyramidPlan =
  | { ok: false; reason: string }
  | { ok: true; scene: Scene; id: string; done: boolean; message: string };

/**
 * The pyramid cut off the figure by a section parallel to its base: the side polyhedron that holds the apex,
 * on the same corners the two-polyhedra plan uses. It is similar to the whole with the apex for the centre
 * (`similarities` in `model/bodyRelations.ts`), which no stored fact says.
 */
export function planCutOffPyramid(scene: Scene, resolved: ResolvedScene, faces: readonly FigureFace[], id: string): CutOffPyramidPlan {
  const section = scene.sections.find((candidate) => candidate.id === id);
  if (!section) return { ok: false, reason: tr('Сечение удалено') };
  const base = sectionBasePlane(scene, resolved, section);
  if (typeof base === 'string') return { ok: false, reason: base };
  const hull = figureHull(scene);
  const normalOf = (face: { positions: readonly V3[] }): V3 =>
    vCross(vSub(face.positions[1], face.positions[0]), vSub(face.positions[2], face.positions[0]));
  const apexFace = hull?.faces.find((face) => pyramidApex(hull, face.ids) !== null && vIsZero(vCross(normalOf(face), base.normal)));
  const apex = hull && apexFace ? pyramidApex(hull, apexFace.ids) : null;
  if (apex === null) return { ok: false, reason: tr('Отсечённая пирамида строится у сечения, параллельного основанию пирамиды') };
  const cut = sectionSides(scene, resolved, faces, id);
  if (!cut.ok) return cut;
  const side = cut.sides.find((vertices) => vertices.includes(apex));
  if (!side) return { ok: false, reason: tr('Вершина пирамиды лежит на секущей плоскости: отсечённой пирамиды нет') };
  const refs = [...new Set([...side, ...cut.corners.corners])];
  const part = planPolyhedron(cut.corners.scene, resolveScene(cut.corners.scene), refs);
  if (!part.ok) return part;
  const done = part.existing && cut.corners.done;
  return {
    ok: true,
    scene: part.existing ? cut.corners.scene : withPolyhedron(cut.corners.scene, refs),
    id: part.id,
    done,
    message: done ? tr('Отсечённая пирамида уже построена') : tr('Построена отсечённая пирамида: она гомотетична данной с центром гомотетии в вершине'),
  };
}

export type LowerPolyhedronPlan =
  | { ok: false; reason: string }
  | { ok: true; scene: Scene; id: string; refs: string[]; done: boolean };

/**
 * The polyhedron on the lower side of a horizontal section: the one whose own vertices (those not in the plane)
 * lie below it. The liquid level pours into it.
 */
export function planLowerPolyhedron(scene: Scene, resolved: ResolvedScene, faces: readonly FigureFace[], id: string): LowerPolyhedronPlan {
  const section = scene.sections.find((candidate) => candidate.id === id);
  if (!section) return { ok: false, reason: tr('Сечение удалено') };
  const base = sectionBasePlane(scene, resolved, section);
  if (typeof base === 'string') return { ok: false, reason: base };
  if (!vIsZero(vCross(base.normal, { x: RAD_ZERO, y: RAD_ZERO, z: RAD_ONE }))) {
    return { ok: false, reason: tr('Уровень жидкости горизонтален: плоскость сечения должна быть горизонтальной') };
  }
  const cut = sectionSides(scene, resolved, faces, id);
  if (!cut.ok) return cut;
  const height = (vertex: string): Rad => resolved.byId.get(vertex)?.position?.z ?? RAD_ZERO;
  const exclusive = (own: string[], other: string[]): string | undefined => own.find((vertex) => !other.includes(vertex));
  const [first, second] = [exclusive(cut.sides[0], cut.sides[1]), exclusive(cut.sides[1], cut.sides[0])];
  if (first === undefined || second === undefined) return { ok: false, reason: tr('Плоскость не делит многогранник на две части') };
  const lower = radSign(radSub(height(first), height(second))) < 0 ? cut.sides[0] : cut.sides[1];
  const refs = [...new Set([...lower, ...cut.corners.corners])];
  const part = planPolyhedron(cut.corners.scene, resolveScene(cut.corners.scene), refs);
  if (!part.ok) return part;
  return {
    ok: true,
    scene: part.existing ? cut.corners.scene : withPolyhedron(cut.corners.scene, refs),
    id: part.id,
    refs,
    done: part.existing && cut.corners.done,
  };
}
