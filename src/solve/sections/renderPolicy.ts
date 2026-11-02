/** Section presentation shares theorem motifs and actual bilingual refinement with all school arguments. */
import { SCHOOL_RENDER_POLICY } from '../claim/schoolRenderPolicy';
import type { ProofSnapshot, RenderPolicy, ReplayedProof } from '../claim/types';

export function createSectionRenderPolicy(snapshots: readonly ProofSnapshot[]): RenderPolicy {
  if (!snapshots.length || snapshots.some((snapshot) => !snapshot.section))
    throw Error('Section render policy needs admitted section snapshots');
  const sources = new Set(snapshots.map((snapshot) => snapshot.id));
  return Object.freeze({
    ...SCHOOL_RENDER_POLICY,
    id: `section-checked-school-v1:${[...sources].sort().join('|')}`,
    partition(proof: ReplayedProof) {
      if (!sources.has(proof.snapshot)) throw Error('Section presentation differs from its admitted source');
      return SCHOOL_RENDER_POLICY.partition?.(proof) ?? null;
    },
  });
}
