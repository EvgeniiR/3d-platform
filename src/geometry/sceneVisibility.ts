/**
 * The visibility of a figure's lines, circles and round solids from one eye, in space (D-005).
 *
 * The 3D scene and the orthographic projection both draw a figure from an eye, and both ask
 * this module which stretches of each object are hidden. They differ only in what they do with
 * the answer: the scene turns spans into solid and dashed Three.js lines, the projection
 * flattens them. The rules that decide a span live here and nowhere else; `visible.ts` holds the
 * primitives (facing, the ray against the convex body) and `quadric.ts` the round solids.
 *
 * One containment rule serves every pair of bodies (the figure, the round solids, the polyhedra on
 * points; `containment.ts`). A thing is hidden by its own body by that body's own rule and by the
 * other bodies standing in front of it, except those that contain the body it belongs to: a body is
 * drawn through its container. A body it contains cannot cover it either.
 *
 * - A polyhedron's own edge and a side of a polyhedron on points are decided by the facing of their
 *   faces, then cut by the bodies that may hide them.
 * - A circle on a face is a circle in the face's plane: a piece is hidden when the face is turned
 *   away or a body in front covers it.
 * - A circle lying on a round solid's own surface (a base, the equator, a silhouette circle, a round
 *   section) and the silhouette generators are split into pieces; a piece of a circle is probed on the
 *   circle itself: its own surface first, then the other bodies.
 * - A line with no body of its own (a drawn segment, a cue line, a side of a polygonal section) belongs
 *   to the smallest body containing both its ends, and the bodies containing that one do not hide it.
 *   A polyhedron on points inside the figure hides only the sides of other polyhedra on points: an
 *   inner one can only hide what the figure already hides.
 */

