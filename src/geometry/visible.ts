/**
 * What of a convex polyhedron is visible and what is hidden by the solid.
 *
 * The rule is the same for the flat drawing and for the 3D scene, which is why it lives in
 * one place: if the two computations diverged, an edge dashed in a detached drawing would
 * turn out solid in the scene beside it.
 *
 * No search over occlusions is needed. For a convex solid a face is visible if it faces the
 * viewer, and an edge is visible if at least one of its faces faces the viewer. For an
 * arbitrary point the ray from the viewer is clipped by the faces' half-spaces.
 *
 * The module receives only a surface that the model has already verified to be closed and
 * convex; unsupported topology never reaches the visibility computation.
 */

import { occludedBySolid, silhouetteCuts, solidCircles, type Solid } from './quadric';
import { centroid, cross, dot, EPS, length, scale, sub, unit, type Eye, type Vec } from './vec';

export type { Eye };

/**
 * Everything in the scene that can occlude: a convex polyhedron and the round solids beside it.
 *
 * Gathered into one record because the question "is this visible" is put to the scene as a
 * whole. Computing occlusion separately for the polyhedron and for the sphere would mean
 * two answers where one is needed, and a divergence between the 3D scene and the detached drawing.
 */
export interface Occluders {
  faces: readonly VisibleFace[];
  /** An interior point of the polyhedron: the faces are oriented outward from it. */
  centre: Vec;
  solids: readonly Solid[];
  /** Further convex polyhedra that hide what lies behind them (polyhedra on points not inside the figure). */
  shells?: readonly ConvexShell[];
}

/** A convex polyhedron in numbers: its faces and an interior point they are oriented away from. */
export interface ConvexShell {
  faces: readonly VisibleFace[];
  centre: Vec;
}

/** A face as the visibility rule sees it: vertices around and their coordinates. */
export interface VisibleFace {
  ids: readonly string[];
  corners: readonly Vec[];
}

/** A piece of a line with constant visibility. */
export interface VisibilitySpan {
  from: Vec;
  to: Vec;
  hidden: boolean;
}

export function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** The normal of a face from its first three non-degenerate vertices. */
function faceNormal(corners: readonly Vec[]): Vec | null {
  if (corners.length < 3) return null;
  const base = sub(corners[1], corners[0]);
  for (let i = 2; i < corners.length; i += 1) {
    const normal = unit(cross(base, sub(corners[i], corners[0])));
    if (normal) return normal;
  }
  return null;
}

/**
 * The outward normal. The vertex order cannot be trusted: the convex hull orients the faces
 * outward (`hull.ts`), while the faces of the presets are recorded as they are. The side is
 * determined by the figure itself — outward is the one that leads away from its centre.
 */
export function outwardNormal(corners: readonly Vec[], centre: Vec): Vec | null {
  const normal = faceNormal(corners);
  if (!normal) return null;
  return dot(normal, sub(centroid(corners), centre)) < 0 ? scale(normal, -1) : normal;
}

/** The direction of the view onto a point — "from the viewer to it". */
function lookAt(eye: Eye, at: Vec): Vec {
  return eye.kind === 'parallel' ? eye.direction : sub(at, eye.at);
}

/**
 * Whether each face faces the viewer. A face seen edge-on (the line of sight slides along
 * its plane) does not count as facing: it has no area of its own in the drawing, and its
 * edges will go to the neighbouring faces anyway.
 */
export function frontFaces(faces: readonly VisibleFace[], centre: Vec, eye: Eye): boolean[] {
  return faces.map((face) => {
    const normal = outwardNormal(face.corners, centre);
    if (!normal) return false;
    return dot(normal, lookAt(eye, centroid(face.corners))) < -EPS;
  });
}

/** Edges with at least one face facing the viewer — they are the visible ones. */
export function visibleEdgeKeys(faces: readonly VisibleFace[], front: readonly boolean[]): Set<string> {
  const keys = new Set<string>();
  for (const [index, face] of faces.entries()) {
    if (!front[index]) continue;
    for (let i = 0; i < face.ids.length; i += 1) {
      keys.add(edgeKey(face.ids[i], face.ids[(i + 1) % face.ids.length]));
    }
  }
  return keys;
}

