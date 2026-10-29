/** Atomic lowering of freshly checked concrete fragments into ordinary inference supports. */
import {
  createCheckedFragmentScope,
  compatibleFragmentSnapshot,
  continuationInventoryLimits,
  fragmentDemands,
  type CheckedFragmentData,
  type FragmentRebinding,
  type CheckedFragmentScopeInput,
  type CheckedFragmentView,
} from './checkedFragments';
import { factKey, immutable, stableKey } from './identity';
import { createInferenceWorkspace, isOwnedInferenceWorkspace, type InferenceWorkspace } from './inferenceWorkspace';
import type { InferenceSupportRef } from './inferenceExtraction';
import type { ClaimPattern, ProofSnapshot, SearchLimits, SourceAuthority, RuleRegistry } from './types';
import { searchLimits, type AcyclicProgramReplayStats } from './replay';

declare const continuationBrand: unique symbol;
export interface PreparedCheckedContinuation {
  readonly [continuationBrand]: true;
}
export type PreparedCheckedContinuationResult =
  | {
      readonly ok: true;
      readonly continuation: PreparedCheckedContinuation;
      readonly snapshot: ProofSnapshot;
      readonly data: CheckedFragmentData;
      readonly demands: readonly ClaimPattern[];
      readonly rebindings: readonly FragmentRebinding[];
      readonly stats: AcyclicProgramReplayStats;
    }
  | { readonly ok: false; readonly error: string; readonly kind: 'invalid' | 'inconclusive'; readonly stats: AcyclicProgramReplayStats };
const preparedContinuations = new WeakMap<
  PreparedCheckedContinuation,
  {
    readonly input: CheckedFragmentScopeInput;
    readonly validate: SourceAuthority['validate'];
    readonly goalCorner: SourceAuthority['goalCorner'];
    readonly registry: RuleRegistry;
    readonly view: CheckedFragmentView;
    readonly result: Extract<PreparedCheckedContinuationResult, { ok: true }>;
  }
>();

/** Checks immutable theorem data before a family enrolls its effective construction snapshot. No workspace is retained. */
export function prepareCheckedContinuation(
  input: CheckedFragmentScopeInput,
  data: readonly CheckedFragmentData[],
): PreparedCheckedContinuationResult {
  const scope = createCheckedFragmentScope({ ...input, limits: continuationInventoryLimits(searchLimits(input.limits)) }),
    checked = scope.checkMany(data);
  if (!checked.ok) return checked;
  const view = scope.inspect(checked.fragment),
    continuation = Object.freeze({}) as PreparedCheckedContinuation;
  const result = Object.freeze({
    ok: true as const,
    continuation,
    snapshot: view.snapshot,
    data: scope.transfer(checked.fragment),
    demands: fragmentDemands(view),
    rebindings: checked.rebindings,
    stats: checked.stats,
  });
  preparedContinuations.set(continuation, {
    input: { ...input, limits: searchLimits(input.limits) },
    validate: input.authority.validate,
    goalCorner: input.authority.goalCorner,
    registry: Object.freeze(input.rules.map((rule) => Object.freeze({ ...rule }))),
    view,
    result,
  });
  return result;
}

export type CheckedFragmentWorkspaceResult =
  | {
      readonly ok: true;
      readonly snapshot: ProofSnapshot;
      readonly workspace: InferenceWorkspace;
      readonly data: CheckedFragmentData;
      readonly outputs: readonly InferenceSupportRef[];
      readonly demands: readonly ClaimPattern[];
      readonly rebindings: readonly FragmentRebinding[];
      readonly stats: AcyclicProgramReplayStats;
    }
  | { readonly ok: false; readonly error: string; readonly kind: 'invalid' | 'inconclusive'; readonly stats: AcyclicProgramReplayStats };

/**
 * The borrowed workspace never changes. A different compatible construction namespace is returned explicitly;
 * its caller must enroll that snapshot with the family before using it for completed-task publication.
 */
export function prepareCheckedFragmentWorkspace(
  borrowed: InferenceWorkspace,
  data: readonly CheckedFragmentData[],
  authority: SourceAuthority,
  limits: SearchLimits,
): CheckedFragmentWorkspaceResult {
  if (!isOwnedInferenceWorkspace(borrowed))
    return {
      ok: false,
      kind: 'invalid',
      error: 'Unowned fragment workspace',
      stats: { operations: 0, applications: 0, orderedRoles: 0, fullOutputs: 0 },
    };
  const prepared = prepareCheckedContinuation(
    { snapshot: borrowed.snapshot, rules: borrowed.registry, context: borrowed.context, authority, limits },
    data,
  );
  return prepared.ok ? lowerCheckedContinuation(borrowed, prepared.continuation, authority, limits) : prepared;
}

