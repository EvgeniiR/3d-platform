/** Bounded declaration of open technique schemes. No theorem premise is discharged here. */
import { immutable, stableKey, compare } from '../../claim/identity';
import { factShape } from '../../claim/factShape';
import type { ProofContext, ProofSnapshot } from '../../claim/types';
import type { GenerationStage } from '../generationAccounting';
import { structuralIndex } from '../structure';
import type { GenerationEvent } from '../generationSession';
import { registeredTechniques } from './registry';
import { TECHNIQUE_LIMITS, type TechniqueGoal, type TechniqueLimits, type TechniqueProposal, type GoalTechnique } from './types';

export interface ProposedTechnique {
  readonly id: string;
  readonly technique: string;
  readonly argument: 'geometry' | 'volume';
  readonly proposal: TechniqueProposal;
  readonly auxiliaryAllowance?: 4;
  readonly proposalAllowance?: number;
}
export const TECHNIQUE_PROPOSAL_WORK = 4096;
export function proposeTechniques(
  goal: TechniqueGoal,
  snapshot: ProofSnapshot,
  context: ProofContext,
  limits: TechniqueLimits = TECHNIQUE_LIMITS,
  workLimit = TECHNIQUE_PROPOSAL_WORK,
  catalogue: readonly GoalTechnique[] = registeredTechniques(),
) {
  if (
    Object.entries(TECHNIQUE_LIMITS).some(([key, maximum]) => {
      const value = limits[key as keyof TechniqueLimits];
      return !Number.isSafeInteger(value) || value < 0 || value > maximum;
    })
  )
    throw Error('Invalid technique declaration limit');
  if (!Number.isSafeInteger(workLimit) || workLimit < 0 || workLimit > TECHNIQUE_PROPOSAL_WORK)
    throw Error('Invalid technique proposal work limit');
  let inspected = 0,
    workCapHit = false;
  const work = { spend: () => (inspected < workLimit ? (++inspected, true) : ((workCapHit = true), false)) };
  const proposals: ProposedTechnique[] = [];
  let examined = 0,
    capHit = false,
    constructionRejected = 0;
  const index = structuralIndex(snapshot);
  const selected = [...catalogue].sort((a, b) => compare(a.id, b.id));
  if (new Set(selected.map((entry) => entry.id)).size !== selected.length) throw Error('Duplicate open scheme identity');
  const readers = selected
    .filter(
      (technique) =>
        technique.goals.includes(goal.kind) &&
        (technique.argument === 'volume') === (context.method === 'volume') &&
        (!context.curriculum || (technique.requiredChapters ?? []).every((chapter) => context.curriculum!.chapters.includes(chapter))),
    )
    .map((technique) => ({ technique, iterator: technique.roles(goal, index, work)[Symbol.iterator](), read: 0, done: false }));
  // One role per technique per turn: an early technique's formula siblings cannot exhaust the command before later techniques.
  while (readers.some((reader) => !reader.done) && !workCapHit) {
    for (const reader of readers) {
      if (reader.done || workCapHit) continue;
      const next = reader.iterator.next();
      if (next.done) {
        reader.done = true;
        continue;
      }
      if (reader.read++ >= limits.rolesExamined) {
        capHit = true;
        reader.done = true;
        continue;
      }
      const { technique } = reader,
        role = next.value;
      examined++;
      if (role.constructions > (technique.auxiliaryAllowance ?? limits.constructions)) {
        constructionRejected++;
        continue;
      }
      if (!work.spend()) break;
      const proposal = technique.propose(goal, role, index, work);
      if (!proposal) continue;
      if (Object.keys(proposal.auxiliaries).length > (technique.auxiliaryAllowance ?? limits.constructions)) {
        constructionRejected++;
        continue;
      }
      proposals.push({
        id: `technique.${technique.id}#${role.key}`,
        technique: technique.id,
        argument: technique.argument,
        proposal,
        ...(technique.auxiliaryAllowance ? { auxiliaryAllowance: technique.auxiliaryAllowance } : {}),
        ...(technique.proposalAllowance ? { proposalAllowance: technique.proposalAllowance } : {}),
      });
    }
  }
  // Roles are bounded declarations, never ranked by the size or apparent viability of a partial proof.
  const stage: GenerationStage = {
    id: 'technique-proposals',
    examined,
    generated: proposals.length,
    capHit,
    limits: { rolesExamined: limits.rolesExamined, constructions: limits.constructions },
    ...(constructionRejected ? { reasons: { constructions: constructionRejected } } : {}),
  };
  return immutable({
    proposals,
    stage,
    workStage: {
      id: 'technique-proposal-work',
      examined: inspected,
      generated: proposals.reduce((count, entry) => count + entry.proposal.rows.length, 0),
      capHit: workCapHit,
      limits: { work: workLimit },
    } satisfies GenerationStage,
  });
}

/** Full existing role language, resumed between atomic structural roles instead of truncating the reader. */
export type TechniqueEnumerationEvent =
  GenerationEvent<ProposedTechnique> | { readonly kind: 'technique-complete'; readonly technique: string };
