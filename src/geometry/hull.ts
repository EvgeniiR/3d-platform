import { tr } from '../i18n/messages';
/**
 * Faces of a polyhedron from its vertices — an exact convex hull.
 *
 * This is the only source of topology in the app: a figure is a set of vertices,
 * and which of them share a face is a fact derived from their coordinates, never
 * declared. Every "which side of the plane" test runs in exact arithmetic, so
 * vertices lying in one plane are recognised without any epsilon.
 *
 * A vertex may sit on the surface without being a corner of a face — dragged into
 * the middle of a face, for instance. Such a vertex is reported separately and left
 * out of the contour: woven into the polygon by angle it would fold the face over
 * itself and draw an edge running into nowhere.
 */

import { type Rad, radCmp, radMul, radSign, radSub } from '../math/rad';
import { type V3, vCentroid, vCross, vDot, vEq, vIsZero, vSub } from '../math/vec3';

export interface HullInput {
  id: string;
  position: V3;
}

export interface HullResult {
  /** Faces: vertex ids in contour order, normal pointing outwards. */
  faces: string[][];
  /** Vertices lying strictly inside a face: on the surface, but not corners of it. */
  onFace: string[];
  /** Vertices that share a position with an earlier one, and the vertex they meet. */
  coincident: { id: string; with: string }[];
  /** Why the faces could not be built (all vertices in one plane and so on). */
  warning: string | null;
}

const MAX_VERTICES = 40;

interface Facet {
  indices: number[];
  normal: V3;
}

export function convexHullFaces(points: readonly HullInput[]): HullResult {
  const unique: HullInput[] = [];
  const coincident: { id: string; with: string }[] = [];
  for (const p of points) {
    const twin = unique.find((q) => vEq(q.position, p.position));
    if (twin) coincident.push({ id: p.id, with: twin.id });
    else unique.push(p);
  }

  if (unique.length < 4) {
    return failed(tr('Для объёмной фигуры нужно не меньше четырёх вершин'), coincident);
  }
  if (unique.length > MAX_VERTICES) {
    return failed(tr('Автоматический подбор граней работает до {{0}} вершин', [MAX_VERTICES]), coincident);
  }

  const n = unique.length;
  const found: Facet[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      for (let k = j + 1; k < n; k += 1) {
        if (found.some((f) => f.indices.includes(i) && f.indices.includes(j) && f.indices.includes(k))) {
          continue;
        }
        const normal = vCross(vSub(unique[j].position, unique[i].position), vSub(unique[k].position, unique[i].position));
        if (vIsZero(normal)) continue;

        let positive = false;
        let negative = false;
        const onPlane: number[] = [];
        for (let m = 0; m < n; m += 1) {
          const sign = radSign(vDot(normal, vSub(unique[m].position, unique[i].position)));
          if (sign > 0) positive = true;
          else if (sign < 0) negative = true;
          else onPlane.push(m);
          if (positive && negative) break;
        }
        if (positive && negative) continue;

        const key = onPlane.join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        found.push({ indices: onPlane, normal });
      }
    }
  }

  if (found.length === 0) {
    return failed(tr('Вершины лежат на одной прямой — объёмной фигуры нет'), coincident);
  }
  // A flat set is caught here rather than by counting faces: one supporting plane
  // holding every vertex is exactly what "a figure without volume" means.
  if (found.some((facet) => facet.indices.length === n)) {
    return failed(tr('Вершины лежат в одной плоскости — объёмной фигуры нет'), coincident);
  }

  const centre = vCentroid(unique.map((p) => p.position));
  const faces: string[][] = [];
  const inside: string[] = [];
  for (const facet of found) {
    if (facet.indices.length < 3) continue;
    const polygon = facetPolygon(facet, unique, centre);
    if (!polygon) continue;
    faces.push(polygon.ids);
    inside.push(...polygon.inside);
  }

  const corners = new Set(faces.flat());
  return {
    faces,
    onFace: [...new Set(inside)].filter((id) => !corners.has(id)),
    coincident,
    warning: null,
  };
}

/** The corners that turn in at least one face. A vertex splitting a straight side does not turn. */
export function contourCornerIds(faces: readonly { ids: readonly string[]; positions: readonly V3[] }[]): Set<string> {
  const corners = new Set<string>();
  for (const { ids, positions } of faces) {
    positions.forEach((point, index) => {
      const before = positions[(index + positions.length - 1) % positions.length];
      const after = positions[(index + 1) % positions.length];
      if (!vIsZero(vCross(vSub(point, before), vSub(after, point)))) corners.add(ids[index]);
    });
  }
  return corners;
}

function failed(warning: string, coincident: { id: string; with: string }[]): HullResult {
  return { faces: [], onFace: [], coincident, warning };
}

interface PlanePoint {
  index: number;
  x: Rad;
  y: Rad;
}

/**
 * Contour of one face and the vertices that fell inside it.
 *
 * The coplanar vertices are laid out in a plane basis and walked with Andrew's
 * monotone chain. A vertex on a side of the contour stays a corner: the figure
 * really does have a vertex there, and the edge is split in two by it. Only what
 * lies strictly inside drops out.
 */
function facetPolygon(facet: Facet, points: readonly HullInput[], centre: V3): { ids: string[]; inside: string[] } | null {
  const origin = points[facet.indices[0]].position;
  let u: V3 | null = null;
  for (const index of facet.indices) {
    const leg = vSub(points[index].position, origin);
    if (!vIsZero(leg)) {
      u = leg;
      break;
    }
  }
  if (!u) return null;
  // (u, w, normal) is right-handed: u × w = |u|²·normal, so a counter-clockwise walk
  // in this basis yields the facet normal, and facing outwards is decided by one sign.
  const w = vCross(facet.normal, u);

  const plane: PlanePoint[] = facet.indices.map((index) => {
    const leg = vSub(points[index].position, origin);
    return { index, x: vDot(leg, u), y: vDot(leg, w) };
  });
  plane.sort((a, b) => radCmp(a.x, b.x) || radCmp(a.y, b.y));

  const lower = chain(plane);
  const upper = chain([...plane].reverse());
  const loop = [...lower.slice(0, -1), ...upper.slice(0, -1)];
  if (loop.length < 3) return null;

  const outward = radSign(vDot(facet.normal, vSub(origin, centre))) >= 0;
  const ordered = outward ? loop : [...loop].reverse();
  const corners = new Set(ordered.map((p) => p.index));
  return {
    ids: ordered.map((p) => points[p.index].id),
    inside: facet.indices.filter((index) => !corners.has(index)).map((index) => points[index].id),
  };
}

function chain(list: readonly PlanePoint[]): PlanePoint[] {
  const out: PlanePoint[] = [];
  for (const point of list) {
    while (out.length >= 2 && turn(out[out.length - 2], out[out.length - 1], point) < 0) out.pop();
    out.push(point);
  }
  return out;
}

/** Sign of the turn a → b → c in the plane basis; zero means the three are in line. */
function turn(a: PlanePoint, b: PlanePoint, c: PlanePoint): -1 | 0 | 1 {
  return radSign(radSub(radMul(radSub(b.x, a.x), radSub(c.y, a.y)), radMul(radSub(b.y, a.y), radSub(c.x, a.x))));
}
