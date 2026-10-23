/** Shared exact resource decision circuit. No solver, native issuer or publication dependency. */
import { BoundedCnf, SymbolicLimit, parseDimacsResult, type SymbolicLimits } from './boundedCnf';
import {
  RESOURCE_CLOSURE_RAW_PROFILE,
  RESOURCE_CLOSURE_LIMITS,
  createResourceClosureOracle,
  resourceClosureProblemView,
  type ResourceClosureProblem,
  type ResourceClosureWitness,
  type ResourceClosureStats,
  type ResourceClosureLimits,
  type ResourceClosureMetric,
  type ResourceClosureProfile,
} from './resourceClosure';

export const RESOURCE_CLOSURE_ENCODING_WORK = 8_000_000;
export interface ResourceClosureDecisionBinding {
  readonly queryId: string;
  readonly generation: number;
  readonly problemIdentity: string;
  readonly metric: ResourceClosureMetric;
  readonly profile: ResourceClosureProfile;
  readonly originalDepth: number;
  readonly effectiveDepth: number;
  readonly maximumCost: number;
}
export interface ResourceClosureCnfSnapshot {
  readonly variables: number;
  readonly clauses: readonly (readonly number[])[];
}
export interface ResourceClosureEncodingStats {
  readonly work: number;
  readonly relevantAtoms: number;
  readonly relevantInstances: number;
  readonly cnf: SymbolicLimits;
}
declare const decisionBrand: unique symbol;
export interface ResourceClosureDecision {
  readonly [decisionBrand]: true;
}
export interface ResourceClosureDecisionView {
  readonly binding: ResourceClosureDecisionBinding;
  readonly cnf: ResourceClosureCnfSnapshot;
  readonly payments: readonly { readonly resource: string; readonly literal: number }[];
  readonly stats: ResourceClosureEncodingStats;
}
interface OwnedDecision {
  readonly problem: ResourceClosureProblem;
  readonly cnf: BoundedCnf;
  readonly view: ResourceClosureDecisionView;
  serialized?: ResourceClosureSerialization;
}
const decisions = new WeakMap<ResourceClosureDecision, OwnedDecision>();
let nextDecision = 0;
const natural = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
class EncodingStop extends Error {
  constructor(
    readonly status: 'unsupported' | 'inconclusive',
    message: string,
  ) {
    super(message);
  }
}
export type ResourceClosureCompilation =
  | { readonly status: 'compiled'; readonly decision: ResourceClosureDecision; readonly stats: ResourceClosureEncodingStats }
  | { readonly status: 'unsupported' | 'inconclusive'; readonly reason: string; readonly stats?: ResourceClosureEncodingStats };

/**
 * Both directions are emitted by the shared Tseitin helpers. Admission guarantees empty port
 * footprints; shared typed transitions use full D, while only the raw unit profile admits K+1.
 */
