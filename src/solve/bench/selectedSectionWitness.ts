/** Engineering-only selected proof authority over freshly checked records; no arena, search or optimizer. */
import { appLocale } from '../../i18n/locale';
import { isImmutableData } from '../claim/identity';
import { captureFiniteSupportSource, FiniteSupportSourceInvalid } from '../claim/finiteSupportSource';
import { verifyFiniteSupportModel, type DirectFiniteSupportMembership, type FiniteSupportModel } from '../claim/finiteSupportModel';
import { sectionAreaValue } from '../sections/goalValue';
import {
  prepareSectionSourceValue,
  type SectionRootValueLimits,
  type SectionSourceValueView,
  type SectionValueSource,
} from '../sections/sectionSourceValueCore';
import {
  prepareSectionIncumbent,
  SectionIncumbentInterruption,
  type SectionIncumbentCoreRequest,
  type SectionIncumbentCoreView,
  type SectionIncumbentLimits,
} from '../sections/sectionIncumbentCore';
import { checkedSectionInferenceRecordsView, type CheckedSectionRecords } from './sectionInferenceArchive';

export interface SelectedSectionProfile {
  readonly profile: 'checked-section-source-value-v1';
}
export interface SelectedSectionWitness {
  readonly profile: 'current-source-section-witness-v1';
}
export interface SelectedSectionProfileView extends Omit<SectionSourceValueView, 'arena' | 'source'> {
  readonly source: SectionValueSource;
  readonly language: 'full-cooutput-ancestor-depth-v1';
  readonly compilation: 'not-performed';
}
export interface SelectedSectionWitnessView extends Omit<SectionIncumbentCoreView, 'rootProfile' | 'membership' | 'optimization'> {
  readonly profile: SelectedSectionProfile;
  readonly rootProfile: SelectedSectionProfileView;
  readonly membership: {
    readonly status: 'verified-original-source-language';
    readonly model: FiniteSupportModel;
    readonly height: number;
    readonly stats: DirectFiniteSupportMembership['stats'];
  };
  readonly optimization: 'not-authorized-by-selected-witness-alone';
}
export interface SelectedSectionProfileStats {
  readonly source: Readonly<{
    work: number;
    bytes: number;
    sourceSlots: number;
    roots: number;
    activeTemplates: number;
    activeOutputs: number;
    activePremises: number;
  }>;
  /** Fresh accessor validations are separate from source scanning and current policy work. */
  readonly validations: Readonly<{ calls: number; work: number; bytes: number }>;
}
const SOURCE_LIMITS = Object.freeze({ work: 2_000_000, bytes: 32 * 1024 * 1024 });
type SourceLimits = { readonly [K in keyof typeof SOURCE_LIMITS]: number };
class SelectedFailure extends Error {
  constructor(
    readonly status: 'unsupported' | 'inconclusive',
    reason: string,
  ) {
    super(reason);
  }
}
const profiles = new WeakMap<
  SelectedSectionProfile,
  {
    readonly view: SelectedSectionProfileView;
    readonly valid: () => boolean;
    readonly stats: () => SelectedSectionProfileStats;
  }
>();
const witnesses = new WeakMap<
  SelectedSectionWitness,
  {
    readonly view: SelectedSectionWitnessView;
    readonly valid: () => boolean;
    readonly runtime: unknown;
  }
>();
const failure = (error: unknown) => ({
  status:
    error instanceof SelectedFailure
      ? error.status
      : error instanceof SectionIncumbentInterruption
        ? ('inconclusive' as const)
        : ('unsupported' as const),
  reason: error instanceof FiniteSupportSourceInvalid ? error.reason : error instanceof Error ? error.message : String(error),
});

/** No mutable workspace or checked-record token escapes through this profile's public view. */
export function selectedSectionProfileView(profile: SelectedSectionProfile): SelectedSectionProfileView {
  const owned = profiles.get(profile);
  if (!owned || !owned.valid()) throw new SelectedFailure('unsupported', 'Unknown or changed selected section source profile');
  return owned.view;
}
/** Diagnostic counters only; this accessor neither validates nor grants current source authority. */
export function selectedSectionProfileStats(profile: SelectedSectionProfile): SelectedSectionProfileStats {
  const owned = profiles.get(profile);
  if (!owned) throw Error('Unknown selected section source profile');
  return owned.stats();
}
export function selectedSectionWitnessView(witness: SelectedSectionWitness): SelectedSectionWitnessView {
  const owned = witnesses.get(witness);
  if (!owned || !owned.valid()) throw new SelectedFailure('unsupported', 'Unknown or changed selected section witness');
  return owned.view;
}

