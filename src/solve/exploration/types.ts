import type { StoredArgumentIntent } from '../argumentSelection/types';
/** Ephemeral guided proof exploration. Serialized views carry no authority to recreate a live session. */
import type { AppLocale } from '../../i18n/locale';
import type { Solution, SolveInput, SolutionMethod, SolveProofDiagnostics, TaskKind } from '../types';
import type { V3 } from '../../math/vec3';

/** Each admitted provider supplies a closed, versioned mathematical vocabulary. */
export interface ExplorationLanguage {
  readonly profile: string;
  readonly actions: string;
  readonly goal: object;
  readonly action: object;
}
/** Transient, value-free provider presentation; never part of saved mathematical intent. */
export interface ExplorationPresentation {
  readonly title: string;
  /** A complete action already contains its verb; consumers must not prepend another operation. */
  readonly titleForm?: 'action';
  /** What pressing the step does: `construct` puts a point on the board, `establish` proves a claim, `calculate` computes a value. */
  readonly operation?: 'calculate' | 'establish' | 'construct';
  readonly points?: readonly string[];
  readonly segments?: readonly (readonly [string, string])[];
  readonly planes?: readonly (readonly [string, string, string])[];
  readonly polygons?: readonly {
    readonly cycle: readonly string[];
    readonly role: 'premise' | 'result';
  }[];
}

export const EXPLORATION_VERSION = 'guided-solution-exploration-v1';
declare const handleBrand: unique symbol;
export interface ExplorationHandle<Kind extends 'state' | 'goal' | 'choice' | 'fact' | 'world'> {
  readonly kind: Kind;
  readonly id: string;
  readonly [handleBrand]: true;
}
export type ExplorationState = ExplorationHandle<'state'>;
export type ExplorationGoal = ExplorationHandle<'goal'>;
export type ExplorationChoice = ExplorationHandle<'choice'>;
export type ExplorationFact = ExplorationHandle<'fact'>;
export type ExplorationWorld = ExplorationHandle<'world'>;

/** @public Constraints accepted by the guided exploration factory. */
export interface ExplorationConstraints {
  readonly method: SolutionMethod;
}
/** A live path and its durable semantic intent share one event ceiling. */
export const EXPLORATION_HISTORY_LIMIT = 128;

