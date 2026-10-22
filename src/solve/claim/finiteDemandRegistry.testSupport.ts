/** Test-only reference for immutable read-family seals and paid atomic registration. */
import { factShape } from './factShape';
import { compare, factKey, immutable, isImmutableData, stableKey } from './identity';
import type { BackwardObligation, FactEntry, FactRevision, RuleId, RuleView } from './types';
import type { RuleDemand } from '../planning/demandTypes';

export type FiniteDemandHints = Pick<
  RuleView,
  | 'requestedBindings'
  | 'requestedLines'
  | 'requestedLengthRatios'
  | 'requestedParallelBindings'
  | 'requestedTriangles'
  | 'requestedTriangleScope'
  | 'requestedPolygons'
>;
export interface FiniteDemandAlternative extends RuleDemand {
  readonly conditions?: BackwardObligation['conditions'];
}
export interface DemandFamilyInput {
  readonly symbolicProgram: string;
  readonly graphNamespace: string;
  readonly revision: number;
  readonly id: string;
  readonly version: string;
  readonly rule: { readonly id: RuleId; readonly revision: 1 };
  /** Raw literal bindings and ordered roles, including repeated premises. */
  readonly alternatives: readonly FiniteDemandAlternative[];
  /** The complete original hint frame, not hints recomputed from one partial row. */
  readonly hints: FiniteDemandHints;
  readonly readFamily: {
    readonly kind: 'complete-declared';
    readonly factoryId: string;
    readonly factoryVersion: string;
    readonly key: string;
    /** Complete conservative reads, including reads outside one binding's premises. */
    readonly shapes: readonly string[];
  };
}
declare const sealedFamily: unique symbol;
export interface SealedDemandFamily extends DemandFamilyInput {
  readonly [sealedFamily]: true;
  readonly manifest: 'sealed-demand-family-v1';
  readonly validation: 'structural-coverage-only';
  readonly selectorCoverage: 'unaudited';
  readonly fingerprint: string;
}
const sealed = new WeakSet<object>();
export type FiniteDemandWork = 'seal' | 'registration' | 'catch-up';
export type FiniteDemandSpend = (phase: FiniteDemandWork) => boolean;

/**
 * Charge before copying/serializing data, including repeated occurrences of shared branches.
 * Counting occurrences bounds the expanded identity too; a shared DAG is not a free tree expansion.
 */
function readData(value: unknown, spend: FiniteDemandSpend, ancestors = new Set<object>()): boolean {
  if (!spend('seal')) return false;
  if (!value || typeof value !== 'object') {
    if (typeof value === 'function' || typeof value === 'symbol') throw Error('Demand family requires plain data');
    return true;
  }
  const prototype = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) throw Error('Demand family requires plain data');
  if (ancestors.has(value)) throw Error('Cyclic demand family');
  ancestors.add(value);
  for (const key in value) {
    if (!Object.hasOwn(value, key)) continue;
    if (!readData((value as Record<string, unknown>)[key], spend, ancestors)) return false;
  }
  ancestors.delete(value);
  return true;
}

/**
 * This seal checks structural coverage and ownership. Its factory coverage declaration remains
 * a trusted factory obligation; neither a string nor this seal proves selector completeness.
 * A failed charge publishes no handle. Collecting families never enter the registry.
 */
export function sealDemandFamily(input: DemandFamilyInput, spend: FiniteDemandSpend): SealedDemandFamily | null {
  if (!readData(input, spend)) return null;
  const { symbolicProgram, graphNamespace, revision, id, version, rule, alternatives, hints, readFamily } = input;
  if (
    !symbolicProgram ||
    !graphNamespace ||
    !id ||
    !version ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    rule.revision !== 1 ||
    readFamily.kind !== 'complete-declared' ||
    !readFamily.factoryId ||
    !readFamily.factoryVersion ||
    !readFamily.key
  )
    throw Error('Invalid demand family identity');
  const shapes = new Set(readFamily.shapes);
  if (shapes.size !== readFamily.shapes.length || [...shapes].some((shape) => !shape)) throw Error('Invalid demand family reads');
  const bindings = new Set<string>();
  for (const alternative of alternatives) {
    if (alternative.binding.kind !== rule.id) throw Error('Demand family rule mismatch');
    bindings.add(stableKey(alternative.binding));
    for (const premise of alternative.facts) {
      if (!shapes.has(factShape(premise))) throw Error('Demand family omits a premise read');
    }
  }
  const requested = new Set(hints.requestedBindings?.map(stableKey));
  if (requested.size !== bindings.size || [...bindings].some((binding) => !requested.has(binding))) {
    throw Error('Demand family omits or widens requested bindings');
  }
  const payload = immutable({
    symbolicProgram,
    graphNamespace,
    revision,
    id,
    version,
    rule,
    alternatives,
    hints: {
      requestedBindings: hints.requestedBindings,
      requestedLines: hints.requestedLines,
      requestedLengthRatios: hints.requestedLengthRatios,
      requestedParallelBindings: hints.requestedParallelBindings,
      requestedTriangles: hints.requestedTriangles,
      requestedTriangleScope: hints.requestedTriangleScope,
      requestedPolygons: hints.requestedPolygons,
    },
    readFamily,
  });
  const family = immutable({
    ...payload,
    manifest: 'sealed-demand-family-v1' as const,
    validation: 'structural-coverage-only' as const,
    selectorCoverage: 'unaudited' as const,
    fingerprint: stableKey(payload),
  }) as SealedDemandFamily;
  sealed.add(family);
  return family;
}