export function compileResourceClosureDecision(
  problem: ResourceClosureProblem,
  query: { readonly maximumCost: number; readonly generation: number },
  options: { readonly limits?: Partial<SymbolicLimits>; readonly work?: number; readonly checkpoint?: () => boolean | void } = {},
): ResourceClosureCompilation {
  let cnf: BoundedCnf | undefined,
    work = 0,
    relevantAtoms = 0,
    relevantInstances = 0;
  const stats = (): ResourceClosureEncodingStats | undefined =>
    cnf && Object.freeze({ work, relevantAtoms, relevantInstances, cnf: Object.freeze(cnf.statistics()) });
  try {
    const source = resourceClosureProblemView(problem);
    if (!natural(query.maximumCost) || !natural(query.generation))
      throw new EncodingStop('unsupported', 'Invalid resource decision bound/generation');
    const workLimit = options.work ?? RESOURCE_CLOSURE_ENCODING_WORK;
    if (!natural(workLimit) || workLimit > RESOURCE_CLOSURE_ENCODING_WORK)
      throw new EncodingStop('unsupported', 'Invalid encoding work capacity');
    const tick = (amount = 1) => {
      if (!natural(amount) || amount > workLimit - work) throw new EncodingStop('inconclusive', 'encoding:work');
      work += amount;
      if (options.checkpoint?.() === false) throw new EncodingStop('inconclusive', 'encoding:cancelled');
    };
    tick();
    cnf = new BoundedCnf(options.limits);
    // Avoid K+1 overflow for safe but very large nonbinding cost bounds.
    const effectiveDepth =
      source.profile === RESOURCE_CLOSURE_RAW_PROFILE && query.maximumCost < source.depth ? query.maximumCost + 1 : source.depth;
    cnf.reserve(
      256 +
        80 * source.atoms.length +
        80 * source.resources.length +
        48 * source.instances.length +
        16 * source.instances.reduce((sum, instance) => sum + instance.outputs.length + instance.hypotheses.length, 0),
    );
    const atomIndex = new Map(source.atoms.map((atom, index) => [atom, index]));
    const payments = source.resources.map((resource) => Object.freeze({ resource, literal: cnf!.variable() }));
    const paymentIndex = new Map(payments.map((entry) => [entry.resource, entry.literal]));
    const producers: number[][] = source.atoms.map(() => []);
    source.instances.forEach((instance, index) => {
      for (const atom of new Set(instance.outputs)) {
        tick();
        producers[atomIndex.get(atom)!].push(index);
      }
    });
    // Exact backward relevance uses all literal producers, not one chosen proof or a prefix.
    // Full source descriptors and bundles remain in the owned problem for native checking.
    const neededAtoms = new Uint8Array(source.atoms.length),
      neededInstances = new Uint8Array(source.instances.length);
    const pending = source.roots.map((root) => atomIndex.get(root)!);
    while (pending.length) {
      tick();
      const atom = pending.pop()!;
      if (neededAtoms[atom]) continue;
      neededAtoms[atom] = 1;
      relevantAtoms++;
      for (const index of producers[atom]) {
        tick();
        if (neededInstances[index]) continue;
        neededInstances[index] = 1;
        relevantInstances++;
        for (const hypothesis of source.instances[index].hypotheses) pending.push(atomIndex.get(hypothesis)!);
      }
    }
    cnf.reserve(64 + 32 * source.atoms.length + 16 * source.instances.length);
    let before = Array<number>(source.atoms.length).fill(-cnf.truth);
    for (let height = 1; height <= effectiveDepth; height++) {
      tick();
      cnf.reserve(32 + 8 * (source.instances.length + source.atoms.length));
      const gates = Array<number>(source.instances.length).fill(-cnf.truth);
      source.instances.forEach((instance, index) => {
        if (!neededInstances[index]) return;
        tick(1 + instance.hypotheses.length + instance.core.length);
        cnf!.reserve(24 + 8 * (instance.hypotheses.length + instance.core.length));
        const inputs = [
          ...instance.core.map((resource) => paymentIndex.get(resource)!),
          ...instance.hypotheses.map((atom) => before[atomIndex.get(atom)!]),
        ];
        gates[index] = cnf!.and([...new Set(inputs)]);
      });
      const after = Array<number>(source.atoms.length).fill(-cnf.truth);
      for (let atom = 0; atom < source.atoms.length; atom++) {
        if (!neededAtoms[atom]) continue;
        tick(1 + producers[atom].length);
        cnf.reserve(24 + 8 * (1 + producers[atom].length));
        after[atom] = cnf.or([...new Set([before[atom], ...producers[atom].map((index) => gates[index])])]);
      }
      before = after;
    }
    for (const root of source.roots) {
      tick();
      cnf.clause([before[atomIndex.get(root)!]]);
    }
    // All payment bits enter the bound, including affordable but unused resources.
    const width = query.maximumCost >= payments.length ? 0 : query.maximumCost + 1;
    tick(1 + 4 * width * payments.length);
    cnf.atMost(
      payments.map(({ literal }) => ({ literal, weight: 1 })),
      query.maximumCost,
    );
    tick();
    const snapshot = cnf.snapshot();
    if (!Number.isSafeInteger(nextDecision + 1)) throw new EncodingStop('unsupported', 'Resource query identity exhausted');
    const binding: ResourceClosureDecisionBinding = Object.freeze({
      queryId: `resource-decision:${++nextDecision}`,
      generation: query.generation,
      problemIdentity: problem.identity,
      metric: source.metric,
      profile: source.profile,
      originalDepth: source.depth,
      effectiveDepth,
      maximumCost: query.maximumCost,
    });
    const finalStats = stats()!;
    const view: ResourceClosureDecisionView = Object.freeze({
      binding,
      cnf: snapshot,
      payments: Object.freeze(payments),
      stats: finalStats,
    });
    const decision = Object.freeze({}) as ResourceClosureDecision;
    decisions.set(decision, { problem, cnf, view });
    return Object.freeze({ status: 'compiled', decision, stats: finalStats });
  } catch (error) {
    return Object.freeze({
      status:
        error instanceof SymbolicLimit || (error instanceof EncodingStop && error.status === 'inconclusive')
          ? 'inconclusive'
          : 'unsupported',
      reason: error instanceof SymbolicLimit ? `encoding:${error.reason}` : error instanceof Error ? error.message : String(error),
      stats: stats(),
    });
  }
}
function owned(decision: ResourceClosureDecision): OwnedDecision {
  const source = decisions.get(decision);
  if (!source || resourceClosureProblemView(source.problem).identity !== source.view.binding.problemIdentity)
    throw Error('Foreign resource decision');
  return source;
}
export function resourceClosureDecisionView(decision: ResourceClosureDecision): ResourceClosureDecisionView {
  return owned(decision).view;
}
export type ResourceClosureSerialization =
  | {
      readonly status: 'serialized';
      readonly binding: ResourceClosureDecisionBinding;
      readonly dimacs: string;
      readonly stats: SymbolicLimits;
    }
  | {
      readonly status: 'inconclusive';
      readonly binding: ResourceClosureDecisionBinding;
      readonly reason: string;
      readonly stats: SymbolicLimits;
    };
