import type { AppLocale } from '../i18n/locale';
import type { NativeSectionOptimizationRequest, ResourceOptimizationView } from '../solve/runtime/resourceOptimizationTypes';
import type { SchoolProofExplorationLanguage } from '../solve/exploration/schoolProofLanguage';
import type { SearchEnd } from '../solve/exploration/schoolProofSearchControl';
import type { SchoolProofRetention, SchoolProofSearchJob, SchoolProofTransfer } from '../solve/exploration/schoolProofSearchTypes';
import type { NativeSectionExplorationLanguage } from '../solve/sections/nativeSectionExplorationVocabulary';
import type { StoredNativeExplorationProgress, StoredSchoolProofExplorationProgress } from './solutionProgressTypes';
import type {
  ExplorationAdmission,
  ExplorationCompletion,
  ExplorationFailure,
  ExplorationHistoryEvent,
  ExplorationRequest,
  ExplorationView,
} from '../solve/exploration/types';

/** The school-proof session lives synchronously in the exploration worker; the native one needs its asynchronous facade. */
export type SchoolProofExplorationView = ExplorationView<SchoolProofExplorationLanguage>;
type SchoolProofExplorationCompletion = ExplorationCompletion<SchoolProofExplorationLanguage>;
export type SupportedExplorationLanguage = SchoolProofExplorationLanguage | NativeSectionExplorationLanguage;
export type SupportedExplorationView = ExplorationView<SupportedExplorationLanguage>;
export type SupportedExplorationCompletion = ExplorationCompletion<SupportedExplorationLanguage>;

/** The display key also binds document ownership, exact source, scale, method and locale. */
export interface ExplorationClientRequest extends ExplorationRequest {
  readonly key: string;
  readonly locale: AppLocale;
}

export type ExplorationReplayAction = Pick<ExplorationHistoryEvent<SchoolProofExplorationLanguage>, 'kind' | 'target' | 'action'>;

interface CommandBinding {
  readonly key: string;
  readonly epoch: number;
  readonly sequence: number;
}

/** `through: 'perform'` also performs the chosen method's step when nothing but the step is left of it. */
type ExplorationClientOperation =
  | { readonly type: 'advance' }
  | { readonly type: 'focus'; readonly state: string; readonly goal: string }
  | { readonly type: 'choose'; readonly state: string; readonly choice: string; readonly through?: 'perform' }
  /** Takes every move that needs no decision, up to the next choice between ways, completion or a refusal. */
  | { readonly type: 'forced'; readonly state: string }
  | { readonly type: 'backtrack'; readonly state: string; readonly ancestor: string }
  | { readonly type: 'complete'; readonly state: string };

/** The operations a teacher performs on a synchronous session; searching for further ways is the search worker's, not an operation. */
export type ExplorationSessionOperation = ExplorationClientOperation;

/** Each teacher command owns one allowance; reading an idle cached view owns no run. */
export interface ExplorationCommandBudget {
  readonly wallMilliseconds: number;
  readonly deadlineAt: number;
  readonly limits?: NativeSectionOptimizationRequest['limits'];
}

/** Independent histories are replayed in one fresh native session before either becomes visible. */
export interface NativeExplorationRestoreIntent {
  readonly kind: 'native';
  readonly active?: StoredNativeExplorationProgress;
  readonly selected?: StoredNativeExplorationProgress;
}

/** Handles cross this boundary as references only; the worker resolves its own issued objects. */
export type ExplorationSessionCommand = CommandBinding &
  (
    | {
        readonly type: 'create';
        readonly request: ExplorationClientRequest;
        readonly resume?: readonly ExplorationReplayAction[];
        readonly argument?: import('../solve/argumentSelection/types').StoredArgumentIntent;
        /** Replayed and published before the independent active prefix, in the same source-owned session. */
        readonly selected?: StoredSchoolProofExplorationProgress;
        readonly focus?: SchoolProofExplorationLanguage['goal'];
      }
    | ({
        readonly session: string;
      } & (
        | { readonly type: 'advance' }
        | { readonly type: 'focus'; readonly state: string; readonly goal: string }
        | { readonly type: 'choose'; readonly state: string; readonly choice: string; readonly through?: 'perform' }
        | { readonly type: 'forced'; readonly state: string }
        | { readonly type: 'backtrack'; readonly state: string; readonly ancestor: string }
        | { readonly type: 'complete'; readonly state: string }
        /** Proofs a search found for the state, as plain data the session replays and finalizes itself before it adopts any. */
        | {
            readonly type: 'adopt';
            readonly state: string;
            readonly job: number;
            readonly proofs: readonly SchoolProofTransfer[];
          }
      ))
  );

