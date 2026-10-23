/** Durable intent and disclosure only; every mathematical result is recomputed before restoration. */
import { EXPLORATION_HISTORY_LIMIT } from '../solve/exploration/types';
import type { ApqExplorationLanguage, ExplorationBinding, ExplorationLanguage } from '../solve/exploration/types';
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
export interface StoredExplorationChoice<L extends ExplorationLanguage = ApqExplorationLanguage> {
  kind: 'choose-method' | 'perform';
  target: L['goal'];
  action: L['action'];
  automatic: boolean;
}

export interface StoredExplorationProgress<L extends ExplorationLanguage = ApqExplorationLanguage> {
  version: ExplorationBinding<L>['version'];
  profile: L['profile'];
  actions: L['actions'];
  method: ExplorationBinding<L>['method'];
  history: StoredExplorationChoice<L>[];
  activeGoal?: L['goal'];
}

export type StoredNativeExplorationChoice = StoredExplorationChoice<NativeSectionExplorationLanguage>;
export type StoredNativeExplorationProgress = StoredExplorationProgress<NativeSectionExplorationLanguage>;
/** Each supported language retains its own exact profile, action vocabulary and geometric grammar. */
export type StoredAnyExplorationProgress = StoredExplorationProgress | StoredNativeExplorationProgress;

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
export function isStoredApqExplorationProgress(intent: StoredAnyExplorationProgress): intent is StoredExplorationProgress {
  return (
    intent.version === 'guided-solution-exploration-v1' &&
    intent.method === 'synthetic' &&
    intent.profile === 'regular-tetrahedron-area-subdivision-v1' &&
    intent.actions === 'apq-school-macros-v1'
  );
}
export function isStoredNativeExplorationProgress(intent: StoredAnyExplorationProgress): intent is StoredNativeExplorationProgress {
  return (
    intent.version === 'guided-solution-exploration-v1' &&
    intent.method === 'synthetic' &&
    intent.profile === 'native-section-area-exploration-v1' &&
    intent.actions === 'native-section-school-actions-v1'
  );
}