/** CLI transport is separately charged; the worker can consume the immutable clause snapshot. */
export function serializeResourceClosureDecision(decision: ResourceClosureDecision): ResourceClosureSerialization {
  const source = owned(decision);
  if (source.serialized) return source.serialized;
  try {
    const dimacs = source.cnf.dimacs();
    source.serialized = Object.freeze({
      status: 'serialized',
      binding: source.view.binding,
      dimacs,
      stats: Object.freeze(source.cnf.statistics()),
    });
  } catch (error) {
    source.serialized = Object.freeze({
      status: 'inconclusive',
      binding: source.view.binding,
      reason: error instanceof SymbolicLimit ? `serialization:${error.reason}` : String(error),
      stats: Object.freeze(source.cnf.statistics()),
    });
  }
  return source.serialized;
}
export interface ResourceClosureSatModel {
  readonly binding: ResourceClosureDecisionBinding;
  /** One signed literal for every variable, not a partial set of positive variables. */
  readonly values: readonly number[];
}
export type ResourceClosureParsedResult =
  | { readonly status: 'sat'; readonly model: ResourceClosureSatModel }
  | { readonly status: 'backend-unsat'; readonly binding: ResourceClosureDecisionBinding }
  | { readonly status: 'inconclusive'; readonly binding: ResourceClosureDecisionBinding; readonly reason: string };
