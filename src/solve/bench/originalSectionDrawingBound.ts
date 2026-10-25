/** Engineering-only original-archive capability; generic sections and symbolic profiles retain D0. */
import { radEq } from '../../math/rad';
import { factKey, immutable } from '../claim/identity';
import { PROOF_QUALITY_MANIFEST } from '../claim/proofQuality';
import { TEACHING_OBJECTIVE_VERSION } from '../claim/teachingObjective';
import { SECTION_TEACHING_WEIGHTS } from '../claim/teachingQuality';
import { cycleKey } from '../sections/goalValue';
import {
  inspectSectionDrawingCut,
  SECTION_DRAWING_CUT_LIMITS,
  type SectionDrawingCutLimits,
  type SectionDrawingCutRow,
} from '../sections/sectionDrawingCut';
import {
  sectionRootValueProfileView,
  type SectionRootValueProfile,
  type SectionRootValueProfileView,
} from '../sections/sectionRootValueProfile';
import {
  observedSectionArchiveAdmissionView,
  APPROVED_SECTION_OBSERVATION,
  type ObservedSectionArchiveAdmission,
  type ObservedSectionArchiveView,
} from './sectionInferenceArchive';

export interface OriginalSectionDrawingBound {
  readonly profile: 'original-section-drawing-bound-v1';
}
export interface OriginalSectionDrawingBoundView {
  readonly scope: 'original-box-diagonal-section-v1';
  readonly profile: SectionRootValueProfile;
  readonly rootProfile: SectionRootValueProfileView;
  readonly arena: SectionRootValueProfileView['arena'];
  readonly source: SectionRootValueProfileView['source'];
  readonly admission: ObservedSectionArchiveAdmission;
  readonly observation: ObservedSectionArchiveView['observation'];
  readonly measure: 'drawingComplexity';
  readonly minimum: 1;
  readonly accounting: typeof PROOF_QUALITY_MANIFEST;
  readonly rows: readonly SectionDrawingCutRow[];
  readonly excludedRootProducers: number;
  readonly excludedBoundaryProducers: number;
  readonly limits: SectionDrawingCutLimits;
  readonly stats: SectionDrawingCutLimits;
  readonly optimization: 'not-authorized-by-drawing-bound-alone';
}
export type OriginalSectionDrawingBoundResult =
  | { readonly status: 'certified'; readonly bound: OriginalSectionDrawingBound }
  | { readonly status: 'unsupported' | 'inconclusive'; readonly reason: string };
const issued = new WeakMap<
  OriginalSectionDrawingBound,
  { readonly view: OriginalSectionDrawingBoundView; readonly valid: () => boolean }
