import { dot, unit, type Vec } from '../geometry/vec';
import { outwardNormal } from '../geometry/visible';

/**
 * The direction the isometric view looks from, as an offset from the figure's centre.
 *
 * One fixed direction suits a cube, but a regular triangular prism or a regular tetrahedron
 * stands with one face a few degrees from edge-on to it: that face collapses into a line, the
 * vertices behind it hide each other, and the figure reads as a flat triangle. A teacher draws
 * such a figure from another side, so when the standard direction leaves a face nearly
 * edge-on, the view turns about the vertical and, where a squat solid needs it, takes a lower
 * or higher look — the least change that clears it. A figure the standard direction already shows well, the cube and every body
 * without flat faces among them, keeps it exactly.
 *
 * The turn never lands within `SYMMETRY_MARGIN` of an axis or a diagonal plane. A figure that
 * clears its faces only by looking along one of them is looking along a plane of symmetry of
 * its usual placement (a regular pyramid stands with its base sides on the axes): the height,
 * the apothem and the axial section then lie edge-on and read as one line, which is the very
 * collapse the turn is made to avoid. Such a figure takes the best turn off those planes, or keeps
 * the standard direction when none is better.
 */
export const ISO_DIRECTION: Vec = unit([0.95, -1.35, 0.85]) as Vec;

/**
 * How well the view shows its worst face, as a cosine: a face seen from the front counts by
 * its own cosine with the view, a face behind the figure by 0.2 more than its own — hidden,
 * its sliver costs a dashed line, not a collapsed side. A figure whose worst face is below
 * `READABLE` is turned.
 */
const READABLE = 0.3;
/** The room a hidden face is given: it may stand this much closer to edge-on than a visible one. */
const HIDDEN_ALLOWANCE = 0.2;
/** The nearest the azimuth of a turned view may come to a multiple of 45°: the axis and diagonal planes. */
const SYMMETRY_MARGIN = Math.PI / 24;
/**
 * The least angle on the screen between two lines that start at one vertex of a tetrahedron —
 * an edge, or a line to a vertex or an edge midpoint, such as a median of a face — when the
 * standard view is turned for it. Looking along the plane of two such lines lays one over the
 * other, and a median lies exactly over an edge: on a regular tetrahedron AM over AC, M the
 * midpoint of BD, in each of the six planes of symmetry. About 5°: a regular tetrahedron cannot be
 * drawn much clearer — its best readable view stands near 9° — and the view its faces ask for
 * already clears 5°, while an irregular one is turned when it falls under. Only a tetrahedron
 * is judged: a figure with more vertices has dozens of such pairs and always lies near some.
 */
const COINCIDENCE_MARGIN = 5 * Math.PI / 180;
const COINCIDENCE_VERTICES = 4;
/** How far the azimuth may turn from the standard one, either way. */
const MAX_TURN = Math.PI / 4;
/** The elevations a view may take: the standard one is 27°; a squat solid asks for a lower or a higher look. */
const LOWEST = 15 * Math.PI / 180;
const HIGHEST = 50 * Math.PI / 180;
const STEP = Math.PI / 72;

const STANDARD_AZIMUTH = Math.atan2(ISO_DIRECTION[1], ISO_DIRECTION[0]);

const fromAngles = (azimuth: number, elevation: number): Vec => [
  Math.cos(elevation) * Math.cos(azimuth), Math.cos(elevation) * Math.sin(azimuth), Math.sin(elevation)];

/**
 * The views nearest the standard one first: by the angle between the directions, which is
 * how far the picture changes. Computed once.
 */
const CANDIDATES: readonly Vec[] = (() => {
  const list: { direction: Vec; away: number }[] = [];
  for (let turn = -MAX_TURN; turn <= MAX_TURN + 1e-9; turn += STEP) {
    for (let elevation = LOWEST; elevation <= HIGHEST + 1e-9; elevation += STEP) {
      const direction = fromAngles(STANDARD_AZIMUTH + turn, elevation);
      const away = Math.acos(Math.min(1, dot(direction, ISO_DIRECTION)));
      if (away > 1e-9) list.push({ direction, away });
    }
  }
  return list.sort((one, two) => one.away - two.away).map((entry) => entry.direction);
})();

/** Is the view looking along, or nearly along, an axis or a diagonal plane — an azimuth at a multiple of 45°? */
function nearSymmetryPlane(direction: Vec): boolean {
  const eighth = Math.PI / 4;
  const turn = Math.atan2(direction[1], direction[0]);
  return Math.abs(turn - Math.round(turn / eighth) * eighth) < SYMMETRY_MARGIN;
}

