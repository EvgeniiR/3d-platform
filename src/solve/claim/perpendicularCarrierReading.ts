import type { Claim, EvidenceRef, LineRef, ProofSnapshot, ReplayedProof, RuleBinding, Triple } from './types';

interface CarrierInference {
  readonly binding: RuleBinding;
  readonly premises: readonly { readonly claim: Claim; readonly evidence: EvidenceRef }[];
}

const sameLine = (first: LineRef, second: LineRef) => first.every((point) => second.includes(point));

/** A normal criterion already certifies the plane named by its two intersecting witnesses. */
function perpendicularCarrierReading(root: CarrierInference | undefined, inference: (id: string) => CarrierInference | undefined) {
  if (!root || root.binding.kind !== 'angle.lines-directions') return;
  const { first, second } = root.binding;
  const perpendicular = root.premises.find(
    ({ claim }) =>
      claim.kind === 'orthogonal-directions' &&
      ((sameLine(claim.first, first) && sameLine(claim.second, second)) ||
        (sameLine(claim.first, second) && sameLine(claim.second, first))),
  );
  const result = perpendicular && inference(perpendicular.evidence.app);
  if (result?.binding.kind !== 'perpendicular.plane-direction') return;
  const { normal, line, plane } = result.binding;
  const normalPremise = result.premises.find(
    ({ claim }) => claim.kind === 'line-perp-plane' && claim.plane === plane && sameLine(claim.line, normal),
  );
  const criterion = normalPremise && inference(normalPremise.evidence.app);
  const witness = criterion?.binding;
  if (
    !criterion ||
    witness?.kind !== 'perpendicular.two-directions' ||
    witness.plane !== plane ||
    !sameLine(witness.line, normal) ||
    !witness.first.includes(witness.intersection) ||
    !witness.second.includes(witness.intersection)
  )
    return;
  const [a, b] = [witness.first, witness.second].map((side) => side.find((point) => point !== witness.intersection));
  if (!a || !b || a === b) return;
  const triple: Triple = [a, witness.intersection, b];
  if (!line.every((point) => triple.includes(point))) return;
  if (
    ![witness.first, witness.second].every((side) =>
      criterion.premises.some(({ claim }) => claim.kind === 'line-in-plane' && claim.plane === plane && sameLine(claim.line, side)),
    )
  )
    return;
  return { plane, triple };
}

export function checkedPerpendicularCarrier(snapshot: ProofSnapshot, proof: ReplayedProof) {
  const root = proof.applications.find(({ id }) => id === proof.root.app);
  if (root?.binding.kind !== 'angle.lines-directions') return;
  const byId = new Map(proof.applications.map((application) => [application.id, application]));
  const read = (id: string): CarrierInference | undefined => {
    const application = byId.get(id);
    if (!application) return;
    return {
      binding: application.binding,
      premises: application.premises.map((evidence) => ({ evidence, claim: byId.get(evidence.app)!.outputs[evidence.output] })),
    };
  };
  const carrier = perpendicularCarrierReading(read(root.id), read);
  if (!carrier || !carrier.triple.every((point) => snapshot.points[point]?.origin === 'given')) return;
  const original = snapshot.planes[carrier.plane];
  if (original && 'triple' in original) return carrier;
}

/** The displayed plane is defined by these points, so their stated incidence already supplies these memberships. */
export function namedCarrierMembership(claim: Claim, carrier: ReturnType<typeof perpendicularCarrierReading>): boolean {
  if (!carrier) return false;
  const { plane, triple } = carrier;
  return (
    (claim.kind === 'in-plane' && claim.plane === plane && triple.includes(claim.point)) ||
    (claim.kind === 'line-in-plane' && claim.plane === plane && claim.line.every((point) => triple.includes(point)))
  );
}
