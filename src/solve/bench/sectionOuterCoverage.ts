/** Explicit engineering consumer. Callers supply an already prepared inventory and authenticated current finite sources. */
import { createFiniteCompetitionSession, type FiniteSessionOptions } from '../claim/finiteCompetitionSession';
import type { FiniteCompetitionPlan } from '../claim/finiteCompetition';
import { createSectionFinitePlanCatalogue, type SectionOuterPublication } from '../sections/finitePlanCatalogue';
import type { SectionExplanationProfile } from '../sections/sectionPublicationTypes';
import type { PreparedSectionTask } from '../sections/prepare';

export function sectionOuterCoverage(
  task: PreparedSectionTask,
  sources: readonly FiniteCompetitionPlan[],
  options: FiniteSessionOptions & {
    readonly id: string;
    readonly explanationProfile?: SectionExplanationProfile;
    readonly supply?: number;
  },
) {
  const prepared = createSectionFinitePlanCatalogue(task, sources, { id: options.id, explanationProfile: options.explanationProfile });
  const session = createFiniteCompetitionSession(prepared.request, prepared.catalogue, {
    profile: options.profile,
    pageSize: options.pageSize,
    limits: options.limits,
    extractionLimits: options.extractionLimits,
    aggregateExtractionLimits: options.aggregateExtractionLimits,
  });
  while (session.progress().state === 'running') session.advance(options.supply ?? 64);
  const result = session.finish();
  return Object.freeze({
    result,
    inventory: prepared.catalogue.descriptors,
    generation: prepared.generation,
    admission: prepared.admission,
    ...(result.status === 'proved' ? { publicSolution: (result.finalized as SectionOuterPublication).publicSolution } : {}),
  });
}