/** Parser completion is an engineering claim; UNSAT is never an independently checked lower bound. */
export function parseResourceClosureDimacsResult(
  decision: ResourceClosureDecision,
  output: string,
  exitCode: number,
): ResourceClosureParsedResult {
  const source = owned(decision),
    binding = source.view.binding;
  if (typeof output !== 'string' || output.length > 2 * 1024 * 1024)
    return Object.freeze({ status: 'inconclusive', binding, reason: 'backend:output-capacity' });
  const parsed = parseDimacsResult(output, exitCode, source.cnf);
  if (parsed.status === 'unsat') return Object.freeze({ status: 'backend-unsat', binding });
  if (parsed.status === 'inconclusive')
    return Object.freeze({ status: 'inconclusive', binding, reason: 'backend:incomplete-or-invalid-output' });
  const values = Array.from({ length: source.view.cnf.variables }, (_, index) =>
    parsed.assignment.has(index + 1) ? index + 1 : -index - 1,
  );
  return Object.freeze({ status: 'sat', model: Object.freeze({ binding, values: Object.freeze(values) }) });
}
export interface ResourceClosureDecodeStats {
  readonly work: number;
  readonly bytes: number;
  readonly verifiedVariables: number;
  readonly verifiedLiterals: number;
  readonly closure?: ResourceClosureStats;
}
export type ResourceClosureDecodeResult =
  | {
      readonly status: 'feasible';
      readonly binding: ResourceClosureDecisionBinding;
      readonly witness: ResourceClosureWitness;
      readonly stats: ResourceClosureDecodeStats;
    }
  | {
      readonly status: 'unsupported' | 'inconclusive';
      readonly reason: string;
      readonly binding?: ResourceClosureDecisionBinding;
      readonly stats: ResourceClosureDecodeStats;
    };