export function* enumerateTechniqueProposals(
  goal: TechniqueGoal,
  snapshot: ProofSnapshot,
  context: ProofContext,
  catalogue: readonly GoalTechnique[] = registeredTechniques(),
  requested?: (id: string) => boolean,
): Generator<TechniqueEnumerationEvent, void> {
  const index = structuralIndex(snapshot);
  const selected = [...catalogue].sort((a, b) => compare(a.id, b.id));
  if (new Set(selected.map((technique) => technique.id)).size !== selected.length) throw Error('Duplicate open scheme identity');
  const readers = selected
    .filter(
      (technique) =>
        technique.goals.includes(goal.kind) &&
        (technique.argument === 'volume') === (context.method === 'volume') &&
        (!context.curriculum || (technique.requiredChapters ?? []).every((chapter) => context.curriculum!.chapters.includes(chapter))),
    )
    .map((technique) => {
      let inspections = 0;
      return {
        technique,
        iterator: technique.roles(goal, index, { spend: () => (++inspections, true) })[Symbol.iterator](),
        done: false,
        debit() {
          const used = inspections;
          inspections = 0;
          return Math.max(1, used);
        },
      };
    });
  while (readers.some((reader) => !reader.done))
    for (const reader of readers) {
      if (reader.done) continue;
      const next = reader.iterator.next();
      yield { kind: 'work', used: reader.debit() };
      if (next.done) {
        reader.done = true;
        yield { kind: 'technique-complete', technique: reader.technique.id };
        continue;
      }
      const { technique } = reader,
        role = next.value;
      if (requested && !requested(`technique.${technique.id}#${role.key}`)) continue;
      if (role.constructions > (technique.auxiliaryAllowance ?? TECHNIQUE_LIMITS.constructions)) continue;
      let work = 0,
        bytes = 0,
        paused = false;
      const retained: TechniqueProposal['rows'][number][] = [];
      let pending: TechniqueProposal['rows'][number] | undefined;
      const proposal = technique.propose(goal, role, index, {
        spend: () => {
          work++;
          return !paused;
        },
        retain(row) {
          work++;
          const size = 2 * stableKey(row).length;
          if (paused || retained.length >= 4096 || bytes + size > 4 * 1024 * 1024) {
            pending = row;
            paused = true;
            return false;
          }
          retained.push(row);
          bytes += size;
          return true;
        },
      });
      yield { kind: 'work', used: Math.max(1, work) };
      if (paused) {
        yield { kind: 'resource-pause', reason: 'technique-role-rows' };
        // Both retained rows and the pending row stay in this suspended role frame.
        if (retained.length || pending) return;
      }
      if (!proposal || Object.keys(proposal.auxiliaries).length > (technique.auxiliaryAllowance ?? TECHNIQUE_LIMITS.constructions))
        continue;
      yield {
        kind: 'plan',
        plan: {
          id: `technique.${technique.id}#${role.key}`,
          technique: technique.id,
          argument: technique.argument,
          proposal,
          ...(technique.auxiliaryAllowance ? { auxiliaryAllowance: technique.auxiliaryAllowance } : {}),
          ...(technique.proposalAllowance ? { proposalAllowance: technique.proposalAllowance } : {}),
        },
      };
      if (requested) return;
    }
}

/** Identical construction worlds share one open grammar; role alternatives remain distinct rows, not local winners. */
export function techniqueProposalWorlds(
  proposals: readonly ProposedTechnique[],
  limit = TECHNIQUE_LIMITS.plansPerTechnique,
  planLimit = TECHNIQUE_LIMITS.plans,
  complete = false,
) {
  if (
    ![limit, planLimit].every((value) => Number.isSafeInteger(value) && value >= 0) ||
    (!complete && limit > TECHNIQUE_LIMITS.plansPerTechnique) ||
    (!complete && planLimit > TECHNIQUE_LIMITS.plans)
  )
    throw Error('Invalid technique construction-world limit');
  const worlds = new Map<string, ProposedTechnique>();
  for (const entry of proposals) {
    const key = techniqueWorldKey(entry);
    const previous = worlds.get(key);
    worlds.set(
      key,
      previous
        ? {
            ...previous,
            proposal: {
              ...previous.proposal,
              normalGoals: [...(previous.proposal.normalGoals ?? []), ...(entry.proposal.normalGoals ?? [])],
              formulaTargets: [...(previous.proposal.formulaTargets ?? []), ...(entry.proposal.formulaTargets ?? [])],
              declaredTargets: [...(previous.proposal.declaredTargets ?? []), ...(entry.proposal.declaredTargets ?? [])],
              metricFrame: [...(previous.proposal.metricFrame ?? []), ...(entry.proposal.metricFrame ?? [])],
              ...(previous.proposal.exactMetricFrame && entry.proposal.exactMetricFrame
                ? { exactMetricFrame: true as const }
                : { exactMetricFrame: undefined }),
              rows: [...previous.proposal.rows, ...entry.proposal.rows],
            },
          }
        : entry,
    );
  }
  const families = new Map<string, ProposedTechnique[]>();
  for (const world of worlds.values()) {
    const family = families.get(world.technique) ?? [];
    family.push(world);
    families.set(world.technique, family);
  }
  if (complete) {
    limit = Math.max(0, ...[...families.values()].map((family) => family.length));
    planLimit = worlds.size;
  }
  const kept: ProposedTechnique[] = [];
  for (let turn = 0; turn < limit && kept.length < planLimit; turn++)
    for (const family of families.values()) {
      if (kept.length >= planLimit) break;
      if (family[turn]) kept.push(family[turn]);
    }
  return {
    worlds: kept,
    stage: {
      id: 'technique-worlds',
      examined: worlds.size,
      generated: kept.length,
      capHit: kept.length < worlds.size,
      limits: { worldsPerTechnique: limit, plans: planLimit },
    } satisfies GenerationStage,
  };
}

/** Construction identity excludes alternative theorem rows, which share one compiled world. */
export function techniqueWorldKey(entry: ProposedTechnique): string {
  return stableKey([
    entry.technique,
    entry.argument,
    entry.proposal.root,
    entry.proposal.auxiliaries,
    entry.proposal.planes,
    (entry.proposal.declaredTargets ?? []).map(factShape).sort(compare),
  ]);
}
