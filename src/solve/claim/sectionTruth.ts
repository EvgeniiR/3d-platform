/** Exact rejection of false section claims; no result here supplies a theorem hypothesis. */
import { classifyPolygon } from '../../geometry/polygonKind';
import { crossSection, polygonAreaVector, type Plane } from '../../geometry/section';
import { radDiv, radFromInt, radEq, radIsZero, radSign } from '../../math/rad';
import { vCross, vDot, vEq, vIsZero, vLenSq, vSub, type V3 } from '../../math/vec3';
import type { Claim, Cycle, FigureSource, ProofSnapshot, Tetra } from './types';

/** The six native authored tetrahedron edge slots, independent of length equality. */
export function tetrahedronEdges(vertices: Tetra) {
  const [a, b, c, d] = vertices;
  return [
    [a, b],
    [a, c],
    [b, c],
    [a, d],
    [b, d],
    [c, d],
  ] as const;
}

/** Native semantic slots only; authored and auxiliary points are not solid vertices. */
export function figureVertices(figure: FigureSource): Cycle {
  switch (figure.kind) {
    case 'box':
    case 'regular-prism':
      return [...figure.bottom, ...figure.top];
    case 'general-prism':
      return [...figure.base.cycle, ...figure.top];
    case 'general-pyramid':
      return [...figure.base.cycle, figure.apex];
    case 'parallelogram-base':
      return figure.base.cycle;
    case 'regular-pyramid':
      return [...figure.base, figure.apex];
    case 'regular-octahedron':
      return [...figure.equator, ...figure.poles];
    case 'six-edge-tetrahedron':
    case 'regular-tetrahedron':
      return figure.vertices;
  }
}

/** Literal topology of the source-checked native figure, independent of proposed corners. */
export function figureFaces(figure: FigureSource): readonly Cycle[] {
  switch (figure.kind) {
    case 'box':
    case 'regular-prism':
    case 'general-prism': {
      const b = figure.kind === 'general-prism' ? figure.base.cycle : figure.bottom,
        t = figure.top,
        n = b.length;
      return [b, t, ...b.map((p, i) => [p, b[(i + 1) % n], t[(i + 1) % n], t[i]])];
    }
    case 'regular-pyramid':
      return [figure.base, ...figure.base.map((p, i) => [figure.apex, p, figure.base[(i + 1) % figure.base.length]])];
    case 'general-pyramid': {
      const b = figure.base.cycle;
      return [b, ...b.map((p, i) => [figure.apex, p, b[(i + 1) % b.length]])];
    }
    case 'parallelogram-base':
      return [figure.base.cycle];
    case 'six-edge-tetrahedron':
    case 'regular-tetrahedron':
      return figure.vertices.map((_, i) => figure.vertices.filter((__, j) => i !== j));
    case 'regular-octahedron':
      return figure.poles.flatMap((pole) => figure.equator.map((p, i) => [pole, p, figure.equator[(i + 1) % 4]]));
  }
}
function convex(vertices: readonly V3[]): boolean {
  const n = vertices.length;
  if (n < 3 || n > 40 || vertices.some((v, i) => vertices.slice(i + 1).some((w) => vEq(v, w)))) return false;
  const normal = vCross(vSub(vertices[1], vertices[0]), vSub(vertices[2], vertices[1]));
  if (vIsZero(normal) || vertices.some((v) => !radIsZero(vDot(vSub(v, vertices[0]), normal)))) return false;
  // Every other vertex lies strictly on the interior side of every edge: excludes stars and collinear corners.
  return vertices.every((a, i) =>
    vertices.every((v, j) => j === i || j === (i + 1) % n || radSign(vDot(vCross(vSub(vertices[(i + 1) % n], a), vSub(v, a)), normal)) > 0),
  );
}
type PolygonClaim = Extract<
  Claim,
  { kind: 'convex-polygon' | 'shape' | 'polygon-area-sq' | 'section-boundary' | 'section-area-sq' | 'section-kind' }
>;
export function sectionTruth(
  snapshot: ProofSnapshot,
  claim: PolygonClaim,
  point: (id: string) => V3,
  plane: (id: string) => Plane,
): boolean {
  const vertices = claim.cycle.map(point);
  if (!convex(vertices)) return false;
  if (claim.kind === 'convex-polygon') return true;
  if (claim.kind === 'polygon-area-sq')
    return radSign(claim.value) > 0 && radEq(radDiv(vLenSq(polygonAreaVector(vertices)), radFromInt(4))!, claim.value);
  if (claim.kind === 'shape') {
    const kind = classifyPolygon(vertices);
    const inclusive: Readonly<Record<string, readonly string[]>> = {
      parallelogram: ['parallelogram', 'rectangle', 'rhombus', 'square'],
      rectangle: ['rectangle', 'square'],
      rhombus: ['rhombus', 'square'],
      'equilateral-triangle': ['equilateral-triangle'],
      'isosceles-triangle': ['equilateral-triangle', 'isosceles-triangle', 'isosceles-right-triangle'],
      trapezoid: ['trapezoid', 'right-trapezoid', 'isosceles-trapezoid'],
      'right-trapezoid': ['right-trapezoid'],
      'isosceles-trapezoid': ['isosceles-trapezoid'],
    };
    return inclusive[claim.property]?.includes(kind.code) ?? false;
  }
  if (!snapshot.figure || snapshot.figure.kind === 'parallelogram-base') return false;
  const cut = crossSection(
    figureFaces(snapshot.figure).map((face) => face.map(point)),
    plane(claim.plane),
  );
  if (
    !cut.ok ||
    cut.section.kind !== 'polygon' ||
    cut.section.polygon.length !== vertices.length ||
    !vertices.every((v) => cut.section.kind === 'polygon' && cut.section.polygon.some((w) => vEq(v, w)))
  )
    return false;
  if (claim.kind === 'section-boundary') return true;
  if (claim.kind === 'section-kind') return classifyPolygon(vertices).code === claim.value;
  return radSign(claim.value) > 0 && radEq(radDiv(vLenSq(polygonAreaVector(vertices)), radFromInt(4))!, claim.value);
}