>();
class InvalidBound extends Error {}
class BoundLimit extends Error {}
function requireBound(condition: unknown, message: string): asserts condition {
  if (!condition) throw new InvalidBound(message);
}
/** Numeric snapshots or copied observational data never authenticate a drawing bound. */
export function originalSectionDrawingBoundView(handle: OriginalSectionDrawingBound): OriginalSectionDrawingBoundView {
  const owned = issued.get(handle);
  try {
    if (owned?.valid()) return owned.view;
  } catch {
    /* Changed source or exhausted independent accessor envelope. */
  }
  throw Error('Unknown or changed original-section drawing bound');
}
export function certifyOriginalSectionDrawingBound(
  request: { readonly profile: SectionRootValueProfile; readonly admission: ObservedSectionArchiveAdmission },
  overrides: Partial<SectionDrawingCutLimits> = {},
): OriginalSectionDrawingBoundResult {
  try {
    requireBound(request && typeof request === 'object', 'Invalid drawing-bound request');
    requireBound(
      Object.getOwnPropertyNames(request).length === 2 && !Object.getOwnPropertySymbols(request).length,
      'Unknown drawing-bound request field',
    );
    const profileDescriptor = Object.getOwnPropertyDescriptor(request, 'profile'),
      admissionDescriptor = Object.getOwnPropertyDescriptor(request, 'admission');
    requireBound(
      profileDescriptor && 'value' in profileDescriptor && admissionDescriptor && 'value' in admissionDescriptor,
      'Drawing-bound request accessor',
    );
    const profile = profileDescriptor.value as SectionRootValueProfile,
      admission = admissionDescriptor.value as ObservedSectionArchiveAdmission;
    requireBound(
      overrides && typeof overrides === 'object' && Object.getOwnPropertySymbols(overrides).length === 0,
      'Invalid drawing-bound limits',
    );
    const limits = { ...SECTION_DRAWING_CUT_LIMITS };
    for (const key of Object.getOwnPropertyNames(overrides)) {
      const descriptor = Object.getOwnPropertyDescriptor(overrides, key);
      requireBound(
        Object.hasOwn(limits, key) &&
          descriptor &&
          'value' in descriptor &&
          Number.isSafeInteger(descriptor.value) &&
          descriptor.value >= 0 &&
          descriptor.value <= limits[key as keyof SectionDrawingCutLimits],
        'Invalid drawing-bound limit',
      );
      limits[key as keyof SectionDrawingCutLimits] = descriptor.value;
    }
    const stats = { work: 0, bytes: 0 };
    const take = (kind: keyof SectionDrawingCutLimits, n = 1) => {
      if (n > limits[kind] - stats[kind]) throw new BoundLimit(kind);
      stats[kind] += n;
    };
    take('work');
    take('bytes', 256);
    const rootProfile = sectionRootValueProfileView(profile),
      archive = observedSectionArchiveAdmissionView(admission);
    const sameData = (actual: unknown, expected: unknown): boolean => {
      take('work');
      if (actual === expected) return true;
      if (!actual || !expected || typeof actual !== 'object' || typeof expected !== 'object') return false;
      const array = Array.isArray(expected);
      if (Array.isArray(actual) !== array) return false;
      const expectedNames = Object.getOwnPropertyNames(expected),
        actualNames = Object.getOwnPropertyNames(actual);
      take('work', expectedNames.length + actualNames.length);
      if (expectedNames.length !== actualNames.length || Object.getOwnPropertySymbols(actual).length) return false;
      if (array && (actual as unknown[]).length !== (expected as unknown[]).length) return false;
      return expectedNames.every((key, i) => {
        if (key !== actualNames[i]) return false;
        const a = Object.getOwnPropertyDescriptor(actual, key),
          b = Object.getOwnPropertyDescriptor(expected, key);
        return !!a && !!b && 'value' in a && 'value' in b && sameData(a.value, b.value);
      });
    };
    const sameIdentities = () =>
      rootProfile.arena === archive.arena &&
      rootProfile.source.snapshot === archive.workspace.snapshot &&
      rootProfile.source.context === archive.workspace.context &&
      rootProfile.source.namespace === archive.workspace.namespace &&
      rootProfile.source.registry === archive.workspace.registry &&
      rootProfile.source.facts === archive.workspace.facts &&
      rootProfile.source.sourceEdges === archive.workspace.edges &&
      archive.observation.artifact === APPROVED_SECTION_OBSERVATION;
    requireBound(sameIdentities(), 'Foreign archive/profile/source/context/namespace');
    requireBound(
      rootProfile.objectiveVersion === TEACHING_OBJECTIVE_VERSION &&
        rootProfile.weights === SECTION_TEACHING_WEIGHTS &&
        rootProfile.incomplete === 'measured-first' &&
        rootProfile.equalValues === radEq,
      'Unsupported section teaching policy',
    );
    requireBound(
      rootProfile.plan.id === archive.recipe.id &&
        archive.recipe.question.kind === 'section' &&
        rootProfile.plane === archive.recipe.question.plane &&
        cycleKey({ question: archive.recipe.question, cycle: rootProfile.cycle }) === cycleKey(archive.recipe),
      'Foreign native plan/root cycle',
    );
    requireBound(sameData(rootProfile.input, archive.input), 'Foreign admitted input/unit');
    take('work', archive.rootFacts.length + rootProfile.value.roots.length);
    requireBound(
      rootProfile.value.roots.length === archive.rootFacts.length &&
        rootProfile.value.roots.every((row) => archive.rootFacts.includes(row.fact)),
      'Incomplete original root coverage',
    );
    // Root-profile authority already binds every raw representation and concrete section policy.
    const source = rootProfile.source;
    for (const row of rootProfile.value.rawAliases) {
      take('work');
      requireBound(
        archive.rootFacts.includes(row.fact) &&
          source.sourceEdges[row.inference]?.conclusions[row.output] === row.claim &&
          factKey(row.claim) === factKey(source.facts[row.fact]),
        'Changed raw root alias',
      );
    }
    const cut = inspectSectionDrawingCut(source, archive.rootFacts, { work: limits.work - stats.work, bytes: limits.bytes - stats.bytes });
    if (cut.status !== 'inspected') return { status: cut.status, reason: cut.reason };
    stats.work += cut.stats.work;
    stats.bytes += cut.stats.bytes;
    const frozenLimits = Object.freeze(limits),
      frozenStats = Object.freeze(stats);
    const valid = () =>
      sectionRootValueProfileView(profile) === rootProfile &&
      observedSectionArchiveAdmissionView(admission) === archive &&
      sameIdentities() &&
      frozenStats.work <= frozenLimits.work &&
      frozenStats.bytes <= frozenLimits.bytes;
    requireBound(valid(), 'Original source changed during drawing-bound issuance');
    const view: OriginalSectionDrawingBoundView = Object.freeze({
      scope: 'original-box-diagonal-section-v1',
      profile,
      rootProfile,
      arena: rootProfile.arena,
      source,
      admission,
      observation: archive.observation,
      measure: 'drawingComplexity',
      minimum: 1,
      accounting: PROOF_QUALITY_MANIFEST,
      rows: cut.rows,
      excludedRootProducers: cut.excludedRootProducers,
      excludedBoundaryProducers: cut.excludedBoundaryProducers,
      limits: frozenLimits,
      stats: frozenStats,
      optimization: 'not-authorized-by-drawing-bound-alone',
    });
    const bound: OriginalSectionDrawingBound = immutable({ profile: 'original-section-drawing-bound-v1' });
    issued.set(bound, { view, valid });
    return { status: 'certified', bound };
  } catch (error) {
    return {
      status: error instanceof BoundLimit ? 'inconclusive' : 'unsupported',
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}
