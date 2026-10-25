/** The default preparation of a section solve, shared by the methods that answer the same input. */
import { memoizedAcrossMethods } from '../solveMemo';
import type { SolveInput } from '../types';
import { immutable } from '../claim/identity';
import { prepareSection, sectionProofContext, type SectionPreparation } from './prepare';
import { SECTION_AREA_PLANNERS, SECTION_KIND_PLANNERS } from './registry';

/**
 * The synthetic and the trace method differ in the proof context and the stored input only: both gate their planners on
 * `synthetic` or `traces` alike, so the plans, snapshots and generation accounting of one input are the same whichever
 * asks. The preparation is computed once per input (`solveMemo.ts` keys by the input's objects) and handed to the other
 * method rebound to its own input and context.
 */
export function prepareSectionShared(input: SolveInput, kind: 'section' | 'section-kind'): SectionPreparation {
  const method = input.method ?? 'synthetic';
  const planners = kind === 'section' ? SECTION_AREA_PLANNERS : SECTION_KIND_PLANNERS;
  if (method !== 'synthetic' && method !== 'traces') return prepareSection(input, kind, planners);
  const shared = memoizedAcrossMethods('section-preparation', kind, input, () => prepareSection(input, kind, planners));
  if (shared.status !== 'ready' || shared.context.method === method) return shared;
  return immutable({ ...shared, input, context: sectionProofContext(input, method) });
}
