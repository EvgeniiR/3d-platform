/** Durable intent and disclosure only; every mathematical result is recomputed before restoration. */
import { EXPLORATION_HISTORY_LIMIT } from '../solve/exploration/types';
import type { ExplorationBinding, ExplorationLanguage } from '../solve/exploration/types';
import type { SchoolProofExplorationLanguage } from '../solve/exploration/schoolProofLanguage';
import type { NativeSectionExplorationLanguage } from '../solve/sections/nativeSectionExplorationVocabulary';
import type { StoredArgumentIntent } from '../solve/argumentSelection/types';
import type { RevealStage } from '../solve/steps';

export const SOLUTION_PROGRESS_VERSION = 1 as const;
const PROGRESS_BYTES = 65_536;
export const SOLUTION_PROGRESS_LIMITS = Object.freeze({
  bytes: PROGRESS_BYTES,
  history: EXPLORATION_HISTORY_LIMIT,
  // Documents have no collection-count or identifier-length ceiling. These guards only
  // bound work before decoding: every nonempty JSON id needs at least four bytes with its separator.
  sourceObjects: Math.floor(PROGRESS_BYTES / 4),
  steps: 512,
  idLength: PROGRESS_BYTES,
});

/** The original question's object membership, never old coordinates or a proof namespace. */
export interface StoredSolutionSource {
  points: string[];
  segments: string[];
  circles: string[];
  polyhedra: string[];
  sections: string[];
  bodies: string[];
}

/** A request to repeat a current published mathematical choice, never an executable handle. */
export interface StoredExplorationChoice<L extends ExplorationLanguage = ExplorationLanguage> {
  kind: 'choose-method' | 'perform' | 'replace';
  target: L['goal'];
  action: L['action'];
  automatic: boolean;
}

export interface StoredExplorationProgress<L extends ExplorationLanguage = ExplorationLanguage> {
  version: ExplorationBinding<L>['version'];
  profile: L['profile'];
  actions: L['actions'];
  method: ExplorationBinding<L>['method'];
  history: StoredExplorationChoice<L>[];
  activeGoal?: L['goal'];
  /** A bounded concrete choice for freshly reconstructing a migrated school witness. */
  argument?: StoredArgumentIntent;
}

export type StoredNativeExplorationChoice = Omit<StoredExplorationChoice<NativeSectionExplorationLanguage>, 'kind'> & {
  kind: 'choose-method' | 'perform';
};
export type StoredNativeExplorationProgress = Omit<StoredExplorationProgress<NativeSectionExplorationLanguage>, 'history'> & {
  history: StoredNativeExplorationChoice[];
};
export type StoredSchoolProofExplorationChoice = StoredExplorationChoice<SchoolProofExplorationLanguage>;
export type StoredSchoolProofExplorationProgress = StoredExplorationProgress<SchoolProofExplorationLanguage>;
/** Each supported language retains its own exact profile, action vocabulary and geometric grammar. */
export type StoredAnyExplorationProgress = StoredNativeExplorationProgress | StoredSchoolProofExplorationProgress;

export type StoredSolutionSelection =
  | { kind: 'ordinary' }
  | { kind: 'exploration'; exploration: StoredAnyExplorationProgress }
  | { kind: 'argument'; argument: StoredArgumentIntent };

/** The disclosure belongs to this freshly reproduced argument and this ordered stage list. */
export interface StoredWalkthroughProgress {
  selection: StoredSolutionSelection;
  proof: string;
  stepIds: string[];
  revealed: number;
  stage: RevealStage;
  activeStepId: string | null;
  stepPlaneId: string | null;
  hideAnswer: boolean;
  view: 'card' | 'collapsed';
}

export interface StoredSolutionProgress {
  version: typeof SOLUTION_PROGRESS_VERSION;
  basis: string;
  source: StoredSolutionSource;
  surface: 'exploration' | 'walkthrough' | null;
  exploration?: StoredAnyExplorationProgress;
  walkthrough?: StoredWalkthroughProgress;
}

/** Applying this value is an internal action after a fresh proof has matched the saved intent. */
export interface RestoredWalkthroughReveal {
  revealed: number;
  revealedStage: RevealStage;
  activeStepId: string | null;
  stepPlaneId: string | null;
  hideAnswer: boolean;
  walkthrough: 'card' | 'collapsed' | null;
}

/** Own capture can fail independently from saving the mathematical document. */
export type SolutionProgressCaptureResult =
  { status: 'ready'; progress: StoredSolutionProgress } | { status: 'refused'; reason: 'capacity' | 'invalid' | 'stale' };

/** These discriminate a decoded language; they do not validate or prove a mathematical action. */
export function isStoredNativeExplorationProgress(intent: StoredAnyExplorationProgress): intent is StoredNativeExplorationProgress {
  return (
    intent.version === 'guided-solution-exploration-v1' &&
    intent.method === 'synthetic' &&
    intent.profile === 'native-section-area-exploration-v1' &&
    intent.actions === 'native-section-school-actions-v1'
  );
}
/** The generic checked-school-proof language; its claims and bindings are plain JSON validated by the codec. */
export function isStoredSchoolProofExplorationProgress(
  intent: StoredAnyExplorationProgress,
): intent is StoredSchoolProofExplorationProgress {
  return (
    intent.version === 'guided-solution-exploration-v1' &&
    intent.method === 'synthetic' &&
    intent.profile === 'checked-school-proof-v1' &&
    (intent.actions === 'school-proof-steps-v1' || intent.actions === 'school-proof-moves-v2')
  );
}
