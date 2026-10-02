import { tr } from '../i18n/messages';
/**
 * Net of a polyhedron: the faces are laid out onto a plane.
 *
 * The faces are traversed along an adjacency tree — each next one is rotated about the edge
 * it shares with its parent until it lies in the same plane. The edge stays in place while
 * the face goes to the side free of the parent, so lengths and angles are preserved by
 * construction: the unfolding of each face is a motion, not a projection.
 *
 * The on-screen layout is computed in ordinary numbers: normalized vectors and dihedral
 * angles are not always expressible in Σcᵢ√rᵢ. This does not change the mathematical contract:
 * each face is carried by an isometry. What stays exact is the definition of a point placed
 * on it: a click is translated back into space (`flatToSpace`) and handled by the same
 * `faceClickToPlacement` as a click on the 3D scene, and the fractions u and v do not
 * depend on the motion.
 *
 * The module deliberately knows nothing about three.js or React — only numbers.
 */

import { add, cross, dot, EPS, scale, sub, unit, type Frame, type Pt2, type Vec } from './vec';

export type { Frame, Pt2, Vec };

/** A face as the net sees it: vertices around and their coordinates. */
export interface UnfoldInput {
  ids: string[];
  corners: Vec[];
}

export interface UnfoldFace {
  ids: string[];
  /** The face's vertices in the net plane — in the same order as ids. */
  flat: Pt2[];
  /** Where the face came from in the tree and along which edge it is bent. */
  parent: number | null;
  hinge: [string, string] | null;
  /** The isometry "net plane → space" for this face. */
  frame: Frame;
}

export interface Unfolding {
  faces: UnfoldFace[];
  bounds: { min: Pt2; max: Pt2 };
  /** Pairs of faces that overlap each other. */
  overlaps: [number, number][];
  warning: string | null;
}

/**
 * The face's own coordinate system: the origin at the first vertex, `ex` along the first edge,
 * `ey` in the face plane perpendicular to it. In it the face becomes a flat polygon, and the
 * rest of the layout goes in two dimensions.
 */
function faceFrame(corners: readonly Vec[]): Frame | null {
  const origin = corners[0];
  const ex = unit(sub(corners[1], origin));
  if (!ex) return null;

  // The normal is built from the first vertex not lying on the line of the first two.
  let normal: Vec | null = null;
  for (let i = 2; i < corners.length; i += 1) {
    normal = unit(cross(ex, sub(corners[i], origin)));
    if (normal) break;
  }
  if (!normal) return null;

  return { origin, ex, ey: cross(normal, ex) };
}

function toLocal(frame: Frame, at: Vec): Pt2 {
  const leg = sub(at, frame.origin);
  return [dot(leg, frame.ex), dot(leg, frame.ey)];
}

// ──────────────── motions of the plane through complex numbers ────────────────

/** A motion of the plane: z ↦ a·z + b, and with `flip` — z ↦ a·z̄ + b (with a reflection). */
interface Motion {
  a: Pt2;
  b: Pt2;
  flip: boolean;
}

const IDENTITY: Motion = { a: [1, 0], b: [0, 0], flip: false };

function cMul(x: Pt2, y: Pt2): Pt2 {
  return [x[0] * y[0] - x[1] * y[1], x[0] * y[1] + x[1] * y[0]];
}

function cSub(x: Pt2, y: Pt2): Pt2 {
  return [x[0] - y[0], x[1] - y[1]];
}

function cAdd(x: Pt2, y: Pt2): Pt2 {
  return [x[0] + y[0], x[1] + y[1]];
}

function cConj(x: Pt2): Pt2 {
  return [x[0], -x[1]];
}

function cDiv(x: Pt2, y: Pt2): Pt2 | null {
  const norm = y[0] * y[0] + y[1] * y[1];
  if (norm < EPS * EPS) return null;
  return [(x[0] * y[0] + x[1] * y[1]) / norm, (x[1] * y[0] - x[0] * y[1]) / norm];
}