import { arcMidpoint, circlePath } from './circle';
import { bodyKey, containersOf, FIGURE_KEY, NO_CONTAINMENT, polyhedronKey, type Containment } from './containment';
import { hiddenOnOwnSurface, solidCircles, solidContains, solidSilhouette, sphereEquator, type Solid, type SolidCircle } from './quadric';
import type { Eye, Vec } from './vec';
import {
  edgeKey,
  frontFaces,
  occluded,
  shellContains,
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

/** A polyhedron on points as the visibility rule sees it: its faces; what contains it is in the containment record. */
export interface PolyhedronShell extends ConvexShell {
  id: string;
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
  /** Ids of the round bodies, parallel to `occluders.solids`. */
  readonly bodyIds: readonly string[];
  /** Per shell, the sides with at least one of its own faces turned toward the viewer. */
  readonly shellEdges: ReadonlyMap<string, ReadonlySet<string>>;
  /** Which body lies in which: a thing is drawn through the bodies that contain its body. */
  readonly containment: Containment;
  /** Per body key, the keys of the bodies it contains (the reverse of `containment`). */
  readonly inside: ReadonlyMap<string, readonly string[]>;
  /** The occluders worked out for an owner already, by key. */
  readonly cache: Map<string, Occluders>;
}

export function sceneVisibility(
  occluders: Occluders,
  eye: Eye,
  extra: { bodyIds?: readonly string[]; shells?: readonly PolyhedronShell[]; containment?: Containment } = {},
): SceneVisibility {
  const front = frontFaces(occluders.faces, occluders.centre, eye);
  const shells = extra.shells ?? [];
  const containment = extra.containment ?? NO_CONTAINMENT;
  const inside = new Map<string, string[]>();
  for (const [inner, outers] of Object.entries(containment.containers)) {
    for (const outer of outers) inside.set(outer, [...(inside.get(outer) ?? []), inner]);
  }
  const hiding = shells.filter((shell) => !withinFigure(containment, shell.id));
  return {
    occluders: hiding.length > 0 ? { ...occluders, shells: [...(occluders.shells ?? []), ...hiding] } : occluders,
    eye,
    front,
    frontByKey: new Map(occluders.faces.map((face, index) => [faceKey(face.ids), front[index]])),
    visibleEdges: visibleEdgeKeys(occluders.faces, front),
    shells,
    bodyIds: extra.bodyIds ?? [],
    shellEdges: new Map(shells.map((shell) => [shell.id, visibleEdgeKeys(shell.faces, frontFaces(shell.faces, shell.centre, eye))])),
    containment,
    inside,
    cache: new Map(),
  };
}

function withinFigure(containment: Containment, shellId: string): boolean {
  return containersOf(containment, polyhedronKey(shellId)).includes(FIGURE_KEY);
}

/**
 * The occluders for something that belongs to the body `key`: every body except itself, the ones that
 * contain it (it is drawn through them) and the ones it contains (they cannot cover a point of its
 * surface, the body being convex). A polyhedron on points inside the figure hides only the sides of
 * other polyhedra on points. `own` is a copy of the body's solid when the thing carries one.
 */
function ownerOccluders(visibility: SceneVisibility, key: string, own?: Solid): Occluders {
  const cached = visibility.cache.get(key);
  if (cached) return cached;
  const { containment, inside } = visibility;
  const drop = new Set([key, ...containersOf(containment, key), ...(inside.get(key) ?? [])]);
  const found = occludersWithout(visibility, drop, key.startsWith(polyhedronKey('')), own);
  visibility.cache.set(key, found);
  return found;
}

function occludersWithout(visibility: SceneVisibility, drop: ReadonlySet<string>, innerShells: boolean, own?: Solid): Occluders {
  const { occluders, bodyIds, containment } = visibility;
  return {
    faces: drop.has(FIGURE_KEY) ? [] : occluders.faces,
    centre: occluders.centre,
    solids: occluders.solids.filter((solid, index) => !drop.has(bodyKey(bodyIds[index])) && !(own && sameSolid(solid, own))),
    shells: visibility.shells.filter(
      (shell) => !drop.has(polyhedronKey(shell.id)) && (innerShells || !withinFigure(containment, shell.id)),
    ),
  };
}

/** The key of the round body that `solid` is, by the id given or else by its numbers. */
function roundKey(visibility: SceneVisibility, solid: Solid, bodyId?: string): string {
  if (bodyId !== undefined) return bodyKey(bodyId);
  const index = visibility.occluders.solids.findIndex((candidate) => sameSolid(candidate, solid));
  return index >= 0 ? bodyKey(visibility.bodyIds[index]) : `solid:${JSON.stringify(solid)}`;
}

/** Whether the point lies in the body `key` (a point on its surface counts as inside). */
function containsPoint(visibility: SceneVisibility, key: string, at: Vec): boolean {
  const { occluders, bodyIds, containment } = visibility;
  if (key === FIGURE_KEY) return occluders.faces.length > 0 && shellContains(occluders, [at], containment.tolerance);
  const index = bodyIds.findIndex((id) => bodyKey(id) === key);
  if (index >= 0) return solidContains(occluders.solids[index], at, containment.tolerance);
  const shell = visibility.shells.find((candidate) => polyhedronKey(candidate.id) === key);
  return shell !== undefined && shellContains(shell, [at], containment.tolerance);
}

/**
 * The occluders for a line or a point that belongs to no body: the bodies containing the smallest body
 * that holds all of `points` do not hide it. With no such body, or none inside another, everything hides it.
 */
function freeOccluders(visibility: SceneVisibility, points: readonly Vec[]): Occluders {
  const { containment, occluders, bodyIds } = visibility;
  if (Object.keys(containment.containers).length === 0) return occluders;
  const keys = [
    ...(occluders.faces.length > 0 ? [FIGURE_KEY] : []),
    ...bodyIds.map(bodyKey),
    ...visibility.shells.map((shell) => polyhedronKey(shell.id)),
  ];
  const holding = keys.filter((key) => points.every((at) => containsPoint(visibility, key, at)));
  const smallest = holding.find((key) => holding.every((other) => other === key || containersOf(containment, key).includes(other)));
  if (smallest === undefined) return occluders;
  const cacheKey = `line:${smallest}`;
  const cached = visibility.cache.get(cacheKey);
  if (cached) return cached;
  const found = occludersWithout(visibility, new Set(containersOf(containment, smallest)), false);
  visibility.cache.set(cacheKey, found);
  return found;
}

function hasOccluders(occluders: Occluders): boolean {
  return occluders.faces.length > 0 || occluders.solids.length > 0 || (occluders.shells?.length ?? 0) > 0;
}

/** A line on a body's surface: hidden whole when its own surface turns it away, else cut by the other bodies. */
function ownedSpans(visibility: SceneVisibility, key: string, shown: boolean, from: Vec, to: Vec, own?: Solid): Span[] {
  if (!shown) return [{ from, to, hidden: true }];
  const occluders = ownerOccluders(visibility, key, own);
  if (!hasOccluders(occluders)) return [{ from, to, hidden: false }];
  return splitByVisibility(occluders, visibility.eye, from, to);
}

/** Whether a point that belongs to no body is hidden by the bodies in front of it. */
export function pointHidden(visibility: SceneVisibility, at: Vec): boolean {
  return occluded(freeOccluders(visibility, [at]), visibility.eye, at);
}

/** An arbitrary segment, cut at the places where occlusion may change. */
export function lineSpans(visibility: SceneVisibility, from: Vec, to: Vec): Span[] {
  return splitByVisibility(freeOccluders(visibility, [from, to]), visibility.eye, from, to);
}

/**
 * A polyhedron's edge. The facing of its faces decides it; the round solids and the polyhedra on
 * points in front of it cut it as well, except the ones that contain the figure.
 */
export function edgeSpans(visibility: SceneVisibility, aId: string, bId: string, from: Vec, to: Vec): Span[] {
  const shown = visibility.occluders.faces.length === 0 || visibility.visibleEdges.has(edgeKey(aId, bId));
  return ownedSpans(visibility, FIGURE_KEY, shown, from, to);
}

/**
 * A side of a polyhedron on points. Not facing the viewer by its own faces it is hidden; facing,
 * it is hidden only by the bodies in front of it that do not contain it (D-070).
 */
export function shellSideSpans(visibility: SceneVisibility, shellId: string, aId: string, bId: string, from: Vec, to: Vec): Span[] {
  if (!visibility.shells.some((candidate) => candidate.id === shellId)) return lineSpans(visibility, from, to);
  const shown = visibility.shellEdges.get(shellId)?.has(edgeKey(aId, bId)) === true;
  return ownedSpans(visibility, polyhedronKey(shellId), shown, from, to);
}

/**
 * A circle on a face, in pieces. A face turned toward the viewer shows its circle, a face turned
 * away hides it, and a body in front of a piece hides that piece, unless it contains the figure.
 * A face the figure does not know does not hide anything.
 */
export function faceCirclePieces(
  visibility: SceneVisibility,
  circle: { center: Vec; normal: Vec; radius: number; faceIds: readonly string[] },
): Span[] {
  if (circle.faceIds.length === 0) {
    return piecesOf(circle, (from, to) => pointHidden(visibility, arcMidpoint(circle.center, circle.radius, from, to)));
  }
  const turnedAway = visibility.frontByKey.get(faceKey(circle.faceIds)) === false;
  const others = ownerOccluders(visibility, FIGURE_KEY);
  return piecesOf(circle, (from, to) => {
    if (turnedAway) return true;
    return occluded(others, visibility.eye, arcMidpoint(circle.center, circle.radius, from, to));
  });
}

/**
 * Whether a piece of a circle lying on the surface of `own` is hidden: by that surface itself
 * first, then by the other bodies in front of it, except the ones that contain `own`.
 */
export function surfaceArcHidden(
  visibility: SceneVisibility,
  own: Solid,
  circle: { center: Vec; radius: number },
  from: Vec,
  to: Vec,
  bodyId?: string,
): boolean {
  return surfacePointHidden(visibility, own, arcMidpoint(circle.center, circle.radius, from, to), bodyId);
}

/**
 * Whether a point lying on the surface of `own` is hidden: by that surface first, then by the other
 * bodies in front of it, except the ones that contain `own`. A piece of any curve on the surface
 * (a circle's arc, a conic's span) asks it at a point of the curve between its ends.
 */
export function surfacePointHidden(visibility: SceneVisibility, own: Solid, at: Vec, bodyId?: string): boolean {
  if (hiddenOnOwnSurface(own, visibility.eye, at)) return true;
  return occluded(ownerOccluders(visibility, roundKey(visibility, own, bodyId), own), visibility.eye, at);
}

/** The spans of a curve lying on the surface of `own` (a conic section), each with a point of the curve inside it. */
export function surfaceSpanPieces(
  visibility: SceneVisibility,
  own: Solid,
  spans: readonly { from: Vec; to: Vec; mid: Vec }[],
  bodyId?: string,
): Span[] {
  return spans.map((span) => ({ from: span.from, to: span.to, hidden: surfacePointHidden(visibility, own, span.mid, bodyId) }));
}

/** A circle lying on the surface of `own` (a round section), in pieces. */
export function surfaceCirclePieces(visibility: SceneVisibility, own: Solid, circle: SolidCircle, bodyId?: string): Span[] {
  return piecesOf(circle, (from, to) => surfaceArcHidden(visibility, own, circle, from, to, bodyId));
}

/**
 * A round solid's drawn outline: the silhouette generators in pieces, visible or hidden by the other
 * bodies, and its circles in rings of pieces — the bases, the equator, the silhouette circle of a sphere.
 */
export function solidOutline(
  visibility: SceneVisibility,
  solid: Solid,
  bodyId?: string,
): { segments: Span[]; circles: SolidCircle[]; rings: Span[][] } {
  const silhouette = solidSilhouette(solid, visibility.eye);
  const equator = sphereEquator(solid, visibility.eye);
  const circles = [...solidCircles(solid), ...(equator ? [equator] : []), ...silhouette.circles];
  const key = roundKey(visibility, solid, bodyId);
  return {
    segments: silhouette.segments.flatMap(([from, to]) => ownedSpans(visibility, key, true, from, to, solid)),
    circles,
    rings: circles.map((circle) => surfaceCirclePieces(visibility, solid, circle, bodyId)),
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
  if (a.kind === 'frustum' && b.kind === 'frustum') return sameVec(a.base, b.base) && sameVec(a.top, b.top) && a.topRadius === b.topRadius;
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
