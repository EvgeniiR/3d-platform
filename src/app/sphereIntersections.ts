import { tr } from '../i18n/messages';
import { displayName } from '../math/format';
import { vEq } from '../math/vec3';
import { resolveBodies } from '../model/bodies';
import { isBodySurfaceDef } from '../model/bodySurface';
import { resolveScene } from '../model/resolveScene';
import { addPoint, findPointByDefinition, suggestAuxName } from '../model/sceneObjects';
import type { PointDef, Scene } from '../model/types';
import { intersectLineSphere, SPHERE_INTERSECTION_MISS } from '../model/sphereIntersection';

type SphereIntersectionPlan = { ok: true; scene: Scene; pointIds: string[] } | { ok: false; reason: string };

/** One construction for both branches. A failed second point leaves the source scene intact. */
export function constructSphereIntersections(
  source: Scene,
  bodyId: string,
  a: string,
  b: string,
  resolved = resolveScene(source),
): SphereIntersectionPlan {
  // The UI selects an undirected line. Stable endpoint ids keep branch order through renaming
  // and reuse the same construction when either the line or the sphere is chosen first.
  if (a > b) [a, b] = [b, a];
  const definition = source.bodies.find((item) => item.id === bodyId);
  if (definition?.kind !== 'sphere') return { ok: false, reason: tr('Укажите сферу') };
  const body = resolveBodies(source, resolved).find((item) => item.id === bodyId);
  const sphere = body?.geometry;
  const from = resolved.byId.get(a)?.position;
  const to = resolved.byId.get(b)?.position;
  if (sphere?.kind !== 'sphere') return { ok: false, reason: body?.error ?? tr('Сфера недоступна') };
  if (!from || !to) return { ok: false, reason: tr('Точки прямой недоступны') };
  const outcome = intersectLineSphere(sphere, from, to);
  if (!outcome.ok) return outcome;
  const { intersections } = outcome;
  if (!intersections.length) return { ok: false, reason: SPHERE_INTERSECTION_MISS };
  const { center, radius } = definition;
  const radiusEndpoint =
    radius.kind === 'to-point' ? (radius.from === center ? radius.to : radius.to === center ? radius.from : null) : null;
  let scene = source;
  const pointIds: string[] = [];
  for (const { branch, position } of intersections) {
    const def: PointDef = { kind: 'cross-sphere', bodyId, a, b, branch };
    const matching = findPointByDefinition(scene, def);
    const coincident = matching ? undefined : resolved.valid.find((point) => vEq(point.position, position));
    const occupant = matching ?? source.points.find((point) => point.id === coincident?.id);
    if (occupant) {
      // A line endpoint defined on the sphere stays a hit when the operands change.
      // The point that supplies the radius from the centre also has that guarantee.
      const existing = occupant.def;
      const onSphere = (existing.kind === 'cross-sphere' || isBodySurfaceDef(existing)) && existing.bodyId === bodyId;
      const supported = (occupant.id === a || occupant.id === b) && (onSphere || occupant.id === radiusEndpoint);
      if (!matching && !supported) {
        return {
          ok: false,
          reason: tr('В месте пересечения уже стоит точка {{0}}, заданная другим способом. Новые точки не построены.', [
            displayName(occupant.name),
          ]),
        };
      }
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
