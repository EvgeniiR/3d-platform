import { searchLimits } from '../claim/replay';
import type { PreparedSectionSource } from './prepare';

const defaultAuxiliaries = searchLimits().auxiliaries;

/** Clipped projection is a continuation of a generic edge walk. Midpoint sections retain their own area proof. */
export function allowsClippedHexagonProjection(source: PreparedSectionSource): boolean {
  return (
    source.context.method === 'traces' &&
    source.question.kind === 'section' &&
    source.base.figure?.kind === 'box' &&
    source.capability.family === 'source-boundary' &&
    source.inventory.slots.length === 6 &&
    source.inventory.slots.every(({ edge }) => edge !== undefined) &&
    'triple' in source.base.planes[source.question.plane]
  );
}

/** The clipped projection needs two edge images and one altitude after the face walk. */
export function sectionProofAuxiliaryLimit(source: PreparedSectionSource): number {
  return allowsClippedHexagonProjection(source) ? defaultAuxiliaries + 1 : defaultAuxiliaries;
}
