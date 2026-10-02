/**
 * The exact side of a projection drawing: what can be labelled on it.
 *
 * The layout of the drawing is computed by `src/geometry/project.ts` in ordinary numbers —
 * otherwise the unit vectors of the plane cannot be built. But a projection, unlike a net,
 * also **foreshortens**: the length of an edge is preserved only if the edge is parallel to
 * the drawing plane, and an angle only if both its sides are parallel to it. Labelling a
 * foreshortened length with the true value would be a lie, and approximating it would lose
 * what the platform computes exactly for.
 *
 * So the decision "to label or not" is made here, and exactly: parallelism is the
 * scalar product being equal to zero, not a comparison with epsilon.
 */

import type { DrawingBase } from '../geometry/project';
import type { Plane } from '../geometry/section';
import { angleAnswer, formatNumber, radToPlain } from '../math/format';
import { radAbs, radDiv, radIsZero, radMul } from '../math/rad';
import {
  vApprox,
  vCentroid,
  vCross,
  vDot,
  vIsZero,
  vLen,
  vSub,
  type V3,
} from '../math/vec3';
import type { FigureGeometry } from './figure';

/** The normal of a face from the first three non-degenerate vertices — as the layout takes it too. */
function faceNormal(positions: readonly V3[]): V3 | null {
  if (positions.length < 3) return null;
  const base = vSub(positions[1], positions[0]);
  for (let i = 2; i < positions.length; i += 1) {
    const normal = vCross(base, vSub(positions[i], positions[0]));
    if (!vIsZero(normal)) return normal;
  }
  return null;
}

/**
 * The centre of the figure — the same one the layout takes: first by the vertices, then by
 * all points, then by the faces. These two computations have no right to diverge: the
 * viewing direction is determined by the centre, and the labels would be computed for another plane.
 */
function figureCentre(geometry: FigureGeometry): V3 | null {
  const vertices = geometry.points.filter((point) => point.role === 'vertex');
  if (vertices.length > 0) return vCentroid(vertices.map((point) => point.position));
  if (geometry.points.length > 0) return vCentroid(geometry.points.map((point) => point.position));
  const corners = geometry.faces.flatMap((face) => face.positions);
  return corners.length > 0 ? vCentroid(corners) : null;
}

/**
 * The exact plane of the drawing. Which side the normal points to does not matter: the
 * distance is taken by absolute value, and parallelism and a right angle do not depend on the direction.
 */
export function projectionPlaneOf(geometry: FigureGeometry, base: DrawingBase): Plane | null {
  // A step's plane arrives exact: the solver derived it from the task, so the labels are
  // decided on the very values the step computed with.
  if (base.kind === 'direction') return vIsZero(base.direction) ? null : { point: base.through, normal: base.direction };
  if (base.kind === 'vertex') {
    const point = geometry.points.find((candidate) => candidate.id === base.id);
    const centre = figureCentre(geometry);
    if (!point || !centre) return null;
    const normal = vSub(centre, point.position);
    return vIsZero(normal) ? null : { point: point.position, normal };
  }

  // For a drawing plane through a body there is nothing to label: it has neither a face nor
  // a vertex from which the true values would be computed.
  if (base.kind !== 'face') return null;
  const wanted = [...base.ids].sort().join('|');
  const face = geometry.faces.find((candidate) => [...candidate.ids].sort().join('|') === wanted);
  if (!face) return null;
  const normal = faceNormal(face.positions);
  return normal ? { point: face.positions[0], normal } : null;
}

/** The labels of the drawing: everything that can be said about the figure exactly. */
export interface ProjectionLabels {
  /** The distance from a point to the drawing plane; null — the point lies in it. */
  heightOf(id: string): string | null;
  /** Whether the drawing preserves the length of this segment: the segment is parallel to the plane. */
  undistorted(a: string, b: string): boolean;
  /** Whether the angle at a vertex is shown as right — and whether it really is right. */
  rightAngle(vertex: string, a: string, b: string): boolean;
  /** The tabular angle at a vertex — «60°»; null if it is not tabular, is right, or is foreshortened. */
  angleText(vertex: string, a: string, b: string): string | null;
}

export function projectionLabels(
  geometry: FigureGeometry,
  base: DrawingBase,
): ProjectionLabels | null {
  const plane = projectionPlaneOf(geometry, base);
  if (!plane) return null;

  const at = new Map(geometry.points.map((point) => [point.id, point.position]));
  const legs = (vertex: string, a: string, b: string): [V3, V3] | null => {
    const o = at.get(vertex);
    const u = at.get(a);
    const v = at.get(b);
    if (!o || !u || !v) return null;
    return [vSub(u, o), vSub(v, o)];
  };
  /** A segment is parallel to the plane ⟺ its vector is perpendicular to the normal. */
  const flat = (leg: V3): boolean => radIsZero(vDot(leg, plane.normal));

  return {
    heightOf(id) {
      const point = at.get(id);
      if (!point) return null;
      const raised = vDot(plane.normal, vSub(point, plane.point));
      if (radIsZero(raised)) return null;

      const size = vLen(plane.normal);
      const exact = size ? radDiv(radAbs(raised), size) : null;
      if (exact) return radToPlain(exact);

      const [nx, ny, nz] = vApprox(plane.normal);
      const [lx, ly, lz] = vApprox(vSub(point, plane.point));
      return `≈ ${formatNumber(Math.abs(lx * nx + ly * ny + lz * nz) / Math.hypot(nx, ny, nz))}`;
    },

    undistorted(a, b) {
      const from = at.get(a);
      const to = at.get(b);
      return Boolean(from && to && flat(vSub(to, from)));
    },

    rightAngle(vertex, a, b) {
      const pair = legs(vertex, a, b);
      if (!pair) return false;
      // A right angle is shown as right only if both sides are not foreshortened.
      return flat(pair[0]) && flat(pair[1]) && radIsZero(vDot(pair[0], pair[1]));
    },

    angleText(vertex, a, b) {
      const pair = legs(vertex, a, b);
      if (!pair || !flat(pair[0]) || !flat(pair[1])) return null;

      const product = vDot(pair[0], pair[1]);
      if (radIsZero(product)) return null;

      const lengths = [vLen(pair[0]), vLen(pair[1])];
      if (!lengths[0] || !lengths[1]) return null;
      const cosine = radDiv(product, radMul(lengths[0], lengths[1]));
      if (!cosine) return null;

      // An opaque angle like arccos(√2⁄3) is not written on the drawing: the drawing is not
      // the solution, and an approximation here would only confuse.
      const answer = angleAnswer('arccos', cosine);
      return answer.exactDegrees ? `${answer.degrees}°` : null;
    },
  };
}
