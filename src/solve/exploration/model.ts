/** Private admitted-provider boundary. Serialized descriptions never issue proof or prefix authority. */
import type { StoredArgumentIntent } from '../argumentSelection/types';
import type { AppLocale } from '../../i18n/locale';
import type { Claim, EvidenceRef } from '../claim/types';
import type { Solution, SolveInput, SolveProofDiagnostics } from '../types';
import type {
  ExplorationLanguage,
  ExplorationLimits,
  ExplorationPresentation,
  ExplorationStepExplanation,
  ExplorationHistoryEvent,
} from './types';

/** Whether the path has established a claim: it is given or an earlier step of the path performed it. */
export type ExplorationKnownFacts = (claim: Claim) => boolean;

export interface ExplorationPort {
  readonly ref: EvidenceRef;
  readonly claim: Claim;
}
export interface ExplorationMacro<L extends ExplorationLanguage = ExplorationLanguage> {
  /** Private checked identity, not a display label or serialized action handle. */
  readonly semanticKey: string;
  readonly target: string;
  readonly action: L['action'];
  /** Original ordered boundary roles, including repetition; an audited macro may cover several applications. */
  readonly requires: readonly ExplorationPort[];
  /** Authenticated source side conditions are not manufactured proof applications. */
  readonly sourceRequires?: readonly { readonly source: string; readonly claim: Claim }[];
  /** Explicit active conclusions only; other raw cooutputs never become Known implicitly. */
  readonly produces: readonly ExplorationPort[];
  readonly applications: readonly string[];
  readonly selectedOutput: EvidenceRef;
  /** Exact ordered application roles and all cooutputs of a semantic move; cards never own these boundaries. */
  readonly roles?: {
    readonly inputs: readonly { readonly consumer: string; readonly role: number; readonly port: ExplorationPort }[];
    readonly outputs: readonly { readonly producer: string; readonly output: number; readonly port: ExplorationPort }[];
  };
  /** The points the macro puts on the board; each is announced by the construction claim the projection names for it. */
  readonly introduces?: readonly string[];
  /** Codes of the theorems that name the macro as a choice, the principal one first; display only. */
  readonly basis?: readonly string[];
}
export interface ExplorationProjection<L extends ExplorationLanguage = ExplorationLanguage> {
  readonly status: 'projected';
  readonly profile: L['actions'];
  readonly world: string;
  readonly rootGoal: string;
  readonly rootOutput: EvidenceRef;
  readonly valuefreegoals: Readonly<Record<string, L['goal']>>;
  readonly givens: readonly Claim[];
  readonly macros: readonly ExplorationMacro<L>[];
  /**
   * For each point the proof builds, the claim that announces it: the output of the application that introduces it.
   * A point is on the board of a path once that claim is known; the points the figure gives are never listed.
   */
  readonly constructions?: Readonly<Record<string, Claim>>;
}
export interface ExplorationWitness<L extends ExplorationLanguage = ExplorationLanguage> {
  readonly argument?: StoredArgumentIntent;
  readonly id: string;
  readonly projection: ExplorationProjection<L>;
  /** Presentation consumes this witness's checked action; it does not authorize the action. */
  explain(
    macro: ExplorationMacro<L>,
    known: ReadonlySet<string>,
    presentation?: ExplorationPresentationContext,
  ): ExplorationStepExplanation;
  /** Fresh original replay and publication with the caller's exact compatible macro commitments. */
  publish(
    requirements: ReadonlyMap<string, string>,
    prefix?: ExplorationPrefix,
  ): {
    readonly solution: Solution;
    readonly argument?: StoredArgumentIntent;
    readonly evidence: Extract<SolveProofDiagnostics, { kind: 'semantic-proof' }>;
  };
}
/** The provider owns and authenticates these opaque persistent tokens in its own private registry. */
export type ExplorationPrefix = object;
/** Display bindings of the checked worksheet; no claim or construction authority. */
export interface ExplorationPresentationContext {
  readonly prefix: ExplorationPrefix;
  readonly names?: ReadonlyMap<string, string>;
  readonly macro?: ExplorationMacro;
}
interface ExplorationPrefixAuthority<L extends ExplorationLanguage = ExplorationLanguage> {
  readonly initial: ExplorationPrefix;
  /** Resource reservations follow the active session state; this grants no new mathematical authority. */
  activate?(prefix: ExplorationPrefix): void;
  /** Pure: facts already displayed as Known must have their actual required original witnesses. */
  compatible(prefix: ExplorationPrefix, witness: ExplorationWitness<L>): boolean;
  /** Pure: every ordered boundary input must be available; fact equality alone is insufficient. */
  ready(prefix: ExplorationPrefix, witness: ExplorationWitness<L>, macro: ExplorationMacro<L>): boolean;
  /** Reserves labels explicitly announced by a chosen method, without deriving its conclusions. */
  announce?(prefix: ExplorationPrefix, witness: ExplorationWitness<L>, macro: ExplorationMacro<L>): ExplorationPrefix | undefined;
  /** Returns a new persistent prefix or refuses; never mutates the old prefix or public session. */
  extend(prefix: ExplorationPrefix, witness: ExplorationWitness<L>, macro: ExplorationMacro<L>): ExplorationPrefix | undefined;
  /** Current proof event order and separately retained work, derived from checked dependency ownership. */
  record?(
    prefix: ExplorationPrefix,
    history: readonly ExplorationHistoryEvent<L>[],
  ):
    | {
        readonly proofOrder: readonly number[];
        readonly worksheet: readonly number[];
        readonly superseded: readonly number[];
      }
    | undefined;
  /** Exact substitution preflight; execution also freshly checks ordinary family publication. */
  canReplace?(prefix: ExplorationPrefix, witness: ExplorationWitness<L>, macro: ExplorationMacro<L>, home?: ExplorationWitness<L>): boolean;
  replace?(
    prefix: ExplorationPrefix,
    witness: ExplorationWitness<L>,
    macro: ExplorationMacro<L>,
    home?: ExplorationWitness<L>,
  ):
    | {
        readonly prefix: ExplorationPrefix;
        readonly witness: ExplorationWitness<L>;
        readonly claims: readonly Claim[];
        readonly proofClaims: readonly Claim[];
        readonly explanation: ExplorationStepExplanation;
      }
    | undefined;
}
export interface ExplorationProvider<L extends ExplorationLanguage = ExplorationLanguage> {
  readonly language: Pick<L, 'profile' | 'actions'>;
  /** Native asynchronous jobs install their checked results through the private continuation control. */
  readonly acquisition: 'root-only' | 'prefix-compatible';
  readonly generativeContinuation?: 'checked-ordinary-continuation';
  readonly prefix: ExplorationPrefixAuthority<L>;
  readonly input: SolveInput;
  readonly locale: AppLocale;
  readonly limits: Readonly<ExplorationLimits>;
  readonly status: 'pending' | 'ready' | 'inconclusive';
  /** Source-admitted unanswered target; it supplies no actions, known facts or proof authority. */
  readonly pendingGoal?: L['goal'];
  readonly jobs: number;
  readonly stops: readonly string[];
  readonly givens: readonly Claim[];
  readonly witnesses: readonly ExplorationWitness<L>[];
  /** Chooses among already compatible witnesses without changing offered choice order or proof authority. */
  selectWitness?(witnesses: readonly ExplorationWitness<L>[]): ExplorationWitness<L> | undefined;
  /** Pure family semantics and presentation. Unknown claims never become implicit open obligations. */
  goalOf(claim: Claim): L['goal'] | undefined;
  goalKey(goal: L['goal']): string;
  /** Certified backward-choice equivalence; exact performed identity stays in the prefix authority. */
  choiceKey(macro: ExplorationMacro<L>): string;
  factText(claim: Claim, presentation?: ExplorationPresentationContext): string;
  goalPresentation?(goal: L['goal'], known?: ExplorationKnownFacts, presentation?: ExplorationPresentationContext): ExplorationPresentation;
  actionPresentation?(
    action: L['action'],
    known?: ExplorationKnownFacts,
    presentation?: ExplorationPresentationContext,
  ): ExplorationPresentation;
  /**
   * The claims a requirement or consequence is shown through on a path: itself when everything it names is on the
   * board, otherwise the construction claims it waits for. A consequence of `produced` is hidden when it would
   * state what the macro's own construction yields. The result never names a point the path has not built, apart
   * from the points of `produced`. A construction claim is offered only when `offered` says some retained proof of the
   * path states it as a goal; a path without it shows the claim itself.
   */
  stated?(
    claim: Claim,
    context: {
      readonly known: ExplorationKnownFacts;
      readonly presentation?: ExplorationPresentationContext;
      readonly produced?: ExplorationMacro<L>;
      readonly offered?: (claim: Claim) => boolean;
    },
  ): readonly Claim[];
  /**
   * Presentations of choices at one goal that share a title, in the same order, each told apart by what it uses.
   * `requires` are the members' own requirement presentations on the path.
   */
  distinguish?(
    members: readonly {
      readonly action: L['action'];
      readonly presentation: ExplorationPresentation;
      /** The exact compatible witness whose consumed evidence names this choice. */
      readonly macro: ExplorationMacro<L>;
      readonly requires: readonly ExplorationPresentation[];
    }[],
    known?: ExplorationKnownFacts,
    presentation?: ExplorationPresentationContext,
  ): readonly ExplorationPresentation[];
  /** One bounded synchronous acquisition step; asynchronous jobs are not hidden in this method. */
  advance(): void;
  assertCurrent(): void;
}
