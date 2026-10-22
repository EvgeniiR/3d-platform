/** Test-only exhaustive T/C comparison on one frozen finite workspace; no production search or local C recurrence. */
import type { InferenceEdge, InferenceSupportRef } from './inferenceExtraction';
import {
  finitePolicyOracle,
  FiniteOracleInterruption,
  type FinitePolicyOracleRequest,
  type FinitePolicyOracleResult,
  type FiniteSupportDomain,
} from './inferencePolicyOracle.testSupport';

export interface RawTreeLimits {
  readonly occurrences: number;
  /** This raw helper counts the root at depth zero; S0 admission retains its own unchanged depth convention. */
  readonly depth: number;
  readonly arity: number;
  /** Structural charges (64 per occurrence and 32 per queued reference), not VM heap bytes. */
  readonly bytes: number;
}
const treeEnvelope: RawTreeLimits = { occurrences: 65_536, depth: 24, arity: 64, bytes: 8 * 1024 * 1024 };
export type RawTreePrice =
  | { readonly status: 'exact'; readonly scalar: number; readonly occurrences: number }
  | { readonly status: 'unpriced'; readonly occurrences: number }
  | { readonly status: 'inconclusive'; readonly limit: keyof RawTreeLimits | 'scalar'; readonly occurrences: number };
export type RawPrimitiveWeight = (edge: InferenceEdge) => number | undefined;

/**
 * Count every ordered occurrence, including repeated references to the same object or two slots of one bundle.
 * The stack unfolds sharing under explicit limits; a visited-node set would compute a different objective.
 * Undefined weight is unpriced, never zero. Ordinary weight exceptions propagate; explicit interruptions are handled
 * by the comparison adapter. Callback work is outside structural allocation charges.
 */
export function priceRawSupportOccurrences(
  support: InferenceSupportRef,
  weight: RawPrimitiveWeight,
  limits: Partial<RawTreeLimits> = {},
): RawTreePrice {
  const bound = { ...treeEnvelope, ...limits };
  for (const key of Object.keys(treeEnvelope) as (keyof RawTreeLimits)[]) {
    if (!Number.isSafeInteger(bound[key]) || bound[key] < 0 || bound[key] > treeEnvelope[key]) throw Error(`Invalid raw tree ${key} limit`);
  }
  let occurrences = 0,
    scalar = 0,
    bytes = 32,
    unpriced = false;
  const stop = (limit: keyof RawTreeLimits | 'scalar'): RawTreePrice => ({ status: 'inconclusive', limit, occurrences });
  if (bound.occurrences === 0) return stop('occurrences');
  if (bound.bytes < bytes) return stop('bytes');
  const stack = [{ ref: support, depth: 0 }];
  while (stack.length) {
    const { ref, depth } = stack.pop()!;
    if (depth > bound.depth) return stop('depth');
    if (occurrences >= bound.occurrences) return stop('occurrences');
    const { node } = ref;
    if (node.premises.length > bound.arity || node.edge.outputs.length > bound.arity) return stop('arity');
    if (
      node.premises.length !== node.edge.premises.length ||
      !Number.isSafeInteger(ref.output) ||
      ref.output < 0 ||
      ref.output >= node.edge.outputs.length
    )
      throw Error('Malformed raw support reference');
    if (bytes + 64 + 32 * node.premises.length > bound.bytes) return stop('bytes');
    if (occurrences + 1 + stack.length + node.premises.length > bound.occurrences) return stop('occurrences');
    bytes += 64 + 32 * node.premises.length;
    occurrences++;
    const local = weight(node.edge);
    if (local === undefined) unpriced = true;
    else {
      if (!Number.isSafeInteger(local) || local < 0) throw Error('Raw primitive weight must be a nonnegative safe integer');
      if (scalar > Number.MAX_SAFE_INTEGER - local) return stop('scalar');
      scalar += local;
    }
    for (let i = node.premises.length - 1; i >= 0; i--) stack.push({ ref: node.premises[i], depth: depth + 1 });
  }
  return unpriced ? { status: 'unpriced', occurrences } : { status: 'exact', scalar, occurrences };
}

export interface RawTreeRecord {
  readonly support: InferenceSupportRef;
  readonly price: RawTreePrice;
}
export type FiniteTreeComparison =
  | {
      readonly status: 'complete';
      readonly rows: readonly RawTreeRecord[];
      readonly minimum?: number;
      readonly minimizers: readonly InferenceSupportRef[];
    }
  | { readonly status: 'unpriced'; readonly rows: readonly RawTreeRecord[] }
  | { readonly status: 'inconclusive'; readonly reason: string; readonly rows: readonly RawTreeRecord[] };
export interface FiniteSupportComparisonRequest<Finalized> {
  readonly current: Omit<FinitePolicyOracleRequest<Finalized>, 'supportDomain' | 'onAdmittedSupport'>;
  readonly domain: FiniteSupportDomain;
  readonly weight: RawPrimitiveWeight;
  readonly treeLimits?: Partial<RawTreeLimits>;
}
export interface FiniteSupportComparison<Finalized> {
  readonly full: FinitePolicyOracleResult<Finalized>;
  readonly restricted: FinitePolicyOracleResult<Finalized>;
  readonly tree: FiniteTreeComparison;
}