/** The outward normals of the faces, the side taken from the figure's own centre. */
function outwardNormals(faces: readonly (readonly Vec[])[]): Vec[] {
  const corners = faces.flat();
  if (corners.length === 0) return [];
  const total = corners.reduce<Vec>((sum, c) => [sum[0] + c[0], sum[1] + c[1], sum[2] + c[2]], [0, 0, 0]);
  const centre: Vec = [total[0] / corners.length, total[1] / corners.length, total[2] / corners.length];
  return faces.map((face) => outwardNormal(face, centre)).filter((normal): normal is Vec => normal !== null);
}

/** Per vertex, the directions to the other vertices and to the midpoints of the edges: the lines a task draws from it. */
export function vertexLines(faces: readonly (readonly Vec[])[]): Vec[][] {
  const key = (v: Vec): string => v.map((x) => x.toFixed(6)).join(',');
  const vertices = new Map<string, Vec>();
  for (const face of faces) for (const corner of face) vertices.set(key(corner), corner);
  const all = [...vertices.values()];
  const points: Vec[] = [...all];
  for (let i = 0; i < all.length; i += 1) for (let j = i + 1; j < all.length; j += 1) {
    points.push([0, 1, 2].map((k) => (all[i][k] + all[j][k]) / 2) as unknown as Vec);
  }
  return all.map((from) => points
    .map((to): Vec => [to[0] - from[0], to[1] - from[1], to[2] - from[2]])
    .filter((line) => Math.hypot(...line) > 1e-9));
}

/** The least screen angle, as a sine, between two non-parallel lines of one vertex seen from `direction`. */
export function leastLineAngle(lines: readonly (readonly Vec[])[], direction: Vec): number {
  let least = 1;
  for (const fan of lines) {
    const flat = fan.map((line): Vec => {
      const along = dot(line, direction);
      return [line[0] - along * direction[0], line[1] - along * direction[1], line[2] - along * direction[2]];
    });
    for (let i = 0; i < fan.length; i += 1) for (let j = i + 1; j < fan.length; j += 1) {
      const a = fan[i], b = fan[j];
      const cross: Vec = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      // Lines parallel in space stay parallel on the screen: they are one line, not a coincidence.
      if (Math.hypot(...cross) < 1e-9 * Math.hypot(...a) * Math.hypot(...b)) continue;
      const sine = Math.abs(dot(cross, direction)) / (Math.hypot(...flat[i]) * Math.hypot(...flat[j]));
      if (sine < least) least = sine;
    }
  }
  return least;
}

function worstFace(normals: readonly Vec[], direction: Vec): number {
  return normals.reduce((worst, normal) => {
    const facing = dot(normal, direction);
    return Math.min(worst, facing >= 0 ? facing : -facing + HIDDEN_ALLOWANCE);
  }, 1);
}

export function isometricDirection(faces: readonly (readonly Vec[])[]): Vec {
  const normals = outwardNormals(faces);
  if (normals.length === 0) return ISO_DIRECTION;
  const vertices = vertexLines(faces);
  const lines = vertices.length <= COINCIDENCE_VERTICES ? vertices : [];
  const clear = (direction: Vec): boolean => lines.length === 0 || leastLineAngle(lines, direction) >= Math.sin(COINCIDENCE_MARGIN);
  let best = ISO_DIRECTION;
  let bestWorst = worstFace(normals, ISO_DIRECTION);
  const standardReadable = bestWorst >= READABLE;
  let readable: Vec | null = null;
  let readableAngle = 0;
  // A tetrahedron is turned even when its faces read well if the standard view lays one of its
  // lines over another; it keeps the standard view when no readable view clears them.
  if (standardReadable && clear(ISO_DIRECTION)) return ISO_DIRECTION;
  // The change that is least to look at first; the first view that shows every face readably
  // wins, and failing that the one that comes nearest to it.
  for (const candidate of CANDIDATES) {
    if (nearSymmetryPlane(candidate)) continue;
    const worst = worstFace(normals, candidate);
    if (worst >= READABLE) {
      if (clear(candidate)) return candidate;
      // None clears the lines: of the readable views the clearest.
      const angle = lines.length === 0 ? 0 : leastLineAngle(lines, candidate);
      if (readable === null || angle > readableAngle + 1e-9) { readable = candidate; readableAngle = angle; }
      continue;
    }
    if (worst > bestWorst + 1e-9) { best = candidate; bestWorst = worst; }
  }
  return standardReadable ? ISO_DIRECTION : readable ?? best;
}