function applyMotion(motion: Motion, z: Pt2): Pt2 {
  return cAdd(cMul(motion.a, motion.flip ? cConj(z) : z), motion.b);
}

function undoMotion(motion: Motion, z: Pt2): Pt2 | null {
  const w = cDiv(cSub(z, motion.b), motion.a);
  if (!w) return null;
  return motion.flip ? cConj(w) : w;
}

/**
 * The motion carrying a pair of points to a pair of points. There are always two: direct and
 * with a reflection. Which one is needed is decided by the side — the face must lie on the other side of the fold.
 */
function motionByPair(from: [Pt2, Pt2], to: [Pt2, Pt2], flip: boolean): Motion | null {
  const source = cSub(from[1], from[0]);
  const target = cSub(to[1], to[0]);
  const a = cDiv(target, flip ? cConj(source) : source);
  if (!a) return null;
  const anchor = flip ? cConj(from[0]) : from[0];
  return { a, b: cSub(to[0], cMul(a, anchor)), flip };
}

function cross2(from: Pt2, to: Pt2, at: Pt2): number {
  return (to[0] - from[0]) * (at[1] - from[1]) - (to[1] - from[1]) * (at[0] - from[0]);
}

function centroid2(points: readonly Pt2[]): Pt2 {
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p[0];
    y += p[1];
  }
  return [x / points.length, y / points.length];
}

/** The area of a simple polygon — it is used to choose the root face. */
export function polygonArea(points: readonly Pt2[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) / 2;
}

// ───────────────────────────── adjacency ─────────────────────────────

function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** An edge → the faces that share it. Faces with a common edge are considered adjacent. */
function edgeMap(faces: readonly UnfoldInput[]): Map<string, number[]> {
  const map = new Map<string, number[]>();
  for (const [index, face] of faces.entries()) {
    for (let i = 0; i < face.ids.length; i += 1) {
      const key = edgeKey(face.ids[i], face.ids[(i + 1) % face.ids.length]);
      const known = map.get(key);
      if (known) known.push(index);
      else map.set(key, [index]);
    }
  }
  return map;
}

// ───────────────────────────── overlaps ─────────────────────────────

/** A polygon contracted toward its centre — touching along a common edge does not count as an overlap. */
function shrink(points: readonly Pt2[], factor: number): Pt2[] {
  const center = centroid2(points);
  return points.map(
    (p) => [center[0] + (p[0] - center[0]) * factor, center[1] + (p[1] - center[1]) * factor] as Pt2,
  );
}

/** Whether convex polygons intersect — by the separating axis theorem. */
function overlap(a: readonly Pt2[], b: readonly Pt2[]): boolean {
  for (const polygon of [a, b]) {
    for (let i = 0; i < polygon.length; i += 1) {
      const from = polygon[i];
      const to = polygon[(i + 1) % polygon.length];
      const axis: Pt2 = [-(to[1] - from[1]), to[0] - from[0]];
      let minA = Infinity;
      let maxA = -Infinity;
      let minB = Infinity;
      let maxB = -Infinity;
      for (const p of a) {
        const value = p[0] * axis[0] + p[1] * axis[1];
        minA = Math.min(minA, value);
        maxA = Math.max(maxA, value);
      }
      for (const p of b) {
        const value = p[0] * axis[0] + p[1] * axis[1];
        minB = Math.min(minB, value);
        maxB = Math.max(maxB, value);
      }
      if (maxA < minB || maxB < minA) return false;
    }
  }
  return true;
}

// ───────────────────────────── the main part ─────────────────────────────

/**
 * Layout of the faces onto a plane.
 *
 * `root` — which face to start from. Without it the root is chosen by search: the net without
 * overlaps and the most compact one is taken. Faces that cannot be reached along common edges
 * do not enter the net — `warning` says so.
 */