/**
 * Whether the path from the viewer to a point is blocked by the solid.
 *
 * A convex solid is the intersection of the half-spaces of its faces. The segment from the
 * camera to the point (or the ray, for a parallel view) is clipped by each half-space; if a
 * non-empty piece of it remains up to the point itself, the solid stands in front of it. The
 * end of the path itself is excluded: a point on a face turned to us touches the solid only
 * at itself and is visible.
 */
export function occluded(scene: Occluders, eye: Eye, at: Vec): boolean {
  for (const solid of scene.solids) {
    if (occludedBySolid(solid, eye, at)) return true;
  }
  for (const shell of scene.shells ?? []) {
    if (occludedByFaces(shell.faces, shell.centre, eye, at)) return true;
  }
  return occludedByFaces(scene.faces, scene.centre, eye, at);
}

/**
 * Whether every point lies in the convex shell, within `tolerance` (a point on a face counts as
 * inside). A drawing decision (D-003): which body a polyhedron on points is drawn through.
 */
export function shellContains(shell: ConvexShell, points: readonly Vec[], tolerance: number): boolean {
  for (const face of shell.faces) {
    const normal = outwardNormal(face.corners, shell.centre);
    if (!normal) continue;
    for (const point of points) {
      if (dot(normal, sub(point, face.corners[0])) > tolerance) return false;
    }
  }
  return true;
}

/**
 * Whether the round solid lies in the convex shell, within `tolerance` (a surface resting on a face
 * counts as inside). A drawing decision (D-003), the counterpart of `shellContains` for a round body.
 *
 * Against one face the solid is on the inner side when its farthest point is: for a sphere that is the
 * centre pushed out by the radius, for a rim circle with unit normal `m` it is `n·c + r·√(1 − (n·m)²)`,
 * and a cylinder or a cone is the hull of its rim circles and its apex, so those are all it takes.
 */
export function solidWithinShell(shell: ConvexShell, solid: Solid, tolerance: number): boolean {
  if (solid.radius <= EPS) return false;
  const rims = solid.kind === 'sphere' ? [] : solidCircles(solid);
  if (solid.kind !== 'sphere' && rims.length === 0) return false;
  for (const face of shell.faces) {
    const normal = outwardNormal(face.corners, shell.centre);
    if (!normal) continue;
    const level = dot(normal, face.corners[0]);
    if (solid.kind === 'sphere') {
      if (dot(normal, solid.center) + solid.radius - level > tolerance) return false;
      continue;
    }
    if (solid.kind === 'cone' && dot(normal, solid.apex) - level > tolerance) return false;
    for (const rim of rims) {
      const tilt = dot(normal, rim.normal);
      const reach = dot(normal, rim.center) + rim.radius * Math.sqrt(Math.max(0, 1 - tilt * tilt));
      if (reach - level > tolerance) return false;
    }
  }
  return true;
}

function occludedByFaces(faces: readonly VisibleFace[], centre: Vec, eye: Eye, at: Vec): boolean {
  const planes: { normal: Vec; corner: Vec }[] = [];
  for (const face of faces) {
    const normal = outwardNormal(face.corners, centre);
    if (!normal) continue;
    planes.push({ normal, corner: face.corners[0] });
  }
  // No non-degenerate face — nothing to occlude with.
  if (planes.length === 0) return false;

  if (eye.kind === 'point') {
    const direction = sub(at, eye.at);
    if (length(direction) < EPS) return false;

    // t runs from the camera (0) to the point (1). A small gap near one keeps the
    // front surface from occluding itself under the error of ordinary numbers.
    let enter = 0;
    let leave = 1 - 1e-7;
    for (const plane of planes) {
      const start = dot(plane.normal, sub(eye.at, plane.corner));
      const slope = dot(plane.normal, direction);
      if (Math.abs(slope) < EPS) {
        if (start > EPS) return false;
        continue;
      }
      const boundary = -start / slope;
      if (slope < 0) enter = Math.max(enter, boundary);
      else leave = Math.min(leave, boundary);
      if (enter > leave + EPS) return false;
    }
    return enter <= leave + EPS;
  }

  // For a parallel view the viewer is at infinity against the viewing direction.
  // The parameter t runs along the line at + t·direction, and the path to the point is t < 0.
  const direction = unit(eye.direction);
  if (!direction) return false;
  let enter = -Infinity;
  let leave = -1e-7;
  for (const plane of planes) {
    const end = dot(plane.normal, sub(at, plane.corner));
    const slope = dot(plane.normal, direction);
    if (Math.abs(slope) < EPS) {
      if (end > EPS) return false;
      continue;
    }
    const boundary = -end / slope;
    if (slope < 0) enter = Math.max(enter, boundary);
    else leave = Math.min(leave, boundary);
    if (enter > leave + EPS) return false;
  }
  return enter <= leave + EPS;
}

