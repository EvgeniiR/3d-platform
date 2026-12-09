import { solveOrdinaryFamily, ordinarySourceChecks } from '../claim/ordinaryFamily';
import { ordinaryDiscovery } from '../planning/ordinaryDiscovery';
/** Registry-injected distance assembly; the production boundary owns final views and scale. */
import { radEq, type Rad } from '../../math/rad';
import { type CompetitionCertificate, type CompetitionResult } from '../claim/competition';
import type { Finalized, PresentationRecord } from '../claim/presentationFinalize';
import { stableKey } from '../claim/identity';
import type { RenderedProof, RuleRegistry, SearchLimits } from '../claim/types';
import type { Solution, SolveInput } from '../types';
import { pointLineArgument, pointLineRequestedValue } from './argument';
import { preparePointLine, type PointLinePreparation, type PreparedPointLineTask } from './prepare';
import type { renderPointLineSolution } from './templates';

export { pointLineGoalPolicy } from './argument';

export interface PointLineSolveOptions {
  readonly rules: RuleRegistry;
  readonly limits?: Partial<SearchLimits>;
}
export type PointLineOutcome = { readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[] } & (
  | Exclude<PointLinePreparation, PreparedPointLineTask>
  | Exclude<CompetitionResult<Rad>, { readonly status: 'proved' }>
  | (CompetitionCertificate<Rad> & {
      readonly status: 'proved';
      readonly finish: 'semantic-proof';
      readonly squared: Rad;
      readonly rendered: RenderedProof;
      readonly derivation: PresentationRecord;
      readonly solution: Solution;
      readonly proofBlocks: number;
      readonly visibleSteps: number;
    })
  | (CompetitionCertificate<Rad> & {
      readonly status: 'render-error';
      readonly reason: 'presentation';
      readonly error: string;
      readonly squared: Rad;
    })
);

/** No fallback follows an admitted search, including a budget or pruning refusal. */
export function solvePreparedPointLine(task: PreparedPointLineTask, options: PointLineSolveOptions): PointLineOutcome {
  if (task.context.method !== 'synthetic') return { status: 'outside-framework', reason: 'method' };
  if (task.source.id !== task.ordinary.source.id || stableKey(task.context) !== stableKey(task.ordinary.context))
    return { status: 'invalid-input', reason: 'definitions' };
  const argument = pointLineArgument(task.question, options.rules);
  const result = solveOrdinaryFamily<Rad>({
    ...argument,
    task: task.ordinary,
    discovery: ordinaryDiscovery,
    stableChecks: ordinarySourceChecks(argument.rules),
    teaching: { domain: 'distance-point-line' },
    limits: options.limits,
    readValue: (claim) => pointLineRequestedValue(task.question, claim),
    equalValues: radEq,
  });
  if (result.status !== 'proved') return result;
  try {
    const { solution, plan, rendered, derivation } = result.finalized as Finalized<ReturnType<typeof renderPointLineSolution>>;
    return {
      ...result,
      status: 'proved',
      finish: 'semantic-proof',
      squared: result.value,
      renderPlan: plan,
      rendered,
      derivation,
      solution,
      proofBlocks: plan.blocks.length,
      visibleSteps: solution.steps.length,
    };
  } catch (error) {
    return { ...result, status: 'render-error', reason: 'presentation', error: String(error), squared: result.value };
  }
}

export function solvePointLine(input: SolveInput, options: PointLineSolveOptions): PointLineOutcome {
  const prepared = preparePointLine(input);
  return prepared.status === 'ready' ? solvePreparedPointLine(prepared, options) : prepared;
}
