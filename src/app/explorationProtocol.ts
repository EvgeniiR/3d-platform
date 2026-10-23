import type { AppLocale } from '../i18n/locale';
import type { ApqQuantity } from '../solve/exploration/apqProjection';
import type { NativeSectionOptimizationRequest, ResourceOptimizationView } from '../solve/runtime/resourceOptimizationTypes';
import type { NativeSectionExplorationLanguage } from '../solve/sections/nativeSectionExplorationVocabulary';
import type { StoredNativeExplorationProgress } from './solutionProgressTypes';
import type {
  ApqExplorationLanguage,
  ExplorationAdmission,
  ExplorationCompletion,
  ExplorationFailure,
  ExplorationHistoryEvent,
  ExplorationRequest,
  ExplorationView,
} from '../solve/exploration/types';

export type SupportedExplorationLanguage = ApqExplorationLanguage | NativeSectionExplorationLanguage;
export type SupportedExplorationView = ExplorationView<SupportedExplorationLanguage>;
export type SupportedExplorationCompletion = ExplorationCompletion<SupportedExplorationLanguage>;

/** The display key also binds document ownership, exact source, scale, method and locale. */
export interface ExplorationClientRequest extends ExplorationRequest {
  readonly key: string;
  readonly locale: AppLocale;
}

export type ExplorationReplayAction = Pick<ExplorationHistoryEvent, 'kind' | 'target' | 'action'>;

interface CommandBinding {
  readonly key: string;
  readonly epoch: number;
  readonly sequence: number;
}

export type ExplorationClientOperation =
  | { readonly type: 'advance' }
  | { readonly type: 'focus'; readonly state: string; readonly goal: string }
  | { readonly type: 'choose'; readonly state: string; readonly choice: string }
  | { readonly type: 'backtrack'; readonly state: string; readonly ancestor: string }
  | { readonly type: 'complete'; readonly state: string };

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
        readonly focus?: ApqQuantity;
      }
    | ({
        readonly session: string;
      } & (
        | { readonly type: 'advance' }
        | { readonly type: 'focus'; readonly state: string; readonly goal: string }
        | { readonly type: 'choose'; readonly state: string; readonly choice: string }
        | { readonly type: 'backtrack'; readonly state: string; readonly ancestor: string }
        | { readonly type: 'complete'; readonly state: string }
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
    | { readonly type: 'view'; readonly view: ExplorationView; readonly restoring: boolean }
    | { readonly type: 'completed'; readonly completion: ExplorationCompletion; readonly view: ExplorationView }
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
