/** Independent supporting-volume declarations; every area, height and incidence remains an open goal. */
import { activeCompetitionScope } from '../claim/competitionScope';
import { planeTriple } from '../claim/planes';
import type { ProofContext, ProofSnapshot, RuleRegistry } from '../claim/types';
import { prepareProposedGoalPlans, prepareResumableGoalPlans } from '../planning/goalPlan';
import { proposeTechniques, type ProposedTechnique } from '../planning/techniques/proposals';
import type { TechniqueProposal } from '../planning/techniques/types';

export function prepareSourceVolumePlans(
  source: ProofSnapshot,
  point: string,
  plane: string,
  context: ProofContext,
  rules: RuleRegistry,
  materialize: (proposal: TechniqueProposal) => ProofSnapshot | null,
  reserved = 0,
  workLimit = 4096,
) {
  const target = planeTriple(source, plane);
  if (!target || new Set([point, ...target]).size !== 4) return { plans: [], generation: [] };
  const tetra = [point, ...target] as const;
  const transform = (entry: ProposedTechnique): ProposedTechnique => {
    const root = { kind: 'distance-sq' as const, point, plane };
    return {
      ...entry,
      id: `point-plane.source-base-height#${entry.id}`,
      argument: 'volume' as const,
      proposal: {
        ...entry.proposal,
        root,
        metricFrame: [...new Set([...(entry.proposal.metricFrame ?? []), point, ...target])],
        rows: [
          {
            target: root,
            obligation: {
              binding: { kind: 'distance.from-volume' as const, point, plane, base: target },
              premises: [
                { kind: 'tetra-volume-sq' as const, tetra },
                { kind: 'triangle-area-sq' as const, triangle: target },
                ...target.map((p) => ({ kind: 'in-plane' as const, point: p, plane })),
              ],
              conditions: [],
            },
          },
          ...entry.proposal.rows,
        ],
      },
    };
  };
  if (activeCompetitionScope()?.generation)
    return prepareResumableGoalPlans(
      { kind: 'tetra-volume', tetra },
      source,
      context,
      rules,
      materialize,
      {
        publisher: { id: 'ordinary-point-plane', goalPolicy: 'point-plane-method', presentation: 'distance', requiredChapters: [] },
        constructors: { auxiliaries: 3, depth: 3, enumeration: 64 },
        expansionDepth: 6,
      },
      'distance',
      undefined,
      [{ ...context, method: 'synthetic' }],
      { id: 'point-plane-source-volume', descriptorId: (id) => `point-plane.source-base-height#${id}`, proposal: transform },
    );
  // A volume technique reads a supporting source height independently of the requested distance.
  const proposed = proposeTechniques({ kind: 'tetra-volume', tetra }, source, { ...context, method: 'synthetic' }, undefined, workLimit);
  return prepareProposedGoalPlans(
    {
      ...proposed,
      proposals: proposed.proposals.map(transform),
    },
    source,
    context,
    rules,
    materialize,
    {
      publisher: { id: 'ordinary-point-plane', goalPolicy: 'point-plane-method', presentation: 'distance', requiredChapters: [] },
      constructors: { auxiliaries: 3, depth: 3, enumeration: 64 },
      expansionDepth: 6,
    },
    'distance',
    reserved,
  );
}
