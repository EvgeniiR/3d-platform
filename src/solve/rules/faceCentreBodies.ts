/** Original face-centre semantics and a shared midpoint frame for derived convex bodies. */
import { RAD_ONE, radDiv, radEq, radFromInt, radSign, radSqrt, radSquare, radAdd } from '../../math/rad';
import { factKey, stableKey } from '../claim/identity';
import type { Claim, LineRef, RuleBinding, RuleId, RuleView } from '../claim/types';
import { centreFrameSources, centreFrameOutputs } from './faceCentreFrame';
export { boxCentreBody, centreFrameSources, faceCentreBodyObligations, faceCentreBodyOutputs } from './faceCentreFrame';
export type { FaceCentreBody, CentreFrame } from './faceCentreFrame';
import { incrementalParts } from './incrementalParts';
import { makeRule, result, sameLine } from './pilotIncidence';
const setKey = (vertices: readonly string[]) => stableKey([...vertices].sort());
const half = radDiv(RAD_ONE, radFromInt(2))!;
const present = (expected: readonly Claim[] | null, facts: readonly Claim[]) =>
  expected && expected.every((c) => facts.some((f) => factKey(f) === factKey(c))) ? expected : null;
function* requested<K extends RuleId>(view: RuleView, kind: K) {
  for (const binding of view.requestedBindings ?? []) {
    if (!view.spend()) return;
    if (binding.kind === kind) yield binding as Extract<RuleBinding, { kind: K }>;
  }
}
export const boxCentreFrame = makeRule({
  id: 'structure.box-centre-frame',
  theorem: {
    inverse: incrementalParts,
    outputKinds: ['convex-polygon', 'in-plane', 'division', 'equal-directed-segments', 'orthogonal-directions', 'line-perp-plane'],
    reads: ['division', 'parallelogram-centre'],
  },
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 8,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'structure.box-centre-frame');
  },
  hypotheses: (snapshot, b, facts) => present(centreFrameSources(snapshot, b), facts),
  // Translate opposite face midpoints to the halfway section. Its opposite diagonals
  // are native base edges translated to the common midpoint of the two polar centres.
  // These identities prove the entire parallelogram, its incidences and its normal.
  conclude: (snapshot, b) => {
    const outputs = centreFrameOutputs(snapshot, b);
    return outputs.length ? result(...outputs) : null;
  },
});
const bipyramidPartition = makeRule({
  id: 'volume.bipyramid-partition',
  theorem: {
    inverse: incrementalParts,
    outputKinds: ['bipyramid-partition'],
    reads: ['convex-polygon', 'division', 'in-plane', 'line-perp-plane'],
  },
  family: 'stereometry',
  chapter: 'volumes',
  cost: 4,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'volume.bipyramid-partition');
  },
  hypotheses(_snapshot, b, facts) {
    if (new Set([...b.equator, ...b.poles, b.centre]).size !== 7) return null;
    const split = facts.find(
      (claim): claim is Extract<Claim, { kind: 'division' }> =>
        claim.kind === 'division' && claim.point === b.centre && sameLine([claim.a, claim.b], b.poles),
    );
    if (!split || !radEq(split.t, half)) return null;
    return present(
      [
        { kind: 'convex-polygon', cycle: b.equator },
        split,
        ...[...b.equator, b.centre].map((point) => ({ kind: 'in-plane' as const, point, plane: b.plane })),
        ...b.poles.map((pole) => ({ kind: 'line-perp-plane' as const, line: [pole, b.centre] as LineRef, plane: b.plane })),
        { kind: 'division', point: b.centre, a: b.equator[0], b: b.equator[2], t: half },
        { kind: 'division', point: b.centre, a: b.equator[1], b: b.equator[3], t: half },
      ],
      facts,
    );
  },
  // The midpoint is strictly inside the convex equator and between the poles.
  // Cancel opposite polar coefficients in any convex combination: the cancelled
  // part is a positive multiple of this interior midpoint. The remaining point is
  // in one pyramid. Thus their union is the full hull, sharing only the base plane.
  conclude: (_snapshot, b) => result({ ...b, kind: 'bipyramid-partition' }),
});
const bipyramidSum = makeRule({
  id: 'volume.bipyramid-sum',
  theorem: { inverse: incrementalParts, outputKinds: ['polyhedron-volume-sq'], reads: ['bipyramid-partition', 'polyhedron-volume-sq'] },
  family: 'formula',
  chapter: 'volumes',
  cost: 1,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'volume.bipyramid-sum');
  },
  hypotheses(_snapshot, b, facts) {
    const pieces = b.poles.map((pole) =>
      facts.find(
        (claim): claim is Extract<Claim, { kind: 'polyhedron-volume-sq' }> =>
          claim.kind === 'polyhedron-volume-sq' && setKey(claim.vertices) === setKey([pole, ...b.equator]) && radSign(claim.value) > 0,
      ),
    );
    return pieces.every(Boolean) ? present([{ ...b, kind: 'bipyramid-partition' }, ...(pieces as Claim[])], facts) : null;
  },
  conclude(_snapshot, b, premises) {
    const volumes = premises.slice(1).map((c) => (c.kind === 'polyhedron-volume-sq' ? radSqrt(c.value) : null));
    return volumes.length === 2 && volumes.every((v) => v !== null)
      ? result({ kind: 'polyhedron-volume-sq', vertices: [...b.equator, ...b.poles], value: radSquare(radAdd(volumes[0]!, volumes[1]!)) })
      : null;
  },
});
export const FACE_CENTRE_BODY_RULES = [boxCentreFrame, bipyramidPartition, bipyramidSum];
