/** School midpoint and convex square-bipyramid criteria, independent of the hull classifier. */
import { squareBipyramidEdges, squareBipyramidFaces } from '../../geometry/squareBipyramid';
import { radDiv, radEq, radFromInt, radSquare } from '../../math/rad';
import { factKey, stableKey } from '../claim/identity';
import type { Claim, LineRef, ProofSnapshot, RuleBinding, Square } from '../claim/types';
import { boxCentreBody, centreFrameSources } from '../rules/faceCentreBodies';
import { makeRule, result } from '../rules/pilotIncidence';

export interface CentreBody {
  readonly equator: Square;
  readonly poles: LineRef;
  readonly centre: string;
}
const setKey = (ids: readonly string[]) => stableKey([...ids].sort());
export function cubeCentreBody(snapshot: ProofSnapshot, vertices: readonly string[]): Omit<CentreBody, 'centre'> | null {
  const f = snapshot.figure;
  return f?.kind === 'box' && f.mode === 'edges' && f.edges.every((edge) => radEq(edge, f.edges[0]))
    ? boxCentreBody(snapshot, vertices)
    : null;
}

function sourcePremises(snapshot: ProofSnapshot, b: CentreBody): Claim[] | null {
  const selected = [...b.equator, ...b.poles],
    config = cubeCentreBody(snapshot, selected);
  if (!config || stableKey(config) !== stableKey({ equator: b.equator, poles: b.poles })) return null;
  const d = snapshot.points[b.centre]?.definition;
  if (snapshot.points[b.centre]?.origin !== 'auxiliary' || d?.kind !== 'midpoint' || setKey([d.a, d.b]) !== setKey(b.poles)) return null;
  const plane = Object.keys(snapshot.planes).find((id) => {
    const record = snapshot.planes[id];
    return 'triple' in record && record.triple.every((p) => b.equator.includes(p));
  });
  return plane ? centreFrameSources(snapshot, { ...b, plane }) : null;
}
const square = (b: CentreBody): Claim => ({ kind: 'square', cycle: b.equator });
const centre = (b: CentreBody): Claim => ({ kind: 'centre', square: b.equator, point: b.centre });
const polar = (b: CentreBody): Claim => ({ kind: 'bipyramid-poles', equator: b.equator, poles: b.poles, centre: b.centre });
export const boundary = (b: CentreBody): Claim => ({
  kind: 'square-bipyramid-boundary',
  equator: b.equator,
  poles: b.poles,
  faces: squareBipyramidFaces(b.equator, b.poles),
});
const present = (expected: readonly Claim[] | null, facts: readonly Claim[]) =>
  expected && expected.every((c) => facts.some((f) => factKey(c) === factKey(f))) ? expected : null;