export function unfoldFigure(
  faces: readonly UnfoldInput[],
  options: { root?: number } = {},
): Unfolding {
  const empty: Unfolding = {
    faces: [],
    bounds: { min: [0, 0], max: [0, 0] },
    overlaps: [],
    warning: null,
  };
  if (faces.length === 0) return { ...empty, warning: tr("Развёртывать нечего: у фигуры нет граней") };

  const frames = faces.map((face) => (face.corners.length >= 3 ? faceFrame(face.corners) : null));
  const local = faces.map((face, index) => {
    const frame = frames[index];
    return frame ? face.corners.map((corner) => toLocal(frame, corner)) : null;
  });
  if (local.every((polygon) => polygon === null)) {
    return { ...empty, warning: tr("Ни одну грань не удалось разложить: вершины вырождены") };
  }

  const edges = edgeMap(faces);
  const usable = (index: number) => local[index] !== null;

  if (options.root !== undefined && usable(options.root)) {
    return layout(faces, frames, local, edges, options.root, 'bfs');
  }

  // The layout depends on which face to start from and in which order to traverse the neighbours,
  // and each costs next to nothing — so we try all variants and take the best.
  // A breadth-first traversal grows the net as a star around the root (for a cube — the familiar
  // cross), a depth-first one as a strip (for a prism — the usual band of lateral faces with
  // the bases at the edges). Which turns out better is decided by the score, not by a guess about the figure's shape.
  let best: Unfolding | null = null;
  let bestScore = Infinity;
  for (let candidate = 0; candidate < faces.length; candidate += 1) {
    if (!usable(candidate)) continue;
    for (const order of ['bfs', 'dfs'] as const) {
      const unfolding = layout(faces, frames, local, edges, candidate, order);
      const score = quality(unfolding, faces.length);
      if (score < bestScore) {
        bestScore = score;
        best = unfolding;
      }
    }
  }
  return best ?? empty;
}

/**
 * How bad a net is: smaller is better. First the real troubles are counted — lost faces and
 * overlaps. Then the size of the occupied space with a correction for elongation:
 * a net is either printed on a sheet or shown on the board, and in both cases a long strip
 * across the whole screen is worse than a compact blob.
 */
function quality(unfolding: Unfolding, total: number): number {
  const { min, max } = unfolding.bounds;
  const w = Math.max(max[0] - min[0], EPS);
  const h = Math.max(max[1] - min[1], EPS);
  const stretch = 1 + Math.abs(Math.log(w / h));
  return (total - unfolding.faces.length) * 1e12 + unfolding.overlaps.length * 1e9 + w * h * stretch;
}

