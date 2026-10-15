/** Visibility-aware placement of a point on a round solid. */

import { vApprox, vEq, type V3 } from '../math/vec3';
import { bodyDefSurface, isBodySurfaceDef, type BodySurface, type BodySurfaceDef } from '../model/bodySurface';
import type { FaceSpot, Vec } from '../model/onFace';
import { definitionBodyId } from '../model/definitions';
import { resolveScene } from '../model/resolveScene';
import type { Scene } from '../model/types';

export interface BodySurfacePlacement {
  /** What pointer placement will reuse or create. */
  spot: FaceSpot;
  /** Exact position shown by preview and selected by the click. */
  position: V3;
  /** Surface highlighted under that position. */
  surface: BodySurface;
}

/**
 * Choose the target promised by preview and used by pointer placement.
 *
 * A legacy chart point can lie between named angle rungs. It wins when it is closer to
 * the raw hit than the proposed rung, but only while it is actually drawn. Exact twins
 * obey the same visibility rule: a hidden point is not an active area, while a point
 * forced visible by a task is absent from `hiddenPointIds` and remains eligible.
 */
export function bodySurfacePlacement(
  scene: Scene,
  def: BodySurfaceDef,
  hit: Vec,
  hiddenPointIds: ReadonlySet<string>,
): BodySurfacePlacement | null {
  // Resolve the probe through the scene itself so proximity and exact coincidence use
  // the same geometry as every persisted point.
  const probeId = '#surface-spot';
  const resolved = resolveScene({
    ...scene,
    points: [...scene.points, { id: probeId, name: '?', role: 'aux', def }],
  });
  const proposed = resolved.byId.get(probeId)?.position;
  if (!proposed) return null;

  const proposedSurface = bodyDefSurface(def);
  const reach = distance(vApprox(proposed), hit);
  let nearest: { id: string; away: number; position: V3; surface: BodySurface } | null = null;
  for (const point of scene.points) {
    if (hiddenPointIds.has(point.id)) continue;
    const position = resolved.byId.get(point.id)?.position;
    if (!position) continue;
    const surface = isBodySurfaceDef(point.def) && point.def.bodyId === def.bodyId ? bodyDefSurface(point.def) : proposedSurface;
    if (vEq(position, proposed)) {
      return { spot: { kind: 'existing', id: point.id }, position, surface };
    }
    if (definitionBodyId(point.def) !== def.bodyId) continue;
    const away = distance(vApprox(position), hit);
    if (away < reach && (!nearest || away < nearest.away)) {
      nearest = { id: point.id, away, position, surface };
    }
  }
  return nearest
    ? {
        spot: { kind: 'existing', id: nearest.id },
        position: nearest.position,
        surface: nearest.surface,
      }
    : { spot: { kind: 'new', def }, position: proposed, surface: proposedSurface };
}

function distance(a: Vec, b: Vec): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
