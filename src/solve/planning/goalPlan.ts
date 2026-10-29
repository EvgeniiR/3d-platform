import { activeCompetitionScope } from '../claim/competitionScope';
import { stableKey } from '../claim/identity';
import { createWorldGrounding, type GroundingWorld } from './worldGeneration';
import type { GenerationEvent } from './generationSession';
import { disabledRecipe } from './techniques/legacy';
/** Family-owned identity and publication policy for an open plan, independent of recipe syntax. */
import type { ProofSnapshot } from '../claim/types';
import type { DistanceRecipe, PreparedDistancePlan } from './distanceTypes';
import type { FiniteGoalGraph } from './goalGraph';
import { goalGraphInitialReadiness } from './goalGraph';
export interface GoalPlanDescriptor {
  /** No declared target path yet; full checker cooutputs may still make this world useful. */
  readonly deferInitialSearch?: true;
  readonly id: string;
  readonly argument: 'geometry' | 'volume';
  readonly renderPolicy: string;
  readonly auxiliaryAllowance?: 4;
  readonly proposalAllowance?: number;
}
export interface PreparedGoalDistancePlan {
  readonly plan: GoalPlanDescriptor;
  readonly snapshot: ProofSnapshot;
  readonly goalGraph: FiniteGoalGraph;
  readonly recipe?: never;
}
export type DistancePlan = PreparedGoalDistancePlan | (PreparedDistancePlan & { readonly plan?: never });
export function distancePlanDescriptor(
  entry: { readonly plan?: GoalPlanDescriptor; readonly recipe?: DistanceRecipe },
  renderPolicy: string,
): GoalPlanDescriptor {
  if (entry.plan) return entry.plan;
  if (!entry.recipe) throw Error('Missing family plan descriptor');
  const { id, argument, auxiliaryAllowance, proposalAllowance } = entry.recipe;
  return {
    id,
    argument,
    renderPolicy,
    ...(auxiliaryAllowance ? { auxiliaryAllowance } : {}),
    ...(proposalAllowance ? { proposalAllowance } : {}),
  };
}

import type { ProofContext, RuleRegistry } from '../claim/types';
import type { TechniqueGoal, TechniqueProposal } from './techniques/types';
import { registeredTechniques } from './techniques/registry';
import { TECHNIQUE_LIMITS } from './techniques/types';
import {
  enumerateTechniqueProposals,
  proposeTechniques,
  techniqueProposalWorlds,
  techniqueWorldKey,
  type ProposedTechnique,
} from './techniques/proposals';
import {
  compileTechniqueProposal,
  createTechniqueProposalJob,
  TechniqueConstructionRefusal,
  type TechniqueCompilationPolicy,
} from './techniques/compileProposal';
/** The caller owns source materialization and all publication/constructor policy. */
export function prepareGoalPlans(
  goal: TechniqueGoal,
  source: ProofSnapshot,
  context: ProofContext,
  registry: RuleRegistry,
  materialize: (proposal: TechniqueProposal) => ProofSnapshot | null,
  policy: TechniqueCompilationPolicy,
  renderPolicy: string,
  reserved = 0,
  catalogue?: readonly import('./techniques/types').GoalTechnique[],
) {
  if (activeCompetitionScope()?.generation)
    return prepareResumableGoalPlans(goal, source, context, registry, materialize, policy, renderPolicy, catalogue);
  const proposed = proposeTechniques(
    goal,
    source,
    context,
    { ...TECHNIQUE_LIMITS, plans: Math.max(0, TECHNIQUE_LIMITS.plans - reserved) },
    undefined,
    catalogue,
  );
  return prepareProposedGoalPlans(proposed, source, context, registry, materialize, policy, renderPolicy, reserved);
}