export interface ExplorationLimits {
  readonly jobs: number;
  readonly witnesses: number;
  readonly macros: number;
  readonly states: number;
  readonly history: number;
  readonly choices: number;
  readonly operations: number;
}
export const EXPLORATION_LIMITS: Readonly<ExplorationLimits> = Object.freeze({
  jobs: 4,
  witnesses: 3,
  macros: 128,
  states: 128,
  history: EXPLORATION_HISTORY_LIMIT,
  choices: 32,
  operations: 1024,
});
/** @public Optional limits accepted by the guided exploration factory. */
export interface ExplorationOptions {
  readonly limits?: Partial<ExplorationLimits>;
}
export interface ExplorationBinding<L extends ExplorationLanguage = ExplorationLanguage> {
  readonly version: typeof EXPLORATION_VERSION;
  readonly session: string;
  readonly epoch: number;
  readonly profile: L['profile'];
  readonly method: 'synthetic';
  readonly locale: AppLocale;
}
export interface ExplorationCapabilities<L extends ExplorationLanguage = ExplorationLanguage> {
  readonly coverage: 'retained-verified-continuations';
  readonly optimality: 'not-claimed';
  readonly actions: L['actions'];
  readonly supportedMethods: readonly ['synthetic'];
  /** Free-form construction entry; a checked offered move can still construct its declared points. */
  readonly construction: 'unsupported';
  readonly arbitraryTheorem: 'unsupported';
  /** Checked worksheet seeding of bounded ordinary search; arbitrary theorem/construction input remains separate. */
  readonly generativeContinuation: 'unsupported' | 'checked-ordinary-continuation';
  /** Live session/handle import is unsupported; a separate adapter may replay saved mathematical intent in a fresh session. */
  readonly persistence: 'unsupported';
}
export interface ExplorationKnown<L extends ExplorationLanguage = ExplorationLanguage> {
  readonly ref: ExplorationFact;
  readonly origin: 'given' | 'performed';
  readonly quantity?: L['goal'];
  readonly tex: string;
}
export interface ExplorationOpenGoal<L extends ExplorationLanguage = ExplorationLanguage> {
  readonly ref: ExplorationGoal;
  readonly quantity: L['goal'];
  readonly presentation?: ExplorationPresentation;
  readonly status: 'choose-method' | 'waiting-premises' | 'ready';
  readonly committed?: L['action'];
  readonly committedPresentation?: ExplorationPresentation;
}
export interface ExplorationNextChoice<L extends ExplorationLanguage = ExplorationLanguage> {
  readonly ref: ExplorationChoice;
  readonly targetGoal: ExplorationGoal;
  readonly kind: 'choose-method' | 'perform' | 'replace-method';
  readonly action: L['action'];
  readonly presentation?: ExplorationPresentation;
  /** Value-free consequences; hidden completed witness values are never offered as already proved. */
  readonly produces: readonly L['goal'][];
  readonly requires: readonly L['goal'][];
  /** Aligned with the value-free quantities above. */
  readonly producesPresentation?: readonly ExplorationPresentation[];
  readonly requiresPresentation?: readonly ExplorationPresentation[];
  /**
   * Stable within the session for the same goal and method, unlike `ref`, which is reissued with every revision: a
   * display can tell a way it has shown from a way a search added.
   */
  readonly way: string;
  /** Aligned with `requires`: whether the requirement is already known on this path. */
  readonly requiresKnown: readonly boolean[];
}
export interface ExplorationStepExplanation {
  readonly note: string;
  /** Exact TeX premises already known before this action. */
  readonly premises: readonly string[];
  /** Checked formula, substitution and result for this action only. */
  readonly lines: readonly string[];
  /** The points this step puts on the board, where the ordinary walkthrough draws them; display only. */
  readonly drawing?: { readonly points: readonly { readonly id: string; readonly name: string; readonly position: V3 }[] };
}
interface ExplorationHistoryBase<L extends ExplorationLanguage = ExplorationLanguage> {
  readonly state: ExplorationState;
  readonly target: L['goal'];
  readonly action: L['action'];
  readonly presentation?: ExplorationPresentation;
  readonly targetPresentation?: ExplorationPresentation;
  readonly automatic: boolean;
}
/** `offered` counts the distinct ways the goal had on the path when the method was chosen. */
export type ExplorationHistoryEvent<L extends ExplorationLanguage = ExplorationLanguage> = ExplorationHistoryBase<L> &
  (
    | { readonly kind: 'choose-method'; readonly offered?: number }
    | { readonly kind: 'perform'; readonly explanation: ExplorationStepExplanation }
    | {
        readonly kind: 'replace';
        readonly explanation: ExplorationStepExplanation;
        /** The earlier performed event whose argument this command replaces. */
        readonly replaces: number;
        /** Previously performed events preserved by the freshly checked descendant closure. */
        readonly retained: readonly number[];
        /** Checked calculations retained as worksheet work, outside the current root proof. */
        readonly worksheet: readonly number[];
      }
  );
/**
 * One goal of the active path's goal tree. Display only and value-free: nothing here is saved or confers proof
 * authority, and every field is derived from the path and the retained ways.
 */
