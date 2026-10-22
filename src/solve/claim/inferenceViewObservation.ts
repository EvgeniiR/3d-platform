/** Opt-in live checked-view observation; never certificate authority or discovery completeness. */
import { immutable } from './identity';
import type { InferenceTemplate, InferenceWorkspace } from './inferenceWorkspace';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';
import type { AgendaDiagnostics, Claim, SearchLimits, SearchRequest, SearchResult, SearchStats } from './types';

export const CHECKED_INFERENCE_VIEW_LIMITS = Object.freeze({
  facts: 512,
  templates: 2048,
  slots: 65536,
  rules: 512,
  occurrences: 1_000_000,
  depth: 128,
  structuralBytes: 16 * 1024 * 1024,
});
export type CheckedInferenceViewLimits = { readonly [Key in keyof typeof CHECKED_INFERENCE_VIEW_LIMITS]: number };
type CounterSnapshot = Omit<SearchStats, 'caps' | 'pruned'>;
type Request = SearchRequest<SchoolContinuationPolicy | undefined>;
interface DiscoveryInput {
  readonly stopped: boolean;
  readonly caps: ReadonlySet<keyof SearchLimits>;
  readonly counters: CounterSnapshot;
  readonly available: ReadonlySet<number>;
  readonly pending: ReadonlySet<number>;
  readonly failures: ReadonlyMap<number, string>;
  readonly inheritedTemplates: number;
  readonly agenda: () => Pick<AgendaDiagnostics, 'pendingRules'>;
}
interface DiscoveryEvidence {
  readonly stopped: boolean;
  readonly caps: readonly (keyof SearchLimits)[];
  readonly counters: CounterSnapshot;
  readonly available: readonly number[];
  readonly pendingTemplates: readonly { readonly inference: number; readonly reason: string }[];
  readonly pendingRules: NonNullable<AgendaDiagnostics['pendingRules']>;
  readonly inheritedTemplates: number;
}
interface CompletedEvidence {
  readonly status: SearchResult['status'];
  readonly reason?: string;
  readonly search?: 'bounded' | 'exhausted';
  readonly stats: SearchStats;
}
interface CapturedView {
  readonly status: 'captured';
  /** An actual factory fork: same owned namespace/records, separate mutable indices. */
  readonly workspace: InferenceWorkspace;
  /** Boundary arrays remain the observation even if trusted observer code later changes its fork. */
  readonly facts: readonly Claim[];
  readonly edges: readonly InferenceTemplate[];
  readonly source: {
    readonly authority: Request['authority'];
    readonly goal: Request['goal'];
    readonly goalPolicy: Request['goalPolicy'];
    readonly planId: string | undefined;
    readonly discoveryRules: Request['rules'];
    readonly limits: SearchLimits;
  };
  readonly discovery: DiscoveryEvidence;
  readonly coverage: {
    readonly archive: 'captured-complete';
    readonly discovery: 'prefix' | 'unknown';
    readonly generation: 'unknown';
  };
  readonly capture: {
    readonly facts: number;
    readonly templates: number;
    readonly slots: number;
    readonly occurrences: number;
    readonly structuralBytes: number;
  };
  readonly completed: CompletedEvidence;
}
export type CheckedInferenceViewObservation =
  | CapturedView
  | {
      readonly status: 'inconclusive';
      readonly reason: 'capture-limit' | 'invalid-data' | 'view-changed' | 'source-mismatch';
      readonly limit?: keyof CheckedInferenceViewLimits;
      readonly completed: CompletedEvidence;
    };
type Observer = (view: CheckedInferenceViewObservation) => void;
interface Registration {
  readonly observer: Observer;
  readonly limits: CheckedInferenceViewLimits;
}
let active: Registration | undefined;
let delivering = false;
const isThenable = (value: unknown): boolean =>
  value !== null && (typeof value === 'object' || typeof value === 'function') && typeof (value as { then?: unknown }).then === 'function';