/** Family composition supplies open declarations; admission and compilation retain the shared limits. */
export function prepareProposedGoalPlans(
  proposed: ReturnType<typeof proposeTechniques>,
  source: ProofSnapshot,
  context: ProofContext,
  registry: RuleRegistry,
  materialize: (proposal: TechniqueProposal) => ProofSnapshot | null,
  policy: TechniqueCompilationPolicy,
  renderPolicy: string,
  reserved = 0,
) {
  const worlds = techniqueProposalWorlds(
      proposed.proposals,
      TECHNIQUE_LIMITS.plansPerTechnique,
      Math.max(0, TECHNIQUE_LIMITS.plans - reserved),
    ),
    generation = [proposed.stage, proposed.workStage, worlds.stage];
  const plans: PreparedGoalDistancePlan[] = [];
  let omitted = 0,
    unadmitted = 0;
  for (const entry of worlds.worlds) {
    if (disabledRecipe(entry.id)) continue;
    const requestedAllowance = entry.auxiliaryAllowance === 4 && Object.keys(entry.proposal.auxiliaries).length > 3 ? 4 : 3;
    const allowance = Math.min(requestedAllowance, policy.constructors.auxiliaries);
    if (Object.keys(entry.proposal.auxiliaries).length > allowance) {
      omitted++;
      continue;
    }
    const snapshot = materialize(entry.proposal);
    if (!snapshot) {
      unadmitted++;
      continue;
    }
    let compiled;
    try {
      compiled = compileTechniqueProposal(snapshot, context, entry.proposal, registry, source, {
        ...policy,
        constructors: { ...policy.constructors, auxiliaries: allowance },
      });
    } catch (error) {
      if (error instanceof TechniqueConstructionRefusal) {
        unadmitted++;
        generation.push({
          id: 'technique-constructor-admission',
          examined: error.refusal.examined,
          generated: 0,
          capHit: ['auxiliaries', 'depth', 'enumeration'].includes(error.refusal.reason),
          limits: { ...policy.constructors, auxiliaries: allowance },
          reasons: { [error.refusal.reason]: 1 },
        });
        continue;
      }
      throw error;
    }
    generation.push(...compiled.generation);
    const readiness = goalGraphInitialReadiness(compiled.goalGraph);
    generation.push({
      id: 'technique-target-readiness',
      examined: readiness.examined,
      generated: readiness.deferred ? 0 : 1,
      capHit: readiness.capHit,
      limits: { work: compiled.goalGraph.limits.work },
    });
    plans.push({
      snapshot: compiled.snapshot,
      goalGraph: compiled.goalGraph,
      plan: {
        ...(readiness.deferred ? { deferInitialSearch: true as const } : {}),
        id: entry.id,
        argument: entry.argument,
        renderPolicy,
        ...(allowance === 4 ? { auxiliaryAllowance: 4 as const } : {}),
        ...(entry.proposalAllowance ? { proposalAllowance: entry.proposalAllowance } : {}),
      },
    });
  }
  generation.push({
    id: 'technique-family-constructors',
    examined: worlds.worlds.length,
    generated: plans.length,
    capHit: omitted > 0,
    limits: { auxiliaries: policy.constructors.auxiliaries },
    reasons: { 'auxiliary-limit': omitted, 'unadmitted-world': unadmitted },
  });
  return { plans, generation };
}

