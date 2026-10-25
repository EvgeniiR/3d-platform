/**
 * The visibility of a figure's lines, circles and round solids from one eye, in space (D-005).
 *
 * The 3D scene and the orthographic projection both draw a figure from an eye, and both ask
 * this module which stretches of each object are hidden. They differ only in what they do with
 * the answer: the scene turns spans into solid and dashed Three.js lines, the projection
 * flattens them. The rules that decide a span live here and nowhere else; `visible.ts` holds the
 * primitives (facing, the ray against the convex body) and `quadric.ts` the round solids.
 *
 * - A straight line is cut where occlusion may change and each piece is classified. A polyhedron's
 *   own edge is decided by the facing of its faces, unless a round solid may hide it too.
 * - A circle on a face is a circle in the face's plane: a piece is hidden when the face is turned
 *   away or a round solid stands in front of it.
 * - A circle lying on a round solid's own surface (a base, the equator, a silhouette circle, a round
 *   section) is split into pieces, and a piece is probed on the circle itself: its own surface
 *   first, then the other solids. The faces of a polyhedron around a round solid never dash a
 *   curve on it, as they never dash its outline: the solid is a mathematical object drawn through
 *   its container, the front half of its equator is solid and only its own far half is dashed.
 * - A side of a polyhedron on points is an edge of its own body: visible where its own faces show
 *   it, and hidden by a body in front only when that body does not contain it (D-070). A polyhedron
 *   on points hides other lines only when the figure does not contain it; an inner one can only
 *   hide what the figure already hides.
 */

import { arcMidpoint, circlePath } from './circle';
import { hiddenOnOwnSurface, occludedBySolid, solidCircles, solidSilhouette, sphereEquator, type Solid, type SolidCircle } from './quadric';
import type { Eye, Vec } from './vec';
import {
  edgeKey,
  frontFaces,
  occluded,
  splitByVisibility,
  visibleEdgeKeys,
  type ConvexShell,
  type Occluders,
  type VisibilitySpan,
} from './visible';

export type Span = VisibilitySpan;

/** Links in a circle: enough that the visibility boundary is not visible to the eye. */
export const CIRCLE_STEPS = 120;

/** The one key of a face, whatever the order its vertices are listed in. */
export function faceKey(ids: readonly string[]): string {
  return [...ids].sort().join('|');
}

/** A polyhedron on points as the visibility rule sees it: its faces and the bodies it is drawn through. */
export interface PolyhedronShell extends ConvexShell {
  id: string;
  /** The bodies it lies in: it is drawn through them (D-070), as a round solid is drawn through its container. */
  within: { figure: boolean; bodies: readonly string[]; shells: readonly string[] };
}

/** The scene seen from one eye: the occluders, the eye and the facing of the faces, worked out once. */
export interface SceneVisibility {
  readonly occluders: Occluders;
  readonly eye: Eye;
  /** Facing of each face, parallel to `occluders.faces`. */
  readonly front: readonly boolean[];
  readonly frontByKey: ReadonlyMap<string, boolean>;
  /** Edges with at least one face turned toward the viewer. */
  readonly visibleEdges: ReadonlySet<string>;
  /** The polyhedra on points, all of them (`occluders.shells` keeps the ones that hide other lines). */
  readonly shells: readonly PolyhedronShell[];
  /** Ids of the round bodies, parallel to `occluders.solids`: a shell is drawn through the ones that contain it. */
  readonly bodyIds: readonly string[];
  /** Per shell, the sides with at least one of its own faces turned toward the viewer. */
  readonly shellEdges: ReadonlyMap<string, ReadonlySet<string>>;
}

export function sceneVisibility(
  occluders: Occluders,
  eye: Eye,
  extra: { bodyIds?: readonly string[]; shells?: readonly PolyhedronShell[] } = {},
): SceneVisibility {
  const front = frontFaces(occluders.faces, occluders.centre, eye);
  const shells = extra.shells ?? [];
  const hiding = shells.filter((shell) => !shell.within.figure);
  return {
    occluders: hiding.length > 0 ? { ...occluders, shells: [...(occluders.shells ?? []), ...hiding] } : occluders,
    eye,
    front,
    frontByKey: new Map(occluders.faces.map((face, index) => [faceKey(face.ids), front[index]])),
    visibleEdges: visibleEdgeKeys(occluders.faces, front),
    shells,
    bodyIds: extra.bodyIds ?? [],
    shellEdges: new Map(shells.map((shell) => [shell.id, visibleEdgeKeys(shell.faces, frontFaces(shell.faces, shell.centre, eye))])),
  };
}

/** Whether a point is hidden by the polyhedron or a round solid. */
export function pointHidden(visibility: SceneVisibility, at: Vec): boolean {
  return occluded(visibility.occluders, visibility.eye, at);
}

/** An arbitrary segment, cut at the places where occlusion may change. */
export function lineSpans(visibility: SceneVisibility, from: Vec, to: Vec): Span[] {
  return splitByVisibility(visibility.occluders, visibility.eye, from, to);
}

/**
 * A polyhedron's edge. The facing of its faces decides it; with round solids present the edge is
 * cut by the general rule as well, since a sphere can stand in front of an edge.
 */
export function edgeSpans(visibility: SceneVisibility, aId: string, bId: string, from: Vec, to: Vec): Span[] {
  const { faces, solids, shells } = visibility.occluders;
  if (solids.length > 0 || (shells?.length ?? 0) > 0) return lineSpans(visibility, from, to);
  const shown = faces.length === 0 || visibility.visibleEdges.has(edgeKey(aId, bId));
  return [{ from, to, hidden: !shown }];
}

