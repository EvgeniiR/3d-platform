import { tr } from '../i18n/messages';
/** Atomic construction of the exact intersections of a face circle and a line. */
import { displayName } from '../math/format';
import { resolveCircles } from '../model/circles';
import { intersectLineCircle } from '../model/circleIntersection';
import { findPointAt, resolveScene } from '../model/resolveScene';
import { addPoint, findPointByDefinition, suggestAuxName } from '../model/sceneObjects';
import type { PointDef, Scene } from '../model/types';
import { findCircleContact, pointDefinedOnCircle } from './circleConstructions';

export type CircleIntersectionsResult = { ok: true; scene: Scene; pointIds: string[] } | { ok: false; reason: string };

export function constructCircleIntersections(source: Scene, circleId: string, a: string, b: string): CircleIntersectionsResult {
  if (a === b) return { ok: false, reason: tr('Для прямой выберите две разные точки') };
  // The form asks for an undirected line; branch names follow one stable endpoint order.
  if (a > b) [a, b] = [b, a];
  const resolved = resolveScene(source);
  const circle = source.circles.find((item) => item.id === circleId);
  const geometry = resolveCircles(source, resolved).find((item) => item.id === circleId)?.geometry;
  const from = resolved.byId.get(a)?.position;
  const to = resolved.byId.get(b)?.position;
  if (!circle || !geometry || !from || !to) return { ok: false, reason: tr('Окружность или точки прямой недоступны') };
  const outcome = intersectLineCircle(geometry, from, to);
  if (!outcome.ok) return outcome;
  if (!outcome.intersections.length) return { ok: false, reason: tr('Прямая не пересекает окружность') };
  let scene = source;
  const pointIds: string[] = [];
  for (const intersection of outcome.intersections) {
    const def: PointDef = { kind: 'cross-circle', circleId, a, b, branch: intersection.branch };
    const matching = findPointByDefinition(scene, def);
    const occupant = matching ?? findPointAt(scene, def);
    if (occupant) {
      // An explicitly circle-supported endpoint needs no second point. An accidental
      // coincidence with an unrelated construction cannot carry an intersection claim.
      const supported =
        ((occupant.id === a || occupant.id === b) && pointDefinedOnCircle(scene, circle, occupant.id)) ||
        findCircleContact(scene, circle, a, b)?.id === occupant.id;
      if (!matching && !supported)
        return {
          ok: false,
          reason: tr('В месте пересечения уже стоит точка {{0}}, заданная другим способом. Новые точки не построены.', [
            displayName(occupant.name),
          ]),
        };
      pointIds.push(occupant.id);
      if (occupant.hidden)
        scene = { ...scene, points: scene.points.map((point) => (point.id === occupant.id ? { ...point, hidden: undefined } : point)) };
    } else {
      const added = addPoint(scene, { name: suggestAuxName(scene), role: 'aux', def });
      scene = added.scene;
      pointIds.push(added.id);
    }
  }
  return { ok: true, scene, pointIds };
}
