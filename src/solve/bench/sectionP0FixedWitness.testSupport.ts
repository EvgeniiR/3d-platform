/** Fixed-certificate consumer over a live canonical capture. No search or new proof authority. */
import { immutable } from '../claim/identity';
import { selectedSectionProfileView, type SelectedSectionProfile } from './selectedSectionWitness';
import {
  captureSectionP0Canonical,
  materializeSectionP0Witness,
  sectionP0RawKey,
  type SectionP0Catalogue,
  type SectionP0MaterializationLimits,
  type SectionP0Wire,
  type SectionP0Witness,
} from './sectionP0Bridge.testSupport';

export interface SectionP0NecessaryBound {
  readonly lowerBound: number;
  readonly necessityTrace: readonly {
    readonly requiredRawFact: string;
    readonly completeProducers: readonly string[];
    readonly forcedInstance?: string;
    readonly newRequiredPremises?: readonly string[];
  }[];
  readonly disjointCuts: readonly {
    readonly requiredRawFact: string;
    readonly producers: readonly string[];
    readonly resources: readonly string[];
  }[];
}
const BOUND_WORK = 1_000_000;
const BOUND_BYTES = 8 * 1024 * 1024;
class FixedStop extends Error {
  constructor(
    readonly status: 'inconclusive' | 'unsupported',
    reason: string,
  ) {
    super(reason);
  }
}
function requireFixed(value: unknown, reason: string): asserts value {
  if (!value) throw new FixedStop('unsupported', reason);
}
export type SectionP0BoundCheck =
  | { readonly status: 'checked-bound'; readonly lowerBound: number; readonly work: number; readonly bytes: number }
  | { readonly status: 'inconclusive' | 'unsupported'; readonly reason: string; readonly work: number; readonly bytes: number };

/** Independently checks complete producer necessity and disjoint unit-resource cuts. */
export function checkSectionP0NecessaryBound(catalogue: SectionP0Catalogue, certificate: SectionP0NecessaryBound): SectionP0BoundCheck {
  let work = 0,
    bytes = 0;
  const tick = () => {
    if (++work > BOUND_WORK) throw new FixedStop('inconclusive', 'bound:work');
  };
  const retain = (amount: number) => {
    if (amount > BOUND_BYTES - bytes) throw new FixedStop('inconclusive', 'bound:bytes');
    bytes += amount;
  };
  const key = (value: unknown) => sectionP0RawKey(value, tick, { reserve: retain, maxArray: 4096, maxFields: 4096, maxString: 4096 });
  const same = (a: unknown, b: unknown) => key(a) === key(b);
  try {
    key(catalogue);
    const encoded = key(certificate);
    requireFixed(
      Object.keys(certificate).every((field) => ['lowerBound', 'necessityTrace', 'disjointCuts'].includes(field)),
      'Unknown bound certificate field',
    );
    requireFixed(catalogue.instances.length <= 229 && catalogue.roots.length === 1, 'Outside canonical bound envelope');
    requireFixed(certificate.necessityTrace.length <= 265 && certificate.disjointCuts.length <= 229, 'Outside bound certificate envelope');
    requireFixed(Number.isSafeInteger(certificate.lowerBound) && certificate.lowerBound >= 0, 'Invalid lower bound');
    retain(2 * encoded.length);
    retain(96 * catalogue.instances.length + 128 * certificate.necessityTrace.length + 96 * certificate.disjointCuts.length);
    const captured = immutable(certificate),
      instances = new Map(catalogue.instances.map((entry) => [entry.id, entry]));
    requireFixed(instances.size === catalogue.instances.length, 'Duplicate catalogue instance');
    const producers = new Map<string, Set<string>>();
    const coreOwners = new Set<string>();
    for (const entry of catalogue.instances) {
      tick();
      requireFixed(entry.ports.length === entry.outputs.length && entry.ports.every((port) => port.length === 0), 'Nonzero port charge');
      requireFixed(entry.core.length === Number(entry.metadata.rule !== 'source.admit'), 'Changed unit instance convention');
      for (const resource of entry.core) {
        requireFixed(catalogue.weights[resource] === 1 && !coreOwners.has(resource), 'Shared or nonunit instance resource');
        coreOwners.add(resource);
      }
      for (const output of entry.outputs) {
        tick();
        let owners = producers.get(output);
        if (!owners) {
          retain(96 + 2 * output.length);
          producers.set(output, (owners = new Set()));
        }
        retain(16);
        owners.add(entry.id);
      }
    }
    requireFixed(Object.keys(catalogue.weights).length === coreOwners.size, 'Foreign resource weights');
    const required = new Set(catalogue.roots),
      visited = new Set<string>();
    const complete = (fact: string) => [...(producers.get(fact) ?? [])].sort();
    for (const step of captured.necessityTrace) {
      tick();
      requireFixed(required.has(step.requiredRawFact) && !visited.has(step.requiredRawFact), 'Unjustified or repeated necessary fact');
      const owners = complete(step.requiredRawFact);
      requireFixed(owners.length > 0 && same(step.completeProducers, owners), 'Incomplete producer list');
      if (owners.length === 1) {
        const entry = instances.get(owners[0])!;
        requireFixed(
          step.forcedInstance === entry.id && same(step.newRequiredPremises, entry.hypotheses),
          'Invalid unique-producer implication',
        );
        entry.hypotheses.forEach((fact) => required.add(fact));
      } else requireFixed(step.forcedInstance === undefined && step.newRequiredPremises === undefined, 'Unproved forced producer');
      visited.add(step.requiredRawFact);
    }
    const used = new Set<string>();
    for (const cut of captured.disjointCuts) {
      tick();
      requireFixed(required.has(cut.requiredRawFact), 'Cut fact is not necessary');
      const owners = complete(cut.requiredRawFact);
      requireFixed(owners.length > 0 && same(cut.producers, owners), 'Incomplete cut producers');
      const resources = new Set<string>();
      for (const owner of owners) {
        const entry = instances.get(owner)!;
        requireFixed(entry.core.length === 1, 'A free producer defeats the cut');
        resources.add(entry.core[0]);
      }
      requireFixed(same(cut.resources, [...resources].sort()), 'Changed cut resources');
      for (const resource of resources) {
        requireFixed(!used.has(resource), 'Overlapping additive cuts');
        used.add(resource);
      }
    }
    requireFixed(captured.lowerBound === captured.disjointCuts.length, 'Unproved lower-bound total');
    return immutable({ status: 'checked-bound', lowerBound: captured.lowerBound, work, bytes });
  } catch (error) {
    return immutable({
      status: error instanceof FixedStop ? error.status : 'unsupported',
      reason: error instanceof Error ? error.message : String(error),
      work,
      bytes,
    });
  }
}

