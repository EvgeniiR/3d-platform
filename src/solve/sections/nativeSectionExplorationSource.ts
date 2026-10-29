/** Native Explorer acquires an original source and a scoped checked theorem language independently of metric plans. */
import { immutable } from '../claim/identity';
import { finiteMetadataEnvelope } from '../claim/finitePlanCatalogue';
import type { SolveInput } from '../types';
import { canonicalFaces } from '../solveInputFaces';
import {
  createNativeBoxProgramSource,
  nativeBoxProgramSourceView,
  NATIVE_BOX_PROGRAM_PROFILE,
  NATIVE_BOX_PROGRAM_SOURCE_LIMITS,
  type NativeBoxProgramSourceLimits,
  type NativeBoxProgramSource,
  type NativeBoxProgramSourceStats,
  type NativeBoxProgramCoverage,
} from './nativeBoxProgramSource';
import type { PreparedSectionTask } from './prepare';
import {
  createNativeSectionSourceAcquisition,
  nativeSectionSourceAcquisitionAccounting,
  nativeSectionSourceAcquisitionFrame,
  type NativeSectionSourceAcquisition,
  type NativeSectionSourceAcquisitionProgress,
} from './nativeSectionSourceAcquisition';
export { nativeSectionSourceAcquisitionAccounting, nativeSectionSourceAcquisitionFrame } from './nativeSectionSourceAcquisition';
export type { NativeSectionSourceAcquisition, NativeSectionSourceAcquisitionProgress } from './nativeSectionSourceAcquisition';

export const NATIVE_SECTION_EXPLORATION_ACQUISITION_LIMITS = Object.freeze({
  inspections: 100_000,
  states: 10_000,
  constructionsPerFamily: 2048,
  compositions: 2048,
});
export const NATIVE_SECTION_EXPLORATION_SELECTION_WORK = 100_000;
type AcquisitionLimits = { readonly [K in keyof typeof NATIVE_SECTION_EXPLORATION_ACQUISITION_LIMITS]: number };
export interface NativeSectionExplorationSourceOptions {
  readonly observeAcquisition?: (acquisition: NativeSectionSourceAcquisition, phase: 'created' | 'closing') => void;
  readonly checkpoint?: () => boolean;
  readonly acquisitionLimits?: Partial<AcquisitionLimits>;
  readonly selectionWork?: number;
  readonly sourceLimits?: Partial<NativeBoxProgramSourceLimits>;
}
interface Coverage {
  readonly scope: 'original-native-rule-domain';
  readonly selection: 'declared-native-theorem-language';
  readonly generation: NativeSectionSourceAcquisitionProgress;
  readonly source: NativeBoxProgramCoverage;
}
export type NativeSectionExplorationSourceResult =
  | {
      readonly status: 'ready';
      readonly source: NativeBoxProgramSource;
      readonly task: PreparedSectionTask;
      readonly coverage: Coverage;
      readonly stats: NativeBoxProgramSourceStats;
      readonly selectionWork: number;
    }
  | {
      readonly status: 'unsupported' | 'inconclusive';
      readonly reason: string;
      readonly generation?: NativeSectionSourceAcquisitionProgress;
      readonly selectionWork: number;
      readonly coverage?: NativeBoxProgramCoverage;
      readonly stats?: NativeBoxProgramSourceStats;
    };
class PreparationStop extends Error {}
const ORIGINAL_ISSUERS = {
  createSource: createNativeBoxProgramSource,
  sourceView: nativeBoxProgramSourceView,
  acquire: createNativeSectionSourceAcquisition,
  frame: nativeSectionSourceAcquisitionFrame,
  accounting: nativeSectionSourceAcquisitionAccounting,
};
function assertOriginalIssuers() {
  if (
    createNativeBoxProgramSource !== ORIGINAL_ISSUERS.createSource ||
    nativeBoxProgramSourceView !== ORIGINAL_ISSUERS.sourceView ||
    createNativeSectionSourceAcquisition !== ORIGINAL_ISSUERS.acquire ||
    nativeSectionSourceAcquisitionFrame !== ORIGINAL_ISSUERS.frame ||
    nativeSectionSourceAcquisitionAccounting !== ORIGINAL_ISSUERS.accounting
  )
    throw Error('Changed original native source or certificate issuer');
}
function optionFields(value: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value)))
    throw Error('Expected native exploration options data');
  const keys = Reflect.ownKeys(value),
    result: Record<string, unknown> = {};
  if (keys.length > allowed.length || keys.some((key) => typeof key !== 'string' || !allowed.includes(key)))
    throw Error('Unknown native exploration option');
  for (const key of keys as string[]) {
    const field = Object.getOwnPropertyDescriptor(value, key);
    if (!field || !('value' in field) || !field.enumerable) throw Error('Native exploration options require own data fields');
    result[key] = field.value;
  }
  return result;
}
function captureOptions(value: NativeSectionExplorationSourceOptions): NativeSectionExplorationSourceOptions {
  const fields = optionFields(value, ['checkpoint', 'observeAcquisition', 'acquisitionLimits', 'selectionWork', 'sourceLimits']);
  for (const field of ['checkpoint', 'observeAcquisition'])
    if (fields[field] !== undefined && typeof fields[field] !== 'function') throw Error(`Invalid native exploration ${field}`);
  const numbers = (input: unknown, maximum: Readonly<Record<string, number>>) => {
    if (input === undefined) return undefined;
    const entries = optionFields(input, Object.keys(maximum)),
      result: Record<string, number> = {};
    for (const [key, number] of Object.entries(entries)) {
      if (typeof number !== 'number' || !Number.isSafeInteger(number) || number < 0 || number > maximum[key])
        throw Error('Invalid native exploration resource limit');
      result[key] = number;
    }
    return Object.freeze(result);
  };
  if (
    fields.selectionWork !== undefined &&
    (typeof fields.selectionWork !== 'number' ||
      !Number.isSafeInteger(fields.selectionWork) ||
      fields.selectionWork < 0 ||
      fields.selectionWork > NATIVE_SECTION_EXPLORATION_SELECTION_WORK)
  )
    throw Error('Invalid native source selection allowance');
  return Object.freeze({
    ...fields,
    acquisitionLimits: numbers(fields.acquisitionLimits, NATIVE_SECTION_EXPLORATION_ACQUISITION_LIMITS),
    sourceLimits: numbers(fields.sourceLimits, NATIVE_BOX_PROGRAM_SOURCE_LIMITS),
  }) as NativeSectionExplorationSourceOptions;
}

