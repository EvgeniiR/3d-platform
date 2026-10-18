import { factKey, immutable, stableKey } from '../claim/identity';
import type { AngleTarget, GoalProofPolicy, ProofSnapshot, ReplayedProof } from '../claim/types';
import { RAD_ZERO } from '../../math/rad';
import { auditPointPlaneEvidence, evidenceSubgraph } from '../pointPlane/pointPlaneMethodPolicy';
import type { AngleQuestion } from './types';

const targetKey = (target: AngleTarget) => factKey({ kind: 'angle', target, value: { cosSquared: RAD_ZERO, cosSign: 0 } });

/** Volume eligibility follows the consumed height evidence, never an angle's numeric value. */
export function angleMethodPolicy(snapshot: ProofSnapshot, question: AngleQuestion, argument: 'geometry' | 'volume'): GoalProofPolicy {
  const target = immutable(question.target),
    snapshotId = snapshot.id;
  return Object.freeze({
    id: `angle-method:${stableKey({ snapshot: snapshotId, target, argument })}`,
    accept(candidateSnapshot: ProofSnapshot, proof: ReplayedProof): boolean {
      if (candidateSnapshot.id !== snapshotId || !evidenceSubgraph(candidateSnapshot, proof)) return false;
      const byId = new Map(proof.applications.map((app) => [app.id, app]));
      const root = byId.get(proof.root.app)!,
        claim = root.outputs[proof.root.output];
      if (claim.kind !== 'angle' || targetKey(claim.target) !== targetKey(target)) return false;
      // Neither independent area may be derived from the angle being recovered, directly or through a forward projection.
      for (const app of proof.applications.filter((app) => app.rule === 'angle.area-projection')) {
        for (const ref of app.premises.slice(0, 2)) {
          const evidence = evidenceSubgraph(candidateSnapshot, proof, ref, false);
          if (
            !evidence ||
            evidence.applications.some(
              (ancestor) =>
                ancestor.rule === 'section.area-projection' ||
                ancestor.rule === 'angle.area-projection' ||
                ancestor.outputs.some(
                  (output) => output.kind === 'angle' && (output.target.kind === 'planes' || output.target.kind === 'dihedral'),
                ),
            )
          )
            return false;
        }
      }
      const volumes = proof.applications.filter((app) => app.rule.startsWith('volume.') || app.rule === 'distance.from-volume');
      const requiresVolume = proof.context.method === 'volume' || argument === 'volume';
      if (!requiresVolume && volumes.length === 0) return true;
      // Other angle wrappers need their own evidence-role audit before they can consume volumes.
      if (
        question.kind !== 'angle-line-plane' ||
        root.rule !== 'angle.line-plane-distance' ||
        root.binding.kind !== 'angle.line-plane-distance'
      )
        return false;
      const binding = root.binding;
      const heights = root.premises.filter((ref) => {
        const value = byId.get(ref.app)?.outputs[ref.output];
        return value?.kind === 'distance-sq' && value.point === binding.far && value.plane === binding.plane;
      });
      if (heights.length !== 1) return false;
      const height = heights[0],
        subtree = evidenceSubgraph(candidateSnapshot, proof, height, false);
      if (!subtree || !auditPointPlaneEvidence(candidateSnapshot, proof, height, { point: binding.far, plane: binding.plane }, 'volume').ok)
        return false;
      const audited = new Set(subtree.applications.map((app) => app.id));
      return volumes.every((app) => audited.has(app.id));
    },
  });
}