/** Only the existing private checked-record accessor can supply this issuer's source. */
export function createSelectedSectionProfile(
  records: CheckedSectionRecords,
  options: {
    readonly depth?: number;
    readonly limits?: Partial<SourceLimits>;
    readonly valueLimits?: Partial<SectionRootValueLimits>;
  } = {},
):
  | { readonly status: 'certified'; readonly profile: SelectedSectionProfile; readonly stats: SelectedSectionProfileStats }
  | { readonly status: 'unsupported' | 'inconclusive'; readonly reason: string; readonly stats: SelectedSectionProfileStats } {
  const stats = { work: 0, bytes: 0, sourceSlots: 0, roots: 0, activeTemplates: 0, activeOutputs: 0, activePremises: 0 };
  const validations = { calls: 0, work: 0, bytes: 0 };
  const snapshotStats = (): SelectedSectionProfileStats =>
    Object.freeze({ source: Object.freeze({ ...stats }), validations: Object.freeze({ ...validations }) });
  try {
    const depth = options.depth ?? 32,
      limits = { ...SOURCE_LIMITS, ...options.limits };
    for (const key of Object.keys(limits) as (keyof typeof limits)[])
      if (!Object.hasOwn(SOURCE_LIMITS, key) || !Number.isSafeInteger(limits[key]) || limits[key] < 0 || limits[key] > SOURCE_LIMITS[key])
        throw new SelectedFailure('unsupported', 'Invalid selected source limit');
    if (!Number.isSafeInteger(depth) || depth < 1 || depth > 32) throw new SelectedFailure('unsupported', 'Invalid selected source depth');
    const validateRecords = () => {
      const result = checkedSectionInferenceRecordsView(records);
      validations.calls++;
      validations.work += result.stats.work;
      validations.bytes += result.stats.bytes;
      if (result.status !== 'current') throw new SelectedFailure(result.status, result.reason);
      if (result.records !== records) throw new SelectedFailure('unsupported', 'Foreign checked section source');
    };
    validateRecords();
    const workspace = records.workspace,
      { facts, edges, snapshot, context, registry, namespace } = workspace;
    if (facts.length > 512 || edges.length > 2048 || !Object.isFrozen(facts) || !Object.isFrozen(edges) || !isImmutableData(namespace))
      throw new SelectedFailure('unsupported', 'Outside selected source envelope');
    const take = (kind: 'work' | 'bytes', amount = 1) => {
      if (amount > limits[kind] - stats[kind]) throw new SelectedFailure('inconclusive', `source:${kind}`);
      stats[kind] += amount;
    };
    const goal = (claim: Parameters<typeof sectionAreaValue>[1]) => sectionAreaValue(records.recipe, claim) !== null;
    const scan = captureFiniteSupportSource(facts, edges, goal, take, stats);
    let scanned = scan.next();
    while (!scanned.done) scanned = scan.next();
    const { producers, rootFacts, demanded } = scanned.value;
    take('bytes', 192 + 48 * demanded.size);
    const demands = [];
    for (const fact of demanded) {
      take('work');
      for (const ref of producers[fact]) Object.freeze(ref);
      demands.push(Object.freeze({ fact, producers: Object.freeze(producers[fact]) }));
    }
    const source: SectionValueSource = Object.freeze({
      namespace,
      snapshot,
      context,
      registry,
      facts,
      sourceEdges: edges,
      depth,
      rootFacts: Object.freeze(rootFacts),
      demands: Object.freeze(demands),
    });
    const prepared = prepareSectionSourceValue(
      { source, input: records.input, planId: records.recipe.id, cycle: records.recipe.cycle },
      options.valueLimits,
    );
    if (prepared.status !== 'prepared') return { ...prepared, stats: snapshotStats() };
    const valid = () => {
      validateRecords();
      return workspace.facts === facts && workspace.edges === edges && prepared.valid();
    };
    if (!valid()) throw new SelectedFailure('unsupported', 'Selected source changed during value certification');
    take('bytes', 384);
    const view: SelectedSectionProfileView = Object.freeze({
      ...prepared.view,
      source,
      language: 'full-cooutput-ancestor-depth-v1',
      compilation: 'not-performed',
    });
    const profile: SelectedSectionProfile = Object.freeze({ profile: 'checked-section-source-value-v1' });
    profiles.set(profile, {
      view,
      valid,
      stats: snapshotStats,
    });
    return { status: 'certified', profile, stats: snapshotStats() };
  } catch (error) {
    return { ...failure(error), stats: snapshotStats() };
  }
}

export function embedSelectedSectionWitness(
  request: Omit<SectionIncumbentCoreRequest, 'rootProfile'> & { readonly profile: SelectedSectionProfile },
  overrides: Partial<SectionIncumbentLimits> = {},
):
  | { readonly status: 'embedded'; readonly witness: SelectedSectionWitness }
  | { readonly status: 'unsupported' | 'inconclusive'; readonly reason: string } {
  try {
    const profile = request.profile,
      rootProfile = selectedSectionProfileView(profile),
      locale = appLocale();
    const current = () => {
      try {
        return selectedSectionProfileView(profile) === rootProfile;
      } catch (error) {
        if (error instanceof SelectedFailure && error.status === 'inconclusive') throw new SectionIncumbentInterruption(error.message);
        throw error;
      }
    };
    let membership: Extract<DirectFiniteSupportMembership, { status: 'member' }> | undefined;
    const prepared = prepareSectionIncumbent(
      { ...request, rootProfile },
      {
        current,
        membership(model) {
          if (!current()) return { status: 'unsupported', reason: 'Selected source changed before membership' };
          const result = verifyFiniteSupportModel(rootProfile.source, model);
          if (!current()) return { status: 'unsupported', reason: 'Selected source changed during membership' };
          if (result.status !== 'member') return result;
          membership = result;
          return { status: 'accepted', evidence: result };
        },
      },
      overrides,
    );
    if (prepared.status !== 'prepared') return prepared;
    const valid = () => current() && appLocale() === locale;
    if (!membership || !valid()) throw new SelectedFailure('unsupported', 'Selected source/profile/locale changed during publication');
    const view: SelectedSectionWitnessView = Object.freeze({
      ...prepared.view,
      profile,
      rootProfile,
      membership: Object.freeze({
        status: 'verified-original-source-language',
        model: prepared.view.membership.model,
        height: membership.height,
        stats: Object.freeze({ ...membership.stats }),
      }),
      optimization: 'not-authorized-by-selected-witness-alone',
    });
    const witness: SelectedSectionWitness = Object.freeze({ profile: 'current-source-section-witness-v1' });
    witnesses.set(witness, { view, valid, runtime: prepared.runtime });
    return { status: 'embedded', witness };
  } catch (error) {
    return failure(error);
  }
}
