/** A conservative all-captured-root value certificate; it neither proves reachability nor authorizes optimization. */
import { radEq, type Rad } from '../../math/rad';
import type { MeasureScale } from '../../math/dimension';
import { finiteSupportArenaView, type FiniteSupportArena, type FiniteSupportArenaView } from '../claim/finiteSupportArena';
import { TEACHING_OBJECTIVE_VERSION, type TeachingObjectivePlan } from '../claim/teachingObjective';
import { SECTION_TEACHING_WEIGHTS } from '../claim/teachingQuality';
import type { Claim, CompleteProofObjective, Cycle, GoalProofPolicy } from '../claim/types';
import type { SolveInput } from '../types';

import { prepareSectionSourceValue } from './sectionSourceValueCore';

export interface SectionRootValueProfile {
  readonly profile: 'section-area-root-value-v1';
}
export interface SectionRootValueLimits {
  /** Paid data fields and original source/output records; exact source geometry is borrowed product mathematics. */
  readonly work: number;
  /** Encoded input/source data plus retained audit records; excludes borrowed runtime objects and VM overhead. */
  readonly bytes: number;
}
export interface SectionRootValueRequest {
  readonly arena: FiniteSupportArena;
  readonly input: Readonly<SolveInput>;
  /** Caller-declared identity and chapter obligations, not recovered original-plan provenance. */
  readonly planId: string;
  readonly cycle: Cycle;
  readonly requiredChapters?: readonly string[];
}
export interface SectionRootValueProfileView {
  readonly arena: FiniteSupportArena;
  readonly source: FiniteSupportArenaView;
  readonly input: Readonly<SolveInput>;
  readonly quantity: Readonly<MeasureScale>;
  readonly squaredAreaPower: 4;
  readonly publicAreaPower: 2;
  readonly plane: string;
  readonly cycle: Cycle;
  readonly plan: TeachingObjectivePlan;
  readonly goalPolicy: GoalProofPolicy;
  readonly goal: (claim: Claim) => boolean;
  readonly readValue: (claim: Claim) => Rad | null;
  readonly equalValues: typeof radEq;
  readonly objective: CompleteProofObjective;
  readonly objectiveVersion: typeof TEACHING_OBJECTIVE_VERSION;
  readonly weights: typeof SECTION_TEACHING_WEIGHTS;
  readonly incomplete: 'measured-first';
  readonly value: {
    readonly status: 'certified-all-captured-matching-roots';
    readonly common: Rad;
    readonly roots: readonly {
      readonly fact: number;
      readonly family: number;
      readonly producers: readonly { readonly inference: number; readonly output: number }[];
    }[];
    /** Every matching original raw representation, including inactive producers and unused cooutputs. */
    readonly rawAliases: readonly { readonly inference: number; readonly output: number; readonly fact: number; readonly claim: Claim }[];
  };
  readonly reachability: 'not-certified';
  readonly factUniverseBound: 'not-certified';
  readonly grammarCompleteness: 'not-certified';
  readonly publicationEmbedding: 'unavailable';
  readonly optimization: { readonly status: 'blocked'; readonly reason: 'Fresh current replay/publication embedding unavailable' };
  readonly stats: SectionRootValueLimits;
}
export type SectionRootValueResult =
  | { readonly status: 'certified'; readonly profile: SectionRootValueProfile }
  | { readonly status: 'unsupported'; readonly reason: string }
  | { readonly status: 'inconclusive'; readonly reason: string };
interface OwnedProfile {
  readonly view: SectionRootValueProfileView;
  readonly valid: () => boolean;
}
const profiles = new WeakMap<SectionRootValueProfile, OwnedProfile>();
/** Existing arena-bound authority. A plain shared-core result or source-only profile cannot pass this reader. */
export function sectionRootValueProfileView(profile: SectionRootValueProfile): SectionRootValueProfileView {
  const owned = profiles.get(profile);
  if (!owned || !owned.valid()) throw Error('Unknown or changed section root-value profile');
  return owned.view;
}
export function createSectionRootValueProfile(
  request: SectionRootValueRequest,
  overrides: Partial<SectionRootValueLimits> = {},
): SectionRootValueResult {
  try {
    const source = finiteSupportArenaView(request.arena);
    const prepared = prepareSectionSourceValue({ ...request, source }, overrides);
    if (prepared.status !== 'prepared') return prepared;
    const arena = request.arena;
    const valid = () => finiteSupportArenaView(arena) === source && prepared.valid();
    if (!valid()) return { status: 'unsupported', reason: 'Section policy changed during certification' };
    // The module-owned packed source path supplies real family IDs and the authenticated arena.
    const view = prepared.view as SectionRootValueProfileView;
    const profile: SectionRootValueProfile = Object.freeze({ profile: 'section-area-root-value-v1' });
    profiles.set(profile, { view, valid });
    return { status: 'certified', profile };
  } catch (error) {
    return { status: 'unsupported', reason: error instanceof Error ? error.message : String(error) };
  }
}