/** Full existing structural role readers feed the same admitted construction worlds and metric compiler. */
export function prepareResumableGoalPlans(
  goal: TechniqueGoal,
  source: ProofSnapshot,
  context: ProofContext,
  registry: RuleRegistry,
  materialize: (proposal: TechniqueProposal) => ProofSnapshot | null,
  policy: TechniqueCompilationPolicy,
  renderPolicy: string,
  catalogue?: readonly import('./techniques/types').GoalTechnique[],
  enumerationContexts: readonly ProofContext[] = [context],
  transform?: {
    readonly id: string;
    readonly descriptorId?: (id: string) => string;
    readonly proposal: (entry: ProposedTechnique) => ProposedTechnique;
  },
) {
  const session = activeCompetitionScope()?.generation;
  if (!session) throw Error('Resumable plan generation requires a request session');
  const target = activeCompetitionScope()?.reconstructionTarget;
  if (target)
    return prepareRequestedGoalPlan(
      goal,
      source,
      context,
      registry,
      materialize,
      policy,
      renderPolicy,
      catalogue,
      enumerationContexts,
      target,
      transform,
    );
  const progress = session.advance(
    'open-distance-schemes',
    stableKey([source, context, goal, policy, renderPolicy, catalogue?.map((entry) => entry.id), enumerationContexts, transform?.id]),
    function* (): Generator<GenerationEvent<PreparedGoalDistancePlan>, void> {
      const descriptorsOf = (worlds: readonly ProposedTechnique[]): GroundingWorld<PreparedGoalDistancePlan>[] =>
        worlds.map((entry) => ({
          id: entry.id,
          open() {
            if (disabledRecipe(entry.id)) return undefined;
            const requested = entry.auxiliaryAllowance === 4 && Object.keys(entry.proposal.auxiliaries).length > 3 ? 4 : 3;
            const allowance = Math.min(requested, policy.constructors.auxiliaries);
            if (Object.keys(entry.proposal.auxiliaries).length > allowance) return undefined;
            const snapshot = materialize(entry.proposal);
            if (!snapshot) return undefined;
            let compiled;
            try {
              compiled = createTechniqueProposalJob(snapshot, context, entry.proposal, registry, source, {
                ...policy,
                constructors: { ...policy.constructors, auxiliaries: allowance },
              });
            } catch (error) {
              if (!(error instanceof TechniqueConstructionRefusal)) throw error;
              if (error.refusal.reason === 'enumeration') return { work: error.refusal.examined, pause: 'constructor-enumeration' };
              return undefined;
            }
            const metadata = [
              compiled.constructionGeneration,
              compiled.definitionGeneration,
              compiled.prerequisiteGeneration,
              compiled.sourceDomainGeneration,
              compiled.sourceCatalogueGeneration,
            ].filter((stage) => !!stage);
            const pause = metadata.some((stage) => stage!.capHit && stage!.id !== 'metric-definition-domain')
              ? 'source-catalogue-residency'
              : undefined;
            return {
              job: compiled.job,
              work: metadata.reduce((sum, stage) => sum + stage!.examined, 0),
              ...(pause ? { pause } : {}),
              finish(completed) {
                return {
                  snapshot: compiled.snapshot,
                  goalGraph: completed.graph,
                  plan: {
                    id: entry.id,
                    argument: entry.argument,
                    renderPolicy,
                    ...(allowance === 4 ? { auxiliaryAllowance: 4 as const } : {}),
                    ...(entry.proposalAllowance ? { proposalAllowance: entry.proposalAllowance } : {}),
                  },
                };
              },
            };
          },
        }));

      const proposals: ProposedTechnique[] = [];
      const byTechnique = new Map<string, ProposedTechnique[]>();
      let bytes = 0,
        rows = 0;
      const constructionWorlds = new Set<string>();
      const declared = catalogue ?? registeredTechniques();
      const remainingReaders = new Map<string, number>();
      for (const enumerationContext of enumerationContexts)
        for (const technique of declared)
          if (
            technique.goals.includes(goal.kind) &&
            (technique.argument === 'volume') === (enumerationContext.method === 'volume') &&
            (!enumerationContext.curriculum ||
              (technique.requiredChapters ?? []).every((chapter) => enumerationContext.curriculum!.chapters.includes(chapter)))
          )
            remainingReaders.set(technique.id, (remainingReaders.get(technique.id) ?? 0) + 1);
      const readers = enumerationContexts.map((enumerationContext) =>
        enumerateTechniqueProposals(goal, source, enumerationContext, declared),
      );
      const done = readers.map(() => false);
      const grounding = createWorldGrounding<PreparedGoalDistancePlan>(() => activeCompetitionScope()?.reconstructionTarget);
      while (done.some((value) => !value))
        for (const [at, reader] of readers.entries()) {
          if (done[at]) continue;
          const next = reader.next();
          if (next.done) {
            done[at] = true;
            continue;
          }
          const event = next.value;
          if (event.kind === 'technique-complete') {
            const remaining = (remainingReaders.get(event.technique) ?? 1) - 1;
            remainingReaders.set(event.technique, remaining);
            if (!remaining) {
              // A construction world belongs to one technique. Closing that reader seals all its row alternatives.
              const worlds = techniqueProposalWorlds(byTechnique.get(event.technique) ?? [], undefined, undefined, true);
              grounding.append(descriptorsOf(worlds.worlds));
              byTechnique.delete(event.technique);
            }
          } else if (event.kind === 'plan') {
            const proposal = transform?.proposal(event.plan) ?? event.plan;
            bytes += 2 * stableKey(proposal).length;
            rows += proposal.proposal.rows.length;
            constructionWorlds.add(techniqueWorldKey(proposal));
            if (bytes > 8 * 1024 * 1024 || rows > 32768 || proposals.length >= 4096 || constructionWorlds.size > 256) {
              yield { kind: 'resource-pause', reason: 'technique-declaration-bytes' };
              return;
            }
            // The retained declaration ledger bounds producer-owned rows as well as compiler frontiers.
            proposals.push(proposal);
            const entries = byTechnique.get(event.plan.technique) ?? [];
            entries.push(proposal);
            byTechnique.set(event.plan.technique, entries);
          } else {
            yield event;
            if (event.kind === 'resource-pause') return;
          }
          yield* grounding.turn();
          if (grounding.resourcePause) return;
        }
      yield* grounding.finish();
    },
  );
  return {
    plans: progress.plans,
    generation: [
      {
        id: 'technique-generation-session',
        examined: progress.work,
        generated: progress.plans.length,
        capHit: !!progress.resourcePause,
        limits: {},
        reasons: { ...(progress.pending ? { pending: 1 } : {}), ...(progress.resourcePause ? { [progress.resourcePause]: 1 } : {}) },
      },
    ],
  };
}

