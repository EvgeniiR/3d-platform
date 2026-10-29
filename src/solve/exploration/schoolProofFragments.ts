/** Exact ancestor forests and authenticated port transport for the school worksheet. */
import { stableKey } from '../claim/identity';
import type { CheckedFragmentData, FragmentRebinding } from '../claim/checkedFragments';
import type { Application, EvidenceRef, ProofSnapshot, ReplayedProof } from '../claim/types';

const fragmentPortKey = (ref: EvidenceRef) => stableKey(ref);
export function fragmentAncestors(applications: readonly Application[], outputs: readonly EvidenceRef[]): readonly Application[] {
  const archive = new Map(applications.map((app) => [app.id, app])),
    selected = new Set<string>(),
    active = new Set<string>();
  const visit = (id: string) => {
    if (selected.has(id)) return;
    if (active.has(id)) throw Error('Circular worksheet ancestry');
    const app = archive.get(id);
    if (!app) throw Error('Missing worksheet producer');
    active.add(id);
    app.premises.forEach((ref) => visit(ref.app));
    active.delete(id);
    selected.add(id);
  };
  outputs.forEach((ref) => visit(ref.app));
  return applications.filter((app) => selected.has(app.id));
}
export function schoolFragmentData(snapshot: ProofSnapshot, proof: ReplayedProof, outputs: readonly EvidenceRef[]): CheckedFragmentData {
  return { snapshot, context: proof.context, outputs, applications: fragmentAncestors(proof.applications, outputs) };
}
export function selectedFragmentData(data: CheckedFragmentData, outputs: readonly EvidenceRef[]): CheckedFragmentData {
  const { required: _required, ...rest } = data;
  return { ...rest, outputs, applications: fragmentAncestors(data.applications, outputs) };
}
/** The mapping is issued only by a fresh core operation; equal numerical facts do not substitute for it. */
export function reboundPort(ref: EvidenceRef, rebindings: readonly FragmentRebinding[]): EvidenceRef {
  const found = rebindings.find((entry) => fragmentPortKey(entry.from) === fragmentPortKey(ref));
  if (!found) throw Error('Missing authenticated worksheet port mapping');
  return found.to;
}