/** An explicitly unqualified finite query, separate from all issued goal/method commitments. */
type ExplorationOptimizationCommand = CommandBinding & {
  readonly type: 'optimize-section';
  /** Signals and live run/world receipts never cross this boundary. */
  readonly request: Omit<NativeSectionOptimizationRequest, 'signal'>;
};

export type NativeExplorationCommand = CommandBinding & {
  readonly budget: ExplorationCommandBudget;
} & (
    | {
        readonly type: 'native-create';
        readonly request: ExplorationClientRequest;
        readonly restore?: NativeExplorationRestoreIntent;
      }
    | {
        readonly type: 'native-action';
        readonly session: string;
        readonly operation: ExplorationClientOperation;
      }
  );

export type ExplorationCommand = ExplorationSessionCommand | ExplorationOptimizationCommand | NativeExplorationCommand;

export type ExplorationUnsupportedReason = Extract<ExplorationAdmission, { status: 'unsupported' }>['reason'];

export type ExplorationResponse = CommandBinding &
  (
    | {
        readonly type: 'view';
        readonly view: SchoolProofExplorationView;
        /** The session's root state: a partly restored path is already below it. */
        readonly root?: string;
        readonly restoring: boolean;
        readonly restoredSelection?: SchoolProofExplorationCompletion;
        /** What a search needs for the active state; null or absent when no search is relevant (complete, pending). */
        readonly search?: SchoolProofSearchJob | null;
      }
    | {
        readonly type: 'completed';
        readonly completion: SchoolProofExplorationCompletion;
        readonly view: SchoolProofExplorationView;
        readonly search?: SchoolProofSearchJob | null;
      }
    | {
        readonly type: 'adopted';
        readonly job: number;
        /** The state the proofs were found for is no longer the active one; nothing was adopted. */
        readonly stale: boolean;
        readonly adopted: number;
        /** The session's own accounting reached a ceiling: no further proof can join. */
        readonly saturated: boolean;
        readonly restoring: boolean;
        readonly restoredSelection?: SchoolProofExplorationCompletion;
        readonly view?: SchoolProofExplorationView;
        readonly search?: SchoolProofSearchJob | null;
      }
    | { readonly type: 'unsupported'; readonly reason: ExplorationUnsupportedReason }
    | { readonly type: 'rejected'; readonly reason: ExplorationFailure }
    | { readonly type: 'error'; readonly error: string }
    | { readonly type: 'optimization-progress'; readonly view: ResourceOptimizationView }
    | { readonly type: 'optimization-completed'; readonly view: ResourceOptimizationView }
    | {
        readonly type: 'native-view';
        readonly view: ExplorationView<NativeSectionExplorationLanguage>;
        readonly root: string;
      }
    | {
        readonly type: 'native-completed';
        readonly completion: ExplorationCompletion<NativeSectionExplorationLanguage>;
        readonly view: ExplorationView<NativeSectionExplorationLanguage>;
      }
    | {
        readonly type: 'native-restored';
        readonly view: ExplorationView<NativeSectionExplorationLanguage>;
        readonly root: string;
        readonly selected: ExplorationCompletion<NativeSectionExplorationLanguage> | null;
      }
  );

/** A search for further ways runs in its own worker, so that a teacher's move never waits behind it. */
export type ExplorationSearchCommand = {
  readonly type: 'search';
  readonly key: string;
  readonly epoch: number;
  /** Identifies one run; results of any other run are stale. */
  readonly job: number;
  readonly request: ExplorationClientRequest;
  readonly spec: SchoolProofSearchJob;
  /** The first wave to run and the consecutive quiet waves before it; a resumed search continues where it was left. */
  readonly wave: number;
  readonly quiet: number;
};
export type ExplorationSearchControlCommand = Pick<ExplorationSearchCommand, 'key' | 'epoch' | 'job'> & {
  readonly type: 'pause' | 'resume';
};

export type ExplorationSearchResponse = {
  readonly key: string;
  readonly epoch: number;
  readonly job: number;
} & (
  | {
      readonly type: 'wave';
      /** The next wave and quiet count, to resume from. */
      readonly wave: number;
      readonly quiet: number;
      readonly found: readonly SchoolProofTransfer[];
      readonly retention: SchoolProofRetention;
    }
  | { readonly type: 'finished'; readonly end: SearchEnd; readonly wave: number; readonly quiet: number }
  | { readonly type: 'error'; readonly error: string }
);
