/** Durable intent and disclosure only; every mathematical result is recomputed before restoration. */
import type { StoredArgumentIntent } from '../solve/argumentSelection/types';
import type { RevealStage } from '../solve/steps';

export const SOLUTION_PROGRESS_VERSION = 1 as const;
const PROGRESS_BYTES = 65_536;
export const SOLUTION_PROGRESS_LIMITS = Object.freeze({
  bytes: PROGRESS_BYTES,
  // Every nonempty JSON id needs at least four bytes with its separator.
  sourceObjects: Math.floor(PROGRESS_BYTES / 4),
  steps: 512,
  idLength: PROGRESS_BYTES,
});

/** Original question membership, never old coordinates or a proof namespace. */
export interface StoredSolutionSource {
  points: string[];
  segments: string[];
  circles: string[];
  polyhedra: string[];
  sections: string[];
  bodies: string[];
}

export type StoredSolutionSelection =
  | { kind: 'ordinary' }
  | { kind: 'argument'; argument: StoredArgumentIntent };

/** Disclosure belongs to this freshly reproduced argument and its ordered stages. */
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
  surface: 'walkthrough' | null;
  walkthrough?: StoredWalkthroughProgress;
}

/** Internal adoption only after fresh proof identity has matched the saved intent. */
export interface RestoredWalkthroughReveal {
  revealed: number;
  revealedStage: RevealStage;
  activeStepId: string | null;
  stepPlaneId: string | null;
  hideAnswer: boolean;
  walkthrough: 'card' | 'collapsed' | null;
}

/** Capture can fail independently from saving the mathematical document. */
export type SolutionProgressCaptureResult =
  { status: 'ready'; progress: StoredSolutionProgress } | { status: 'refused'; reason: 'capacity' | 'invalid' | 'stale' };
