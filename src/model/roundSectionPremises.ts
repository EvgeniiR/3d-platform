/** Shared semantic certificates for round section givens and explanations. */
import { planeFromPoints } from '../geometry/section';
import { tryParseExact } from '../math/parse';
import { radEq, radFromInt, radSign, radSub, type Rad } from '../math/rad';
import { vEq, type V3 } from '../math/vec3';
import { resolveBodies, type BodyGeometry } from './bodies';
import { resolveScene } from './scene';
import { bodySurfacePoint } from './bodySurface';
import type { Scene } from './types';

/** Three distinct generators cut at the same fraction determine a level plane. */
export function cylinderSectionLevel(
  scene: Scene,
  body: { id: string; geometry: BodyGeometry },
  selected: readonly { id: string; position: V3 }[],
): Rad | null {
  if (body.geometry.kind !== 'cylinder' || selected.length !== 3
    || !planeFromPoints(selected[0].position, selected[1].position, selected[2].position)) return null;
  const shares: Rad[] = [];
  for (const point of selected) {
    const def = scene.points.find(candidate => candidate.id === point.id)?.def;
    if (!def || !(def.kind === 'side-angle' || (def.kind === 'on-body' && def.surface === 'side'))
      || def.bodyId !== body.id || def.t === undefined) return null;
    const share = tryParseExact(def.t);
    if (!share.ok || radSign(share.value) < 0 || radSign(radSub(share.value, radFromInt(1))) > 0) return null;
    const certified = bodySurfacePoint(body.geometry, def);
    if (typeof certified === 'string' || !vEq(certified, point.position)) return null;
    shares.push(share.value);
  }
  return shares.every(value => radEq(value, shares[0])) ? shares[0] : null;
}

const lastSceneLevels = new WeakMap<Scene, { bodyId: string; pointIds: readonly string[]; level: Rad | null }>();

/** One retained question per immutable scene avoids resolving geometry during hover/reveal. */
export function sceneCylinderSectionLevel(scene: Scene, bodyId: string, pointIds: readonly string[]): Rad | null {
  if (pointIds.length !== 3) return null;
  const previous = lastSceneLevels.get(scene);
  if (previous?.bodyId === bodyId && previous.pointIds.length === pointIds.length
    && previous.pointIds.every((id, index) => id === pointIds[index])) return previous.level;
  const resolved = resolveScene(scene);
  const geometry = resolveBodies(scene, resolved).find(body => body.id === bodyId)?.geometry;
  const selected = pointIds.flatMap(id => {
    const point = resolved.byId.get(id);
    return point?.position ? [{ id, position: point.position }] : [];
  });
  const level = geometry ? cylinderSectionLevel(scene, { id: bodyId, geometry }, selected) : null;
  lastSceneLevels.set(scene, { bodyId, pointIds: [...pointIds], level });
  return level;
}
