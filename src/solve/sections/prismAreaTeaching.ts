import { appendPrismPartitionTeaching } from './prismPartitionTeaching';
import { appendPrismProjectionTeaching } from './prismProjectionTeaching';
import { tracePrismAreaTeachingModel } from './tracePrismAreaTeaching';
import { appendPrismStripTeaching } from './prismStripTeaching';
import { prismAreaWitnesses } from './prismAreaWitnesses';
/** Projection and strip motifs describe the retained proof, independent of its plan identity. */
import type { ProofSnapshot, ReplayedProof } from '../claim/types';
import { hexagonalPrismContour } from './hexagonalPrismTeaching';
import type { SectionTeachingModel } from './teachingModel';

export function prismAreaTeachingModel(snapshot: ProofSnapshot, proof: ReplayedProof): SectionTeachingModel | null {
  if (
    !proof.applications.some((a) => ['section.area-projection', 'section.area-trapezoid-strip', 'section.area-partition'].includes(a.rule))
  )
    return null;
  const traced = tracePrismAreaTeachingModel(snapshot, proof);
  if (traced) return traced;
  try {
    const contour = hexagonalPrismContour(snapshot, proof, [
      'area.equilateral',
      'area.regular-fan',
      'angle.right-ratio',
      'angle.linear-dihedral',
      'angle.planes',
      'section.area-projection',
      'section.polygon-partition',
      'section.area-trapezoid-strip',
      'section.area-partition',
    ]);
    const { b, A, B, D, E, A1, O } = contour;
    if (proof.applications.some((app) => app.rule === 'section.area-partition')) return appendPrismPartitionTeaching(b);
    const projection = proof.applications.find((a) => a.binding.kind === 'section.area-projection');
    if (projection?.binding.kind === 'section.area-projection') {
      const model = appendPrismProjectionTeaching(b, { A, B, D, E, A1, O });
      return model ? prismAreaWitnesses(model, contour) : null;
    }
    const stripModel = appendPrismStripTeaching(b);
    return stripModel ? prismAreaWitnesses(stripModel, contour) : null;
  } catch {
    return null;
  }
}
