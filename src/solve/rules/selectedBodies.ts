/**
 * Shape certificates for a selected body: a right prism over a convex base, or a pyramid over one.
 *
 * Each certificate states only what the volume and surface rules consume (convex planar base, translated
 * top or apex off the plane) and proves it from premises alone: convexity, the translation of consecutive
 * base sides, membership in the base plane and the perpendicular. The exact hull proposes candidates but
 * never stands in for a premise (D-091).
 */
import { radEq, radMul, radSign } from '../../math/rad';
import { factKey, stableKey } from '../claim/identity';
import type { Claim, RuleBinding, RuleId, RuleRegistry, RuleView } from '../claim/types';
import { findClaim, line, makeRule, result, sameLine } from './pilotIncidence';
import { partBindingDependencies, prismPremises, pyramidPremises, selectedBodyOutputs, tetrahedronDiagonalFaces } from './partSchemas';
import { incrementalParts } from './incrementalParts';
import { prismLateralFace } from './bodyShapeFrames';

const cycleKey = (cycle: readonly string[]) => factKey({ kind: 'convex-polygon', cycle });
const present = (expected: readonly Claim[], facts: readonly Claim[]) =>
  expected.every((claim) => facts.some((fact) => factKey(fact) === factKey(claim))) ? expected : null;
function* requested<K extends RuleId>(view: RuleView, kind: K) {
  for (const binding of view.requestedBindings ?? []) {
    if (!view.spend()) return;
    if (binding.kind === kind) yield binding as Extract<RuleBinding, { kind: K }>;
  }
}
/** A triangle is convex once its corners are not collinear, or its area is positive; any longer base needs its own proved convexity. */
function baseNondegenerate(base: readonly string[], facts: readonly Claim[]): Claim | undefined {
  if (base.length > 3) return findClaim(facts, 'convex-polygon', (claim) => cycleKey(claim.cycle) === cycleKey(base));
  const corners = stableKey([...base].sort());
  return (
    findClaim(facts, 'noncollinear', (claim) => stableKey([...claim.triangle].sort()) === corners) ??
    findClaim(facts, 'polygon-area-sq', (claim) => cycleKey(claim.cycle) === cycleKey(base) && radSign(claim.value) > 0)
  );
}
const bodyPrism = makeRule({
  id: 'body.prism',
  theorem: {
    inverse: incrementalParts,
    dependencies: partBindingDependencies,
    outputs: selectedBodyOutputs,
    outputKinds: ['prism-body'],
    reads: ['noncollinear', 'polygon-area-sq', 'convex-polygon', 'equal-directed-segments', 'in-plane', 'line-perp-plane'],
  },
  family: 'stereometry',
  chapter: 'volumes',
  cost: 3,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'body.prism');
  },
  hypotheses(_snapshot, b, facts) {
    const n = b.base.length;
    if (n < 3 || n > 20 || b.top.length !== n || new Set([...b.base, ...b.top]).size !== 2 * n) return null;
    const nondegenerate = baseNondegenerate(b.base, facts);
    if (!nondegenerate) return null;
    return present(prismPremises(b, nondegenerate) as readonly Claim[], facts);
  },
  // Equal directed sides move every base vertex by the common vector [Q0, T0]; it is perpendicular to the
  // plane and nonzero because its endpoints are distinct, so the top is the translate along a normal.
  conclude: (_snapshot, b) => result({ kind: 'prism-body', base: b.base, top: b.top }),
});

const bodyPyramid = makeRule({
  id: 'body.pyramid',
  theorem: {
    inverse: incrementalParts,
    dependencies: partBindingDependencies,
    outputs: selectedBodyOutputs,
    outputKinds: ['pyramid-body'],
    reads: ['noncollinear', 'polygon-area-sq', 'convex-polygon', 'in-plane', 'line-perp-plane'],
  },
  family: 'stereometry',
  chapter: 'volumes',
  cost: 3,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'body.pyramid');
  },
  hypotheses(_snapshot, b, facts) {
    const n = b.base.length;
    if (n < 3 || n > 39 || b.apex === b.foot || new Set([...b.base, b.apex]).size !== n + 1) return null;
    const nondegenerate = baseNondegenerate(b.base, facts);
    if (!nondegenerate) return null;
    return present(pyramidPremises(b, nondegenerate) as readonly Claim[], facts);
  },
  // The perpendicular meets the plane at its foot, and the apex differs from that foot, so it is off the plane.
  conclude: (_snapshot, b) => result({ kind: 'pyramid-body', base: b.base, apex: b.apex }),
});

