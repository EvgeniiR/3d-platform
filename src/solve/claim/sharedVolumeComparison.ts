import { radSign } from '../../math/rad';
import { presentationView } from '../planning/techniques/presentationView';
import { sameLine } from '../rules/pilotIncidence';
import { factKey } from './identity';
import type { Claim, EvidenceRef, LineRef, ReplayedProof, RuleBinding } from './types';

interface VolumeInference {
  readonly owner: string;
  readonly binding: RuleBinding;
  readonly premises: readonly { readonly claim: Claim; readonly evidence: EvidenceRef }[];
}

export function sourceOf<T extends VolumeInference>(owner: T, kind: Claim['kind'], inferences: ReadonlyMap<string, T>) {
  const premise = owner.premises.find(({ claim }) => claim.kind === kind);
  return premise && inferences.get(premise.evidence.app);
}

/** Both choices of base use the same edge in their base-area formulas. */
export function sharedVolumeBase(inference: VolumeInference, inferences: ReadonlyMap<string, VolumeInference>) {
  if (inference.binding.kind !== 'distance.from-volume') return;
  const solid = sourceOf(inference, 'tetra-volume-sq', inferences);
  if (!solid || solid.binding.kind !== 'volume.base-height') return;
  const original = solid.binding;
  const volume = inference.premises.find(({ claim }) => claim.kind === 'tetra-volume-sq');
  if (volume?.claim.kind !== 'tetra-volume-sq') return;
  const { point, base } = inference.binding;
  const volumeKey = factKey(volume.claim);
  if (
    volumeKey !== factKey({ ...volume.claim, tetra: original.tetra }) ||
    volumeKey !== factKey({ ...volume.claim, tetra: [point, ...base] })
  )
    return;
  const groundRef = solid.premises.find(({ claim }) => claim.kind === 'triangle-area-sq')?.evidence;
  const faceRef = inference.premises.find(({ claim }) => claim.kind === 'triangle-area-sq')?.evidence;
  if (!groundRef || !faceRef) return;
  const groundArea = inferences.get(groundRef.app),
    faceArea = inferences.get(faceRef.app);
  if (groundArea?.binding.kind !== 'area.right-triangle' || faceArea?.binding.kind !== 'area.base-altitude') return;
  const ground = groundArea.binding;
  const face = faceArea.binding;
  const triangleKey = (cycle: readonly string[]) => factKey({ kind: 'convex-polygon', cycle });
  if (triangleKey(ground.triangle) !== triangleKey(original.base) || triangleKey(face.triangle) !== triangleKey(inference.binding.base))
    return;
  const shared = face.triangle.filter((point) => point !== face.vertex);
  if (shared.length !== 2 || !shared.includes(ground.rightVertex) || !shared.every((point) => ground.triangle.includes(point))) return;
  const opposite = ground.triangle.find((point) => !shared.includes(point));
  if (!opposite) return;
  const height = solid.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
  const leg = groundArea.premises.find(
    ({ claim }) => claim.kind === 'length-sq' && claim.segment.includes(ground.rightVertex) && claim.segment.includes(opposite),
  )?.claim;
  const slantPremise = faceArea.premises.find(
    ({ claim }) => claim.kind === 'length-sq' && claim.segment.includes(face.vertex) && claim.segment.includes(face.foot),
  );
  const slant = slantPremise?.claim;
  if (
    height?.kind !== 'length-sq' ||
    leg?.kind !== 'length-sq' ||
    !slantPremise ||
    slant?.kind !== 'length-sq' ||
    radSign(slant.value) <= 0
  )
    return;
  return {
    volume: volume.evidence,
    groundRef,
    faceRef,
    slantRef: slantPremise.evidence,
    original,
    face,
    faceArea,
    edge: [shared[0], shared[1]] as LineRef,
    leg,
    height,
    slant,
  };
}