/** Jobs enroll at creation and retain this callback when resumed after the synchronous scope. */
export function observeCheckedInferenceViews<T>(observer: Observer, run: () => T, input: Partial<CheckedInferenceViewLimits> = {}): T {
  if (active || delivering) throw Error('Nested checked inference observation');
  if (typeof observer !== 'function') throw Error('Invalid checked inference observer');
  const limits: { -readonly [Key in keyof CheckedInferenceViewLimits]: number } = { ...CHECKED_INFERENCE_VIEW_LIMITS };
  for (const key of Object.keys(input)) {
    if (!Object.hasOwn(limits, key)) throw Error('Invalid checked inference capture limit');
    const name = key as keyof CheckedInferenceViewLimits;
    const value = input[name]!;
    if (!Number.isSafeInteger(value) || value < 0 || value > limits[name]) throw Error('Invalid checked inference capture limit');
    limits[name] = value;
  }
  active = { observer, limits: Object.freeze(limits) };
  try {
    const value = run();
    if (isThenable(value)) throw Error('Checked inference observation is synchronous');
    return value;
  } finally {
    active = undefined;
  }
}
class CaptureFailure extends Error {
  constructor(
    readonly reason: 'capture-limit' | 'invalid-data',
    readonly limit?: keyof CheckedInferenceViewLimits,
  ) {
    super(reason);
  }
}
function requireLimit(value: number, name: keyof CheckedInferenceViewLimits, limits: CheckedInferenceViewLimits): void {
  if (value > limits[name]) throw new CaptureFailure('capture-limit', name);
}
/** Expanded occurrences are charged directly; shared subtrees cannot bypass depth or content bounds. */
function scanData(roots: readonly unknown[], limits: CheckedInferenceViewLimits) {
  let occurrences = 0,
    structuralBytes = 0;
  const ancestors = new Set<object>();
  const bytes = (count: number) => {
    structuralBytes += count;
    requireLimit(structuralBytes, 'structuralBytes', limits);
  };
  const visit = (value: unknown, depth: number): void => {
    requireLimit(++occurrences, 'occurrences', limits);
    requireLimit(depth, 'depth', limits);
    if (typeof value === 'string') return bytes(2 * value.length + 8);
    if (typeof value === 'bigint') return bytes(2 * value.toString().length + 8);
    if (value === null || value === undefined || typeof value === 'boolean') return bytes(8);
    if (typeof value === 'number' && Number.isFinite(value)) return bytes(8);
    if (typeof value !== 'object' || ancestors.has(value)) throw new CaptureFailure('invalid-data');
    const array = Array.isArray(value),
      prototype = Object.getPrototypeOf(value);
    if (prototype !== (array ? Array.prototype : Object.prototype) && (array || prototype !== null))
      throw new CaptureFailure('invalid-data');
    if (Object.getOwnPropertySymbols(value).length) throw new CaptureFailure('invalid-data');
    if (array) requireLimit(value.length, 'occurrences', limits);
    ancestors.add(value);
    bytes(16);
    let entries = 0;
    for (const key in value) {
      if (!Object.hasOwn(value, key)) throw new CaptureFailure('invalid-data');
      const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
      if (!('value' in descriptor)) throw new CaptureFailure('invalid-data');
      if (array && key !== String(entries)) throw new CaptureFailure('invalid-data');
      bytes(2 * key.length + 8);
      visit(descriptor.value, depth + 1);
      entries++;
    }
    if ((array && entries !== value.length) || Object.getOwnPropertyNames(value).length !== entries + (array ? 1 : 0))
      throw new CaptureFailure('invalid-data');
    ancestors.delete(value);
  };
  for (const root of roots) visit(root, 0);
  return { occurrences, structuralBytes };
}
export interface CheckedInferenceViewRecorder {
  /** A precreated pending observed job cannot execute inside another observer callback. */
  beforeResume(): void;
  discovered(workspace: InferenceWorkspace, request: Request, limits: SearchLimits, input: DiscoveryInput): void;
  /** Stage the bounded fork before retainWorkspace exposes the mutable source. No external callback. */
  prepare(workspace: InferenceWorkspace): void;
  /** Called after createSearchJob caches the completed mathematical result. */
  deliver(result: SearchResult<SchoolRenderPlan>): void;
  /** Release staged records if source execution throws before completion. */
  discard(): void;
}