function* requested<K extends RuleBinding['kind']>(view: Parameters<import('../claim/types').RuleSpec['propose']>[0], kind: K) {
  for (const b of view.requestedBindings ?? []) {
    if (!view.spend()) return;
    if (b.kind === kind) yield b as Extract<RuleBinding, { kind: K }>;
  }
}
export const cubeEquator = makeRule({
  id: 'classification.cube-equator',
  family: 'planimetry',
  chapter: 'polyhedra',
  cost: 8,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'classification.cube-equator');
  },
  hypotheses: (s, b, f) => {
    const sources = sourcePremises(s, b);
    return present(
      sources && [
        ...sources,
        { kind: 'convex-polygon', cycle: b.equator },
        { kind: 'orthogonal-directions', first: [b.equator[0], b.equator[2]], second: [b.equator[1], b.equator[3]] },
      ],
      f,
    );
  },
  // Face diagonals bisect each other. Applying the midpoint theorem to the cube's
  // parallel square faces gives opposite equatorial sides parallel and equal; the
  // two equatorial diagonals are parallel to two perpendicular equal base sides.
  // Thus the central parallelogram has equal perpendicular diagonals: it is a square.
  conclude: (_s, b) => result(square(b), centre(b)),
});
export const cubePoles = makeRule({
  id: 'classification.cube-poles',
  family: 'stereometry',
  chapter: 'polyhedra',
  cost: 3,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'classification.cube-poles');
  },
  hypotheses: (s, b, f) => {
    const sources = sourcePremises(s, b);
    return present(sources && [...sources, square(b), centre(b)], f);
  },
  // The line of centres of opposite parallel square faces is normal to both; the
  // central section is parallel to them, halfway between them. O is its interior centre.
  conclude: (_s, b) => result(polar(b)),
});
export const bipyramidBoundary = makeRule({
  id: 'classification.bipyramid-boundary',
  family: 'stereometry',
  chapter: 'polyhedra',
  cost: 4,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'classification.bipyramid-boundary');
  },
  hypotheses: (_s, b, f) => present([square(b), centre(b), polar(b)], f),
  // Precise bounded criterion: a convex square and two strictly opposite poles on
  // the normal through its interior centre. For each square edge, its inward planar
  // half-plane and either pole determine a supporting triangular face; all remaining
  // vertices lie strictly inside: the other pole continues the ray through the interior
  // centre and therefore lies in the inner half-space of every lateral face. In any
  // convex combination involving both poles, cancel their opposite heights; the
  // cancelled part is a positive multiple of the centre, which belongs to the square.
  // Every hull point thus belongs to one of the two square pyramids, so their fans
  // cover the entire boundary. The fans share four equatorial edges, with eight lateral
  // edges, two faces per edge and degree four at each of the six vertices.
  conclude: (_s, b) => result(boundary(b)),
});
export const cubeCentreEdges = makeRule({
  id: 'classification.cube-centre-edges',
  family: 'planimetry',
  chapter: 'polyhedra',
  cost: 13,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'classification.cube-centre-edges');
  },
  hypotheses: (s, b, f) => {
    const sources = sourcePremises(s, b);
    return present(sources && [...sources, boundary(b)], f);
  },
  // Adjacent face centres bisect the two face diagonals starting at a common cube
  // vertex. Their joining edge is a triangle midline, half the opposite face diagonal.
  // Every such diagonal is the hypotenuse of a right triangle with legs a,a; all
  // twelve boundary edges therefore have squared length (a²+a²)/4 = a²/2.
  conclude(s, b) {
    const f = s.figure;
    return f?.kind === 'box'
      ? result(
          ...squareBipyramidEdges(b.equator, b.poles).map((segment) => ({
            kind: 'length-sq' as const,
            segment,
            value: radDiv(radSquare(f.edges[0]), radFromInt(2))!,
          })),
        )
      : null;
  },
});
export const regularOctahedron = makeRule({
  id: 'classification.regular-octahedron',
  family: 'definition',
  chapter: 'polyhedra',
  cost: 1,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'classification.regular-octahedron');
  },
  hypotheses(_s, b, f) {
    const structure = present([boundary(b)], f);
    if (!structure) return null;
    const edges = squareBipyramidEdges(b.equator, b.poles).map((segment) =>
      f.find((c) => c.kind === 'length-sq' && factKey({ ...c, segment }) === factKey(c)),
    );
    if (
      !edges.every((c): c is Extract<Claim, { kind: 'length-sq' }> => c?.kind === 'length-sq') ||
      !edges.every((c) => radEq(c.value, edges[0].value))
    )
      return null;
    return [...structure, ...edges];
  },
  // A convex body with this complete octahedral boundary and twelve equal edges has
  // eight congruent equilateral faces and four at each vertex: a regular octahedron.
  conclude: (_s, b) => result({ kind: 'polyhedron-kind', vertices: [...b.equator, ...b.poles], value: 'regular-octahedron' }),
});
export const CLASSIFICATION_RULES = [cubeEquator, cubePoles, bipyramidBoundary, cubeCentreEdges, regularOctahedron];
