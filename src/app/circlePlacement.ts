/** Exact circle placement shared by hover, click, and context actions. */
import { vApprox, vEq, type V3 } from '../math/vec3';
import { circleClickToPointDef, resolvedCircleFrame, pointOnCircle } from '../model/onCircle';
import type { FaceSpot, Vec } from '../model/onFace';
import { definitionCircleId } from '../model/definitions';
import { resolveScene } from '../model/resolveScene';
import type { Scene } from '../model/types';

export function circlePlacement(
  scene: Scene,
  id: string,
  at: Vec,
  options: { snap: boolean },
  hiddenPointIds: ReadonlySet<string>,
): { spot: FaceSpot; position: V3 } | null {
  const resolved = resolveScene(scene);
  const frame = resolvedCircleFrame(scene, resolved, id);
  if (typeof frame === 'string') return null;
  const def = circleClickToPointDef(id, frame, at, options);
  if (!def) return null;
  const position = pointOnCircle(frame, def);
  if (typeof position === 'string') return null;
  const distance = (point: V3) => Math.hypot(...vApprox(point).map((value, axis) => value - at[axis]));
  let best: { id: string; position: V3; distance: number } | null = null;
  for (const point of scene.points) {
    if (hiddenPointIds.has(point.id)) continue;
    const candidate = resolved.byId.get(point.id)?.position;
    if (!candidate) continue;
    if (vEq(candidate, position)) return { spot: { kind: 'existing', id: point.id }, position: candidate };
    if (definitionCircleId(point.def) !== id) continue;
    const away = distance(candidate);
    if (away < distance(position) && (!best || away < best.distance)) best = { id: point.id, position: candidate, distance: away };
  }
  return best ? { spot: { kind: 'existing', id: best.id }, position: best.position } : { spot: { kind: 'new', def }, position };
}