/** Internal job binding; no observer means no metadata enumeration, content scan or extra fork. */
export function bindCheckedInferenceViewObservation(hasWorkspace: boolean): CheckedInferenceViewRecorder | undefined {
  if (delivering) throw Error('Reentrant checked inference observation');
  const registration = active;
  if (!registration || !hasWorkspace) return undefined;
  const { observer, limits: captureLimits } = registration;
  let phase:
    | {
        workspace: InferenceWorkspace;
        facts: readonly Claim[];
        edges: readonly InferenceTemplate[];
        source: CapturedView['source'];
        discovery: DiscoveryEvidence;
        slots: number;
      }
    | undefined;
  let staged: Omit<CapturedView, 'completed'> | undefined;
  let failure: Omit<Extract<CheckedInferenceViewObservation, { status: 'inconclusive' }>, 'completed'> | undefined;
  let delivered = false;
  const refuse = (error: unknown) => {
    if (!(error instanceof CaptureFailure)) throw error;
    failure = Object.freeze({ status: 'inconclusive', reason: error.reason, limit: error.limit });
    phase = undefined;
  };
  return {
    beforeResume() {
      if (delivering) throw Error('Reentrant checked inference observation');
    },
    discovered(workspace, request, limits, input) {
      if (phase || failure) throw Error('Repeated inference discovery boundary');
      try {
        requireLimit(workspace.facts.length, 'facts', captureLimits);
        requireLimit(workspace.edges.length, 'templates', captureLimits);
        requireLimit(Math.max(workspace.registry.length, request.rules.length), 'rules', captureLimits);
        let slots = 0;
        for (const edge of workspace.edges) {
          slots += edge.premises.length + edge.outputs.length;
          requireLimit(slots, 'slots', captureLimits);
        }
        phase = {
          workspace,
          facts: workspace.facts,
          edges: workspace.edges,
          slots,
          source: Object.freeze({
            authority: request.authority,
            goal: request.goal,
            goalPolicy: request.goalPolicy,
            planId: request.planId,
            discoveryRules: request.rules,
            limits: Object.freeze({ ...limits }),
          }),
          discovery: immutable({
            stopped: input.stopped,
            caps: [...input.caps].sort(),
            counters: { ...input.counters },
            available: [...input.available],
            pendingTemplates: [...input.pending].map((inference) => ({
              inference,
              reason: input.failures.get(inference) ?? 'unavailable-premise',
            })),
            pendingRules: input.agenda().pendingRules ?? [],
            inheritedTemplates: input.inheritedTemplates,
          }),
        };
      } catch (error) {
        refuse(error);
      }
    },
    prepare(workspace) {
      if (!phase || failure) return;
      const boundary = phase;
      if (workspace !== boundary.workspace || workspace.facts !== boundary.facts || workspace.edges !== boundary.edges) {
        failure = Object.freeze({ status: 'inconclusive', reason: 'view-changed' });
        phase = undefined;
        return;
      }
      try {
        const metadata = workspace.registry.map(({ id, revision, cost, chapter, family, print }) => ({
          id,
          revision,
          cost,
          chapter,
          family,
          print,
        }));
        const weight = scanData(
          [workspace.snapshot, workspace.context, boundary.facts, boundary.edges, metadata, boundary.discovery],
          captureLimits,
        );
        if (!workspace.matches(workspace.snapshot, workspace.context, workspace.registry, boundary.source.authority)) {
          failure = Object.freeze({ status: 'inconclusive', reason: 'source-mismatch' });
          phase = undefined;
          return;
        }
        const fork = workspace.fork();
        staged = Object.freeze({
          status: 'captured',
          workspace: fork,
          facts: fork.facts,
          edges: fork.edges,
          source: boundary.source,
          discovery: boundary.discovery,
          coverage: Object.freeze({
            archive: 'captured-complete',
            discovery: boundary.discovery.stopped || boundary.discovery.caps.length ? 'prefix' : 'unknown',
            generation: 'unknown',
          }),
          capture: Object.freeze({ facts: fork.facts.length, templates: fork.edges.length, slots: boundary.slots, ...weight }),
        });
        phase = undefined;
      } catch (error) {
        refuse(error);
      }
    },
    discard() {
      delivered = true;
      staged = undefined;
      phase = undefined;
      failure = undefined;
    },
    deliver(result) {
      if (delivered) return;
      if (delivering) throw Error('Reentrant checked inference observation');
      delivered = true;
      const completed = Object.freeze({
        status: result.status,
        ...(result.status === 'proved' ? { search: result.search } : { reason: result.reason }),
        stats: result.stats,
      });
      const value: CheckedInferenceViewObservation | undefined = staged
        ? Object.freeze({ ...staged, completed })
        : failure && Object.freeze({ ...failure, completed });
      staged = undefined;
      phase = undefined;
      if (!value) return;
      delivering = true;
      try {
        if (isThenable(observer(value))) throw Error('Checked inference observer is synchronous');
      } finally {
        delivering = false;
      }
    },
  };
}
