/** Fresh native Explorer source acquisition from actual same-world section proposals. */
import { immutable } from '../claim/identity';
import { finiteMetadataEnvelope } from '../claim/finitePlanCatalogue';
import type { SolveInput } from '../types';
import { canonicalFaces } from '../solveInputFaces';
import type { AreaAcquisitionLimits } from './areaProposalCursor';
import type { AreaCompositionDescriptor } from './areaProposalPool';
import {
  createSectionPlanAcquisition,
  ownsSectionPlanMaterialization,
  sectionPlanAcquisitionSourceFrame,
  sectionPlanAcquisitionAccounting,
  type SectionPlanAcquisition,
  type SectionPlanAcquisitionProgress,
} from './planAcquisition';
import { SECTION_AREA_PLANNERS } from './registry';
import {
  createNativeBoxProgramSource,
  nativeBoxProgramSourceView,
  NATIVE_BOX_PROGRAM_PROFILE,
  NATIVE_BOX_PROGRAM_SOURCE_LIMITS,
  type NativeBoxProgramSourceLimits,
  type NativeBoxProgramRecipeBinding,
  type NativeBoxProgramSource,
  type NativeBoxProgramSourceStats,
  type NativeBoxProgramCoverage,
} from './nativeBoxProgramSource';
import { NATIVE_BOX_PROGRAM_RULE_IDS } from './nativeProgramCatalogue';
import type { PreparedSectionTask } from './prepare';

export const NATIVE_SECTION_EXPLORATION_ACQUISITION_LIMITS = Object.freeze({
  inspections: 100_000,
  states: 10_000,
  constructionsPerFamily: 2048,
  compositions: 2048,
});
export const NATIVE_SECTION_EXPLORATION_SELECTION_WORK = 100_000;
type NativeSectionExplorationAcquisitionLimits = {
  readonly [K in keyof typeof NATIVE_SECTION_EXPLORATION_ACQUISITION_LIMITS]: number;
};
export interface NativeSectionExplorationSourceOptions {
  /** Parent accounting observes the genuine producer before any advance or materialization. */
  readonly observeAcquisition?: (acquisition: SectionPlanAcquisition, phase: 'created' | 'closing') => void;
  readonly checkpoint?: () => boolean;
  readonly acquisitionLimits?: Partial<NativeSectionExplorationAcquisitionLimits>;
  readonly selectionWork?: number;
  readonly sourceLimits?: Partial<NativeBoxProgramSourceLimits>;
}
interface NativeSectionExplorationSourceCoverage {
  readonly scope: 'selected-same-world-area-recipes';
  readonly selection: 'rectangle-and-fan' | 'rectangle-only';
  readonly recipes: readonly string[];
  readonly alternative: 'selected-proposal-not-yet-a-consumed-method' | 'absent-from-acquired-prefix';
  readonly generation: SectionPlanAcquisitionProgress;
  readonly source: NativeBoxProgramCoverage;
}
export type NativeSectionExplorationSourceResult =
  | {
      readonly status: 'ready';
      readonly source: NativeBoxProgramSource;
      readonly task: PreparedSectionTask;
      readonly coverage: NativeSectionExplorationSourceCoverage;
      readonly stats: NativeBoxProgramSourceStats;
      readonly selectionWork: number;
    }
  | {
      readonly status: 'unsupported' | 'inconclusive';
      readonly reason: string;
      readonly generation?: SectionPlanAcquisitionProgress;
      readonly selectionWork: number;
      readonly coverage?: NativeBoxProgramCoverage;
      readonly stats?: NativeBoxProgramSourceStats;
    };
