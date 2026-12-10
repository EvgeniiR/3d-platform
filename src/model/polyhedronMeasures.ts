/**
 * Exact volume and total surface area of a polyhedron, from the faces of its hull.
 *
 * One computation with two readers: the “Figure” card writes the numbers down
 * (`measures.ts`), and the solver builds its displayed argument from the very same
 * decomposition (`solvers.ts`). A second implementation on either side would be free to
 * drift, and the panel would then contradict the solution shown to the class.
 *
 * Everything here stays in exact arithmetic. A volume is a rational combination of the
 * coordinates and therefore always a `Rad`; a total surface is a sum of square roots that
 * need not collapse into one `Rad` at all (a cube's surface does, a general tetrahedron's
 * does not), so it is kept as the list of its terms exactly the way a round solid keeps
 * the factor before pi (`solidMeasures.ts`).
 */

import { radAbs, radEq, radMulRat, radSign, radSum, type Rad } from '../math/rad';
import { rat, ratAdd } from '../math/rational';
import { vCross, vDot, vEq, vSub, type V3 } from '../math/vec3';
import { polygonArea } from '../geometry/section';
import { rootSumValue, type DisplayValue, type RootSumTerm, type RootValue } from '../math/format';

interface PolyhedronFaceMeasure {
  /** The face contour, in the order `convexHullFaces` produced it. */
  polygon: readonly V3[];
  /** Its exact area. */
  area: RootValue;
}

/** One tetrahedron of the decomposition: the common apex and one triangle of a face. */
interface PolyhedronTetrahedron {
  /** The triangle, in the face's own contour order. */
  base: readonly [V3, V3, V3];
  /** Six times the volume — the triple product itself, before the sixth is taken. */
  sixTimesVolume: Rad;
  volume: Rad;
}

/**
 * One pyramid of the decomposition: the apex over a whole face.
 *
 * The pyramid, not its triangles, is the unit of the argument — the solid is cut into as
 * many pieces as it has faces the apex misses, and a face's own fan is an implementation
 * detail of measuring that one piece. A listing per triangle turns an ordinary hexagonal
 * prism into twelve lines of mixed products; per face it is five.
 */
interface PolyhedronPyramid {
  /** The face it stands on. */
  face: PolyhedronFaceMeasure;
  /** The face's fan triangles, each already a tetrahedron on the apex. */
  tetrahedra: PolyhedronTetrahedron[];
  /** Six times the pyramid's volume: the sum of its triangles' triple products. */
  sixTimesVolume: Rad;
  volume: Rad;
}

export interface PolyhedronMeasures {
  /** The vertex every pyramid is built on. */
  apex: V3;
  faces: PolyhedronFaceMeasure[];
  /**
   * The pyramids the volume is summed from. Faces through the apex are absent: they lie
   * flat against it and contribute exactly zero, so listing them would add lines that say
   * `0` to an argument shown in class.
   */
  pyramids: PolyhedronPyramid[];
  /** Exact volume. Rational in the coordinates, so it is always a `Rad`. */
  volume: Rad;
  /** The faces' areas as summands, equal faces collected into one multiple. */
  surfaceTerms: RootSumTerm[];
  /** Their exact sum. */
  surface: DisplayValue;
}

const SIXTH = rat(1n, 6n);

/**
 * Measure the polyhedron bounded by these faces.
 *
 * `null` when there is nothing to measure — no faces at all. Every caller refuses in its
 * own words rather than showing a zero (D-069): the panel omits the rows, the solver
 * explains what is missing.
 *
 * **What the faces are assumed to be.** `convexHullFaces` returns each contour walked
 * counter-clockwise as seen from outside the body: the monotone chain lays the coplanar
 * vertices out in a right-handed basis `(u, w, n)` and walks them counter-clockwise
 * there, then `facetPolygon` reverses the loop unless the facet normal already points
 * away from the vertex centroid. So the right-hand normal of every contour points
 * outwards, and the signed tetrahedra below all carry the same sign. The absolute value
 * is still taken at the end rather than trusted: a sign convention is cheap to preserve
 * and expensive to depend on silently.
 */
export function measuresOfPolyhedron(faces: readonly (readonly V3[])[], preferredApex?: V3): PolyhedronMeasures | null {
  const usable = faces.filter((face) => face.length >= 3);
  if (usable.length === 0) return null;

  const measured: PolyhedronFaceMeasure[] = usable.map((polygon) => ({
    polygon,
    area: polygonArea(polygon),
  }));

  // The apex is a vertex of the body, not its centre: with the apex on the surface every
  // tetrahedron of the decomposition has the same orientation, so the sum below is a sum
  // of genuine volumes and not a cancellation of larger signed ones. That is the school
  // picture too — the solid cut into pyramids standing on the faces the apex misses.
  //
  // A caller that has names for the vertices may ask for a particular one, so that the
  // decomposition shown in class starts at A rather than at whichever corner the hull
  // happened to report first. The request is honoured only for an actual corner: any
  // other point would break the equal-orientation property the sum relies on.
  const corner = (candidate: V3) => usable.some((face) => face.some((point) => vEq(point, candidate)));
  const apex = preferredApex !== undefined && corner(preferredApex) ? preferredApex : usable[0][0];
  const pyramids: PolyhedronPyramid[] = [];
  measured.forEach((face) => {
    const polygon = face.polygon;
    const tetrahedra: PolyhedronTetrahedron[] = [];
    for (let i = 1; i + 1 < polygon.length; i += 1) {
      const base: [V3, V3, V3] = [polygon[0], polygon[i], polygon[i + 1]];
      const sixTimesVolume = vDot(vSub(base[0], apex), vCross(vSub(base[1], apex), vSub(base[2], apex)));
      if (radSign(sixTimesVolume) === 0) continue;
      tetrahedra.push({ base, sixTimesVolume, volume: radAbs(radMulRat(sixTimesVolume, SIXTH)) });
    }
    if (tetrahedra.length === 0) return;
    const sixTimesVolume = radSum(...tetrahedra.map((piece) => piece.sixTimesVolume));
    pyramids.push({ face, tetrahedra, sixTimesVolume, volume: radAbs(radMulRat(sixTimesVolume, SIXTH)) });
  });

  const volume = radAbs(radMulRat(radSum(...pyramids.map((piece) => piece.sixTimesVolume)), SIXTH));
  /*
   * Equal faces are one term with a multiple, not one term apiece.
   *
   * This is what keeps the written total finite. When the areas do not collapse into a
   * single `Rad` — a regular 12-gonal pyramid's lateral face is √(32+4√3) — `rootSumValue`
   * writes the terms out, and twelve copies of that root is not a total anyone can read.
   * `12√(32+4√3)` is the same exact number and the way it is written on a blackboard.
   */
  const surfaceTerms = polyhedronSurfaceTerms(measured);
  return {
    apex,
    faces: measured,
    pyramids,
    volume,
    surfaceTerms,
    surface: rootSumValue(surfaceTerms),
  };
}

/** Collect exact face areas, combining equal radicals before they are displayed. */
export function polyhedronSurfaceTerms(faces: readonly PolyhedronFaceMeasure[]): RootSumTerm[] {
  const terms: RootSumTerm[] = [];
  for (const face of faces) {
    const same = terms.find((term) => radEq(term.radicand, face.area.underRoot));
    if (same) same.coefficient = ratAdd(same.coefficient, rat(1n));
    else terms.push({ coefficient: rat(1n), radicand: face.area.underRoot });
  }

  return terms;
}