export function prepareNativeSectionExplorationSource(
  input: SolveInput,
  options: NativeSectionExplorationSourceOptions = {},
): NativeSectionExplorationSourceResult {
  let owner: ReturnType<typeof createNativeSectionSourceAcquisition> | undefined;
  let captured: NativeSectionExplorationSourceOptions = {};
  let generation: NativeSectionSourceAcquisitionProgress | undefined,
    stats: NativeBoxProgramSourceStats | undefined,
    selectionWork = 0;
  let stopped = false;
  const checkpoint = () => {
    assertOriginalIssuers();
    if (stopped) throw new PreparationStop('Native source preparation interrupted');
    if (owner) nativeSectionSourceAcquisitionFrame(owner.acquisition);
    let ready = true;
    try {
      ready = captured.checkpoint?.() ?? true;
    } catch {
      ready = false;
    }
    if (!ready) {
      stopped = true;
      throw new PreparationStop('Native source preparation interrupted');
    }
    assertOriginalIssuers();
    if (owner) nativeSectionSourceAcquisitionFrame(owner.acquisition);
  };
  try {
    captured = captureOptions(options);
    finiteMetadataEnvelope(input);
    if (input.route !== undefined || (input.method !== undefined && input.method !== 'synthetic'))
      return { status: 'unsupported', reason: 'Qualified routes or methods require their own consumed-method contract', selectionWork };
    const ownedInput = immutable({ ...canonicalFaces(input), method: 'synthetic' as const });
    const ceiling = captured.selectionWork ?? NATIVE_SECTION_EXPLORATION_SELECTION_WORK;
    if (++selectionWork > ceiling) throw new PreparationStop('Native source selection work limit');
    checkpoint();
    owner = createNativeSectionSourceAcquisition(ownedInput);
    captured.observeAcquisition?.(owner.acquisition, 'created');
    checkpoint();
    const limits = { ...NATIVE_SECTION_EXPLORATION_ACQUISITION_LIMITS, ...captured.acquisitionLimits };
    const prepared = owner.materialize({ inspections: limits.inspections, states: limits.states, materializations: limits.compositions });
    generation = nativeSectionSourceAcquisitionAccounting(owner.acquisition)!;
    checkpoint();
    if (prepared.status !== 'ready') return { ...prepared, generation, selectionWork };
    const duringIssuance = () => {
      try {
        checkpoint();
        return true;
      } catch (error) {
        if (error instanceof PreparationStop) return false;
        throw error;
      }
    };
    const made = createNativeBoxProgramSource({
      task: prepared.task,
      profile: NATIVE_BOX_PROGRAM_PROFILE,
      checkpoint: duringIssuance,
      limits: captured.sourceLimits,
    });
    stats = made.stats;
    checkpoint();
    if (made.status !== 'ready') return { ...made, generation, selectionWork };
    const read = nativeBoxProgramSourceView(made.source, {
      checkpoint: duringIssuance,
      limits: {
        work: (captured.sourceLimits?.work ?? NATIVE_BOX_PROGRAM_SOURCE_LIMITS.work) - made.stats.work,
        bytes: (captured.sourceLimits?.bytes ?? NATIVE_BOX_PROGRAM_SOURCE_LIMITS.bytes) - made.stats.bytes,
      },
    });
    stats = read.stats;
    checkpoint();
    if (read.status !== 'ready') return { ...read, generation, selectionWork };
    return Object.freeze({
      status: 'ready',
      source: made.source,
      task: read.view.task,
      stats: read.stats,
      selectionWork,
      coverage: immutable({
        scope: 'original-native-rule-domain' as const,
        selection: 'declared-native-theorem-language' as const,
        generation,
        source: made.coverage,
      }),
    });
  } catch (error) {
    generation = owner ? nativeSectionSourceAcquisitionAccounting(owner.acquisition) : generation;
    return Object.freeze({
      status: error instanceof PreparationStop ? 'inconclusive' : 'unsupported',
      reason: error instanceof Error ? error.message : String(error),
      generation,
      stats,
      selectionWork,
    });
  } finally {
    if (owner)
      try {
        captured.observeAcquisition?.(owner.acquisition, 'closing');
      } finally {
        owner.cancel();
      }
  }
}
