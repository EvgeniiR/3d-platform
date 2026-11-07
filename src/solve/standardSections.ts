import { tr } from '../i18n/messages';
/**
 * The diagonal sections of a template figure: the auxiliary planes a school argument may
 * draw directly from its definition; general incidence carriers are generated separately.
 *
 * A plane qualifies only when the figure's own definition makes it a polygon worth naming —
 * the plane through two parallel edges that share no face (the parallelogram BDD₁B₁ through
 * two lateral edges of a prism, ABC₁D₁ through AB and C₁D₁ of a box), or through the apex of
 * a pyramid and a diagonal of its base (SBD). Coordinates never add a plane to the list: the
 * reasons quote the definition (D-091), and `crossSection` is only the certificate that the
 * plane cuts the figure in exactly those corners (tested, not printed).
 *
 * The names are new — no earlier solution wrote them — so they follow the textbook: the
 * corners go round the polygon starting from the lowest-numbered vertex, towards the
 * neighbour with the lower number (B D D₁ B₁, A B C₁ D₁); a pyramid's triangle starts at the apex (S B D).
 * A tetrahedron and a free-form figure have none: their diagonal planes have no definition
 * to quote.
 */

import { planeFromPoints, type Plane } from '../geometry/section';
import { radIsZero, radSign } from '../math/rad';
import { vDot, vEq, vParallel, vSub, type V3 } from '../math/vec3';
import { edgesOf, isPrismLike, isPyramidLike, type FigureReading } from './figureParallels';
import type { PolygonLabel } from './helpers';

interface StandardSectionSide {
  /** Vertex indices (in `FigureReading.vertices`) of the side's ends. */
  from: number;
  to: number;
  /** The index in the `faces` argument of a face the side lies in: an edge, or a diagonal of a face. */
  face?: number;
}

export interface StandardSection {
  /** Stable within a figure: the vertex indices in the cyclic order, joined with «-». */
  key: string;
  /** The corners in the textbook's cyclic order, and the same as indices into the figure's vertices. */
  vertices: V3[];
  indices: number[];
  plane: Plane;
  /** «BDD₁B₁»: the corners in the order above. */
  name: PolygonLabel;
  sides: StandardSectionSide[];
  /** The school reason that this plane is a diagonal section, a full Russian sentence. */
  reason: string;
}

const joinLabels = (labels: readonly PolygonLabel[]): PolygonLabel => ({
  display: labels.map((label) => label.display).join(''),
  tex: labels.map((label) => label.tex).join(''),
});

/** Start at the lowest index and go towards the lower neighbour: the textbook's order of writing. */
function textbookOrder(cycle: readonly number[]): number[] {
  const start = cycle.indexOf(Math.min(...cycle));
  const n = cycle.length;
  const forward = cycle[(start + 1) % n];
  const backward = cycle[(start + n - 1) % n];
  const step = forward < backward ? 1 : n - 1;
  return cycle.map((_, i) => cycle[(start + i * step) % n]);
}

const inFace = (face: readonly V3[], at: V3): boolean => face.some((corner) => vEq(corner, at));

/**
 * The diagonal sections of the figure, each once. `faces` is the figure's faces in the order the
 * caller indexes them (the `face` of a side), `names` the label of a vertex by its index.
 */
export function standardSections(
  figure: FigureReading,
  faces: readonly (readonly V3[])[],
  names: (index: number) => PolygonLabel,
): StandardSection[] {
  const at = figure.vertices;
  const { templateId, n } = figure;
  const out: StandardSection[] = [];
  const seen = new Set<string>();

  const add = (cycle: readonly number[], reason: (name: PolygonLabel) => string, literal = false): void => {
    const indices = literal ? [...cycle] : textbookOrder(cycle);
    const key = [...indices].sort((p, q) => p - q).join('-');
    if (seen.has(key)) return;
    const corners = indices.map((index) => at[index]);
    const plane = planeFromPoints(corners[0], corners[1], corners[2]);
    if (!plane || !corners.every((corner) => radIsZero(vDot(plane.normal, vSub(corner, plane.point))))) return;
    // A face is not a section: the plane must hold no face, or it is the carrier of a face argument.
    if (faces.some((face) => face.length >= 3 && face.every((corner) => radIsZero(vDot(plane.normal, vSub(corner, plane.point)))))) return;
    seen.add(key);
    const name = joinLabels(indices.map(names));
    out.push({
      key: indices.join('-'),
      vertices: corners,
      indices,
      plane,
      name,
      sides: indices.map((from, i) => {
        const to = indices[(i + 1) % indices.length];
        const face = faces.findIndex((candidate) => inFace(candidate, at[from]) && inFace(candidate, at[to]));
        return { from, to, ...(face >= 0 ? { face } : {}) };
      }),
      reason: reason(name),
    });
  };

  // A box and a cube are read as their own templates, not as prisms, but they are parallelepipeds.
  const parallelepipedLike = templateId === 'cube' || templateId === 'box' || templateId === 'parallelepiped';
  if (isPrismLike(templateId) || parallelepipedLike) {
    // A prism's planes through two parallel edges: its lateral edges. A box, a cube and a
    // parallelepiped have three directions of parallel edges, so the base edges pair up too.
    const pool = edgesOf(figure)
      .map(([p, q]): [number, number] => (p < q ? [p, q] : [q, p]))
      .filter(([p, q]) => parallelepipedLike || (p < n && q === p + n));
    const edgeName = ([p, q]: [number, number]): string => names(p).display + names(q).display;
    for (let i = 0; i < pool.length; i += 1) {
      for (let j = i + 1; j < pool.length; j += 1) {
        const [a, b] = pool[i];
        const [c, d] = pool[j];
        if (a === c || a === d || b === c || b === d) continue;
        if (!vParallel(vSub(at[b], at[a]), vSub(at[d], at[c]))) continue;
        // Go along the first edge and come back along the second, so the corners follow the polygon.
        const same = radSign(vDot(vSub(at[b], at[a]), vSub(at[d], at[c]))) > 0;
        const cycle = same ? [a, b, d, c] : [a, b, c, d];
        const [first, second] = [pool[i], pool[j]].sort((p, q) => p[0] - q[0]);
        add(cycle, (name) =>
          tr('Рёбра {{0}} и {{1}} параллельны и равны, поэтому {{2}} — параллелограмм: это диагональное сечение.', [
            edgeName(first),
            edgeName(second),
            name.display,
          ]),
        );
      }
    }
  } else if (isPyramidLike(templateId) && n >= 4) {
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 2; j < n; j += 1) {
        if (i === 0 && j === n - 1) continue;
        add(
          [n, i, j],
          (name) =>
            tr('Плоскость {{0}} проходит через вершину и диагональ {{1}}{{2}} основания — диагональное сечение.', [
              name.display,
              names(i).display,
              names(j).display,
            ]),
          true,
        );
      }
    }
  }
  return out;
}
