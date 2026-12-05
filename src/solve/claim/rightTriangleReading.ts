/** The right triangles read from checked angles and distances. */
import { preferredAngle } from '../../math/format';
import { RAD_ONE, radDiv, radEq, radSign, radSqrt, radSub, type Rad } from '../../math/rad';
import type { SemanticAssertion, SemanticInference } from './semanticExplanationTypes';
import { vAdd, vEq, vScale, vSub, type V3 } from '../../math/vec3';
import type { Claim, EvidenceRef, LineRef, RuleBinding } from './types';

type Side = { segment: LineRef; squared: Rad };
interface LegTangent {
  producer: string;
  opposite: Side;
  adjacent: Side;
  /** Only these evidence ports consume this triangle's angle; a normal takes its complement. */
  path: Map<string, { output: number; reciprocal: boolean; tangent: Rad }>;
  /** A distance proof may supply the hypotenuse instead of the projection. */
  hypotenuse?: Side;
}

export function projectionFoot(inference: SemanticInference, inferences: ReadonlyMap<string, SemanticInference>): string | undefined {
  const binding = inference.binding;
  if (binding.kind === 'angle.line-plane-projection') return binding.foot;
  if (binding.kind !== 'angle.line-plane-distance') return undefined;
  const height = inference.premises.find(({ claim }) => claim.kind === 'distance-sq');
  const slant = inference.premises.at(-1)?.claim;
  // Coincident endpoints can have different names. Both rays of the displayed angle need positive length.
  if (
    height?.claim.kind !== 'distance-sq' ||
    slant?.kind !== 'length-sq' ||
    radSign(height.claim.value) <= 0 ||
    radSign(radSub(slant.value, height.claim.value)) <= 0
  )
    return undefined;
  if (binding.foot) return binding.foot;
  const producer = inferences.get(height.evidence.app)?.binding;
  if (
    (producer?.kind === 'distance.perpendicular' || producer?.kind === 'distance.from-foot') &&
    producer.point === binding.far &&
    producer.plane === binding.plane
  )
    return producer.foot;
}

/** The same homothety of centre `a` maps the reference point and its perpendicular foot onto the requested pair. */
export function distanceShareTriangles(
  binding: Extract<RuleBinding, { kind: 'distance.share-scale' }>,
  division: Claim | undefined,
  reference: RuleBinding | undefined,
  position: (point: string) => V3,
) {
  if (
    division?.kind !== 'division' ||
    (reference?.kind !== 'distance.perpendicular' && reference?.kind !== 'distance.from-foot') ||
    reference.point !== binding.b ||
    reference.plane !== binding.plane
  )
    return;
  const share = division.a === binding.a ? division.t : radSub(RAD_ONE, division.t);
  if (radSign(share) <= 0 || radEq(share, RAD_ONE)) return;
  const at = position(binding.a),
    far = position(binding.b),
    farFoot = position(reference.foot);
  if (vEq(at, farFoot) || vEq(far, farFoot)) return;
  return {
    at,
    far,
    farFoot,
    farFootId: reference.foot,
    point: position(binding.point),
    foot: vAdd(at, vScale(vSub(farFoot, at), share)),
    share,
  };
}

/** Follow identifications of the acute angle and its explicitly proved complement at a plane normal. */
export function legTangentForGoal(
  root: SemanticAssertion | undefined,
  inferences: ReadonlyMap<string, SemanticInference>,
): LegTangent | undefined {
  if (root?.claim.kind !== 'angle' || root.claim.value.cosSign !== 1) return undefined;
  let square = root.claim.value.cosSquared;
  const cosine = radSqrt(square);
  if (!cosine || radSign(radSub(RAD_ONE, square)) <= 0) return undefined;
  const squaredTangent = radDiv(radSub(RAD_ONE, square), square);
  const rootTangent = squaredTangent && radSqrt(squaredTangent);
  if (!rootTangent || preferredAngle('arctg', rootTangent).fn !== 'arctg') return undefined;
  let evidence: EvidenceRef = root.evidence;
  let complement = false;
  const path: LegTangent['path'] = new Map();
  for (;;) {
    const inference = inferences.get(evidence.app);
    if (!inference || path.has(inference.owner)) return undefined;
    // Above the normal the requested angle uses the two legs in the reverse order.
    const tangent = complement ? radDiv(RAD_ONE, rootTangent)! : rootTangent;
    path.set(inference.owner, { output: evidence.output, reciprocal: false, tangent });
    const b = inference.binding;
    if (b.kind === 'angle.right-tangent' || b.kind === 'angle.right-ratio') {
      const far = b.a === b.right ? b.b : b.a;
      const side = (other: string) =>
        inference.premises.find(
          ({ claim }) => claim.kind === 'length-sq' && claim.segment.includes(b.right) && claim.segment.includes(other),
        )?.claim;
      const adjacent = side(b.at),
        opposite = side(far);
      if (b.at === b.right || adjacent?.kind !== 'length-sq' || opposite?.kind !== 'length-sq') return undefined;
      return {
        producer: inference.owner,
        path,
        opposite: { segment: opposite.segment, squared: opposite.value },
        adjacent: { segment: adjacent.segment, squared: adjacent.value },
      };
    }
    if (b.kind === 'angle.line-plane-distance') {
      // With a known sine, a table angle needs no recovery of the adjacent leg.
      if (preferredAngle('arccos', cosine).fn !== 'arctg') return undefined;
      const foot = projectionFoot(inference, inferences);
      const height = inference.premises.at(-2)?.claim,
        slant = inference.premises.at(-1)?.claim;
      if (!foot || foot === b.at || height?.kind !== 'distance-sq' || slant?.kind !== 'length-sq') return undefined;
      const projected = radSub(slant.value, height.value);
      if (radSign(projected) <= 0) return undefined;
      return {
        producer: inference.owner,
        path,
        opposite: { segment: [b.far, foot], squared: height.value },
        adjacent: { segment: [b.at, foot], squared: projected },
        hypotenuse: { segment: slant.segment, squared: slant.value },
      };
    }
    switch (b.kind) {
      case 'angle.line-plane-normal':
        if (complement) return undefined;
        complement = true;
        for (const reading of path.values()) reading.reciprocal = true;
        square = radSub(RAD_ONE, square);
        break;
      case 'angle.planes':
      case 'angle.linear-dihedral':
      case 'angle.dihedral-half-plane':
      case 'angle.dihedral-realization':
      case 'angle.line-plane-projection':
      case 'angle.line-plane-section':
      case 'angle.lines':
        break;
      default:
        return undefined;
    }
    const angle = inference.premises.find(({ claim }) => claim.kind === 'angle');
    if (angle?.claim.kind !== 'angle' || angle.claim.value.cosSign !== 1 || !radEq(angle.claim.value.cosSquared, square)) return undefined;
    evidence = angle.evidence;
  }
}