/**
 * A side of a polyhedron on points. Not facing the viewer by its own faces it is hidden; facing,
 * it is hidden only by the bodies in front of it that do not contain it: the figure, round solids
 * and other polyhedra on points, except the ones it lies in (D-070).
 */
export function shellSideSpans(visibility: SceneVisibility, shellId: string, aId: string, bId: string, from: Vec, to: Vec): Span[] {
  const shell = visibility.shells.find((candidate) => candidate.id === shellId);
  if (!shell) return lineSpans(visibility, from, to);
  if (!visibility.shellEdges.get(shellId)?.has(edgeKey(aId, bId))) return [{ from, to, hidden: true }];
  const { occluders, bodyIds } = visibility;
  const faces = shell.within.figure ? [] : occluders.faces;
  const solids = occluders.solids.filter((_, index) => !shell.within.bodies.includes(bodyIds[index]));
  const shells = visibility.shells.filter((other) => other.id !== shellId && !shell.within.shells.includes(other.id));
  if (faces.length === 0 && solids.length === 0 && shells.length === 0) return [{ from, to, hidden: false }];
  return splitByVisibility({ faces, centre: occluders.centre, solids, shells }, visibility.eye, from, to);
}

/**
 * A circle on a face, in pieces. A face turned toward the viewer shows its circle, a face turned
 * away hides it, and a round solid in front of a piece hides that piece. A face the figure does
 * not know does not hide anything.
 */
export function faceCirclePieces(
  visibility: SceneVisibility,
  circle: { center: Vec; normal: Vec; radius: number; faceIds: readonly string[] },
): Span[] {
  const turnedAway = visibility.frontByKey.get(faceKey(circle.faceIds)) === false;
  const { solids } = visibility.occluders;
  return piecesOf(circle, (from, to) => {
    if (turnedAway) return true;
    const middle = arcMidpoint(circle.center, circle.radius, from, to);
    return solids.some((solid) => occludedBySolid(solid, visibility.eye, middle));
  });
}

/**
 * Whether a piece of a circle lying on the surface of `own` is hidden: by that surface itself
 * first, then by the other round solids. The polyhedron's faces do not hide it.
 */
export function surfaceArcHidden(
  visibility: SceneVisibility,
  own: Solid,
  circle: { center: Vec; radius: number },
  from: Vec,
  to: Vec,
): boolean {
  const { eye, occluders } = visibility;
  const middle = arcMidpoint(circle.center, circle.radius, from, to);
  if (hiddenOnOwnSurface(own, eye, middle)) return true;
  return occluders.solids.some((solid) => !sameSolid(solid, own) && occludedBySolid(solid, eye, middle));
}

/** A circle lying on the surface of `own` (a round section), in pieces. */
export function surfaceCirclePieces(visibility: SceneVisibility, own: Solid, circle: SolidCircle): Span[] {
  return piecesOf(circle, (from, to) => surfaceArcHidden(visibility, own, circle, from, to));
}

/**
 * A round solid's drawn outline: the silhouette generators (always visible) and its circles in
 * rings of pieces — the bases, the equator, the silhouette circle of a sphere.
 */
export function solidOutline(
  visibility: SceneVisibility,
  solid: Solid,
): { segments: [Vec, Vec][]; circles: SolidCircle[]; rings: Span[][] } {
  const silhouette = solidSilhouette(solid, visibility.eye);
  const equator = sphereEquator(solid, visibility.eye);
  const circles = [...solidCircles(solid), ...(equator ? [equator] : []), ...silhouette.circles];
  return {
    segments: silhouette.segments,
    circles,
    rings: circles.map((circle) => surfaceCirclePieces(visibility, solid, circle)),
  };
}

/** Consecutive pieces of one visibility joined into polylines (a closed circle of one kind is one run). */
export function runsOf(pieces: readonly Span[]): { points: Vec[]; hidden: boolean }[] {
  const runs: { points: Vec[]; hidden: boolean }[] = [];
  let last: Span | null = null;
  for (const piece of pieces) {
    const run = runs[runs.length - 1];
    if (run && last && run.hidden === piece.hidden && sameVec(last.to, piece.from)) run.points.push(piece.to);
    else runs.push({ points: [piece.from, piece.to], hidden: piece.hidden });
    last = piece;
  }
  return runs;
}

/** The same body by its numbers: a round section carries its own copy of the solid it lies on. */
function sameSolid(a: Solid, b: Solid): boolean {
  if (a === b) return true;
  if (a.kind !== b.kind || a.radius !== b.radius) return false;
  if (a.kind === 'sphere' && b.kind === 'sphere') return sameVec(a.center, b.center);
  if (a.kind === 'cylinder' && b.kind === 'cylinder') return sameVec(a.base, b.base) && sameVec(a.top, b.top);
  if (a.kind === 'cone' && b.kind === 'cone') return sameVec(a.base, b.base) && sameVec(a.apex, b.apex);
  return false;
}

function sameVec(a: Vec, b: Vec): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

function piecesOf(circle: { center: Vec; normal: Vec; radius: number }, hiddenAt: (from: Vec, to: Vec) => boolean): Span[] {
  const path = circlePath(circle.center, circle.normal, circle.radius, CIRCLE_STEPS);
  return path.map((from, index) => {
    const to = path[(index + 1) % path.length];
    return { from, to, hidden: hiddenAt(from, to) };
  });
}
