/** Shared semantic certificates for round section givens and explanations. */
import { planeFromPoints } from '../geometry/section';
import { tryParseExact } from '../math/parse';
import { radAdd, radEq, radFromInt, radSign, radSub, type Rad } from '../math/rad';
import { vEq, type V3 } from '../math/vec3';
import { resolveBodies, type BodyGeometry } from './bodies';
import { resolveScene } from './resolveScene';
import { bodySurfacePoint } from './bodySurface';
import type { Scene } from './types';

type Selected = readonly { id: string; position: V3 }[];

/**
 * Three distinct side points of a cylinder or cone at one height share `t` determine a level
 * plane. The share is read from the definitions and certified against the current geometry,
 * so a point that was moved or redefined as raw coordinates gives no premise.
 */
function sideSectionLevel(
  kind: 'cylinder' | 'cone',
  scene: Scene,
  body: { id: string; geometry: BodyGeometry },
  selected: Selected,
): Rad | null {
  if (
    body.geometry.kind !== kind ||
    selected.length !== 3 ||
    !planeFromPoints(selected[0].position, selected[1].position, selected[2].position)
  )
    return null;
  const shares: Rad[] = [];
  for (const point of selected) {
    const def = scene.points.find((candidate) => candidate.id === point.id)?.def;
    if (
      !def ||
      !(def.kind === 'side-angle' || (def.kind === 'on-body' && def.surface === 'side')) ||
      def.bodyId !== body.id ||
      def.t === undefined
    )
      return null;
    const share = tryParseExact(def.t);
    if (!share.ok || radSign(share.value) < 0 || radSign(radSub(share.value, radFromInt(1))) > 0) return null;
    // The apex is one point for every angle: a cone share of 1 is not a plane.
    if (kind === 'cone' && radEq(share.value, radFromInt(1))) return null;
    const certified = bodySurfacePoint(body.geometry, def);
    if (typeof certified === 'string' || !vEq(certified, point.position)) return null;
    shares.push(share.value);
  }
  return shares.every((value) => radEq(value, shares[0])) ? shares[0] : null;
}

/** Three distinct generators cut at the same fraction determine a level plane. */
export function cylinderSectionLevel(scene: Scene, body: { id: string; geometry: BodyGeometry }, selected: Selected): Rad | null {
  return sideSectionLevel('cylinder', scene, body, selected);
}

/** The same for a cone, where the share is below 1: the plane is parallel to the base. */
export function coneSectionLevel(scene: Scene, body: { id: string; geometry: BodyGeometry }, selected: Selected): Rad | null {
  return sideSectionLevel('cone', scene, body, selected);
}

/**
 * Three distinct `sphere-angle` points of one latitude |φ| < 90° determine a plane parallel to
 * the equatorial plane (the poles are one point for every longitude). Returns φ in degrees.
 */
export function sphereSectionLatitude(scene: Scene, body: { id: string; geometry: BodyGeometry }, selected: Selected): Rad | null {
  if (
    body.geometry.kind !== 'sphere' ||
    selected.length !== 3 ||
    !planeFromPoints(selected[0].position, selected[1].position, selected[2].position)
  )
    return null;
  const latitudes: Rad[] = [];
  for (const point of selected) {
    const def = scene.points.find((candidate) => candidate.id === point.id)?.def;
    if (!def || def.kind !== 'sphere-angle' || def.bodyId !== body.id) return null;
    const latitude = tryParseExact(def.latitude);
    if (!latitude.ok || radSign(radSub(radFromInt(90), latitude.value)) <= 0 || radSign(radAdd(radFromInt(90), latitude.value)) <= 0)
      return null;
    const certified = bodySurfacePoint(body.geometry, def);
    if (typeof certified === 'string' || !vEq(certified, point.position)) return null;
    latitudes.push(latitude.value);
  }
  return latitudes.every((value) => radEq(value, latitudes[0])) ? latitudes[0] : null;
}

const lastSceneLevels = new WeakMap<Scene, { bodyId: string; pointIds: readonly string[]; level: Rad | null }>();

/** One retained question per immutable scene avoids resolving geometry during hover/reveal. */
export function sceneSectionLevel(scene: Scene, bodyId: string, pointIds: readonly string[]): Rad | null {
  if (pointIds.length !== 3) return null;
  const previous = lastSceneLevels.get(scene);
  if (
    previous?.bodyId === bodyId &&
    previous.pointIds.length === pointIds.length &&
    previous.pointIds.every((id, index) => id === pointIds[index])
  )
    return previous.level;
  const resolved = resolveScene(scene);
  const geometry = resolveBodies(scene, resolved).find((body) => body.id === bodyId)?.geometry;
  const selected = pointIds.flatMap((id) => {
    const point = resolved.byId.get(id);
    return point?.position ? [{ id, position: point.position }] : [];
  });
  const level = !geometry
    ? null
    : geometry.kind === 'cone'
      ? coneSectionLevel(scene, { id: bodyId, geometry }, selected)
      : cylinderSectionLevel(scene, { id: bodyId, geometry }, selected);
  lastSceneLevels.set(scene, { bodyId, pointIds: [...pointIds], level });
  return level;
}

/** The generated condition describes only cylinder generators in words; a cone level has none yet. */
export function sceneCylinderSectionLevel(scene: Scene, bodyId: string, pointIds: readonly string[]): Rad | null {
  return scene.bodies.find((body) => body.id === bodyId)?.kind === 'cylinder' ? sceneSectionLevel(scene, bodyId, pointIds) : null;
}
