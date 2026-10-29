/** Immutable source/boundary syntax shared only by consumers of one request-owned preparation map. */
import { scopedByIdentity } from '../claim/competitionScope';
import { createFiniteMetadataGuard } from '../claim/finitePlanCatalogue';
import { immutable, stableKey } from '../claim/identity';
import type { SolveInput } from '../types';
import { prepareSectionSource } from './prepare';
import { sourceTraceSectionBoundaries } from './sourceTraceSectionStrategies';
import type { SectionPlanRecipe } from './types';

const issuedRequests = new WeakMap<object, { readonly input: SolveInput; readonly kind: SectionPlanRecipe['question']['kind'] }>();

export function sectionPreparationRequest(input: SolveInput, kind: SectionPlanRecipe['question']['kind']) {
  const request = scopedByIdentity(`section-source-boundaries:${kind}`, input, () => {
    const guard = createFiniteMetadataGuard({ input });
    const source = immutable(prepareSectionSource(input, kind));
    guard.assertUnchanged();
    const retained = new Map<string, ReturnType<typeof sourceTraceSectionBoundaries>>();
    let runs = 0,
      leases = 0,
      work = 0,
      omissions = 0;
    const owned = Object.freeze({
      get source() {
        guard.assertUnchanged();
        return source;
      },
      assertCurrent: () => guard.assertUnchanged(),
      boundaries(options: Parameters<typeof sourceTraceSectionBoundaries>[1] = {}) {
        guard.assertUnchanged();
        if (source.status !== 'ready') throw Error('Section source is not admitted');
        const key = stableKey(options);
        let result = retained.get(key);
        if (!result) {
          result = immutable(
            sourceTraceSectionBoundaries(
              { base: source.base, context: source.context, question: source.question, route: input.route },
              options,
            ),
          );
          guard.assertUnchanged();
          // Retention is bounded independently of the consumer's generation allowance.
          if (retained.size < 4) retained.set(key, result);
          else omissions++;
          runs++;
          work += result.stats.visited;
        }
        leases++;
        // Every consumer keeps the original full frontier debit/cap. Only immutable syntax is retained.
        return result;
      },
      accounting: () => ({
        admissions: 1,
        boundaryRuns: runs,
        boundaryLeases: leases,
        boundaryWork: work,
        boundaryRetained: retained.size,
        boundaryRetentionOmissions: omissions,
        guard: { scope: guard.limitScope, ...guard.accounting() },
      }),
    });
    issuedRequests.set(owned, { input, kind });
    return owned;
  });
  const owner = issuedRequests.get(request);
  if (!owner || owner.input !== input || owner.kind !== kind) throw Error('Foreign section preparation request');
  request.assertCurrent();
  return request;
}