export interface FiniteFamilyRegistration {
  readonly family: SealedDemandFamily;
  readonly queryGeneration: number;
  /** Exact immutable current-index capture, in the original index's FactKey order. */
  readonly facts: readonly FactEntry[];
  readonly factRevision: FactRevision;
}
declare const registrationToken: unique symbol;
export interface PreparedFiniteFamily {
  readonly [registrationToken]: true;
  readonly family: SealedDemandFamily;
  readonly facts: readonly FactEntry[];
  readonly factRevision: FactRevision;
}
export type FiniteFamilyPreparation =
  | { readonly kind: 'prepared'; readonly token: PreparedFiniteFamily }
  | { readonly kind: 'already-registered'; readonly registration: FiniteFamilyRegistration }
  | { readonly kind: 'capped' };
export type FiniteFamilyCapture = (shapes: readonly string[], spend: () => boolean) => readonly FactEntry[] | null;
export interface FiniteFamilyFactSource {
  readonly capture: FiniteFamilyCapture;
  /** Identity of the existing search-local index revision, read in constant time. */
  readonly revision: () => FactRevision;
}

/**
 * Bookkeeping only: no second fact index, selector, or scheduler. The agenda preallocates its jobs
 * and subscribers after prepare, calls commit before publishing them, and publishes synchronously
 * with no intervening callbacks or engine turns. A rejected commit must publish no jobs. Failed
 * preparation consumes attempted work but publishes neither a family nor a generation.
 */
export function createFiniteDemandRegistry(
  identity: { readonly symbolicProgram: string; readonly graphNamespace: string },
  source: FiniteFamilyFactSource,
) {
  const { symbolicProgram, graphNamespace } = identity;
  if (!symbolicProgram || !graphNamespace) throw Error('Invalid finite demand registry identity');
  const capture = source.capture,
    revision = source.revision;
  const registrations = new Map<string, FiniteFamilyRegistration>();
  const prepared = new WeakMap<
    object,
    {
      readonly generation: number;
      readonly source: FiniteFamilyFactSource;
      readonly capture: FiniteFamilyCapture;
      readonly revision: () => FactRevision;
      readonly factRevision: FactRevision;
    }
  >();
  let queryGeneration = 0;
  return {
    prepare(family: SealedDemandFamily, spend: FiniteDemandSpend): FiniteFamilyPreparation {
      if (source.capture !== capture || source.revision !== revision) throw Error('Changed finite family fact source');
      if (!sealed.has(family)) throw Error('Unsealed demand family');
      if (family.symbolicProgram !== symbolicProgram || family.graphNamespace !== graphNamespace) throw Error('Foreign demand family');
      const previous = registrations.get(family.id);
      if (previous) {
        if (previous.family.fingerprint !== family.fingerprint) throw Error('Sealed demand family conflict');
        return { kind: 'already-registered', registration: previous };
      }
      if (!spend('registration')) return { kind: 'capped' };
      // Reserve one subscriber directory entry per distinct read and one job/ordered-role entry.
      for (const _shape of family.readFamily.shapes) if (!spend('registration')) return { kind: 'capped' };
      for (const alternative of family.alternatives) {
        if (!spend('registration')) return { kind: 'capped' };
        for (const _premise of alternative.facts) if (!spend('registration')) return { kind: 'capped' };
      }
      if (!spend('catch-up')) return { kind: 'capped' };
      const factRevision = revision.call(source);
      if (!isImmutableData(factRevision)) throw Error('Invalid finite family fact revision');
      const facts = capture.call(source, family.readFamily.shapes, () => spend('catch-up'));
      if (!facts) return { kind: 'capped' };
      if (!Object.isFrozen(facts)) throw Error('Invalid finite family fact capture');
      const shapes = new Set(family.readFamily.shapes);
      let previousKey: string | undefined;
      for (const entry of facts) {
        if (!spend('catch-up')) return { kind: 'capped' };
        if (
          !isImmutableData(entry) ||
          !isImmutableData(entry.claim) ||
          entry.key !== factKey(entry.claim) ||
          !shapes.has(factShape(entry.claim)) ||
          (previousKey !== undefined && compare(previousKey, entry.key) >= 0)
        )
          throw Error('Invalid finite family fact capture');
        previousKey = entry.key;
      }
      if (!spend('catch-up')) return { kind: 'capped' };
      if (source.capture !== capture || source.revision !== revision || revision.call(source) !== factRevision)
        throw Error('Changed finite family fact source');
      const token = Object.freeze({ family, facts: immutable(facts), factRevision }) as PreparedFiniteFamily;
      prepared.set(token, { generation: queryGeneration, source, capture, revision, factRevision });
      return { kind: 'prepared', token };
    },
    commit(token: PreparedFiniteFamily): FiniteFamilyRegistration {
      const pending = prepared.get(token);
      if (!pending || pending.generation !== queryGeneration) throw Error('Stale finite family registration');
      if (
        pending.source.capture !== pending.capture ||
        pending.source.revision !== pending.revision ||
        pending.revision.call(pending.source) !== pending.factRevision
      )
        throw Error('Changed finite family fact source');
      prepared.delete(token);
      if (registrations.has(token.family.id)) throw Error('Duplicate finite family commit');
      const registration = Object.freeze({
        family: token.family,
        facts: token.facts,
        factRevision: token.factRevision,
        queryGeneration: queryGeneration + 1,
      });
      registrations.set(token.family.id, registration);
      queryGeneration++;
      return registration;
    },
    diagnostics() {
      return { queryGeneration, registeredFamilies: registrations.size };
    },
  };
}