export type SectionP0FixedResult =
  | {
      readonly status: 'candidate-ready';
      readonly witness: SectionP0Witness;
      readonly lowerBound: number;
      readonly upperBound: number;
      readonly capturedCanonical: number;
      readonly canonicalCheckerCalls: 0;
      readonly bound: SectionP0BoundCheck;
    }
  | { readonly status: 'inconclusive' | 'unsupported'; readonly reason: string };

/** Source-bound composition; all successful results still require unchanged original replay and publication. */
export function prepareSectionP0FixedWitness(
  profile: SelectedSectionProfile,
  expected: SectionP0Catalogue,
  wire: SectionP0Wire,
  bound: SectionP0NecessaryBound,
  limits: Partial<SectionP0MaterializationLimits> = {},
): SectionP0FixedResult {
  let view: ReturnType<typeof selectedSectionProfileView> | undefined;
  try {
    view = selectedSectionProfileView(profile);
    const capture = captureSectionP0Canonical(profile);
    if (capture.status !== 'canonical-captured') return capture;
    let comparisonWork = 0,
      comparisonBytes = 0;
    const compareKey = (value: unknown) =>
      sectionP0RawKey(
        value,
        () => {
          if (++comparisonWork > BOUND_WORK) throw new FixedStop('inconclusive', 'catalogue:work');
        },
        {
          reserve: (bytes) => {
            if (bytes > BOUND_BYTES - comparisonBytes) throw new FixedStop('inconclusive', 'catalogue:bytes');
            comparisonBytes += bytes;
          },
          maxArray: 4096,
          maxFields: 4096,
          maxString: 4096,
        },
      );
    requireFixed(compareKey(capture.canonical) === compareKey(expected), 'Changed complete canonical catalogue');
    const checked = checkSectionP0NecessaryBound(capture.canonical, bound);
    if (checked.status !== 'checked-bound') return checked;
    const result = materializeSectionP0Witness(profile, capture.canonical, wire, limits);
    if (result.status !== 'materialized') return result;
    requireFixed(selectedSectionProfileView(profile) === view, 'Changed fixed-witness source');
    requireFixed(result.witness.ruleCount >= checked.lowerBound, 'Inconsistent lower and upper certificates');
    return immutable({
      status: 'candidate-ready',
      witness: result.witness,
      lowerBound: checked.lowerBound,
      upperBound: result.witness.ruleCount,
      capturedCanonical: capture.capturedCanonical,
      canonicalCheckerCalls: 0,
      bound: checked,
    });
  } catch (error) {
    try {
      if (view) requireFixed(selectedSectionProfileView(profile) === view, 'Changed fixed-witness source');
    } catch (changed) {
      error = changed;
    }
    const status =
      error && typeof error === 'object' && 'status' in error && error.status === 'inconclusive' ? 'inconclusive' : 'unsupported';
    return immutable({ status, reason: error instanceof Error ? error.message : String(error) });
  }
}