function layout(
  faces: readonly UnfoldInput[],
  frames: readonly (Frame | null)[],
  local: readonly (Pt2[] | null)[],
  edges: Map<string, number[]>,
  root: number,
  order: 'bfs' | 'dfs',
): Unfolding {
  const placed = new Map<number, { motion: Motion; flat: Pt2[]; parent: number | null; hinge: [string, string] | null }>();
  placed.set(root, {
    motion: IDENTITY,
    flat: local[root] as Pt2[],
    parent: null,
    hinge: null,
  });

  // The next neighbour is unfolded about the common edge. Where to take the next face from —
  // the front of the queue or the end — is the very difference between a star and a strip.
  const queue: number[] = [root];
  while (queue.length > 0) {
    const parent = (order === 'bfs' ? queue.shift() : queue.pop()) as number;
    const parentPlace = placed.get(parent) as NonNullable<ReturnType<typeof placed.get>>;
    const parentIds = faces[parent].ids;

    for (let i = 0; i < parentIds.length; i += 1) {
      const u = parentIds[i];
      const v = parentIds[(i + 1) % parentIds.length];
      const neighbours = edges.get(edgeKey(u, v)) ?? [];

      for (const child of neighbours) {
        if (child === parent || placed.has(child) || local[child] === null) continue;

        const childIds = faces[child].ids;
        const iu = childIds.indexOf(u);
        const iv = childIds.indexOf(v);
        if (iu < 0 || iv < 0) continue;

        const childLocal = local[child] as Pt2[];
        const hingeTo: [Pt2, Pt2] = [parentPlace.flat[i], parentPlace.flat[(i + 1) % parentIds.length]];
        const hingeFrom: [Pt2, Pt2] = [childLocal[iu], childLocal[iv]];

        // The parent lies on one side of the fold — so the child goes to the other.
        const parentSide = Math.sign(cross2(hingeTo[0], hingeTo[1], centroid2(parentPlace.flat)));
        let chosen: { motion: Motion; flat: Pt2[] } | null = null;
        for (const flip of [false, true]) {
          const motion = motionByPair(hingeFrom, hingeTo, flip);
          if (!motion) continue;
          const flat = childLocal.map((p) => applyMotion(motion, p));
          const side = Math.sign(cross2(hingeTo[0], hingeTo[1], centroid2(flat)));
          if (side !== 0 && side === -parentSide) {
            chosen = { motion, flat };
            break;
          }
          if (!chosen) chosen = { motion, flat };
        }
        if (!chosen) continue;

        placed.set(child, { motion: chosen.motion, flat: chosen.flat, parent, hinge: [u, v] });
        queue.push(child);
      }
    }
  }

  const result: UnfoldFace[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  // A face that was not reached does not enter the result, so the indices shift:
  // `parent` must point into the result, otherwise folding would go along the wrong tree.
  const renumbered = new Map<number, number>();
  for (let index = 0; index < faces.length; index += 1) {
    if (placed.has(index) && frames[index]) renumbered.set(index, renumbered.size);
  }

  for (let index = 0; index < faces.length; index += 1) {
    const place = placed.get(index);
    const frame = frames[index];
    if (!place || !frame) continue;

    result.push({
      ids: [...faces[index].ids],
      flat: place.flat,
      parent: place.parent === null ? null : (renumbered.get(place.parent) ?? null),
      hinge: place.hinge,
      frame: netFrame(frame, place.motion),
    });
    for (const [x, y] of place.flat) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }

  const overlaps: [number, number][] = [];
  for (let i = 0; i < result.length; i += 1) {
    for (let j = i + 1; j < result.length; j += 1) {
      // Contract toward the centre: adjacent faces touch along the fold, and that is not an overlap.
      if (overlap(shrink(result[i].flat, 0.98), shrink(result[j].flat, 0.98))) overlaps.push([i, j]);
    }
  }

  const lost = faces.length - result.length;
  const warning =
    lost > 0
      ? tr("Не удалось разложить {{0}} {{1}}: они не связаны с остальными общим ребром", [lost, lost === 1 ? tr("грань") : tr("граней")])
      : overlaps.length > 0
        ? tr("Грани развёртки накладываются — попробуйте развернуть от другой грани")
        : null;

  return {
    faces: result,
    bounds: { min: [minX, minY], max: [maxX, maxY] },
    overlaps,
    warning,
  };
}

/**
 * The coordinate system of the net in space: where a point of the plane ends up on the figure.
 * It is built from three points — so no formula for the inverse motion has to be derived,
 * and the unit vectors come out unit by themselves, because all transformations on the way are motions.
 */
function netFrame(frame: Frame, motion: Motion): Frame {
  const at = (z: Pt2): Vec => {
    const w = undoMotion(motion, z) ?? [0, 0];
    return add(frame.origin, add(scale(frame.ex, w[0]), scale(frame.ey, w[1])));
  };
  const origin = at([0, 0]);
  return { origin, ex: sub(at([1, 0]), origin), ey: sub(at([0, 1]), origin) };
}

/** A net point → a point in space. */
export function flatToSpace(face: UnfoldFace, at: Pt2): Vec {
  return add(face.frame.origin, add(scale(face.frame.ex, at[0]), scale(face.frame.ey, at[1])));
}

// ─────────────────────────── folding ───────────────────────────

/**
 * The position of a face in space: where the origin of the net and the three unit vectors go.
 * It differs from `Frame` by the third unit vector — it is needed because rotation about the
 * fold edge takes points out of the net plane.
 */
export interface Placement extends Frame {
  ez: Vec;
}

/** A point of the net plane in space for a given position of the face. */
export function placeAt(placement: Placement, at: Pt2): Vec {
  return add(placement.origin, add(scale(placement.ex, at[0]), scale(placement.ey, at[1])));
}

function placementOf(frame: Frame): Placement {
  return { ...frame, ez: cross(frame.ex, frame.ey) };
}

function applyPlacement(p: Placement, v: Vec): Vec {
  return add(p.origin, add(scale(p.ex, v[0]), add(scale(p.ey, v[1]), scale(p.ez, v[2]))));
}

/** The inverse motion: the unit vectors are unit and pairwise perpendicular, so it is three dot products. */
function unapplyPlacement(p: Placement, v: Vec): Vec {
  const leg = sub(v, p.origin);
  return [dot(leg, p.ex), dot(leg, p.ey), dot(leg, p.ez)];
}

/** Rotation about an axis through a point — Rodrigues' formula. */
function rotateAround(at: Vec, axis: Vec, angle: number, v: Vec): Vec {
  const leg = sub(v, at);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return add(
    at,
    add(add(scale(leg, c), scale(cross(axis, leg), s)), scale(axis, dot(axis, leg) * (1 - c))),
  );
}

/**
 * Composition of motions through the images of four points. There is no need to derive the
 * formula for a product of matrices: a motion is uniquely determined by where the origin and the three unit vectors go.
 */
function compose(outer: Placement, inner: (v: Vec) => Vec): Placement {
  const origin = applyPlacement(outer, inner([0, 0, 0]));
  return {
    origin,
    ex: sub(applyPlacement(outer, inner([1, 0, 0])), origin),
    ey: sub(applyPlacement(outer, inner([0, 1, 0])), origin),
    ez: sub(applyPlacement(outer, inner([0, 0, 1])), origin),
  };
}

/**
 * The fold angle between a face and its parent.
 *
 * There is no need to write out the dihedral angle and the analysis of its sign. The motion
 * `Q = parent_position⁻¹ ∘ child_position` leaves the fold edge pointwise fixed — both faces
 * send it to the same points of the figure — and a motion of space that leaves a line
 * pointwise fixed is a rotation about it. So the angle is obtained from one point off the fold.
 */
function hingeAngle(parent: Placement, child: Placement, at: Vec, axis: Vec, probe: Vec): number {
  const moved = unapplyPlacement(parent, applyPlacement(child, probe));
  const foot = add(at, scale(axis, dot(sub(probe, at), axis)));
  const arm = sub(probe, foot);
  const turned = sub(moved, foot);
  const lengthSq = dot(arm, arm);
  if (lengthSq < EPS) return 0;
  return Math.atan2(dot(cross(axis, arm), turned) / lengthSq, dot(arm, turned) / lengthSq);
}

/**
 * The position of each face at the degree of opening `t`: 0 — the original figure, 1 — the flat
 * net. The root face stays in place, each next one is rotated about its own fold edge
 * by `(1 − t)` of the full angle, and the motions are multiplied down the tree.
 *
 * At `t = 0` the chain collapses back into the `frame` of each face, that is, into the figure
 * itself; at `t = 1` all rotations vanish, and the net lies in the plane of the root face —
 * the figure opens out on its base rather than flying off into the world plane.
 * Being joined along the folds comes by construction: neighbours share the rotation axis.
 */
export function foldTransforms(unfolding: Unfolding, t: number): Placement[] {
  const base = unfolding.faces.map((face) => placementOf(face.frame));
  const result: (Placement | null)[] = base.map(() => null);

  for (const [index, face] of unfolding.faces.entries()) {
    if (face.parent === null) result[index] = base[index];
  }

  // A parent must be computed before its child, while the faces in the array lie in the order
  // of the original figure — so we iterate to a fixed point rather than in one pass.
  let grown = true;
  while (grown) {
    grown = false;
    for (const [index, face] of unfolding.faces.entries()) {
      if (result[index] || face.parent === null || face.hinge === null) continue;
      const parent = result[face.parent];
      if (!parent) continue;

      const corner = (id: string): Vec | null => {
        const at = face.ids.indexOf(id);
        return at < 0 ? null : [face.flat[at][0], face.flat[at][1], 0];
      };
      const from = corner(face.hinge[0]);
      const to = corner(face.hinge[1]);
      const axis = from && to ? unit(sub(to, from)) : null;
      if (!from || !axis) {
        result[index] = base[index];
        grown = true;
        continue;
      }

      const middle = centroid2(face.flat);
      const angle = hingeAngle(base[face.parent], base[index], from, axis, [middle[0], middle[1], 0]);
      const turn = (1 - t) * angle;
      result[index] = compose(parent, (v) => rotateAround(from, axis, turn, v));
      grown = true;
    }
  }

  return result.map((placement, index) => placement ?? base[index]);
}

/**
 * A point of space → a point of the net, if it lies in the plane of this face.
 * `null` means "past this face": the point is outside its plane. The unit vectors are unit
 * and perpendicular, so the decomposition is two dot products.
 */
export function spaceToFlat(face: UnfoldFace, at: Vec, tolerance = 1e-7): Pt2 | null {
  const leg = sub(at, face.frame.origin);
  const normal = cross(face.frame.ex, face.frame.ey);
  if (Math.abs(dot(leg, normal)) > tolerance) return null;
  return [dot(leg, face.frame.ex), dot(leg, face.frame.ey)];
}

/**
 * Where a point of the figure ends up on the net. There may be several: a cube vertex
 * appears on the net three times, and this is not an error but the essence of a net.
 */
export function placesOf(unfolding: Unfolding, at: Vec): { face: number; flat: Pt2 }[] {
  const places: { face: number; flat: Pt2 }[] = [];
  for (const [face, unfolded] of unfolding.faces.entries()) {
    const flat = spaceToFlat(unfolded, at);
    if (flat && insideFlat(unfolded.flat, flat)) places.push({ face, flat });
  }
  return places;
}

// ──────────────── what is visible on the surface: shared by the drawing and the scene ────────────────

/** A model point on a particular face of the net. One point lands on several faces. */
export interface SurfaceMark {
  id: string;
  name: string;
  role: 'vertex' | 'aux';
  face: number;
  at: Pt2;
}

/** The part of a segment lying on a face. Diagonals inside the solid do not get here. */
export interface SurfaceSegment {
  id: string;
  /** Stable scene-object id shared by every unfolded copy of the segment. */
  sourceId: string;
  face: number;
  a: Pt2;
  b: Pt2;
}

/**
 * Where the model's points land on the net. A cube vertex is shown three times — once
 * on each face it belongs to; that is how a net is built.
 */
export function surfaceMarks(
  unfolding: Unfolding,
  points: readonly { id: string; name: string; role: 'vertex' | 'aux'; at: Vec; faceIds?: readonly string[] }[],
): SurfaceMark[] {
  const marks: SurfaceMark[] = [];
  for (const point of points) {
    const places = placesOf(unfolding, point.at);
    const attached = point.faceIds ? unfolding.faces.findIndex((face) =>
      [...face.ids].sort().join('|') === [...point.faceIds!].sort().join('|')) : -1;
    if (attached >= 0 && !places.some((place) => place.face === attached)) {
      const flat = spaceToFlat(unfolding.faces[attached], point.at);
      if (flat) places.push({ face: attached, flat });
    }
    for (const place of places) {
      marks.push({ id: point.id, name: point.name, role: point.role, face: place.face, at: place.flat });
    }
  }
  return marks;
}

/**
 * Segments on the surface: the part lying in a face is drawn. A diagonal inside a cube
 * is not shown at all — it is not on the surface; the sides of a section are shown whole,
 * because each lies in its own face.
 */
export function surfaceSegments(
  unfolding: Unfolding,
  segments: readonly { id: string; a: Vec; b: Vec; faceIds?: readonly string[] }[],
): SurfaceSegment[] {
  const result: SurfaceSegment[] = [];
  for (const segment of segments) {
    const from = placesOf(unfolding, segment.a);
    const to = placesOf(unfolding, segment.b);
    const attached = segment.faceIds ? unfolding.faces.findIndex((face) =>
      [...face.ids].sort().join('|') === [...segment.faceIds!].sort().join('|')) : -1;
    if (attached >= 0) {
      const face = unfolding.faces[attached];
      const a = spaceToFlat(face, segment.a);
      const b = spaceToFlat(face, segment.b);
      if (a && b) {
        if (!from.some((place) => place.face === attached)) from.push({ face: attached, flat: a });
        if (!to.some((place) => place.face === attached)) to.push({ face: attached, flat: b });
      }
    }
    for (const start of from) {
      const end = to.find((place) => place.face === start.face);
      if (end) result.push({
        id: `${segment.id}@${start.face}`,
        sourceId: segment.id,
        face: start.face,
        a: start.flat,
        b: end.flat,
      });
    }
  }
  return result;
}

/**
 * Choose one deterministic visible copy per scene segment.
 *
 * A segment on a cut or fold can belong to more than one unfolded face. Every copy is
 * drawn because it explains the sheet, but a measurement describes the scene object and
 * must therefore be written only once. Segments absent from the supplied sheet cannot
 * enter the result.
 */
export function oneSurfaceSegmentPerSource(
  segments: readonly SurfaceSegment[],
): SurfaceSegment[] {
  const seen = new Set<string>();
  return segments.filter((segment) => {
    if (seen.has(segment.sourceId)) return false;
    seen.add(segment.sourceId);
    return true;
  });
}

/** A face's circle placed on the net. */
export interface SurfaceCircle {
  id: string;
  face: number;
  at: Pt2;
  radius: number;
}

/**
 * Where the circles of faces land.
 *
 * The unfolding of a face is a motion, so a circle stays a circle of the same radius: only
 * the centre is carried onto the plane. Hence one source for both displays — the flat
 * drawing, which draws it as a `<circle>`, and the folding, which carries it as a
 * polyline together with the face.
 */
export function surfaceCircles(
  unfolding: Unfolding,
  circles: readonly { id: string; faceIds: readonly string[]; center: Vec; radius: number }[],
): SurfaceCircle[] {
  const key = (ids: readonly string[]) => [...ids].sort().join('|');
  const byFace = new Map(unfolding.faces.map((face, index) => [key(face.ids), index]));
  const result: SurfaceCircle[] = [];
  for (const circle of circles) {
    const index = byFace.get(key(circle.faceIds));
    if (index === undefined || circle.radius <= 0) continue;
    const middle = spaceToFlat(unfolding.faces[index], circle.center, circle.radius * 1e-6 + 1e-7);
    if (middle) result.push({ id: circle.id, face: index, at: middle, radius: circle.radius });
  }
  return result;
}

/** A closed polyline along a circle in the net coordinates of its face. */
export function surfaceCircleRing(circle: SurfaceCircle, segments = 96): Pt2[] {
  const ring: Pt2[] = [];
  for (let step = 0; step < segments; step += 1) {
    const angle = (2 * Math.PI * step) / segments;
    ring.push([
      circle.at[0] + circle.radius * Math.cos(angle),
      circle.at[1] + circle.radius * Math.sin(angle),
    ]);
  }
  return ring;
}

/** Whether a point lies inside a convex net polygon (the boundary counts as its own). */
export function insideFlat(polygon: readonly Pt2[], at: Pt2): boolean {
  if (polygon.length < 3) return false;
  let scaleOf = 0;
  for (const p of polygon) scaleOf = Math.max(scaleOf, Math.abs(p[0]), Math.abs(p[1]));
  const eps = 1e-9 * Math.max(1, scaleOf) ** 2;

  let positive = 0;
  let negative = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const value = cross2(polygon[i], polygon[(i + 1) % polygon.length], at);
    if (value > eps) positive += 1;
    else if (value < -eps) negative += 1;
  }
  return positive === 0 || negative === 0;
}

/** Which net face covers the point. If they overlap — we take the first, they are highlighted anyway. */
export function faceAt(unfolding: Unfolding, at: Pt2): number | null {
  for (const [index, face] of unfolding.faces.entries()) {
    if (insideFlat(face.flat, at)) return index;
  }
  return null;
}
