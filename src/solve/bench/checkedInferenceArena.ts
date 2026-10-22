/** Engineering-only live observation consumer; no search, theorem, objective or publication authority. */
import { immutable, isImmutableData, stableKey } from '../claim/identity';
import {
  createFiniteSupportArenaCompiler,
  finiteSupportArenaView,
  type FiniteSupportArena,
  type FiniteSupportArenaLimits,
  type FiniteSupportArenaStats,
  FINITE_SUPPORT_ARENA_LIMITS,
} from '../claim/finiteSupportArena';
import type { CheckedInferenceViewObservation } from '../claim/inferenceViewObservation';
import { searchLimits } from '../claim/replay';
import type { SchoolContinuationPolicy } from '../claim/schoolRenderPlanTypes';
import type { RuleSpec, SearchRequest } from '../claim/types';

type Captured = Extract<CheckedInferenceViewObservation, { status: 'captured' }>;
type Request = SearchRequest<SchoolContinuationPolicy | undefined>;
export const CHECKED_ARENA_BRIDGE_LIMITS = Object.freeze({ work: 70_000, bytes: 1024 * 1024 });
export interface CheckedArenaBridgeStats {
  readonly work: number;
  /** Cumulative structural/content reservations, excluding borrowed evidence and VM/telemetry overhead. */
  readonly bytes: number;
  readonly facts: number;
  readonly templates: number;
  readonly outputOccurrences: number;
  readonly premiseReferences: number;
  readonly maxFullOutputs: number;
  readonly availableFacts: number;
  readonly unavailableFacts: number;
  readonly roots: number;
  readonly availableRoots: number;
  readonly unavailableRoots: number;
  readonly advances: number;
}
export type CheckedArenaBridgeResult = { readonly stats: CheckedArenaBridgeStats; readonly arenaStats?: FiniteSupportArenaStats } & (
  | {
      readonly status: 'compiled';
      readonly arena: FiniteSupportArena;
      /** Original live capability for later materialization/replay, never serialized authority. */
      readonly observation: Captured;
      readonly available: readonly boolean[];
      readonly rootFacts: readonly number[];
      readonly arenaStats: FiniteSupportArenaStats;
    }
  | {
      readonly status: 'inconclusive';
      readonly origin: 'capture' | 'bridge' | 'arena';
      readonly reason: string;
      readonly observation?: Captured;
      readonly arenaStats?: FiniteSupportArenaStats;
    }
  | { readonly status: 'unsupported'; readonly origin: 'source-pin' | 'arena' | 'configuration'; readonly reason: string }
);
export type CheckedArenaBridgePin =
  { readonly status: 'pinned'; consume(event: CheckedInferenceViewObservation): CheckedArenaBridgeResult } | CheckedArenaBridgeResult;
class BridgeLimit {
  constructor(readonly reason: 'work' | 'bytes') {}
}
class PinMismatch extends Error {}
const natural = (n: number) => Number.isSafeInteger(n) && n >= 0;

/**
 * Call before the source run, consume once after it returns and outside the observer scope.
 * This pins the emitted source/goal/limits tuple, not all SearchRequest options. The external
 * prospective manifest must separately freeze objective/presentation/retention and code provenance.
 */
