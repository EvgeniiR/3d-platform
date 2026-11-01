/** Trusted tiny bookkeeping fixture issuer; this is not a section/source importer. */
import { radEq, type Rad } from '../../math/rad';
import { compete, ordinaryRenderPlan, type CompetitionPlan, type CompetitionRequest } from './competition';
import { fixtureAuthority, GOAL, graphRule, R, source, world, semanticRender, gapSteps } from './core.testSupport';
import { createFinitePlanCatalogue, type FiniteCatalogueBinding } from './finitePlanCatalogue';
import { auxiliaryId, factKey, freezeSnapshot } from './identity';
import { createInferenceWorkspace } from './inferenceWorkspace';
import { PILOT_PROOF_CONTEXT } from './policy';
import { finalizePresentation, presentationGaps } from './presentationFinalize';
import { SECTION_TEACHING_WEIGHTS } from './teachingQuality';
import { freezeConstructorCatalogue } from '../planning/constructorCatalogue';
import type { PointRecord, RuleBinding } from './types';

export const costly: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
const cheap: RuleBinding = { kind: 'distance.zero', point: 'D', plane: 'base' };
const unpriced: RuleBinding = { kind: 'incidence.affine', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } };

export function sessionFixture(
  count = 25,
  options: {
    readonly gapsUntilLast?: boolean;
    readonly lastUnpriced?: boolean;
    readonly rejectLastRender?: boolean;
    readonly firstCostly?: boolean;
    readonly nestedMetadata?: boolean;
    readonly supportCounts?: readonly [number, number];
  } = {},
) {
  const base = world();
  const { id: _baseId, ...baseData } = base;
  const midpoint = { kind: 'midpoint' as const, a: 'A', b: 'B' };
  const midpointId = auxiliaryId(midpoint);
  const snapshots = [0, 1].map((i) => {
    const auxiliaries: Record<string, PointRecord> = i ? { [midpointId]: { origin: 'auxiliary', definition: midpoint } } : {};
    const constructors = freezeConstructorCatalogue(base, auxiliaries, []);
    if (!constructors.ok) throw Error(constructors.reason);
    return freezeSnapshot({
      ...baseData,
      ...(options.supportCounts
        ? { sources: Object.fromEntries(Array.from({ length: options.supportCounts[i] }, (_, n) => [`edge-${n}`, base.sources.edge])) }
        : {}),
      points: { ...Object.fromEntries(Object.entries(base.points).map(([id, point]) => [id, { ...point, name: id }])), ...auxiliaries },
      constructors: constructors.catalogue,
    });
  });
  const authority = { ...fixtureAuthority };
  const sourceRule = source();
  if (options.supportCounts)
    sourceRule.check = (snapshot, binding, premises) =>
      binding.kind === 'source.admit' && !premises.length && !!snapshot.sources[binding.source] ? { outputs: [R], introduces: [] } : null;
  const rules = [sourceRule, graphRule(costly, [R], [GOAL], 6), graphRule(cheap, [R], [GOAL], 2), graphRule(unpriced, [R], [GOAL], 98)];
  if (options.nestedMetadata) {
    Object.assign(rules[0], { discovery: { kind: 'fact-shapes', shapes: ['length-sq'] } });
    Object.freeze(rules[0]);
  }
  const renderPolicy = {
    id: 'finite-session-whole',
    split: (block: { applications: readonly { id: string }[] }) => [block.applications.map(({ id }) => id)],
  };
  const bindings: FiniteCatalogueBinding[] = [];
  const plans: CompetitionPlan[] = Array.from({ length: count }, (_, i) => {
    const id = `plan-${String(i).padStart(3, '0')}`,
      snapshot = snapshots[i === count - 1 ? 1 : 0];
    const binding =
      options.lastUnpriced && i === count - 1
        ? unpriced
        : (options.firstCostly && i === 0) || (!options.firstCostly && i === count - 1)
          ? costly
          : cheap;
    const workspace = createInferenceWorkspace(snapshot, PILOT_PROOF_CONTEXT, rules, authority);
    for (let n = 0; n < (options.supportCounts?.[i === count - 1 ? 1 : 0] ?? 1); n++)
      workspace.intern({ kind: 'source.admit', source: options.supportCounts ? `edge-${n}` : 'edge' }, []);
    workspace.intern(binding, [workspace.fact(factKey(R))!]);
    bindings.push({
      id,
      source: {
        id,
        workspace,
        roots: [{ fact: workspace.fact(factKey(GOAL))! }],
        depth: 4,
        graph: 'declared-complete',
        generation: 'complete',
      },
    });
    return {
      id,
      snapshot,
      rules,
      goal: (claim) => factKey(claim) === factKey(GOAL),
      goalPolicy: { id: 'tiny-accept', accept: () => true },
      ...(options.rejectLastRender && i === count - 1
        ? {
            renderPolicy: {
              id: 'tiny-refused',
              split: () => {
                throw Error('Fixture renderer refusal');
              },
            },
          }
        : {}),
    };
  });
  let finalizations = 0;
  const request: CompetitionRequest<Rad> = {
    plans,
    context: PILOT_PROOF_CONTEXT,
    authority,
    registry: rules,
    renderPolicy,
    teaching: { domain: 'distance-point-plane', weights: SECTION_TEACHING_WEIGHTS, incomplete: 'measured-first' },
    readValue: (_plan, claim) => (claim.kind === 'distance-sq' && factKey(claim) === factKey(GOAL) ? claim.value : null),
    equalValues: radEq,
    finalize(plan, proof, current) {
      finalizations++;
      const gapped = options.gapsUntilLast && plan.id !== plans.at(-1)!.id;
      const rendered = semanticRender(
        plan.snapshot,
        proof,
        ordinaryRenderPlan(current),
        () => ({
          title: 'Distance',
          lines: gapped ? ['The data determine the distance.'] : ['d=1'],
          note: 'Independent exact checking and the shared publication contract certify this declared fixture.',
          cues: [{ kind: 'point', at: proof.points.D, color: 'result' }],
          uses: ['A', 'B', 'C', 'D'],
        }),
        { A: 'A', B: 'B', C: 'C', D: 'D' },
      );
      return finalizePresentation({ rendered, solution: { steps: gapSteps(rendered.steps, !!gapped) } }, proof, plan.snapshot);
    },
    gaps: presentationGaps,
  };
  const frame = {
    original: snapshots[0],
    question: { kind: 'distance', point: 'D', plane: 'base' },
    quantity: { kind: 'distance', exponent: 1, scale: 'unitless' },
    generation: 'complete' as const,
    acquisition: { status: 'already-owned' as const },
  };
  const catalogue = () => createFinitePlanCatalogue(request, { id: 'tiny-two-construction-catalogue', frame, bindings });
  const legacy = () =>
    compete({ ...request, finite: { id: 'tiny-legacy', plans: bindings.flatMap((b) => ('source' in b ? [b.source] : [])) } });
  return { request, plans, bindings, rules, snapshots, authority, frame, catalogue, legacy, finalizations: () => finalizations };
}
