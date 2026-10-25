/** Technique planning: roles from the structural index, each justified in a forked spine, bounded and deterministic. */
import { compare } from '../../claim/identity';
import type { ProofContext, ProofSnapshot, RuleRegistry } from '../../claim/types';
import type { GenerationStage } from '../generationAccounting';
import { MetricSpine } from '../metricDemands';
import { structuralIndex } from '../structure';
import { registeredTechniques } from './registry';
import { TECHNIQUE_LIMITS, techniqueRoleKey, type Technique, type TechniqueGoal, type TechniqueLimits, type TechniquePlan } from './types';

export interface TechniquePlanning {
  readonly plans: readonly TechniquePlan[];
  /** Absent when no registered technique serves the goal, so an unserved family reports exactly what it did before. */
  readonly stage: GenerationStage | null;
  /** The stage as a list, for appending to a family's generation stages. */
  readonly stages: readonly GenerationStage[];
}
export { techniqueRoleKey };
export const NO_TECHNIQUES: TechniquePlanning = Object.freeze({ plans: [], stage: null, stages: [] });

/** The id of the plan a technique role yields. */
export const techniquePlanId = (technique: string, roleKey: string): string => `technique.${technique}#${roleKey}`;

function offered(technique: Technique, goal: TechniqueGoal, context: ProofContext): boolean {
  if (!technique.goals.includes(goal.kind) || (technique.argument === 'volume') !== (context.method === 'volume')) return false;
  const chapters = context.curriculum?.chapters;
  return !chapters || (technique.requiredChapters ?? []).every((chapter) => chapters.includes(chapter));
}

/**
 * Every registered technique serving the goal: at most `rolesExamined` roles each, a role per forked spine, the
 * `plansPerTechnique` cheapest (demands, then role key) and `plans` in all. A plan whose rules the family registry lacks is
 * counted as unsupported, like an unsupported goal construction. No registered technique serves the goal: no plan, no stage.
 */
export function planTechniques(
  goal: TechniqueGoal,
  base: ProofSnapshot,
  context: ProofContext,
  registry: RuleRegistry,
  limits: TechniqueLimits = TECHNIQUE_LIMITS,
): TechniquePlanning {
  const serving = registeredTechniques().filter((technique) => offered(technique, goal, context));
  if (!serving.length) return NO_TECHNIQUES;
  const index = structuralIndex(base),
    available = new Set(registry.map((rule) => rule.id)),
    root = new MetricSpine(base, false, true, available),
    reasons: Record<string, number> = {};
  const note = (reason: string) => (reasons[reason] = (reasons[reason] ?? 0) + 1);
  let examined = 0,
    capHit = false;
  const kept: TechniquePlan[] = [];
  for (const technique of serving) {
    const built: { readonly plan: TechniquePlan; readonly cost: number; readonly key: string }[] = [];
    let read = 0;
    for (const role of technique.roles(goal, index)) {
      if (read >= limits.rolesExamined) {
        capHit = true;
        break;
      }
      read += 1;
      examined += 1;
      const allowance = technique.auxiliaryAllowance ?? limits.constructions;
      if (role.constructions > allowance) {
        note('constructions');
        continue;
      }
      const spine = root.fork();
      if (!technique.build(goal, role, spine)) {
        note('not-derivable');
        continue;
      }
      const recipe = spine.finish(techniquePlanId(technique.id, role.key));
      if (!recipe) {
        note('not-derivable');
        continue;
      }
      if (Object.keys(recipe.auxiliaries).length > allowance) note('constructions');
      else if (!recipe.ruleIds.every((id) => available.has(id))) note('unsupported');
      else
        built.push({
          plan: {
            ...recipe,
            argument: technique.argument,
            technique: technique.id,
            ...(technique.auxiliaryAllowance && Object.keys(recipe.auxiliaries).length > limits.constructions
              ? { auxiliaryAllowance: technique.auxiliaryAllowance }
              : {}),
            ...(technique.proposalAllowance ? { proposalAllowance: technique.proposalAllowance } : {}),
          },
          cost: spine.demands.length,
          key: role.key,
        });
    }
    built.sort((a, b) => a.cost - b.cost || compare(a.key, b.key));
    if (built.length > limits.plansPerTechnique) capHit = true;
    kept.push(...built.slice(0, limits.plansPerTechnique).map((entry) => entry.plan));
  }
  const ids = new Set(kept.map((plan) => plan.id));
  if (ids.size !== kept.length) throw new Error('Technique roles must have distinct keys');
  if (kept.length > limits.plans) capHit = true;
  const plans = kept.slice(0, limits.plans);
  const stage: GenerationStage = {
    id: 'techniques',
    examined,
    generated: plans.length,
    capHit,
    limits: { ...limits },
    ...(Object.keys(reasons).length ? { reasons: Object.fromEntries(Object.entries(reasons).sort(([a], [b]) => compare(a, b))) } : {}),
  };
  return { plans, stage, stages: [stage] };
}