/**
 * Each C lane constructs its own objective ledger. The caller's factory must return fresh mutable objective state.
 * Raw T records retain occurrence identity even when materialization merges them into one concrete DAG. T minima
 * cover all admitted mathematical supports, independent of objective/render/publication refusal. A native validation
 * failure is a grammar/compiler mismatch, never permission to omit that derivation and retain an optimality claim.
 * Callbacks may update materialization caches but must preserve the captured owned graph/context manifest. A changed
 * manifest is a configuration error checked after each lane, so no cross-domain comparison can be returned. Request
 * fields and callback references are captured once; immutable deterministic callback closure/receiver state remains trusted.
 */
export function compareFiniteSupportPolicies<Finalized>(
  request: FiniteSupportComparisonRequest<Finalized>,
): FiniteSupportComparison<Finalized> {
  // Structural TypeScript assignment permits extra properties on a non-literal request: do not mislabel a filtered run as full.
  if (
    ('supportDomain' in request.current && request.current.supportDomain !== undefined) ||
    ('onAdmittedSupport' in request.current && request.current.onAdmittedSupport !== undefined)
  )
    throw Error('Comparison current request must be unfiltered');
  // Capture configuration once: a callback cannot replace the caller's request fields between the two lanes.
  const input = request.current;
  const goalPolicy = input.plan.goalPolicy;
  const renderPolicy = input.plan.renderPolicy;
  const schoolPresentation = input.schoolPresentation;
  const current = Object.freeze({
    workspace: input.workspace,
    fact: input.fact,
    authority: input.authority,
    evaluations: input.evaluations,
    objective: input.objective?.bind(input),
    finalize: input.finalize.bind(input),
    gaps: input.gaps.bind(input),
    plan: Object.freeze({
      id: input.plan.id,
      snapshot: input.plan.snapshot,
      goal: input.plan.goal.bind(input.plan),
      goalPolicy: goalPolicy ? Object.freeze({ id: goalPolicy.id, accept: goalPolicy.accept.bind(goalPolicy) }) : goalPolicy,
      renderPolicy: renderPolicy
        ? Object.freeze({
            id: renderPolicy.id,
            priority: renderPolicy.priority?.bind(renderPolicy),
            partition: renderPolicy.partition?.bind(renderPolicy),
            group: renderPolicy.group?.bind(renderPolicy),
            split: renderPolicy.split.bind(renderPolicy),
          })
        : undefined,
    }),
    inferenceLimits: input.inferenceLimits ? Object.freeze({ ...input.inferenceLimits }) : undefined,
    replayLimits: input.replayLimits ? Object.freeze({ ...input.replayLimits }) : undefined,
    schoolPresentation: schoolPresentation
      ? Object.freeze({
          id: schoolPresentation.id,
          select: schoolPresentation.select.bind(schoolPresentation),
          group: schoolPresentation.group?.bind(schoolPresentation),
          split: schoolPresentation.split?.bind(schoolPresentation),
        })
      : undefined,
  });
  const domain = Object.freeze({ id: request.domain.id, classify: request.domain.classify.bind(request.domain) });
  const weight = request.weight;
  const treeLimits = request.treeLimits ? Object.freeze({ ...request.treeLimits }) : undefined;
  const { workspace, authority } = current;
  // These are owned immutable views. Successful interning replaces them; ordinary materialization only updates caches.
  const manifest = {
    facts: workspace.facts,
    edges: workspace.edges,
    namespace: workspace.namespace,
    registry: workspace.registry,
    snapshot: workspace.snapshot,
    context: workspace.context,
    validate: authority.validate,
    goalCorner: authority.goalCorner,
  };
  const unchanged = () => {
    if (
      workspace.facts !== manifest.facts ||
      workspace.edges !== manifest.edges ||
      workspace.namespace !== manifest.namespace ||
      workspace.registry !== manifest.registry ||
      workspace.snapshot !== manifest.snapshot ||
      workspace.context !== manifest.context ||
      authority.validate !== manifest.validate ||
      authority.goalCorner !== manifest.goalCorner
    )
      throw Error('Finite comparison workspace domain changed');
  };
  const full = finitePolicyOracle(current);
  unchanged();
  const rows: RawTreeRecord[] = [];
  const restricted = finitePolicyOracle({
    ...current,
    supportDomain: domain,
    onAdmittedSupport(support) {
      const price = priceRawSupportOccurrences(support, weight, treeLimits);
      rows.push({ support, price });
      if (price.status === 'inconclusive') throw new FiniteOracleInterruption(`Raw tree ${price.limit} limit`);
    },
  });
  unchanged();
  let tree: FiniteTreeComparison;
  if (restricted.status === 'inconclusive') tree = { status: 'inconclusive', reason: restricted.detail ?? restricted.reason, rows };
  else if (restricted.rejected.some(({ stage }) => stage === 'materialization' || stage === 'replay' || stage === 'goal'))
    tree = { status: 'inconclusive', reason: 'Admitted support failed native validation', rows };
  else if (rows.some(({ price }) => price.status === 'unpriced')) tree = { status: 'unpriced', rows };
  else {
    let minimum: number | undefined;
    const minimizers: InferenceSupportRef[] = [];
    for (const { support, price } of rows) {
      if (price.status !== 'exact') throw Error('Unaccounted raw tree interruption');
      if (minimum === undefined || price.scalar < minimum) {
        minimum = price.scalar;
        minimizers.length = 0;
      }
      if (price.scalar === minimum) minimizers.push(support);
    }
    tree = { status: 'complete', rows, ...(minimum === undefined ? {} : { minimum }), minimizers };
  }
  return { full, restricted, tree };
}