/** Model failure is verification failure, never mathematical infeasibility or a resource no-good. */
export function decodeResourceClosureAssignment(
  decision: ResourceClosureDecision,
  model: ResourceClosureSatModel,
  options: {
    readonly work?: number;
    readonly bytes?: number;
    readonly closureLimits?: Partial<ResourceClosureLimits>;
    readonly finalizeWork?: number;
    readonly checkpoint?: () => boolean | void;
  } = {},
): ResourceClosureDecodeResult {
  let work = 0,
    bytes = 0,
    verifiedVariables = 0,
    verifiedLiterals = 0,
    binding: ResourceClosureDecisionBinding | undefined;
  let closureStats: ResourceClosureStats | undefined;
  const statistics = (): ResourceClosureDecodeStats =>
    Object.freeze({
      work: work + (closureStats?.work ?? 0),
      bytes: bytes + (closureStats?.bytes ?? 0),
      verifiedVariables,
      verifiedLiterals,
      ...(closureStats ? { closure: closureStats } : {}),
    });
  try {
    const source = owned(decision),
      view = source.view;
    binding = view.binding;
    const limit = options.work ?? RESOURCE_CLOSURE_ENCODING_WORK;
    if (!natural(limit) || limit > RESOURCE_CLOSURE_ENCODING_WORK)
      throw new EncodingStop('unsupported', 'Invalid model-check work capacity');
    const byteLimit = options.bytes ?? RESOURCE_CLOSURE_LIMITS.bytes;
    if (!natural(byteLimit) || byteLimit > RESOURCE_CLOSURE_LIMITS.bytes)
      throw new EncodingStop('unsupported', 'Invalid model-check byte capacity');
    const reserve = (amount: number) => {
      if (!natural(amount) || amount > byteLimit - bytes) throw new EncodingStop('inconclusive', 'decode:bytes');
      bytes += amount;
    };
    const tick = () => {
      if (work >= limit) throw new EncodingStop('inconclusive', 'decode:work');
      work++;
      if (options.checkpoint?.() === false) throw new EncodingStop('inconclusive', 'decode:cancelled');
    };
    tick();
    if (!model || typeof model !== 'object' || Object.getPrototypeOf(model) !== Object.prototype || Reflect.ownKeys(model).length !== 2)
      throw new EncodingStop('unsupported', 'Expected a plain complete resource model');
    const bindingField = Object.getOwnPropertyDescriptor(model, 'binding'),
      valuesField = Object.getOwnPropertyDescriptor(model, 'values');
    if (!bindingField || !('value' in bindingField) || bindingField.value !== binding || !valuesField || !('value' in valuesField))
      throw new EncodingStop('unsupported', 'Foreign or stale resource model binding');
    const values = valuesField.value;
    reserve(64 + 16 * (view.cnf.variables + 1));
    if (
      !Array.isArray(values) ||
      Object.getPrototypeOf(values) !== Array.prototype ||
      values.length !== view.cnf.variables ||
      Reflect.ownKeys(values).length !== view.cnf.variables + 1
    )
      throw new EncodingStop('unsupported', 'A complete signed resource assignment is required');
    const assignment = new Int8Array(view.cnf.variables + 1);
    for (let index = 0; index < view.cnf.variables; index++) {
      tick();
      const field = Object.getOwnPropertyDescriptor(values, String(index));
      if (
        !field ||
        !('value' in field) ||
        !Number.isSafeInteger(field.value) ||
        field.value === 0 ||
        Math.abs(field.value) > view.cnf.variables ||
        assignment[Math.abs(field.value)]
      )
        throw new EncodingStop('unsupported', 'Invalid, duplicate or missing signed assignment literal');
      assignment[Math.abs(field.value)] = field.value > 0 ? 1 : -1;
      verifiedVariables++;
    }
    for (const clause of view.cnf.clauses) {
      let satisfied = false;
      for (const literal of clause) {
        tick();
        verifiedLiterals++;
        if (assignment[Math.abs(literal)] === (literal > 0 ? 1 : -1)) satisfied = true;
      }
      if (!satisfied) throw new EncodingStop('unsupported', 'Resource SAT assignment fails an emitted clause');
    }
    reserve(32 + 16 * view.payments.length);
    const availableResources = view.payments.filter(({ literal }) => assignment[literal] === 1).map(({ resource }) => resource);
    const closureLimits = { ...options.closureLimits };
    for (const key of Object.keys(closureLimits) as (keyof ResourceClosureLimits)[])
      if (
        !Object.hasOwn(RESOURCE_CLOSURE_LIMITS, key) ||
        !natural(closureLimits[key]) ||
        closureLimits[key]! > RESOURCE_CLOSURE_LIMITS[key]
      )
        throw new EncodingStop('unsupported', 'Invalid nested closure capacity');
    const created = createResourceClosureOracle(source.problem, availableResources, {
      checkpoint: options.checkpoint,
      finalizeWork: options.finalizeWork,
      limits: {
        ...closureLimits,
        work: Math.min(closureLimits.work ?? limit, limit - work),
        bytes: Math.min(closureLimits.bytes ?? byteLimit, byteLimit - bytes),
      },
    });
    closureStats = created.stats;
    if (created.status !== 'running')
      return Object.freeze({ status: created.status, binding, reason: `decode:${created.reason}`, stats: statistics() });
    let result = created.oracle.advance();
    closureStats = result.stats;
    while (result.status === 'running') {
      result = created.oracle.advance();
      closureStats = result.stats;
    }
    if (result.status === 'infeasible') throw new EncodingStop('unsupported', 'Resource SAT model fails completed original-depth closure');
    if (result.status !== 'feasible')
      return Object.freeze({ status: result.status, binding, reason: `decode:${result.reason}`, stats: statistics() });
    if (result.witness.cost > binding.maximumCost) throw new EncodingStop('unsupported', 'Resource SAT witness exceeds its exact bound');
    return Object.freeze({ status: 'feasible', binding, witness: result.witness, stats: statistics() });
  } catch (error) {
    return Object.freeze({
      status: error instanceof EncodingStop ? error.status : 'unsupported',
      binding,
      reason: error instanceof Error ? error.message : String(error),
      stats: statistics(),
    });
  }
}