export type SharedVolume = NonNullable<ReturnType<typeof sharedVolumeBase>>;

/** Intermediate areas may be stated in the two volume formulas if no other step uses them. */
export function exclusiveVolumeComparison(
  comparison: SharedVolume,
  distanceOwner: string,
  inferences: ReadonlyMap<string, VolumeInference>,
) {
  const consumed = [
    [comparison.volume, distanceOwner],
    [comparison.groundRef, comparison.volume.app],
    [comparison.faceRef, distanceOwner],
  ] as const;
  if (
    !consumed.every(([ref, consumer]) =>
      [...inferences.values()].every(
        ({ owner, premises }) =>
          owner === consumer || !premises.some(({ evidence }) => evidence.app === ref.app && evidence.output === ref.output),
      ),
    )
  )
    return;
  return consumed.map(([ref]) => ref);
}

/** Identify the height, side midpoint and three-perpendiculars proof used for a face altitude. */
export function sharedVolumeAltitude(comparison: SharedVolume, inferences: ReadonlyMap<string, VolumeInference>) {
  const { face, original, edge, height, slant, slantRef, faceArea } = comparison;
  if (face.vertex !== original.apex) return;
  const pythagoras = inferences.get(slantRef.app);
  if (!pythagoras || pythagoras.binding.kind !== 'metric.pythagoras') return;
  const triangle = pythagoras.binding;
  if (triangle.at !== original.foot || !sameLine([triangle.a, triangle.b], slant.segment)) return;
  if (!pythagoras.premises.some(({ claim }) => factKey(claim) === factKey(height))) return;
  const radius: LineRef = [triangle.at, face.foot];
  const radiusPremise = pythagoras.premises.find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, radius));
  const footprint = radiusPremise && inferences.get(radiusPremise.evidence.app)?.binding;
  if (
    radiusPremise?.claim.kind !== 'length-sq' ||
    footprint?.kind !== 'square.midpoint-radius' ||
    footprint.centre !== triangle.at ||
    footprint.midpoint !== face.foot ||
    !sameLine([footprint.square[0], footprint.square[1]], edge)
  )
    return;

  const perpendicular = sourceOf(faceArea, 'orthogonal-directions', inferences);
  if (
    perpendicular?.binding.kind !== 'perpendicular.three' ||
    perpendicular.binding.point !== face.vertex ||
    perpendicular.binding.projection !== triangle.at ||
    perpendicular.binding.foot !== face.foot ||
    !sameLine(perpendicular.binding.line, edge)
  )
    return;
  const placement = sourceOf(faceArea, 'on-line', inferences);
  if (!placement) return;
  return {
    radius,
    radiusLength: radiusPremise.claim,
    square: footprint.square,
    perpendicular: perpendicular.owner,
    placement: placement.owner,
  };
}

/** A worked altitude precedes the comparison of the two base-and-height formulas. */
export function sharedVolumeComparisonStages(proof: ReplayedProof) {
  const view = presentationView(proof);
  if (view.root.binding.kind !== 'distance.from-volume') return;
  const inferences = new Map(
    proof.applications.map((app) => [
      app.id,
      {
        owner: app.id,
        binding: app.binding,
        premises: app.premises.map((evidence) => ({ evidence, claim: view.archive.get(evidence.app)!.outputs[evidence.output] })),
      },
    ]),
  );
  const comparison = sharedVolumeBase(inferences.get(view.root.id)!, inferences);
  if (!comparison || !exclusiveVolumeComparison(comparison, view.root.id, inferences)) return;
  const altitude = sharedVolumeAltitude(comparison, inferences);
  if (!altitude) return;
  const targets = [comparison.slantRef.app, altitude.perpendicular, altitude.placement].map((id) => view.archive.get(id)!);
  return view.stages(targets, [view.root]);
}

export type SharedVolumeAltitude = NonNullable<ReturnType<typeof sharedVolumeAltitude>>;