class PreparationStop extends Error {}
const ORIGINAL = {
  createAcquisition: createSectionPlanAcquisition,
  acquisitionFrame: sectionPlanAcquisitionSourceFrame,
  acquisitionAccounting: sectionPlanAcquisitionAccounting,
  owns: ownsSectionPlanMaterialization,
  createSource: createNativeBoxProgramSource,
  sourceView: nativeBoxProgramSourceView,
  canonicalFaces,
  inputEnvelope: finiteMetadataEnvelope,
  planners: SECTION_AREA_PLANNERS,
  plannerMembers: Object.freeze([...SECTION_AREA_PLANNERS]),
};
function currentAuthority() {
  if (
    createSectionPlanAcquisition !== ORIGINAL.createAcquisition ||
    sectionPlanAcquisitionSourceFrame !== ORIGINAL.acquisitionFrame ||
    sectionPlanAcquisitionAccounting !== ORIGINAL.acquisitionAccounting ||
    ownsSectionPlanMaterialization !== ORIGINAL.owns ||
    createNativeBoxProgramSource !== ORIGINAL.createSource ||
    nativeBoxProgramSourceView !== ORIGINAL.sourceView ||
    canonicalFaces !== ORIGINAL.canonicalFaces ||
    finiteMetadataEnvelope !== ORIGINAL.inputEnvelope ||
    SECTION_AREA_PLANNERS !== ORIGINAL.planners ||
    SECTION_AREA_PLANNERS.length !== ORIGINAL.plannerMembers.length ||
    SECTION_AREA_PLANNERS.some((planner, index) => planner !== ORIGINAL.plannerMembers[index])
  )
    throw Error('Changed native exploration acquisition authority');
}
function optionFields(value: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value)))
    throw Error('Expected native exploration options data');
  const keys = Reflect.ownKeys(value);
  if (keys.length > allowed.length || keys.some((key) => typeof key !== 'string' || !allowed.includes(key)))
    throw Error('Unknown native exploration option');
  const result: Record<string, unknown> = {};
  for (const key of keys as string[]) {
    const field = Object.getOwnPropertyDescriptor(value, key);
    if (!field || !('value' in field) || !field.enumerable) throw Error('Native exploration options require own data fields');
    result[key] = field.value;
  }
  return result;
}
function captureOptions(value: NativeSectionExplorationSourceOptions): NativeSectionExplorationSourceOptions {
  const fields = optionFields(value, ['checkpoint', 'observeAcquisition', 'acquisitionLimits', 'selectionWork', 'sourceLimits']);
  if (fields.checkpoint !== undefined && typeof fields.checkpoint !== 'function') throw Error('Invalid native exploration checkpoint');
  if (fields.observeAcquisition !== undefined && typeof fields.observeAcquisition !== 'function')
    throw Error('Invalid native exploration acquisition observer');
  const numbers = (input: unknown, maximum: Readonly<Record<string, number>>) => {
    if (input === undefined) return undefined;
    const entries = optionFields(input, Object.keys(maximum));
    const result: Record<string, number> = {};
    for (const [key, number] of Object.entries(entries)) {
      if (typeof number !== 'number' || !Number.isSafeInteger(number) || number < 0 || number > maximum[key])
        throw Error('Invalid native exploration resource limit');
      result[key] = number;
    }
    return Object.freeze(result);
  };
  return Object.freeze({
    checkpoint: fields.checkpoint as (() => boolean) | undefined,
    observeAcquisition: fields.observeAcquisition as NativeSectionExplorationSourceOptions['observeAcquisition'],
    selectionWork: fields.selectionWork as number | undefined,
    acquisitionLimits: numbers(fields.acquisitionLimits, NATIVE_SECTION_EXPLORATION_ACQUISITION_LIMITS),
    sourceLimits: numbers(fields.sourceLimits, NATIVE_BOX_PROGRAM_SOURCE_LIMITS),
  }) as NativeSectionExplorationSourceOptions;
}

