/** Exact finite selectors for the original zero-goal-corner section policy. This table issues no authority. */
import { factKey, immutable } from '../claim/identity';
import type { QualifiedDemand, QualifiedRawPort } from '../claim/qualifiedDemand';
import type { Claim, ProofSnapshot, RuleBinding } from '../claim/types';
import type { NativeSectionAreaMethod } from './nativeSectionExplorationVocabulary';

export type NativeSectionQualification = 'grounded-boundary' | `area-${NativeSectionAreaMethod}`;
export const NATIVE_SECTION_ROOT_DEMAND = 'native-section:root';
export interface NativeSectionDemandDescriptor {
  readonly id: string;
  readonly binding: RuleBinding;
  readonly inputs: readonly Claim[];
  readonly outputs: readonly Claim[];
  readonly rawOutputs: readonly string[];
}
export type NativeSectionDemandProfileResult =
  | {
      readonly status: 'ready';
      readonly root: Extract<Claim, { kind: 'section-area-sq' }>;
      readonly goal: string;
      readonly rootDemand: typeof NATIVE_SECTION_ROOT_DEMAND;
      readonly demands: readonly QualifiedDemand[];
    }
  | { readonly status: 'unsupported'; readonly reason: string };
const BOUNDARY = 'native-section:direct-boundary',
  ANCHOR = 'native-section:boundary-anchor',
  METHOD = 'native-section:area-method';
/** The adapter authenticates every binding/input/full bundle before requesting these plain selectors. */
export function nativeSectionDemandProfile(request: {
  readonly snapshot: Pick<ProofSnapshot, 'section'>;
  readonly descriptors: readonly NativeSectionDemandDescriptor[];
  readonly goal: string;
  readonly qualification: NativeSectionQualification;
}): NativeSectionDemandProfileResult {
  const section = request.snapshot.section;
  if (!section || section.kind !== 'section' || section.goalCorners.length !== 0)
    return { status: 'unsupported', reason: 'Original native area source with zero goal corners required' };
  if (!['grounded-boundary', 'area-rectangle', 'area-fan', 'area-partition'].includes(request.qualification))
    return { status: 'unsupported', reason: 'Unregistered native section qualification' };
  const rootCases = request.descriptors.flatMap((entry) =>
    entry.outputs.flatMap((claim, output) =>
      entry.rawOutputs[output] === request.goal &&
      entry.binding.kind === 'section.area-goal' &&
      claim.kind === 'section-area-sq' &&
      claim.plane === section.plane
        ? [{ entry, claim, output }]
        : [],
    ),
  );
  const root = rootCases[0]?.claim;
  if (!root || root.kind !== 'section-area-sq')
    return { status: 'unsupported', reason: 'Literal goal lacks its original section.area-goal producer' };
  const ports = (accept: (entry: NativeSectionDemandDescriptor, claim: Claim) => boolean): QualifiedRawPort[] =>
    request.descriptors.flatMap((entry) =>
      entry.outputs.flatMap((claim, output) => (accept(entry, claim) ? [{ instance: entry.id, output }] : [])),
    );
  const boundaryKey = factKey({ kind: 'section-boundary', plane: section.plane, cycle: root.cycle }),
    areaKey = factKey({ kind: 'polygon-area-sq', cycle: root.cycle, value: root.value });
  const direct = ports(
    (entry, claim) =>
      entry.binding.kind === 'section.boundary' &&
      entry.binding.plane === section.plane &&
      claim.kind === 'section-boundary' &&
      factKey(claim) === boundaryKey &&
      root.cycle.every((point) =>
        entry.inputs.some((input) => factKey(input) === factKey({ kind: 'in-plane', point, plane: section.plane })),
      ),
  );
  const anchors = ports(
    (entry) =>
      ((entry.binding.kind === 'section.plane-definition' || entry.binding.kind === 'section.native-face') &&
        entry.binding.plane === section.plane) ||
      (entry.binding.kind === 'incidence.definition' &&
        entry.binding.carrier.kind === 'plane' &&
        entry.binding.carrier.plane === section.plane),
  );
  const methodRule = request.qualification === 'grounded-boundary' ? undefined : `section.${request.qualification}`,
    methods = ports((entry, claim) => entry.binding.kind === methodRule && claim.kind === 'polygon-area-sq' && factKey(claim) === areaKey);
  const alternatives: Extract<QualifiedDemand, { kind: 'path' }>['alternatives'][number][] = [];
  for (const { entry, output } of rootCases) {
    // Preserve the original goalPolicy find semantics, including the first matching ordered role.
    const boundaryRole = entry.inputs.findIndex((claim) => factKey(claim) === boundaryKey),
      areaRole = entry.inputs.findIndex((claim) => factKey(claim) === areaKey);
    if (boundaryRole < 0 || (methodRule && areaRole < 0))
      return { status: 'unsupported', reason: 'Original goal does not expose the registered consumed roles' };
    alternatives.push({
      port: { instance: entry.id, output },
      roles: [{ role: boundaryRole, demands: [BOUNDARY, ANCHOR] }, ...(methodRule ? [{ role: areaRole, demands: [METHOD] }] : [])],
    });
  }
  return immutable({
    status: 'ready',
    root,
    goal: request.goal,
    rootDemand: NATIVE_SECTION_ROOT_DEMAND,
    demands: [
      { id: BOUNDARY, kind: 'producer', ports: direct },
      { id: ANCHOR, kind: 'contains', ports: anchors, channels: ['math'] },
      ...(methodRule ? [{ id: METHOD, kind: 'producer' as const, ports: methods }] : []),
      { id: NATIVE_SECTION_ROOT_DEMAND, kind: 'path', alternatives },
    ],
  });
}