/** Reconstruct one open declaration from source role membership; discovery rows confer no replay authority. */
function prepareRequestedGoalPlan(
  goal: TechniqueGoal,
  source: ProofSnapshot,
  context: ProofContext,
  registry: RuleRegistry,
  materialize: (proposal: TechniqueProposal) => ProofSnapshot | null,
  policy: TechniqueCompilationPolicy,
  renderPolicy: string,
  catalogue: readonly import('./techniques/types').GoalTechnique[] | undefined,
  enumerationContexts: readonly ProofContext[],
  target: string,
  transform?: {
    readonly id: string;
    readonly descriptorId?: (id: string) => string;
    readonly proposal: (entry: ProposedTechnique) => ProposedTechnique;
  },
) {
  const session = activeCompetitionScope()!.generation!;
  const descriptorId = transform?.descriptorId ?? ((id: string) => id);
  const declared = (catalogue ?? registeredTechniques()).filter((technique) =>
    target.startsWith(descriptorId(`technique.${technique.id}#`)),
  );
  if (!declared.length) return { plans: [] as PreparedGoalDistancePlan[], generation: [] };
  const progress = session.advance(
    'open-distance-reconstruction',
    stableKey([source, context, goal, policy, renderPolicy, target, transform?.id]),
    function* (): Generator<GenerationEvent<PreparedGoalDistancePlan>, void> {
      for (const enumerationContext of enumerationContexts)
        for (const event of enumerateTechniqueProposals(goal, source, enumerationContext, declared, (id) => descriptorId(id) === target)) {
          if (event.kind === 'technique-complete') continue;
          if (event.kind !== 'plan') {
            yield event;
            if (event.kind === 'resource-pause') return;
            continue;
          }
          const entry = transform?.proposal(event.plan) ?? event.plan;
          if (entry.id !== target) throw Error('Reconstructed declaration identity mismatch');
          const requested = entry.auxiliaryAllowance === 4 && Object.keys(entry.proposal.auxiliaries).length > 3 ? 4 : 3;
          const allowance = Math.min(requested, policy.constructors.auxiliaries);
          if (Object.keys(entry.proposal.auxiliaries).length > allowance) return;
          const snapshot = materialize(entry.proposal);
          if (!snapshot) return;
          let compiled;
          try {
            compiled = compileTechniqueProposal(snapshot, context, entry.proposal, registry, source, {
              ...policy,
              constructors: { ...policy.constructors, auxiliaries: allowance },
            });
          } catch (error) {
            if (!(error instanceof TechniqueConstructionRefusal)) throw error;
            if (error.refusal.reason === 'enumeration') yield { kind: 'resource-pause', reason: 'constructor-enumeration' };
            return;
          }
          yield {
            kind: 'work',
            used: Math.max(
              1,
              compiled.generation.reduce((sum, stage) => sum + stage.examined, 0),
            ),
          };
          yield {
            kind: 'plan',
            plan: {
              snapshot: compiled.snapshot,
              goalGraph: compiled.goalGraph,
              plan: {
                id: entry.id,
                argument: entry.argument,
                renderPolicy,
                ...(allowance === 4 ? { auxiliaryAllowance: 4 as const } : {}),
                ...(entry.proposalAllowance ? { proposalAllowance: entry.proposalAllowance } : {}),
              },
            },
          };
          return;
        }
    },
  );
  return {
    plans: progress.plans,
    generation: [
      {
        id: 'technique-reconstruction',
        examined: progress.work,
        generated: progress.plans.length,
        capHit: !!progress.resourcePause,
        limits: {},
        reasons: { ...(progress.pending ? { pending: 1 } : {}), ...(progress.resourcePause ? { [progress.resourcePause]: 1 } : {}) },
      },
    ],
  };
}