/** Lower an issued immutable forest once the plan becomes active; borrowed indexes remain untouched. */
export function lowerCheckedContinuation(
  borrowed: InferenceWorkspace,
  continuation: PreparedCheckedContinuation,
  authority: SourceAuthority,
  limits: SearchLimits,
): CheckedFragmentWorkspaceResult {
  let stats: AcyclicProgramReplayStats = Object.freeze({ operations: 0, applications: 0, orderedRoles: 0, fullOutputs: 0 });
  try {
    if (!isOwnedInferenceWorkspace(borrowed)) throw Error('Unowned fragment workspace');
    const prepared = preparedContinuations.get(continuation);
    if (!prepared) throw Error('Foreign prepared continuation');
    stats = prepared.result.stats;
    if (
      prepared.input.authority !== authority ||
      prepared.validate !== authority.validate ||
      prepared.goalCorner !== authority.goalCorner ||
      !authority.validate(prepared.view.snapshot) ||
      stableKey(prepared.view.context) !== stableKey(borrowed.context)
    )
      throw Error('Incompatible prepared continuation authority');
    if (!borrowed.matches(borrowed.snapshot, borrowed.context, borrowed.registry, authority))
      throw Error('Incompatible fragment workspace');
    if (
      prepared.registry.length !== borrowed.registry.length ||
      prepared.registry.some((original) => {
        const rule = borrowed.registry.find((rule) => rule.id === original.id);
        return (
          !rule ||
          rule.check !== original.check ||
          stableKey([rule.revision, rule.cost, rule.chapter, rule.family, rule.print]) !==
            stableKey([original.revision, original.cost, original.chapter, original.family, original.print])
        );
      })
    )
      throw Error('Incompatible prepared continuation registry');
    const view = prepared.view,
      snapshot = view.snapshot;
    if (!compatibleFragmentSnapshot(borrowed.snapshot, snapshot)) throw Error('Incompatible fragment construction namespace');
    if (
      stats.operations > limits.replayOperations ||
      view.applications.length > limits.applications ||
      Object.keys(snapshot.points).length > limits.facts ||
      new Set(view.applications.flatMap((app) => app.outputs.map(factKey))).size > limits.facts
    )
      throw Error('Fragment lowering capacity');
    const inventoryLimits = continuationInventoryLimits(limits);
    let auxiliaries = 0,
      corners = 0;
    for (const point of new Set(view.applications.flatMap((app) => app.introduces))) {
      if (authority.goalCorner?.(snapshot, point)) corners++;
      else auxiliaries++;
    }
    if (auxiliaries > inventoryLimits.auxiliaries || corners > inventoryLimits.goalCorners)
      throw Error('Fragment construction inventory capacity');
    const workspace =
      snapshot.id === borrowed.snapshot.id
        ? borrowed.fork()
        : createInferenceWorkspace(snapshot, borrowed.context, borrowed.registry, authority);
    const supports = new Map<string, readonly InferenceSupportRef[]>();
    if (workspace.edges.length > limits.applications || workspace.facts.length > limits.facts) throw Error('Fragment workspace capacity');
    const depths = new Map<string, number>();
    for (const app of view.applications) {
      const depth = 1 + Math.max(0, ...app.premises.map((ref) => depths.get(ref.app)!));
      if (depth > limits.depth) throw Error('Fragment lowering depth budget');
      depths.set(app.id, depth);
      const premises = app.premises.map((ref) => {
        const support = supports.get(ref.app)?.[ref.output];
        if (!support || factKey(workspace.facts[support.node.edge.outputs[support.output]]) !== ref.fact)
          throw Error('Missing imported fragment support');
        return support;
      });
      const found = workspace.intern(
        app.binding,
        app.premises.map((ref) => workspace.fact(ref.fact)!),
        undefined,
        limits,
      );
      if (!found) throw Error('Unregistered imported fragment inference');
      const node = immutable({ namespace: workspace.namespace, edge: found.edge, inference: found.edge.id, premises });
      const refs = app.outputs.map((claim, output) => {
        if (factKey(workspace.facts[found.edge.outputs[output]]) !== factKey(claim)) throw Error('Changed imported fragment cooutput');
        return immutable({ node, output });
      });
      supports.set(app.id, refs);
    }
    // Concrete identities must survive lowering, including ordered roles, every cooutput and introductions.
    for (const port of view.outputs) {
      const support = supports.get(port.ref.app)?.[port.ref.output];
      if (!support) throw Error('Missing imported fragment output');
      const concrete = workspace.materialize(support);
      if (stableKey(concrete.candidate.root) !== stableKey(port.ref)) throw Error('Changed imported concrete producer');
      for (const app of Object.values(concrete.store)) {
        const expected = view.applications.find((original) => original.id === app.id);
        if (!expected || stableKey(expected) !== stableKey(app)) throw Error('Changed imported concrete ancestry');
      }
    }
    for (const app of view.applications)
      for (const support of supports.get(app.id)!) workspace.establish(support.node.edge.outputs[support.output], support);
    // The selected ports are the performed witnesses, not merely interchangeable equal-valued facts.
    // Prefer them for discovery while retaining every other producer for concrete extraction.
    for (const { ref } of [...view.outputs].reverse()) {
      const support = supports.get(ref.app)![ref.output];
      workspace.establish(support.node.edge.outputs[support.output], support, { preferred: true });
    }
    return {
      ok: true,
      snapshot,
      workspace,
      data: prepared.result.data,
      outputs: view.outputs.map(({ ref }) => supports.get(ref.app)![ref.output]),
      demands: prepared.result.demands,
      rebindings: prepared.result.rebindings,
      stats: Object.freeze(stats),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid fragment import';
    return {
      ok: false,
      kind: message.includes('capacity') || message.includes('budget') ? 'inconclusive' : 'invalid',
      error: message,
      stats: Object.freeze(stats),
    };
  }
}
