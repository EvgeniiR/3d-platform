/** Authenticated selected-source adapter over the shared plain native program compiler. */
import { immutable } from '../claim/identity';
import { selectedSectionProfileView, type SelectedSectionProfile, type SelectedSectionProfileView } from './selectedSectionWitness';
import {
  compileNativeProgramCatalogue,
  materializeNativeProgramWire,
  NativeProgramInterruption as P0Stop,
  requireNativeProgram as requireP0,
  NATIVE_PROGRAM_MATERIALIZE_LIMITS as MATERIALIZE_LIMITS,
  type NativeProgramCase as Case,
  type NativeProgramCatalogue as SectionP0Catalogue,
  type NativeProgramCaptureResult as SectionP0CaptureResult,
  type NativeProgramLimits as SectionP0Limits,
  type NativeProgramMaterialization as SectionP0Materialization,
  type NativeProgramMaterializationLimits as SectionP0MaterializationLimits,
  type NativeProgramResult as SectionP0Result,
  type NativeProgramWire as SectionP0Wire,
} from '../sections/nativeProgramCatalogue';
export {
  nativeProgramRawKey as sectionP0RawKey,
  NATIVE_PROGRAM_RULE_COUNT as SECTION_P0_RULE_COUNT,
  NATIVE_PROGRAM_DECLARATION_COUNT as SECTION_P0_DECLARATION_COUNT,
} from '../sections/nativeProgramCatalogue';
export type {
  NativeProgramCatalogue as SectionP0Catalogue,
  NativeProgramCaptureResult as SectionP0CaptureResult,
  NativeProgramLimits as SectionP0Limits,
  NativeProgramMaterialization as SectionP0Materialization,
  NativeProgramMaterializationLimits as SectionP0MaterializationLimits,
  NativeProgramResult as SectionP0Result,
  NativeProgramWire as SectionP0Wire,
  NativeProgramWitness as SectionP0Witness,
  NativeProgramInstance as SectionP0Instance,
} from '../sections/nativeProgramCatalogue';
const LIMITS = Object.freeze({ facts: 193, templates: 229, rawAtoms: 265, cases: 709, work: 2_000_000, bytes: 16 * 1024 * 1024 });
type Frame = { profile: SelectedSectionProfile; view: SelectedSectionProfileView; cases: readonly Case[]; current: () => void };
const frames = new WeakMap<SectionP0Catalogue, Frame>();
/** A captured descriptor table may propose native Applications; it never grants replay or publication. */
export function materializeSectionP0Witness(
  profile: SelectedSectionProfile,
  catalogue: SectionP0Catalogue,
  wire: SectionP0Wire,
  overrides: Partial<SectionP0MaterializationLimits> = {},
): SectionP0Materialization {
  const stats = { work: 0, bytes: 0 },
    limits = { ...MATERIALIZE_LIMITS, ...overrides };
  const take = (kind: 'work' | 'bytes', amount = 1) => {
    if (amount > limits[kind] - stats[kind]) throw new P0Stop('inconclusive', `materialize:${kind}`);
    stats[kind] += amount;
  };
  let frame: Frame | undefined;
  try {
    for (const field of Object.keys(limits) as (keyof SectionP0MaterializationLimits)[])
      requireP0(
        Object.hasOwn(MATERIALIZE_LIMITS, field) &&
          Number.isSafeInteger(limits[field]) &&
          limits[field] >= 0 &&
          limits[field] <= MATERIALIZE_LIMITS[field],
        'Invalid materialization limit',
      );
    frame = frames.get(catalogue);
    requireP0(
      frame && frame.profile === profile && selectedSectionProfileView(profile) === frame.view,
      'Foreign or changed P0 catalogue capture',
    );
    frame.current();
    const witness = materializeNativeProgramWire({ source: frame.view.source, cases: frame.cases }, catalogue, wire, limits, take);
    frame.current();
    return immutable({ status: 'materialized', witness, stats });
  } catch (error) {
    try {
      frame?.current();
    } catch (changed) {
      error = changed;
    }
    const status =
      error && typeof error === 'object' && 'status' in error && error.status === 'inconclusive' ? 'inconclusive' : 'unsupported';
    return immutable({ status, reason: error instanceof Error ? error.message : String(error), stats });
  }
}

function runSectionP0Bridge(
  profile: SelectedSectionProfile,
  options: Pick<NonNullable<Parameters<typeof compileNativeProgramCatalogue>[1]>, 'limits' | 'checkpoint'> = {},
  mode: 'audit' | 'capture' = 'audit',
) {
  const stats = {
    facts: 0,
    templates: 0,
    rawAtoms: 0,
    rawRootAliases: 0,
    plannedCases: 0,
    checkerCalls: 0,
    canonicalChecked: 0,
    accepted: 0,
    rejected: 0,
    work: 0,
    bytes: 0,
  };
  try {
    const view = selectedSectionProfileView(profile);
    const current = () => {
      try {
        requireP0(selectedSectionProfileView(profile) === view, 'Changed P0 source profile');
      } catch (error) {
        throw new P0Stop(
          error && typeof error === 'object' && 'status' in error && error.status === 'inconclusive' ? 'inconclusive' : 'unsupported',
          `Changed P0 source profile: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    };
    const limits = { ...LIMITS, ...options.limits };
    for (const field of Object.keys(limits) as (keyof SectionP0Limits)[])
      requireP0(
        Object.hasOwn(LIMITS, field) && Number.isSafeInteger(limits[field]) && limits[field] >= 0 && limits[field] <= LIMITS[field],
        'Invalid bridge limit',
      );
    const compiled = compileNativeProgramCatalogue(
      view.source,
      {
        limits,
        caseEnvelope: LIMITS.cases,
        checkpoint: (event) => {
          current();
          options.checkpoint?.(event);
          current();
        },
      },
      mode,
    );
    Object.assign(stats, compiled.result.stats);
    current();
    for (const table of compiled.tables) frames.set(table.catalogue, { profile, view, current, cases: table.cases });
    return compiled.result;
  } catch (error) {
    const status =
      error && typeof error === 'object' && 'status' in error && error.status === 'inconclusive'
        ? ('inconclusive' as const)
        : ('unsupported' as const);
    return immutable({ status, reason: error instanceof Error ? error.message : String(error), stats, observations: [] });
  }
}
/** Exhaust the fixed observed-alias grid; the default contract and observations remain unchanged. */
export function auditSectionP0Bridge(
  profile: SelectedSectionProfile,
  options: Parameters<typeof runSectionP0Bridge>[1] = {},
): SectionP0Result {
  const result = runSectionP0Bridge(profile, options, 'audit');
  if (result.status === 'canonical-captured') throw Error('Unexpected capture in complete P0 audit');
  return result;
}

/** Read authenticated canonical records without variant enumeration, availability search or rechecking rules. */
export function captureSectionP0Canonical(profile: SelectedSectionProfile, limits: Partial<SectionP0Limits> = {}): SectionP0CaptureResult {
  const result = runSectionP0Bridge(profile, { limits }, 'capture');
  if (result.status === 'canonical-captured') return result;
  return immutable({
    status: result.status === 'inconclusive' ? 'inconclusive' : 'unsupported',
    reason: result.reason ?? 'Canonical capture refused',
    stats: result.stats,
  });
}
