/** Checked planar area readings constrain paragraph merges, never atomic theorem validity. */
import { radIsZero } from '../../math/rad';
import { vCross, vDot, vIsZero, vSub, type V3 } from '../../math/vec3';
import { checkedTeachingApplications, completeTeachingWitnesses, witnessPointIds } from '../templates/witnesses';
import { factKey } from './identity';
import type { Application, Claim, Cycle, EvidenceRef, ProofSnapshot, ReplayedProof } from './types';

function areaCycle(claim: Claim): Cycle | null {
  if (claim.kind === 'triangle-area-sq') return claim.triangle;
  if (claim.kind === 'polygon-area-sq' || claim.kind === 'section-area-sq') return claim.cycle;
  return null;
}
const carrierKey = (cycle: Cycle) => factKey({ kind: 'convex-polygon', cycle });

/** Only checked same-carrier identity transfers are transparent; an equal number is not provenance. */
function producingAtom(proof: ReplayedProof, cycle: Cycle): Application {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const seen = new Set<string>();
  let evidence: EvidenceRef = proof.root;
  for (;;) {
    const app = archive.get(evidence.app);
    if (!app || seen.has(app.id)) throw Error('Area reading has no acyclic checked producer');
    seen.add(app.id);
    const kind =
      app.binding.kind === 'section.area-goal'
        ? 'polygon-area-sq'
        : app.binding.kind === 'area.triangle-polygon'
          ? 'triangle-area-sq'
          : null;
    if (!kind) return app;
    const parents = app.premises.filter((ref) => {
      const claim = archive.get(ref.app)?.outputs[ref.output];
      const carrier = claim && areaCycle(claim);
      return claim?.kind === kind && carrier && carrierKey(carrier) === carrierKey(cycle);
    });
    if (parents.length !== 1) throw Error('Area transfer needs one checked producer of the same carrier');
    evidence = parents[0];
  }
}

export function planarAreaCompatibility(snapshot: ProofSnapshot, proof: ReplayedProof): (owners: readonly string[]) => boolean {
  const root = proof.applications.find((app) => app.id === proof.root.app)!;
  const cycle = areaCycle(root.outputs[proof.root.output]);
  if (!cycle || cycle.length < 3) return () => true;
  const point = (id: string): V3 => {
    const position = proof.points[id];
    if (!position) throw Error('A checked area witness has no point realization');
    return position;
  };
  const positions = cycle.map(point),
    through = positions[0];
  let normal: V3 | undefined;
  for (let i = 1; i < positions.length && !normal; i++)
    for (let j = i + 1; j < positions.length; j++) {
      const candidate = vCross(vSub(positions[i], through), vSub(positions[j], through));
      if (!vIsZero(candidate)) {
        normal = candidate;
        break;
      }
    }
  const direction = normal;
  if (!direction) return () => true;
  const inPlane = (id: string) => radIsZero(vDot(vSub(point(id), through), direction));
  if (!cycle.every(inPlane)) throw Error('A checked planar area has a nonplanar carrier');
  const atom = producingAtom(proof, cycle);
  const own = [...new Set([...cycle, ...witnessPointIds(snapshot, completeTeachingWitnesses([atom]))])];
  // Projection can intrinsically compare two planes. Its goal wrapper must not conceal that spatial reading.
  if (!own.every(inPlane)) return () => true;
  const foreign = new Set(
    proof.applications
      .filter((app) =>
        witnessPointIds(snapshot, completeTeachingWitnesses(checkedTeachingApplications(proof, [app]))).some((id) => !inPlane(id)),
      )
      .map((app) => app.id),
  );
  return (owners) => !owners.includes(root.id) || !owners.some((id) => foreign.has(id));
}
