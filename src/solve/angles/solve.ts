import { competeTiered } from '../planning/techniques/tiers';
import { constructionSchedule } from '../planning/constructionSchedule';
/** Standalone semantic angle adapter; a bounded failure never invokes a legacy solver. */
import { RAD_ZERO, radEq } from '../../math/rad';
import { factKey } from '../claim/identity';
import { ordinaryRenderPlan, type CompetitionCertificate, type CompetitionEngine, type CompetitionResult } from '../claim/competition';
import { finalizePresentation, presentationGaps, type Finalized, type PresentationRecord } from '../claim/presentationFinalize';
import type { AngleValue, Claim, RenderedProof, RuleRegistry, SearchLimits } from '../claim/types';
import { planeTriple } from '../claim/planes';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { Solution, SolveInput } from '../types';
import { prepareAngle } from './prepare';
import { focusAngleRules } from './demands';
import { angleMethodPolicy } from './methodPolicy';
import { ANGLE_RENDER_POLICY } from './renderPolicy';
import { renderAngleSolution } from './templates';
import type { AngleKind, AnglePreparation, PreparedAngleTask } from './types';

export interface AngleSolveOptions {
  /** Engineering-only angle-lines comparison; public SolveInput never selects an engine. */
  readonly engine?: CompetitionEngine;
  readonly rules: RuleRegistry;
  readonly limits?: Partial<SearchLimits>;
  readonly candidateBudget?: number;
}
type Certificate = CompetitionCertificate<AngleValue>;
export type AngleOutcome = { readonly generation?: readonly import('../planning/generationAccounting').GenerationStage[] } & (
  | Exclude<AnglePreparation, PreparedAngleTask>
  | { readonly status: 'unsupported-method'; readonly reason: 'face-height-volume' | 'pyramid-height-volume' }
  | Exclude<CompetitionResult<AngleValue>, { status: 'proved' }>
  | (Certificate & {
      readonly status: 'proved';
      readonly finish: 'semantic-proof';
      readonly solution: Solution;
      readonly rendered: RenderedProof;
      readonly derivation: PresentationRecord;
      readonly proofBlocks: number;
      readonly visibleSteps: number;
    })
  | (Certificate & { readonly status: 'render-error'; readonly reason: 'presentation'; readonly error: string })
);

function checkEngineScope(kind: AngleKind, options: AngleSolveOptions): void {
  if (options.engine !== undefined && kind !== 'angle-lines') throw Error('Engine comparison only supports angle-lines');
}

export function solveAngle(kind: AngleKind, input: SolveInput, options: AngleSolveOptions): AngleOutcome {
  checkEngineScope(kind, options);
  const prepared = prepareAngle(kind, input);
  return prepared.status === 'ready' ? solvePreparedAngle(prepared, options) : prepared;
}
/**
 * The volume method reads the sine of the angle from the distance of the far end of the line to the plane, so it
 * has nothing to offer where the figure gives that distance as a perpendicular: the edge of a box over one of
 * its faces, the height of a regular pyramid over its base. The answer would stand before the method derives it.
 */
function volumeHeightIsGiven(task: PreparedAngleTask): 'face-height-volume' | 'pyramid-height-volume' | null {
  const { question } = task;
  if (task.context.method !== 'volume' || question.kind !== 'angle-line-plane' || question.target.kind !== 'line-plane') return null;
  const { snapshot } = task.plans[0] ?? {};
  const figure = snapshot?.figure;
  const triple = snapshot ? planeTriple(snapshot, question.target.plane) : null;
  if (!figure || !triple) return null;
  if (figure.kind === 'box') {
    const faces = [
      figure.bottom,
      figure.top,
      ...figure.bottom.map((_, at) => [figure.bottom[at], figure.bottom[(at + 1) % 4], figure.top[(at + 1) % 4], figure.top[at]]),
    ];
    return faces.some((face) => triple.every((point) => face.includes(point))) ? 'face-height-volume' : null;
  }
  if (figure.kind === 'regular-pyramid')
    return triple.every((point) => figure.base.includes(point)) && question.target.line.includes(figure.apex)
      ? 'pyramid-height-volume'
      : null;
  return null;
}

export function solvePreparedAngle(task: PreparedAngleTask, options: AngleSolveOptions): AngleOutcome {
  checkEngineScope(task.question.kind, options);
  if (task.context.method === 'volume' && task.question.kind !== 'angle-line-plane')
    return { status: 'outside-framework', reason: 'method' };
  const circular = volumeHeightIsGiven(task);
  if (circular) return { status: 'unsupported-method', reason: circular };
  const identity = factKey({ kind: 'angle', target: task.question.target, value: { cosSquared: RAD_ZERO, cosSign: 0 } });
  const goal = (claim: Claim): claim is Extract<Claim, { kind: 'angle' }> =>
    claim.kind === 'angle' && factKey({ ...claim, value: { cosSquared: RAD_ZERO, cosSign: 0 } }) === identity;
  const searched = competeTiered<AngleValue>('angles', {
    ...(options.engine !== undefined ? { engine: options.engine } : {}),
    plans: task.plans.map((prepared) => ({
      id: prepared.recipe.id,
      ...(prepared.recipe.argument === 'volume' ? { requiredChapters: ['volumes' as const] } : {}),
      ...constructionSchedule(prepared.recipe),
      ...(prepared.recipe.auxiliaryAllowance === 4 ? { auxiliaryAllowance: 4 as const } : {}),
      ...(prepared.recipe.proposalAllowance ? { proposalAllowance: prepared.recipe.proposalAllowance } : {}),
      snapshot: prepared.snapshot,
      rules: focusAngleRules(prepared, options.rules),
      goal,
      goalPolicy: angleMethodPolicy(prepared.snapshot, task.question, prepared.recipe.argument),
    })),
    teaching: { domain: task.question.kind },
    candidateBudget: options.candidateBudget,
    context: task.context,
    authority: FIGURE_AUTHORITY,
    registry: options.rules,
    renderPolicy: ANGLE_RENDER_POLICY,
    limits: options.limits,
    readValue: (_plan, claim) => (goal(claim) ? claim.value : null),
    equalValues: (first, second) => first.cosSign === second.cosSign && radEq(first.cosSquared, second.cosSquared),
    finalize: (plan, proof, renderPlan) =>
      finalizePresentation(
        renderAngleSolution(plan.snapshot, proof, options.rules, task.question, ordinaryRenderPlan(renderPlan)),
        proof,
        plan.snapshot,
      ),
    gaps: presentationGaps,
  });
  const found = {
    ...searched,
    generation: task.generation,
    ...(searched.status === 'proved' && task.generation?.some((stage) => stage.capHit) ? { search: 'bounded' as const } : {}),
  };
  if (found.status !== 'proved') return found;
  try {
    const rendered = found.finalized as Finalized<ReturnType<typeof renderAngleSolution>>;
    return {
      ...found,
      finish: 'semantic-proof',
      solution: rendered.solution,
      rendered: rendered.rendered,
      derivation: rendered.derivation,
      proofBlocks: rendered.plan.blocks.length,
      visibleSteps: rendered.solution.steps.length,
    };
  } catch (error) {
    return { ...found, status: 'render-error', reason: 'presentation', error: error instanceof Error ? error.message : String(error) };
  }
}