export interface ExplorationOutlineNode<L extends ExplorationLanguage = ExplorationLanguage> {
  readonly goal: ExplorationGoal;
  readonly quantity: L['goal'];
  readonly presentation?: ExplorationPresentation;
  readonly status: 'choose-method' | 'waiting-premises' | 'ready' | 'proved' | 'given';
  /** The committed method of an open goal, or the method that proved it. */
  readonly method?: ExplorationPresentation;
  /** The requirements of the committed method in the order the method states them, known ones included. */
  readonly children: readonly ExplorationGoal[];
  /** The distinct retained ways at an uncommitted goal. */
  readonly ways?: number;
  /** The state before the method was chosen: the target of a backtrack that offers another way here. */
  readonly chosenFrom?: ExplorationState;
  /** The ways the goal had when the method was chosen. */
  readonly offered?: number;
  /** The index in `history` of the event that proved the goal. */
  readonly step?: number;
  /** This proved goal offers a local proof replacement without backtracking its descendants. */
  readonly replaceable?: boolean;
}
export interface ExplorationOutline<L extends ExplorationLanguage = ExplorationLanguage> {
  readonly root: ExplorationGoal;
  /** Depth first from the root; a goal that several requirements share appears once. */
  readonly nodes: readonly ExplorationOutlineNode<L>[];
}
export interface ExplorationView<L extends ExplorationLanguage = ExplorationLanguage> {
  /** Bounded reconstructible choice, never a proof or live search handle. */
  readonly argument?: StoredArgumentIntent;
  readonly binding: ExplorationBinding<L>;
  readonly revision: number;
  readonly state: ExplorationState;
  readonly status: 'pending' | 'ready' | 'complete' | 'inconclusive' | 'cancelled';
  readonly capabilities: ExplorationCapabilities<L>;
  readonly world: ExplorationWorld;
  readonly points: readonly { readonly id: string; readonly name: string }[];
  readonly givens: readonly ExplorationKnown<L>[];
  readonly proven: readonly ExplorationKnown<L>[];
  readonly openGoals: readonly ExplorationOpenGoal<L>[];
  readonly activeGoal?: ExplorationGoal;
  readonly history: readonly ExplorationHistoryEvent<L>[];
  /** Explicit record roles, reconstructed from checked replacement history. */
  readonly worksheet?: readonly number[];
  readonly superseded?: readonly number[];
  /** Checked dependency order of the active performed proof events; worksheet history has its own chronology. */
  readonly proofOrder?: readonly number[];
  /** The goal tree of the path; absent while no witness is retained. */
  readonly outline?: ExplorationOutline<L>;
  readonly choices: readonly ExplorationNextChoice<L>[];
  readonly continuation: {
    readonly status: 'pending' | 'verified' | 'inconclusive';
    readonly witnesses: number;
    readonly stops: readonly string[];
  };
  readonly accounting: {
    readonly jobs: number;
    readonly states: number;
    readonly operations: number;
    readonly limits: Readonly<ExplorationLimits>;
  };
}
export type ExplorationFailure =
  | 'foreign-handle'
  | 'stale-choice'
  | 'inactive-state'
  | 'not-an-ancestor'
  | 'missing-premises'
  | 'pending'
  | 'no-continuation'
  | 'capacity'
  | 'cancelled'
  | 'binding-changed'
  | 'unsupported-operation';
export type ExplorationResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly reason: ExplorationFailure };
export interface ExplorationCompletion<L extends ExplorationLanguage = ExplorationLanguage> {
  readonly argument?: StoredArgumentIntent;
  readonly binding: ExplorationBinding<L>;
  readonly state: ExplorationState;
  readonly solution: Solution;
  readonly evidence: Extract<SolveProofDiagnostics, { kind: 'semantic-proof' }>;
  readonly automatic: readonly ExplorationHistoryEvent<L>[];
}
export interface SolutionExploration<L extends ExplorationLanguage = ExplorationLanguage> {
  readonly binding: ExplorationBinding<L>;
  readonly root: ExplorationState;
  advance(supply?: number): ExplorationResult<ExplorationView<L>>;
  view(state?: ExplorationState, goal?: ExplorationGoal): ExplorationResult<ExplorationView<L>>;
  choose(state: ExplorationState, choice: ExplorationChoice): ExplorationResult<ExplorationView<L>>;
  backtrack(state: ExplorationState, ancestor: ExplorationState): ExplorationResult<ExplorationView<L>>;
  complete(state: ExplorationState): ExplorationResult<ExplorationCompletion<L>>;
  cancel(): void;
}
export type ExplorationAdmission<L extends ExplorationLanguage = ExplorationLanguage> =
  | { readonly status: 'ready'; readonly session: SolutionExploration<L> }
  | { readonly status: 'unsupported'; readonly reason: 'task' | 'method' | 'route' | 'input' | 'constraints' | 'profile' };
export interface ExplorationRequest {
  readonly kind: TaskKind;
  readonly input: SolveInput;
  readonly constraints: ExplorationConstraints;
  readonly options?: ExplorationOptions;
}