/** A point of the segment with parameter t from 0 to 1. */
function along(from: Vec, direction: Vec, t: number): Vec {
  return [from[0] + direction[0] * t, from[1] + direction[1] * t, from[2] + direction[2] * t];
}

/**
 * Splits a line where it changes visibility with respect to the convex solid.
 *
 * The boundary of the shadow of a convex polyhedron consists of its faces and of the planes
 * drawn from the viewer through the silhouette edges. The planes of all edges can be taken:
 * the extra cuts are glued back afterwards, and the silhouette need not be reconstructed separately.
 */
export function splitByVisibility(scene: Occluders, eye: Eye, from: Vec, to: Vec): VisibilitySpan[] {
  const { faces, centre } = scene;
  const shells = scene.shells ?? [];
  const direction = sub(to, from);
  if (length(direction) < EPS) return [];
  if (faces.length === 0 && scene.solids.length === 0 && shells.length === 0) return [{ from, to, hidden: false }];

  const cuts = [0, 1];
  const addPlaneCut = (normal: Vec | null, point: Vec) => {
    if (!normal) return;
    const slope = dot(normal, direction);
    if (Math.abs(slope) < EPS) return;
    const t = dot(normal, sub(point, from)) / slope;
    if (t > 1e-8 && t < 1 - 1e-8) cuts.push(t);
  };

  const addShellCuts = (shellFaces: readonly VisibleFace[], shellCentre: Vec) => {
    // The transition from "in front of the solid" to "inside/behind the solid" passes through a face plane.
    for (const face of shellFaces) addPlaneCut(outwardNormal(face.corners, shellCentre), face.corners[0]);

    // The transition across the edge of the solid's projection lies in the "viewer — edge" plane.
    const usedEdges = new Set<string>();
    for (const face of shellFaces) {
      for (let index = 0; index < face.corners.length; index += 1) {
        const next = (index + 1) % face.corners.length;
        const key = edgeKey(face.ids[index], face.ids[next]);
        if (usedEdges.has(key)) continue;
        usedEdges.add(key);
        const a = face.corners[index];
        const b = face.corners[next];
        const edge = sub(b, a);
        const towardEye = eye.kind === 'point' ? sub(eye.at, a) : eye.direction;
        addPlaneCut(unit(cross(edge, towardEye)), a);
      }
    }
  };
  addShellCuts(faces, centre);
  for (const shell of shells) addShellCuts(shell.faces, shell.centre);

  // A round solid adds its own places where occlusion changes: the surface and the shadow boundary.
  for (const solid of scene.solids) {
    for (const t of silhouetteCuts(solid, eye, from, direction)) {
      if (t > 1e-8 && t < 1 - 1e-8) cuts.push(t);
    }
  }

  cuts.sort((a, b) => a - b);
  const unique = cuts.filter((value, index) => index === 0 || value - cuts[index - 1] > 1e-8);
  const spans: VisibilitySpan[] = [];
  for (let index = 0; index + 1 < unique.length; index += 1) {
    const start = unique[index];
    const end = unique[index + 1];
    if (end - start < 1e-8) continue;
    const hidden = occluded(scene, eye, along(from, direction, (start + end) / 2));
    const previous = spans[spans.length - 1];
    if (previous?.hidden === hidden) {
      previous.to = along(from, direction, end);
    } else {
      spans.push({
        from: along(from, direction, start),
        to: along(from, direction, end),
        hidden,
      });
    }
  }
  return spans;
}