export function createCheckedInferenceArenaConsumer(
  request: Request,
  options: {
    readonly limits?: Partial<Record<'work' | 'bytes', number>>;
    readonly arenaLimits?: Partial<FiniteSupportArenaLimits>;
  } = {},
): CheckedArenaBridgePin {
  const stats = {
    work: 0,
    bytes: 0,
    facts: 0,
    templates: 0,
    outputOccurrences: 0,
    premiseReferences: 0,
    maxFullOutputs: 0,
    availableFacts: 0,
    unavailableFacts: 0,
    roots: 0,
    availableRoots: 0,
    unavailableRoots: 0,
    advances: 0,
  };
  let measuredArena: FiniteSupportArenaStats | undefined;
  const limits: Record<'work' | 'bytes', number> = { ...CHECKED_ARENA_BRIDGE_LIMITS };
  const take = (kind: 'work' | 'bytes', amount = 1) => {
    if (amount > limits[kind] - stats[kind]) throw new BridgeLimit(kind);
    stats[kind] += amount;
  };
  const fail = (error: unknown): CheckedArenaBridgeResult =>
    error instanceof BridgeLimit
      ? { status: 'inconclusive', origin: 'bridge', reason: error.reason, arenaStats: measuredArena, stats: { ...stats } }
      : { status: 'unsupported', origin: 'source-pin', reason: String(error), arenaStats: measuredArena, stats: { ...stats } };
  const field = (object: object, key: string): unknown => {
    const prototype = Object.getPrototypeOf(object);
    if (prototype !== Object.prototype && prototype !== null) throw new PinMismatch('Rule metadata prototype');
    const descriptor = Object.getOwnPropertyDescriptor(object, key);
    if (descriptor && !('value' in descriptor)) throw new PinMismatch('Rule metadata accessor');
    return descriptor?.value;
  };
  // Projection is typed: callbacks never enter the owned data snapshot.
  const parts = (rule: RuleSpec) => {
    take('bytes', 384);
    const discovery = field(rule, 'discovery') as RuleSpec['discovery'];
    const bound = field(rule, 'boundDiscovery') as RuleSpec['boundDiscovery'];
    const kind = discovery && field(discovery, 'kind');
    if (discovery && kind !== 'fact-shapes' && kind !== 'finite-demands') throw new PinMismatch('Rule discovery kind');
    return {
      data: {
        id: field(rule, 'id'),
        revision: field(rule, 'revision'),
        cost: field(rule, 'cost'),
        family: field(rule, 'family'),
        chapter: field(rule, 'chapter'),
        print: field(rule, 'print'),
        backwardKinds: field(rule, 'backwardKinds'),
        discovery: discovery
          ? kind === 'fact-shapes'
            ? { kind, shapes: field(discovery, 'shapes') }
            : { kind, demands: field(discovery, 'demands'), gated: field(discovery, 'gated') }
          : undefined,
        boundVersion: bound && field(bound, 'version'),
      },
      functions: [
        field(rule, 'check'),
        field(rule, 'propose'),
        field(rule, 'backward'),
        field(rule, 'deferredDiscovery'),
        discovery && field(discovery, 'propose'),
        bound && field(bound, 'propose'),
      ],
    };
  };
  // Validate before ownership copying. Later comparisons walk the typed snapshot directly,
  // with work charges but no repeated serialization or immutable metadata copies.
  const scanMetadata = (root: unknown): void => {
    const active = new Set<object>();
    const scan = (value: unknown, depth: number): void => {
      take('work');
      if (depth > 64) throw new PinMismatch('Rule metadata depth');
      if (typeof value === 'string') return take('bytes', 16 + 2 * value.length);
      if (typeof value === 'bigint') return take('bytes', 16 + 2 * value.toString().length);
      if (value === undefined || value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)))
        return take('bytes', 24);
      if (typeof value !== 'object' || active.has(value)) throw new PinMismatch('Rule metadata is not plain data');
      const array = Array.isArray(value),
        prototype = Object.getPrototypeOf(value);
      if (prototype !== (array ? Array.prototype : Object.prototype) && (array || prototype !== null))
        throw new PinMismatch('Rule metadata prototype');
      if (array && value.length > limits.work - stats.work) throw new BridgeLimit('work');
      if (Object.getOwnPropertySymbols(value).length) throw new PinMismatch('Rule metadata symbols');
      take('bytes', 64);
      active.add(value);
      let count = 0;
      for (const key in value) {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (!descriptor || !('value' in descriptor) || (array && key !== String(count))) throw new PinMismatch('Rule metadata fields');
        take('bytes', 32 + 2 * key.length);
        scan(descriptor.value, depth + 1);
        count++;
      }
      if ((array && count !== value.length) || Object.getOwnPropertyNames(value).length !== count + Number(array))
        throw new PinMismatch('Sparse or hidden rule metadata');
      active.delete(value);
    };
    scan(root, 0);
  };
  const equalMetadata = (actual: unknown, expected: unknown): boolean => {
    take('work');
    if (actual === expected) return true;
    if (!actual || !expected || typeof actual !== 'object' || typeof expected !== 'object') return false;
    if (Array.isArray(actual) !== Array.isArray(expected)) return false;
    const array = Array.isArray(actual);
    if (array && (actual as unknown[]).length !== (expected as unknown[]).length) return false;
    const prototype = Object.getPrototypeOf(actual);
    if (prototype !== (array ? Array.prototype : Object.prototype) && (array || prototype !== null)) return false;
    if (Object.getOwnPropertySymbols(actual).length) return false;
    let count = 0;
    for (const key in expected) {
      const descriptor = Object.getOwnPropertyDescriptor(actual, key);
      if (!descriptor || !('value' in descriptor) || !equalMetadata(descriptor.value, (expected as Record<string, unknown>)[key]))
        return false;
      count++;
    }
    if (array && (actual as unknown[]).length !== count) return false;
    return Object.getOwnPropertyNames(actual).length === count + Number(array);
  };
  try {
    for (const key of Object.keys(options.limits ?? {})) {
      if (!Object.hasOwn(limits, key)) throw new PinMismatch('Unknown bridge limit');
      const name = key as 'work' | 'bytes',
        value = options.limits![name]!;
      if (!natural(value) || value > limits[name]) throw new PinMismatch('Invalid bridge limit');
      limits[name] = value;
    }
    const arenaLimits = Object.freeze({ ...options.arenaLimits });
    take('bytes', 64 + 24 * Object.keys(arenaLimits).length);
    for (const key of Object.keys(arenaLimits)) {
      if (!Object.hasOwn(FINITE_SUPPORT_ARENA_LIMITS, key)) throw new PinMismatch('Unknown arena limit');
      const name = key as keyof FiniteSupportArenaLimits;
      if (!natural(arenaLimits[name]!) || arenaLimits[name]! > FINITE_SUPPORT_ARENA_LIMITS[name])
        throw new PinMismatch('Invalid arena limit');
    }
    const workspace = request.workspace;
    if (!workspace) throw new PinMismatch('A checked workspace is required');
    const { snapshot, context, registry, namespace, authorized, matches, fork } = workspace;
    const inputFacts = workspace.facts,
      inputEdges = workspace.edges;
    const authority = request.authority,
      validate = authority.validate,
      goalCorner = authority.goalCorner,
      goal = request.goal,
      policy = request.goalPolicy,
      policyId = policy?.id,
      accept = policy?.accept,
      planId = request.planId;
    if (
      request.snapshot !== snapshot ||
      request.context !== context ||
      !isImmutableData(snapshot) ||
      !isImmutableData(context) ||
      registry.length > 512 ||
      request.rules.length > 512 ||
      !workspace.matches(snapshot, context, registry, authority)
    )
      throw new PinMismatch('Original owned source tuple required');
    const allocated = Object.freeze(searchLimits(request.limits, snapshot));
    if (allocated.depth < 1 || allocated.depth > 32) throw new PinMismatch('Original depth outside A language');
    const seal = (rule: RuleSpec) => {
      take('bytes', 128);
      const projected = parts(rule);
      scanMetadata(projected.data);
      return { rule, data: immutable(projected.data), functions: projected.functions };
    };
    take('bytes', 64 + 16 * (registry.length + request.rules.length));
    const full = registry.map(seal),
      focused = request.rules.map(seal);
    const same = (rule: RuleSpec, saved: ReturnType<typeof seal>) => {
      const projected = parts(rule);
      return equalMetadata(projected.data, saved.data) && projected.functions.every((fn, index) => fn === saved.functions[index]);
    };
    const current = () =>
      workspace.snapshot === snapshot &&
      workspace.context === context &&
      workspace.registry === registry &&
      workspace.namespace === namespace &&
      workspace.facts === inputFacts &&
      workspace.edges === inputEdges &&
      workspace.fork === fork &&
      workspace.authorized === authorized &&
      workspace.matches === matches &&
      authority.validate === validate &&
      authority.goalCorner === goalCorner &&
      policy?.id === policyId &&
      policy?.accept === accept &&
      registry.length === full.length &&
      full.every((saved, index) => registry[index] === saved.rule && same(registry[index], saved));
    let consumed = false;
    return {
      status: 'pinned',
      consume(event) {
        try {
          if (consumed) throw new PinMismatch('Observation already consumed');
          consumed = true;
          if (!current()) throw new PinMismatch('Original source pin changed');
          if (event.status === 'inconclusive')
            return { status: 'inconclusive', origin: 'capture', reason: `${event.reason}:${event.limit ?? ''}`, stats: { ...stats } };
          const observed = event.workspace;
          if (
            observed.snapshot !== snapshot ||
            observed.context !== context ||
            observed.registry !== registry ||
            observed.namespace !== namespace ||
            observed.facts !== event.facts ||
            observed.edges !== event.edges ||
            !observed.matches(snapshot, context, registry, authority) ||
            event.source.authority !== authority ||
            event.source.goal !== goal ||
            event.source.goalPolicy !== policy ||
            event.source.planId !== planId ||
            stableKey(event.source.limits) !== stableKey(allocated) ||
            event.source.discoveryRules.length !== focused.length ||
            !event.source.discoveryRules.every((rule, index) => same(rule, focused[index]))
          )
            throw new PinMismatch('Observed source/goal/limits tuple differs');
          if (event.facts.length > 512 || event.edges.length > 2048 || event.discovery.available.length > event.facts.length)
            throw new PinMismatch('Observed dimensions outside source envelope');
          take('work', event.facts.length);
          take('bytes', 64 + 8 * event.facts.length);
          const available = new Array<boolean>(event.facts.length).fill(false);
          stats.facts = event.facts.length;
          stats.templates = event.edges.length;
          for (const id of event.discovery.available) {
            take('work');
            if (!natural(id) || id >= available.length || available[id]) throw new PinMismatch('Invalid availability IDs');
            available[id] = true;
            stats.availableFacts++;
          }
          stats.unavailableFacts = stats.facts - stats.availableFacts;
          for (const edge of event.edges) {
            take('work');
            const outputs = edge.outputs.length,
              premises = edge.premises.length;
            if (outputs + premises > 65_536 - stats.outputOccurrences - stats.premiseReferences)
              throw new PinMismatch('Observed full slot envelope');
            take('work', outputs + premises);
            stats.outputOccurrences += outputs;
            stats.premiseReferences += premises;
            stats.maxFullOutputs = Math.max(stats.maxFullOutputs, outputs);
          }
          if (
            event.capture.facts !== stats.facts ||
            event.capture.templates !== stats.templates ||
            event.capture.slots !== stats.outputOccurrences + stats.premiseReferences
          )
            throw new PinMismatch('Capture census differs from complete view');
          const compiler = createFiniteSupportArenaCompiler(
            {
              workspace: observed,
              authority,
              goal,
              depth: allocated.depth,
              coverage: event.coverage,
              discoveryRuleIds: event.source.discoveryRules.map((rule) => rule.id),
              stop: {
                reason: event.discovery.stopped ? 'discovery-stopped' : 'discovery-not-certified-complete',
                pendingRules: event.discovery.pendingRules.length,
                caps: event.discovery.caps,
              },
            },
            arenaLimits,
          );
          let result = compiler.completion();
          while (result.status === 'running') {
            stats.advances++;
            result = compiler.advance(64);
          }
          measuredArena = result.stats;
          if (
            !current() ||
            observed.facts !== event.facts ||
            observed.edges !== event.edges ||
            !event.source.discoveryRules.every((rule, index) => same(rule, focused[index]))
          )
            throw new PinMismatch('Source pin changed during compilation');
          if (result.status === 'unsupported')
            return { status: 'unsupported', origin: 'arena', reason: result.reason, arenaStats: result.stats, stats: { ...stats } };
          if (result.status === 'inconclusive')
            return {
              status: 'inconclusive',
              origin: 'arena',
              reason: result.reason,
              observation: event,
              arenaStats: result.stats,
              stats: { ...stats },
            };
          const view = finiteSupportArenaView(result.arena);
          take('bytes', 24 + 8 * view.roots.length);
          const rootFacts: number[] = [];
          for (const id of view.roots) {
            take('work');
            const fact = view.families[id].fact;
            rootFacts.push(fact);
            stats.roots++;
            if (available[fact]) stats.availableRoots++;
            else stats.unavailableRoots++;
          }
          return {
            status: 'compiled',
            arena: result.arena,
            observation: event,
            available: Object.freeze(available),
            rootFacts: Object.freeze(rootFacts),
            arenaStats: result.stats,
            stats: { ...stats },
          };
        } catch (error) {
          return fail(error);
        }
      },
    };
  } catch (error) {
    return fail(error);
  }
}