/** Selection observes complete proposal paths; only the later original checks can establish either method. */
export function prepareNativeSectionExplorationSource(
  input: SolveInput,
  options: NativeSectionExplorationSourceOptions = {},
): NativeSectionExplorationSourceResult {
  let acquisition: SectionPlanAcquisition | undefined;
  let generation: SectionPlanAcquisitionProgress | undefined;
  let selectionWork = 0;
  let sourceStats: NativeBoxProgramSourceStats | undefined;
  let captured: NativeSectionExplorationSourceOptions = {};
  let ceiling = NATIVE_SECTION_EXPLORATION_SELECTION_WORK;
  let parentStopped = false;
  const spend = () => {
    if (++selectionWork > ceiling) throw new PreparationStop('Native proposal selection work limit');
  };
  const checkpoint = () => {
    currentAuthority();
    if (parentStopped) throw new PreparationStop('Native source preparation interrupted');
    if (acquisition) ORIGINAL.acquisitionFrame(acquisition);
    let ready = true;
    try {
      ready = captured.checkpoint?.() ?? true;
    } catch {
      ready = false;
    }
    currentAuthority();
    if (!ready) {
      parentStopped = true;
      throw new PreparationStop('Native source preparation interrupted');
    }
    if (acquisition) ORIGINAL.acquisitionFrame(acquisition);
  };
  try {
    currentAuthority();
    captured = captureOptions(options);
    try {
      ORIGINAL.inputEnvelope(input);
    } catch (error) {
      if (
        error instanceof Error &&
        /^(Outside finite metadata (depth|string|vector|field|byte|object) envelope|Finite metadata bookkeeping envelope)$/.test(
          error.message,
        )
      )
        throw new PreparationStop(error.message);
      throw error;
    }
    const ownedInput = immutable(ORIGINAL.canonicalFaces(input));
    ceiling = captured.selectionWork ?? NATIVE_SECTION_EXPLORATION_SELECTION_WORK;
    if (!Number.isSafeInteger(ceiling) || ceiling < 0 || ceiling > NATIVE_SECTION_EXPLORATION_SELECTION_WORK)
      throw Error('Invalid native proposal selection limit');
    const limits: Partial<AreaAcquisitionLimits> = { ...NATIVE_SECTION_EXPLORATION_ACQUISITION_LIMITS };
    for (const [key, value] of Object.entries(captured.acquisitionLimits ?? {})) {
      const name = key as keyof typeof NATIVE_SECTION_EXPLORATION_ACQUISITION_LIMITS;
      if (
        !Object.hasOwn(NATIVE_SECTION_EXPLORATION_ACQUISITION_LIMITS, name) ||
        !Number.isSafeInteger(value) ||
        value! < 0 ||
        value! > NATIVE_SECTION_EXPLORATION_ACQUISITION_LIMITS[name]
      )
        throw Error('Invalid native acquisition limit');
      Object.assign(limits, { [name]: value });
    }
    checkpoint();
    const opened = ORIGINAL.createAcquisition(ownedInput, ORIGINAL.plannerMembers, {
      profile: 'section-area-cooperative-factors-v1',
      ceilings: limits,
    });
    if (opened.status !== 'ready') return Object.freeze({ status: 'unsupported' as const, reason: opened.reason, selectionWork });
    acquisition = opened.acquisition;
    captured.observeAcquisition?.(acquisition, 'created');
    checkpoint();
    generation = acquisition.progress();
    while (generation.state === 'running') {
      checkpoint();
      generation = acquisition.advance(128);
    }
    checkpoint();
    const factors = acquisition.factors(),
      allowed = new Set(NATIVE_BOX_PROGRAM_RULE_IDS);
    const describe = (descriptor: AreaCompositionDescriptor) => {
      spend();
      const header = factors.headers[descriptor.header];
      if (!header.ruleIds.every((id) => allowed.has(id))) return null;
      const kinds = new Set<string>();
      let prefix = descriptor.prefix,
        demands = 0;
      while (prefix >= 0) {
        spend();
        const node = factors.prefixes[prefix];
        kinds.add(factors.blocks[node.block].binding.kind);
        prefix = node.parent;
        demands++;
      }
      return { descriptor, kinds, demands };
    };
    const rows = factors.compositions.map(describe).filter((row): row is NonNullable<typeof row> => row !== null);
    const rectangle = rows.find((row) => row.kinds.has('section.area-rectangle'));
    if (!rectangle)
      return Object.freeze({
        status: generation.area.areaExhausted ? ('unsupported' as const) : ('inconclusive' as const),
        reason: 'No admitted rectangle proposal in the acquired prefix',
        generation,
        selectionWork,
      });
    const fan = rows
      .filter((row) => row.descriptor.world === rectangle.descriptor.world && row.kinds.has('section.area-fan'))
      .sort((a, b) => a.demands - b.demands || a.descriptor.handle.id - b.descriptor.handle.id)[0];
    const members: NativeBoxProgramRecipeBinding[] = [];
    for (const row of fan ? [rectangle, fan] : [rectangle]) {
      checkpoint();
      const result = acquisition.materialize(row.descriptor.handle);
      generation = acquisition.progress();
      if (result.status !== 'ready')
        return Object.freeze({
          status: result.status === 'rejected' ? ('unsupported' as const) : ('inconclusive' as const),
          reason: `Native proposal materialization: ${result.reason}`,
          generation,
          selectionWork,
        });
      if (!ORIGINAL.owns(acquisition, result.task, row.descriptor.handle)) throw Error('Foreign native proposal materialization');
      members.push(Object.freeze({ task: result.task, handle: row.descriptor.handle }));
    }
    const assertMembers = () => {
      currentAuthority();
      if (parentStopped) throw new PreparationStop('Native source preparation interrupted');
      ORIGINAL.acquisitionFrame(acquisition!);
      if (members.some(({ task, handle }) => !ORIGINAL.owns(acquisition!, task, handle))) throw Error('Changed native proposal membership');
    };
    const duringIssuance = () => {
      assertMembers();
      try {
        checkpoint();
      } catch (error) {
        if (error instanceof PreparationStop) return false;
        throw error;
      }
      assertMembers();
      return true;
    };
    const made = ORIGINAL.createSource({
      task: members[0].task,
      profile: NATIVE_BOX_PROGRAM_PROFILE,
      checkpoint: duringIssuance,
      limits: captured.sourceLimits,
      ...(members.length === 2
        ? {
            bindings: {
              acquisition,
              members: members as unknown as readonly [NativeBoxProgramRecipeBinding, NativeBoxProgramRecipeBinding],
            },
          }
        : {}),
    });
    sourceStats = made.stats;
    assertMembers();
    generation = acquisition.progress();
    if (made.status !== 'ready') return Object.freeze({ ...made, generation, selectionWork });
    const read = ORIGINAL.sourceView(made.source, {
      checkpoint: duringIssuance,
      limits: {
        work: (captured.sourceLimits?.work ?? NATIVE_BOX_PROGRAM_SOURCE_LIMITS.work) - made.stats.work,
        bytes: (captured.sourceLimits?.bytes ?? NATIVE_BOX_PROGRAM_SOURCE_LIMITS.bytes) - made.stats.bytes,
      },
    });
    sourceStats = read.stats;
    assertMembers();
    generation = acquisition.progress();
    if (read.status !== 'ready') return Object.freeze({ ...read, generation, selectionWork });
    // The independently checked source now owns immutable data; no cancelled acquisition grants its enduring authority.
    const coverage = immutable({
      scope: 'selected-same-world-area-recipes' as const,
      selection: fan ? ('rectangle-and-fan' as const) : ('rectangle-only' as const),
      recipes: members.map(({ task }) => task.plans[0].recipe.id),
      alternative: fan ? ('selected-proposal-not-yet-a-consumed-method' as const) : ('absent-from-acquired-prefix' as const),
      generation,
      source: made.coverage,
    });
    return Object.freeze({
      status: 'ready' as const,
      source: made.source,
      task: read.view.task,
      coverage,
      stats: read.stats,
      selectionWork,
    });
  } catch (error) {
    if (acquisition) generation = ORIGINAL.acquisitionAccounting(acquisition) ?? generation;
    return Object.freeze({
      status: error instanceof PreparationStop ? ('inconclusive' as const) : ('unsupported' as const),
      reason: error instanceof Error ? error.message : String(error),
      stats: sourceStats,
      generation,
      selectionWork,
    });
  } finally {
    if (acquisition) {
      try {
        captured.observeAcquisition?.(acquisition, 'closing');
      } finally {
        acquisition.cancel();
      }
    }
  }
}
