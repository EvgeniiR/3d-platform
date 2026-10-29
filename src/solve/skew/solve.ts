import { solveOrdinaryFamily, ordinarySourceChecks } from '../claim/ordinaryFamily';
import { ordinaryDiscovery } from '../planning/ordinaryDiscovery';
/** Registry-injected distance assembly; the production boundary owns final views and scale. */
import { radEq, type Rad } from '../../math/rad';
import { type CompetitionCertificate, type CompetitionResult } from '../claim/competition';
import { finalizePresentation, type Finalized, type PresentationRecord } from '../claim/presentationFinalize';
import { factKey, stableKey } from '../claim/identity';
import type { Claim, RenderedProof, RuleRegistry, SearchLimits } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { Solution, SolveInput } from '../types';
import { prepareSkew, type SkewPreparation, type PreparedSkewTask } from './prepare';
import type { SkewQuestion } from './types';
import { skewMethodPolicy } from './methodPolicy';
import { SKEW_RENDER_POLICY } from './renderPolicy';
import { renderSkewSolution } from './templates';

export interface SkewSolveOptions {
  readonly rules: RuleRegistry;
  readonly limits?: Partial<SearchLimits>;
  readonly candidateBudget?: number;
}
export type SkewOutcome = { readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[] } & (
  | Exclude<SkewPreparation, PreparedSkewTask>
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

function requestedValue(question: SkewQuestion, claim: Claim): Rad | null {
  return claim.kind === 'distance-between-lines-sq' &&
    factKey(claim) === factKey({ ...claim, first: question.first, second: question.second })
    ? claim.value
    : null;
}

/** The shared retained agenda owns every synthetic alternative and keeps the original public method audit. */
export function solvePreparedSkew(task: PreparedSkewTask, options: SkewSolveOptions): SkewOutcome {
  if (task.context.method !== 'synthetic' && task.context.method !== 'volume') return { status: 'outside-framework', reason: 'method' };
  if (task.source.id !== task.ordinary.source.id || stableKey(task.context) !== stableKey(task.ordinary.context))
    return { status: 'invalid-input', reason: 'definitions' };
  const result = solveOrdinaryFamily<Rad>({
    task: task.ordinary,
    rules: options.rules,
    authority: FIGURE_AUTHORITY,
    discovery: ordinaryDiscovery,
    stableChecks: ordinarySourceChecks(options.rules),
    goalPolicy: (snapshot) => skewMethodPolicy(snapshot, task.question),
    renderPolicy: () => SKEW_RENDER_POLICY,
    teaching: { domain: 'distance-skew-lines' },
    limits: options.limits,
    candidateBudget: options.candidateBudget,
    readValue: (claim) => requestedValue(task.question, claim),
    equalValues: radEq,
    finalize: (snapshot, proof, plan) =>
      finalizePresentation(renderSkewSolution(snapshot, proof, options.rules, task.question, plan), proof, snapshot),
  });
  if (result.status !== 'proved') return result;
  try {
    const { solution, plan, rendered, derivation } = result.finalized as Finalized<ReturnType<typeof renderSkewSolution>>;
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

export function solveSkew(input: SolveInput, options: SkewSolveOptions): SkewOutcome {
  const prepared = prepareSkew(input);
  return prepared.status === 'ready' ? solvePreparedSkew(prepared, options) : prepared;
}
