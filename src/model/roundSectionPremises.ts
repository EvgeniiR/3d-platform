/** Shared semantic certificates for round section givens and explanations. */
import { planeFromPoints } from '../geometry/section';
import { tryParseExact } from '../math/parse';
import { radAdd, radEq, radFromInt, radIsZero, radSign, radSub, type Rad } from '../math/rad';
import { vDot, vEq, vSub, type V3 } from '../math/vec3';
import { resolveBodies, type BodyGeometry } from './bodies';
import { resolveScene } from './resolveScene';
import { bodySurfacePoint } from './bodySurface';
import type { Scene, SceneBody } from './types';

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

type RoundSectionLocation =
  | { kind: 'level' | 'latitude'; value: Rad }
  | { kind: 'axial-rim'; pointId: string; cap: 'base' | 'top' }
  | { kind: 'central-sphere'; centreId: string; surfaceIds: readonly [string, string]; perpendicular: boolean };

/** Axis and centre sections need only the incidence that fixes their kind. */
function axisOrCentreLocation(scene: Scene, body: SceneBody, geometry: BodyGeometry, selected: Selected): RoundSectionLocation | null {
  if (selected.length !== 3 || !planeFromPoints(selected[0].position, selected[1].position, selected[2].position)) return null;

  if (body.kind === 'sphere' && geometry.kind === 'sphere') {
    if (!selected.some((point) => point.id === body.center)) return null;
    const [first, second] = selected.filter((point) => point.id !== body.center);
    if (
      ![first, second].every((point) => {
        const def = scene.points.find((candidate) => candidate.id === point.id)?.def;
        if (!(def?.kind === 'sphere-angle' || (def?.kind === 'on-body' && def.surface === 'sphere')) || def.bodyId !== body.id)
          return false;
        const certified = bodySurfacePoint(geometry, def);
        return typeof certified !== 'string' && vEq(certified, point.position);
      })
    )
      return null;
    return {
      kind: 'central-sphere',
      centreId: body.center,
      surfaceIds: [first.id, second.id],
      perpendicular: radIsZero(vDot(vSub(first.position, geometry.center), vSub(second.position, geometry.center))),
    };
  }
  if (body.kind === 'sphere' || geometry.kind === 'sphere') return null;
  const far = body.kind === 'cone' ? body.apex : body.top;
  if (![body.base, far].every((id) => selected.some((point) => point.id === id))) return null;
  const rim = selected.find((point) => point.id !== body.base && point.id !== far);
  if (!rim) return null;
  const def = scene.points.find((point) => point.id === rim.id)?.def;
  if (def?.kind !== 'rim-angle' || def.bodyId !== body.id) return null;
  const certified = bodySurfacePoint(geometry, def);
  return typeof certified === 'string' || !vEq(certified, rim.position) ? null : { kind: 'axial-rim', pointId: rim.id, cap: def.cap };
}

const lastSceneLocations = new WeakMap<Scene, { bodyId: string; pointIds: readonly string[]; location: RoundSectionLocation | null }>();

/** One retained question per immutable scene avoids resolving geometry during hover/reveal. */
export function sceneRoundSectionLocation(scene: Scene, bodyId: string, pointIds: readonly string[]): RoundSectionLocation | null {
  if (pointIds.length !== 3) return null;
  const previous = lastSceneLocations.get(scene);
  if (
    previous?.bodyId === bodyId &&
    previous.pointIds.length === pointIds.length &&
    previous.pointIds.every((id, index) => id === pointIds[index])
  )
    return previous.location;
  const body = scene.bodies.find((candidate) => candidate.id === bodyId);
  const resolved = resolveScene(scene);
  const geometry = resolveBodies(scene, resolved).find((body) => body.id === bodyId)?.geometry;
  const selected = pointIds.flatMap((id) => {
    const point = resolved.byId.get(id);
    return point?.position ? [{ id, position: point.position }] : [];
  });
  const check = {
    cone: coneSectionLevel,
    cylinder: cylinderSectionLevel,
    sphere: sphereSectionLatitude,
    frustum: () => null,
  };
  const value = geometry ? check[geometry.kind](scene, { id: bodyId, geometry }, selected) : null;
  const location: RoundSectionLocation | null =
    value === null
      ? body && geometry
        ? axisOrCentreLocation(scene, body, geometry, selected)
        : null
      : { kind: geometry?.kind === 'sphere' ? 'latitude' : 'level', value };
  lastSceneLocations.set(scene, { bodyId, pointIds: [...pointIds], location });
  return location;
}
