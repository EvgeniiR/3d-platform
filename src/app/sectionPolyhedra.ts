/** The two convex polyhedra separated by the current section plane, as ordinary point-defined bodies. */
import { tr } from '../i18n/messages';
import { radSign } from '../math/rad';
import { vDot, vSub } from '../math/vec3';
import type { FigureFace } from '../model/figure';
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

/** No saved half-space or face list: exact corner definitions and the existing polyhedron model suffice. */
export function planSectionPolyhedra(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  id: string,
): SectionPolyhedraPlan {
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
  if (cut.geometry.kind !== 'polygon') return { ok: false, reason: tr('У этого сечения нет многоугольника') };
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
      ? tr('Оба многогранника по сторонам секущей плоскости уже построены')
      : tr('Построены два многогранника по сторонам секущей плоскости. Их объёмы можно найти из действий каждого многогранника.'),
  };
}