/** Four points with all six distances equal and positive: the faces are equilateral triangles of one side. */
const bodyRegularTetrahedron = makeRule({
  id: 'body.regular-tetrahedron',
  theorem: {
    inverse: incrementalParts,
    dependencies: partBindingDependencies,
    outputs: selectedBodyOutputs,
    outputKinds: ['polyhedron-kind'],
    reads: ['length-sq', 'square'],
  },
  family: 'definition',
  chapter: 'polyhedra',
  cost: 2,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'body.regular-tetrahedron');
  },
  hypotheses(snapshot, b, facts) {
    if (new Set(b.vertices).size !== 4) return null;
    if (b.squareFaces) {
      const faces = tetrahedronDiagonalFaces(snapshot.figure, b.vertices);
      if (!faces || stableKey(faces) !== stableKey(b.squareFaces)) return null;
      // Adjacent square faces share an edge. All six are connected through these adjacencies and have equal diagonals.
      return present(
        faces.map((cycle) => ({ kind: 'square', cycle })),
        facts,
      );
    }
    const edges = b.vertices.flatMap((a, at) => b.vertices.slice(at + 1).map((c) => line(a, c)));
    const lengths = edges.map((edge) =>
      findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, edge) && radSign(claim.value) > 0),
    );
    if (lengths.some((claim) => !claim)) return null;
    const retained = lengths as Extract<Claim, { kind: 'length-sq' }>[];
    return retained.every((claim) => radEq(claim.value, retained[0].value)) ? retained : null;
  },
  // Equal edges make every face an equilateral triangle; four such faces on four points that are not coplanar
  // (a plane holds at most three mutually equidistant points) bound a regular tetrahedron.
  conclude: (_snapshot, b) => result({ kind: 'polyhedron-kind', vertices: [...b.vertices], value: 'regular-tetrahedron' }),
});

const areaPrismFaces = makeRule({
  id: 'area.prism-faces',
  theorem: {
    inverse: incrementalParts,
    dependencies: partBindingDependencies,
    outputs: selectedBodyOutputs,
    outputKinds: ['polygon-area-sq'],
    reads: ['prism-body', 'polygon-area-sq', 'length-sq'],
  },
  family: 'stereometry',
  chapter: 'polyhedra',
  cost: 2,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'area.prism-faces');
  },
  hypotheses(_snapshot, b, facts) {
    const n = b.base.length;
    if (n < 3 || n > 7 || b.top.length !== n) return null;
    const body = facts.find((fact) => factKey(fact) === factKey({ kind: 'prism-body', base: b.base, top: b.top }));
    const area = findClaim(facts, 'polygon-area-sq', (claim) => cycleKey(claim.cycle) === cycleKey(b.base) && radSign(claim.value) > 0);
    const sides = b.base.map((id, at) =>
      findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, [id, b.base[(at + 1) % n]]) && radSign(claim.value) > 0),
    );
    const height = findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, [b.base[0], b.top[0]]) && radSign(claim.value) > 0);
    return body && area && height && sides.every(Boolean) ? [body, area, ...(sides as Claim[]), height] : null;
  },
  // A right prism has equal bases and rectangular lateral faces: each is the product of a base side and the height.
  conclude(_snapshot, b, premises) {
    const n = b.base.length,
      area = premises[1],
      height = premises.at(-1)!;
    if (area.kind !== 'polygon-area-sq' || height.kind !== 'length-sq') return null;
    const faces: Claim[] = [{ kind: 'polygon-area-sq', cycle: b.top, value: area.value }];
    for (let at = 0; at < n; at++) {
      const side = premises[2 + at];
      if (side.kind !== 'length-sq') return null;
      faces.push({ kind: 'polygon-area-sq', cycle: prismLateralFace(b.base, b.top, at), value: radMul(side.value, height.value) });
    }
    return result(...faces);
  },
});

export const SELECTED_BODY_RULES: RuleRegistry = Object.freeze([bodyPrism, bodyPyramid, bodyRegularTetrahedron, areaPrismFaces]);
